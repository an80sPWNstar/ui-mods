import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { ComfyPort, CpuSvc, Hist, HostView, ServerView, Skin } from '../types'
import { renderPane } from './pane'
import { renderClassicSvg, renderHtopSvg, SVG_WIDTH } from './svg-render'
import { AGENTS, bandSegments, borderColor, COMFY_URL, CPU_SERVICES, describeServer, isServing, parseSlots, slotTps } from './dashboard-core'
import type { Stats } from './dashboard-core'

const servers = atom({ plugin: 'llm-dashboard', key: 'servers' } as const, [] as ServerView[], {
  shape: 'servers-3',
})
const comfy = atom({ plugin: 'llm-dashboard', key: 'comfy' } as const, [] as ComfyPort[], {
  shape: 'comfy-1',
})
const cpu = atom({ plugin: 'llm-dashboard', key: 'cpu' } as const, [] as CpuSvc[], {
  shape: 'cpu-1',
})
// True while the person has hidden the row with /show-row; saved in $.store under BAND_KEY.
const bandOff = atom({ plugin: 'llm-dashboard', key: 'bandOff' } as const, false, {
  shape: 'band-1',
})
const BAND_KEY = 'bandOff'
const host = atom({ plugin: 'llm-dashboard', key: 'host' } as const, null as HostView | null, {
  shape: 'host-1',
})
const hist = atom({ plugin: 'llm-dashboard', key: 'hist' } as const, { host: [], servers: {} } as Hist, {
  shape: 'hist-1',
})
// The desktop pane's skin, chosen with its Classic | guiHTOP buttons; saved in $.store under SKIN_KEY.
const skin = atom({ plugin: 'llm-dashboard', key: 'skin' } as const, 'classic' as Skin, {
  shape: 'skin-1',
})
const SKIN_KEY = 'skin'
const HIST_MAX = 60
// CSS px per column the desktop reports for a pane; see the Pane hook.
const PX_PER_COL = 5.4

// Appends v to a history list, keeping the last HIST_MAX.
const push = <T,>(list: T[] | undefined, v: T): T[] => [...(list ?? []), v].slice(-HIST_MAX)

// Last n_decoded reading per `${box}:${port}:${slot}`, for per-slot speed.
const slotPrev = new Map<string, { decoded: number; at: number }>()

const PANE = 'llm-dashboard'
const POLL_MS = 3000
const FETCH_TIMEOUT_MS = 2500

