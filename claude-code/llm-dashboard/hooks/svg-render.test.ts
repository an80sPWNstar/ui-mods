import { expect, test } from 'claude-code/testing'

import { dotColor, esc, renderClassicSvg, renderHtopSvg, SVG_WIDTH, tpsColor } from './svg-render'
import type { Hist, Snap } from './svg-render'

const server = (over: any = {}) => ({
  box: 'tesla', port: 8080, model: 'Qwen4 35B', ctxSize: '2×480k', state: 'generating', icon: '●', label: 'Generating',
  detail: '', color: '#22d3ee', gpu: '20%', temp: '42°C', vram: '92%', vramGb: '73.7/80 G', activityPct: 20, tempC: 42, vramPct: 92,
  ctxUsed: '', tps: '', gpus: [{ name: 'GPU0', util: 30, temp: 40 }, { name: 'GPU1', util: 35, temp: 41 }],
  slots: [
    { id: 0, used: 4096, total: 491520, busy: true, decoded: 900, tps: 25.2 },
    { id: 1, used: 2048, total: 491520, busy: true, decoded: 0, tps: null },
  ],
  ...over,
})

const SNAP: Snap = {
  servers: [server() as any, server({ port: 8082, model: 'Gemma4 26B <x>', ctxSize: '256k', slots: [{ id: 0, used: 81000, total: 262144, busy: true, decoded: 500, tps: 86 }] }) as any],
  comfy: [{ port: 8190, up: true, running: 1, pending: 2 }, { port: 8192, up: false, running: 0, pending: 0 }],
  cpu: [{ name: 'embed', up: true, busy: true }, { name: 'tts', up: true, busy: false }],
  host: { cpu_pct: 17, cores: 24, load1: 2.2, mem_used_gb: 49.2, mem_total_gb: 94.1, mem_pct: 52, swap_used_gb: 0, swap_total_gb: 8, cpu_temp_c: 64 },
}
const HIST: Hist = {
  host: Array.from({ length: 60 }, (_, i) => ({ cpu: i % 30, mem: 50 })),
  servers: { 'tesla:8080': Array.from({ length: 60 }, (_, i) => (i % 2 ? 20 : null)), 'tesla:8082': [10, 90] },
}

test('helpers', () => {
  expect(esc(`a<b>&"c'`)).toBe('a&lt;b&gt;&amp;&quot;c&apos;')
  expect([tpsColor(19.4), tpsColor(19.6), tpsColor(49.4), tpsColor(49.6)]).toEqual(['#FF4757', '#FFC857', '#FFC857', '#D7DEE8'])
  expect([dotColor(false, true), dotColor(true, true), dotColor(true, false)]).toEqual(['#FF4757', '#4ADE80', '#FF9500'])
})

for (const [name, render] of [['classic', renderClassicSvg], ['htop', renderHtopSvg]] as const) {
  test(name + ': one well-formed svg sized to its content', () => {
    const s = render(SNAP, HIST)
    expect(s.startsWith('<svg')).toBe(true)
    expect(s.trimEnd().endsWith('</svg>')).toBe(true)
    expect((s.match(/<svg/g) ?? []).length).toBe(1)
    const w = Number(/<svg[^>]*\swidth="(\d+(?:\.\d+)?)"/.exec(s)?.[1])
    const h = Number(/<svg[^>]*\sheight="(\d+(?:\.\d+)?)"/.exec(s)?.[1])
    expect(w).toBe(SVG_WIDTH)
    expect(h > 300 && h < 3000).toBe(true)
    expect(s.length < 120000).toBe(true)
    // A shorter snapshot is a shorter picture: the height is computed, not fixed.
    const one = render({ ...SNAP, servers: [SNAP.servers[0]!] }, HIST)
    expect(Number(/<svg[^>]*\sheight="(\d+(?:\.\d+)?)"/.exec(one)?.[1]) < h).toBe(true)
  })

  test(name + ': shows the models, slots, speeds in their colours, ports and CPU models', () => {
    const s = render(SNAP, HIST)
    for (const t of ['TESLA', 'Qwen4 35B', 'Gemma4 26B &lt;x&gt;', 'CTX0', 'CTX1', '4k/480k', '79k/256k', 'GPU0', 'COMFY', '8190', '8192', 'embed', 'tts'])
      expect(s.toLowerCase().includes(t.toLowerCase())).toBe(true)
    expect(s.includes('<x>')).toBe(false)
    expect(/fill="#FFC857"[^>]*>25 tok\/s|>25 tok\/s/.test(s)).toBe(true)
    expect(s.includes('#FFC857')).toBe(true)
    expect(s.includes('86 tok/s')).toBe(true)
    expect(s.includes('#D7DEE8')).toBe(true)
    expect(s.includes('busy')).toBe(true)
    expect(s.includes('#FF4757') && s.includes('#4ADE80') && s.includes('#FF9500')).toBe(true)
  })

  test(name + ': host card, and an empty snapshot', () => {
    const s = render(SNAP, HIST)
    expect(s.includes('64')).toBe(true)
    expect(s.includes('49.2')).toBe(true)
    const none = render({ servers: [], comfy: [], cpu: [], host: null }, { host: [], servers: {} })
    expect(none.includes('No model is serving.')).toBe(true)
  })
}

test('htop draws history graphs', () => {
  const s = renderHtopSvg(SNAP, HIST)
  expect((s.match(/<polyline|<path/g) ?? []).length >= 3).toBe(true)
  expect(s.includes('#060A12')).toBe(true)
})
