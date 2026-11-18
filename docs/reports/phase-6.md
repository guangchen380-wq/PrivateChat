# Phase 6 报告：运营管理后台

- 日期：2026-11-19
- 范围：运营 PWA（登录+MFA、三栏收件箱、客户搜索/筛选/排序、聊天、资料与内部备注、停用/恢复/重置/恢复链接/注销、客户设备撤销、注册开关、提示音与标题未读）；后端补齐 `customer_notes` 与备注 CRUD API
- 依据：`docs/acceptance-tests.md` ADM-*、`docs/api-design.md` §6

## 1. 结果

- **数据**：迁移 `20261119120000_customer_notes`；`CustomerNote` 表与 CHECK（1～2000 字）。
- **API**：`GET/POST/PATCH/DELETE /api/a/customers/:id/notes`（仅管理员会话）。
- **运营端**（`apps/admin`）：
  - 认证：`/login` → `/mfa` 或 `/mfa-setup`；`AdminAuthProvider`；敏感操作 `ReauthDialog`。
  - 收件箱：客户列表（`q`、排序、`unreadOnly`、分页）、聊天（`/admin` Socket、`conversation:join`、送达/已读）、资料侧栏。
  - 设置：注册开关、提示音、退出。
  - PWA：`vite-plugin-pwa`（无 API runtime 缓存）；`socket.io-client`。
- **测试**：`message-status.test.ts`；E2E **ADM-03/ADM-04**（`admin-customers.e2e-spec.ts`）。

## 2. 检查结果

| 检查                  | 结果                                                           |
| --------------------- | -------------------------------------------------------------- |
| `pnpm format:check`   | 通过                                                           |
| `pnpm lint`           | 通过                                                           |
| `pnpm typecheck`      | 通过                                                           |
| `pnpm test`           | 通过：**206** 个（API E2E **95**；admin **3**；较 Phase 5 +2） |
| `pnpm build`          | 通过（admin + web PWA）                                        |
| `pnpm check:external` | 通过（NET-01）                                                 |
| `pnpm audit --prod`   | 无已知漏洞                                                     |

### 验收项对照（ADM）

| 项     | 结果 | 说明                                              |
| ------ | ---- | ------------------------------------------------- |
| ADM-01 | 部分 | 桌面三栏 + 全流程 UI；完整人工走查                |
| ADM-02 | 部分 | 手机 list/chat/detail 切换                        |
| ADM-03 | 通过 | E2E：未读筛选 + `sort=lastMessage`                |
| ADM-04 | 通过 | E2E：备注 CRUD + 客户 API 不可见                  |
| ADM-05 | 部分 | 撤销设备 UI + 既有 API E2E（AUTH 段）             |
| ADM-06 | 部分 | admin PWA 构建；真机安装人工                      |
| ADM-07 | 部分 | 未读徽章、SoundPrompt、`document.title`；播放人工 |

## 3. 与计划的差异

- 审计日志列表尚未做专用 UI（接口已有，可 Phase 6.1 或 Phase 8）。
- 临时密码/恢复链接以 `window.prompt` 一次性展示，后续可改为专用可复制对话框。
- 备注编辑 UI 已在 Phase 7 完成。

## 4. 遗留问题

- 真机双端布局、提示音、ADM-05 端到端 UI 验证 → 人工。
- 客户列表增量 `conversations/changes` 轮询未接（当前依赖 Socket `unread_update` + 全量刷新）。

## 5. 安全

- 备注仅 `/api/a`；客户路由无 note 字段。
- 敏感客户操作仍需 MFA 重验证（`ADMIN_REAUTH_REQUIRED` + `ReauthDialog`）。

## 6. 依赖

- admin 与 web 相同：`socket.io-client@4.8.4`、`vite-plugin-pwa@2.x`。

## 7. 部署

- 运营入口建议独立子域 `admin.<域名>`，与 `ADMIN_ORIGIN` 一致。
- 部署前执行新迁移。

## 8. 后续

- **Phase 7+**：推送/部署等见 PRD。

## 9. 结论

Phase 6 运营后台 **核心能力已就绪**，门控通过，可打标签 `phase-6`。
