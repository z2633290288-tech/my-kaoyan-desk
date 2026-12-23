// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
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

const prepared = await page.evaluate(async () => {
  ensureElectronicCourseKps(); ensureElectronicLessons();
  const tree1 = knowledgeTree("cs"), kps1 = tree1.chapters.reduce((n, c) => n + c.kps.length, 0);
  ensureElectronicCourseKps(); ensureElectronicLessons();
  const tree2 = knowledgeTree("cs"), kps2 = tree2.chapters.reduce((n, c) => n + c.kps.length, 0);
  DB.put("questions", { id: "final-legacy-math", subj: "math", type: "judge", chapter: "函数、极限与连续", kp: "连续性", difficulty: "basic", stem: "旧版考研数学题", options: ["正确", "错误"], answer: "错误", analysis: "旧数据保留", source: "自编题", favorite: false, createdAt: 1, updatedAt: Date.now() });
  DB.put("questions", { id: "final-legacy-eng", subj: "eng", type: "fill", chapter: "基础", kp: "词汇", difficulty: "basic", stem: "old eng", options: [], answer: "old", analysis: "", source: "自编题", favorite: false, createdAt: 2, updatedAt: Date.now() });
  DB.put("questions", { id: "final-legacy-pol", subj: "pol", type: "fill", chapter: "基础", kp: "概念", difficulty: "basic", stem: "old pol", options: [], answer: "old", analysis: "", source: "自编题", favorite: false, createdAt: 3, updatedAt: Date.now() });
  qWrongAddManual(questionById("eq-ec2-3"));
  markWrong(questionById("eq-ec2-3"), "9 mA", "final-test");
  setKnowledgeMastery("cs", "cs-ch-1-kp-1", 3);
  const tree = JSON.parse(JSON.stringify(knowledgeTree("cs")));
  const kp = tree.chapters.flatMap(c => c.kps).find(k => k.id === "cs-ch-1-kp-1");
  kp.note = "V1.4.3 最终验收笔记"; kp.favorite = true; saveKnowledgeTree("cs", tree);
  const p = startElectronicPractice("all", { count: 2 });
  p.answers[p.questionIds[0]] = "C"; p.updatedAt = Date.now(); DB.put("quiz", p); submitElectronicPractice(p);
  const ef = examFormDefaults(); ef.counts = { single: 1, multi: 0, judge: 0, fill: 0, calc: 0, short: 0 }; ef.random = false; ef.minutes = 60; ef.fullScore = 100; ef.name = "最终验收考试";
  const ex = startElectronicExam(ef); ex.answers[ex.questionIds[0]] = "C"; ex.updatedAt = Date.now(); DB.put("quiz", ex); submitElectronicExam(ex, false);
  await DB.flush();
  return {
    kps1, kps2, treeCount: knowledgeTree("cs").chapters.length, lessonCount: DB.all("electronicLessons").length,
    subjects: SK.every(s => knowledgeTree(s).chapters.length > 0), versionCount: DB.all("knowledgeVersions").length,
    practiceId: p.id, examId: ex.id, questionCount: allQuestions().length,
  };
});
assert.equal(prepared.kps1, 74);
assert.equal(prepared.kps2, 74);
assert.equal(prepared.treeCount, 9);
assert.equal(prepared.lessonCount, 74);
assert.equal(prepared.subjects, true);
assert.ok(prepared.versionCount >= 1);
assert.equal(prepared.questionCount, 27);

