'use client';

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import s from '@/components/ui/ui.module.css';
import f from './fields.module.css';

/**
 * 图片地址输入 + 上传按钮（头像 / 项目封面 / 作品图共用）。
 * 上传成功后直接把返回的站内地址填进字段，和手填 URL 走同一条数据通路。
 */
export function ImageUrlField({ value, onChange, placeholder = 'https://' }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(withBase('/api/uploads'), { method: 'POST', body: form });
      const body = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (!res.ok || !body?.url) throw new Error(body?.message ?? `上传失败（${res.status}）`);
      onChange(body.url);
      toast('图片已上传');
    } catch (e) {
      toast(e instanceof Error ? e.message : '上传失败');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={f.imageRow}>
      <input className={s.input} type="url" placeholder={placeholder} maxLength={500} value={value} onChange={(ev) => onChange(ev.target.value)} />
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className={f.fileInput}
        aria-label="上传图片"
        onChange={(ev) => void onFile(ev.target.files?.[0])}
      />
      <button type="button" className={f.uploadBtn} disabled={uploading} onClick={() => inputRef.current?.click()}>
        <Icon name="upload" size={13} />
        {uploading ? '上传中…' : '上传'}
      </button>
    </div>
  );
}
