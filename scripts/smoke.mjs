// 端到端冒烟测试：起一个 headless Chromium/Edge，对一个"正在运行的实例"走一遍
// 鉴权（管理密钥）→ 编辑 → 自动保存 → A4 分页预览 → 保存即展示 / PDF → 登录可见的展示页。
//
// 用法：
//   SMOKE_BASE=http://localhost:3000 SMOKE_KEY=<启动时生成的管理密钥> npm run smoke
//   （本机运行时可省略 SMOKE_KEY：默认读 data/auth-key.json 或 AUTH_KEY_PATH）
//
// 约定（别去掉）：
// - 只新建、修改、删除自己创建的那一份简历（slug 以 smoke- 开头），不动任何已有数据
// - 目标不是本机地址时必须显式 SMOKE_ALLOW_REMOTE=1，避免误打到线上实例
// - 浏览器路径默认是 Windows 的 Edge，其它环境用 SMOKE_BROWSER 指定可执行文件
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = (process.env.SMOKE_BASE ?? 'http://localhost:3000').replace(/\/$/, '');
function localKey() {
  const file = process.env.AUTH_KEY_PATH ?? join(process.cwd(), 'data', 'auth-key.json');
  try { return JSON.parse(readFileSync(file, 'utf8')).key ?? ''; } catch { return ''; }
}
let KEY = process.env.SMOKE_KEY ?? localKey();
const BROWSER = process.env.SMOKE_BROWSER ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
/** 与 lib/auth/session.ts 保持一致 */
const SESSION_COOKIE = 'resumate_session';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      expected ${JSON.stringify(expected)}\n      actual   ${JSON.stringify(actual)}`}`);
}

const base = new URL(BASE);
if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname) && process.env.SMOKE_ALLOW_REMOTE !== '1') {
  console.error(`拒绝运行：${BASE} 不是本机地址。确认要打到远程实例请设置 SMOKE_ALLOW_REMOTE=1。`);
  process.exit(2);
}
if (!existsSync(BROWSER)) {
  console.error(`找不到浏览器：${BROWSER}。用 SMOKE_BROWSER 指定 Chromium / Edge / Chrome 的可执行文件。`);
  process.exit(2);
}

