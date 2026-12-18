import { eq } from 'drizzle-orm';
import { io } from 'next/cache';
import { db, resumes } from '@/db';
import { ResumeContentSchema, ResumeSchema, createId, type LayoutId, type Resume, type ResumeContent, type ThemeId } from './schema';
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

export interface Publication {
  /** 最近一次发布的时间；null = 从未发布，展示页与打印页对外返回 404 */
  publishedAt: Date | null;
  /** 草稿相对已发布快照是否有改动（从未发布时恒为 true） */
  hasUnpublishedChanges: boolean;
}

export interface ResumeListItem {
  id: string;
  title: string;
  slug: string;
  theme: ThemeId;
  createdAt: Date;
  updatedAt: Date;
  publication: Publication;
}

function publicationOf(row: typeof resumes.$inferSelect): Publication {
  return {
    publishedAt: row.publishedAt,
    // content 与 published_content 入库前都过了同一个 zod schema，键序一致，可直接比字符串
    hasUnpublishedChanges: row.publishedContent === null || JSON.stringify(row.content) !== JSON.stringify(row.publishedContent),
  };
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
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      publication: publicationOf(r),
    }))
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/** 后台 / 编辑器用的草稿视图：草稿内容 + 发布状态 */
export interface ResumeDraft {
  resume: Resume;
  publication: Publication;
  /** 已发布的内容快照（null = 从未发布） */
  publishedContent: ResumeContent | null;
}

export async function getResumeDraft(id: string): Promise<ResumeDraft | null> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!row) return null;
  const resume = toResume(row);
  return {
    resume,
    publication: publicationOf(row),
    publishedContent: row.publishedContent ? ResumeContentSchema.parse(row.publishedContent) : null,
  };
}

/**
 * 发布：把传入的快照同时写成草稿和已发布内容。
 * 快照由调用方（编辑器）带上，而不是读库——自动保存有防抖，读库会漏掉最后一次输入。
 */
export async function publishResume(id: string, content: ResumeContent): Promise<ResumeDraft> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!row) throw new ResumeNotFound(id);
  const parsed = ResumeContentSchema.parse(content);
  assertNoMojibake(parsed, 'content');
  await db.update(resumes).set({ content: parsed, publishedContent: parsed, publishedAt: new Date(), updatedAt: new Date() }).where(eq(resumes.id, id));
  return (await getResumeDraft(id))!;
}

/** 对外可见的版本：已发布的内容快照。从未发布（或 slug 不存在）返回 null */
export async function getPublishedBySlug(slug: string): Promise<Resume | null> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.slug, slug)).get();
  return row?.publishedContent ? publishedView(row) : null;
}

/** 已发布版本 + 发布时间（PDF 新鲜度判断要用发布时间） */
export async function getPublishedState(slug: string): Promise<{ resume: Resume; publishedAt: Date | null; updatedAt: Date } | null> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.slug, slug)).get();
  return row?.publishedContent ? { resume: publishedView(row), publishedAt: row.publishedAt, updatedAt: row.updatedAt } : null;
}

/** 首页索引用：所有已发布的简历，按最近更新倒序 */
export async function listPublished(): Promise<Resume[]> {
  await io();
  const rows = await db.select().from(resumes).all();
  return rows
    .filter((r) => r.publishedContent !== null)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .map(publishedView);
}

/** 标题、主题与版式读当前值（即时生效），内容读已发布快照 */
function publishedView(row: typeof resumes.$inferSelect): Resume {
  return ResumeSchema.parse({
    id: row.id,
    title: row.title,
    slug: row.slug,
    theme: row.theme,
    layout: row.layout,
    content: row.publishedContent,
  });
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

export async function createResume(input: { title: string; slug?: string; theme?: ThemeId; layout?: LayoutId; content?: ResumeContent }): Promise<Resume> {
  const id = createId('r');
  const slug = input.slug ?? uniqueSlug();
  if (input.slug && (await getResumeBySlug(slug))) throw new SlugTaken(slug);
  const content = ResumeContentSchema.parse(input.content ?? { modules: [] });
  await db.insert(resumes).values({
    id,
    title: input.title,
    slug,
    theme: input.theme ?? 'editorial',
    layout: input.layout ?? 'classic',
    content,
  });
  return (await getResumeById(id))!;
}

export async function updateResume(id: string, patch: Partial<Pick<Resume, 'title' | 'slug' | 'theme' | 'layout' | 'content'>>): Promise<Resume> {
  const row = await db.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!row) throw new ResumeNotFound(id);
  if (patch.slug && patch.slug !== row.slug && (await getResumeBySlug(patch.slug))) throw new SlugTaken(patch.slug);
  const next = {
    title: patch.title ?? row.title,
    slug: patch.slug ?? row.slug,
    theme: patch.theme ?? (row.theme as ThemeId),
    layout: patch.layout ?? (row.layout as LayoutId),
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

/**
 * 复制为新简历（日常用法是同一份简历的不同岗位版本）
 * - 复制的是草稿内容（包括还没发布的修改）
 * - 默认不复制发布状态：新简历是从未发布的新版本，访客看不到
 * - copyAppearance = false 时用默认外观（editorial + classic），否则沿用源简历的主题与版式
 * - 没给 slug 时自动取 `${slug}-copy` / `-copy-2`…；给了但被占用抛 SlugTaken
 */
export async function duplicateResume(
  sourceId: string,
  input: { title: string; slug?: string; copyAppearance?: boolean },
): Promise<Resume> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.id, sourceId)).get();
  if (!row) throw new ResumeNotFound(sourceId);
  const slug = input.slug ?? (await nextCopySlug(row.slug));
  const copyAppearance = input.copyAppearance !== false;
  return createResume({
    title: input.title,
    slug,
    theme: copyAppearance ? (row.theme as ThemeId) : 'editorial',
    layout: copyAppearance ? (row.layout as LayoutId) : 'classic',
    content: row.content, // 草稿内容；published_content 不复制 → 新简历未发布
  });
}

/** 复制用的默认 slug：`${base}-copy`，撞名时依次 `-copy-2`、`-copy-3`…，总长不超过 60 */
async function nextCopySlug(base: string): Promise<string> {
  const suffix = '-copy';
  let candidate = `${base.slice(0, 60 - suffix.length)}${suffix}`;
  let i = 2;
  while (await getResumeBySlug(candidate)) {
    const tail = `-${i}`;
    candidate = `${base.slice(0, 60 - suffix.length - tail.length)}${suffix}${tail}`;
    i += 1;
  }
  return candidate;
}

function toResume(row: typeof resumes.$inferSelect): Resume {
  return ResumeSchema.parse({
    id: row.id,
    title: row.title,
    slug: row.slug,
    theme: row.theme,
    layout: row.layout,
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
