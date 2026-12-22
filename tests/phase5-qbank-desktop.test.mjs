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
const url = `http://127.0.0.1:${server.address().port}/src-tauri/web/index.html`;
const browser = await launchBrowser();
const context = await browser.newContext();
await context.addInitScript(() => {
  const saved = localStorage.getItem("__kaoyan_desktop_store");
  window.__store = new Map(saved ? JSON.parse(saved) : []);
  const persist = () => localStorage.setItem("__kaoyan_desktop_store", JSON.stringify([...window.__store.entries()]));
  const invoke = async (cmd, args) => {
    if (cmd === "list_items") return [...window.__store.values()].filter(x => x.bucket === args.bucket).map(x => x.item);
    if (cmd === "read_photo") { const row = window.__store.get("photos|" + args.id); return row ? row.item : null; }
    if (cmd === "write_item") { window.__store.set(args.bucket + "|" + args.id, { bucket: args.bucket, id: args.id, item: args.item }); persist(); return null; }
    if (cmd === "import_items") { for (const [bucket, id, item] of args.items) window.__store.set(bucket + "|" + id, { bucket, id, item }); persist(); return null; }
    if (cmd === "clear_photos") { for (const key of [...window.__store.keys()]) if (key.startsWith("photos|")) window.__store.delete(key); persist(); return null; }
    if (cmd === "delete_item") { window.__store.delete(args.bucket + "|" + args.id); persist(); return null; }
    if (cmd === "export_file") return true;
    throw new Error("unexpected command " + cmd);
  };
  window.__TAURI__ = { core: { invoke } };
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(400);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

const desktopResult = await page.evaluate(async () => {
  const q1 = { id: "dq1", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限计算", difficulty: "basic", stem: "桌面题1", options: ["0", "1"], answer: "B", analysis: "解析1", source: "自编题", createdAt: 1, updatedAt: 1 };
  const q2 = { id: "dq2", subj: "eng", type: "fill", chapter: "基础", kp: "词汇", difficulty: "basic", stem: "桌面题2", options: [], answer: "delete", analysis: "解析2", source: "自编题", createdAt: 2, updatedAt: 2 };
  const q3 = { id: "dq3", subj: "math", type: "judge", chapter: "函数、极限与连续", kp: "连续性", difficulty: "basic", stem: "桌面题3", options: ["正确", "错误"], answer: "错误", analysis: "解析3", source: "自编题", createdAt: 3, updatedAt: 3 };
  DB.put("questions", q1); DB.put("questions", q2); DB.put("questions", q3); await DB.flush();
  q1.stem = "桌面题1（修改）"; q1.updatedAt = 10; DB.put("questions", q1); await DB.flush();
  DB.del("questions", "dq3"); await DB.flush();
  const s = startQuizWithQuestions([q1, q2], "sequence", "桌面题库测试");
  s.answers[q1.id] = "A"; s.answers[q2.id] = "wrong";
  DB.put("quiz", s); submitQuiz(s);
  await DB.flush();
  const quizId = s.id;
  return {
    questions: DB.all("questions").map(x => x.id).sort(),
    stem: DB.get("questions", "dq1").stem,
    quizId,
    wrong: DB.get("qWrong", "dq1")?.wrongCount || 0,
    qbank: vQBank(), qstats: qStatsView()
  };
});
assert.deepEqual(desktopResult.questions, ["dq1", "dq2"]);
assert.match(desktopResult.stem, /修改/);
assert.equal(desktopResult.wrong, 1);
assert.match(desktopResult.qbank, /题库与刷题/);
assert.match(desktopResult.qstats, /刷题统计/);

const desktopReview = await page.evaluate(async () => {
  qReviewRate("dq1", 3); await DB.flush();
  const q = questionById("dq1");
  return { stage: q.reviewStage, days: daysBetween(today(), q.nextReview), mastered: DB.get("qWrong", "dq1")?.mastered };
});
assert.equal(desktopReview.stage, 3);
assert.equal(desktopReview.days, 15);
assert.equal(desktopReview.mastered, true);

const desktopCard = await page.evaluate(async () => {
  DB.put("cards", { id: "dcard", subj: "math", kind: "formula", chapter: "函数、极限与连续", kp: "极限计算", front: "桌面记忆卡片", back: "桌面卡片答案", createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  const c = cardById("dcard"); cardEnsureReview(c); cardReviewRate("dcard", 1); await DB.flush();
  const x = cardById("dcard");
  return { stage: x.reviewStage, days: daysBetween(today(), x.nextReview), logs: cardLogs().length };
});
assert.equal(desktopCard.stage, 1);
assert.equal(desktopCard.days, 3);
assert.equal(desktopCard.logs, 1);

const desktopPlan = await page.evaluate(async () => {
  DB.put("studyPlans", { id: "dplan", date: today(), subj: "math", chapter: "函数、极限与连续", kp: "极限计算", minutes: 45, goal: "桌面学习计划", repeat: "daily", weekday: new Date(today() + "T00:00:00").getDay(), createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  return { plans: allStudyPlans().length, minutes: allStudyPlans()[0].minutes, repeat: allStudyPlans()[0].repeat };
});
assert.equal(desktopPlan.plans, 1);
assert.equal(desktopPlan.minutes, 45);
assert.equal(desktopPlan.repeat, "daily");

const desktopSmart = await page.evaluate(async () => {
  DB.put("cards", { id: "dsmart", subj: "math", kind: "concept", chapter: "函数、极限与连续", kp: "连续性", front: "桌面复习卡片", back: "桌面答案", nextReview: today(), reviewStage: 0, reviewLog: [], createdAt: 1, updatedAt: 1 });
  await DB.flush();
  const created = generateSmartReviewTasks(today());
  const task = DB.all("todos").find(x => x.autoKind === "smart-review");
  return { created, type: task?.reviewType || "", source: task?.sourceKey || "" };
});
assert.ok(desktopSmart.created >= 1);
assert.equal(desktopSmart.type, "card");
assert.match(desktopSmart.source, /^smartreview:card:dsmart:/);

const desktopGoal = await page.evaluate(async () => {
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 123, weeklyMinutes: 600, subjectMinutes: { math: 60, eng: 40, pol: 20, cs: 20 }, dailyQuestions: 15, dailyCards: 8, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  return { daily: studyGoalCfg().dailyMinutes, questions: studyGoalCfg().dailyQuestions, cards: studyGoalCfg().dailyCards };
});
assert.deepEqual(desktopGoal, { daily: 123, questions: 15, cards: 8 });

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(500);
const afterRestart = await page.evaluate((quizId) => ({
  questions: DB.all("questions").map(x => x.id).sort(),
  stem: DB.get("questions", "dq1")?.stem || "",
  quiz: DB.get("quiz", quizId),
  wrong: DB.get("qWrong", "dq1")?.wrongCount || 0,
  reviewStage: questionById("dq1")?.reviewStage || 0,
  mastered: DB.get("qWrong", "dq1")?.mastered,
  cards: allCards().length,
  cardStage: cardById("dcard")?.reviewStage || 0,
  cardLogs: DB.all("cardReviewLogs").length,
  plans: allStudyPlans().length,
  planMinutes: allStudyPlans()[0]?.minutes || 0,
  planRepeat: allStudyPlans()[0]?.repeat || "",
  planTasks: DB.all("todos").filter(x => x.autoKind === "plan").length,
  smartTasks: DB.all("todos").filter(x => x.autoKind === "smart-review").length,
  goalDaily: studyGoalCfg().dailyMinutes,
  goalQuestions: studyGoalCfg().dailyQuestions,
  goalCards: studyGoalCfg().dailyCards
}), desktopResult.quizId);
assert.deepEqual(afterRestart.questions, ["dq1", "dq2"]);
assert.match(afterRestart.stem, /修改/);
assert.equal(afterRestart.quiz.submitted, true);
assert.equal(afterRestart.quiz.correct, 0);
assert.equal(afterRestart.wrong, 1);
assert.equal(afterRestart.reviewStage, 3);
assert.equal(afterRestart.mastered, true);
assert.equal(afterRestart.cards, 2);
assert.equal(afterRestart.cardStage, 1);
assert.equal(afterRestart.cardLogs, 1);
assert.equal(afterRestart.plans, 1);
assert.equal(afterRestart.planMinutes, 45);
assert.equal(afterRestart.planRepeat, "daily");
assert.equal(afterRestart.planTasks, 1);
assert.equal(afterRestart.smartTasks, 1);
assert.equal(afterRestart.goalDaily, 123);
assert.equal(afterRestart.goalQuestions, 15);
assert.equal(afterRestart.goalCards, 8);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 qbank desktop tests passed");
