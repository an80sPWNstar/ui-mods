import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { CompactionAnchorPlugin } from "../plugins/compaction-anchor.js";

const SESSION_ID = "ses_testanchor01";

function makeTempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "ca-test-"));
}

function rmTree(p) {
  try {
    const entries = fs.readdirSync(p);
    for (const entry of entries) {
      const full = path.join(p, entry);
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        rmTree(full);
      } else {
        fs.chmodSync(full, 0o666);
      }
    }
    fs.chmodSync(p, 0o777);
  } catch {
    // ignore
  }
  fs.rmSync(p, { recursive: true, force: true });
}

function makeRepo(dir) {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("git", ["init", "-q"], { cwd: dir });
  fs.writeFileSync(path.join(dir, "README.md"), "plan\n");
  execFileSync("git", ["add", "README.md"], { cwd: dir });
  execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "init"], { cwd: dir });
}

const MESSAGES = [
  { info: { id: "m1", role: "user", sessionID: SESSION_ID }, parts: [{ id: "p1", type: "text", text: "SUPERVISOR: first instruction. Keep the plan in C:\\tmp\\plan.md and do not merge yet." }] },
  { info: { id: "m2", role: "user", sessionID: SESSION_ID }, parts: [{ id: "p2", type: "text", text: "please fix the login bug" }] },
  { info: { id: "m3", role: "assistant", sessionID: SESSION_ID }, parts: [{ id: "p3", type: "text", text: "Done." }] },
  { info: { id: "m4", role: "user", sessionID: SESSION_ID }, parts: [{ id: "p4", type: "text", text: "SUPERVISOR: second instruction. Run the QA pass before release." }] },
];

function makeClient(overrides) {
  const client = {
    session: {
      get: async () => ({ data: { id: SESSION_ID, directory: "", parentID: undefined } }),
      messages: async () => ({ data: MESSAGES }),
    },
  };
  if (overrides) {
    if (overrides.session && overrides.session.get) client.session.get = overrides.session.get;
    if (overrides.session && overrides.session.messages) client.session.messages = overrides.session.messages;
  }
  return client;
}

test("hook injects one anchor string and never sets prompt", async () => {
  const root = makeTempRoot();
  try {
    delete process.env.COMPACTION_ANCHOR;
    const repo = path.join(root, "repo");
    makeRepo(repo);
    process.env.COMPACTION_ANCHOR_SNAPDIR = path.join(root, "snaps");
    process.env.COMPACTION_ANCHOR_LOGDIR = path.join(root, "logs");

    const plugin = await CompactionAnchorPlugin({ client: makeClient(), directory: repo });
    const hook = plugin["experimental.session.compacting"];
    const output = { context: [] };
    await hook({ sessionID: SESSION_ID }, output);

    assert.equal(output.context.length, 1);
    const text = output.context[0];
    assert.equal(typeof text, "string");
    assert.ok(text.includes("SUPERVISOR: first instruction"));
    assert.ok(text.includes("SUPERVISOR: second instruction"));
    assert.ok(text.includes("C:\\tmp\\plan.md"));
    assert.ok(text.includes("PRESERVE VERBATIM"));
    assert.equal(output.prompt, undefined);
    assert.ok(text.length <= 12000);

    const snaps = fs.readdirSync(path.join(root, "snaps")).filter(n => n.startsWith(SESSION_ID + "-") && n.endsWith(".md"));
    assert.equal(snaps.length, 1);
    assert.ok(text.includes(snaps[0]));
  } finally {
    rmTree(root);
  }
});

test("a throwing client still resolves without error", async () => {
  const root = makeTempRoot();
  try {
    delete process.env.COMPACTION_ANCHOR;
    const repo = path.join(root, "repo");
    makeRepo(repo);
    process.env.COMPACTION_ANCHOR_SNAPDIR = path.join(root, "snaps");
    process.env.COMPACTION_ANCHOR_LOGDIR = path.join(root, "logs");

    const client = {
      session: {
        get: async () => { throw new Error("boom: session.get failed"); },
        messages: async () => { throw new Error("boom: messages failed"); },
      },
    };

    const plugin = await CompactionAnchorPlugin({ client, directory: repo });
    const output = { context: [] };
    await assert.doesNotReject(() => plugin["experimental.session.compacting"]({ sessionID: SESSION_ID }, output));
    assert.equal(output.prompt, undefined);

    const logPath = path.join(root, "logs", "compaction-anchor.log");
    if (!fs.existsSync(logPath)) {
      assert.fail("no log written");
    }
    assert.ok(fs.readFileSync(logPath, "utf8").includes("error"));
  } finally {
    rmTree(root);
  }
});