const migration = await page.evaluate(async () => {
  const tree = JSON.parse(JSON.stringify(knowledgeTree("cs")));
  const c1 = tree.chapters.find(c => c.id === "cs-ch-1");
  c1.kps = c1.kps.filter(k => k.name !== "电路的基本组成");
  saveKnowledgeTree("cs", tree);
  const before = { kpCount: knowledgeTree("cs").chapters.reduce((n, c) => n + c.kps.length, 0), lessonCount: DB.all("electronicLessons").length, progress: DB.get("progress", "cs-ch-1-kp-1").status, note: knowledgeTree("cs").chapters.flatMap(c => c.kps).find(k => k.id === "cs-ch-1-kp-1").note };
  const origPut = DB.put; let treeFailed = false;
  DB.put = function (col, obj) { if (col === "knowledgeTrees") throw new Error("simulated migration failure"); return origPut.call(DB, col, obj); };
  try { ensureElectronicCourseKps(); } catch (e) { treeFailed = true; } finally { DB.put = origPut; }
  const afterFail = { kpCount: knowledgeTree("cs").chapters.reduce((n, c) => n + c.kps.length, 0), progress: DB.get("progress", "cs-ch-1-kp-1").status, note: knowledgeTree("cs").chapters.flatMap(c => c.kps).find(k => k.id === "cs-ch-1-kp-1").note };
  ensureElectronicCourseKps();
  const afterRetry = { kpCount: knowledgeTree("cs").chapters.reduce((n, c) => n + c.kps.length, 0) };
  ensureElectronicCourseKps();
  const afterRepeat = { kpCount: knowledgeTree("cs").chapters.reduce((n, c) => n + c.kps.length, 0) };
  DB.del("electronicLessons", "cs-ch-1-kp-1"); await DB.flush();
  const lessonBefore = DB.all("electronicLessons").length;
  let lessonFailed = false;
  DB.put = function (col, obj) { if (col === "electronicLessons") throw new Error("simulated lesson migration failure"); return origPut.call(DB, col, obj); };
  try { ensureElectronicLessons(); } catch (e) { lessonFailed = true; } finally { DB.put = origPut; }
  const lessonAfterFail = DB.all("electronicLessons").length;
  ensureElectronicLessons(); const lessonAfterRetry = DB.all("electronicLessons").length;
  ensureElectronicLessons(); const lessonAfterRepeat = DB.all("electronicLessons").length;
  await DB.flush();
  return { before, treeFailed, afterFail, afterRetry, afterRepeat, lessonBefore, lessonFailed, lessonAfterFail, lessonAfterRetry, lessonAfterRepeat };
});
assert.equal(migration.treeFailed, true);
assert.equal(migration.afterFail.kpCount, 73);
assert.equal(migration.afterFail.progress, 3);
assert.equal(migration.afterFail.note, "V1.4.3 最终验收笔记");
assert.equal(migration.afterRetry.kpCount, 74);
assert.equal(migration.afterRepeat.kpCount, 74);
assert.equal(migration.lessonFailed, true);
assert.equal(migration.lessonBefore, 73);
assert.equal(migration.lessonAfterFail, 73);
assert.equal(migration.lessonAfterRetry, 74);
assert.equal(migration.lessonAfterRepeat, 74);

const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.evaluate(async () => { await doExport(); }),
]);
const backupPath = await download.path();
const backupJson = await readFile(backupPath, "utf8");
const backup = JSON.parse(backupJson);
assert.equal(backup.docs.electronicLessons.length, 74);
assert.ok(backup.docs.knowledgeTrees.length >= 4);
assert.ok(backup.docs.knowledgeVersions.length >= 1);
assert.ok(backup.docs.questions.length >= 27);
assert.ok(backup.docs.qWrong.some(w => w.id === "eq-ec2-3" && w.history && w.history.length >= 2));
assert.ok(backup.docs.quiz.some(s => s.id === prepared.practiceId && s.electronic && s.submitted));
assert.ok(backup.docs.quiz.some(s => s.id === prepared.examId && s.electronicExam && s.submitted && s.snapshots && s.maxScores));
assert.ok(backup.docs.progress.some(p => p.id === "cs-ch-1-kp-1" && p.status === 3));

