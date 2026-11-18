# PrivateChat 架构与数据库设计（V1.1-r2）

- 日期：2026-11-18
- 状态：第 12 节调整已获批准（D8）；部署地区、存储、注销规则已确定（D2、D3、D10）
- 对应需求：[PRD.md](PRD.md) V1.1-r2；接口见 [api-design.md](api-design.md)
- 状态标记含义同 PRD

---

## 1. 总体架构

单体应用：一个 API 服务同时服务客户端和管理后台。两个前端分别构建，静态文件由 Caddy 直接提供。

```text
 客户浏览器 / PWA                           运营者浏览器 / PWA
 https://<域名>/  与  /chat                 https://admin.<域名>/
          │  HTTPS / WSS                             │  HTTPS / WSS
          └─────────────────┬────────────────────────┘
                            ▼
                Caddy（反向代理，自动申请 HTTPS 证书）
             静态文件：web、admin 两套构建产物
             /api/*、/socket.io/* → API 服务
                            │
                            ▼
              API 服务（NestJS + Socket.IO，单进程）
               │                              │
               ▼                              ▼
        PostgreSQL 18                 S3 兼容对象存储（私有）
```

- 已确认：单体应用；不用微服务、Kubernetes；初期不用 Redis。
- 建议采用：V1.1 文档中独立的 `web`、`admin` 容器合并为由 Caddy 直接提供静态文件。效果相同，少两个容器，维护更简单。
- 存在风险：以后如需多进程或多台服务器，必须先为 Socket.IO 加跨进程适配器。V1.1 规模不需要。

## 2. 技术栈与版本

版本于 2026-11-18 核实，Phase 1 安装时锁定具体小版本，见 [dependencies.md](dependencies.md)。

| 层       | 选型                                                                                                                    | 状态                                                |
| -------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| 运行时   | Node.js 24 LTS（官方支持到 2028-04）                                                                                    | 建议采用                                            |
| 包管理   | pnpm 11 workspaces                                                                                                      | 建议采用                                            |
| 语言     | TypeScript strict                                                                                                       | 已确认                                              |
| 后端     | NestJS 12（ESM），REST 接口                                                                                             | 已确认 NestJS 和 REST；版本建议采用                 |
| 实时通信 | Socket.IO 4.8                                                                                                           | 已确认                                              |
| ORM      | Prisma 7.x（必须锁定，`latest` 已指向 8 的预发布版）                                                                    | 已确认 Prisma；版本建议采用                         |
| 数据库   | PostgreSQL 18                                                                                                           | 已确认 PostgreSQL；版本建议采用                     |
| 对象存储 | S3 兼容。开发用 SeaweedFS；生产使用与服务器同一云厂商、同在中国香港地区的对象存储（如阿里云 OSS、腾讯云 COS 或 AWS S3） | 已确认（D3）；不使用 Cloudflare R2，原因见第 4.2 节 |
| 前端     | React 19 + Vite 8 + React Router + TanStack Query                                                                       | 已确认 React/Vite                                   |
| UI       | Tailwind CSS 4 + Radix UI 无样式组件                                                                                    | 已确认 Tailwind + 组件库                            |
| PWA      | vite-plugin-pwa 2.x（Workbox）                                                                                          | 已确认                                              |
| 校验     | zod 4，前后端共享                                                                                                       | 建议采用                                            |
| 测试     | Vitest、Supertest、Playwright                                                                                           | 建议采用                                            |
| 部署     | Ubuntu 24.04 LTS + Docker Compose + Caddy                                                                               | 已确认                                              |

## 3. 仓库结构

```text
apps/api          NestJS 后端
apps/web          客户端：引导页 / 和聊天客户端 /chat
apps/admin        运营管理后台
packages/shared   共享：zod 数据结构、接口与 Socket 事件类型、常量、错误码
packages/ui       两个前端共享的界面组件（消息气泡、图片查看器、输入框等）
infra             Docker Compose、Caddy、备份脚本
docs              需求、架构、接口、验收、阶段报告
```

`packages/ui` 是对 V1.1 建议结构的补充（见 D8），避免客户端和后台各写一套相同的聊天组件。

## 4. 部署形态与域名

