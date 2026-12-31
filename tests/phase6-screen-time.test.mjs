// V1.6.31 屏幕时间（App 前台运行时间）：
// 1) 安卓安装版：读取系统「使用情况访问」记录 → 当天各 App 前台时长列表（名称、图标、时长、占比条、分钟刻度、合计）；
//    左右切换日期；点击单个 App 打开近一周趋势弹层（7 天柱状图、当天高亮、合计/日均/最高）；390px 无横向溢出；
// 2) 未开启「使用情况访问」权限：显示开启引导 → 去系统设置 → 返回后自动重新检查并加载；未授权时不请求 daily；
// 3) 读取失败显示原因可重试；网页版 / 电脑版显示「仅安卓安装版支持」；统计页内嵌同一张卡片；V1.6.36 起「更多」不再列屏幕时间入口（统计页已有）；
//    统计页（vStats）内嵌同一张屏幕时间卡片：加载、切换日期、点 App 看一周趋势；
//    最近 7 天快捷按钮一点即切、记住上次选的日期（重进 / 刷新不跳回今天）、未来日期被拒（V1.6.33）；
// 4) 原生侧配置：PACKAGE_USAGE_STATS、queries(MAIN/LAUNCHER)、usage 插件命令与 capabilities、UsagePlugin 关键实现。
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

// ---------- 0. 静态检查：原生配置 ----------
{
  const html = await readFile(join(root, "index.html"), "utf8");
  assert.ok(html.includes('["usage","屏幕时间"]'), "VIEWS 应包含 usage 视图");
  assert.ok(!html.includes('["usage", "屏幕时间", "每天各 App 前台运行时长与一周趋势"]'), "V1.6.36 起更多页不应再有屏幕时间入口（统计页已有）");
  assert.ok(html.includes('usageCardHTML(true)'), "统计页应内嵌屏幕时间卡片");
  assert.ok(html.includes("plugin:usage|"), "前端应通过 plugin:usage| 调用原生插件");
  assert.ok(html.includes("usage: vUsage") && html.includes("function vUsage()"), "render 应分发到 vUsage");
  const manifest = await readFile(join(root, "src-tauri/gen/android/app/src/main/AndroidManifest.xml"), "utf8");
  assert.ok(manifest.includes('android.permission.PACKAGE_USAGE_STATS'), "AndroidManifest 应声明 PACKAGE_USAGE_STATS");
  assert.ok(manifest.includes("<queries>") && manifest.includes("android.intent.category.LAUNCHER"), "AndroidManifest 应有 queries MAIN/LAUNCHER 以便读取 App 名称与图标");
  assert.ok(manifest.includes('xmlns:tools="http://schemas.android.com/tools"'), "AndroidManifest 应声明 tools 命名空间");
  const build = await readFile(join(root, "src-tauri/build.rs"), "utf8");
  assert.ok(build.includes('"usage"') && build.includes("openSettings") && build.includes('"daily"') && build.includes('"week"'), "build.rs 应注册 usage 内联插件命令");
  const cap = JSON.parse(await readFile(join(root, "src-tauri/capabilities/default.json"), "utf8"));
  assert.ok(cap.permissions.includes("usage:default"), "capabilities 应放行 usage:default");
  assert.ok(cap.permissions.includes("updater:default"), "capabilities 仍应保留 updater:default");
  const lib = await readFile(join(root, "src-tauri/lib.rs"), "utf8");
  assert.ok(lib.includes("mod usage") && lib.includes('"UsagePlugin"') && lib.includes("usage::init()"), "lib.rs 应注册 UsagePlugin");
  const kt = await readFile(join(root, "src-tauri/gen/android/app/src/main/java/io/github/kaoyan_desk/study/UsagePlugin.kt"), "utf8");
  for (const key of ["queryAndAggregateUsageStats", "totalTimeInForeground", "OPSTR_GET_USAGE_STATS", "ACTION_USAGE_ACCESS_SETTINGS", "getLaunchIntentForPackage", "data:image/png;base64,", "fun week("]) {
    assert.ok(kt.includes(key), "UsagePlugin.kt 应包含 " + key);
  }
}

