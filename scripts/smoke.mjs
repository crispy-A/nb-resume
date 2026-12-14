// 端到端冒烟测试：起一个 headless Chromium/Edge，对一个"正在运行的实例"走一遍
// 鉴权 → 编辑 → 自动保存 → 导出 / 导入 → 公开页。
//
// 用法：
//   SMOKE_BASE=http://localhost:3000 ADMIN_PASSWORD=xxx npm run smoke
//
// 约定（别去掉）：
// - 只新建、修改、删除自己创建的那一份简历（slug 以 smoke- 开头），不动任何已有数据
// - 目标不是本机地址时必须显式 SMOKE_ALLOW_REMOTE=1，避免误打到线上实例
// - 浏览器路径默认是 Windows 的 Edge，其它环境用 SMOKE_BROWSER 指定可执行文件
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = (process.env.SMOKE_BASE ?? 'http://localhost:3000').replace(/\/$/, '');
const PASSWORD = process.env.ADMIN_PASSWORD ?? '';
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
  const authRequired = Boolean(health.json?.auth?.required);

  if (authRequired) {
    check('未登录：接口返回 401', (await call('/api/resumes')).status, 401);
    const admin = await call('/admin');
    check('未登录：后台 /admin 跳转到登录页', [admin.status, admin.headers.get('location')?.startsWith('/login')], [307, true]);
    check('公开页不受影响：站点首页 200、登录页 200', [(await call('/')).status, (await call('/login')).status], [200, 200]);
    if (!PASSWORD) {
      console.error('实例需要登录，但没有提供 ADMIN_PASSWORD。');
      process.exit(2);
    }
    check('错误口令被拒绝', (await call('/api/auth/login', { method: 'POST', body: { password: `${PASSWORD}-wrong` } })).status, 401);
    const login = await call('/api/auth/login', { method: 'POST', body: { password: PASSWORD } });
    const setCookie = login.headers.getSetCookie?.()[0] ?? login.headers.get('set-cookie') ?? '';
    cookie = setCookie.split(';')[0];
    check('正确口令登录成功并下发会话 cookie', [login.status, cookie.startsWith(`${SESSION_COOKIE}=`)], [200, true]);
    check('带会话访问接口 200', (await call('/api/resumes')).status, 200);
    // CSRF：跨站 Origin 的改写请求必须被拒
    const forbidden = await call('/api/resumes', { method: 'POST', body: { title: 'x' }, headers: { origin: 'https://evil.example' } });
    check('跨站 Origin 的写请求被拒绝', forbidden.status, 403);
  } else {
    console.log('（实例未开启登录，跳过鉴权相关检查）');
  }
  return authRequired;
}

async function createSmokeResume() {
  const slug = `smoke-${Date.now().toString(36)}`;
  const created = await call('/api/resumes', { method: 'POST', body: { title: '冒烟测试', slug } });
  check('新建测试简历 201', created.status, 201);
  const resume = created.json.resume;
  // 新建的是未发布的草稿：对外不可见（Cache Components 下 404 的 HTTP 状态可能是 200，文案才稳定）
  const page = await call(`/r/${slug}`);
  check('未发布的简历对外不可见', [[200, 404].includes(page.status), /这份简历不存在/.test(page.text)], [true, true]);
  return resume;
}

async function roundtrip(resume) {
  const file = await call(`/api/resumes/${resume.id}/export`);
  check('导出 JSON：200 + 附件头', [file.status, /attachment/.test(file.headers.get('content-disposition') ?? ''), file.json?.format], [200, true, 'resumate']);
  const imported = await call('/api/resumes/import', { method: 'POST', body: file.text });
  check('导入导出的 JSON：新建一份、slug 被占用时自动改名', [imported.status, imported.json?.slugChanged, imported.json?.resume?.slug !== resume.slug], [201, true, true]);
  const bad = await call('/api/resumes/import', { method: 'POST', body: '{"hello":"world"}' });
  check('导入无关 JSON：400 且给出中文原因', [bad.status, /文件格式不符/.test(bad.json?.message ?? '')], [400, true]);
  return imported.json?.resume;
}

