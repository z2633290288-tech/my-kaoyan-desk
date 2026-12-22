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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

const seeded = await page.evaluate(async () => {
  const q = { id: "smart-q", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "智能复习错题", options: ["0", "1"], answer: "B", analysis: "解析", source: "自编题", nextReview: today(), reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 };
  DB.put("questions", q);
  DB.put("qWrong", { id: "smart-q", questionId: "smart-q", subj: "math", chapter: "函数、极限与连续", wrongCount: 3, firstWrongAt: Date.now(), lastWrongAt: Date.now(), note: "", mastered: false, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("cards", { id: "smart-c", subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "连续性", front: "智能复习卡片", back: "卡片答案", nextReview: today(), reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("todos", { id: "normal-task", title: "普通任务", subj: "math", date: today(), done: false, pomos: 0, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  const created = generateSmartReviewTasks(today());
  const duplicate = generateSmartReviewTasks(today());
  const tasks = DB.all("todos").filter(x => x.autoKind === "smart-review");
  return { created, duplicate, count: tasks.length, tasks: tasks.map(x => ({ type: x.reviewType, pid: x.planId, title: x.title, note: x.note, priority: x.priority, source: x.sourceKey })) };
});
assert.equal(seeded.created, 2);
assert.equal(seeded.duplicate, 0);
assert.equal(seeded.count, 2);
assert.ok(seeded.tasks.some(t => t.type === "question" && t.priority === 2));
assert.ok(seeded.tasks.some(t => t.type === "card" && t.priority === 1));
assert.ok(seeded.tasks.every(t => t.source && t.note));

const deferred = await page.evaluate(async () => {
  const task = DB.all("todos").find(x => x.autoKind === "smart-review" && x.reviewType === "card");
  task.date = addDays(today(), 1); DB.put("todos", task); await DB.flush();
  const created = generateSmartReviewTasks(today());
  task.date = today(); DB.put("todos", task); await DB.flush();
  return { created, count: DB.all("todos").filter(x => x.autoKind === "smart-review").length };
});
assert.equal(deferred.created, 0);
assert.equal(deferred.count, 2);

const ids = await page.evaluate(() => ({
  q: DB.all("todos").find(x => x.autoKind === "smart-review" && x.reviewType === "question").id,
  c: DB.all("todos").find(x => x.autoKind === "smart-review" && x.reviewType === "card").id,
  normal: DB.all("todos").find(x => x.id === "normal-task").id
}));
await page.evaluate(() => { ui.view = "today"; render(); });
await page.locator(`[data-act="todoDone"][data-id="${ids.normal}"]`).click();
const normalCheck = await page.evaluate(() => ({ q: questionById("smart-q").reviewStage, card: cardById("smart-c").reviewStage }));
assert.equal(normalCheck.q, 0);
assert.equal(normalCheck.card, 0);

await page.locator(`[data-act="todoDone"][data-id="${ids.q}"]`).click();
await page.waitForTimeout(120);
assert.match(await page.locator(".sheet").textContent(), /完全不会/);
assert.match(await page.locator(".sheet").textContent(), /已经掌握/);
assert.equal(await page.evaluate((id) => DB.get("todos", id).done, ids.q), false);
await page.locator(`[data-act="smartReviewRate"][data-id="${ids.q}"][data-v="1"]`).click();
await page.waitForTimeout(120);
const qDone = await page.evaluate((taskId) => {
  const t = DB.get("todos", taskId), q = questionById("smart-q"), w = DB.get("qWrong", "smart-q");
  return { done: t.done, completedAt: t.completedAt || 0, synced: !!t.reviewSynced, stage: q.reviewStage, days: daysBetween(today(), q.nextReview), mastered: w.mastered };
}, ids.q);
assert.equal(qDone.done, true);
assert.ok(qDone.completedAt > 0);
assert.equal(qDone.synced, true);
assert.equal(qDone.stage, 1);
assert.equal(qDone.days, 3);
assert.equal(qDone.mastered, false);

await page.locator(`[data-act="todoDone"][data-id="${ids.c}"]`).click();
await page.waitForTimeout(120);
assert.match(await page.locator(".sheet").textContent(), /基本掌握/);
await page.locator(`[data-act="smartReviewRate"][data-id="${ids.c}"][data-v="2"]`).click();
await page.waitForTimeout(120);
const cDone = await page.evaluate((taskId) => {
  const t = DB.get("todos", taskId), c = cardById("smart-c");
  return { done: t.done, completedAt: t.completedAt || 0, synced: !!t.reviewSynced, stage: c.reviewStage, days: daysBetween(today(), c.nextReview), logs: cardLogs().length };
}, ids.c);
assert.equal(cDone.done, true);
assert.ok(cDone.completedAt > 0);
assert.equal(cDone.synced, true);
assert.equal(cDone.stage, 2);
assert.equal(cDone.days, 7);
assert.equal(cDone.logs, 1);

const deleteUndo = await page.evaluate(async () => {
  DB.put("cards", { id: "smart-del", subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "连续性", front: "待删除卡片", back: "答案", nextReview: today(), reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  await DB.flush();
  generateSmartReviewTasks(today()); await DB.flush();
  const task = DB.all("todos").find(x => x.autoKind === "smart-review" && x.reviewId === "smart-del");
  const button = document.createElement("button"); button.dataset.act = "todoDel"; button.dataset.id = task.id; document.body.appendChild(button); button.click(); button.remove();
  await new Promise(r => setTimeout(r, 40));
  const activeAfterDelete = DB.all("todos").some(x => x.id === task.id);
  const undo = document.querySelector("#undoBtn"); const hasUndo = !!undo; if (undo) undo.click();
  await new Promise(r => setTimeout(r, 40));
  const activeAfterUndo = DB.all("todos").some(x => x.id === task.id);
  const generatedAfterUndo = generateSmartReviewTasks(today());
  return { activeAfterDelete, hasUndo, activeAfterUndo, generatedAfterUndo };
});
assert.equal(deleteUndo.activeAfterDelete, false);
assert.equal(deleteUndo.hasUndo, true);
assert.equal(deleteUndo.activeAfterUndo, true);
assert.equal(deleteUndo.generatedAfterUndo, 0);

const noMore = await page.evaluate(() => generateSmartReviewTasks(today()));
assert.equal(noMore, 0);

const missing = await page.evaluate(async () => {
  DB.put("questions", { id: "miss-q", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "将被删除的错题", options: ["0", "1"], answer: "B", analysis: "", source: "自编题", nextReview: today(), reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  DB.put("qWrong", { id: "miss-q", questionId: "miss-q", subj: "math", chapter: "函数、极限与连续", wrongCount: 1, firstWrongAt: Date.now(), lastWrongAt: Date.now(), note: "", mastered: false, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("cards", { id: "miss-c", subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "连续性", front: "将被删除的卡片", back: "答案", nextReview: today(), reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  await DB.flush();
  generateSmartReviewTasks(today()); await DB.flush();
  const qt = DB.all("todos").find(x => x.autoKind === "smart-review" && x.reviewId === "miss-q");
  const ct = DB.all("todos").find(x => x.autoKind === "smart-review" && x.reviewId === "miss-c");
  DB.del("questions", "miss-q"); DB.del("cards", "miss-c"); await DB.flush();
  return { q: qt.id, c: ct.id };
});
await page.evaluate(() => { ui.view = "today"; render(); });
await page.locator(`[data-act="todoDone"][data-id="${missing.q}"]`).click();
const missingQSheet = await page.locator(".sheet").textContent();
assert.match(missingQSheet, /原题目已删除/);
assert.equal(await page.evaluate((id) => DB.get("todos", id).done, missing.q), false);
await page.locator('[data-act="close"]').first().click();
await page.locator(`[data-act="todoDone"][data-id="${missing.c}"]`).click();
const missingCSheet = await page.locator(".sheet").textContent();
assert.match(missingCSheet, /原卡片已删除/);
assert.equal(await page.evaluate((id) => DB.get("todos", id).done, missing.c), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const afterReloadMissing = await page.evaluate(() => DB.all("todos").filter(x => x.autoKind === "smart-review" && (x.reviewId === "miss-q" || x.reviewId === "miss-c")).map(x => ({ done: x.done, reviewId: x.reviewId })));
assert.equal(afterReloadMissing.length, 2);
assert.ok(afterReloadMissing.every(x => x.done === false));

const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
assert.equal(overflow, false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 smart review task tests passed");
