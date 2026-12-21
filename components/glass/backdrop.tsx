import g from './glass.module.css';

/**
 * 「流光玻璃」共享背景（/ 首页与 /admin 后台共用）：
 * 柔光渐变底 → 四团大色光（紫 / 青 / 桃 / 玫瑰）→ 两块透明玻璃棱镜 → 细网格
 * → 跟随指针的柔光 → 极细颗粒。纯装饰（aria-hidden），不接收指针事件。
 */
export function GlassBackdrop() {
  return (
    <div className={g.backdrop} aria-hidden="true">
      <div className={g.base} />
      <div className={`${g.bloom} ${g.bloomViolet}`} />
      <div className={`${g.bloom} ${g.bloomCyan}`} />
      <div className={`${g.bloom} ${g.bloomPeach}`} />
      <div className={`${g.bloom} ${g.bloomRose}`} />
      <div className={`${g.prism} ${g.prismA}`} />
      <div className={`${g.prism} ${g.prismB}`} />
      <div className={g.mesh} />
      <div className={g.sheen} />
      <div className={g.grain} />
    </div>
  );
}
