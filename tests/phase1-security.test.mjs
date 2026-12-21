// Requires: npm install --no-save playwright && npx playwright install chromium
import { chromium } from "playwright";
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
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolveListen => server.listen(0, "127.0.0.1", resolveListen));
const base = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
const page = await context.newPage();
const pageErrors = [];
page.on("pageerror", e => pageErrors.push(String(e)));
await page.goto(base);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(400);

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";
const payload = '<img src=x onerror="window.__xss++">';

const photoChecks = await page.evaluate(({ PNG }) => ({
  png: isSafePhotoData(PNG),
  svg: isSafePhotoData("data:image/svg+xml;base64,PHN2Zz4="),
  html: isSafePhotoData("data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="),
  fakeJpeg: isSafePhotoData("data:image/jpeg;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="),
  tooLong: isSafePhotoData("data:image/png;base64," + "A".repeat(12 * 1024 * 1024)),
  badId: isSafeRecordId('bad"id'),
  protoKey: isSafeImportRecord("todos", { id: "x", __proto__: { polluted: true } })
}), { PNG });
assert.equal(photoChecks.png, true);
for (const key of ["svg", "html", "fakeJpeg", "tooLong", "badId", "protoKey"]) assert.equal(photoChecks[key], false, key);

const rejected = await page.evaluate(async () => {
  const now = Date.now();
  const cases = [
    "{broken json",
    JSON.stringify({ app: "kaoyan-desk", docs: { todos: [{ id: 'bad"id', subj: "math", title: "x" }] } }),
    JSON.stringify({ app: "kaoyan-desk", docs: { todos: [{ id: "x", subj: "math", title: "x", note: "a".repeat(1024 * 1024 + 1) }] } }),
    JSON.stringify({ app: "kaoyan-desk", docs: { mistakes: [{ id: "x", subj: "math", title: "x" }] }, photos: [{ id: "p", data: "data:image/svg+xml;base64,PHN2Zz4=" }] })
  ];
  const before = DB.raw("todos").length;
  for (const text of cases) await doImport(text);
  return { before, after: DB.raw("todos").length, toast: document.querySelector("#toast")?.textContent || "" };
});
assert.equal(rejected.before, rejected.after);
assert.match(rejected.toast, /未通过检查|格式不对|太大/);

const oversizedFile = await page.evaluate(() => {
  const input = document.querySelector("#importFile");
  const original = input.files;
  Object.defineProperty(input, "files", { configurable: true, value: [{ size: MAX_IMPORT_CHARS + 1 }] });
  input.dispatchEvent(new Event("change"));
  Object.defineProperty(input, "files", { configurable: true, value: original });
  return document.querySelector("#toast")?.textContent || "";
});
assert.match(oversizedFile, /备份文件太大/);

const badCollection = await page.evaluate(() => {
  let message = "";
  try { DB.put("unknownCollection", { id: "x" }); } catch (e) { message = String(e.message || e); }
  return message;
});
assert.match(badCollection, /无效集合/);

const imported = await page.evaluate(async ({ PNG, payload }) => {
  window.__xss = 0;
  const d = today();
  const backup = {
    app: "kaoyan-desk",
    docs: {
      meta: [
        { id: "settings", examDate: d, startDate: d, targets: { math: 120, eng: 70, pol: 70, cs: 120 }, theme: "shore", school: payload, major: payload, dailyGoalMin: 480, createdAt: 1, updatedAt: 1 },
        { id: "wk-" + weekStart(), summary: payload, next: payload, createdAt: 1, updatedAt: 1 }
      ],
      progress: [{ id: "math:泰勒公式", status: 1, note: payload, nextReview: d, stage: 0, learnedAt: d, createdAt: 1, updatedAt: 1 }],
      customKp: [{ id: "xkp", subj: "math", chapter: payload, name: payload, part: payload, hf: false, createdAt: 1, updatedAt: 1 }],
      mistakes: [{ id: "xm", subj: "math", title: payload, note: payload, reason: payload, photoId: "ptest", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [{ l: "<svg/onload=__xss++>", d, ok: true }], createdAt: 1, updatedAt: 1 }],
      exams: [{ id: "xe", subj: "math", year: payload, score: 100, minutes: 120, date: d, type: payload, note: payload, createdAt: 1, updatedAt: 1 }],
      sessions: [{ id: "xs", subj: "math", date: d, minutes: 30, from: payload, note: payload, createdAt: 1, updatedAt: 1 }],
      materials: [{ id: "xmat", subj: "math", phase: payload, name: payload, status: 1, createdAt: 1, updatedAt: 1 }],
      schools: [{ id: "xsch", year: payload, name: payload, line: 300, apply: payload, admit: payload, createdAt: 1, updatedAt: 1 }],
      todos: [{ id: "xt", subj: "math", title: payload, date: d, done: false, pomos: 0, plan: payload, createdAt: 1, updatedAt: 1 }],
      mentor: [{ id: "xmentor", rid: "r1", advice: payload, plan: payload, at: new Date().toISOString(), read: false, createdAt: 1, updatedAt: 1 }]
    },
    photos: [{ id: "ptest", data: PNG }]
  };
  await doImport(JSON.stringify(backup));
  await DB.flush();
  return { toast: document.querySelector("#toast")?.textContent || "", xss: window.__xss };
}, { PNG, payload });
assert.match(imported.toast, /已导入 \d+ 条记录/);
assert.equal(imported.xss, 0);

