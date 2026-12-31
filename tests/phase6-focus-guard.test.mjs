// V1.6.39 专注守护：设置页「专注守护」卡（勿扰 / 拦截两个开关 + 权限引导 + 全局白名单选择 sheet）；
// 专注开始（tmStart / todoPlay）触发 plugin:guard|dnd(true) + startGuard(白名单包名)；
// 暂停 / 结束 / 重置 / 到点自动休息（beginRest）触发 dnd(false) + stopGuard；网页版优雅降级（开关禁用 + 提示）。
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

// 1. 未装 Tauri 桥（网页版）：设置页有专注守护卡，开关禁用 + 添加按钮禁用
await page.evaluate(() => go("setup"));
await page.waitForTimeout(300);
const setTxt = await page.locator("#main").textContent();
assert.ok(setTxt.includes("专注守护"), "设置页应有专注守护卡");
assert.equal(await page.locator("#guardDnd").isDisabled(), true, "网页版勿扰开关应禁用");
assert.equal(await page.locator("#guardBlock").isDisabled(), true, "网页版拦截开关应禁用");
assert.equal(await page.locator('[data-act="guardPick"]').isDisabled(), true, "网页版添加白名单按钮应禁用");
assert.ok(setTxt.includes("网页版不可用"), "应提示网页版不可用");

// 2. 安装版 mock：权限已授权、应用列表返回三个；开关开启并持久化
await page.evaluate(() => {
  window.__guardCalls = [];
  window.__TAURI__ = { core: { invoke: async (cmd, args) => {
    if (String(cmd).startsWith("plugin:guard|")) {
      window.__guardCalls.push({ cmd, args: args || {} });
      const sub = String(cmd).split("|")[1];
      if (sub === "policyAccess") return { granted: true };
      if (sub === "overlayGranted") return { granted: window.__overlay !== false };
      if (sub === "a11yEnabled") return { enabled: !!window.__a11y };
      if (sub === "openA11y") { window.__a11yCalls = (window.__a11yCalls || 0) + 1; return {}; }
      if (sub === "installedApps") return { apps: [{ pkg: "com.tencent.mm", label: "微信" }, { pkg: "com.example.dict", label: "西西词典" }, { pkg: "com.example.music", label: "网抑云" }] };
      return {};
    }
    throw "未知命令 " + cmd;
  } } };
});
await page.evaluate(() => render());
await page.waitForTimeout(250);
const setTxt2 = await page.locator("#main").textContent();
assert.ok(setTxt2.includes("无障碍守护"), "安装版卡内应有无障碍拦截说明");
assert.ok(setTxt2.includes("专注守护"), "安装版卡内应有专注守护提示");
await page.check("#guardDnd");
await page.waitForTimeout(300);
await page.check("#guardBlock");
await page.waitForTimeout(300);
const g1 = await page.evaluate(() => guardCfg());
assert.equal(g1.dnd, true, "勿扰开关应保存");
assert.equal(g1.block, true, "拦截开关应保存");
const policyCalls = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd.includes("policyAccess") || c.cmd.includes("openPolicyAccess")).length);
assert.ok(policyCalls >= 1, "开启勿扰应查询权限（已授权不跳转）");
const overlayCalls = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd.includes("overlayGranted") || c.cmd.includes("openOverlay")).length);
assert.ok(overlayCalls >= 1, "开启拦截应查询悬浮窗权限（已授权不跳转）");
assert.equal(await page.evaluate(() => window.__guardCalls.some(c => c.cmd.includes("openPolicyAccess"))), false, "已授权时不应打开授权页");
assert.equal(await page.evaluate(() => window.__guardCalls.some(c => c.cmd.includes("openOverlay"))), false, "已授权时不应打开悬浮窗页");

