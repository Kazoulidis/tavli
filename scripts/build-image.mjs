// Builds the Tavli Docker image on a machine without Docker, as a tar file
// that `docker load` or Portainer's Images → Import accepts.
//
//   node scripts/build-image.mjs [--arch arm64|amd64] [--tag tavli:latest] [--skip-build]
//
// How: the app is built here (Next.js output is plain JavaScript, and
// better-sqlite3 ships Linux binaries for both architectures), the official
// node base image is downloaded straight from Docker Hub, and the app is added
// on top as one extra layer. No Docker daemon, WSL or VM involved. The result
// matches what the Dockerfile produces.

import { createHash } from "node:crypto";
import { execSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const BASE_REPO = "library/node";
const BASE_TAG = "24-bookworm-slim"; // keep in step with the Dockerfile
const APP_DIR = "app";
// Separate from the .next folder that start-tavli.bat runs from, which Windows keeps locked.
const DIST = ".next-image";
const NODE_UID = 1000; // the "node" user in the base image

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const arch = opt("arch", "arm64");
// better-sqlite3 names its binaries with Node's arch names (x64), Docker uses amd64.
const nodeArch = arch === "amd64" ? "x64" : arch;
const tag = opt("tag", "tavli:latest");
const skipBuild = args.includes("--skip-build");
if (!["arm64", "amd64"].includes(arch)) throw new Error(`--arch must be arm64 or amd64, not ${arch}`);

const cacheDir = path.join(root, ".image-cache");
const outDir = path.join(root, "dist");
const outFile = path.join(outDir, `tavli-image-${arch}.tar`);
const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const log = (msg) => console.log(`[image] ${msg}`);

// ---------------------------------------------------------------- tar writing

/** Writes a POSIX tar stream (with PAX headers for long names) to `sink(chunk)`. */
function tarWriter(sink) {
  const header = (fields) => {
    const h = Buffer.alloc(512);
    const put = (str, off, len) => h.write(str, off, len, "utf8");
    const oct = (n, off, len) => put(n.toString(8).padStart(len - 1, "0") + "\0", off, len);
    put(fields.name, 0, 100);
    oct(fields.mode, 100, 8);
    oct(fields.uid ?? 0, 108, 8);
    oct(fields.gid ?? 0, 116, 8);
    oct(fields.size ?? 0, 124, 12);
    oct(fields.mtime ?? 0, 136, 12);
    h.fill(" ", 148, 156);
    put(fields.type, 156, 1);
    if (fields.linkname) put(fields.linkname, 157, 100);
    put("ustar\0", 257, 6);
    put("00", 263, 2);
    let sum = 0;
    for (const b of h) sum += b;
    put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
    return h;
  };
  const pad = (size) => (size % 512 ? Buffer.alloc(512 - (size % 512)) : null);
  const paxRecord = (key, value) => {
    const body = ` ${key}=${value}\n`;
    let len = body.length + 1;
    while (`${len}${body}`.length !== len) len = `${len}${body}`.length;
    return `${len}${body}`;
  };

  async function entry(fields, data) {
    const needsPax =
      Buffer.byteLength(fields.name) > 99 || (fields.linkname && Buffer.byteLength(fields.linkname) > 99);
    if (needsPax) {
      const pax = Buffer.from(
        paxRecord("path", fields.name) + (fields.linkname ? paxRecord("linkpath", fields.linkname) : ""),
      );
      await sink(header({ name: "PaxHeader", mode: 0o644, size: pax.length, type: "x" }));
      await sink(pax);
      const p = pad(pax.length);
      if (p) await sink(p);
      fields = { ...fields, name: fields.name.slice(0, 99), linkname: fields.linkname?.slice(0, 99) };
    }
    await sink(header(fields));
    if (data) {
      await sink(data);
      const p = pad(data.length);
      if (p) await sink(p);
    }
  }

  return {
    dir: (name, o = {}) => entry({ name: name.endsWith("/") ? name : `${name}/`, mode: 0o755, type: "5", ...o }),
    file: (name, data, o = {}) => entry({ name, mode: 0o644, size: data.length, type: "0", ...o }, data),
    symlink: (name, target) => entry({ name, mode: 0o777, type: "2", linkname: target }),
    end: () => sink(Buffer.alloc(1024)),
  };
}

// ---------------------------------------------------------------- registry

async function registryToken() {
  const res = await fetch(
    `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${BASE_REPO}:pull`,
  );
  if (!res.ok) throw new Error(`Docker Hub token request failed: ${res.status}`);
  return (await res.json()).token;
}

async function registry(token, pathPart, accept) {
  const res = await fetch(`https://registry-1.docker.io/v2/${BASE_REPO}/${pathPart}`, {
    headers: { Authorization: `Bearer ${token}`, ...(accept ? { Accept: accept } : {}) },
  });
  if (!res.ok) throw new Error(`Docker Hub ${pathPart}: ${res.status} ${res.statusText}`);
  return res;
}

const INDEX_TYPES = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
].join(", ");
const MANIFEST_TYPES = [
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(", ");

/** Downloads (or reuses from .image-cache) a blob, checking its digest. */
async function blob(token, digest) {
  const file = path.join(cacheDir, digest.replace(":", "-"));
  if (fs.existsSync(file)) return file;
  const res = await registry(token, `blobs/${digest}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (`sha256:${sha256(buf)}` !== digest) throw new Error(`Digest mismatch for ${digest}`);
  await fsp.writeFile(file, buf);
  return file;
}

async function pullBase() {
  await fsp.mkdir(cacheDir, { recursive: true });
  const token = await registryToken();
  const index = await (await registry(token, `manifests/${BASE_TAG}`, INDEX_TYPES)).json();
  const pick = index.manifests?.find((m) => m.platform?.os === "linux" && m.platform?.architecture === arch);
  if (!pick) throw new Error(`node:${BASE_TAG} has no linux/${arch} image`);
  const manifest = await (await registry(token, `manifests/${pick.digest}`, MANIFEST_TYPES)).json();
  const config = JSON.parse(await fsp.readFile(await blob(token, manifest.config.digest), "utf8"));
  const layers = [];
  for (const [i, l] of manifest.layers.entries()) {
    if (!/gzip/.test(l.mediaType)) throw new Error(`Unsupported base layer type ${l.mediaType}`);
    log(`base layer ${i + 1}/${manifest.layers.length} (${(l.size / 1e6).toFixed(1)} MB)`);
    layers.push({ digest: l.digest, file: await blob(token, l.digest) });
  }
  return { config, layers, ref: `node:${BASE_TAG}@${pick.digest}` };
}

// ---------------------------------------------------------------- app layer

/**
 * Files placed under /app, mirroring the Dockerfile's COPY steps. better-sqlite3
 * picks its native binary at runtime, so file tracing on Windows only finds the
 * Windows one; the package is replaced with just the target's Linux binary.
 */
const SQLITE = "node_modules/better-sqlite3";
function appSources() {
  const standalone = path.join(root, DIST, "standalone");
  if (!fs.existsSync(path.join(standalone, "server.js"))) {
    throw new Error(`No build found in ${DIST}/standalone. Run without --skip-build.`);
  }
  return [
    { from: standalone, to: "", skip: (rel) => rel === SQLITE },
    {
      from: path.join(root, SQLITE),
      to: SQLITE,
      skip: (rel) =>
        /^node_modules\/better-sqlite3\/(src|deps|binding\.gyp)/.test(rel) ||
        (rel.startsWith(`${SQLITE}/prebuilds/`) && rel !== `${SQLITE}/prebuilds/linux-${nodeArch}.node`),
    },
    { from: path.join(root, DIST, "static"), to: `${DIST}/static` },
    { from: path.join(root, "public"), to: "public" },
    { from: path.join(root, "drizzle"), to: "drizzle" },
  ];
}

// Files the Windows build stamps with this machine's path; inside the image the app lives in /app.
const PATCH_FILES = new Set(["server.js", `${DIST}/required-server-files.json`]);
const winRootJson = JSON.stringify(root).slice(1, -1);

async function buildAppLayer() {
  const gzFile = path.join(cacheDir, "app-layer.tar.gz");
  const gz = zlib.createGzip({ level: 6 });
  const out = fs.createWriteStream(gzFile);
  gz.pipe(out);
  const diff = createHash("sha256");
  const sink = async (chunk) => {
    diff.update(chunk);
    if (!gz.write(chunk)) await new Promise((r) => gz.once("drain", r));
  };
  const tar = tarWriter(sink);
  const mtime = Math.floor(Date.now() / 1000);
  const seen = new Set();
  const addDir = async (rel, o) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    await tar.dir(`${APP_DIR}/${rel}`, { mtime, ...o });
  };

  await tar.dir(`${APP_DIR}/`, { mtime });
  // The SQLite volume mounts here; the node user must be able to write it.
  await addDir("data", { uid: NODE_UID, gid: NODE_UID });

  // Collected first and written once each: the build can bundle a file that is also copied below (1.8.0 had
  // drizzle/meta/_journal.json twice), and Docker refuses a layer that holds a path twice. As with COPY, the last wins.
  const found = new Map();
  const walk = async (absDir, relDir, skip) => {
    for (const ent of await fsp.readdir(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, ent.name);
      const rel = relDir ? `${relDir}/${ent.name}` : ent.name;
      if (skip?.(rel)) continue;
      const stat = await fsp.lstat(abs);
      if (stat.isSymbolicLink()) {
        found.set(rel, { link: (await fsp.readlink(abs)).replace(/\\/g, "/") });
      } else if (stat.isDirectory()) {
        await addDir(rel);
        await walk(abs, rel, skip);
      } else if (stat.isFile()) {
        found.set(rel, { abs, mode: stat.mode & 0o111 ? 0o755 : 0o644 });
      }
    }
  };
  for (const src of appSources()) {
    if (src.to) {
      const parts = src.to.split("/");
      for (let i = 1; i <= parts.length; i++) await addDir(parts.slice(0, i).join("/"));
    }
    await walk(src.from, src.to, src.skip);
  }
  for (const [rel, { link, abs, mode }] of found) {
    if (link !== undefined) {
      await tar.symlink(`${APP_DIR}/${rel}`, link);
      continue;
    }
    let data = await fsp.readFile(abs);
    if (PATCH_FILES.has(rel)) data = Buffer.from(data.toString("utf8").split(winRootJson).join("/app"));
    await tar.file(`${APP_DIR}/${rel}`, data, { mtime, mode });
  }
  if (!fs.existsSync(path.join(root, SQLITE, "prebuilds", `linux-${nodeArch}.node`))) {
    throw new Error(`better-sqlite3 has no linux-${nodeArch} binary; reinstall dependencies.`);
  }
  await tar.end();
  gz.end();
  await new Promise((r, j) => out.on("finish", r).on("error", j));
  const gzBuf = await fsp.readFile(gzFile);
  log(`app layer: ${found.size} files, ${(gzBuf.length / 1e6).toFixed(1)} MB compressed`);
  return { file: gzFile, digest: `sha256:${sha256(gzBuf)}`, diffId: `sha256:${diff.digest("hex")}` };
}

// ---------------------------------------------------------------- image

async function main() {
  if (!skipBuild) {
    log("building the app (npm run build)…");
    execSync("npm run build", {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", TAVLI_DIST_DIR: DIST },
    });
  }
  log(`downloading node:${BASE_TAG} for linux/${arch} (cached in .image-cache after the first run)…`);
  const base = await pullBase();
  log("packing the app layer…");
  const app = await buildAppLayer();

  const now = new Date().toISOString();
  const env = (base.config.config.Env ?? []).filter((e) => !/^(NODE_ENV|PORT|HOSTNAME)=/.test(e));
  const config = {
    ...base.config,
    created: now,
    config: {
      ...base.config.config,
      Env: [
        ...env,
        "NODE_ENV=production",
        "NEXT_TELEMETRY_DISABLED=1",
        "PORT=3000",
        "HOSTNAME=0.0.0.0",
        "DATABASE_PATH=/app/data/tavli.db",
      ],
      WorkingDir: "/app",
      User: "node",
      Cmd: ["node", "server.js"],
      ExposedPorts: { "3000/tcp": {} },
      Labels: { ...(base.config.config.Labels ?? {}), "org.opencontainers.image.title": "Tavli Score", "org.opencontainers.image.base.name": base.ref },
    },
    rootfs: { type: "layers", diff_ids: [...base.config.rootfs.diff_ids, app.diffId] },
    history: [
      ...(base.config.history ?? []),
      { created: now, created_by: "scripts/build-image.mjs: add /app (Tavli Score)" },
    ],
  };
  const configBuf = Buffer.from(JSON.stringify(config));
  const configName = `${sha256(configBuf)}.json`;
  const layers = [...base.layers, { digest: app.digest, file: app.file }];
  const layerNames = layers.map((l) => `${l.digest.slice(7)}/layer.tar.gz`);

  await fsp.mkdir(outDir, { recursive: true });
  const out = fs.createWriteStream(outFile);
  const sink = async (chunk) => {
    if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
  };
  const tar = tarWriter(sink);
  await tar.file(configName, configBuf);
  for (const [i, l] of layers.entries()) {
    await tar.dir(layerNames[i].split("/")[0]);
    await tar.file(layerNames[i], await fsp.readFile(l.file));
  }
  await tar.file(
    "manifest.json",
    Buffer.from(JSON.stringify([{ Config: configName, RepoTags: [tag], Layers: layerNames }])),
  );
  await tar.end();
  out.end();
  await new Promise((r, j) => out.on("finish", r).on("error", j));
  const size = (await fsp.stat(outFile)).size;
  log(`done: ${path.relative(root, outFile)} (${(size / 1e6).toFixed(0)} MB), image ${tag}, linux/${arch}`);
}

main().catch((e) => {
  console.error(`[image] failed: ${e.message}`);
  process.exit(1);
});
