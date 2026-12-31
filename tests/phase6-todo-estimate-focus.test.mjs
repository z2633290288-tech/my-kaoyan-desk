// V1.6.42 待办预计时长驱动专注计时：今日页 / 任何待办点「开始」箭头（todoPlay）时，
// 待办设了预计时长（estimateMin，1–600 分钟）→ 专注计时切到自定义倒计时（mode=custom）按预计时长计时；
// 没设预计 → 沿用当前模式（如番茄 25）；超范围 → 忽略。专注页环形倒计时与到点自动休息按该时长走。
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
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);

// 1. 待办设预计 45 分钟 → todoPlay 后计时器为 custom / 45 分钟，专注页显示「45 分钟」
await page.evaluate(() => {
  DB.put("todos", { id: "est45", title: "学习 1.1 映射与函数", subj: "math", date: today(), done: false, estimateMin: 45, priority: 0, pomos: 0, createdAt: Date.now(), updatedAt: Date.now() });
  DB.del("meta", "timer");
  render();
});
await page.evaluate(() => go("today"));
await page.waitForTimeout(300);
const played = await page.evaluate(() => {
  const btn = document.querySelector('[data-act="todoPlay"][data-id="est45"]');
  if (!btn) return "no-button";
  btn.click();
  return "ok";
});
assert.equal(played, "ok", "今日页待办应有开始按钮");
await page.waitForTimeout(400);
const t1 = await page.evaluate(() => timerState());
assert.equal(t1.todoId, "est45", "计时器应绑定待办");
assert.equal(t1.mode, "custom", "设了预计时长应切到自定义模式");
assert.equal(t1.customMin, 45, "自定义时长应为预计的 45 分钟");
assert.equal(t1.running, true, "计时应在跑");
assert.equal(await page.evaluate(() => tDur(tState())), 45 * 60000, "tDur 应为 45 分钟");
const label = await page.evaluate(() => modeLabel(tState()));
assert.equal(label, "45 分钟", "专注页模式标签应显示 45 分钟");

// 2. 没设预计的待办 → 沿用当前模式（番茄 25）
await page.evaluate(() => {
  const t = timerState();
  DB.put("meta", { ...t, id: "timer", running: false, acc: 0, mode: "p25", customMin: 45 });
  DB.put("todos", { id: "est0", title: "没设预计的任务", subj: "eng", date: today(), done: false, priority: 0, pomos: 0, createdAt: Date.now(), updatedAt: Date.now() });
  render();
});
await page.evaluate(() => go("today"));
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('[data-act="todoPlay"][data-id="est0"]').click());
await page.waitForTimeout(400);
const t2 = await page.evaluate(() => timerState());
assert.equal(t2.mode, "p25", "没设预计应沿用当前模式");
assert.equal(t2.todoId, "est0", "计时器应绑定新待办");
await page.evaluate(() => go("focus"));
await page.waitForTimeout(250);
await page.locator('[data-act="tmStop"]').click();
await page.waitForTimeout(250);

// 3. 预计超上限（>600 分钟）→ 忽略，沿用当前模式
await page.evaluate(() => {
  const t = timerState();
  DB.put("meta", { ...t, id: "timer", running: false, acc: 0, mode: "p45" });
  DB.put("todos", { id: "estBig", title: "预计超大", subj: "math", date: today(), done: false, estimateMin: 720, priority: 0, pomos: 0, createdAt: Date.now(), updatedAt: Date.now() });
  render();
});
await page.evaluate(() => go("today"));
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('[data-act="todoPlay"][data-id="estBig"]').click());
await page.waitForTimeout(400);
const t3 = await page.evaluate(() => timerState());
assert.equal(t3.mode, "p45", "预计超上限应忽略并沿用当前模式");

// 4. 编辑弹层的预计时长输入框保存后反映到待办（wtSave 走 estimateMin）
await page.locator('[data-act="tmStop"]').click();
await page.waitForTimeout(250);
await page.evaluate(() => go("today"));
await page.waitForTimeout(300);
await page.evaluate(() => { document.querySelector('[data-act="wtEdit"][data-id="est45"]').click(); });
await page.waitForSelector("#sheet .sheet");
await page.waitForTimeout(250);
await page.fill("#wtEstimate", "30");
await page.locator('[data-act="wtSave"]').click();
await page.waitForTimeout(350);
const savedEst = await page.evaluate(() => DB.get("todos", "est45").estimateMin);
assert.equal(savedEst, 30, "编辑弹层应能改预计时长");

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 todo estimate focus tests passed");
