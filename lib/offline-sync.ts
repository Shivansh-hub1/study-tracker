export type QueuedMutation = {
  id: string;
  path: string;
  method: string;
  body?: string;
  ts: number;
  tempId?: number;
};

const NEG_ID_RE = /^(\/api\/[a-z]+(?:\/[a-z]+)?)\/(-\d+)$/;

export function makeQueueId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeOutboxItem(raw: any): QueuedMutation | null {
  if (!raw || typeof raw !== "object") return null;
  if (typeof raw.path === "string" && raw.path.startsWith("/api/")) {
    return {
      id: typeof raw.id === "string" && raw.id ? raw.id : makeQueueId(),
      path: raw.path,
      method: String(raw.method || "POST").toUpperCase(),
      body: typeof raw.body === "string" ? raw.body : raw.body != null ? JSON.stringify(raw.body) : undefined,
      ts: Number.isFinite(Number(raw.ts)) ? Number(raw.ts) : Date.now(),
      ...(typeof raw.tempId === "number" && raw.tempId < 0 ? { tempId: raw.tempId } : {}),
    };
  }
  // Legacy mobile offline queue format stored raw OfflineSessionPayload objects
  if (Number(raw.duration_sec) > 0) {
    return {
      id: makeQueueId(),
      path: "/api/sessions",
      method: "POST",
      body: JSON.stringify(raw),
      ts: Date.now(),
    };
  }
  return null;
}

function mergeJsonStrings(baseStr: string | undefined, patchStr: string | undefined): string | undefined {
  if (!patchStr) return baseStr;
  if (!baseStr) return patchStr;
  try {
    const a = JSON.parse(baseStr);
    const b = JSON.parse(patchStr);
    if (a && typeof a === "object" && b && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
      return JSON.stringify({ ...a, ...b });
    }
  } catch {}
  return patchStr;
}

/** Enqueue an offline mutation while cancelling or merging edits to unsynced temp IDs and settings patches. */
export function enqueueWithCoalescing(
  list: QueuedMutation[],
  incoming: Omit<QueuedMutation, "id" | "ts"> & { id?: string; ts?: number }
): QueuedMutation[] {
  const next = list.slice();
  const method = String(incoming.method || "POST").toUpperCase();
  const match = incoming.path.match(NEG_ID_RE);

  if (match) {
    const negId = Number(match[2]);
    const idx = next.findIndex((it) => it.method === "POST" && it.tempId === negId);
    if (method === "DELETE") {
      if (idx !== -1) next.splice(idx, 1);
      // Either cancelled its unsynced POST or was an orphan negative ID — never send negative DELETE to server.
      return next;
    }
    if (method === "PATCH") {
      if (idx !== -1) {
        next[idx] = {
          ...next[idx],
          body: mergeJsonStrings(next[idx].body, incoming.body),
          ts: Date.now(),
        };
        return next;
      }
      return next;
    }
  }

  if (method === "PATCH" && incoming.path === "/api/settings") {
    const sIdx = next.findIndex((it) => it.method === "PATCH" && it.path === "/api/settings");
    if (sIdx !== -1) {
      next[sIdx] = {
        ...next[sIdx],
        body: mergeJsonStrings(next[sIdx].body, incoming.body),
        ts: Date.now(),
      };
      return next;
    }
  }

  next.push({
    id: incoming.id || makeQueueId(),
    path: incoming.path,
    method,
    ...(incoming.body !== undefined ? { body: incoming.body } : {}),
    ts: incoming.ts ?? Date.now(),
    ...(typeof incoming.tempId === "number" && incoming.tempId < 0 ? { tempId: incoming.tempId } : {}),
  });
  return next;
}

export function isAuthSyncError(status?: number, err?: any): boolean {
  if (status === 401) return true;
  if (err && typeof err === "object" && Number(err.status) === 401) return true;
  const msg = String(err?.message || err || "");
  return /\bunauthorized\b|session expired|request failed \(401\)/i.test(msg);
}

export function isRetryableSyncError(status?: number, err?: any): boolean {
  if (typeof status === "number") {
    if (status === 401 || status === 408 || status === 429) return true;
    if (status >= 500 && status <= 599) return true;
    if (status >= 400 && status < 500) return false;
  }
  if (err && typeof err === "object") {
    if (err.transient === true) return true;
    const errStatus = Number(err.status);
    if (Number.isFinite(errStatus) && errStatus > 0) {
      return isRetryableSyncError(errStatus);
    }
    if (err.name === "AbortError") return true;
  }
  const msg = String(err?.message || err || "");
  return /cancel|aborted|abort|timed out|timeout|network|internet|offline|unreachable|failed to fetch|load failed|socket|econnreset|enotfound|err_|5\d\d|interrupted/i.test(msg);
}

export function resolvePathTempIds(path: string, idMap: Record<number, number>): string {
  const m = path.match(NEG_ID_RE);
  if (!m) return path;
  const negId = Number(m[2]);
  const realId = idMap[negId];
  return realId ? `${m[1]}/${realId}` : path;
}

