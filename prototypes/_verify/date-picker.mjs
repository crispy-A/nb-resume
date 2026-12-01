// DatePicker 端到端验证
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
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + expression.slice(0, 50))), 15000))]); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, `dp-${name}.png`), Buffer.from(r.result.data, 'base64')); };

  await send('Runtime.enable'); await send('Page.enable');
  const list = await (await fetch(`${BASE}/api/resumes`)).json();
  const rid = list.resumes[0].id;

  // 0. 快照原始内容，验证结束后恢复
  const snapshot = (await (await fetch(`${BASE}/api/resumes/${rid}`)).json()).resume.content;

  console.error('[step] open editor');
  await send('Page.navigate', { url: `${BASE}/edit/${rid}` });
  await sleep(3000);

  // 1. 所有日期触发器数量与文案
  const triggers = await ev(`(() => {
    const btns = [...document.querySelectorAll('button[aria-haspopup="dialog"]')];
    return { total: btns.length, labels: btns.slice(0, 12).map(b => b.textContent.trim()) };
  })()`);

  // 2. 点击第一个"开始"日期（教育经历）打开面板
  console.error('[step] open panel');
  const panel = await ev(`(async () => {
    const btn = document.querySelector('button[aria-haspopup="dialog"]');
    btn.scrollIntoView({ block: 'center' });
    btn.click();
    await new Promise(r => setTimeout(r, 300));
    const p = document.querySelector('[role="dialog"]');
    return {
      open: !!p,
      title: p?.querySelector('[class*="panelTitle"]')?.textContent,
      cells: p?.querySelectorAll('[role="gridcell"]').length,
      weekdays: p?.querySelector('[class*="weekRow"]')?.children.length,
      footBtns: [...(p?.querySelectorAll('[class*="footBtn"]') ?? [])].map(b => b.textContent),
      selected: p?.querySelector('[aria-selected="true"]')?.getAttribute('aria-label'),
      today: p?.querySelector('[class*="cellToday"]')?.getAttribute('aria-label'),
    };
  })()`);
  await shot('1-open');

  // 3. 切到上个月，选 15 号
  console.error('[step] pick day');
  const picked = await ev(`(async () => {
    const p = document.querySelector('[role="dialog"]');
    p.querySelector('[aria-label="上个月"]').click();
    await new Promise(r => setTimeout(r, 150));
    const title = p.querySelector('[class*="panelTitle"]').textContent;
    const cell = [...p.querySelectorAll('[role="gridcell"]')].find(c => c.textContent === '15' && !c.className.includes('Out'));
    const ymd = cell.getAttribute('aria-label');
    cell.click();
    await new Promise(r => setTimeout(r, 300));
    const btn = document.querySelector('button[aria-haspopup="dialog"]');
    return { titleAfterShift: title, pickedYmd: ymd, triggerLabel: btn.textContent.trim(), panelClosed: !document.querySelector('[role="dialog"]') };
  })()`);

  // 4. A4 预览里教育经历的时间应显示新日期
  const sheetPeriod = await ev(`(() => {
    const sec = [...document.querySelectorAll('[data-sheet] section')].find(s => s.textContent.includes('教育经历'));
    return sec?.querySelector('time')?.textContent;
  })()`);

  // 5. 键盘导航：打开面板 → ArrowRight → Enter
  console.error('[step] keyboard');
  const keyboard = await ev(`(async () => {
    const btn = document.querySelector('button[aria-haspopup="dialog"]');
    btn.click();
    await new Promise(r => setTimeout(r, 200));
    const grid = document.querySelector('[role="grid"]');
    grid.focus();
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await new Promise(r => setTimeout(r, 50));
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    return { label: btn.textContent.trim(), closed: !document.querySelector('[role="dialog"]') };
  })()`);

  // 6. "至今"按钮：找结束日期（第二个触发器）
  console.error('[step] now');
  const nowBtn = await ev(`(async () => {
    const btns = [...document.querySelectorAll('button[aria-haspopup="dialog"]')];
    const end = btns[1];
    end.click();
    await new Promise(r => setTimeout(r, 200));
    const p = document.querySelector('[role="dialog"]');
    const now = [...p.querySelectorAll('button')].find(b => b.textContent === '至今');
    now?.click();
    await new Promise(r => setTimeout(r, 300));
    const sec = [...document.querySelectorAll('[data-sheet] section')].find(s => s.textContent.includes('教育经历'));
    return { endTrigger: end.textContent.trim(), sheetPeriod: sec?.querySelector('time')?.textContent, hasNowBtn: !!now };
  })()`);

  // 7. 外部点击关闭
  console.error('[step] outside click');
  const outside = await ev(`(async () => {
    const btn = document.querySelector('button[aria-haspopup="dialog"]');
    btn.click();
    await new Promise(r => setTimeout(r, 200));
    const opened = !!document.querySelector('[role="dialog"]');
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    return { opened, closedAfter: !document.querySelector('[role="dialog"]') };
  })()`);

  // 8. 等自动保存，验证 DB 里存的是 YYYY-MM-DD
  await sleep(2000);
  const db = await (await fetch(`${BASE}/api/resumes/${rid}`)).json();
  const edu = db.resume.content.modules.find(m => m.type === 'education').items[0];
  const saveStatus = await ev(`document.querySelector('[data-status]')?.dataset.status`);

  // 9. 恢复原数据
  await fetch(`${BASE}/api/resumes/${rid}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: snapshot }),
  });

  console.log(JSON.stringify({ triggers, panel, picked, sheetPeriod, keyboard, nowBtn, outside, dbEduPeriod: edu.period, saveStatus, errors }, null, 2));
  ws.close();
}
main().catch(e => { console.error('DP FAILED', e); process.exitCode = 1; }).finally(() => edge.kill());
