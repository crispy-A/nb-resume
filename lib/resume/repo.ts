import { eq } from 'drizzle-orm';
import { io } from 'next/cache';
import { db, resumes } from '@/db';
import { removePdfCache } from './pdf-cache';
import {
  DEFAULT_TYPOGRAPHY,
  ResumeContentSchema,
  ResumeSchema,
  TypographySchema,
  createId,
  type LayoutId,
  type Resume,
  type ResumeContent,
  type ResumeTypography,
  type ThemeId,
} from './schema';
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
  createdAt: Date;
  updatedAt: Date;
}

export async function listResumes(): Promise<ResumeListItem[]> {
  // better-sqlite3 是同步驱动，查询在构建期预渲染时会直接执行并可能被烤进静态壳；
  // io() 让这一段只在真实请求时运行（见 Next 文档 io() / connection()）
  await io();
  // 只取列表用到的列：content 等大字段不读出，简历多、内容大时后台列表更省
  const rows = await db
    .select({
      id: resumes.id,
      title: resumes.title,
      slug: resumes.slug,
      theme: resumes.theme,
      createdAt: resumes.createdAt,
      updatedAt: resumes.updatedAt,
    })
    .from(resumes)
    .all();
  return rows
    .map((r) => ({
      id: r.id,
      title: r.title,
      slug: r.slug,
      theme: r.theme as ThemeId,
      createdAt: r.createdAt,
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

/** 展示页 / PDF 用：当前保存的内容 + 最后更新时间（PDF 新鲜度判断用） */
export async function getResumeStateBySlug(slug: string): Promise<{ resume: Resume; updatedAt: Date } | null> {
  await io();
  const row = await db.select().from(resumes).where(eq(resumes.slug, slug)).get();
  return row ? { resume: toResume(row), updatedAt: row.updatedAt } : null;
}

export async function createResume(input: { title: string; slug?: string; theme?: ThemeId; layout?: LayoutId; typography?: ResumeTypography; content?: ResumeContent }): Promise<Resume> {
  const id = createId('r');
  const slug = input.slug ?? uniqueSlug();
  if (input.slug && (await getResumeBySlug(slug))) throw new SlugTaken(slug);
  const content = ResumeContentSchema.parse(input.content ?? { modules: [] });
  const typography = TypographySchema.parse(input.typography ?? {});
  await db.insert(resumes).values({
    id,
    title: input.title,
    slug,
    theme: input.theme ?? 'editorial',
    layout: input.layout ?? 'classic',
    typography,
    content,
  });
  return (await getResumeById(id))!;
}

export async function updateResume(id: string, patch: Partial<Pick<Resume, 'title' | 'slug' | 'theme' | 'layout' | 'typography' | 'content'>>): Promise<Resume> {
  const row = await db.select().from(resumes).where(eq(resumes.id, id)).get();
  if (!row) throw new ResumeNotFound(id);
  if (patch.slug && patch.slug !== row.slug && (await getResumeBySlug(patch.slug))) throw new SlugTaken(patch.slug);
  // 逐字段校验（标题 / slug / 主题 / 版式 / 排版），内容只在传入时 parse 一次；
  // 全部校验在写库之前完成，非法值不会落库
  const next = {
    title: ResumeSchema.shape.title.parse(patch.title ?? row.title),
    slug: ResumeSchema.shape.slug.parse(patch.slug ?? row.slug),
    theme: ResumeSchema.shape.theme.parse(patch.theme ?? row.theme),
    layout: ResumeSchema.shape.layout.parse(patch.layout ?? row.layout),
    typography: TypographySchema.parse(patch.typography ?? row.typography ?? { ...DEFAULT_TYPOGRAPHY }),
    content: patch.content ? ResumeContentSchema.parse(patch.content) : row.content,
  };
  // 防线：拒绝写入疑似双重编码的内容（见 scripts/README.md 事故记录）
  if (patch.title !== undefined) assertNoMojibake(next.title, 'title');
  if (patch.content) assertNoMojibake(next.content, 'content');
  const updatedAt = new Date();
  await db.update(resumes).set({ ...next, updatedAt }).where(eq(resumes.id, id));
  // slug 改名后清掉旧 slug 的 PDF 缓存（文件 + meta），避免孤儿文件
  if (next.slug !== row.slug) removePdfCache(row.slug);
  // 直接返回已校验过的字段：不再回查一次数据库、也不再整份 ResumeSchema.parse 一遍
  return { id: row.id, ...next };
}

export async function deleteResume(id: string): Promise<void> {
  const row = await db.select({ slug: resumes.slug }).from(resumes).where(eq(resumes.id, id)).get();
  await db.delete(resumes).where(eq(resumes.id, id));
  // 顺手清掉该 slug 的 PDF 缓存（文件 + meta），不留孤儿文件
  if (row) removePdfCache(row.slug);
}

/**
 * 复制为新简历（日常用法是同一份简历的不同岗位版本）
 * - 复制当前保存的完整内容
 * - copyAppearance = false 时用默认外观（editorial + classic + 默认文字排版），否则沿用源简历的主题、版式与文字排版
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
    typography: copyAppearance ? (row.typography ?? undefined) : undefined,
    content: row.content,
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
    typography: row.typography ?? undefined,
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
