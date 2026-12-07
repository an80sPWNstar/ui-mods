// Shows each LLM box's GPU state in Orca's desktop status bar. Orca transpiles this file on load.
import type { OrcaWorkerApi } from 'orca/worker'

export const BOXES = [
  { box: 'tesla', item: 'gpu-tesla', url: 'http://192.168.50.70:3080/__gpu/tesla/stats?port=8080', hideWhenDown: false },
  { box: 'rtx', item: 'gpu-rtx', url: 'http://127.0.0.1:8097/stats?port=8080', hideWhenDown: true }
] as const

type BoxConfig = typeof BOXES[number]

interface BoxState {
  lastStats: any | null
  failingSince: number | null
  lastSent: string
  logError: boolean
}

let timer: ReturnType<typeof setInterval> | null = null
let states: Map<string, BoxState> = new Map()

const TOOLTIP_MAX = 256

function num(v: any): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

export function describeBox(
  box: { box: string; hideWhenDown: boolean },
  stats: any | null,
  failingSinceMs: number | null,
  nowMs: number
) {
  let text = `${box.box} `
  let tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger' = 'neutral'
  let tooltipLines: string[] = []
  let visible = true

  if (stats === null) {
    return {
      text: `${box.box} ✕ no agent`,
      tone: 'danger',
      tooltip: `${box.box}: GPU stats agent unreachable`,
      visible: !box.hideWhenDown
    }
  }

  const { state, tps, prompt_progress, since_last_token_s, model, ctx_used_pct, summary, gpus } = stats

  // Head by state
  if (state === 'generating') {
    const t = num(tps)
    text += t !== null ? `● ${t.toFixed(1)} t/s` : `● generating`
    tone = 'accent'
  } else if (state === 'reading') {
    const p = num(prompt_progress)
    text += p !== null ? `⋯ reading ${Math.round(p * 100)}%` : `⋯ reading`
    tone = 'accent'
  } else if (state === 'stalled') {
    const s = num(since_last_token_s)
    text += s !== null ? `‖ stalled ${s}s` : `‖ stalled`
    tone = 'warning'
  } else if (state === 'loading') {
    text += `○ loading`
    tone = 'warning'
  } else if (state === 'down') {
    text += `✕ down`
    tone = 'danger'
    visible = !box.hideWhenDown
  } else {
    text += `○ idle`
    tone = 'neutral'
  }

  // Summary append
  if (summary) {
    const act = num(summary.activity_pct)
    const tmp = num(summary.temp_avg_c)
    const v_pct = num(summary.vram_pct)
    if (act !== null) text += ` · GPU ${act}%`
    if (tmp !== null) text += ` · ${tmp}°C`
    if (v_pct !== null) text += ` · VRAM ${v_pct}%`
  }

  // Stale
  if (failingSinceMs !== null && nowMs - failingSinceMs >= 5000) {
    text += ` · stale`
    if (tone !== 'danger') tone = 'warning'
  }

  // Tooltip
  tooltipLines.push(`${box.box}: ${model ?? 'no model loaded'}`)
  if (num(ctx_used_pct) !== null) tooltipLines.push(`context used ${ctx_used_pct}%`)
  const v_used = num(summary?.vram_used_gb)
  const v_total = num(summary?.vram_total_gb)
  if (v_used !== null && v_total !== null) {
    tooltipLines.push(`VRAM ${v_used}/${v_total} GB`)
  }
  if (Array.isArray(gpus)) {
    for (const g of gpus) {
      const g_idx = num(g.index)
      const g_name = g.name ?? 'Unknown'
      const g_util = num(g.util_pct)
      const g_temp = num(g.temp_c)
      const g_v_used = num(g.mem_used_gb)
      const g_v_total = num(g.mem_total_gb)
      if (g_idx !== null) {
        // Short form: Orca caps a status bar tooltip at 256 characters.
        const short = String(g_name).replace(/^(NVIDIA |Tesla )?(GeForce )?/, '').replace(/-PCIE-16GB$/, '')
        tooltipLines.push(`GPU${g_idx} ${short} ${g_util ?? 0}% ${g_temp ?? 0}°C ${g_v_used ?? 0}/${g_v_total ?? 0}G`)
      }
    }
  }

  let tooltip = tooltipLines.join('\n')
  if (tooltip.length > TOOLTIP_MAX) tooltip = tooltip.slice(0, TOOLTIP_MAX - 1) + '…'
  return { text, tone, tooltip, visible }
}

export default function activate(orca: OrcaWorkerApi): void {
  let inFlight = false
  states = new Map()

  const tick = async () => {
    if (inFlight) return
    inFlight = true
    try {
    await Promise.all(BOXES.map(async (box) => {
      const now = Date.now()
      const s = states.get(box.item) || { lastStats: null, failingSince: null, lastSent: '', logError: false }
      
      try {
        const res = await fetch(box.url, { signal: AbortSignal.timeout(2500) })
        if (res.ok) {
          s.lastStats = await res.json()
          s.failingSince = null
        } else {
          s.failingSince ??= now
        }
      } catch {
        s.failingSince ??= now
      }

      const { text, tone, tooltip, visible } = describeBox(box, s.lastStats, s.failingSince, Date.now())
      const params = { id: box.item, text, icon: 'gauge', tone, tooltip, visible }
      const serialized = JSON.stringify(params)

      if (serialized !== s.lastSent) {
        try {
          await orca.host.call('statusBar.update', params)
          s.lastSent = serialized
          s.logError = false
        } catch (e) {
          if (!s.logError) {
            orca.log(`Update failed for ${box.item}: ${e}`)
            s.logError = true
          }
        }
      }
      states.set(box.item, s)
    }))
    } finally {
      inFlight = false
    }
  }

  tick()
  timer = setInterval(tick, 2000)
}

export function deactivate(): void {
  if (timer) clearInterval(timer)
  timer = null
}
