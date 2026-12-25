import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorReducer, initEditor, type EditorAction, type EditorState } from '../lib/resume/editor';
import { buildDefaultContent } from '../lib/resume/default-content';
import type { Resume } from '../lib/resume/schema';

const resume = { id: 'r1', title: '简历', slug: 'r', theme: 'editorial', content: buildDefaultContent() } as Resume;
const basicsId = resume.content.modules.find((m) => m.type === 'basics')!.id;
const experienceId = resume.content.modules.find((m) => m.type === 'experience')!.id;
const setName = (name: string): EditorAction => ({ type: 'UPDATE_ITEMS_FN', id: basicsId, updater: (prev) => ({ ...(prev as object), name }) });
const nameOf = (s: EditorState) => (s.content.modules.find((m) => m.id === basicsId)!.items as { name: string }).name;
const visibleOf = (s: EditorState, id: string) => s.content.modules.find((m) => m.id === id)!.visible;

test('内容编辑立即更新并标脏，保存后清除脏标记（全局撤销历史已移除）', () => {
  let s = initEditor(resume);
  assert.equal(nameOf(s), '陈可欣');
  for (const name of ['测', '测试', '测试人员']) s = editorReducer(s, setName(name));
  assert.equal(nameOf(s), '测试人员');
  assert.equal(s.dirty, true);
  assert.equal('past' in s, false);
  s = editorReducer(s, { type: 'MARK_SAVED' });
  assert.equal(s.dirty, false);
});

test('显隐、重命名、增删条目、删除模块都立即生效并标脏', () => {
  let s = initEditor(resume);
  s = editorReducer(s, { type: 'TOGGLE_VISIBLE', id: basicsId });
  s = editorReducer(s, { type: 'RENAME_MODULE', id: basicsId, title: '新名字' });
  assert.equal(visibleOf(s, basicsId), false);
  assert.equal(s.content.modules.find((m) => m.id === basicsId)!.title, '新名字');
  assert.equal(s.dirty, true);

  s = editorReducer(s, { type: 'REMOVE_MODULE', id: basicsId });
  assert.equal(s.content.modules.length, resume.content.modules.length - 1);

  const exp = s.content.modules.find((m) => m.id === experienceId)!;
  const firstItem = (exp.items as { id: string }[])[0];
  s = editorReducer(s, { type: 'ADD_ITEM', id: experienceId, item: { id: 'exp_new', org: '新公司', role: '', department: '', location: '', period: { start: '2026-01', end: '2026-02' }, detail: '', submoduleMode: false, url: '', tags: [], subprojects: [], featured: false } });
  assert.equal((s.content.modules.find((m) => m.id === experienceId)!.items as unknown[]).length, (resume.content.modules.find((m) => m.id === experienceId)!.items as unknown[]).length + 1);
  s = editorReducer(s, { type: 'MOVE_ITEM', id: experienceId, itemId: firstItem.id, dir: 1 });
  assert.equal((s.content.modules.find((m) => m.id === experienceId)!.items as { id: string }[])[1].id, firstItem.id);
  s = editorReducer(s, { type: 'REMOVE_ITEM', id: experienceId, itemId: firstItem.id });
  assert.equal((s.content.modules.find((m) => m.id === experienceId)!.items as { id: string }[]).some((i) => i.id === firstItem.id), false);
});

test('切换版式 / 文字排版：只标脏待保存，不改变内容', () => {
  let s = initEditor(resume);
  const contentBefore = s.content;
  s = editorReducer(s, { type: 'SET_LAYOUT', layout: 'twoColumn' });
  assert.equal(s.layout, 'twoColumn');
  assert.equal(s.dirty, true);
  assert.equal(s.content, contentBefore);
  const next = { fontSizePt: 13, lineHeight: 1.8, bodyBold: true, moduleGap: 6, pageMargin: 12 };
  s = editorReducer(s, { type: 'SET_TYPOGRAPHY', typography: next });
  assert.deepEqual(s.typography, next);
  assert.equal(s.dirty, true);
  assert.equal(s.content, contentBefore);
});

test('SET_TITLE：标题修改标脏，内容保持不变', () => {
  let s = initEditor(resume);
  s = editorReducer(s, { type: 'SET_TITLE', title: '新标题' });
  assert.equal(s.title, '新标题');
  assert.equal(s.dirty, true);
});
