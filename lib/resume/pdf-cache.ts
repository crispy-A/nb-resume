import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, readSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

/**
 * PDF 缓存判定（内容指纹 + 渲染器版本 + 产物校验）
 * -----------------------------------------------
 * 服务端生成的 PDF 实际只由纸面输入决定：content（正文）+ layout（版式）+ typography（文字排版）。
 * 展示页主题 theme、标题 title、slug、updatedAt 都不进 PDF，因此不能用 updatedAt / 文件 mtime 当缓存基准：
 * 那会让「只改标题 / 只换主题」也触发重生成，还受时钟回拨影响。
 *
 * 这里给每份简历的 PDF 配一个 sidecar 元数据 data/pdf/<slug>.meta.json：
 *   { rendererVersion, fingerprint, renderedAt, bytes, slug }
 * 命中条件：meta 存在且 rendererVersion / fingerprint / slug 匹配，PDF 文件大小与 %PDF- 头校验通过。
 *
 * 改 Sheet 结构 / 纸面 CSS / PDF 内部模板 / 字体时把 PDF_RENDERER_VERSION +1，旧缓存统一失效。
 * 若以后 PDF 开始依赖其它字段（例如 theme），要同步加进 pdfFingerprint 的输入。
 */

/** 改 Sheet 结构 / 纸面 CSS / PDF 内部模板 / 字体时 +1，旧缓存统一失效（v6：文字排版改为下拉档位；页边距按简历的 pageMargin SSR 注入 @page，模块间距走 --module-gap） */
export const PDF_RENDERER_VERSION = 6;

export interface PdfFingerprintInput {
  layout?: string | null;
  typography?: unknown;
  content: unknown;
}

export interface PdfMeta {
  rendererVersion: number;
  fingerprint: string;
  renderedAt: string;
  bytes: number;
  slug: string;
}

/** 递归按键名排序的稳定序列化：同一个对象不同键序 / 字段 undefined 都得到同一串 */
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      const v = source[key];
      if (v !== undefined) out[key] = sortValue(v);
    }
    return out;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

/** 内容指纹：只含影响纸面输出的字段，128 位足够区分内容变更 */
export function pdfFingerprint(input: PdfFingerprintInput): string {
  const payload = canonicalJson({
    layout: input.layout ?? 'classic',
    typography: input.typography ?? null,
    content: input.content,
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 32);
}

export function parsePdfMeta(raw: string | null): PdfMeta | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const m = parsed as Record<string, unknown>;
  if (
    typeof m.fingerprint !== 'string' ||
    typeof m.rendererVersion !== 'number' ||
    typeof m.renderedAt !== 'string' ||
    typeof m.bytes !== 'number' ||
    typeof m.slug !== 'string'
  ) {
    return null;
  }
  return {
    rendererVersion: m.rendererVersion,
    fingerprint: m.fingerprint,
    renderedAt: m.renderedAt,
    bytes: m.bytes,
    slug: m.slug,
  };
}

/** 纯函数判定：meta 是否对应当前内容指纹与渲染器版本（文件是否存在 / 完整由文件系统侧再查） */
export function isPdfCacheValid(
  meta: PdfMeta | null,
  expected: { fingerprint: string; rendererVersion?: number },
): boolean {
  if (!meta) return false;
  const version = expected.rendererVersion ?? PDF_RENDERER_VERSION;
  return (
    meta.rendererVersion === version &&
    meta.fingerprint === expected.fingerprint &&
    Number.isFinite(meta.bytes) &&
    meta.bytes > 0
  );
}

/* ------------------------------ 文件系统侧 ------------------------------ */

export function pdfDir(): string {
  // 固定相对 process.cwd() 的静态路径：不要用环境变量拼路径，否则 Turbopack 会把整个项目打进 standalone
  return join(process.cwd(), 'data', 'pdf');
}

export function pdfPath(slug: string, dir: string = pdfDir()): string {
  return join(dir, `${slug}.pdf`);
}

export function pdfMetaPath(slug: string, dir: string = pdfDir()): string {
  return join(dir, `${slug}.meta.json`);
}

/** 产物完整性：大小与 meta 一致且以 %PDF- 开头（防止崩溃留下的半截文件被当成有效缓存） */
function isPdfFileIntact(file: string, expectedBytes: number): boolean {
  try {
    const info = statSync(file);
    if (!info.isFile() || info.size !== expectedBytes) return false;
    const fd = openSync(file, 'r');
    try {
      const head = Buffer.alloc(5);
      return readSync(fd, head, 0, 5, 0) === 5 && head.toString('latin1') === '%PDF-';
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}

export function isPdfCacheHit(slug: string, fingerprint: string, dir: string = pdfDir()): boolean {
  let raw: string;
  try {
    raw = readFileSync(pdfMetaPath(slug, dir), 'utf8');
  } catch {
    return false;
  }
  const meta = parsePdfMeta(raw);
  if (!isPdfCacheValid(meta, { fingerprint }) || meta!.slug !== slug) return false;
  return isPdfFileIntact(pdfPath(slug, dir), meta!.bytes);
}

/** 删除某份简历的 PDF 缓存（文件 + meta）；不存在时静默忽略 */
export function removePdfCache(slug: string, dir: string = pdfDir()): void {
  for (const file of [pdfPath(slug, dir), pdfMetaPath(slug, dir)]) {
    try {
      unlinkSync(file);
    } catch {
      /* 文件不存在或被占用都不应影响删除简历 / 改 slug 的主流程 */
    }
  }
}
