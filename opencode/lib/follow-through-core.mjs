// Follow-through decision logic for opencode. Pure: no I/O, no clock reads.
// decide(history, now) looks at a session's messages (oldest first, shape from
// client.session.messages) and says whether to send an auto-continue prompt.

const AUTO_PREFIX = "[auto-continue"
const DONE_RE = /^\s*(ALL DONE|NEED BRYAN)\b/m
const OVERNIGHT_RE = /overnight|going to bed|go(ing)? to sleep|goodnight|good night|keep going|don'?t stop|until (it'?s|they'?re|everything is|all) (done|finished)|while i'?m (away|out|asleep|gone|sleeping)/i
const PROMISE_RE = /\b(I'll|I will|I'm going to|I am going to|I am now|I'm now|let me(?! know)|next,? I)\b|\b(starting|queu(e)?ing|submitting|dispatching|launching|proceeding|re-?running|retrying|generating|rendering|monitoring|triggering)\b[^\n]{0,80}(\.\.\.|…|\bnow\b)|^\s*\**\s*step \d/im
const TWELVE_HOURS = 12 * 60 * 60 * 1000
const OVERNIGHT_CAP = 60
const PROMISE_CAP = 3
const SNIPPET_MAX = 140

const isAssistant = (m) => m?.info?.role === "assistant"
const isUser = (m) => m?.info?.role === "user"
const textOf = (m) => (m.parts || []).filter((p) => p.type === "text").map((p) => p.text ?? "").join("\n")
const firstText = (m) => (m.parts || []).find((p) => p.type === "text")?.text ?? ""
const hasTool = (m) => (m.parts || []).some((p) => p.type === "tool")
const isAuto = (m) => isUser(m) && firstText(m).trimStart().startsWith(AUTO_PREFIX)
const isReal = (m) => isUser(m) && !isAuto(m)

function lastLine(text) {
  const lines = text.split("\n").map((s) => s.trim()).filter(Boolean)
  return lines.length ? lines[lines.length - 1] : ""
}

// First line that announces an action, trimmed and capped.
export function promiseSnippet(text) {
  const line = text.split("\n").find((l) => PROMISE_RE.test(l)) ?? text
  return line.trim().slice(0, SNIPPET_MAX)
}

export function promiseText(n, cap, snippet) {
  return `[auto-continue ${n}/${cap}] Your last reply said you would act ("${snippet}") but you made no tool call, so nothing happened. Nothing runs after your turn ends: no subagent, monitor or watcher keeps working. Make that tool call now. If you cannot, say in one line exactly what is blocking you.`
}

export function overnightText(n, cap) {
  return `[auto-continue ${n}/${cap}, overnight] The user is away and asked you to keep working until everything they asked for is done. Do the next step now with a tool call: queue the next renders (generate_video and generate return at once and the comfyDIRECTOR server runs its queue in order, so queue several at a time), or call job_status with wait=true and max_wait_sec=600 to wait for running ones, then review the results and continue. When every item he asked for is finished, reply with a summary whose first line is ALL DONE. If only Bryan can unblock you, make the first line NEED BRYAN and give the reason.`
}

function isOvernight(realUsers, now) {
  return realUsers.slice(-3).some((m) => {
    const created = m.info?.time?.created
    if (typeof created !== "number" || now - created > TWELVE_HOURS) return false
    // Ignore file paths and names: "out\overnight\brief\b28.md" is not the user going to bed.
    const prose = textOf(m).replace(/\S*[\\/]\S*|\S+\.\w{1,5}\b/g, " ")
    return OVERNIGHT_RE.test(prose)
  })
}

// True when each of the last two auto prompts was followed by assistant
// replies (before the next user message) that contain no tool call.
function isStuck(history, fromIdx) {
  const autoIdx = []
  history.forEach((m, i) => { if (i > fromIdx && isAuto(m)) autoIdx.push(i) })
  if (autoIdx.length < 2) return false
  return autoIdx.slice(-2).every((i) => {
    const following = []
    for (let j = i + 1; j < history.length && !isUser(history[j]); j++) {
      if (isAssistant(history[j])) following.push(history[j])
    }
    return following.length > 0 && !following.some(hasTool)
  })
}

export function decide(history, now) {
  const none = (reason) => ({ action: "none", reason })
  const list = Array.isArray(history) ? history : []
  const last = list[list.length - 1]
  if (!isAssistant(last)) return none("last is user")
  if (last.info.error) return none("error/aborted")
  if (last.info.finish && last.info.finish !== "stop") return none(`finish=${last.info.finish}`)

  const lastText = textOf(last)
  if (DONE_RE.test(lastText)) return none("done marker")

  let lastRealIdx = -1
  list.forEach((m, i) => { if (isReal(m)) lastRealIdx = i })
  const realUsers = list.filter(isReal)
  const realLast = realUsers[realUsers.length - 1]
  let autoSince = 0
  for (let i = lastRealIdx + 1; i < list.length; i++) if (isAuto(list[i])) autoSince++

  const overnight = isOvernight(realUsers, now)
  if (overnight && isStuck(list, lastRealIdx)) return none("stuck: 2 auto turns without a tool call")

  const cap = overnight ? OVERNIGHT_CAP : PROMISE_CAP
  if (autoSince >= cap) return none("cap")

  const promise = !hasTool(last) && PROMISE_RE.test(lastText) && !lastLine(lastText).endsWith("?")
  if (!overnight && !promise) return none("no announced action without a tool call")

  const n = autoSince + 1
  const agent = last.info.agent ?? last.info.mode ?? realLast?.info?.agent
  const model = last.info.providerID && last.info.modelID
    ? { providerID: last.info.providerID, modelID: last.info.modelID }
    : realLast?.info?.model
  if (overnight) {
    return { action: "nudge", kind: "overnight", n, cap, text: overnightText(n, cap), agent, model }
  }
  return { action: "nudge", kind: "promise", n, cap, text: promiseText(n, cap, promiseSnippet(lastText)), agent, model }
}
