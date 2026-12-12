import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { createResume, getResumeBySlug, publishResume, SlugTaken } from '@/lib/resume/repo';
import { parseImported } from '@/lib/resume/portable';

/** 一份简历的 JSON 远小于这个数；超了基本可以断定选错了文件 */
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * POST /api/resumes/import  body = 导出文件或裸 Resume JSON
 * → 新建一份简历并返回；slug 已被占用时自动换一个（slugChanged=true），绝不覆盖已有简历。
 * 导出文件里带发布快照时，导入后保持"已发布"，换实例不用再点一次发布。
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

  let imported;
  try {
    imported = parseImported(json);
  } catch (e) {
    return NextResponse.json({ error: 'INVALID_IMPORT', message: e instanceof Error ? e.message : '文件格式不符' }, { status: 400 });
  }
  const resume = imported.resume;

  const slugTaken = Boolean(await getResumeBySlug(resume.slug));
  let created;
  try {
    created = await createResume({
      title: resume.title,
      slug: slugTaken ? undefined : resume.slug,
      theme: resume.theme,
      content: resume.content,
    });
  } catch (e) {
    // 导入时恰好有人抢注了同名 slug：不报错，换一个 slug 重建
    if (e instanceof SlugTaken) {
      created = await createResume({ title: resume.title, theme: resume.theme, content: resume.content });
    } else {
      throw e;
    }
  }
  if (imported.published?.content) {
    created = (await publishResume(created.id, imported.published.content)).resume;
  }
  return NextResponse.json({ resume: created, slugChanged: slugTaken }, { status: 201 });
}
