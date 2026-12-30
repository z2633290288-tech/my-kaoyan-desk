// V1.6.25 专注到点提醒 + 休息倒计时：
// 1) 专注倒计时到点后自动进入休息倒计时页面，显示「专注完成于 HH:MM」「休息到 HH:MM」；
// 2) 到点响铃多轮（3 轮）+ 震动 + 休息结束再响 2 轮，结束页显示「休息结束于 HH:MM」；
// 3) 专注页空闲时可手动开始 5 / 10 / 15 分钟休息，休息中可 +5 分钟、提前结束；休息不写入学习记录；
// 4) 刷新后休息倒计时继续；超过时限/跨天的陈旧休息提示在启动时清理；提前完成专注不打断用户（不自动切休息）。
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

const sleep = ms => new Promise(r => setTimeout(r, ms));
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
// 用可计数的 chime / vibrate 替身，验证闹铃轮数（不实际发声）
await page.evaluate(() => {
  window.__chimes = []; window.__vibes = [];
  window.chime = function (soft) { window.__chimes.push(!!soft); };
  try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: function (p) { if (p !== 0 && p !== "0") window.__vibes.push(JSON.stringify(p)); return true; } }); } catch (e) {}
});
await page.evaluate(() => go("focus"));
await page.waitForSelector(".mode");

// ---------- 1. 普通专注页：模式不变 + 手动休息入口 ----------
const init = await page.evaluate(() => ({
  modes: [...document.querySelectorAll(".mode button")].map(b => b.textContent.trim()),
  quick: [...document.querySelectorAll(".rest-quick button")].map(b => b.textContent.trim()),
  quickVisible: !!document.querySelector(".rest-quick") && document.querySelector(".rest-quick").offsetHeight > 0,
  rest: DB.get("meta", "rest") || null,
}));
assert.deepEqual(init.modes, ["番茄 25", "45 分钟", "60 分钟", "正计时", "自定义"]);
assert.deepEqual(init.quick, ["5 分钟", "10 分钟", "15 分钟"]);
assert.equal(init.quickVisible, true);
assert.equal(init.rest, null);

// ---------- 2. 手动开始 10 分钟休息 → 休息页 ----------
await page.click('[data-act="restStart"][data-m="10"]');
await page.waitForSelector(".rest-panel");
let st = await page.evaluate(() => {
  const r = DB.get("meta", "rest") || {}, t = DB.get("meta", "timer") || {};
  const n = document.querySelector(".focus-normal");
  return { r, pref: DB.get("meta", "restPref"), kicker: document.querySelector(".rest-kicker")?.textContent, info: document.querySelector(".rest-info")?.textContent, time: document.querySelector("#restTime")?.textContent, normalHidden: !!n && n.hidden, modeOn: document.querySelector(".mode button.on")?.textContent.trim(), sessions: DB.all("sessions").length };
});
assert.equal(st.r.running, true);
assert.equal(st.r.minutes, 10);
assert.equal(st.r.done, false);
assert.equal(!!st.r.focusEndAt, false, "手动休息不应带专注完成时间");
assert.equal(st.pref.minutes, 10);
assert.equal(st.kicker, "休息一下");
assert.match(st.info, /^休息到 \d\d:\d\d（10 分钟）$/);
assert.match(st.time, /^(10:00|09:5\d)$/);
assert.equal(st.normalHidden, true, "休息时普通专注区应隐藏");
assert.equal(st.modeOn, "番茄 25");
assert.equal(st.sessions, 0, "休息不应写入学习记录");

// 休息中 +5 分钟 → 15 分钟
await page.click('[data-act="restExtend"]');
await page.waitForTimeout(200);
st = await page.evaluate(() => ({ r: DB.get("meta", "rest") || {}, pref: DB.get("meta", "restPref"), info: document.querySelector(".rest-info")?.textContent, time: document.querySelector("#restTime")?.textContent, kicker: document.querySelector(".rest-kicker")?.textContent }));
assert.equal(st.r.minutes, 15);
assert.equal(st.r.running, true);
assert.equal(st.pref.minutes, 15);
assert.match(st.info, /（15 分钟）$/);
assert.match(st.time, /^(15:00|14:5\d)$/);
assert.equal(st.kicker, "休息一下");

