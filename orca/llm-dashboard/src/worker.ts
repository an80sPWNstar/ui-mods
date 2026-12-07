// Polls the gpu-stats agents, llama.cpp /slots, the ComfyUI gallery status and tesla's CPU
// models every 3 s, and posts the reading to every open GPU panel. The data logic in
// dashboard-core.ts is a copy of the Claude Code llm-dashboard mod's (claude-code/llm-dashboard/hooks); keep the two in sync.
import type { OrcaWorkerApi } from 'orca/worker'
import { AGENTS, COMFY_URL, CPU_SERVICES, describeServer, isServing, parseSlots, slotTps } from './dashboard-core'
import type { Stats } from './dashboard-core'
import type { Snapshot } from './protocol'
import type { ComfyPort, CpuSvc, HostView, ServerView } from './view-types'

const POLL_MS = 3000
const FETCH_TIMEOUT_MS = 2500

// Fetches url and parses its JSON; null on any failure.
async function getJson(url: string): Promise<any> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  }
}

// Last n_decoded reading per `${box}:${port}:${slot}`, for per-slot speed.
const slotPrev = new Map<string, { decoded: number; at: number }>()

async function pollGpu(): Promise<ServerView[]> {
  const perAgent = await Promise.all(AGENTS.map(async a => {
    const list = await getJson(a.base + '/servers')
    if (!Array.isArray(list)) return [] as ServerView[]
    return Promise.all(list.map(async (s: any) => {
      const [stats, rawSlots] = await Promise.all([
        getJson(a.base + '/stats?port=' + s.port),
        getJson('http://' + a.host + ':' + s.port + '/slots'),
      ])
      const at = Date.now()
      const slots = parseSlots(rawSlots).map(sl => {
        const key = a.box + ':' + s.port + ':' + sl.id
        const tps = slotTps(slotPrev.get(key), sl.decoded, at, sl.busy)
        slotPrev.set(key, { decoded: sl.decoded, at })
        return { ...sl, tps }
      })
      return describeServer(a.box, s.port, stats as Stats | null, slots)
    }))
  }))
  return perAgent.flat().filter(isServing)
}

async function pollComfy(withScan: boolean): Promise<ComfyPort[]> {
  const d = await getJson(withScan ? COMFY_URL + '?scan=1' : COMFY_URL)
  return Array.isArray(d?.instances)
    ? d.instances.map((i: any) => ({ port: i.port, up: !!i.up, running: i.running ?? 0, pending: i.pending ?? 0 }))
    : []
}

async function pollCpu(): Promise<CpuSvc[]> {
  return Promise.all(CPU_SERVICES.map(async c => {
    const up = (await getJson(c.health)) !== null
    const slots = up && c.slots ? await getJson(c.slots) : null
    const busy = Array.isArray(slots) && slots.some((x: any) => x?.is_processing === true)
    return { name: c.name, up, busy }
  }))
}

// tesla's CPU, RAM, swap and CPU temperature; null when the agent has no /host yet.
async function pollHost(): Promise<HostView | null> {
  const tesla = AGENTS.find(a => a.box === 'tesla')
  const d = tesla ? await getJson(tesla.base + '/host') : null
  return d && typeof d === 'object' && 'mem_total_gb' in d ? (d as HostView) : null
}

export default function activate(orca: OrcaWorkerApi): void {
  let last: Snapshot | null = null
  let timer: ReturnType<typeof setInterval> | null = null

  const poll = async (withScan = false): Promise<Snapshot> => {
    const [servers, comfy, cpu, host] = await Promise.all([pollGpu(), pollComfy(withScan), pollCpu(), pollHost()])
    last = { servers, comfy, cpu, host, at: Date.now() }
    orca.panels.post('gpu.changed', last)
    return last
  }

  const start = (): void => {
    if (timer) return
    timer = setInterval(() => { void poll() }, POLL_MS)
    // Never keeps a test run (or a stopping worker) alive on its own.
    ;(timer as any).unref?.()
  }

  orca.panels.handle('gpu.snapshot', async () => {
    start()
    return last ?? (await poll())
  })
  orca.panels.handle('gpu.scan', async () => {
    start()
    return poll(true)
  })
}
