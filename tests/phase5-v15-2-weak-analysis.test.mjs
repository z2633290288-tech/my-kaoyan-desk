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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 500, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);
await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  ui.view = "qbank"; ui.qbankTab = "electronic"; render();
});
await page.waitForTimeout(300);
const setup = await page.evaluate(async () => {
  ensureElectronicCourseKps(); ensureElectronicLessons(); ensureElectronicQuestions();
  const now = Date.now(), old = now - 20 * 86400000;
  const mathKps = knowledgeTree("math").chapters.flatMap(c => c.kps).slice(0, 3);
  const engKps = knowledgeTree("eng").chapters.flatMap(c => c.kps).slice(0, 2);
  const polKps = knowledgeTree("pol").chapters.flatMap(c => c.kps).slice(0, 1);
  const csKp2 = knowledgeTree("cs").chapters.flatMap(c => c.kps).find(k => k.id === "cs-ch-1-kp-2");
  const csKp3 = knowledgeTree("cs").chapters.flatMap(c => c.kps).find(k => k.id === "cs-ch-1-kp-3");
  const mkQ = (id, subj, kp) => { const q = { id, subj, type: "single", chapter: "", kpId: kp.id, kp: kp.name, difficulty: "basic", stem: id + " 题干", options: ["A", "B"], answer: "A", analysis: id + " 解析", source: "测试题", favorite: false, createdAt: now, updatedAt: now }; DB.put("questions", q); return q; };
  const qm1 = mkQ("weak-math-1", "math", mathKps[0]), qm2 = mkQ("weak-math-2", "math", mathKps[1]), qm3 = mkQ("weak-math-3", "math", mathKps[2]);
  const qe1 = mkQ("weak-eng-1", "eng", engKps[0]), qe2 = mkQ("weak-eng-2", "eng", engKps[1]);
  const qp1 = mkQ("weak-pol-1", "pol", polKps[0]);
  const qc1 = questionById("eq-ec1-1"), qc2 = questionById("eq-ec1-2");
  const mkWrong = (q, count) => DB.put("qWrong", { id: q.id, questionId: q.id, questionSnapshot: JSON.parse(JSON.stringify(q)), questionDeleted: false, subj: q.subj, chapter: q.chapter || "", wrongCount: count, firstWrongAt: old, lastWrongAt: old, note: "", mastered: false, mastery: 0, marked: false, important: false, correctStreak: 0, correctCount: 0, canMaster: false, history: [{ at: old, correct: false, answer: "", mode: "test" }], createdAt: old, updatedAt: old });
  mkWrong(qm1, 4); mkWrong(qe1, 4); mkWrong(qc1, 4);
  const prog = (kp, status, overdue) => DB.put("progress", { id: kp.id, status, nextReview: overdue ? addDays(today(), -10) : undefined, updatedAt: old, createdAt: old });
  prog(mathKps[0], 0, true); prog(mathKps[1], 3, false); prog(engKps[0], 0, true); prog(polKps[0], 2, false); prog(csKp2, 0, true); prog(csKp3, 3, false);
  const addSessions = (prefix, q, oks) => oks.forEach((ok, i) => DB.put("quiz", { id: prefix + "-" + i, submitted: true, submittedAt: now, updatedAt: now, results: { [q.id]: { answer: "A", correct: ok, questionSnapshot: JSON.parse(JSON.stringify(q)) } } }));
  addSessions("weak-m1", qm1, [false, false, false, false]);
  addSessions("weak-m2", qm2, [true, true, true, true, true]);
  addSessions("weak-e1", qe1, [true, false, false, false]);
  addSessions("weak-p1", qp1, [true, true]);
  addSessions("weak-c1", qc1, [false, false, false, false]);
  addSessions("weak-c2", qc2, [true]);
  const d7 = addDays(today(), -7), d30 = addDays(today(), -30);
  DB.put("weakSnapshots", { id: d7, date: d7, items: [{ kpId: mathKps[0].id, subj: "math", index: 70 }, { kpId: mathKps[1].id, subj: "math", index: 90 }], updatedAt: now });
  DB.put("weakSnapshots", { id: d30, date: d30, items: [{ kpId: mathKps[0].id, subj: "math", index: 60 }, { kpId: mathKps[1].id, subj: "math", index: 80 }], updatedAt: now });
  await DB.flush();
  return { math: mathKps.map(k => ({ id: k.id, name: k.name })), eng: engKps.map(k => ({ id: k.id, name: k.name })), pol: polKps[0], cs2: { id: csKp2.id, name: csKp2.name }, cs3: { id: csKp3.id, name: csKp3.name }, questions: allQuestions().length, csQuestions: allQuestions().filter(q => q.subj === "cs").length };
});
await page.waitForTimeout(150);

