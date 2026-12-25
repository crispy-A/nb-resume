import { BASE_PATH, withBase } from '../base-path';
import { DEFAULT_SCHOOL_LOGO_URL, normalizeUrl } from './schema';

/**
 * 校徽地址解析
 * ------------
 * 校徽库（预设校徽）存在数据库 school_logos 表，图片通过同源接口 /api/school-logos/<id>/image 读取：
 * - PDF 生成器只放行同源请求，走数据库接口比外链 / 静态文件更稳（图片随 SQLite 一起备份）；
 * - 字段里保留了旧版的预设外链（DEFAULT_SCHOOL_LOGO_URL）与旧静态路径，这里统一映射到数据库接口；
 * - 新从校徽库选中的地址也归一化成同样的接口地址（自动补当前 basePath，避免重复前缀）；
 * - 本地上传的 /api/uploads/... 与任意旧自定义外链原样返回。
 */
export const PRESET_SCHOOL_LOGO_ID = 'neu';
export const PRESET_SCHOOL_LOGO_ROUTE = `/api/school-logos/${PRESET_SCHOOL_LOGO_ID}/image`;
/** 旧版静态镜像路径（兼容历史上写进内容的地址） */
export const PRESET_SCHOOL_LOGO_PATH = '/school-logos/neu.png';

function stripBase(path: string): string {
  if (BASE_PATH && (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`))) {
    return path.slice(BASE_PATH.length) || '/';
  }
  return path;
}

/** 校徽库图片接口地址（带 basePath） */
export function schoolLogoImageUrl(id: string): string {
  return withBase(`/api/school-logos/${encodeURIComponent(id)}/image`);
}

export function resolveSchoolLogo(url: string): string {
  const normalized = normalizeUrl(url);
  if (!normalized) return '';
  if (normalized.startsWith('/')) {
    const path = stripBase(normalized);
    const route = /^\/api\/school-logos\/([A-Za-z0-9_-]{1,64})\/image$/.exec(path);
    if (route) return schoolLogoImageUrl(route[1]);
    if (path === PRESET_SCHOOL_LOGO_PATH) return schoolLogoImageUrl(PRESET_SCHOOL_LOGO_ID);
  }
  if (normalized === DEFAULT_SCHOOL_LOGO_URL) return schoolLogoImageUrl(PRESET_SCHOOL_LOGO_ID);
  return normalized;
}
