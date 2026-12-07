export type GpuView = { name: string; util: number | null; temp: number | null }

// One llama.cpp slot: its own context window. `used` = tokens of its last or current request.
// `decoded` = tokens generated so far for the slot's request; `tps` = its own tokens a second, null while not generating.
export type SlotView = { id: number; used: number; total: number; busy: boolean; decoded: number; tps: number | null }

// One llama server (one loaded model) on one box.
export type ServerView = {
  box: string
  port: number
  model: string
  ctxSize: string
  state: 'generating' | 'reading' | 'stalled' | 'loading' | 'down' | 'idle' | 'offline'
  icon: string
  label: string
  detail: string
  color: string
  gpu: string
  temp: string
  vram: string
  vramGb: string
  activityPct: number | null
  tempC: number | null
  vramPct: number | null
  ctxUsed: string
  tps: string
  gpus: GpuView[]
  slots: SlotView[]
}

export type ComfyPort = { port: number; up: boolean; running: number; pending: number }

// A model served on a box's CPU (embeddings, speech): up from its health check, busy from its slots when it has them.
export type CpuSvc = { name: string; up: boolean; busy: boolean }

// The box's CPU, RAM and CPU temperature, from the stats agent's /host; null until it answers.
export type HostView = { cpu_pct: number | null; cores: number | null; load1: number | null; mem_used_gb: number; mem_total_gb: number; mem_pct: number | null; swap_used_gb: number; swap_total_gb: number; cpu_temp_c: number | null }

// History for the guiHTOP graphs, oldest first, at most 60 points each. servers is keyed by box + ':' + port (activity %).
export type Hist = { host: { cpu: number | null; mem: number | null }[]; servers: Record<string, (number | null)[]> }

// The desktop pane's look.
export type Skin = 'classic' | 'htop'

declare module 'claude-code' {
  interface PluginState {
    'llm-dashboard': { servers: Shaped<ServerView[]>; comfy: Shaped<ComfyPort[]>; cpu: Shaped<CpuSvc[]>; bandOff: Shaped<boolean>; host: Shaped<HostView | null>; hist: Shaped<Hist>; skin: Shaped<Skin> }
  }
}