| 地址                              | 内容                         |
| --------------------------------- | ---------------------------- |
| `https://<域名>/`                 | 产品及安装引导页（apps/web） |
| `https://<域名>/chat`             | 客户聊天客户端（apps/web）   |
| `https://admin.<域名>/`           | 运营管理后台（apps/admin）   |
| 两个域名下的 `/api`、`/socket.io` | 转发到同一个 API 服务        |

**管理后台使用独立子域名（建议采用，见 D8）**。V1.1 原设计为 `<域名>/admin`，改为子域名的原因：

1. 浏览器以"域名"为安全边界。同一域名下，客户端页面一旦出现安全漏洞，就可能读取后台数据；分开域名后，两者的 Cookie、本地存储、离线缓存天然隔离。
2. 两个 PWA 分别安装到手机桌面时互不干扰。同一域名下安装两个 PWA，在 iPhone 上容易出现图标、启动页混淆。
3. 以后可以单独给后台加 IP 白名单等额外保护。

代价：多配置一条域名解析记录，证书由 Caddy 自动申请。ICP 备案按主域名办理，子域名不需要另外备案。

容器：`caddy`、`api`、`postgres`。API 以非 root 用户运行；数据库端口不对公网开放。

### 4.1 部署地区：中国香港（已确认 D2 的要求，地区选择为建议采用）

要求：客户主要在美国、加拿大、日本等地，运营者在中国大陆；双方都不使用翻墙工具；尽量不办 ICP 备案。

| 候选地区     | 大陆运营者访问                                 | 海外客户访问                                                      | ICP 备案 | 结论                   |
| ------------ | ---------------------------------------------- | ----------------------------------------------------------------- | -------- | ---------------------- |
| **中国香港** | 好（距离近，主流云厂商提供针对大陆优化的线路） | 好（香港是国际网络枢纽；到日本约 50 毫秒，到北美约 150–200 毫秒） | 不需要   | **推荐**               |
| 日本         | 较好，晚高峰可能波动                           | 好                                                                | 不需要   | 备选                   |
| 美国西海岸   | 一般，晚高峰延迟和丢包明显                     | 北美最好                                                          | 不需要   | 不推荐（运营者体验差） |
| 中国大陆     | 最好                                           | 一般，海外访问大陆服务器同样会受影响                              | 需要     | 不符合要求             |

聊天消息每条只有几百字节，150–200 毫秒的延迟在使用上感觉不到；对体验影响最大的是运营者一侧的线路稳定性，所以选择离大陆最近、又不需要备案的香港。

**云厂商**：候选为国内厂商的香港地区（阿里云、腾讯云）或海外厂商的香港地区（如 AWS 香港）。它们都同时提供香港的云服务器和 S3 兼容对象存储（满足 D3"同一家云厂商"）。国内厂商通常有面向大陆访问优化的线路；海外厂商到大陆的线路质量差异较大，必须实测。系统只依赖 Docker 和 S3 标准接口，不绑定任何厂商。Phase 8 选购前，开发方对比候选厂商当时的线路类型、服务条款和价格，再请负责人确认。

**试运行验证**（Phase 8）：正式上线前，在运营者的大陆网络（家庭宽带和手机流量各测一次，包括晚高峰时段）和至少两位海外客户的网络上实测登录、收发消息和图片，记录延迟和断线次数。不达标时可以更换线路或机房，而无需修改代码。

### 4.2 跨境访问约束（已确认，属于 D2 的直接要求）

1. **不依赖在中国大陆无法访问的服务**：不使用 Google 字体、Google 人机验证、Google 统计、Firebase、YouTube 嵌入等；字体、图标、脚本全部打包在本站。Content-Security-Policy 只允许本站资源，任何意外的第三方请求都会被浏览器拦截，也会被自动化测试发现。
2. **不使用 Cloudflare 等海外 CDN 代理网站**：未接入中国大陆网络的海外 CDN 在大陆访问通常较慢且不稳定。浏览器直接连接香港服务器。图片由 API 返回（第 8 节），客户不直接访问存储，所以也不使用 Cloudflare R2。
3. **域名**：使用 `.com` 等国际域名，解析到香港服务器；不使用 `.cn` 域名（`.cn` 需要额外的实名审核，而且没有必要）。
4. **实时连接**：Socket.IO 优先使用 WebSocket；网络中间设备干扰 WebSocket 时自动退回到 HTTP 长轮询，保证可用。所有连接都走 443 端口的 HTTPS。
5. **断线容忍**：跨境网络偶尔短暂中断是常态。第 7.5 节的自动重连和按序号补齐保证消息不丢，界面显示"正在重新连接"。
6. **V2 提醒**：Chrome 的系统推送（Web Push）依赖 Google 的推送服务，在中国大陆无法使用。V2 开发推送时，运营者一侧需要另找方案（例如企业微信、邮件提醒）。