// 提前结束休息 → 回到专注页
await page.click('[data-act="restStop"]');
await page.waitForFunction(() => !document.querySelector(".rest-panel"), null, { timeout: 5000 });
st = await page.evaluate(() => ({ rest: DB.get("meta", "rest") || null, normalHidden: !!document.querySelector(".focus-normal")?.hidden, quick: !!document.querySelector(".rest-quick"), sessions: DB.all("sessions").length }));
assert.equal(st.rest, null, "结束休息应清除休息记录");
assert.equal(st.normalHidden, false);
assert.equal(st.quick, true);
assert.equal(st.sessions, 0);

// ---------- 3. 专注倒计时到点：自动进入休息倒计时 + 多轮响铃震动 ----------
// 先恢复默认休息偏好 5 分钟与空计时器
await page.evaluate(() => { DB.del("meta", "restPref"); const t = DB.get("meta", "timer") || {}; DB.put("meta", { ...t, id: "timer", mode: "custom", customMin: 1, subj: "math", running: true, acc: 0, since: Date.now() - 61000, startedAt: Date.now() - 61000, todoId: "" }); window.__chimes = []; window.__vibes = []; tick(); });
await page.waitForTimeout(250);
st = await page.evaluate(() => {
  const r = DB.get("meta", "rest") || {}, t = DB.get("meta", "timer") || {};
  return { r, timer: { running: t.running, mode: t.mode, customMin: t.customMin, acc: t.acc, hasSince: "since" in t }, time: document.querySelector("#restTime")?.textContent, kicker: document.querySelector(".rest-kicker")?.textContent, info: document.querySelector(".rest-info")?.textContent, sub: document.querySelector("#restBox .pomo-sub")?.textContent, normalHidden: !!document.querySelector(".focus-normal")?.hidden, chimes: window.__chimes.slice(), vibes: window.__vibes.slice(), sessions: DB.all("sessions").filter(x => x.date === today()).map(x => x.minutes), toast: document.querySelector("#toast")?.textContent || "", restPanel: !!document.querySelector(".rest-panel") };
});
assert.equal(st.restPanel, true, "到点后应进入休息倒计时页面");
assert.equal(st.r.running, true, "到点后应自动开始休息计时");
assert.equal(st.r.minutes, 5, "默认休息 5 分钟");
assert.equal(st.r.done, false);
assert.equal(st.r.focusMinutes, 1);
assert.ok(typeof st.r.focusEndAt === "number" && Math.abs(Date.now() - st.r.focusEndAt) < 5000, "应记录专注完成时间");
assert.equal(st.r.focusEndAt <= Date.now(), true);
assert.deepEqual(st.timer, { running: false, mode: "custom", customMin: 1, acc: 0, hasSince: false });
assert.match(st.kicker, /^时间到 · 休息一下$/);
assert.match(st.info, /专注完成于 \d\d:\d\d（1 分钟） · 休息到 \d\d:\d\d（5 分钟）/);
assert.match(st.time, /^(05:00|04:5\d)$/);
assert.equal(st.sub, "休息中");
assert.equal(st.normalHidden, true);
assert.ok(st.sessions.includes(1), "到点仍应保存 1 分钟专注记录");
assert.match(st.toast, /时间到！1 分钟专注完成，休息 5 分钟倒计时开始/);
// 第一次响铃 + 震动（专注提示音：非 soft；5 段震动）
assert.deepEqual(st.chimes, [false]);
assert.deepEqual(st.vibes, [JSON.stringify([500, 200, 500, 200, 500])]);
// 等 3.7 秒：应响 3 轮（0 / 1.7 / 3.4 秒），之后停止
await sleep(3750);
let alarmState = await page.evaluate(() => ({ chimes: window.__chimes.length, vibes: window.__vibes.length }));
assert.equal(alarmState.chimes, 3, "到点应响 3 轮提示音，实际 " + alarmState.chimes);
assert.equal(alarmState.vibes, 3);
await sleep(1900);
alarmState = await page.evaluate(() => ({ chimes: window.__chimes.length, vibes: window.__vibes.length }));
assert.equal(alarmState.chimes, 3, "响铃 3 轮后应停止");
assert.equal(alarmState.vibes, 3);

