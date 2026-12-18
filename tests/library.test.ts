import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardStateOf, countByState, filterAndSortLibrary, matchesLibraryQuery,
  suggestCopyTitle, uniqueCopySlug, validateCopySlug, type LibraryCard,
} from '../lib/resume/library';

function card(id: string, patch: Partial<LibraryCard> = {}): LibraryCard {
  return {
    id,
    title: `简历 ${id}`,
    slug: `slug-${id}`,
    state: 'draft',
    updatedAt: '2026-12-01T00:00:00.000Z',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedLabel: '12月1日',
    updatedFull: '2026年12月1日',
    publishedTitle: null,
    publication: { publishedAt: null, hasUnpublishedChanges: true },
    ...patch,
  };
}

test('cardStateOf：未发布 / 已发布 / 有未发布修改', () => {
  assert.equal(cardStateOf({ publishedAt: null, hasUnpublishedChanges: true }), 'draft');
  assert.equal(cardStateOf({ publishedAt: '2026-12-01T00:00:00.000Z', hasUnpublishedChanges: false }), 'published');
  assert.equal(cardStateOf({ publishedAt: '2026-12-01T00:00:00.000Z', hasUnpublishedChanges: true }), 'changed');
});

test('搜索：标题与 slug 不区分大小写；多个词之间是 AND；空查询不过滤', () => {
  const a = { title: '张三 · 前端岗', slug: 'zhangsan-fe' };
  const b = { title: '张三 · 产品岗', slug: 'zhangsan-pm' };
  assert.equal(matchesLibraryQuery(a, ''), true);
  assert.equal(matchesLibraryQuery(a, '   '), true);
  assert.equal(matchesLibraryQuery(a, '前端'), true);
  assert.equal(matchesLibraryQuery(a, 'FE'), true);
  assert.equal(matchesLibraryQuery(a, '张三 fe'), true);
  assert.equal(matchesLibraryQuery(a, '张三 pm'), false);
  assert.equal(matchesLibraryQuery(b, '产品'), true);
  assert.equal(matchesLibraryQuery(b, '不存在的词'), false);
});

test('筛选按状态 + 搜索组合；排序：最近更新 / 最近创建 / 标题', () => {
  const items: LibraryCard[] = [
    card('a', { title: 'B 简历', updatedAt: '2026-12-03T00:00:00.000Z', createdAt: '2026-12-01T00:00:00.000Z', publication: { publishedAt: '2026-12-02T00:00:00.000Z', hasUnpublishedChanges: false } }),
    card('b', { title: 'A 简历', updatedAt: '2026-12-02T00:00:00.000Z', createdAt: '2026-11-05T00:00:00.000Z', publication: { publishedAt: '2026-12-02T00:00:00.000Z', hasUnpublishedChanges: true } }),
    card('c', { title: 'C 简历', updatedAt: '2026-12-01T00:00:00.000Z', createdAt: '2026-12-09T00:00:00.000Z', slug: 'special-c' }),
  ];
  assert.deepEqual(countByState(items), { published: 1, changed: 1, draft: 1 });

  const ids = (list: LibraryCard[]) => list.map((i) => i.id);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: '', state: 'all', sort: 'updated' })), ['a', 'b', 'c']);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: '', state: 'all', sort: 'created' })), ['c', 'a', 'b']);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: '', state: 'all', sort: 'title' })), ['b', 'a', 'c']);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: '', state: 'published', sort: 'updated' })), ['a']);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: '', state: 'changed', sort: 'updated' })), ['b']);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: 'special', state: 'all', sort: 'updated' })), ['c']);
  assert.deepEqual(ids(filterAndSortLibrary(items, { query: 'special', state: 'published', sort: 'updated' })), []);
});

test('复制标题建议：追加「· 副本」，超长时截断原题保住后缀', () => {
  assert.equal(suggestCopyTitle('张三 · 前端岗'), '张三 · 前端岗 · 副本');
  assert.equal(suggestCopyTitle('   '), '未命名简历 · 副本');
  const long = '很长'.repeat(40);
  const suggested = suggestCopyTitle(long);
  assert.equal(suggested.length, 60);
  assert.ok(suggested.endsWith(' · 副本'));
});

test('复制 slug 建议：默认 -copy，撞名依次 -2 / -3，总长不超过 60', () => {
  assert.equal(uniqueCopySlug('zhangsan-fe', []), 'zhangsan-fe-copy');
  assert.equal(uniqueCopySlug('zhangsan-fe', ['zhangsan-fe-copy']), 'zhangsan-fe-copy-2');
  assert.equal(uniqueCopySlug('zhangsan-fe', ['zhangsan-fe-copy', 'zhangsan-fe-copy-2']), 'zhangsan-fe-copy-3');
  assert.equal(uniqueCopySlug('zhangsan-fe', ['other']), 'zhangsan-fe-copy');
  const long = 'a'.repeat(60);
  const s = uniqueCopySlug(long, []);
  assert.ok(s.length <= 60);
  assert.ok(s.endsWith('-copy'));
  const s2 = uniqueCopySlug(long, [s]);
  assert.ok(s2.length <= 60);
  assert.ok(s2.endsWith('-copy-2'));
  assert.match(s2, /^[a-z0-9-]+$/);
});

test('slug 校验：空 / 超长 / 非法字符 / 已被占用各有中文提示，合法返回 null', () => {
  assert.equal(validateCopySlug('zhangsan-product', ['zhangsan-fe']), null);
  assert.equal(validateCopySlug('  zhangsan-product  ', []), null);
  assert.equal(validateCopySlug('', []), 'slug 不能为空');
  assert.equal(validateCopySlug('a'.repeat(61), []), 'slug 最多 60 个字符');
  assert.equal(validateCopySlug('ZhangSan', []), 'slug 只能包含小写字母、数字和连字符');
  assert.equal(validateCopySlug('zhangsan_fe', []), 'slug 只能包含小写字母、数字和连字符');
  assert.equal(validateCopySlug('zhangsan-fe', ['zhangsan-fe']), '该 slug 已被占用，换一个');
});
