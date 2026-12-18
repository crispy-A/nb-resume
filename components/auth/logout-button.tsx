'use client';

import { Icon } from '@/components/ui/icon';
import s from '@/components/ui/ui.module.css';

/**
 * 退出登录：清掉会话 cookie 后回到登录页（整页跳转，顺便丢掉编辑器的内存状态）
 * menuItem：渲染成下拉菜单里的一项（顶栏「更多」菜单用），外观走 ui.module.css 的 .menuItem
 */
export function LogoutButton({ withLabel = false, menuItem = false, className = '' }: { withLabel?: boolean; menuItem?: boolean; className?: string }) {
  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    // 必须整页跳转而不是 router.push：客户端路由缓存里还留着后台页面的数据，整页刷新才会清掉
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign('/login');
  };
  if (menuItem) {
    return (
      <button type="button" role="menuitem" className={`${s.menuItem} ${className}`} onClick={logout} aria-label="退出登录">
        <Icon name="logout" size={14} />
        退出登录
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`${s.btn} ${s.btnGhost} ${withLabel ? '' : s.btnIcon} ${className}`}
      onClick={logout}
      title="退出登录"
      aria-label="退出登录"
    >
      <Icon name="logout" />
      {withLabel && <span className={s.btnLabel}>退出</span>}
    </button>
  );
}
