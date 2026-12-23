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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-5");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer }; }) };
});
assert.deepEqual(content.order, ["共射放大电路", "静态工作点", "动态分析", "共集电极放大电路", "共基极放大电路", "三种放大电路比较", "直流通路、交流通路与耦合旁路电容", "放大电路失真与工作点调整"]);
assert.equal(content.count, 74);
assert.ok(content.lessons.every(x => x.valid));
assert.match(content.lessons[0].answer, /160/);
assert.match(content.lessons[1].answer, /4\.85 V/);
assert.match(content.lessons[2].answer, /160/);
assert.match(content.lessons[3].answer, /2\.6 V/);
assert.match(content.lessons[4].answer, /2 V/);
assert.match(content.lessons[5].answer, /共射放大电路/);
assert.match(content.lessons[6].answer, /开路/);
assert.match(content.lessons[7].answer, /增大 RB/);

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-1"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /共射放大电路/);
assert.match(sheet, /输出与输入反相/);
assert.match(sheet, /答案：ΔUo = 2 V，\|Au\| = 200/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-2"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /直流负载线/);
assert.match(sheet, /6\.05 V/);
assert.match(sheet, /Q 点接近负载线中部/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-3"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /动态分析/);
assert.match(sheet, /\|Au\|=200/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-4"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /射极跟随器/);
assert.match(sheet, /Au ≈ 1/);
assert.match(sheet, /直流 UE≈4\.3 V/);
assert.match(sheet, /交流输出 uo≈2 mV/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-5"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /共基极放大电路/);
assert.match(sheet, /输出与输入同相/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-6"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /共射：/);
assert.match(sheet, /共集：/);
assert.match(sheet, /共基：/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-7"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /直流通路/);
assert.match(sheet, /交流通路/);
assert.match(sheet, /耦合电容/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-8"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /截止失真/);
assert.match(sheet, /饱和失真/);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-5-kp-1"]').click();
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
await page.locator("#ecLessonNote").fill("共射放大电路学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-5").kps.find(k => k.id === "cs-ch-5-kp-1"); return { status: DB.get("progress", "cs-ch-5-kp-1").status, favorite: k.favorite, note: k.note }; });
assert.deepEqual(persisted, { status: 3, favorite: true, note: "共射放大电路学习笔记" });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic amplifier lesson tests passed");
