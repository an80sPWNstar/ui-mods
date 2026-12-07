import { test } from "node:test"
import assert from "node:assert/strict"
import {
  DEFAULT_HOSTS,
  resolveTarget,
  statsUrl,
  describe,
  describeCloud,
  formatLine,
  pillSegments,
  pillBorderColor,
  pillText,
  describeActivity,
  fitSegments,
  COLORS,
} from "../llm-dashboard-core.js"

const TESLA_PROVIDERS = { tesla: { options: { baseURL: "http://192.168.50.70:8080/v1" } } }
const RTX_PROVIDERS = { rtx: { options: { baseURL: "http://127.0.0.1:8082/v1" } } }

const base = {
  box: "tesla",
  port: 8080,
  state: "idle",
  tps: 0,
  tokens_out: 0,
  elapsed_s: 0,
  prompt_progress: 0,
  since_last_token_s: 0,
  ctx_used_pct: 12,
  model: "m",
  summary: { activity_pct: 50, temp_avg_c: 61.4, vram_used_gb: 20, vram_total_gb: 24, vram_pct: 83 },
  gpus: [],
  down_reason: null,
}

const sample = (over = {}) => ({ ...base, ...over })

const opts = { box: "tesla", failingSinceMs: null, nowMs: 0 }

test("resolveTarget: tesla provider resolves to tesla stats endpoint", () => {
  const modelRef = { providerID: "tesla", modelID: "qwen" }
  assert.deepEqual(resolveTarget(modelRef, TESLA_PROVIDERS), {
    box: "tesla",
    port: 8080,
    stats: "http://192.168.50.70:3080/__gpu/tesla/stats",
    providerID: "tesla",
  })
})

test("resolveTarget: 127.0.0.1 resolves to rtx with explicit port", () => {
  const target = resolveTarget({ providerID: "rtx", modelID: "q" }, RTX_PROVIDERS)
  assert.deepEqual(target, {
    box: "rtx",
    port: 8082,
    stats: "http://127.0.0.1:8097/stats",
    providerID: "rtx",
  })
})

test("resolveTarget: https without explicit port defaults to 443 but unknown host is null", () => {
  const providers = { ds: { options: { baseURL: "https://api.deepseek.com/v1" } } }
  assert.equal(resolveTarget({ providerID: "ds", modelID: "x" }, providers), null)
})

test("resolveTarget: http without explicit port defaults to 80 for a known host", () => {
  const providers = { tesla: { options: { baseURL: "http://192.168.50.70/v1" } } }
  assert.equal(resolveTarget({ providerID: "tesla", modelID: "x" }, providers).port, 80)
})

test("resolveTarget: unknown providerID returns null", () => {
  assert.equal(resolveTarget({ providerID: "nope", modelID: "x" }, TESLA_PROVIDERS), null)
})

test("resolveTarget: null modelRef returns null", () => {
  assert.equal(resolveTarget(null, TESLA_PROVIDERS), null)
})

test("resolveTarget: undefined providers returns null", () => {
  assert.equal(resolveTarget({ providerID: "tesla", modelID: "x" }, undefined), null)
})

test("resolveTarget: unparseable baseURL returns null", () => {
  const providers = { tesla: { options: { baseURL: "not a url" } } }
  assert.equal(resolveTarget({ providerID: "tesla", modelID: "x" }, providers), null)
})

test("resolveTarget: custom hosts argument is honoured", () => {
  const hosts = { "10.0.0.5": { box: "lab", stats: "http://10.0.0.5/s" } }
  const providers = { lab: { options: { baseURL: "http://10.0.0.5:9000/v1" } } }
  assert.deepEqual(resolveTarget({ providerID: "lab", modelID: "x" }, providers, hosts), {
    box: "lab",
    port: 9000,
    stats: "http://10.0.0.5/s",
    providerID: "lab",
  })
  assert.equal(resolveTarget({ providerID: "lab", modelID: "x" }, providers, DEFAULT_HOSTS), null)
})

test("statsUrl: appends the port as a query parameter", () => {
  const target = { stats: "http://192.168.50.70:3080/__gpu/tesla/stats", port: 8080 }
  assert.equal(statsUrl(target), "http://192.168.50.70:3080/__gpu/tesla/stats?port=8080")
})

