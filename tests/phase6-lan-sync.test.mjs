// 局域网互传：两台设备（模拟原生通道）之间的发现、确认、记住配对、双向合并、照片收发与冲突保留。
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
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;
const appUrl = `${base}/src-tauri/web/index.html`;
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";

const browser = await launchBrowser();
const endpoints = [];
let portSeq = 52001;
let reqSeq = 0, tokenSeq = 0;

function withTimeout(promise, ms, message) {
  return new Promise((resolveP, rejectP) => {
    const timer = setTimeout(() => rejectP(new Error(message)), ms);
    promise.then(v => { clearTimeout(timer); resolveP(v); }, e => { clearTimeout(timer); rejectP(e); });
  });
}

async function makeEndpoint(label) {
  const context = await browser.newContext();
  const ep = { label, context, page: null, errors: [], basePort: portSeq++, ip: `192.168.1.${10 + endpoints.length}`, active: false, id: "", name: "", pending: null, grants: new Map(), wake: false };
  endpoints.push(ep);
  await context.exposeBinding("__lanBus", async (_source, cmd, args) => {
    try { return await handleLan(ep, cmd, args || {}); }
    catch (e) { throw new Error(typeof e === "string" ? e : (e && e.message) || String(e)); }
  });
  await context.addInitScript(() => {
    window.__store = new Map();
    const invoke = async (cmd, args) => {
      args = args || {};
      if (cmd.indexOf("lan_") === 0) return window.__lanBus(cmd, args);
      if (cmd === "list_items") return [...window.__store.values()].filter(x => x.bucket === args.bucket).map(x => x.item);
      if (cmd === "read_photo") { const row = window.__store.get("photos|" + args.id); return row ? row.item : null; }
      if (cmd === "write_item") { window.__store.set(args.bucket + "|" + args.id, { bucket: args.bucket, id: args.id, item: args.item }); return null; }
      if (cmd === "import_items") { for (const [bucket, id, item] of args.items) window.__store.set(bucket + "|" + id, { bucket, id, item }); return null; }
      if (cmd === "clear_photos") { for (const k of [...window.__store.keys()]) if (k.startsWith("photos|")) window.__store.delete(k); return null; }
      if (cmd === "delete_item") { window.__store.delete(args.bucket + "|" + args.id); return null; }
      if (cmd === "export_file") return true;
      throw new Error("unexpected command " + cmd);
    };
    window.__TAURI__ = { core: { invoke } };
  });
  ep.page = await context.newPage();
  ep.page.on("pageerror", e => ep.errors.push(String(e)));
  return ep;
}

async function handleLan(ep, cmd, args) {
  switch (cmd) {
    case "lan_start":
      if (typeof args.id !== "string" || !args.id) throw new Error("设备标识不合法");
      ep.active = true; ep.id = args.id; ep.name = args.name; ep.port = ep.basePort;
      return ep.port;
    case "lan_stop": {
      ep.active = false; ep.grants.clear(); ep.wake = false;
      if (ep.pending) {
        const p = ep.pending; ep.pending = null;
        p.resolve(JSON.stringify({ allow: false, error: "对方已停止查找设备" }));
      }
      return null;
    }
    case "lan_discover": {
      const out = endpoints.filter(o => o !== ep && o.active && o.id).map(o => ({ id: o.id, name: o.name, ip: o.ip, port: o.basePort }));
      return JSON.stringify(out);
    }
    case "lan_host_poll": {
      const p = ep.pending;
      if (!p || p.taken) return null;
      p.taken = true;
      return p.payload;
    }
    case "lan_host_reply": {
      const p = ep.pending;
      if (!p || p.requestId !== args.reqId) throw new Error("同步请求已失效");
      ep.pending = null;
      p.resolve(args.decision);
      return null;
    }
    case "lan_wake_take": { const woken = ep.wake; ep.wake = false; return woken; }
    case "lan_photo_ids": return await ep.page.evaluate(() => [...window.__store.keys()].filter(k => k.startsWith("photos|")).map(k => k.slice(7)).filter(id => id !== "theme-bg"));
    case "lan_post": return await lanPost(ep, args.ip, args.port, args.path, args.body);
    default: throw new Error("unexpected lan command " + cmd);
  }
}

