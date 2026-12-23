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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-8");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer, table: Array.isArray(x.truthTable) }; }) };
});
assert.deepEqual(content.order, ["组合逻辑电路特点与设计", "组合逻辑分析", "编码器与译码器", "二进制编码器与优先编码器", "二进制译码器与3线-8线译码器", "七段数码显示译码器", "数据选择器", "4选1与8选1数据选择器", "数据分配器", "用数据选择器实现逻辑函数"]);
assert.equal(content.count, 63);
assert.ok(content.lessons.every(x => x.valid && x.table));
assert.match(content.lessons[0].answer, /先列真值表/);
assert.match(content.lessons[1].answer, /Y=0/);
assert.match(content.lessons[2].answer, /Y1=1/);
assert.match(content.lessons[3].answer, /Y1Y0=01/);
assert.match(content.lessons[4].answer, /Y2=1/);
assert.match(content.lessons[5].answer, /a～g 全部点亮/);
assert.match(content.lessons[6].answer, /Y=I0/);
assert.match(content.lessons[7].answer, /Y=I3/);
assert.match(content.lessons[8].answer, /Y1=D/);
assert.match(content.lessons[9].answer, /D0=0、D1=0、D2=0、D3=1/);

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-8-kp-4"]').click();
let sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /真值表/);
assert.match(sheet, /Y = AB \+ AC \+ BC/);
assert.equal(await page.locator(".sheet table").count(), 1);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

const extraPages = [
  ["cs-ch-8-kp-1", /组合逻辑分析/, /Y 在 C=1 或 AB=1/],
  ["cs-ch-8-kp-2", /编码器与译码器/, /答案：Y2=1/],
  ["cs-ch-8-kp-3", /数据选择器/, /答案：Y = I1/],
  ["cs-ch-8-kp-5", /优先编码器/, /编码输出 Y1Y0=10/],
  ["cs-ch-8-kp-7", /共阴极/, /数字 5/],
  ["cs-ch-8-kp-9", /数据分配器/, /答案：Y2 = D/],
];
for (const [id, first, answer] of extraPages) {
  await page.locator(`[data-act="ecOpenLesson"][data-k="${id}"]`).click();
  const text = await page.locator(".sheet").textContent();
  assert.match(text, first, id);
  assert.match(text, answer, id);
  assert.equal(await page.locator(".sheet table").count(), 1, id);
  assert.equal(await page.locator(".lesson-svg svg").count(), 1, id);
  await page.locator('[data-act="close"]').first().click();
}

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-8-kp-6"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /3 线-8 线译码器/);
assert.match(sheet, /答案：Y5=1/);
assert.equal(await page.locator(".sheet table").count(), 1);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-8-kp-8"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /4 选 1/);
assert.match(sheet, /8 选 1/);
assert.match(sheet, /答案：Y = I2/);
assert.equal(await page.locator(".sheet table").count(), 1);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-8-kp-10"]').click();
sheet = await page.locator(".sheet").textContent();
assert.match(sheet, /F=A⊕B/);
assert.match(sheet, /D0=0，D1=1，D2=1，D3=0/);
assert.equal(await page.locator(".sheet table").count(), 1);
assert.equal(await page.locator(".lesson-svg svg").count(), 1);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-8-kp-6"]').click();
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
await page.locator("#ecLessonNote").fill("组合逻辑学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-8").kps.find(k => k.id === "cs-ch-8-kp-6"); return { status: DB.get("progress", "cs-ch-8-kp-6").status, favorite: k.favorite, note: k.note }; });
assert.deepEqual(persisted, { status: 3, favorite: true, note: "组合逻辑学习笔记" });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic combinational lesson tests passed");
