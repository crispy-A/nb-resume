import e from './editor.module.css';

/**
 * 打开编辑页时的骨架屏（app/edit/[id] 的 Suspense fallback）。
 * 结构与编辑器一致（顶栏 + 左栏 + 中栏 + 右栏纸面），避免导航时闪白 / 只闪一行文字；
 * 呼吸动画只有 opacity（合成层），prefers-reduced-motion: reduce 时不播放。
 */
export function EditorSkeleton() {
  return (
    <div className={e.skeleton} role="status" aria-busy="true" aria-label="正在打开编辑器">
      <div className={e.skeletonBar}>
        <i />
        <i />
        <i />
      </div>
      <div className={e.skeletonBody}>
        <div className={e.skeletonNav}>
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className={e.skeletonMain}>
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className={e.skeletonPaper}>
          <i />
        </div>
      </div>
    </div>
  );
}
