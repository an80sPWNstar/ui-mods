import { expect, test } from 'claude-code/testing'

import { logFile, notesFolder, nudgeText, percentOfLimit, pinnedPath, shouldNudge } from './core'

declare const setTimeout: (f: (v?: unknown) => void, ms: number) => unknown

const SID = 'e71fbdd0-df61-40a8-9c00-48e82a2d1bcc'
const MSGS = [{ role: 'user', text: 'summary', toolUses: [] }] as any
const FOLDER = 'C:/Users/you/.claude-shared'
const PATH = FOLDER + '/pinned/' + SID + '.md'

test('percentOfLimit', () => {
  expect(percentOfLimit(90000, 100000, 200000)).toBe(90)
  expect(percentOfLimit(89999, 100000, 200000)).toBe(89)
  expect(percentOfLimit(90000, undefined, 200000)).toBe(45)
  expect(percentOfLimit(undefined, 100000, 200000)).toBe(null)
  expect(percentOfLimit(5, undefined, undefined)).toBe(null)
  expect(percentOfLimit(5, 0, 0)).toBe(null)
})

test('shouldNudge', () => {
  expect(shouldNudge(90, false)).toBe(true)
  expect(shouldNudge(97, false)).toBe(true)
  expect(shouldNudge(89, false)).toBe(false)
  expect(shouldNudge(95, true)).toBe(false)
  expect(shouldNudge(null, false)).toBe(false)
})

test('pinnedPath and nudgeText', () => {
  expect(pinnedPath(FOLDER, SID)).toBe(PATH)
  expect(pinnedPath('', SID)).toBe(null)
  expect(notesFolder(' C:/Users/you/.claude-shared\\ ')).toBe(FOLDER)
  expect(notesFolder(undefined)).toBe('')
  expect(logFile(FOLDER)).toBe(FOLDER + '/logs/compact-nudge.log')
  expect(logFile('')).toBe(null)
  expect(nudgeText(92, null).includes('a short notes file for this session')).toBe(true)
  const t = nudgeText(91, PATH)
  expect(t.includes('91%')).toBe(true)
  expect(t.includes(PATH)).toBe(true)
  expect(t.includes('auto-compact')).toBe(true)
})

// ---- hooks, with the engine stood in for ----

function engine(on: any, state: { now: number; tokens: number; submits: any[]; writes: string[] }) {
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('session.compact', () => ({ messages: MSGS }))
  on('session.id', () => ({ value: SID }))
  on('clock.now', () => ({ value: state.now }))
  on('session.usage', () => ({
    value: { startedAt: 0, rateLimits: [], context: { tokens: state.tokens, window: 1000000, breakdown: { autoCompactThreshold: 100000 } } },
  }))
  on('prompt.submit', (_: unknown, e: any) => {
    state.submits.push(e)
    return { text: e.text }
  })
  on('fs.read', () => ({ value: '' }))
  on('fs.write', (_: unknown, e: any) => {
    state.writes.push(JSON.stringify(e))
    return { value: {} }
  })
}

const BASH = { tool: 'Bash', input: { command: 'ls' } } as any
const noteOf = (r: any): string => (r?.context ?? []).join('\n')

test('nudges once at 90% on a tool result, re-arms after a compaction', { options: { folder: FOLDER } }, async ($, on) => {
  const st = { now: 100000, tokens: 50000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(noteOf(await $.tool.call(BASH))).toBe('')

  st.now += 20000
  st.tokens = 91000
  const hit = noteOf(await $.tool.call(BASH))
  expect(hit.includes(PATH)).toBe(true)
  expect(hit.includes('91%')).toBe(true)

  st.now += 20000
  st.tokens = 95000
  expect(noteOf(await $.tool.call(BASH))).toBe('')

  await $.session.compact({ trigger: 'auto', messages: MSGS } as any)
  st.now += 20000
  st.tokens = 92000
  expect(noteOf(await $.tool.call(BASH)).includes('92%')).toBe(true)
  expect(st.submits.length).toBe(0)
})

test('subagent tool calls get no note', async ($, on) => {
  const st = { now: 100000, tokens: 99000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(noteOf(await $.tool.call({ ...BASH, agentId: 'a1' }))).toBe('')
})

test('tool-call checks are spaced 15 s apart', async ($, on) => {
  const st = { now: 100000, tokens: 10000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call(BASH)
  st.now += 5000
  st.tokens = 99000
  expect(noteOf(await $.tool.call(BASH))).toBe('')
})

test('turn end sends the nudge as a prompt', async ($, on) => {
  const st = { now: 100000, tokens: 93000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  on('turn.complete', () => ({ text: 'done' }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.turn.complete({ answer: 'done', reason: 'completed', durationMs: 1 } as any)
  await new Promise(r => setTimeout(r, 50))
  expect(st.submits.length).toBe(1)
  expect(st.submits[0].text.includes('93%')).toBe(true)
})

test('compaction is never skipped', async ($, on) => {
  const st = { now: 100000, tokens: 10000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const r: any = await $.session.compact({ trigger: 'auto', messages: MSGS } as any)
  expect(r.skip).toBe(undefined)
  expect(Array.isArray(r.messages)).toBe(true)
})

test('session start is logged with the surface', { options: { folder: FOLDER } }, async ($, on) => {
  const st = { now: 100000, tokens: 10000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: false })
  await new Promise(r => setTimeout(r, 50))
  expect(st.writes.some(w => w.includes('compact-nudge.log') && w.includes('surface=desktop') && w.includes(SID))).toBe(true)
})

test('with no folder set, notes go to <home>/.claude-shared', async ($, on) => {
  const st = { now: 100000, tokens: 91000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  on('env.get', (_: unknown, e: any) => ({ value: e.name === 'USERPROFILE' ? 'C:\\Users\\you' : undefined }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  const r = await $.tool.call(BASH)
  expect(noteOf(r).includes('C:/Users/you/.claude-shared/pinned/' + SID + '.md')).toBe(true)
})

test('with no folder and no home, the nudge names no path and nothing is logged', async ($, on) => {
  const st = { now: 100000, tokens: 91000, submits: [] as any[], writes: [] as string[] }
  engine(on, st)
  on('env.get', () => ({ value: undefined }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  const r = await $.tool.call(BASH)
  expect(noteOf(r).includes('a short notes file for this session')).toBe(true)
  expect(st.writes.length).toBe(0)
})