const analysis = await page.evaluate(() => {
  const a = weakAnalysis(), by = Object.fromEntries(a.items.map(x => [x.kpId, x]));
  return { items: a.items.length, dataCount: a.dataCount, insufficientCount: a.insufficientCount, bySubj: Object.fromEntries(SK.map(s => [s, a.bySubj[s].length])), by };
});
assert.equal(analysis.bySubj.math > 0, true);
assert.equal(analysis.bySubj.eng > 0, true);
assert.equal(analysis.bySubj.pol > 0, true);
assert.equal(analysis.bySubj.cs > 0, true);
const m1 = analysis.by[setup.math[0].id], m2 = analysis.by[setup.math[1].id], m3 = analysis.by[setup.math[2].id];
const e1 = analysis.by[setup.eng[0].id], e2 = analysis.by[setup.eng[1].id];
const cs2 = analysis.by[setup.cs2.id], cs3 = analysis.by[setup.cs3.id];
assert.equal(m1.wrongCount, 4);
assert.equal(m1.repeatWrong, 3);
assert.equal(m1.attempts, 4);
assert.equal(m1.correct, 0);
assert.equal(m1.mastery, 0);
assert.equal(Math.round(m1.index * 10) / 10, 70.2);
assert.equal(m2.index, 0);
assert.equal(m2.accuracy, 1);
assert.equal(m3.index, null);
assert.equal(m3.dataSufficient, false);
assert.equal(e1.index > 60, true);
assert.equal(e2.index, null);
assert.equal(cs2.index > 60, true);
assert.equal(cs3.index, 0);
assert.equal(analysis.by[setup.math[0].id].accuracy, 0);
assert.equal(analysis.by[setup.math[0].id].reasons.includes("未掌握错题较多"), true);
assert.equal(analysis.by[setup.math[0].id].reasons.includes("重复答错"), true);
assert.equal(analysis.by[setup.math[2].id].reasons[0], "数据不足");

await page.evaluate(() => { ui.qbankTab = "weak"; ui.weakSubj = "all"; ui.weakSort = "index"; render(); });
await page.waitForTimeout(150);
let text = await page.locator("#main").textContent();
assert.match(text, /薄弱知识点分析/);
assert.match(text, /四科综合最薄弱前10/);
assert.match(text, /高等数学|英语|政治理论|电子技术基础/);
assert.match(text, /数据不足/);
assert.match(text, /薄弱原因/);
assert.match(text, /近7天/);
assert.match(text, /近30天/);
assert.match(text, /已改善/);
assert.match(text, /持续薄弱/);
assert.match(text, /练习此知识点/);
assert.match(text, /重新检测/);
assert.match(text, /近7天平均变化/);
assert.match(text, /近30天平均变化/);

const viewData = await page.evaluate(() => {
  const snap = DB.get("weakSnapshots", today()), a = weakAnalysis();
  return { snapHasM1: !!(snap && snap.items.find(x => x.kpId === a.bySubj.math[0].kpId)), delta7: weakDelta(a.bySubj.math[0], 7), delta30: weakDelta(a.bySubj.math[0], 30), improved: a.bySubj.math.filter(x => weakDelta(x, 7) != null && weakDelta(x, 7) <= -5).length };
});
assert.equal(viewData.snapHasM1, true);
assert.equal(viewData.delta7, 0.2);
assert.equal(viewData.delta30, 10.2);
assert.ok(viewData.improved >= 1);

await page.locator("#weakSubj").selectOption("math");
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /高等数学薄弱知识点排行榜/);
await page.locator("#weakSubj").selectOption("cs");
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /电子技术基础薄弱知识点排行榜/);
await page.locator("#weakSubj").selectOption("all");
await page.waitForTimeout(100);

const abandon = async () => { await page.evaluate(async () => { const s = quizActive(); if (s) { DB.put("quiz", { ...s, abandoned: true, updatedAt: Date.now() }); await DB.flush(); } }); await page.evaluate(() => { ui.qbankTab = "weak"; ui.weakSubj = "all"; ui.weakSort = "index"; render(); }); await page.waitForTimeout(100); };
await page.locator('[data-act="weakPracticeWeak"]').click();
await page.waitForTimeout(100);
assert.deepEqual(await page.evaluate(() => quizActive().questionIds.slice().sort()), ["eq-ec1-1", "weak-eng-1", "weak-math-1"].sort());
await abandon();
await page.locator('[data-act="weakPracticeRepeatWrong"]').click();
await page.waitForTimeout(100);
assert.deepEqual(await page.evaluate(() => quizActive().questionIds.slice().sort()), ["eq-ec1-1", "weak-eng-1", "weak-math-1"].sort());
await abandon();
await page.locator('[data-act="weakPracticeUnmastered"]').click();
await page.waitForTimeout(100);
assert.deepEqual(await page.evaluate(() => quizActive().questionIds.slice().sort()), ["eq-ec1-1", "weak-eng-1", "weak-math-1"].sort());
await abandon();

await page.locator(`[data-act="weakPracticeKp"][data-kpid="${setup.math[0].id}"]`).first().click();
await page.waitForTimeout(100);
assert.deepEqual(await page.evaluate(() => quizActive().questionIds), ["weak-math-1"]);
await page.locator('[data-act="qOption"][data-v="A"]').click();
await page.locator('[data-act="qSubmit"]').click();
await page.waitForTimeout(150);
const afterPractice = await page.evaluate((kpId) => { const a = weakAnalysis(), it = a.items.find(x => x.kpId === kpId); return { index: it.index, attempts: it.attempts, snap: DB.get("weakSnapshots", today()) }; }, setup.math[0].id);
assert.equal(afterPractice.attempts >= 5, true);
assert.equal(afterPractice.index < 70.2, true);
assert.ok(afterPractice.snap && Array.isArray(afterPractice.snap.items));

await page.evaluate(() => { ui.qbankTab = "weak"; ui.weakSubj = "all"; render(); });
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.equal(await page.evaluate((kpId) => DB.get("progress", kpId).status, setup.math[0].id), 0);
assert.equal(await page.evaluate(() => questionById("weak-math-1").subj), "math");
assert.equal(await page.evaluate(() => questionById("eq-ec1-1").subj), "cs");
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 V1.5.2 weak analysis tests passed");
