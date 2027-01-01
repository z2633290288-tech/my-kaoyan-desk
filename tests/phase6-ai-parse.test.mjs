// V1.6.36 AI 识别：设置页「AI 辅助」卡（服务预设 / 接口地址 / 模型 / Key / 测试连接 / 清除）；
// 「导入学长的规划 → 识别」配置后走 AI（invoke ai_chat，返回 JSON 映射成计划块，block 章节走 matchKB 对回知识库）；
// AI 失败自动退回本地识别；未配置 Key / 清除后不调 AI 直接本地识别。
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

// 1. 设置页：占位卡替换为 AI 辅助卡；选服务自动填地址 / 模型；保存后 S().ai 持久化
await page.evaluate(() => go("setup"));
await page.waitForTimeout(300);
const setTxt = await page.locator("#main").textContent();
assert.ok(setTxt.includes("AI 辅助"), "设置页应有 AI 辅助卡");
assert.ok(!setTxt.includes("当前版本不调用外部 AI 服务"), "占位卡应已替换");
assert.equal(await page.locator("#setAiProv").count(), 1);
await page.selectOption("#setAiProv", "zhipu");
await page.waitForTimeout(120);
assert.equal(await page.inputValue("#setAiUrl"), "https://open.bigmodel.cn/api/paas/v4/chat/completions", "选服务应自动填接口地址");
assert.equal(await page.inputValue("#setAiModel"), "glm-4-flash", "选服务应自动填模型");
await page.fill("#setAiKey", "sk-test-1234567890");
await page.locator('[data-act="aiSave"]').click();
await page.waitForTimeout(350);
const saved = await page.evaluate(() => { const a = DB.get("meta", "aiCfg") || {}; return { provider: a.provider, baseUrl: a.baseUrl, model: a.model, key: a.key, syncable: isSyncableRecord("meta", a), backupable: backupAllowed("meta", a) }; });
assert.equal(saved.provider, "zhipu");
assert.equal(saved.baseUrl, "https://open.bigmodel.cn/api/paas/v4/chat/completions");
assert.equal(saved.model, "glm-4-flash");
assert.equal(saved.key, "sk-test-1234567890");
assert.equal(saved.syncable, false, "AI 配置（含 Key）应为本机专用，不随云同步上传");
assert.equal(saved.backupable, false, "AI 配置（含 Key）不应进备份文件");
assert.equal(await page.evaluate(() => aiReady()), true);

// 2. mock invoke：ai_chat 返回结构化 JSON；测试连接成功并带上配置
await page.evaluate(() => {
  window.__aiCalls = [];
  window.__aiFail = false;
  window.__TAURI__ = { core: { invoke: async (cmd, args) => {
    if (cmd === "ai_chat") {
      window.__aiCalls.push(args);
      if (window.__aiFail) throw "模拟 AI 宕机";
      const payload = window.__aiResp || { span: 2, items: [{ kind: "units", subj: "math", pre: "张宇基础30讲", unit: "讲", from: 1, to: 6, days: [1, 3, 5] }, { kind: "block", subj: "math", chapters: ["函数极限连续", "一元函数微分学"], days: [2, 4] }, { kind: "task", subj: "eng", title: "做一套阅读真题", days: [] }] };
      return "```json\n" + JSON.stringify(payload) + "\n```";
    }
    throw "未知命令 " + cmd;
  } } };
});
await page.locator('[data-act="aiTest"]').click();
await page.waitForTimeout(500);
assert.ok((await page.locator("#toast").textContent()).includes("AI 连接成功"), "测试连接应成功");
assert.equal(await page.evaluate(() => window.__aiCalls.length), 1);
assert.equal(await page.evaluate(() => window.__aiCalls[0].model), "glm-4-flash");
assert.ok((await page.evaluate(() => window.__aiCalls[0].baseUrl)).includes("bigmodel"));

