import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { getResumeDraft } from '@/lib/resume/repo';
import { exportFile } from '@/lib/resume/portable';

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/resumes/:id/export → 下载 JSON（备份 / 迁移到另一个实例） */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  const draft = await getResumeDraft(id);
  if (!draft) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  const file = exportFile(draft.resume, { publishedAt: draft.publication.publishedAt?.toISOString() ?? null, content: draft.publishedContent });
  return new Response(JSON.stringify(file, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${draft.resume.slug}.resumate.json"`,
      'cache-control': 'no-store',
    },
  });
}
