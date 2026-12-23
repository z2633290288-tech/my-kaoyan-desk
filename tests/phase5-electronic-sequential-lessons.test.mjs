// Requires: npm install --no-save playwright && npx playwright install chromium
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

function parsePoints(text) {
  return text.trim().split(/\s+/).map(p => p.split(",").map(Number));
}
function sampleY(points, x) {
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [x2, y2] = points[i + 1];
    if (y1 === y2 && x >= Math.min(x1, x2) && x <= Math.max(x1, x2)) return y1;
  }
  throw new Error("未找到采样点 " + x);
}
function level(points, x) {
  const ys = points.map(p => p[1]);
  const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
  return sampleY(points, x) < mid ? 1 : 0;
}
function transitions(points) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i], [, y2] = points[i + 1];
    if (y1 !== y2) out.push({ x: x1, from: y1, to: y2 });
  }
  return out;
}
function stateSequence(waves) {
  return [140, 210, 280, 360, 420, 490, 560, 640].map(x =>
    `${level(waves[3], x)}${level(waves[2], x)}${level(waves[1], x)}`);
}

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
  const c = knowledgeTree("cs").chapters.find(x => x.id === "cs-ch-9");
  return { order: c.kps.map(k => k.name), count: DB.all("electronicLessons").length, lessons: c.kps.map(k => { const x = electronicLesson(k.id); return { title: x.title, valid: isElectronicLessonValid(x, k.id), answer: x.practice.answer }; }) };
});
assert.deepEqual(content.order, ["时序逻辑基础与时钟", "RS触发器", "D触发器", "JK触发器", "T触发器与触发器比较", "寄存器基本概念与并行寄存器", "移位寄存器与寄存器应用", "计数器", "二进制与异步计数器", "同步与十进制计数器", "模N计数器与计数时序图"]);
assert.equal(content.count, 74);
assert.ok(content.lessons.every(x => x.valid));
assert.match(content.lessons[0].answer, /20 ns/);
assert.match(content.lessons[1].answer, /Q\+=0/);
assert.match(content.lessons[2].answer, /Q\+=0/);
assert.match(content.lessons[3].answer, /Q\+=0/);
assert.match(content.lessons[4].answer, /Q\+=1/);
assert.match(content.lessons[5].answer, /Q3Q2Q1Q0=0111/);
assert.match(content.lessons[6].answer, /0101/);
assert.match(content.lessons[7].answer, /10 个状态/);
assert.match(content.lessons[8].answer, /111/);
assert.match(content.lessons[9].answer, /2 kHz/);
assert.match(content.lessons[10].answer, /1 kHz/);

