// 验证 mojibake 防线：模拟 PowerShell 双重编码的 payload，应被 422 拒绝；正常 UTF-8 应 200
const BASE = 'http://localhost:3000';
const list = await (await fetch(`${BASE}/api/resumes`)).json();
const rid = list.resumes.find((r) => r.slug === 'kexin').id;
const before = (await (await fetch(`${BASE}/api/resumes/${rid}`)).json()).resume;

// 构造 mojibake：把 '前端工程师' 的 UTF-8 字节按 Latin-1 解码成字符串
const bad = '前端工程师';
const mojibake = Array.from(new TextEncoder().encode(bad)).map((b) => String.fromCharCode(b)).join('');
console.log('mojibake payload:', JSON.stringify(mojibake));

const badRes = await fetch(`${BASE}/api/resumes/${rid}`, {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: mojibake }),
});
console.log('bad title ->', badRes.status, (await badRes.json()).error);

const badContent = JSON.parse(JSON.stringify(before.content));
badContent.modules.find((m) => m.type === 'basics').items.name = mojibake;
const badRes2 = await fetch(`${BASE}/api/resumes/${rid}`, {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(badContent),
});
console.log('bad content ->', badRes2.status, (await badRes2.json()).error);

// 正常写入应通过，并还原 title
const okRes = await fetch(`${BASE}/api/resumes/${rid}`, {
  method: 'PATCH',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: before.title }),
});
// PATCH 现在只返回 { ok: true }（不再回传整份简历），内容用 GET 读回
const after = (await (await fetch(`${BASE}/api/resumes/${rid}`)).json()).resume;
console.log('good title ->', okRes.status, '| name intact:', after.content.modules.find((m) => m.type === 'basics').items.name);