### 4.3 备份的异地存放

数据库备份上传到同一云厂商**另一个地区**的对象存储（例如新加坡或日本），避免香港机房整体故障时备份一起丢失。具体在 Phase 8 设计。

## 5. 账号与认证

### 5.1 两套隔离的认证体系（已确认隔离，实现建议采用）

| 项目            | 客户                         | 管理员                             |
| --------------- | ---------------------------- | ---------------------------------- |
| 账号表          | `customers`                  | `admin_users`                      |
| 会话表          | `customer_sessions`          | `admin_sessions`                   |
| Cookie          | `__Host-pc_c`，属于 `<域名>` | `__Host-pc_a`，属于 `admin.<域名>` |
| 接口前缀        | `/api/c/*`                   | `/api/a/*`                         |
| Socket 命名空间 | `/customer`                  | `/admin`                           |
| 登录凭据        | 登录编号 + 密码              | 用户名 + 密码 + TOTP               |
| 会话有效期      | 30 天；连续 14 天未使用失效  | 30 天；连续 7 天未使用失效         |

V1.1 第 9.7 节设计的是一张 `sessions` 表（`customer_id` 或 `admin_user_id` 二选一）。本设计拆成两张表，从数据库结构上保证两类会话不可能混用。两边的守卫各自只认自己的 Cookie 和会话表。

### 5.2 会话实现

- 登录成功生成 32 字节随机令牌放入 Cookie，Cookie 属性为 HttpOnly、Secure、SameSite=Lax、Path=/，并使用 `__Host-` 前缀。
- 数据库只保存令牌的 SHA-256 哈希。
- 每次请求按哈希查会话，检查是否过期、撤销以及账号状态；"最后活跃时间"最多每 5 分钟写一次库。
- **会话即设备**：每次登录产生一条会话记录，同时记录设备类型和活跃时间。V1.1 第 9.6 节的独立 `devices` 表合并进会话表，原因见第 12 节调整八。

### 5.3 密码

- 使用 `argon2` 库的 Argon2id，参数 m=64MiB、t=3、p=1 起步，Phase 2 实测单次耗时（目标 100–300 毫秒）后定稿；参数调整后，用户下次登录时自动升级哈希。
- 客户密码 10–128 位，管理员 12–128 位。
- 拒绝常见弱密码（内置约 1 万条常见密码清单，来源和许可证在 Phase 2 登记）；拒绝不同字符少于 4 个的密码；拒绝包含本人登录编号的密码。

### 5.4 登录编号

- 字符集 `23456789ABCDEFGHJKMNPQRSTUVWXYZ`（31 个），格式 `PC-` + 8 位，使用 `crypto.randomInt` 生成。
- 数据库约束：`UNIQUE(login_code)`，再加检查约束 `login_code ~ '^PC-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$'`。
- 并发安全：不做"先查是否存在再插入"，直接插入，由唯一约束裁决。如果失败原因是 `login_code` 冲突，就重新生成并重试，最多 5 次（实际碰撞概率约为十亿分之一量级）。
- 输入规范化：去掉首尾空格和中间的空格、转大写、缺少前缀时补上 `PC-`。

### 5.5 登录保护

- 失败统一提示"登录编号或密码错误"；账号不存在时也执行一次假的哈希验证，避免通过响应时间判断账号是否存在。
- 限流：同一 IP 每分钟 10 次；"编号 + IP"连续失败 5 次锁定 15 分钟；同一编号 1 小时累计失败 20 次锁定 15 分钟。
- 注册限流：同一 IP 每小时 10 次，另加蜜罐字段和后台注册开关。
- 所有登录尝试写入 `login_attempts`，保留 90 天。

### 5.6 管理员 MFA

