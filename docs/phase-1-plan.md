# Phase 1 工程初始化实施计划

- 日期：2026-11-18
- 状态：负责人已批准（2026-11-18），已执行；与计划的差异见第 8 节，结果见 [reports/phase-1.md](reports/phase-1.md)

## 1. 前置条件

| 条件                   | 当前状态                                                                                                                                              | 来源                                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Phase 0 环境审计       | 已完成：Node 24.11.0、pnpm 11.21.0、Git 2.45.2、Docker 29.5.2 / Compose v5.1.3 已安装；npm、Docker Hub、GitHub 网络可达；常用端口空闲；E 盘剩余 110GB | Phase 0 报告                                                                                                                     |
| Docker Desktop 运行    | 未运行；已授权开发方启动（D9）                                                                                                                        | D9                                                                                                                               |
| PRD V1.1-r2 与架构基准 | D8 已批准                                                                                                                                             | [PRD.md](PRD.md)、[architecture.md](architecture.md)、[api-design.md](api-design.md)、[acceptance-tests.md](acceptance-tests.md) |
| D8、D9 已决定          | 已决定（2026-11-18）                                                                                                                                  | [open-decisions.md](open-decisions.md)                                                                                           |
| Phase 1 执行授权       | **待负责人明确批准**                                                                                                                                  | —                                                                                                                                |

## 2. 目标与范围

**目标**：搭建可长期维护的工程骨架，让后续每个阶段都能在统一的类型检查、代码规范、测试和构建流程中开发。

**包含**：

- Git 仓库、换行符与编码规范。
- pnpm monorepo：`apps/api`、`apps/web`、`apps/admin`、`packages/shared`、`packages/ui`。
- TypeScript strict 配置、ESLint、Prettier。
- API 骨架：配置校验、结构化日志、安全响应头、健康检查接口（含数据库连通性）、Prisma 基础配置。
- 两个前端骨架：只有一个显示 API 健康状态的页面。
- 开发用 Docker Compose：PostgreSQL 18（开发库和测试库分开）。
- 测试框架和示例测试；CI 配置文件（只创建，不推送）。
- 把本次的需求和架构文档纳入仓库。

**不包含**：数据库业务表、登录注册、聊天、图片、界面设计、PWA 配置、对象存储、生产部署。这些属于 Phase 2 及以后。

## 3. 实施步骤

