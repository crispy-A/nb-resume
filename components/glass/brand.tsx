import Link from 'next/link';
import { Icon } from '@/components/ui/icon';
import g from './glass.module.css';

/** ResuMate 品牌字标：渐变玻璃方块 + 品牌名（/ 首页与 /admin 共用） */
export function GlassBrand({ tag }: { tag?: string }) {
  return (
    <Link className={g.brand} href="/" aria-label="ResuMate 首页">
      <span className={g.brandMark} aria-hidden="true">
        <Icon name="sparkle" size={18} strokeWidth={1.8} />
      </span>
      <span className={g.brandName}>
        Resu<em>Mate</em>
      </span>
      {tag && <span className={g.brandTag}>{tag}</span>}
    </Link>
  );
}