- 首次登录（密码正确后）强制绑定 TOTP：显示二维码，验证一次验证码后启用，同时生成 10 个一次性恢复码（只显示一次，数据库保存哈希）。
- 之后每次登录分两步：先验证密码，再验证 TOTP 或恢复码。TOTP 失败同样计入锁定。
- TOTP 密钥使用 AES-256-GCM 加密后入库，加密密钥只来自服务器环境变量。
- 敏感操作需要重新验证 TOTP，有效期 10 分钟，记录在 `admin_sessions.reauth_at`。

## 6. 权限模型

### 6.1 原则（已确认）

每个 HTTP 接口和每个 Socket 事件都在服务端校验身份和权限；前端隐藏按钮不算权限控制。

### 6.2 客户只能访问自己的数据（建议采用的结构性设计）

客户端接口**不接收** `customerId`、`conversationId` 这类参数。服务端从会话中取出当前客户，再查出他唯一的会话，所有读写都限定在其中。客户即使篡改请求，也没有参数可以指向别人的数据。

唯一带 ID 的客户端接口是"查看图片"：服务端会校验该图片属于当前客户的会话，不属于时一律返回 404，不提示"无权限"，以免暴露图片是否存在。

### 6.3 Socket 权限

- 握手时校验 Origin 和会话 Cookie，失败直接拒绝。
- 服务端把客户连接加入他自己会话的房间，客户端不能请求加入任何房间。
- 运营者连接加入 `admin` 房间。
- 每个客户端事件都重新确认会话有效；会话被撤销或账号被停用时，服务端主动断开对应连接。

### 6.4 防 CSRF

SameSite=Lax Cookie；所有修改类请求校验 Origin 必须是对应前端域名；只接受 JSON 或 multipart 请求体。

### 6.5 必须登录后才能访问的范围

除注册、登录、恢复链接、健康检查和静态页面外，所有接口都要求登录。客户会话处于"必须修改密码"状态时，只能访问修改密码和退出登录接口。

### 6.6 已注销账号（D10）

- 注销在一个事务中完成：状态改为 `deleted`，撤销全部会话，作废未使用的恢复链接；随后断开该客户的实时连接。
- 客户侧：登录时按"账号不存在"处理；所有客户接口都无法再访问该账号的数据。
- 运营者侧：资料、备注、消息、图片全部保留，只读；发送消息、重置密码、恢复链接、恢复账号等操作一律拒绝。
- 数据库层面不删除任何行，`login_code` 唯一约束保证该编号永不复用。

## 7. 消息模型

### 7.1 序号

每个会话维护递增序号 `seq`。发送时在事务中执行 `UPDATE conversations SET last_seq = last_seq + 1 ... RETURNING last_seq`，数据库行锁保证同一会话内的序号唯一、连续。

### 7.2 发送

1. 客户端生成 `clientMessageId`（UUID，即 V1.1 中的"幂等键"），界面显示"发送中"。
2. 通过 HTTP `POST` 提交（V1.1 原设计为 Socket 事件 `message:send`，调整原因见第 12 节调整六）。
3. 服务端在一个事务中：序号加 1、写入消息、给对方未读数加 1、更新最后消息时间。
4. 事务提交后返回确认，再通过 Socket 推送给会话双方的所有在线设备。
5. 同一个 `clientMessageId` 再次提交时，返回已保存的那条消息，不重复保存。唯一约束为（会话, 发送方类型, clientMessageId）。
6. 超时或网络错误时，客户端用同一个 `clientMessageId` 自动重试 3 次，仍失败则显示"失败"，可以手动重试。

### 7.3 状态的保存方式

| 状态             | 判断方式               |
| ---------------- | ---------------------- |
| sending / failed | 只存在于发送方本地     |
| sent             | 发送接口返回成功       |
| delivered        | `seq ≤ 对方的送达游标` |
| read             | `seq ≤ 对方的已读游标` |

送达和已读用会话表上的四个游标保存在服务端（`admin_delivered_seq`、`admin_read_seq`、`customer_delivered_seq`、`customer_read_seq`），只增不减。一对一聊天中"读到第 N 条"就意味着前面的都读了，所以用游标就能推导每条消息的状态，不必为每条消息单独保存状态。多设备同步时，任何一台设备上报已读，游标前进后推送给同一账号的其他设备。

### 7.4 未读数

