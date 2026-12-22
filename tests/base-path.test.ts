import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBasePath, withBase } from '../lib/base-path';

test('normalizeBasePath：去掉首尾斜杠、空值 / 单斜杠归零', () => {
  assert.equal(normalizeBasePath(undefined), '');
  assert.equal(normalizeBasePath(''), '');
  assert.equal(normalizeBasePath('/'), '');
  assert.equal(normalizeBasePath('nbResume'), '/nbResume');
  assert.equal(normalizeBasePath('/nbResume/'), '/nbResume');
  assert.equal(normalizeBasePath('//sub/path//'), '/sub/path');
});

test('withBase：根部署原样返回；子路径只给站内绝对路径加前缀', () => {
  assert.equal(withBase('/admin'), '/admin');
  assert.equal(withBase('/admin', ''), '/admin');
  assert.equal(withBase('/admin', '/nbResume'), '/nbResume/admin');
  assert.equal(withBase('/', '/nbResume'), '/nbResume/');
  assert.equal(withBase('/r/kexin/resume.pdf', '/nbResume'), '/nbResume/r/kexin/resume.pdf');
  // 已经是带前缀的路径不重复加
  assert.equal(withBase('/nbResume/admin', '/nbResume'), '/nbResume/admin');
  assert.equal(withBase('/nbResume', '/nbResume'), '/nbResume');
  // 外链 / 相对路径 / 协议地址原样返回
  assert.equal(withBase('https://example.com/a', '/nbResume'), 'https://example.com/a');
  assert.equal(withBase('mailto:a@b.c', '/nbResume'), 'mailto:a@b.c');
  assert.equal(withBase('edit/1', '/nbResume'), 'edit/1');
});
