// 编辑器交互验证：要点检测、标签输入、显隐、导航联动、预览同步
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const [url, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const port = 9800 + Math.floor(Math.random() * 300);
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
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value).join(' ')); };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(resolve(outDir, `editor-${name}.png`), Buffer.from(r.result.data, 'base64')); };

  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url }); await sleep(1500);

  const results = {};
  // 1. 初始：第 3 条要点应被标为"待改进"且有 2 条提示
  results.initialWeakBullet = await ev(`(() => { const b = document.querySelectorAll('#m-experience .bullet')[2]; return { score: b.querySelector('.score').textContent.trim(), hints: b.nextElementSibling?.querySelectorAll('.hint').length ?? 0 }; })()`);
  // 2. 修改要点为"主导..."并含数字 → 变优
  results.afterFix = await ev(`(() => { const b = document.querySelectorAll('#m-experience .bullet')[2]; const ta = b.querySelector('.bullet__input'); ta.value = '主导线上问题治理，处理 30+ 反馈，平均响应缩短至 2 小时'; ta.dispatchEvent(new Event('input', {bubbles:true})); return { score: b.querySelector('.score').textContent.trim(), hints: b.nextElementSibling?.classList.contains('bullet-hints') ?? false }; })()`);
  // 3. 添加要点
  results.addBullet = await ev(`(() => { const g = document.querySelector('#m-experience [data-bullets]'); const before = g.querySelectorAll('.bullet').length; g.querySelector('.add-bullet').click(); const after = g.querChildren = g.querySelectorAll('.bullet').length; const last = g.querySelector('.bullet:last-of-type .bullet__marker').textContent; return { before, after, lastMarker: last, focused: document.activeElement.classList.contains('bullet__input') }; })()`);
  // 4. 标签输入
  results.tagInput = await ev(`(() => { const box = document.querySelector('#f-email').closest('.form-grid').querySelector('[data-tags="links"]'); const inp = box.querySelector('.tags__input'); inp.value = 'linkedin.com/in/kexin'; inp.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); return { tags: [...box.querySelectorAll('.tag')].map(t => t.textContent.replace('×','').trim()), inputCleared: inp.value === '' }; })()`);
  // 5. 隐藏"项目经历" → 预览对应 section 隐藏
  results.toggleHide = await ev(`(() => { const eye = document.querySelector('.nav__item[data-module="projects"] .nav__eye'); eye.click(); const item = eye.closest('.nav__item'); const sec = document.querySelector('#sheet section[data-sec="projects"]'); return { pressed: eye.getAttribute('aria-pressed'), itemHiddenClass: item.classList.contains('is-hidden'), secDisplay: getComputedStyle(sec).display, toast: document.getElementById('toast').textContent }; })()`);
  // 6. 姓名绑定到预览
  results.nameBinding = await ev(`(() => { const inp = document.getElementById('f-name'); inp.value = '林小满'; inp.dispatchEvent(new Event('input', {bubbles:true})); return { sheetName: document.getElementById('sheetName').textContent, avatar: document.getElementById('sheetAvatar').textContent }; })()`);
  // 7. 点击导航"专业技能" → 滚动 + 高亮
  await ev(`document.querySelector('.nav__item[data-module="skills"]').click()`);
  await sleep(900);
  results.navClick = await ev(`(() => ({ activeNav: document.querySelector('.nav__item.is-active')?.dataset.module, activeModule: document.querySelector('.module.is-active')?.dataset.module, focusedSheet: document.querySelector('#sheet section.is-focus')?.dataset.sec, skillsInView: document.getElementById('m-skills').getBoundingClientRect().top < 200 }))()`);
  await shot('7-skills-active');
  // 8. 拖拽排序后预览顺序同步（模拟 DOM 移动）
  results.reorderSync = await ev(`(() => { const list = document.getElementById('navList'); const skills = list.querySelector('[data-module="skills"]'); const edu = list.querySelector('[data-module="education"]'); list.insertBefore(skills, edu); return new Promise(r => setTimeout(() => r({ navOrder: [...list.querySelectorAll('.nav__item')].map(n => n.dataset.module).slice(0,4), sheetOrder: [...document.querySelectorAll('#sheet section')].map(s => s.dataset.sec).slice(0,4) }), 100)); })()`);
  // 9. 响应式：1180 以下隐藏预览栏
  await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 800, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  results.tablet = await ev(`(() => ({ previewHidden: getComputedStyle(document.querySelector('.preview')).display === 'none', navVisible: getComputedStyle(document.querySelector('.nav')).display !== 'none', hScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth }))()`);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  results.mobile = await ev(`(() => ({ navHidden: getComputedStyle(document.querySelector('.nav')).display === 'none', previewHidden: getComputedStyle(document.querySelector('.preview')).display === 'none', hScroll: document.documentElement.scrollWidth > document.documentElement.clientWidth }))()`);
  await shot('9-mobile');

  console.log(JSON.stringify({ results, errors }, null, 2));
  ws.close();
}
main().catch(e => { console.error('FAILED', e); process.exitCode = 1; }).finally(() => edge.kill());
