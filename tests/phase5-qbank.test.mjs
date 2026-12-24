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
const context = await browser.newContext();
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "bank"; render(); });
assert.match(await page.locator("#main").textContent(), /题库还是空的/);

await page.locator('[data-act="qAdd"]').first().click();
await page.locator("#qSubj").selectOption("math");
await page.locator("#qType").selectOption("single");
await page.locator("#qChapter").fill("函数、极限与连续");
await page.locator("#qKp").fill("极限计算");
await page.locator("#qDifficulty").selectOption("basic");
await page.locator("#qStem").fill("求极限：lim x→0 sin(x)/x");
await page.locator("#qOptions").fill("0\n1\n2\n3");
await page.locator("#qAnswer").fill("B");
await page.locator("#qAnalysis").fill("重要极限，结果为 1。");
await page.locator("#qSource").fill("自编题");
await page.locator('[data-act="qSave"]').click();
await page.waitForTimeout(150);
const first = await page.evaluate(() => allQuestions()[0]);
assert.equal(first.subj, "math");
assert.equal(first.type, "single");
assert.equal(first.answer, "B");

const grading = await page.evaluate(() => ({
  multi: isAnswerCorrect({ type: "multi", answer: "AB" }, "BA"),
  judge: isAnswerCorrect({ type: "judge", answer: "正确" }, "true"),
  fraction: isAnswerCorrect({ type: "fill", answer: "1/2" }, "0.5"),
  alternatives: isAnswerCorrect({ type: "fill", answer: "答案一|答案二" }, "答案二"),
  empty: isAnswerCorrect({ type: "fill", answer: "x" }, "")
}));
assert.equal(grading.multi, true);
assert.equal(grading.judge, true);
assert.equal(grading.fraction, true);
assert.equal(grading.alternatives, true);
assert.equal(grading.empty, false);

await page.locator('[data-act="qEdit"]').first().click();
await page.locator("#qStem").fill("求极限：lim x→0 sin(x)/x（修改）");
await page.locator('[data-act="qSave"]').click();
assert.match(await page.evaluate(() => questionById(allQuestions()[0].id).stem), /修改/);

const secondId = await page.evaluate((firstId) => {
  const q1 = questionById(firstId);
  const id = "qtest2";
  DB.put("questions", { id, subj: "math", type: "judge", chapter: "函数、极限与连续", kp: "连续性", difficulty: "basic", stem: "连续函数一定可导。", options: ["正确", "错误"], answer: "错误", analysis: "连续不一定可导。", source: "自编题", favorite: false, createdAt: (q1.createdAt || 0) + 1, updatedAt: Date.now() });
  DB.put("questions", { id: "qtest3", subj: "eng", type: "fill", chapter: "基础", kp: "词汇", difficulty: "basic", stem: "test delete", options: [], answer: "delete", analysis: "", source: "自编题", favorite: false, createdAt: Date.now(), updatedAt: Date.now() });
  return id;
}, first.id);
await page.evaluate(() => { render(); });
await page.locator('[data-act="qDel"][data-id="qtest3"]').click();
assert.equal(await page.evaluate(() => !!questionById("qtest3")), false);

await page.evaluate(() => { ui.qbankTab = "quiz"; render(); });
await page.locator("#qMode").selectOption("sequence");
await page.locator("#qSubj").selectOption("all");
await page.locator("#qCount").fill("2");
await page.locator('[data-act="qStart"]').click();
await page.waitForTimeout(150);
const active = await page.evaluate(() => quizActive());
assert.ok(active && active.questionIds.length === 2);

await page.locator('[data-act="qOption"]').first().click();
await page.locator('[data-act="qNext"]').click();
await page.locator('[data-act="qOption"]').first().click();
await page.locator('[data-act="qSubmit"]').click();
await page.waitForTimeout(150);
const submitted = await page.evaluate(() => ({ quiz: quizSessions()[0], wrong: DB.get("qWrong", allQuestions()[0].id) }));
assert.equal(submitted.quiz.submitted, true);
assert.ok(submitted.wrong && submitted.wrong.wrongCount === 1);

const duplicateSubmit = await page.evaluate(async () => {
  const s = quizSessions()[0]; const qid = allQuestions()[0].id;
  const before = DB.get("qWrong", qid)?.wrongCount || 0;
  submitQuiz(s); await DB.flush();
  return { before, after: DB.get("qWrong", qid)?.wrongCount || 0 };
});
assert.equal(duplicateSubmit.before, duplicateSubmit.after);

