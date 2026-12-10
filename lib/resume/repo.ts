import { eq } from 'drizzle-orm';
import { io } from 'next/cache';
import { db, resumes } from '@/db';
import { ResumeContentSchema, ResumeSchema, createId, type Resume, type ResumeContent, type ThemeId } from './schema';
export class ResumeNotFound extends Error {
  constructor(public readonly slug: string) {
    super(`Resume "${slug}" not found`);
  }
}

/** 新建 / 改 slug 时撞上已有 slug（表上有唯一索引，这里提前给出可读的错误而不是 500） */
export class SlugTaken extends Error {
  constructor(public readonly slug: string) {
    super(`Slug "${slug}" is already taken`);
  }
}

/**
 * 检测典型的 UTF-8 → Latin-1 双重编码（mojibake）。
 * 特征：一个 Latin-1 补充区字符紧跟一个或多个 C1 控制字符（U+0080–U+009F），
 * 或 Ã/Â 后接任意字符。正常中文 / 英文文本不会出现这种组合。
 */
const MOJIBAKE_PATTERN = /[\u00c0-\u00ff][\u0080-\u00bf]|[\u00c3\u00c2][\u0080-\u00bf\u0020-\u007f]/;

export class MojibakeDetected extends Error {
  constructor(public readonly path: string, public readonly sample: string) {
    super(`Suspected mojibake at "${path}": ${JSON.stringify(sample).slice(0, 60)}`);
  }
}

function assertNoMojibake(value: unknown, path = '$'): void {
  if (typeof value === 'string') {
    if (MOJIBAKE_PATTERN.test(value)) throw new MojibakeDetected(path, value);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoMojibake(v, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) assertNoMojibake(v, `${path}.${k}`);
  }
}

export interface ResumeListItem {
  id: string;
  title: string;
  slug: string;
  theme: ThemeId;
  updatedAt: Date;
}

export async function listResumes(): Promise<ResumeListItem[]> {
  // better-sqlite3 是同步驱动，查询在构建期预渲染时会直接执行并可能被烤进静态壳；
  // io() 让这一段只在真实请求时运行（见 Next 文档 io() / connection()）
  await io();
  const rows = await db.select().from(resumes).all();
  return rows
    .map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      theme: r.theme as ThemeId,
      updatedAt: r.updatedAt,
    }))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

export async function getResumeById(id: string): Promise<Resume | null> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.id, id)).get();
  return row ? toResume(row) : null;
}

export async function getResumeBySlug(slug: string): Promise<Resume | null> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.slug, slug)).get();
  return row ? toResume(row) : null;
}

export async function createResume(input: { title: string; slug?: string; theme?: ThemeId; content?: ResumeContent }): Promise<Resume> {
  const id = createId('r');
  const slug = input.slug ?? uniqueSlug();
  if (input.slug && (await getResumeBySlug(slug))) throw new SlugTaken(slug);
  const content = ResumeContentSchema.parse(input.content ?? { modules: [] });
  await db.insert(resumes).values({
    id,
    title: input.title,
    slug,
    theme: input.theme ?? 'editorial',
    content,
  });
  return (await getResumeById(id))!;
}

export async function updateResume(id: string, patch: Partial<Pick<Resume, 'title' | 'slug' | 'theme' | 'content'>>): Promise<Resume> {
  const row = await db.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!row) throw new ResumeNotFound(id);
  if (patch.slug && patch.slug !== row.slug && (await getResumeBySlug(patch.slug))) throw new SlugTaken(patch.slug);
  const next = {
    title: patch.title ?? row.title,
    slug: patch.slug ?? row.slug,
    theme: patch.theme ?? (row.theme as ThemeId),
    content: patch.content ? ResumeContentSchema.parse(patch.content) : row.content,
  };
  // 防线：拒绝写入疑似双重编码的内容（见 scripts/README.md 事故记录）
  if (patch.title !== undefined) assertNoMojibake(next.title, 'title');
  if (patch.content) assertNoMojibake(next.content, 'content');
  await db.update(resumes).set({ ...next, updatedAt: new Date() }).where(eq(resumes.id, id));
  return (await getResumeById(id))!;
}

export async function deleteResume(id: string): Promise<void> {
  await db.delete(resumes).where(eq(resumes.id, id));
}

function toResume(row: typeof resumes.$inferSelect): Resume {
  return ResumeSchema.parse({
    id: row.id,
    title: row.title,
    slug: row.slug,
    theme: row.theme,
    content: row.content,
  });
}

function uniqueSlug(): string {
  for (let i = 0; i < 5; i++) {
    const candidate = `resume-${Math.random().toString(36).slice(2, 7)}`;
    const exists = db.select({ id: resumes.id }).from(resumes).where(eq(resumes.slug, candidate)).get();
    if (!exists) return candidate;
  }
  return `resume-${Date.now()}`;
}
