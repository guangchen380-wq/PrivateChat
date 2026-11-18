# PrivateChat 接口设计（V1.1-r2）

- 日期：2026-11-18（2026-11-19 Phase 2 补充第 9 节）
- 状态：待项目负责人审查；字段细节在各阶段开发时以 `packages/shared` 中的 zod 定义为准
- 对应：[PRD.md](PRD.md)、[architecture.md](architecture.md)

## 1. 通用约定

- 客户接口前缀 `/api/c`，只认客户 Cookie `__Host-pc_c`；管理员接口前缀 `/api/a`，只认管理员 Cookie `__Host-pc_a`。
- 请求和响应使用 JSON（上传图片使用 multipart）；字段名使用小驼峰。
- 所有修改类请求校验 Origin：客户接口只接受客户端地址，管理接口只接受后台地址，不匹配返回 403 `ORIGIN_REJECTED`；请求体只接受 `application/json`（上传接口除外），否则返回 415 `UNSUPPORTED_MEDIA_TYPE`。
- 时间使用 ISO 8601 UTC 字符串；消息序号 `seq` 以字符串传输，避免 JavaScript 处理大整数时丢失精度。
- 列表使用游标分页：响应中返回 `nextCursor`，为空表示没有更多数据。

**统一错误格式**：

```json
{ "error": { "code": "AUTH_INVALID_CREDENTIALS", "message": "登录编号或密码错误" } }
```

| HTTP 状态 | 错误码示例                                                                                                             | 含义                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| 400       | `VALIDATION_FAILED`、`RECOVERY_LINK_INVALID`                                                                           | 输入格式错误（附带字段级错误）；恢复链接无效   |
| 401       | `AUTH_REQUIRED`、`AUTH_INVALID_CREDENTIALS`、`AUTH_SESSION_EXPIRED`                                                    | 未登录、凭据错误、会话失效                     |
| 403       | `AUTH_PASSWORD_CHANGE_REQUIRED`、`ACCOUNT_DISABLED`、`ADMIN_REAUTH_REQUIRED`、`REGISTRATION_CLOSED`、`ORIGIN_REJECTED` | 已登录但当前不允许该操作                       |
| 404       | `NOT_FOUND`                                                                                                            | 不存在或无权访问（两者不区分）                 |
| 409       | `CONFLICT`、`ACCOUNT_DELETED`                                                                                          | 状态冲突；已注销账号只读                       |
| 413       | `UPLOAD_TOO_LARGE`                                                                                                     | 图片超过 10MB                                  |
| 415       | `UPLOAD_UNSUPPORTED_TYPE`、`UNSUPPORTED_MEDIA_TYPE`                                                                    | 图片格式不支持；请求体不是 JSON                |
| 429       | `RATE_LIMITED`、`AUTH_LOCKED`                                                                                          | 请求过于频繁、账号暂时锁定（附带重试等待秒数） |

---

## 2. 注册流程

```text
客户端                                   服务端
  │ GET /api/c/auth/registration-status  │
  │─────────────────────────────────────▶│ 返回 { open: true }
  │ POST /api/c/auth/register            │
  │  { nickname, realName?, phone?,      │ 1. zod 校验（与前端共用同一定义）
  │    password, passwordConfirm,        │ 2. 蜜罐字段非空 → 拒绝
  │    website(蜜罐，正常为空) }          │ 3. 注册未开放 → 403 REGISTRATION_CLOSED
  │                                      │ 4. IP 注册限流 → 429
  │                                      │ 5. 密码规则检查（弱密码、重复字符）
  │                                      │ 6. Argon2id 哈希（在事务外执行）
  │                                      │ 7. 事务：
  │                                      │    a. 生成 login_code，检查密码不含该编号
  │                                      │    b. 插入 customers
  │                                      │       login_code 唯一冲突 → 回滚，回到 a（最多 5 次）
  │                                      │    c. 插入 conversations
  │                                      │    d. 插入 customer_sessions
  │                                      │ 8. 写审计日志 customer.registered
  │◀─────────────────────────────────────│ 9. 201 + Set-Cookie
  │  { loginCode, profile }              │
  │ 显示注册成功页（编号、复制、保存提醒） │
  │ 勾选"我已保存"后进入 /chat            │
```

