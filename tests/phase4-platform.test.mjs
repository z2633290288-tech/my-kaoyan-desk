// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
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
const url = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await launchBrowser();

async function openPage() {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(350);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(500);
  return { context, page, errors };
}

// ---------- Automation and notification center ----------
{
  const { context, page, errors } = await openPage();
  const automation = await page.evaluate(async () => {
    const d = today();
    saveAutoCfg({ enabled: true, reminderTime: "00:00", autoReview: true, overdueReminder: true, dailyPlan: true, weekly: false, monthly: false });
    setStatus("math:泰勒公式", 1); const p = prog("math:泰勒公式"); p.nextReview = d; DB.put("progress", p);
    await DB.put("mistakes", { id: "p4-auto-mistake", subj: "math", kpId: "math:泰勒公式", title: "P4 自动复习错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], createdAt: 1, updatedAt: 1 });
    await DB.put("todos", { id: "p4-late", subj: "math", title: "逾期任务", date: addDays(d, -5), done: false, createdAt: 1, updatedAt: 1 });
    await DB.put("todos", { id: "p4-today", subj: "math", title: "今日任务", date: d, done: false, createdAt: 2, updatedAt: 2 });
    await DB.put("sessions", { id: "p4-session", subj: "math", date: d, minutes: 60, startedAt: 1, createdAt: 1, updatedAt: 1 });
    await DB.flush();
    const first = autoRun(); const autoTasks = DB.all("todos").filter(x => x.autoKind === "review"); const second = autoRun(); const autoTasks2 = DB.all("todos").filter(x => x.autoKind === "review");
    const notices = notifItems();
    return { first, second, count: autoTasks.length, count2: autoTasks2.length, autoTitles: autoTasks.map(x => x.title), noticeTypes: [...new Set(notices.map(n => n.type))], noticeTitles: notices.map(n => n.title), cfg: autoCfg() };
  });
  assert.ok(automation.first.created >= 1);
  assert.equal(automation.second.created, 0);
  assert.equal(automation.count, automation.count2);
  assert.ok(automation.autoTitles.every(t => t.startsWith("复习：")));
  for (const type of ["review", "overdue", "today", "backup"]) assert.ok(automation.noticeTypes.includes(type), type);
  assert.equal(automation.cfg.enabled, true);

  await page.evaluate(() => { ui.view = "notices"; render(); });
  await page.click('[data-act="notifReadAll"]');
  assert.equal(await page.evaluate(() => notifItems().every(n => n.read)), true);
  const backupReminder = await page.evaluate(() => {
    saveNotifItems([]); DB.put("meta", { id: "backupState", lastExportAt: Date.now() - 8 * 864e5 }); autoCheckReminders();
    return notifItems().map(n => n.type);
  });
  assert.ok(backupReminder.includes("backup"));
  const off = await page.evaluate(() => { saveAutoCfg({ enabled: false }); return { run: autoRun(), enabled: autoCfg().enabled }; });
  assert.deepEqual(off.run, { created: 0, notices: 0 });
  assert.equal(off.enabled, false);
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Reports, device info, backup state ----------
{
  const { context, page, errors } = await openPage();
  const backupGuard = await page.evaluate(async () => {
    const original = DB.photoAll;
    DB.photoAll = async () => { throw new Error("photo read failure"); };
    const before = DB.get("meta", "backupState")?.lastExportAt || 0;
    await doExport();
    const failedToast = document.querySelector("#toast")?.textContent || "";
    DB.photoAll = async () => [{ id: "bad-photo", data: "data:text/html;base64,PHNjcmlwdD4=" }];
    await doExport();
    const invalidToast = document.querySelector("#toast")?.textContent || "";
    DB.photoAll = original;
    const after = DB.get("meta", "backupState")?.lastExportAt || 0;
    const filter = Object.fromEntries(LOCAL_ONLY_META.map(id => [id, backupAllowed("meta", { id })]));
    return { failedToast, invalidToast, before, after, filter, settingsAllowed: backupAllowed("meta", { id: "settings" }) };
  });
  assert.match(backupGuard.failedToast, /读取本机照片失败/);
  assert.match(backupGuard.invalidToast, /照片数据损坏/);
  assert.equal(backupGuard.after, backupGuard.before);
  assert.ok(Object.values(backupGuard.filter).every(v => v === false));
  assert.equal(backupGuard.settingsAllowed, true);

  const syncGuard = await page.evaluate(async () => {
    const original = DB.flush; DB.flush = async () => { throw new Error("flush failed"); };
    let err = "";
    try {
      await applyRemoteDocsToLocal({ docs: { todos: [{ id: "remote-flush", subj: "math", title: "远程任务", date: today(), done: false, createdAt: 1, updatedAt: 2 }] } }, { lastPush: 0, conflicts: [] });
    } catch (e) { err = String(e.message || e); }
    DB.flush = original;
    return { err };
  });
  assert.match(syncGuard.err, /flush failed/);

  const photoSyncGuard = await page.evaluate(async () => {
    const original = DB.photoGet;
    DB.photoGet = async () => { throw new Error("photo read failure"); };
    let readError = "";
    try { await readPhotoForSync("photo-x"); } catch (e) { readError = String(e.message || e); }
    DB.photoGet = async () => null;
    const missing = await readPhotoForSync("missing-photo");
    DB.photoGet = async () => "data:text/html;base64,PHNjcmlwdD4=";
    let invalidError = "";
    try { await readPhotoForSync("bad-photo"); } catch (e) { invalidError = String(e.message || e); }
    DB.photoGet = original;
    return { readError, missing, invalidError };
  });
  assert.match(photoSyncGuard.readError, /photo read failure/);
  assert.equal(photoSyncGuard.missing, null);
  assert.match(photoSyncGuard.invalidError, /照片数据损坏/);

  const stateWriteGuard = await page.evaluate(async () => {
    await DB.put("meta", { id: "syncCfg", user: "u", env: "e", key: "", auto: false });
    SYNC.setCred("p", "");
    window.cloudbase = {
      init: () => ({
        auth: () => ({
          getLoginState: async () => ({ user: { uid: "u1", username: "u" } }),
          signInWithPassword: async () => ({ error: null }),
          currentUser: { uid: "u1" }
        }),
        database: () => ({
          collection: () => ({ doc: () => ({ get: async () => ({ data: null }), set: async () => ({}) }) })
        })
      })
    };
    const originalPut = DB.put; let stateWrites = 0;
    DB.put = function (col, obj) {
      if (col === "meta" && obj.id === "syncState") { stateWrites++; return Promise.reject(new Error("state write failed")); }
      return originalPut.apply(this, arguments);
    };
    const ok = await SYNC.run({ manual: true });
    DB.put = originalPut; delete window.cloudbase; SYNC.clearCred();
    return { ok, stateWrites };
  });
  assert.equal(stateWriteGuard.ok, false);
  assert.ok(stateWriteGuard.stateWrites >= 1);
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Reports, device info, backup state ----------
{
  const { context, page, errors } = await openPage();
  const reportData = await page.evaluate(async () => {
    const d = today();
    await DB.put("sessions", { id: "p4-report-s", subj: "math", date: d, minutes: 60, startedAt: 1, createdAt: 1, updatedAt: 1 });
    await DB.put("todos", { id: "p4-report-t", subj: "math", title: "报告任务", date: d, done: true, estimateMin: 30, createdAt: 1, updatedAt: 1 });
    await DB.put("mistakes", { id: "p4-report-m", subj: "math", kpId: "math:泰勒公式", title: "报告错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [{ l: "二刷", d, ok: true }], createdAt: 1, updatedAt: 1 });
    await DB.flush();
    const dReport = dayReportBody(dayReportData(d)); const mReport = monthReportBody(monthReportData(d.slice(0, 7))); const sReport = stageReportBody(stageReportData());
    return { dReport, mReport, sReport };
  });
  assert.match(reportData.dReport, /学习日报/);
  assert.match(reportData.dReport, /报告任务/);
  assert.match(reportData.mReport, /学习月报/);
  assert.match(reportData.sReport, /阶段学习总结/);

  await page.evaluate(() => { ui.reportPeriod = "day"; ui.repDay = today(); ui.view = "report"; render(); });
  const dayText = await page.evaluate(() => document.querySelector("#repDoc")?.textContent || "");
  assert.match(dayText, /学习日报/);
  assert.match(dayText, /报告任务/);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="periodHtml"]')]);
  assert.match(download.suggestedFilename(), /学习日报-/);
  const [pdfDownload] = await Promise.all([page.waitForEvent("download", { timeout: 45000 }), page.click('[data-act="periodPdf"]')]);
  assert.match(pdfDownload.suggestedFilename(), /学习日报-.*\.pdf/);
  await page.evaluate(() => { ui.reportPeriod = "month"; ui.repMonth = today().slice(0, 7); render(); });
  assert.match(await page.evaluate(() => document.querySelector("#repDoc")?.textContent || ""), /学习月报/);
  await page.evaluate(() => { ui.reportPeriod = "stage"; render(); });
  assert.match(await page.evaluate(() => document.querySelector("#repDoc")?.textContent || ""), /阶段学习总结/);
  await page.evaluate(() => { ui.reportPeriod = "week"; ui.repWeek = weekStart(); render(); });
  assert.match(await page.evaluate(() => document.querySelector("#repDoc")?.textContent || ""), /学习周报/);

  const device = await page.evaluate(() => {
    const a = currentDevice(), b = currentDevice(); DB.put("meta", { id: "syncState", devices: [{ id: "other", name: "另一台手机", lastSync: Date.now() }] });
    return { same: a.id === b.id, name: a.name, html: syncCardHTML() };
  });
  assert.equal(device.same, true);
  assert.ok(device.name.length > 0);
  assert.match(device.html, /最近同步设备/);
  assert.match(device.html, /另一台手机/);

  const qrcode = await page.evaluate(() => ({ cfg: autoCfg(), ai: AI.enabled(), theme: S().homeView }));
  assert.equal(qrcode.ai, false);
  assert.equal(qrcode.theme, "home");
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- PWA metadata and privacy boundary ----------
{
  const { context, page, errors } = await openPage();
  const switched = await page.evaluate(async () => {
    const before = { mode: S().mode, cs: SUBJ.cs.name };
    ui.view = "setup"; render();
    document.querySelector("#setMode").value = "zsb";
    document.querySelector('[data-act="saveSettings"]').click();
    await new Promise(r => setTimeout(r, 150));
    await DB.flush();
    return {
      before,
      mode: S().mode, appMode: APP_MODE, title: document.title,
      subj: { math: SUBJ.math.name, eng: SUBJ.eng.name, pol: SUBJ.pol.name, cs: SUBJ.cs.name, full: SUBJ.cs.full },
      hasDiode: KB.cs.some(c => c.kps.some(k => k.name === "二极管")),
      mathHasDerivative: KB.math.some(c => c.name === "第二章 导数与微分"),
      mathHasLinearAlgebra: KB.math.some(c => c.name === "线性代数"),
      hasMaterial: MATERIALS.some(m => m[0] === "cs" && m[2].includes("电子技术")),
      examDate: S().examDate, major: S().major,
      brand: document.querySelector("#topnav")?.textContent || ""
    };
  });
  assert.equal(switched.before.mode, "kaoyan");
  assert.equal(switched.before.cs, "408");
  assert.equal(switched.mode, "zsb");
  assert.equal(switched.appMode, "zsb");
  assert.match(switched.title, /专升本工作台/);
  assert.equal(switched.subj.math, "高等数学");
  assert.equal(switched.subj.eng, "英语");
  assert.equal(switched.subj.pol, "政治理论");
  assert.equal(switched.subj.cs, "电子技术基础");
  assert.equal(switched.subj.full, 200);
  assert.equal(switched.hasDiode, true);
  assert.equal(switched.mathHasDerivative, true);
  assert.equal(switched.mathHasLinearAlgebra, false);
  assert.equal(switched.hasMaterial, true);
  assert.equal(switched.examDate, "");
  assert.match(switched.major, /电子信息工程/);
  assert.match(switched.brand, /专升本工作台/);

  await page.reload();
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(350);
  const persisted = await page.evaluate(() => ({ appMode: APP_MODE, cs: SUBJ.cs.name, title: document.title }));
  assert.equal(persisted.appMode, "zsb");
  assert.equal(persisted.cs, "电子技术基础");
  assert.match(persisted.title, /专升本工作台/);
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- PWA metadata and privacy boundary ----------
{
  const { context, page, errors } = await openPage();
  const stress = await page.evaluate(() => {
    const views = ["home", "today", "report", "stats", "mistakes", "materials", "notices"];
    const before = document.querySelectorAll("*").length;
    for (let i = 0; i < 100; i++) { ui.view = views[i % views.length]; render(); }
    return { before, after: document.querySelectorAll("*").length };
  });
  assert.ok(stress.after < stress.before * 2 + 100, JSON.stringify(stress));
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- PWA metadata and privacy boundary ----------
{
  const manifest = JSON.parse(await readFile(join(root, "manifest.json"), "utf8"));
  assert.equal(manifest.display, "standalone");
  const sw = await readFile(join(root, "sw.js"), "utf8");
  assert.match(sw, /study-desk:/);
  const { context, page, errors } = await openPage();
  const privacy = await page.evaluate(async () => {
    const s = vSetup(); const sync = syncCardHTML();
    const ai = await AI.suggest("note", { text: "secret" });
    return { setup: s, sync, ai, keyStored: DB.get("meta", "aiCfg"), aiCfgLocalOnly: isSyncableRecord("meta", { id: "aiCfg" }) };
  });
  assert.match(privacy.setup, /AI 辅助/);
  assert.match(privacy.setup, /不上传学习记录/);
  assert.match(privacy.sync, /同步只上传学习记录和照片/);
  assert.equal(privacy.ai.fallback, "local-analysis");
  assert.equal(privacy.keyStored, null);
  assert.equal(privacy.aiCfgLocalOnly, false, "meta/aiCfg 应在 LOCAL_ONLY_META 中：不随云同步上传");
  assert.deepEqual(errors, []);
  await context.close();
}

await browser.close();
server.close();
console.log("phase4 platform tests passed");
