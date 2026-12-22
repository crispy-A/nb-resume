import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { SESSION_COOKIE, createSessionToken } from '@/lib/auth/session';
import { withBase } from '@/lib/base-path';

/**
 * 服务端生成 PDF（下载时按需生成；文件落后于 updatedAt 就重生成）
 * -----------------------------------------------
 * 用无头 Chromium 打开内部纸面模板（/internal/pdf/[slug]），按页面里的 @page A4 / --s 缩放直接出纸。
 * 该模板与编辑器 A4 预览共用 Sheet；打印功能已移除，这个页面没有用户入口，只供 PDF 生成器使用。
 *
 * 环境变量：
 * - PUPPETEER_EXECUTABLE_PATH：浏览器可执行文件。Docker 镜像里是 /usr/bin/chromium；本机不设则自动找 Edge / Chrome
 * - INTERNAL_BASE_URL：服务器访问自己的地址，默认 http://127.0.0.1:${PORT ?? 3000}
 *
 * 输出目录固定为 data/pdf（和数据库同一个数据卷，丢了也能重新生成）。这里不用环境变量拼路径：
 * 动态路径会让 Turbopack 无法静态推断，把整个项目都打进 standalone 产物。
 */

export function pdfDir(): string {
  return join(process.cwd(), 'data', 'pdf');
}

export function pdfPath(slug: string): string {
  return join(pdfDir(), `${slug}.pdf`);
}

function browserPath(): string | null {
  const explicit = process.env.PUPPETEER_EXECUTABLE_PATH ?? process.env.PDF_BROWSER;
  if (explicit) return existsSync(explicit) ? explicit : null;
  // 本机开发不强制装 Chromium：用系统已有的 Edge / Chrome
  return (
    [
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
    ].find((p) => existsSync(p)) ?? null
  );
}

/**
 * 已有的 PDF 是否还对应最近一次"可见变化"（文件比它新即可复用）。
 * basis 取简历的 updatedAt：内容、版式、主题、标题变化都会刷新它，下一次下载就会重新生成 PDF。
 */
export function isPdfFresh(slug: string, basis: Date | null): boolean {
  const file = pdfPath(slug);
  if (!existsSync(file)) return false;
  return basis === null || statSync(file).mtimeMs >= basis.getTime();
}

const inflight = new Map<string, Promise<string>>();

/** 生成（或复用）某份简历的 PDF。同一份简历的并发请求只渲染一次 */
export async function ensurePdf(slug: string, basis: Date | null): Promise<string> {
  if (isPdfFresh(slug, basis)) return pdfPath(slug);
  const running = inflight.get(slug);
  if (running) return running;
  const task = renderPdf(slug).finally(() => inflight.delete(slug));
  inflight.set(slug, task);
  return task;
}

async function renderPdf(slug: string): Promise<string> {
  const executablePath = browserPath();
  if (!executablePath) {
    throw new Error('没有可用的无头浏览器：设置 PUPPETEER_EXECUTABLE_PATH，或本机装 Edge / Chrome（Docker 镜像已内置 chromium）');
  }
  mkdirSync(pdfDir(), { recursive: true });
  const base = process.env.INTERNAL_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
  const file = pdfPath(slug);

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    // 默认启动超时 30s 在 2 核小内存主机上不够：冷启动 Chrome 实测近 20s，放宽到 60s
    timeout: 60_000,
    // 容器里以非 root 用户运行、没有 user namespace，Chromium 的沙箱起不来；
    // --disable-dev-shm-usage：容器的 /dev/shm 默认只有 64MB，大页面会崩
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    // 项目所有简历内容都需要管理会话：服务端生成 PDF 时给自己签发一张短期有效的同款会话 Cookie
    const token = createSessionToken();
    if (!token) throw new Error('管理密钥尚未就绪，无法生成 PDF');
    await page.setCookie({
      name: SESSION_COOKIE,
      value: token,
      url: base,
      httpOnly: true,
      sameSite: 'Strict',
      secure: base.startsWith('https://'),
    });
    // 只允许访问本站：服务器上 fonts.gstatic.com 之类的请求不可达（国内网络），
    // 挂着的请求会把 networkidle0 / document.fonts.ready 拖到超时。
    // 中止外部请求后页面直接用系统字体（容器里是 Noto CJK），PDF 也不再依赖外网。
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      const url = req.url();
      if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) {
        void req.continue();
      } else {
        void req.abort();
      }
    });
    // 内部纸面模板的 @page A4 / 12mm 与 --s: 1.7 都在 @media print 里，page.pdf() 会按打印媒体渲染
    await page.goto(`${base}${withBase(`/internal/pdf/${encodeURIComponent(slug)}`)}`, { waitUntil: 'networkidle0', timeout: 30_000 });
    // 字体就绪后再出纸，避免首屏字体未加载就被截断
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close().catch(() => undefined);
  }
  return file;
}
