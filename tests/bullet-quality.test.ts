import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBullet, EN_BULLET_STRATEGY, ZH_BULLET_STRATEGY, type BulletQualityStrategy } from '../lib/resume/bullet-quality';
import { analyzeBullet as analyzeFromSchema } from '../lib/resume/schema';

test('中文策略：弱开头 / 缺数字 / 量化且动词开头（与旧行为一致）', () => {
  const weak = analyzeBullet('参与设计系统建设');
  assert.equal(weak.level, 'danger');
  assert.equal(weak.label, '差');
  assert.deepEqual(weak.issues.map((i) => i.code), ['weak-start', 'no-metric']);
  assert.equal(weak.issues[0].short, '以"参与"开头');
  assert.equal(weak.issues[1].short, '缺少数字');

  const ok = analyzeBullet('主导审批流重构，包体积减少 38%');
  assert.equal(ok.level, 'ok');
  assert.equal(ok.label, '优');
  assert.deepEqual(ok.issues, []);

  const noVerb = analyzeBullet('审批流重构项目');
  assert.equal(noVerb.level, 'warn');
  assert.deepEqual(noVerb.issues.map((i) => i.code), ['no-verb', 'no-metric']);
});

test('中文策略：超长提示带上限与当前字数；空串标「空」', () => {
  const long = analyzeBullet(`主导${'很长的描述'.repeat(20)}，提升 10%`);
  const tooLong = long.issues.find((i) => i.code === 'too-long');
  assert.ok(tooLong);
  assert.equal(tooLong!.short, '超过 70 字');
  assert.ok(tooLong!.text.includes('当前'));

  const empty = analyzeBullet('   ');
  assert.equal(empty.level, 'warn');
  assert.equal(empty.label, '空');
  assert.deepEqual(empty.issues, []);
});

test('schema.ts 的 analyzeBullet 仍可用（兼容旧 import），默认走中文策略', () => {
  assert.equal(analyzeFromSchema, analyzeBullet);
  assert.equal(analyzeFromSchema('协助处理线上问题').level, 'danger');
});

test('语言策略可替换：英文策略按英文规则和文案分析', () => {
  const weak = analyzeBullet('Assisted with backend refactor', EN_BULLET_STRATEGY);
  assert.equal(weak.level, 'danger');
  assert.equal(weak.issues[0].code, 'weak-start');
  assert.equal(weak.issues[0].short, 'starts with "Assisted"');
  assert.ok(weak.issues[0].text.startsWith('Starts with "Assisted"'));

  const ok = analyzeBullet('Led migration to React 19, cut bundle by 38%', EN_BULLET_STRATEGY);
  assert.equal(ok.level, 'ok');
  assert.equal(ok.label, 'Strong');

  const warn = analyzeBullet('Built a dashboard for the team', EN_BULLET_STRATEGY);
  assert.equal(warn.level, 'warn');
  assert.deepEqual(warn.issues.map((i) => i.code), ['no-metric']);

  assert.notEqual(ZH_BULLET_STRATEGY.id, EN_BULLET_STRATEGY.id);
});

test('自定义策略注入：判定与提示文案都来自策略本身', () => {
  const custom: BulletQualityStrategy = {
    ...ZH_BULLET_STRATEGY,
    id: 'test',
    hasMetric: () => true,
    maxLength: 10,
    short: { ...ZH_BULLET_STRATEGY.short, tooLong: () => '太长' },
  };
  const r = analyzeBullet('主导重构', custom);
  assert.equal(r.level, 'ok');
  const long = analyzeBullet('主导重构主导重构主导重构', custom);
  assert.equal(long.level, 'warn');
  assert.equal(long.issues[0].short, '太长');
});

test('没有 /g 标志的正则不会因 repeated 调用产生状态残留', () => {
  for (let i = 0; i < 5; i++) assert.equal(analyzeBullet('参与某项目').level, 'danger');
  assert.equal(analyzeBullet('主导某项目，提升 20%').level, 'ok');
});
