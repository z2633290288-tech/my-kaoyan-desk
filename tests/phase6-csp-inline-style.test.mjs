// V1.6.28 修复安装版所有行内样式被 CSP 拦截（主题卡片白底白字等问题）：
// 背景：Tauri 默认会往 CSP 的 style-src 注入 nonce/hash（为 <style> 块），而按 CSP 规范，
//       一旦 style-src 里出现 nonce/hash，'unsafe-inline' 就会被忽略 → 整个页面所有 style="..." 行内样式被浏览器拒绝。
//       网页版没有这层 CSP，所以浏览器里正常；安卓安装包内主题卡片渐变、display:none 等行内样式全部失效。
// 修复：tauri.conf.json 的 app.security.dangerousDisableAssetCspModification 指定 ["style-src"]，
//       保留 `style-src 'self' 'unsafe-inline'`，不再往 style-src 加 nonce/hash。
// 本测试用真实 index.html + 模拟 Tauri 打包时给 <style> 加 nonce 的 HTML + CSP 响应头，验证修复前后的表现。
import { launchBrowser } from "./browser-helper.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const conf = JSON.parse(await readFile(join(root, "src-tauri/tauri.conf.json"), "utf8"));
const csp = conf.app?.security?.csp || "";
const disabled = conf.app?.security?.dangerousDisableAssetCspModification;

// ---------- 1. 配置层断言 ----------
assert.match(csp, /style-src 'self' 'unsafe-inline'/, "CSP 必须保留 style-src 'self' 'unsafe-inline'");
assert.ok(Array.isArray(disabled) && disabled.includes("style-src"), "必须禁止 Tauri 改写 style-src（dangerousDisableAssetCspModification: [\"style-src\"]）: " + JSON.stringify(disabled));
assert.ok(!disabled.includes("script-src"), "script-src 的 nonce/hash 保护保持不动");

// 模拟旧版 Tauri 打包：给 <style> 标签注入 nonce 占位符（禁用 style-src 改写后 Tauri 不再注入；这里按最坏情况保留 nonce 属性，验证 'unsafe-inline' 仍放行）
const rawHtml = await readFile(join(root, "index.html"), "utf8");
// 只处理第一个 <script> 之前真正的 <style> 元素（脚本里的 "<style>" 字符串是报表模板，不是样式元素）
const cut = rawHtml.indexOf("<script");
const headHtml = rawHtml.slice(0, cut).replace(/<style>/g, '<style nonce="__TAURI_STYLE_NONCE__">');
const packagedHtml = headHtml + rawHtml.slice(cut);
const injected = (packagedHtml.slice(0, cut).match(/<style nonce="__TAURI_STYLE_NONCE__">/g) || []).length;
assert.equal(injected, 2, "应给两个 <style> 块注入 Tauri 风格的 nonce 占位符");
assert.ok(!packagedHtml.slice(cut).includes('nonce="__TAURI_STYLE_NONCE__"'), "不能改动脚本字符串里的 <style>");