会话表保存 `admin_unread_count` 和 `customer_unread_count`。新消息给对方加 1；对方上报已读后重新计算。运营者的未读总数是所有会话 `admin_unread_count` 之和。

### 7.5 同步与补齐

- 客户端记住每个会话已收到的最大 `seq`。
- 连接成功、重连成功、页面回到前台时，调用同步接口拉取大于该序号的消息，以及最新的游标和未读数。
- 推送中的 `seq` 跳号时，立即补拉中间缺失的部分。
- 管理后台额外拉取"某时间点之后有变化的会话"，刷新客户列表。
- 不依赖 Socket.IO 自带的连接状态恢复功能（只在内存里保存约 2 分钟）；数据库是唯一的数据来源。

### 7.6 历史分页

按 `seq` 倒序，每页 30 条，以"已加载的最小 seq"作为下一页起点。

## 8. 图片处理

### 8.1 上传：经由 API（建议采用，替代 V1.1 第 8.4 节的直传方案）

V1.1 原方案是"客户端申请上传授权 → 直接上传到对象存储 → 服务端验证"。本设计改为客户端把图片上传给 API，由 API 校验和处理后再存入对象存储。原因：

1. **安全**：图片必须先校验真实格式、去掉 GPS 等信息，才能让对方看到。直传方案中，未经检查的文件会先进入存储，服务端还得再下载、检查、重新上传，步骤多，出错点也多。
2. **简单**：对象存储不需要对公网开放，也不需要配置跨域；本地开发和生产使用同一套流程。
3. **够用**：单张最大 10MB、约 500 名客户，API 完全能承担这个流量。

代价：图片流量经过 API 服务器。图片处理同时进行的数量设上限（例如 4 张），避免占满内存。

### 8.2 处理步骤

1. 请求体限制 10MB，超过直接拒绝。
2. 按文件头判断真实格式，只接受 JPEG、PNG、WebP，拒绝 SVG、HTML、GIF、HEIC 及其他格式。
3. 像素总数不超过 4000 万。
4. 用 sharp 按 EXIF 方向自动旋转后重新编码，去除全部元数据；生成长边 480 像素的 WebP 缩略图。
5. 原图和缩略图存入私有桶。对象名使用随机 UUID，不包含任何客户信息。数据库记录格式、大小、宽高和 SHA-256。
6. 返回附件 ID。客户端随后发送引用该附件的图片消息。附件只能被同一会话中、由上传者发送的消息引用一次。
7. 上传后 24 小时内未被消息引用的附件自动清理。

### 8.3 查看：API 鉴权后返回（V1.1 允许"授权访问或短期签名 URL"，本设计选择前者）

浏览器请求 `/api/c/attachments/:id` 或 `/api/a/attachments/:id`。API 校验权限后，从存储读取并返回，响应头带 `Cache-Control: private`。对象存储因此可以完全不对外开放。

**与部署地区的关系**：因为客户从不直接访问对象存储，存储只需要和服务器在同一地区或网络相近即可，与客户在哪里无关。这一点简化了 D3 的选择。

## 9. 数据库设计

### 9.1 公共约定

- 主键 `id` 使用 UUID v7（按时间有序，适合做索引）；日志类表使用自增 bigint。
- 时间字段统一 `timestamptz`；表名和字段名用小写下划线。
- 所有外键都建索引；重要字段设置非空约束。
- 所有结构变更通过 Prisma 迁移文件执行；破坏性迁移须单独审批，迁移前必须备份。

### 9.2 账号与认证（Phase 2）

**customers**

