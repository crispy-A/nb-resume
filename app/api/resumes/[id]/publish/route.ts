import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { publishResume, MojibakeDetected, ResumeNotFound } from '@/lib/resume/repo';
import { UpdateResumeInputSchema } from '@/lib/resume/schema';

type Ctx = { params: Promise<{ id: string }> };

/**
 * POST /api/resumes/:id/publish  body = { content }
 * 把编辑器当前的内容发布出去：展示页 / 打印页从此读这份快照。
 * 快照由前端带上而不是读库——自动保存有防抖，读库会漏掉最后几个字。
 */
export async function POST(req: NextRequest, ctx: Ctx) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const { id } = await ctx.params;
  const body = await req.json().catch(() => null);
  const parsed = UpdateResumeInputSchema.safeParse(body);
  if (!parsed.success || !parsed.data.content) {
    return NextResponse.json({ error: 'INVALID_INPUT', issues: parsed.success ? [{ path: ['content'], message: '缺少要发布的内容' }] : parsed.error.issues }, { status: 400 });
  }
  try {
    const draft = await publishResume(id, parsed.data.content);
    return NextResponse.json({
      resume: draft.resume,
      publication: { publishedAt: draft.publication.publishedAt?.toISOString() ?? null, hasUnpublishedChanges: false },
      publishedContent: draft.publishedContent,
    });
  } catch (e) {
    if (e instanceof MojibakeDetected) {
      return NextResponse.json(
        { error: 'MOJIBAKE_DETECTED', message: `内容疑似编码损坏（UTF-8 被按 Latin-1 解码），已拒绝发布。位置：${e.path}`, path: e.path, sample: e.sample },
        { status: 422 },
      );
    }
    if (e instanceof ResumeNotFound) {
      return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
    }
    throw e;
  }
}
