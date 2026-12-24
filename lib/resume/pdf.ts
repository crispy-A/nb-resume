import { closeSync, existsSync, mkdirSync, openSync, readSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import type { Browser } from 'puppeteer-core';
import { SESSION_COOKIE, createSessionToken } from '@/lib/auth/session';
import { withBase } from '@/lib/base-path';
import {
  PDF_RENDERER_VERSION,
  isPdfCacheHit,
  pdfDir,
  pdfFingerprint,
  pdfMetaPath,
  pdfPath,
  type PdfMeta,
} from '@/lib/resume/pdf-cache';
import type { Resume } from '@/lib/resume/schema';

export { pdfDir, pdfPath } from '@/lib/resume/pdf-cache';

/**
 * 服务端生成 PDF（下载时按需生成，按内容指纹复用缓存）
 * -----------------------------------------------
 * 用无头 Chromium 打开内部纸面模板（/internal/pdf/[slug]），按页面里的 @page A4 / --s 缩放直接出纸。
 * 该模板与编辑器 A4 预览共用 Sheet；打印功能已移除，这个页面没有用户入口，只供 PDF 生成器使用。
 *
 * 环境变量：
 * - PUPPETEER_EXECUTABLE_PATH：浏览器可执行文件。Docker 镜像里是 /usr/bin/chromium；本机不设则自动找 Edge / Chrome
 * - INTERNAL_BASE_URL：服务器访问自己的地址，默认 http://127.0.0.1:${PORT ?? 3000}
 * - PDF_BROWSER_IDLE_MS：常驻无头浏览器空闲多久后关闭（默认 60000ms）
 *
 * 输出目录固定为 data/pdf（和数据库同一个数据卷，丢了也能重新生成）。
 */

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

/** 同时渲染上限：2 核小机器上并发生成多个 PDF（多个 Chrome 标签/进程）会互相拖慢，排队更稳 */
const MAX_CONCURRENT_RENDERS = 1;
/** 常驻无头浏览器空闲关闭时间；进程退出 / 系统停止由 puppeteer 的信号处理与 systemd cgroup 兜底 */
const BROWSER_IDLE_MS = Math.max(5_000, Number(process.env.PDF_BROWSER_IDLE_MS ?? '') || 60_000);

interface InflightRender {
  fingerprint: string;
  promise: Promise<string>;
}

/** 同一份简历的并发请求去重（按 slug + 指纹）：进程内 Map，不持久化 */
const inflight = new Map<string, InflightRender>();

/* ------------------------------ 常驻无头浏览器 ------------------------------ */

let sharedBrowser: Browser | null = null;
let browserLaunch: Promise<Browser> | null = null;
let browserIdleTimer: ReturnType<typeof setTimeout> | null = null;

function clearBrowserIdleTimer(): void {
  if (browserIdleTimer) {
    clearTimeout(browserIdleTimer);
    browserIdleTimer = null;
  }
}

async function closeSharedBrowser(): Promise<void> {
  clearBrowserIdleTimer();
  const browser = sharedBrowser;
  sharedBrowser = null;
  browserLaunch = null;
  if (!browser) return;
  // 小主机上 Chrome 优雅关闭实测可能拖到 20~30s；最多等 2s，之后强杀主进程释放内存
  // （主进程退出后 pipe 断开，zygote / renderer / crashpad 子进程随之退出）
  const proc = browser.process();
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      browser.close().catch(() => undefined),
      new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          try {
            proc?.kill('SIGKILL');
          } catch {
            /* 已退出 */
          }
          resolve();
        }, 2_000);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    if (proc && proc.exitCode === null) {
      try {
        proc.kill('SIGKILL');
      } catch {
        /* 已退出 */
      }
    }
  }
}

/** 空闲一段时间后关闭 Chrome，不长期占用内存；下次生成时再懒启动 */
function scheduleBrowserIdleClose(): void {
  clearBrowserIdleTimer();
  browserIdleTimer = setTimeout(() => {
    browserIdleTimer = null;
    void closeSharedBrowser();
  }, BROWSER_IDLE_MS);
  browserIdleTimer.unref?.();
}

async function launchSharedBrowser(): Promise<Browser> {
  const executablePath = browserPath();
  if (!executablePath) {
    throw new Error('没有可用的无头浏览器：设置 PUPPETEER_EXECUTABLE_PATH，或本机装 Edge / Chrome（Docker 镜像已内置 chromium）');
  }
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    // 默认启动超时 30s 在 2 核小内存主机上不够：冷启动 Chrome 实测近 20s，放宽到 60s
    timeout: 60_000,
    // 容器里以非 root 用户运行、没有 user namespace，Chromium 的沙箱起不来；
    // --disable-dev-shm-usage：容器的 /dev/shm 默认只有 64MB，大页面会崩
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  browser.on('disconnected', () => {
    if (sharedBrowser === browser) {
      sharedBrowser = null;
      browserLaunch = null;
    }
  });
  sharedBrowser = browser;
  return browser;
}

async function getSharedBrowser(): Promise<Browser> {
  clearBrowserIdleTimer();
  if (sharedBrowser?.connected) return sharedBrowser;
  if (!browserLaunch) {
    browserLaunch = launchSharedBrowser().catch((e: unknown) => {
      browserLaunch = null;
      throw e;
    });
  }
  return browserLaunch;
}

/* ------------------------------ 渲染并发闸门 ------------------------------ */

let activeRenders = 0;
const renderWaiters: Array<() => void> = [];