| 字段                             | 类型                                  | 约束                         | 说明                                                                       |
| -------------------------------- | ------------------------------------- | ---------------------------- | -------------------------------------------------------------------------- |
| id                               | uuid                                  | 主键                         | 内部 ID，不在界面显示                                                      |
| login_code                       | varchar(11)                           | 非空，**唯一**，格式检查约束 | 登录编号                                                                   |
| password_hash                    | text                                  | 非空                         | Argon2id                                                                   |
| nickname                         | varchar(32)                           | 非空，长度 1–32              | 可重复                                                                     |
| real_name                        | varchar(50)                           | 可空                         | 可重复，**不唯一**                                                         |
| phone                            | varchar(32)                           | 可空                         | 规范化后的手机号，可带国际区号，如 `+8613800138000`；**不唯一**            |
| status                           | enum(`active`, `disabled`, `deleted`) | 非空，默认 `active`          | `deleted` 表示已注销（D10），不可恢复                                      |
| deleted_at / deleted_by_admin_id | timestamptz / uuid                    | 可空                         | 注销时间和执行人                                                           |
| last_timezone                    | varchar(64)                           | 可空                         | 最近一次登录时设备的时区（如 `America/Toronto`），供运营者判断客户当地时间 |
| must_change_password             | boolean                               | 非空，默认 false             | 临时密码登录后为 true                                                      |
| disabled_at / disabled_reason    | timestamptz / varchar(200)            | 可空                         |                                                                            |
| registered_ip                    | inet                                  | 可空                         | 用于排查垃圾注册                                                           |
| password_changed_at              | timestamptz                           | 非空                         |                                                                            |
| last_login_at / last_active_at   | timestamptz                           | 可空                         |                                                                            |
| created_at / updated_at          | timestamptz                           | 非空                         |                                                                            |

索引：`login_code` 唯一；`phone`、`nickname`、`real_name`、`created_at`、`last_active_at` 普通索引。500 名客户规模下，部分匹配搜索直接使用 `ILIKE`，毫秒级即可完成；数据量增长到数万以上时，再加 pg_trgm 三元组索引。

**customer_notes**（V1.1 第 9.9 节）：`id`；`customer_id` → customers；`admin_user_id` → admin_users；`content`（text，1–2000 字）；`created_at`；`updated_at`。索引：(`customer_id`, `created_at`)。

**admin_users**：`id`；`username`（唯一，规范化为小写）；`password_hash`；`display_name`（客户看到的服务号名称）；`totp_secret_enc`（bytea，加密）；`mfa_enabled_at`（为空表示尚未绑定）；`password_changed_at`；`created_at`；`updated_at`。

**admin_recovery_codes**：`id`；`admin_user_id` → admin_users；`code_hash`；`used_at`。

**customer_sessions**：`id`；`customer_id` → customers；`token_hash`（bytea，**唯一**）；`device_type`（如"iPhone · Safari"）；`user_agent`（截断到 300 字符）；`created_ip`；`last_ip`；`created_at`；`last_active_at`；`expires_at`；`revoked_at`；`revoke_reason`（`logout` / `password_changed` / `admin_revoked` / `account_disabled` / `password_reset` / `self_revoked`）。
索引：`token_hash` 唯一；(`customer_id`, `revoked_at`)。

**admin_sessions**：结构同上，`customer_id` 换成 `admin_user_id`，另加 `mfa_verified_at`、`reauth_at`。

**customer_recovery_tokens**（V1.1 第 9.10 节）：`id`；`customer_id` → customers；`token_hash`（**唯一**）；`expires_at`（创建后 24 小时）；`used_at`；`revoked_at`；`created_by_admin_id` → admin_users；`created_at`。同一客户生成新链接时，旧的未使用链接自动作废。

**login_attempts**：`id`（bigint）；`realm`（`customer` / `admin`）；`identifier`（规范化后的登录编号或用户名）；`ip`；`success`；`failure_reason`；`created_at`。索引：(`realm`, `identifier`, `created_at`)、(`ip`, `created_at`)。

**audit_logs**：`id`（bigint）；`actor_type`（`admin` / `customer` / `system`）；`actor_id`；`action`；`target_type`；`target_id`；`ip`；`metadata`（jsonb，禁止写入密码、令牌、临时密码）；`created_at`。索引：`created_at`、(`target_type`, `target_id`)。

**system_settings**：`key`（主键）；`value`（jsonb）；`updated_by_admin_id`；`updated_at`。V1.1 只有 `registration_open` 一项。

### 9.3 聊天（Phase 3）

**conversations**

| 字段                                       | 类型        | 约束                        |
| ------------------------------------------ | ----------- | --------------------------- |
| id                                         | uuid        | 主键                        |
| customer_id                                | uuid        | → customers，非空，**唯一** |
| last_seq                                   | bigint      | 非空，默认 0                |
| last_message_at                            | timestamptz | 可空                        |
| admin_delivered_seq / admin_read_seq       | bigint      | 非空，默认 0                |
| customer_delivered_seq / customer_read_seq | bigint      | 非空，默认 0                |
| admin_unread_count / customer_unread_count | integer     | 非空，默认 0，≥ 0           |
| created_at / updated_at                    | timestamptz | 非空                        |