// ---------- 4. 休息倒计时结束：再次响铃 + 显示「休息结束于 HH:MM」 ----------
await page.evaluate(() => { const r = DB.get("meta", "rest") || {}; DB.put("meta", { ...r, id: "rest", running: true, done: false, since: Date.now() - 5 * 60000 - 1500, acc: 0 }); window.__chimes = []; window.__vibes = []; tick(); });
await page.waitForTimeout(250);
st = await page.evaluate(() => {
  const r = DB.get("meta", "rest") || {};
  return { r, kicker: document.querySelector(".rest-kicker")?.textContent, info: document.querySelector(".rest-info")?.textContent, time: document.querySelector("#restTime")?.textContent, sub: document.querySelector("#restBox .pomo-sub")?.textContent, hasDoneBtn: !!document.querySelector('[data-act="restDone"]'), hasStopBtn: !!document.querySelector('[data-act="restStop"]'), chimes: window.__chimes.slice(), vibes: window.__vibes.slice(), toast: document.querySelector("#toast")?.textContent || "" };
});
assert.equal(st.r.running, false);
assert.equal(st.r.done, true);
assert.equal(st.r.acc, 300000);
assert.ok(Math.abs(st.r.finishedAt - (Date.now() - 1500)) < 4000, "finishedAt 应接近实际到点时刻");
assert.equal(st.kicker, "休息结束");
assert.match(st.info, /^休息结束于 \d\d:\d\d · 上一轮专注完成于 \d\d:\d\d（1 分钟）$/);
assert.equal(st.time, "00:00");
assert.equal(st.sub, "休息结束");
assert.equal(st.hasDoneBtn, true);
assert.equal(st.hasStopBtn, false);
assert.match(st.toast, /休息结束，回来继续学习吧/);
assert.deepEqual(st.chimes, [true], "休息结束应响铃（柔和提示音）");
assert.deepEqual(st.vibes, [JSON.stringify([300, 150, 300, 150, 300])]);
await sleep(1950);
alarmState = await page.evaluate(() => ({ chimes: window.__chimes.length, vibes: window.__vibes.length }));
assert.equal(alarmState.chimes, 2, "休息结束应响 2 轮");
await sleep(1900);
alarmState = await page.evaluate(() => ({ chimes: window.__chimes.length }));
assert.equal(alarmState.chimes, 2, "2 轮后停止");

// 休息结束后点「回到专注」→ 清除休息并恢复普通专注页
await page.click('[data-act="restDone"]');
await page.waitForFunction(() => !document.querySelector(".rest-panel"), null, { timeout: 5000 });
st = await page.evaluate(() => ({ rest: DB.get("meta", "rest") || null, quick: !!document.querySelector(".rest-quick"), normalHidden: !!document.querySelector(".focus-normal")?.hidden, mode: document.querySelector(".mode button.on")?.textContent.trim(), toast: document.querySelector("#toast")?.textContent || "" }));
assert.equal(st.rest, null);
assert.equal(st.quick, true);
assert.equal(st.normalHidden, false);
assert.equal(st.mode, "1 分钟");
assert.match(st.toast, /回到专注/);

// ---------- 5. 手动「完成并保存」不自动切休息（用户就在屏幕前），但提示结束时间并给出休息入口 ----------
await page.evaluate(() => { const t = DB.get("meta", "timer") || {}; DB.put("meta", { ...t, id: "timer", mode: "custom", customMin: 1, subj: "math", running: false, acc: 3 * 60000 + 5000, startedAt: Date.now() - 200000, since: undefined }); render(); });
await page.waitForTimeout(150);
await page.click('[data-act="tmStop"]');
await page.waitForTimeout(250);
st = await page.evaluate(() => ({ rest: DB.get("meta", "rest") || null, restPanel: !!document.querySelector(".rest-panel"), normalHidden: !!document.querySelector(".focus-normal")?.hidden, quick: !!document.querySelector(".rest-quick"), toast: document.querySelector("#toast")?.textContent || "", last: DB.all("sessions").slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] }));
assert.equal(st.rest, null, "提前完成不应自动进入休息");
assert.equal(st.restPanel, false);
assert.equal(st.normalHidden, false);
assert.equal(st.quick, true, "提前完成后应显示休息快捷按钮");
assert.match(st.toast, /已记录 3 分（\d\d:\d\d 结束）· 休息一下吧/);
assert.equal(st.last.minutes, 3);

