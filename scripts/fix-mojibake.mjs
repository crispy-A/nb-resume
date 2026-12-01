// 修复 mojibake：UTF-8 字节被按 Latin-1（Windows-1252）解码后存成字符串。
// 逆向：把字符串的每个字符映射回原字节，再用 UTF-8 解码。
// 用法：node scripts/fix-mojibake.mjs <slug> [--apply]
import Database from 'better-sqlite3';

const [slug, flag] = process.argv.slice(2);
const apply = flag === '--apply';
if (!slug) {
  console.error('usage: node scripts/fix-mojibake.mjs <slug> [--apply]');
  process.exit(1);
}

// Windows-1252 在 0x80-0x9F 区间有特殊映射，其余与 ISO-8859-1 一致
const CP1252_SPECIAL = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};

function toByte(ch) {
  const cp = ch.codePointAt(0);
  if (cp < 0x100) return cp;
  if (CP1252_SPECIAL[cp] !== undefined) return CP1252_SPECIAL[cp];
  return null; // 不是 Latin-1 可表示的字符，说明这段本来就不是乱码
}

function fixString(s) {
  if (typeof s !== 'string') return s;
  // 只处理看起来像 mojibake 的字符串
  if (!/[\u00c0-\u00ff][\u0080-\u00bf]/.test(s)) return s;
  const bytes = [];
  for (const ch of s) {
    const b = toByte(ch);
    if (b === null) return s; // 遇到无法映射的字符，放弃修复这段
    bytes.push(b);
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes));
    return decoded;
  } catch {
    return s; // 不是合法 UTF-8，放弃
  }
}

function walk(v) {
  if (typeof v === 'string') return fixString(v);
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, val] of Object.entries(v)) out[k] = walk(val);
    return out;
  }
  return v;
}

const db = new Database(apply ? 'data/resumes.db' : 'data/resumes.db', { readonly: !apply });
const row = db.prepare('SELECT id, title, content FROM resumes WHERE slug = ?').get(slug);
if (!row) {
  console.error(`slug "${slug}" not found`);
  process.exit(1);
}

const fixedTitle = fixString(row.title);
const fixedContent = walk(JSON.parse(row.content));
const basics = fixedContent.modules.find((m) => m.type === 'basics');
const sample = fixedContent.modules.find((m) => m.type === 'projects')?.items?.[0]?.name;

console.log(JSON.stringify({ slug, fixedTitle, name: basics?.items.name, sample }, null, 2));

if (apply) {
  db.prepare('UPDATE resumes SET title = ?, content = ?, updated_at = ? WHERE id = ?').run(fixedTitle, JSON.stringify(fixedContent), Date.now(), row.id);
  console.log('[applied]');
} else {
  console.log('[dry-run] add --apply to write');
}
