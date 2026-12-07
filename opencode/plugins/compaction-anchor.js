import fs from "fs";
import os from "os";
import path from "path";
import { execFileSync } from "child_process";

const HOME = os.homedir();

function getSnapDir() {
  const v = process.env.COMPACTION_ANCHOR_SNAPDIR;
  return v ? v : path.join(HOME, ".local", "share", "opencode", "compaction-snapshots");
}

function getLogDir() {
  const v = process.env.COMPACTION_ANCHOR_LOGDIR;
  return v ? v : path.join(HOME, ".local", "share", "opencode", "log");
}

function getLogFile() {
  return path.join(getLogDir(), "compaction-anchor.log");
}

function getKillFile() {
  return path.join(HOME, ".config", "opencode", "compaction-anchor.off");
}

function log(sessionID, message) {
  try {
    const dir = getLogDir();
    fs.mkdirSync(dir, { recursive: true });
    const line = new Date().toISOString() + " " + sessionID + " " + message + "\n";
    fs.appendFileSync(getLogFile(), line, "utf8");
  } catch {
    // never throw
  }
}

function messageText(msg) {
  if (!msg || !Array.isArray(msg.parts)) return "";
  const texts = msg.parts
    .filter((p) => p && p.type === "text" && typeof p.text === "string")
    .map((p) => p.text);
  return texts.join("\n").trim();
}

function cap(text, n, suffix) {
  if (text.length <= n) return text;
  return text.slice(0, n) + suffix;
}

