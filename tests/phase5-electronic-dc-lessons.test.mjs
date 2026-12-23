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
await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "", major: "电子信息工程" }); applyMode("zsb"); await DB.flush(); ui.view = "electronic"; render(); });
const content = await page.evaluate(() => {
  const ids = ["cs-ch-2-kp-1", "cs-ch-2-kp-6", "cs-ch-2-kp-2", "cs-ch-2-kp-3", "cs-ch-2-kp-4", "cs-ch-2-kp-5"];
  return ids.map(id => { const x = electronicLesson(id); return { id, title: x.title, valid: isElectronicLessonValid(x, id), example: x.example.question, answer: x.practice.answer }; });
});
assert.deepEqual(content.map(x => x.title), ["基尔霍夫电流定律（KCL）", "基尔霍夫电压定律（KVL）", "节点电压法", "网孔电流法", "叠加定理", "戴维南定理"]);
assert.ok(content.every(x => x.valid));
assert.match(content[0].answer, /3 A/);
assert.match(content[1].answer, /2 A/);
assert.match(content[2].answer, /6 V/);
assert.match(content[3].answer, /I1 = 5 A/);
assert.match(content[4].answer, /3 A/);
assert.match(content[5].answer, /0.75 A/);

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-2-kp-1"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /理解支路|三条或更多支路/);
assert.match(sheet, /ΣI入 = ΣI出/);
assert.match(sheet, /3 A 电流流入/);
assert.match(sheet, /答案：I = 2 A/);
assert.match(sheet, /显示答案与解析/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="ecToggleAnswer"]').click();
await page.waitForTimeout(80);
assert.match(await page.locator(".sheet").textContent(), /5 = 2 \+ I/);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-2-kp-6"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /ΣU = 0/);
assert.match(sheet, /答案：I = 2 A，U1 = 4 V，U2 = 8 V/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-2-kp-2"]').click();
assert.match(await page.locator(".sheet").textContent(), /VA = 8 V/);
await page.locator('[data-act="close"]').first().click();
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-2-kp-3"]').click();
assert.match(await page.locator(".sheet").textContent(), /I1 = 3.75 A/);
await page.locator('[data-act="close"]').first().click();
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-2-kp-4"]').click();
assert.match(await page.locator(".sheet").textContent(), /I = 5 A/);
await page.locator('[data-act="close"]').first().click();
await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-2-kp-5"]').click();
assert.match(await page.locator(".sheet").textContent(), /Uoc = 6 V/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic dc lesson tests passed");
