import { readFile, stat } from 'node:fs/promises';
import { MIME_BY_EXT, extOfUploadName, isValidUploadName, uploadFilePath } from '@/lib/uploads';


type Ctx = { params: Promise<{ name: string }> };

/**
 * GET /api/uploads/<名字> → 公开读取上传的图片（头像 / 封面 / 作品图）。
 * 文件名格式固定（16 位十六进制 + 扩展名），不合格式直接 404，不存在路径穿越面。
 */
export async function GET(_req: Request, ctx: Ctx) {
  const { name } = await ctx.params;
  if (!isValidUploadName(name)) return new Response('Not Found', { status: 404 });
  const file = uploadFilePath(name);
  let body: Buffer;
  let info: Awaited<ReturnType<typeof stat>>;
  try {
    [body, info] = await Promise.all([readFile(file), stat(file)]);
  } catch {
    return new Response('Not Found', { status: 404 });
  }
  return new Response(new Uint8Array(body), {
    headers: {
      'content-type': MIME_BY_EXT[extOfUploadName(name)],
      // 文件名带随机串，内容不会变，可以长期缓存
      'cache-control': 'public, max-age=31536000, immutable',
      etag: `"${Math.floor(info.mtimeMs)}-${info.size}"`,
    },
  });
}
