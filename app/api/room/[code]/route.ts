import { NextRequest, NextResponse } from "next/server";
import { getRedis } from "@/lib/api-cache";
import { getDb, featureOn } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export type RoomMember = {
  id: string;
  name: string;
  pfp?: string | null;
  task?: string;
  status: "focus" | "break";
  lastSeen: number;
};

export type RoomReaction = {
  id: string;
  emoji: string;
  from: string;
  timestamp: number;
};

export type RoomState = {
  code: string;
  hostId: string | null;
  timer: {
    durationSec: number;
    remainingAtStart: number;
    startedAt: number | null;
    status: "idle" | "running" | "paused";
    mode: "work" | "break";
  };
  members: Record<string, RoomMember>;
  reactions: RoomReaction[];
  updatedAt: number;
};

type RoomMeta = Pick<RoomState, "code" | "hostId" | "timer" | "updatedAt">;

const ROOM_TTL_SEC = 86400;
const MEMBER_TIMEOUT_MS = 75_000;
const REACTION_TTL_MS = 12_000;
const CODE_RE = /^[A-Z0-9_-]{3,20}$/;
const MAX_MEMORY_ROOMS = 250;
const memoryRooms = new Map<string, RoomState>();

function freshMeta(code: string): RoomMeta {
  return {
    code,
    hostId: null,
    timer: { durationSec: 1500, remainingAtStart: 1500, startedAt: null, status: "idle", mode: "work" },
    updatedAt: Date.now(),
  };
}

function safeHttpsAvatar(pfp?: string | null): string | null {
  return typeof pfp === "string" && pfp.startsWith("https://") && pfp.length <= 512 ? pfp : null;
}

function computeRemaining(timer: RoomState["timer"]): number {
  if (timer.status !== "running" || !timer.startedAt) return timer.remainingAtStart;
  return Math.max(0, timer.remainingAtStart - Math.floor((Date.now() - timer.startedAt) / 1000));
}

function normalizeMeta(meta: RoomMeta, activeMembers: Record<string, RoomMember>): RoomMeta {
  if (meta.hostId && !activeMembers[meta.hostId]) {
    meta.hostId = Object.keys(activeMembers)[0] || null;
  } else if (!meta.hostId && Object.keys(activeMembers).length > 0) {
    meta.hostId = Object.keys(activeMembers)[0];
  }
  if (meta.timer.status === "running" && computeRemaining(meta.timer) <= 0) {
    meta.timer.status = "idle";
    meta.timer.startedAt = null;
    meta.timer.remainingAtStart = meta.timer.durationSec;
  }
  return meta;
}

function redisKeys(code: string) {
  return { meta: `ff:room:${code}:meta`, members: `ff:room:${code}:members`, reacts: `ff:room:${code}:reacts` };
}

function parseJson<T>(raw: unknown): T | null {
  if (raw == null) return null;
  if (typeof raw === "object") return raw as T;
  if (typeof raw === "string") {
    try { return JSON.parse(raw) as T; } catch { return null; }
  }
  return null;
}

async function loadRoom(code: string): Promise<{ room: RoomState; usingRedis: boolean }> {
  const redis = getRedis();
  if (redis) {
    try {
      const keys = redisKeys(code);
      const [rawMeta, rawMembers, rawReacts] = await Promise.all([
        redis.get<RoomMeta | string>(keys.meta),
        redis.hgetall<Record<string, unknown>>(keys.members),
        redis.lrange<unknown>(keys.reacts, 0, 19),
      ]);
      const now = Date.now();
      const activeMembers: Record<string, RoomMember> = {};
      const staleIds: string[] = [];
      for (const [id, val] of Object.entries(rawMembers || {})) {
        const m = parseJson<RoomMember>(val);
        if (m && now - m.lastSeen < MEMBER_TIMEOUT_MS) activeMembers[id] = m;
        else staleIds.push(id);
      }
      if (staleIds.length) redis.hdel(keys.members, ...staleIds).catch(() => {});
      const reactions = (rawReacts || [])
        .map((r) => parseJson<RoomReaction>(r))
        .filter((r): r is RoomReaction => !!r && now - r.timestamp < REACTION_TTL_MS)
        .reverse();
      const meta = normalizeMeta(parseJson<RoomMeta>(rawMeta) || freshMeta(code), activeMembers);
      return { usingRedis: true, room: { ...meta, members: activeMembers, reactions } };
    } catch {}
  }

  const now = Date.now();
  const existing = memoryRooms.get(code);
  if (!existing) return { usingRedis: false, room: { ...freshMeta(code), members: {}, reactions: [] } };
  const activeMembers: Record<string, RoomMember> = {};
  for (const [id, m] of Object.entries(existing.members || {})) {
    if (now - m.lastSeen < MEMBER_TIMEOUT_MS) activeMembers[id] = m;
  }
  const reactions = (existing.reactions || []).filter((r) => now - r.timestamp < REACTION_TTL_MS);
  const meta = normalizeMeta(existing, activeMembers);
  return { usingRedis: false, room: { ...meta, members: activeMembers, reactions } };
}

function saveMemoryRoom(room: RoomState) {
  room.updatedAt = Date.now();
  if (memoryRooms.size >= MAX_MEMORY_ROOMS && !memoryRooms.has(room.code)) {
    const oldest = memoryRooms.keys().next().value;
    if (oldest) memoryRooms.delete(oldest);
  }
  memoryRooms.set(room.code, room);
}

