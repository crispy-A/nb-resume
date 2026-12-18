/**
 * 后台简历列表的纯函数工具（客户端筛选 / 排序 / 复制对话框用，可单测）
 */

export type LibraryCardState = 'published' | 'changed' | 'draft';
export type LibraryStateFilter = 'all' | LibraryCardState;
export type LibrarySort = 'updated' | 'created' | 'title';

export const LIBRARY_STATE_LABEL: Record<LibraryCardState, string> = {
  published: '已发布',
  changed: '有未发布的修改',
  draft: '未发布',
};

export interface LibrarySortable {
  id: string;
  title: string;
  slug: string;
  /** ISO 字符串（服务端序列化后传给客户端） */
  updatedAt: string;
  createdAt?: string;
  publication: { publishedAt: string | null; hasUnpublishedChanges: boolean };
}

/** 后台卡片用的完整数据：时间标签在服务端按 TZ 格式化好，客户端只负责显示与排序 */
export interface LibraryCard extends LibrarySortable {
  state: LibraryCardState;
  createdAt: string;
  updatedLabel: string;
  updatedFull: string;
  publishedTitle: string | null;
}

export function cardStateOf(publication: { publishedAt: string | null; hasUnpublishedChanges: boolean }): LibraryCardState {
  return publication.publishedAt ? (publication.hasUnpublishedChanges ? 'changed' : 'published') : 'draft';
}

export function countByState(items: { publication: LibrarySortable['publication'] }[]): Record<LibraryCardState, number> {
  const counts: Record<LibraryCardState, number> = { published: 0, changed: 0, draft: 0 };
  for (const it of items) counts[cardStateOf(it.publication)] += 1;
  return counts;
}

/** 搜索：按空白拆词，每个词都要在标题或 slug 里出现（不区分大小写） */
export function matchesLibraryQuery(item: { title: string; slug: string }, query: string): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = `${item.title.toLowerCase()} ${item.slug.toLowerCase()}`;
  return terms.every((t) => haystack.includes(t));
}

function timeOf(v: string | undefined): number {
  if (!v) return 0;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function sortLibrary<T extends LibrarySortable>(items: T[], sort: LibrarySort): T[] {
  const list = [...items];
  if (sort === 'title') {
    list.sort((a, b) => a.title.localeCompare(b.title, 'zh-CN') || timeOf(b.updatedAt) - timeOf(a.updatedAt));
  } else if (sort === 'created') {
    list.sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt) || timeOf(b.updatedAt) - timeOf(a.updatedAt));
  } else {
    list.sort((a, b) => timeOf(b.updatedAt) - timeOf(a.updatedAt) || timeOf(b.createdAt) - timeOf(a.createdAt));
  }
  return list;
}

export function filterAndSortLibrary<T extends LibrarySortable>(
  items: T[],
  opts: { query: string; state: LibraryStateFilter; sort: LibrarySort },
): T[] {
  const filtered = items.filter((it) => (opts.state === 'all' || cardStateOf(it.publication) === opts.state) && matchesLibraryQuery(it, opts.query));
  return sortLibrary(filtered, opts.sort);
}

/* ---------- 复制为新简历：标题 / slug 建议与校验 ---------- */

const SLUG_MAX = 60;
const TITLE_MAX = 60;
const COPY_TITLE_SUFFIX = ' · 副本';
const COPY_SLUG_SUFFIX = '-copy';

/** 新标题默认值：`原题 · 副本`；超长时截断原题，保住后缀 */
export function suggestCopyTitle(title: string): string {
  const trimmed = title.trim() || '未命名简历';
  if (trimmed.length + COPY_TITLE_SUFFIX.length <= TITLE_MAX) return `${trimmed}${COPY_TITLE_SUFFIX}`;
  return `${trimmed.slice(0, TITLE_MAX - COPY_TITLE_SUFFIX.length)}${COPY_TITLE_SUFFIX}`;
}

/** 自动避让的复制 slug：`${slug}-copy`，撞名依次 `-copy-2`、`-copy-3`…（总长 ≤ 60） */
export function uniqueCopySlug(slug: string, existing: Iterable<string>): string {
  const taken = new Set(existing);
  const base = slug.slice(0, SLUG_MAX - COPY_SLUG_SUFFIX.length);
  let candidate = `${base}${COPY_SLUG_SUFFIX}`;
  let i = 2;
  while (taken.has(candidate)) {
    const tail = `-${i}`;
    candidate = `${slug.slice(0, SLUG_MAX - COPY_SLUG_SUFFIX.length - tail.length)}${COPY_SLUG_SUFFIX}${tail}`;
    i += 1;
  }
  return candidate;
}

/** 校验复制对话框里手填的 slug；通过返回 null，否则返回中文原因 */
export function validateCopySlug(slug: string, existing: Iterable<string>): string | null {
  const v = slug.trim();
  if (!v) return 'slug 不能为空';
  if (v.length > SLUG_MAX) return `slug 最多 ${SLUG_MAX} 个字符`;
  if (!/^[a-z0-9-]+$/.test(v)) return 'slug 只能包含小写字母、数字和连字符';
  if (new Set(existing).has(v)) return '该 slug 已被占用，换一个';
  return null;
}
