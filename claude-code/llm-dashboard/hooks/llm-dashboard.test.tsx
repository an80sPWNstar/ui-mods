import { expect, test } from 'claude-code/testing'

import { bandSegments, bar, parseSlots, slotRow, slotTps, speedColor, borderColor, COLORS, comfyItem, cpuItem, ctxShort, describeServer, isServing, shortModel } from './dashboard-core'

const QWEN = {
  state: 'idle', model: 'Qwen4-35B-A3B', tps: 0, ctx_used_pct: 0, down_reason: null,
  summary: { activity_pct: 0, temp_avg_c: 39, vram_pct: 92, vram_used_gb: 73.7, vram_total_gb: 80 },
  gpus: [{ index: 0, util_pct: 0, temp_c: 37 }, { index: 1, util_pct: 50, temp_c: 38 }],
}
const GEMMA = {
  state: 'generating', model: 'Gemma4-26B-A4B-QAT-Q4', tps: 41.26, ctx_used_pct: 7, down_reason: null,
  summary: { activity_pct: 88, temp_avg_c: 61, vram_pct: 97, vram_used_gb: 23.3, vram_total_gb: 24 },
  gpus: [{ index: 3, util_pct: 88, temp_c: 61 }],
}
const RTX_DOWN = {
  state: 'down', model: null, down_reason: 'not_loaded',
  summary: { activity_pct: 2, temp_avg_c: 28, vram_pct: 25 }, gpus: [],
}

const QSLOTS = [{ id: 0, used: 95, total: 491520, busy: false, decoded: 0, tps: null }, { id: 1, used: 14990, total: 491520, busy: true, decoded: 990, tps: null }]
const GSLOTS = [{ id: 0, used: 17374, total: 262144, busy: false, decoded: 0, tps: null }]
const RAW_QSLOTS = [
  { id: 0, n_ctx: 491520, is_processing: false, n_prompt_tokens: 95, next_token: { n_decoded: 0 } },
  { id: 1, n_ctx: 491520, is_processing: true, n_prompt_tokens: 14000, next_token: { n_decoded: 990 } },
]
const RAW_GSLOTS = [{ id: 0, n_ctx: 262144, is_processing: false, n_prompt_tokens: 17374, next_token: { n_decoded: 0 } }]

test('parseSlots', () => {
  expect(parseSlots(RAW_QSLOTS)).toEqual(QSLOTS)
  expect(parseSlots([{ id: 1, n_ctx: 491520, is_processing: true, n_prompt_tokens: 14000, next_token: [{ n_decoded: 990 }] }])).toEqual([QSLOTS[1]])
  expect(parseSlots(null)).toEqual([])
  expect(parseSlots({ error: 'x' })).toEqual([])
  expect(parseSlots([{ id: 3, n_ctx: 0 }, { n_ctx: 4096 }])).toEqual([{ id: 1, used: 0, total: 4096, busy: false, decoded: 0, tps: null }])
  expect(describeServer('tesla', 8082, GEMMA, GSLOTS).ctxSize).toBe('256k')
  expect(describeServer('rtx', 8080, null, []).slots).toEqual([])
})

const text = (segs: { text: string }[]) => segs.map(s => s.text).join('')

test('short names', () => {
  expect(shortModel('Qwen4-35B-A3B')).toBe('Qwen4 35B')
  expect(shortModel('Gemma4-26B-A4B-QAT-Q4')).toBe('Gemma4 26B')
  expect(shortModel('Qwen3.8-27B-Q8')).toBe('Qwen3.8 27B')
  expect(shortModel('mystery')).toBe('mystery')
  expect(shortModel('')).toBe('')
  expect(ctxShort(491520)).toBe('480k')
  expect(ctxShort(262144)).toBe('256k')
  expect(ctxShort(512)).toBe('512')
})

test('bar', () => {
  expect(bar(0.5, 10)).toEqual(['▰▰▰▰▰', '▱▱▱▱▱'])
  expect(bar(null, 4)).toEqual(['', '▱▱▱▱'])
  expect(bar(1.7, 3)).toEqual(['▰▰▰', ''])
  expect(bar(-1, 3)).toEqual(['', '▱▱▱'])
})

