'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import s from './admin.module.css';

type Template = 'sample' | 'blank';

/** 新建简历并直接进编辑器。template = sample（预填示例）或 blank（模块齐全、内容留空） */
export function NewResumeButton({ template = 'sample', className = s.primary, label }: { template?: Template; className?: string; label?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const create = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/resumes', {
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

  return (
    <button
      type="button"
      className={className}
      onClick={create}
      disabled={loading}
      aria-label={loading ? '创建中…' : label ?? '新建简历'}
    >
      <Icon name="plus" size={16} />
      <span className={s.newResumeLabel}>{loading ? '创建中…' : label ?? '新建简历'}</span>
    </button>
  );
}
