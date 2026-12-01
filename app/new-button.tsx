'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import s from './page.module.css';

export function NewResumeButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const create = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/resumes', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: '我的简历' }),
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
    <button type="button" className={s.primary} onClick={create} disabled={loading}>
      <Icon name="plus" size={16} />
      {loading ? '创建中…' : '新建简历'}
    </button>
  );
}
