import type { ComfyPort, CpuSvc, ServerView, SlotView } from './view-types'

// One coloured run of text.
export type Seg = { text: string; color: string; bold?: boolean }

// The JSON a gpu-stats agent answers at /stats?port=N. Every field may be missing.
export type Stats = {
  state?: string
  model?: string | null
  tps?: number
  prompt_progress?: number
  since_last_token_s?: number
  ctx_used_pct?: number
  down_reason?: string | null
  summary?: {
    activity_pct?: number
    temp_avg_c?: number
    vram_pct?: number
    vram_used_gb?: number
    vram_total_gb?: number
  }
  gpus?: { index: number; util_pct?: number; temp_c?: number }[]
}

export const COLORS = {
  cyan: '#22d3ee',
  amber: '#fbbf24',
  violet: '#a78bfa',
  red: '#f87171',
  green: '#4ade80',
  orange: '#fb923c',
  silver: '#d7dee8',
  text: '#e2e8f0',
  muted: '#94a3b8',
  sep: '#334155',
}

// base: the agent's URL prefix; host: where the box's llama servers listen.
export const AGENTS = [
  { box: 'tesla', base: 'http://192.168.50.70:3080/__gpu/tesla', host: '192.168.50.70' },
  { box: 'rtx', base: 'http://127.0.0.1:8097', host: '127.0.0.1' },
] as const

export const COMFY_URL = 'http://192.168.50.70:3080/__gallery-api/status'

// Models tesla serves on its CPU: health answers 200 while up; slots (llama.cpp) says busy.
export const CPU_SERVICES = [
  { name: 'embed', health: 'http://192.168.50.70:8095/health', slots: 'http://192.168.50.70:8095/slots' },
  { name: 'whisper', health: 'http://192.168.50.70:9000/health', slots: null },
  { name: 'tts', health: 'http://192.168.50.70:8880/health', slots: null },
] as const

// Returns v when it is a finite number, else null.
export function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

// 'Qwen4-35B-A3B' -> 'Qwen4 35B'.
export function shortModel(name: string): string {
  const parts = name.split('-')
  const family = parts[0]
  const size = parts.find(p => /^\d+(\.\d+)?B$/i.test(p))
  return size ? family + ' ' + size : name
}

// 491520 -> '480k'.
export function ctxShort(n: number): string {
  return n >= 1024 ? `${Math.round(n / 1024)}k` : String(n)
}

// Turns a /slots answer into SlotViews; anything else gives [].
export function parseSlots(raw: unknown): SlotView[] {
  if (!Array.isArray(raw)) return []
  const out: SlotView[] = []
  raw.forEach((x: any, i: number) => {
    const total = num(x?.n_ctx) ?? 0
    if (total <= 0) return
    // Newer llama.cpp sends next_token as a one-item list; older ones as an object.
    const nt = Array.isArray(x?.next_token) ? x.next_token[0] : x?.next_token
    const decoded = num(nt?.n_decoded) ?? 0
    out.push({
      id: num(x?.id) ?? i,
      used: (num(x?.n_prompt_tokens) ?? 0) + decoded,
      total,
      busy: x?.is_processing === true,
      decoded: decoded,
      tps: null,
    })
  })
  return out
}

// A bar of `width` cells for a fraction from 0 to 1: [filled part, empty part].
export function bar(frac: number | null, width: number): [string, string] {
  const filled = frac === null ? 0 : Math.round(Math.min(1, Math.max(0, frac)) * width)
  return ['▰'.repeat(filled), '▱'.repeat(width - filled)]
}

// Tokens a second for one slot from two readings of its n_decoded taken at `prev.at` and `at` (ms).
// null when the slot is not busy, there is no earlier reading, n_decoded did not grow, or no time passed.
export function slotTps(prev: { decoded: number; at: number } | undefined, decoded: number, at: number, busy: boolean): number | null {
  if (!busy || !prev || decoded <= prev.decoded || at <= prev.at) return null
  return ((decoded - prev.decoded) * 1000) / (at - prev.at)
}