// 3. 导入学长的规划：识别走 AI → 确认列表内容正确 → 排进去生成 todos
await page.evaluate(() => { ui.planTab = "week"; go("plan"); });
await page.waitForTimeout(300);
await page.locator('[data-act="wpImport"]').click();
await page.waitForSelector("#sheet .sheet");
const hint = await page.locator("#sheet").textContent();
assert.ok(hint.includes("AI 已接管识别"), "已配置时应显示 AI 提示");
await page.fill("#wpText", "这两周：数学张宇30讲第1-6讲，看完极限和导数；英语做套阅读");
await page.locator('[data-act="wpParse"]').click();
await page.waitForTimeout(700);
const sheetTxt = await page.locator("#sheet").textContent();
assert.ok(sheetTxt.includes("块内容"), "确认层应显示认出条数");
assert.ok(sheetTxt.includes("起 2 周"), "AI 返回的 span 应体现在标题");
const titles = await page.evaluate(() => [...document.querySelectorAll("#sheet .wp-t")].map(i => i.value));
assert.ok(titles.some(t => t.includes("张宇基础30讲 第 1-6 讲")), "AI units 条目应出现");
assert.ok(titles.some(t => t.includes("极限") && t.includes("微分学")), "AI block 应对回知识库章节（函数、极限、连续 / 一元函数微分学）");
assert.ok(titles.some(t => t.includes("做一套阅读真题")), "AI task 应出现");
const st = await page.evaluate(() => ({ span: ui.wpd.span, items: ui.wpd.items.map(x => ({ kind: x.kind, subj: x.subj, title: x.title, days: x.days.length, kps: x.kps ? x.kps.length : 0 })) }));
assert.equal(st.span, 2, "AI 返回的 span 应生效");
const units = st.items.find(x => x.kind === "units");
assert.ok(units && units.days === 3 && units.subj === "math", "units 应保留 AI 给的周一三五");
const block = st.items.find(x => x.kind === "block");
assert.ok(block && block.kps > 0, "block 应通过 matchKB 对回知识库知识点");
assert.ok(block.days === 2, "block 应保留周二周四");
const task = st.items.find(x => x.kind === "task");
assert.ok(task && task.days >= 1, "task 空 days 应被 spreadDays 自动排一天");
assert.equal(await page.evaluate(() => window.__aiCalls.length), 2, "识别应再调一次 ai_chat");
await page.locator('[data-act="wpGo"]').click();
await page.waitForTimeout(600);
const todos = await page.evaluate(() => DB.all("todos").filter(x => x.plan));
assert.ok(todos.length >= 4, "应排进若干条（units 6 讲 + block 知识点 + task）");
assert.ok(todos.some(x => x.subj === "math" && x.title.includes("张宇")), "应有张宇讲次的任务");
assert.ok(todos.some(x => x.subj === "eng"), "应有英语任务");

// 3.5 AI 按天重复输出相同任务 / 整章 block：应合并成一个 item（days 取并集）；小节级 task 保留
await page.evaluate(() => {
  ui.wpd = null;
  window.__aiResp = { span: 1, items: [
    { kind: "task", subj: "eng", title: "小白阅读册 1 篇", days: [3] },
    { kind: "task", subj: "eng", title: "小白阅读册 1 篇", days: [4] },
    { kind: "task", subj: "eng", title: "小白阅读册 1 篇", days: [5] },
    { kind: "task", subj: "math", title: "1.1 映射与函数", days: [3] },
    { kind: "block", subj: "math", chapters: ["函数极限连续"], days: [3] },
    { kind: "block", subj: "math", chapters: ["函数极限连续"], days: [4] },
  ] };
});
await page.locator('[data-act="wpImport"]').click();
await page.waitForSelector("#sheet .sheet");
await page.fill("#wpText", "重复条目合并测试");
await page.locator('[data-act="wpParse"]').click();
await page.waitForTimeout(700);
const mg = await page.evaluate(() => ui.wpd.items.map(x => ({ kind: x.kind, def: !!x.def, subj: x.subj, title: x.title, days: x.days.slice() })));
assert.equal(mg.filter(x => x.title === "小白阅读册 1 篇").length, 1, "相同 task 应合并为一条");
assert.deepEqual(mg.find(x => x.title === "小白阅读册 1 篇").days, [3, 4, 5], "合并后 days 应为并集");
assert.ok(mg.some(x => x.kind === "task" && x.title === "1.1 映射与函数"), "小节级 task 应原样保留");
const aiBlocks = mg.filter(x => x.kind === "block" && !x.def);
assert.equal(aiBlocks.length, 1, "相同 block 应合并为一条");
assert.deepEqual(aiBlocks[0].days, [3, 4], "合并 block 的 days 应为并集");
// 星期约定：0=周一…3=周四，days [3] 应落到所选周的周四（wpd.wk 周五/六/日自动选下周，按实际所选周断言才跨天稳定）
const thu = await page.evaluate(() => { const it = ui.wpd.items.find(x => x.kind === "task" && x.title === "1.1 映射与函数"); return { dates: expandItem(it, ui.wpd).map(r => r.date), expect: addDays(ui.wpd.wk, 3) }; });
assert.deepEqual(thu.dates, [thu.expect], "days [3] 应映射到所选周的周四");
assert.equal(new Date(thu.dates[0] + "T00:00:00").getDay(), 4, "映射日期应为周四");
assert.equal(await page.evaluate(() => window.__aiCalls.length), 3, "识别应再调一次 AI");
await page.locator('#sheet [data-act="close"]').first().click();
await page.waitForTimeout(150);

