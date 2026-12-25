# 赛博薅蛋的鸡窝

公众号读者可以在鸡蛋广场按分类查找资源，打开官网或领取教程。领取后手动点亮，回到「我的鸡窝」查看收集进度、时间和过期记录。站点不核验第三方领取结果。

React、Vite、Tailwind CSS、Radix Dialog 和 Motion 负责界面。Hono 提供同源 API，Better Auth 与 Drizzle 管理身份数据。业务使用参数化 SQL。Cloudflare Workers + D1 和 Node.js + SQLite 共享接口、迁移和登录数据。

- 游客可看详情和教程。登录后可点亮、取消、反馈和修改密码。用户名为 3 至 24 位英文字母、数字或下划线，忽略大小写。密码 10 至 128 位。不收集邮箱，认证库内部使用不可投递的占位地址。没有邮件找回，请使用密码管理器。
- 初始分类为免费 Token、免费云电脑、免费 VPS、免费域名、GitHub。没有快讯和演示资源。每颗鸡蛋有独立分享链接 `/#egg/资源ID`。
- 管理后台可置顶、编辑、下架、软删除、处理失效反馈、调整分类顺序、禁用普通用户、查看记录和导出数据。在「网站设置」配置公告、Logo 与公众号二维码。
- 到期日按北京时间当日结束计算。过期后保留历史点亮，不能新增点亮。已下架或隐藏的内容不计入广场和个人进度，数据库保留关联记录。公开目录允许浏览器缓存 30 秒，私人数据禁止缓存。

## 本地启动

使用 Node.js 24.14+ 和 npm，在项目根目录运行。示例命令使用 Bash。

```sh
npm ci
npm run build
cp -n .env.example .env
openssl rand -hex 32
# 在 .env 中填写上一步生成的 BETTER_AUTH_SECRET
node --env-file=.env api/node.ts
```

打开 http://localhost:3000 注册。数据保存在 data/nest.sqlite，图片在 data/images。开发时可同时启动 npm run dev 并将后台 SITE_URL 设置为 http://localhost:5173，浏览器只通过此地址访问。

管理员必须先自己完成注册，再核实自己账号的 ID。不要按未经核验的用户名授予管理员权限。登录后可在同一浏览器窗口打开 /api/me 查看自己的 user.id。将下方 YOUR_ID 改为这个 ID，在本地运行并刷新页面。

```sh
node --input-type=module -e 'import {DatabaseSync} from "node:sqlite";const db=new DatabaseSync("data/nest.sqlite");console.log(db.prepare("UPDATE user SET admin=1 WHERE id=?").run(process.argv[1]))' YOUR_ID
```

## Cloudflare 部署

1. 在有 Cloudflare 账户授权的环境执行以下命令。在 wrangler.jsonc 中填入新建数据库的 database_id。生产库和开发库请分开使用。

```sh
npm ci
npx wrangler login
npx wrangler d1 create nest
# 替换 database_id 后执行
npx wrangler d1 migrations apply nest --remote
npm run build
npm test
npm run test:worker
```

2. 保留 wrangler.jsonc 中的 `"SITE_URL": "auto"`。Worker 按当前请求的 HTTPS 地址识别站点，使用浏览器登录的写请求必须与该地址同源。创建服务并用 Wrangler 交互式设置随机密钥。第一次发布在设置密钥前无法登录。

```sh
npx wrangler deploy
npx wrangler secret put BETTER_AUTH_SECRET
```

3. 在站点注册并登录，访问 /api/me 核对身份，将下面的 YOUR_ID 替换为自己的 ID。确认仅修改了一行，再刷新并打开管理后台。

```sh
npx wrangler d1 execute nest --remote --command "UPDATE user SET admin=1 WHERE id='YOUR_ID'"
```

4. 打开「管理后台 → 鸡蛋 → 新增鸡蛋」，填写资源名称、简介、领取链接，可补充公众号文章链接。状态默认为草稿，改为「已发布」并保存。用普通用户测试点亮、取消与反馈。
5. 可选自动部署。在 Workers Builds 连接本仓库 main 分支，构建命令填 `npm run build`，部署命令填 `npx wrangler deploy`。确认 database_id 指向目标数据库。数据库变更发布前先加密备份并应用远程迁移。此仓库不附带任何账号权限或生产密钥。

**更换域名**　在 Cloudflare 中将自己的新域名绑定到同一个 Worker，等待 HTTPS 生效后用原账号重新登录。新旧域名分别保存登录状态，账号、权限和点亮记录共用原 D1。无需修改代码、重新部署或更换密钥。只保留自己控制的域名和路由，无需使用的旧入口可解除绑定。外部工具（如 Muse）若要切换地址，需单独核实并更新其 API 基址。若需要固定来源，可将 `SITE_URL` 改为完整 HTTPS 来源（不带路径和末尾斜杠）并重新部署。

在开发机运行 Worker 可用 `npx wrangler d1 migrations apply nest --local`，在 .dev.vars 设置独立 BETTER_AUTH_SECRET 和 SITE_URL=http://localhost:8787，执行 npm run build 和 npm run preview。npm run test:worker 使用 Wrangler 配套的 Miniflare 在临时 D1、R2 上验证注册、上传、发布、点亮和取消，无需真实令牌。

### 图片