/** 图片上传：PNG 通过、图片可匿名读取；文本 / SVG / 超大文件被拒；上传地址能写进简历并在展示页生效 */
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
  const img = await fetch(BASE + ok.json.url);
  const buf = Buffer.from(await img.arrayBuffer());
  check('上传的图片可不带会话公开读取', [img.status, img.headers.get('content-type'), buf.length === png.length], [200, 'image/png', true]);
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
async function seo(resume, imported) {
  const robots = await fetch(`${BASE}/robots.txt`);
  const robotsText = await robots.text();
  check('robots.txt：放行公开页、禁后台与接口、声明 sitemap', [robots.status, /Disallow: \/admin/.test(robotsText), /Disallow: \/api\//.test(robotsText), robotsText.includes(`${BASE}/sitemap.xml`)], [200, true, true, true]);
  const sitemap = await fetch(`${BASE}/sitemap.xml`);
  const sitemapText = await sitemap.text();
  check('sitemap.xml：含已发布的简历、不含未发布的', [sitemap.status, sitemapText.includes(`${BASE}/r/${resume.slug}`), sitemapText.includes(`${BASE}/r/${imported.slug}`)], [200, true, false]);
  const page = await (await fetch(`${BASE}/r/${resume.slug}`)).text();
  check('展示页：canonical 指向自己', page.includes(`rel="canonical" href="${BASE}/r/${resume.slug}"`), true);
  check('展示页：输出 Person 结构化数据', [page.includes('application/ld+json'), page.includes('"@type":"Person"'), page.includes('冒烟测试')], [true, true, true]);
  check('草稿预览不输出结构化数据', (await (await fetch(`${BASE}/r/${resume.slug}?draft=1`)).text()).includes('application/ld+json'), false);
}

async function browser(resume, authRequired, importedSlug) {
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

    // 编辑器：输入 → 自动保存 → 落库；连续输入一次撤销
    await send('Page.navigate', { url: `${BASE}/edit/${resume.id}` });
    check('编辑器加载出模块', await waitFor(`document.querySelectorAll('section[id^="m-"]').length >= 1`, 60000), true);
    check('版式选择器可用，默认经典单栏', [await ev(`!!document.querySelector('button[aria-label="经典单栏"]')`), await ev(`document.querySelector('[data-sheet]')?.dataset.layout`)], [true, 'classic']);
    await sleep(1500);
    await ev(`window.__set = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };
      window.__sec = (t) => [...document.querySelectorAll('section[id^="m-"]')].find(s => s.querySelector('h2')?.textContent.trim() === t);
      window.__sheetName = () => document.querySelector('[data-sheet] section > div:first-child > div:nth-child(2) > div:first-child')?.textContent;
      window.__status = () => document.querySelector('[data-status]')?.dataset.status; 1`);
    const nameInput = `window.__sec('个人信息').querySelector('input')`;
    const originalName = await ev(`${nameInput}.value`);
    const typed = await ev(`(async () => { const el = ${nameInput}; for (const n of ['冒', '冒烟', '冒烟测', '冒烟测试']) { window.__set(el, n); await new Promise(r => setTimeout(r, 100)); } return el.value; })()`);
    check('编辑器输入生效并同步到预览', [typed, await ev('window.__sheetName()')], ['冒烟测试', '冒烟测试']);
    check('自动保存到达"已保存"', await waitFor(`window.__status() === 'saved'`), true);
    check('保存后库里是输入的值', (await call(`/api/resumes/${resume.id}`)).json?.resume?.content?.modules?.find((m) => m.type === 'basics')?.items?.name, '冒烟测试');
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); 1`);
    check('连续输入一次 Ctrl+Z 全部撤回', await ev(`${nameInput}.value`), originalName);
    check('顶栏有导出入口', await ev(`!!document.querySelector('a[aria-label="导出 JSON"]')`), true);
    check('编辑器有图片上传入口', await ev(`document.querySelectorAll('input[type="file"][accept*="image/png"]').length >= 1`), true);
    check(authRequired ? '开启登录时顶栏有退出按钮' : '免登录时不显示退出按钮', await ev(`!!document.querySelector('button[aria-label="退出登录"]')`), authRequired);

    // 发布：从未发布 → 发布 → 访客可见；再编辑不外泄；撤销回原样后恢复"已发布"
    const pubBtn = `document.querySelector('button[aria-label="发布"]')`;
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
    /** 版式是外观字段，落库后不需要发布就对访客生效 */
    const waitForLayout = async (layout) => {
      const t0 = Date.now();
      while (Date.now() - t0 < 10000) {
        if ((await call(`/api/resumes/${resume.id}`)).json?.resume?.layout === layout) return true;
        await sleep(200);
      }
      return false;
    };
    check('从未发布的简历：发布按钮可用', [await ev(`${pubBtn}?.disabled`), await ev(`${pubBtn}?.textContent.includes('发布')`)], [false, true]);
    await type('冒烟测试');
    check('编辑内容已自动保存落库', await waitForDb('冒烟测试'), true);
    await ev(`${pubBtn}.click(); 1`);
    check('点击发布后按钮变为"已发布"', await waitFor(`${pubBtn}?.disabled && ${pubBtn}?.textContent.includes('已发布')`), true);
    check('发布后编辑器出现 PDF 下载入口', await ev(`!!document.querySelector('a[aria-label="下载 PDF"]')`), true);
    const published = await asVisitor(`/r/${resume.slug}`);
    check('发布后：访客能看到刚发布的内容', [published.status, published.title.includes('冒烟测试')], [200, true]);
    check('展示页引用了上传的图片地址', published.text.includes('/api/uploads/'), true);

    // 版式：与主题一样属于外观，改动即时生效、不经过发布；纸面预览 / 展示页 / 打印页共用同一套
    await ev(`document.querySelector('button[aria-label="双栏经典"]').click(); 1`);
    check('切到双栏后纸面预览按新结构重排', await waitFor(`document.querySelector('[data-sheet]')?.dataset.layout === 'twoColumn' && document.querySelector('[data-sheet]')?.textContent.includes('联系方式')`), true);
    check('版式改动自动落库（不需要发布）', await waitForLayout('twoColumn'), true);
    const withLayout = await asVisitor(`/r/${resume.slug}`);
    check('展示页按版式渲染：双栏 + 侧栏联系方式', [withLayout.text.includes('data-layout="twoColumn"'), withLayout.text.includes('联系方式')], [true, true]);
    check('打印页与 PDF 用同一版式', (await asVisitor(`/r/${resume.slug}/print`)).text.includes('data-layout="twoColumn"'), true);

    // 版式的 CSS 真的挂在纸面上（属性对了不等于样式生效：选择器写错时属性照样在）
    await ev(`document.querySelector('button[aria-label="极简单栏"]').click(); 1`);
    check('极简纸面：头像被隐藏', await waitFor(`(() => { const a = document.querySelector('[data-sheet] [class*="avatar"]'); return !!a && getComputedStyle(a).display === 'none'; })()`), true);
    check('极简纸面版式落库', await waitForLayout('minimal'), true);
    await ev(`document.querySelector('button[aria-label="学术 CV"]').click(); 1`);
    check('学术 CV 纸面：小节标题用衬线字体', await waitFor(`(() => { const t = document.querySelector('[data-sheet] h3[class*="sectionTitle"]'); return !!t && getComputedStyle(t).fontFamily.toLowerCase().includes('serif'); })()`), true);
    check('学术 CV 纸面版式落库', await waitForLayout('academic'), true);

    // PDF：发布时生成（after()），访客下载直链；这里等它就绪再断言内容与体积
    const fetchBinary = async (path) => {
      const r = await fetch(BASE + path, { redirect: 'manual' });
      const buf = Buffer.from(await r.arrayBuffer());
      return { status: r.status, type: r.headers.get('content-type') ?? '', head: buf.subarray(0, 5).toString('latin1'), bytes: buf.length, buf };
    };
    const pdf = await fetchBinary(`/r/${resume.slug}/resume.pdf`);
    check('访客下载 PDF：200、application/pdf、%PDF 头、体积合理', [pdf.status, pdf.type, pdf.head, pdf.bytes > 50_000], [200, 'application/pdf', '%PDF-', true]);
    check('展示页 Hero 的「简历 PDF」指向真 PDF', published.text.includes(`/r/${resume.slug}/resume.pdf`), true);
    check('未发布的简历没有 PDF', (await fetchBinary(`/r/${importedSlug}/resume.pdf`)).status, 404);

    await ev(`window.__set(${nameInput}, '冒烟测试改'); 1`);
    check('发布后再编辑：按钮变为"发布修改"', await waitFor(`!${pubBtn}?.disabled && ${pubBtn}?.textContent.includes('发布修改')`), true);
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })); 1`);
    check('撤销回已发布的内容后：按钮恢复"已发布"', await waitFor(`${pubBtn}?.disabled && ${pubBtn}?.textContent.includes('已发布')`), true);
    await ev(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); 1`);
    check('重做后又是"发布修改"', await waitFor(`!${pubBtn}?.disabled && ${pubBtn}?.textContent.includes('发布修改')`), true);

    // 防抖窗口内（800ms）用站内链接离开编辑器：最后的输入不能丢。
    // 站内 <Link> 导航不触发 beforeunload，只能靠卸载时立刻保存
    await ev(`window.__set(${nameInput}, '冒烟测试终稿'); document.querySelector('header a[href="/admin"]').click(); 1`);
    check('防抖窗口内用站内链接跳走，输入也没丢', [await waitFor(`location.pathname === '/admin'`, 60000), await waitForDb('冒烟测试终稿')], [true, true]);
    // 后台页面可能先于那次"卸载保存"渲染出来，重新加载后再看发布状态
    await send('Page.navigate', { url: `${BASE}/admin` });
    check('后台 /admin 渲染出简历列表和"有未发布的修改"', await waitFor(`document.body.textContent.includes('导入 JSON') && document.body.textContent.includes('冒烟测试') && document.body.textContent.includes('有未发布的修改')`, 60000), true);

    const afterEdit = await asVisitor(`/r/${resume.slug}`);
    check('未发布的修改不会漏给访客', [afterEdit.title.includes('冒烟测试'), afterEdit.title.includes('冒烟测试终稿')], [true, false]);
    if (authRequired) {
      const denied = await asVisitor(`/r/${resume.slug}?draft=1`);
      check('访客打不开草稿预览：307 跳登录页', [denied.status, denied.location.startsWith('/login')], [307, true]);
    }

    // 草稿预览（登录态）与公开页看的是同一份简历的两个版本
    await send('Page.navigate', { url: `${BASE}/r/${resume.slug}?draft=1` });
    check('草稿预览显示未发布的修改，并带提示条', await waitFor(`document.body.textContent.includes('冒烟测试终稿') && document.body.textContent.includes('草稿预览')`, 60000), true);
    await send('Page.navigate', { url: `${BASE}/r/${resume.slug}` });
    await waitFor(`document.readyState === 'complete' && !!document.querySelector('h1') && document.body.textContent.includes('冒烟测试')`, 60000);
    check('公开页只显示已发布的版本', await ev(`!document.body.textContent.includes('冒烟测试终稿') && !document.body.textContent.includes('草稿预览')`), true);

    // 站点首页是公开的：只有一份已发布的简历时直接跳到它，多份则是索引页
    await send('Page.navigate', { url: `${BASE}/` });
    check('首页 / 公开可访问：跳到唯一的简历，或显示索引', await waitFor(`location.pathname.startsWith('/r/') || document.body.textContent.includes('查看简历')`, 60000), true);
    const home = await asVisitor('/');
    check('访客访问首页不是登录页', [/\/login/.test(home.location), home.status === 200 || home.status === 307], [false, true]);

    // Cache Components 下 404 在流式渲染开始后才判定，HTTP 状态可能是 200 也可能是 404，页面文案才是稳定的断言
    const missing = await call(`/r/no-such-resume-${Date.now()}`);
    check('不存在的简历给出 404 页面', [[200, 404].includes(missing.status), /这份简历不存在/.test(missing.text)], [true, true]);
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
  let imported = null;
  try {
    imported = await roundtrip(resume);
    await uploads(resume, authRequired);
    await browser(resume, authRequired, imported?.slug);
    await seo(resume, imported);
  } finally {
    if (imported?.id) await call(`/api/resumes/${imported.id}`, { method: 'DELETE' });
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
