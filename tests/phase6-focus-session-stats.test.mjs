// V1.6.44 专注时长统计修复：结束/重置/到点后（idleTimerMeta）会话标识 startedAt 不再残留；
// tmStart 在没有累计时长（非暂停恢复）时刷新 startedAt。
// 回归场景：上次会话结束后再开新会话并手动结束，本次时长必须完整入库（此前复用旧 startedAt
// 会被 saveSession 的去重整段丢弃，正计时每轮手动结束最容易暴露）；暂停恢复仍是同一会话，只存一条。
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
const todayStr = await page.evaluate(() => today());

// 0. 干净状态 + 模拟「上次会话残留」：acc=0 但 startedAt 是很久以前（修复前的实际用户状态）
await page.evaluate(() => {
  DB.put("meta", { id: "timer", mode: "up", subj: "math", running: false, acc: 0, startedAt: Date.now() - 86400000 });
  render();
});
await page.evaluate(() => go("focus"));
await page.waitForTimeout(300);

// 1. 全新开始（残留旧 startedAt）→ startedAt 必须刷新为现在
await page.evaluate(() => document.querySelector('[data-act="tmStart"]').click());
await page.waitForTimeout(300);
const t1 = await page.evaluate(() => timerState());
assert.ok(t1.running, "计时应在跑");
assert.ok(t1.startedAt > Date.now() - 15000, "新会话 startedAt 应被刷新，不复用残留旧值（修复点 1）");
const oldStartedAt = t1.startedAt;

// 2. 会话 1：伪造已跑 2 分钟 → 结束 → 入库 1 条（date=今天）
await page.evaluate(st => DB.put("meta", { ...st, id: "timer", since: Date.now() - 120000 }), t1);
await page.evaluate(() => document.querySelector('[data-act="tmStop"]').click());
await page.waitForTimeout(300);
const s1 = await page.evaluate(() => DB.all("sessions"));
assert.equal(s1.length, 1, "会话 1 应入库");
assert.equal(s1[0].date, todayStr, "会话 1 日期应为今天");
assert.equal(s1[0].minutes, 2, "会话 1 应记录 2 分钟");
assert.ok(await page.evaluate(() => !timerState().startedAt), "结束后 meta 不应残留 startedAt（修复点 2）");

// 3. 会话 2（关键回归）：再次开始并结束 → 必须成为第 2 条记录（修复前被 startedAt 去重吞掉）
await page.evaluate(() => document.querySelector('[data-act="tmStart"]').click());
await page.waitForTimeout(300);
const t2 = await page.evaluate(() => timerState());
assert.ok(t2.startedAt !== oldStartedAt, "第二次开始应是全新 startedAt");
await page.evaluate(st => DB.put("meta", { ...st, id: "timer", since: Date.now() - 180000 }), t2);
await page.evaluate(() => document.querySelector('[data-act="tmStop"]').click());
await page.waitForTimeout(300);
const s2 = await page.evaluate(() => DB.all("sessions"));
assert.equal(s2.length, 2, "会话 2 必须入库（此前正计时不统计的根因）");
assert.ok(s2.some(x => x.minutes === 3), "会话 2 应记录 3 分钟");
const dayTotal = await page.evaluate(ts => minutesByDay()[ts], todayStr);
assert.equal(dayTotal, 5, "统计聚合应为 2+3=5 分钟");

// 4. 暂停恢复：仍是同一会话（startedAt 保留），只新增 1 条且时长含暂停前累计
await page.evaluate(() => document.querySelector('[data-act="tmStart"]').click());
await page.waitForTimeout(300);
const t3 = await page.evaluate(() => timerState());
await page.evaluate(st => DB.put("meta", { ...st, id: "timer", since: Date.now() - 60000 }), t3);
await page.evaluate(() => document.querySelector('[data-act="tmPause"]').click());
await page.waitForTimeout(300);
const paused = await page.evaluate(() => timerState());
assert.ok(paused.acc >= 59900 && paused.acc <= 60500, "暂停应累计约 1 分钟，实际 " + paused.acc);
assert.ok(paused.startedAt, "暂停应保留 startedAt（同一会话）");
await page.evaluate(() => document.querySelector('[data-act="tmStart"]').click());
await page.waitForTimeout(300);
const resumed = await page.evaluate(() => timerState());
assert.equal(resumed.startedAt, paused.startedAt, "恢复不应刷新 startedAt（同一会话）");
await page.evaluate(st => DB.put("meta", { ...st, id: "timer", since: Date.now() - 60000 }), resumed);
await page.evaluate(() => document.querySelector('[data-act="tmStop"]').click());
await page.waitForTimeout(300);
const s3 = await page.evaluate(() => DB.all("sessions"));
assert.equal(s3.length, 3, "暂停恢复的会话应作为第 3 条入库");
const last = s3.sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0))[2];
assert.equal(last.minutes, 2, "恢复会话时长应为 1+1=2 分钟");
const dayTotal2 = await page.evaluate(ts => minutesByDay()[ts], todayStr);
assert.equal(dayTotal2, 7, "统计应为 5+2=7 分钟");

// 5. 正计时模式全链路（用户报告场景）：切 up → 开始 → 停 → 入库
await page.evaluate(() => {
  document.querySelector('[data-act="tmReset"]')?.click();
});
await page.waitForTimeout(250);
await page.locator('[data-act="tmMode"][data-m="up"]').click();
await page.waitForTimeout(250);
const upMode = await page.evaluate(() => timerState().mode);
assert.equal(upMode, "up", "应切到正计时");
await page.evaluate(() => document.querySelector('[data-act="tmStart"]').click());
await page.waitForTimeout(300);
const t5 = await page.evaluate(() => timerState());
await page.evaluate(st => DB.put("meta", { ...st, id: "timer", since: Date.now() - 240000 }), t5);
await page.evaluate(() => document.querySelector('[data-act="tmStop"]').click());
await page.waitForTimeout(300);
const s5 = await page.evaluate(() => DB.all("sessions"));
assert.equal(s5.length, 4, "正计时会话必须入库（用户报告场景）");
assert.ok(s5.some(x => x.minutes === 4), "正计时会话应记录 4 分钟");

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 focus session stats tests passed");
