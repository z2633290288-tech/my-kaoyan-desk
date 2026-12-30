// V1.6.27 自动更新：
// 1) 网页版：启动后自动检查 update.json；发现新版本 → 顶部提示条 + 设置页「应用更新」卡片；
//    弹层展示版本、大小、更新说明与「刷新页面，使用新版本」；可稍后提醒，设置卡片仍提示；
// 2) 关闭自动检查后启动不再请求更新源；版本相同 / 更新源出错 / 格式不对时静默不弹提示条，手动检查给出失败原因；
// 3) 安卓安装版（模拟 Tauri 桥）：点「下载并安装」调用 plugin:updater|download（带 url / version / sha256），
//    轮询 status 显示下载进度，下载完成自动调用 install；未授权未知来源时显示「去设置允许安装」，
//    从系统设置返回后自动再次 install 并进入「已调起系统安装」；下载失败可重试；完成后停止轮询；
// 4) 390px 下提示条与更新弹层无横向溢出。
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

const FEED_NEW = {
  app: "kaoyan-desk", version: "9.9.9", releasedAt: "2027-01-15T10:00:00+08:00",
  notes: ["设置页新增「应用更新」，启动自动检查新版本", "安卓端一键下载并调起系统安装，校验 SHA-256", "网页版发现新版本时顶部提示，刷新即可用上新版"],
  android: {
    url: "https://gcore.jsdelivr.net/gh/z2633290288-tech/my-kaoyan-desk@main/download/kaoyan-desk-arm64-9.9.9.apk",
    mirrors: [
      "https://fastly.jsdelivr.net/gh/z2633290288-tech/my-kaoyan-desk@main/download/kaoyan-desk-arm64-9.9.9.apk",
      "https://z2633290288-tech.github.io/my-kaoyan-desk/download/kaoyan-desk-arm64-9.9.9.apk",
      "http://insecure.example.com/should-be-dropped.apk",
    ],
    size: 10485760, sha256: "a".repeat(64),
  },
};
const FEED_URLS = [FEED_NEW.android.url, FEED_NEW.android.mirrors[0], FEED_NEW.android.mirrors[1]];
const sha256 = "a".repeat(64);

const browser = await launchBrowser();
const errors = [];
const UPDLessThanTestFeed = v => v.split('.').map(Number).reduce((a, n, i) => a * 1000 + n, 0) < 9 * 1000 * 1000 * 1000 + 9 * 1000 * 1000 + 9 * 1000;
async function openPage(contextOpts, feed, init) {
  const context = await browser.newContext({ serviceWorkers: "block", ...contextOpts });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  let feedCalls = 0;
  await page.route("**/update.json*", route => {
    feedCalls++;
    if (typeof feed === "function") return feed(route);
    return route.fulfill({ contentType: "application/json", body: JSON.stringify(feed) });
  });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(400);
  return { context, page, calls: () => feedCalls };
}

