# ResuMate · 模块化简历

面向互联网行业的简历编辑与展示工具，**自托管、单用户**：每个人部署自己的实例，数据在自己的服务器上。一份 JSON 数据源，三种呈现：编辑器实时预览、公开展示页、A4 打印页。

## 快速开始（本地开发）

```bash
npm install
cp .env.example .env        # 只需要 DATABASE_PATH；ADMIN_PASSWORD 在开发环境可以留空
npm run db:seed             # 可选：写入一份已发布的示例简历（slug=kexin）。表结构不用管，服务启动时自动迁移
npm run dev                 # http://localhost:3000
```

第一次打开且库里没有简历时，后台 `/admin` 是首启引导：从示例模板开始 / 从空白开始 / 导入 JSON。装依赖时如果本机没有 Python 和 C++ 工具链而报 `node-gyp` 错误，加 `--ignore-scripts` 即可（better-sqlite3 自带预编译二进制，npm ≥ 11 会多此一举地触发源码编译，见 Dockerfile 里的说明）。

| 路由 | 说明 | 访问 |
|---|---|---|
| `/` | 站点首页：只有一份已发布的简历时直接跳到它，多份则是索引页 | 公开 |
| `/admin` | 后台：简历列表（含发布状态）、新建、导入 JSON、退出登录；一份简历都没有时是首启引导 | 需登录 |
| `/edit/[id]` | 编辑器（左栏模块导航 / 中栏编辑 / 右栏 A4 预览），顶栏「发布」 | 需登录 |
| `/r/[slug]` | 展示页（可切换主题），只显示**已发布**的版本 | 公开 |
| `/r/[slug]?draft=1` | 草稿预览：看编辑中、还没发布的样子 | 需登录 |
| `/r/[slug]/resume.pdf` | 已发布简历的 PDF，点一下直接下载 | 公开 |
| `/r/[slug]/print` | 打印页（同样加 `?draft=1` 预览草稿） | 公开 |
| `/api/uploads/<name>` | 上传的图片（头像 / 封面 / 作品图） | 公开读，上传需登录 |
| `/robots.txt` · `/sitemap.xml` | 搜索引擎用 | 公开 |
| `/login` | 输入管理口令 | 公开 |
| `/api/health` | 探活与部署自检（含数据库、口令配置状态） | 公开 |

其余 `/api/*` 全部需要登录。

## 草稿与发布

编辑器里改的是**草稿**，展示页和打印页读的是**最近一次发布的快照**：

- 新建的简历默认未发布，对外是 404；点顶栏「发布」后才可见。之后每次改动都会提示「有未发布的修改」，按钮变成「发布修改」。
- 没发布的改动不会漏给访客：想先看效果，用「预览草稿」（`?draft=1`，需要登录，页面底部有提示条）。
- **发布只针对内容**。标题和主题属于外观，改动即时生效，不需要发布。
- 发布带的是编辑器当前的内容（而不是读库），所以自动保存防抖里的最后几个字也在里面；发布请求和自动保存走同一条串行队列，不会互相覆盖。
- 把内容改回和已发布版本一样，提示会自动消失（两边都过同一个 schema 再比较）。
- 从旧版本升级：加发布功能之前就存在的简历，迁移时会自动回填为"已发布"，对外可见性不变。
- 导出文件里带发布快照，导入到新实例后保持已发布，不用再点一次。

## PDF 导出

- **真 PDF，不是打印对话框**：发布时用无头 Chromium 打开自己的打印页（`/r/[slug]/print`），按页面里的 `@page A4 / 12mm` 与 `--s: 1.7` 直接出纸，和"浏览器另存为 PDF"是同一套排版。
- 访客在展示页点「简历 PDF」拿到的是 `/r/[slug]/resume.pdf`（`Content-Disposition: attachment`），微信内置浏览器里也能直接打开下载。
- 生成是**尽力而为**：发布接口先返回，PDF 在后台生成（`after()`）；访客下载时如果文件缺失或比发布版本旧，就地再生成一次（同一份简历并发请求只渲染一次）。生成失败不影响发布，下载会返回 503 并提示改用打印页。
- 文件落在 `data/pdf/`（和数据库同一个数据卷），丢了能重新生成。
- 中文依赖字体：Docker 镜像里装了 `fonts-noto-cjk` 与系统 `chromium`（`PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium`）；本机开发不设这个变量时自动找 Edge / Chrome。
- 代价：镜像是 ~900MB（Chromium + 中文字体）；容器里 Chromium 以 `--no-sandbox` 运行（非 root、无 user namespace）。

