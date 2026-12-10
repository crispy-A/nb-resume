/**
 * 服务启动钩子（Next 的 instrumentation 约定）：在新实例开始处理请求前跑一次。
 * 这里只做两件事——应用数据库迁移、提醒口令配置。采用"启动即迁移"是因为自托管场景下
 * 用户不应该为了升级再单独敲一条命令；迁移本身是幂等的。
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // next build 阶段不碰数据库：构建机 / Docker 的构建层没有数据卷
  if (process.env.NEXT_PHASE === 'phase-production-build') return;

  const { runMigrations } = await import('./db/migrate');
  const { getAdminPassword } = await import('./lib/auth/session');

  runMigrations();
  console.log('[resumate] database migrations up to date');

  if (!getAdminPassword()) {
    console.warn(
      process.env.NODE_ENV === 'production'
        ? '[resumate] ADMIN_PASSWORD 未设置：后台已锁定，所有后台页面与写接口一律拒绝。设置该环境变量后重启即可。'
        : '[resumate] ADMIN_PASSWORD 未设置：开发模式下后台无需登录。请勿以这个状态对外提供服务。',
    );
  }
}
