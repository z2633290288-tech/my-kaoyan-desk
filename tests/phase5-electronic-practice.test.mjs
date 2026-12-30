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
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);
await page.evaluate(async () => {
  saveS({ mode: "zsb", examDate: "", major: "电子信息工程" });
  applyMode("zsb");
  ui.view = "qbank"; ui.qbankTab = "electronic"; render();
});
await page.waitForTimeout(300);
await page.evaluate(async () => {
  const q = questionById("eq-ec2-3");
  q.favorite = true; DB.put("questions", q);
  qWrongAddManual(q);
  DB.put("progress", { id: "cs-ch-5-kp-2", status: 1, updatedAt: Date.now() });
  DB.put("progress", { id: "cs-ch-5-kp-1", status: 1, updatedAt: Date.now() });
  await DB.flush();
});

const modeCounts = await page.evaluate(() => ({
  all: selectElectronicPracticeQuestions("all", {}).length,
  chapter: selectElectronicPracticeQuestions("chapter", { chapter: "第十四章 逻辑门电路" }).length,
  kp: selectElectronicPracticeQuestions("kp", { kpId: "cs-ch-14-kp-1" }).length,
  random: selectElectronicPracticeQuestions("random", {}).length,
  randomUnique: new Set(selectElectronicPracticeQuestions("random", {}).map(q => q.id)).size,
  wrong: selectElectronicPracticeQuestions("wrong", {}).length,
  wrongIds: selectElectronicPracticeQuestions("wrong", {}).map(q => q.id),
  weak: selectElectronicPracticeQuestions("weak", {}).length,
  weakKps: [...new Set(selectElectronicPracticeQuestions("weak", {}).map(q => q.kpId))],
  favorite: selectElectronicPracticeQuestions("favorite", {}).length,
  count: selectElectronicPracticeQuestions("all", { count: 2 }).length,
}));
assert.equal(modeCounts.all, 21);
assert.equal(modeCounts.chapter, 1);
assert.equal(modeCounts.kp, 1);
assert.equal(modeCounts.random, 21);
assert.equal(modeCounts.randomUnique, 21);
assert.equal(modeCounts.wrong, 1);
assert.deepEqual(modeCounts.wrongIds, ["eq-ec2-3"]);
assert.ok(modeCounts.weak >= 2, "薄弱知识点练习数量: " + modeCounts.weak);
assert.ok(modeCounts.weakKps.includes("cs-ch-5-kp-1") && modeCounts.weakKps.includes("cs-ch-5-kp-2"));
assert.equal(modeCounts.favorite, 1);
assert.equal(modeCounts.count, 2);

await page.evaluate(() => { ui.qbankTab = "epractice"; render(); });
await page.waitForTimeout(200);
assert.match(await page.locator("#main").textContent(), /电子技术多模式练习/);
assert.equal(await page.locator("#epMode option").count(), 9);
await page.locator("#epMode").selectOption("all");
await page.locator("#epCount").fill("3");
await page.locator('[data-act="epStart"]').click();
await page.waitForTimeout(200);
const started = await page.evaluate(() => { const s = electronicPracticeActive(); return s ? { id: s.id, n: s.questionIds.length, mode: s.mode, ids: s.questionIds, index: s.index, text: s.snapshots[s.questionIds[0]].stem } : null; });
assert.ok(started);
assert.equal(started.n, 3);
assert.equal(started.mode, "all");
assert.deepEqual(started.ids, ["eq-ec2-1", "eq-ec2-2", "eq-ec2-3"]);
let runnerText = await page.locator("#main").textContent();
assert.match(runnerText, /第 1 \/ 3 题/);
assert.match(runnerText, /已答 0/);
assert.match(runnerText, /计时/);
assert.ok(await page.locator("#epTimer").count() === 1);
assert.match(runnerText, /PN 结空间电荷区/);
assert.doesNotMatch(runnerText, /正确答案/);
assert.doesNotMatch(runnerText, /正确答案/);