// ==================== A. 网页版：自动检查 → 提示条 / 设置卡片 / 弹层 / 稍后提醒 ====================
{
  const { context, page, calls } = await openPage({ viewport: { width: 1280, height: 900 } }, FEED_NEW);
  const appVer = await page.evaluate(() => APP_VERSION);
  assert.match(appVer, /^\d+\.\d+\.\d+$/, "APP_VERSION 应是 x.y.z 形式");
  assert.ok(UPDLessThanTestFeed(appVer), "测试用的 9.9.9 应大于当前版本，避免发版后测试失效");

  // 启动约 1.8s 后自动检查，发现新版本出现顶部提示条
  await page.waitForSelector(".update-bar", { timeout: 8000 });
  let st = await page.evaluate(() => ({
    bar: document.querySelector(".update-bar").innerText.replace(/\n+/g, " "),
    barBox: (() => { const r = document.querySelector(".update-bar").getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top }; })(),
    state: UPD.state(), feed: UPD.feedUrl(), avail: UPD.available(),
  }));
  assert.ok(st.bar.includes("发现新版本 v9.9.9"), st.bar);
  assert.ok(st.bar.includes("当前 v" + appVer), st.bar);
  assert.equal(st.state.latest.version, "9.9.9");
  assert.equal(st.state.latest.android.sha256, sha256);
  assert.deepEqual(st.state.latest.android.urls, FEED_URLS, "应合并 url + mirrors 为下载线路列表（过滤非 https、去重）");
  assert.equal(st.state.auto, true);
  assert.ok(st.feed.endsWith("/update.json"), "网页版应读取同目录 update.json: " + st.feed);
  assert.equal(st.avail.version, "9.9.9");
  assert.ok(st.barBox.h > 20 && st.barBox.w > 600, "提示条应横贯顶部");
  assert.ok(calls() >= 1, "启动应自动请求一次更新源");

  // 设置页「应用更新」卡片
  await page.evaluate(() => go("setup"));
  await page.waitForSelector("#updateCard");
  let card = await page.evaluate(() => ({
    text: document.querySelector("#updateCard").innerText.replace(/\n+/g, " "),
    auto: document.querySelector("#updateAuto").checked,
    hasCheck: !!document.querySelector('#updateCard [data-act="updateCheck"]'),
    hasOpen: !!document.querySelector('#updateCard [data-act="updateOpen"]'),
  }));
  assert.ok(card.text.includes("应用更新") && card.text.includes("当前版本 v" + appVer), card.text);
  assert.ok(card.text.includes("发现新版本 v9.9.9"), card.text);
  assert.ok(card.text.includes("2027-01-15"), card.text);
  assert.ok(card.text.includes("网页版：刷新页面即可用上新版本"), card.text);
  assert.equal(card.auto, true);
  assert.ok(card.hasCheck && card.hasOpen);

  // 点提示条「查看更新」→ 弹层
  await page.locator('#updateBar [data-act="updateOpen"]').click();
  await page.waitForSelector(".sheet");
  let sheet = await page.evaluate(() => ({
    title: document.querySelector(".sheet h2").innerText,
    notes: [...document.querySelectorAll(".upd-notes li")].map(x => x.innerText),
    chips: [...document.querySelectorAll(".sheet .chip")].map(x => x.innerText),
    reload: document.querySelector('#updAction [data-act="updateReload"]')?.innerText,
    action: document.querySelector("#updAction").innerText.replace(/\n+/g, " "),
  }));
  assert.equal(sheet.title, "发现新版本 v9.9.9");
  assert.equal(sheet.notes.length, 3);
  assert.ok(sheet.notes[0].includes("应用更新"));
  assert.ok(sheet.chips.some(x => x === "新版本 v9.9.9") && sheet.chips.some(x => x === "当前 v" + appVer), JSON.stringify(sheet.chips));
  assert.ok(sheet.chips.some(x => x.includes("安装包 10.0 MB")), JSON.stringify(sheet.chips));
  assert.ok(sheet.chips.some(x => x === "2027-01-15"), JSON.stringify(sheet.chips));
  assert.equal(sheet.reload, "刷新页面，使用新版本");
  assert.ok(sheet.action.includes("网页版只需刷新页面"), sheet.action);
  await page.locator(".sheet .x").click();
  await page.waitForTimeout(150);

  // 稍后提醒：提示条消失，设置卡片仍在
  await page.locator('#updateBar [data-act="updateDismiss"]').click();
  await page.waitForTimeout(150);
  let dis = await page.evaluate(() => ({ bar: document.querySelector("#updateBar").innerHTML, dis: UPD.state().dismissed, card: document.querySelector("#updateCard").innerText.replace(/\n+/g, " ") }));
  assert.equal(dis.bar, "", "关闭提示条后应隐藏");
  assert.equal(dis.dis, "9.9.9");
  assert.ok(dis.card.includes("发现新版本 v9.9.9"), "稍后提醒不应清掉设置卡片里的更新提示");

  // 刷新后：已忽略同一版本，不再弹提示条（6 小时内也不重复请求）
  const callsBefore = calls();
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(2600);
  let afterReload = await page.evaluate(() => ({ bar: document.querySelector("#updateBar").innerHTML, latest: UPD.state().latest?.version, lastTry: UPD.state().lastTryAt }));
  assert.equal(afterReload.bar, "", "同版本已忽略，刷新后不应再弹提示条");
  assert.equal(afterReload.latest, "9.9.9");
  assert.equal(calls(), callsBefore, "6 小时内不重复自动检查");
  assert.ok(afterReload.lastTry > 0);

  // 关闭自动检查：清掉 lastTryAt 后刷新，不再自动请求
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.evaluate(() => go("setup"));
  await page.waitForSelector("#updateAuto");
  await page.locator("#updateAuto").uncheck();
  await page.waitForFunction(() => UPD.state().auto === false);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("kaoyan.update.v1")).auto), false);
  await page.evaluate(() => { const o = JSON.parse(localStorage.getItem("kaoyan.update.v1")); o.lastTryAt = 0; o.lastCheckAt = 0; o.dismissed = ""; o.latest = null; localStorage.setItem("kaoyan.update.v1", JSON.stringify(o)); });
  const callsOff = calls();
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(2500);
  assert.equal(calls(), callsOff, "关闭自动检查后启动不应请求更新源");
  assert.equal(await page.evaluate(() => document.querySelector("#updateBar").innerHTML), "", "关闭自动检查且无缓存新版本时不显示提示条");

  // 重新打开自动检查 → 立即检查并出现提示条
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.evaluate(() => go("setup"));
  await page.waitForSelector("#updateAuto");
  const req = page.waitForRequest(r => r.url().includes("update.json"), { timeout: 6000 });
  await page.locator("#updateAuto").check();
  await req;
  await page.waitForSelector(".update-bar", { timeout: 6000 });
  assert.equal(await page.evaluate(() => UPD.state().auto), true);

  // 手动检查：同版本 → 已是最新；出错 → 显示失败原因；格式不对 → 失败原因；均不弹提示条
  await page.unroute("**/update.json*");
  await page.route("**/update.json*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ app: "kaoyan-desk", version: "1.0.0", notes: [] }) }));
  let found = await page.evaluate(() => UPD.check(true));
  assert.equal(found, false);
  await page.waitForTimeout(200);
  let same = await page.evaluate(() => ({ card: document.querySelector("#updateCard").innerText.replace(/\n+/g, " "), bar: document.querySelector("#updateBar").innerHTML, err: UPD.state().lastError }));
  assert.ok(same.card.includes("已是最新版本"), same.card);
  assert.equal(same.bar, "", "旧版本更新源不应弹提示条");
  assert.equal(same.err, "");

  await page.unroute("**/update.json*");
  await page.route("**/update.json*", route => route.fulfill({ status: 500, body: "err" }));
  found = await page.evaluate(() => UPD.check(true));
  assert.equal(found, false);
  await page.waitForTimeout(200);
  let bad = await page.evaluate(() => ({ card: document.querySelector("#updateCard").innerText.replace(/\n+/g, " "), toast: document.querySelector("#toast").innerText, bar: document.querySelector("#updateBar").innerHTML }));
  assert.ok(bad.card.includes("检查失败：HTTP 500"), bad.card);
  assert.ok(bad.toast.includes("检查更新失败：HTTP 500"), bad.toast);
  assert.equal(bad.bar, "");

  await page.unroute("**/update.json*");
  await page.route("**/update.json*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ app: "kaoyan-desk", version: "v9.x", notes: [] }) }));
  found = await page.evaluate(() => UPD.check(true));
  assert.equal(found, false);
  await page.waitForTimeout(200);
  bad = await page.evaluate(() => ({ card: document.querySelector("#updateCard").innerText.replace(/\n+/g, " "), bar: document.querySelector("#updateBar").innerHTML }));
  assert.ok(bad.card.includes("更新信息格式不正确"), bad.card);
  assert.equal(bad.bar, "");

  // 版本比较工具
  const cmps = await page.evaluate(() => [UPD.cmpVer("1.6.27", "1.6.26"), UPD.cmpVer("1.6.27", "1.6.27"), UPD.cmpVer("1.6.9", "1.6.10"), UPD.cmpVer("v2.0.0", "1.9.9")]);
  assert.deepEqual(cmps, [1, 0, -1, 1]);
  await context.close();
}

// ==================== B. 网页版 390px：提示条与弹层无横向溢出 ====================
{
  const { context, page } = await openPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, FEED_NEW);
  await page.waitForSelector(".update-bar", { timeout: 8000 });
  let m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, bar: document.querySelector(".update-bar").getBoundingClientRect(), btns: [...document.querySelectorAll(".update-bar button")].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.height)]; }) }));
  assert.ok(m.over <= 0, "390px 提示条横向溢出: " + m.over);
  assert.ok(m.bar.width <= 390 && m.bar.height >= 36, JSON.stringify(m.bar));
  for (const b of m.btns) assert.ok(b[0] >= 0 && b[1] <= 390 && b[3] >= 24, "提示条按钮不可超出屏幕: " + JSON.stringify(b));
  await page.locator('#updateBar [data-act="updateOpen"]').click();
  await page.waitForSelector(".sheet");
  await page.waitForTimeout(250);
  let s = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, sheet: document.querySelector(".sheet").getBoundingClientRect(), btn: document.querySelector('#updAction [data-act="updateReload"]').getBoundingClientRect() }));
  assert.ok(s.over <= 0, "390px 更新弹层横向溢出: " + s.over);
  assert.ok(s.sheet.width <= 390, JSON.stringify(s.sheet));
  assert.ok(s.btn.left >= 0 && s.btn.right <= 390, JSON.stringify(s.btn));
  await page.screenshot({ path: resolve(root, "../_acc/upd_test_mobile_sheet.png") });
  await context.close();
}

