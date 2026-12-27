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
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nQAAAABJRU5ErkJggg==";

async function openPage(viewport) {
  const context = await browser.newContext(viewport ? { viewport } : {});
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

// ---------- Tasks ----------
{
  const { context, page, errors } = await openPage();
  const initial = await page.evaluate(async () => {
    const d = today();
    const mk = (id, extra) => Object.assign({ id, subj: "math", date: d, done: false, pomos: 0, createdAt: 1, updatedAt: 1 }, extra);
    await DB.put("todos", mk("task-today", { title: "数学基础", estimateMin: 60, priority: 2 }));
    await DB.put("todos", mk("task-done", { title: "政治选择题", subj: "pol", estimateMin: 20, priority: 1, done: true }));
    await DB.put("todos", mk("task-tomorrow", { title: "英语阅读", subj: "eng", date: addDays(d, 1), estimateMin: 30 }));
    await DB.put("todos", mk("task-defer", { title: "可顺延任务", subj: "cs", date: d }));
    await DB.put("sessions", { id: "session-1", subj: "math", date: d, minutes: 35, todoId: "task-today", startedAt: 111, createdAt: 1, updatedAt: 1 });
    await DB.flush();
    return {
      spent: taskSpentMin("task-today"),
      todayOpen: todayTodos({ state: "open", subj: "all" }).map(x => x.id),
      todayDone: todayTodos({ state: "done" }).map(x => x.id),
      plannedToday: plannedMinutesByDay()[d],
      completion: taskCompletion(d, d),
      tomorrowInToday: todayTodos().some(x => x.id === "task-tomorrow"),
      tomorrowInWeek: planTodos(weekStart()).some(x => x.id === "task-tomorrow"),
      tomorrowSameWeek: weekStart(addDays(d, 1)) === weekStart(d),
      filterLabel: typeof ui.taskFilter
    };
  });
  assert.equal(initial.spent, 35);
  assert.deepEqual(initial.todayOpen, ["task-today", "task-defer"]);
  assert.ok(initial.todayDone.includes("task-done"));
  assert.equal(initial.plannedToday, 80);
  assert.deepEqual(initial.completion, { total: 3, done: 1, rate: 33 });
  assert.equal(initial.tomorrowInToday, false);
  assert.equal(initial.tomorrowInWeek, initial.tomorrowSameWeek);
  assert.equal(initial.filterLabel, "object");

  await page.evaluate(() => sheetTask({ ...DB.get("todos", "task-today") }));
  await page.fill("#wtTitle", "数学基础强化");
  await page.fill("#wtEstimate", "90");
  await page.selectOption("#wtPriority", "1");
  await page.click('[data-act="wtSave"]');
  await page.waitForTimeout(60);
  const edited = await page.evaluate(() => DB.get("todos", "task-today"));
  assert.equal(edited.title, "数学基础强化");
  assert.equal(edited.estimateMin, 90);
  assert.equal(edited.priority, 1);

  await page.evaluate(() => { ui.view = "today"; render(); });
  await page.click('[data-act="taskFilter"][data-k="state"][data-v="open"]');
  await page.waitForTimeout(40);
  const openCount = await page.locator(".todo-item").count();
  assert.ok(openCount >= 2);
  await page.click('[data-act="taskFilter"][data-k="state"][data-v="all"]');

  await page.evaluate(() => sheetTask({ ...DB.get("todos", "task-defer") }));
  await page.click('[data-act="todoDefer"]');
  await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => DB.get("todos", "task-defer").date), await page.evaluate(() => addDays(today(), 1)));

  await page.evaluate(() => { ui.view = "today"; render(); });
  await page.click('[data-act="todoDone"][data-id="task-today"]');
  await page.waitForTimeout(60);
  assert.equal(await page.evaluate(() => DB.get("todos", "task-today").done), true);

  await page.evaluate(async () => { await DB.put("todos", { id: "task-delete", title: "待删除", subj: "math", date: today(), done: false, createdAt: 5, updatedAt: 5 }); await DB.flush(); ui.view = "today"; render(); });
  await page.evaluate(() => sheetTask({ ...DB.get("todos", "task-delete") }));
  await page.click('[data-act="wtDel"]');
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(() => DB.get("todos", "task-delete")), null);
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Mistakes ----------
{
  const { context, page, errors } = await openPage();
  const before = await page.evaluate(async ({ PNG }) => {
    await DB.photoPut("mphoto", PNG);
    const now = Date.now();
    await DB.put("mistakes", { id: "mistake-1", subj: "math", kpId: "math:泰勒公式", title: "泰勒公式错题", note: "旧笔记", reason: "方法不会", imp: 1, redo: 2, mastered: false, stage: 0, nextReview: addDays(today(), 8), log: [], photoId: "mphoto", createdAt: now, updatedAt: now });
    await DB.put("mistakes", { id: "mistake-2", subj: "cs", kpId: "cs:Cache", title: "Cache 错题", note: "备注", reason: "概念不清", imp: 2, redo: 2, mastered: true, stage: 3, nextReview: addDays(today(), 8), log: [{ l: "二刷", d: addDays(today(), -1), ok: true }], createdAt: now, updatedAt: now });
    await DB.flush();
    return { mastery0: masteryOf(DB.get("mistakes", "mistake-1")), mastery2: masteryOf(DB.get("mistakes", "mistake-2")) };
  }, { PNG });
  assert.equal(before.mastery0, 0);
  assert.equal(before.mastery2, 2);

  const reviewed = await page.evaluate(() => {
    reviewStep("mistake", "mistake-1", true);
    const m = DB.get("mistakes", "mistake-1");
    return { mastery: masteryOf(m), count: reviewCountOf(m), last: lastReviewOf(m), next: m.nextReview };
  });
  assert.equal(reviewed.mastery, 1);
  assert.equal(reviewed.count, 1);
  assert.equal(reviewed.last, await page.evaluate(() => today()));

  await page.evaluate(async () => { await sheetMistakeView("mistake-1"); });
  await page.click('[data-act="editMistake"]');
  await page.waitForSelector("#dTitle");
  await page.fill("#dTitle", "泰勒公式错题-改");
  await page.fill("#dNote", "新笔记");
  await page.evaluate(({ PNG }) => { ui.draft.photo = PNG; ui.draft.photoDirty = true; }, { PNG });
  await page.click('[data-act="saveMistake"]');
  await page.waitForTimeout(80);
  const edited = await page.evaluate(async ({ PNG }) => {
    const m = DB.get("mistakes", "mistake-1");
    return { title: m.title, note: m.note, photoId: m.photoId, photo: await DB.photoGet(m.photoId), photoOk: await DB.photoGet(m.photoId) === PNG };
  }, { PNG });
  assert.equal(edited.title, "泰勒公式错题-改");
  assert.equal(edited.note, "新笔记");
  assert.notEqual(edited.photoId, "mphoto");
  assert.equal(edited.photoOk, true);

  const filtered = await page.evaluate(async () => {
    const k = kpById("math:泰勒公式");
    ui.mf.chapter = k.chapter; ui.mf.kp = "all"; ui.mf.mastery = "1"; const matching = vMistakes();
    ui.mf.chapter = "不存在的章节"; const none = vMistakes();
    ui.mf.chapter = "all"; ui.mf.kp = "math:泰勒公式"; ui.mf.mastery = "all"; const byKp = vMistakes();
    const m = DB.get("mistakes", "mistake-1"); m.nextReview = today(); await DB.put("mistakes", m); await DB.flush();
    const due = vMistakes();
    return { matching: matching.includes("泰勒公式错题-改"), none: none.includes("泰勒公式错题-改"), byKp: byKp.includes("泰勒公式错题-改"), due: due.includes("待复习错题") };
  });
  assert.equal(filtered.matching, true);
  assert.equal(filtered.none, false);
  assert.equal(filtered.byKp, true);
  assert.equal(filtered.due, true);

  const added = await page.evaluate(async () => {
    closeSheet(); ui.draft = { subj: "math", reason: "", title: "新错题", note: "<b>备注</b>" }; photoTarget = "mistake"; sheetMistake();
    await new Promise(r => setTimeout(r, 30));
    const buttons = document.querySelectorAll('[data-act="saveMistake"]');
    return buttons.length;
  });
  assert.ok(added >= 1);
  await page.click('[data-act="saveMistake"]');
  await page.waitForTimeout(60);
  const addedId = await page.evaluate(() => (DB.all("mistakes").find(x => x.title === "新错题") || {}).id);
  assert.ok(addedId);
  await page.evaluate(id => sheetMistakeView(id), addedId);
  await page.waitForSelector('[data-act="mDelAsk"]');
  await page.click('[data-act="mDelAsk"]');
  await page.click('[data-act="mDel"]');
  await page.waitForTimeout(50);
  assert.equal(await page.evaluate(id => DB.get("mistakes", id), addedId), null);
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Stats and conflict helper ----------
{
  const { context, page, errors } = await openPage();
  const stats = await page.evaluate(async () => {
    const d = today();
    const prev = addDays(d, -40); const prevMonth = prev.slice(0, 7);
    await DB.put("sessions", { id: "stat-a", subj: "math", date: d, minutes: 60, startedAt: 1, createdAt: 1, updatedAt: 1 });
    await DB.put("sessions", { id: "stat-b", subj: "eng", date: d, minutes: 30, startedAt: 2, createdAt: 2, updatedAt: 2 });
    await DB.put("sessions", { id: "stat-c", subj: "math", date: addDays(d, -1), minutes: 45, startedAt: 3, createdAt: 3, updatedAt: 3 });
    await DB.put("sessions", { id: "stat-d", subj: "pol", date: prev, minutes: 120, startedAt: 4, createdAt: 4, updatedAt: 4 });
    await DB.put("todos", { id: "plan-a", subj: "math", title: "计划任务 A", date: d, done: true, estimateMin: 60, createdAt: 1, updatedAt: 1 });
    await DB.put("todos", { id: "plan-b", subj: "math", title: "计划任务 B", date: d, done: false, estimateMin: 30, createdAt: 2, updatedAt: 2 });
    await DB.put("todos", { id: "plan-c", subj: "eng", title: "明天任务", date: addDays(d, 1), done: false, estimateMin: 45, createdAt: 3, updatedAt: 3 });
    await DB.flush();
    const md = minutesByDay();
    const beforeCount = DB.all("sessions").length;
    const startedAt = Date.now();
    saveSession({ subj: "math", startedAt, todoId: "plan-b" }, 25);
    saveSession({ subj: "math", startedAt, todoId: "plan-b" }, 25);
    return {
      today: md[d], yesterday: md[addDays(d, -1)],
      todayPlan: plannedMinutesByDay()[d],
      completion: taskCompletion(d, d),
      kpi: kpis(), trend: monthTrend(), tasks: taskStatsCard(),
      afterCount: DB.all("sessions").length, beforeCount,
      pomos: DB.get("todos", "plan-b").pomos,
      conflict: syncConflictOf({ id: "x", updatedAt: 10, title: "local" }, { id: "x", updatedAt: 20, title: "remote" }, 5),
      noConflict: syncConflictOf({ id: "x", updatedAt: 10 }, { id: "x", updatedAt: 20 }, 0),
      prevMonth
    };
  });
  assert.equal(stats.today, 90);
  assert.equal(stats.yesterday, 45);
  assert.equal(stats.todayPlan, 90);
  assert.deepEqual(stats.completion, { total: 2, done: 1, rate: 50 });
  assert.match(stats.kpi, /计划 1\.5 小时/);
  assert.match(stats.tasks, /50%/);
  assert.match(stats.trend, /实际/);
  assert.match(stats.trend, /计划/);
  assert.equal(stats.afterCount - stats.beforeCount, 1);
  assert.equal(stats.pomos, 1);
  assert.equal(stats.conflict.kept, "remote");
  assert.equal(stats.conflict.losing.title, "local");
  assert.equal(stats.noConflict, null);
  assert.ok(stats.trend.includes("月"));
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Mobile layout and offline feedback ----------
{
  const { context, page, errors } = await openPage();
  const syncUi = await page.evaluate(async () => {
    await DB.put("meta", { id: "syncCfg", user: "u", env: "e", key: "", auto: false });
    await DB.put("meta", { id: "syncState", error: "", lastAt: Date.now(), info: "收到 1 条", conflicts: [{ col: "todos", id: "conflict-1", at: Date.now(), kept: "remote", losing: { id: "conflict-1", title: "旧版本" } }] });
    await DB.flush();
    SYNC.setCred("pass", "");
    const success = SYNC.statusHTML();
    const conflictSheet = (() => { sheetSyncConflicts(); return document.querySelector("#sheet")?.textContent || ""; })();
    closeSheet();
    await DB.put("meta", { id: "syncState", error: "网络连不上", lastAt: Date.now(), conflicts: [] });
    await DB.flush();
    const failure = SYNC.statusHTML();
    const backupText = vSetup();
    return { success, failure, conflictSheet, backupText };
  });
  assert.match(syncUi.success, /同步成功/);
  assert.match(syncUi.success, /1 条冲突/);
  assert.match(syncUi.failure, /同步失败/);
  assert.match(syncUi.conflictSheet, /旧版本/);
  assert.match(syncUi.backupText, /只合并修改时间较新的记录/);
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Mobile layout and offline feedback ----------
{
  const { context, page, errors } = await openPage({ width: 360, height: 740 });
  const mobile = await page.evaluate(() => {
    const widths = [];
    for (const view of ["home", "today", "mistakes", "stats"]) { ui.view = view; render(); widths.push({ view, sw: document.documentElement.scrollWidth, iw: innerWidth }); }
    const btn = document.querySelector(".tabbar button");
    const input = document.querySelector("input, select, textarea");
    window.dispatchEvent(new Event("offline"));
    const offline = document.querySelector("#toast")?.textContent || "";
    window.dispatchEvent(new Event("online"));
    const online = document.querySelector("#toast")?.textContent || "";
    return { widths, tabHeight: btn ? btn.getBoundingClientRect().height : 0, inputFont: input ? getComputedStyle(input).fontSize : "", offline, online };
  });
  for (const row of mobile.widths) assert.ok(row.sw <= row.iw + 1, JSON.stringify(row));
  assert.ok(mobile.tabHeight >= 44, mobile.tabHeight);
  assert.match(mobile.offline, /网络已断开/);
  assert.match(mobile.online, /网络已恢复/);
  assert.equal(mobile.inputFont, "16px");
  assert.deepEqual(errors, []);
  await context.close();
}

// ---------- Large list render benchmark ----------
{
  const { context, page, errors } = await openPage();
  const perf = await page.evaluate(async () => {
    const d = today();
    for (let i = 0; i < 150; i++) DB.put("todos", { id: "perf-t" + i, title: "任务 " + i, subj: SK[i % 4], date: d, done: i % 3 === 0, estimateMin: 20, priority: i % 5 === 0 ? 1 : 0, createdAt: i, updatedAt: i });
    for (let i = 0; i < 100; i++) DB.put("mistakes", { id: "perf-m" + i, subj: SK[i % 4], title: "错题 " + i, note: "备注", imp: i % 3, redo: 2, mastered: i % 4 === 0, stage: 0, nextReview: addDays(d, i % 10), createdAt: i, updatedAt: i });
    await DB.flush();
    const t0 = performance.now(); ui.view = "today"; render(); const t1 = performance.now();
    ui.view = "mistakes"; render(); const t2 = performance.now();
    return { todayMs: t1 - t0, mistakesMs: t2 - t1, todoNodes: document.querySelectorAll(".mcard").length };
  });
  assert.ok(perf.todayMs < 5000, JSON.stringify(perf));
  assert.ok(perf.mistakesMs < 5000, JSON.stringify(perf));
  assert.equal(perf.todoNodes, 75);
  assert.deepEqual(errors, []);
  await context.close();
}

await browser.close();
server.close();
console.log("phase2 feature tests passed");