## SEO

- 每个展示页输出 `<title>` / description / canonical / OpenGraph / Twitter Card，外加 schema.org `Person` 结构化数据（姓名、职位、简介、头像、社交链接、技能）。草稿预览一律 `noindex` 且不输出结构化数据。
- `/robots.txt` 放行公开页、屏蔽 `/admin`、`/edit/`、`/api/`，并指向 sitemap；`/sitemap.xml` 只列首页和**已发布**的简历。
- 部署到正式域名时设置 `SITE_URL=https://your.domain`，canonical / OpenGraph / sitemap 都以它为准；不设则按 `http://localhost:3000` 处理。
- 没有生成 OpenGraph 缩略图：satori 需要一份完整的中文 TTF（~16MB）内置进仓库，暂不做；社交平台会退回到页面标题与摘要。

## 图片上传

- 编辑器里头像、项目封面、作品图三处可以直接上传（也仍然支持手填 URL）。
- 服务端按文件头识别 PNG / JPEG / WebP / GIF，**明确不支持 SVG**（可能夹带脚本）；单张上限 4MB；文件名是随机十六进制，不含用户输入，没有路径穿越面。
- 文件存在 `data/uploads/`（同一个数据卷），通过 `/api/uploads/<name>` 公开读取，长期缓存。
- 注意：导出 JSON 里存的是站内相对地址（`/api/uploads/...`），换实例时要连 `data/uploads/` 一起搬，否则图片链接会断。

## 纸面版式

版式（文档结构）与主题（配色 / 字体）解耦，4 套版式可自由组合：

| 版式 | 特点 |
|---|---|
| `classic` 经典单栏 | 默认；信息密度均衡，小节用分隔线 |
| `twoColumn` 双栏经典 | 主栏写教育 / 经历 / 项目，侧栏放联系方式、技能、证书、语言 |
| `minimal` 极简单栏 | 去掉头像、装饰与章节导航，只留文字与细线 |
| `academic` 学术 CV | 衬线字体、小节编号、居中页眉，适合科研与教职 |

- 编辑器的 A4 预览、打印页、服务端 PDF 用的是**同一个 `Sheet` 组件**，不会出现三套模板对不上。
- 展示页按同一套分区规则呈现：双栏时技能 / 证书 / 语言进右侧栏；极简 / 学术 CV 会切换对应的排版与留白。
- 版式和主题一样属于**外观**：改动即时保存、对访客马上生效，不需要重新发布（发布只管内容）。
- PDF 在发布时生成；之后换版式 / 主题 / 标题会改 `updatedAt`，访客下次下载时发现 PDF 比它旧就自动重生成，不会下到旧版式的纸。

## 访问控制

没有账号体系，只有一个管理口令 `ADMIN_PASSWORD`（环境变量）：

- 会话是一个 HttpOnly 的签名 cookie（`<过期时间>.<HMAC>`，7 天），签名密钥由口令派生——**改口令即让所有已登录会话失效**，不需要额外的 secret 或会话存储。
- 两道闸：`proxy.ts` 做乐观拦截（未登录的页面跳 `/login?next=…`，接口回 401，跨站 Origin 的写请求回 403）；每个 Route Handler 和后台页面在贴近数据的地方再校验一次（`lib/auth/guard.ts`），matcher 配错也不会漏数据。
- 登录接口按来源 IP 限速（15 分钟 10 次失败），另有一个全局桶兜底；状态在进程内存里，重启清零。真正的暴力破解防护应放在反向代理层（nginx `limit_req` / fail2ban）。
- **生产环境（`next start` / Docker）没设 `ADMIN_PASSWORD` 时"失败即关闭"**：后台与写接口一律拒绝，登录页会给出配置指引；开发环境（`next dev`）留空则免登录。
- 经反向代理做 HTTPS 终止时，请求头 `x-forwarded-proto: https` 会让会话 cookie 带上 `Secure`。

