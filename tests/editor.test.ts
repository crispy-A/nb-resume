import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editorReducer, initEditor, type EditorAction, type EditorState } from '../lib/resume/editor';
import { buildDefaultContent } from '../lib/resume/default-content';
import type { Resume } from '../lib/resume/schema';

/** 用可控的时钟驱动"连续输入合并"的判定：回调里用 advance(ms) 推进时间 */
function withFakeClock(fn: (advance: (ms: number) => void) => void) {
  const realNow = Date.now;
  let now = 1_000_000;
  Date.now = () => now;
  try {
    fn((ms) => { now += ms; });
  } finally {
    Date.now = realNow;
  }
}

const resume = { id: 'r1', title: '简历', slug: 'r', theme: 'editorial', content: buildDefaultContent() } as Resume;
const basicsId = resume.content.modules.find((m) => m.type === 'basics')!.id;
const skillsId = resume.content.modules.find((m) => m.type === 'skills')!.id;
const setName = (name: string): EditorAction => ({ type: 'UPDATE_ITEMS_FN', id: basicsId, updater: (prev) => ({ ...(prev as object), name }) });
const touch = (id: string): EditorAction => ({ type: 'UPDATE_ITEMS_FN', id, updater: (prev) => prev });
const nameOf = (s: EditorState) => (s.content.modules.find((m) => m.id === basicsId)!.items as { name: string }).name;
const visibleOf = (s: EditorState, id: string) => s.content.modules.find((m) => m.id === id)!.visible;

test('连续输入合并为一步：10 次按键一次 Ctrl+Z 全部撤回', () => {
  let s = initEditor(resume);
  withFakeClock((advance) => {
    for (const name of ['测', '测试', '测试人', '测试人员', '测试人员甲', '测试人员甲乙', '测试人员甲乙丙', '测试人员甲乙丙丁']) {
      s = editorReducer(s, setName(name));
      advance(120);
    }
  });
  assert.equal(nameOf(s), '测试人员甲乙丙丁');
  assert.equal(s.past.length, 1);
  s = editorReducer(s, { type: 'UNDO' });
  assert.equal(nameOf(s), '陈可欣');
  assert.equal(s.past.length, 0);
  assert.deepEqual(editorReducer(s, { type: 'UNDO' }), s, '历史为空时再撤销无变化');
  s = editorReducer(s, { type: 'REDO' });
  assert.equal(nameOf(s), '测试人员甲乙丙丁');
});

test('停顿超过 1s、切换模块、撤销之后的编辑都新开一步', () => {
  let s = initEditor(resume);
  withFakeClock((advance) => {
    s = editorReducer(s, setName('甲'));
    advance(200);
    s = editorReducer(s, setName('甲乙'));
    assert.equal(s.past.length, 1);
    advance(1001);
    s = editorReducer(s, setName('甲乙丙'));
    assert.equal(s.past.length, 2, '停顿后新开一步');
    s = editorReducer(s, touch(skillsId));
    assert.equal(s.past.length, 3, '换模块新开一步');
    advance(900);
    s = editorReducer(s, touch(skillsId));
    assert.equal(s.past.length, 3, '同模块间隔 ≤ 1s 仍并入');
    s = editorReducer(s, { type: 'UNDO' });
    advance(10);
    s = editorReducer(s, touch(skillsId));
    assert.equal(s.past.length, 3, '撤销后的下一次编辑新开一步');
  });
});

test('显隐、重命名、增删条目、删除模块都进历史并可撤销', () => {
  let s = initEditor(resume);
  withFakeClock(() => {
    s = editorReducer(s, { type: 'TOGGLE_VISIBLE', id: basicsId });
    s = editorReducer(s, { type: 'RENAME_MODULE', id: basicsId, title: '新名字' });
    assert.equal(visibleOf(s, basicsId), false);
    assert.equal(s.content.modules.find((m) => m.id === basicsId)!.title, '新名字');
    s = editorReducer(s, { type: 'UNDO' });
    assert.equal(s.content.modules.find((m) => m.id === basicsId)!.title, '个人信息');
    s = editorReducer(s, { type: 'UNDO' });
    assert.equal(visibleOf(s, basicsId), true);

    s = editorReducer(s, { type: 'REMOVE_MODULE', id: basicsId });
    assert.equal(s.content.modules.length, resume.content.modules.length - 1);
    s = editorReducer(s, { type: 'UNDO' });
    assert.equal(s.content.modules.length, resume.content.modules.length);
  });
});

test('历史快照上限 50，且能一路撤回到初始状态', () => {
  let s = initEditor(resume);
  withFakeClock(() => {
    for (let i = 0; i < 60; i++) s = editorReducer(s, { type: 'TOGGLE_VISIBLE', id: basicsId });
    assert.equal(s.past.length, 50);
    for (let i = 0; i < 50; i++) s = editorReducer(s, { type: 'UNDO' });
    assert.deepEqual(s.content, resume.content);
  });
});
