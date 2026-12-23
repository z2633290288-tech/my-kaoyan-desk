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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-6");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer }; }) };
});
assert.deepEqual(content.order, ["运算放大器结构与符号", "理想运放", "虚短与虚断", "比例运算", "加减运算", "积分与微分", "反馈的基本概念", "反馈类型识别", "负反馈对放大电路的影响"]);
assert.equal(content.count, 74);
assert.ok(content.lessons.every(x => x.valid));
assert.match(content.lessons[0].answer, /10 V/);
assert.match(content.lessons[1].answer, /0 V/);
assert.match(content.lessons[2].answer, /-3 V/);
assert.match(content.lessons[3].answer, /10 V/);
assert.match(content.lessons[4].answer, /2 V/);
assert.match(content.lessons[5].answer, /-4 V/);
assert.match(content.lessons[6].answer, /10/);
assert.match(content.lessons[7].answer, /电压串联负反馈/);
assert.match(content.lessons[8].answer, /9\.09/);

const pages = [
  ["cs-ch-6-kp-5", /同相输入端/, /按理想公式为 100 V/],
  ["cs-ch-6-kp-1", /无穷大/, /u- ≈ 2 V/],
  ["cs-ch-6-kp-6", /虚短/, /uo = -4 V/],
  ["cs-ch-6-kp-2", /反相比例/, /uo = -5 V/],
  ["cs-ch-6-kp-3", /反相加法/, /uo = -3 V/],
  ["cs-ch-6-kp-4", /积分运算/, /输出变化约为 -1 V/],
  ["cs-ch-6-kp-7", /负反馈/, /Af ≈ 90\.9/],
  ["cs-ch-6-kp-8", /电压串联/, /电流串联负反馈/],
  ["cs-ch-6-kp-9", /Af = A \/ \(1 \+ AF\)/, /Af ≈ 18\.18/],
];
for (const [id, first, answer] of pages) {
  await page.locator(`[data-act="ecOpenLesson"][data-k="${id}"]`).click();
  const sheet = await page.locator(".sheet").textContent();
  assert.match(sheet, first, id);
  assert.match(sheet, answer, id);
  assert.equal(await page.locator(".lesson-svg svg").count(), 1, id);
  await page.locator('[data-act="close"]').first().click();
}

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-6-kp-5"]').click();
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
await page.locator("#ecLessonNote").fill("运算放大器学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-6").kps.find(k => k.id === "cs-ch-6-kp-5"); return { status: DB.get("progress", "cs-ch-6-kp-5").status, favorite: k.favorite, note: k.note }; });
assert.deepEqual(persisted, { status: 3, favorite: true, note: "运算放大器学习笔记" });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic op-amp lesson tests passed");