await page.evaluate(async (ids) => {
  DB.del("questions", "eq-ec2-3"); DB.del("qWrong", "eq-ec2-3"); DB.del("quiz", ids.examId);
  DB.del("electronicLessons", "cs-ch-1-kp-1"); DB.del("progress", "cs-ch-1-kp-1");
  await DB.flush();
}, prepared);
assert.equal(await page.evaluate(() => !!DB.get("questions", "eq-ec2-3")), false);
assert.equal(await page.evaluate((id) => !!DB.get("quiz", id), prepared.examId), false);
assert.equal(await page.evaluate(() => !!DB.get("electronicLessons", "cs-ch-1-kp-1")), false);

await page.locator("#importFile").setInputFiles(backupPath);
await page.waitForFunction((id) => !!DB.get("quiz", id), prepared.examId, { timeout: 8000 });
await page.waitForTimeout(250);
const restored = await page.evaluate((ids) => ({
  question: questionById("eq-ec2-3"),
  wrong: DB.get("qWrong", "eq-ec2-3"),
  exam: DB.get("quiz", ids.examId),
  practice: DB.get("quiz", ids.practiceId),
  lesson: DB.get("electronicLessons", "cs-ch-1-kp-1"),
  progress: DB.get("progress", "cs-ch-1-kp-1"),
  tree: (() => { const k = knowledgeTree("cs").chapters.flatMap(c => c.kps).find(x => x.id === "cs-ch-1-kp-1"); return { note: k.note, favorite: k.favorite }; })(),
  legacy: ["final-legacy-math", "final-legacy-eng", "final-legacy-pol"].every(id => !!questionById(id)),
  quizCount: DB.all("quiz").length,
}), prepared);
assert.ok(restored.question && restored.question.kpId === "cs-ch-4-kp-5");
assert.ok(restored.wrong && restored.wrong.history.length >= 2);
assert.ok(restored.exam && restored.exam.score === 100 && restored.exam.answers[restored.exam.questionIds[0]] === "C");
assert.ok(restored.practice && restored.practice.submitted);
assert.ok(restored.lesson && restored.lesson.title === "电压与电流");
assert.equal(restored.progress.status, 3);
assert.deepEqual(restored.tree, { note: "V1.4.3 最终验收笔记", favorite: true });
assert.equal(restored.legacy, true);

const beforeBad = await page.evaluate(() => ({ q: allQuestions().length, quiz: DB.all("quiz").length, wrong: DB.all("qWrong").length }));
const bad = JSON.parse(backupJson);
bad.docs.questions.find(q => q.id === "eq-ec2-3").kpId = "bad-kp";
const badPath = join(tmpdir(), "v143-invalid-backup.json");
await writeFile(badPath, JSON.stringify(bad), "utf8");
await page.locator("#importFile").setInputFiles(badPath);
await page.waitForTimeout(250);
const afterBad = await page.evaluate(() => ({ q: allQuestions().length, quiz: DB.all("quiz").length, wrong: DB.all("qWrong").length }));
assert.deepEqual(afterBad, beforeBad);
assert.equal(await page.evaluate(() => questionById("eq-ec2-3").kpId), "cs-ch-4-kp-5");

await page.locator("#importFile").setInputFiles(backupPath);
await page.waitForTimeout(250);
assert.equal(await page.evaluate((id) => DB.raw("quiz").filter(s => s.id === id).length, prepared.examId), 1);
assert.equal(await page.evaluate((id) => DB.raw("quiz").filter(s => s.id === id).length, prepared.practiceId), 1);

const isolation = await page.evaluate(() => ({
  ordinarySessions: quizSessions().length,
  practiceActive: !!electronicPracticeActive(),
  examHistory: electronicExamHistory().length,
  stats: quizStats(),
}));
assert.equal(isolation.ordinarySessions, 0);
assert.equal(isolation.practiceActive, false);
assert.equal(isolation.examHistory, 1);
assert.equal(isolation.stats.total, 0);

const oldMode = await page.evaluate(() => {
  saveS({ mode: "kaoyan", examDate: "2027-12-25", major: "计算机科学与技术（11408）" });
  applyMode("kaoyan");
  const label = modeCfg().label;
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  return label;
});
assert.match(oldMode, /考研/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 V1.4.3 final acceptance tests passed");