const historySnapshot = await page.evaluate(async () => {
  const q = questionById(allQuestions()[0].id); const oldStem = q.stem;
  q.stem = "后来修改的题干"; q.answer = "A"; q.updatedAt = Date.now(); DB.put("questions", q); await DB.flush();
  const s = quizSessions()[0]; const r = s.results[allQuestions()[0].id];
  return { oldStem, snapshotStem: r.questionSnapshot.stem, snapshotAnswer: r.questionSnapshot.answer, html: qQuizResult(s) };
});
assert.equal(historySnapshot.snapshotStem, historySnapshot.oldStem);
assert.equal(historySnapshot.snapshotAnswer, "B");
assert.match(historySnapshot.html, /修改/);
assert.doesNotMatch(historySnapshot.html, /后来修改的题干/);

const wrongReview = await page.evaluate(() => {
  const q = allQuestions()[0];
  return { next: q.nextReview || "", sources: q.reviewSources || [] };
});
assert.ok(wrongReview.next);
assert.ok(wrongReview.sources.includes("wrong"));

await page.evaluate(() => { ui.qbankTab = "wrong"; render(); });
assert.match(await page.locator("#main").textContent(), /错题本/);
const wrongFirstId = await page.evaluate(() => allQuestions()[0].id);
await page.locator(`.qwrong-note[data-qid="${wrongFirstId}"]`).fill("这里总是忘记重要极限");
await page.waitForTimeout(100);
assert.match(await page.evaluate(() => DB.get("qWrong", allQuestions()[0].id).note), /重要极限/);
await page.locator(`[data-act="qWrongSetMastery"][data-id="${wrongFirstId}"][data-v="3"]`).click();
assert.equal(await page.evaluate(() => DB.get("qWrong", allQuestions()[0].id).mastered), true);

await page.evaluate(() => { ui.qbankTab = "bank"; render(); });
await page.locator('[data-act="qFav"]').first().click();
assert.equal(await page.evaluate(() => questionById(allQuestions()[0].id).favorite), true);
await page.locator("#qSearch").fill("可导");
await page.waitForTimeout(150);
assert.match(await page.locator("#main").textContent(), /连续函数一定可导/);