// 4. AI 失败自动退回本地识别
await page.evaluate(() => { ui.wpd = null; window.__aiFail = true; });
await page.locator('[data-act="wpImport"]').click();
await page.waitForSelector("#sheet .sheet");
await page.fill("#wpText", "数学：第 1-3 讲");
await page.locator('[data-act="wpParse"]').click();
await page.waitForTimeout(700);
const fb = await page.evaluate(() => ({ n: ui.wpd && ui.wpd.items ? ui.wpd.items.length : 0 }));
assert.ok(fb.n >= 1, "AI 失败应退回本地识别并出结果");
assert.equal(await page.evaluate(() => window.__aiCalls.length), 4, "失败前应实际尝试过 AI");
await page.locator('#sheet [data-act="close"]').first().click();
await page.waitForTimeout(150);

// 5. 清除 AI 配置后直接本地识别，不再调 AI
await page.evaluate(() => go("setup"));
await page.waitForTimeout(250);
await page.locator('[data-act="aiClear"]').click();
await page.waitForTimeout(300);
assert.equal(await page.evaluate(() => aiReady()), false);
assert.equal(await page.evaluate(() => (DB.get("meta", "aiCfg") || {}).provider), "off");
await page.evaluate(() => { ui.wpd = null; ui.planTab = "week"; go("plan"); });
await page.waitForTimeout(250);
await page.locator('[data-act="wpImport"]').click();
await page.waitForSelector("#sheet .sheet");
const hint2 = await page.locator("#sheet").textContent();
assert.ok(hint2.includes("想认得更准"), "已配置被清除后应提示到设置开启 AI");
assert.ok(!hint2.includes("AI 已接管识别"), "清除后不应显示 AI 已接管");
await page.fill("#wpText", "数学：第 1-3 讲");
await page.locator('[data-act="wpParse"]').click();
await page.waitForTimeout(500);
const n2 = await page.evaluate(() => ui.wpd && ui.wpd.items ? ui.wpd.items.length : 0);
assert.ok(n2 >= 1, "本地识别应出结果");
assert.equal(await page.evaluate(() => window.__aiCalls.length), 4, "清除后不应再调 AI");

// 6. 手机 390px：设置页与导入确认层不横向溢出
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(350);
await page.evaluate(() => { closeSheet(); go("setup"); window.scrollTo(0, 0); });
await page.waitForTimeout(300);
const ov1 = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
assert.ok(ov1 <= 0, "设置页手机横向溢出 " + ov1);
await page.evaluate(() => { ui.wpd = null; ui.planTab = "week"; go("plan"); });
await page.waitForTimeout(250);
await page.locator('[data-act="wpImport"]').click();
await page.waitForSelector("#sheet .sheet");
await page.waitForTimeout(250);
const ov2 = await page.evaluate(() => { const s = document.querySelector("#sheet .sheet"); return s ? s.scrollWidth - s.clientWidth : 0; });
assert.ok(ov2 <= 2, "导入层手机横向溢出 " + ov2);

assert.deepEqual(errors, []);
await context.close();
await browser.close();
server.close();
console.log("phase6 ai parse tests passed");
