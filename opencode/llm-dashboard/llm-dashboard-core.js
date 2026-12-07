export const COLORS = {
  cyan: "#22d3ee",
  amber: "#fbbf24",
  violet: "#a78bfa",
  text: "#e2e8f0",
  muted: "#94a3b8",
  sep: "#334155",
  panel: "#0a0e13",
  cloudBorder: "#475569",
}

export const BOXES = [
  { box: "tesla", stats: "http://192.168.50.70:3080/__gpu/tesla/stats", port: 8080 },
  { box: "rtx", stats: "http://127.0.0.1:8097/stats", port: 8080 },
]

export const DEFAULT_HOSTS = {
  "127.0.0.1":      { box: "rtx",   stats: "http://127.0.0.1:8097/stats" },
  "localhost":      { box: "rtx",   stats: "http://127.0.0.1:8097/stats" },
  "192.168.50.100": { box: "rtx",   stats: "http://127.0.0.1:8097/stats" },
  "192.168.50.70":  { box: "tesla", stats: "http://192.168.50.70:3080/__gpu/tesla/stats" },
}

export function resolveTarget(modelRef, providers, hosts = DEFAULT_HOSTS) {
  try {
    if (!modelRef || !providers) return null;
    const provider = providers[modelRef.providerID];
    if (!provider || !provider.options) return null;
    const baseURL = provider.options.baseURL;
    if (!baseURL) return null;
    const url = new URL(baseURL);
    const entry = hosts[url.hostname];
    if (!entry) return null;
    let port;
    if (url.port) {
      port = Number(url.port);
    } else {
      port = url.protocol === "https:" ? 443 : 80;
    }
    return { box: entry.box, port, stats: entry.stats, providerID: modelRef.providerID };
  } catch {
    return null;
  }
}

export function statsUrl(target) {
  return `${target.stats}?port=${target.port}`;
}

