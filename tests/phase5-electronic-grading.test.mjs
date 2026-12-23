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

const grading = await page.evaluate(() => {
  const calc = { type: "calc", answer: "4.3 mA", answerData: { kind: "calc", accepted: ["4.3 mA"], tolerance: 0.02 } };
  const multi = { type: "calc", answer: "I=2 A，U1=4 V，U2=6 V", answerData: { kind: "calc", accepted: ["I=2 A，U1=4 V，U2=6 V"], tolerance: 0.02 } };
  return {
    unit: calcAnswerCorrect(calc, "0.0043 A"),
    noUnit: calcAnswerCorrect(calc, "4.3"),
    tolerance: calcAnswerCorrect(calc, "4.35 mA"),
    outside: calcAnswerCorrect(calc, "4.5 mA"),
    multi: calcAnswerCorrect(multi, "2 A, 4 V, 6 V"),
    multiMissing: calcAnswerCorrect(multi, "2 A, 4 V"),
    fillAlt: isAnswerCorrect({ type: "fill", answer: "2 A|2.0 A" }, "2.0 A"),
    empty: isAnswerCorrect(calc, ""),
  };
});
assert.equal(grading.unit, true);
assert.equal(grading.noUnit, false);
assert.equal(grading.tolerance, true);
assert.equal(grading.outside, false);
assert.equal(grading.multi, true);
assert.equal(grading.multiMissing, false);
assert.equal(grading.fillAlt, true);
assert.equal(grading.empty, false);

await page.evaluate(() => { ui.qbankTab = "epractice"; render(); });
await page.locator("#epMode").selectOption("kp");
await page.locator("#epKp").selectOption("cs-ch-4-kp-5");
await page.locator("#epCount").fill("1");
await page.locator('[data-act="epStart"]').click();
await page.waitForTimeout(150);
const calcSession = await page.evaluate(() => electronicPracticeActive().id);
assert.match(await page.locator("#main").textContent(), /5 V 电源串联硅二极管/);
await page.locator("#epText").fill("0.0043 A");
await page.locator('[data-act="epSubmit"]').click();
await page.waitForTimeout(200);
let resultText = await page.locator("#main").textContent();
assert.match(resultText, /自动判分正确率 100%/);
assert.match(resultText, /查看逐题解析/);
assert.equal(await page.evaluate((id) => DB.get("quiz", id).correct, calcSession), 1);
assert.equal(await page.evaluate((id) => DB.get("quiz", id).objectiveTotal, calcSession), 1);
await page.locator('[data-act="epDetailStart"]').click();
await page.waitForTimeout(100);
let detailText = await page.locator("#main").textContent();
assert.match(detailText, /我的答案/);
assert.match(detailText, /正确答案/);
assert.match(detailText, /判分/);
assert.match(detailText, /公式与符号/);
assert.match(detailText, /Uon：二极管正向导通压降/);
assert.match(detailText, /完整步骤/);
assert.match(detailText, /确认硅二极管正向导通/);
assert.match(detailText, /单位换算/);
assert.match(detailText, /0\.7 V 与 5 V/);
assert.match(detailText, /常见错误/);
assert.match(detailText, /忘记减去二极管 0.7 V 压降/);
assert.match(detailText, /查看相关知识点/);

await page.locator('[data-act="epDetailBack"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="epNew"]').click();
await page.waitForTimeout(100);
await page.locator("#epMode").selectOption("all");
await page.locator("#epCount").fill("2");
await page.locator('[data-act="epStart"]').click();
await page.waitForTimeout(150);
await page.locator('[data-act="epOption"][data-v="C"]').click();
await page.locator('[data-act="epNext"]').click();
await page.waitForTimeout(100);
await page.locator("#epText").fill("2 A, 4 V, 6 V");
await page.locator('[data-act="epSubmit"]').click();
await page.waitForTimeout(200);
await page.locator('[data-act="epDetailStart"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /一个 12 V 电压源/);
await page.locator('[data-act="epDetailNext"]').click();
await page.waitForTimeout(100);
detailText = await page.locator("#main").textContent();
assert.match(detailText, /R1=2 Ω/);
assert.match(detailText, /U：总电压/);
assert.match(detailText, /1 kΩ=1000 Ω/);
assert.match(detailText, /I=2 A，U1=4 V，U2=6 V/);
await page.locator('[data-act="epDetailPrev"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /一个 12 V 电压源/);

await page.locator('[data-act="epDetailBack"]').click();
await page.waitForTimeout(100);
await page.locator('[data-act="epNew"]').click();
await page.waitForTimeout(100);
await page.locator("#epMode").selectOption("kp");
await page.locator("#epKp").selectOption("cs-ch-7-kp-2");
await page.locator("#epCount").fill("1");
await page.locator('[data-act="epStart"]').click();
await page.waitForTimeout(150);
const shortId = await page.evaluate(() => electronicPracticeActive().id);
await page.locator("#epText").fill("与门全1才1，或门有1就1，非门取反");
await page.locator('[data-act="epSubmit"]').click();
await page.waitForTimeout(200);
await page.locator('[data-act="epDetailStart"]').click();
await page.waitForTimeout(100);
assert.match(await page.locator("#main").textContent(), /待自评/);
await page.locator('[data-act="epSelfEval"][data-v="0"]').click();
await page.waitForTimeout(100);
let selfState = await page.evaluate((id) => { const s = DB.get("quiz", id); return { selfEval: s.results["eq-ec5-3"].selfEval, wrong: !!DB.get("qWrong", "eq-ec5-3"), inWrongIds: (s.wrongIds || []).includes("eq-ec5-3") }; }, shortId);
assert.deepEqual(selfState, { selfEval: false, wrong: true, inWrongIds: true });
await page.locator('[data-act="epSelfEval"][data-v="1"]').click();
await page.waitForTimeout(100);
selfState = await page.evaluate((id) => { const s = DB.get("quiz", id); const w = DB.get("qWrong", "eq-ec5-3"); return { selfEval: s.results["eq-ec5-3"].selfEval, inWrongIds: (s.wrongIds || []).includes("eq-ec5-3"), correctStreak: w ? w.correctStreak : 0 }; }, shortId);
assert.equal(selfState.selfEval, true);
assert.equal(selfState.inWrongIds, false);
assert.ok(selfState.correctStreak >= 1);

assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log("phase5 electronic grading tests passed");
