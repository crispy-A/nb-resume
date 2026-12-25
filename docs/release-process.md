---
title: 发版流程（121.199.58.143）
updated: 2026-12-22
status: active
---

# 发版流程（目标服务器 121.199.58.143）

本文记录 ResuMate 线上实例（`http://121.199.58.143/nbResume`）的部署形态与每次发版的标准步骤。2026-12-22 首次部署、同日 PDF 补装与 `start.sh` / `stop.sh` 上线均按此流程完成并验收。

## 线上形态

| 项 | 值 |
|---|---|
| 服务器 | `121.199.58.143`，Alibaba Cloud Linux 4（2 vCPU / **1.6GB 内存 + 4GB swap**），SSH 用 `root` + 密钥 `~/.ssh/crispy-2026.pem` |
| 访问地址 | `http://121.199.58.143/nbResume`（nginx 80 端口子路径，`/` 仍是同机另一个站点，不要动） |
| 代码 | `/data/nb-resume`（`https://github.com/crispy-A/nb-resume.git` 的 clone，master） |
| 进程管理 | **systemd 单元 `nb-resume`**（`/etc/systemd/system/nb-resume.service`，enabled，`Restart=always`）——**不是 Docker 容器** |
| 启动命令 | `WorkingDirectory=/data/nb-resume/.next/standalone` → `/root/.nvm/versions/node/v24.22.3/bin/node server.js`，只监听 `127.0.0.1:3210` |
| 单元环境变量 | `NODE_ENV=production`、`PORT=3210`、`HOSTNAME=127.0.0.1`、`NEXT_PUBLIC_BASE_PATH=/nbResume`、`SITE_URL=http://121.199.58.143`、`INTERNAL_BASE_URL=http://127.0.0.1:3210`、`DATABASE_PATH=/data/nb-resume/data/resumes.db`、`AUTH_KEY_PATH=/data/nb-resume/data/auth-key.json`、`TZ=Asia/Shanghai`、`PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome-stable`、`NEXT_TELEMETRY_DISABLED=1` |
| 单元 drop-in | `/etc/systemd/system/nb-resume.service.d/exit.conf`：`SuccessExitStatus=143`（node 收 SIGTERM 退出码 143，不加则 `stop` 后状态显示 `failed`） |
| 反向代理 | nginx 1.30.7，`/etc/nginx/conf.d/crispy-a.conf` 里 `location = /nbResume` 与 `location /nbResume/` 都 `proxy_pass http://127.0.0.1:3210;`（**末尾不带 `/`**，完整前缀原样传给应用；**不能**写成 `return 301 /nbResume/`，会与 Next 的 `/nbResume/ → 308 → /nbResume` 形成死循环） |
| 数据目录 | `/data/nb-resume/data/`（在仓库目录内、被 `.gitignore` 的 `/data/` 忽略，`git pull` 不会动它）：`resumes.db`（含 `-wal` / `-shm`）、`auth-key.json`（项目密钥，**凭证，不要打印/提交/删除**）、`uploads/`、`pdf/`。`/data/nb-resume/.next/standalone/data` 软链到它 |
| 构建方式 | **本地 Windows 构建 + 上传产物**（见下）；部署时解包到 `/data/nb-resume/.next/standalone` |
| PDF 运行时 | 宿主已装 Google Chrome 159（`/usr/bin/google-chrome-stable`，`/usr/bin/google-chrome` 为软链）+ 运行库 + Noto CJK 字体（`google-noto-sans-cjk-sc-fonts` / `google-noto-serif-cjk-sc-fonts`）；缺任一项 PDF 接口返回 503 |
| 运维脚本 | 仓库根 `start.sh` / `stop.sh`（随 `git pull` 到 `/data/nb-resume`）；部署文件集中在 `/data/nb-resume/deploy/`：`deploy.sh`（部署脚本）+ `standalone.tgz`（最近一次上传的发布包），不进 git（`.gitignore` 已忽略 `/deploy/`） |

