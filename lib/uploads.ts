import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 图片上传（头像 / 项目封面 / 作品图）
 * ----------------------------------
 * 文件落在数据目录的 uploads/ 下（和数据库同一个数据卷，备份 data/ 时一起带走），
 * 通过 /api/uploads/<名字> 读取（需要管理会话）。只按文件头识别 PNG / JPEG / WebP / GIF：
 * - 不信任扩展名和请求里的 Content-Type
 * - 明确不接受 SVG（可以内嵌脚本，作为 <img> 之外被打开时是 XSS 面）
 * 对外文件名是 16 位十六进制 + 扩展名，不含用户输入，天然没有路径穿越。
 */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export type ImageExt = 'png' | 'jpg' | 'webp' | 'gif';

export const MIME_BY_EXT: Record<ImageExt, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

export function uploadsDir(): string {
  // 固定 data/uploads（和数据库同一个数据卷）；不用环境变量拼路径，见 lib/resume/pdf.ts 的说明
  return join(process.cwd(), 'data', 'uploads');
}

export function uploadFilePath(name: string): string {
  return join(uploadsDir(), name);
}

export function ensureUploadsDir(): void {
  const dir = uploadsDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

/** 按文件头判断图片类型；不是支持的图片就返回 null */
export function sniffImageType(buf: Uint8Array): ImageExt | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (buf.length >= 8 && buf[0] === 0x89 && ascii(1, 4) === 'PNG' && buf[4] === 0x0d && buf[5] === 0x0a) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (buf.length >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return 'gif';
  return null;
}

export function uploadName(ext: ImageExt): string {
  return `${randomBytes(8).toString('hex')}.${ext}`;
}

const NAME_RE = /^[0-9a-f]{16}\.(png|jpg|webp|gif)$/;

/** 只接受本模块生成的文件名格式；任何带斜杠、点段的名字都不匹配 */
export function isValidUploadName(name: string): boolean {
  return NAME_RE.test(name);
}

export function extOfUploadName(name: string): ImageExt {
  return name.slice(name.lastIndexOf('.') + 1) as ImageExt;
}
