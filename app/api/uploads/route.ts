import { writeFile } from 'node:fs/promises';
import { NextRequest, NextResponse } from 'next/server';
import { requireAdminApi } from '@/lib/auth/guard';
import { MAX_UPLOAD_BYTES, MIME_BY_EXT, ensureUploadsDir, sniffImageType, uploadFilePath, uploadName } from '@/lib/uploads';
import { withBase } from '@/lib/base-path';


/**
 * POST /api/uploads  multipart/form-data，字段 file
 * → { url: '/api/uploads/<16hex>.<ext>' }，编辑器把这个地址填进图片字段
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdminApi();
  if (denied) return denied;

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: '缺少文件字段 file' }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'INVALID_INPUT', message: '文件是空的' }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'FILE_TOO_LARGE', message: `图片不能超过 ${MAX_UPLOAD_BYTES / 1024 / 1024}MB` }, { status: 413 });
  }

  const buf = new Uint8Array(await file.arrayBuffer());
  const ext = sniffImageType(buf);
  if (!ext) {
    return NextResponse.json(
      { error: 'UNSUPPORTED_TYPE', message: '只支持 PNG / JPEG / WebP / GIF（不支持 SVG：可能夹带脚本）' },
      { status: 415 },
    );
  }

  ensureUploadsDir();
  const name = uploadName(ext);
  await writeFile(uploadFilePath(name), buf);
  // 返回的地址带 basePath（子路径部署时存进简历的图片链接可以直接被 <img>/PDF 使用）；根部署时就是 /api/uploads/...
  return NextResponse.json({ url: withBase(`/api/uploads/${name}`), name, bytes: buf.length, type: MIME_BY_EXT[ext] }, { status: 201 });
}