说明：

- 第 7a 步生成编号后才能检查"密码不含编号"。万一包含（概率极低），换一个编号重新生成，不要求用户改密码。
- 手机号规范化：去掉空格、横线、括号；保留开头的 `+`；只允许数字，长度 5–20 位。
- 昵称和姓名去掉首尾空格；拒绝不可见的控制字符。

## 3. 登录流程

```text
POST /api/c/auth/login  { loginCode, password }
 1. 规范化 loginCode（去空格、转大写、补 PC- 前缀）；格式不合法时按"账号不存在"处理
 2. IP 限流；"编号 + IP"锁定检查；编号累计失败锁定检查 → 429 AUTH_LOCKED
 3. 查询客户；不存在或已注销时执行一次假的 Argon2 验证，然后返回 401 AUTH_INVALID_CREDENTIALS
 4. 验证密码；失败 → 记录 login_attempts → 401 AUTH_INVALID_CREDENTIALS
 5. 密码正确但账号已停用 → 403 ACCOUNT_DISABLED
 6. 哈希参数过旧 → 用新参数重新哈希并保存
 7. 创建 customer_sessions，更新 last_login_at 和 last_timezone（请求体可附带浏览器时区），记录成功的登录尝试
 8. 200 + Set-Cookie  { profile, mustChangePassword }
 9. mustChangePassword = true 时，前端跳转到设置新密码页；
    此时服务端只允许访问修改密码和退出登录接口，其余返回 403 AUTH_PASSWORD_CHANGE_REQUIRED
```

## 4. 账号恢复流程

**临时密码**：管理员调用 `POST /api/a/customers/:id/password-reset`（需要重新验证 MFA）→ 服务端生成 12 位随机临时密码，保存其哈希，设置 `must_change_password = true`，撤销该客户全部会话 → 响应中返回一次临时密码（不写入日志和审计元数据）→ 客户用登录编号和临时密码登录 → 强制设置新密码。

**恢复链接**：管理员调用 `POST /api/a/customers/:id/recovery-links`（需要重新验证 MFA）→ 服务端作废该客户旧的未使用链接，生成 32 字节随机令牌，数据库只保存哈希 → 返回 `https://<域名>/chat/recover#<令牌>`（令牌放在 `#` 后面，不会被发送到服务器访问日志）→ 客户打开链接，前端调用 `POST /api/c/auth/recovery/verify` 确认链接有效 → 客户设置新密码，调用 `POST /api/c/auth/recovery/complete` → 链接标记为已使用，撤销全部旧会话，为当前设备建立新会话并自动登录。

---

## 5. 客户接口 `/api/c`

### 5.1 认证与账号

| 方法   | 路径                        | 说明                                                                                                                       | 登录要求 |
| ------ | --------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------- |
| GET    | `/auth/registration-status` | 注册是否开放                                                                                                               | 否       |
| POST   | `/auth/register`            | 注册（第 2 节）                                                                                                            | 否       |
| POST   | `/auth/login`               | 登录（第 3 节）                                                                                                            | 否       |
| POST   | `/auth/logout`              | 退出当前设备                                                                                                               | 是       |
| POST   | `/auth/recovery/verify`     | `{ token }` 检查恢复链接是否有效                                                                                           | 否       |
| POST   | `/auth/recovery/complete`   | `{ token, newPassword, newPasswordConfirm }`                                                                               | 否       |
| GET    | `/me`                       | 资料：loginCode、nickname、realName、phone、mustChangePassword                                                             | 是*      |
| PATCH  | `/me`                       | `{ nickname }`，只能改昵称                                                                                                 | 是       |
| POST   | `/me/password`              | `{ currentPassword?, newPassword, newPasswordConfirm, revokeOtherSessions }`。处于必须改密码状态时不需要 `currentPassword` | 是*      |
| GET    | `/me/sessions`              | 我的设备列表，标出当前设备                                                                                                 | 是       |
| DELETE | `/me/sessions/:sessionId`   | 撤销自己的某台设备（只能是自己的会话）                                                                                     | 是       |

