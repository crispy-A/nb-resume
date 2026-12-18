import m from './megastructure.module.css';

/**
 * 巨构档案库的背景层（/ 首页与 /admin 后台共用）：
 * 天空渐变兜底 → 即梦生成的宽幅背景主图 → 纸色套印（multiply）→ 柠檬黄日晕 → 蓝图网格 → 纸纹 → 薄雾 → 扫描光带 → 纸色面纱。
 * 纯装饰（aria-hidden）；视差变量 --px / --py 由所在页面的根元素通过 useStagePointer 写入。
 * 主图来源：public/backgrounds/archive-bg-*.webp（即梦 Seedream 5.0 Lite 生成，浅色「巨构档案库」色板）。
 */
export function MegastructureBackdrop({ className = '' }: { className?: string }) {
  return (
    <div className={`${m.backdrop} ${className}`.trim()} aria-hidden="true">
      <div className={m.sky} />
      <div className={m.art} />
      <div className={m.wash} />
      <div className={m.sunGlow} />
      <div className={m.blueprint} />
      <div className={m.grain} />
      <div className={m.haze} />
      <div className={m.scan} />
      <div className={m.veil} />
    </div>
  );
}