const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.evaluate(() => doExport())
]);
const exportedBackup = JSON.parse(await readFile(await download.path(), "utf8"));
assert.equal(exportedBackup.app, "kaoyan-desk");
assert.ok(exportedBackup.docs.todos.some(item => item.id === "xt"));
assert.ok(Array.isArray(exportedBackup.photos));
assert.equal(exportedBackup.docs.meta.some(item => item.id === "syncCfg"), false);

const xss = await page.evaluate(async () => {
  const views = ["home", "focus", "today", "progress", "report", "summary", "stats", "kb", "mistakes", "plan", "exams", "materials", "graph", "school", "setup", "more"];
  for (const view of views) { ui.view = view; try { render(); } catch (e) { window.__viewError = (window.__viewError || "") + view + ":" + e.message + ";"; } }
  await sheetMistakeView("xm");
  await new Promise(r => setTimeout(r, 50));
  const noteVisible = (document.querySelector("#sheet")?.textContent || "").includes('<img src=x onerror="window.__xss++">');
  const photoOk = !!document.querySelector("#mPhoto img");
  const sheets = [() => sheetKp("math:泰勒公式"), () => sheetTask(DB.get("todos", "xt"), false), () => sheetExam(), () => sheetSimple("测试", [{ id: "x", label: '<img src=x onerror="window.__xss++">', ph: '<img src=x onerror="window.__xss++">' }], "close"), () => sheetImport()];
  for (const open of sheets) { try { open(); } catch (e) { window.__sheetError = (window.__sheetError || "") + e.message + ";"; } }
  await new Promise(r => setTimeout(r, 100));
  return { xss: window.__xss, onerrorNodes: document.querySelectorAll("[onerror]").length, viewError: window.__viewError || "", sheetError: window.__sheetError || "", noteVisible, photoOk };
});
assert.equal(xss.xss, 0);
assert.equal(xss.onerrorNodes, 0);
assert.equal(xss.viewError, "");
assert.equal(xss.sheetError, "");
assert.equal(xss.noteVisible, true);
assert.equal(xss.photoOk, true);

const missingPhoto = await page.evaluate(async () => {
  await DB.put("mistakes", { id: "missing-photo", subj: "math", title: "x", photoId: "no-such-photo", createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  await sheetMistakeView("missing-photo");
  await new Promise(r => setTimeout(r, 50));
  return document.querySelector("#mPhoto")?.textContent || "";
});
assert.equal(missingPhoto.trim(), "图片不可用");

const failedImport = await page.evaluate(async () => {
  const original = DB.importAll;
  DB.importAll = async () => { throw new Error("disk full"); };
  const backup = { app: "kaoyan-desk", docs: { todos: [{ id: "never-written", subj: "math", title: "x", date: today(), done: false, createdAt: 2, updatedAt: 2 }] }, photos: [] };
  await doImport(JSON.stringify(backup));
  DB.importAll = original;
  return { wrote: !!DB.get("todos", "never-written"), toast: document.querySelector("#toast")?.textContent || "" };
});
assert.equal(failedImport.wrote, false);
assert.match(failedImport.toast, /导入失败/);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(400);
const persisted = await page.evaluate(async ({ PNG }) => ({
  mistake: !!DB.get("mistakes", "xm"),
  todo: !!DB.get("todos", "xt"),
  photo: (await DB.photoGet("ptest")) === PNG
}), { PNG });
assert.equal(persisted.mistake, true);
assert.equal(persisted.todo, true);
assert.equal(persisted.photo, true);
assert.deepEqual(pageErrors, []);

await browser.close();
server.close();
console.log("phase1 security tests passed");