async function saveMeta(code: string, room: RoomState) {
  room.updatedAt = Date.now();
  const redis = getRedis();
  if (redis) {
    try {
      const meta: RoomMeta = { code, hostId: room.hostId, timer: room.timer, updatedAt: room.updatedAt };
      await redis.set(redisKeys(code).meta, JSON.stringify(meta), { ex: ROOM_TTL_SEC });
      return;
    } catch {}
  }
  saveMemoryRoom(room);
}

function formatResponse(room: RoomState) {
  return { ...room, timer: { ...room.timer, remainingSec: computeRemaining(room.timer) }, memberList: Object.values(room.members) };
}

export async function GET(_req: NextRequest, { params }: { params: { code: string } }) {
  const code = (params.code || "").trim().toUpperCase();
  if (!CODE_RE.test(code)) return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`room-get:${user.id}`, 120, 60))) return tooMany(60);
  if (!(await featureOn(await getDb(), "study_rooms"))) return NextResponse.json({ error: "Study rooms are currently turned off" }, { status: 403 });

  const { room } = await loadRoom(code);
  return NextResponse.json(formatResponse(room));
}

export async function POST(req: NextRequest, { params }: { params: { code: string } }) {
  const code = (params.code || "").trim().toUpperCase();
  if (!CODE_RE.test(code)) return NextResponse.json({ error: "Invalid room code" }, { status: 400 });
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`room-post:${user.id}`, 120, 60))) return tooMany(60);
  if (!(await featureOn(await getDb(), "study_rooms"))) return NextResponse.json({ error: "Study rooms are currently turned off" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "").toLowerCase();
  const { room, usingRedis } = await loadRoom(code);
  const redis = usingRedis ? getRedis() : null;
  const keys = redisKeys(code);
  const now = Date.now();
  const mid = String(user.id);
  const displayName = String(user.name || "Learner").slice(0, 40);
  const safeAvatar = safeHttpsAvatar(user.pfp);

  switch (action) {
    case "join": {
      if (Object.keys(room.members).length >= 50 && !room.members[mid]) {
        return NextResponse.json({ error: "Room is full (max 50 members)" }, { status: 409 });
      }
      const member: RoomMember = {
        id: mid, name: displayName, pfp: safeAvatar,
        task: body.task ? String(body.task).slice(0, 100) : "",
        status: room.timer.mode === "break" ? "break" : "focus", lastSeen: now,
      };
      room.members[mid] = member;
      if (redis) {
        await redis.hset(keys.members, { [mid]: JSON.stringify(member) });
        await redis.expire(keys.members, ROOM_TTL_SEC);
      }
      if (!room.hostId) { room.hostId = mid; await saveMeta(code, room); }
      else if (!redis) saveMemoryRoom(room);
      break;
    }
    case "heartbeat": {
      const existing = room.members[mid];
      if (!existing) break;
      const updated: RoomMember = {
        ...existing, name: displayName, pfp: safeAvatar, lastSeen: now,
        task: body.task !== undefined ? String(body.task).slice(0, 100) : existing.task,
        status: body.status === "focus" || body.status === "break" ? body.status : existing.status,
      };
      room.members[mid] = updated;
      if (redis) {
        await redis.hset(keys.members, { [mid]: JSON.stringify(updated) });
        await redis.expire(keys.members, ROOM_TTL_SEC);
      } else saveMemoryRoom(room);
      break;
    }
    case "start": {
      if (room.hostId !== mid) return NextResponse.json({ error: "Only the room host can control the timer" }, { status: 403 });
      const rem = computeRemaining(room.timer);
      if (rem > 0) {
        room.timer.status = "running"; room.timer.startedAt = now; room.timer.remainingAtStart = rem;
        await saveMeta(code, room);
      }
      break;
    }
    case "pause": {
      if (room.hostId !== mid) return NextResponse.json({ error: "Only the room host can control the timer" }, { status: 403 });
      room.timer.remainingAtStart = computeRemaining(room.timer);
      room.timer.status = "paused"; room.timer.startedAt = null;
      await saveMeta(code, room);
      break;
    }
    case "reset": {
      if (room.hostId !== mid) return NextResponse.json({ error: "Only the room host can control the timer" }, { status: 403 });
      const rawSec = body.durationSec == null || body.durationSec === "" ? NaN : Number(body.durationSec);
      const mode = body.mode === "break" ? "break" : "work";
      const durationSec = Number.isFinite(rawSec) ? Math.max(60, Math.min(7200, Math.round(rawSec))) : (mode === "break" ? 300 : 1500);
      room.timer = { status: "idle", startedAt: null, durationSec, remainingAtStart: durationSec, mode };
      await saveMeta(code, room);
      break;
    }
    case "react": {
      const emoji = typeof body.emoji === "string" ? body.emoji.trim().slice(0, 6) : "";
      if (emoji) {
        const reaction: RoomReaction = { id: `${now}-${Math.random().toString(36).slice(2, 6)}`, emoji, from: displayName.slice(0, 30), timestamp: now };
        room.reactions.push(reaction);
        if (room.reactions.length > 20) room.reactions = room.reactions.slice(-20);
        if (redis) {
          await redis.lpush(keys.reacts, JSON.stringify(reaction));
          await redis.ltrim(keys.reacts, 0, 19);
          await redis.expire(keys.reacts, ROOM_TTL_SEC);
        } else saveMemoryRoom(room);
      }
      break;
    }
    case "leave": {
      delete room.members[mid];
      if (redis) await redis.hdel(keys.members, mid);
      if (room.hostId === mid) { room.hostId = Object.keys(room.members)[0] || null; await saveMeta(code, room); }
      else if (!redis) saveMemoryRoom(room);
      break;
    }
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  return NextResponse.json(formatResponse(room));
}