test("describe: generating shows tok/s with one decimal", () => {
  const view = describe(sample({ state: "generating", tps: 42.13 }), opts)
  assert.equal(view.state, "generating")
  assert.equal(view.icon, "●")
  assert.equal(view.label, "Generating")
  assert.equal(view.detail, "42.1 tok/s")
  assert.equal(view.color, "#22d3ee")
})

test("describe: reading shows prompt progress as a rounded percentage", () => {
  const view = describe(sample({ state: "reading", prompt_progress: 0.9 }), opts)
  assert.equal(view.state, "reading")
  assert.equal(view.icon, "⋯")
  assert.equal(view.label, "Reading")
  assert.equal(view.detail, "90%")
  assert.equal(view.color, "#a78bfa")
})

test("describe: stalled shows seconds since last token", () => {
  const view = describe(sample({ state: "stalled", since_last_token_s: 7 }), opts)
  assert.equal(view.state, "stalled")
  assert.equal(view.icon, "‖")
  assert.equal(view.label, "Stalled")
  assert.equal(view.detail, "no token 7s")
  assert.equal(view.color, "#fbbf24")
})

test("describe: loading shows amber Loading model", () => {
  const view = describe(sample({ state: "loading" }), opts)
  assert.equal(view.state, "loading")
  assert.equal(view.icon, "○")
  assert.equal(view.label, "Loading")
  assert.equal(view.detail, "model")
  assert.equal(view.color, "#fbbf24")
})

test("describe: down maps each down_reason to its detail", () => {
  const cases = [
    ["exited", "model exited"],
    ["hung", "probably hung"],
    ["not_loaded", "model not loaded"],
    [null, "no answer"],
  ]
  for (const [reason, detail] of cases) {
    const view = describe(sample({ state: "down", down_reason: reason }), opts)
    assert.equal(view.state, "down")
    assert.equal(view.icon, "✕")
    assert.equal(view.label, "Down")
    assert.equal(view.detail, detail)
    assert.equal(view.color, "#f87171")
  }
})

test("describe: idle shows ready", () => {
  const view = describe(sample({ state: "idle" }), opts)
  assert.equal(view.state, "idle")
  assert.equal(view.icon, "○")
  assert.equal(view.label, "Idle")
  assert.equal(view.detail, "ready")
  assert.equal(view.color, "#94a3b8")
})

test("describe: unknown state is treated as idle", () => {
  const view = describe(sample({ state: "weird" }), opts)
  assert.equal(view.state, "idle")
  assert.equal(view.detail, "ready")
})

test("describe: numbers are formatted from summary and ctx", () => {
  const view = describe(sample({ state: "idle" }), opts)
  assert.equal(view.box, "tesla")
  assert.equal(view.activity, "50%")
  assert.equal(view.temp, "61.4°")
  assert.equal(view.vram, "83%")
  assert.equal(view.ctx, "12%")
})

test("describe: null stats means agent unreachable with dash numbers", () => {
  const view = describe(null, opts)
  assert.equal(view.state, "down")
  assert.equal(view.detail, "agent unreachable")
  assert.equal(view.activity, "–")
  assert.equal(view.temp, "–")
  assert.equal(view.vram, "–")
  assert.equal(view.ctx, "–")
  assert.equal(view.stale, false)
})

test("describe: missing summary gives dash numbers", () => {
  const stats = sample({ state: "idle" })
  delete stats.summary
  const view = describe(stats, opts)
  assert.equal(view.activity, "–")
  assert.equal(view.temp, "–")
  assert.equal(view.vram, "–")
})

test("describe: stale becomes true at 5000 ms of failing and not before", () => {
  const stats = sample({ state: "idle" })
  assert.equal(describe(stats, { box: "tesla", failingSinceMs: 1000, nowMs: 5999 }).stale, false)
  assert.equal(describe(stats, { box: "tesla", failingSinceMs: 1000, nowMs: 6000 }).stale, true)
})

test("describe: stale is false when failingSinceMs is null", () => {
  const view = describe(sample({ state: "idle" }), { box: "tesla", failingSinceMs: null, nowMs: 999999 })
  assert.equal(view.stale, false)
})

test("formatLine: exact plain-text line for a generating sample", () => {
  const view = describe(sample({ state: "generating", tps: 42.13 }), opts)
  assert.equal(formatLine(view), "● tesla 42.1 tok/s │ GPU 50% │ 61.4° │ VRAM 83% │ ctx 12%")
})

