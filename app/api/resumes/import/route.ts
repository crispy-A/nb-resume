import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { createResume, getResumeBySlug } from '@/lib/resume/repo';
import { parseImported } from '@/lib/resume/portable';

/** 一份简历的 JSON 远小于这个数；超了基本可以断定选错了文件 */
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * POST /api/resumes/import  body = 导出文件或裸 Resume JSON
 * → 新建一份简历并返回；slug 已被占用时自动换一个（slugChanged=true），绝不覆盖已有简历。
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const text = await req.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
    return NextResponse.json({ error: 'FILE_TOO_LARGE', message: '文件过大，请确认选择的是简历导出的 JSON' }, { status: 413 });
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: 'INVALID_IMPORT', message: '这不是合法的 JSON 文件' }, { status: 400 });
  }

  let resume;
  try {
    resume = parseImported(json);
  } catch (e) {
    return NextResponse.json({ error: 'INVALID_IMPORT', message: e instanceof Error ? e.message : '文件格式不符' }, { status: 400 });
  }

  const slugTaken = Boolean(await getResumeBySlug(resume.slug));
  const created = await createResume({
    title: resume.title,
    slug: slugTaken ? undefined : resume.slug,
    theme: resume.theme,
    content: resume.content,
  });
  return NextResponse.json({ resume: created, slugChanged: slugTaken }, { status: 201 });
}
