// V1.6.20 专注自定义时长：专注页新增「自定义」模式，可设 1–600 分钟的专注时长并记住上次设置。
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
const clearToast = () => page.evaluate(() => { const t = document.querySelector("#toast"); if (t) t.innerHTML = ""; });
await page.goto(url);
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(500);
await page.evaluate(() => go("focus"));
await page.waitForSelector(".mode");

// 模式按钮：原有 4 个 + 自定义
const modes0 = await page.evaluate(() => [...document.querySelectorAll(".mode button")].map(b => b.textContent.trim()));
assert.deepEqual(modes0, ["番茄 25", "45 分钟", "60 分钟", "正计时", "自定义"]);

// 打开自定义弹层
await page.click('[data-act="tmCustom"]');
await page.waitForSelector("#tcMin");
assert.equal(await page.locator("#tcMin").inputValue(), "45", "首次默认 45 分钟");
assert.equal(await page.locator("#tcMin").getAttribute("type"), "number");
assert.ok((await page.locator("#sheet .chips button").count()) >= 6, "缺少快捷时长");

// 非法输入：0 / 601 / 空 / 小数 都不保存
for (const bad of ["0", "601", "", "12.5"]) {
  await clearToast();
  await page.fill("#tcMin", bad);
  await page.click('[data-act="tcSave"]');
  await page.waitForTimeout(80);
  const st = await page.evaluate(() => ({ sheet: !!ui.sheet, mode: (DB.get("meta", "timer") || {}).mode || "" }));
  assert.equal(st.sheet, true, "非法输入 " + JSON.stringify(bad) + " 不应关闭弹层");
  assert.notEqual(st.mode, "custom", "非法输入 " + JSON.stringify(bad) + " 不应保存为自定义");
}

// 快捷按钮只回填输入框
await clearToast();
await page.click('#sheet .chips button:has-text("90 分钟")');
assert.equal(await page.locator("#tcMin").inputValue(), "90");

// 保存 37 分钟
await clearToast();
await page.fill("#tcMin", "37");
await page.click('[data-act="tcSave"]');
await page.waitForFunction(() => !ui.sheet && document.querySelector("#pomoTime")?.textContent === "37:00", null, { timeout: 5000 });
const saved = await page.evaluate(() => {
  const t = DB.get("meta", "timer") || {};
  return {
    sheet: !!ui.sheet, mode: t.mode, customMin: t.customMin, running: !!t.running,
    btns: [...document.querySelectorAll(".mode button")].map(b => ({ text: b.textContent.trim(), on: b.classList.contains("on") })),
    time: document.querySelector("#pomoTime")?.textContent, sub: document.querySelector(".pomo-sub")?.textContent,
    toast: document.querySelector("#toast")?.textContent || ""
  };
});
assert.equal(saved.sheet, false, "保存后应关闭弹层");
assert.equal(saved.mode, "custom");
assert.equal(saved.customMin, 37);
assert.equal(saved.running, false);
assert.deepEqual(saved.btns.at(-1), { text: "37 分钟", on: true });
assert.equal(saved.btns[0].on, false);
assert.equal(saved.time, "37:00");
assert.equal(saved.sub, "准备开始");
assert.match(saved.toast, /自定义 37 分钟/);

// 刷新后保留自定义时长与显示
await page.evaluate(() => DB.flush());
await page.reload();
await page.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
await page.waitForTimeout(350);
await page.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
await page.waitForTimeout(400);
await page.evaluate(() => go("focus"));
await page.waitForSelector(".mode");
const afterReload = await page.evaluate(() => ({ on: document.querySelector(".mode button.on")?.textContent.trim(), time: document.querySelector("#pomoTime")?.textContent }));
assert.equal(afterReload.on, "37 分钟");
assert.equal(afterReload.time, "37:00");

// 开始后禁用所有模式按钮（含自定义）
await page.click('[data-act="tmStart"]');
await page.waitForSelector('[data-act="tmPause"]', { timeout: 5000 });
const running = await page.evaluate(() => ({
  disabled: [...document.querySelectorAll(".mode button")].map(b => b.disabled),
  customOn: [...document.querySelectorAll(".mode button")].at(-1).textContent.trim(),
  hasPause: !!document.querySelector('[data-act="tmPause"]')
}));
assert.deepEqual(running.disabled, [true, true, true, true, true]);
assert.equal(running.customOn, "37 分钟");
assert.equal(running.hasPause, true);

// 暂停后保留自定义时长
await page.click('[data-act="tmPause"]');
await page.waitForSelector('[data-act="tmStart"]', { timeout: 5000 });
assert.deepEqual(await page.evaluate(() => { const t = DB.get("meta", "timer") || {}; return { mode: t.mode, customMin: t.customMin, running: !!t.running }; }), { mode: "custom", customMin: 37, running: false });

// 放弃后仍保留自定义时长，回到 37:00 准备开始（V1.6.45 起放弃由长按触发，测试直接调最终动作）
await page.evaluate(() => doFocusGiveUp());
await page.waitForFunction(() => (document.querySelector("#pomoTime")?.textContent || "") === "37:00" && document.querySelector(".pomo-sub")?.textContent === "准备开始", null, { timeout: 5000 });
const afterReset = await page.evaluate(() => ({ t: DB.get("meta", "timer") || {}, on: document.querySelector(".mode button.on")?.textContent.trim(), time: document.querySelector("#pomoTime")?.textContent, sub: document.querySelector(".pomo-sub")?.textContent }));
assert.equal(afterReset.t.mode, "custom");
assert.equal(afterReset.t.customMin, 37);
assert.equal(afterReset.on, "37 分钟");
assert.equal(afterReset.time, "37:00");
assert.equal(afterReset.sub, "准备开始");