## 导入 / 导出

- 编辑器顶栏「导出 JSON」下载整份简历（`<slug>.resumate.json`：`{ format, version, exportedAt, resume, published }`），用来备份或搬家；已发布快照也在里面。
- 后台「导入 JSON」把文件变成一份**新**简历（永不覆盖已有的）；slug 被占用时自动换一个。也接受裸的 Resume 对象；旧格式（子项目之前的平铺 `bullets`）和没有发布快照的旧导出文件都能导入。
- 备份 = 备份数据库文件（见下）。

## 部署（Docker + SQLite）

```bash
export ADMIN_PASSWORD='一串足够长的口令'
docker compose up -d --build     # http://localhost:3000；数据卷挂在 ./data
```

- 镜像是多阶段构建的 standalone 产物（`.next/standalone` + `public` + `.next/static` + `db/migrations`），以非 root 用户运行，内置健康检查；运行镜像里另装了 chromium 与 Noto CJK 字体用于 PDF 导出（约 900MB）。
- **启动即迁移**：`instrumentation.ts` 在服务开始处理请求前把 `db/migrations` 里未应用的迁移跑一遍（幂等）；`next build` 阶段不碰数据库，所以构建机不需要数据卷，`ADMIN_PASSWORD` 也是运行时才读。
- 环境变量：`ADMIN_PASSWORD`（必填）、`DATABASE_PATH`（默认 `/app/data/resumes.db`）、`PORT` / `HOSTNAME`、`TZ`（后台里"更新于 / 发布于"按时区显示，compose 默认 `Asia/Shanghai`）、`SITE_URL`（正式域名，见 SEO）。镜像里已设 `PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium`；PDF 与上传的图片固定落在数据卷的 `data/pdf`、`data/uploads`。
- 前面建议挂一层反向代理（nginx / Caddy）做 TLS 与请求限制。应用已带 `X-Accel-Buffering: no`，nginx 不用额外关缓冲；展示页是流式渲染的。
- 备份：`data/` 目录（`resumes.db` 及其 `-wal` / `-shm`，以及 `uploads/` 图片和 `pdf/` 里生成的 PDF）。升级镜像后首次启动会自动跑迁移。

不用 Docker 时等价的三步：`npm run build`，把 `public/`、`.next/static/`、`db/migrations/` 拷进 `.next/standalone/`，然后 `ADMIN_PASSWORD=… node .next/standalone/server.js`（或直接 `next start`）。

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

模块级操作：拖拽排序、显示 / 隐藏、重命名、删除，都可用 Ctrl+Z 撤销；同一模块内停顿不超过 1s 的连续编辑算一步。编辑后 800ms 自动保存（请求串行，不会乱序覆盖）。

必填字段为空的条目（如刚点「添加一条」还没填公司名）**可以正常保存**，编辑器会标「N 处未完善」并在字段下提示；这些条目不进预览 / 展示页 / 打印页，填好即自动出现。链接没写协议头（`github.com/me`）会在展示时自动补 `https://`；协议头只放行 `http` / `https` / `mailto` / `tel`，其余（如 `javascript:`）不渲染。

## 目录