索引：`customer_id` 唯一；`last_message_at` 倒序。

V1.1 第 9.3 节的 `service_account_id` 不设置：系统只有一个服务号，会话的另一方固定是服务号；以后增加的管理员都代表同一个服务号，由消息上的 `sender_admin_id` 记录具体是谁发的。只有将来需要"多个独立服务号"时才需要该字段，届时通过迁移添加。

**messages**

| 字段              | 类型                      | 约束                                           |
| ----------------- | ------------------------- | ---------------------------------------------- |
| id                | uuid                      | 主键                                           |
| conversation_id   | uuid                      | → conversations，非空                          |
| seq               | bigint                    | 非空                                           |
| sender_type       | enum(`customer`, `admin`) | 非空                                           |
| sender_admin_id   | uuid                      | → admin_users，`sender_type = admin` 时非空    |
| client_message_id | uuid                      | 非空（幂等键）                                 |
| kind              | enum(`text`, `image`)     | 非空                                           |
| text_content      | text                      | `kind = text` 时非空，1–10000 字符             |
| attachment_id     | uuid                      | → attachments，**唯一**；`kind = image` 时非空 |
| created_at        | timestamptz               | 非空，服务端时间                               |

约束：(`conversation_id`, `seq`) 唯一，同时作为分页索引；(`conversation_id`, `sender_type`, `client_message_id`) 唯一；用检查约束保证 `kind` 与内容字段一致。V1.1 中的 `updated_at` 不设置：V1.1 不允许修改消息。V1.1 建议的 (`conversation_id`, `created_at`) 索引由 `seq` 索引替代，原因是 `seq` 严格有序，不存在时间相同的情况。

### 9.4 图片（Phase 4）

**attachments**：`id`；`conversation_id` → conversations；`uploader_type`；`uploader_id`；`storage_key`（唯一）；`thumb_storage_key`（唯一）；`mime_type`；`file_size`；`width`；`height`；`sha256`；`status`（`pending` / `attached`）；`created_at`。索引：(`status`, `created_at`)，用于清理未引用的附件。

### 9.5 V2 预留

V1.1 第 9.8 节的 `push_subscriptions` 表在 V1.1 **不创建**（遵守"不提前开发 V2 功能"）。V2 开发 Web Push 时通过迁移添加，届时关联到 `customer_sessions.id`。

### 9.6 数据风险与对策

| 风险             | 对策                                             |
| ---------------- | ------------------------------------------------ |
| 并发注册编号重复 | 唯一约束裁决 + 冲突重试（5.4）                   |
| 并发发送序号冲突 | 事务内行锁加 1 + 唯一约束                        |
| TOTP 密钥泄露    | 应用层加密，密钥只在服务器环境变量中             |
| 唯一管理员被锁   | 恢复码 + 服务器命令恢复，写审计日志              |
| 测试数据污染     | 开发库和测试库分开；生产环境禁止运行测试         |
| 误删数据         | 不提供硬删除客户和消息的接口；迁移前备份         |
| 个人信息泄露     | 日志对手机号脱敏；备份加密；备注只在后台接口返回 |

## 10. 安全设计清单

| 项目     | 措施                                                                                 | 状态     |
| -------- | ------------------------------------------------------------------------------------ | -------- |
| 密码     | Argon2id                                                                             | 已确认   |
| 令牌     | 只用 HttpOnly 安全 Cookie，服务端保存哈希                                            | 已确认   |
| 认证隔离 | 第 5.1 节                                                                            | 已确认   |
| 越权     | 第 6.2 节结构性设计 + 专项测试                                                       | 已确认   |
| 暴力破解 | 第 5.5 节；注册、登录、密码重置都限流                                                | 已确认   |
| SQL 注入 | 只用 Prisma 参数化查询                                                               | 已确认   |
| XSS      | React 默认转义；禁止直接插入 HTML；严格的 Content-Security-Policy                    | 已确认   |
| CSRF     | 第 6.4 节                                                                            | 已确认   |
| 上传     | 第 8 节                                                                              | 已确认   |
| 响应头   | helmet：HSTS、CSP、X-Content-Type-Options、Referrer-Policy、禁止被嵌入 iframe        | 建议采用 |
| 密钥     | 只在服务器 `.env`，仓库只有 `.env.example`                                           | 已确认   |
| 日志     | pino，自动脱敏 Cookie、密码、令牌、手机号                                            | 已确认   |
| 审计     | 管理员所有修改操作、登录成功和失败、停用恢复、重置密码、恢复链接、会话撤销、注册开关 | 已确认   |
| 依赖     | 每阶段 `pnpm audit`；提交锁文件                                                      | 建议采用 |

