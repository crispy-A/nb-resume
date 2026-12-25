import { withBase } from '../base-path';
import { DEFAULT_SCHOOL_LOGO_URL, normalizeUrl } from './schema';

/**
 * 校徽地址解析
 * ------------
 * 字段里保留用户给的预设外链（DEFAULT_SCHOOL_LOGO_URL）；渲染时把它映射到随仓库自托管的镜像文件：
 * - PDF 生成器的请求拦截只放行同源资源（外网图片会被 abort，且学校网站可能慢/防盗链）；
 * - 静态文件放在 public/school-logos/，随 standalone 产物一起部署，并自动带 basePath。
 * 其它地址（用户上传的站内地址 / 自定义外链）原样返回。
 */
export const PRESET_SCHOOL_LOGO_PATH = '/school-logos/neu.png';

export function isPresetSchoolLogo(url: string): boolean {
  return normalizeUrl(url) === DEFAULT_SCHOOL_LOGO_URL;
}

export function resolveSchoolLogo(url: string): string {
  const normalized = normalizeUrl(url);
  if (!normalized) return '';
  if (normalized === DEFAULT_SCHOOL_LOGO_URL) return withBase(PRESET_SCHOOL_LOGO_PATH);
  return normalized;
}
