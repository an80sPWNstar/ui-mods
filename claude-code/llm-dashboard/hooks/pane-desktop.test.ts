import { expect, test } from 'claude-code/testing'

import { barSource, dotColor, graphSource, tpsColor } from './pane-desktop'

test('speed and dot colours', () => {
  expect([tpsColor(19.4), tpsColor(19.6), tpsColor(49.4), tpsColor(49.6)]).toEqual(['#FF4757', '#FFC857', '#FFC857', '#D7DEE8'])
  expect([dotColor(false, true), dotColor(true, true), dotColor(true, false)]).toEqual(['#FF4757', '#4ADE80', '#FF9500'])
})

test('a bar stretches and fills its percent', () => {
  const s = barSource(25, '#a78bfa', '#334155', 6)
  expect(s.includes('preserveAspectRatio="none"')).toBe(true)
  expect(s.includes('width="75.0"')).toBe(true)
  expect(barSource(null, '#a78bfa', '#334155', 6).includes('#a78bfa')).toBe(false)
  expect(barSource(250, '#a78bfa', '#334155', 6).includes('width="300.0"')).toBe(true)
})

test('a graph draws a line per run of values, with gaps for nulls', () => {
  const s = graphSource([{ data: [10, 20, null, 30, 40], color: '#4C9AFF', area: true }], 36)
  expect((s.match(/<polyline/g) ?? []).length).toBe(2)
  expect((s.match(/<polygon/g) ?? []).length).toBe(2)
  expect(graphSource([{ data: [], color: '#4C9AFF' }], 36).includes('<polyline')).toBe(false)
  expect(s.includes('vector-effect="non-scaling-stroke"')).toBe(true)
})