export function resolveBodyTempIds(body: string | undefined, idMap: Record<number, number>): string | undefined {
  if (!body || !Object.keys(idMap).length) return body;
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed === "object" && typeof parsed.subject_id === "number" && parsed.subject_id < 0) {
      const realId = idMap[parsed.subject_id];
      if (realId) {
        parsed.subject_id = realId;
        return JSON.stringify(parsed);
      }
    }
  } catch {}
  return body;
}

export function extractCreatedRealId(path: string, data: any): number | null {
  if (!data || typeof data !== "object") return null;
  for (const key of ["subject", "goal", "expense", "session", "recurring", "habit", "timetable"]) {
    const id = Number(data[key]?.id);
    if (Number.isFinite(id) && id > 0) return id;
  }
  if (path.startsWith("/api/goals") && Number(data.id) > 0) return Number(data.id);
  return null;
}

export function invalidationPrefixesForPath(path: string): string[] {
  if (path.startsWith("/api/sessions")) return ["dash", "stats", "sessions", "subjects", "dsa", "webdev", "shop", "smartplan", "streak"];
  if (path.startsWith("/api/subjects")) return ["subjects", "dash", "stats", "smartplan", "sessions", "timetables"];
  if (path.startsWith("/api/timetables")) return ["timetables"];
  if (path.startsWith("/api/goals")) return ["dash", "goals", "stats"];
  if (path.startsWith("/api/streak") || path.startsWith("/api/transfer")) return ["dash", "stats", "streak"];
  if (path.startsWith("/api/expenses/recurring")) return ["recurring", "expenses"];
  if (path.startsWith("/api/expenses")) return ["expenses", "recurring"];
  if (path.startsWith("/api/dsa")) return ["dsa", "stats", "dash"];
  if (path.startsWith("/api/webdev")) return ["webdev", "stats", "dash"];
  if (path.startsWith("/api/shop")) return ["shop", "dash", "stats", "streak"];
  if (path.startsWith("/api/settings") || path.startsWith("/api/account")) return ["settings", "dash", "smartplan"];
  if (path.startsWith("/api/habits")) return ["habits", "dash"];
  if (path.startsWith("/api/planner")) return ["planner", "dash"];
  if (path.startsWith("/api/notifications")) return ["notifications"];
  if (path.startsWith("/api/dpdp")) return ["dpdp"];
  if (path.startsWith("/api/admin/settings")) return ["admin", "features", "smartplan"];
  if (path.startsWith("/api/admin")) return ["admin"];
  return [];
}

/** Apply an optimistic local update to DSA / WebDev roadmap payload when offline. */
export function applyRoadmapOptimistic(prev: any, method: string, payload: any): any {
  if (!prev || !Array.isArray(prev.topics)) return prev;
  let topics = prev.topics.map((t: any) => ({ ...t }));

  if (method === "POST") {
    if (payload?.action === "reset") {
      topics = topics.map((t: any) => ({ ...t, status: "todo", lecture_idx: 0 }));
      return {
        ...prev,
        topics,
        done: 0,
        current: topics[0]?.key || null,
      };
    }
    if (payload?.action === "complete_above" && payload?.key) {
      const idx = topics.findIndex((t: any) => t.key === payload.key);
      if (idx > 0) {
        for (let i = 0; i < idx; i++) topics[i].status = "done";
      }
    }
  } else if (payload?.key) {
    const target = topics.find((t: any) => t.key === payload.key);
    if (target) {
      if (payload.status !== undefined) {
        if (payload.status === "doing") {
          for (const t of topics) {
            if (t.status === "doing" && t.key !== target.key) t.status = "todo";
          }
        }
        target.status = payload.status;
      }
      if (payload.lecture_idx !== undefined) {
        const len = Array.isArray(target.lectures) ? target.lectures.length : 0;
        const nextIdx = Math.max(0, len > 0 ? Math.min(len, Math.round(Number(payload.lecture_idx) || 0)) : Math.round(Number(payload.lecture_idx) || 0));
        target.lecture_idx = nextIdx;
        if (len > 0 && nextIdx >= len) {
          target.status = "done";
        } else if (nextIdx > 0 && (len === 0 || nextIdx < len)) {
          for (const t of topics) {
            if (t.status === "doing" && t.key !== target.key) t.status = "todo";
          }
          target.status = "doing";
        }
      }
      if (target.status === "done" && !topics.some((t: any) => t.status === "doing")) {
        const nextTodo = topics.find((t: any) => t.status === "todo");
        if (nextTodo) nextTodo.status = "doing";
      }
    }
  }

  const done = topics.filter((t: any) => t.status === "done").length;
  const currentTopic = topics.find((t: any) => t.status === "doing") || topics.find((t: any) => t.status !== "done") || null;
  return {
    ...prev,
    topics,
    done,
    current: currentTopic?.key || null,
  };
}
