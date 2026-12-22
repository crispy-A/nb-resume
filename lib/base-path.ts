/**
 * 子路径部署支持（例如 nginx 把 http://host/nbResume/ 反代到本应用）
 * ------------------------------------------------------------------
 * 构建时设置 NEXT_PUBLIC_BASE_PATH=/nbResume，让 next.config 的 basePath 生效。
 * next/link、next/navigation 会自动加 basePath；原生 <a href>、fetch()、
 * window.location、服务端 redirect 不会，统一用 withBase() 包一层。
 * 默认空串 = 部署在根路径，行为与原来完全一致。
 */
export function normalizeBasePath(raw: string | undefined): string {
  const v = (raw ?? '').trim();
  if (!v || v === '/') return '';
  return `/${v.replace(/^\/+|\/+$/g, '')}`;
}

export const BASE_PATH = normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH);

/** 给站内绝对路径加上 basePath；外链、相对路径、已带 basePath 的路径原样返回 */
export function withBase(path: string, base: string = BASE_PATH): string {
  if (!base || !path.startsWith('/')) return path;
  if (path === base || path.startsWith(`${base}/`)) return path;
  return `${base}${path}`;
}
