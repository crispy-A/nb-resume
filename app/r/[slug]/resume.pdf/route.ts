import { readFile, stat } from 'node:fs/promises';
import { requireAdminApi } from '@/lib/auth/guard';
import { ensurePdf } from '@/lib/resume/pdf';
import { getResumeStateBySlug } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * GET /r/[slug]/resume.pdf → 当前已保存简历的 PDF（需要管理会话）
 * 缓存按内容指纹判断（content + layout + typography，见 lib/resume/pdf-cache.ts）：
 * 缺失或指纹变了就地生成；改标题 / 换展示页主题不会触发重生成。
 */
export async function GET(_req: Request, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { slug } = await ctx.params;
  const state = await getResumeStateBySlug(slug);
  if (!state) return new Response('Not Found', { status: 404 });

  let file: string;
  try {
    file = await ensurePdf(state.resume);
  } catch (e) {
    console.error('[pdf] 生成失败', e);
    return Response.json({ error: 'PDF_FAILED', message: 'PDF 生成失败，请稍后重试' }, { status: 503 });
  }

  const [body, info] = await Promise.all([readFile(file), stat(file)]);
  const basics = toBlocks(state.resume.content).find((b) => b.kind === 'basics');
  const name = basics?.kind === 'basics' && basics.name ? basics.name : state.resume.title;
  return new Response(new Uint8Array(body), {
    headers: {
      'content-type': 'application/pdf',
      // 中文文件名走 filename*，filename 留 ASCII 兜底
      'content-disposition': `attachment; filename="${state.resume.slug}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}.pdf`,
      'cache-control': 'private, max-age=0, must-revalidate',
      etag: `"${Math.floor(info.mtimeMs)}-${info.size}"`,
    },
  });
}

/**
 * HEAD /r/[slug]/resume.pdf → 只回报状态（需要管理会话），与 GET 走同一套「缺失 / 过期就地重生成」逻辑。
 */
export async function HEAD(_req: Request, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { slug } = await ctx.params;
  const state = await getResumeStateBySlug(slug);
  if (!state) return new Response(null, { status: 404 });
  try {
    await ensurePdf(state.resume);
  } catch (e) {
    console.error('[pdf] 生成失败', e);
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 200, headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store' } });
}
