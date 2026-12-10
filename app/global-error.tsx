'use client';

import { Icon } from '@/components/ui/icon';
import './globals.css';
import s from './status.module.css';

/**
 * 根布局自身出错时的兜底：它会替换掉 app/layout.tsx，所以必须自带 <html> / <body>，
 * 也要自己引入全局样式（CSS 变量、字体回退栈都在 globals.css 里）。
 */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="zh-CN" data-theme="editorial">
      <body>
        <main className={s.page}>
          <div className={s.card} role="alert">
            <span className={s.icon}><Icon name="alert" size={34} /></span>
            <h1 className={s.title}>服务暂时不可用</h1>
            <p className={s.text}>
              页面框架没能渲染出来，通常是数据库文件不可读或刚启动时迁移还没完成。稍等片刻后重试；仍然不行请查看服务端日志。
            </p>
            <div className={s.actions}>
              <button type="button" className={s.primary} onClick={() => retry()}>重试</button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
