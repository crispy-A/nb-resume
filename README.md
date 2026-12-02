# ResuMate · 模块化简历

面向互联网行业的简历编辑与展示工具。一份 JSON 数据源，三种呈现：编辑器实时预览、公开展示页、A4 打印页。

## 快速开始

```bash
npm install
npm run db:seed   # 首次：建表 + 写入示例简历（slug=kexin）
npm run dev       # http://localhost:3000
```

- `/` 简历列表
- `/edit/[id]` 编辑器（左栏模块导航 / 中栏编辑 / 右栏 A4 预览）
- `/r/[slug]` 展示页（可切换主题）
- `/r/[slug]/print` 打印 / 导出 PDF

## 技术栈

Next.js 16（App Router · Cache Components · Turbopack）· React 19 · TypeScript · SQLite（better-sqlite3 + Drizzle）· Zod · CSS Modules

## 模块类型

| 类型 | 说明 | 单例 |
|---|---|---|
| `basics` | 姓名、头衔、简介、联系方式、求职状态、Hero 轮播头衔 | ✓ |
| `about` | 自我评价 + 性格标签 | ✓ |
| `education` | 学校、学位、专业、GPA、课程 | ✓ |
| `experience` | 实习 / 工作经历，要点实时检测（动词开头 · 量化 · 长度） | ✓ |
| `projects` | 项目、技术栈、链接、封面、可设精选 | ✓ |
| `skills` | 分组技能，可选 1–5 星等级 | ✓ |
| `credentials` | 证书与荣誉 | ✓ |
| `languages` | 语言能力 | ✓ |
| `portfolio` | 作品集图片 | ✓ |
| `custom` | 自由命名，可多个（校园经历 / 开源贡献等） | ✗ |

模块级操作：拖拽排序、显示 / 隐藏、重命名、删除（Ctrl+Z 可撤销）。编辑后 800ms 自动保存。

必填字段为空的条目（如刚点「添加一条」还没填公司名）**可以正常保存**，编辑器会标「N 处未完善」并在字段下提示；这些条目不进预览 / 展示页 / 打印页，填好即自动出现。链接没写协议头（`github.com/me`）会在展示时自动补 `https://`。

## 目录

```
app/                    路由
  api/resumes/          GET 列表 / POST 新建；[id] GET / PATCH / DELETE
  edit/[id]/            编辑器页
  r/[slug]/             展示页 + print/ 打印页
components/
  editor/               编辑器（模块导航、10 种编辑器、主题选择）
  resume/sheet.tsx      A4 纸面（预览与打印共用）
  showcase/             展示页（动效、主题切换）
  ui/                   Icon、表单控件、Toast
db/                     Drizzle schema + migrations
lib/resume/
  schema.ts             所有类型、Zod schema、模块元信息、要点分析器
  render.ts             ResumeContent → Block IR（三种视图共用）
  editor.ts             useEditor：reducer、undo/redo、自动保存
  repo.ts               数据访问
  default-content.ts    新建简历的默认模板
scripts/seed.ts         迁移 + 示例数据
data/resumes.db         SQLite（已 gitignore）
```

## 数据库

SQLite 文件位于 `data/resumes.db`，路径由 `.env` 的 `DATABASE_PATH` 控制（复制 `.env.example`）。

```bash
npm run db:generate    # 修改 db/schema.ts 后生成迁移
npm run db:seed        # 执行迁移（幂等；无数据时写入示例）
npm run db:studio      # Drizzle Studio 查看数据
```

Schema 用 Drizzle 定义，迁移到 PostgreSQL 只需换 driver 和 `drizzle.config.ts` 的 dialect。

## 主题

4 套主题通过 `<html data-theme>` 切换，所有颜色 / 字体 / 阴影走 `app/globals.css` 的 CSS 变量：

| id | 名称 | 风格 |
|---|---|---|
| `editorial` | 编辑部 | 暖白纸感 · 衬线标题 |
| `midnight` | 午夜 | 深色 · 无衬线 |
| `mint` | 薄荷 | 清爽浅绿 · 无衬线 |
| `sakura` | 樱花 | 柔和粉 · 衬线标题 |

新增主题：在 `globals.css` 加 `[data-theme="xxx"]` 块，在 `lib/resume/render.ts` 的 `THEMES` 加一项，`schema.ts` 的 `THEME_IDS` 加 id。

## 已知限制

- 单用户模式，无登录。
- 头像 / 封面 / 作品图用原生 `<img>` 加载任意外部 URL，未走 `next/image` 优化。
- 展示页对不存在的 slug 返回 HTTP 200 + 客户端 404 页（Next.js Cache Components 流式渲染的预期行为）。
- A4 预览是连续长纸面（高度至少一页，内容多了随之变长），不模拟分页；分页由打印页按 `@page` 交给浏览器处理。
- Turbopack 偶发缓存污染导致 CSS Modules 解析为 `undefined`，删 `.next` 重启即可。
