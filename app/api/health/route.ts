import { io } from 'next/cache';
import { NextResponse } from 'next/server';
import { db, resumes } from '@/db';
import { readAuthRecord } from '@/lib/auth/key-store';

/**
 * GET /api/health → 容器探活与部署自检（公开，不含敏感信息）
 * db 一栏顺带验证表是否已建好：没跑迁移时这里会先于业务页面暴露问题。
 * await io()：不开这个的话，GET Route Handler 会被 Cache Components 预渲染/缓存（响应头 x-nextjs-cache: HIT），
 * auth.claimed 会停留在旧值直到重启。
 */
export async function GET() {
  try {
    await io();
    db.select({ id: resumes.id }).from(resumes).limit(1).get();
    const record = readAuthRecord();
    const auth = { required: true, claimed: record?.claimedAt != null };
    return NextResponse.json({ ok: true, db: 'ok', auth }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return NextResponse.json({ ok: false, db: 'unavailable' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
