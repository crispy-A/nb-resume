/**
 * 站点对外地址（canonical / OpenGraph / sitemap 用）。
 * 部署到正式域名时设置 SITE_URL（例如 https://resume.example.com），不设则按本地开发地址处理。
 */
export function siteUrl(): string {
  const raw = process.env.SITE_URL;
  if (raw) {
    try {
      return new URL(raw).origin;
    } catch {
      /* 配置写错就退回默认，不要因此让页面渲染失败 */
    }
  }
  return 'http://localhost:3000';
}