test('describeServer: idle Qwen with context size', () => {
  const v = describeServer('tesla', 8080, QWEN, QSLOTS)
  expect(v.model).toBe('Qwen4 35B')
  expect(v.ctxSize).toBe('2×480k')
  expect(v.slots).toEqual(QSLOTS)
  expect(v.port).toBe(8080)
  expect(v.state).toBe('idle')
  expect(v.vramGb).toBe('73.7/80 G')
  expect(v.activityPct).toBe(0)
  expect(v.tempC).toBe(39)
  expect(v.vramPct).toBe(92)
  expect(v.ctxUsed).toBe('0%')
  expect(v.tps).toBe('0 tok/s')
  expect(v.gpus).toEqual([{ name: 'GPU0', util: 0, temp: 37 }, { name: 'GPU1', util: 50, temp: 38 }])
})

test('describeServer: generating, unreadable, and the every-state rules', () => {
  const g = describeServer('tesla', 8082, GEMMA, [])
  expect(g.ctxSize).toBe('')
  expect(g.detail).toBe('41.3 tok/s')
  expect(g.tps).toBe('41 tok/s')
  expect(g.color).toBe(COLORS.cyan)
  const off = describeServer('rtx', 8080, null, [])
  expect(off.state).toBe('offline')
  expect(off.model).toBe('')
  expect(off.gpus).toEqual([])
  expect(off.ctxUsed).toBe('–')
  expect(describeServer('t', 1, { state: 'reading', prompt_progress: 0.456 }, []).detail).toBe('46%')
  expect(describeServer('t', 1, { state: 'stalled', since_last_token_s: 7 }, []).detail).toBe('no token 7s')
  expect(describeServer('t', 1, { state: 'down', down_reason: 'hung' }, []).detail).toBe('probably hung')
  expect(describeServer('t', 1, { state: 'weird' }, []).state).toBe('idle')
  expect(describeServer('t', 1, { state: 'idle' }, []).gpu).toBe('–')
})

test('isServing hides no-model and unreadable servers only', () => {
  expect(isServing(describeServer('tesla', 8080, QWEN, QSLOTS))).toBe(true)
  expect(isServing(describeServer('rtx', 8080, RTX_DOWN, []))).toBe(false)
  expect(isServing(describeServer('rtx', 8080, null, []))).toBe(false)
  expect(isServing(describeServer('rtx', 8080, { ...RTX_DOWN, down_reason: 'exited' }, []))).toBe(true)
})

test('band lists both tesla models with short name and context', () => {
  const list = [describeServer('tesla', 8080, QWEN, QSLOTS), describeServer('tesla', 8082, GEMMA, GSLOTS)]
  expect(text(bandSegments(list))).toBe(
    'tesla Qwen4 35B 2×480k ○ Idle · GPU 0% · 39°C · VRAM 92%  │  tesla Gemma4 26B 256k ● Generating 41.3 tok/s · GPU 88% · 61°C · VRAM 97%',
  )
  expect(borderColor(list)).toBe(COLORS.cyan)
  expect(borderColor([list[0]!])).toBe(COLORS.muted)
  expect(borderColor([describeServer('a', 1, null, [])])).toBe(COLORS.red)
})

test('comfy items', () => {
  expect(text(comfyItem({ port: 8190, up: true, running: 0, pending: 0 }))).toBe('● 8190')
  expect(text(comfyItem({ port: 8192, up: true, running: 1, pending: 3 }))).toBe('● 8192 ▶1+3')
  expect(text(comfyItem({ port: 8193, up: true, running: 1, pending: 0 }))).toBe('● 8193 ▶1')
  expect(text(comfyItem({ port: 8191, up: false, running: 0, pending: 0 }))).toBe('● 8191')
  expect([
    comfyItem({ port: 8190, up: true, running: 0, pending: 0 })[0]!.color,
    comfyItem({ port: 8192, up: true, running: 1, pending: 3 })[0]!.color,
    comfyItem({ port: 8191, up: false, running: 0, pending: 0 })[0]!.color,
  ]).toEqual([COLORS.orange, COLORS.green, COLORS.red])
})

