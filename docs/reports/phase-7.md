# Phase 7 报告：通知增强

- 日期：2026-11-19
- 范围：PRD 7.1/7.2 — 系统通知能力检测、用户手势申请权限、页面在后台时展示 `Notification`；提示音仅在页面可见时播放；Web Push **仅设计文档**；运营端备注 **编辑 UI**
- 不含：Web Push 实现、厂商推送 SDK

## 1. 结果

- **共享**：`messageNotificationBody`（`packages/shared/src/notifications.ts`）。
- **客户端 / 运营端**：
  - `browser-notify.ts`（能力检测、权限申请、后台通知）。
  - `NotifyPrompt`（聊天/收件箱首次引导，与 SoundPrompt 并列）。
  - 设置页展示权限状态、开关与「申请通知权限」。
  - `prefs` 增加 `notifyEnabled` / `notifyPromptSeen`。
  - `useCustomerChat` / `useAdminChat` 在 `visibilityState === 'hidden'` 且已授权时弹系统通知。
- **备注补强**：`CustomerDetailPanel` 支持备注 **编辑**（`PATCH`）。
- **文档**：[`docs/web-push-v2-design.md`](../web-push-v2-design.md)。

## 2. 检查结果

| 检查                  | 结果                                               |
| --------------------- | -------------------------------------------------- |
| `pnpm format:check`   | 通过                                               |
| `pnpm lint`           | 通过                                               |
| `pnpm typecheck`      | 通过                                               |
| `pnpm test`           | 通过：**212** 个（+6；共享 56 / web 12 / admin 5） |
| `pnpm build`          | 通过                                               |
| `pnpm check:external` | 通过                                               |

### PRD 7.x 对照

| 要求                | 结果                                            |
| ------------------- | ----------------------------------------------- |
| 提示音 + 页面内未读 | 已具备（Phase 5/6）；本阶段避免后台页仍播提示音 |
| 系统通知能力检测    | 设置页 + `isNotificationSupported`              |
| 用户点击后申请权限  | `NotifyPrompt` + 设置页按钮                     |
| 后台系统通知        | `notifyIncomingChatMessage`                     |
| Web Push            | **未开发**；`web-push-v2-design.md`             |
| 备注编辑            | 运营 UI + 既有 ADM-04 PATCH E2E                 |

## 3. 遗留

- 真机各浏览器通知策略差异 → 人工（Phase 9）。
- 客户在非聊天路由时无 Socket，后台通知仅覆盖停留在聊天页并切走场景。

## 4. 结论

Phase 7 **可验收**；标签 `phase-7`。