function gitRun(directory, args) {
  return execFileSync("git", args, {
    cwd: directory,
    timeout: 5000,
    encoding: "utf8",
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

export const CompactionAnchorPlugin = async ({ client, directory }) => ({
  "experimental.session.compacting": async (input, output) => {
    try {
      const sessionID = input.sessionID;

      if (process.env.COMPACTION_ANCHOR === "off" || fs.existsSync(getKillFile())) {
        log(sessionID, "skip: killed");
        return;
      }

      const session = await client.session.get({ path: { id: sessionID } });
      if (session?.data?.parentID) {
        log(sessionID, "skip: subagent session");
        return;
      }

      const res = await client.session.messages({ path: { id: sessionID } });
      const history = res?.data ?? [];

      const messages = Array.isArray(history) ? history : [];
      const texts = messages.map((m) => ({
        role: m?.info?.role,
        text: messageText(m),
      }));

      const supervisorMessages = texts.filter((t) => t.role === "user" && t.text.startsWith("SUPERVISOR"));

      // (a) supervisor instructions
      let supervisorInstructions = [];
      try {
        const last8 = supervisorMessages.slice(-8);
        supervisorInstructions = last8.map((m) => cap(m.text, 2500, "\n[truncated]"));
      } catch (e) {
        supervisorInstructions = [];
        log(sessionID, "warn: supervisor instructions failed: " + String(e && e.message ? e.message : e).slice(0, 200));
      }

      // (b) plan files
      let planFiles = [];
      try {
        const allSupervisorText = supervisorMessages.map((m) => m.text).join("\n");
        const re = /[A-Za-z]:\\(?:[^\\\s"'`<>|*?:]+\\)*[^\\\s"'`<>|*?:]+\.md/gi;
        const matches = allSupervisorText.match(re) || [];
        const seen = new Set();
        for (const m of matches) {
          if (!seen.has(m)) {
            seen.add(m);
            planFiles.push(m);
          }
        }
      } catch (e) {
        planFiles = [];
        log(sessionID, "warn: plan files failed: " + String(e && e.message ? e.message : e).slice(0, 200));
      }

      // (c) pinned notes
      let pinnedNotes = [];
      try {
        const pinnedPaths = [
          path.join(directory, ".opencode", "PINNED.md"),
          path.join(HOME, ".config", "opencode", "PINNED.md"),
        ];
        for (const p of pinnedPaths) {
          if (fs.existsSync(p)) {
            const content = fs.readFileSync(p, "utf8").slice(0, 6000);
            pinnedNotes.push({ path: p, content });
          }
        }
      } catch (e) {
        pinnedNotes = [];
        log(sessionID, "warn: pinned notes failed: " + String(e && e.message ? e.message : e).slice(0, 200));
      }

      // (d) git state
      let gitState = null;
      try {
        let isRepo = false;
        try {
          const out = gitRun(directory, ["rev-parse", "--is-inside-work-tree"]);
          if (out.trim() === "true") isRepo = true;
        } catch {
          isRepo = false;
        }
        if (isRepo) {
          let branch = "";
          let logLines = "";
          let statusLines = "";
          try {
            branch = gitRun(directory, ["rev-parse", "--abbrev-ref", "HEAD"]).trim();
          } catch {
            branch = "";
          }
          try {
            logLines = gitRun(directory, ["log", "--oneline", "-8"]).trim();
          } catch {
            logLines = "";
          }
          try {
            const statusOut = gitRun(directory, ["status", "--short"]);
            statusLines = statusOut.split("\n").slice(0, 40).join("\n");
          } catch {
            statusLines = "";
          }
          gitState = { branch, logLines, statusLines };
        }
      } catch (e) {
        gitState = null;
        log(sessionID, "warn: git state failed: " + String(e && e.message ? e.message : e).slice(0, 200));
      }

      // Build section bodies
      const supervisorBody = supervisorInstructions.length ? supervisorInstructions.join("\n\n---\n\n") : "(none)";
      const planFilesBody = planFiles.length ? planFiles.map((p) => "- " + p).join("\n") : "(none)";
      let pinnedBody = pinnedNotes.length
        ? pinnedNotes.map((n) => "### " + n.path + "\n" + n.content).join("\n\n")
        : "(none)";
      let gitBody;
      if (gitState) {
        gitBody = "branch: " + gitState.branch + "\nlog:\n" + gitState.logLines + "\nstatus:\n" + gitState.statusLines;
      } else {
        gitBody = "(not a git repo)";
      }

      // (5) snapshot
      const iso = new Date().toISOString().replace(/:/g, "-");
      const snapDir = getSnapDir();
      const snapshotPath = path.join(snapDir, sessionID + "-" + iso + ".md");
      let snapshotFailed = false;
      try {
        fs.mkdirSync(snapDir, { recursive: true });
        const snapshotContent =
          "# Compaction snapshot\n" +
          "session: " + sessionID + "\n" +
          "time: " + new Date().toISOString() + "\n\n" +
          "## Latest supervisor instructions\n" + supervisorBody + "\n\n" +
          "## Plan files to re-read\n" + planFilesBody + "\n\n" +
          "## Pinned notes\n" + pinnedBody + "\n\n" +
          "## Git state\n" + gitBody + "\n";
        fs.writeFileSync(snapshotPath, snapshotContent, "utf8");

        // retention
        const files = fs.readdirSync(snapDir);
        const prefix = sessionID + "-";
        const mine = files.filter(
          (f) => f.startsWith(prefix) && /^\d{4}-\d{2}-\d{2}T/.test(f.slice(prefix.length)) && f.endsWith(".md")
        );
        mine.sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
        for (let i = 20; i < mine.length; i++) {
          try {
            fs.unlinkSync(path.join(snapDir, mine[i]));
          } catch {
            // ignore
          }
        }
      } catch (e) {
        snapshotFailed = true;
        log(sessionID, "warn: snapshot failed: " + String(e && e.message ? e.message : e).slice(0, 200));
      }

      const shownSnapshotPath = snapshotFailed ? "(snapshot failed)" : snapshotPath;

      // (6) build injected string
      const header =
        "PRESERVE VERBATIM IN THE SUMMARY. A full copy is saved at " +
        shownSnapshotPath +
        "; after compaction, re-read it and every plan file listed before continuing.";

      let finalString =
        header +
        "\n\n" +
        "## Latest supervisor instructions\n" + supervisorBody +
        "\n\n" +
        "## Plan files to re-read\n" + planFilesBody +
        "\n\n" +
        "## Pinned notes\n" + pinnedBody +
        "\n\n" +
        "## Git state\n" + gitBody;

      const LIMIT = 12000;
      if (finalString.length > LIMIT) {
        // i. trim pinned notes
        pinnedBody = "(trimmed to fit 12000 chars)";
        finalString = finalString.replace(
          /## Pinned notes\n[\s\S]*?(?=\n\n## Git state\n)/,
          "## Pinned notes\n" + pinnedBody
        );
      }
      if (finalString.length > LIMIT) {
        // ii. trim git state
        gitBody = "(trimmed to fit 12000 chars)";
        finalString = finalString.replace(
          /## Git state\n[\s\S]*$/,
          "## Git state\n" + gitBody
        );
      }
      if (finalString.length > LIMIT && supervisorInstructions.length > 1) {
        // iii. drop oldest supervisor instructions one at a time, never the newest
        let list = supervisorInstructions.slice();
        while (finalString.length > LIMIT && list.length > 1) {
          list = list.slice(1);
          const body = list.join("\n\n---\n\n");
          finalString =
            header +
            "\n\n" +
            "## Latest supervisor instructions\n" + body +
            "\n\n" +
            "## Plan files to re-read\n" + planFilesBody +
            "\n\n" +
            "## Pinned notes\n" + pinnedBody +
            "\n\n" +
            "## Git state\n" + gitBody;
        }
      }
      if (finalString.length > LIMIT) {
        // iv. hard slice
        finalString = finalString.slice(0, LIMIT);
      }

      // (7)
      output.context.push(finalString);
      log(sessionID, "injected chars=" + finalString.length + " snapshot=" + shownSnapshotPath);
    } catch (err) {
      log(input?.sessionID, "error: " + String(err && err.message ? err.message : err).slice(0, 300));
    }
  },
});
