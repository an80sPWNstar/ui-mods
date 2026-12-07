import { createElement, effect, insert, setProp } from "@opentui/solid"
import { createSignal } from "solid-js"
import {
  resolveTarget,
  statsUrl,
  describe,
  describeCloud,
  fitSegments,
  pillBorderColor,
  describeActivity,
  COLORS,
  BOXES,
  DEFAULT_HOSTS,
} from "./llm-dashboard-core.js"

const SEGMENT_SLOTS = 40

const tui = async (api, rawOptions) => {
  if (typeof api.slots?.register !== "function") return

  const options = rawOptions || {}
  const placement = options.placement ?? "bottom"
  const intervalMs = options.intervalMs ?? 1000
  const hosts = { ...DEFAULT_HOSTS, ...options.hosts }

  const [pill, setPill] = createSignal(null)
  // Terminal width in columns; the pill drops detail to fit it (phones are ~55 wide).
  const [cols, setCols] = createSignal(null)
  const readCols = () => {
    try {
      const w = api.renderer?.width
      if (typeof w === "number" && Number.isFinite(w) && w > 0) setCols(w)
    } catch {
      // keep the last known width
    }
  }
  const segments = () => fitSegments(pill(), cols())
  const entries = new Map()
  let inFlight = false

  const currentModelRef = () => {
    try {
      const route = api.route.current
      if (route?.name === "session") {
        const messages = api.state.session.messages(route.params.sessionID)
        for (let i = messages.length - 1; i >= 0; i--) {
          const m = messages[i]
          if (m.role === "assistant") return { providerID: m.providerID, modelID: m.modelID }
          if (m.role === "user" && m.model) return m.model
        }
      }
      const model = api.state.config?.model
      if (typeof model === "string") {
        const slash = model.indexOf("/")
        if (slash > 0) return { providerID: model.slice(0, slash), modelID: model.slice(slash + 1) }
      }
      return null
    } catch {
      return null
    }
  }

  const sessionActivity = () => {
    try {
      const route = api.route.current
      if (route?.name !== "session") return null
      const sid = route.params.sessionID
      const messages = api.state.session.messages(sid)
      let lastAssistant = null
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role === "assistant") {
          lastAssistant = messages[i]
          break
        }
      }
      return describeActivity({
        status: api.state.session.status(sid),
        parts: lastAssistant ? api.state.part(lastAssistant.id) : [],
        permissions: api.state.session.permission(sid),
        questions: api.state.session.question(sid),
        nowMs: Date.now(),
      })
    } catch {
      return null
    }
  }

  const fetchView = async (target) => {
    const key = statsUrl(target)
    const entry = entries.get(key) ?? { lastStats: null, failingSince: null }
    entries.set(key, entry)
    try {
      const res = await fetch(key, { signal: AbortSignal.timeout(2500) })
      if (res.ok) {
        entry.lastStats = await res.json()
        entry.failingSince = null
      } else {
        entry.failingSince ??= Date.now()
      }
    } catch {
      entry.failingSince ??= Date.now()
    }
    return describe(entry.lastStats, { box: target.box, failingSinceMs: entry.failingSince, nowMs: Date.now() })
  }

  const tick = async () => {
    readCols()
    if (inFlight) return
    inFlight = true
    try {
      const ref = currentModelRef()
      const activity = sessionActivity()
      const target = resolveTarget(ref, api.state.config?.provider, hosts)
      if (target) {
        setPill({ mode: "local", view: await fetchView(target), activity })
      } else {
        const boxes = await Promise.all(BOXES.map(fetchView))
        setPill({ mode: "cloud", cloud: describeCloud(ref), boxes, activity })
      }
    } catch {
      // keep the pill as it was
    } finally {
      inFlight = false
    }
  }

  const timer = setInterval(tick, intervalMs)
  api.lifecycle.onDispose(() => clearInterval(timer))
  tick()

  const renderPill = () => {
    const root = createElement("box")
    setProp(root, "border", true)
    setProp(root, "borderStyle", "rounded")
    setProp(root, "flexDirection", "row")
    setProp(root, "flexShrink", 0)
    setProp(root, "width", "100%")
    setProp(root, "height", 3)
    setProp(root, "paddingLeft", 1)
    setProp(root, "paddingRight", 1)
    setProp(root, "backgroundColor", COLORS.panel)
    setProp(root, "title", " opencode ")
    setProp(root, "titleAlignment", "left")
    effect((prev) => setProp(root, "borderColor", pillBorderColor(pill()), prev))
    effect((prev) => setProp(root, "visible", pill() !== null, prev))

    for (let i = 0; i < SEGMENT_SLOTS; i++) {
      const node = createElement("text")
      setProp(node, "wrapMode", "none")
      setProp(node, "flexShrink", 0)
      insert(node, () => segments()[i]?.text ?? "")
      effect((prev) => setProp(node, "fg", segments()[i]?.color ?? COLORS.muted, prev))
      insert(root, node)
    }
    return root
  }

  const renderTop = () => {
    const outer = createElement("box")
    setProp(outer, "position", "absolute")
    setProp(outer, "top", 0)
    setProp(outer, "left", 0)
    setProp(outer, "width", "100%")
    insert(outer, renderPill())
    return outer
  }

  const slots = placement === "top"
    ? { app: () => renderTop() }
    : { app_bottom: () => renderPill() }
  api.slots.register({ order: 100, slots })
}

export default { id: "llm-dashboard", tui }
