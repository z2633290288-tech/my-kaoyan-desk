// V1.6.32 原生震动：番茄钟到点 / 休息结束 / 轻触反馈改走安卓原生 Vibrator（HapticsPlugin），
// 不再依赖安卓 WebView 上经常不生效的 navigator.vibrate；原生调用失败或网页版时回退到 navigator.vibrate。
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
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const url = `http://127.0.0.1:${server.address().port}/index.html`;

// ---------- 0. 静态检查 ----------
{
  const html = await readFile(join(root, "index.html"), "utf8");
  assert.ok(html.includes("const HAPTIC = (() => {"), "缺少 HAPTIC 模块");
  assert.ok(html.includes('invoke("plugin:haptics|vibrate"'), "前端应调用 plugin:haptics|vibrate");
  assert.ok(html.includes('invoke("plugin:haptics|cancel"'), "前端应调用 plugin:haptics|cancel");
  assert.ok(html.includes("HAPTIC.vibrate(pattern, { alarm: true })"), "alarm 应使用原生震动（提醒模式）");
  assert.ok(!/function alarm\(kind\)[\s\S]{0,400}navigator\.vibrate\(pattern\)/.test(html), "alarm 不应再直接依赖 navigator.vibrate");
  const build = await readFile(join(root, "src-tauri/build.rs"), "utf8");
  assert.ok(build.includes('"haptics"') && build.includes('"vibrate"') && build.includes('"cancel"'), "build.rs 应注册 haptics 内联插件");
  const cap = JSON.parse(await readFile(join(root, "src-tauri/capabilities/default.json"), "utf8"));
  for (const p of ["haptics:default", "usage:default", "updater:default"]) assert.ok(cap.permissions.includes(p), "capabilities 应包含 " + p);
  const lib = await readFile(join(root, "src-tauri/lib.rs"), "utf8");
  assert.ok(lib.includes("mod haptics") && lib.includes('"HapticsPlugin"') && lib.includes("haptics::init()"), "lib.rs 应注册 HapticsPlugin");
  const kt = await readFile(join(root, "src-tauri/gen/android/app/src/main/java/io/github/kaoyan_desk/study/HapticsPlugin.kt"), "utf8");
  for (const key of ["VIBRATOR_MANAGER_SERVICE", "VibratorManager", "VibrationEffect.createWaveform", "USAGE_ALARM", "hasVibrator", "fun cancel(", "timings.add(0L)"]) {
    assert.ok(kt.includes(key), "HapticsPlugin.kt 应包含 " + key);
  }
}

const UA = "Mozilla/5.0 (Linux; Android 15; 23116PN5BC) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36";
const browser = await launchBrowser();
const errors = [];
const feedStub = r => r.fulfill({ contentType: "application/json", body: JSON.stringify({ app: "kaoyan-desk", version: "1.0.0", notes: [] }) });

function hapticsInit() {
  return `(() => {
    const h = window.__hap = { vib: [], cancel: 0, fail: false, nav: [] };
    try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: function (p) { h.nav.push(JSON.stringify(p)); return true; } }); } catch (e) {}
    window.__TAURI__ = { core: { invoke: async (cmd, args) => {
      args = args || {};
      if (cmd === "plugin:haptics|vibrate") { h.vib.push(args); if (h.fail) throw "模拟原生震动失败"; return { vibrated: true }; }
      if (cmd === "plugin:haptics|cancel") { h.cancel++; return { cancelled: true }; }
      if (cmd === "plugin:usage|permission") return { granted: false };
      return {};
    } } };
  })();`;
}

async function openApp(ctx) {
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  await page.route("**/update.json*", feedStub);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(320);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(420);
  await page.evaluate(() => {
    window.__chimes = [];
    window.chime = function (soft) { window.__chimes.push(!!soft); };
  });
  return page;
}
const FOCUS_PATTERN = [500, 200, 500, 200, 500];
const REST_PATTERN = [300, 150, 300, 150, 300];

// ---------- 1. 安卓安装版：专注到点震动（原生）+ 轮次 + 停止后不再震动 ----------
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: "block" });
await ctx.addInitScript(hapticsInit());
const page = await openApp(ctx);
await page.evaluate(() => go("focus"));
await page.waitForSelector(".mode");
await page.waitForTimeout(200);

