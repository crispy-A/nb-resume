import { NextResponse } from 'next/server';
import { db, resumes } from '@/db';
import { getAdminPassword, isAuthRequired } from '@/lib/auth/session';

/**
 * GET /api/health → 容器探活与部署自检（公开，不含敏感信息）
 * db 一栏顺带验证表是否已建好：没跑迁移时这里会先于业务页面暴露问题。
 */
export async function GET() {
  const auth = { required: isAuthRequired(), configured: getAdminPassword() !== null };
  try {
    db.select({ id: resumes.id }).from(resumes).limit(1).get();
    return NextResponse.json({ ok: true, db: 'ok', auth }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, db: 'unavailable', auth }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
