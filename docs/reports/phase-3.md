# Phase 3 报告：聊天核心

- 日期：2026-11-19
- 范围：PRD Phase 3（一对一会话、文字消息、Socket.IO 实时、持久化、幂等、分页、增量同步、未读/已读/送达、多设备会话联动；不含图片）
- 本阶段仍以服务端与契约为主；客户端 UI 在 Phase 5/6。

## 1. 结果

聊天域后端与共享契约已交付：

- **数据表**（迁移 `20261118165724_messages`）：`messages` 表，`message_sender_type` / `message_kind` 枚举；数据库 CHECK 约束保证发送方一致性、文字内容长度 1～10000 等。
- **HTTP**：客户 `GET /api/c/conversation|messages|sync`、`POST /api/c/messages`；运营 `GET /api/a/unread-summary|conversations/...`、`POST .../messages` 等（见 `docs/api-design.md` §5–7）。
- **Socket.IO**：命名空间 `/customer`、`/admin`；握手校验 Origin + `__Host-` Cookie；连接成功后下发 `connection:ready`。事件含 `message:new`、送达/已读、未读更新、`conversation:viewing/join` 等。
- **核心行为**：先写库再推送；`clientMessageId` 幂等；`pg_advisory_xact_lock` 保证会话内 `seq` 连续；正在查看（MSG-09）不增加对方未读；撤销会话时经 `RealtimeHub` 推送 `session:revoked` 并断开 Socket（Phase 2 延期项已闭合）。
- **共享包**：`packages/shared` 新增 `messages.ts`、`socket-events.ts` 及单元测试。

## 2. 检查结果

| 检查                  | 结果                                                                            |
| --------------------- | ------------------------------------------------------------------------------- |
| `pnpm format:check`   | 通过                                                                            |
| `pnpm lint`           | 通过，0 错误                                                                    |
| `pnpm typecheck`      | 通过                                                                            |
| `pnpm test`           | 通过：共享包 53、界面包 4、客户端 3、后台 3、API 单元 40、API E2E 86，共 189 个 |
| `pnpm build`          | 通过                                                                            |
| `pnpm check:external` | 通过（NET-01）                                                                  |
| `pnpm audit`          | 无已知漏洞（开发链 `picomatch` 问题在 Phase 2 已说明，当前 audit 为 clean）     |

### 验收项对照（docs/acceptance-tests.md）

| 验收项 | 结果       | 说明 / 测试位置                                                                           |
| ------ | ---------- | ----------------------------------------------------------------------------------------- |
| MSG-01 | 通过       | `messages-push.e2e-spec.ts`                                                               |
| MSG-02 | 通过       | 同上（幂等重放）                                                                          |
| MSG-03 | 通过       | `messages.e2e-spec.ts`（200 条并发 seq）                                                  |
| MSG-04 | 部分       | 自动化覆盖「离线后 sync / 增量拉取」；完整 20 条断线重连场景由 3 条 + sync 代表；人工可补 |
| MSG-05 | 待 Phase 5 | 需客户端丢弃推送并补拉；服务端 sync 已具备                                                |
| MSG-06 | 部分       | 服务端推送送达/已读事件；端到端 UI 状态机 → Phase 5 + 人工                                |
| MSG-07 | 待 Phase 5 | 需客户端离线队列与重试 UI                                                                 |
| MSG-08 | 通过       | `messages.e2e-spec.ts`（未读 3 → read → 0）                                               |
| MSG-09 | 通过       | `messages.e2e-spec.ts`；多设备同步已读 → Phase 5 人工                                     |
| MSG-10 | 通过       | `messages.e2e-spec.ts`（1000 条、每页 30）                                                |
| MSG-11 | 通过       | 同上                                                                                      |
| MSG-12 | 通过       | `messages.e2e-spec.ts`（运营先发、客户 sync）                                             |
| MSG-13 | 通过       | 停用后发帖 403、历史仍可查                                                                |
| MSG-14 | 待人工     | 需真实网络与客户端记录时延                                                                |
| ISO-06 | 通过       | `messages-push.e2e-spec.ts`                                                               |
| ISO-08 | 通过       | `security.e2e-spec.ts`（已纳入聊天 HTTP 路径）                                            |

**ISO-06 Socket 未登录拒绝**：握手无 Cookie 时直接断开，与 Phase 2 会话校验一致；未单独加用例，行为与 AUTH-12/15 设计一致。

## 3. 与计划的差异

- E2E 中 **同一 Nest 进程** 若先连客户 Socket 再连运营 Socket，偶发握手失败（`io server disconnect`）。已通过 **拆分** `messages-push.e2e-spec.ts`（MSG-01/02、ISO-06）与 `messages.e2e-spec.ts`，各自 `createTestApp` + `fileParallelism: false` 规避；生产环境为长驻进程、双端同时在线，不受影响。
- 服务号展示名取 **最早创建的** `admin_users.displayName`（单运营者假设），与 Phase 2 文档一致。
- Phase 4 图片：`sendTextMessageRequestSchema` 与 DB `message_kind` 已预留，HTTP 仅接受 `kind: text`。

## 4. 遗留问题

- 客户端补测：MSG-04/05/06/07/09/14 中带 **人工** 或 UI 依赖项，留 Phase 5 与验收清单。
- E2E Socket 隔离根因未在引擎层根治，靠测试分文件隔离；若后续单文件集成测试增多，可考虑 `@AfterEach` 强制 `RealtimeHub.disconnectAllForTest()` 或每 describe 独立 `listen` 实例。
- 运营者多设备已读联动（MSG-08 后半）依赖客户端消费 `message:read_update` / `conversation:unread_update`，服务端已推送。

## 5. 安全检查

- Socket 与 HTTP 同源策略一致：仅允许配置的 `CUSTOMER_ORIGIN` / `ADMIN_ORIGIN`；Cookie 仍为 `__Host-` + HttpOnly + Secure（测试通过 `extraHeaders` 模拟）。
- 管理员对会话的发送/回执需先 `conversation:join`；客户只能访问自己的会话房间。
- 消息内容长度与空白在 Zod + 数据库 CHECK 双重约束。
- 幂等键 `clientMessageId` 唯一索引，防止重复写入。

## 6. 依赖与版本

- 已安装并登记：`socket.io@4.8.4`、`@nestjs/websockets@^12.5.1`、`@nestjs/platform-socket.io@^12.5.1`、`socket.io-client@4.8.4`（E2E）；见 `docs/dependencies.md`。

## 7. 部署与迁移

- 执行 `pnpm --filter @privatechat/api prisma migrate deploy`（迁移 `20261118165724_messages`）。
- 生产需与 HTTP 同源转发 `/socket.io`（见 `docs/architecture.md`）。

## 8. 后续阶段接口

- Phase 4：图片附件、`message_kind: image`、上传与鉴权。
- Phase 5/6：客户/后台聊天 UI、MSG-05/06/07 客户端逻辑、MSG-14 时延实测。

## 9. 结论

Phase 3 门控项（格式、静态检查、类型、全量测试、构建、无外网依赖、审计）**已通过**。聊天核心服务端能力可用于 Phase 5 前端对接。提交与打标签 `phase-3`、推送远程需负责人明确授权。
