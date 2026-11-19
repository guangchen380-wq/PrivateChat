# PrivateChat

一对一私密客户聊天系统：一名运营者，约 500 名客户，客户之间完全隔离。

- `apps/web`：引导页（`/`）与客户端 PWA（`/chat`）
- `apps/admin`：运营者管理后台（电脑和手机都可使用），生产环境部署在独立子域名
- `apps/api`：NestJS 后端
- `packages/shared`：前后端共享的数据结构与错误码
- `packages/ui`：共享界面组件
- `infra`：开发与部署配置
- `docs`：需求、架构、接口、验收用例与阶段报告

## 环境要求

- Node.js 24 或更高版本
- pnpm 11（`corepack enable` 后会按 `package.json` 自动使用正确版本）
- Docker Desktop（运行本地数据库）

## 本地开发

1. 安装依赖：

   ```bash
   pnpm install
   ```

2. 配置数据库账号：复制 `infra/.env.example` 为 `infra/.env`，填入一个随机长密码；复制 `apps/api/.env.example` 为 `apps/api/.env`，把连接地址中的密码改成同一个。`.env` 文件不会进入 Git。

3. 启动数据库（首次启动会自动创建 `privatechat_dev` 和 `privatechat_test` 两个库）：

   ```bash
   pnpm db:up
   ```

4. 分别在三个终端启动：

   ```bash
   pnpm dev:api     # http://127.0.0.1:3000/api/health
   pnpm dev:web     # http://localhost:5173
   pnpm dev:admin   # http://localhost:5174
   ```

## 常用命令

| 命令                  | 作用                                             |
| --------------------- | ------------------------------------------------ |
| `pnpm lint`           | 代码规范检查                                     |
| `pnpm typecheck`      | 类型检查                                         |
| `pnpm test`           | 全部单元测试和接口测试（需要先启动数据库）       |
| `pnpm build`          | 构建全部应用                                     |
| `pnpm check:external` | 检查前端构建产物没有引用第三方资源（需要先构建） |
| `pnpm format`         | 自动格式化                                       |
| `pnpm db:down`        | 停止数据库（数据保留）                           |

接口测试只使用 `privatechat_test` 库，不会写入开发库。

## 生产部署

详见 [docs/runbook-production.md](docs/runbook-production.md)。概要：

1. 填写 `infra/.env.production` 与 `apps/api/.env.production`（由 example 复制）
2. `pnpm prod:static` → `pnpm prod:up`
3. 定时 `pnpm prod:backup`（可选异地 S3）

生产栈：PostgreSQL + API 容器 + Caddy（HTTPS、双域名静态站与反代）。

## V1.1 验收与规模测试

- 冻结范围：[docs/v1.1-freeze.md](docs/v1.1-freeze.md)
- 人工记录表：[docs/acceptance-manual-phase-9.md](docs/acceptance-manual-phase-9.md)
- 全量 OPS-01（500×1000 消息）：`OPS01_CUSTOMERS=500 OPS01_MESSAGES=1000 pnpm test:ops-scale`
- 长时 OPS-02：`OPS02_CLIENTS=500 OPS02_DURATION_MS=600000 pnpm test:ops-socket`
