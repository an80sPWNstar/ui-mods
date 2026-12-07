// The /show-dashboard pane on the desktop app, built from the app's own Box and Text so it reflows to any sidebar
// width at a constant text size. Bars and graphs are small SVGs that stretch to the room their row leaves them.
import type { ComfyPort, CpuSvc, Hist, HostView, ServerView, SlotView, Skin } from '../types'
import { ctxShort } from './dashboard-core'

export type DesktopSnap = { servers: ServerView[]; comfy: ComfyPort[]; cpu: CpuSvc[]; host: HostView | null }

// Viewbox width of a bar or graph; it is stretched to its row, so this only sets how round the ends look.
const VB_W = 300
const HIST_SLOTS = 60

const C = {
  text: '#e2e8f0', muted: '#94a3b8', sep: '#334155', cyan: '#22d3ee', amber: '#fbbf24', violet: '#a78bfa', green: '#4ade80',
  hBg: '#060A12', hCard: '#0d121b', hBorder: '#1f2633', hSec: '#8a8f97', hDim: '#4a4f57',
  hCpu: '#4C9AFF', hMem: '#F5A623', hUtil: '#00D4AA', hWarn: '#FFC857', hCrit: '#FF4757', hTrack: '#161b24',
}

// A slot's speed colour: red at 19 tok/s or less, yellow under 50, silver from 50.
export function tpsColor(tps: number): string {
  const r = Math.round(tps)
  return r <= 19 ? '#FF4757' : r < 50 ? '#FFC857' : '#D7DEE8'
}

// A status dot: red when off, green while working, orange when idle.
export function dotColor(up: boolean, working: boolean): string {
  return !up ? '#FF4757' : working ? '#4ADE80' : '#FF9500'
}

const clampPct = (v: number | null | undefined): number => (v == null || !Number.isFinite(v) ? 0 : Math.max(0, Math.min(100, v)))
const levelColor = (p: number | null, warn: number, crit: number): string => (p == null ? C.hDim : p < warn ? C.hUtil : p < crit ? C.hWarn : C.hCrit)

// A bar as SVG source: a track and a fill of pct percent, stretched to the row's width.
export function barSource(pct: number | null, color: string, track: string, hgt: number): string {
  const w = (VB_W * clampPct(pct)) / 100
  const r = Math.min(3, hgt / 2)
  const fill = w > 0 ? `<rect width="${w.toFixed(1)}" height="${hgt}" rx="${r}" fill="${color}"/>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${VB_W}" height="${hgt}" viewBox="0 0 ${VB_W} ${hgt}" preserveAspectRatio="none"><rect width="${VB_W}" height="${hgt}" rx="${r}" fill="${track}"/>${fill}</svg>`
}