> 线上所有 nb-resume 相关文件都收敛在 `/data/nb-resume/` 一个目录里：仓库代码 + `.next/standalone`（运行时）+ `data/`（持久化数据）+ `deploy/`（发布包与部署脚本）。`/data` 下其余目录（`crispy-A/`、`tools/`、`workbuddy2api*/`）属于同机其它项目。

**为什么不在服务器上构建**：1.6GB 内存 + swap 下 Turbopack 会疯狂换页（实测 `next-build` 跑 18 分钟只消耗约 75 秒 CPU），所以发版固定为「本地构建 → 上传 `standalone.tgz` → 服务器解包重启」。

**子路径常量**：构建与运行时都必须 `NEXT_PUBLIC_BASE_PATH=/nbResume`。忘带的后果是静态资源/接口打到根路径（被同机 `/` 站点接走）→ 线上白屏或 404。验收时确认首页资源引用都带 `/nbResume/_next/` 前缀。

## 发版步骤

### 1. 本地验证、提交并推送

```bash
cd D:/crispy/nb-resume
git checkout master && git pull
npm run typecheck && npm run lint && npm test
git add -A && git commit -m "..." && git push origin master
```

服务器上的 `/data/nb-resume/deploy/deploy.sh` 会先 `git pull --ff-only` 同步仓库代码和 `start.sh` / `stop.sh`，所以**代码必须先推到 `origin/master` 再发版**。

### 2. 本地构建并打包 standalone

```bash
# 构建（约 1~2 分钟）。会覆盖本地 .next：
# 若本机 3000 端口的 dev / 预览还在跑，先停掉，或改用临时副本构建
NEXT_PUBLIC_BASE_PATH=/nbResume npm run build

# 组装 standalone（next build 不会自动带 static、migrations 与 public）
cp -r .next/static .next/standalone/.next/static
mkdir -p .next/standalone/db && cp -r db/migrations .next/standalone/db/migrations
# 静态资源（如历史兜底校徽 public/school-logos/neu.png）：standalone 不会自动带 public/
cp -r public .next/standalone/public

cd .next/standalone
# better-sqlite3 自带全平台预编译，只保留 linux（减小体积）
find node_modules/better-sqlite3/prebuilds -type f ! -name 'linux-*' -delete
# 不打包 data（服务器上是软链）和 .env
tar --exclude=./data --exclude=./.env -czf ../standalone.tgz .
```

产物约 18~19MB。

### 3. 上传并在服务器部署

```bash
scp -i C:/Users/24906/.ssh/crispy-2026.pem .next/standalone.tgz root@121.199.58.143:/data/nb-resume/deploy/standalone.tgz
ssh -i C:/Users/24906/.ssh/crispy-2026.pem root@121.199.58.143 'bash /data/nb-resume/deploy/deploy.sh'
```

`deploy.sh` 依次做：

1. `cd /data/nb-resume && git pull --ff-only`（同步仓库 / 脚本；失败会忽略，可手动重试）；
2. 清空并解包 `/data/nb-resume/deploy/standalone.tgz` 到 `/data/nb-resume/.next/standalone`；
3. 修 Windows 构建的绝对软链：`.next/node_modules/better-sqlite3-<hash>`、`puppeteer-core-<hash>` 重新指向相对路径 `../../node_modules/<pkg>`（不修会 500 `Cannot find module 'better-sqlite3-<hash>'`）；
4. 用服务器上 `npm ci` 装的 Linux 版 `sharp` / `@img` 覆盖产物里的 `node_modules/sharp`、`node_modules/@img`（Windows 构建只有 `@img/sharp-win32-x64`）；
5. 重建 `/data/nb-resume/.next/standalone/data` → `/data/nb-resume/data` 软链；
6. `systemctl restart nb-resume`，并 `curl` 本机 `/nbResume/api/health`。

### 4. 验收

