// Runs every *-e2e.mjs suite, each against its own fresh server with a throwaway database.
//   npm run build && npm run test:server            all of them, side by side
//   node tests/run-e2e.mjs api sync                 only these
// TAVLI_DIST_DIR says where the build is, as for the build itself.
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";
import { foldName } from "../src/lib/names.ts";

const root = path.resolve(import.meta.dirname, "..");
const dist = process.env.TAVLI_DIST_DIR || ".next";
const USER = "tester", PASS = randomBytes(12).toString("base64url");
const START_MS = 60_000, SUITE_MS = 180_000;

const all = fs.readdirSync(import.meta.dirname).filter((f) => f.endsWith("-e2e.mjs") && f !== "run-e2e.mjs").map((f) => f.replace("-e2e.mjs", ""));
const asked = process.argv.slice(2);
const unknown = asked.filter((n) => !all.includes(n));
if (unknown.length || !fs.existsSync(path.join(root, dist, "BUILD_ID"))) {
  console.error(unknown.length ? `No such suite: ${unknown.join(", ")}. There are: ${all.join(", ")}` : `No build in ${dist}. Run "npm run build" first.`);
  process.exit(2);
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer().once("error", reject).listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

/** An admin to sign in as, two opponents, and a key of each kind. Returns the keys. */
function fill(file) {
  const db = new Database(file);
  try {
    db.pragma("busy_timeout = 5000");
    db.function("fold_name", { deterministic: true }, (v) => (typeof v === "string" ? foldName(v) : v));
    const add = db.prepare("insert into users (uid, name, first_name, last_name, username, password_hash, role, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)");
    const admin = add.run(randomUUID(), "Tester T.", "Tester", "Test", USER, bcrypt.hashSync(PASS, 10), "admin", Date.now()).lastInsertRowid;
    for (const first of ["Anna", "Bob"]) add.run(randomUUID(), `${first} T.`, first, "Test", first.toLowerCase(), null, "player", Date.now());
    return ["score", "read"].map((scope) => {
      const key = `tvl_${randomBytes(24).toString("base64url")}`;
      const hash = createHash("sha256").update(key).digest("hex");
      db.prepare("insert into api_keys (user_id, name, scope, hash, prefix, created_at) values (?, ?, ?, ?, ?, ?)").run(admin, scope, scope, hash, key.slice(0, 8), Date.now());
      return key;
    });
  } finally {
    db.close();
  }
}

/** Runs one suite; resolves to whether it passed. */
async function run(name) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `tavli-${name}-`));
  const file = path.join(dir, "tavli.db"), port = await freePort(), url = `http://localhost:${port}`;
  let serverLog = "", out = "", ok = false;
  const server = spawn(process.execPath, [path.join(root, "node_modules/next/dist/bin/next"), "start", "-p", String(port)], {
    cwd: root,
    env: { ...process.env, DATABASE_PATH: file, ALLOW_SIGNUPS: "true", TAVLI_DIST_DIR: dist, NEXT_TELEMETRY_DISABLED: "1" },
  });
  const gone = new Promise((resolve) => server.once("exit", resolve));
  for (const s of [server.stdout, server.stderr]) s.on("data", (d) => (serverLog += d));
  const started = Date.now();
  try {
    while (!(await fetch(`${url}/api/health`).then((r) => r.ok, () => false))) {
      if (server.exitCode !== null || Date.now() - started > START_MS) throw new Error("The server did not start.");
      await new Promise((r) => setTimeout(r, 250));
    }
    const keys = fill(file);
    const args = name === "api" ? keys : name === "approvals" ? [USER, PASS, file] : [USER, PASS];
    ok = await new Promise((resolve) => {
      const suite = spawn(process.execPath, [path.join(import.meta.dirname, `${name}-e2e.mjs`), url, ...args], { cwd: root, timeout: SUITE_MS });
      for (const s of [suite.stdout, suite.stderr]) s.on("data", (d) => (out += d));
      suite.once("close", (code) => resolve(code === 0));
    });
  } catch (e) {
    out += `${e.stack}\n`;
  } finally {
    server.kill();
    await gone;
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`${ok ? "✔" : "✘"} ${name} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
  if (!ok) console.log(`${out}\n--- the server said\n${serverLog.split("\n").slice(-30).join("\n")}\n`);
  return ok;
}

const results = await Promise.all((asked.length ? asked : all).map(run));
process.exitCode = results.every(Boolean) ? 0 : 1;
