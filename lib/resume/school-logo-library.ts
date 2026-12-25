import { asc, eq, like, or, sql } from 'drizzle-orm';
import { db, schoolLogos } from '@/db';
import { schoolLogoImageUrl } from './school-logo';

export interface SchoolLogoSearchItem {
  id: string;
  name: string;
  width: number;
  height: number;
  /** 带 basePath 的图片地址，可直接用于 <img src> 与写入 logoUrl */
  url: string;
}

const MAX_RESULTS = 20;

/**
 * 校徽库搜索：按学校名或别名（别名用逗号分隔）模糊匹配，空查询返回全部（按 sort / name 排序）。
 * 该函数只做数据库查询，鉴权由 API 路由负责。
 */
export async function searchSchoolLogos(rawQuery: string, limit = MAX_RESULTS): Promise<SchoolLogoSearchItem[]> {
  const q = rawQuery.trim().slice(0, 50);
  const cap = Math.min(Math.max(Math.trunc(limit), 1), MAX_RESULTS);
  const columns = {
    id: schoolLogos.id,
    name: schoolLogos.name,
    width: schoolLogos.width,
    height: schoolLogos.height,
  };

  const rows = q
    ? await db
        .select(columns)
        .from(schoolLogos)
        .where(or(like(schoolLogos.name, `%${q}%`), like(schoolLogos.aliases, `%${q}%`)))
        .orderBy(
          sql`CASE WHEN ${schoolLogos.name} = ${q} THEN 0 WHEN ${schoolLogos.name} LIKE ${`${q}%`} THEN 1 ELSE 2 END`,
          asc(schoolLogos.sort),
          asc(schoolLogos.name),
        )
        .limit(cap)
        .all()
    : await db.select(columns).from(schoolLogos).orderBy(asc(schoolLogos.sort), asc(schoolLogos.name)).limit(cap).all();

  return rows.map((r) => ({ ...r, url: schoolLogoImageUrl(r.id) }));
}

/** 取校徽图片（BLOB）；找不到返回 null */
export async function getSchoolLogoImage(id: string): Promise<{ mime: string; image: Buffer } | null> {
  const row = await db
    .select({ mime: schoolLogos.mime, image: schoolLogos.image })
    .from(schoolLogos)
    .where(eq(schoolLogos.id, id))
    .get();
  if (!row) return null;
  return { mime: row.mime, image: Buffer.from(row.image) };
}
