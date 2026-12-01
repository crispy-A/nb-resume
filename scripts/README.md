# scripts/ 目录约定

## 禁止用 PowerShell 读写数据库或调用 JSON API

**事故记录（2026-12-01）**：用 PowerShell `Invoke-WebRequest` 读取 `/api/resumes/:id` 再 `PATCH` 写回，
导致简历 `resume-z5nic` 全部中文变成 mojibake（`李泽昊` → `æ\x9d\x8e\x³½æ\x98\x8a`）。

**根因**：Windows PowerShell 5.1 的 `Invoke-WebRequest` 对没有 `charset` 的 `application/json` 响应
默认按 ISO-8859-1 解码 `.Content`，UTF-8 多字节字符被拆成单个 Latin-1 字符；
之后 `ConvertTo-Json` + `UTF8.GetBytes` 再编码，形成双重编码写回数据库。

**正确做法**：
- 需要读 / 写数据：用 Node 脚本（`fetch` 或 `better-sqlite3`），参考 `scripts/check-encoding.mjs`
- 必须用 PowerShell 时：`[System.Text.Encoding]::UTF8.GetString($response.RawContentStream.ToArray())` 或 `-UseBasicParsing` 后手动按 UTF-8 解码 `RawContentStream`，**不要用 `.Content`**
- 任何对 `data/resumes.db` 的写操作前先 `Copy-Item` 备份

## 已有脚本

| 脚本 | 用途 |
|---|---|
| `seed.ts` | 迁移 + 示例数据 |
| `check-encoding.mjs` | 扫描所有简历字符串是否有 mojibake |
| `fix-mojibake.mjs <slug> [--apply]` | 逆向修复 mojibake（dry-run 优先） |