async function withRenderSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeRenders >= MAX_CONCURRENT_RENDERS) {
    // 槽位由 release 直接转交（count 不变），被唤醒后不再自增
    await new Promise<void>((resolve) => renderWaiters.push(resolve));
  } else {
    activeRenders++;
  }
  try {
    return await fn();
  } finally {
    const next = renderWaiters.shift();
    if (next) next();
    else activeRenders--;
  }
}

/* ------------------------------ 缓存复用与生成 ------------------------------ */

/**
 * 生成（或复用）某份简历的 PDF。
 * 是否命中缓存由内容指纹决定（content + layout + typography），不看文件 mtime：
 * 改标题 / 换展示页主题不会作废缓存；模板 / 字体升级时改 PDF_RENDERER_VERSION 统一失效。
 * 同一份简历的并发请求只渲染一次；渲染进行中内容又变了，会等旧一轮结束后按新指纹再生成。
 */
export async function ensurePdf(resume: Resume): Promise<string> {
  const slug = resume.slug;
  const fingerprint = pdfFingerprint({ layout: resume.layout, typography: resume.typography, content: resume.content });
  for (;;) {
    if (isPdfCacheHit(slug, fingerprint)) return pdfPath(slug);
    const running = inflight.get(slug);
    if (running && running.fingerprint === fingerprint) return running.promise;
    if (running) {
      // 这一轮渲染的是旧内容：等它结束（成败都继续），再按新指纹判断 / 重生成
      try {
        await running.promise;
      } catch {
        /* 旧一轮失败不阻塞重试 */
      }
      continue;
    }
    const entry: InflightRender = { fingerprint, promise: Promise.resolve('') };
    const task = withRenderSlot(() => renderPdf(slug, fingerprint)).finally(() => {
      if (inflight.get(slug) === entry) inflight.delete(slug);
      if (inflight.size === 0) scheduleBrowserIdleClose();
    });
    entry.promise = task;
    inflight.set(slug, entry);
    return task;
  }
}

function safeUnlink(file: string): void {
  try {
    unlinkSync(file);
  } catch {
    /* ignore */
  }
}

function readHeader(file: string): string {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(5);
    return readSync(fd, buf, 0, 5, 0) === 5 ? buf.toString('latin1') : '';
  } finally {
    closeSync(fd);
  }
}

async function renderPdf(slug: string, fingerprint: string): Promise<string> {
  const dir = pdfDir();
  mkdirSync(dir, { recursive: true });
  const base = process.env.INTERNAL_BASE_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;
  const file = pdfPath(slug, dir);
  const stamp = `${process.pid}.${Date.now()}`;
  const tmpPdf = join(dir, `.${slug}.${stamp}.pdf.tmp`);
  const tmpMeta = join(dir, `.${slug}.${stamp}.meta.tmp`);
  const renderedAt = new Date().toISOString();

  // 项目所有简历内容都需要管理会话：服务端生成 PDF 时给自己签发一张短期有效的同款会话 Cookie
  const token = createSessionToken();
  if (!token) throw new Error('管理密钥尚未就绪，无法生成 PDF');

  try {
    const browser = await getSharedBrowser();
    const page = await browser.newPage();
    try {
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
      // 另外跳过外部客户端 JS chunk：纸面模板只需要 SSR 出来的 HTML + 内联流式脚本，不需要水合；
      // 实测屏蔽后 page 文本与产出 PDF 字节完全一致，但省掉 10 个请求（含 4 个大 chunk）。
      await page.setRequestInterception(true);
      page.on('request', (req) => {
        const url = req.url();
        if (!(url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:'))) {
          void req.abort();
          return;
        }
        if (req.resourceType() === 'script' && url.startsWith(base)) {
          void req.abort();
          return;
        }
        void req.continue();
      });
      // 内部纸面模板的 @page A4 / 12mm 与 --s: 1.7 都在 @media print 里，page.pdf() 会按打印媒体渲染
      await page.goto(`${base}${withBase(`/internal/pdf/${encodeURIComponent(slug)}`)}`, { waitUntil: 'networkidle0', timeout: 60_000 });
      // 字体就绪后再出纸，避免首屏字体未加载就被截断
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.pdf({ path: tmpPdf, preferCSSPageSize: true, printBackground: true });
    } finally {
      await page.close().catch(() => undefined);
    }

    // 产物校验（%PDF- 头 + 合理体积）→ 原子替换正式文件 → 原子写 meta。
    // meta.fingerprint 用的是本轮渲染开始时的快照：渲染期间若用户又保存了内容，
    // 下一次请求的指纹就不匹配，会自动重新生成（修掉旧内容 PDF 被当成新鲜缓存的竞态）。
    const size = statSync(tmpPdf).size;
    const head = readHeader(tmpPdf);
    if (size < 1024 || head !== '%PDF-') {
      throw new Error(`生成的 PDF 无效（size=${size}, head=${JSON.stringify(head)}）`);
    }
    renameSync(tmpPdf, file);
    const meta: PdfMeta = { rendererVersion: PDF_RENDERER_VERSION, fingerprint, renderedAt, bytes: size, slug };
    writeFileSync(tmpMeta, `${JSON.stringify(meta)}\n`, 'utf8');
    renameSync(tmpMeta, pdfMetaPath(slug, dir));
    return file;
  } catch (e) {
    safeUnlink(tmpPdf);
    safeUnlink(tmpMeta);
    throw e;
  }
}
