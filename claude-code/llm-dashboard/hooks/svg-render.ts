import type { ComfyPort, CpuSvc, ServerView } from '../types'

export type HostView = { cpu_pct: number | null; cores: number | null; load1: number | null; mem_used_gb: number; mem_total_gb: number; mem_pct: number | null; swap_used_gb: number; swap_total_gb: number; cpu_temp_c: number | null }
export type Snap = { servers: ServerView[]; comfy: ComfyPort[]; cpu: CpuSvc[]; host: HostView | null }
export type Hist = { host: { cpu: number | null; mem: number | null }[]; servers: Record<string, (number | null)[]> }

export const SVG_WIDTH = 380

export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
}

export function tpsColor(tps: number): string {
  const r = Math.round(tps)
  if (r <= 19) return '#FF4757'
  if (r < 50) return '#FFC857'
  return '#D7DEE8'
}

export function dotColor(up: boolean, working: boolean): string {
  if (!up) return '#FF4757'
  if (working) return '#4ADE80'
  return '#FF9500'
}

function ctxShort(n: number): string {
  return n >= 1024 ? Math.round(n / 1024) + 'k' : String(n)
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function pctColor(p: number | null): string {
  if (p == null) return 'rgba(255,255,255,0.25)'
  if (p < 60) return '#00D4AA'
  if (p < 85) return '#FFC857'
  return '#FF4757'
}

function tempColor(t: number | null): string {
  if (t == null) return 'rgba(255,255,255,0.25)'
  if (t < 70) return '#00D4AA'
  if (t < 85) return '#FFC857'
  return '#FF4757'
}

const MONO = 'Cascadia Code, Consolas, monospace'
const SANS = 'Segoe UI, system-ui, sans-serif'

function barSvg(x: number, y: number, w: number, h: number, pct: number | null, color: string, rx: number): string {
  const clamped = pct != null ? clamp(pct, 0, 100) : 0
  const fillW = (w * clamped) / 100
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="rgba(255,255,255,0.05)"/>`
  if (fillW > 0) {
    s += `<rect x="${x}" y="${y}" width="${fillW}" height="${h}" rx="${rx}" fill="${color}"/>`
  }
  return s
}

function barSvgClassic(x: number, y: number, w: number, h: number, pct: number | null, color: string): string {
  const clamped = pct != null ? clamp(pct, 0, 100) : 0
  const fillW = (w * clamped) / 100
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="#334155"/>`
  if (fillW > 0) {
    s += `<rect x="${x}" y="${y}" width="${fillW}" height="${h}" rx="3" fill="${color}"/>`
  }
  return s
}

function graphSvg(x: number, y: number, w: number, h: number, series: { data: (number | null)[]; color: string; fill?: boolean }[]): string {
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="rgba(0,0,0,0.25)" stroke="rgba(255,255,255,0.06)" stroke-width="1"/>`
  const totalSlots = 60
  for (const guide of [25, 50, 75]) {
    const gy = y + h - (guide / 100) * h
    s += `<line x1="${x}" y1="${gy}" x2="${x + w}" y2="${gy}" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>`
  }
  for (const ser of series) {
    const data = ser.data
    if (!data || data.length === 0) continue
    const len = data.length
    const startSlot = totalSlots - len
    const segments: { slot: number; val: number }[][] = []
    let cur: { slot: number; val: number }[] = []
    for (let i = 0; i < len; i++) {
      if (data[i] == null) {
        if (cur.length > 0) segments.push(cur)
        cur = []
      } else {
        cur.push({ slot: startSlot + i, val: data[i]! })
      }
    }
    if (cur.length > 0) segments.push(cur)
    for (const seg of segments) {
      if (seg.length === 0) continue
      if (ser.fill) {
        let areaPath = `M${x + (seg[0]!.slot / (totalSlots - 1)) * w},${y + h}`
        for (const pt of seg) {
          const px = x + (pt.slot / (totalSlots - 1)) * w
          const py = y + h - (clamp(pt.val, 0, 100) / 100) * h
          areaPath += ` L${px},${py}`
        }
        const lastX = x + (seg[seg.length - 1]!.slot / (totalSlots - 1)) * w
        areaPath += ` L${lastX},${y + h} Z`
        s += `<path d="${areaPath}" fill="${ser.color}26"/>`
      }
      let linePath = ''
      for (let i = 0; i < seg.length; i++) {
        const px = x + (seg[i]!.slot / (totalSlots - 1)) * w
        const py = y + h - (clamp(seg[i]!.val, 0, 100) / 100) * h
        linePath += (i === 0 ? 'M' : ' L') + `${px},${py}`
      }
      s += `<path d="${linePath}" fill="none" stroke="${ser.color}" stroke-width="1.5"/>`
    }
  }
  return s
}

export function renderClassicSvg(snap: Snap, hist: Hist, width?: number): string {
  const W = width ?? SVG_WIDTH
  const parts: string[] = []
  let y = 10

  const PAD_L = 12
  const PAD_R = 12
  const CONTENT_W = W - PAD_L - PAD_R

  if (snap.host) {
    const h = snap.host
    // Header
    let headText = `<tspan font-weight="bold" fill="#e2e8f0">TESLA</tspan><tspan fill="#22d3ee"> HOST</tspan>`
    const subParts: string[] = []
    if (h.cores != null) subParts.push(h.cores + ' cores')
    if (h.load1 != null) subParts.push('load ' + h.load1)
    if (subParts.length) headText += `<tspan fill="#94a3b8"> ${esc(subParts.join(' · '))}</tspan>`
    parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${headText}</text>`)
    y += 15

    // CPU
    const cpuVal = h.cpu_pct == null ? '–' : Math.round(h.cpu_pct) + '%'
    const cpuTemp = h.cpu_temp_c == null ? '' : Math.round(h.cpu_temp_c) + '°C'
    let cpuLine = `<tspan fill="#94a3b8">CPU </tspan><tspan fill="#22d3ee" font-weight="bold">${esc(cpuVal)}</tspan>`
    if (cpuTemp) cpuLine += `<tspan fill="#fbbf24"> ${esc(cpuTemp)}</tspan>`
    parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${cpuLine}</text>`)
    y += 14
    parts.push(barSvgClassic(PAD_L, y, CONTENT_W, 6, h.cpu_pct, '#22d3ee'))
    y += 9

    // RAM
    const ramVal = h.mem_pct == null ? '–' : h.mem_pct + '%'
    const ramExtra = h.mem_used_gb + '/' + h.mem_total_gb + ' G'
    let ramLine = `<tspan fill="#94a3b8">RAM </tspan><tspan fill="#a78bfa" font-weight="bold">${esc(ramVal)}</tspan><tspan fill="#94a3b8"> ${esc(ramExtra)}</tspan>`
    parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${ramLine}</text>`)
    y += 14
    parts.push(barSvgClassic(PAD_L, y, CONTENT_W, 6, h.mem_pct, '#a78bfa'))
    y += 9
    y += 19 // spacer + card margin
  }

  if (snap.servers.length === 0) {
    parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="#94a3b8">No model is serving.</text>`)
    y += 15
  } else {
    for (const srv of snap.servers) {
      // Header
      let hdr = `<tspan font-weight="bold" fill="#e2e8f0">${esc(srv.box.toUpperCase())}</tspan><tspan fill="#22d3ee"> ${esc(srv.model)}</tspan><tspan fill="#94a3b8"> ${esc(srv.ctxSize)}</tspan>`
      parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${hdr}</text>`)
      y += 15

      // Status
      parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="${esc(srv.color)}">${esc(srv.icon + ' ' + srv.label)}</text>`)
      y += 15
      y += 10 // spacer10

      // VRAM
      let vramLine = `<tspan fill="#94a3b8">VRAM </tspan><tspan fill="#a78bfa" font-weight="bold">${esc(srv.vram)}</tspan><tspan fill="#94a3b8"> ${esc(srv.vramGb)}</tspan>`
      parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${vramLine}</text>`)
      y += 14
      parts.push(barSvgClassic(PAD_L, y, CONTENT_W, 6, srv.vramPct, '#a78bfa'))
      y += 9

      // AVG TEMP
      let tempLine = `<tspan fill="#94a3b8">AVG TEMP </tspan><tspan fill="#fbbf24" font-weight="bold">${esc(srv.temp)}</tspan>`
      parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${tempLine}</text>`)
      y += 14
      parts.push(barSvgClassic(PAD_L, y, CONTENT_W, 6, srv.tempC, '#fbbf24'))
      y += 9

      // GPU rows
      for (const g of srv.gpus) {
        const gx = PAD_L
        const barX = PAD_L + 44 + 6
        const barW = CONTENT_W - 44 - 6 - 36 - 6
        const tempX = W - PAD_R
        parts.push(`<text x="${gx}" y="${y + 10}" font-family="${MONO}" font-size="12" fill="#94a3b8">${esc(g.name)}</text>`)
        parts.push(barSvgClassic(barX, y + 3, barW, 6, g.util, '#22d3ee'))
        const tempStr = g.temp != null ? g.temp + '°' : '–'
        parts.push(`<text x="${tempX}" y="${y + 10}" font-family="${MONO}" font-size="12" fill="#fbbf24" text-anchor="end">${esc(tempStr)}</text>`)
        y += 12
        y += 3
      }

      y += 10 - 3 // spacer10 minus last spacer3 already added
      // Let me just add 10 for the spacer10
      y += 10

      // ACTIVITY
      let actLine = `<tspan fill="#94a3b8">ACTIVITY </tspan><tspan fill="#22d3ee" font-weight="bold">${esc(srv.gpu)}</tspan>`
      parts.push(`<text x="${PAD_L}" y="${y + 12}" font-family="${MONO}" font-size="12">${actLine}</text>`)
      y += 14
      parts.push(barSvgClassic(PAD_L, y, CONTENT_W, 6, srv.activityPct, '#22d3ee'))
      y += 9

      // Slot rows
      for (const sl of srv.slots) {
        const slotBarX = PAD_L + 44 + 6
        const slotBarW = CONTENT_W - 44 - 6 - 64 - 6 - 64 - 6
        const ctxX = slotBarX + slotBarW + 6 + 64 + 6
        const tpsX = W - PAD_R
        const pct = sl.total > 0 ? (sl.used / sl.total) * 100 : 0
        const barColor = sl.busy ? '#4ade80' : '#a78bfa'
        parts.push(`<text x="${PAD_L}" y="${y + 10}" font-family="${MONO}" font-size="12" fill="#94a3b8">CTX${sl.id}</text>`)
        parts.push(barSvgClassic(slotBarX, y + 3, slotBarW, 6, pct, barColor))
        const ctxStr = ctxShort(sl.used) + '/' + ctxShort(sl.total)
        parts.push(`<text x="${ctxX}" y="${y + 10}" font-family="${MONO}" font-size="12" fill="#94a3b8" text-anchor="end">${esc(ctxStr)}</text>`)
        if (sl.tps !== null) {
          const r = Math.round(sl.tps)
          const col = tpsColor(sl.tps)
          parts.push(`<text x="${tpsX}" y="${y + 10}" font-family="${MONO}" font-size="12" fill="${col}" font-weight="bold" text-anchor="end">${r} tok/s</text>`)
        } else if (sl.busy) {
          parts.push(`<text x="${tpsX}" y="${y + 10}" font-family="${MONO}" font-size="12" fill="#94a3b8" text-anchor="end">busy</text>`)
        }
        y += 12
        y += 3
      }

      y += 28 - 3 // card margin-bottom 28 minus last spacer3
    }
  }

  // Bottom section
  y += 10
  parts.push(`<line x1="${PAD_L}" y1="${y}" x2="${W - PAD_R}" y2="${y}" stroke="#334155" stroke-width="1"/>`)
  y += 10

  const colW = (CONTENT_W - 12) / 2
  const leftX = PAD_L
  const rightX = PAD_L + colW + 12

  // COMFY header
  parts.push(`<text x="${leftX}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="#94a3b8">COMFY</text>`)
  // CPU MODELS header
  parts.push(`<text x="${rightX}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="#94a3b8">CPU MODELS</text>`)
  y += 15

  const maxRows = Math.max(snap.comfy.length, snap.cpu.length)
  if (snap.comfy.length === 0 && snap.cpu.length === 0) {
    parts.push(`<text x="${leftX}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="#94a3b8">none</text>`)
    y += 15
  } else {
    for (let i = 0; i < maxRows; i++) {
      if (i < snap.comfy.length) {
        const c = snap.comfy[i]!
        const col = dotColor(c.up, c.running > 0 || c.pending > 0)
        parts.push(`<circle cx="${leftX + 4}" cy="${y + 8}" r="3.5" fill="${col}"/>`)
        let txt = String(c.port)
        if (c.up && (c.running > 0 || c.pending > 0)) {
          txt += ' ▶' + c.running
          if (c.pending > 0) txt += '+' + c.pending
        }
        parts.push(`<text x="${leftX + 12}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="#e2e8f0">${esc(txt)}</text>`)
      }
      if (i < snap.cpu.length) {
        const svc = snap.cpu[i]!
        const col = dotColor(svc.up, svc.busy)
        parts.push(`<circle cx="${rightX + 4}" cy="${y + 8}" r="3.5" fill="${col}"/>`)
        parts.push(`<text x="${rightX + 12}" y="${y + 12}" font-family="${MONO}" font-size="12" fill="#e2e8f0">${esc(svc.name)}</text>`)
      }
      y += 15
    }
  }

  y += 10
  const H = y
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`
}

export function renderHtopSvg(snap: Snap, hist: Hist, width?: number): string {
  const W = width ?? SVG_WIDTH
  const parts: string[] = []
  let y = 6

  const PAD_L = 8
  const PAD_R = 8
  const CARD_PAD = 9
  const CONTENT_W = W - PAD_L - PAD_R
  const CARD_W = CONTENT_W
  const INNER_W = CARD_W - CARD_PAD * 2

  const COL_CPU = '#4C9AFF'
  const COL_MEM = '#F5A623'
  const COL_UTIL = '#00D4AA'
  const COL_TEXT_SEC = 'rgba(255,255,255,0.50)'
  const COL_TEXT_DIM = 'rgba(255,255,255,0.25)'

  parts.push(`<rect width="${W}" height="9999" fill="#060A12"/>`)

  function buildCard(content: string[], cardH: number): string {
    return `<rect x="${PAD_L}" y="${y}" width="${CARD_W}" height="${cardH}" rx="8" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.10)" stroke-width="1"/>${content.join('')}`
  }

  // Host card
  if (snap.host) {
    const h = snap.host
    const cardParts: string[] = []
    let cy = y + CARD_PAD

    // Card head: title + value
    cardParts.push(`<text x="${PAD_L + CARD_PAD}" y="${cy + 11}" font-family="${SANS}" font-size="11" font-weight="700" letter-spacing="2" fill="${COL_TEXT_SEC}">TESLA HOST</text>`)
    const cpuValStr = h.cpu_pct != null ? Math.round(h.cpu_pct) + '%' : '–'
    cardParts.push(`<text x="${PAD_L + CARD_W - CARD_PAD}" y="${cy + 11}" font-family="${MONO}" font-size="15" font-weight="600" fill="${pctColor(h.cpu_pct)}" text-anchor="end">${esc(cpuValStr)}</text>`)
    cy += 15 + 4

    // Graph
    const graphX = PAD_L + CARD_PAD
    const graphW = INNER_W
    const graphH = 36
    const hostHist = hist.host || []
    const cpuData = hostHist.map(r => r.cpu)
    const memData = hostHist.map(r => r.mem)
    cardParts.push(graphSvg(graphX, cy, graphW, graphH, [
      { data: cpuData, color: COL_CPU },
      { data: memData, color: COL_MEM }
    ]))
    cy += graphH + 2

    // Legend
    cardParts.push(`<rect x="${graphX}" y="${cy + 2}" width="8" height="8" rx="2" fill="${COL_CPU}"/>`)
    cardParts.push(`<text x="${graphX + 12}" y="${cy + 10}" font-family="${MONO}" font-size="10" fill="${COL_TEXT_SEC}">CPU</text>`)
    cardParts.push(`<rect x="${graphX + 40}" y="${cy + 2}" width="8" height="8" rx="2" fill="${COL_MEM}"/>`)
    cardParts.push(`<text x="${graphX + 52}" y="${cy + 10}" font-family="${MONO}" font-size="10" fill="${COL_TEXT_SEC}">RAM</text>`)
    cy += 14

    // Bar rows: CPU, RAM, TEMP
    const barLabelW = 44
    const barNumW = 92
    const barTrackX = PAD_L + CARD_PAD + barLabelW + 8
    const barTrackW = INNER_W - barLabelW - 8 - barNumW - 8
    const barNumX = PAD_L + CARD_W - CARD_PAD

    function htopBarRow(label: string, pct: number | null, fillColor: string, numText: string, numColor?: string): string {
      let s = ''
      s += `<text x="${PAD_L + CARD_PAD}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_SEC}">${esc(label)}</text>`
      s += barSvg(barTrackX, cy + 2, barTrackW, 9, pct, fillColor, 4)
      s += `<text x="${barNumX}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${numColor || COL_TEXT_SEC}" text-anchor="end">${esc(numText)}</text>`
      cy += 12
      return s
    }

    cardParts.push(htopBarRow('CPU', h.cpu_pct, COL_CPU, h.cpu_pct != null ? Math.round(h.cpu_pct) + '%' : '–'))
    cardParts.push(htopBarRow('RAM', h.mem_pct, COL_MEM, h.mem_used_gb + '/' + h.mem_total_gb + ' G'))
    const tc = h.cpu_temp_c
    const tCol = tempColor(tc)
    cardParts.push(htopBarRow('TEMP', tc, tCol, tc != null ? Math.round(tc) + '°C' : '–', tCol))

    // Sub line
    const subParts: string[] = []
    if (h.cores != null) subParts.push(h.cores + ' cores')
    if (h.load1 != null) subParts.push('load ' + h.load1)
    if (subParts.length > 0) {
      cardParts.push(`<text x="${PAD_L + CARD_PAD}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_DIM}">${esc(subParts.join(' · '))}</text>`)
      cy += 12
    }

    const cardH = cy - y + CARD_PAD
    parts.push(buildCard(cardParts, cardH))
    y = cy + CARD_PAD + 6
  }

  // Server cards
  if (snap.servers.length === 0) {
    const cardParts: string[] = []
    let cy = y + CARD_PAD
    cardParts.push(`<text x="${PAD_L + CARD_PAD}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_DIM}">No model is serving.</text>`)
    cy += 12
    const cardH = cy - y + CARD_PAD
    parts.push(buildCard(cardParts, cardH))
    y = cy + CARD_PAD + 6
  } else {
    for (const srv of snap.servers) {
      const cardParts: string[] = []
      let cy = y + CARD_PAD

      // Card head
      cardParts.push(`<text x="${PAD_L + CARD_PAD}" y="${cy + 11}" font-family="${SANS}" font-size="11" font-weight="700" letter-spacing="2" fill="${COL_TEXT_SEC}">${esc(srv.model.toUpperCase())}</text>`)
      cardParts.push(`<text x="${PAD_L + CARD_PAD + 100}" y="${cy + 11}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_DIM}">${esc(srv.ctxSize)}</text>`)
      cardParts.push(`<text x="${PAD_L + CARD_W - CARD_PAD}" y="${cy + 11}" font-family="${MONO}" font-size="12" font-weight="600" fill="${esc(srv.color)}" text-anchor="end">${esc(srv.icon + ' ' + srv.label)}</text>`)
      cy += 15 + 4

      // Activity graph
      const graphX = PAD_L + CARD_PAD
      const graphW = INNER_W
      const graphH = 36
      const key = srv.box + ':' + srv.port
      const actData = (hist.servers && hist.servers[key]) || []
      cardParts.push(graphSvg(graphX, cy, graphW, graphH, [{ data: actData, color: COL_CPU, fill: true }]))
      cy += graphH + 4

      // Bar rows
      const barLabelW = 44
      const barNumW = 92
      const barTrackX = PAD_L + CARD_PAD + barLabelW + 8
      const barTrackW = INNER_W - barLabelW - 8 - barNumW - 8
      const barNumX = PAD_L + CARD_W - CARD_PAD

      function htopBarRow2(label: string, pct: number | null, fillColor: string, numText: string, numColor?: string): string {
        let s = ''
        s += `<text x="${PAD_L + CARD_PAD}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_SEC}">${esc(label)}</text>`
        s += barSvg(barTrackX, cy + 2, barTrackW, 9, pct, fillColor, 4)
        s += `<text x="${barNumX}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${numColor || COL_TEXT_SEC}" text-anchor="end">${esc(numText)}</text>`
        cy += 12
        return s
      }

      cardParts.push(htopBarRow2('VRAM', srv.vramPct, COL_MEM, srv.vram + ' ' + srv.vramGb))
      const tCol = tempColor(srv.tempC)
      cardParts.push(htopBarRow2('TEMP', srv.tempC, tCol, srv.temp, tCol))
      cardParts.push(htopBarRow2('ACT', srv.activityPct, COL_CPU, srv.gpu))

      // GPU grid
      if (srv.gpus.length > 0) {
        cy += 4
        const gpuLabelW = 44
        const gpuTempW = 40
        const gpuBarX = PAD_L + CARD_PAD + gpuLabelW + 8
        const gpuBarW = INNER_W - gpuLabelW - 8 - gpuTempW - 8
        const gpuTempX = PAD_L + CARD_W - CARD_PAD
        for (const g of srv.gpus) {
          cardParts.push(`<text x="${PAD_L + CARD_PAD}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_SEC}">${esc(g.name)}</text>`)
          cardParts.push(barSvg(gpuBarX, cy + 3, gpuBarW, 6, g.util, COL_UTIL, 3))
          const tempStr = g.temp != null ? g.temp + '°' : '–'
          cardParts.push(`<text x="${gpuTempX}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${tempColor(g.temp)}" text-anchor="end">${esc(tempStr)}</text>`)
          cy += 12
        }
      }

      // Slots
      if (srv.slots.length > 0) {
        cy += 2
        const slotLabelW = 44
        const slotNumW = 58
        const slotSpeedW = 60
        const slotBarX = PAD_L + CARD_PAD + slotLabelW + 6
        const slotBarW = INNER_W - slotLabelW - 6 - slotNumW - 6 - slotSpeedW - 6
        const slotNumX = slotBarX + slotBarW + 6 + slotNumW
        const slotSpeedX = PAD_L + CARD_W - CARD_PAD
        for (const slot of srv.slots) {
          cardParts.push(`<text x="${PAD_L + CARD_PAD}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_SEC}">CTX${slot.id}</text>`)
          const pct = slot.total > 0 ? (slot.used / slot.total) * 100 : 0
          const barColor = slot.busy ? COL_UTIL : COL_CPU
          cardParts.push(barSvg(slotBarX, cy + 3, slotBarW, 6, pct, barColor, 3))
          const ctxStr = ctxShort(slot.used) + '/' + ctxShort(slot.total)
          cardParts.push(`<text x="${slotNumX}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_SEC}" text-anchor="end">${esc(ctxStr)}</text>`)
          if (slot.tps !== null) {
            const r = Math.round(slot.tps)
            const col = tpsColor(slot.tps)
            cardParts.push(`<text x="${slotSpeedX}" y="${cy + 10}" font-family="${MONO}" font-size="11" font-weight="700" fill="${col}" text-anchor="end">${r} tok/s</text>`)
          } else if (slot.busy) {
            cardParts.push(`<text x="${slotSpeedX}" y="${cy + 10}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_DIM}" text-anchor="end">busy</text>`)
          }
          cy += 12
        }
      }

      const cardH = cy - y + CARD_PAD
      parts.push(buildCard(cardParts, cardH))
      y = cy + CARD_PAD + 6
    }
  }

  // Bottom card
  {
    const cardParts: string[] = []
    let cy = y + CARD_PAD
    const colW = (INNER_W - 10) / 2
    const leftX = PAD_L + CARD_PAD
    const rightX = PAD_L + CARD_PAD + colW + 10

    // COMFY title
    cardParts.push(`<text x="${leftX}" y="${cy + 11}" font-family="${SANS}" font-size="11" font-weight="700" letter-spacing="1" fill="${COL_TEXT_SEC}">COMFY</text>`)
    // CPU MODELS title
    cardParts.push(`<text x="${rightX}" y="${cy + 11}" font-family="${SANS}" font-size="11" font-weight="700" letter-spacing="1" fill="${COL_TEXT_SEC}">CPU MODELS</text>`)
    cy += 15 + 4

    const maxRows = Math.max(snap.comfy.length, snap.cpu.length)
    if (snap.comfy.length === 0 && snap.cpu.length === 0) {
      cardParts.push(`<text x="${leftX}" y="${cy + 11}" font-family="${MONO}" font-size="11" fill="${COL_TEXT_DIM}">none</text>`)
      cy += 15
    } else {
      for (let i = 0; i < maxRows; i++) {
        const c = snap.comfy[i]
        if (c) {
          const working = c.running > 0 || c.pending > 0
          cardParts.push(`<circle cx="${leftX + 4}" cy="${cy + 7}" r="3.5" fill="${dotColor(c.up, working)}"/>`)
          let txt = String(c.port)
          if (c.up && working) txt += ' ▶' + c.running + (c.pending > 0 ? '+' + c.pending : '')
          cardParts.push(`<text x="${leftX + 12}" y="${cy + 11}" font-family="${MONO}" font-size="11" fill="rgba(255,255,255,0.92)">${esc(txt)}</text>`)
        }
        const svc = snap.cpu[i]
        if (svc) {
          cardParts.push(`<circle cx="${rightX + 4}" cy="${cy + 7}" r="3.5" fill="${dotColor(svc.up, svc.busy)}"/>`)
          cardParts.push(`<text x="${rightX + 12}" y="${cy + 11}" font-family="${MONO}" font-size="11" fill="rgba(255,255,255,0.92)">${esc(svc.name)}</text>`)
        }
        cy += 15
      }
    }
    const cardH = cy - y + CARD_PAD
    parts.push(buildCard(cardParts, cardH))
    y = cy + CARD_PAD + 6
  }

  const H = Math.ceil(y)
  parts[0] = `<rect width="${W}" height="${H}" fill="#060A12"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`
}
