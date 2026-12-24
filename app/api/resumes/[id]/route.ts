import { NextRequest, NextResponse } from 'next/server';
import { getResumeById, updateResume, deleteResume, MojibakeDetected, SlugTaken } from '@/lib/resume/repo';
import { requireAdminApi } from '@/lib/auth/guard';
import { UpdateResumeInputSchema } from '@/lib/resume/schema';

type Ctx = { params: Promise<{ id: string }> };

/** GET /api/resumes/:id（管理接口，需登录；只读展示请走页面 /r/[slug]，同样需要登录） */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  const resume = await getResumeById(id);
  if (!resume) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return NextResponse.json({ resume });
}

/** PATCH /api/resumes/:id → 部分更新（title / slug / theme / layout / typography / content 任意组合） */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const parsed = UpdateResumeInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', issues: parsed.error.issues }, { status: 400 });
  }
  try {
    // 自动保存只关心成功与否：不回传整份简历（原来要再查一次库 + 整份序列化，约 8~9KB）；
    // 需要完整数据时客户端再 GET /api/resumes/:id
    await updateResume(id, parsed.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof MojibakeDetected) {
      return NextResponse.json(
        { error: 'MOJIBAKE_DETECTED', message: `内容疑似编码损坏（UTF-8 被按 Latin-1 解码），已拒绝写入。位置：${e.path}`, path: e.path, sample: e.sample },
        { status: 422 },
      );
    }
    if (e instanceof SlugTaken) {
      return NextResponse.json({ error: 'SLUG_TAKEN', slug: e.slug }, { status: 409 });
    }
    if (e instanceof Error && e.message.includes('not found')) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    throw e;
  }
}

/** DELETE /api/resumes/:id */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  await deleteResume(id);
  return NextResponse.json({ ok: true });
}
