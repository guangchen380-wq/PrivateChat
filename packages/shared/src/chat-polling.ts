/** 聊天页 HTTP 补齐间隔：跨境网络下 Socket 可能假连接，靠定时 sync 保证不刷新也能看到新消息。 */
export const CHAT_HTTP_SYNC_INTERVAL_MS = 2_000;