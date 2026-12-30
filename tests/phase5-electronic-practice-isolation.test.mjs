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
  DB.put("questions", { id: "iso-math", subj: "math", type: "single", chapter: "函数、极限与连续", kp: "极限", difficulty: "basic", stem: "普通刷题隔离测试题", options: ["选项A", "选项B"], answer: "A", analysis: "普通刷题解析", source: "自编题", favorite: false, createdAt: Date.now(), updatedAt: Date.now() });
  await DB.flush();
  ui.view = "qbank"; ui.qbankTab = "electronic"; render();
});
await page.waitForTimeout(300);
const ids = await page.evaluate(async () => {
  const ep = startElectronicPractice("kp", { kpId: "cs-ch-14-kp-1", count: 1 });
  const ordinary = startQuizWithQuestions([questionById("iso-math")], "sequence", "普通刷题隔离测试");
  const epAfterOrdinaryStart = DB.get("quiz", ep.id);
  return { epId: ep.id, ordinaryId: ordinary.id, epAbandonedAfterOrdinaryStart: !!epAfterOrdinaryStart.abandoned, epQuestionId: ep.questionIds[0] };
});
assert.equal(ids.epAbandonedAfterOrdinaryStart, false);

await page.evaluate(async ({ epId, ordinaryId, epQuestionId }) => {
  const ep = DB.get("quiz", epId);
  ep.answers[epQuestionId] = "101101";
  ep.updatedAt = Date.now();
  DB.put("quiz", ep);
  submitElectronicPractice(ep);
  const ordinary = DB.get("quiz", ordinaryId);
  ordinary.answers["iso-math"] = "A";
  ordinary.updatedAt = Date.now();
  DB.put("quiz", ordinary);
  submitQuiz(ordinary);
  await DB.flush();
}, ids);

const isolation = await page.evaluate(({ epId, ordinaryId }) => ({
  ordinarySessions: quizSessions().map(s => s.id),
  stats: quizStats(),
  ordinary: DB.get("quiz", ordinaryId),
  electronic: DB.get("quiz", epId),
  electronicSubmittedCount: DB.all("quiz").filter(s => s.electronic && s.submitted).length,
}), ids);
assert.deepEqual(isolation.ordinarySessions, [ids.ordinaryId]);
assert.equal(isolation.stats.total, 1);
assert.equal(isolation.stats.bySubj.math.total, 1);
assert.equal(isolation.stats.bySubj.cs.total, 0);
assert.equal(isolation.stats.todayTotal, 1);
assert.equal(isolation.ordinary.submitted, true);
assert.equal(isolation.ordinary.electronic, undefined);
assert.equal(isolation.electronic.submitted, true);
assert.equal(isolation.electronic.electronic, true);
assert.equal(isolation.electronicSubmittedCount, 1);

await page.evaluate((epId) => { ui.epResultId = epId; ui.qbankTab = "epractice"; render(); }, ids.epId);
await page.waitForTimeout(150);
assert.match(await page.locator("#main").textContent(), /练习结果/);
assert.match(await page.locator("#main").textContent(), /已答 1/);
assert.doesNotMatch(await page.locator("#main").textContent(), /普通刷题隔离测试/);

const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.evaluate(async () => { await doExport(); }),
]);
const exported = JSON.parse(await readFile(await download.path(), "utf8"));
assert.ok(exported.docs.quiz.some(s => s.id === ids.epId && s.electronic && s.submitted));
assert.ok(exported.docs.quiz.some(s => s.id === ids.ordinaryId && !s.electronic && s.submitted));
await page.evaluate(async (epId) => { DB.del("quiz", epId); await DB.flush(); }, ids.epId);
assert.equal(await page.evaluate((id) => !!DB.get("quiz", id), ids.epId), false);
await page.evaluate(async (json) => { await doImport(json); }, JSON.stringify(exported));
await page.waitForTimeout(250);
const restored = await page.evaluate(({ epId, ordinaryId }) => ({
  ep: DB.get("quiz", epId),
  ordinary: DB.get("quiz", ordinaryId),
  ordinarySessions: quizSessions().map(s => s.id),
  stats: quizStats(),
}), ids);
assert.equal(restored.ep.submitted, true);
assert.equal(restored.ep.electronic, true);
assert.equal(restored.ordinary.submitted, true);
assert.deepEqual(restored.ordinarySessions, [ids.ordinaryId]);
assert.equal(restored.stats.total, 1);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 electronic practice isolation tests passed");