// 3. 白名单：选择 sheet 列出已装应用，加入 / 搜索 / 移除
await page.locator('[data-act="guardPick"]').click();
await page.waitForSelector("#sheet .sheet");
await page.waitForTimeout(400);
const listTxt = await page.locator("#guardAppList").textContent();
for (const name of ["微信", "西西词典", "网抑云"]) assert.ok(listTxt.includes(name), "应用列表应含 " + name);
await page.fill("#guardAppQ", "西西");
await page.waitForTimeout(150);
const filtered = await page.locator("#guardAppList").textContent();
assert.ok(filtered.includes("西西词典") && !filtered.includes("网抑云"), "搜索应过滤列表");
await page.locator('#guardAppList [data-act="guardAppAdd"][data-pkg="com.example.dict"]').click();
await page.waitForTimeout(300);
const g2 = await page.evaluate(() => guardCfg());
assert.equal(g2.apps.length, 1);
assert.equal(g2.apps[0].pkg, "com.example.dict");
assert.equal(g2.apps[0].label, "西西词典");
const rowTxt = await page.locator("#guardAppList").textContent();
assert.ok(rowTxt.includes("移除"), "已加入的行应变为移除按钮");
await page.fill("#guardAppQ", "");
await page.waitForTimeout(150);
await page.locator('#guardAppList [data-act="guardAppAdd"][data-pkg="com.tencent.mm"]').click();
await page.waitForTimeout(250);
assert.equal(await page.evaluate(() => guardCfg().apps.length), 2);
await page.locator('#sheet [data-act="close"]').first().click();
await page.waitForTimeout(150);
const chips = await page.locator("#main").textContent();
assert.ok(chips.includes("西西词典") && chips.includes("微信"), "设置页应显示白名单 chips");

// 3.5 没有悬浮窗授权页的设备（联想 ZUI 等）：拦截开关弹出双路径引导，无障碍优先；已开无障碍后不再弹
await page.evaluate(() => { window.__overlay = false; window.__a11y = false; window.__a11yCalls = 0; guardSave({ block: false }); render(); });
await page.waitForTimeout(250);
await page.check("#guardBlock");
await page.waitForTimeout(500);
const permTxt = await page.locator("#sheet").textContent();
assert.ok(permTxt.includes("开启拦截权限"), "无悬浮窗权限时应弹出权限引导");
assert.ok(permTxt.includes("无障碍守护"), "引导层应提供无障碍方式");
await page.locator('[data-act="guardPermA11y"]').click();
await page.waitForTimeout(350);
assert.equal(await page.evaluate(() => window.__a11yCalls), 1, "点无障碍引导应调用 openA11y");
await page.evaluate(() => { window.__a11y = true; guardSave({ block: false }); render(); });
await page.waitForTimeout(250);
await page.check("#guardBlock");
await page.waitForTimeout(500);
assert.equal(await page.locator("#sheet .sheet").count(), 0, "无障碍已开启时不应再弹引导");
assert.ok((await page.locator("#toast").textContent()).includes("无障碍守护"), "应提示无障碍守护生效");
await page.evaluate(() => { window.__overlay = true; });

// 4. 专注开始触发守护；暂停释放；继续再开启；结束释放
await page.evaluate(() => go("focus"));
await page.waitForTimeout(300);
await page.locator('[data-act="tmStart"]').click();
await page.waitForTimeout(400);
const started = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|dnd" && c.args.on === true).length);
assert.ok(started >= 1, "专注开始应开启勿扰");
const sGuard = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|startGuard").pop());
assert.ok(sGuard, "专注开始应启动守护服务");
assert.deepEqual((sGuard.args || {}).apps, ["com.example.dict", "com.tencent.mm"], "startGuard 应带白名单包名");
assert.equal((sGuard.args || {}).appsCsv, "com.example.dict,com.tencent.mm", "startGuard 应带 appsCsv 兜底串");

