// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
execFileSync(process.execPath, ["src-tauri/prepare.mjs"], { cwd: root, stdio: "inherit" });

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    const file = resolve(join(root, pathname === "/" ? "index.html" : pathname));
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const direct = `http://127.0.0.1:${server.address().port}/src-tauri/web/index.html`;

const browser = await launchBrowser();
const context = await browser.newContext();
await context.addInitScript(() => {
  window.__store = new Map();
  window.__failWrites = false;
  window.__failOnce = 0;
  window.__failNext = null;
  window.__writeDelay = 0;
  window.__events = [];
  const invoke = async (cmd, args) => {
    if (cmd === "list_items") return [...window.__store.values()].filter(x => x.bucket === args.bucket).map(x => x.item);
    if (cmd === "read_photo") { const row = window.__store.get("photos|" + args.id); return row ? row.item : null; }
    if (cmd === "write_item") {
      if (window.__writeDelay) await new Promise(r => setTimeout(r, window.__writeDelay));
      window.__events.push("write:" + args.id);
      if (window.__failNext && args.id === window.__failNext) { window.__failNext = null; throw new Error("disk full"); }
      if (window.__failOnce > 0) { window.__failOnce--; throw new Error("disk full"); }
      if (window.__failWrites) throw new Error("disk full");
      window.__store.set(args.bucket + "|" + args.id, { bucket: args.bucket, id: args.id, item: args.item });
      return null;
    }
    if (cmd === "import_items") {
      if (window.__failWrites) throw new Error("disk full");
      for (const [bucket, id, item] of args.items) window.__store.set(bucket + "|" + id, { bucket, id, item });
      return null;
    }
    if (cmd === "clear_photos") {
      for (const key of [...window.__store.keys()]) if (key.startsWith("photos|")) window.__store.delete(key);
      return null;
    }
    if (cmd === "delete_item") { window.__events.push("delete:" + args.id); window.__store.delete(args.bucket + "|" + args.id); return null; }
    if (cmd === "export_file") return true;
    throw new Error("unexpected command " + cmd);
  };
  window.__TAURI__ = { core: { invoke } };
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(direct);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(400);

const crud = await page.evaluate(async () => {
  await DB.put("todos", { id: "a", title: "v1", subj: "math", date: today(), done: false });
  await DB.flush();
  const first = JSON.parse(window.__store.get("docs|todos/a").item).data.title;
  await DB.put("todos", { id: "a", title: "v2", subj: "math", date: today(), done: false });
  await DB.flush();
  const updated = JSON.parse(window.__store.get("docs|todos/a").item).data.title;
  await DB.del("todos", "a");
  await DB.flush();
  const deleted = JSON.parse(window.__store.get("docs|todos/a").item).data.deleted;
  let badCollection = "";
  try { DB.put("unknownCollection", { id: "x" }); } catch (e) { badCollection = String(e.message || e); }
  return { first, updated, deleted, badCollection };
});
assert.equal(crud.first, "v1");
assert.equal(crud.updated, "v2");
assert.equal(crud.deleted, true);
assert.match(crud.badCollection, /无效记录/);

const failure = await page.evaluate(async () => {
  window.__failWrites = true;
  let writeError = "";
  try { await DB.put("todos", { id: "b", title: "v1", subj: "math", date: today(), done: false }); } catch (e) { writeError = String(e.message || e); }
  let flushError = "";
  try { await DB.flush(); } catch (e) { flushError = String(e.message || e); }
  window.__failWrites = false;
  return { writeError, flushError, persistent: DB.persistent, banner: document.getElementById("storage-warning")?.textContent || "", stored: window.__store.has("docs|todos/b"), memory: DB.get("todos", "b") };
});
assert.equal(failure.writeError, "disk full");
assert.equal(failure.flushError, "disk full");
assert.equal(failure.persistent, false);
assert.match(failure.banner, /本机数据库读写失败/);
assert.equal(failure.stored, false);
assert.equal(failure.memory, null);

const updateRollback = await page.evaluate(async () => {
  window.__failWrites = false;
  await DB.put("todos", { id: "c", title: "good", subj: "math", date: today(), done: false });
  await DB.flush();
  const x = DB.get("todos", "c"); x.title = "bad";
  window.__failWrites = true;
  let err = "";
  try { await DB.put("todos", x); } catch (e) { err = String(e.message || e); }
  window.__failWrites = false;
  return { err, title: DB.get("todos", "c")?.title || "" };
});
assert.equal(updateRollback.err, "disk full");
assert.equal(updateRollback.title, "good");

const raceRollback = await page.evaluate(async () => {
  window.__failWrites = false; window.__failOnce = 0;
  await DB.flush().catch(() => {});
  await DB.put("todos", { id: "race", title: "old", subj: "math", date: today(), done: false });
  await DB.flush();
  const x = DB.get("todos", "race");
  window.__failOnce = 1;
  x.title = "first";
  const p1 = Promise.resolve(DB.put("todos", x));
  x.title = "second";
  const p2 = Promise.resolve(DB.put("todos", x));
  const r1 = await p1.then(() => ({ ok: true }), e => ({ ok: false, err: String(e.message || e) }));
  const r2 = await p2.then(() => ({ ok: true }), e => ({ ok: false, err: String(e.message || e) }));
  const stored = JSON.parse(window.__store.get("docs|todos/race").item).data;
  return { r1, r2, memory: DB.get("todos", "race")?.title || "", stored: stored.title };
});
assert.equal(raceRollback.r1.ok, false);
assert.equal(raceRollback.r2.ok, true);
assert.equal(raceRollback.memory, "second");
assert.equal(raceRollback.stored, "second");

const recovery = await page.evaluate(async () => {
  window.__failWrites = true;
  const failed = await DB.healthCheck();
  window.__failWrites = false;
  const failedPersistent = DB.persistent;
  window.__failWrites = false;
  const ok = await DB.healthCheck();
  return { failed, failedPersistent, ok, persistent: DB.persistent, banner: !!document.getElementById("storage-warning"), probes: [...window.__store.keys()].filter(k => k.includes("health-probe")).length };
});
assert.equal(recovery.failed, false);
assert.equal(recovery.failedPersistent, false);
assert.equal(recovery.ok, true);
assert.equal(recovery.persistent, true);
assert.equal(recovery.banner, false);
assert.equal(recovery.probes, 0);

const healthRace = await page.evaluate(async () => {
  window.__failWrites = false; window.__failOnce = 1; window.__writeDelay = 40; window.__events = [];
  const pending = Promise.resolve(DB.put("todos", { id: "health-race", title: "queued", subj: "math", date: today(), done: false })).catch(e => String(e.message || e));
  const ok = await DB.healthCheck();
  await pending;
  window.__writeDelay = 0; window.__failOnce = 0;
  return { ok, events: window.__events.slice() };
});
assert.equal(healthRace.ok, true);
const queuedAt = healthRace.events.findIndex(e => e.includes("todos/health-race"));
const probeAt = healthRace.events.findIndex(e => e.includes("health-probe"));
assert.ok(queuedAt >= 0 && probeAt > queuedAt, JSON.stringify(healthRace.events));

const healthDuringProbe = await page.evaluate(async () => {
  window.__failWrites = false; window.__failOnce = 0; window.__failNext = null; window.__writeDelay = 50; window.__events = [];
  const health = DB.healthCheck();
  await new Promise(r => setTimeout(r, 10));
  window.__failNext = "todos/during-probe";
  const pending = Promise.resolve(DB.put("todos", { id: "during-probe", title: "new", subj: "math", date: today(), done: false })).catch(e => String(e.message || e));
  const ok = await health;
  await pending;
  window.__writeDelay = 0;
  return { ok, persistent: DB.persistent, events: window.__events.slice() };
});
assert.equal(healthDuringProbe.ok, false);
assert.equal(healthDuringProbe.persistent, false);
const probeWriteAt = healthDuringProbe.events.findIndex(e => e.includes("health-probe"));
const duringAt = healthDuringProbe.events.findIndex(e => e.includes("todos/during-probe"));
assert.ok(probeWriteAt >= 0 && duringAt > probeWriteAt, JSON.stringify(healthDuringProbe.events));

const rollback = await page.evaluate(async () => {
  const original = DB.importAll;
  DB.importAll = async () => { throw new Error("rollback test"); };
  const backup = { app: "kaoyan-desk", docs: { todos: [{ id: "never-written", subj: "math", title: "x", date: today(), done: false, createdAt: 5, updatedAt: 5 }] }, photos: [] };
  await doImport(JSON.stringify(backup));
  DB.importAll = original;
  return { wrote: !!DB.get("todos", "never-written"), toast: document.querySelector("#toast")?.textContent || "" };
});
assert.equal(rollback.wrote, false);
assert.match(rollback.toast, /导入失败/);

const photos = await page.evaluate(async () => {
  let unsafe = "";
  try { await DB.photoPut("x", "data:image/svg+xml;base64,PHN2Zz4="); } catch (e) { unsafe = String(e.message || e); }
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
  await DB.photoPut("p1", png);
  return { unsafe, stored: (await DB.photoGet("p1")) === png };
});
assert.match(photos.unsafe, /图片数据不合法/);
assert.equal(photos.stored, true);

const photoReadFailure = await page.evaluate(async () => {
  window.__store.set("photos|broken", { bucket: "photos", id: "broken", item: "not-json" });
  let err = "";
  try { await DB.photoAll(); } catch (e) { err = String(e.message || e); }
  window.__store.delete("photos|broken");
  return err;
});
assert.ok(photoReadFailure.length > 0);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase1 desktop bridge tests passed");
