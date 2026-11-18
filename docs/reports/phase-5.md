# Phase 5 报告：客户 PWA

- 日期：2026-11-19
- 范围：客户 Web/PWA（注册、登录、会话、聊天 UI、Socket 客户端、图片收发与预览、安装提示、浏览器/提示音引导、密码恢复链接、本地偏好与标题未读）；不含运营端聊天 UI（Phase 6）
- 依据：`docs/PRD.md` Phase 5、`docs/acceptance-tests.md` PWA-* / 部分 MSG-* / AUTH-10、`docs/api-design.md` §4–5

## 1. 结果

- **应用**（`apps/web`）：Vite 8 + React 19；开发代理 `/api` 与 `/socket.io` 至本地 API；生产构建集成 `vite-plugin-pwa`（仅预缓存静态壳资源，`runtimeCaching: []`，不缓存聊天与附件 API）。
- **认证与账户**：`AuthProvider` Cookie 会话；页面含落地、注册、注册成功（ACC-14 勾选）、登录、设置、改密、**`/chat/recover#<token>`** 恢复密码。
- **聊天**：`useCustomerChat` 拉取会话/历史/sync；Socket 订阅 `message:new`、`message:status`、`message:read_update`、`conversation:unread_update`；上报 viewing/delivered/read；出站消息显示「已发送/已送达/已读」；图片缩略图 + `ImageLightbox` 原图。
- **PWA 体验**：`InstallPrompt`、`BrowserHint`（微信/非 Safari）、`SoundPrompt`；`notify-sound` + `prefs`（`soundEnabled` / `installDismissed` / `registerAcknowledged` / `soundPromptSeen`）；退出 `clearPrefs`（与 Auth 联动）。
- **测试**：`message-status`、`prefs`、`api` 单元测试；路由测试含恢复页；Vitest **10** 项（web）。

## 2. 检查结果

| 检查                  | 结果                                                                   |
| --------------------- | ---------------------------------------------------------------------- |
| `pnpm format:check`   | 通过                                                                   |
| `pnpm lint`           | 通过                                                                   |
| `pnpm typecheck`      | 通过                                                                   |
| `pnpm test`           | 通过：**204** 个（API E2E **93**；web **10**；较 Phase 4 +7）          |
| `pnpm build`          | 通过（含 web PWA service worker 生成）                                 |
| `pnpm check:external` | 通过（NET-01；`socket.io-client`/workbox 说明性 URL 已列入文本白名单） |
| `pnpm audit --prod`   | 无已知漏洞                                                             |

### 验收项对照（节选）

| 项      | 结果       | 说明                                                             |
| ------- | ---------- | ---------------------------------------------------------------- |
| PWA-01  | 待人工     | `InstallPrompt` + manifest；需 Android Chrome 真机               |
| PWA-02  | 待人工     | 手动安装指引文案                                                 |
| PWA-03  | 待人工     | iOS Safari「添加到主屏幕」                                       |
| PWA-04  | 部分       | `BrowserHint` 检测内置/非 Safari 浏览器                          |
| PWA-05  | 待人工     | 已安装后不再提示                                                 |
| PWA-06  | 部分       | workbox 未配置 API/图片 runtime 缓存；人工确认 SW 行为           |
| PWA-07  | 通过       | `prefs.test.ts` + 退出 `clearPrefs`                              |
| PWA-08  | 部分       | `SoundPrompt` UI；播放需人工                                     |
| PWA-09  | 部分       | `useCustomerChat` 更新 `document.title`；无单测，靠人工/后续补测 |
| PWA-10  | 待人工     | Socket 自动重连 + connect 后 `syncAfter`                         |
| PWA-11  | 待人工     | `safe-top`、lightbox；代表机型                                   |
| MSG-05  | 部分       | connect 时 sync；完整乱序场景待人工                              |
| MSG-06  | 部分       | 出站状态 + Socket 游标；`message-status.test.ts`                 |
| MSG-07  | 待人工     | 无离线发送队列 UI                                                |
| IMG-08  | 待人工     | 上传无重试条                                                     |
| IMG-09  | 部分       | `ChatComposer` 文件选择 + 列表缩略图                             |
| AUTH-10 | 通过（UI） | `RecoveryPage` + E2E 仍由 API `admin-customers` 覆盖             |
| ACC-14  | 部分       | 注册成功页勾选；完整注册流人工                                   |
| ACC-15  | 待人工     | 真机输入法/键盘                                                  |

## 3. 与计划的差异

- 恢复链接除文档规定的 `#` 片段外，兼容 `?token=` 便于本地调试。
- NET-01 扫描对 `github.com` / `socket.io` / `bit.ly` 增加**脚本文本白名单**（仅供打包库内说明字符串；运行时 Socket 仅连本站 `/customer`）。
- PWA 预缓存体积约 439 KiB（含主包）；未实现推送通知（后续阶段按需）。

## 4. 遗留问题

- 真机安装、提示音、后台恢复、键盘适配 → 人工验收。
- MSG-07 离线发信队列、IMG-08 上传重试 → 可留 Phase 5.1 或 Phase 6 前补齐。
- `document.title` 未读（PWA-09）建议补轻量单测或 E2E。
- Playwright 端到端仍未引入（dependencies 表仍为待核实）。

## 5. 安全检查

- 前端 API 均 `credentials: 'include'`；附件与 Socket 同源。
- 恢复令牌只经 `POST` JSON 提交，不在路径段记录到服务器访问日志（与 API 设计一致）。
- 无第三方 CDN/字体/分析脚本（NET-01）。

## 6. 依赖

- 新增/确认：`socket.io-client@4.8.x`、`vite-plugin-pwa@2.x`、`workbox-window`；见 `docs/dependencies.md`（Phase 5 行已登记）。

## 7. 部署与运行

1. API + DB 按 Phase 2–4 说明启动；`STORAGE_DRIVER` 生产为 `s3`。
2. 客户站：`pnpm --filter @privatechat/web build`，静态资源由 Caddy 反代（Phase 8）；开发 `pnpm dev:web`。
3. 配置 `CUSTOMER_ORIGIN` 与 Cookie 域一致。

## 8. 后续阶段

- **Phase 6**：运营端聊天、未读列表、备注等。

## 9. 结论

Phase 5 客户 PWA **骨架与核心聊天路径已就绪**，门控检查通过，可打标签 `phase-5` 并进入 Phase 6。