// 旧行为（未修复）：Tauri 把生成的 nonce 与 <style> 的 sha256 追加到 style-src，导致 unsafe-inline 失效
function brokenCsp(base) {
  return base.replace(/(style-src[^;]*)/, "$1 'nonce-TESTNONCE123' 'sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA='");
}
assert.notEqual(brokenCsp(csp), csp);
// 真实安装包里 Tauri 会给页面那一段内联脚本也生成 sha256 加进 script-src；测试页面在普通浏览器里跑，用 'unsafe-inline' 等效放行脚本，
// 只观察 style-src 对行内样式（style="..."）的处理。
const boot = c => c + "; script-src 'self' 'unsafe-inline'";

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
let activeCsp = csp;
let activeHtml = packagedHtml;
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
    if (pathname === "/" || pathname === "/index.html") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": activeCsp });
      res.end(activeHtml);
      return;
    }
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
const errors = [];
async function openWithCsp(cspHeader, html) {
  activeCsp = cspHeader; activeHtml = html || packagedHtml;
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const consoleMsgs = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => consoleMsgs.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await page.waitForTimeout(400);
  await page.evaluate(() => go("setup"));
  await page.waitForSelector("#updateCard");
  await page.waitForTimeout(300);
  const info = await page.evaluate(() => {
    const ph = document.querySelector(".tc-ph"), b = ph.querySelector("b"), cs = getComputedStyle(ph), bs = getComputedStyle(b);
    const r = ph.getBoundingClientRect();
    const stopBtn = document.querySelector("#lanStopBtn"), stopCs = stopBtn ? getComputedStyle(stopBtn) : null;
    return {
      bgImg: cs.backgroundImage, bgColor: cs.backgroundColor, color: bs.color, height: Math.round(r.height), width: Math.round(r.width),
      label: b.textContent,
      stopDisplay: stopCs ? stopCs.display : null, stopH: stopBtn ? Math.round(stopBtn.getBoundingClientRect().height) : null,
      cardH: Math.round(document.querySelector("#updateCard").getBoundingClientRect().height),
    };
  });
  return { context, page, consoleMsgs, info };
}

// ---------- 2. 修复后：打包形态下主题卡片渐变与所有行内样式正常 ----------
{
  const { context, page, consoleMsgs, info } = await openWithCsp(boot(csp), packagedHtml);
  const refused = consoleMsgs.filter(m => /Refused to apply inline style|Content Security Policy/i.test(m));
  assert.deepEqual(refused, [], "修复后的 CSP 不应再拦截任何行内样式: " + refused.slice(0, 2).join(" | "));
  assert.match(info.bgImg, /linear-gradient/, "主题卡片封面应渲染渐变背景（行内样式生效）: " + JSON.stringify(info));
  assert.equal(info.label, "上岸");
  assert.equal(info.color, "rgb(255, 255, 255)", "封面标题应为白色");
  assert.ok(info.height === 96 && info.width > 200, "封面高度应为 96px: " + JSON.stringify(info));
  // 所有依赖行内 style 的隐藏/布局也恢复：局域网停止按钮平时是 style="display:none"
  assert.equal(info.stopDisplay, "none", "行内 display:none 应生效: " + JSON.stringify(info));
  assert.ok(info.stopH === 0, "隐藏元素不应占高度: " + info.stopH);
  await context.close();
}

// ---------- 3. 旧行为复现：style-src 带 nonce/hash 时行内样式全部被拒（解释问题根因，防止回退） ----------
{
  // 旧行为下 Tauri 会把 HTML 里的占位符替换成真实 nonce（与 CSP 里的 nonce 对应），<style> 块靠 nonce 放行，行内 style 属性仍被拒
  const brokenHtml = packagedHtml.replaceAll("__TAURI_STYLE_NONCE__", "TESTNONCE123");
  const { context, consoleMsgs, info } = await openWithCsp(boot(brokenCsp(csp)), brokenHtml);
  const refused = consoleMsgs.filter(m => /Refused to apply inline style/i.test(m));
  assert.ok(refused.length > 0, "旧 CSP（style-src 含 nonce/hash）应触发浏览器拦截行内样式");
  assert.equal(info.bgImg, "none", "旧 CSP 下主题卡片渐变背景应消失（白底白字）");
  assert.equal(info.label, "上岸");
  assert.equal(info.color, "rgb(255, 255, 255)", "旧 CSP 下 <b> 仍靠样式表是白色 → 白底白字");
  assert.notEqual(info.stopDisplay, "none", "旧 CSP 下行内 display:none 也不生效");
  await context.close();
}

assert.deepEqual(errors, [], "页面不应抛出脚本错误: " + errors.join(" | "));
await browser.close();
server.close();
console.log("phase6-csp-inline-style ok");