/** 带 cookie 的请求封装：登录后所有调用自动带上会话 */
let cookie = null;
async function call(path, { method = 'GET', body, headers = {}, redirect = 'manual' } = {}) {
  const res = await fetch(BASE + path, {
    method,
    redirect,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 不是 JSON */ }
  return { status: res.status, headers: res.headers, text, json };
}

async function api() {
  const health = await call('/api/health');
  check('健康检查 200 且数据库可用', [health.status, health.json?.ok, health.json?.db], [200, true, 'ok']);
  check('健康检查：管理密钥鉴权开启', [health.json?.auth?.required, typeof health.json?.auth?.claimed], [true, 'boolean']);

  check('未登录：接口返回 401', (await call('/api/resumes')).status, 401);
  const admin = await call('/admin');
  check('未登录：后台 /admin 跳转到首页 START 入口', [admin.status, admin.headers.get('location')?.startsWith('/?start=1')], [307, true]);
  const home = await call('/');
  check('公开入口：首页 200、6 屏产品展示 + Start 入口、不再展示简历索引', [home.status, home.text.includes('data-home-deck'), home.text.includes('data-start-button'), !home.text.includes('查看简历'), !home.text.includes('公开简历索引')], [200, true, true, true, true]);
  const loginPage = await call('/login');
  check('旧 /login 地址重定向到首页 START', [loginPage.status, loginPage.headers.get('location')?.startsWith('/?start=1')], [307, true]);
  // 冷启动时 instrumentation 可能在第一轮请求后才把密钥落盘：读过健康检查后再兜底读一次
  if (!KEY) KEY = localKey();
  if (!KEY) {
    console.error('实例需要管理密钥，但没有找到。请设置 SMOKE_KEY，或确认 data/auth-key.json（可用 AUTH_KEY_PATH 指定）存在。');
    process.exit(2);
  }

  if (health.json?.auth?.claimed === false) {
    const claim = await call('/api/auth/claim', { method: 'POST', body: { key: KEY } });
    check('首次 START：确认保存密钥并领取会话', [claim.status, claim.json?.ok], [200, true]);
  }
  check('健康检查：领取后 auth.claimed 立即变为 true（health 路由未被缓存）', (await call('/api/health')).json?.auth?.claimed, true);
  check('START：领取后只接受输入密钥', (await call('/api/auth/start', { method: 'POST' })).json?.state, 'locked');
  check('错误密钥被拒绝', (await call('/api/auth/login', { method: 'POST', body: { key: `${KEY}-wrong` } })).status, 401);
  const login = await call('/api/auth/login', { method: 'POST', body: { key: KEY } });
  const setCookie = login.headers.getSetCookie?.()[0] ?? login.headers.get('set-cookie') ?? '';
  cookie = setCookie.split(';')[0];
  check('正确密钥登录成功并下发会话 cookie', [login.status, cookie.startsWith(`${SESSION_COOKIE}=`)], [200, true]);
  check('带会话访问接口 200', (await call('/api/resumes')).status, 200);
  check('START：已有会话时直接识别', (await call('/api/auth/start', { method: 'POST' })).json?.state, 'authenticated');
  // CSRF：跨站 Origin 的改写请求必须被拒
  const forbidden = await call('/api/resumes', { method: 'POST', body: { title: 'x' }, headers: { origin: 'https://evil.example' } });
  check('跨站 Origin 的写请求被拒绝', forbidden.status, 403);
  // 校徽库（数据库 school_logos）：搜索 + 图片接口
  const logoSearch = await call(`/api/school-logos?q=${encodeURIComponent('东北')}`);
  const logoItem = logoSearch.json?.items?.[0];
  check('校徽库搜索：按学校名匹配东北大学并返回图片接口地址', [
    logoSearch.status, logoSearch.json?.items?.length, logoItem?.id, logoItem?.name, logoItem?.width, logoItem?.height,
    (logoItem?.url ?? '').includes('/api/school-logos/neu/image'),
  ], [200, 1, 'neu', '东北大学', 309, 83, true]);
  check('校徽库搜索：空查询返回全部（当前收录东北大学），别名 / 英文也能命中', [
    (await call('/api/school-logos')).json?.items?.length,
    (await call('/api/school-logos?q=东大')).json?.items?.[0]?.id,
    (await call(`/api/school-logos?q=${encodeURIComponent('NEU')}`)).json?.items?.[0]?.id,
    (await call(`/api/school-logos?q=${encodeURIComponent('不存在的学校')}`)).json?.items?.length,
  ], [1, 'neu', 'neu', 0]);
  const logoImage = await fetch(`${BASE}/api/school-logos/neu/image`, { headers: { cookie } });
  const logoBuf = Buffer.from(await logoImage.arrayBuffer());
  check('校徽库图片接口：返回 PNG BLOB（11036B），未登录 401', [
    logoImage.status, logoImage.headers.get('content-type'), logoBuf.length, logoBuf.subarray(0, 8).toString('hex'),
    (await fetch(`${BASE}/api/school-logos/neu/image`)).status,
    (await call('/api/school-logos?q=neu', { headers: { cookie: '' } })).status,
  ], [200, 'image/png', 11036, '89504e470d0a1a0a', 401, 401]);
  return true;
}

async function createSmokeResume() {
  const slug = `smoke-${Date.now().toString(36)}`;
  const created = await call('/api/resumes', { method: 'POST', body: { title: '冒烟测试', slug } });
  check('新建测试简历 201', created.status, 201);
  const resume = created.json.resume;
  const denied = await call(`/r/${slug}`, { headers: { cookie: '' } });
  check('未登录访问展示页：307 跳首页 START 入口', [denied.status, denied.headers.get('location')?.startsWith('/?start=1')], [307, true]);
  const page = await call(`/r/${slug}`);
  check('登录后新建的简历即可在展示页看到（无发布步骤）', [page.status, page.text.includes('冒烟测试')], [200, true]);
  return resume;
}

async function duplicateGuards(resume) {
  // 复制简历的 API 防线：slug 冲突 409、空标题 400（正常复制在浏览器流程里用后台对话框走一遍）
  const dupConflict = await call(`/api/resumes/${resume.id}/duplicate`, { method: 'POST', body: { title: '冲突副本', slug: resume.slug } });
  check('复制简历：slug 冲突返回 409', [dupConflict.status, dupConflict.json?.error], [409, 'SLUG_TAKEN']);
  check('复制简历：空标题返回 400', (await call(`/api/resumes/${resume.id}/duplicate`, { method: 'POST', body: { title: '  ' } })).status, 400);
  check('已删除的导入 / 导出接口不可用（导出 404，导入 POST 被动态 [id] 路由挡成 405）', [
    (await call(`/api/resumes/${resume.id}/export`)).status,
    (await call('/api/resumes/import', { method: 'POST', body: '{}' })).status,
  ], [404, 405]);
  check('发布接口已删除（404）', (await call(`/api/resumes/${resume.id}/publish`, { method: 'POST', body: {} })).status, 404);
}

/** 图片上传：PNG 通过、读取需要管理会话；文本 / SVG / 超大文件被拒；上传地址能写进简历并在展示页生效 */
async function uploads(resume, authRequired) {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const send = async (body, filename, type, withCookie = true) => {
    const form = new FormData();
    form.append('file', new Blob([body], { type }), filename);
    const res = await fetch(`${BASE}/api/uploads`, { method: 'POST', headers: withCookie && cookie ? { cookie } : {}, body: form });
    const json = await res.json().catch(() => null);
    return { status: res.status, json };
  };
  const ok = await send(png, 'tiny.png', 'image/png');
  check('上传 PNG：201 + 返回站内地址', [ok.status, /^\/api\/uploads\/[0-9a-f]{16}\.png$/.test(ok.json?.url ?? '')], [201, true]);
  const anonImg = await fetch(BASE + ok.json.url);
  check('未登录不能读取上传图片（401）', anonImg.status, 401);
  const img = await fetch(BASE + ok.json.url, { headers: { cookie } });
  const buf = Buffer.from(await img.arrayBuffer());
  check('带会话可读取上传图片', [img.status, img.headers.get('content-type'), buf.length === png.length], [200, 'image/png', true]);
  check('文本文件被拒（415）', (await send(Buffer.from('hello'), 'x.png', 'image/png')).status, 415);
  check('SVG 被拒（415，不支持内嵌脚本的格式）', (await send(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'), 'x.svg', 'image/svg+xml')).status, 415);
  const huge = Buffer.alloc(4 * 1024 * 1024 + 1024);
  png.copy(huge);
  check('超过 4MB 被拒（413）', (await send(huge, 'big.png', 'image/png')).status, 413);
  if (authRequired) check('未登录不能上传（401）', (await send(png, 'tiny.png', 'image/png', false)).status, 401);

  // 写入头像字段：站内相对地址要能通过 normalizeUrl 并出现在展示页里
  const draft = (await call(`/api/resumes/${resume.id}`)).json;
  const content = {
    ...draft.resume.content,
    modules: draft.resume.content.modules.map((m) => (m.type === 'basics' ? { ...m, items: { ...m.items, avatarUrl: ok.json.url } } : m)),
  };
  check('把上传地址写进头像字段', (await call(`/api/resumes/${resume.id}`, { method: 'PATCH', body: { content } })).status, 200);
  return ok.json.url;
}

/** SEO：robots / sitemap / canonical / 结构化数据 */
async function seo(resume) {
  const robots = await fetch(`${BASE}/robots.txt`);
  const robotsText = await robots.text();
  check('robots.txt：屏蔽后台 / 编辑 / 接口 / 内部模板 / 展示页，声明 sitemap', [
    robots.status, /Disallow: \/admin/.test(robotsText), /Disallow: \/api\//.test(robotsText), /Disallow: \/r\//.test(robotsText), /Disallow: \/internal\//.test(robotsText), robotsText.includes(`${BASE}/sitemap.xml`),
  ], [200, true, true, true, true, true]);
  const sitemap = await fetch(`${BASE}/sitemap.xml`);
  const sitemapText = await sitemap.text();
  check('sitemap.xml：只列公开首页，不列需要登录的简历', [sitemap.status, sitemapText.includes(`${BASE}/`), !sitemapText.includes(`/r/${resume.slug}`)], [200, true, true]);
  const page = await call(`/r/${resume.slug}`);
  check('展示页不参与索引：noindex 且不输出结构化数据', [page.status, /noindex/.test(page.text), !page.text.includes('application/ld+json')], [200, true, true]);
  const anon = await call(`/r/${resume.slug}`, { headers: { cookie: '' } });
  check('未登录访问展示页 307 跳 START 入口', [anon.status, anon.headers.get('location')?.startsWith('/?start=1')], [307, true]);
  const anonInternal = await call(`/internal/pdf/${resume.slug}`, { headers: { cookie: '' } });
  check('未登录访问内部 PDF 模板也被 307 拦下', [anonInternal.status, anonInternal.headers.get('location')?.startsWith('/?start=1')], [307, true]);
}

async function browser(resume) {
  const profile = mkdtempSync(join(tmpdir(), 'resumate-smoke-'));
  const port = 9800 + Math.floor(Math.random() * 300);
  const edge = spawn(BROWSER, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--disable-extensions',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets;
    for (let i = 0; i < 40; i++) { try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); break; } catch { await sleep(250); } }
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const pending = new Map(); const errors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
      if (m.method === 'Page.javascriptDialogOpening') { void send('Page.handleJavaScriptDialog', { accept: true }); }
    };
    const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
      return r.result.result.value;
    };
    const waitFor = async (expr, timeout = 20000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        // 页面正在跳转时 CDP 求值会抛 "Execution context was destroyed"，属于瞬时状态，下一轮再试
        try {
          if (await ev(expr)) return true;
        } catch {
          /* 导航中 */
        }
        await sleep(150);
      }
      return false;
    };
    await send('Runtime.enable'); await send('Page.enable');
    if (cookie) {
      const [name, value] = cookie.split('=');
      await send('Network.enable');
      await send('Network.setCookie', { name, value, url: BASE });
    }

    // 编辑器：输入 → 自动保存 → 落库
    await send('Page.navigate', { url: `${BASE}/edit/${resume.id}` });
    check('编辑器加载出模块', await waitFor(`document.querySelectorAll('section[id^="m-"]').length >= 1`, 60000), true);
    check('编辑器顶栏交互已完成水合', await waitFor(`(() => { const el = document.querySelector('header [data-appearance-trigger]'); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactFiber$')); })()`, 20000), true);
    const openAppearance = async () => { await ev(`document.querySelector('header [data-appearance-trigger]')?.click(); 1`); return waitFor(`!!document.querySelector('[data-appearance-panel]')`, 5000); };
    const closeAppearance = async () => { await ev(`document.querySelector('header [data-appearance-trigger]')?.click(); 1`); return waitFor(`!document.querySelector('[data-appearance-panel]')`, 5000); };
    check('编辑页顶栏提供外观入口，路径展示与底部外观区已移除', await ev(`(() => { const h = document.querySelector('header'); return !!h?.querySelector('[data-appearance-trigger]') && !h.innerText.includes('/r/') && !document.body.innerText.includes('外观与内容都会在自动保存后立即生效'); })()`), true);
    check('顶栏直接内联文字排版：字号 / 行距 / 模块间距 / 页边距四个下拉 + 加粗 + 恢复默认（不在外观下拉框内）', await ev(`(() => { const t = document.querySelector('header [data-typography-picker]'); if (!t || t.closest('[data-appearance-panel]')) return false; const r = t.getBoundingClientRect(); const sel = (k) => t.querySelector('select[data-typo-field="' + k + '"]'); return r.width > 0 && r.height > 0 && ['fontSize','lineHeight','moduleGap','pageMargin'].every((k) => !!sel(k)) && sel('fontSize').options.length === 17 && sel('lineHeight').options.length === 16 && sel('moduleGap').options.length === 4 && sel('pageMargin').options.length === 17 && !!t.querySelector('[data-typo-body-bold]') && !!t.querySelector('[data-typo-reset]'); })()`), true);
    check('点击顶栏「外观」：下拉框横向展示 3 个纸面版式预览（极简单栏已删除），桌面端不含文字排版', await (async () => {
      if (!(await openAppearance())) return false;
      return waitFor(`(() => {
        const p = document.querySelector('[data-appearance-panel]');
        if (!p) return false;
        const names = ['校招蓝', '双栏经典', '学术 CV'];
        const cards = [...p.querySelectorAll('button[aria-label]')].filter((b) => names.includes(b.getAttribute('aria-label')));
        if (cards.length !== 3 || p.querySelector('button[aria-label="极简单栏"]') || p.querySelector('[data-typography-picker]')) return false;
        const tops = cards.map((c) => Math.round(c.getBoundingClientRect().top));
        const pr = p.getBoundingClientRect();
        return tops.every((t) => Math.abs(t - tops[0]) < 2) && pr.left >= 0 && pr.right <= innerWidth;
      })()`, 5000);
    })(), true);
    check('版式选择器可用，默认校招蓝（classic id）', [await ev(`!!document.querySelector('[data-appearance-panel] button[aria-label="校招蓝"]')`), await ev(`document.querySelector('[data-sheet]')?.dataset.layout`)], [true, 'classic']);
    check('外观下拉框可收起', await closeAppearance(), true);
    check('教育经历校徽默认预设为东北大学校徽 URL', (await call(`/api/resumes/${resume.id}`)).json?.resume?.content?.modules?.find((m) => m.type === 'education')?.items?.[0]?.logoUrl, 'https://www.neu.edu.cn/images/libpic/logo.png');
    check('默认纸面为校招蓝：照片（纯矩形）+ 姓名联系方式页眉 + 校徽 + 蓝色小节线 + 宋体，一句话简介不进纸面', await waitFor(`(() => {
      const sheet = document.querySelector('[data-sheet]');
      const header = sheet?.querySelector('[data-resume-header="campus"]');
      const title = sheet?.querySelector('h3[class*="sectionTitle"]');
      const cs = title ? getComputedStyle(title) : null;
      const logo = header?.querySelector('img[class*="campusSchoolLogo"]');
      const avatar = header?.querySelector('[class*="campusAvatar"]');
      const avatarImg = avatar?.querySelector('img');
      const avatarCs = avatar ? getComputedStyle(avatar) : null;
      return !!header && header.textContent.includes('陈可欣')
        && !!logo && logo.complete && logo.naturalWidth > 0 && (logo.getAttribute('src') ?? '').includes('/api/school-logos/neu/image')
        && !!avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0 && avatarCs && avatarCs.borderRadius === '0px' && avatarCs.backgroundColor === 'rgba(0, 0, 0, 0)'
        && !!(avatar.getBoundingClientRect().height > avatar.getBoundingClientRect().width)
        && !sheet.querySelector('img[class*="campusEntryLogo"]')
        && !sheet.textContent.includes('三年前端经验')
        && cs?.color === 'rgb(65, 131, 255)' && parseFloat(cs.borderBottomWidth) > 0
        && getComputedStyle(sheet).fontFamily.toLowerCase().includes('serif');
    })()`, 20000), true);
    check('A4 预览不再绘制模块聚焦短条（原左上角短横线 / 校招蓝竖条已删除）', await ev(`(() => {
      const els = [...document.querySelectorAll('[data-sheet] [class*="sectionFocus"]')];
      return els.every((el) => { const cs = getComputedStyle(el, '::before'); return cs.content === 'none' || cs.content === 'normal' || cs.width === '0px'; });
    })()`), true);
    await sleep(1500);
    check('A4 分页预览：至少 2 页，每页 420×594，页码与标题同步', await waitFor(`(() => {
      const pager = document.querySelector('[data-paginated-preview]');
      const pages = [...document.querySelectorAll('[data-a4-page]')];
      return !!pager && pages.length >= 2 && pages.length === Number(pager.dataset.pageCount)
        && pages.every((p) => { const r = p.getBoundingClientRect(); return Math.abs(r.width - 420) < 1 && Math.abs(r.height - 594) < 1; })
        && document.querySelectorAll('[data-page-label]').length === pages.length
        && document.querySelector('[data-preview-title]')?.textContent.includes(pages.length + ' 页');
    })()`), true);
    await ev(`window.__set = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      window.__sec = (t) => [...document.querySelectorAll('section[id^="m-"]')].find(s => s.querySelector('h2')?.textContent.trim() === t);
      window.__sheetName = () => document.querySelector('[data-sheet] section > div:first-child > div:nth-child(2) > div:first-child')?.textContent;
      window.__status = () => document.querySelector('[data-status]')?.dataset.status; 1`);
    check('经历 / 项目表单简化：名称 / 角色 / 部门 / 城市 / 工作时间 / 内容，旧字段与旧说明移除', await ev(`(() => {
      const exp = window.__sec('实习经历'); const prj = window.__sec('项目经历');
      const has = (sec, label) => [...sec.querySelectorAll('label')].some((l) => l.textContent.trim().startsWith(label));
      return !!exp && !!prj && ['公司名称','职位名称','所在部门','所在城市','工作时间','内容'].every((x) => has(exp, x))
        && ['经历名称','你的角色','所在部门','所在城市','工作时间','内容'].every((x) => has(prj, x))
        && !exp.innerText.includes('技术栈 / 标签') && !exp.innerText.includes('公司链接') && !exp.innerText.includes('参与的项目') && !exp.innerText.includes('展示页精选')
        && !prj.innerText.includes('一句话介绍') && !prj.innerText.includes('子模块 / 分工') && !prj.innerText.includes('技术栈')
        && !exp.innerText.includes('一段实习可以包含多个项目') && !prj.innerText.includes('大项目可拆成多个子模块');
    })()`), true);
    check('经历 / 项目默认非子模块模式：子模块开关关闭且没有子模块卡片', await ev(`(() => { const exp = window.__sec('实习经历'), prj = window.__sec('项目经历'); return exp.querySelector('input[aria-label="子模块模式"]')?.checked === false && prj.querySelector('input[aria-label="子模块模式"]')?.checked === false && exp.querySelectorAll('[data-subproject-id]').length === 0 && prj.querySelectorAll('[data-subproject-id]').length === 0; })()`), true);
    check('工作时间使用月份粒度日历（12 个月份可选）', await (async () => {
      await ev(`window.__sec('实习经历').querySelector('button[aria-label="请选择开始日期"]').click(); 1`);
      const ok = await waitFor(`(() => { const g = [...document.querySelectorAll('[role="grid"]')].find((x) => x.getBoundingClientRect().width > 0); return !!g && /年$/.test(g.getAttribute('aria-label') || '') && g.querySelectorAll('[role="gridcell"]').length === 12; })()`, 3000);
      await ev(`window.__sec('实习经历').querySelector('button[aria-label="请选择开始日期"]').click(); 1`);
      await sleep(150);
      return ok;
    })(), true);
    check('通用富文本编辑框：工具栏含加粗 / 斜体 / 对齐 / 列表 / 缩进 / 链接 / 编辑器内撤销重做', await ev(`(() => { const t = window.__sec('实习经历').querySelector('[data-rich-text-toolbar]'); if (!t) return false; const labels = [...t.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')); return ['撤销','重做','加粗','斜体','左对齐','右对齐','两端对齐','无序列表','有序列表','减少缩进','增加缩进','插入链接','清除格式'].every((x) => labels.includes(x)) && !!t.querySelector('[data-rich-undo]') && !!t.querySelector('[data-rich-redo]'); })()`), true);
    await ev(`(() => { const ed = window.__sec('实习经历').querySelector('[data-rich-text-input]'); ed.focus(); const needle = '负责飞书审批流前端模块重构与设计系统组件库建设'; const w = document.createTreeWalker(ed, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = (n.nodeValue || '').indexOf(needle); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + needle.length); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); break; } } return true; })()`);
    await sleep(120);
    await ev(`window.__sec('实习经历').querySelector('[data-rich-cmd="bold"]').click(); 1`);
    check('通用编辑框：真实选区加粗生效', await waitFor(`/<(b|strong)>负责飞书审批流前端模块重构与设计系统组件库建设/.test(window.__sec('实习经历').querySelector('[data-rich-text-input]').innerHTML)`), true);
    await ev(`window.__sec('实习经历').querySelector('[data-rich-undo]').click(); 1`);
    check('通用编辑框：撤销恢复加粗前内容，重做按钮可用', await waitFor(`(() => { const sec = window.__sec('实习经历'); return !/<(b|strong)>负责飞书审批流前端模块重构与设计系统组件库建设/.test(sec.querySelector('[data-rich-text-input]').innerHTML) && !sec.querySelector('[data-rich-redo]').disabled; })()`), true);
    await ev(`window.__sec('实习经历').querySelector('[data-rich-redo]').click(); 1`);
    check('通用编辑框：重做恢复加粗结果', await waitFor(`/<(b|strong)>负责飞书审批流前端模块重构与设计系统组件库建设/.test(window.__sec('实习经历').querySelector('[data-rich-text-input]').innerHTML)`), true);
    await ev(`window.__sec('实习经历').querySelector('input[aria-label="子模块模式"]').click(); 1`);
    check('子模块模式：开启后每个子模块只保留名称 / 角色 / 通用编辑框', await waitFor(`(() => { const sub = window.__sec('实习经历').querySelector('[data-subproject-id]'); if (!sub) return false; const labels = [...sub.querySelectorAll('label')].map((l) => l.textContent.trim()); return labels.includes('名称') && labels.includes('角色') && !!sub.querySelector('[data-rich-text-editor]') && !sub.innerText.includes('要点') && !sub.innerText.includes('技术栈') && !sub.innerText.includes('链接'); })()`), true);
    await ev(`window.__sec('实习经历').querySelector('input[aria-label="子模块模式"]').click(); 1`);
    await sleep(150);
    const nameInput = `window.__sec('个人信息').querySelector('input')`;
    const typed = await ev(`(async () => { const el = ${nameInput}; for (const n of ['冒', '冒烟', '冒烟测', '冒烟测试']) { window.__set(el, n); await new Promise(r => setTimeout(r, 100)); } return el.value; })()`);
    check('编辑器输入生效并同步到预览', [typed, await ev('window.__sheetName()')], ['冒烟测试', '冒烟测试']);
    check('自动保存到达"已保存"', await waitFor(`window.__status() === 'saved'`), true);
    check('保存后库里是输入的值', (await call(`/api/resumes/${resume.id}`)).json?.resume?.content?.modules?.find((m) => m.type === 'basics')?.items?.name, '冒烟测试');
    check('统一状态区：只显示保存状态「已保存」', await waitFor(`document.querySelector('[data-status]')?.textContent.includes('已保存')`), true);
    check('发布 UI 已全部移除：无发布按钮、无首次发布任务条', await ev(`!document.querySelector('button[aria-label="发布"]') && !document.querySelector('[data-first-publish]') && !document.body.textContent.includes('发布修改')`), true);
    check('编辑器有图片上传入口', await ev(`document.querySelectorAll('input[type="file"][accept*="image/png"]').length >= 1`), true);
    check('编辑器：个人信息有个人照片上传预览，教育经历有校徽字段（数据库校徽预览，无 URL 输入框）', await ev(`(() => {
      const pf = document.querySelector('[data-basics-field="avatar"] [data-photo-field]');
      const pimg = pf?.querySelector('[data-photo-preview] img');
      const lf = document.querySelector('[data-education-field="logo"] [data-logo-field]');
      const limg = lf?.querySelector('[data-logo-preview] img');
      const openBtn = lf?.querySelector('[data-logo-open]');
      const labels = [...document.querySelectorAll('label')].map((l) => l.textContent.trim());
      return !!pf && !!pimg && pimg.complete && pimg.naturalWidth > 0
        && !!lf && !!limg && limg.complete && limg.naturalWidth > 0
        && (limg.getAttribute('src') ?? '').includes('/api/school-logos/neu/image')
        && !!openBtn && openBtn.textContent.includes('更换校徽')
        && lf.querySelectorAll('input').length === 0
        && !lf.textContent.includes('校徽图片地址')
        && labels.includes('个人照片') && labels.includes('校徽');
    })()`), true);

    // 校徽弹窗：校徽库搜索 / 下拉选项 / 预览 / 取消与确定 / 本地上传（1MB 校验）
    const openLogoDialog = async () => {
      await ev(`document.querySelector('[data-logo-field] [data-logo-open]')?.click(); 1`);
      return waitFor(`!!document.querySelector('[data-logo-dialog]')`, 5000);
    };
    const closeLogoDialogByBtn = async () => {
      await ev(`document.querySelector('[data-logo-cancel]')?.click(); 1`);
      return waitFor(`!document.querySelector('[data-logo-dialog]')`, 5000);
    };
    const setLogoSearch = async (value) => {
      await ev(`(() => { const el = document.querySelector('[data-logo-search]'); window.__set(el, ${JSON.stringify(value)}); return 1; })()`);
    };
    const logoOfResume = async () => (await call(`/api/resumes/${resume.id}`)).json?.resume?.content?.modules?.find((m) => m.type === 'education')?.items?.[0]?.logoUrl;
    check('校徽弹窗：打开后展示校徽库搜索（当前东北大学）与本地上传，确认按钮初始禁用', [
      await openLogoDialog(),
      await waitFor(`!!document.querySelector('[data-logo-option="neu"]')`, 5000),
      await ev(`(() => {
        const d = document.querySelector('[data-logo-dialog]');
        if (!d) return false;
        const img = d.querySelector('[data-logo-option="neu"] img');
        return d.querySelector('h2')?.textContent === '添加校徽'
          && d.querySelectorAll('input[type="url"]').length === 0
          && d.querySelector('[data-logo-search]')?.value === ''
          && d.textContent.includes('校徽库')
          && d.textContent.includes('不超过 1MB')
          && d.querySelector('[data-logo-option="neu"]')?.textContent.includes('东北大学')
          && !!img && img.getAttribute('src')?.includes('/api/school-logos/neu/image')
          && d.querySelector('[data-logo-confirm]')?.disabled === true;
      })()`),
    ], [true, true, true]);
    await setLogoSearch('不存在的学校');
    check('校徽弹窗：搜索无匹配时展示空状态', await waitFor(`document.querySelector('[data-logo-empty]')?.textContent.includes('未找到匹配')`, 5000), true);
    await setLogoSearch('东北');
    check('校徽弹窗：输入学校名下拉匹配东北大学，选中后预览区展示数据库校徽', [
      await waitFor(`!!document.querySelector('[data-logo-option="neu"]')`, 5000),
      await ev(`document.querySelector('[data-logo-option="neu"]')?.click(); true`),
      await waitFor(`(() => { const img = document.querySelector('[data-logo-dialog-preview] img'); return !!img && img.complete && img.naturalWidth > 0 && (img.getAttribute('src') ?? '').includes('/api/school-logos/neu/image') && document.querySelector('[data-logo-confirm]')?.disabled === false; })()`, 5000),
    ], [true, true, true]);
    const logoBeforeCancel = await logoOfResume();
    check('校徽弹窗：取消不改动原校徽', [await closeLogoDialogByBtn(), await logoOfResume()], [true, logoBeforeCancel]);
    check('校徽弹窗：重新打开选择东北大学并确定 → 写入校徽库接口地址', await (async () => {
      if (!(await openLogoDialog())) return false;
      if (!(await waitFor(`!!document.querySelector('[data-logo-option="neu"]')`, 5000))) return false;
      await ev(`document.querySelector('[data-logo-option="neu"]')?.click(); 1`);
      await ev(`document.querySelector('[data-logo-confirm]')?.click(); 1`);
      const closed = await waitFor(`!document.querySelector('[data-logo-dialog]')`, 5000);
      let saved = '';
      for (let i = 0; i < 30; i++) {
        saved = (await logoOfResume()) ?? '';
        if (saved.includes('/api/school-logos/neu/image')) break;
        await sleep(200);
      }
      const loaded = await waitFor(`(() => { const img = document.querySelector('[data-logo-field] [data-logo-preview] img'); return !!img && img.complete && img.naturalWidth > 0 && (img.getAttribute('src') ?? '').includes('/api/school-logos/neu/image'); })()`, 5000);
      return closed && loaded && saved.includes('/api/school-logos/neu/image');
    })(), true);
    check('校徽弹窗：本地上传可预览并满足 1MB 校验提示', await (async () => {
      if (!(await openLogoDialog())) return false;
      const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
      await ev(`(() => {
        const d = document.querySelector('[data-logo-dialog]');
        const input = d?.querySelector('[data-logo-local-input]');
        const big = new File([new Uint8Array(1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
        const dtBig = new DataTransfer(); dtBig.items.add(big); input.files = dtBig.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return 1;
      })()`);
      const bigErr = await waitFor(`document.querySelector('[data-logo-dialog] [role="alert"]')?.textContent.includes('1MB')`, 5000);
      await ev(`(() => {
        const d = document.querySelector('[data-logo-dialog]');
        const input = d?.querySelector('[data-logo-local-input]');
        const bin = atob(${JSON.stringify(pngB64)});
        const bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], 'logo.png', { type: 'image/png' });
        const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return 1;
      })()`);
      const previewBlob = await waitFor(`document.querySelector('[data-logo-dialog-preview] img')?.getAttribute('src')?.startsWith('blob:') === true`, 5000);
      await ev(`document.querySelector('[data-logo-confirm]')?.click(); 1`);
      const closed = await waitFor(`!document.querySelector('[data-logo-dialog]')`, 10000);
      let saved = '';
      for (let i = 0; i < 40; i++) {
        saved = (await logoOfResume()) ?? '';
        if (saved.includes('/api/uploads/')) break;
        await sleep(200);
      }
      return bigErr && previewBlob && closed && saved.includes('/api/uploads/');
    })(), true);
    check('校徽弹窗：从本地上传切回校徽库东北大学（后续版式检查使用数据库校徽）', await (async () => {
      if (!(await openLogoDialog())) return false;
      if (!(await waitFor(`!!document.querySelector('[data-logo-option="neu"]')`, 5000))) return false;
      await ev(`document.querySelector('[data-logo-option="neu"]')?.click(); 1`);
      await ev(`document.querySelector('[data-logo-confirm]')?.click(); 1`);
      const closed = await waitFor(`!document.querySelector('[data-logo-dialog]')`, 5000);
      let saved = '';
      for (let i = 0; i < 30; i++) {
        saved = (await logoOfResume()) ?? '';
        if (saved.includes('/api/school-logos/neu/image')) break;
        await sleep(200);
      }
      return closed && saved.includes('/api/school-logos/neu/image');
    })(), true);
    // 低频动作收在顶栏「更多」菜单里：下载 PDF、退出登录、删除简历；打印 / 导出 JSON 已删除
    const openMore = async () => { await ev(`document.querySelector('header button[aria-label="更多操作"]')?.click(); 1`); return waitFor(`!!document.querySelector('header [role="menu"]')`, 5000); };
    const closeMore = async () => { await ev(`document.querySelector('header button[aria-label="更多操作"]')?.click(); 1`); return waitFor(`!document.querySelector('header [role="menu"]')`, 5000); };
    check('「更多」菜单：可展开', await openMore(), true);
    check('「更多」菜单：有下载 PDF / 删除简历，且不再有打印 / 导出 JSON', await ev(`(() => { const m = document.querySelector('header [role="menu"]'); return !!m && !!m.querySelector('a[aria-label="下载 PDF"]') && m.textContent.includes('删除简历') && !m.textContent.includes('打印') && !m.textContent.includes('导出'); })()`), true);
    check('「更多」菜单：有退出登录（管理会话始终需要）', await ev(`!!document.querySelector('header button[aria-label="退出登录"]')`), true);
    check('「更多」菜单：再点一次收起', await closeMore(), true);

    // 体检功能已整体删除：无体检标签 / 面板 / 顶栏未完善入口；左栏直接是模块导航
    check('体检已全部移除：无体检标签 / 面板 / 未完善入口，左栏只剩模块导航', await ev(`(() => { const t = document.body.innerText; return !document.querySelector('[data-checkup]') && !document.querySelector('#nav-tab-check') && !document.querySelector('#nav-tab-modules') && !document.querySelector('[class*="incompleteBadge"]') && !document.querySelector('[role="tablist"]') && !t.includes('体检'); })()`), true);
    check('左栏模块状态：✓ 完整 / 条数 / 技能分组统计 / 已隐藏', await ev(`(() => { const items = [...document.querySelectorAll('aside [data-module]')]; const find = (t) => items.find((el) => el.textContent.includes(t)); const basics = find('个人信息'); const exp = find('实习经历'); const skills = find('专业技能'); const hidden = find('开源贡献'); return !!basics && basics.dataset.navStatus === 'ok' && basics.textContent.includes('✓ 完整') && exp?.dataset.navStatus === 'muted' && exp.textContent.includes('2 条') && skills?.textContent.includes('3 组 · 11 项') && hidden?.dataset.navStatus === 'muted' && hidden.textContent.includes('已隐藏'); })()`), true);

    // 左栏收起 / 展开（桌面）：顶栏按钮切换，主编辑区变宽，偏好写入 localStorage
    const desktopNavBtn = `document.querySelector('header button[aria-controls="editor-nav"]')`;
    check('桌面端顶栏有左栏收起按钮（aria-expanded=true）', await ev(`(() => { const b = ${desktopNavBtn}; return !!b && b.getAttribute('aria-expanded') === 'true' && b.getAttribute('aria-label') === '收起模块导航'; })()`), true);
    const mainWidthBefore = await ev(`Math.round(document.querySelector('main')?.getBoundingClientRect().width ?? 0)`);
    await ev(`${desktopNavBtn}.click(); 1`);
    check('点收起：左栏收成 56px 图标栏（保留模块图标，aria-expanded=false）', await waitFor(`(() => { const b = ${desktopNavBtn}; const a = document.querySelector('#editor-nav'); const rail = a?.querySelector('nav[aria-label^="模块导航"]'); if (!b || !a || !rail) return false; const ar = a.getBoundingClientRect(); const first = rail.querySelector('button[data-module]'); return b.getAttribute('aria-expanded') === 'false' && b.getAttribute('aria-label') === '展开模块导航' && getComputedStyle(a).display !== 'none' && Math.abs(ar.width - 56) < 1 && rail.querySelectorAll('button[data-module]').length === 8 && !!rail.querySelector('button[data-module][aria-current="true"]') && !!first?.querySelector('svg') && !!first.getAttribute('aria-label')?.includes('个人信息'); })()`), true);
    const mainWidthAfter = await ev(`Math.round(document.querySelector('main')?.getBoundingClientRect().width ?? 0)`);
    check('左栏收起为图标栏后中间编辑区变宽（>100px）', mainWidthAfter > mainWidthBefore + 100, true);
    check('收起偏好写入 localStorage', await ev(`localStorage.getItem('resumate.editor.nav-collapsed')`), '1');
    await ev(`${desktopNavBtn}.click(); 1`);
    check('再点展开：左栏恢复、偏好写回', await waitFor(`(() => { const b = ${desktopNavBtn}; const a = document.querySelector('#editor-nav'); return b?.getAttribute('aria-expanded') === 'true' && b.getAttribute('aria-label') === '收起模块导航' && !!a && getComputedStyle(a).display !== 'none' && a.getBoundingClientRect().width > 150 && localStorage.getItem('resumate.editor.nav-collapsed') === '0'; })()`), true);

    // 保存即生效：没有草稿 / 发布两态；展示页只对管理会话可见
    const type = (value) => ev(`(async () => { const el = ${nameInput}; for (const n of ${JSON.stringify([...value].map((_, i, a) => a.slice(0, i + 1).join('')))}) { window.__set(el, n); await new Promise(r => setTimeout(r, 100)); } return el.value; })()`);
    /** 不带会话访问，模拟访客。原始 HTML 里姓名是逐字 <b> 动画节点，查不到连续字符串，所以看 <title>（取自已发布内容） */
    const asVisitor = async (path) => {
      const r = await fetch(BASE + path, { redirect: 'manual' });
      const text = await r.text();
      return { status: r.status, location: r.headers.get('location') ?? '', text, title: text.match(/<title>([^<]*)<\/title>/)?.[1] ?? '' };
    };
    /** 直接问数据库。顶栏的"已保存"可能还是上一轮留下的，拿它当"这次已落库"的依据会假通过 */
    const waitForDb = async (name) => {
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        const current = (await call(`/api/resumes/${resume.id}`)).json?.resume?.content?.modules?.find((m) => m.type === 'basics')?.items?.name;
        if (current === name) return true;
        await sleep(200);
      }
      return false;
    };
    /** 版式字段落库后展示页立即生效 */
    const waitForLayout = async (layout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        if ((await call(`/api/resumes/${resume.id}`)).json?.resume?.layout === layout) return true;
        await sleep(200);
      }
      return false;
    };
    const waitForTheme = async (theme) => {
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        if ((await call(`/api/resumes/${resume.id}`)).json?.resume?.theme === theme) return true;
        await sleep(200);
      }
      return false;
    };
    await type('冒烟测试');
    check('编辑内容已自动保存落库', await waitForDb('冒烟测试'), true);
    const showcaseAfterSave = await call(`/r/${resume.slug}`);
    const savedTitle = showcaseAfterSave.text.match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    check('保存后展示页立即读到当前内容（不需要发布）', [showcaseAfterSave.status, savedTitle.includes('冒烟测试'), showcaseAfterSave.text.includes('冒烟测试')], [200, true, true]);
    check('「更多」菜单：保存后即可下载 PDF', (await openMore()) && (await ev(`!!document.querySelector('header a[aria-label="下载 PDF"]')`)), true);
    await closeMore();
    check('展示页引用了上传的图片地址', showcaseAfterSave.text.includes('/api/uploads/'), true);
    check('一句话简介仅展示页显示（展示页保留），A4 纸面与 PDF 不展示', [showcaseAfterSave.text.includes('三年前端经验'), await ev(`document.querySelector('[data-sheet]')?.textContent.includes('三年前端经验')`)], [true, false]);
    check('默认校招蓝展示页：主题化网页 Hero（不再走 A4 纸面分页）', [showcaseAfterSave.text.includes('data-showcase="web"'), showcaseAfterSave.text.includes('data-layout="classic"'), showcaseAfterSave.text.includes('data-theme="editorial"'), showcaseAfterSave.text.includes('--font-scale:1'), !showcaseAfterSave.text.includes('data-campus-showcase')], [true, true, true, true, true]);

    // 版式：从顶栏「外观」下拉框切换，改动即时生效、不经过发布；纸面预览 / 展示页 / PDF 共用同一套
    check('重新打开外观下拉框', await openAppearance(), true);
    check('校招蓝版式下外观也提供展示页主题（四套）：网页展示与纸面版式解耦', await ev(`(() => { const p = document.querySelector('[data-appearance-panel] [data-theme-picker]'); return !!p && p.querySelectorAll('button[data-theme]').length === 4; })()`), true);
    await ev(`document.querySelector('[data-appearance-panel] [data-theme-picker] button[data-theme="midnight"]').click(); 1`);
    check('校招蓝展示页主题可切换为午夜并落库', await waitForTheme('midnight'), true);
    check('展示页读取新主题：classic 也走 midnight 主题化网页', (await call(`/r/${resume.slug}`)).text.includes('data-theme="midnight"'), true);
    await ev(`document.querySelector('[data-appearance-panel] [data-theme-picker] button[data-theme="editorial"]').click(); 1`);
    check('主题切回编辑部（后续沿用默认主题）', await waitForTheme('editorial'), true);
    await ev(`document.querySelector('button[aria-label="双栏经典"]').click(); 1`);
    check('切到双栏后纸面预览按新结构重排', await waitFor(`document.querySelector('[data-sheet]')?.dataset.layout === 'twoColumn' && document.querySelector('[data-sheet]')?.textContent.includes('联系方式')`), true);
    check('双栏纸面：校徽在页眉顶部右上角（不在教育经历条目前），照片仍为纯矩形，简介仍不展示', await waitFor(`(() => {
      const sheet = document.querySelector('[data-sheet]');
      const header = sheet?.querySelector('section > div:first-child');
      const hlogo = header?.querySelector('img[class*="headerLogo"], [class*="headerLogo"] img');
      const inlineLogo = sheet?.querySelector('img[class*="entryLogo"], img[class*="campusEntryLogo"]');
      const avatar = sheet?.querySelector('[class*="avatar"]');
      const img = avatar?.querySelector('img');
      const cs = avatar ? getComputedStyle(avatar) : null;
      return sheet?.dataset.layout === 'twoColumn'
        && !!hlogo && hlogo.complete && hlogo.naturalWidth > 0 && (hlogo.getAttribute('src') ?? '').includes('/api/school-logos/neu/image')
        && !inlineLogo
        && !!img && img.complete && img.naturalWidth > 0 && cs?.borderRadius === '0px'
        && !!header && getComputedStyle(header).borderBottomWidth === '0px'
        && !sheet.textContent.includes('三年前端经验');
    })()`, 10000), true);
    check('版式改动自动落库（不需要发布）', await waitForLayout('twoColumn'), true);
    const withLayout = await call(`/r/${resume.slug}`);
    check('展示页按版式渲染：双栏 + 侧栏联系方式', [withLayout.text.includes('data-layout="twoColumn"'), withLayout.text.includes('联系方式')], [true, true]);
    check('打印页已删除：/print 返回 404', (await call(`/r/${resume.slug}/print`)).status, 404);

    // 版式的 CSS 真的挂在纸面上（属性对了不等于样式生效：选择器写错时属性照样在）
    await ev(`document.querySelector('button[aria-label="学术 CV"]').click(); 1`);
    check('学术 CV 纸面：小节标题用衬线字体', await waitFor(`(() => { const t = document.querySelector('[data-sheet] h3[class*="sectionTitle"]'); return !!t && getComputedStyle(t).fontFamily.toLowerCase().includes('serif'); })()`), true);
    check('学术 CV 纸面：个人照片顶部正中间（纯矩形居中对齐），校徽在页眉右上角且不在教育经历条目前', await waitFor(`(() => {
      const sheet = document.querySelector('[data-sheet]');
      const header = sheet?.querySelector('section > div:first-child');
      const avatar = header?.querySelector('[class*="avatar"]');
      const img = avatar?.querySelector('img');
      const name = header?.querySelector('[class*="name"]');
      const hlogo = header?.querySelector('[class*="headerLogo"] img');
      if (!header || !avatar || !img || !name) return false;
      const ar = avatar.getBoundingClientRect(); const hr = header.getBoundingClientRect(); const nr = name.getBoundingClientRect();
      const lr = hlogo?.getBoundingClientRect();
      const cs = getComputedStyle(avatar);
      return sheet.dataset.layout === 'academic' && cs.borderRadius === '0px'
        && img.complete && img.naturalWidth > 0
        && !!hlogo && hlogo.complete && hlogo.naturalWidth > 0 && (hlogo.getAttribute('src') ?? '').includes('/api/school-logos/neu/image')
        && !!lr && lr.right <= hr.right + 1 && lr.top - hr.top < 4
        && getComputedStyle(header).borderBottomWidth === '0px'
        && !sheet.querySelector('img[class*="entryLogo"], img[class*="campusEntryLogo"]')
        && Math.abs((ar.left + ar.width / 2) - (hr.left + hr.width / 2)) < 2
        && ar.bottom <= nr.top + 1;
    })()`, 10000), true);
    check('学术 CV 纸面版式落库', await waitForLayout('academic'), true);
    check('编辑页注释性展示已移除：生效 / 预览 / 固定样式说明、排版提示、预览样例与版式标签', await ev(`(() => { const t = document.body.textContent; return !t.includes('外观与内容都会在自动保存后立即生效') && !t.includes('纸面预览：A4 分页视图') && !t.includes('只影响正文与要点') && !t.includes('主导前端性能治理，将首屏加载时间降低 38%') && !t.includes('固定校招蓝样式') && !t.includes('当前纸面、PDF 与展示页都使用固定') && !t.includes('蓝线分区 · 宋体正文') && !document.querySelector('[data-preview-note]') && !document.querySelector('[data-theme-fixed-note]'); })()`), true);

    // 文字排版：正文字号 / 行间距 / 模块间距 / 页边距（四个下拉，外观，自动保存，预览与展示页即时生效）+ 正文加粗
    check('文字排版控件齐全：字号 / 行间距 / 模块间距 / 页边距四个下拉 + 加粗 + 恢复默认', await ev(`(() => { const p = document.querySelector('[data-typography-picker]'); if (!p) return false; const sel = (k) => p.querySelector('select[data-typo-field="' + k + '"]'); return ['fontSize','lineHeight','moduleGap','pageMargin'].every((k) => !!sel(k)) && sel('fontSize').getAttribute('aria-label') === '字体大小' && sel('lineHeight').getAttribute('aria-label') === '行间距' && sel('moduleGap').getAttribute('aria-label') === '模块间距' && sel('pageMargin').getAttribute('aria-label') === '页边距' && sel('fontSize').tagName === 'SELECT' && !p.querySelector('input[type="range"]') && !!p.querySelector('[data-typo-body-bold]') && p.querySelector('[data-typo-body-bold]').textContent.includes('加粗') && !!p.querySelector('[data-typo-reset]'); })()`), true);
    check('文字排版默认值：字号 11.5pt（--font-scale:1）/ 行距 1.5 / 模块间距 4mm（8.89px）/ 页边距 8mm / 正文 400', await ev(`(() => { const sheet = document.querySelector('[data-sheet]'); const cs = getComputedStyle(sheet); const p = document.querySelector('[data-typography-picker]'); if (!p) return null; const sel = (k) => p.querySelector('select[data-typo-field="' + k + '"]'); return [cs.getPropertyValue('--font-scale').trim(), cs.getPropertyValue('--line-height').trim(), cs.getPropertyValue('--body-weight').trim(), cs.getPropertyValue('--module-gap').trim(), sel('fontSize').value, sel('lineHeight').value, sel('moduleGap').value, sel('pageMargin').value]; })()`), ['1', '1.5', '400', '8.89px', '11.5', '1.5', '4', '8']);
    check('A4 预览跟随页边距：默认 8mm → 页面留白 16px、版心 388×562', await ev(`(() => { const page = document.querySelector('[data-a4-page]'); const cs = getComputedStyle(page); const flow = document.querySelector('[data-sheet-flow]'); if (!page || !flow) return null; const r = flow.getBoundingClientRect(); return [page.offsetWidth, page.offsetHeight, cs.paddingLeft, cs.paddingTop, Math.round(r.width), Math.round(r.height)]; })()`), [420, 594, '16px', '16px', 388, 562]);
    const bulletFontBefore = await ev(`parseFloat(getComputedStyle(document.querySelector('[data-sheet] [class*="richText"] li, [data-sheet] .rich-text li')).fontSize)`);
    const gapPaddingBefore = await ev(`parseFloat(getComputedStyle([...document.querySelectorAll('[data-sheet-flow] > section')][1]).paddingTop)`);
    const waitForTypography = async (expected) => {
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        const typo = (await call(`/api/resumes/${resume.id}`)).json?.resume?.typography;
        if (typo && Object.entries(expected).every(([k, v]) => typo[k] === v)) return true;
        await sleep(200);
      }
      return false;
    };
    await ev(`window.__pick = (sel, v) => { const el = document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, String(v)); el.dispatchEvent(new Event('change', { bubbles: true })); return el.value; }; 1`);
    await ev(`window.__pick('header [data-typo-field="fontSize"]', 13); 1`);
    await ev(`window.__pick('header [data-typo-field="lineHeight"]', 1.8); 1`);
    await ev(`window.__pick('header [data-typo-field="moduleGap"]', 8); 1`);
    await ev(`window.__pick('header [data-typo-field="pageMargin"]', 12); 1`);
    await ev(`document.querySelector('header [data-typo-body-bold]').click(); 1`);
    check('文字排版控件：纸面预览立刻用上新的字号（13pt→1.1304）/ 行距 1.8 / 加粗 / 模块间距（8mm→17.79px）', await waitFor(`(() => { const sheet = document.querySelector('[data-sheet]'); const cs = getComputedStyle(sheet); const weight = getComputedStyle(sheet.querySelector('[class*="richText"] li, .rich-text li')).fontWeight; return cs.getPropertyValue('--font-scale').trim() === '1.1304' && cs.getPropertyValue('--line-height').trim() === '1.8' && cs.getPropertyValue('--body-weight').trim() === '600' && cs.getPropertyValue('--module-gap').trim() === '17.79px' && Number(weight) >= 600; })()`), true);
    const bulletFontAfter = await ev(`parseFloat(getComputedStyle(document.querySelector('[data-sheet] [class*="richText"] li, [data-sheet] .rich-text li')).fontSize)`);
    check('字号下拉真实放大纸面正文字号（13 / 11.5 倍，不是只改数值）', Math.abs(bulletFontAfter - bulletFontBefore * (13 / 11.5)) < 0.06, true);
    const gapPaddingAfter = await ev(`parseFloat(getComputedStyle([...document.querySelectorAll('[data-sheet-flow] > section')][1]).paddingTop)`);
    check('模块间距下拉真实改变纸面模块间距（8mm 时半边 padding 8.9px，默认 4mm 时 4.44px）', Math.abs(gapPaddingAfter - 8.9) < 0.1 && Math.abs(gapPaddingBefore - 4.44) < 0.1, true);
    check('页边距下拉改变 A4 预览版心：12mm → 留白 24px、版心 372×546', await waitFor(`(() => { const page = document.querySelector('[data-a4-page]'); const cs = getComputedStyle(page); const flow = document.querySelector('[data-sheet-flow]'); if (!page || !flow) return false; const r = flow.getBoundingClientRect(); return cs.paddingLeft === '24px' && cs.paddingTop === '24px' && Math.round(r.width) === 372 && Math.round(r.height) === 546; })()`), true);
    check('文字排版自动保存落库', await waitForTypography({ fontSizePt: 13, lineHeight: 1.8, bodyBold: true, moduleGap: 8, pageMargin: 12 }), true);
    const withTypography = await call(`/r/${resume.slug}`);
    check('展示页收到同一套文字排版变量', withTypography.text.includes('--font-scale:1.1304') && withTypography.text.includes('--line-height:1.8') && withTypography.text.includes('--body-weight:600') && withTypography.text.includes('--module-gap:17.79px'), true);
    await ev(`document.querySelector('[data-typo-reset]').click(); 1`);
    check('恢复默认：排版回到 11.5pt / 1.5 / 400 / 4mm / 8mm 并落库', (await waitForTypography({ fontSizePt: 11.5, lineHeight: 1.5, bodyBold: false, moduleGap: 4, pageMargin: 8 })) && await waitFor(`(() => { const cs = getComputedStyle(document.querySelector('[data-sheet]')); const page = document.querySelector('[data-a4-page]'); const p = document.querySelector('[data-typography-picker]'); const sel = (k) => p && p.querySelector('select[data-typo-field="' + k + '"]'); return cs.getPropertyValue('--font-scale').trim() === '1' && cs.getPropertyValue('--line-height').trim() === '1.5' && cs.getPropertyValue('--body-weight').trim() === '400' && cs.getPropertyValue('--module-gap').trim() === '8.89px' && getComputedStyle(page).paddingLeft === '16px' && sel('fontSize').value === '11.5' && sel('pageMargin').value === '8'; })()`), true);
    check('排版调整后关闭外观下拉框', await closeAppearance(), true);

    // PDF：按需生成（当前已保存内容）；未登录拿不到
    const fetchBinary = async (path, auth = true) => {
      const r = await fetch(BASE + path, { redirect: 'manual', headers: auth && cookie ? { cookie } : {} });
      const buf = Buffer.from(await r.arrayBuffer());
      return { status: r.status, type: r.headers.get('content-type') ?? '', head: buf.subarray(0, 5).toString('latin1'), bytes: buf.length, buf };
    };
    const anonPdf = await fetchBinary(`/r/${resume.slug}/resume.pdf`, false);
    check('未登录不能下载 PDF（307 跳 START 入口）', [anonPdf.status, anonPdf.head.startsWith('%PDF')], [307, false]);
    const pdf = await fetchBinary(`/r/${resume.slug}/resume.pdf`);
    check('登录后下载 PDF：200、application/pdf、%PDF 头、体积合理', [pdf.status, pdf.type, pdf.head, pdf.bytes > 50_000], [200, 'application/pdf', '%PDF-', true]);
    check('展示页 Hero 的「简历 PDF」按钮指向真 PDF', showcaseAfterSave.text.includes(`/r/${resume.slug}/resume.pdf`), true);

    await type('冒烟测试改');
    check('再次保存后展示页立即读到新内容', [await waitForDb('冒烟测试改'), (await call(`/r/${resume.slug}`)).text.includes('冒烟测试改')], [true, true]);
    // 防抖窗口内（800ms）用站内链接离开编辑器：最后的输入不能丢。
    // 站内 <Link> 导航不触发 beforeunload，只能靠卸载时立刻保存
    await ev(`window.__set(${nameInput}, '冒烟测试终稿'); document.querySelector('header a[href="/admin"]').click(); 1`);
    check('防抖窗口内用站内链接跳走，输入也没丢', [await waitFor(`location.pathname === '/admin'`, 60000), await waitForDb('冒烟测试终稿')], [true, true]);
    // 后台页面可能先于那次"卸载保存"渲染出来，重新加载后再看列表
    await send('Page.navigate', { url: `${BASE}/admin` });
    check('后台 /admin 渲染出简历列表，且不再有导入 / 导出 JSON 或发布状态', await waitFor(`document.body.textContent.includes('冒烟测试') && !document.body.textContent.includes('导入 JSON') && !document.body.textContent.includes('导出 JSON') && !document.body.textContent.includes('有未发布的修改') && !document.body.textContent.includes('已发布')`, 60000), true);

    // 后台档案区：搜索 / 排序；卡片动作收敛 + 复制为新简历 + 卡片菜单删除
    // 整页导航到 /admin 后之前注入在编辑器页的 window.__set 没了，这里重新挂一个（受控输入用原生 setter + input 事件）
    await ev(`window.__set = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }; 1`);
    // SSR 先出 DOM，React 水合完成前注入的事件会丢、受控输入被重置：等 React 把内部键挂到工具栏节点上再交互
    const hydrated = (sel) => `(() => { const el = document.querySelector('${sel}'); return !!el && Object.keys(el).some((k) => k.startsWith('__reactProps$') || k.startsWith('__reactFiber$')); })()`;
    check('后台列表已完成水合（工具栏可交互）', await waitFor(hydrated('[data-admin-toolbar]'), 20000), true);
    const aSearch = `document.querySelector('[data-admin-toolbar] input[type="search"]')`;
    const cards = `document.querySelectorAll('[data-resume-id]').length`;
    check('后台工具栏：搜索框 + 排序，状态筛选已删除', await ev(`(() => { const t = document.querySelector('[data-admin-toolbar]'); return !!t && !!t.querySelector('input[type="search"]') && t.querySelectorAll('[data-filter]').length === 0 && !!t.querySelector('select'); })()`), true);
    check('后台侧栏是页面导航：「我的简历」当前页高亮，侧栏不再有新建按钮', await ev(`(() => { const a = document.querySelector('aside nav[aria-label="页面导航"] a[href="/admin"]'); return !!a && a.textContent.includes('我的简历') && a.getAttribute('aria-current') === 'page' && !document.querySelector('aside button'); })()`), true);
    check('新建简历移到工具行最右端：44px 圆形 + 按钮，无可见文字，aria-label 为新建简历', await ev(`(() => { const t = document.querySelector('[data-admin-toolbar]'); const b = t?.lastElementChild; if (!b || b.tagName !== 'BUTTON') return false; const r = b.getBoundingClientRect(); return b.getAttribute('aria-label') === '新建简历' && b.dataset.tooltip === '新建简历' && b.hasAttribute('data-new-resume') && b.textContent.trim() === '' && !!b.querySelector('svg') && Math.abs(r.width - r.height) < 0.5 && Math.round(r.width) >= 44 && parseFloat(getComputedStyle(b).borderRadius) > 20; })()`), true);
    check('后台列表初始一张卡（冒烟简历）', await ev(cards), 1);
    await ev(`window.__set(${aSearch}, 'smoke-'); 1`);
    check('后台搜索：按 slug 过滤到 1 张卡', await waitFor(`${cards} === 1 && !!document.querySelector('[data-resume-id="${resume.id}"]')`), true);
    await ev(`window.__set(${aSearch}, 'no-such-smoke-xyz'); 1`);
    check('后台搜索无结果：显示空状态与清除按钮', await waitFor(`!!document.querySelector('[data-filter-empty]') && ${cards} === 0`), true);
    await ev(`document.querySelector('[data-filter-empty] button').click(); 1`);
    check('清除搜索后恢复 1 张卡', await waitFor(`!document.querySelector('[data-filter-empty]') && ${cards} === 1 && document.querySelector('[data-admin-toolbar] input[type="search"]')?.value === ''`), true);
    check('后台排序：默认最近更新在前的是冒烟简历', await ev(`document.querySelector('[data-resume-id]')?.dataset.resumeId`), resume.id);
    const setSort = (v) => ev(`(() => { const el = document.querySelector('[data-admin-toolbar] select'); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, '${v}'); el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await setSort('created');
    check('后台排序：可切换为按最近创建', await waitFor(`document.querySelector('[data-admin-toolbar] select')?.value === 'created'`), true);
    await setSort('updated');
    check('后台排序：切回最近更新', await waitFor(`document.querySelector('[data-resume-id]')?.dataset.resumeId === '${resume.id}'`), true);
    check('卡片动作：主按钮「继续编辑」+「更多」菜单按钮', await ev(`(() => { const c = document.querySelector('[data-resume-id="${resume.id}"]'); const p = c.querySelector('a[class*="cardPrimary"]'); const m = c.querySelector('button[aria-haspopup="menu"]'); return !!p && p.textContent.includes('继续编辑') && p.getAttribute('href') === '/edit/${resume.id}' && !!m; })()`), true);
    await ev(`document.querySelector('[data-resume-id="${resume.id}"] button[aria-haspopup="menu"]').click(); 1`);
    check('卡片「更多」菜单：展示页 / 复制 / 删除；不再有打印或导出 JSON', await waitFor(`(() => { const m = document.querySelector('[data-resume-id="${resume.id}"] [role="menu"]'); return !!m && m.textContent.includes('打开展示页') && m.textContent.includes('复制为新简历') && m.textContent.includes('删除简历') && !m.textContent.includes('打印') && !m.textContent.includes('导出') && !m.querySelector('a[href*="/api/resumes/"]'); })()`), true);
    // 重命名：菜单入口 → 对话框（预填 / 空值校验 / 未修改禁用）→ PATCH 落库 → 卡片标题与更新时间刷新
    check('卡片「更多」菜单：有重命名入口', await ev(`[...document.querySelectorAll('[data-resume-id="${resume.id}"] [role="menuitem"]')].some((el) => el.textContent.includes('重命名'))`), true);
    const titleBefore = (await call(`/api/resumes/${resume.id}`)).json?.resume?.title;
    await ev(`[...document.querySelectorAll('[data-resume-id="${resume.id}"] [role="menuitem"]')].find((el) => el.textContent.includes('重命名')).click(); 1`);
    check('重命名对话框：预填当前标题并聚焦，未修改时禁用保存', await waitFor(`(() => { const d = document.querySelector('[data-rename-dialog]'); if (!d) return false; const input = d.querySelector('input'); return !!input && input.value === ${JSON.stringify(titleBefore)} && document.activeElement === input && d.querySelector('button[type="submit"]').disabled; })()`), true);
    await ev(`window.__set(document.querySelector('[data-rename-dialog] input'), ''); 1`);
    check('重命名对话框：空标题给出提示并禁用保存', await waitFor(`(() => { const d = document.querySelector('[data-rename-dialog]'); return !!d && d.textContent.includes('标题不能为空') && d.querySelector('button[type="submit"]').disabled; })()`), true);
    await ev(`window.__set(document.querySelector('[data-rename-dialog] input'), '冒烟重命名'); 1`);
    await waitFor(`!document.querySelector('[data-rename-dialog] button[type="submit"]')?.disabled`);
    await ev(`document.querySelector('[data-rename-dialog] button[type="submit"]').click(); 1`);
    check('重命名：对话框关闭、卡片标题更新且接口读回新标题', [await waitFor(`!document.querySelector('[data-rename-dialog]') && document.querySelector('[data-resume-id="${resume.id}"] h3')?.textContent === '冒烟重命名'`, 15000), (await call(`/api/resumes/${resume.id}`)).json?.resume?.title], [true, '冒烟重命名']);
    // 重命名时卡片菜单已收起；重新打开「更多」菜单，继续「复制为新简历」流程
    await ev(`document.querySelector('[data-resume-id="${resume.id}"] button[aria-haspopup="menu"]').click(); 1`);
    await waitFor(`!!document.querySelector('[data-resume-id="${resume.id}"] [role="menu"]')`);
    await ev(`[...document.querySelectorAll('[data-resume-id="${resume.id}"] [role="menuitem"]')].find((el) => el.textContent.includes('复制为新简历')).click(); 1`);
    check('复制对话框：默认标题带「副本」、slug 为 -copy、默认勾选复制外观', await waitFor(`(() => { const d = document.querySelector('[data-duplicate-dialog]'); if (!d) return false; const inputs = d.querySelectorAll('input'); return d.textContent.includes('复制为新简历') && inputs[0].value.includes('副本') && inputs[1].value === '${resume.slug}-copy' && inputs[2].checked === true; })()`), true);
    await ev(`window.__set(document.querySelectorAll('[data-duplicate-dialog] input')[1], '${resume.slug}'); 1`);
    check('复制对话框：slug 冲突实时提示且禁用提交', await waitFor(`(() => { const d = document.querySelector('[data-duplicate-dialog]'); return d.textContent.includes('该 slug 已被占用') && d.querySelector('button[type="submit"]').disabled; })()`), true);
    await ev(`window.__set(document.querySelectorAll('[data-duplicate-dialog] input')[1], '${resume.slug}-copy'); 1`);
    await waitFor(`!document.querySelector('[data-duplicate-dialog] button[type="submit"]')?.disabled`);
    await ev(`document.querySelector('[data-duplicate-dialog] button[type="submit"]').click(); 1`);
    check('复制并编辑：跳到新简历的编辑器', await waitFor(`location.pathname.startsWith('/edit/') && location.pathname !== '/edit/${resume.id}'`, 30000), true);
    const dupId = await ev(`location.pathname.split('/').pop()`);
    const dupData = (await call(`/api/resumes/${dupId}`)).json;
    check('复制结果：沿用主题与版式，复制当前保存的内容', [dupData?.resume?.layout, dupData?.resume?.theme, dupData?.resume?.content?.modules?.find((m) => m.type === 'basics')?.items?.name], ['academic', 'editorial', '冒烟测试终稿']);
    check('复制后的编辑器：无发布 UI，状态为已保存', await waitFor(`!document.querySelector('[data-first-publish]') && !document.querySelector('button[aria-label="发布"]') && document.querySelector('[data-status]')?.textContent.includes('已保存')`, 30000), true);
    await send('Page.navigate', { url: `${BASE}/admin` });
    check('后台出现复制出的新简历卡片（无发布状态标记）', await waitFor(`!!document.querySelector('[data-resume-id="${dupId}"]') && !document.querySelector('[data-resume-id="${dupId}"]')?.hasAttribute('data-state')`, 60000), true);
    await waitFor(hydrated('[data-admin-toolbar]'), 20000);
    await ev(`document.querySelector('[data-resume-id="${dupId}"] button[aria-haspopup="menu"]').click(); 1`);
    await waitFor(`!!document.querySelector('[data-resume-id="${dupId}"] [role="menu"]')`);
    await ev(`[...document.querySelectorAll('[data-resume-id="${dupId}"] [role="menuitem"]')].find((el) => el.textContent.includes('删除简历')).click(); 1`);
    check('卡片菜单删除：确认后卡片消失', await waitFor(`!document.querySelector('[data-resume-id="${dupId}"]')`, 10000), true);
    check('删除已落库（接口 404）', (await call(`/api/resumes/${dupId}`)).status, 404);

    // 页面级圆形 + 按钮：新建示例简历并直接进入编辑器（随后清理自己创建的这份）
    await waitFor(hydrated('[data-admin-toolbar]'), 20000);
    await ev(`document.querySelector('[data-admin-toolbar] button[aria-label="新建简历"]').click(); 1`);
    check('工具行圆形 + 新建简历：创建成功并进入新简历编辑器', await waitFor(`location.pathname.startsWith('/edit/') && location.pathname !== '/edit/${resume.id}'`, 30000), true);
    const plusId = await ev(`location.pathname.split('/').pop()`);
    const plusData = (await call(`/api/resumes/${plusId}`)).json;
    check('圆形 + 按钮新建的是默认示例简历（标题「我的简历」）', [plusData?.resume?.title, plusData?.resume?.slug?.startsWith('resume-'), (plusData?.resume?.content?.modules?.length ?? 0) > 0], ['我的简历', true, true]);
    await call(`/api/resumes/${plusId}`, { method: 'DELETE' });

    const denied = await asVisitor(`/r/${resume.slug}`);
    check('未登录访问展示页：307 跳首页 START 入口', [denied.status, denied.location.startsWith('/?start=1')], [307, true]);

    // 展示页与编辑器读取同一份当前保存的内容（不再有草稿 / 发布快照）
    await send('Page.navigate', { url: `${BASE}/r/${resume.slug}` });
    await waitFor(`document.readyState === 'complete' && !!document.querySelector('h1') && document.body.textContent.includes('冒烟测试终稿')`, 60000);
    check('登录后的展示页显示最新保存内容，没有草稿 / 发布两态', await ev(`document.body.textContent.includes('冒烟测试终稿') && !document.body.textContent.includes('草稿预览') && !document.body.textContent.includes('已发布')`), true);

    // 公开页（文档 9.3 / 11.2）：核心信息静态可读、行动优先级、主题切换收进次级菜单、项目轮播手动切换
    check('公开页首屏：姓名 / 职位 / 摘要静态可读（不依赖动画）', await waitFor(`(() => { const h = document.querySelector('h1'); const t = document.querySelector('p[class*="heroTitle"]'); const s = document.querySelector('p[class*="heroSummary"]'); if (!h || !t || !s) return false; const visible = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.5 && r.width > 0 && r.height > 0; }; return visible(h) && visible(t) && visible(s) && h.textContent.trim().length > 0 && t.textContent.trim().length > 0; })()`, 8000), true);
    check('公开页首屏：打字机去掉 aria-live，读屏拿到完整静态职位文本', await ev(`(() => { const p = document.querySelector('p[class*="heroTitle"]'); const sr = p?.querySelector('span[class*="srOnly"]'); return !!p && !p.hasAttribute('aria-live') && !!sr && sr.textContent.trim().length > 0 && !!p.querySelector('[aria-hidden="true"]'); })()`), true);
    check('公开页行动优先级：简历 PDF（主按钮）> 联系我 > 看项目', await ev(`(() => { const as = [...document.querySelectorAll('div[class*="heroActions"] a')]; if (as.length < 3) return false; const t = as.map((a) => a.textContent.trim()); return t[0].includes('简历 PDF') && as[0].className.includes('btnPrimary') && (as[0].getAttribute('href') ?? '').endsWith('/resume.pdf') && t[1].includes('联系我') && t[2].includes('看项目') && !as[1].className.includes('btnPrimary') && !as[2].className.includes('btnPrimary'); })()`), true);
    check('主题切换收进次级「样式」菜单（默认折叠，4 个主题选项）', await ev(`(() => { const d = document.querySelector('details[data-style-menu]'); return !!d && !d.open && d.querySelector('summary')?.textContent.includes('样式') && d.querySelectorAll('button[aria-label^="切换到"]').length === 4; })()`), true);
    await ev(`document.querySelector('details[data-style-menu] summary').click(); 1`);
    check('样式菜单：展开后可选主题（点选项后菜单自动收起）', await waitFor(`(() => { const d = document.querySelector('details[data-style-menu]'); return d?.open; })()`), true);
    await ev(`document.querySelector('details[data-style-menu] button[aria-label="切换到 午夜主题"]').click(); 1`);
    check('样式菜单：选择主题后应用并收起', await waitFor(`(() => { const d = document.querySelector('details[data-style-menu]'); return d && !d.open && document.querySelector('[data-theme]')?.dataset.theme === 'midnight'; })()`), true);
    check('区块默认静态可见（reveal 不再依赖 JS 才显示）', await ev(`(() => { const els = [...document.querySelectorAll('section [class*="reveal"], footer [class*="reveal"]')]; if (els.length === 0) return false; const last = els[els.length - 1]; return getComputedStyle(last).opacity === '1'; })()`), true);
    check('桌面端项目区块：卡片轮播 3 张，移动端列表隐藏', await ev(`(() => { const c = document.querySelector('[class*="carousel"]'); const list = document.querySelector('[data-project-list]'); return !!c && getComputedStyle(c).display !== 'none' && c.querySelectorAll('[data-card]').length === 3 && !!list && getComputedStyle(list).display === 'none'; })()`), true);
    await ev(`document.querySelector('[data-card="0"]').click(); 1`);
    check('项目详情：role=dialog + aria-modal，焦点进入关闭按钮', await waitFor(`(() => { const d = document.querySelector('[role="dialog"]'); return !!d && d.getAttribute('aria-modal') === 'true' && document.activeElement?.getAttribute('aria-label') === '收起详情'; })()`), true);
    await ev(`document.querySelector('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`);
    check('项目详情：Esc 收起后焦点回到原卡片', await waitFor(`!document.querySelector('[role="dialog"]') && document.activeElement?.dataset?.card === '0'`), true);

    // 首页：一屏一页的产品展示（6 屏）；Start 打开管理密钥入口，不再是公开简历索引
    await send('Page.navigate', { url: `${BASE}/` });
    check('首页：6 屏产品展示、无导航栏，文案已同步新模型（校招蓝 / A4 分页 / 无发布两态）', await waitFor(`!!document.querySelector('[data-home-deck]') && document.querySelectorAll('[data-slide]').length === 6 && !document.querySelector('header') && document.body.textContent.includes('把经历') && document.body.textContent.includes('校招蓝') && document.body.textContent.includes('A4 分页预览') && document.body.textContent.includes('不再有草稿与发布两态') && !document.body.textContent.includes('查看简历') && !document.body.textContent.includes('公开简历索引')`, 60000), true);
    check('首页首屏只有 Logo / 描述 / Start + 底部产品展示入口', await waitFor(`(() => { const cover = document.querySelector('[data-slide="0"]'); if (!cover) return false; return cover.querySelectorAll('a, button').length === 2 && !!cover.querySelector('[data-start-button]') && !!cover.querySelector('a[href="#source"]') && cover.textContent.includes('ResuMate'); })()`, 8000), true);
    const home = await asVisitor('/');
    check('访客访问首页：200 + 产品展示，不是登录页', [/\/login/.test(home.location), home.status, home.text.includes('data-home-deck')], [false, 200, true]);
    check('首页打开固定第一页、整页按页吸附', await waitFor(`window.scrollY === 0 && document.querySelector('[data-slide="0"]')?.dataset.active === 'true' && document.documentElement.style.scrollSnapType === 'y mandatory' && getComputedStyle(document.querySelector('[data-slide="0"]')).scrollSnapAlign === 'start' && getComputedStyle(document.querySelector('[data-slide="0"]')).scrollSnapStop === 'always'`, 8000), true);
    await ev(`document.querySelector('[data-slide="0"] a[href="#source"]').click(); 1`);
    check('「产品展示」入口滚到第 2 页并成为当前屏', await waitFor(`Math.abs(window.scrollY - innerHeight) < 2 && document.querySelector('[data-slide="1"]')?.dataset.active === 'true'`, 10000), true);
    await send('Page.reload');
    check('刷新首页后固定回到第一页', await waitFor(`!!document.querySelector('[data-home-deck]') && window.scrollY === 0 && document.querySelector('[data-slide="0"]')?.dataset.active === 'true'`, 60000), true);
    check('首页 START 已完成水合（可点击）', await waitFor(hydrated('[data-slide="0"] [data-start-button]'), 20000), true);
    await ev(`document.querySelector('[data-slide="0"] [data-start-button]').click(); 1`);
    check('首页 START（已有会话）：直接进入管理页', await waitFor(`location.pathname === '/admin'`, 20000), true);

    // Cache Components 下 404 在流式渲染开始后才判定，HTTP 状态可能是 200 也可能是 404，页面文案才是稳定的断言
    const missing = await call(`/r/no-such-resume-${Date.now()}`);
    check('不存在的简历给出 404 页面', [[200, 404].includes(missing.status), /这份简历不存在/.test(missing.text)], [true, true]);

    // 移动端（390px）顶栏：☰ | 当前模块 | 保存状态 | 预览；其余操作收进抽屉底部工具区
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `${BASE}/edit/${resume.id}` });
    check('移动端编辑器加载（顶栏出现当前模块）', await waitFor(`!!document.querySelector('header [data-mobile-current]')`, 60000), true);
    await sleep(1500);
    check('移动端顶栏（390）：只保留 ☰ / 当前模块 / 状态 / 外观 / 预览，其余桌面控件隐藏', await ev(`(() => { const h = document.querySelector('header'); const shown = (sel) => { const el = h.querySelector(sel); if (!el) return false; const r = el.getBoundingClientRect(); return getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0; }; const hidden = (sel) => { const el = h.querySelector(sel); if (!el) return true; const r = el.getBoundingClientRect(); return getComputedStyle(el).display === 'none' || r.width === 0; }; return shown('button[aria-label="模块导航"]') && shown('[data-mobile-current]') && shown('[data-status]') && shown('[data-appearance-trigger]') && shown('a[aria-label="预览"]') && !h.querySelector('button[aria-label="发布"]') && hidden('a[aria-label="返回后台"]') && hidden('input[aria-label="简历标题"]') && hidden('button[aria-label="更多操作"]') && hidden('button[aria-label="A4 预览"]') && hidden('button[aria-label="撤销"]'); })()`), true);
    check('移动端顶栏：中间显示当前模块名，状态为已保存', await ev(`(() => { const h = document.querySelector('header'); return h.querySelector('[data-mobile-current]')?.textContent.trim() === '个人信息' && h.querySelector('[data-status]')?.textContent.includes('已保存'); })()`), true);
    check('移动端顶栏：核心按钮触控高度 ≥ 44px、无横向溢出', await ev(`(() => { const h = document.querySelector('header'); const hs = ['button[aria-label="模块导航"]', '[data-appearance-trigger]', 'a[aria-label="预览"]'].map((s) => Math.round(h.querySelector(s).getBoundingClientRect().height)); return [hs.every((x) => x >= 44), document.documentElement.scrollWidth <= innerWidth]; })()`), [true, true]);
    await ev(`document.querySelector('header [data-appearance-trigger]').click(); 1`);
    check('移动端外观下拉框：回退提供文字排版（四个下拉 + 加粗），面板不出视口', await waitFor(`(() => { const p = document.querySelector('[data-appearance-panel]'); if (!p) return false; const r = p.getBoundingClientRect(); const t = p.querySelector('[data-typography-picker]'); const sel = (k) => t && t.querySelector('select[data-typo-field="' + k + '"]'); return !!t && ['fontSize','lineHeight','moduleGap','pageMargin'].every((k) => !!sel(k)) && !!t.querySelector('[data-typo-body-bold]') && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight + 1; })()`), true);
    await ev(`document.querySelector('[data-appearance-panel] button[aria-label="关闭外观设置"]').click(); 1`);
    check('移动端外观下拉框可关闭', await waitFor(`!document.querySelector('[data-appearance-panel]')`, 5000), true);
    await ev(`document.querySelector('header button[aria-label="模块导航"]').click(); 1`);
    check('移动端抽屉：底部工具区含标题 / 返回后台 / A4 预览 / 下载 PDF / 退出 / 删除，无全局撤销重做与打印 / 导出 JSON', await waitFor(`(() => { const b = document.querySelector('[data-mobile-bar]'); if (!b || !b.getBoundingClientRect().height) return false; return !!b.querySelector('input[aria-label="简历标题"]') && !!b.querySelector('[data-mobile-back]') && !!b.querySelector('[data-mobile-a4]') && !b.querySelector('[data-mobile-undo]') && !b.querySelector('[data-mobile-redo]') && b.textContent.includes('下载 PDF') && b.textContent.includes('删除简历') && b.textContent.includes('退出登录') && !b.textContent.includes('打印') && !b.textContent.includes('导出 JSON'); })()`), true);
    await ev(`document.querySelector('[data-mobile-a4]').click(); 1`);
    check('移动端抽屉：点「A4 预览」关闭抽屉并打开纸面预览浮层', await waitFor(`!document.querySelector('aside[class*="navOpen"]') && !!document.querySelector('[class*="previewOpen"]')`), true);

    // 移动端公开页（390）：项目轮播降级为垂直列表，所有摘要可线性阅读；详情面板可用键盘关闭并还焦点
    await send('Page.navigate', { url: `${BASE}/r/${resume.slug}` });
    check('移动端公开页加载（项目列表出现）', await waitFor(`!!document.querySelector('[data-project-list]')`, 60000), true);
    await sleep(1200);
    check('移动端（390）项目区块：轮播隐藏，垂直列表展示全部 3 个项目且带「查看详情」', await ev(`(() => { const list = document.querySelector('[data-project-list]'); const car = document.querySelector('[class*="carousel"]'); const items = [...list.children]; return getComputedStyle(list).display !== 'none' && getComputedStyle(car).display === 'none' && items.length === 3 && items.every((li) => !!li.querySelector('h3')?.textContent.trim() && !!li.querySelector('button[data-project-open]') && li.querySelector('button[data-project-open]').getBoundingClientRect().height >= 44); })()`), true);
    check('移动端项目列表：项目内容富文本在线性 DOM 中，旧标签行已移除', await ev(`(() => { const list = document.querySelector('[data-project-list]'); const lis = [...list.children]; return lis.length === 3 && lis.every((li) => !!li.querySelector('[class*="projectItemDesc"] .rich-text')) && list.querySelectorAll('[class*="projectItemTags"]').length === 0; })()`), true);
    await ev(`document.querySelector('[data-project-open="1"]').click(); 1`);
    check('移动端列表「查看详情」：打开同一详情面板（aria-modal，焦点在关闭按钮）', await waitFor(`(() => { const d = document.querySelector('[role="dialog"]'); return !!d && d.getAttribute('aria-modal') === 'true' && document.activeElement?.getAttribute('aria-label') === '收起详情'; })()`), true);
    check('移动端详情：关闭按钮 ≥ 44px 且在视口内', await waitFor(`(() => { const b = document.querySelector('[role="dialog"] button[aria-label="收起详情"]'); if (!b) return false; const r = b.getBoundingClientRect(); return b.offsetHeight >= 44 && b.offsetWidth >= 44 && r.top >= 0 && r.right <= innerWidth; })()`), true);
    await ev(`document.querySelector('[role="dialog"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); 1`);
    check('移动端详情：Esc 关闭后焦点回到列表的「查看详情」', await waitFor(`!document.querySelector('[role="dialog"]') && document.activeElement?.dataset?.projectOpen === '1'`), true);
    check('移动端公开页无横向溢出', await ev(`document.documentElement.scrollWidth <= innerWidth`), true);

    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `${BASE}/edit/${resume.id}` });
    await waitFor(`!!document.querySelector('[data-mobile-bar]')`, 60000);
    check('桌面端（1440）不显示移动工具区', await waitFor(`document.querySelector('[data-mobile-bar]')?.getBoundingClientRect().height === 0`, 8000), true);
    check('全程无浏览器控制台错误', errors, []);
    ws.close();
    // 可选：把服务端日志交给脚本检查（SMOKE_SERVER_LOG=路径）。按会话预取触发的"预渲染期不稳定值"
    // 这类错误只在服务端日志里出现，浏览器侧完全看不到
    if (process.env.SMOKE_SERVER_LOG) {
      const { readFileSync } = await import('node:fs');
      const log = readFileSync(process.env.SMOKE_SERVER_LOG, 'utf8');
      check('服务端日志无 Error / unstable value', /unstable value|Error:|⨯/.test(log), false);
    }
  } finally {
    edge.kill();
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* 浏览器句柄未释放时留给系统清理 */ }
  }
}

async function main() {
  console.log(`smoke → ${BASE}`);
  const authRequired = await api();
  const resume = await createSmokeResume();
  try {
    await duplicateGuards(resume);
    await uploads(resume, authRequired);
    await browser(resume);
    await seo(resume);
  } finally {
    await call(`/api/resumes/${resume.id}`, { method: 'DELETE' });
    const left = (await call('/api/resumes')).json?.resumes?.some((r) => r.slug.startsWith('smoke-')) ?? true;
    check('测试数据已清理', left, false);
  }
  if (authRequired) {
    const loggedOut = await call('/api/auth/logout', { method: 'POST' });
    cookie = null;
    check('退出登录后接口回到 401', [(await call('/api/resumes')).status, loggedOut.status], [401, 200]);
  }
  console.log(failed === 0 ? '\nALL PASS' : `\n${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => { console.error('SMOKE CRASHED', e); process.exit(1); });