- **直接粘贴**。打开 [问天图坊](https://img.wentian.de/) 上传后，复制 HTTPS 图片直链到后台。不要填图床首页、分享页面或整段 Markdown。无须配置密钥。浏览器直接加载第三方图片，外链可用性由图床决定。
- **问天直传**。按照 [图床客户端指南](https://img.wentian.de/picgo.php) 获取令牌，在 Cloudflare 使用 `npx wrangler secret put WENTIAN_TOKEN`，本地使用 .env。填原始令牌，不带 Bearer。管理员选择「上传到问天」时，服务端把文件发送给图床，只把直链写到数据库。图片在选择后立即上传，取消编辑不会删除远端图片。请勿上传隐私图片。
- **可选 R2**。使用独立的私有桶。在 wrangler.jsonc 顶层添加 `"r2_buckets":[{"binding":"IMAGES","bucket_name":"你的桶名"}]` 后重新部署。站内上传的图片通过 /api/image/文件名 公开读取。VPS 默认写本地目录。两种上传均限 5 MB，支持 PNG、JPEG、GIF、WebP。
- 未配置的上传入口自动隐藏。建议单独保留原图。不要把密钥放入 Git、公开配置或以 VITE_ 开头的环境变量。

### 成本和上线前检查

先用免费套餐并保留外链模式。留意 D1 扫描行数、存储和 Worker CPU 用量。点亮人数通过数据库触发器维护。后台按标签和页码取数，点亮记录按用户分页查询。仅在导出备份时读取完整资源或点亮记录。上线前用真实域名实测注册、登录和改密的 CPU 用量与成功率。Better Auth 的 scrypt 有计算成本，本地测试不模拟线上免费 CPU 限制。若持续超限，可按下文迁移或选用付费计划，请勿降低密码安全参数。R2 超出免费额度可能产生费用。当前有接口限流，未启用 Turnstile。

## 备份、恢复、迁移

后台 JSON 资源包只包含分类、资源和设置，按 ID 合并，不会导出密码、令牌或图片文件。点亮记录导出只供单独核对。完整账号迁移请用数据库脚本。备份含个人数据，请妥善保管。以下命令在安装好依赖的 Linux 或 macOS 主机执行。只恢复可信来源的备份。

```sh
read -rs -p "输入独立备份口令 " BACKUP_PASSWORD
export BACKUP_PASSWORD
npm run backup -- --d1      # Cloudflare 远程库
# 或 npm run backup -- --local-d1    本地模拟 D1
# 或 npm run backup                  VPS 上的 data/nest.sqlite
npm run restore -- backups/时间戳.nest data/recovered.sqlite
unset BACKUP_PASSWORD
```

使用独立随机长口令（至少 16 位），与备份分开存放。备份在受限权限的临时目录中生成快照并加密，完成后清理临时文件。进程意外中止时检查 backups/run-*。预留充足内存与磁盘。恢复会检查完整性和外键、打印主要表行数并注销旧会话，拒绝覆盖已有目标。D1 导出会阻塞查询，安排低峰维护。

1. 切换前暂停写入，完成备份，保留旧服务和独立备份。用上面的脚本恢复到新 VPS 空目录中的 data/nest.sqlite，核对用户、分类、资源和点亮数量。
2. 在主机为 rclone 配置指向 R2 的 S3 兼容远端，使用 `node scripts/images.mjs download myr2:桶名` 复制站内图片到 data/images。反向复制使用 upload。脚本跳过已有文件，不删除文件。外链原样保留，需要单独向原图床备份。
3. 配置 .env，把 SITE_URL 指向实际 HTTPS 站点。确保 data 及其内容允许容器内 node 用户（UID 1000）读写。用 `docker compose up -d --build` 启动，通过 Caddy 或 Nginx 反向代理到 127.0.0.1:3000。反代部署时请求可能共享来源 IP，需留意登录限流。
4. 检查旧账号重新登录、管理员权限、二维码、图片、点亮历史和新写入。验证通过再切换域名和开放写入。验证失败时切回旧服务。若新站已有新增写入，先对账再回滚。

## Muse 开放 API

管理员在「开放 API」创建或撤销工具专用密钥。接口路径、示例和权限说明见 [Muse 接口文档](public/muse-api.md)。旧版后台导入和登录接口保持不变。

首次创建密钥时，应用自动建立 api_keys 表及领取链接索引，兼容现有 D1 和本地 SQLite。服务端只存密钥摘要和末六位。完整数据库备份包含密钥授权记录，恢复旧快照可能使此前撤销的密钥重新有效，恢复后应先核对并撤销不再使用的授权。后台 JSON 资源包不包含密钥。


## 列表分页

- 前台 `GET /api/catalog` 默认每页 12 条，参数 `page` 从 1 开始，`size` 范围为 1–100。支持 `q`、`category`、`mine=1` 和 `sort=new|hot|valid|expired|unlit`。结果中的 `info` 包含 page、size、total、pages。分类统计独立于搜索与页码，登录用户的点亮状态随每条鸡蛋返回。不要公开缓存个性化响应。
- `GET /api/catalog/{id}` 可独立打开分享链接，只返回公开可见的记录。后台 `GET /api/admin/panel?section=eggs` 等列表默认每页 20 条。旧版不带 section 的管理接口仍保留给兼容客户端。
- 导出资源包与点亮记录使用独立的管理员下载地址，导出范围不受列表页码或搜索条件影响。Muse 开放 API 继续使用原有的 limit、offset 和 nextOffset。