// Set in session.start: re-reads the ComfyUI ports, with a scan.
let scan: (() => Promise<void>) | null = null

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // Fetches url and parses its JSON; null on any failure.
    const getJson = async (url: string): Promise<any> => {
      try {
        const r = await $.http.fetch(url, { timeoutMs: FETCH_TIMEOUT_MS })
        if (!r.ok) return null
        return JSON.parse(r.text)
      } catch {
        return null
      }
    }

    const pollGpu = async (): Promise<void> => {
      const perAgent = await Promise.all(AGENTS.map(async a => {
        const list = await getJson(a.base + '/servers')
        if (!Array.isArray(list)) return [] as ServerView[]
        return Promise.all(list.map(async (s: any) => {
          const [stats, rawSlots] = await Promise.all([
            getJson(a.base + '/stats?port=' + s.port),
            getJson('http://' + a.host + ':' + s.port + '/slots'),
          ])
          const at = await $.clock.now()
          const slots = parseSlots(rawSlots).map(sl => {
            const key = a.box + ':' + s.port + ':' + sl.id
            const tps = slotTps(slotPrev.get(key), sl.decoded, at, sl.busy)
            slotPrev.set(key, { decoded: sl.decoded, at })
            return { ...sl, tps }
          })
          return describeServer(a.box, s.port, stats as Stats | null, slots)
        }))
      }))
      const flat = perAgent.flat()
      await update($, servers, () => flat)
      await update($, hist, h => {
        const byServer: Record<string, (number | null)[]> = {}
        for (const v of flat) byServer[v.box + ':' + v.port] = push(h.servers[v.box + ':' + v.port], v.activityPct)
        return { ...h, servers: byServer }
      })
    }

    // The first agent's box CPU, RAM and temperature; kept when the agent has no /host.
    const pollHost = async (): Promise<void> => {
      const d = await getJson(AGENTS[0].base + '/host')
      const v: HostView | null = d && typeof d === 'object' && 'mem_total_gb' in d ? d as HostView : null
      await update($, host, () => v)
      if (v) await update($, hist, h => ({ ...h, host: push(h.host, { cpu: v.cpu_pct, mem: v.mem_pct }) }))
    }

    const pollComfy = async (withScan: boolean): Promise<void> => {
      const d = await getJson(withScan ? COMFY_URL + '?scan=1' : COMFY_URL)
      const list: ComfyPort[] = Array.isArray(d?.instances)
        ? d.instances.map((i: any) => ({ port: i.port, up: !!i.up, running: i.running ?? 0, pending: i.pending ?? 0 }))
        : []
      await update($, comfy, () => list)
    }

    const pollCpu = async (): Promise<void> => {
      const list = await Promise.all(CPU_SERVICES.map(async c => {
        const up = (await getJson(c.health)) !== null
        const slots = up && c.slots ? await getJson(c.slots) : null
        const busy = Array.isArray(slots) && slots.some((x: any) => x?.is_processing === true)
        return { name: c.name, up, busy }
      }))
      await update($, cpu, () => list)
    }

    scan = () => pollComfy(true)
    await $.command.register({ name: 'show-dashboard', description: 'Show or hide the LLM dashboard pane' })
    await $.command.register({ name: 'show-row', description: 'Show or hide the LLM dashboard row above the prompt' })
    const saved = await $.store.get(BAND_KEY).catch(() => undefined)
    await update($, bandOff, () => saved === true)
    const savedSkin = await $.store.get(SKIN_KEY).catch(() => undefined)
    if (savedSkin === 'htop' || savedSkin === 'classic') await update($, skin, () => savedSkin)
    await Promise.all([pollGpu(), pollComfy(false), pollCpu(), pollHost()])
    $.clock.every(POLL_MS, () => {
      void pollGpu()
      void pollComfy(false)
      void pollCpu()
      void pollHost()
    })
    // The pane opens only when the person types /show-dashboard.

    return next(e)
  })

  // /show-row toggles the row above the prompt, remembered across sessions.
  on('command.run', { command: 'show-row' }, async ($) => {
    const off = !(await read($, bandOff))
    await update($, bandOff, () => off)
    await $.store.set(BAND_KEY, off).catch(() => {})
    return { text: off ? 'Dashboard row hidden. Type /show-row to show it again.' : 'Dashboard row shown.' }
  })

  // /show-dashboard toggles the pane.
  on('command.run', { command: 'show-dashboard' }, async ($) => {
    // Only a pane on screen counts: one opened unasked may be waiting for a wider terminal.
    const open = (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced && p.isShown)
    if (open) {
      await $.ui.close({ id: PANE })
      return { text: 'Dashboard closed.' }
    }
    await $.ui.open({ id: PANE, title: 'LLM Dashboard' })
    return { text: 'Dashboard opened.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const list = (await read($, servers)).filter(isServing)
    const ports = await read($, comfy)
    const cpuList = await read($, cpu)
    const onScan = () => { void scan?.() }
    if (e.surface === 'desktop') {
      // The desktop draws SVG: the cards are one picture, in the chosen skin, under real buttons.
      const { Box, Text, Button, Svg } = $.ui.resolve(e)
      const look = await read($, skin)
      const snap = { servers: list, comfy: ports, cpu: cpuList, host: await read($, host) }
      // Laid out at the pane's own width so it draws at full size (12 px text, as in Orca's panel). The desktop
      // reports about one column per PX_PER_COL CSS px (measured from a 50-column pane about 270 px wide); a picture
      // wider than the pane is shrunk to fit, one narrower leaves a gap, so this errs a little wide.
      const px = Math.max(240, Math.min(1200, Math.round((e.props.bodyColumns ?? SVG_WIDTH / PX_PER_COL) * PX_PER_COL)))
      const source = (look === 'htop' ? renderHtopSvg : renderClassicSvg)(snap, await read($, hist), px)
      const choose = (s: Skin) => async () => {
        await update($, skin, () => s)
        await $.store.set(SKIN_KEY, s).catch(() => {})
      }
      const tab = (s: Skin, label: string) => (
        <Button key={'skin-' + s} onPress={choose(s)}>
          <Text bold={look === s} color={look === s ? '#22d3ee' : '#94a3b8'}>{label}</Text>
        </Button>
      )
      return (
        <Box flexDirection="column">
          <Box flexDirection="row" flexWrap="wrap" gap={1} key="tabs">
            {tab('classic', 'Classic')}
            {tab('htop', 'guiHTOP')}
            <Button key="scan" label="Scan" onPress={onScan} />
          </Box>
          <Svg key="dash" source={source} alt={'LLM dashboard: ' + list.map(v => v.box + ' ' + v.model + ' ' + v.label).join(', ')} />
        </Box>
      )
    }
    const { Box, Text, Button } = $.ui.resolve(e)
    return renderPane({ Box, Text, Button }, list, ports, cpuList, e.props.bodyColumns ?? 30, onScan)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, bandOff))) return next(e)
    const panes = await $.ui.panes()
    if (panes.some(p => p.id === PANE && p.isPlaced && p.isShown)) return next(e)
    const list = (await read($, servers)).filter(isServing)
    if (list.length === 0) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box borderStyle="round" borderColor={borderColor(list)} paddingX={1}>
        <Text>{bandSegments(list).map(s => <Text color={s.color}>{s.text}</Text>)}</Text>
      </Box>
    )
  })
}