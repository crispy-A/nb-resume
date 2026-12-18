'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { InkIcon } from '@/components/ui/ink-icon';
import { toast } from '@/components/ui/form';
import s from './admin.module.css';

/** 导入导出的 JSON：服务端总是新建一份简历，成功后直接进编辑器 */
export function ImportButton({ className = s.secondary, label }: { className?: string; label?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setLoading(true);
    try {
      const res = await fetch('/api/resumes/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: await file.text(),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; resume?: { id: string } } | null;
      if (!res.ok || !body?.resume) throw new Error(body?.message ?? `导入失败（${res.status}）`);
      toast('已导入，开始编辑吧');
      router.push(`/edit/${body.resume.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : '导入失败');
      setLoading(false);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept=".json,application/json"
        className={s.fileInput}
        aria-label="选择要导入的 JSON 文件"
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <button type="button" className={className} disabled={loading} onClick={() => inputRef.current?.click()}>
        <InkIcon name="upload" size={16} />
        {loading ? '导入中…' : label ?? '导入 JSON'}
      </button>
    </>
  );
}
