// 验证日历面板不被裁切：用真实鼠标点击中栏右侧的"结束"字段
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
  const ev = async (expression) => { const r = await Promise.race([send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000))]); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, `dp2-${name}.png`), Buffer.from(r.result.data, 'base64')); };
  const click = async (x, y) => {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };

  await send('Runtime.enable'); await send('Page.enable');
  const list = await (await fetch(`${BASE}/api/resumes`)).json();
  const rid = list.resumes.find(r => r.slug === 'resume-z5nic')?.id ?? list.resumes[0].id;
  await send('Page.navigate', { url: `${BASE}/edit/${rid}` });
  await sleep(5000);

  // 1. 定位第二个触发器（结束日期，位于中栏右侧），滚动到可见后取坐标
  const pos = await ev(`(async () => {
    const end = document.querySelectorAll('button[aria-haspopup="dialog"]')[1];
    end.scrollIntoView({ block: 'center', behavior: 'instant' });
    await new Promise(r => setTimeout(r, 400));
    const tr = end.getBoundingClientRect();
    return { x: Math.round(tr.left + tr.width / 2), y: Math.round(tr.top + tr.height / 2), triggerRight: Math.round(tr.right) };
  })()`);
  await click(pos.x, pos.y);
  await sleep(500);

  const panel = await ev(`(() => {
    const p = document.querySelector('[role="dialog"]');
    if (!p) return { error: 'panel did not open' };
    const pr = p.getBoundingClientRect();
    return {
      vw: innerWidth, vh: innerHeight,
      panel: { left: Math.round(pr.left), right: Math.round(pr.right), top: Math.round(pr.top), bottom: Math.round(pr.bottom), w: Math.round(pr.width), h: Math.round(pr.height) },
      inViewport: pr.left >= 0 && pr.right <= innerWidth && pr.top >= 0 && pr.bottom <= innerHeight,
      parentIsBody: p.parentElement === document.body,
      position: getComputedStyle(p).position,
      cells: p.querySelectorAll('[role="gridcell"]').length,
    };
  })()`);
  await shot('1-right-edge');

  // 2. Esc 关闭
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(200);
  const escClosed = await ev(`!document.querySelector('[role="dialog"]')`);

  // 3. 滚动中栏时关闭
  await click(pos.x, pos.y);
  await sleep(400);
  const openedBeforeScroll = await ev(`!!document.querySelector('[role="dialog"]')`);
  await ev(`document.querySelector('main').scrollTop += 150`);
  await sleep(300);
  const closedAfterScroll = await ev(`!document.querySelector('[role="dialog"]')`);

  console.log(JSON.stringify({ triggerRight: pos.triggerRight, panel, escClosed, openedBeforeScroll, closedAfterScroll, errors }, null, 2));
  ws.close();
}
main().catch(e => { console.error('FAILED', e); process.exitCode = 1; }).finally(() => edge.kill());