test("formatLine: appends stale suffix", () => {
  const view = describe(sample({ state: "generating", tps: 42.13 }), {
    box: "tesla",
    failingSinceMs: 0,
    nowMs: 5000,
  })
  assert.equal(formatLine(view), "● tesla 42.1 tok/s │ GPU 50% │ 61.4° │ VRAM 83% │ ctx 12% · stale")
})

test("describeCloud: deepseek model gives provider as box and model as detail", () => {
  const view = describeCloud({ providerID: "deepseek", modelID: "deepseek-flash" })
  assert.equal(view.state, "cloud")
  assert.equal(view.box, "deepseek")
  assert.equal(view.detail, "deepseek-flash")
  assert.equal(view.cloud, true)
})

test("describeCloud: null modelRef gives box cloud and detail no model", () => {
  const view = describeCloud(null)
  assert.equal(view.box, "cloud")
  assert.equal(view.detail, "no model")
})

test("formatLine: exact line for a cloud view", () => {
  assert.equal(
    formatLine(describeCloud({ providerID: "deepseek", modelID: "deepseek-flash" })),
    "☁ deepseek deepseek-flash · cloud",
  )
})

const generatingSample = sample({
  state: "generating",
  tps: 42.13,
  ctx_used_pct: 43,
  model: "Qwen3.8-Flash-Next",
  summary: { activity_pct: 67, temp_avg_c: 58, vram_used_gb: 61.6, vram_total_gb: 64, vram_pct: 96 },
})

const idleBox = (box, activity, temp, vram) =>
  describe(
    sample({ state: "idle", summary: { activity_pct: activity, temp_avg_c: temp, vram_pct: vram } }),
    { box, failingSinceMs: null, nowMs: 0 },
  )

test("describe: vramGb is used/total with G suffix, empty when missing", () => {
  assert.equal(describe(generatingSample, opts).vramGb, "61.6/64G")
  assert.equal(describe(sample({ state: "idle", summary: { vram_pct: 83 } }), opts).vramGb, "")
})

test("describe: model passes through, empty for null stats", () => {
  assert.equal(describe(generatingSample, opts).model, "Qwen3.8-Flash-Next")
  const down = describe(null, opts)
  assert.equal(down.model, "")
  assert.equal(down.vramGb, "")
})

test("pillSegments: null pill gives no segments", () => {
  assert.deepEqual(pillSegments(null), [])
})

test("pillBorderColor: null pill uses the separator color", () => {
  assert.equal(pillBorderColor(null), "#334155")
})

test("pillText: local generating sample matches the spec line", () => {
  const pill = { mode: "local", view: describe(generatingSample, { box: "tesla", failingSinceMs: null, nowMs: 0 }) }
  assert.equal(
    pillText(pill),
    "● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% 61.6/64G │ ctx 43% │ tesla Qwen3.8-Flash-Next",
  )
  assert.equal(pillBorderColor(pill), "#22d3ee")
  const gpu = pillSegments(pill).find((s) => s.text === "67%")
  assert.equal(gpu.color, "#22d3ee")
  assert.ok(pillSegments(pill).length <= 40)
})

test("pillText: local unreachable box starts with the down line", () => {
  const pill = { mode: "local", view: describe(null, { box: "tesla", failingSinceMs: null, nowMs: 0 }) }
  assert.ok(
    pillText(pill).startsWith("✕ Down agent unreachable │ GPU – │ AVG – │ VRAM – │ ctx – │ tesla"),
  )
  assert.ok(pillSegments(pill).length <= 40)
})

test("pillText: cloud pill shows both boxes and the cloud border", () => {
  const pill = {
    mode: "cloud",
    cloud: describeCloud({ providerID: "deepseek", modelID: "deepseek-flash" }),
    boxes: [idleBox("tesla", 0, 47, 96), idleBox("rtx", 0, 30, 74)],
  }
  assert.equal(
    pillText(pill),
    "deepseek-flash (cloud) │ tesla ○ Idle GPU 0% 47° VRAM 96% │ rtx ○ Idle GPU 0% 30° VRAM 74%",
  )
  assert.equal(pillBorderColor(pill), "#475569")
  assert.ok(pillSegments(pill).length <= 40)
})

const act = (over) => describeActivity({ status: { type: "busy" }, parts: [], permissions: [], questions: [], ...over })
const toolPart = (tool, status, input) => ({ type: "tool", tool, state: { status, input } })

test("describeActivity: permissions waiting wins over busy", () => {
  assert.deepEqual(act({ permissions: [{ id: "p" }] }), { label: "Waiting for you", color: COLORS.amber })
})