// A history graph as SVG source: one line per series (0-100, oldest first, null for a gap), the newest at the right.
export function graphSource(series: { data: (number | null)[]; color: string; area?: boolean }[], hgt: number): string {
  const x = (i: number, len: number) => (((HIST_SLOTS - len + i) / (HIST_SLOTS - 1)) * VB_W).toFixed(1)
  const y = (v: number) => (hgt - (clampPct(v) / 100) * (hgt - 2) - 1).toFixed(1)
  let body = ''
  for (const g of [25, 50, 75]) body += `<line x1="0" x2="${VB_W}" y1="${(hgt - (g / 100) * hgt).toFixed(1)}" y2="${(hgt - (g / 100) * hgt).toFixed(1)}" stroke="#ffffff" stroke-opacity="0.05" vector-effect="non-scaling-stroke"/>`
  for (const s of series) {
    const data = s.data.slice(-HIST_SLOTS)
    let run: string[] = []
    const flush = () => {
      if (run.length > 1) {
        if (s.area) body += `<polygon points="${run[0]!.split(',')[0]},${hgt} ${run.join(' ')} ${run[run.length - 1]!.split(',')[0]},${hgt}" fill="${s.color}" fill-opacity="0.15"/>`
        body += `<polyline points="${run.join(' ')}" fill="none" stroke="${s.color}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
      }
      run = []
    }
    data.forEach((v, i) => (v == null ? flush() : run.push(`${x(i, data.length)},${y(v)}`)))
    flush()
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${VB_W}" height="${hgt}" viewBox="0 0 ${VB_W} ${hgt}" preserveAspectRatio="none"><rect width="${VB_W}" height="${hgt}" fill="#000000" fill-opacity="0.25"/>${body}</svg>`
}

type Els = { Box: any; Text: any; Svg: any }

export function renderDesktop(els: Els, skin: Skin, snap: DesktopSnap, hist: Hist, header: unknown): unknown {
  const { Box, Text, Svg } = els
  const htop = skin === 'htop'
  // Classic fills the sidebar at the body text size; guiHTOP keeps its denser footnote size.
  const SZ = htop ? 'footnote' : 'body'
  const BAR = htop ? 8 : 10
  const T = (props: any, s: string) => <Text size={SZ} mono {...props}>{s}</Text>

  // label | stretching bar | right-aligned figure
  const row = (key: string, label: string, labelW: number, pct: number | null, color: string, fig: unknown, figW: number, barH = BAR) => (
    <Box key={key} flexDirection="row" alignItems="center" gap={1}>
      <Box width={labelW}>{T({ color: htop ? C.hSec : C.muted }, label)}</Box>
      <Box flexGrow={1} minWidth={0}>
        <Svg source={barSource(pct, color, htop ? C.hTrack : C.sep, barH)} alt={label + ' ' + Math.round(clampPct(pct)) + '%'} height={barH} />
      </Box>
      <Box width={figW} justifyContent="flex-end">{fig}</Box>
    </Box>
  )
  // title line over a full-width bar (Classic)
  const titled = (key: string, title: unknown, pct: number | null, color: string) => (
    <Box key={key} flexDirection="column">
      {title}
      <Svg source={barSource(pct, color, C.sep, BAR)} alt={key} height={BAR} />
    </Box>
  )
  const graph = (key: string, series: { data: (number | null)[]; color: string; area?: boolean }[]) => (
    <Svg key={key} source={graphSource(series, 36)} alt={key + ' history'} height={36} />
  )
  const card = (key: string, children: unknown[]) =>
    htop ? (
      <Box key={key} flexDirection="column" backgroundColor={C.hCard} borderStyle="round" borderColor={C.hBorder} paddingX={1} paddingY={1} gap={0}>{children}</Box>
    ) : (
      <Box key={key} flexDirection="column" gap="xs">{children}</Box>
    )

  const slotRow = (v: ServerView, s: SlotView) => {
    const pct = s.total > 0 ? (s.used / s.total) * 100 : 0
    const speed = s.tps !== null
      ? T({ color: tpsColor(s.tps), bold: true }, Math.round(s.tps) + ' tok/s')
      : s.busy ? T({ color: htop ? C.hDim : C.muted }, 'busy') : T({}, '')
    return (
      <Box key={v.box + v.port + 'ctx' + s.id} flexDirection="row" alignItems="center" gap={1}>
        <Box width={htop ? 5 : 6}>{T({ color: htop ? C.hSec : C.muted }, 'CTX' + s.id)}</Box>
        <Box flexGrow={1} minWidth={0}>
          <Svg source={barSource(pct, s.busy ? (htop ? C.hCpu : C.green) : (htop ? C.hUtil : C.green), htop ? C.hTrack : C.sep, BAR)} alt={'context ' + Math.round(pct) + '%'} height={BAR} />
        </Box>
        <Box width={htop ? 9 : 11} justifyContent="flex-end">{T({ color: htop ? C.hSec : C.muted }, ctxShort(s.used) + '/' + ctxShort(s.total))}</Box>
        <Box width={htop ? 9 : 10} justifyContent="flex-end">{speed}</Box>
      </Box>
    )
  }

  const cards: unknown[] = []

  const hv = snap.host
  if (hv) {
    if (htop) {
      cards.push(card('host', [
        <Box key="t" flexDirection="row" justifyContent="space-between">
          {T({ color: C.hSec, bold: true }, 'TESLA HOST')}
          {T({ color: levelColor(hv.cpu_pct, 60, 85), bold: true }, hv.cpu_pct == null ? '—' : Math.round(hv.cpu_pct) + '%')}
        </Box>,
        graph('host', [{ data: hist.host.map(p => p.mem), color: C.hMem }, { data: hist.host.map(p => p.cpu), color: C.hCpu }]),
        <Box key="lg" flexDirection="row" gap={2}>{T({ color: C.hCpu }, '■ CPU')}{T({ color: C.hMem }, '■ RAM')}</Box>,
        row('cpu', 'CPU', 5, hv.cpu_pct, C.hCpu, T({ color: C.hSec }, hv.cpu_pct == null ? '—' : Math.round(hv.cpu_pct) + '%'), 13),
        row('ram', 'RAM', 5, hv.mem_pct, C.hMem, T({ color: C.hSec }, hv.mem_used_gb + '/' + hv.mem_total_gb + ' G'), 13),
        row('tmp', 'TEMP', 5, hv.cpu_temp_c, levelColor(hv.cpu_temp_c, 70, 85), T({ color: levelColor(hv.cpu_temp_c, 70, 85) }, hv.cpu_temp_c == null ? '—' : Math.round(hv.cpu_temp_c) + '°C'), 13),
        T({ key: 'ld', color: C.hDim }, (hv.cores ?? '?') + ' cores · load ' + (hv.load1 ?? '?')),
      ]))
    } else {
      cards.push(card('host', [
        <Text key="t" size={SZ} mono>
          <Text bold color={C.text}>TESLA</Text><Text color={C.cyan}> HOST</Text><Text color={C.muted}> {(hv.cores ?? '?') + ' cores · load ' + (hv.load1 ?? '?')}</Text>
        </Text>,
        titled('CPU', <Text size={SZ} mono><Text color={C.muted}>CPU </Text><Text bold color={C.cyan}>{hv.cpu_pct == null ? '—' : Math.round(hv.cpu_pct) + '%'}</Text><Text bold color={C.amber}> {hv.cpu_temp_c == null ? '' : Math.round(hv.cpu_temp_c) + '°C'}</Text></Text>, hv.cpu_pct, C.cyan),
        titled('RAM', <Text size={SZ} mono><Text color={C.muted}>RAM </Text><Text bold color={C.violet}>{hv.mem_pct == null ? '—' : Math.round(hv.mem_pct) + '%'}</Text><Text color={C.muted}> {hv.mem_used_gb + '/' + hv.mem_total_gb + ' G'}</Text></Text>, hv.mem_pct, C.violet),
      ]))
    }
  }

  if (snap.servers.length === 0) cards.push(T({ key: 'none', color: C.muted }, 'No model is serving.'))

  for (const v of snap.servers) {
    const k = v.box + ':' + v.port
    const gpus = v.gpus.map(g =>
      row(k + g.name, g.name, 5, g.util, htop ? C.hUtil : C.cyan, T({ color: htop ? levelColor(g.temp, 70, 85) : C.amber, bold: !htop }, g.temp == null ? '—' : g.temp + '°'), 4),
    )
    if (htop) {
      cards.push(card(k, [
        <Box key="t" flexDirection="row" justifyContent="space-between" gap={1}>
          <Text size={SZ} mono wrap="truncate-end"><Text bold color={C.hSec}>{v.model.toUpperCase()}</Text><Text color={C.hDim}>  {v.ctxSize}</Text></Text>
          {T({ color: v.color, bold: true }, v.icon + ' ' + v.label)}
        </Box>,
        graph(k, [{ data: hist.servers[k] ?? [], color: C.hCpu, area: true }]),
        row('vram', 'VRAM', 5, v.vramPct, C.hMem, T({ color: C.hSec }, Math.round(clampPct(v.vramPct)) + '% ' + v.vramGb), 13),
        row('temp', 'TEMP', 5, v.tempC, levelColor(v.tempC, 70, 85), T({ color: levelColor(v.tempC, 70, 85) }, v.tempC == null ? '—' : v.tempC + '°C'), 13),
        row('act', 'ACT', 5, v.activityPct, C.hCpu, T({ color: C.hSec }, Math.round(clampPct(v.activityPct)) + '%'), 13),
        ...gpus,
        ...v.slots.map(s => slotRow(v, s)),
      ]))
    } else {
      cards.push(card(k, [
        <Text key="t" size={SZ} mono wrap="truncate-end"><Text bold color={C.text}>{v.box.toUpperCase()}</Text><Text color={C.cyan}> {v.model}</Text><Text color={C.muted}> {v.ctxSize}</Text></Text>,
        T({ key: 's', color: v.color }, v.icon + ' ' + v.label),
        titled('VRAM', <Text size={SZ} mono><Text color={C.muted}>VRAM </Text><Text bold color={C.violet}>{Math.round(clampPct(v.vramPct)) + '%'}</Text><Text color={C.muted}> {v.vramGb}</Text></Text>, v.vramPct, C.violet),
        titled('AVG TEMP', <Text size={SZ} mono><Text color={C.muted}>AVG TEMP </Text><Text bold color={C.amber}>{v.tempC == null ? '—' : v.tempC + '°C'}</Text></Text>, v.tempC, C.amber),
        ...gpus,
        titled('ACTIVITY', <Text size={SZ} mono><Text color={C.muted}>ACTIVITY </Text><Text bold color={C.cyan}>{Math.round(clampPct(v.activityPct)) + '%'}</Text></Text>, v.activityPct, C.cyan),
        ...v.slots.map(s => slotRow(v, s)),
      ]))
    }
  }

  // COMFY | CPU MODELS, side by side
  const dotRow = (key: string, up: boolean, working: boolean, label: string) => (
    <Text key={key} size={SZ} mono><Text color={dotColor(up, working)}>● </Text><Text color={htop ? '#e6e8eb' : C.text}>{label}</Text></Text>
  )
  const head = (s: string) => T({ color: htop ? C.hSec : C.muted, bold: htop }, s)
  cards.push(card('bottom', [
    <Box key="cols" flexDirection="row" gap={2}>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        {head('COMFY')}
        {snap.comfy.length === 0 ? T({ color: C.muted }, 'none') : null}
        {snap.comfy.map(p => {
          const working = p.running > 0 || p.pending > 0
          return dotRow('c' + p.port, p.up, working, String(p.port) + (p.up && working ? ' ▶' + p.running + (p.pending > 0 ? '+' + p.pending : '') : ''))
        })}
      </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        {head('CPU MODELS')}
        {snap.cpu.map(c => dotRow('m' + c.name, c.up, c.busy, c.name))}
      </Box>
    </Box>,
  ]))

  return (
    <Box flexDirection="column" gap={htop ? 1 : 2} backgroundColor={htop ? C.hBg : undefined} paddingX={htop ? 1 : 0} paddingY={htop ? 1 : 0}>
      {header}
      {cards}
    </Box>
  )
}
