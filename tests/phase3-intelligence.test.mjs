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
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}/index.html`;
const browser = await chromium.launch({ headless: true });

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

// ---------- Knowledge point review and goals ----------
{
  const { context, page, errors } = await openPage();
  const kpBefore = await page.evaluate(async () => {
    const id = "math:泰勒公式"; const d = today();
    setStatus(id, 1); await DB.flush();
    await DB.put("mistakes", { id: "p3-m1", subj: "math", kpId: id, title: "P3错题一", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], createdAt: 1, updatedAt: 1 });
    await DB.put("mistakes", { id: "p3-m2", subj: "math", kpId: id, title: "P3错题二", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: d, log: [], createdAt: 2, updatedAt: 2 });
    await DB.flush();
    reviewStep("kp", id, true);
    const p = prog(id);
    return { status: p.status, logs: (p.log || []).length, next: p.nextReview, due: dueItems().some(x => x.type === "kp" && x.id === id) };
  });
  assert.equal(kpBefore.status, 1);
  assert.equal(kpBefore.logs, 1);
  assert.ok(kpBefore.next);

  const kpSheet = await page.evaluate(() => { sheetKp("math:泰勒公式"); return document.querySelector("#sheet")?.textContent || ""; });
  assert.match(kpSheet, /关联错题 2 道/);
  assert.match(kpSheet, /历史复习记录（1）/);
  assert.match(kpSheet, /掌握状态/);

  const adjustedDate = await page.evaluate(() => addDays(today(), 5));
  await page.fill("#kpReviewDate", adjustedDate);
  await page.click('[data-act="kpSetReview"]');
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => prog("math:泰勒公式").nextReview), adjustedDate);
  await page.evaluate(() => closeSheet());

  await page.evaluate(() => { ui.view = "school"; render(); });
  await page.fill("#goalTitle", "两周内过完高数基础");
  await page.fill("#goalDate", await page.evaluate(() => addDays(today(), 14)));
  await page.click('[data-act="goalAdd"]');
  await page.waitForTimeout(50);
  const goal = await page.evaluate(() => {
    const items = goalItems(); return { count: items.length, id: items[0]?.id, done: items[0]?.done, summary: goalSummary(), target: targetCard() };
  });
  assert.equal(goal.count, 1);
  assert.equal(goal.done, false);
  assert.deepEqual(goal.summary, { total: 1, done: 0, rate: 0 });
  assert.match(goal.target, /距初试/);
  assert.match(goal.target, /阶段目标 0 \/ 1/);
  await page.click(`[data-act="goalDone"][data-id="${goal.id}"]`);
  await page.waitForTimeout(40);
  assert.deepEqual(await page.evaluate(() => goalSummary()), { total: 1, done: 1, rate: 100 });
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Analysis, notes, calendar, home customization, migration, AI fallback ----------
{
  const { context, page, errors } = await openPage();
  const analysis = await page.evaluate(async () => {
    const d = today();
    await DB.put("todos", { id: "p3-overdue", subj: "math", title: "很久以前的任务", date: addDays(d, -5), done: false, estimateMin: 30, createdAt: 1, updatedAt: 1 });
    await DB.put("mistakes", { id: "p3-analysis-m", subj: "math", kpId: "math:泰勒公式", title: "分析错题", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: addDays(d, -2), lastReview: addDays(d, -20), log: [], createdAt: 1, updatedAt: 1 });
    await DB.flush();
    const a = analysisData();
    return { long: a.longTasks.map(x => x.id), kp: a.kpErrors.map(x => [x.k.id, x.n]), stale: a.stale.map(x => x.id), suggestions: a.suggestions.map(x => ({ title: x.title, evidence: x.evidence })), html: analysisHTML() };
  });
  assert.ok(analysis.long.includes("p3-overdue"));
  assert.ok(analysis.kp.some(([id, n]) => id === "math:泰勒公式" && n >= 1));
  assert.ok(analysis.stale.includes("p3-analysis-m"));
  assert.ok(analysis.suggestions.every(x => Array.isArray(x.evidence) && x.evidence.length > 0));
  assert.match(analysis.html, /查看依据/);
  assert.match(analysis.html, /先清理逾期任务/);

  await page.evaluate(() => { ui.view = "materials"; ui.matTab = "notes"; sheetNote(null); });
  await page.fill("#ntTitle", "线代笔记");
  await page.fill("#ntBody", "矩阵相似对角化与特征值");
  await page.selectOption("#ntSubj", "math");
  await page.selectOption("#ntMistake", "p3-analysis-m");
  await page.click('[data-act="saveNote"]');
  await page.waitForTimeout(60);
  const note = await page.evaluate(() => { const n = noteItems()[0]; return { id: n?.id, title: n?.title, body: n?.body, mistake: n?.mistakeId, panel: notesPanel(), links: noteLinks(n), raw: DB.get("meta", "notes") }; });
  assert.equal(note.title, "线代笔记");
  assert.equal(note.mistake, "p3-analysis-m");
  assert.match(note.panel, /线代笔记/);
  assert.match(note.links, /错题：分析错题/);
  assert.ok(note.raw && Array.isArray(note.raw.items));

  await page.evaluate(id => { sheetNote({ ...noteItems().find(x => x.id === id) }); }, note.id);
  await page.fill("#ntTitle", "线代笔记-改");
  await page.click('[data-act="saveNote"]');
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => noteItems()[0].title), "线代笔记-改");
  await page.evaluate(() => { ui.matTab = "notes"; ui.noteQuery = "相似对角化"; render(); });
  assert.match(await page.evaluate(() => document.querySelector("#main")?.textContent || ""), /线代笔记-改/);

  const calendar = await page.evaluate(async () => {
    const d = today();
    await DB.put("todos", { id: "p3-cal-task", subj: "math", title: "日历任务", date: d, done: false, estimateMin: 25, createdAt: 1, updatedAt: 1 });
    await DB.flush();
    const cal = calendar(true);
    sheetDay(d);
    return { cal, day: document.querySelector("#sheet")?.textContent || "" };
  });
  assert.match(calendar.cal, /data-act="calDay"/);
  assert.match(calendar.cal, /任务 0\/1/);
  assert.match(calendar.day, /日历任务/);
  assert.match(calendar.day, /学习时长/);
  assert.match(calendar.day, /复习安排/);
  await page.evaluate(() => closeSheet());

  const home = await page.evaluate(() => {
    const before = homeCustomHTML();
    const cfg = homeCfg(); cfg.hidden.add("goal"); saveHomeCfg(cfg);
    const after = homeCustomHTML();
    return { before, after, setup: homeCfgCard() };
  });
  assert.match(home.before, /今日重点任务/);
  assert.match(home.before, /今日待复习/);
  assert.match(home.before, /目标进度/);
  assert.equal(home.after.includes("目标进度"), false);
  assert.match(home.setup, /首页模块/);
  assert.match(home.setup, /上移/);
  await page.evaluate(() => { const cfg = homeCfg(); cfg.hidden.delete("goal"); saveHomeCfg(cfg); });

  const theme = await page.evaluate(() => {
    saveS({ dark: true }); applyTheme(); const on = document.documentElement.classList.contains("dark"); saveS({ dark: false }); applyTheme(); return { on, off: document.documentElement.classList.contains("dark") };
  });
  assert.equal(theme.on, true);
  assert.equal(theme.off, false);

  const migration = await page.evaluate(async () => {
    await DB.put("meta", { id: "schema", version: 1 });
    await DB.put("meta", { id: "settings", examDate: today(), startDate: today(), targets: { math: 120, eng: 70, pol: 70, cs: 120 }, theme: "shore", school: "", major: "", dailyGoalMin: 480, createdAt: 1, updatedAt: 1 });
    await DB.flush();
    const migrated = migrateData();
    const s = S();
    return { migrated, version: DB.get("meta", "schema")?.version, favSubj: s.favSubj, dark: s.dark };
  });
  assert.equal(migration.migrated, true);
  assert.equal(migration.version, 4);
  assert.equal(migration.favSubj, "math");
  assert.equal(migration.dark, false);

  const ai = await page.evaluate(async () => {
    const before = AI.enabled(); const r = await AI.suggest("mistake-analysis", { id: "p3-analysis-m" });
    AI.setKey("session-only-key");
    return { before, result: r, keyInMemory: AI.hasKey(), stored: DB.get("meta", "aiCfg") };
  });
  assert.equal(ai.before, false);
  assert.equal(ai.result.ok, false);
  assert.equal(ai.result.fallback, "local-analysis");
  assert.equal(ai.keyInMemory, true);
  assert.equal(ai.stored, null);
  assert.deepEqual(errors, []);
  await context.close();
}

await browser.close();
server.close();
console.log("phase3 intelligence tests passed");
