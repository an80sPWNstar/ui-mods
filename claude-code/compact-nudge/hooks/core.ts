// Nudge when context reaches this share of the auto-compact point.
export const THRESHOLD = 90
// Below this share the nudge re-arms (a compaction happened some other way).
export const REARM_BELOW = 50
// Least time between two checks started by tool calls.
export const CHECK_EVERY_MS = 15000

// The notes folder from the `folder` option, without a trailing slash; '' when unset.
export function notesFolder(folder: unknown): string {
  return typeof folder === 'string' ? folder.trim().replace(/[\\/]+$/, '') : ''
}

// The log file inside the notes folder, or null when no folder is set.
export function logFile(folder: string): string | null {
  return folder ? folder + '/logs/compact-nudge.log' : null
}

// Whole percent of `tokens` over the auto-compact threshold, or over the window when there is no threshold.
// null when tokens is missing or the limit is missing or not positive.
export function percentOfLimit(tokens: number | undefined, threshold: number | undefined, window: number | undefined): number | null {
  const limit = threshold ?? window
  if (typeof tokens !== 'number' || typeof limit !== 'number' || limit <= 0) return null
  return Math.floor((tokens * 100) / limit)
}

// True when a nudge is due.
export function shouldNudge(pct: number | null, nudged: boolean): boolean {
  return pct !== null && pct >= THRESHOLD && !nudged
}

// The pinned file for a session, or null when no folder is set.
export function pinnedPath(folder: string, sessionId: string): string | null {
  return folder ? folder + '/pinned/' + sessionId + '.md' : null
}

// The message Claude receives.
export function nudgeText(pct: number, path: string | null): string {
  const where = path ? `the session pinned file ${path}` : 'a short notes file for this session'
  return `Context is at ${pct}% of the auto-compact point. Before compaction, update ${where} with the current state: what is done, decisions made, open items and the next step (under 40 lines). Then carry on with the task.`
}