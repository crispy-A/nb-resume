import { requireAdminApi } from '@/lib/auth/guard';
import { getSchoolLogoImage } from '@/lib/resume/school-logo-library';

type Ctx = { params: Promise<{ id: string }> };

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * GET /api/school-logos/<id>/image → 从数据库 school_logos 表读出的校徽图片（需要管理会话）。
 * 预设校徽内容不变，允许浏览器私有长期缓存；PDF 渲染时会带会话 Cookie 同源读取。
 */
export async function GET(_req: Request, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!ID_RE.test(id)) return new Response('Not Found', { status: 404 });
  const row = await getSchoolLogoImage(id);
  if (!row) return new Response('Not Found', { status: 404 });
  return new Response(new Uint8Array(row.image), {
    headers: {
      'content-type': row.mime,
      'cache-control': 'private, max-age=31536000, immutable',
      etag: `"school-logo-${id}-${row.image.length}"`,
    },
  });
}
