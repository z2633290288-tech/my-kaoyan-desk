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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-3");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer }; }) };
});
assert.deepEqual(content.order, ["导体、绝缘体与半导体", "本征半导体", "载流子的运动与温度影响", "杂质半导体", "PN结", "PN结的偏置与伏安特性"]);
assert.equal(content.count, 53);
assert.ok(content.lessons.every(x => x.valid));
assert.match(content.lessons[0].answer, /橡胶/);
assert.match(content.lessons[1].answer, /自由电子浓度/);
assert.match(content.lessons[2].answer, /扩散/);
assert.match(content.lessons[3].answer, /空穴/);
assert.match(content.lessons[4].answer, /N 区指向 P 区/);
assert.match(content.lessons[5].answer, /反向偏置/);

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-3-kp-4"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /导体容易导电/);
assert.match(sheet, /导体 > 半导体 > 绝缘体/);
assert.match(sheet, /答案：铜主要导电/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-3-kp-3"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /空间电荷区/);
assert.match(sheet, /答案：扩散和漂移达到动态平衡/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-3-kp-6"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /正向偏置/);
assert.match(sheet, /反向偏置/);
assert.match(sheet, /反向击穿/);
assert.match(sheet, /答案：正向偏置，二极管导通/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="ecToggleAnswer"]').click();
await page.waitForTimeout(80);
assert.match(await page.locator(".sheet").textContent(), /答案：反向偏置，二极管截止/);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic semiconductor lesson tests passed");
