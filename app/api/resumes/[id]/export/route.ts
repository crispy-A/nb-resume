import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { getResumeById } from '@/lib/resume/repo';
import { exportFile } from '@/lib/resume/portable';

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/resumes/:id/export → 下载 JSON（备份 / 迁移到另一个实例） */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  const resume = await getResumeById(id);
  if (!resume) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return new Response(JSON.stringify(exportFile(resume), null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${resume.slug}.resumate.json"`,
      'cache-control': 'no-store',
    },
  });
}