test("describeActivity: questions waiting wins over busy", () => {
  assert.deepEqual(act({ questions: [{ id: "q" }] }), { label: "Waiting for you", color: COLORS.amber })
})

test("describeActivity: retry status shows Retrying in amber", () => {
  assert.deepEqual(describeActivity({ status: { type: "retry" } }), { label: "Retrying", color: COLORS.amber })
})

test("describeActivity: idle status shows Idle in muted", () => {
  assert.deepEqual(describeActivity({ status: { type: "idle" } }), { label: "Idle", color: COLORS.muted })
})

test("describeActivity: missing status shows Idle in muted", () => {
  assert.deepEqual(describeActivity({}), { label: "Idle", color: COLORS.muted })
  assert.deepEqual(describeActivity(null), { label: "Idle", color: COLORS.muted })
})

test("describeActivity: edit uses the basename of a Windows path", () => {
  const r = act({ parts: [toolPart("edit", "running", { filePath: "E:\\a\\b\\gpu-pill.js" })] })
  assert.deepEqual(r, { label: "Editing gpu-pill.js", color: COLORS.cyan })
})

test("describeActivity: edit without filePath says just Editing", () => {
  assert.equal(act({ parts: [toolPart("write", "pending", {})] }).label, "Editing")
})

test("describeActivity: read uses the basename of a forward-slash path", () => {
  assert.equal(act({ parts: [toolPart("read", "running", { filePath: "/x/y/gpu-pill-core.js" })] }).label, "Reading gpu-pill-core.js")
  assert.equal(act({ parts: [toolPart("read", "running")] }).label, "Reading")
})

test("describeActivity: bash, search, browse, subagent and planning labels", () => {
  assert.equal(act({ parts: [toolPart("bash", "running")] }).label, "Running command")
  assert.equal(act({ parts: [toolPart("grep", "running")] }).label, "Searching")
  assert.equal(act({ parts: [toolPart("glob", "pending")] }).label, "Searching")
  assert.equal(act({ parts: [toolPart("webfetch", "running")] }).label, "Browsing")
  assert.equal(act({ parts: [toolPart("task", "running")] }).label, "Running subagent")
  assert.equal(act({ parts: [toolPart("todowrite", "running")] }).label, "Planning")
  assert.equal(act({ parts: [toolPart("bash", "running")] }).color, COLORS.cyan)
})

test("describeActivity: unknown tool shows its name", () => {
  assert.deepEqual(act({ parts: [toolPart("foo", "running")] }), { label: "Running foo", color: COLORS.cyan })
})

test("describeActivity: a completed tool part falls through to Working", () => {
  assert.deepEqual(act({ parts: [toolPart("bash", "completed")] }), { label: "Working", color: COLORS.cyan })
})

test("describeActivity: open reasoning shows Thinking in violet", () => {
  assert.deepEqual(act({ parts: [{ type: "reasoning", time: { start: 1 } }] }), { label: "Thinking", color: COLORS.violet })
})

test("describeActivity: ended reasoning shows Working", () => {
  assert.deepEqual(act({ parts: [{ type: "reasoning", time: { start: 1, end: 2 } }] }), { label: "Working", color: COLORS.cyan })
})

test("describeActivity: text part shows Writing", () => {
  assert.deepEqual(act({ parts: [{ type: "text", text: "hi" }] }), { label: "Writing", color: COLORS.cyan })
})

test("describeActivity: empty parts shows Working", () => {
  assert.deepEqual(act({ parts: [] }), { label: "Working", color: COLORS.cyan })
  assert.deepEqual(act({ parts: undefined }), { label: "Working", color: COLORS.cyan })
})

test("describeActivity: only the last part decides", () => {
  assert.equal(act({ parts: [toolPart("bash", "running"), { type: "text" }] }).label, "Writing")
  assert.equal(act({ parts: [{ type: "text" }, toolPart("bash", "running")] }).label, "Running command")
})

test("describeActivity: label is capped at 40 characters with an ellipsis", () => {
  const label = act({ parts: [toolPart("x".repeat(60), "running")] }).label
  assert.equal(label.length, 40)
  assert.ok(label.endsWith("…"))
  assert.equal(label, `Running ${"x".repeat(31)}…`)
})