const pages = [
  ["cs-ch-9-kp-5", /T = 1 \/ f/, /0\.1 μs/],
  ["cs-ch-9-kp-1", /禁止/, /Q\+ = 1/],
  ["cs-ch-9-kp-2", /上升沿/, /Q\+ = 1/],
  ["cs-ch-9-kp-3", /翻转/, /Q\+ = 1/],
  ["cs-ch-9-kp-6", /Q\+ = Q ⊕ T/, /Q\+ = 1/],
  ["cs-ch-9-kp-7", /并行/, /Q3Q2Q1Q0 = 1010/],
  ["cs-ch-9-kp-8", /移位/, /0110/],
  ["cs-ch-9-kp-4", /模/, /8 个状态/],
  ["cs-ch-9-kp-9", /异步/, /101/],
  ["cs-ch-9-kp-10", /同步/, /0000/],
  ["cs-ch-9-kp-11", /模 N/, /000/],
];
for (const [id, first, answer] of pages) {
  await page.locator(`[data-act="ecOpenLesson"][data-k="${id}"]`).click();
  const sheet = await page.locator(".sheet").textContent();
  assert.match(sheet, first, id);
  assert.match(sheet, answer, id);
  assert.equal(await page.locator(".sheet table").count(), 1, id);
  assert.equal(await page.locator(".lesson-svg svg").count(), 1, id);
  await page.locator('[data-act="close"]').first().click();
}

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-9-kp-1"]').click();
let extra = await page.locator(".sheet").textContent();
assert.match(extra, /高电平有效/);
assert.match(extra, /锁存器/);
assert.match(extra, /边沿触发/);
assert.match(extra, /保持/);
assert.match(extra, /置位/);
assert.match(extra, /复位/);
assert.match(extra, /禁止/);
assert.match(await page.locator(".sheet table").innerText(), /保持[\s\S]*复位[\s\S]*置位[\s\S]*禁止/);
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-9-kp-9"]').click();
extra = await page.locator(".sheet").textContent();
assert.match(extra, /Q0/);
assert.match(extra, /Q1/);
assert.match(extra, /Q2/);
assert.match(extra, /逐级/);
assert.match(extra, /CP/);
assert.match(extra, /每 2 个脉冲/);
assert.match(extra, /每 4 个脉冲/);
assert.match(extra, /下降沿/);
const asyncWavePoints = await page.evaluate(() => [...document.querySelectorAll(".lesson-svg svg polyline")].map(p => p.getAttribute("points")));
const asyncWaves = asyncWavePoints.map(parsePoints);
const expectedStates = ["001", "010", "011", "100", "101", "110", "111", "000"];
assert.deepEqual(stateSequence(asyncWaves), expectedStates);
const asyncRising = transitions(asyncWaves[0]).filter(t => t.to < t.from).map(t => t.x);
assert.deepEqual(transitions(asyncWaves[1]).map(t => t.x), asyncRising);
const asyncQ0Fall = transitions(asyncWaves[1]).filter(t => t.to > t.from).map(t => t.x);
const asyncQ1 = transitions(asyncWaves[2]).map(t => t.x);
assert.deepEqual(asyncQ1, asyncQ0Fall.map(x => x + 10));
const asyncQ1Fall = transitions(asyncWaves[2]).filter(t => t.to > t.from).map(t => t.x);
const asyncQ2 = transitions(asyncWaves[3]).map(t => t.x);
assert.deepEqual(asyncQ2, asyncQ1Fall.map(x => x + 10));
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-9-kp-10"]').click();
extra = await page.locator(".sheet").textContent();
assert.match(extra, /Q0、Q1、Q2/);
assert.match(extra, /同时/);
assert.match(extra, /公共时钟/);
assert.match(extra, /每 2 个脉冲/);
assert.match(extra, /每 4 个脉冲/);
const syncWavePoints = await page.evaluate(() => [...document.querySelectorAll(".lesson-svg svg polyline")].map(p => p.getAttribute("points")));
const syncWaves = syncWavePoints.map(parsePoints);
assert.deepEqual(stateSequence(syncWaves), expectedStates);
const syncRising = transitions(syncWaves[0]).filter(t => t.to < t.from).map(t => t.x);
assert.deepEqual(transitions(syncWaves[1]).map(t => t.x), syncRising);
const syncQTransitions = [syncWaves[1], syncWaves[2], syncWaves[3]].flatMap(w => transitions(w).map(t => t.x));
assert.ok(syncQTransitions.every(x => syncRising.includes(x)));
await page.locator('[data-act="close"]').first().click();

await page.locator('[data-act="ecOpenLesson"][data-k="cs-ch-9-kp-1"]').click();
await page.locator('[data-act="ecSetMastery"][data-v="3"]').click();
await page.waitForTimeout(80);
await page.locator('[data-act="ecToggleFavorite"]').click();
await page.waitForTimeout(80);
await page.locator("#ecLessonNote").fill("触发器学习笔记");
await page.locator('[data-act="ecSaveLessonNote"]').click();
await page.waitForTimeout(80);
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false);
await page.locator('[data-act="close"]').first().click();

await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(450);
const persisted = await page.evaluate(() => { const k = knowledgeTree("cs").chapters.find(c => c.id === "cs-ch-9").kps.find(k => k.id === "cs-ch-9-kp-1"); return { status: DB.get("progress", "cs-ch-9-kp-1").status, favorite: k.favorite, note: k.note }; });
assert.deepEqual(persisted, { status: 3, favorite: true, note: "触发器学习笔记" });
assert.deepEqual(errors, []);

await browser.close();
server.close();
console.log("phase5 electronic sequential lesson tests passed");