```
proxy.ts                后台访问控制（乐观拦截：页面跳转 / 接口 401 / 跨站写请求 403）
instrumentation.ts      服务启动钩子：跑迁移、提醒口令配置
app/
  page.tsx              站点首页（公开：唯一的已发布简历直接跳转，否则索引）
  admin/                后台：简历列表、新建、导入、首启引导（onboarding.tsx）
  login/                登录页
  edit/[id]/            编辑器页
  r/[slug]/             展示页 + print/ 打印页（?draft=1 草稿预览）
  error.tsx · global-error.tsx · not-found.tsx   错误 / 404 兜底
  api/resumes/          需登录：GET 列表 / POST 新建；[id] GET / PATCH / DELETE；[id]/publish 发布；[id]/export 导出；import 导入
  api/uploads/          图片上传（POST 需登录）与公开读取（GET）
  r/[slug]/resume.pdf/  已发布简历的 PDF 下载（服务端 Chromium 生成，懒生成兜底）
  robots.ts · sitemap.ts  搜索引擎入口（SITE_URL 决定绝对地址）
  api/auth/             login / logout
  api/health/           探活（公开）
components/
  editor/               编辑器（模块导航、10 种编辑器、主题选择）
  resume/sheet.tsx      A4 纸面（预览与打印共用）
  showcase/             展示页（动效、主题切换）
  auth/                 退出登录
  ui/                   Icon、表单控件、Toast
lib/auth/               session（令牌、口令校验）· throttle（登录限速）· guard（请求期校验）
lib/resume/
  schema.ts             所有类型、Zod schema、模块元信息、要点分析器
  render.ts             ResumeContent → Block IR（三种视图共用）
  editor.ts             useEditor：reducer、undo/redo、自动保存与发布（同一条串行队列）
  repo.ts               数据访问（草稿 / 已发布快照；读操作经 io() 排除出构建期预渲染）
  pdf.ts                服务端生成 PDF（无头浏览器 + 打印页）
  seo.ts                展示页的结构化数据（schema.org Person）
  uploads.ts            图片上传：文件头识别、文件名规则
  portable.ts           导出 / 导入格式
  default-content.ts    新建简历的模板（示例 sample / 空白 blank）
db/                     Drizzle schema + migrations + migrate.ts
tests/                  node:test 单元 / 集成测试（npm test）
scripts/
  seed.ts               写入示例简历
  smoke.mjs             端到端冒烟（headless 浏览器，见下）
  check-encoding / fix-mojibake / README.md   编码事故相关工具与约定
Dockerfile · docker-compose.yml · .github/workflows/ci.yml
data/resumes.db         SQLite（已 gitignore）
```

## 数据库

SQLite 文件位于 `data/resumes.db`，路径由 `.env` 的 `DATABASE_PATH` 控制（复制 `.env.example`）。

```bash
npm run db:generate    # 修改 db/schema.ts 后生成迁移
npm run db:seed        # 执行迁移（幂等）+ 无简历时写入示例
npm run db:studio      # Drizzle Studio 查看数据
```

迁移在服务启动时自动应用（开发与生产都是），不需要手动跑。Schema 用 Drizzle 定义，迁移到 PostgreSQL 只需换 driver 和 `drizzle.config.ts` 的 dialect。

## 测试与 CI

```bash
npm run typecheck
npm run lint           # eslint（next core-web-vitals + typescript）
npm test               # node:test：schema / IR / reducer / 会话 / 导入导出 / 数据访问 / 升级迁移 / 上传与 URL 规范化（临时 SQLite）
npm run smoke          # 端到端：需要一个正在运行的实例
```

`npm run smoke` 用 headless Edge（其它系统用 `SMOKE_BROWSER` 指定浏览器）对一个运行中的实例走一遍：鉴权（未登录跳转、401、跨站 403、登录、退出）→ 新建（未发布不可见）→ 编辑 → 自动保存落库 → 撤销 → 发布 → 访客可见 → 真 PDF 下载 → 再编辑不外泄 → 草稿预览 → 防抖窗口内跳走不丢字 → 上传图片（PNG 通过 / 文本与 SVG 与超大被拒 / 匿名读取）→ 导出 / 导入 → 后台 → 首页 → robots / sitemap / canonical / 结构化数据 → 公开页。它只新建和删除自己创建的 `smoke-*` 简历；目标不是本机地址时要求显式 `SMOKE_ALLOW_REMOTE=1`。

