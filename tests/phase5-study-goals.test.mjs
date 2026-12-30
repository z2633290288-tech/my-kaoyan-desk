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

await page.evaluate(async () => {
  const t = today(), y = addDays(t, -1);
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 80, weeklyMinutes: 200, subjectMinutes: { math: 30, eng: 20, pol: 10, cs: 10 }, dailyQuestions: 2, dailyCards: 1, createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "g-s1", subj: "math", date: t, minutes: 60, from: "09:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "g-s2", subj: "eng", date: t, minutes: 30, from: "14:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("sessions", { id: "g-s3", subj: "math", date: y, minutes: 100, from: "09:00", note: "", createdAt: 1, updatedAt: 1 });
  DB.put("quiz", { id: "g-q1", submitted: true, submittedAt: new Date(t + "T12:00:00").getTime(), results: { a: { correct: true, subj: "math", chapter: "" }, b: { correct: false, subj: "eng", chapter: "" } }, createdAt: 1, updatedAt: 1 });
  DB.put("quiz", { id: "g-q2", submitted: true, submittedAt: new Date(y + "T12:00:00").getTime(), results: { a: { correct: true, subj: "math", chapter: "" }, b: { correct: true, subj: "eng", chapter: "" } }, createdAt: 1, updatedAt: 1 });
  DB.put("cardReviewLogs", { id: "g-log1", cardId: "g-card", front: "卡片", subj: "math", chapter: "", d: t, rating: 2, stage: 2, next: t, createdAt: 1, updatedAt: 1 });
  DB.put("cardReviewLogs", { id: "g-log2", cardId: "g-card", front: "卡片", subj: "math", chapter: "", d: y, rating: 2, stage: 2, next: y, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  ui.view = "plan"; ui.planTab = "goals"; render();
});
const stats = await page.evaluate(() => {
  const s = studyGoalStats();
  return { todayMin: s.todayMin, weekMin: s.weekMin, questions: s.todayQuestions, cards: s.todayCards, streak: s.streak, overall: s.overall, rates: s.subjectRates };
});
assert.equal(stats.todayMin, 90);
assert.equal(stats.questions, 2);
assert.equal(stats.cards, 1);
assert.ok(stats.streak >= 2);
assert.equal(stats.overall, 100);
assert.equal(stats.rates.math, 1);
assert.equal(stats.rates.pol, 0);
assert.match(await page.locator("#main").textContent(), /学习目标管理/);
assert.match(await page.locator("#main").textContent(), /连续达成天数/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);

const zeroAndStreak = await page.evaluate(async () => {
  // 使用固定的远景日期，避免与上面按今天/昨天写入的数据连成更长的连续天数
  const dates = ["2024-03-01", "2024-03-02", "2024-03-04"];
  for (const d of dates) {
    DB.put("sessions", { id: "z-s-" + d, subj: "math", date: d, minutes: 20, from: "09:00", note: "", createdAt: 1, updatedAt: 1 });
    DB.put("quiz", { id: "z-q-" + d, submitted: true, submittedAt: new Date(d + "T12:00:00").getTime(), results: { a: { correct: true, subj: "math", chapter: "" } }, createdAt: 1, updatedAt: 1 });
    DB.put("cardReviewLogs", { id: "z-c-" + d, cardId: "z-card", front: "卡片", subj: "math", chapter: "", d, rating: 2, stage: 2, next: d, createdAt: 1, updatedAt: 1 });
  }
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 10, weeklyMinutes: 0, subjectMinutes: { math: 0, eng: 0, pol: 0, cs: 0 }, dailyQuestions: 1, dailyCards: 1, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  const crossYear = studyGoalStats("2024-03-02");
  const dayNotDone = studyGoalStats("2024-03-03");
  const gapDay = studyGoalStats("2024-03-04");
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 0, weeklyMinutes: 0, subjectMinutes: { math: 0, eng: 0, pol: 0, cs: 0 }, dailyQuestions: 1, dailyCards: 0, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  const partial = studyGoalStats("2024-03-04");
  DB.put("studyGoals", { id: "goalCfg", dailyMinutes: 0, weeklyMinutes: 0, subjectMinutes: { math: 0, eng: 0, pol: 0, cs: 0 }, dailyQuestions: 0, dailyCards: 0, createdAt: 1, updatedAt: 1 });
  await DB.flush();
  const allZero = studyGoalStats("2024-03-04");
  return { crossYear: crossYear.streak, dayNotDone: dayNotDone.streak, gapDay: gapDay.streak, partial: { overall: partial.overall, streak: partial.streak, minuteRate: partial.dailyMinuteRate, cardRate: partial.cRate }, allZero: { overall: allZero.overall, streak: allZero.streak, minuteRate: allZero.dailyMinuteRate, weeklyRate: allZero.weeklyRate, subjectMath: allZero.subjectRates.math } };
});
assert.equal(zeroAndStreak.crossYear, 2);
assert.equal(zeroAndStreak.dayNotDone, 2);
assert.equal(zeroAndStreak.gapDay, 1);
assert.equal(zeroAndStreak.partial.overall, 100);
assert.equal(zeroAndStreak.partial.streak, 1);
assert.equal(zeroAndStreak.partial.minuteRate, null);
assert.equal(zeroAndStreak.partial.cardRate, null);
assert.equal(zeroAndStreak.allZero.overall, 0);
assert.equal(zeroAndStreak.allZero.streak, 0);
assert.equal(zeroAndStreak.allZero.minuteRate, null);
assert.equal(zeroAndStreak.allZero.weeklyRate, null);
assert.equal(zeroAndStreak.allZero.subjectMath, null);

await page.locator("#gDaily").fill("100");
await page.locator("#gWeekly").fill("600");
await page.locator("#gSubj_math").fill("60");
await page.locator("#gQuestions").fill("5");
await page.locator("#gCards").fill("2");
await page.locator('[data-act="saveStudyGoals"]').click();
await page.waitForTimeout(120);
const saved = await page.evaluate(() => studyGoalCfg());
assert.equal(saved.dailyMinutes, 100);
assert.equal(saved.weeklyMinutes, 600);
assert.equal(saved.subjectMinutes.math, 60);
assert.equal(saved.dailyQuestions, 5);
assert.equal(saved.dailyCards, 2);
const updatedStats = await page.evaluate(() => { const s = studyGoalStats(); return { overall: s.overall, streak: s.streak }; });
assert.equal(updatedStats.overall, 60);
assert.equal(updatedStats.streak, 0);

const backupCheck = await page.evaluate(() => {
  const docs = {}; DB.cols.forEach(c => docs[c] = DB.raw(c).filter(o => backupAllowed(c, o)));
  const parsed = validateBackup({ app: "kaoyan-desk", version: 1, exportedAt: new Date().toISOString(), docs, photos: [] });
  return { goals: docs.studyGoals.length, parsed: parsed.records.length };
});
assert.equal(backupCheck.goals, 1);
assert.ok(backupCheck.parsed >= 1);

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => ({ daily: studyGoalCfg().dailyMinutes, weekly: studyGoalCfg().weeklyMinutes, math: studyGoalCfg().subjectMinutes.math, questions: studyGoalCfg().dailyQuestions, cards: studyGoalCfg().dailyCards }));
assert.deepEqual(persisted, { daily: 100, weekly: 600, math: 60, questions: 5, cards: 2 });
await page.setViewportSize({ width: 360, height: 800 });
await page.evaluate(() => { ui.view = "plan"; ui.planTab = "goals"; render(); });
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 study goal tests passed");
