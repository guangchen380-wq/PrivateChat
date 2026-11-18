# Web Push V2 预留设计（V1.1 不实现）

- 状态：**设计稿 only**；Phase 7 不创建 `push_subscriptions` 表、不接入 VAPID、不调用 Push API。
- 依据：`docs/PRD.md` 7.3、`docs/architecture.md` §推送与 V2 表结构说明。

## 1. 目标（V2）

- 在页面完全关闭后仍可尝试送达新消息提醒（依赖浏览器与系统策略，不承诺国内全机型）。
- 点击通知深链到 `/chat`（客户）或运营收件箱中对应该会话的客户行。
- 已读或消息撤销后取消待展示通知（`notification.close()` + tag 与 `seq` 关联）。

## 2. 技术轮廓

| 层次     | 做法                                                                            |
| -------- | ------------------------------------------------------------------------------- |
| 客户端   | Service Worker `push` 事件；与 V1 PWA 壳共享 SW 文件；用户手势后订阅            |
| 服务端   | 存储 `endpoint` + `p256dh` + `auth`（表 `push_subscriptions` → `session_id`）   |
| 发送     | 新消息持久化后异步入队；VAPID 签名；失败指数退避；过期订阅删除                  |
| 国内限制 | Chrome Web Push 依赖 Google 推送基础设施；**运营者在大陆环境需另案**（架构 §2） |

## 3. 与 V1.1 系统通知的关系

- V1.1：`Notification` API + 页面仍存活（`visibilityState === 'hidden'`）。
- V2：SW 收到 push 后展示通知，即使标签页已关闭（浏览器允许时）。

## 4. 安全与隐私

- 订阅与撤销须已登录会话；payload 仅含会话 id/未读摘要，不含消息正文密文以外的敏感字段。
- 审计：订阅创建/撤销记入 `audit_logs`（不含密钥材料）。

## 5. 验收预留（V2）

- 多设备各一条订阅；一键清理无效 endpoint；压测 500 在线 + 突发 push 不阻塞 HTTP 发消息路径。
