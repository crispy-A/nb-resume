import type { CSSProperties } from 'react';
import s from './ink-icon.module.css';

export type InkIconName = 'search' | 'plus' | 'upload' | 'copy' | 'eye' | 'print' | 'download' | 'trash';

interface InkIconProps {
  name: InkIconName;
  size?: number;
  className?: string;
}

/**
 * 即梦生成的「墨线图标」：public/icons/ink-*.png 是去掉白底、裁切居中后的 alpha 遮罩，
 * 用 CSS mask + background-color: currentColor 着色，跟随文字颜色与主题；只用于 / 与 /admin 的档案库视觉。
 * 纯装饰或配合可见文案（父级按钮已有文字），故 aria-hidden。
 */
export function InkIcon({ name, size = 16, className = '' }: InkIconProps) {
  const style = {
    width: size,
    height: size,
    '--ink-src': `url(/icons/ink-${name}.png)`,
  } as CSSProperties;
  return <span className={`${s.ink} ${className}`.trim()} style={style} aria-hidden="true" />;
}
