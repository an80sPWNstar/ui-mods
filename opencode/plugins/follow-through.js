// Follow-through: when a local model ends its turn having announced an action it
// never took, or while an overnight job is still running, send one auto-continue
// prompt into the same session. Decision logic lives in lib/follow-through-core.mjs.

import fs from "fs"
import os from "os"
import path from "path"
import { decide } from "../lib/follow-through-core.mjs"

const HOME = os.homedir()
const LOG_DIR = path.join(HOME, ".local", "share", "opencode", "log")
const LOG_FILE = path.join(LOG_DIR, "follow-through.log")
const KILL_FILE = path.join(HOME, ".config", "opencode", "follow-through.off")
const SETTLE_MS = 1500
const sessions = new Map() // sessionID -> { lastHandledAssistantId, inFlight }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function killed() {
  return process.env.FOLLOW_THROUGH === "off" || fs.existsSync(KILL_FILE)
}

function log(sid, msg) {
  try {
    fs.mkdirSync(LOG_DIR, { recursive: true })
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${sid} ${msg}\n`)
  } catch {}
}

function idleSessionID(event) {
  const props = event?.properties ?? {}
  if (event?.type === "session.idle") return props.sessionID
  if (event?.type === "session.status" && props.status?.type === "idle") return props.sessionID
  return undefined
}

async function handle(client, sid, st) {
  await sleep(SETTLE_MS)
  const session = await client.session.get({ path: { id: sid } })
  if (session?.data?.parentID) return log(sid, "skip: subagent session")

  const status = await client.session.status().catch(() => null)
  const type = status?.data?.[sid]?.type
  if (type === "busy" || type === "retry") return log(sid, `skip: session ${type}`)

  const res = await client.session.messages({ path: { id: sid } })
  const history = res?.data ?? []
  const last = history[history.length - 1]
  if (last?.info?.role === "assistant" && last.info.id === st.lastHandledAssistantId) return

  const d = decide(history, Date.now())
  if (last?.info?.role === "assistant") st.lastHandledAssistantId = last.info.id
  if (d.action !== "nudge") return log(sid, `skip: ${d.reason}`)

  log(sid, `nudge ${d.kind} ${d.n}/${d.cap}`)
  await client.session.promptAsync({
    path: { id: sid },
    body: { agent: d.agent, model: d.model, parts: [{ type: "text", text: d.text }] },
  })
}

export const FollowThroughPlugin = async ({ client }) => ({
  event: async ({ event }) => {
    try {
      if (killed()) return
      const sid = idleSessionID(event)
      if (!sid) return
      const st = sessions.get(sid) ?? { lastHandledAssistantId: null, inFlight: false }
      sessions.set(sid, st)
      if (st.inFlight) return
      st.inFlight = true
      // fire-and-forget: never hold opencode's event bus during the settle sleep
      handle(client, sid, st)
        .catch((err) => log(sid, `error: ${String(err?.message ?? err).slice(0, 200)}`))
        .finally(() => { st.inFlight = false })
    } catch {}
  },
})