// 4.5 V1.6.42 守护活跃时改白名单：立即重推 startGuard（数组 + appsCsv 双参数），并提示立即生效
await page.evaluate(() => go("setup"));
await page.waitForTimeout(250);
const sg0 = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|startGuard").length);
await page.locator('[data-act="guardPick"]').click();
await page.waitForSelector("#sheet .sheet");
await page.waitForTimeout(300);
await page.locator('#guardAppList [data-act="guardAppAdd"][data-pkg="com.example.music"]').click();
await page.waitForTimeout(450);
const sgAll = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|startGuard"));
assert.equal(sgAll.length, sg0 + 1, "守护活跃时加白名单应立即重推 startGuard");
assert.deepEqual(sgAll[sgAll.length - 1].args.apps, ["com.example.dict", "com.tencent.mm", "com.example.music"], "重推应带最新白名单");
assert.equal(sgAll[sgAll.length - 1].args.appsCsv, "com.example.dict,com.tencent.mm,com.example.music", "重推应带 appsCsv 兜底");
assert.ok((await page.locator("#toast").textContent()).includes("立即生效"), "应提示白名单立即生效");
await page.locator('#sheet [data-act="close"]').first().click();
await page.waitForTimeout(200);
await page.evaluate(() => go("focus"));
await page.waitForTimeout(250);
await page.locator('[data-act="tmPause"]').click();
await page.waitForTimeout(300);
const paused = await page.evaluate(() => ({ dndOff: window.__guardCalls.some(c => c.cmd === "plugin:guard|dnd" && c.args.on === false), stopped: window.__guardCalls.some(c => c.cmd === "plugin:guard|stopGuard") }));
assert.ok(paused.dndOff && paused.stopped, "暂停应释放守护（勿扰关闭 + 停止服务）");
await page.locator('[data-act="tmStart"]').click();
await page.waitForTimeout(300);
await page.locator('[data-act="tmStop"]').click();
await page.waitForTimeout(300);
const dndOffCount = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|dnd" && c.args.on === false).length);
const stopCount = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|stopGuard").length);
assert.ok(dndOffCount >= 2 && stopCount >= 2, "结束应再次释放守护");
assert.equal(await page.evaluate(() => GUARD.active), false, "守护状态应复位");

// 5. 到点自动休息（beginRest）也应释放守护
await page.evaluate(() => { const t = tState(); DB.put("meta", { ...t, id: "timer", running: true, since: Date.now() }); GUARD.active = false; GUARD.apply(); });
await page.waitForTimeout(400);
await page.evaluate(() => beginRest(5, { manual: true }));
await page.waitForTimeout(400);
const restStop = await page.evaluate(() => window.__guardCalls.filter(c => c.cmd === "plugin:guard|stopGuard").length);
assert.ok(restStop >= 3, "进入休息应停止守护服务");
await page.evaluate(() => { DB.del("meta", "rest"); render(); });

// 6. 手机 390px：设置页无横向溢出
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
await page.evaluate(() => { go("setup"); window.scrollTo(0, 0); });
await page.waitForTimeout(300);
const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(ov <= 0, "设置页手机横向溢出 " + ov);

assert.deepEqual(errors, []);

// 7. V1.6.43 静态检查：Manifest 声明桌面可见性（queries HOME），无障碍拦截有宽限延迟与取消机制
const { readFileSync } = await import("node:fs");
const manifest = readFileSync(join(root, "src-tauri/gen/android/app/src/main/AndroidManifest.xml"), "utf8");
assert.ok(manifest.includes("android.intent.category.HOME"), "queries 应声明 HOME（Android 11+ 才能识别桌面包名并放行）");
const a11ySrc = readFileSync(join(root, "src-tauri/gen/android/app/src/main/java/io/github/kaoyan_desk/study/GuardAccessibilityService.kt"), "utf8");
assert.ok(a11ySrc.includes("BOUNCE_DELAY_MS") && a11ySrc.includes("postDelayed"), "无障碍拉回应有宽限延迟");
assert.ok(a11ySrc.includes("removeCallbacksAndMessages"), "放行窗口应能取消未决拉回");

await context.close();
await browser.close();
server.close();
console.log("phase6 focus guard tests passed");
