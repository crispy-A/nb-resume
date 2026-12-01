// 直接读 SQLite 原始字节，判断每条简历的中文是否完好
import Database from 'better-sqlite3';
const db = new Database('data/resumes.db', { readonly: true });
const rows = db.prepare('SELECT id, slug, title, content FROM resumes').all();
for (const r of rows) {
  const content = JSON.parse(r.content);
  const basics = content.modules.find((m) => m.type === 'basics');
  const name = basics?.items.name;
  const sample = content.modules.find((m) => m.type === 'projects')?.items?.[0]?.name;
  const corrupted = /[\u00C0-\u00FF][\u0080-\u00BF]|Ã|Â|æ|ç|å|è|é/.test(name + sample);
  console.log(JSON.stringify({ slug: r.slug, title: r.title, name, sample, corrupted }));
}