// A slot's speed colour: red at 19 tok/s or less, yellow at 20-49, silver at 50 or more.
export function speedColor(tps: number): string {
  const r = Math.round(tps)
  return r <= 19 ? COLORS.red : r < 50 ? COLORS.amber : COLORS.silver
}

// The pane row for one slot, fitted to `width` columns: CTXn, context bar (left out when too narrow),
// used/size, then the speed at the far right in a fixed column, so the bar keeps one length.
export function slotRow(s: SlotView, width: number): Seg[] {
  const label = ('CTX' + s.id).padEnd(5)
  const ctx = (ctxShort(s.used) + '/' + ctxShort(s.total)).padStart(9)
  const speed = (s.tps !== null ? Math.round(s.tps) + ' tok/s' : s.busy ? 'busy' : '').padStart(10)
  const barW = Math.min(Math.max(4, width - 22), width - 2 - label.length - ctx.length - speed.length)
  const segs: Seg[] = [{ text: label, color: COLORS.muted }]
  if (barW >= 2) {
    const [on, off] = bar(s.total > 0 ? s.used / s.total : null, barW)
    segs.push({ text: on, color: s.busy ? COLORS.green : COLORS.violet }, { text: off, color: COLORS.sep })
  }
  segs.push({ text: ctx, color: COLORS.muted })
  if (speed.trim()) segs.push({ text: speed, color: s.tps !== null ? speedColor(s.tps) : COLORS.muted, bold: s.tps !== null })
  return segs
}
// Turns one server's /stats answer into a ServerView. `stats` is null when it could not be read.
export function describeServer(box: string, port: number, stats: Stats | null, slots: SlotView[]): ServerView {
  const ctxSize = slots.length === 0 ? '' : slots.length === 1 ? ctxShort(slots[0]!.total) : slots.length + '×' + ctxShort(slots[0]!.total)

  if (stats === null) {
    return {
      box, port, model: '', ctxSize, state: 'offline', icon: '✕', label: 'Offline',
      detail: 'agent unreachable', color: COLORS.red, gpu: '–', temp: '–', vram: '–',
      vramGb: '', activityPct: null, tempC: null, vramPct: null, ctxUsed: '–', tps: '–', gpus: [],
      slots,
    }
  }

  const s = stats.summary ?? {}
  const model = shortModel(stats.model ?? '')
  const activityPct = num(s.activity_pct)
  const tempC = num(s.temp_avg_c)
  const vramPct = num(s.vram_pct)
  const gpu = activityPct !== null ? `${activityPct}%` : '–'
  const temp = tempC !== null ? `${tempC}°C` : '–'
  const vram = vramPct !== null ? `${vramPct}%` : '–'
  const usedGb = num(s.vram_used_gb)
  const totalGb = num(s.vram_total_gb)
  const vramGb = (usedGb !== null && totalGb !== null) ? `${usedGb}/${totalGb} G` : ''
  const ctxUsed = num(stats.ctx_used_pct) !== null ? `${stats.ctx_used_pct}%` : '–'
  const tps = num(stats.tps) !== null ? `${Math.round(stats.tps!)} tok/s` : '–'
  const gpus = (stats.gpus ?? []).map(g => ({ name: 'GPU' + g.index, util: num(g.util_pct), temp: num(g.temp_c) }))

  let state: ServerView['state']
  let icon: string
  let label: string
  let color: string
  let detail: string

  switch (stats.state) {
    case 'generating':
      state = 'generating'; icon = '●'; label = 'Generating'; color = COLORS.cyan
      detail = num(stats.tps) !== null ? `${stats.tps!.toFixed(1)} tok/s` : '– tok/s'
      break
    case 'reading':
      state = 'reading'; icon = '⋯'; label = 'Reading'; color = COLORS.violet
      detail = `${Math.round((num(stats.prompt_progress) ?? 0) * 100)}%`
      break
    case 'stalled':
      state = 'stalled'; icon = '‖'; label = 'Stalled'; color = COLORS.amber
      detail = `no token ${num(stats.since_last_token_s) ?? 0}s`
      break
    case 'loading':
      state = 'loading'; icon = '○'; label = 'Loading'; color = COLORS.amber
      detail = model
      break
    case 'down':
      state = 'down'; icon = '✕'; label = 'Down'; color = COLORS.red
      detail = stats.down_reason === 'exited' ? 'model exited'
        : stats.down_reason === 'hung' ? 'probably hung'
        : stats.down_reason === 'not_loaded' ? 'model not loaded'
        : 'no answer'
      break
    default:
      state = 'idle'; icon = '○'; label = 'Idle'; color = COLORS.muted
      detail = 'ready'
  }

  return {
    box, port, model, ctxSize, state, icon, label, detail, color,
    gpu, temp, vram, vramGb, activityPct, tempC, vramPct, ctxUsed, tps, gpus,
    slots,
  }
}

