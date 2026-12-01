// 用 Edge DevTools Protocol 做真实浏览器验证：收集控制台错误 + 滚动 + 截图
// 用法: node verify.mjs <url> <outDir> <prefix> [scrollSteps]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [url, outDir, prefix = 'shot', stepsArg = '6'] = process.argv.slice(2);
const steps = Number(stepsArg);
mkdirSync(outDir, { recursive: true });

const port = 9333 + Math.floor(Math.random() * 500);
const userData = resolve(outDir, '_profile_' + port);
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--disable-extensions', `--remote-debugging-port=${port}`, `--user-data-dir=${userData}`,
  '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function getJson(u) { const r = await fetch(u); return r.json(); }

async function main() {
  let targets;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson(`http://127.0.0.1:${port}/json`); break; } catch { await sleep(250); }
  }
  if (!targets) throw new Error('Edge DevTools not reachable');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0; const pending = new Map(); const consoleLogs = []; const errors = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    if (msg.method === 'Runtime.consoleAPICalled') {
      const text = msg.params.args.map(a => a.value ?? a.description ?? '').join(' ');
      consoleLogs.push(`[${msg.params.type}] ${text}`);
      if (msg.params.type === 'error') errors.push(text);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      errors.push(`${d.text} ${d.exception?.description ?? ''} @${d.url}:${d.lineNumber}`);
    }
  };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url });
  await sleep(2500); // 等字体 + 入场动画

  const shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(resolve(outDir, `${prefix}-${name}.png`), Buffer.from(r.result.data, 'base64'));
  };

  // 首屏
  await shot('0-top');

  // 真实滚动：分步滚动，触发 IntersectionObserver
  const evalValue = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error('evaluate failed: ' + JSON.stringify(r.result.exceptionDetails));
    return r.result?.result?.value;
  };
  const totalH = await evalValue('document.documentElement.scrollHeight');
  const stepH = Math.floor(900 * 0.9);
  let idx = 1;
  for (let y = stepH; y < totalH; y += stepH) {
    await evalValue(`window.scrollTo({top:${y},behavior:'instant'})`);
    await sleep(900);
    if (idx % 2 === 1) await shot(String(idx));
    idx++;
  }
  await evalValue(`window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'})`);
  await sleep(900);
  await shot('9-bottom');

  // DOM 断言
  const stats = await evalValue(`(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.opacity !== '0'; };
    const reveals = [...document.querySelectorAll('.reveal')];
    return {
      scrollHeight: document.documentElement.scrollHeight,
      revealTotal: reveals.length,
      revealIn: reveals.filter(e => e.classList.contains('is-in')).length,
      revealVisible: reveals.filter(vis).length,
      hasHorizontalScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      skillItems: document.querySelectorAll('.skill-group li').length,
      skillItemsVisible: [...document.querySelectorAll('.skill-group li')].filter(vis).length,
      timelineLit: document.querySelectorAll('.timeline__item.is-lit').length,
      timelineTotal: document.querySelectorAll('.timeline__item').length,
      tocActive: document.querySelector('.toc a.is-active')?.dataset.toc ?? null,
      fontsLoaded: document.fonts.status,
      heroNameVisible: vis(document.querySelector('.hero__name')),
    };
  })()`);

  // 移动端 390 宽：横向溢出 + 首屏截图
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await evalValue(`window.scrollTo({top:0,behavior:'instant'})`);
  await sleep(600);
  const mobile = await evalValue(`(() => {
    const de = document.documentElement;
    const over = [];
    document.querySelectorAll('body *').forEach(el => { const r = el.getBoundingClientRect(); if (r.right > de.clientWidth + 1 && r.width > 0 && getComputedStyle(el).position !== 'fixed') over.push(el.className?.toString().slice(0,40) || el.tagName); });
    return { hScroll: de.scrollWidth > de.clientWidth, scrollWidth: de.scrollWidth, clientWidth: de.clientWidth, overflowing: [...new Set(over)].slice(0, 8) };
  })()`);
  await shot('m-top');
  await send('Emulation.clearDeviceMetricsOverride');

  console.log(JSON.stringify({ stats, mobile, errors, consoleLogs: consoleLogs.slice(0, 20), scrollHeight: totalH, shots: idx }, null, 2));
  ws.close();
}

main().catch(e => { console.error('VERIFY FAILED:', e.message); process.exitCode = 1; }).finally(() => { edge.kill(); });
