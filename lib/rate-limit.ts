import { getRedis } from "./api-cache";

// Edge-safe fixed-window rate limiter.
// Uses Upstash Redis when configured (shared across instances); falls back to per-instance memory.
// shortcut: memory fallback is per-isolate, configure Upstash Redis for real global limits.
const mem = new Map<string, { n: number; reset: number }>();

export function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const vercel = req.headers.get("x-vercel-forwarded-for");
  if (vercel) return vercel.split(",")[0].trim();
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const xff = req.headers.get("x-forwarded-for");
  return (xff ? xff.split(",")[0].trim() : "") || "unknown";
}

export async function limit(key: string, max: number, windowSec: number): Promise<boolean> {
  const redis = getRedis();
  if (redis) {
    try {
      const k = `ff:rl:${key}`;
      const n = await redis.incr(k);
      if (n === 1) await redis.expire(k, windowSec);
      return n <= max;
    } catch {}
  }
  const now = Date.now();
  const e = mem.get(key);
  if (!e || e.reset <= now) {
    if (mem.size > 5000) mem.clear();
    mem.set(key, { n: 1, reset: now + windowSec * 1000 });
    return true;
  }
  e.n++;
  return e.n <= max;
}

export function tooMany(retryAfterSec = 60) {
  return new Response(JSON.stringify({ error: "Too many attempts. Try again later." }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Retry-After": String(retryAfterSec) },
  });
}