// ---------- 6. 刷新后休息倒计时继续（进行中的休息持久化） ----------
await page.evaluate(() => { DB.put("meta", { id: "rest", minutes: 7, running: true, since: Date.now() - 1000, startedAt: Date.now() - 1000, acc: 0, done: false, focusMinutes: 25, focusEndAt: Date.now() - 1000 }); render(); render(); });
await page.evaluate(() => DB.flush());
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);
await page.evaluate(() => { window.chime = function () {}; go("focus"); });
await page.waitForSelector(".rest-panel", { timeout: 5000 });
st = await page.evaluate(() => ({ rest: DB.get("meta", "rest") || {}, time: document.querySelector("#restTime")?.textContent, info: document.querySelector(".rest-info")?.textContent, kicker: document.querySelector(".rest-kicker")?.textContent }));
assert.equal(st.rest.running, true);
assert.equal(st.rest.minutes, 7);
assert.equal(st.kicker, "时间到 · 休息一下");
assert.match(st.time, /^(07:00|06:5\d)$/, "刷新后倒计时应继续而不是重置: " + st.time);
assert.match(st.info, /专注完成于 \d\d:\d\d（25 分钟） · 休息到 \d\d:\d\d（7 分钟）/);

// 启动清理：过期的 done / 长时间未处理的 running 休息不残留
st = await page.evaluate(() => {
  DB.put("meta", { id: "rest", minutes: 5, running: false, done: true, acc: 300000, finishedAt: Date.now() - 3 * 3600000 });
  normalizeRestOnBoot(); const staleDone = DB.get("meta", "rest") || null;
  DB.put("meta", { id: "rest", minutes: 5, running: true, since: Date.now() - 45 * 60000, acc: 0, done: false });
  normalizeRestOnBoot(); const staleRun = DB.get("meta", "rest") || null;
  DB.del("meta", "rest"); render();
  return { staleDone, staleRun };
});
assert.equal(st.staleDone, null, "多小时前的休息结束提示应在启动时清理");
assert.equal(st.staleRun, null, "超时很久的休息倒计时应清理");

// ---------- 7. 手机 390px：普通页与休息页不横向溢出 ----------
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
await page.evaluate(() => { window.scrollTo(0, 0); });
let ov = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth - window.innerWidth, quick: !!document.querySelector(".rest-quick") }));
assert.ok(ov.overflow <= 0, "专注页手机横向溢出 " + ov.overflow);
assert.equal(ov.quick, true);
await page.click('[data-act="restStart"][data-m="15"]');
await page.waitForSelector(".rest-panel");
await page.waitForTimeout(300);
ov = await page.evaluate(() => {
  const panel = document.querySelector(".rest-panel").getBoundingClientRect(), btn = document.querySelector('[data-act="restStop"]').getBoundingClientRect();
  return { overflow: document.documentElement.scrollWidth - window.innerWidth, panelW: Math.round(panel.width), panelL: Math.round(panel.left), btnL: Math.round(btn.left), btnR: Math.round(btn.right), time: document.querySelector("#restTime")?.textContent };
});
assert.ok(ov.overflow <= 0, "休息页手机横向溢出 " + ov.overflow);
assert.ok(ov.panelL >= 0 && ov.panelW <= 390, "休息面板超出屏幕: " + JSON.stringify(ov));
assert.ok(ov.btnL >= 0 && ov.btnR <= 390, "结束休息按钮超出屏幕: " + JSON.stringify(ov));
assert.match(ov.time, /^(15:00|14:5\d)$/);
await page.click('[data-act="restStop"]');
await page.waitForTimeout(150);

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 focus rest tests passed");