// False for a server with no model loaded or no readable stats.
export function isServing(v: ServerView): boolean {
  if (v.state === 'offline') return false
  if (v.state === 'down' && v.detail === 'model not loaded') return false
  return true
}

// The band's coloured runs, servers in the order given.
export function bandSegments(views: ServerView[]): Seg[] {
  const segs: Seg[] = []
  for (let i = 0; i < views.length; i++) {
    const v = views[i]!
    if (i > 0) segs.push({ text: '  │  ', color: COLORS.sep })
    segs.push({ text: v.box + ' ', color: COLORS.muted })
    if (v.model) {
      segs.push({ text: v.model, color: COLORS.text })
      if (v.ctxSize) segs.push({ text: ' ' + v.ctxSize, color: COLORS.muted })
      segs.push({ text: ' ', color: COLORS.text })
    }
    segs.push({ text: v.icon + ' ' + v.label, color: v.color })
    if (v.state === 'generating' || v.state === 'reading' || v.state === 'stalled' || v.state === 'down' || v.state === 'offline') {
      segs.push({ text: ' ' + v.detail, color: v.color })
    }
    if (v.state !== 'offline') {
      segs.push({ text: ' · ', color: COLORS.sep })
      segs.push({ text: 'GPU ', color: COLORS.muted })
      segs.push({ text: v.gpu, color: COLORS.cyan })
      segs.push({ text: ' · ', color: COLORS.sep })
      segs.push({ text: v.temp, color: COLORS.amber })
      segs.push({ text: ' · ', color: COLORS.sep })
      segs.push({ text: 'VRAM ', color: COLORS.muted })
      segs.push({ text: v.vram, color: COLORS.violet })
    }
  }
  return segs
}

// The band's border colour.
export function borderColor(views: ServerView[]): string {
  const active = views.find(v => v.state === 'generating' || v.state === 'reading' || v.state === 'stalled' || v.state === 'loading')
  if (active) return active.color
  if (views.length > 0 && views.every(v => v.state === 'down' || v.state === 'offline')) return COLORS.red
  return COLORS.muted
}

// One ComfyUI port for the pane's COMFY column: ● 8190 idle (green), ● 8192 ▶1+2 running and queued (cyan), ✕ 8191 down (red).
export function comfyItem(p: ComfyPort): Seg[] {
  if (!p.up) return [{ text: '● ', color: COLORS.red }, { text: String(p.port), color: COLORS.text }]
  if (p.running > 0 || p.pending > 0) return [{ text: '● ', color: COLORS.green }, { text: p.port + ' ▶' + p.running + (p.pending > 0 ? '+' + p.pending : ''), color: COLORS.text }]
  return [{ text: '● ', color: COLORS.orange }, { text: String(p.port), color: COLORS.text }]
}

// One CPU model for the pane's CPU column: ● name idle (green), busy (cyan), ✕ name down (red).
export function cpuItem(c: CpuSvc): Seg[] {
  return [{ text: '● ', color: !c.up ? COLORS.red : c.busy ? COLORS.green : COLORS.orange }, { text: c.name, color: COLORS.text }]
}
