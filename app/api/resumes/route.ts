import { NextRequest, NextResponse } from 'next/server';
import { listResumes, createResume, SlugTaken } from '@/lib/resume/repo';
import { requireAdminApi } from '@/lib/auth/guard';
import { CreateResumeInputSchema } from '@/lib/resume/schema';
import { buildBlankContent, buildDefaultContent } from '@/lib/resume/default-content';

/** GET /api/resumes → 列表（后台接口，需登录） */
export async function GET() {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const rows = await listResumes();
  return NextResponse.json({ resumes: rows });
}

/** POST /api/resumes → 新建。template = sample（预填示例，默认）或 blank（模块齐全、内容留空） */
export async function POST(req: NextRequest) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  const parsed = CreateResumeInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', issues: parsed.error.issues }, { status: 400 });
  }
  let created: Awaited<ReturnType<typeof createResume>>;
  try {
    created = await createResume({
      title: parsed.data.title,
      slug: parsed.data.slug,
      theme: parsed.data.theme,
      typography: parsed.data.typography,
      content: parsed.data.template === 'blank' ? buildBlankContent() : buildDefaultContent(),
    });
  } catch (e) {
    if (e instanceof SlugTaken) {
      return NextResponse.json({ error: 'SLUG_TAKEN', slug: e.slug }, { status: 409 });
    }
    throw e;
  }
  return NextResponse.json({ resume: created }, { status: 201 });
}