// 提前完成：保存实际分钟数，仍保留自定义设置
await page.evaluate(() => { const t = DB.get("meta", "timer") || {}; DB.put("meta", { ...t, id: "timer", mode: "custom", customMin: 37, running: false, acc: 3 * 60000 + 5000, startedAt: Date.now() - 200000 }); render(); });
await page.waitForTimeout(150);
await page.click('[data-act="tmStop"]');
await page.waitForTimeout(200);
const afterStop = await page.evaluate(() => {
  const t = DB.get("meta", "timer") || {};
  return { mode: t.mode, customMin: t.customMin, time: document.querySelector("#pomoTime")?.textContent, lastSession: DB.all("sessions").slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] };
});
assert.equal(afterStop.mode, "custom");
assert.equal(afterStop.customMin, 37);
assert.equal(afterStop.time, "37:00");
assert.equal(afterStop.lastSession.minutes, 3, "提前完成应保存实际专注分钟数");

// 切到番茄再点自定义：弹层记住上次的 37 分钟
await page.click('[data-act="tmMode"][data-m="p25"]');
await page.waitForFunction(() => document.querySelector(".mode button.on")?.textContent.trim() === "番茄 25", null, { timeout: 5000 });
assert.equal(await page.evaluate(() => (DB.get("meta", "timer") || {}).customMin), 37, "切换模式不应丢掉自定义时长");
await page.click('[data-act="tmCustom"]');
await page.waitForSelector("#tcMin");
assert.equal(await page.locator("#tcMin").inputValue(), "37", "再次打开自定义应记住 37 分钟");
await page.click('#sheet [data-act="close"]');
await page.waitForFunction(() => !ui.sheet, null, { timeout: 5000 });

// 倒计时到点：保存 1 分钟并回到「1 分钟」准备开始
await page.evaluate(() => { const t = DB.get("meta", "timer") || {}; DB.put("meta", { ...t, id: "timer", mode: "custom", customMin: 1, subj: "math", running: true, acc: 0, since: Date.now() - 61000, startedAt: Date.now() - 61000 }); tick(); });
await page.waitForFunction(() => {
  const t = DB.get("meta", "timer") || {};
  return t.running === false && t.mode === "custom" && t.customMin === 1;
}, null, { timeout: 8000 });
const done = await page.evaluate(() => {
  const t = DB.get("meta", "timer") || {};
  return { mode: t.mode, customMin: t.customMin, acc: t.acc, since: "since" in t, on: document.querySelector(".mode button.on")?.textContent.trim(), time: document.querySelector("#pomoTime")?.textContent, sessions: DB.all("sessions").filter(x => x.date === today()).map(x => x.minutes) };
});
assert.equal(done.mode, "custom");
assert.equal(done.customMin, 1);
assert.equal(done.acc, 0);
assert.equal(done.since, false, "到点后应清除 since");
assert.equal(done.on, "1 分钟");
assert.equal(done.time, "01:00");
assert.ok(done.sessions.includes(1), "到点应保存 1 分钟专注记录: " + JSON.stringify(done.sessions));

// 手机宽度：5 个模式按钮换行不横向溢出
{
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await mctx.newPage();
  const merr = [];
  mp.on("pageerror", e => merr.push(String(e)));
  await mp.goto(url);
  await mp.waitForFunction(() => document.querySelector("#main")?.innerHTML.length > 50, null, { timeout: 15000 });
  await mp.waitForTimeout(350);
  await mp.evaluate(() => { const q = document.querySelector(".quote"); if (q) q.click(); });
  await mp.waitForTimeout(400);
  await mp.evaluate(() => go("focus"));
  await mp.waitForSelector(".mode");
  const m = await mp.evaluate(() => {
    const wrap = document.querySelector(".mode"); const r = wrap.getBoundingClientRect();
    const btns = [...wrap.querySelectorAll("button")];
    const tops = [...new Set(btns.map(b => Math.round(b.getBoundingClientRect().top)))];
    const rights = btns.map(b => Math.round(b.getBoundingClientRect().right));
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, modeW: Math.round(r.width), modeH: Math.round(r.height), rows: tops.length, maxRight: Math.max(...rights), btns: btns.map(b => ({ h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width) })) };
  });
  assert.ok(m.overflow <= 0, "手机专注页横向溢出 " + m.overflow);
  assert.ok(m.modeW <= 390, "模式条超出屏幕宽度 " + m.modeW);
  assert.ok(m.rows >= 1 && m.rows <= 2, "5 个模式按钮最多两行，实际行数 " + m.rows);
  assert.ok(m.maxRight <= 390, "模式按钮超出屏幕右边界 " + m.maxRight);
  assert.ok(m.btns.every(b => b.h >= 28 && b.w >= 36), "模式按钮过小 " + JSON.stringify(m.btns));
  await mp.click('[data-act="tmCustom"]');
  await mp.waitForSelector("#tcMin");
  assert.ok((await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)) <= 0, "手机自定义弹层横向溢出");
  assert.deepEqual(merr, []);
  await mctx.close();
}

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 focus custom duration tests passed");
