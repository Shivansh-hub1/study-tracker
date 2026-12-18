export type TimerSplit = {
  completedMs: number;
  leftMs: number;
  completedSec: number;
  leftSec: number;
  canSplit: boolean;
};

/**
 * Split an in-progress timed session into completed duration to log and remaining
 * duration to restart as a fresh session, preserving completedMs + leftMs === totalMs.
 */
export function computeTimerSplit(
  totalMs: number,
  remainingMs: number,
  minLogMs = 10_000
): TimerSplit {
  const safeTotal = Math.max(0, Math.round(Number(totalMs) || 0));
  const leftMs = Math.max(0, Math.min(safeTotal, Math.round(Number(remainingMs) || 0)));
  const completedMs = safeTotal - leftMs;
  return {
    completedMs,
    leftMs,
    completedSec: Math.round(completedMs / 1000),
    leftSec: Math.ceil(leftMs / 1000),
    canSplit: completedMs >= minLogMs && leftMs >= 1000,
  };
}
