# Phase 8 报告：生产部署

- 日期：2026-11-19
- 范围：Docker Compose 生产栈（PostgreSQL + API + Caddy）、静态站构建脚本、数据库备份与 runbook、OPS-05/OPS-07 静态门禁
- 不含：云厂商选购、真机 NET-02/03、OPS-01/02 压测、OPS-03 告警渠道、完整 OPS-06 仪表盘（留 Phase 9 / 运维）

## 1. 结果

- **镜像**：`infra/docker/Dockerfile.api`（Node 24、workspace filter build、`prisma migrate deploy` 入口）。
- **编排**：`infra/docker-compose.prod.yml`（postgres 无公网端口、api healthcheck、Caddy 2.8.4 双域名）。
- **入口**：`infra/caddy/Caddyfile`（HTTPS、HSTS、页面 CSP、`/api` 与 `/socket.io` 反代）。
- **脚本**：`prepare-static.mjs`、`backup-database.mjs`（pg_dump + 可选 S3）、`verify-caddyfile.mjs`、`check-secrets-in-repo.mjs`。
- **配置样例**：`infra/.env.production.example`、`apps/api/.env.production.example`。
- **文档**：`docs/runbook-production.md`；根 `package.json` 增加 `prod:*` / `verify:caddy` / `check:secrets`；CI 增加上述静态检查。

## 2. 检查结果

| 检查                  | 结果                                            |
| --------------------- | ----------------------------------------------- |
| `pnpm format:check`   | 通过                                            |
| `pnpm lint`           | 通过（`infra/scripts` 与根 `scripts` 同属 CLI） |
| `pnpm typecheck`      | 通过                                            |
| `pnpm test`           | 通过：**212** 个（与 Phase 7 持平，无新增用例） |
| `pnpm build`          | 通过                                            |
| `pnpm check:external` | 通过（NET-01）                                  |
| `pnpm verify:caddy`   | 通过                                            |
| `pnpm check:secrets`  | 通过                                            |
| `docker build`        | 通过（`infra/docker/Dockerfile.api`）           |

### 验收项对照（OPS）

| 项     | 结果 | 说明                                                |
| ------ | ---- | --------------------------------------------------- |
| OPS-01 | 未做 | 500 客户压测留 Phase 9                              |
| OPS-02 | 未做 | 500 并发 Socket 留 Phase 9                          |
| OPS-03 | 部分 | `prod:backup` + 可选异地 S3；告警与 cron 人工       |
| OPS-04 | 部分 | runbook 恢复步骤；真机演练人工                      |
| OPS-05 | 部分 | Caddy HTTPS/HSTS/CSP + `verify:caddy`；线上证书人工 |
| OPS-06 | 部分 | healthcheck + runbook；无集中监控面板               |
| OPS-07 | 部分 | 仓库静态扫描 CI；日志脱敏沿用 Phase 1               |

## 3. 与计划的差异

- 静态资源由 Caddy 挂载 `infra/static/`，非独立 web/admin 容器（与 architecture 一致）。
- 备份 S3 SDK 通过 `apps/api` 依赖解析，未在根包重复声明。
- Windows 开发机可不跑 `prod:up`；生产以 Linux + Docker 为准。

## 4. 遗留问题

- 域名、ICP、云厂商与对象存储桶（D2/D3）须负责人 Phase 8 前选定。
- NET-02/NET-03 试运行网络实测 → Phase 9 报告记录。
- 首发服务器上须再验 `prod:up`、证书与 entrypoint 脚本 LF（Windows 开发机已本地 `docker build` 通过）。

## 5. 安全

- 生产 `STORAGE_DRIVER=s3`、`TRUST_PROXY=true`（见 `env.schema`）。
- Postgres 仅 compose 内网；密钥只存在于 `.env.production`（gitignore）。

## 6. 依赖

- Caddy **2.8.4** 已登记 `docs/dependencies.md`。

## 7. 部署

1. `pnpm prod:static` → `pnpm prod:up`
2. `admin-cli create` 初始化运营账号
3. 配置 crontab `prod:backup` 与 `BACKUP_S3_*`（异地副本）

## 8. 后续

- **Phase 9**：正式验收、跨境实测、压测与监控补强。

## 9. 结论

Phase 8 生产部署 **制品与手册就绪**，静态 OPS 门禁通过，可打标签 `phase-8`；线上试运行与 OPS 人工项在服务器落地后补齐。
