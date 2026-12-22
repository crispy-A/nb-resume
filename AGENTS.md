## 提交与推送约定

- 每次功能修改完成后都要在本地做一次提交（`git commit`），保持工作区干净、改动可追溯。
- 提交只保存在本地，**不要推送**；只有用户明确要求推送时才执行 `git push`。
- 改动较大时建议按功能拆成多次提交，每次提交只包含同一件事的改动。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