const UA = "Mozilla/5.0 (Linux; Android 15; 23116PN5BC) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36";
const ITEMS = [
  { pkg: "com.ss.android.ugc.aweme", name: "抖音", ms: 410 * 60000, icon: "" },
  { pkg: "com.tencent.weread", name: "微信读书", ms: 46 * 60000, icon: "" },
  { pkg: "com.tencent.mm", name: "微信", ms: 39 * 60000, icon: "" },
  { pkg: "com.openai.chatgpt", name: "ChatGPT", ms: 27 * 60000, icon: "" },
  { pkg: "com.example.tiny", name: "小工具", ms: 1 * 60000, icon: "" },
];
const WEEK_MS = [120, 300, 45, 0, 180, 260, 410].map(m => m * 60000); // 最后一天（当天）410 分钟为最高

function usageInit({ granted = true, failOnce = false } = {}) {
  return `(() => {
    const now = new Date();
    const pad = n => String(n).padStart(2, "0");
    const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    const add = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
    const today = ymd(now);
    const items = ${JSON.stringify(ITEMS)};
    const weekMs = ${JSON.stringify(WEEK_MS)};
    const u = window.__usage = { granted: ${granted}, failOnce: ${failOnce}, calls: [], settings: 0, today };
    window.__TAURI__ = { core: { invoke: async (cmd, args) => {
      args = args || {}; u.calls.push([cmd, args]);
      if (cmd === "plugin:usage|permission") return { granted: u.granted };
      if (cmd === "plugin:usage|openSettings") { u.settings++; return { opened: true }; }
      if (cmd === "plugin:usage|daily") {
        if (!u.granted) return { granted: false, items: [] };
        if (u.failOnce) { u.failOnce = false; throw "模拟读取失败"; }
        const mult = args.date === u.today ? 1 : 0.5;
        const list = items.map(x => ({ ...x, ms: Math.round(x.ms * mult) }));
        return { granted: true, date: args.date, total: list.reduce((a, x) => a + x.ms, 0), items: list };
      }
      if (cmd === "plugin:usage|week") {
        if (!u.granted) return { granted: false, days: [] };
        const days = []; for (let i = 6; i >= 0; i--) days.push(add(args.date, -i));
        return { granted: true, packageName: args.packageName, days: days.map((d, i) => ({ date: d, ms: weekMs[i] })) };
      }
      return {};
    } } };
  })();`;
}

const browser = await launchBrowser();
const errors = [];
const feedStub = r => r.fulfill({ contentType: "application/json", body: JSON.stringify({ app: "kaoyan-desk", version: "1.0.0", notes: [] }) });

async function openApp(ctx) {
  const page = await ctx.newPage();
  page.on("pageerror", e => errors.push(String(e)));
  await page.route("**/update.json*", feedStub);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(320);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(420);
  return page;
}

