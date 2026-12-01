import { NextRequest, NextResponse } from 'next/server';
import { listResumes, createResume } from '@/lib/resume/repo';
import { CreateResumeInputSchema } from '@/lib/resume/schema';
import { buildDefaultContent } from '@/lib/resume/default-content';

/** GET /api/resumes → 列表 */
export async function GET() {
  const rows = await listResumes();
  return NextResponse.json({ resumes: rows });
}

/** POST /api/resumes → 新建（预填默认模板） */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const parsed = CreateResumeInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'INVALID_INPUT', issues: parsed.error.issues }, { status: 400 });
  }
  const created = await createResume({
    title: parsed.data.title,
    slug: parsed.data.slug,
    theme: parsed.data.theme,
    content: buildDefaultContent(),
  });
  return NextResponse.json({ resume: created }, { status: 201 });
}
