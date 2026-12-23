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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-7");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer }; }) };
});
assert.deepEqual(content.order, ["数字信号与模拟信号", "进制转换", "二进制加减法", "原码、反码与补码", "逻辑门", "逻辑代数基本定律", "逻辑代数化简", "卡诺图基础", "逻辑电路与表达式转换"]);
assert.equal(content.count, 53);
assert.ok(content.lessons.every(x => x.valid));
assert.match(content.lessons[0].answer, /0 和 1/);
assert.match(content.lessons[1].answer, /22/);
assert.match(content.lessons[2].answer, /10000/);
assert.match(content.lessons[3].answer, /11111101/);
assert.match(content.lessons[4].answer, /与=1/);
assert.match(content.lessons[5].answer, /F = A/);
assert.match(content.lessons[6].answer, /A \+ B/);
assert.match(content.lessons[7].answer, /¬A/);
assert.match(content.lessons[8].answer, /或门/);

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-7-kp-1"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /45/);
assert.match(sheet, /101101/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-7-kp-2"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /真值表/);
assert.match(sheet, /与非/);
assert.match(sheet, /异或/);
assert.match(sheet, /答案：与=0，或=1/);
assert.equal(await page.locator(".sheet table").count(), 1);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-7-kp-6"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /原码/);
assert.match(sheet, /补码/);
assert.match(sheet, /11111011/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-7-kp-8"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /圈 1/);
assert.match(sheet, /F = 1/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-7-kp-2"]').click();
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
await page.locator("#ecLessonNote").fill("逻辑门学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-7").kps.find(k => k.id === "cs-ch-7-kp-2"); return { status: DB.get("progress", "cs-ch-7-kp-2").status, favorite: k.favorite, note: k.note }; });
assert.deepEqual(persisted, { status: 3, favorite: true, note: "逻辑门学习笔记" });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic digital lesson tests passed");
