// V1.6.34 沉浸模式整屏垂直居中：
// 手机竖屏沉浸（body.zen）此前内容贴顶、底部大片空白（窄屏 .focus-page 为 min-height:0 + flex-start），
// 且 main 仍保留给底部导航的 56~100px 内边距；平板沉浸底部也有约 72px 空隙。
// 现在沉浸下 main 去掉底部预留、.focus-page 占满整屏并垂直居中；退出沉浸恢复原布局。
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

async function measure(page) {
  return page.evaluate(() => {
    const fp = document.querySelector(".focus-page"), fr = fp.getBoundingClientRect();
    const main = document.querySelector("main"), mr = main.getBoundingClientRect();
    const pomo = document.querySelector(".pomo"), pr = pomo.getBoundingClientRect();
    const last = [...fp.children].filter(el => el.getBoundingClientRect().height > 0).pop().getBoundingClientRect();
    const fpCs = getComputedStyle(fp), mcs = getComputedStyle(main);
    const mid = (fr.top + fr.bottom) / 2;
    return {
      zen: document.body.classList.contains("zen"),
      vh: innerHeight,
      fp: { top: Math.round(fr.top), bottom: Math.round(fr.bottom), h: Math.round(fr.height), justify: fpCs.justifyContent, minH: fpCs.minHeight },
      mainPadBottom: mcs.paddingBottom,
      blockCenterOffset: Math.round(Math.abs((pr.top + last.bottom) / 2 - mid)),
      overflowY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });
}

// ---------- 1. 手机竖屏 390×844 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: "block" });
  const page = await openApp(ctx);
  await page.evaluate(() => go("focus"));
  await page.waitForSelector('[data-act="zen"]');
  // 沉浸前：窄屏布局为贴顶（flex-start），此处仅确认基准
  const before = await measure(page);
  assert.equal(before.zen, false);
  assert.equal(before.fp.justify, "flex-start");
  // 进入沉浸
  await page.locator('[data-act="zen"]').click();
  await page.waitForTimeout(350);
  const zen = await measure(page);
  assert.equal(zen.zen, true);
  assert.equal(zen.fp.justify, "center", "沉浸下内容应垂直居中");
  assert.equal(zen.mainPadBottom, "16px", "沉浸下应去掉为底部导航预留的 100px 内边距");
  assert.equal(zen.fp.top, 14, "focus-page 应从 main 顶部开始");
  assert.ok(zen.fp.bottom >= zen.vh - 17, "focus-page 底部应到达视口底部（留 16px 内边距），实际 bottom=" + zen.fp.bottom + " vh=" + zen.vh);
  assert.ok(zen.fp.h >= zen.vh - 31, "focus-page 应占满整屏可用高度");
  assert.ok(zen.blockCenterOffset <= 8, "沉浸内容块应整体垂直居中，偏移 " + zen.blockCenterOffset + "px");
  assert.equal(zen.overflowY, 0, "沉浸下不应出现纵向滚动");
  assert.equal(zen.overflowX, 0);
  await page.screenshot({ path: resolve(root, "../zen_center_phone.png") });
  // 退出沉浸恢复
  await page.locator('[data-act="zen"]').click();
  await page.waitForTimeout(300);
  const out = await measure(page);
  assert.equal(out.zen, false);
  assert.equal(out.fp.justify, "flex-start", "退出沉浸恢复窄屏原布局");
  await ctx.close();
}

// ---------- 2. 平板 1100×720 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 720 }, serviceWorkers: "block" });
  const page = await openApp(ctx);
  await page.evaluate(() => go("focus"));
  await page.waitForSelector('[data-act="zen"]');
  await page.locator('[data-act="zen"]').click();
  await page.waitForTimeout(350);
  const zen = await measure(page);
  assert.equal(zen.zen, true);
  assert.equal(zen.fp.justify, "center");
  assert.equal(zen.mainPadBottom, "22px", "沉浸下宽屏底部内边距应为 22px");
  assert.ok(zen.fp.bottom >= zen.vh - 23, "focus-page 底部应到达视口底部（留 22px 内边距），实际 bottom=" + zen.fp.bottom + " vh=" + zen.vh);
  assert.ok(zen.fp.h >= zen.vh - 45, "focus-page 应占满整屏可用高度");
  assert.ok(zen.blockCenterOffset <= 8);
  assert.equal(zen.overflowY, 0);
  assert.equal(zen.overflowX, 0);
  await page.screenshot({ path: resolve(root, "../zen_center_tablet.png") });
  await ctx.close();
}

await new Promise(r => setTimeout(r, 50));
assert.deepEqual(errors, [], "页面不应有运行时错误: " + errors.join(" | "));
await browser.close();
server.close();
console.log("phase6-zen-center ok");