// ---------- 1. 安卓手机 390：列表 / 日期切换 / 一周趋势弹层 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: "block" });
  await ctx.addInitScript(usageInit({ granted: true }));
  const page = await openApp(ctx);

  // V1.6.36 起「更多」不再列屏幕时间入口，独立页经 #usage 直达
  await page.evaluate(() => go("usage"));
  await page.waitForSelector(".usage-row", { timeout: 6000 });
  await page.waitForTimeout(250);

  const list = await page.evaluate(() => ({
    view: ui.view,
    title: document.querySelector(".page-head h1")?.textContent,
    date: document.querySelector(".usage-title b")?.textContent,
    today: window.__usage.today,
    rows: [...document.querySelectorAll(".usage-row")].map(r => ({
      name: r.querySelector(".usage-name").textContent,
      dur: r.querySelector(".usage-dur").textContent,
      w: parseFloat(r.querySelector(".usage-track i").style.width),
      bg: r.querySelector(".usage-track i").style.background,
      ic: r.querySelector(".usage-ic").textContent,
    })),
    ticks: [...document.querySelectorAll(".usage-axis span")].map(x => x.textContent),
    sum: document.querySelector(".usage-sum")?.textContent,
    nextDisabled: document.querySelector('[data-act="usageDay"][data-d="1"]').disabled,
    dailyCalls: window.__usage.calls.filter(c => c[0] === "plugin:usage|daily").map(c => c[1].date),
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  assert.equal(list.view, "usage");
  assert.equal(list.title, "App 前台运行时间");
  assert.equal(list.date, list.today, "默认显示今天");
  assert.deepEqual(list.rows.map(r => r.name), ["抖音", "微信读书", "微信", "ChatGPT", "小工具"], "按前台时长从高到低排列");
  assert.deepEqual(list.rows.map(r => r.dur), ["6 小时 50 分钟", "46 分钟", "39 分钟", "27 分钟", "1 分钟"]);
  assert.ok(Math.abs(list.rows[0].w - 410 / 480 * 100) < 0.2, "最大 App 的条宽应约为 85.4%（刻度上限 480 分钟）");
  assert.ok(list.rows[4].w <= 3 && list.rows[4].w >= 1.5, "1 分钟的小条应有最小可见宽度");
  assert.equal(list.ticks[0], "0");
  assert.equal(list.ticks[list.ticks.length - 1], "480");
  assert.equal(list.ticks.length, 5);
  assert.equal(list.sum, "共 5 个 App · 合计 8 小时 43 分钟");
  assert.equal(list.nextDisabled, true, "今天不能再往后翻");
  assert.deepEqual(list.dailyCalls, [list.today], "进入页面只请求一次当天数据");
  assert.equal(list.rows[0].ic, "抖", "没有图标数据时显示名称首字");
  assert.equal(list.overflow, 0, "390px 不应有横向溢出");

  // 前一天
  await page.locator('[data-act="usageDay"][data-d="-1"]').click();
  await page.waitForFunction(() => document.querySelector(".usage-title b")?.textContent !== window.__usage.today, null, { timeout: 4000 });
  await page.waitForTimeout(450);
  const prev = await page.evaluate(() => ({
    date: document.querySelector(".usage-title b")?.textContent,
    nextDisabled: document.querySelector('[data-act="usageDay"][data-d="1"]').disabled,
    firstDur: document.querySelector(".usage-dur")?.textContent,
    calls: window.__usage.calls.filter(c => c[0] === "plugin:usage|daily").map(c => c[1].date),
  }));
  assert.notEqual(prev.date, list.today);
  assert.equal(prev.nextDisabled, false, "不是今天时右箭头可用");
  assert.equal(prev.firstDur, "3 小时 25 分钟", "模拟数据：前一天为当天一半");
  assert.equal(prev.calls.length, 2);
  assert.equal(prev.calls[1], prev.date);

  // 回到今天
  await page.locator('[data-act="usageDay"][data-d="1"]').click();
  await page.waitForFunction(() => document.querySelector(".usage-title b")?.textContent === window.__usage.today, null, { timeout: 4000 });
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(() => document.querySelector('[data-act="usageDay"][data-d="1"]').disabled), true);

  // 点击抖音 → 一周趋势弹层
  await page.locator(".usage-row").first().click();
  await page.waitForSelector(".sheet .uw-col", { timeout: 5000 });
  await page.waitForTimeout(200);
  const week = await page.evaluate(() => ({
    title: document.querySelector(".sheet h2")?.textContent,
    cols: [...document.querySelectorAll(".uw-col")].map(c => ({
      lbl: c.querySelector(".uw-lbl").textContent,
      date: c.querySelector(".uw-date").textContent,
      val: c.querySelector(".uw-val").textContent,
      h: parseFloat(c.querySelector(".uw-bar i").style.height),
    })),
    sum: document.querySelector(".uw-sum")?.innerText.replace(/\n+/g, " "),
    weekCall: window.__usage.calls.filter(c => c[0] === "plugin:usage|week").slice(-1)[0],
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  assert.equal(week.title, "近一周 · 抖音");
  assert.equal(week.cols.length, 7, "一周趋势应有 7 根柱子");
  assert.equal(week.cols[6].lbl, "当天", "最后一天（所选日期）高亮为当天");
  assert.equal(week.cols[6].date, list.today.slice(5));
  assert.equal(week.cols[6].h, 100, "当天 410 分钟是本周最高，柱高 100%");
  assert.equal(week.cols[3].val, "—", "0 分钟的日期显示 —");
  assert.ok(week.sum.includes("合计 21 小时 55 分钟") && week.sum.includes("最高 6 小时 50 分钟"), week.sum);
  assert.equal(week.weekCall[1].packageName, "com.ss.android.ugc.aweme");
  assert.equal(week.weekCall[1].date, list.today);
  assert.equal(week.overflow, 0, "弹层在 390px 下不应横向溢出");

  // 关闭弹层
  await page.locator(".sheet .x").click();
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.querySelector("#sheet").innerHTML.length), 0);
  await ctx.close();
}

// ---------- 2. 未授权 → 去系统设置 → 返回自动加载 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: "block" });
  await ctx.addInitScript(usageInit({ granted: false }));
  const page = await openApp(ctx);
  await page.evaluate(() => go("usage"));
  await page.waitForSelector(".usage-perm", { timeout: 6000 });
  await page.waitForTimeout(200);
  const card = await page.evaluate(() => ({
    txt: document.querySelector(".usage-perm")?.innerText.replace(/\n+/g, " | "),
    rows: document.querySelectorAll(".usage-row").length,
    daily: window.__usage.calls.filter(c => c[0] === "plugin:usage|daily").length,
  }));
  assert.ok(card.txt.includes("需要开启「使用情况访问」权限") && card.txt.includes("去系统设置开启") && card.txt.includes("我已开启，重新检查"), card.txt);
  assert.equal(card.rows, 0);
  assert.equal(card.daily, 0, "没有权限时不应请求 daily");

  await page.locator('[data-act="usagePerm"]').click();
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => window.__usage.settings), 1, "点「去系统设置开启」应调用 openSettings");

  // 授权后返回应用（visibilitychange）
  await page.evaluate(() => { window.__usage.granted = true; document.dispatchEvent(new Event("visibilitychange")); });
  await page.waitForSelector(".usage-row", { timeout: 5000 });
  const after = await page.evaluate(() => ({ rows: document.querySelectorAll(".usage-row").length, perm: !!document.querySelector(".usage-perm") }));
  assert.equal(after.rows, 5, "授权返回后应自动加载列表");
  assert.equal(after.perm, false);
  await ctx.close();
}