## 11. 测试策略

| 类型     | 工具                            | 重点                                                       |
| -------- | ------------------------------- | ---------------------------------------------------------- |
| 单元     | Vitest                          | 登录编号生成与规范化、密码规则、状态推导、图片校验         |
| 集成     | Vitest + 真实 PostgreSQL 测试库 | 唯一约束、并发注册、事务、迁移                             |
| 接口     | Vitest + Supertest              | 认证、权限、校验、错误码                                   |
| 权限隔离 | 专项测试集                      | 客户 A 访问客户 B 的所有尝试失败；客户会话访问管理接口失败 |
| 实时     | socket.io-client                | 先持久化再推送、重连补齐、重复发送、撤销后断开             |
| 端到端   | Playwright（含手机尺寸）        | 注册、登录、收发、图片、停用                               |
| 真机     | 人工                            | iPhone、Android 的 PWA 安装与手机后台操作                  |

验收用例见 [acceptance-tests.md](acceptance-tests.md)。

## 12. 架构审查结论

V1.1 总体合理，与规模匹配，技术栈不变。以下是对 V1.1 原文的调整，负责人已于 2026-11-18 全部批准（D8）：

| 编号     | 调整                                                                    | 原因                                                                                                                              | 代价                           |
| -------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 调整一   | 后端使用 NestJS 12（ESM）                                               | 12 是当前主线版本；11 只接收向后移植的修复                                                                                        | 测试使用 Vitest                |
| 调整二   | Prisma 锁定 7.x                                                         | `latest` 标签已指向 Prisma 8 预发布版                                                                                             | 无                             |
| 调整三   | PostgreSQL 18                                                           | 19 版明天才正式发布，刚发布的大版本不宜用于生产；18 官方支持到 2030 年                                                            | 无                             |
| 调整四   | 不用 MinIO，开发环境用 SeaweedFS                                        | MinIO 社区版已归档，不再提供镜像，漏洞不再修复                                                                                    | 无                             |
| 调整五   | 新增 `packages/ui`                                                      | 两个前端共享聊天组件                                                                                                              | 多一个内部包                   |
| 调整六   | 发送消息用 HTTP 接口，Socket 只负责推送和回执                           | 认证、校验、限流、防 CSRF 与其他接口走同一流程，便于测试；Socket 重连期间也能发送；客户端可以按"请求成功或失败"可靠地显示消息状态 | 无明显代价；延迟差别可以忽略   |
| 调整七   | 图片上传经由 API；查看也由 API 鉴权后返回                               | 第 8.1 节                                                                                                                         | API 承担图片流量，规模内可忽略 |
| 调整八   | 设备信息合并进会话表，不建独立 `devices` 表                             | 浏览器没有稳定的设备标识，"一个设备"实际上就是"一次登录会话"；分两张表会出现"设备存在但会话已撤销"这类不一致                      | 无                             |
| 调整九   | 不设单独的 `customer_id` 字段：内部用 `id`，对外用 `login_code`         | 账号修订后，登录编号已经是唯一的对外标识，再加一个 `customer_id` 是重复字段                                                       | 无                             |
| 调整十   | 会话表拆为客户和管理员两张                                              | 从数据库结构上杜绝两类会话混用                                                                                                    | 无                             |
| 调整十一 | 管理后台使用 `admin.<域名>` 子域名                                      | 第 4 节                                                                                                                           | 多一条域名解析                 |
| 调整十二 | 不设 `conversations.service_account_id`；`push_subscriptions` 推迟到 V2 | 第 9.3、9.5 节                                                                                                                    | 无                             |
| 调整十三 | 独立的 web、admin 容器改为由 Caddy 提供静态文件                         | 少两个容器                                                                                                                        | 无                             |
