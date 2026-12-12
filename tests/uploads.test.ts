import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidUploadName, sniffImageType, uploadName } from '../lib/uploads';
import { normalizeUrl } from '../lib/resume/schema';

/** 1×1 透明 PNG */
const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'));

test('图片识别：只认 PNG / JPEG / WebP / GIF 的文件头', () => {
  assert.equal(sniffImageType(PNG), 'png');
  assert.equal(sniffImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0])), 'jpg');
  assert.equal(sniffImageType(Uint8Array.from(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'))), 'webp');
  assert.equal(sniffImageType(Uint8Array.from(Buffer.from('GIF89a......', 'latin1'))), 'gif');
});

test('图片识别：文本、SVG、伪造扩展名都拒绝', () => {
  assert.equal(sniffImageType(Uint8Array.from(Buffer.from('hello world', 'utf8'))), null);
  assert.equal(sniffImageType(Uint8Array.from(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8'))), null);
  assert.equal(sniffImageType(Uint8Array.from([])), null);
  // 头两位像 JPEG 但后面不够，也要拒（避免构造魔数绕过）
  assert.equal(sniffImageType(Uint8Array.from([0xff, 0xd8])), null);
});

test('文件名：生成的格式可被接受，带路径或点段的一律拒绝', () => {
  const name = uploadName('png');
  assert.match(name, /^[0-9a-f]{16}\.png$/);
  assert.equal(isValidUploadName(name), true);
  for (const bad of ['../x.png', 'x/../../y.png', 'abc.png', 'ABCDEF0123456789.png', '0123456789abcdef.svg', '0123456789abcdef.png.php', '']) {
    assert.equal(isValidUploadName(bad), false, `应拒绝 ${JSON.stringify(bad)}`);
  }
});

test('normalizeUrl：站内上传路径原样保留，协议相对地址与危险协议不放行', () => {
  assert.equal(normalizeUrl('/api/uploads/0123456789abcdef.png'), '/api/uploads/0123456789abcdef.png');
  assert.equal(normalizeUrl('  /api/uploads/0123456789abcdef.png  '), '/api/uploads/0123456789abcdef.png');
  assert.equal(normalizeUrl('github.com/me'), 'https://github.com/me');
  assert.equal(normalizeUrl('//evil.example/x.png'), '');
  assert.equal(normalizeUrl('javascript:alert(1)'), '');
  // 反斜杠会被浏览器当成斜杠折叠，/\evil.example 等价于 //evil.example → 必须丢弃
  assert.equal(normalizeUrl('/\\evil.example'), '');
  assert.equal(normalizeUrl('/\\evil.example/a.png'), '');
});