function num(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

export function describe(stats, opts) {
  const box = opts.box;
  const failingSinceMs = opts.failingSinceMs;
  const nowMs = opts.nowMs;

  if (stats === null) {
    return {
      state: "down",
      icon: "✕",
      label: "Down",
      detail: "agent unreachable",
      color: "#f87171",
      box,
      activity: "–",
      temp: "–",
      vram: "–",
      ctx: "–",
      stale: false,
      vramGb: "",
      model: "",
    };
  }

  const summary = stats.summary || {};
  const activity = num(summary.activity_pct) !== null ? `${summary.activity_pct}%` : "–";
  const temp = num(summary.temp_avg_c) !== null ? `${summary.temp_avg_c}°` : "–";
  const vram = num(summary.vram_pct) !== null ? `${summary.vram_pct}%` : "–";
  const ctx = num(stats.ctx_used_pct) !== null ? `${stats.ctx_used_pct}%` : "–";
  const vramGb = num(summary.vram_used_gb) !== null && num(summary.vram_total_gb) !== null
    ? `${summary.vram_used_gb}/${summary.vram_total_gb}G`
    : "";
  const model = typeof stats.model === "string" ? stats.model : "";

  let state = stats.state;
  let icon;
  let label;
  let detail;
  let color;

  switch (state) {
    case "generating":
      icon = "●";
      label = "Generating";
      detail = num(stats.tps) !== null ? `${stats.tps.toFixed(1)} tok/s` : "– tok/s";
      color = "#22d3ee";
      break;
    case "reading":
      icon = "⋯";
      label = "Reading";
      detail = `${Math.round(stats.prompt_progress * 100)}%`;
      color = "#a78bfa";
      break;
    case "stalled":
      icon = "‖";
      label = "Stalled";
      detail = `no token ${stats.since_last_token_s}s`;
      color = "#fbbf24";
      break;
    case "loading":
      icon = "○";
      label = "Loading";
      detail = "model";
      color = "#fbbf24";
      break;
    case "down":
      icon = "✕";
      label = "Down";
      if (stats.down_reason === "exited") detail = "model exited";
      else if (stats.down_reason === "hung") detail = "probably hung";
      else if (stats.down_reason === "not_loaded") detail = "model not loaded";
      else detail = "no answer";
      color = "#f87171";
      break;
    case "idle":
    default:
      state = "idle";
      icon = "○";
      label = "Idle";
      detail = "ready";
      color = "#94a3b8";
      break;
  }

  const stale = failingSinceMs !== null && nowMs - failingSinceMs >= 5000;

  return { state, icon, label, detail, color, box, activity, temp, vram, ctx, stale, vramGb, model };
}

export function describeCloud(modelRef) {
  return { state: "cloud", icon: "☁", label: "Cloud", detail: modelRef?.modelID ?? "no model",
    color: "#e2e8f0", box: modelRef?.providerID ?? "cloud",
    activity: "–", temp: "–", vram: "–", ctx: "–", stale: false, cloud: true }
}

const EDIT_TOOLS = ["edit", "write", "patch", "multiedit", "apply_patch"]
const READ_TOOLS = ["read"]
const SEARCH_TOOLS = ["grep", "glob", "list", "codesearch"]
const BROWSE_TOOLS = ["webfetch", "websearch"]
const PLAN_TOOLS = ["todowrite", "todoread"]
const ACTIVITY_MAX = 40

function baseName(path) {
  if (typeof path !== "string") return ""
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : ""
}

function fileActivity(verb, input) {
  const name = baseName(input?.filePath)
  return name ? `${verb} ${name}` : verb
}

function toolLabel(part) {
  const tool = part.tool
  const input = part.state?.input
  if (EDIT_TOOLS.includes(tool)) return fileActivity("Editing", input)
  if (READ_TOOLS.includes(tool)) return fileActivity("Reading", input)
  if (tool === "bash") return "Running command"
  if (SEARCH_TOOLS.includes(tool)) return "Searching"
  if (BROWSE_TOOLS.includes(tool)) return "Browsing"
  if (tool === "task") return "Running subagent"
  if (PLAN_TOOLS.includes(tool)) return "Planning"
  return tool ? `Running ${tool}` : "Running tool"
}

function capLabel(label) {
  return label.length > ACTIVITY_MAX ? `${label.slice(0, ACTIVITY_MAX - 1)}…` : label
}

function elapsedSeconds(nowMs, startMs) {
  if (typeof nowMs !== "number" || typeof startMs !== "number") return null
  return Math.floor((nowMs - startMs) / 1000)
}

function partActivity(part, nowMs) {
  const toolStatus = part.state?.status
  if (part.type === "tool" && (toolStatus === "pending" || toolStatus === "running")) {
    let label = toolLabel(part)
    const secs = toolStatus === "running" ? elapsedSeconds(nowMs, part.state?.time?.start) : null
    if (secs !== null) label += ` ${secs}s`
    return { label: capLabel(label), color: COLORS.cyan }
  }
  if (part.type === "reasoning" && !part.time?.end) {
    const secs = elapsedSeconds(nowMs, part.time?.start)
    return { label: secs !== null ? `Thinking ${secs}s` : "Thinking", color: COLORS.violet }
  }
  if (part.type === "text") return { label: "Writing", color: COLORS.cyan }
  return { label: "Working", color: COLORS.cyan }
}

export function describeActivity(input) {
  try {
    const { status, parts, permissions, questions, nowMs } = input ?? {}
    if (permissions?.length > 0 || questions?.length > 0) return { label: "Waiting for you", color: COLORS.amber }
    if (status?.type === "retry") return { label: "Retrying", color: COLORS.amber }
    if (!status || status.type === "idle") return { label: "Idle", color: COLORS.muted }
    const last = Array.isArray(parts) && parts.length ? parts[parts.length - 1] : null
    if (!last) return { label: "Working", color: COLORS.cyan }
    return partActivity(last, nowMs)
  } catch {
    return { label: "Idle", color: COLORS.muted }
  }
}

export function formatLine(view) {
  if (view.cloud) return `${view.icon} ${view.box} ${view.detail} · cloud`;
  let line = `${view.icon} ${view.box} ${view.detail} │ GPU ${view.activity} │ ${view.temp} │ VRAM ${view.vram} │ ctx ${view.ctx}`;
  if (view.stale) line += " · stale";
  return line;
}

const seg = (text, color) => ({ text, color });

function localSegments(view, activity) {
  const temp = view.temp === "–" ? "–" : `${view.temp}C`;
  const out = [];
  if (activity) {
    out.push(seg(activity.label, activity.color), seg(" │ ", COLORS.sep), seg(`${view.box} `, COLORS.text));
  }
  out.push(
    seg(`${view.icon} ${view.label}`, view.color),
    seg(` ${view.detail}`, view.color),
    seg(" │ ", COLORS.sep),
    seg("GPU ", COLORS.muted),
    seg(view.activity, COLORS.cyan),
    seg(" │ ", COLORS.sep),
    seg("AVG ", COLORS.muted),
    seg(temp, COLORS.amber),
    seg(" │ ", COLORS.sep),
    seg("VRAM ", COLORS.muted),
    seg(view.vram, COLORS.violet),
  );
  if (view.vramGb) out.push(seg(` ${view.vramGb}`, COLORS.muted));
  out.push(seg(" │ ", COLORS.sep), seg("ctx ", COLORS.muted), seg(view.ctx, COLORS.text));
  if (!activity) out.push(seg(" │ ", COLORS.sep), seg(view.box, COLORS.text));
  if (view.model) out.push(seg(activity ? " │ " : " ", COLORS.sep), seg(view.model, COLORS.muted));
  if (view.stale) out.push(seg(" · stale", COLORS.amber));
  return out;
}

function cloudSegments(cloud, boxes, activity) {
  const out = [];
  if (activity) out.push(seg(activity.label, activity.color), seg(" │ ", COLORS.sep));
  out.push(seg(cloud.detail, COLORS.text), seg(" (cloud)", COLORS.muted));
  for (const v of boxes) {
    out.push(
      seg(" │ ", COLORS.sep),
      seg(`${v.box} `, COLORS.text),
      seg(`${v.icon} ${v.label}`, v.color),
      seg(" GPU ", COLORS.muted),
      seg(v.activity, COLORS.cyan),
      seg(" ", COLORS.muted),
      seg(v.temp, COLORS.amber),
      seg(" VRAM ", COLORS.muted),
      seg(v.vram, COLORS.violet),
    );
    if (v.stale) out.push(seg(" stale", COLORS.amber));
  }
  return out;
}

export function pillSegments(pill) {
  if (!pill) return [];
  if (pill.mode === "local") return localSegments(pill.view, pill.activity);
  return cloudSegments(pill.cloud, pill.boxes, pill.activity);
}

export function pillBorderColor(pill) {
  if (!pill) return COLORS.sep;
  if (pill.mode === "local") return pill.view.color;
  return COLORS.cloudBorder;
}

export function pillText(pill) {
  return pillSegments(pill).map((s) => s.text).join("");
}

const FRAME_COLS = 4 // border (2) + padding (2)
const SHORT_ACTIVITY_MAX = 16

function segLength(segments) {
  return segments.reduce((acc, s) => acc + s.text.length, 0);
}

function shortActivity(label) {
  let res = label;
  if (res.startsWith("Running subagent")) res = "Subagent" + res.slice(16);
  else if (res.startsWith("Running command")) res = "Command" + res.slice(15);
  else if (res.startsWith("Running ")) res = res.slice(8).replace(/^./, (c) => c.toUpperCase());
  else if (res === "Waiting for you") res = "Needs you";

  if (res.length > SHORT_ACTIVITY_MAX) {
    return res.slice(0, SHORT_ACTIVITY_MAX - 1) + "…";
  }
  return res;
}

function shortState(view) {
  if (view.state === "generating") return `${view.icon} ${view.detail.replace(" tok/s", " t/s")}`;
  if (view.state === "reading") return `${view.icon} Read ${view.detail}`;
  if (view.state === "stalled") return `${view.icon} ${view.detail.replace("no token ", "Stall ")}`;
  return `${view.icon} ${view.label}`;
}

function compactLocal(view, activity, level) {
  const out = [];
  if (activity && level <= 5) {
    out.push(seg(shortActivity(activity.label), activity.color), seg(" │ ", COLORS.sep));
  }
  out.push(seg(shortState(view), view.color));
  if (level <= 4) {
    const stats = [];
    if (level <= 2) {
      stats.push(seg("G ", COLORS.muted), seg(view.activity, COLORS.cyan));
    }
    if (level <= 3) {
      if (stats.length) stats.push(seg(" ", COLORS.muted));
      stats.push(seg(view.temp, COLORS.amber));
    }
    if (stats.length) stats.push(seg(" ", COLORS.muted));
    stats.push(seg("V ", COLORS.muted), seg(view.vram, COLORS.violet));
    stats.push(seg(" ", COLORS.muted), seg("ctx ", COLORS.muted), seg(view.ctx, COLORS.text));

    if (stats.length) {
      out.push(seg(" │ ", COLORS.sep), ...stats);
    }
  }
  if (view.stale) out.push(seg(" !", COLORS.amber));
  return out;
}

function compactCloud(cloud, boxes, activity, level) {
  const res = [];
  if (level === 3) {
    if (activity) res.push(seg(shortActivity(activity.label), activity.color));
    else res.push(seg(cloud.detail, COLORS.text));
    return res;
  }
  if (activity) {
    res.push(seg(shortActivity(activity.label), activity.color), seg(" │ ", COLORS.sep));
  }
  res.push(seg(cloud.detail, COLORS.text));
  if (level === 1) {
    for (const v of boxes) {
      res.push(
        seg(" │ ", COLORS.sep),
        seg(`${v.box} `, COLORS.text),
        seg(v.icon, v.color),
        seg(" ", COLORS.muted),
        seg(v.temp, COLORS.amber),
        seg(" ", COLORS.muted),
        seg(v.vram, COLORS.violet)
      );
    }
  }
  return res;
}

export function fitSegments(pill, width) {
  if (!pill) return [];
  const full = pillSegments(pill);
  if (typeof width !== "number" || !Number.isFinite(width)) return full;
  const inner = width - FRAME_COLS;

  const candidates = [];
  if (pill.mode === "local") {
    candidates.push(full);
    candidates.push(localSegments({ ...pill.view, model: "", vramGb: "" }, pill.activity));
    for (let L = 2; L <= 6; L++) candidates.push(compactLocal(pill.view, pill.activity, L));
  } else {
    candidates.push(full);
    for (let L = 1; L <= 3; L++) candidates.push(compactCloud(pill.cloud, pill.boxes, pill.activity, L));
  }

  for (const c of candidates) {
    if (segLength(c) <= inner) return c;
  }
  return candidates[candidates.length - 1];
}
