// 验证：1) 月份选择模式  2) 实习经历按项目组织要点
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
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + expression.slice(0, 40))), 15000))]); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, `v3-${name}.png`), Buffer.from(r.result.data, 'base64')); };
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };

  await send('Runtime.enable'); await send('Page.enable');
  const list = await (await fetch(`${BASE}/api/resumes`)).json();
  const rid = list.resumes.find(r => r.slug === 'resume-z5nic')?.id ?? list.resumes[0].id;
  const snapshot = (await (await fetch(`${BASE}/api/resumes/${rid}`)).json()).resume;
  await send('Page.navigate', { url: `${BASE}/edit/${rid}` });
  await sleep(5000);

  // ===== 1. 月份模式 =====
  console.error('[step] month mode');
  // 教育经历的开始日期（第一个触发器）
  const p1 = await ev(`(async () => {
    const btn = document.querySelectorAll('button[aria-haspopup="dialog"]')[0];
    btn.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise(r => setTimeout(r, 600));
    const r = btn.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), label: btn.textContent.trim() };
  })()`);
  await click(p1.x, p1.y);
  await sleep(500);
  const dayPanel = await ev(`(() => { const p = document.querySelector('[role="dialog"]'); return { dayGrid: !!p?.querySelector('[role="grid"][aria-label*="月"]'), footBtns: [...(p?.querySelectorAll('button') ?? [])].map(b => b.textContent.trim()).filter(t => t && t.length < 8) }; })()`);
  // 点"只选月"
  const switchBtn = await ev(`(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent.trim() === '只选月'); if (!b) return null; b.click(); return true; })()`);
  await sleep(500);
  const afterSwitch = await ev(`(() => { const btn = document.querySelectorAll('button[aria-haspopup="dialog"]')[0]; return { label: btn.textContent.trim() }; })()`);
  // 再打开：应该是月面板
  const p1b = await ev(`(async () => { const btn = document.querySelectorAll('button[aria-haspopup="dialog"]')[0]; const r = btn.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  await click(p1b.x, p1b.y);
  await sleep(500);
  const monthPanel = await ev(`(() => {
    const p = document.querySelector('[role="dialog"]');
    const cells = [...p.querySelectorAll('[role="gridcell"]')];
    return { monthCells: cells.length, monthLabels: cells.map(c => c.textContent).slice(0, 3), title: p.querySelector('[class*="panelTitle"]')?.textContent, hasDayGrid: !!p.querySelector('[role="grid"][aria-label*="月"]'), selected: p.querySelector('[aria-selected="true"]')?.getAttribute('aria-label'), footSwitchLabel: [...p.querySelectorAll('button')].find(b => /选到日|只选月/.test(b.textContent))?.textContent };
  })()`);
  await shot('1-month-panel');
  // 选 3 月
  const mar = await ev(`(async () => { const c = [...document.querySelectorAll('[role="dialog"] [role="gridcell"]')].find(c => c.getAttribute('aria-label')?.endsWith('-03')); const ymd = c.getAttribute('aria-label'); c.click(); await new Promise(r => setTimeout(r, 400)); return { ymd }; })()`);
  await sleep(200);
  const afterPickMonth = await ev(`(() => {
    const btn = document.querySelectorAll('button[aria-haspopup="dialog"]')[0];
    const sec = [...document.querySelectorAll('[data-sheet] section')].find(s => s.textContent.includes('教育经历'));
    return { triggerLabel: btn.textContent.trim(), sheetPeriod: sec?.querySelector('time')?.textContent, closed: !document.querySelector('[role="dialog"]') };
  })()`);

  // ===== 2. 子项目编辑器 =====
  console.error('[step] subprojects');
  const sub = await ev(`(async () => {
    const sec = [...document.querySelectorAll('section[id^="m-"]')].find(s => s.querySelector('h2')?.textContent === '实习经历');
    sec.scrollIntoView({ block: 'start', behavior: 'instant' });
    await new Promise(r => setTimeout(r, 400));
    // 确保第一条实习展开
    const entry = sec.querySelector('article');
    if (entry.classList.contains('entry--collapsed') || !entry.querySelector('textarea.bullet-input')) entry.querySelector('header').click();
    await new Promise(r => setTimeout(r, 400));
    const subHeads = [...sec.querySelectorAll('div')].filter(d => /^0\d/.test(d.textContent.trim()) && d.textContent.includes('条要点')).map(d => d.textContent.trim().slice(0, 40));
    const addBtn = [...sec.querySelectorAll('button')].find(b => b.textContent.includes('添加项目'));
    const bulletTextareas = sec.querySelectorAll('textarea.bullet-input').length;
    return { subHeads: subHeads.slice(0, 4), hasAddBtn: !!addBtn, bulletTextareas };
  })()`);
  await shot('2-subprojects');
  // 添加一个项目
  const addSub = await ev(`(async () => {
    const sec = [...document.querySelectorAll('section[id^="m-"]')].find(s => s.querySelector('h2')?.textContent.includes('实习经历'));
    const addBtn = [...sec.querySelectorAll('button')].find(b => b.textContent.includes('添加项目'));
    if (!addBtn) return { error: 'add project button not found', buttons: [...sec.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean) };
    addBtn.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise(r => setTimeout(r, 200));
    addBtn.click();
    await new Promise(r => setTimeout(r, 500));
    const nameInput = [...sec.querySelectorAll('input')].find(i => i.placeholder?.includes('审批流'));
    const subCount = sec.querySelectorAll('div[style*="grid-template-columns:20px 20px"], div[style*="grid-template-columns: 20px 20px"]').length;
    return { hasNameInput: !!nameInput, subCount };
  })()`);
  const afterAddSub = addSub;

  // 展示页验证 subprojects 渲染
  console.error('[step] showcase');
  await sleep(1500);
  const dbAfter = (await (await fetch(`${BASE}/api/resumes/${rid}`)).json()).resume;
  await send('Page.navigate', { url: `${BASE}/r/${dbAfter.slug}` });
  await sleep(4000);
  const show = await ev(`(() => ({
    subprojectsInTimeline: document.querySelectorAll('[class*="subproject"]').length,
    subNames: [...document.querySelectorAll('[class*="subName"]')].map(e => e.textContent).slice(0, 5),
  }))()`);
  await ev(`document.querySelector('#experience')?.scrollIntoView({ behavior: 'instant' })`);
  await sleep(800);
  await shot('3-showcase-subprojects');

  // ===== 恢复 =====
  await fetch(`${BASE}/api/resumes/${rid}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: snapshot.content }) });

  console.log(JSON.stringify({ month: { initialLabel: p1.label, dayPanel, switchBtnFound: !!switchBtn, afterSwitch, monthPanel, afterPickMonth }, subprojects: { ...sub, afterAddSub }, showcase: show, errors }, null, 2));
  ws.close();
}
main().catch(e => { console.error('FAILED', e); process.exitCode = 1; }).finally(() => edge.kill());
