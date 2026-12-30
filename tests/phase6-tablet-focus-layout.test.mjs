// V1.6.30 平板显示修复：
// 1) 安卓安装版顶部空白：原生 MainActivity 给根内容留了系统栏安全区，网页 .topnav 又叠了一份 env(safe-area-inset-top)；
//    原生容器（html.native）内把安全区变量归零，避免同一份安全区叠加两次；网页版浏览器仍按 env() 生效；
// 2) 专注页「番茄 25」模式行与科目行贴太近：V1.6.25 包裹的 .focus-normal 恢复 flex 布局与行间距（22px / 手机 12px），
//    科目行再额外留 6px / 4px。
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
const html = await readFile(join(root, "index.html"), "utf8");
assert.ok(html.includes("html.native{--sa-t:0px;--sa-r:0px;--sa-b:0px;--sa-l:0px}"), "缺少 html.native 安全区归零规则");
assert.ok(html.includes("--sa-t:env(safe-area-inset-top,0px);--sa-r:env(safe-area-inset-right,0px);--sa-b:env(safe-area-inset-bottom,0px);--sa-l:env(safe-area-inset-left,0px)"), "缺少 :root 安全区变量定义");
const envUses = html.split("env(safe-area-inset").length - 1;
assert.equal(envUses, 4, "除 :root 变量定义外不应再直接使用 env(safe-area-inset-*)（实际 " + envUses + " 处）");
assert.ok(html.includes(".focus-normal{display:flex;flex-direction:column;align-items:center;gap:22px;width:100%}"), "缺少 .focus-normal flex 布局");
assert.ok(html.includes(".focus-normal>.subj-pick{margin-top:6px}"), "缺少科目行额外上边距（宽屏）");
assert.ok(html.includes(".focus-normal{gap:12px}") && html.includes(".focus-normal>.subj-pick{margin-top:4px}"), "缺少窄屏 .focus-normal 间距规则");
assert.ok(html.includes("function markNative()"), "缺少原生容器标记函数");

const sleep = ms => new Promise(r => setTimeout(r, ms));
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
  await page.waitForTimeout(450);
  await page.evaluate(async () => { saveS({ mode: "zsb", examDate: "2028-03-25", major: "电子信息工程" }); applyMode("zsb"); await DB.flush(); });
  return page;
}
// 模拟安卓 WebView 上报的安全区（Chrome 130+ 在 edge-to-edge 下 env(safe-area-inset-top) 等于状态栏高度）
const SA_SIM = ":root{--sa-t:30px;--sa-r:0px;--sa-b:20px;--sa-l:40px}";

async function measureFocus(page) {
  await page.evaluate(() => go("focus"));
  await page.waitForSelector(".focus-normal > .row");
  await page.waitForTimeout(350);
  return page.evaluate(() => {
    const nav = document.querySelector(".topnav"), cs = getComputedStyle(nav);
    const htmlCs = getComputedStyle(document.documentElement);
    const mainCs = getComputedStyle(document.querySelector("main"));
    const fn = getComputedStyle(document.querySelector(".focus-normal"));
    const row = document.querySelector(".focus-normal > .row").getBoundingClientRect();
    const subjEl = document.querySelector(".subj-pick"), subj = subjEl.getBoundingClientRect();
    return {
      native: document.documentElement.classList.contains("native"),
      navPadTop: cs.paddingTop, navTop: Math.round(nav.getBoundingClientRect().top),
      htmlPadTop: htmlCs.paddingTop, mainPadLeft: mainCs.paddingLeft, mainPadTop: mainCs.paddingTop,
      fnDisplay: fn.display, fnGap: fn.gap, gapRows: Math.round(subj.top - row.bottom),
      subjTop: Math.round(subj.top), subjW: Math.round(subj.width), subjBottom: Math.round(subj.bottom),
      vh: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth,
    };
  });
}

// ---------- 1. 平板 · 模拟原生容器（__TAURI__）+ 30px 顶部安全区 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 720 } });
  await ctx.addInitScript(() => { window.__TAURI__ = { core: { invoke: async () => "{}" } }; });
  const page = await openApp(ctx);
  await page.addStyleTag({ content: SA_SIM });
  const m = await measureFocus(page);
  assert.equal(m.native, true, "有 __TAURI__ 时 html 应带 native 类");
  assert.equal(m.navPadTop, "10px", "原生容器内顶部导航不应再叠加 env 安全区（应为 10px）");
  assert.equal(m.htmlPadTop, "0px", "原生容器内 html 顶部内边距应归零");
  assert.equal(m.mainPadLeft, "28px", "原生容器内左右安全区已由原生层处理，main 左边距应为 28px");
  assert.equal(m.mainPadTop, "22px");
  assert.equal(m.navTop, 0);
  assert.equal(m.fnDisplay, "flex", ".focus-normal 应为 flex 布局");
  assert.equal(m.fnGap, "22px", "宽屏 .focus-normal 行间距应为 22px");
  assert.equal(m.gapRows, 28, "模式行与科目行间距应为 22 + 6 = 28px（实际 " + m.gapRows + "）");
  assert.ok(m.subjW <= 420, "科目行宽度不超过 420px");
  assert.equal(m.overflow, 0, "1100px 平板不应有横向溢出");
  // 对照：若不是 native，同样 30px 安全区会让 topnav 多出 30px 空白（已由网页版用例覆盖）
  await ctx.close();
}

// ---------- 2. 平板 · 网页版（无 __TAURI__）：env 变量路径仍然生效 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 720 } });
  const page = await openApp(ctx);
  await page.addStyleTag({ content: SA_SIM });
  const m = await measureFocus(page);
  assert.equal(m.native, false, "网页版不应带 native 类");
  assert.equal(m.navPadTop, "40px", "网页版 .topnav 仍应读取 env 安全区（10 + 30px）");
  assert.equal(m.htmlPadTop, "30px", "网页版 html 顶部内边距仍读取 env（30px）");
  assert.equal(m.mainPadLeft, "40px", "网页版 main 左边距仍按 max(28px, env-left) 生效");
  assert.equal(m.gapRows, 28);
  assert.equal(m.overflow, 0);
  await ctx.close();
}

// ---------- 3. 手机 390：两行间距 12 + 4 = 16px，无横向溢出，专注页主要内容在首屏内 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await openApp(ctx);
  const m = await measureFocus(page);
  assert.equal(m.native, false);
  assert.equal(m.fnDisplay, "flex");
  assert.equal(m.fnGap, "12px", "手机 .focus-normal 行间距应为 12px");
  assert.equal(m.gapRows, 16, "手机模式行与科目行间距应为 12 + 4 = 16px（实际 " + m.gapRows + "）");
  assert.equal(m.overflow, 0, "390px 不应有横向溢出");
  assert.ok(m.subjBottom < m.vh * 0.5, "手机首屏应能看到科目行与圆环主体");
  await ctx.close();
}

await sleep(50);
assert.deepEqual(errors, [], "页面不应有运行时错误: " + errors.join(" | "));
await browser.close();
server.close();
console.log("phase6-tablet-focus-layout ok");
