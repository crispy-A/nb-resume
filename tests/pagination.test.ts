import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeVerticalBands, type VerticalInterval } from '../lib/resume/pagination';

test('computeVerticalBands：不足一页只出一段，高度取内容高度', () => {
  assert.deepEqual(computeVerticalBands(300, [], 530), [{ start: 0, height: 300 }]);
  assert.deepEqual(computeVerticalBands(530, [], 530), [{ start: 0, height: 530 }]);
});

test('computeVerticalBands：没有障碍时按页高直接切', () => {
  assert.deepEqual(computeVerticalBands(1000, [], 530), [
    { start: 0, height: 530 },
    { start: 530, height: 470 },
  ]);
});

test('computeVerticalBands：切线落在文本行中间时上移到该行顶部，不把一行切成两半', () => {
  // 某一行占 523.97–534.97，正好跨过 530 的切线
  const obstacles: VerticalInterval[] = [
    [500, 512],
    [523.97, 534.97],
    [545, 558],
  ];
  const bands = computeVerticalBands(1000, obstacles, 530);
  assert.equal(bands.length, 2);
  assert.ok(Math.abs(bands[0].height - 523.97) < 0.01, `第一页高度应吸附到行顶部，实际 ${bands[0].height}`);
  assert.ok(Math.abs(bands[1].start - 523.97) < 0.01);
  assert.equal(bands[1].height, 1000 - 523.97);
  // 每一条切线都不穿过任何给定文本行
  for (const band of bands.slice(0, -1)) {
    const cut = band.start + band.height;
    for (const [top, bottom] of obstacles) {
      assert.equal(cut > top && cut < bottom, false, `切线 ${cut} 穿过了行 ${top}-${bottom}`);
    }
  }
});

test('computeVerticalBands：连续多页时每页都满足吸附规则', () => {
  const obstacles: VerticalInterval[] = [];
  // 每 17px 一行字，行高 12px，总高 1600
  for (let y = 0; y < 1600; y += 17) obstacles.push([y, y + 12]);
  const bands = computeVerticalBands(1600, obstacles, 530);
  assert.ok(bands.length >= 3);
  let cursor = 0;
  for (const band of bands) {
    assert.ok(Math.abs(band.start - cursor) < 0.01);
    assert.ok(band.height <= 530 + 0.01);
    cursor += band.height;
    if (cursor < 1600 - 0.01) {
      for (const [top, bottom] of obstacles) {
        assert.equal(cursor > top + 0.01 && cursor < bottom - 0.01, false, `切线 ${cursor} 穿过了行 ${top}-${bottom}`);
      }
    }
  }
  assert.ok(Math.abs(cursor - 1600) < 0.01, `应刚好覆盖全部内容，实际 ${cursor}`);
});

test('computeVerticalBands：切线刚好在行间隙（未被占用）时保持按页高切', () => {
  const obstacles: VerticalInterval[] = [
    [400, 420],
    [540, 555],
  ];
  assert.deepEqual(computeVerticalBands(900, obstacles, 530), [
    { start: 0, height: 530 },
    { start: 530, height: 370 },
  ]);
});