test('cpu items', () => {
  expect(text(cpuItem({ name: 'embed', up: true, busy: true }))).toBe('● embed')
  expect(text(cpuItem({ name: 'tts', up: false, busy: false }))).toBe('● tts')
  expect([
    cpuItem({ name: 'embed', up: true, busy: true })[0]!.color,
    cpuItem({ name: 'whisper', up: true, busy: false })[0]!.color,
    cpuItem({ name: 'tts', up: false, busy: false })[0]!.color,
  ]).toEqual([COLORS.green, COLORS.orange, COLORS.red])
})

test('slotTps', () => {
  expect(slotTps({ decoded: 900, at: 0 }, 990, 3000, true)).toBe(30)
  expect(slotTps(undefined, 990, 3000, true)).toBe(null)
  expect(slotTps({ decoded: 900, at: 0 }, 990, 3000, false)).toBe(null)
  expect(slotTps({ decoded: 900, at: 0 }, 40, 3000, true)).toBe(null)
  expect(slotTps({ decoded: 990, at: 0 }, 990, 3000, true)).toBe(null)
  expect(slotTps({ decoded: 900, at: 3000 }, 990, 3000, true)).toBe(null)
})

test('slotRow: CTXn, bar, used/size, then the speed at the far right in a fixed column', () => {
  const busy = { id: 1, used: 14990, total: 491520, busy: true, decoded: 990, tps: 23.6 }
  const starting = { id: 2, used: 5000, total: 491520, busy: true, decoded: 0, tps: null }
  const idle = { id: 0, used: 95, total: 491520, busy: false, decoded: 0, tps: null }
  expect(text(slotRow(busy, 34))).toMatch(/^CTX1 [▰▱]{8} 15k\/480k  24 tok\/s$/)
  expect(text(slotRow(starting, 34))).toMatch(/^CTX2 [▰▱]{8}  5k\/480k {6}busy$/)
  expect(text(slotRow(idle, 34))).toMatch(/^CTX0 [▰▱]{8}  95\/480k$/)
  expect(text(slotRow(busy, 26))).toBe('CTX1  15k/480k  24 tok/s')
  const speed = slotRow(busy, 34).find(g => g.text.includes('tok/s'))!
  expect(speed.color).toBe(COLORS.amber)
  expect(speed.bold).toBe(true)
  expect(slotRow(busy, 34)[1]!.color).toBe(COLORS.green)
  expect(slotRow(idle, 34)[1]!.color).toBe(COLORS.violet)
})

test('speedColor: red <= 19, yellow 20-49, silver >= 50', () => {
  expect([speedColor(19.4), speedColor(19.6), speedColor(49.4), speedColor(49.6), speedColor(126)])
    .toEqual([COLORS.red, COLORS.amber, COLORS.amber, COLORS.silver, COLORS.silver])
})
// ---- hooks, with the engine stood in for ----

const AGENT_TESLA = 'http://192.168.50.70:3080/__gpu/tesla'
const AGENT_RTX = 'http://127.0.0.1:8097'

function answer(url: string): { status: number; ok: boolean; headers: {}; text: string } {
  const ok = (body: unknown) => ({ status: 200, ok: true, headers: {}, text: JSON.stringify(body) })
  if (url === AGENT_TESLA + '/servers') return ok([{ port: 8080, model: 'Qwen4-35B-A3B' }, { port: 8082, model: 'Gemma4-26B-A4B-QAT-Q4' }])
  if (url === AGENT_TESLA + '/stats?port=8080') return ok(QWEN)
  if (url === AGENT_TESLA + '/stats?port=8082') return ok(GEMMA)
  if (url === 'http://192.168.50.70:8080/slots') return ok(RAW_QSLOTS)
  if (url === 'http://192.168.50.70:8082/slots') return ok(RAW_GSLOTS)
  if (url === AGENT_RTX + '/servers') return ok([])
  if (url.startsWith('http://192.168.50.70:3080/__gallery-api/status')) {
    return ok({ instances: [{ port: 8190, up: true, running: 0, pending: 0 }, { port: 8192, up: true, running: 1, pending: 2 }] })
  }
  if (url === 'http://192.168.50.70:8095/health' || url === 'http://192.168.50.70:9000/health') return ok({ status: 'ok' })
  if (url === 'http://192.168.50.70:8095/slots') return ok([{ id: 0, is_processing: true }, { id: 1, is_processing: false }])
  return { status: 404, ok: false, headers: {}, text: '' }
}