| 步骤 | 内容                                                                                                                                                                                    | 验证方式                                                    |
| ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1    | `git init -b main`；添加 `.gitattributes`（统一 LF 换行）、`.gitignore`（排除 `.env`、`node_modules`、构建产物）、`.editorconfig`（UTF-8）                                              | `git status`                                                |
| 2    | 根目录：`package.json`（锁定 `packageManager` 为 pnpm 11、`engines.node` ≥ 24）、`pnpm-workspace.yaml`、`tsconfig.base.json`（strict）、`eslint.config.js`、`.prettierrc`、`.npmrc`     | —                                                           |
| 3    | 逐项完成 [dependencies.md](dependencies.md) 中 Phase 1 组件的"待核实"检查并更新登记表，然后在项目内执行 `pnpm install`，提交锁文件                                                      | 登记表更新；`pnpm install` 成功                             |
| 4    | `packages/shared`：zod、共享常量、错误码结构、构建配置                                                                                                                                  | 单元测试                                                    |
| 5    | `apps/api`：NestJS 12（ESM）骨架；环境变量用 zod 校验，缺少或格式错误时拒绝启动；nestjs-pino 日志并配置脱敏；helmet；全局异常过滤器统一错误格式；`GET /api/health` 返回服务和数据库状态 | 单元测试 + 接口测试                                         |
| 6    | `apps/api` 中的 Prisma 7：`schema.prisma` 只有数据源和生成器，不建业务模型；`PrismaService` 使用 `@prisma/adapter-pg`                                                                   | 健康检查能连上数据库                                        |
| 7    | `packages/ui`：Tailwind CSS 4 基础配置和一个基础按钮组件                                                                                                                                | 单元测试                                                    |
| 8    | `apps/web`（引导页 `/` 与客户端 `/chat` 两个路由占位）、`apps/admin`：React 19 + Vite 8 独立骨架，开发服务器把 `/api` 代理到本地 API，页面显示健康状态                                  | 冒烟测试；分别构建；能分别启动                              |
| 9    | `infra/docker-compose.dev.yml`：PostgreSQL 18，端口只绑定 `127.0.0.1`，数据卷持久化，初始化脚本建立 `privatechat_dev` 和 `privatechat_test` 两个库；`infra/.env.example` 不含真实密钥   | `docker compose up -d` 后健康检查通过                       |
| 9a   | 自动检查"无第三方资源"（验收用例 NET-01）：扫描构建产物中的外部域名；前端不引入任何在线字体或外部脚本                                                                                   | 测试通过                                                    |
| 10   | `.github/workflows/ci.yml`：安装 → lint → 类型检查 → 测试（使用 PostgreSQL 服务容器） → 构建                                                                                            | 本地无法运行 GitHub Actions，只做语法检查；推送后才真正生效 |
| 11   | `README.md`：项目简介、本地开发步骤、常用命令                                                                                                                                           | —                                                           |
| 12   | 运行全部检查（见第 5 节），审查完整 diff，确认没有密钥和无关文件                                                                                                                        | 第 5 节                                                     |
| 13   | 创建首个 commit，打标签 `phase-1`；不推送                                                                                                                                               | `git log`、`git tag`                                        |
| 14   | 输出 Phase 1 报告并停止                                                                                                                                                                 | —                                                           |

## 4. 预计创建的文件

```text
.gitattributes
.gitignore
.editorconfig
.npmrc
.prettierrc
.prettierignore
package.json
pnpm-workspace.yaml
pnpm-lock.yaml
tsconfig.base.json
eslint.config.js
README.md
.github/workflows/ci.yml

apps/api/package.json
apps/api/tsconfig.json
apps/api/tsconfig.build.json
apps/api/nest-cli.json
apps/api/vitest.config.ts
apps/api/prisma/schema.prisma
apps/api/prisma.config.ts            （Prisma 7.10 起官方默认文件名为 prisma7.config.ts，以安装版本为准）
apps/api/src/main.ts
apps/api/src/app.module.ts
apps/api/src/config/env.schema.ts
apps/api/src/config/config.module.ts
apps/api/src/common/http-exception.filter.ts
apps/api/src/prisma/prisma.module.ts
apps/api/src/prisma/prisma.service.ts
apps/api/src/health/health.controller.ts
apps/api/src/health/health.module.ts
apps/api/src/**/*.spec.ts            （单元测试）
apps/api/test/health.e2e-spec.ts     （接口测试）

apps/web/package.json
apps/web/tsconfig.json
apps/web/vite.config.ts
apps/web/vitest.config.ts
apps/web/index.html
apps/web/src/main.tsx
apps/web/src/App.tsx
apps/web/src/App.test.tsx

apps/admin/                          （结构与 apps/web 相同，独立构建）

packages/shared/package.json
packages/shared/tsconfig.json
packages/shared/src/index.ts
packages/shared/src/errors.ts
packages/shared/src/*.test.ts

packages/ui/package.json
packages/ui/tsconfig.json
packages/ui/src/index.ts
packages/ui/src/Button.tsx
packages/ui/src/Button.test.tsx

infra/docker-compose.dev.yml
infra/postgres/init/01-create-test-db.sql
infra/.env.example

docs/PRD.md                          （已创建，V1.1-r1）
docs/architecture.md                 （已创建）
docs/api-design.md                   （已创建）
docs/acceptance-tests.md             （已创建）
docs/revision-notes.md               （已创建）
docs/dependencies.md                 （已创建，Phase 1 更新）
docs/open-decisions.md               （已创建，记录决定结果）
docs/phase-1-plan.md                 （本文件）
docs/reports/phase-1.md
```