async function lanPost(from, ip, port, path, body) {
  const target = endpoints.find(e => e.active && e.basePort === Number(port) && e.ip === ip);
  if (!target) throw new Error("连不上对方设备，请确认两台设备在同一 Wi-Fi、对方页面仍打开");
  if (path === "/sync") {
    if (target.pending) return JSON.stringify({ ok: false, error: "对方正在处理另一个同步请求，请稍后再试" });
    const req = JSON.parse(body);
    const requestId = "req" + (++reqSeq);
    const payload = JSON.stringify({ ...req, requestId });
    let resolveDecision;
    const decided = new Promise(res => { resolveDecision = res; });
    target.pending = { requestId, payload, taken: false, resolve: resolveDecision };
    const raw = await withTimeout(decided, 10000, "等待对方响应超时");
    const dec = JSON.parse(raw);
    if (!dec || dec.allow !== true) return JSON.stringify({ ok: false, error: (dec && dec.error) || "对方拒绝了本次同步" });
    const clientIds = new Set(req.photoIds || []);
    const hostIds = new Set(dec.photoIds || []);
    const token = "tok" + (++tokenSeq);
    target.grants.set(token, { up: new Set([...clientIds].filter(x => !hostIds.has(x))), down: new Set([...hostIds].filter(x => !clientIds.has(x))) });
    return JSON.stringify({ ok: true, docs: dec.docs, photoIds: dec.photoIds, secret: dec.secret, token, device: { id: target.id, name: target.name } });
  }
  if (path === "/nudge") {
    target.wake = true;
    return JSON.stringify({ ok: true });
  }
  if (path === "/fetch_photos") {
    const req = JSON.parse(body);
    const grant = target.grants.get(req.token);
    if (!grant) return JSON.stringify({ ok: false, error: "同步会话已过期，请重新同步" });
    if (req.ids.some(id => !grant.down.has(id))) return JSON.stringify({ ok: false, error: "请求的照片不在本次同步范围内" });
    const photos = await target.page.evaluate((ids) => {
      const out = {};
      for (const id of ids) {
        const row = window.__store.get("photos|" + id);
        if (!row) continue;
        try { const p = JSON.parse(row.item); if (p && p.id === id && typeof p.data === "string") out[id] = p.data; } catch (e) {}
      }
      return out;
    }, req.ids);
    return JSON.stringify({ ok: true, photos });
  }
  if (path === "/photos") {
    const req = JSON.parse(body);
    const grant = target.grants.get(req.token);
    if (!grant) return JSON.stringify({ ok: false, error: "同步会话已过期，请重新同步" });
    const entries = Object.entries(req.photos || {});
    if (entries.some(([id, data]) => !grant.up.has(id) || typeof data !== "string" || !data.startsWith("data:image/"))) return JSON.stringify({ ok: false, error: "上传的照片不在本次同步范围内" });
    await target.page.evaluate((list) => {
      for (const [id, data] of list) window.__store.set("photos|" + id, { bucket: "photos", id, item: JSON.stringify({ id, data }) });
    }, entries);
    return JSON.stringify({ ok: true, saved: entries.length });
  }
  return JSON.stringify({ ok: false, error: "接口不存在" });
}

async function openApp(ep) {
  await ep.page.goto(appUrl);
  await ep.page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await ep.page.waitForTimeout(300);
  await ep.page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await ep.page.waitForTimeout(250);
}
async function clearToast(page) { await page.evaluate(() => { const t = document.querySelector("#toast"); if (t) t.innerHTML = ""; }); }
async function waitToast(page, part, timeout = 8000) {
  await page.waitForFunction(p => (document.querySelector("#toast")?.textContent || "").includes(p), part, { timeout });
}
async function waitEval(page, fn, label, timeout = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(fn)) return;
    await page.waitForTimeout(100);
  }
  throw new Error("等待超时：" + label);
}

// ---------- 两台安装版设备模拟 ----------
const phone = await makeEndpoint("phone");
const tablet = await makeEndpoint("tablet");
await openApp(phone);
await openApp(tablet);

