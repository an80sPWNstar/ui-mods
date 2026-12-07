import type { ComfyPort, CpuSvc, ServerView } from '../types'
import { bar, COLORS, comfyItem, cpuItem, slotRow } from './dashboard-core'

// The elements `$.ui.resolve(e)` returned for the pane.
export type Els = { Box: any; Text: any; Button: any }

// The dashboard pane: one card per serving model, then two columns: ComfyUI ports and CPU models.
export function renderPane(els: Els, servers: ServerView[], comfy: ComfyPort[], cpu: CpuSvc[], width: number, onScan: () => void): any {
  const { Box, Text, Button } = els
  const barW = Math.max(8, width - 2)
  const gpuW = Math.max(4, width - 12)

  return (
    <Box flexDirection="column">
      {servers.map(v => (
        <Box flexDirection="column" marginBottom={2} key={v.box + ':' + v.port}>
          <Text>
            <Text bold color={COLORS.text}>{v.box.toUpperCase()}</Text>
            {v.model ? <Text color={COLORS.cyan}>{' ' + v.model}</Text> : null}
            {v.ctxSize ? <Text color={COLORS.muted}>{' ' + v.ctxSize}</Text> : null}
          </Text>
          <Text color={v.color}>{v.icon + ' ' + v.label}</Text>
          <Text key="gap1">{' '}</Text>
          <Text>
            <Text color={COLORS.muted}>VRAM </Text><Text bold color={COLORS.violet}>{v.vram}</Text>
            {v.vramGb ? <Text color={COLORS.muted}>{' ' + v.vramGb}</Text> : null}
          </Text>
          {(() => { const [on, off] = bar(v.vramPct === null ? null : v.vramPct / 100, barW); return <Text><Text color={COLORS.violet}>{on}</Text><Text color={COLORS.sep}>{off}</Text></Text> })()}
          <Text><Text color={COLORS.muted}>AVG TEMP </Text><Text bold color={COLORS.amber}>{v.temp}</Text></Text>
          {(() => { const [on, off] = bar(v.tempC === null ? null : v.tempC / 100, barW); return <Text><Text color={COLORS.amber}>{on}</Text><Text color={COLORS.sep}>{off}</Text></Text> })()}
          {v.gpus.map(g => {
            const [on, off] = bar(g.util === null ? null : g.util / 100, gpuW)
            return (
              <Text key={g.name}>
                <Text color={COLORS.muted}>{g.name.padEnd(5)}</Text>
                <Text color={COLORS.cyan}>{on}</Text>
                <Text color={COLORS.sep}>{off}</Text>
                <Text color={COLORS.amber}>{g.temp === null ? ' –' : ' ' + g.temp + '°'}</Text>
              </Text>
            )
          })}
          <Text key="gap2">{' '}</Text>
          <Text><Text color={COLORS.muted}>ACTIVITY </Text><Text bold color={COLORS.cyan}>{v.gpu}</Text></Text>
          {(() => { const [on, off] = bar(v.activityPct === null ? null : v.activityPct / 100, barW); return <Text><Text color={COLORS.cyan}>{on}</Text><Text color={COLORS.sep}>{off}</Text></Text> })()}
          {v.slots.map(s => (
            <Text key={'slot' + s.id}>{slotRow(s, width).map((g, i) => <Text key={i} color={g.color} bold={g.bold}>{g.text}</Text>)}</Text>
          ))}
        </Box>
      ))}
      {servers.length === 0 ? <Text dimColor>No model is serving.</Text> : null}
      <Box flexDirection="row" key="bottom">
        <Box flexDirection="column" width="50%" key="comfy">
          <Box flexDirection="row">
            <Text color={COLORS.muted}>{'COMFY '}</Text>
            <Button key="scan" label="Scan" onPress={onScan} />
          </Box>
          {comfy.map(p => <Text key={p.port}>{comfyItem(p).map((g, i) => <Text key={i} color={g.color}>{g.text}</Text>)}</Text>)}
          {comfy.length === 0 ? <Text dimColor>none</Text> : null}
        </Box>
        <Box flexDirection="column" width="50%" key="cpu">
          <Text color={COLORS.muted}>CPU</Text>
          {cpu.map(c => <Text key={c.name}>{cpuItem(c).map((g, i) => <Text key={i} color={g.color}>{g.text}</Text>)}</Text>)}
        </Box>
      </Box>
    </Box>
  )
}