## 5. 验收标准与检查命令

| 检查       | 命令                                                   | 通过标准                             |
| ---------- | ------------------------------------------------------ | ------------------------------------ |
| 依赖安装   | `pnpm install --frozen-lockfile`                       | 成功，无未登记依赖                   |
| 依赖漏洞   | `pnpm audit --prod`                                    | 无高危和严重漏洞；有则在报告中说明   |
| 代码规范   | `pnpm lint`                                            | 0 错误                               |
| 类型检查   | `pnpm typecheck`                                       | 0 错误                               |
| 开发数据库 | `docker compose -f infra/docker-compose.dev.yml up -d` | PostgreSQL 健康检查通过              |
| 测试       | `pnpm test`                                            | 全部通过，并报告测试总数             |
| 构建       | `pnpm build`                                           | api、web、admin、shared、ui 全部成功 |
| 运行验证   | 启动 API 后请求 `/api/health`                          | 返回服务正常、数据库已连接           |
| 安全检查   | 审查 diff，搜索密钥特征                                | 仓库中没有 `.env`、密码或令牌        |

## 6. 风险

| 风险                                             | 对策                                                                                      |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| NestJS 12 ESM 与 Prisma 7、Vitest 组合的配置问题 | 先按官方文档搭建并跑通健康检查；如出现无法解决的问题，停止并报告，再决定是否改用 CommonJS |
| Windows 换行符与 Linux 容器不一致                | `.gitattributes` 强制 LF                                                                  |
| 控制台编码为 gb2312，中文输出乱码                | 只影响显示，不影响文件内容；所有文件保存为 UTF-8                                          |
| Docker Desktop 未启动                            | D9                                                                                        |

## 7. 本阶段需要的授权

1. 执行 `git init -b main`，使用全局身份 `1193026127` 在本仓库内创建 commit 和标签 `phase-1`（不推送）。
2. 在项目目录内执行 `pnpm install`，安装经过登记审查的依赖（不安装任何系统软件）。
3. 启动 Docker Desktop（D9 已授权）。
4. 使用 Docker 拉取 `postgres:18` 镜像并启动开发数据库容器。

## 8. 执行时与计划的差异

| 计划                                      | 实际                                                                                    | 原因                                                                               |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 创建 `.npmrc`                             | 不创建；pnpm 设置写在 `pnpm-workspace.yaml`                                             | pnpm 11 起 `.npmrc` 只用于认证和镜像源地址，其他设置必须写在 `pnpm-workspace.yaml` |
| `apps/api/nest-cli.json`（使用 Nest CLI） | 不使用 Nest CLI；`apps/api/scripts/dev.mjs` 负责开发时编译和自动重启                    | Nest CLI 依赖链庞大（含 Angular 构建工具），与"不引入大量未审查依赖"的规则冲突     |
| `common/http-exception.filter.ts`         | `common/all-exceptions.filter.ts`                                                       | 过滤器处理所有异常（不止 HTTP 异常），文件名与职责一致                             |
| `apps/web/vitest.config.ts`               | 测试配置合并进 `vite.config.ts`                                                         | 减少重复配置                                                                       |
| `packages/ui` 只有按钮组件                | 另加 `StatusBadge` 状态标签组件                                                         | 后台系统状态页需要                                                                 |
| jsdom 使用最新版                          | 使用 29.1.1                                                                             | 30.x 起要求 Node ≥ 24.15，本机为 24.11.0；升级 Node 属于系统环境改动，未获授权     |
| Vitest 使用最新版                         | 精确锁定 5.1.0                                                                          | 5.1.1 当天发布，未满 pnpm 的 1 天供应链冷却期                                      |
| —                                         | 新增 `apps/api/src/bootstrap.ts`、`logger/logger.module.ts`、`health/health.service.ts` | 正式启动与接口测试共用同一套配置；日志脱敏与健康检查逻辑可单独测试                 |
