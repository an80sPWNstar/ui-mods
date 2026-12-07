import type { Register } from 'claude-code'

import { CHECK_EVERY_MS, logFile, notesFolder, nudgeText, percentOfLimit, pinnedPath, REARM_BELOW, shouldNudge } from './core'

let nudged = false
let folder = ''
let lastCheck = 0

// Appends one line to the log in the notes folder (none when unset); never throws.
const log = async ($: any, line: string): Promise<void> => {
  const LOG_FILE = logFile(folder)
  if (!LOG_FILE) return
  try {
    let old = ''
    try { old = await $.fs.read(LOG_FILE) } catch {}
    await $.fs.write(LOG_FILE, old + new Date().toISOString() + ' ' + line + '\n')
  } catch {}
}

// Reads context use; returns the nudge text when one is due, else null. `force` skips the CHECK_EVERY_MS spacing.
const check = async ($: any, force: boolean): Promise<string | null> => {
  try {
    const now = await $.clock.now()
    if (!force && now - lastCheck < CHECK_EVERY_MS) return null
    lastCheck = now
    const u = await $.session.usage({ breakdown: 'summary' })
    const pct = percentOfLimit(u.context.tokens, u.context.breakdown?.autoCompactThreshold, u.context.window)
    if (pct !== null && pct < REARM_BELOW) nudged = false
    if (!shouldNudge(pct, nudged)) return null
    nudged = true
    const sid = await $.session.id()
    const path = pinnedPath(folder, sid)
    await log($, 'nudge session=' + sid + ' pct=' + pct)
    return nudgeText(pct as number, path)
  } catch {
    return null
  }
}

export const register: Register = (on, options) => {
  folder = notesFolder((options as any)?.folder)
  const configured = folder !== ''
  on('session.start', async ($, e, next) => {
    // No folder set: default to <home>/.claude-shared.
    if (!configured) {
      const home = (await $.env.get('USERPROFILE').catch(() => undefined)) ?? (await $.env.get('HOME').catch(() => undefined)) ?? ''
      folder = home ? notesFolder(home.split('\\').join('/')) + '/.claude-shared' : ''
    }
    nudged = false
    lastCheck = 0
    const result = await next(e)
    void log($, 'start session=' + (await $.session.id()) + ' surface=' + e.surface + ' interactive=' + e.isInteractive)
    return result
  })

  // A prompt cannot be submitted from inside a tool call, so the nudge rides on the tool result.
  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    if (e.agentId) return result
    const note = await check($, false)
    if (!note || result.deny !== undefined) return result
    return { ...result, context: [...(result.context ?? []), note] }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    const note = await check($, true)
    if (note) void $.prompt.submit({ text: note }).catch((err: unknown) => log($, 'submit failed ' + String(err)))
    return result
  })

  on('session.compact', async ($, e, next) => {
    if (!e.agentId) nudged = false
    return next(e)
  })
}