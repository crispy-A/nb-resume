import { Suspense } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireAdminPage } from '@/lib/auth/guard';
import { getResumeBySlug } from '@/lib/resume/repo';
import { normalizeTypography } from '@/lib/resume/typography';
import { Sheet } from '@/components/resume/sheet';
import s from './pdf-render.module.css';

/**
 * 仅服务端 PDF 生成器使用的内部纸面模板（无工具栏、无用户入口）。
 * 与编辑器 A4 预览共用 Sheet；只渲染当前已保存内容，不参与 SEO。
 * 需要管理会话（服务端生成器会带上自己签发的会话 Cookie）。
 */
export const metadata: Metadata = {
  title: 'PDF 纸面',
  robots: { index: false, follow: false },
};

export default function PdfRenderPage({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <main className={s.page}>
      <Suspense fallback={null}>
        <PdfPaper params={params} />
      </Suspense>
    </main>
  );
}

async function PdfPaper({ params }: { params: Promise<{ slug: string }> }) {
  await requireAdminPage();
  const { slug } = await params;
  const resume = await getResumeBySlug(slug);
  if (!resume) notFound();
  // @page 的 margin 不能用 CSS 变量：按这份简历的「页边距」设置（4–20mm，Zod 已校验）在这里 SSR 注入。
  // 位置在字体 / 纸面样式之后，覆盖 pdf-render.module.css 里只声明 size 的 @page。
  const margin = normalizeTypography(resume.typography).pageMargin;
  return (
    <div className={s.paper}>
      <style>{`@page { margin: ${margin}mm; }`}</style>
      <Sheet content={resume.content} layout={resume.layout} typography={resume.typography} />
    </div>
  );
}