await page.locator('[data-act="epOption"][data-v="正确"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="epMarkWrong"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="epImportant"]').click();
await page.waitForTimeout(100);
const afterActions = await page.evaluate(() => { const s = electronicPracticeActive(); const q = questionById("eq-ec2-1"); return { answer: s.answers["eq-ec2-1"], marked: !!s.marked["eq-ec2-1"], wrong: !!DB.get("qWrong", "eq-ec2-1"), favorite: q.favorite, snapshotFavorite: s.snapshots["eq-ec2-1"].favorite }; });
assert.equal(afterActions.answer, "正确");
assert.equal(afterActions.marked, true);
assert.equal(afterActions.wrong, true);
assert.equal(afterActions.favorite, true);
assert.equal(afterActions.snapshotFavorite, true);

await page.locator('[data-act="epNext"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /N 型半导体中多数载流子是/);
assert.match(await page.locator("#main").textContent(), /第 2 \/ 3 题/);
await page.locator('[data-act="epPrev"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /第 1 \/ 3 题/);

await page.locator('[data-act="epExit"]').click();
await page.waitForTimeout(100);
await page.evaluate(() => { ui.qbankTab = "epractice"; render(); });
await page.waitForTimeout(150);
assert.equal(await page.evaluate(() => electronicPracticeActive().answers["eq-ec2-1"]), "正确");

await page.evaluate(async () => { const q = questionById("eq-ec2-1"); q.stem = "修改后的题干（不应出现在当前练习）"; q.updatedAt = Date.now(); DB.put("questions", q); await DB.flush(); });
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
await page.evaluate(() => { ui.view = "qbank"; ui.qbankTab = "epractice"; render(); });
await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => electronicPracticeActive().answers["eq-ec2-1"]), "正确");
runnerText = await page.locator("#main").textContent();
assert.match(runnerText, /PN 结空间电荷区/);
assert.doesNotMatch(runnerText, /修改后的题干/);

await page.locator('[data-act="epNext"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="epOption"][data-v="B"]').click();
await page.locator('[data-act="epNext"]').click();
await page.waitForTimeout(100);
await page.locator("#epText").fill("4.3 mA");
await page.locator('[data-act="epSubmit"]').click();
await page.waitForTimeout(200);
const resultText = await page.locator("#main").textContent();
assert.match(resultText, /练习结果/);
assert.match(resultText, /已答 3/);
assert.match(resultText, /未答 0/);
assert.match(resultText, /自动判分正确率 67%/);
assert.match(resultText, /错题重做/);
assert.match(resultText, /薄弱知识点练习/);
assert.match(resultText, /PN 结空间电荷区/);
assert.doesNotMatch(resultText, /修改后的题干/);
const finished = await page.evaluate((id) => { const s = DB.get("quiz", id); return { submitted: s.submitted, answered: s.answered, objectiveTotal: s.objectiveTotal, correct: s.correct, wrongIds: s.wrongIds, markedIds: s.markedIds, elapsedMs: s.elapsedMs }; }, started.id);
assert.equal(finished.submitted, true);
assert.equal(finished.answered, 3);
assert.equal(finished.objectiveTotal, 3);
assert.equal(finished.correct, 2);
assert.deepEqual(finished.wrongIds, ["eq-ec2-2"]);
assert.deepEqual(finished.markedIds, ["eq-ec2-1"]);
assert.ok(finished.elapsedMs >= 0);
assert.equal(await page.evaluate((id) => { const s = DB.get("quiz", id); const t = s.submittedAt; submitElectronicPractice(s); return s.submittedAt === t; }, started.id), true);

const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.evaluate(async () => { await doExport(); }),
]);
const exported = JSON.parse(await readFile(await download.path(), "utf8"));
assert.ok(exported.docs.quiz.some(s => s.id === started.id && s.electronic && s.submitted && s.snapshots && s.results));
await page.evaluate(async (id) => { DB.del("quiz", id); await DB.flush(); }, started.id);
assert.equal(await page.evaluate((id) => !!DB.get("quiz", id), started.id), false);
await page.evaluate(async (json) => { await doImport(json); }, JSON.stringify(exported));
await page.waitForTimeout(250);
const restored = await page.evaluate((id) => { const s = DB.get("quiz", id); return s ? { submitted: s.submitted, correct: s.correct, objectiveTotal: s.objectiveTotal, answer: s.results["eq-ec2-1"].answer, marked: s.results["eq-ec2-1"].marked } : null; }, started.id);
assert.deepEqual(restored, { submitted: true, correct: 2, objectiveTotal: 3, answer: "正确", marked: true });

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic practice tests passed");
