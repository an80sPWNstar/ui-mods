import { assert, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('describeBox logic', async () => {
  const boxTesla = { box: 'tesla', hideWhenDown: false }
  const boxRtx = { box: 'rtx', hideWhenDown: true }

  // (a) generating with tps and summary
  const statsA = {
    state: 'generating',
    tps: 41.23,
    summary: { activity_pct: 50, temp_avg_c: 44, vram_pct: 87 }
  }
  const resA = main.describeBox(boxTesla, statsA, null, 1000)
  assert.equal(resA.text, 'tesla ● 41.2 t/s · GPU 50% · 44°C · VRAM 87%')
  assert.equal(resA.tone, 'accent')

  // (b) null stats with hideWhenDown true
  const resB = main.describeBox(boxRtx, null, null, 1000)
  assert.equal(resB.visible, false)
  assert.equal(resB.tone, 'danger')

  // (c) state down for rtx with hideWhenDown true
  const resC = main.describeBox(boxRtx, { state: 'down' }, null, 1000)
  assert.equal(resC.visible, false)

  // (d) idle with failingSince 0 and now 6000 (stale)
  const resD = main.describeBox(boxTesla, { state: 'idle' }, 0, 6000)
  assert.match(resD.text, /stale/)
  assert.equal(resD.tone, 'warning')

  // (e) unknown state
  const resE = main.describeBox(boxTesla, { state: 'weird' }, null, 1000)
  assert.match(resE.text, /○ idle/)

  // (f) tooltip model null
  const resF = main.describeBox(boxTesla, { state: 'generating', tps: 41.2, model: null }, null, 1000)
  assert.match(resF.tooltip, /^tesla: no model loaded/)

  // (g) many GPUs: tooltip stays within Orca's 256-character limit
  const gpus = Array.from({ length: 8 }, (_, i) => ({ index: i, name: 'Tesla P100-PCIE-16GB', util_pct: 99, temp_c: 70, mem_used_gb: 15.9, mem_total_gb: 16 }))
  const resG = main.describeBox(boxTesla, { state: 'idle', model: 'Gemma4-26B-A4B-Balanced-Q8', ctx_used_pct: 12, gpus }, null, 1000)
  assert.ok(resG.tooltip.length <= 256)
})

test('worker mount and fetch', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ state: 'idle', summary: { activity_pct: 3 } })
  } as any)

  try {
    const worker = await mountWorker(main)
    // Wait for tick
    await new Promise(r => setTimeout(r, 50))
    
    const calls = worker.host.callsOf('statusBar.update')
    const teslaCall = calls.find((c: any) => c.id === 'gpu-tesla')
    
    assert.ok(teslaCall, 'Should have called statusBar.update for tesla')
    assert.match(teslaCall.text, /^tesla ○ idle/)
    
    await worker.deactivate()
  } finally {
    globalThis.fetch = originalFetch
  }
})