test("describeActivity: open reasoning with time.start shows elapsed seconds", () => {
  const r = act({ nowMs: 128000, parts: [{ type: "reasoning", time: { start: 100000 } }] })
  assert.deepEqual(r, { label: "Thinking 28s", color: COLORS.violet })
})

test("describeActivity: open reasoning without time.start or nowMs is plain Thinking", () => {
  assert.equal(act({ nowMs: 128000, parts: [{ type: "reasoning", time: {} }] }).label, "Thinking")
  assert.equal(act({ parts: [{ type: "reasoning", time: { start: 100000 } }] }).label, "Thinking")
})

test("describeActivity: running tool with time.start appends elapsed seconds", () => {
  const part = { type: "tool", tool: "bash", state: { status: "running", time: { start: 100000 } } }
  assert.equal(act({ nowMs: 112500, parts: [part] }).label, "Running command 12s")
})

test("describeActivity: pending tool gets no elapsed suffix", () => {
  const part = { type: "tool", tool: "bash", state: { status: "pending", time: { start: 100000 } } }
  assert.equal(act({ nowMs: 112500, parts: [part] }).label, "Running command")
})

test("describeActivity: running tool without time.start gets no suffix", () => {
  assert.equal(act({ nowMs: 112500, parts: [toolPart("bash", "running")] }).label, "Running command")
})

test("describeActivity: elapsed suffix is applied before the 40-char cap", () => {
  const part = { type: "tool", tool: "x".repeat(60), state: { status: "running", time: { start: 0 } } }
  const label = act({ nowMs: 12000, parts: [part] }).label
  assert.equal(label.length, 40)
  assert.ok(label.endsWith("…"))
})

test("describeActivity: unknown MCP tool keeps its underscored name", () => {
  assert.equal(act({ parts: [toolPart("comfydirector_describe_image", "running")] }).label, "Running comfydirector_describe_image")
})

test("describeActivity: a throwing input returns Idle in muted", () => {
  const status = new Proxy({}, { get() { throw new Error("boom") } })
  assert.deepEqual(describeActivity({ status }), { label: "Idle", color: COLORS.muted })
})

test("pillText: local pill with activity leads with the activity and box", () => {
  const pill = {
    mode: "local",
    view: describe(generatingSample, { box: "tesla", failingSinceMs: null, nowMs: 0 }),
    activity: { label: "Editing gpu-pill.js", color: COLORS.cyan },
  }
  assert.equal(
    pillText(pill),
    "Editing gpu-pill.js │ tesla ● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% 61.6/64G │ ctx 43% │ Qwen3.8-Flash-Next",
  )
  assert.equal(pillSegments(pill)[0].color, COLORS.cyan)
  assert.ok(pillSegments(pill).length <= 40)
})

test("pillText: cloud pill with activity leads with the activity and labels each box", () => {
  const pill = {
    mode: "cloud",
    cloud: describeCloud({ providerID: "deepseek", modelID: "deepseek-flash" }),
    boxes: [idleBox("tesla", 0, 47, 96), idleBox("rtx", 0, 30, 74)],
    activity: { label: "Waiting for you", color: COLORS.amber },
  }
  assert.equal(
    pillText(pill),
    "Waiting for you │ deepseek-flash (cloud) │ tesla ○ Idle GPU 0% 47° VRAM 96% │ rtx ○ Idle GPU 0% 30° VRAM 74%",
  )
  assert.ok(pillSegments(pill).length <= 40)
})

const fitText = (pill, width) => fitSegments(pill, width).map((s) => s.text).join("")
const fitView = (over) => ({ ...describe({ state: "generating", tps: 42.13, ctx_used_pct: 43, model: "Qwen3.8-Flash-Next", summary: { activity_pct: 67, temp_avg_c: 58, vram_pct: 96, vram_used_gb: 61.6, vram_total_gb: 64 } }, { box: "tesla", failingSinceMs: null, nowMs: 0 }), ...over })
const fitAct = { label: "Running subagent 83s", color: COLORS.cyan }
const fitLocal = (over) => ({ mode: "local", view: fitView(over), activity: fitAct })