// ==================== C. 安卓安装版（模拟 Tauri 桥）：下载 → 进度 → 自动安装 → 权限引导 → 返回续装 ====================
{
  const ANDROID_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  const init = () => {
    window.__upd = { downloads: [], installs: [], tick: -1, canInstall: false, fail: false, statusAfterDone: 0 };
    window.__TAURI__ = { core: { invoke: async (cmd, args) => {
      const u = window.__upd;
      if (cmd === "plugin:updater|download") {
        u.downloads.push(args || {});
        if (u.fail) throw "模拟断网";
        u.tick = 0;
        return { state: "downloading", loaded: 0, total: 10485760, speed: 0, error: "", source: "gcore.jsdelivr.net", canInstall: u.canInstall };
      }
      if (cmd === "plugin:updater|status") {
        if (u.tick < 0) return { state: "idle", loaded: 0, total: 0, speed: 0, error: "", canInstall: u.canInstall };
        u.tick++;
        if (u.tick === 1) return { state: "downloading", loaded: 1048576, total: 10485760, speed: 819200, error: "", source: "gcore.jsdelivr.net", canInstall: u.canInstall };
        if (u.tick === 2) return { state: "downloading", loaded: 3145728, total: 10485760, speed: 1572864, error: "", source: "gcore.jsdelivr.net", canInstall: u.canInstall };
        if (u.tick === 3) return { state: "downloading", loaded: 5242880, total: 10485760, speed: 2097152, error: "", source: "gcore.jsdelivr.net", canInstall: u.canInstall };
        u.statusAfterDone++;
        return { state: "done", loaded: 10485760, total: 10485760, speed: 0, error: "", source: "gcore.jsdelivr.net", canInstall: u.canInstall };
      }
      if (cmd === "plugin:updater|install") {
        u.installs.push(args || {});
        return u.canInstall ? { state: "installing", canInstall: true } : { state: "need_permission", canInstall: false };
      }
      throw "未知命令 " + cmd;
    } } };
  };
  const { context, page } = await openPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA }, FEED_NEW, init);

  await page.waitForSelector(".update-bar", { timeout: 8000 });
  assert.equal(await page.evaluate(() => UPD.isNative() && UPD.isAndroid()), true);
  assert.equal(await page.evaluate(() => UPD.feedUrl()), "https://z2633290288-tech.github.io/my-kaoyan-desk/update.json", "安装版应读取固定的 GitHub Pages 更新源");

  await page.locator('#updateBar [data-act="updateOpen"]').click();
  await page.waitForSelector("#updAction");
  let s = await page.evaluate(() => ({ title: document.querySelector(".sheet h2").innerText, action: document.querySelector("#updAction").innerText.replace(/\n+/g, " "), btn: document.querySelector('#updAction [data-act="updateDownload"]')?.innerText, over: document.documentElement.scrollWidth - innerWidth }));
  assert.equal(s.title, "发现新版本 v9.9.9");
  assert.equal(s.btn, "下载并安装 v9.9.9");
  assert.ok(s.action.includes("自动在几条下载线路里挑选最快的下载") && s.action.includes("覆盖安装"), s.action);
  assert.ok(s.over <= 0);

  // 1) 下载失败 → 显示失败原因与重试按钮
  await page.evaluate(() => { window.__upd.fail = true; });
  await page.locator('#updAction [data-act="updateDownload"]').click();
  await page.waitForFunction(() => document.querySelector("#updAction").innerText.includes("更新失败"), null, { timeout: 4000 });
  let errSt = await page.evaluate(() => ({ action: document.querySelector("#updAction").innerText.replace(/\n+/g, " "), retry: document.querySelector('#updAction [data-act="updateDownload"]')?.innerText, rt: UPD.runtime(), dls: window.__upd.downloads.length }));
  assert.ok(errSt.action.includes("无法开始下载：模拟断网"), errSt.action);
  assert.equal(errSt.retry, "重试下载");
  assert.equal(errSt.rt.phase, "error");
  assert.equal(errSt.dls, 1);

  // 2) 重试 → 调用 download（参数正确）→ 轮询到进度 → 下载完成自动 install → 需要权限
  await page.evaluate(() => { window.__upd.fail = false; window.__upd.tick = 0; });
  await page.locator('#updAction [data-act="updateDownload"]').click();
  // 轮询进度：显示已下载/总量/百分比与实时速度
  await page.waitForFunction(() => { const a = document.querySelector("#updAction"); return a && a.innerText.includes("2.0 MB/s"); }, null, { timeout: 5000 });
  let prog = await page.evaluate(() => ({ txt: document.querySelector("#updAction").innerText.replace(/\n+/g, " "), rt: UPD.runtime() }));
  assert.ok(prog.txt.includes("50%") && prog.txt.includes("正在下载 5.0 MB / 10.0 MB"), "进度文案应含已下载/总量/百分比: " + prog.txt);
  assert.equal(prog.rt.phase, "downloading");
  assert.equal(prog.rt.speed, 2097152);
  await page.waitForFunction(() => window.__upd.installs.length === 1, null, { timeout: 6000 });
  let dl = await page.evaluate(() => ({ args: window.__upd.downloads[1], installs: window.__upd.installs, rt: UPD.runtime(), action: document.querySelector("#updAction").innerText.replace(/\n+/g, " "), btn: document.querySelector('#updAction [data-act="updateInstall"]')?.innerText }));
  assert.equal(dl.args.url, FEED_NEW.android.url);
  assert.deepEqual(dl.args.urls, FEED_URLS, "download 应把主线路 + mirrors 一起交给原生端测速");
  assert.equal(dl.args.version, "9.9.9");
  assert.equal(dl.args.sha256, sha256);
  assert.equal(dl.rt.phase, "need_permission");
  assert.equal(dl.btn, "去设置允许安装");
  assert.ok(dl.action.includes("系统需要允许本应用安装未知来源的应用"), dl.action);
  assert.equal(dl.installs.length, 1);
  assert.deepEqual(dl.installs[0], {}, "install 不带参数：只安装已下载并校验过的缓存包");

  // 3) 用户在系统设置里授权后回到应用（visibilitychange）→ 自动再次 install → 已调起系统安装
  await page.evaluate(() => { window.__upd.canInstall = true; document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForFunction(() => window.__upd.installs.length === 2, null, { timeout: 5000 });
  await page.waitForFunction(() => document.querySelector("#updAction").innerText.includes("已调起系统安装程序"), null, { timeout: 4000 });
  let inst = await page.evaluate(() => ({ rt: UPD.runtime(), action: document.querySelector("#updAction").innerText.replace(/\n+/g, " "), btn: document.querySelector('#updAction [data-act="updateClose"]')?.innerText }));
  assert.equal(inst.rt.phase, "installing");
  assert.equal(inst.btn, "知道了");
  assert.ok(inst.action.includes("按提示点「安装」→「更新」"), inst.action);

  // 4) 进入安装阶段后不再继续轮询 status
  const pollBefore = await page.evaluate(() => window.__upd.statusAfterDone);
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(() => window.__upd.statusAfterDone), pollBefore, "下载/安装流程结束后应停止轮询");

  // 5) 未授权时 dispatch visibilitychange 不应反复弹设置页（canInstall=false 时不重复 install）
  await page.locator('#updAction [data-act="updateClose"]').click();
  await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => document.querySelector("#sheet").innerHTML), "");
  await context.close();

  // 6) need_permission 状态下用户直接返回（未授权）→ 不重复调 install
  const ctx2 = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA });
  await ctx2.addInitScript(init);
  const p2 = await ctx2.newPage();
  p2.on("pageerror", e => errors.push(String(e)));
  await p2.route("**/update.json*", route => route.fulfill({ contentType: "application/json", body: JSON.stringify(FEED_NEW) }));
  await p2.goto(url);
  await p2.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await p2.waitForTimeout(300);
  await p2.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await p2.waitForSelector(".update-bar", { timeout: 8000 });
  await p2.evaluate(() => UPD.open());
  await p2.waitForSelector("#updAction");
  await p2.locator('#updAction [data-act="updateDownload"]').click();
  await p2.waitForFunction(() => window.__upd.installs.length === 1 && UPD.runtime().phase === "need_permission", null, { timeout: 6000 });
  await p2.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await p2.waitForTimeout(900);
  assert.equal(await p2.evaluate(() => window.__upd.installs.length), 1, "未授权直接返回时不应反复调起系统设置");
  assert.equal(await p2.evaluate(() => UPD.runtime().phase), "need_permission");
  // 已下载完成的包：关闭再打开弹层不会重新下载（仍停在权限引导，不自动重复调起设置）
  await p2.evaluate(() => { closeSheet(); UPD.open(); });
  await p2.waitForTimeout(900);
  assert.equal(await p2.evaluate(() => window.__upd.downloads.length), 1, "缓存命中时不应重复下载");
  assert.equal(await p2.evaluate(() => window.__upd.installs.length), 1, "未授权时重新打开弹层不应自动再调起设置");
  assert.equal(await p2.locator('#updAction [data-act="updateInstall"]').innerText(), "去设置允许安装");
  // 点了「去设置允许安装」再去授权：重新打开弹层后自动继续安装（无需再点）
  await p2.evaluate(() => { window.__upd.canInstall = true; closeSheet(); UPD.open(); });
  await p2.waitForFunction(() => window.__upd.installs.length === 2 && UPD.runtime().phase === "installing", null, { timeout: 4000 });
  assert.equal(await p2.evaluate(() => window.__upd.downloads.length), 1, "安装阶段仍不应重新下载");
  await ctx2.close();
}

assert.deepEqual(errors, [], "页面不应抛出脚本错误: " + errors.join(" | "));
await browser.close();
server.close();
console.log("phase6-auto-update ok");
