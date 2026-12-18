import { readFile, stat } from 'node:fs/promises';
import { ensurePdf } from '@/lib/resume/pdf';
import { getPublishedState } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * GET /r/[slug]/resume.pdf → 已发布简历的 PDF（访客可直接下载）
 * 发布时会先生成；这里兜底：文件缺失或比发布版本旧（比如换了机器、镜像升级）就地生成一次。
 */
export async function GET(_req: Request, ctx: Ctx) {
  const { slug } = await ctx.params;
  const published = await getPublishedState(slug);
  if (!published) return new Response('Not Found', { status: 404 });

  let file: string;
  try {
    // 版式 / 主题改了也会改 updatedAt：取两者更晚的作为"该重新生成"的基准
    const basis = published.publishedAt && published.publishedAt > published.updatedAt ? published.publishedAt : published.updatedAt;
    file = await ensurePdf(slug, basis);
  } catch (e) {
    console.error('[pdf] 生成失败', e);
    return Response.json({ error: 'PDF_FAILED', message: 'PDF 生成失败，请稍后重试或改用打印页' }, { status: 503 });
  }

  const [body, info] = await Promise.all([readFile(file), stat(file)]);
  const basics = toBlocks(published.resume.content).find((b) => b.kind === 'basics');
  const name = basics?.kind === 'basics' && basics.name ? basics.name : published.resume.title;
  return new Response(new Uint8Array(body), {
    headers: {
      'content-type': 'application/pdf',
      // 中文文件名走 filename*，filename 留 ASCII 兜底
      'content-disposition': `attachment; filename="${published.resume.slug}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}.pdf`,
      'cache-control': 'public, max-age=0, must-revalidate',
      etag: `"${Math.floor(info.mtimeMs)}-${info.size}"`,
    },
  });
}

/**
 * HEAD /r/[slug]/resume.pdf → 只回报状态，不传内容（编辑器发布成功面板用它轮询 PDF 是否就绪）
 * 与 GET 走同一套「缺失 / 过期就地重生成」逻辑：HEAD 等生成完才返回，不会谎报就绪
 */
export async function HEAD(_req: Request, ctx: Ctx) {
  const { slug } = await ctx.params;
  const published = await getPublishedState(slug);
  if (!published) return new Response(null, { status: 404 });
  try {
    const basis = published.publishedAt && published.publishedAt > published.updatedAt ? published.publishedAt : published.updatedAt;
    await ensurePdf(slug, basis);
  } catch (e) {
    console.error('[pdf] 生成失败', e);
    return new Response(null, { status: 503 });
  }
  return new Response(null, { status: 200, headers: { 'content-type': 'application/pdf', 'cache-control': 'no-store' } });
}

/** 仅用于让 Next 知道这条路由要用 Node 运行时（fs / puppeteer） */
