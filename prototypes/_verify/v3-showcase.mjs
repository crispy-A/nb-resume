// 验证展示页两级子项目渲染（用 kexin 示例数据）
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://localhost:3000';
const outDir = resolve('prototypes', '_shots');
mkdirSync(outDir, { recursive: true });
const port = 9900 + Math.floor(Math.random() * 90);
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-extensions', `--remote-debugging-port=${port}`, `--user-data-dir=${resolve(outDir, '_profile_' + port)}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
let targets; for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(250); } }
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result.value; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, `v3-${name}.png`), Buffer.from(r.result.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');

// kexin 的旧格式数据：需要先让编辑器加载一次触发 zod 升级并保存？不，render 层的 toBlocks 直接用 zod parse 后的数据。
// 但 /r/[slug] 页面读 DB 后传给 Showcase，Showcase 的 toBlocks 不会跑 zod preprocess。
// 所以需要确认 repo.getResumeBySlug 走了 ResumeSchema.parse → 会升级。
await send('Page.navigate', { url: `${BASE}/r/kexin` });
await sleep(4000);
const r = await ev(`(() => ({
  subNames: [...document.querySelectorAll('[class*="subName"]')].map(e => e.textContent),
  subprojectBlocks: document.querySelectorAll('[class*="subproject"]').length,
  cardSubs: [...document.querySelectorAll('[class*="cardSubName"]')].map(e => e.textContent),
  periodTexts: [...document.querySelectorAll('[class*="tlTime"]')].map(e => e.textContent),
}))()`);
await ev(`document.querySelector('#experience').scrollIntoView({ behavior: 'instant' })`);
await sleep(800);
await shot('showcase-subs');
console.log(JSON.stringify({ r, errors }, null, 2));
ws.close(); edge.kill();
