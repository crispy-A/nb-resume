import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { searchSchoolLogos } from '@/lib/resume/school-logo-library';

/**
 * GET /api/school-logos?q=东北
 * 校徽库搜索：按学校名 / 别名模糊匹配（当前仅收录东北大学）；需要管理会话。
 * 返回 { items: [{ id, name, width, height, url }] }，url 为带 basePath 的图片接口地址。
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdminApi();
  if (denied) return denied;
  const q = req.nextUrl.searchParams.get('q') ?? '';
  const items = await searchSchoolLogos(q);
  return NextResponse.json({ items }, { headers: { 'cache-control': 'no-store' } });
}
