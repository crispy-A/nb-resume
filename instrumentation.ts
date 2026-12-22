/**
 * 服务启动钩子（Next 的 instrumentation 约定）：在新实例开始处理请求前跑一次。
 * 这里只做两件事——应用数据库迁移、确保管理密钥存在。采用"启动即迁移"是因为自托管场景下
 * 用户不应该为了升级再单独敲一条命令；迁移本身是幂等的。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // next build 阶段不碰数据库：构建机 / Docker 的构建层没有数据卷
  if (process.env.NEXT_PHASE === 'phase-production-build') return;

  const { runMigrations } = await import('./db/migrate');
  const { ensureAuthRecord, authKeyPath } = await import('./lib/auth/key-store');

  runMigrations();
  console.log('[resumate] database migrations up to date');

  // 首次启动生成并持久化唯一的管理密钥；之后重启沿用。密钥本身不打印到日志，首次点击首页 START 时展示。
  ensureAuthRecord();
  console.log(`[resumate] auth key ready: ${authKeyPath()}`);
}