// ---------- 3. 读取失败 → 显示原因 → 重试恢复 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: "block" });
  await ctx.addInitScript(usageInit({ granted: true, failOnce: true }));
  const page = await openApp(ctx);
  await page.evaluate(() => go("usage"));
  await page.waitForFunction(() => document.querySelector(".usage-empty")?.innerText.includes("读取失败"), null, { timeout: 6000 });
  const errTxt = await page.evaluate(() => document.querySelector(".usage-empty").innerText.replace(/\n+/g, " "));
  assert.ok(errTxt.includes("模拟读取失败") && errTxt.includes("重试"), errTxt);
  await page.locator('[data-act="usageRecheck"]').click();
  await page.waitForSelector(".usage-row", { timeout: 5000 });
  assert.equal(await page.evaluate(() => document.querySelectorAll(".usage-row").length), 5);
  await ctx.close();
}

// ---------- 4. 平板 1100：无溢出 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 720 }, userAgent: UA, serviceWorkers: "block" });
  await ctx.addInitScript(usageInit({ granted: true }));
  const page = await openApp(ctx);
  await page.evaluate(() => go("usage"));
  await page.waitForSelector(".usage-row", { timeout: 6000 });
  await page.waitForTimeout(200);
  const m = await page.evaluate(() => ({ rows: document.querySelectorAll(".usage-row").length, overflow: document.documentElement.scrollWidth - innerWidth, w: document.querySelector(".usage-row").getBoundingClientRect().width }));
  assert.equal(m.rows, 5);
  assert.equal(m.overflow, 0);
  assert.ok(m.w > 800, "平板下条形图应铺满内容宽度");
  await ctx.close();
}