test("fitSegments local width variations", () => {
  const pill = fitLocal();
  assert.equal(fitText(pill, 128), "Running subagent 83s │ tesla ● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% 61.6/64G │ ctx 43% │ Qwen3.8-Flash-Next")
  assert.equal(fitText(pill, 127), "Running subagent 83s │ tesla ● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% │ ctx 43%")
  assert.equal(fitText(pill, 98), "Running subagent 83s │ tesla ● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% │ ctx 43%")
  assert.equal(fitText(pill, 97), "Subagent 83s │ ● 42.1 t/s │ G 67% 58° V 96% ctx 43%")
  assert.equal(fitText(pill, 55), "Subagent 83s │ ● 42.1 t/s │ G 67% 58° V 96% ctx 43%")
  assert.equal(fitText(pill, 54), "Subagent 83s │ ● 42.1 t/s │ 58° V 96% ctx 43%")
  assert.equal(fitText(pill, 48), "Subagent 83s │ ● 42.1 t/s │ V 96% ctx 43%")
  assert.equal(fitText(pill, 44), "Subagent 83s │ ● 42.1 t/s")
  assert.equal(fitText(pill, 28), "● 42.1 t/s")
  assert.equal(fitText(pill, 5), "● 42.1 t/s")
  assert.equal(fitText(pill, undefined), "Running subagent 83s │ tesla ● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% 61.6/64G │ ctx 43% │ Qwen3.8-Flash-Next")
  assert.equal(fitText(pill, NaN), "Running subagent 83s │ tesla ● Generating 42.1 tok/s │ GPU 67% │ AVG 58°C │ VRAM 96% 61.6/64G │ ctx 43% │ Qwen3.8-Flash-Next")
})

test("fitSegments edge cases", () => {
  assert.deepEqual(fitSegments(null, 50), [])
  assert.equal(fitText({ mode: "local", view: fitView(), activity: null }, 55), "● 42.1 t/s │ G 67% 58° V 96% ctx 43%")
  assert.equal(fitText(fitLocal({ stale: true }), 55), "Subagent 83s │ ● 42.1 t/s │ 58° V 96% ctx 43% !")
})

test("fitSegments width constraints", () => {
  const pill = fitLocal();
  for (let w = 10; w <= 140; w++) {
    const txt = fitText(pill, w);
    assert.ok(txt.length <= Math.max(w - 4, 10));
    assert.ok(fitSegments(pill, w).length <= 40);
  }
})

test("fitSegments activity shortening", () => {
  const w = 34;
  assert.equal(fitText({ mode: "local", view: fitView(), activity: { label: "Running command 5s", color: COLORS.cyan } }, w), "Command 5s │ ● 42.1 t/s")
  assert.equal(fitText({ mode: "local", view: fitView(), activity: { label: "Waiting for you", color: COLORS.cyan } }, w), "Needs you │ ● 42.1 t/s")
  assert.equal(fitText({ mode: "local", view: fitView(), activity: { label: "Running comfydirector_search_chats 3s", color: COLORS.cyan } }, w), "Comfydirector_s… │ ● 42.1 t/s")
  assert.equal(fitText({ mode: "local", view: fitView(), activity: { label: "Writing", color: COLORS.cyan } }, w), "Writing │ ● 42.1 t/s")
})

test("fitSegments state shortening", () => {
  const w = 12;
  assert.equal(fitText({ mode: "local", view: fitView({ state: "idle", icon: "○", label: "Idle", detail: "ready" }), activity: null }, w), "○ Idle")
  assert.equal(fitText({ mode: "local", view: fitView({ state: "stalled", icon: "‖", label: "Stalled", detail: "no token 12s" }), activity: null }, w), "‖ Stall 12s")
  assert.equal(fitText({ mode: "local", view: fitView({ state: "reading", icon: "⋯", label: "Reading", detail: "42%" }), activity: null }, w), "⋯ Read 42%")
})

test("fitSegments cloud", () => {
  const cloud = describeCloud({ providerID: "deepseek", modelID: "deepseek-flash" });
  const idle = (box, temp, vram) => describe({ state: "idle", summary: { activity_pct: 0, temp_avg_c: temp, vram_pct: vram } }, { box, failingSinceMs: null, nowMs: 0 });
  const cpill = { mode: "cloud", cloud, boxes: [idle("tesla", 47, 96), idle("rtx", 30, 74)], activity: { label: "Writing", color: COLORS.cyan } };
  
  assert.equal(fitText(cpill, 62), "Writing │ deepseek-flash │ tesla ○ 47° 96% │ rtx ○ 30° 74%")
  assert.equal(fitText(cpill, 61), "Writing │ deepseek-flash")
  assert.equal(fitText(cpill, 40), "Writing │ deepseek-flash")
  assert.equal(fitText(cpill, 20), "Writing")
})