```bash
curl -s http://121.199.58.143/nbResume/api/health          # {"ok":true,"db":"ok","auth":{"required":true,"claimed":true}}
curl -s -o /dev/null -w '%{http_code}\n' http://121.199.58.143/nbResume    # 200
curl -s -o /dev/null -w '%{http_code}\n' http://121.199.58.143/nbResume/admin  # 307 → /nbResume/?start=1&next=%2Fadmin
ssh -i C:/Users/24906/.ssh/crispy-2026.pem root@121.199.58.143 'cd /data/nb-resume && ./stop.sh --status'
```

- 改了 PDF 相关代码：登录后在页面里实际下载一次 PDF（或看 `journalctl -u nb-resume -n 50` 有无 `[pdf] 生成失败`）。实测正常：未登录 307；登录后首次 200、`%PDF-1.4`、约 910KB、冷启动几秒到十几秒；二次命中缓存 0s。宿主 Hermes agent 偶发把 load 拉到 10+ 时冷启动会到 20~30s，属机器争用。
- 首页资源带前缀自检：`curl -s http://121.199.58.143/nbResume | grep -o '/nbResume/_next/' | wc -l` 应大于 0。

### 快捷情况：只改了不进构建产物的文件

如只改 `docs/`、`README.md`、`start.sh`、`stop.sh`、`AGENTS.md`，不需要重新构建上传，服务器上同步仓库即可：

```bash
ssh -i C:/Users/24906/.ssh/crispy-2026.pem root@121.199.58.143 'cd /data/nb-resume && git fetch origin && git merge --ff-only origin/master'
```

## 改动类型与对应动作

| 改动类型 | 需要做什么 |
|---|---|
| 只改文档 / `start.sh` / `stop.sh` | 推到 `origin/master` 后在服务器 `git fetch origin && git merge --ff-only origin/master`（或等下个版本一起发） |
| 应用代码（`app/` `components/` `lib/` `proxy.ts` `next.config.ts` 等） | 走完整 1~4 步 |
| `db/schema.ts` | 本地 `npm run db:generate` 生成 `db/migrations` 并提交（随构建产物带上）；迁移在服务启动时自动执行（幂等）。**发版前先备份数据目录** |
| `package.json` 依赖（尤其 `sharp` / `better-sqlite3` / `puppeteer-core`） | 服务器追加一次 `cd /data/nb-resume && npm ci --ignore-scripts --registry=https://registry.npmmirror.com`（`sharp` / `@img` 从服务器这份拷进产物），再走完整流程 |
| nginx / systemd 单元变更（只在服务器上） | 改前先备份（`cp /etc/nginx/conf.d/crispy-a.conf /etc/nginx/conf.d/crispy-a.conf.bak.$(date +%Y%m%d_%H%M%S)`）；改完 `nginx -t && systemctl reload nginx` 或 `systemctl daemon-reload`。注意 ssh 里 unquoted heredoc 会展开 `$host` 等变量，写 nginx 配置用 `<<'EOF'` |
| 忘了带 `NEXT_PUBLIC_BASE_PATH=/nbResume` 构建 | 不要发；重打并确认首页资源带 `/nbResume/_next/` 前缀 |

## 备份与回滚

```bash
# 发版前备份数据（resumes.db、uploads、pdf、auth-key.json；auth-key 是凭证，妥善保管）
ssh -i C:/Users/24906/.ssh/crispy-2026.pem root@121.199.58.143 \
  'mkdir -p /data/nb-resume/deploy/backups && tar czf /data/nb-resume/deploy/backups/nb-resume-data-$(date +%F-%H%M).tgz -C /data/nb-resume data'
```

- 当前回滚方式：本地 `git revert` 后重新走一遍发版流程。
- 建议（尚未自动化）：上传时先传 `/data/nb-resume/deploy/standalone.new.tgz`，部署脚本先把当前 `standalone.tgz` 保留为 `standalone.prev.tgz` 再替换；回滚 = 解包 `prev` 包 + `systemctl restart nb-resume`。