// ---------- 5. 网页版 / 电脑版：说明仅安卓安装版支持 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const page = await openApp(ctx);
  await page.evaluate(() => go("usage"));
  await page.waitForSelector(".usage-empty", { timeout: 4000 });
  const web = await page.evaluate(() => ({
    txt: document.querySelector(".usage-empty").innerText.replace(/\n+/g, " "),
    rows: document.querySelectorAll(".usage-row").length,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  assert.ok(web.txt.includes("仅安卓安装版支持") && web.txt.includes("网页版和电脑版读不到"), web.txt);
  assert.equal(web.rows, 0);
  assert.equal(web.overflow, 0);
  await ctx.close();
}

// ---------- 6. 统计页（vStats）内嵌屏幕时间卡片 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: "block" });
  await ctx.addInitScript(usageInit({ granted: true }));
  const page = await openApp(ctx);
  await page.evaluate(() => go("stats"));
  await page.waitForSelector("#main #usageCard .usage-row", { timeout: 6000 });
  await page.waitForTimeout(200);
  const st = await page.evaluate(() => ({
    view: ui.view,
    h1: document.querySelector(".page-head h1")?.textContent,
    head: document.querySelector("#usageCard .card-head h2")?.textContent,
    rows: [...document.querySelectorAll("#usageCard .usage-row .usage-name")].map(x => x.textContent),
    date: document.querySelector("#usageCard .usage-title b")?.textContent,
    today: window.__usage.today,
    daily: window.__usage.calls.filter(c => c[0] === "plugin:usage|daily").map(c => c[1].date),
    overflow: document.documentElement.scrollWidth - innerWidth,
    statsStillThere: document.body.innerText.includes("近 6 个月趋势") && document.body.innerText.includes("专注统计"),
  }));
  assert.equal(st.view, "stats");
  assert.equal(st.h1, "专注统计");
  assert.equal(st.head, "屏幕时间", "统计页里应有屏幕时间卡片");
  assert.deepEqual(st.rows, ["抖音", "微信读书", "微信", "ChatGPT", "小工具"], "统计页内同样按前台时长降序");
  assert.equal(st.date, st.today);
  assert.deepEqual(st.daily, [st.today], "进入统计页只请求一次当天数据");
  assert.equal(st.overflow, 0, "统计页 390px 不应有横向溢出");
  assert.equal(st.statsStillThere, true, "原有统计内容应保留");
  // 统计页内切换日期
  await page.locator('#usageCard [data-act="usageDay"][data-d="-1"]').click();
  await page.waitForFunction(() => document.querySelector("#usageCard .usage-title b")?.textContent !== window.__usage.today, null, { timeout: 4000 });
  await page.waitForTimeout(450);
  const prev = await page.evaluate(() => ({
    date: document.querySelector("#usageCard .usage-title b")?.textContent,
    first: document.querySelector("#usageCard .usage-dur")?.textContent,
    view: ui.view,
    nextDisabled: document.querySelector('#usageCard [data-act="usageDay"][data-d="1"]').disabled,
  }));
  assert.equal(prev.view, "stats", "切换日期后仍留在统计页");
  assert.notEqual(prev.date, st.today);
  assert.equal(prev.first, "3 小时 25 分钟");
  assert.equal(prev.nextDisabled, false);
  // 统计页内点 App → 一周趋势弹层
  await page.locator("#usageCard .usage-row").first().click();
  await page.waitForSelector(".sheet .uw-col", { timeout: 5000 });
  const wk = await page.evaluate(() => ({ title: document.querySelector(".sheet h2")?.textContent, cols: document.querySelectorAll(".uw-col").length }));
  assert.equal(wk.title, "近一周 · 抖音");
  assert.equal(wk.cols, 7);
  await page.locator(".sheet .x").click();
  await page.waitForTimeout(150);
  await ctx.close();
}

// ---------- 7. 日期快捷选择（最近 7 天）与记住所选日期 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: UA, serviceWorkers: "block" });
  await ctx.addInitScript(usageInit({ granted: true }));
  let page = await openApp(ctx);
  await page.evaluate(() => go("usage"));
  await page.waitForSelector(".usage-row", { timeout: 6000 });
  await page.waitForTimeout(200);

  const chips = await page.evaluate(() => ({
    n: document.querySelectorAll(".usage-days .usage-day").length,
    labels: [...document.querySelectorAll(".usage-days .usage-day b")].map(x => x.textContent),
    dates: [...document.querySelectorAll(".usage-days .usage-day")].map(x => x.dataset.d),
    on: [...document.querySelectorAll(".usage-days .usage-day.on")].map(x => x.dataset.d),
    today: window.__usage.today,
  }));
  assert.equal(chips.n, 7, "应显示最近 7 天快捷按钮");
  assert.equal(chips.labels[6], "今天");
  assert.equal(chips.labels[5], "昨天");
  assert.equal(chips.dates[6], chips.today);
  assert.deepEqual(chips.on, [chips.today], "默认高亮今天");

  // 一点切换到昨天（不用点箭头）
  const yesterday = chips.dates[5];
  await page.locator(`.usage-days .usage-day[data-d="${yesterday}"]`).click();
  await page.waitForFunction(d => document.querySelector(".usage-title b")?.textContent === d, yesterday, { timeout: 4000 });
  await page.waitForSelector(".usage-row", { timeout: 5000 });
  await page.waitForTimeout(300);
  const picked = await page.evaluate(() => ({
    date: document.querySelector(".usage-title b")?.textContent,
    first: document.querySelector(".usage-dur")?.textContent,
    on: [...document.querySelectorAll(".usage-days .usage-day.on")].map(x => x.dataset.d),
    saved: DB.get("meta", "usageSel")?.date,
  }));
  assert.equal(picked.date, yesterday);
  assert.equal(picked.first, "3 小时 25 分钟");
  assert.deepEqual(picked.on, [yesterday], "高亮应移到昨天");
  assert.equal(picked.saved, yesterday, "所选日期应写入 meta.usageSel");

  // 刷新页面（相当于退出重进 / 重启应用）后仍停在上次选的昨天，不自动跳回今天
  await page.reload();
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(320);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(420);
  await page.evaluate(() => go("usage"));
  await page.waitForSelector(".usage-row", { timeout: 6000 });
  await page.waitForTimeout(250);
  const afterReload = await page.evaluate(() => ({
    date: document.querySelector(".usage-title b")?.textContent,
    first: document.querySelector(".usage-dur")?.textContent,
    on: [...document.querySelectorAll(".usage-days .usage-day.on")].map(x => x.dataset.d),
    daily: window.__usage.calls.filter(c => c[0] === "plugin:usage|daily").map(c => c[1].date),
  }));
  assert.equal(afterReload.date, yesterday, "重进后应记住上次选的日期（不再自动跳回今天）");
  assert.equal(afterReload.first, "3 小时 25 分钟");
  assert.deepEqual(afterReload.on, [yesterday]);
  assert.ok(afterReload.daily.includes(yesterday), "重进后应按记住的日期请求数据");

  // 统计页同样记住日期，并可一点回今天
  await page.evaluate(() => go("stats"));
  await page.waitForSelector("#usageCard .usage-row", { timeout: 6000 });
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.querySelector("#usageCard .usage-title b")?.textContent), yesterday, "统计页也应停在上次选的日期");
  await page.locator('#usageCard .usage-day[data-d="' + chips.today + '"]').click();
  await page.waitForFunction(t => document.querySelector("#usageCard .usage-title b")?.textContent === t, chips.today, { timeout: 4000 });
  await page.waitForTimeout(350);
  const backToday = await page.evaluate(() => ({
    view: ui.view,
    date: document.querySelector("#usageCard .usage-title b")?.textContent,
    on: [...document.querySelectorAll("#usageCard .usage-day.on")].map(x => x.dataset.d),
    nextDisabled: document.querySelector('#usageCard [data-act="usageDay"][data-d="1"]').disabled,
    saved: DB.get("meta", "usageSel")?.date,
  }));
  assert.equal(backToday.view, "stats");
  assert.equal(backToday.date, chips.today);
  assert.deepEqual(backToday.on, [chips.today]);
  assert.equal(backToday.nextDisabled, true, "回到今天后右箭头禁用");
  assert.equal(backToday.saved, "", "选回今天时清空保存的旧日期");

  // 未来日期被拒绝
  await page.evaluate(() => USAGE.pick(addDays(today(), 1)));
  await page.waitForTimeout(200);
  const future = await page.evaluate(() => ({ date: document.querySelector("#usageCard .usage-title b")?.textContent, toast: document.querySelector("#toast")?.textContent || "" }));
  assert.equal(future.date, chips.today, "不能切到未来日期");
  assert.ok(future.toast.includes("不能查看未来的日期"), future.toast);

  await ctx.close();
}

await new Promise(r => setTimeout(r, 50));
assert.deepEqual(errors, [], "页面不应有运行时错误: " + errors.join(" | "));
await browser.close();
server.close();
console.log("phase6-screen-time ok");
