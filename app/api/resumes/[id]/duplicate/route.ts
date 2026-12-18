import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { duplicateResume, ResumeNotFound, SlugTaken } from '@/lib/resume/repo';
import { DuplicateResumeInputSchema } from '@/lib/resume/schema';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/resumes/:id/duplicate → 复制为新简历（body: { title, slug?, copyAppearance? }）
 * 只复制草稿内容，不带发布状态（新简历对外不可见）；slug 撞车返回 409 SLUG_TAKEN。
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const parsed = DuplicateResumeInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', issues: parsed.error.issues }, { status: 400 });
  }
  try {
    const resume = await duplicateResume(id, parsed.data);
    return NextResponse.json({ resume }, { status: 201 });
  } catch (e) {
    if (e instanceof SlugTaken) {
      return NextResponse.json({ error: 'SLUG_TAKEN', slug: e.slug }, { status: 409 });
    }
    if (e instanceof ResumeNotFound) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    throw e;
  }
}