```bash
SMOKE_BASE=http://localhost:3000 ADMIN_PASSWORD=… npm run smoke
SMOKE_SERVER_LOG=/path/to/server.log npm run smoke    # 可选：顺带断言服务端日志里没有 Error
```

浏览器侧完全看不到的错误（比如 Cache Components 下预渲染期读到不稳定值）只会出现在服务端日志里，所以把日志交给 `SMOKE_SERVER_LOG` 一起检查更可靠。

GitHub Actions（`.github/workflows/ci.yml`）在 push / PR 时跑 typecheck → lint → test → build，构建不需要数据库。

改 Next 相关代码前先读 `node_modules/next/dist/docs/`（见 `AGENTS.md`），这一版和旧认知有不少出入（proxy 取代 middleware、错误边界用 `retry()`、`io()` 等）。

## 主题

4 套主题通过 `<html data-theme>` 切换，所有颜色 / 字体 / 阴影走 `app/globals.css` 的 CSS 变量：

| id | 名称 | 风格 |
|---|---|---|
| `editorial` | 编辑部 | 暖白纸感 · 衬线标题 |
| `midnight` | 午夜 | 深色 · 无衬线 |
| `mint` | 薄荷 | 清爽浅绿 · 无衬线 |
| `sakura` | 樱花 | 柔和粉 · 衬线标题 |

新增主题：在 `globals.css` 加 `[data-theme="xxx"]` 块，在 `lib/resume/render.ts` 的 `THEMES` 加一项，`schema.ts` 的 `THEME_IDS` 加 id。

约束：`--fg-3` 用于日期 / 帮助文字等小字，对 `--bg` 与 `--bg-elev` 的对比度都要 ≥ 4.5:1（WCAG AA）。

## 展示页

- 区块**按编辑器里的模块顺序**渲染，标题用模块自己的标题；隐藏或内容为空的模块不渲染。右侧 TOC 同步。
- 项目经历是**横向轮播**：中间卡片最大，两侧缩小变淡；← → / 圆点 / 箭头切换，6s 自动轮播（悬停、聚焦、交互过后、`prefers-reduced-motion` 下不自动播）。点击中间卡片在原位展开详情（子模块、要点、链接），Esc / 点击外部 / 焦点离开面板即收起。
- 经历与项目的「展示页精选」开关：开启的条目排在前面。
- Hero 的「简历 PDF」指向 `/r/[slug]/print`。
- 窄屏（≤1200px）预览、≤760px 模块导航改为顶栏按钮唤出的浮层；可点击的卡片头 / 导航项都是键盘可达的按钮。

## 打印

纸面内所有字号 / 间距写成 `calc(Npx * var(--s))`，预览 `--s: 1`（420px 宽），打印 `--s: 1.7`（A4 满宽，正文约 11pt）。改纸面样式时不要写死 px。

## 已知限制

- 上传的是图片文件本身（存在数据卷里），导出 JSON 只带地址：换实例要连 `data/uploads/` 一起搬。
- `next/font/google` 只内联 CSS，woff2 在运行时从 Google 拉；境内网络下中文字体会回落到系统字体（回退栈见 `globals.css`），要彻底解决需用 `next/font/local` 自托管子集。
- PDF 由服务端 Chromium 生成：容器里必须以 `--no-sandbox` 运行；如果哪天镜像里的 chromium 与字体缺失，下载接口会返回 503（打印页仍可用）。
- 没有生成 OpenGraph 缩略图（需要内置完整中文字体，~16MB）。
- 没有设置 CSP（Next 的内联脚本与行内样式需要 nonce 或放行）。
- 展示页对不存在 / 未发布的 slug 在流式渲染开始后才判定 404，因此可能返回 HTTP 200 + 404 页面（Next.js Cache Components 的预期行为）；404 文案由浏览器渲染，禁用 JS 的爬虫看到的是空壳。
- 后台里的日期按服务端时区显示，浏览器时区不同时可能差一天（容器用 `TZ` 指定）。
- Turbopack 偶发缓存污染导致 CSS Modules 解析为 `undefined`，删 `.next` 重启即可。