带 * 的接口在"必须修改密码"状态下仍然可以访问。

### 5.2 聊天

| 方法 | 路径                                       | 说明                                                                                                                                              |
| ---- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET  | `/conversation`                            | 我的会话：服务号名称、`lastSeq`、四个游标、我的未读数                                                                                             |
| GET  | `/messages?beforeSeq=&limit=30`            | 历史分页，倒序                                                                                                                                    |
| GET  | `/sync?afterSeq=`                          | 补齐：返回 `afterSeq` 之后的消息（每次最多 200 条，有更多时返回 `hasMore`），以及最新的游标和未读数                                               |
| POST | `/messages`                                | `{ clientMessageId, kind: "text", text }` 或 `{ clientMessageId, kind: "image", attachmentId }`。重复提交返回同一条消息，HTTP 200；新消息返回 201 |
| POST | `/attachments`                             | multipart 字段 `file`，返回 `{ attachmentId, width, height }`                                                                                     |
| GET  | `/attachments/:id?variant=thumb\|original` | 查看图片，只能查看自己会话中的图片                                                                                                                |

客户接口中没有任何 `customerId` 或 `conversationId` 参数（结构性防越权，见架构文档第 6.2 节）。

## 6. 管理员接口 `/api/a`

### 6.1 认证

| 方法   | 路径                      | 说明                                                                                                      |
| ------ | ------------------------- | --------------------------------------------------------------------------------------------------------- |
| POST   | `/auth/login`             | `{ username, password }` → `{ next: "mfa" \| "mfa_setup" }`，同时下发一个 5 分钟有效的临时登录凭据 Cookie |
| POST   | `/auth/mfa`               | `{ code }`（TOTP 或恢复码）→ 建立管理员会话                                                               |
| GET    | `/auth/mfa/setup`         | 首次绑定：返回二维码使用的 `otpauth://` 地址                                                              |
| POST   | `/auth/mfa/setup`         | `{ code }` 验证后启用 MFA，**只此一次**返回 10 个恢复码，并建立会话                                       |
| POST   | `/auth/reauth`            | `{ code }` 敏感操作前重新验证，10 分钟内有效                                                              |
| POST   | `/auth/logout`            | 退出当前设备                                                                                              |
| GET    | `/me`                     | 管理员资料                                                                                                |
| POST   | `/me/password`            | 修改管理员密码（需要重新验证）                                                                            |
| GET    | `/me/sessions`            | 我的设备列表                                                                                              |
| DELETE | `/me/sessions/:sessionId` | 撤销某台设备（例如丢失的手机）                                                                            |

### 6.2 客户管理

