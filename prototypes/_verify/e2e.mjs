// 端到端验证：首页 / 编辑器 / 展示页 / 打印页
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://localhost:3000';
const outDir = resolve('prototypes', '_shots');
mkdirSync(outDir, { recursive: true });
const port = 9900 + Math.floor(Math.random() * 90);
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-extensions',
  `--remote-debugging-port=${port}`, `--user-data-dir=${resolve(outDir, '_profile_' + port)}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function main() {
  let targets;
  for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(250); } }
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const errors = []; const logs = [];
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled') { const t = m.params.args.map(a => a.value ?? a.description ?? '').join(' '); logs.push(`[${m.params.type}] ${t}`); if (m.params.type === 'error') errors.push(t); } };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('ev timeout: ' + expression.slice(0, 60))), 15000))]); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
  const nav = async (url) => { await send('Page.navigate', { url }); await sleep(2500); };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, `e2e-${name}.png`), Buffer.from(r.result.data, 'base64')); };

  await send('Runtime.enable'); await send('Page.enable');

  // 1. 首页
  console.error('[step] home');
  await nav(`${BASE}/`);
  await sleep(2000);
  const home = await ev(`({ title: document.title, cards: document.querySelectorAll('article').length, newBtn: [...document.querySelectorAll('button')].some(b => b.textContent.includes('新建')) })`);
  await shot('1-home');

  // 2. 拿到 resume id
  const list = await (await fetch(`${BASE}/api/resumes`)).json();
  const rid = list.resumes[0].id;
  const slug = list.resumes[0].slug;

  // 3. 编辑器
  await nav(`${BASE}/edit/${rid}`);
  const editor = await ev(`({
    title: document.title,
    navItems: document.querySelectorAll('[data-module]').length,
    sections: document.querySelectorAll('section[id^="m-"]').length,
    sheetSections: document.querySelectorAll('[data-sheet] section').length,
    hasSheet: !!document.querySelector('[data-sheet]'),
    nameField: document.querySelector('input[aria-label], input')?.value,
    saveStatus: document.querySelector('[data-status]')?.dataset.status,
  })`);
  await shot('2-editor');

  // 3b. 编辑姓名 → 预览同步 → 自动保存
  await sleep(1500);
  console.error('[step] edit name'); const afterEdit = await ev(`(async () => {
    let inp = null;
    for (let i = 0; i < 25 && !inp; i++) { inp = [...document.querySelectorAll('input')].find(i => i.value === '陈可欣'); if (!inp) await new Promise(r => setTimeout(r, 200)); }
    if (!inp) return { error: 'name input not found', inputs: [...document.querySelectorAll('input')].slice(0, 5).map(i => i.value) };
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '林小满');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    const sheetName = document.querySelector('[data-sheet] .name, [data-sheet] [class*="name"]')?.textContent;
    const saveStatus1 = document.querySelector('[data-status]')?.dataset.status;
    await new Promise(r => setTimeout(r, 1500));
    const saveStatus2 = document.querySelector('[data-status]')?.dataset.status;
    return { sheetName, saveStatus1, saveStatus2 };
  })()`);
  // 验证 DB 里真的保存了
  await sleep(500);
  const dbCheck = await (await fetch(`${BASE}/api/resumes/${rid}`)).json();
  const savedName = (() => { const b = dbCheck.resume.content.modules.find(m => m.type === 'basics'); return b?.items.name; })();

  // 3c. 改回去
  await ev(`(async () => {
    const inp = [...document.querySelectorAll('input')].find(i => i.value === '林小满');
    if (!inp) return;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(inp, '陈可欣');
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);
  await sleep(1500);

  // 3d. 要点检测
  console.error('[step] bullets'); const bullets = await ev(`(() => {
    const tas = [...document.querySelectorAll('textarea.bullet-input')];
    const bad = tas.find(t => t.value.startsWith('协助'));
    const badge = bad?.closest('div[style*="grid"]')?.querySelector('[class*="badge"]')?.textContent;
    const hints = bad?.closest('div[style*="flex"]')?.nextElementSibling?.querySelectorAll('[class*="badge"]').length;
    return { total: tas.length, weakBadge: badge, weakHints: hints };
  })()`);

  // 3e. 添加模块（测试自定义模块，非单例）
  console.error('[step] add module'); const addMod = await ev(`(async () => {
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('添加模块'));
    btn.click();
    await new Promise(r => setTimeout(r, 300));
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(b => b.textContent);
    const custom = [...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent.includes('自定义模块'));
    custom?.click();
    await new Promise(r => setTimeout(r, 800));
    return { menuItems: items.length, sectionsAfter: document.querySelectorAll('section[id^="m-"]').length };
  })()`);
  const sectionsBefore = editor.sections;

  // 3f. Ctrl+Z 撤销
  console.error('[step] undo');
  await ev(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))`);
  await sleep(600);
  const afterUndo = await ev(`document.querySelectorAll('section[id^="m-"]').length`);

  // 4. 展示页
  await nav(`${BASE}/r/${slug}`);
  const showcase = await ev(`({
    title: document.title,
    theme: document.documentElement.dataset.theme,
    heroName: document.querySelector('h1')?.textContent,
    status: document.body.textContent.includes('对外开放机会'),
    sections: document.querySelectorAll('section[id]').length,
    projects: document.querySelectorAll('a[class*="project"], article[class*="project"]').length,
    tocLinks: document.querySelectorAll('nav[class*="toc"] a').length,
    themeDots: document.querySelectorAll('button[aria-label^="切换到"]').length,
  })`);
  await shot('4-showcase-hero');

  // 4b. 切换主题
  const themeSwitch = await ev(`(async () => {
    const dots = [...document.querySelectorAll('button[aria-label^="切换到"]')];
    dots[1]?.click();
    await new Promise(r => setTimeout(r, 300));
    const bg = getComputedStyle(document.body).backgroundColor;
    return { theme: document.documentElement.dataset.theme, bg };
  })()`);
  await shot('4b-showcase-midnight');

  // 4c. 滚动触发揭示（同步滚动，外部等待）
  console.error('[step] scroll');
  const totalH = await ev(`document.documentElement.scrollHeight`);
  for (let y = 0; y < totalH; y += 800) {
    await ev(`window.scrollTo({ top: ${y}, behavior: 'instant' })`);
    await sleep(150);
  }
  await sleep(600);
  const scrollStats = await ev(`(() => {
    const h = document.documentElement;
    const reveals = [...document.querySelectorAll('[class*="reveal"]')];
    return {
      revealTotal: reveals.length,
      revealIn: reveals.filter(e => getComputedStyle(e).opacity !== '0').length,
      lit: document.querySelectorAll('[class*="lit"]').length,
      hScroll: h.scrollWidth > h.clientWidth,
    };
  })()`);

  // 5. 打印页
  await nav(`${BASE}/r/${slug}/print`);
  const printPage = await ev(`({
    hasSheet: !!document.querySelector('[data-sheet]'),
    printBtn: [...document.querySelectorAll('button')].some(b => b.textContent.includes('打印')),
    sections: document.querySelectorAll('[data-sheet] section').length,
  })`);
  await shot('5-print');

  // 6. 404
  const notFoundStatus = (await fetch(`${BASE}/r/does-not-exist`)).status;

  console.log(JSON.stringify({ home, editor, afterEdit, savedName, bullets, addMod, sectionsBefore, afterUndo, showcase, themeSwitch, scrollStats, printPage, notFoundStatus, errors: [...new Set(errors)], logs: logs.filter(l => l.includes('error')).slice(0, 5) }, null, 2));
  ws.close();
}
main().catch(e => { console.error('E2E FAILED', e); process.exitCode = 1; }).finally(() => edge.kill());
