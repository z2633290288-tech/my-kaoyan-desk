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

await page.evaluate(() => { ui.qbankTab = "epractice"; render(); });
await page.locator("#epMode").selectOption("kp");
await page.locator("#epKp").selectOption("cs-ch-3-kp-4");
await page.locator("#epCount").fill("1");
await page.locator('[data-act="epStart"]').click();
await page.waitForTimeout(150);
await page.locator("#epText").fill("9 mA");
await page.locator('[data-act="epSubmit"]').click();
await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => DB.get("qWrong", "eq-ec2-3").wrongCount), 1);
assert.equal(await page.evaluate(() => DB.get("qWrong", "eq-ec2-3").history.length), 1);

for (let i = 0; i < 2; i++) {
  await page.evaluate(() => { startElectronicPractice("wrong", {}); });
  await page.waitForTimeout(150);
  assert.match(await page.locator("#main").textContent(), /5 V 电源串联硅二极管/);
  await page.locator("#epText").fill("0.0043 A");
  await page.locator('[data-act="epSubmit"]').click();
  await page.waitForTimeout(200);
}
const streak = await page.evaluate(() => { const w = DB.get("qWrong", "eq-ec2-3"); return { wrongCount: w.wrongCount, correctStreak: w.correctStreak, correctCount: w.correctCount, canMaster: w.canMaster, history: w.history.length, marked: !!w.marked }; });
assert.deepEqual(streak, { wrongCount: 1, correctStreak: 2, correctCount: 2, canMaster: true, history: 3, marked: false });

await page.evaluate(async () => {
  markWrong(questionById("eq-ec2-1"), "正确", "test");
  markWrong(questionById("eq-ec2-1"), "正确", "test");
  qWrongAddManual(questionById("eq-ec4-1"));
  await DB.flush();
});
const modes = await page.evaluate(() => ({
  wrong: selectElectronicPracticeQuestions("wrong", {}).map(q => q.id),
  repeat: selectElectronicPracticeQuestions("wrongRepeat", {}).map(q => q.id),
  marked: selectElectronicPracticeQuestions("wrongMarked", {}).map(q => q.id),
  weak: selectElectronicPracticeQuestions("weak", {}).map(q => q.id),
  filterCount: (() => { const old = { ...ui }; ui.qwSubj = "cs"; ui.qwKp = "cs-ch-3-kp-4"; ui.qwWrongCount = "all"; ui.qwFilter = "all"; const n = qWrongFiltered().map(x => x.id); Object.assign(ui, old); return n; })(),
  repeatFilter: (() => { const old = { ...ui }; ui.qwSubj = "cs"; ui.qwKp = "all"; ui.qwWrongCount = "2"; ui.qwFilter = "all"; const n = qWrongFiltered().map(x => x.id); Object.assign(ui, old); return n; })(),
  sorted: qWrongRecords().every((w, i, a) => i === 0 || (a[i - 1].lastWrongAt || 0) >= (w.lastWrongAt || 0)),
}));
assert.ok(modes.wrong.includes("eq-ec2-3") && modes.wrong.includes("eq-ec2-1") && modes.wrong.includes("eq-ec4-1"));
assert.deepEqual(modes.repeat, ["eq-ec2-1"]);
assert.deepEqual(modes.marked, ["eq-ec4-1"]);
assert.ok(modes.weak.includes("eq-ec2-3"));
assert.deepEqual(modes.filterCount, ["eq-ec2-3"]);
assert.deepEqual(modes.repeatFilter, ["eq-ec2-1"]);
assert.equal(modes.sorted, true);

await page.evaluate(() => { ui.qbankTab = "wrong"; ui.qwSubj = "cs"; render(); });
await page.waitForTimeout(150);
let wrongText = await page.locator("#main").textContent();
assert.match(wrongText, /练习反复做错/);
assert.match(wrongText, /练习标记不会/);
assert.match(wrongText, /连续答对 2 次，可标记为已掌握/);
assert.match(wrongText, /答题记录（3）/);
assert.match(wrongText, /知识点/);
assert.match(wrongText, /错误次数/);

const originalStem = await page.evaluate(() => questionById("eq-ec2-3").stem);
await page.evaluate(async () => { const q = questionById("eq-ec2-3"); q.stem = "修改后的错题题干"; q.updatedAt = Date.now(); DB.put("questions", q); await DB.flush(); });
const snapshotText = await page.evaluate(() => qWrongRecords().find(x => x.id === "eq-ec2-3").q.stem);
assert.equal(snapshotText, originalStem);
await page.evaluate(async (stem) => { const q = questionById("eq-ec2-3"); q.stem = stem; q.updatedAt = Date.now(); DB.put("questions", q); await DB.flush(); }, originalStem);

await page.evaluate(async () => { DB.del("qWrong", "eq-ec4-1"); await DB.flush(); });
assert.equal(await page.evaluate(() => !!DB.get("qWrong", "eq-ec4-1")), false);
await page.evaluate(() => { qWrongAddManual(questionById("eq-ec4-1")); });
assert.equal(await page.evaluate(() => !!DB.get("qWrong", "eq-ec4-1")), true);

const [download] = await Promise.all([
  page.waitForEvent("download"),
  page.evaluate(async () => { await doExport(); }),
]);
const exported = JSON.parse(await readFile(await download.path(), "utf8"));
const exportedWrong = exported.docs.qWrong.find(w => w.id === "eq-ec2-3");
assert.ok(exportedWrong && exportedWrong.history.length === 3 && exportedWrong.correctStreak === 2);
await page.evaluate(async () => { DB.del("qWrong", "eq-ec2-3"); await DB.flush(); });
assert.equal(await page.evaluate(() => !!DB.get("qWrong", "eq-ec2-3")), false);
await page.evaluate(async (json) => { await doImport(json); }, JSON.stringify(exported));
await page.waitForTimeout(250);
const restored = await page.evaluate(() => { const w = DB.get("qWrong", "eq-ec2-3"); return w ? { wrongCount: w.wrongCount, correctStreak: w.correctStreak, history: w.history.length, canMaster: w.canMaster } : null; });
assert.deepEqual(restored, { wrongCount: 1, correctStreak: 2, history: 3, canMaster: true });

await page.evaluate(() => { ui.qbankTab = "wrong"; ui.qwSubj = "cs"; render(); });
await page.locator('[data-act="qWrongSetMastery"][data-id="eq-ec2-3"][data-v="3"]').click();
await page.waitForTimeout(100);
assert.equal(await page.evaluate(() => DB.get("qWrong", "eq-ec2-3").mastered), true);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 electronic wrong review tests passed");
