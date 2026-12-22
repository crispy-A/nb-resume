import { NextResponse, type NextRequest } from 'next/server';
import { ensureAuthRecord } from '@/lib/auth/key-store';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth/session';

/**
 * 首页 START 的入口判断（POST，no-store）：
 * - 已有有效会话 → authenticated，前端直接进管理页；
 * - 首次启动、密钥还没被确认保存 → setup，返回这次要展示的密钥；
 * - 已经确认保存过 → locked，前端改为展示密钥输入框。
 */
export async function POST(req: NextRequest) {
  const record = ensureAuthRecord();
  const headers = { 'cache-control': 'no-store' };
  if (verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.json({ state: 'authenticated' }, { headers });
  }
  if (record.claimedAt === null) {
    return NextResponse.json({ state: 'setup', key: record.key }, { headers });
  }
  return NextResponse.json({ state: 'locked' }, { headers });
}