## 已知坑与排查

- **服务器 `git pull` 偶尔 35s 超时**（GitHub 443 抖动）：重试，或 `git fetch origin` 后再 `git merge --ff-only origin/master`。
- **SSH 22 偶发连接超时**：重试即可。
- **Windows 构建产物**：绝对软链 + win32 版 sharp 两个坑都由 `deploy.sh` 处理，不要绕过脚本手工解包。
- **`.sh` 行尾**：`.gitattributes` 固定 `*.sh text eol=lf`。Windows 本地 `core.autocrlf=true`，若不固定，提交进 git 的 CRLF 会让 Linux 上 shebang 报 `bash\r: No such file or directory`。
- **PDF 返回 503**：检查 systemd 单元里的 `PUPPETEER_EXECUTABLE_PATH`、`ldd /opt/google/chrome/chrome | grep "not found"`（应为空）、`fc-list | grep -ci "noto.*cjk"`（应 > 0）、`journalctl -u nb-resume -n 50`。
- **`./stop.sh --status` 看的是 systemd 服务状态**（服务器没有容器）：输出运行方式、active/inactive、MainPID、端口 / basePath、启动时间、健康检查、最近 5 行日志。
- **`curl -o /dev/null -w '%{size_download}'` 对分块响应可能显示 0B**：验大小用 `curl -s URL | wc -c`。
- **首次领取密钥**：新实例（或删掉 `auth-key.json` 重启后）`auth.claimed=false`，由用户在首页点 START 领取并保存密钥；不要代领。线上当前 `claimed=true`。

## 首次部署 / PDF 补装记录（2026-12-22）

- 首次部署：clone 到 `/data/nb-resume` → 本地构建（`a4a2fc1` 引入 `NEXT_PUBLIC_BASE_PATH` 支持）→ 上传解包 → systemd 单元 + nginx 两段 location → 公网验收（`/nbResume` 200、资源前缀 19 个 / 裸路径 0 个、`/nbResume/` → 308 → `/nbResume`、`/nbResume/admin` 307、`/nbResume/api/resumes` 401、robots/sitemap 带前缀、`/nbResume/_next/image` 200）。
- PDF：`dnf install google-noto-sans-cjk-sc-fonts google-noto-serif-cjk-sc-fonts`；下载 `https://dl.google.com/linux/direct/google-chrome-stable_current_x86_64.rpm`（`dnf install` 因缺 `liberation-fonts` 虚拟包失败，改 `rpm -Uvh --nodeps`），按 `ldd` 缺失补装 `libX11 libXcomposite libXdamage libXext libXfixes libXrandr alsa-lib atk at-spi2-atk at-spi2-core cairo cups-libs mesa-libgbm pango libxcb`；单元加 `PUPPETEER_EXECUTABLE_PATH=/usr/bin/google-chrome-stable`；`lib/resume/pdf.ts` 启动超时放宽到 60s。端到端实测：未登录 307、登录首次 200 `%PDF-1.4` 910119B 17s、二次 0s、PDF 内嵌字体 `NotoSerifSC`。
- 运维脚本：`start.sh` / `stop.sh` 上线（`29ed340`）；本机 git-bash 回退模式（nohup + `.run/`）与服务器 systemd 模式均实测通过。
- 目录收敛（2026-12-24）：线上所有 nb-resume 文件收敛到 `/data/nb-resume/` 一个目录——数据目录 `/data/nb-resume-data` → `/data/nb-resume/data`；发布包 `/data/standalone.tgz` → `/data/nb-resume/deploy/standalone.tgz`；部署脚本 `/data/deploy-nb-resume.sh` → `/data/nb-resume/deploy/deploy.sh`（也同步改了 systemd 单元里的 `DATABASE_PATH` / `AUTH_KEY_PATH`）；删除安装日志 `/data/chrome-install.log`。
