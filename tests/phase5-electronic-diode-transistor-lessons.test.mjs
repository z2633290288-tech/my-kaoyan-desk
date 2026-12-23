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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-4");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer }; }) };
});
assert.deepEqual(content.order, ["二极管结构、符号与模型", "二极管伏安特性", "二极管应用", "二极管整流电路", "稳压二极管与限幅钳位", "三极管结构与类型", "三极管电流关系", "三极管工作状态", "三极管放大原理与静态工作点", "三极管基本偏置电路"]);
assert.equal(content.count, 63);
assert.ok(content.lessons.every(x => x.valid));
assert.match(content.lessons[0].answer, /4\.89 mA/);
assert.match(content.lessons[1].answer, /5\.3 mA/);
assert.match(content.lessons[2].answer, /续流通路/);
assert.match(content.lessons[3].answer, /4\.5 V/);
assert.match(content.lessons[4].answer, /6\.2 V/);
assert.match(content.lessons[5].answer, /向内/);
assert.match(content.lessons[6].answer, /2\.4 mA/);
assert.match(content.lessons[7].answer, /截止区/);
assert.match(content.lessons[8].answer, /6 V/);
assert.match(content.lessons[9].answer, /4\.15 mA/);

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-4-kp-5"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /理想二极管/);
assert.match(sheet, /0\.7 V/);
assert.match(sheet, /答案：I ≈ 4\.3 mA/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-4-kp-6"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /半波整流/);
assert.match(sheet, /桥式整流/);
assert.match(sheet, /答案：Uo ≈ 9 V/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-4-kp-8"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /NPN/);
assert.match(sheet, /PNP/);
assert.match(sheet, /发射极/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-4-kp-4"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /截止区/);
assert.match(sheet, /放大区/);
assert.match(sheet, /饱和区/);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-4-kp-9"]').click();
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
await page.locator("#ecLessonNote").fill("三极管放大学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => DB.get("progress", "cs-ch-4-kp-9").status), 3);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-4").kps.find(k => k.id === "cs-ch-4-kp-9"); return { status: DB.get("progress", "cs-ch-4-kp-9").status, favorite: k.favorite, note: k.note }; });
assert.deepEqual(persisted, { status: 3, favorite: true, note: "三极管放大学习笔记" });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic diode transistor lesson tests passed");
