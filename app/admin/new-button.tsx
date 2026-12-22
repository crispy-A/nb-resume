'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import s from './admin.module.css';

type Template = 'sample' | 'blank';

interface NewResumeButtonProps {
  /** sample：预填示例；blank：模块齐全、内容留空 */
  template?: Template;
  /** 文字按钮的样式类；iconOnly 时使用内置的圆形样式 */
  className?: string;
  label?: string;
  /** 页面级圆形 + 按钮：默认不显示文字，只在悬停 / 聚焦时给出提示；无障碍名仍用 aria-label */
  iconOnly?: boolean;
}

/** 新建简历并直接进编辑器 */
export function NewResumeButton({ template = 'sample', className = s.primary, label, iconOnly = false }: NewResumeButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const create = async () => {
    setLoading(true);
    try {
      const res = await fetch(withBase('/api/resumes'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: '我的简历', template }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const { resume } = (await res.json()) as { resume: { id: string } };
      toast('已创建，开始编辑吧');
      router.push(`/edit/${resume.id}`);
    } catch {
      toast('创建失败');
      setLoading(false);
    }
  };

  const text = loading ? '创建中…' : label ?? '新建简历';

  if (iconOnly) {
    return (
      <button
        type="button"
        className={s.newResumeCircle}
        onClick={create}
        disabled={loading}
        aria-label={text}
        data-tooltip={label ?? '新建简历'}
        data-new-resume=""
      >
        {loading ? <span className={s.newResumeSpinner} aria-hidden="true" /> : <Icon name="plus" size={22} strokeWidth={1.9} />}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={className}
      onClick={create}
      disabled={loading}
      aria-label={text}
    >
      <Icon name="plus" size={16} />
      <span className={s.newResumeLabel}>{text}</span>
    </button>
  );
}
