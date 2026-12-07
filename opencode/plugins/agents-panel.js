// Live subagent tracker for opencode.
//
// Tracks every subagent (the `task` tool) that runs in a session and exposes a
// custom `agents` tool the model can call to print the snapshot. Pair it with
// the `/agents` command (see commands/agents.md) so you can type `/agents`.

import { tool } from "@opencode-ai/plugin"

const MAX_AGENTS = 200
const agents = [] // ordered list of records, oldest first

function find(callID) {
  for (const a of agents) if (a.callID === callID) return a
  return null
}

function fmtDuration(ms) {
  if (ms == null) return ""
  const s = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(s / 60)
  const sec = s % 60
  return m > 0 ? `${m}m${String(sec).padStart(2, "0")}s` : `${sec}s`
}

function render() {
  if (agents.length === 0) return "No subagents have run in this session."
  const now = Date.now()
  const lines = [
    "| # | agent | status | elapsed | description |",
    "|---:|---|---|---|---|",
  ]
  agents.forEach((a, i) => {
    const status =
      a.status === "running" ? "running" : a.status === "error" ? "error" : "done"
    const elapsed = a.finishedAt
      ? fmtDuration(a.finishedAt - a.startedAt)
      : fmtDuration(now - a.startedAt)
    const desc = (a.description || "").replace(/\s+/g, " ").trim().slice(0, 64)
    lines.push(`| ${i + 1} | ${a.agent} | ${status} | ${elapsed} | ${desc} |`)
  })
  const running = agents.filter((a) => a.status === "running").length
  lines.push("", `${agents.length} total, ${running} running.`)
  return lines.join("\n")
}

function trim() {
  while (agents.length > MAX_AGENTS) agents.shift()
}

export const AgentsPanelPlugin = async () => {
  return {
    "tool.execute.before": async (input, output) => {
      if (!input || input.tool !== "task") return
      const args = (output && output.args) || {}
      agents.push({
        callID: input.callID,
        agent: args.subagent_type || args.subagent || args.agent || "subagent",
        description: args.description || args.prompt || "",
        startedAt: Date.now(),
        finishedAt: null,
        status: "running",
      })
      trim()
    },
    "tool.execute.after": async (input, output) => {
      if (!input || input.tool !== "task") return
      const rec = find(input.callID)
      if (!rec) return
      rec.finishedAt = Date.now()
      const out = output && output.output
      const text =
        typeof out === "string"
          ? out
          : out && typeof out.output === "string"
            ? out.output
            : ""
      rec.status = /^\s*(error|failed|failure)[:\s]/i.test(text) ? "error" : "done"
    },
    tool: {
      agents: tool({
        description:
          "Show the live subagent tracker: every subagent that has run this session, with its type, status (running/done/error), elapsed time and task description.",
        args: {},
        async execute() {
          return render()
        },
      }),
    },
  }
}