const reviewSetup = await page.evaluate(async () => {
  DB.put("questions", { id: "qrev", subj: "math", type: "fill", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "复习卡片：重要极限", options: [], answer: "1", analysis: "复习解析", source: "自编题", favorite: true, createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  const q = questionById("qrev"); qReviewSetSource(q, "favorite", true); q.nextReview = today(); q.updatedAt = Date.now(); DB.put("questions", q); await DB.flush();
  ui.qbankTab = "review"; render();
  return { due: qReviewDue().length, sources: q.reviewSources || [], tab: document.querySelector("#main").textContent };
});
assert.ok(reviewSetup.due >= 1);
assert.ok(reviewSetup.sources.includes("favorite"));
assert.match(reviewSetup.tab, /智能复习/);
assert.match(reviewSetup.tab, /复习卡片：重要极限/);
assert.match(reviewSetup.tab, /今日完成率/);

await page.locator('[data-act="qReviewRate"][data-id="qrev"][data-v="3"]').click();
const reviewed = await page.evaluate(() => {
  const q = questionById("qrev");
  return { stage: q.reviewStage, days: daysBetween(today(), q.nextReview), logs: q.reviewLog.length };
});
assert.equal(reviewed.stage, 3);
assert.equal(reviewed.days, 15);
assert.equal(reviewed.logs, 1);

const duplicateReview = await page.evaluate(() => {
  const before = questionById("qrev");
  const ok = qReviewRate("qrev", 0);
  const after = questionById("qrev");
  return { ok, stage: after.reviewStage, logs: after.reviewLog.length, beforeStage: before.reviewStage };
});
assert.equal(duplicateReview.ok, false);
assert.equal(duplicateReview.stage, duplicateReview.beforeStage);
assert.equal(duplicateReview.logs, 1);

const intervals = await page.evaluate(async () => {
  const out = [];
  [0, 1, 2, 3, 3].forEach(r => { qReviewRate("qrev", r, true); const q = questionById("qrev"); out.push({ stage: q.reviewStage, days: daysBetween(today(), q.nextReview) }); });
  await DB.flush();
  return out;
});
assert.deepEqual(intervals.map(x => x.days), [1, 3, 7, 15, 30]);
assert.deepEqual(intervals.map(x => x.stage), [0, 1, 2, 3, 4]);

const reviewSnapshot = await page.evaluate(() => {
  const q = questionById("qrev"); q.stem = "复习卡片修改后"; q.updatedAt = Date.now(); DB.put("questions", q);
  return qReviewView();
});
assert.match(reviewSnapshot, /复习卡片：重要极限/);
assert.doesNotMatch(reviewSnapshot, /复习卡片修改后/);

const completionRate = await page.evaluate(() => qReviewView());
assert.match(completionRate, /今日完成率/);
assert.match(completionRate, /100%/);

const historyBounds = await page.evaluate(() => {
  ui.qrevFrom = addDays(today(), 1); ui.qrevTo = ""; render(); const future = document.querySelector("#main").textContent;
  ui.qrevFrom = addDays(today(), -1); ui.qrevTo = addDays(today(), -1); render(); const past = document.querySelector("#main").textContent;
  ui.qrevFrom = today(); ui.qrevTo = today(); render(); const current = document.querySelector("#main").textContent;
  ui.qrevFrom = ""; ui.qrevTo = ""; render();
  return { future, past, current };
});
assert.doesNotMatch(historyBounds.future, /复习卡片：重要极限/);
assert.doesNotMatch(historyBounds.past, /复习卡片：重要极限/);
assert.match(historyBounds.current, /复习卡片：重要极限/);

const logRetention = await page.evaluate(async () => {
  DB.put("questions", { id: "qlog", subj: "math", type: "fill", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "日志保留题", options: [], answer: "1", analysis: "", source: "自编题", favorite: true, createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  const q = questionById("qlog"); q.reviewLog = Array.from({ length: 30 }, () => ({ d: "2020-01-01", rating: 0, stage: 0, stem: q.stem }));
  DB.put("questions", q); await DB.flush();
  qReviewRate("qlog", 1, true); await DB.flush();
  const len = questionById("qlog").reviewLog.length;
  DB.del("questions", "qlog"); await DB.flush();
  return len;
});
assert.equal(logRetention, 31);

const dualSource = await page.evaluate(() => {
  const q = allQuestions()[0]; q.favorite = false; qReviewSetSource(q, "favorite", false);
  return { sources: q.reviewSources || [], next: q.nextReview || "" };
});
assert.ok(dualSource.sources.includes("wrong"));
assert.ok(dualSource.next);

const deleteReview = await page.evaluate(async () => {
  DB.put("questions", { id: "qdelrev", subj: "math", type: "fill", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "待删除复习题", options: [], answer: "1", analysis: "", source: "自编题", favorite: true, createdAt: Date.now(), updatedAt: Date.now() });
  DB.put("qWrong", { id: "qdelrev", questionId: "qdelrev", subj: "math", chapter: "函数、极限与连续", wrongCount: 1, firstWrongAt: Date.now(), lastWrongAt: Date.now(), note: "", mastered: false, createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  const q = questionById("qdelrev"); qReviewSetSource(q, "favorite", true); q.nextReview = today(); DB.put("questions", q); await DB.flush();
  const before = qReviewDue().some(x => x.id === "qdelrev");
  DB.del("questions", "qdelrev"); DB.del("qWrong", "qdelrev"); await DB.flush();
  return { before, after: qReviewDue().some(x => x.id === "qdelrev"), wrong: !!DB.get("qWrong", "qdelrev") };
});
assert.equal(deleteReview.before, true);
assert.equal(deleteReview.after, false);
assert.equal(deleteReview.wrong, false);

const historyFilter = await page.evaluate(() => {
  ui.qrevSubj = "eng"; render();
  const filtered = document.querySelector("#main").textContent;
  ui.qrevSubj = "all"; render();
  return filtered;
});
assert.doesNotMatch(historyFilter, /复习卡片：重要极限/);

const backupCheck = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const data = { app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] };
  const parsed = validateBackup(data);
  return { questions: docs.questions.filter(q => !q.deleted).length, quiz: docs.quiz.length, wrong: docs.qWrong.filter(w => !w.deleted).length, parsed: parsed.records.length };
});
assert.equal(backupCheck.questions, 3);
assert.ok(backupCheck.quiz >= 1);
assert.ok(backupCheck.wrong >= 1);
assert.ok(backupCheck.parsed >= 3);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(500);
const persisted = await page.evaluate(() => ({ questions: allQuestions().length, wrong: DB.get("qWrong", allQuestions()[0].id)?.wrongCount || 0, quiz: quizSessions().length, reviewStage: questionById("qrev")?.reviewStage || 0, reviewLog: questionById("qrev")?.reviewLog?.length || 0 }));
assert.equal(persisted.questions, 3);
assert.equal(persisted.wrong, 1);
assert.equal(persisted.quiz, 1);
assert.equal(persisted.reviewStage, 4);
assert.equal(persisted.reviewLog, 6);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 qbank tests passed");
