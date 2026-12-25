'use client';
/* eslint-disable @next/next/no-img-element -- 预览图可能是外链 / 动态站内地址，不走 next/image 优化管线 */

import { useRef, useState } from 'react';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import { DEFAULT_SCHOOL_LOGO_URL } from '@/lib/resume/schema';
import { isPresetSchoolLogo, resolveSchoolLogo } from '@/lib/resume/school-logo';
import s from '@/components/ui/ui.module.css';
import f from './fields.module.css';

/** 上传图片到 /api/uploads，返回站内地址（带 basePath） */
function useImageUpload(onDone: (url: string) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const pick = () => inputRef.current?.click();
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch(withBase('/api/uploads'), { method: 'POST', body: form });
      const body = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (!res.ok || !body?.url) throw new Error(body?.message ?? `上传失败（${res.status}）`);
      onDone(body.url);
      toast('图片已上传');
    } catch (e) {
      toast(e instanceof Error ? e.message : '上传失败');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };
  return { inputRef, uploading, pick, onFile };
}

/**
 * 个人照片字段（个人信息模块）
 * 上传后写入 basics.avatarUrl；纸面 / PDF 与展示页共用同一个地址。
 * 编辑态预览保持竖版矩形（5:7 比例），不做圆形或装饰。
 */
export function PhotoField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { inputRef, uploading, pick, onFile } = useImageUpload(onChange);
  return (
    <div className={f.photoField} data-photo-field>
      <div className={f.photoPreview} data-photo-preview>
        {value ? <img src={value} alt="个人照片预览" /> : <span>未上传</span>}
      </div>
      <div className={f.photoSide}>
        <div className={f.photoActions}>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className={f.fileInput}
            aria-label="上传个人照片"
            onChange={(ev) => void onFile(ev.target.files?.[0])}
          />
          <button type="button" className={f.uploadBtn} disabled={uploading} onClick={pick}>
            <Icon name="upload" size={13} />
            {uploading ? '上传中…' : value ? '更换照片' : '上传照片'}
          </button>
          {value && (
            <button type="button" className={f.removeBtn} onClick={() => onChange('')}>
              <Icon name="trash" size={13} />
              移除
            </button>
          )}
        </div>
        <input
          className={s.input}
          type="url"
          placeholder="或粘贴图片地址 https://…"
          aria-label="个人照片地址"
          maxLength={500}
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
        />
        <p className={f.photoHint}>建议 5:7 竖版证件照（PNG / JPEG / WebP / GIF，≤4MB）；A4 预览与 PDF 按纯矩形原图比例裁切展示。</p>
      </div>
    </div>
  );
}

/**
 * 校徽字段（教育经历模块）
 * 默认值是东北大学校徽外链；预览 / 纸面 / PDF 渲染时映射到随仓库自托管的镜像文件（见 lib/resume/school-logo.ts）。
 */
export function SchoolLogoField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { inputRef, uploading, pick, onFile } = useImageUpload(onChange);
  const preview = resolveSchoolLogo(value);
  const preset = isPresetSchoolLogo(value);
  return (
    <div className={f.logoField} data-logo-field>
      <div className={f.logoPreview} data-logo-preview>
        {preview ? <img src={preview} alt="校徽预览" /> : <span>无校徽</span>}
      </div>
      <div className={f.logoControls}>
        <div className={f.photoActions}>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className={f.fileInput}
            aria-label="上传校徽"
            onChange={(ev) => void onFile(ev.target.files?.[0])}
          />
          <button type="button" className={f.uploadBtn} disabled={uploading} onClick={pick}>
            <Icon name="upload" size={13} />
            {uploading ? '上传中…' : '上传校徽'}
          </button>
          <button type="button" className={f.uploadBtn} disabled={preset} onClick={() => onChange(DEFAULT_SCHOOL_LOGO_URL)}>
            使用默认校徽
          </button>
          {value && (
            <button type="button" className={f.removeBtn} onClick={() => onChange('')}>
              <Icon name="trash" size={13} />
              清除
            </button>
          )}
        </div>
        <input
          className={s.input}
          type="url"
          placeholder="校徽图片地址"
          aria-label="校徽图片地址"
          maxLength={500}
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
        />
        <p className={f.photoHint}>默认东北大学校徽；建议上传站内图片，外链校徽在 PDF 中可能无法加载。</p>
      </div>
    </div>
  );
}