function engine(on: any, panes: { id: string; isPlaced: boolean; isShown: boolean }[], opened: string[] = []) {
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('clock.every', () => new Promise(() => {}))
  on('clock.now', () => ({ value: Date.now() }))
  on('command.register', () => ({ value: { command: 'show-dashboard' } }))
  on('ui.open', (_: unknown, e: any) => {
    opened.push(e.id)
    return { value: { isPlaced: panes.length > 0 } }
  })
  on('ui.panes', () => ({ value: panes }))
  on('http.fetch', (_: unknown, e: any) => ({ value: answer(e.url) }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
}

const BAND = {
  plugin: 'llm-dashboard',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 160, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const PANE = {
  plugin: 'llm-dashboard',
  component: 'Pane',
  requestId: 'llm-dashboard',
  props: { title: 'LLM Dashboard', isFocused: false, bodyColumns: 34, placement: 'dock', scroll: { offset: 0, bodyRows: 60 }, view: {} },
} as const

test('band shows both tesla models while the pane is not placed', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /tesla Qwen4 35B 2×480k ○ Idle/ })) != null).toBe(true)
  expect((await ui.find({ type: 'Text', text: /tesla Gemma4 26B 256k ● Generating/ })) != null).toBe(true)
  expect((await ui.find({ type: 'Text', text: /rtx/ })) == null).toBe(true)
  await ui.unmount()
})

test('band steps aside while the pane is shown', async ($, on) => {
  engine(on, [{ id: 'llm-dashboard', isPlaced: true, isShown: true }])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('band yields to a survey', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, hasSurvey: true }, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('pane shows a card per model, the ComfyUI ports and the CPU models', async ($, on) => {
  engine(on, [{ id: 'llm-dashboard', isPlaced: true, isShown: true }])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  for (const re of [
    /TESLA Qwen4 35B 2×480k/, /^CTX0 ▰*▱+ +95\/480k$/, /^CTX1 ▰*▱+ +15k\/480k +busy$/, /^CTX0 ▰*▱+ +17k\/256k$/, /TESLA Gemma4 26B 256k/, /^○ Idle$/, /^● Generating$/,
    /ACTIVITY 88%/, /AVG TEMP 61°C/, /VRAM 92% 73\.7\/80 G/, /GPU1 ▰+▱+ 38°/,
    /^● 8190$/, /^● 8192 ▶1\+2$/, /^● embed$/, /^● whisper$/, /^● tts$/,
  ]) {
    expect([re.source, (await ui.find({ type: 'Text', text: re })) != null]).toEqual([re.source, true])
  }
  expect((await ui.find({ type: 'Text', text: /RTX/ })) == null).toBe(true)
  expect((await ui.find({ type: 'Text', text: /ctx \d+%/ })) == null).toBe(true)
  expect((await ui.find({ type: 'Text', text: /SLOT/ })) == null).toBe(true)
  const card = JSON.stringify(await ui.find({ type: 'Box', text: /TESLA Qwen4/ }))
  expect(card.indexOf('GPU1') < card.indexOf('ACTIVITY') && card.indexOf('ACTIVITY') < card.indexOf('CTX0')).toBe(true)
  expect(card.indexOf('AVG TEMP') < card.indexOf('ACTIVITY')).toBe(true)
  expect(card.indexOf('VRAM') < card.indexOf('AVG TEMP')).toBe(true)
  // The card's text is flattened: a blank spacer line shows as one space between sections.
  expect(card.includes('"marginBottom":2')).toBe(true)
  expect([card.includes('Idle VRAM'), card.includes('° ACTIVITY'), card.includes('▱AVG TEMP')]).toEqual([true, true, true])
  // Two columns side by side: COMFY (ports) on the left, CPU (models) on the right.
  const bottom = JSON.stringify(await ui.find({ type: 'Box', text: /COMFY.*CPU/ }))
  expect([bottom.includes('"flexDirection":"row"'), (bottom.match(/"width":"50%"/g) ?? []).length]).toEqual([true, 2])
  expect(bottom.indexOf('8192') < bottom.indexOf('CPU') && bottom.indexOf('CPU') < bottom.indexOf('embed')).toBe(true)
  await ui.unmount()
})

test('/show-dashboard opens the pane', async ($, on) => {
  engine(on, [])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'show-dashboard', args: '' } as any))?.text).toBe('Dashboard opened.')
})