// 触发专注到点（1 分钟自定义，已过 61 秒）
await page.evaluate(() => {
  DB.del("meta", "restPref");
  const t = DB.get("meta", "timer") || {};
  DB.put("meta", { ...t, id: "timer", mode: "custom", customMin: 1, subj: "math", running: true, acc: 0, since: Date.now() - 61000, startedAt: Date.now() - 61000, todoId: "" });
  tick();
});
let st = await page.evaluate(() => ({
  vib: window.__hap.vib.slice(), nav: window.__hap.nav.slice(), chimes: window.__chimes.slice(),
  kicker: document.querySelector(".rest-kicker")?.textContent,
}));
assert.equal(st.kicker, "时间到 · 休息一下", "到点应进入休息页");
assert.equal(st.vib.length, 1, "到点应立即调用原生震动");
assert.deepEqual(st.vib[0], { pattern: FOCUS_PATTERN, alarm: true }, "专注到点震动节奏应为 3 下强震并标为提醒");
assert.ok(st.nav.every(x => x === "0"), "原生环境不应再用 navigator.vibrate 震动（只允许 vibrate(0) 停止），实际: " + JSON.stringify(st.nav));
assert.deepEqual(st.chimes, [false]);

// 第二轮
await page.waitForFunction(() => window.__hap.vib.length >= 2, null, { timeout: 5000 });
const second = await page.evaluate(() => window.__hap.vib[1]);
assert.deepEqual(second, { pattern: FOCUS_PATTERN, alarm: true });

// 停止提醒后不再继续震动
const before = await page.evaluate(() => { const n = window.__hap.vib.length, c = window.__hap.cancel; stopAlarm(); return { n, c }; });
await page.waitForTimeout(200);
const afterStop = await page.evaluate(() => ({ vib: window.__hap.vib.length, cancel: window.__hap.cancel }));
assert.ok(afterStop.cancel > before.c, "停止提醒应调用原生 cancel");
assert.equal(afterStop.vib, before.n, "停止提醒后不应继续调用原生震动");
await page.waitForTimeout(1900);
assert.equal(await page.evaluate(() => window.__hap.vib.length), before.n, "等待一个周期后也不应再震动");

// ---------- 2. 安卓安装版：休息结束震动（原生，2 轮柔和） ----------
await page.evaluate(() => {
  const r = DB.get("meta", "rest") || {};
  DB.put("meta", { ...r, id: "rest", running: true, done: false, since: Date.now() - 5 * 60000 - 1500, acc: 0 });
  window.__chimes = [];
  tick();
});
st = await page.evaluate(() => {
  const v = window.__hap.vib.slice(-1)[0];
  const out = { lastVib: v, chimes: window.__chimes.slice(), kicker: document.querySelector(".rest-kicker")?.textContent };
  stopAlarm();
  return out;
});
assert.equal(st.kicker, "休息结束");
assert.deepEqual(st.chimes, [true], "休息结束应响柔和提示音");
assert.deepEqual(st.lastVib, { pattern: REST_PATTERN, alarm: true }, "休息结束震动节奏应为 2 轮柔和震动并标为提醒");

// ---------- 3. 安卓安装版：原生调用失败时回退到 navigator.vibrate ----------
await page.evaluate(() => { window.__hap.nav = []; window.__hap.fail = true; window.__chimes = []; alarm(); });
await page.waitForTimeout(250);
const fb = await page.evaluate(() => ({ nav: window.__hap.nav.slice() }));
assert.ok(fb.nav.includes(JSON.stringify(FOCUS_PATTERN)), "原生震动失败时应回退到 navigator.vibrate，实际: " + JSON.stringify(fb.nav));
await page.evaluate(() => { window.__hap.fail = false; stopAlarm(); });
await ctx.close();

// ---------- 4. 网页版（无原生桥）：仍使用 navigator.vibrate ----------
{
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  await ctx2.addInitScript(() => {
    window.__nav = [];
    try { Object.defineProperty(navigator, "vibrate", { configurable: true, value: function (p) { window.__nav.push(JSON.stringify(p)); return true; } }); } catch (e) {}
  });
  const p2 = await openApp(ctx2);
  await p2.evaluate(() => { window.__nav = []; alarm(); });
  await p2.waitForTimeout(120);
  const web = await p2.evaluate(() => {
    const nav = window.__nav.slice();
    stopAlarm();
    return { nav, after: window.__nav.slice(-1)[0] };
  });
  assert.ok(web.nav.includes(JSON.stringify(FOCUS_PATTERN)), "网页版应调用 navigator.vibrate: " + JSON.stringify(web.nav));
  assert.equal(web.after, "0", "网页版停止提醒应调用 navigator.vibrate(0)");
  await ctx2.close();
}

await new Promise(r => setTimeout(r, 50));
assert.deepEqual(errors, [], "页面不应有运行时错误: " + errors.join(" | "));
await browser.close();
server.close();
console.log("phase6-haptics ok");
