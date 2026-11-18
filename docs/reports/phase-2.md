# Phase 2 报告：数据库和认证

- 日期：2026-11-19
- 范围：PRD 第十部分 Phase 2（客户、管理员、会话数据表；登录编号；注册登录；安全 Cookie；管理员 MFA；权限隔离；修改密码；临时密码和恢复链接；设备会话撤销；认证自动化测试）
- 本阶段只做服务端接口。注册、登录、后台等页面按计划在 Phase 5、Phase 6 实现。

## 1. 结果

服务端认证体系已完成，全部通过真实 PostgreSQL 测试库上的接口测试：

- **数据表**（迁移 `20261118162817_auth_accounts`）：`customers`、`admin_users`、`admin_recovery_codes`、`customer_sessions`、`admin_sessions`、`customer_recovery_tokens`、`login_attempts`、`audit_logs`、`system_settings`、`conversations`。数据库层面另加检查约束：登录编号格式、昵称非空、注销状态与注销时间一致、管理员用户名小写、会话计数非负。
- **客户**：注册（系统生成 `PC-` + 8 位登录编号，唯一约束 + 冲突重试）、登录（编号输入容错）、退出、修改昵称、修改密码、设备列表和撤销、恢复链接设置新密码。
- **管理员**：密码 + TOTP 两步登录、首次登录绑定、10 个一次性恢复码、敏感操作前 10 分钟内重新验证、修改密码、设备管理。
- **客户管理**：搜索（编号、昵称、姓名、手机号）、详情、修改姓名手机号、停用、恢复、注销（D10）、临时密码、恢复链接、查看和撤销客户设备、注册开关、审计日志。
- **服务器管理命令**：`pnpm --filter @privatechat/api admin create | reset-password | reset-mfa`。

## 2. 检查结果

| 检查                  | 结果                                                                                |
| --------------------- | ----------------------------------------------------------------------------------- |
| `pnpm format:check`   | 通过                                                                                |
| `pnpm lint`           | 通过，0 错误                                                                        |
| `pnpm typecheck`      | 通过                                                                                |
| `pnpm test`           | 通过：共享包 51、界面包 4、客户端 3、后台 3、API 单元 40、API 接口 79，共 180 个    |
| `pnpm build`          | 通过                                                                                |
| `pnpm check:external` | 通过（NET-01）                                                                      |
| `pnpm audit`          | 1 个高危（`picomatch`，仅开发工具链，上游仍未发布修复版本；同 Phase 1）             |
| 构建产物实际启动      | 使用正式哈希参数启动，`/api/health` 正常；跨站 Origin 请求返回 403                  |
| 管理命令实际运行      | 在测试库上执行 create、重复 create、reset-mfa、错误命令，结果符合预期；开发库未写入 |

### 验收项对照（docs/acceptance-tests.md）

| 验收项                          | 结果           | 测试位置                                                            |
| ------------------------------- | -------------- | ------------------------------------------------------------------- |
| ACC-01～03 姓名/手机号/密码相同 | 通过           | `customer-auth.e2e-spec.ts`                                         |
| ACC-04 1000 个编号互不相同      | 通过           | `security.e2e-spec.ts`                                              |
| ACC-05 数据库拒绝重复编号       | 通过           | `security.e2e-spec.ts`                                              |
| ACC-06 编号冲突自动重试         | 通过           | `security.e2e-spec.ts`                                              |
| ACC-07、08、10、12、13          | 通过           | `customer-auth.e2e-spec.ts`                                         |
| ACC-09 50 个并发注册            | 通过           | `customer-auth.e2e-spec.ts`（同一 IP 的 20 个请求恰好成功 10 个）   |
| ACC-11 后台四种搜索             | 通过           | `admin-customers.e2e-spec.ts`                                       |
| ACC-16～20 注销                 | 通过           | `admin-customers.e2e-spec.ts`                                       |
| AUTH-01～08、11、12             | 通过           | `customer-auth.e2e-spec.ts`                                         |
| AUTH-09 Cookie 属性             | 服务端部分通过 | `security.e2e-spec.ts`；浏览器存储检查待 Phase 5 页面完成后人工验证 |
| AUTH-13～18                     | 通过           | `admin-auth.e2e-spec.ts`、`admin-customers.e2e-spec.ts`             |
| AUTH-19 CSRF                    | 通过           | `security.e2e-spec.ts`                                              |
| ISO-01、02、03、05、07、08      | 通过           | `security.e2e-spec.ts`、`customer-auth.e2e-spec.ts`                 |

**本阶段未覆盖、已安排到后续阶段**：

- ACC-14、ACC-15、AUTH-10（人工验收，需要页面）→ Phase 5。
- AUTH-12、AUTH-15 中"实时连接立即断开"→ Phase 3（Socket.IO）。本阶段已验证会话失效后所有接口返回 401。
- ACC-17 中"备注、聊天记录、图片仍可查看"→ Phase 3、4、6 对应功能完成时补测。本阶段已验证账号资料可查看、所有修改被拒绝。
- ISO-04（图片）→ Phase 4；ISO-06（Socket）→ Phase 3。
- 内部备注表和接口 → Phase 6（与后台客户详情页一起做）。

## 3. 与计划的差异

- **TOTP 不使用 otplib**，用 Node 内置 `crypto` 自行实现 RFC 6238（约 100 行），并通过 RFC 官方测试向量验证；少一个第三方依赖。
- **限流不使用 @nestjs/throttler**：它在内存中计数，重启后清零，也不支持"编号 + IP"组合锁定。改为根据 `login_attempts` 表计算。
- **`reset-mfa` 管理命令同时更换密码**，防止知道旧密码的人在管理员重新绑定前抢先绑定自己的验证器。
- 其余实现细节记录在 [api-design.md 第 9 节](../api-design.md)。

## 4. 遗留问题

- `picomatch` 高危漏洞仍无修复版本，只影响 ESLint 等开发工具，不进入生产构建；修复版本发布后升级。
- 接口测试把 Argon2 参数降到 1MiB、1 轮，只为让上千次注册的测试在合理时间内完成；生产环境的配置校验禁止低于默认值（64MiB、3 轮，本机实测每次约 105ms）。
- 本地 `.env` 中的 `TOTP_ENCRYPTION_KEY` 只用于开发。正式服务器部署时必须重新生成，并且不能丢失：丢失后所有管理员都需要重置 MFA。

## 5. 安全检查

- 密码只保存 Argon2id 哈希；登录成功时自动把旧参数的哈希升级。
- 会话令牌、恢复链接令牌、恢复码在数据库中只保存 SHA-256；TOTP 密钥用 AES-256-GCM 加密保存。
- 账号不存在、已注销、密码错误返回相同结果，并都做一次哈希验证，响应时间一致。
- Cookie：`__Host-` 前缀、HttpOnly、Secure、SameSite=Lax、Path=/；令牌不出现在响应体中。
- 客户和管理员使用不同 Cookie、不同会话表，互相不能访问；客户接口不接受客户 ID 或会话 ID 参数。
- 修改类请求校验 Origin 并只接受 JSON 请求体。
- 临时密码、恢复链接令牌不写入日志和审计记录（测试中已检查）；日志对 Cookie、密码、验证码、手机号等字段脱敏。
- 搜索使用参数化 SQL，`%`、`_` 已转义。
- 代码和提交中没有真实密钥或密码；`.env` 不在版本库中。