test('/show-dashboard opens a pane that is waiting unseated', async ($, on) => {
  engine(on, [{ id: 'llm-dashboard', isPlaced: false, isShown: false }])
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'show-dashboard', args: '' } as any))?.text).toBe('Dashboard opened.')
})

test('/show-dashboard closes the pane when it is open', async ($, on) => {
  engine(on, [{ id: 'llm-dashboard', isPlaced: true, isShown: true }])
  const closed: string[] = []
  on('ui.close', (_: unknown, e: any) => {
    closed.push(e.id)
    return { value: undefined }
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect((await $.command.run({ command: 'show-dashboard', args: '' } as any))?.text).toBe('Dashboard closed.')
  expect(closed).toEqual(['llm-dashboard'])
})

// ---- /show-row: hide or show the row, remembered across sessions ----

function storeStub(on: any, saved: Record<string, unknown>) {
  on('store.get', (_: unknown, e: any) => ({ value: saved[e.key] }))
  on('store.set', (_: unknown, e: any) => {
    saved[e.key] = e.value
    return { value: undefined }
  })
}

const bandShown = async (ui: any) => (await ui.find({ type: 'Text', text: /Qwen4 35B 2×480k/ })) != null

test('/show-row hides the row and shows it again', async ($, on) => {
  const opened: string[] = []
  engine(on, [], opened)
  const saved: Record<string, unknown> = {}
  storeStub(on, saved)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  opened.length = 0

  let ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await bandShown(ui)).toBe(true)
  await ui.unmount()

  expect((await $.command.run({ command: 'show-row', args: '' } as any))?.text).toBe('Dashboard row hidden. Type /show-row to show it again.')
  expect(saved.bandOff).toBe(true)
  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await bandShown(ui)).toBe(false)
  await ui.unmount()

  expect((await $.command.run({ command: 'show-row', args: '' } as any))?.text).toBe('Dashboard row shown.')
  expect(saved.bandOff).toBe(false)
  ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await bandShown(ui)).toBe(true)
  await ui.unmount()

  expect(opened).toEqual([])
})

test('a band hidden in an earlier session stays hidden', async ($, on) => {
  engine(on, [])
  storeStub(on, { bandOff: true })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await bandShown(ui)).toBe(false)
  await ui.unmount()
})
test('a new session opens no pane until /show-dashboard', async ($, on) => {
  const opened: string[] = []
  engine(on, [], opened)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(opened).toEqual([])
  await $.command.run({ command: 'show-dashboard', args: '' } as any)
  expect(opened).toEqual(['llm-dashboard'])
})

test('the desktop draws the pane with skin buttons and native rows', async ($, on) => {
  engine(on, [{ id: 'llm-dashboard', isPlaced: true, isShown: true }])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /Classic/ })) != null).toBe(true)
  expect((await ui.find({ type: 'Text', text: /guiHTOP/ })) != null).toBe(true)
  expect((await ui.find({ type: 'Text', text: /Qwen4 35B/ })) != null).toBe(true)
  await ui.unmount()
})

test('the desktop guiHTOP button switches the skin', async ($, on) => {
  engine(on, [{ id: 'llm-dashboard', isPlaced: true, isShown: true }])
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await $.ui.press({ plugin: 'llm-dashboard', key: 'skin-htop', requestId: 'llm-dashboard', surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /QWEN4 35B/ })) != null).toBe(true)
  await $.ui.press({ plugin: 'llm-dashboard', key: 'skin-classic', requestId: 'llm-dashboard', surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /QWEN4 35B/ })) == null).toBe(true)
  await ui.unmount()
})
