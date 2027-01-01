// V1.6.45 放弃按钮长按防误触：专注中的「放弃」（giveUp）必须长按 3 秒才真正放弃——
// 快速单击只给提示不放弃；按住不足 3 秒松开取消；按满 3 秒执行放弃（不保存时长）；
// 长按成功后的合成 click 被拦截不重复处理；按住时按钮有填充进度动画（holding class）。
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

// 进入专注并开始计时（正计时，避免到点自动休息干扰）
await page.evaluate(() => go("focus"));
await page.waitForTimeout(300);
await page.locator('[data-act="tmMode"][data-m="up"]').click();
await page.waitForTimeout(200);
await page.locator('[data-act="tmStart"]').click();
await page.waitForTimeout(400);
assert.ok(await page.locator('[data-act="giveUp"]').isVisible(), "专注开始后应显示放弃按钮");
const btn = page.locator('[data-act="giveUp"]');
const box = await btn.boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;

// 1. 快速单击：不放弃 + 提示长按
await btn.click();
await page.waitForTimeout(350);
assert.ok(await page.evaluate(() => timerState().running), "单击不应放弃");
assert.ok((await page.locator("#toast").textContent()).includes("长按 3 秒"), "单击应提示长按 3 秒");

// 2. 按住 1 秒松开：取消，不放弃
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.waitForTimeout(150);
assert.ok(await page.evaluate(() => document.querySelector('[data-act="giveUp"]').classList.contains("holding")), "按住应有 holding 进度动画");
await page.waitForTimeout(850);
await page.mouse.up();
await page.waitForTimeout(300);
assert.ok(await page.evaluate(() => timerState().running), "按住 1 秒松开不应放弃");
assert.ok(!(await page.evaluate(() => document.querySelector('[data-act="giveUp"]').classList.contains("holding"))), "松开应取消进度动画");

// 3. 按满 3 秒：真正放弃（不保存时长）
const before = await page.evaluate(() => DB.all("sessions").length);
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.waitForTimeout(3300);
await page.mouse.up();
await page.waitForTimeout(400);
assert.ok(!(await page.evaluate(() => timerState().running)), "长按 3 秒应放弃计时");
assert.equal(await page.evaluate(() => DB.all("sessions").length), before, "放弃不应保存时长");
assert.ok((await page.locator("#toast").textContent()).includes("已放弃"), "应提示已放弃");

// 4. 长按成功后的合成 click 不应产生二次提示/动作（giveUpFired 拦截）：放弃后按钮已消失，计时已停即可
await page.waitForTimeout(300);
assert.ok(!(await page.evaluate(() => timerState().running)), "放弃后计时保持停止");

// 5. 再次开始 → 短按住松开 → 再长按放弃：交互可重复
await page.locator('[data-act="tmStart"]').click();
await page.waitForTimeout(300);
const box2 = (await btn.boundingBox());
await page.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2);
await page.mouse.down();
await page.waitForTimeout(900);
await page.mouse.up();
await page.waitForTimeout(250);
assert.ok(await page.evaluate(() => timerState().running), "第二次按住 0.9 秒松开仍不放弃");
await page.mouse.down();
await page.waitForTimeout(3200);
await page.mouse.up();
await page.waitForTimeout(350);
assert.ok(!(await page.evaluate(() => timerState().running)), "第二次长按 3 秒应放弃");

// 6. 手机 390px：放弃按钮与控制区无横向溢出
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
await page.evaluate(() => { go("focus"); window.scrollTo(0, 0); });
await page.waitForTimeout(300);
const ov = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(ov <= 0, "专注页手机横向溢出 " + ov);

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 giveup hold tests passed");