await phone.page.evaluate(async () => {
  const d = today();
  DB.put("meta", { id: "lanCfg", deviceId: "lan-a-phone", deviceName: "测试手机", paired: [], conflicts: [], autoSync: false });
  DB.put("todos", { id: "todo-phone", subj: "math", title: "手机端任务", date: d, done: false, createdAt: 1 });
  DB.put("todos", { id: "todo-shared", subj: "math", title: "共享旧值", date: d, done: false, createdAt: 1 });
  DB.put("mistakes", { id: "m-phone", subj: "math", kpId: "math:泰勒公式", title: "手机错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], photoId: "ph-phone", createdAt: 1 });
  await DB.photoPut("ph-phone", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==");
  await DB.flush();
});
await tablet.page.evaluate(async () => {
  const d = today();
  DB.put("meta", { id: "lanCfg", deviceId: "lan-b-tablet", deviceName: "测试平板", paired: [], conflicts: [], autoSync: false });
  DB.put("todos", { id: "todo-tablet", subj: "math", title: "平板端任务", date: d, done: false, createdAt: 1 });
  DB.put("todos", { id: "todo-shared", subj: "math", title: "共享旧值", date: d, done: false, createdAt: 1 });
  const del = { id: "todo-deleted", subj: "math", title: "待删除任务", date: d, done: false, createdAt: 1 };
  DB.put("todos", del);
  DB.del("todos", "todo-deleted");
  DB.put("mistakes", { id: "m-tablet", subj: "math", kpId: "math:泰勒公式", title: "平板错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], photoId: "ph-tablet", createdAt: 1 });
  await DB.photoPut("ph-tablet", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==");
  DB._isolation.putRaw("todos", { id: "todo-zsb", _mode: "zsb", subj: "math", title: "专升本任务", date: d, done: false, createdAt: 1, updatedAt: Date.now() });
  DB._isolation.putRaw("progress", { id: "zsb:math:泰勒公式", _mode: "zsb", status: 2, createdAt: 1, updatedAt: Date.now() });
  await DB.flush();
});

await phone.page.evaluate(() => go("setup"));
await tablet.page.evaluate(() => go("setup"));
await phone.page.waitForSelector("#lanName");
await tablet.page.waitForSelector("#lanName");
await phone.page.fill("#lanName", "测试手机");
await tablet.page.fill("#lanName", "测试平板");
await phone.page.click('[data-act="lanScan"]');
await tablet.page.click('[data-act="lanScan"]');

await phone.page.waitForFunction(() => { const b = document.querySelector('[data-act="lanSync"]'); return !!b && (b.closest(".li")?.textContent || "").includes("测试平板"); }, null, { timeout: 12000 });
await tablet.page.waitForFunction(() => { const b = document.querySelector('[data-act="lanSync"]'); return !!b && (b.closest(".li")?.textContent || "").includes("测试手机"); }, null, { timeout: 12000 });
const listPhone = await phone.page.evaluate(() => document.querySelector("#lanList").textContent);
assert.match(listPhone, /测试平板/);
assert.match(listPhone, /未配对/);

// 首次请求：拒绝后不能合并、不能留下配对
await clearToast(phone.page);
await phone.page.click('[data-act="lanSync"]');
await tablet.page.waitForSelector('[data-act="lanAllow"]', { timeout: 8000 });
assert.match(await tablet.page.evaluate(() => document.querySelector("#sheet").textContent), /测试手机/);
await tablet.page.click('[data-act="lanDeny"]');
await waitToast(phone.page, "拒绝", 6000);
const denied = await phone.page.evaluate(() => ({
  hasTabletTodo: DB.rawAll("todos").some(x => x.id === "todo-tablet"),
  paired: ((DB.get("meta", "lanCfg") || {}).paired || []).length,
  sheetOnTablet: null
}));
assert.equal(denied.hasTabletTodo, false);
assert.equal(denied.paired, 0);

// 再次请求：允许后双向合并（含软删除、记录、照片）
await clearToast(phone.page);
await phone.page.click('[data-act="lanSync"]');
await tablet.page.waitForSelector('[data-act="lanAllow"]', { timeout: 8000 });
await tablet.page.click('[data-act="lanAllow"]');
await waitToast(phone.page, "同步完成", 12000);
await tablet.page.waitForFunction(() => DB.rawAll("todos").some(x => x.id === "todo-phone"), null, { timeout: 8000 });

const phoneAfter = await phone.page.evaluate(async () => {
  const rawTodos = DB.rawAll("todos");
  const cfg = DB.get("meta", "lanCfg") || {};
  return {
    todoIds: rawTodos.filter(x => !x.deleted && (x._mode || "kaoyan") === "kaoyan").map(x => x.id).sort(),
    deletedMarked: rawTodos.some(x => x.id === "todo-deleted" && x.deleted === true),
    deletedVisible: DB.all("todos").some(x => x.id === "todo-deleted"),
    zsbTodoRaw: rawTodos.some(x => x.id === "todo-zsb" && x._mode === "zsb" && !x.deleted),
    zsbTodoVisible: DB.all("todos").some(x => x.id === "todo-zsb"),
    zsbProgressRaw: DB.rawAll("progress").some(x => x._mode === "zsb" && x.id === "math:泰勒公式" && x.status === 2),
    zsbProgressVisible: DB.all("progress").some(x => x.id === "math:泰勒公式"),
    mistakeIds: DB.rawAll("mistakes").map(x => x.id).sort(),
    phonePhoto: !!(await DB.photoGet("ph-phone")),
    tabletPhoto: !!(await DB.photoGet("ph-tablet")),
    paired: cfg.paired || []
  };
});
const tabletAfter = await tablet.page.evaluate(async () => {
  const rawTodos = DB.rawAll("todos");
  const cfg = DB.get("meta", "lanCfg") || {};
  return {
    todoIds: rawTodos.filter(x => !x.deleted && (x._mode || "kaoyan") === "kaoyan").map(x => x.id).sort(),
    deletedMarked: rawTodos.some(x => x.id === "todo-deleted" && x.deleted === true),
    phonePhoto: !!(await DB.photoGet("ph-phone")),
    tabletPhoto: !!(await DB.photoGet("ph-tablet")),
    paired: cfg.paired || []
  };
});
assert.deepEqual(phoneAfter.todoIds, ["todo-phone", "todo-shared", "todo-tablet"]);
assert.deepEqual(tabletAfter.todoIds, ["todo-phone", "todo-shared", "todo-tablet"]);
assert.equal(phoneAfter.deletedMarked, true);
assert.equal(phoneAfter.deletedVisible, false);
assert.equal(tabletAfter.deletedMarked, true);
assert.equal(phoneAfter.zsbTodoRaw, true);
assert.equal(phoneAfter.zsbTodoVisible, false);
assert.equal(phoneAfter.zsbProgressRaw, true);
assert.equal(phoneAfter.zsbProgressVisible, false);
assert.deepEqual(phoneAfter.mistakeIds, ["m-phone", "m-tablet"]);
assert.equal(phoneAfter.phonePhoto, true);
assert.equal(phoneAfter.tabletPhoto, true);
assert.equal(tabletAfter.phonePhoto, true);
assert.equal(tabletAfter.tabletPhoto, true);
assert.equal(phoneAfter.paired.length, 1);
assert.equal(phoneAfter.paired[0].name, "测试平板");
assert.equal(tabletAfter.paired.length, 1);
assert.equal(tabletAfter.paired[0].name, "测试手机");
assert.ok(phoneAfter.paired[0].lastSyncAt > 0 && tabletAfter.paired[0].lastSyncAt > 0);
assert.equal((await phone.page.evaluate(() => backupAllowed("meta", { id: "lanCfg" }))), false);
assert.equal((await phone.page.evaluate(() => isSyncableRecord("meta", { id: "lanCfg" }))), false);

// 已配对后再同步：不再弹确认框，直接自动合并
await phone.page.waitForTimeout(60);
await tablet.page.evaluate(() => DB.put("todos", { id: "todo-tablet-2", subj: "math", title: "平板新增任务", date: today(), done: false, createdAt: Date.now() }));
await tablet.page.evaluate(() => DB.flush());
await clearToast(phone.page);
await phone.page.click('[data-act="lanSync"]');
await phone.page.waitForFunction(() => DB.rawAll("todos").some(x => x.id === "todo-tablet-2"), null, { timeout: 10000 });
const sheetDuringAuto = await tablet.page.evaluate(() => ({ sheet: !!ui.sheet, allowBtn: !!document.querySelector('[data-act="lanAllow"]') }));
assert.equal(sheetDuringAuto.sheet, false);
assert.equal(sheetDuringAuto.allowBtn, false);
await phone.page.waitForFunction(() => !document.querySelector('[data-act="lanSync"]')?.disabled, null, { timeout: 8000 });

// 冲突：上一次同步后两端都改了同一条记录，保留较新的一份，较早的写入冲突记录
await phone.page.waitForTimeout(60);
const sharedForPhone = await phone.page.evaluate(() => DB.rawAll("todos").find(x => x.id === "todo-shared"));
await phone.page.evaluate((rec) => { DB.put("todos", { ...rec, title: "手机后改" }); }, sharedForPhone);
await phone.page.evaluate(() => DB.flush());
await phone.page.waitForTimeout(50);
const sharedForTablet = await tablet.page.evaluate(() => DB.rawAll("todos").find(x => x.id === "todo-shared"));
await tablet.page.evaluate((rec) => { DB.put("todos", { ...rec, title: "平板后改" }); }, sharedForTablet);
await tablet.page.evaluate(() => DB.flush());
await clearToast(phone.page);
await phone.page.click('[data-act="lanSync"]');
await waitToast(phone.page, "同步完成", 12000);
await phone.page.waitForFunction(() => (DB.rawAll("todos").find(x => x.id === "todo-shared") || {}).title === "平板后改", null, { timeout: 8000 });
const conflictPhone = await phone.page.evaluate(() => {
  const cfg = DB.get("meta", "lanCfg") || {};
  return { title: DB.rawAll("todos").find(x => x.id === "todo-shared").title, conflicts: cfg.conflicts || [], hasBtn: !!document.querySelector('[data-act="lanConflicts"]') };
});
const conflictTablet = await tablet.page.evaluate(() => {
  const cfg = DB.get("meta", "lanCfg") || {};
  return { title: DB.rawAll("todos").find(x => x.id === "todo-shared").title, conflicts: cfg.conflicts || [] };
});
assert.equal(conflictPhone.title, "平板后改");
assert.equal(conflictTablet.title, "平板后改");
assert.ok(conflictPhone.conflicts.length >= 1);
assert.ok(conflictTablet.conflicts.length >= 1);
assert.ok(conflictPhone.conflicts.some(c => { try { return JSON.parse(c.losingJson).title === "手机后改"; } catch (e) { return false; } }));
assert.equal(conflictPhone.hasBtn, true);

// 冲突记录可查看、可清除，旧页面代码不报错
await phone.page.click('[data-act="lanConflicts"]');
await phone.page.waitForSelector("#sheet .sheet");
assert.match(await phone.page.evaluate(() => document.querySelector("#sheet").textContent), /局域网同步冲突记录/);
await phone.page.click('#sheet [data-act="close"]');
await phone.page.waitForTimeout(150);
assert.equal(await phone.page.evaluate(() => !!ui.sheet), false);

// 原有的腾讯云同步冲突查看仍按旧结构工作（没有被局域网冲突结构影响）
await phone.page.evaluate(() => {
  DB.put("meta", { id: "syncState", error: "", lastAt: Date.now(), info: "测试", conflicts: [{ col: "todos", id: "c1", at: Date.now(), kept: "remote", losing: { id: "c1", title: "云端旧版本" } }] });
  sheetSyncConflicts();
});
await phone.page.waitForSelector("#sheet .sheet");
assert.match(await phone.page.evaluate(() => document.querySelector("#sheet").textContent), /云端旧版本/);
await phone.page.click('#sheet [data-act="close"]');
await phone.page.waitForTimeout(120);

// 忘记配对后回到未配对状态
await tablet.page.click('[data-act="lanStop"]');
await tablet.page.waitForTimeout(150);
const tabletStopped = await tablet.page.evaluate(() => ({ sheet: !!ui.sheet, active: LAN.active(), list: (document.querySelector("#lanList")?.textContent || "") }));
assert.equal(tabletStopped.sheet, false);
assert.equal(tabletStopped.active, false);
assert.ok(tabletStopped.list.includes("未在线"));
await phone.page.click('[data-act="lanStop"]');
await phone.page.waitForTimeout(150);

// 未开启自动同步时：离开设置页会停止查找
await phone.page.evaluate(() => { document.querySelector('[data-act="lanScan"]').click(); });
await phone.page.waitForFunction(() => LAN.active(), null, { timeout: 4000 });
await phone.page.evaluate(() => go("home"));
await phone.page.waitForFunction(() => !LAN.active(), null, { timeout: 5000 });

// 开启自动同步：两台都打开应用、连同一 Wi-Fi 即自动合并，不必停留在设置页
await phone.page.evaluate(() => go("setup"));
await tablet.page.evaluate(() => go("setup"));
await phone.page.waitForSelector("#lanAuto");
await tablet.page.waitForSelector("#lanAuto");
assert.equal(await phone.page.evaluate(() => document.querySelector("#lanAuto").checked), false);
await phone.page.click("#lanAuto");
await tablet.page.click("#lanAuto");
await phone.page.waitForFunction(() => LAN.active() && LAN.cfg().autoSync === true, null, { timeout: 5000 });
await tablet.page.waitForFunction(() => LAN.active() && LAN.cfg().autoSync === true, null, { timeout: 5000 });
await phone.page.evaluate(() => go("home"));
await tablet.page.evaluate(() => go("home"));
await phone.page.waitForTimeout(800);
assert.equal(await phone.page.evaluate(() => LAN.active()), true);
assert.equal(await tablet.page.evaluate(() => LAN.active()), true);

// 非发起方（平板）新增记录 -> 自动通知发起方同步
await tablet.page.evaluate(() => DB.put("todos", { id: "todo-auto-tablet", subj: "math", title: "平板自动同步任务", date: today(), done: false, createdAt: Date.now() }));
await tablet.page.evaluate(() => DB.flush());
await phone.page.waitForFunction(() => DB.rawAll("todos").some(x => x.id === "todo-auto-tablet"), null, { timeout: 15000 });
assert.equal(await tablet.page.evaluate(() => !!ui.sheet), false);
assert.equal(await phone.page.evaluate(() => !!ui.sheet), false);

// 发起方（手机）新增记录 -> 自动合并到平板
await tablet.page.waitForTimeout(300);
await phone.page.evaluate(() => DB.put("todos", { id: "todo-auto-phone", subj: "math", title: "手机自动同步任务", date: today(), done: false, createdAt: Date.now() }));
await phone.page.evaluate(() => DB.flush());
await tablet.page.waitForFunction(() => DB.rawAll("todos").some(x => x.id === "todo-auto-phone"), null, { timeout: 12000 });
assert.equal(await phone.page.evaluate(() => !!ui.sheet), false);
assert.equal(await tablet.page.evaluate(() => !!ui.sheet), false);

// 关闭自动同步后停止后台查找
await phone.page.evaluate(() => go("setup"));
await tablet.page.evaluate(() => go("setup"));
await phone.page.waitForSelector("#lanAuto");
await tablet.page.waitForSelector("#lanAuto");
await phone.page.click("#lanAuto");
await phone.page.waitForFunction(() => !LAN.active() && LAN.cfg().autoSync === false, null, { timeout: 6000 });
await tablet.page.click("#lanAuto");
await tablet.page.waitForFunction(() => !LAN.active() && LAN.cfg().autoSync === false, null, { timeout: 6000 });

assert.deepEqual(phone.errors, []);
assert.deepEqual(tablet.errors, []);

// ---------- 网页版（无原生桥接）：卡片只读提示、不可启动、配对信息不进备份/云同步 ----------
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(`${base}/index.html`);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(250);
  const web = await page.evaluate(() => {
    go("setup");
    const card = document.querySelector("#lanCard");
    const btn = document.querySelector('[data-act="lanScan"]');
    return {
      hasCard: !!card,
      text: card ? card.textContent : "",
      listText: document.querySelector("#lanList")?.textContent || "",
      disabled: btn ? btn.disabled : null,
      active: LAN.active(),
      autoDefault: LAN.cfg().autoSync,
      backupAllowed: backupAllowed("meta", { id: "lanCfg" }),
      syncable: isSyncableRecord("meta", { id: "lanCfg" })
    };
  });
  assert.equal(web.hasCard, true);
  assert.equal(web.disabled, true);
  assert.equal(web.active, false);
  assert.equal(web.autoDefault, true);
  assert.match(web.listText, /仅安装版/);
  assert.equal(web.backupAllowed, false);
  assert.equal(web.syncable, false);
  assert.deepEqual(errors, []);
  await ctx.close();
}

await browser.close();
server.close();
console.log("phase6 lan sync tests passed");
