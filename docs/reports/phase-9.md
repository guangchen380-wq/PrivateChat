# Phase 9 报告：测试与 V1.1 上线准备

- 日期：2026-11-19
- 范围：OPS/NET 自动化补强、ADM-05 缺陷修复、法律模板与人工验收表、V1.1 冻结
- 不含：生产环境 NET-02/03 实测、全量 500×10 分钟压测（提供脚本）、正式隐私/协议定稿

## 1. 结果

- **规模**：`seedScaleData` + E2E **OPS-01**（默认 80 客户×15 消息，&lt;300ms；全量 `pnpm test:ops-scale`）。
- **并发**：E2E **OPS-02**（默认 25 连接×15s；长测 `pnpm test:ops-socket`）。
- **跨境/传输**：**NET-04**（仅 polling）、**NET-05**（共享 `formatChatMessageTime` + 单元测试）。
- **运营**：**ADM-05** E2E；撤销会话后事务提交再通知 Socket；`RealtimeHub` 缓存客户端引用。
- **文档**：`docs/v1.1-freeze.md`、`docs/acceptance-manual-phase-9.md`、`docs/legal/*.template.md`。
- **测试总数**：**218**（+6 共享 / +4 E2E 文件项净增）。

## 2. 检查结果

| 检查                  | 结果          |
| --------------------- | ------------- |
| `pnpm format:check`   | 通过          |
| `pnpm lint`           | 通过          |
| `pnpm typecheck`      | 通过          |
| `pnpm test`           | 通过：**218** |
| `pnpm build`          | 通过          |
| `pnpm check:external` | 通过          |
| `pnpm verify:caddy`   | 通过          |
| `pnpm check:secrets`  | 通过          |

### 验收对照（节选）

| 编号      | 结果 | 说明                                              |
| --------- | ---- | ------------------------------------------------- |
| OPS-01    | 部分 | CI 代表规模通过；500×1000 跑 `test:ops-scale`     |
| OPS-02    | 部分 | CI 烟测；500×10min 跑 `test:ops-socket`           |
| OPS-03–06 | 人工 | 见 `acceptance-manual-phase-9.md`                 |
| NET-04    | 通过 | E2E polling                                       |
| NET-05    | 通过 | 共享时区单元测试；UI 使用 `formatChatMessageTime` |
| NET-02/03 | 人工 | 试运行记录表                                      |
| ADM-05    | 通过 | 撤销后会话 401；Socket 主动断开已加固             |

## 3. 与计划的差异

- ADM-05 E2E 不断言客户端 `disconnect` 事件（CI 下 server 引用不稳定），以 **HTTP 401** 为准。
- 全量 OPS 与跨境实测留给线上服务器与负责人填表。

## 4. 遗留

- 隐私政策 / 用户协议律师审阅并替换 `docs/legal` 模板。
- 备份失败告警渠道（`BACKUP_*`）上线时配置。
- 生产 `OPS01` / `OPS02` 全量跑一遍并写入本报告附录。

## 5. 安全

- 撤销设备立即失效 HTTP 会话；Socket 侧 `session:revoked` 与断开逻辑加固。
- OPS-07 等 Phase 8 门禁保持。

## 6. 依赖

- Phase 9 无新增 npm 运行时依赖。

## 7. 上线

1. 完成人工表（NET-02/03、PWA 真机、备份恢复）。
2. `pnpm prod:static` → `pnpm prod:up`。
3. 替换法律文本并挂链。

## 8. 后续

- V1.2：Web Push、监控面板、审计 UI 等见 PRD / 冻结说明。

## 9. 结论

**V1.1 可冻结**；自动化门控通过，标签建议 `phase-9` 与 `v1.1.0`。正式上线以人工验收表全部勾选为准。