| 方法   | 路径                                                                                 | 说明                                                                                            |
| ------ | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| GET    | `/customers?q=&status=&unreadOnly=&sort=lastMessage\|registered\|lastActive&cursor=` | `q` 同时部分匹配登录编号、昵称、真实姓名、手机号                                                |
| GET    | `/customers/:id`                                                                     | 客户详情                                                                                        |
| PATCH  | `/customers/:id`                                                                     | `{ nickname?, realName?, phone? }`                                                              |
| POST   | `/customers/:id/disable`                                                             | `{ reason? }`，撤销全部会话并断开连接                                                           |
| POST   | `/customers/:id/enable`                                                              | 恢复（已注销的账号不能恢复）                                                                    |
| POST   | `/customers/:id/delete`                                                              | 注销（D10）：需重新验证 MFA；请求体 `{ confirmLoginCode }` 必须与该客户的登录编号一致；不可撤销 |
| POST   | `/customers/:id/password-reset`                                                      | 需重新验证；返回一次临时密码                                                                    |
| POST   | `/customers/:id/recovery-links`                                                      | 需重新验证；返回一次恢复链接                                                                    |
| GET    | `/customers/:id/sessions`                                                            | 客户的设备列表                                                                                  |
| DELETE | `/customers/:id/sessions/:sessionId`                                                 | 撤销指定设备                                                                                    |
| DELETE | `/customers/:id/sessions`                                                            | 撤销全部设备（需重新验证）                                                                      |
| GET    | `/customers/:id/notes`                                                               | 内部备注列表                                                                                    |
| POST   | `/customers/:id/notes`                                                               | `{ content }`                                                                                   |
| PATCH  | `/customers/:id/notes/:noteId`                                                       | `{ content }`                                                                                   |
| DELETE | `/customers/:id/notes/:noteId`                                                       | 删除备注                                                                                        |

### 6.3 聊天

| 方法 | 路径                                                          | 说明                                                    |
| ---- | ------------------------------------------------------------- | ------------------------------------------------------- |
| GET  | `/conversations/changes?since=`                               | 某时间点之后有变化的会话（刷新客户列表用）              |
| GET  | `/conversations/:conversationId`                              | 会话详情：游标、未读数                                  |
| GET  | `/conversations/:conversationId/messages?beforeSeq=&limit=30` | 历史分页                                                |
| GET  | `/conversations/:conversationId/sync?afterSeq=`               | 补齐                                                    |
| POST | `/conversations/:conversationId/messages`                     | 发送，格式同客户接口；停用客户 → 403 `ACCOUNT_DISABLED` |
| POST | `/conversations/:conversationId/attachments`                  | 上传图片                                                |
| GET  | `/attachments/:id?variant=thumb\|original`                    | 查看图片                                                |
| GET  | `/unread-summary`                                             | 未读总数                                                |

### 6.4 系统

| 方法 | 路径                                    | 说明         |
| ---- | --------------------------------------- | ------------ |
| GET  | `/settings/registration`                | 注册是否开放 |
| PUT  | `/settings/registration`                | `{ open }`   |
| GET  | `/audit-logs?cursor=&action=&targetId=` | 审计日志     |

### 6.5 公共

| 方法 | 路径          | 说明                                         |
| ---- | ------------- | -------------------------------------------- |
| GET  | `/api/health` | 服务和数据库状态，不需要登录，不返回敏感信息 |

---

## 7. Socket.IO 事件

连接：客户连接 `/customer` 命名空间，管理员连接 `/admin` 命名空间，浏览器自动携带 Cookie。握手时校验 Origin 和会话。

**服务端 → 客户端**

| 事件                         | 数据                                                          | 说明                                                       |
| ---------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------- |
| `message:new`                | 完整消息对象（含 `conversationId`、`seq`、`clientMessageId`） | 消息已持久化后才推送；发送方的其他设备同样会收到           |
| `message:status`             | `{ conversationId, deliveredSeq, side }`                      | 对方送达游标前进（发送方据此显示"已送达"）                 |
| `message:read_update`        | `{ conversationId, readSeq, side }`                           | 已读游标前进；发送方显示"已读"，同一账号的其他设备清除未读 |
| `conversation:unread_update` | `{ conversationId, unreadCount, lastMessageAt }`              | 未读数和排序变化                                           |
| `session:revoked`            | `{ reason }`                                                  | 当前会话被撤销或账号被停用，随后服务端断开连接             |

**客户端 → 服务端**（都带确认回调，失败时客户端重试）

