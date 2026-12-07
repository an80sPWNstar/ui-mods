// The panel <-> worker contract.
import type { ComfyPort, CpuSvc, HostView, ServerView } from './view-types'

export type Snapshot = { servers: ServerView[]; comfy: ComfyPort[]; cpu: CpuSvc[]; host: HostView | null; at: number }

declare module 'orca' {
  interface PluginRequests {
    /** The latest reading; the first call starts the worker's 3 s poll. */
    'gpu.snapshot': { output: Snapshot }
    /** Re-reads the ComfyUI ports with a scan, then answers the new reading. */
    'gpu.scan': { output: Snapshot }
  }
  interface PluginPanelEvents {
    /** Posted to every open panel after each poll. */
    'gpu.changed': Snapshot
  }
}
