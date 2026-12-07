import { assert, mountWorker, test } from 'orca/testing'
import * as main from './worker'

const TESLA = 'http://192.168.50.70:3080/__gpu/tesla'

// Answers the URLs the worker polls; everything else is down.
function fakeFetch(url: string): { ok: boolean; json: () => Promise<unknown> } {
  const ok = (body: unknown) => ({ ok: true, json: async () => body })
  const stats = { state: 'idle', model: 'Qwen4-35B-A3B', summary: { activity_pct: 0, temp_avg_c: 40, vram_pct: 92 }, gpus: [] }
  if (url === TESLA + '/servers') return ok([{ port: 8080, model: 'Qwen4-35B-A3B' }])
  if (url === TESLA + '/stats?port=8080') return ok(stats)
  if (url === 'http://192.168.50.70:8080/slots') return ok([{ id: 0, n_ctx: 491520, n_prompt_tokens: 2048, is_processing: true, next_token: [{ n_decoded: 10 }] }])
  if (url.startsWith('http://192.168.50.70:3080/__gallery-api/status')) {
    return ok({ instances: [{ port: 8190, up: true, running: url.includes('scan=1') ? 1 : 0, pending: 0 }] })
  }
  if (url === 'http://192.168.50.70:8095/health' || url === 'http://192.168.50.70:9000/health') return ok({ status: 'ok' })
  if (url === TESLA + '/host') return ok({ cpu_pct: 1.2, cores: 24, load1: 1.8, mem_used_gb: 47.7, mem_total_gb: 94.1, mem_pct: 51, swap_used_gb: 6.1, swap_total_gb: 8, cpu_temp_c: 53.5 })
  if (url === 'http://192.168.50.70:8095/slots') return ok([{ id: 0, is_processing: true }])
  return { ok: false, json: async () => null }
}

test('gpu.snapshot answers the servers, ComfyUI ports and CPU models, and posts them', async () => {
  const real = globalThis.fetch
  globalThis.fetch = (async (u: any) => fakeFetch(String(u))) as any
  try {
    const w = await mountWorker(main)
    const snap = await w.request('gpu.snapshot')
    assert.equal(snap.servers.length, 1)
    assert.equal(snap.servers[0]!.model, 'Qwen4 35B')
    assert.equal(snap.servers[0]!.slots[0]!.used, 2058)
    assert.equal(snap.servers[0]!.slots[0]!.busy, true)
    assert.deepEqual(snap.comfy, [{ port: 8190, up: true, running: 0, pending: 0 }])
    assert.deepEqual(snap.cpu, [
      { name: 'embed', up: true, busy: true },
      { name: 'whisper', up: true, busy: false },
      { name: 'tts', up: false, busy: false },
    ])
    assert.equal(snap.host?.cpu_temp_c, 53.5)
    assert.equal(snap.host?.mem_total_gb, 94.1)
    assert.equal(w.posts.some(p => p.event === 'gpu.changed'), true)
    const scanned = await w.request('gpu.scan')
    assert.equal(scanned.comfy[0]!.running, 1)
  } finally {
    globalThis.fetch = real
  }
})