| 事件                | 数据                       | 说明                                                    |
| ------------------- | -------------------------- | ------------------------------------------------------- |
| `message:delivered` | `{ conversationId?, seq }` | 收到消息后上报；客户端不传 `conversationId`             |
| `message:read`      | `{ conversationId?, seq }` | 窗口可见且消息已显示时上报；客户端不传 `conversationId` |

连接状态（连接中、已连接、已断开）由前端根据 Socket.IO 自身的连接事件判断，不需要服务端单独推送。

## 8. 与 V1.1 原接口设计的差异

| V1.1 原设计                                         | 本设计                                        | 原因                                            |
| --------------------------------------------------- | --------------------------------------------- | ----------------------------------------------- |
| `message:send`（Socket）                            | `POST .../messages`（HTTP）                   | 架构文档第 12 节调整六                          |
| `conversation:sync`（Socket）                       | `GET .../sync`（HTTP）                        | 补齐时需要分页和重试，HTTP 更可靠，也更容易测试 |
| `device:register`                                   | 取消                                          | 登录即产生设备会话（调整八）                    |
| `device:heartbeat`                                  | 取消                                          | Socket.IO 自带心跳；会话活跃时间在请求时更新    |
| `message:status`                                    | 保留，含义明确为"送达游标更新"                | —                                               |
| `message:read_update`、`conversation:unread_update` | 保留                                          | —                                               |
| `connection:status`                                 | 改由前端自行判断                              | 服务端无法向已断开的客户端推送"已断开"          |
| 无                                                  | 新增 `message:delivered`、`session:revoked`   | 实现"已送达"状态和"撤销后立即下线"              |
| 图片：申请上传授权 → 直传对象存储                   | `POST .../attachments` 经由 API 上传          | 调整七                                          |
| 用户名注册、登录                                    | 系统生成登录编号；`loginCode + password` 登录 | 账号修订指令                                    |

## 9. Phase 2 实现补充

以下细节在 Phase 2 实现时确定，不改变已确认的产品需求：

- **管理员临时登录凭据**：`POST /api/a/auth/login` 密码正确后，下发的仍是管理员 Cookie `__Host-pc_a`，但对应的会话尚未通过 MFA（`mfa_verified_at` 为空），5 分钟后失效，只能调用 `/auth/mfa` 和 `/auth/mfa/setup`。MFA 通过后更换令牌并升级为正式会话（防止会话固定攻击）。
- **`GET /auth/mfa/setup`** 同时返回 `otpauthUrl` 和 Base32 密钥 `secret`，供无法扫码时手动输入。
- **恢复码**：10 个，格式 `XXXXX-XXXXX`，输入时忽略大小写、空格和横线；数据库只保存 SHA-256。使用恢复码登录会写审计日志并记录剩余数量。
- **重新验证**（`/auth/reauth`）只接受 TOTP 或恢复码，不要求再次输入密码。
- **管理员账号的创建和 MFA 重置**不提供网页接口，只能在服务器上执行管理命令：`create`、`reset-password`、`reset-mfa`（解除 MFA 的同时更换密码，防止知道旧密码的人抢先绑定）。
- **登录失败计数**：密码这一步正确不计为成功，只有 MFA 通过才算登录成功；MFA 验证码错误、修改密码时当前密码错误，都计入失败次数。
- **恢复链接**按 IP 限流（每个 IP 连续 5 次无效令牌锁定 15 分钟）。停用、注销、临时密码重置都会作废未使用的恢复链接；停用状态的账号不能生成恢复链接。
- **客户列表默认不含已注销账号**，需用 `status=deleted` 查看。`q` 中的 `%`、`_` 按普通字符匹配；手机号只比较数字。
- **`DELETE /customers/:id/sessions`** 返回 `{ revoked: 数量 }`。
- **审计日志**：`GET /audit-logs` 按 ID 倒序，每页 50 条；元数据字段名含 password、token、secret、recovery code、totp 时服务端直接拒绝写入。
