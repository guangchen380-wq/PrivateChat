# PrivateChat 开源组件登记表

- 日期：2026-11-19（Phase 8 更新：生产栈 Caddy 镜像 `caddy:2.8.4-alpine`）
- 规则：任何依赖在安装前必须核查官方仓库、许可证、最近维护情况、已知漏洞和适用性，并登记在本表。
- "已核实"表示 2026-11-18 已查阅官方仓库、npm 或官方发布页；"待核实"表示将在引入它的阶段、安装前完成核查。
- 许可证要求：只接受 MIT、Apache-2.0、BSD、ISC、PostgreSQL License 等宽松许可证。AGPL、SSPL、BSL 等组件不进入本项目，除非单独评估并获批准。
- 版本以 `pnpm-lock.yaml` 为准；下表"已安装"列是 Phase 1 实际安装的版本。
- 供应链保护：pnpm 11 默认只安装发布满 1 天的版本（`minimumReleaseAge`），本项目保留这一默认值；只允许 `pnpm-workspace.yaml` 中 `allowBuilds` 列出的依赖执行安装脚本。

## 1. 基础设施

| 组件            | 版本                               | 用途                                       | 许可证             | 维护状态                                                                         | 状态                   | 引入阶段 |
| --------------- | ---------------------------------- | ------------------------------------------ | ------------------ | -------------------------------------------------------------------------------- | ---------------------- | -------- |
| Node.js         | 24 LTS（本机 24.11.0）             | 运行时                                     | MIT                | 官方支持到 2028-04-30                                                            | 已核实                 | Phase 1  |
| pnpm            | 11.21.0                            | 包管理                                     | MIT                | 活跃                                                                             | 已核实                 | Phase 1  |
| PostgreSQL      | 18.7（镜像 `postgres:18.7`）       | 数据库                                     | PostgreSQL License | 官方支持到 2030-11                                                               | 已安装                 | Phase 1  |
| SeaweedFS       | 待定                               | 开发环境 S3 兼容存储；生产自建时使用（D3） | Apache-2.0         | 活跃                                                                             | 已核实许可证；版本待定 | Phase 4  |
| Caddy           | 2.8.4（镜像 `caddy:2.8.4-alpine`） | 反向代理、自动 HTTPS、静态站点             | Apache-2.0         | 活跃；[caddyserver/caddy](https://github.com/caddyserver/caddy) 2026-11 仍有发布 | 已核实                 | Phase 8  |
| MinIO（社区版） | —                                  | —                                          | AGPL-3.0           | 已归档，2025-10 起不再提供镜像和二进制，已知漏洞不修复                           | **不采用**             | —        |

## 2. 后端运行时依赖（apps/api）

| 组件                                                            | 已安装                | 用途                           | 许可证                                                         | 说明                                                                                            | 状态   | 引入阶段 |
| --------------------------------------------------------------- | --------------------- | ------------------------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------ | -------- |
| `@nestjs/core`、`@nestjs/common`、`@nestjs/platform-express`    | 12.5.1                | 后端框架                       | MIT                                                            | 当前最新稳定版；使用 ESM                                                                        | 已安装 | Phase 1  |
| `@prisma/client`、`@prisma/adapter-pg`                          | 7.10.1                | 数据库访问                     | Apache-2.0                                                     | **精确锁定**：`latest` 标签指向 8.0 预发布版                                                    | 已安装 | Phase 1  |
| `zod`                                                           | 4.6.7                 | 数据校验（前后端共享）         | MIT                                                            | 当前最新稳定版                                                                                  | 已安装 | Phase 1  |
| `helmet`                                                        | 8.3.0                 | 安全响应头                     | MIT                                                            | 当前最新稳定版                                                                                  | 已安装 | Phase 1  |
| `nestjs-pino`、`pino`、`pino-http`                              | 5.3.2、10.4.0、11.0.0 | 结构化日志与脱敏               | MIT                                                            | 当前最新稳定版                                                                                  | 已安装 | Phase 1  |
| `reflect-metadata`                                              | 0.2.2                 | Nest 依赖注入所需的类型元数据  | Apache-2.0                                                     | NestJS 官方要求                                                                                 | 已安装 | Phase 1  |
| `rxjs`                                                          | 7.8.2                 | NestJS 内部使用                | Apache-2.0                                                     | NestJS 官方要求                                                                                 | 已安装 | Phase 1  |
| socket.io                                                       | 4.8.x                 | 实时通信                       | MIT                                                            | 活跃                                                                                            | 已核实 | Phase 3  |
| `argon2`（node-argon2）                                         | 0.45.2                | Argon2id 密码哈希              | MIT                                                            | 活跃，提供 Windows、Linux 预编译二进制，要求 Node ≥ 22；参数 m=64MiB、t=3、p=1                  | 已安装 | Phase 2  |
| otplib                                                          | —                     | 管理员 TOTP                    | MIT                                                            | **不采用**：RFC 6238 只需几十行代码，改用 Node 内置 `crypto` 自行实现，并用 RFC 测试向量验证    | 不采用 | —        |
| @nestjs/throttler                                               | —                     | 限流                           | MIT                                                            | **不采用**：它按内存计数，重启清零、无法按"编号 + IP"组合锁定；改为基于 `login_attempts` 表计算 | 不采用 | —        |
| 常见弱密码清单（9113 条，`apps/api/data/common-passwords.txt`） | —                     | 拒绝常见弱密码                 | MIT（SecLists，许可证原文见同目录 `common-passwords.LICENSE`） | 取自 SecLists 的 NCSC 10 万常用密码表，固定到提交 `0247dfd4`，筛选规则见同目录 README           | 已收录 | Phase 2  |
| sharp                                                           | 0.35.x                | 图片重新编码、去元数据、缩略图 | Apache-2.0（依赖 libvips，LGPL-3.0，动态链接，可用于商业项目） | 活跃                                                                                            | 已核实 | Phase 4  |
| file-type                                                       | —                     | 按文件头识别真实格式           | MIT                                                            | —                                                                                               | 待核实 | Phase 4  |
| @aws-sdk/client-s3                                              | 3.x                   | 对象存储读写                   | Apache-2.0                                                     | 活跃                                                                                            | 已核实 | Phase 4  |

## 3. 前端运行时依赖（apps/web、apps/admin、packages/ui）

| 组件                  | 已安装 | 用途                                 | 许可证 | 说明                                              | 状态   | 引入阶段 |
| --------------------- | ------ | ------------------------------------ | ------ | ------------------------------------------------- | ------ | -------- |
| `react`、`react-dom`  | 19.3.1 | 界面框架                             | MIT    | 当前最新稳定版                                    | 已安装 | Phase 1  |
| `react-router`        | 8.5.1  | 路由                                 | MIT    | 当前最新稳定版；使用声明式路由（`BrowserRouter`） | 已安装 | Phase 1  |
| vite-plugin-pwa       | 2.x    | PWA、Service Worker                  | MIT    | 活跃，支持 Vite 8                                 | 已核实 | Phase 5  |
| @tanstack/react-query | —      | 接口数据缓存与重试                   | MIT    | —                                                 | 待核实 | Phase 2  |
| socket.io-client      | 4.8.x  | 实时通信客户端                       | MIT    | 活跃                                              | 已核实 | Phase 3  |
| Radix UI              | —      | 无样式的无障碍组件（对话框、菜单等） | MIT    | —                                                 | 待核实 | Phase 2  |

## 4. 构建、开发与测试工具（不进入生产运行环境）

| 组件                                                                | 已安装                         | 用途                                 | 许可证          | 说明                                                                                                 |
| ------------------------------------------------------------------- | ------------------------------ | ------------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------- |
| `typescript`                                                        | 6.0.3                          | 类型检查与编译                       | Apache-2.0      | 锁定 `~6.0.3`：typescript-eslint 8.73 只支持 `<6.1`；TypeScript 7.0.2 刚发布，工具链尚未适配         |
| `prisma`（命令行）                                                  | 7.10.1                         | 生成数据库客户端、迁移               | Apache-2.0      | 精确锁定，与 `@prisma/client` 版本一致；允许执行安装脚本                                             |
| `vite`                                                              | 8.3.8                          | 前端构建与开发服务器                 | MIT             | 当前最新稳定版                                                                                       |
| `@vitejs/plugin-react`                                              | 6.3.0                          | Vite 的 React 支持                   | MIT             | 当前最新稳定版                                                                                       |
| `tailwindcss`、`@tailwindcss/vite`                                  | 4.3.5                          | 样式                                 | MIT             | 当前最新稳定版                                                                                       |
| `vitest`                                                            | 5.1.0                          | 单元与接口测试                       | MIT             | 精确锁定 5.1.0：5.1.1 于 2026-11-18 当天发布，未满 1 天冷却期                                        |
| `@swc/core`、`unplugin-swc`                                         | 1.16.22、2.0.0                 | 让 Vitest 正确编译 Nest 装饰器元数据 | Apache-2.0、MIT | `@swc/core` 允许执行安装脚本（选择本机二进制）                                                       |
| `@nestjs/testing`                                                   | 12.5.1                         | Nest 测试工具                        | MIT             | 与 NestJS 同版本                                                                                     |
| `supertest`、`@types/supertest`                                     | 7.3.2、7.2.1                   | HTTP 接口测试                        | MIT             | 当前最新稳定版                                                                                       |
| `jsdom`                                                             | 29.1.1                         | 前端测试的浏览器环境                 | MIT             | 使用 29.x：30.x 及以上要求 Node ≥ 24.15，本机为 24.11.0                                              |
| `@testing-library/react`、`@testing-library/jest-dom`               | 16.3.3、7.0.1                  | 前端组件测试                         | MIT             | 当前最新稳定版                                                                                       |
| `pino-pretty`                                                       | 13.2.0                         | 开发环境日志美化                     | MIT             | 只在 `NODE_ENV=development` 时加载                                                                   |
| `eslint`、`@eslint/js`                                              | 10.15.0、10.0.1                | 代码规范                             | MIT             | 当前最新稳定版                                                                                       |
| `typescript-eslint`                                                 | 8.73.0                         | TypeScript 代码规范                  | MIT             | 当前最新稳定版                                                                                       |
| `eslint-plugin-react-hooks`、`eslint-config-prettier`、`globals`    | 7.1.1、10.1.8、17.14.0         | 代码规范                             | MIT             | 当前最新稳定版                                                                                       |
| `prettier`                                                          | 3.10.1                         | 代码格式化                           | MIT             | 当前最新稳定版                                                                                       |
| `@types/node`、`@types/react`、`@types/react-dom`、`@types/express` | 24.19.2、19.3.0、19.3.0、5.0.6 | 类型声明                             | MIT             | `@types/node` 与 Node 24 对应                                                                        |
| Playwright                                                          | —                              | 端到端测试                           | Apache-2.0      | 待核实，Phase 5 引入                                                                                 |
| `@nestjs/cli`                                                       | —                              | —                                    | MIT             | **不采用**：依赖链庞大（含 Angular 构建工具）；改用 `apps/api/scripts/dev.mjs`（tsc + node --watch） |

## 5. Phase 1 安装后检查结果（2026-11-18）

- **依赖总数**：547 个包（含间接依赖）。
- **漏洞**：`pnpm audit --prod` 未发现已知漏洞。全部依赖（含开发工具）中有 1 个高危：`picomatch` ≤ 4.0.7 的 ReDoS（GHSA-fc5q-39xc-vjpf），经 typescript-eslint、vite、vitest 等开发工具间接引入。官方修复版 4.0.8 尚未发布到 npm，暂无法升级；该漏洞需要攻击者能控制传入的匹配模式，开发工具只使用仓库内的固定模式，实际风险低。修复版发布后升级。
- **许可证**：全部依赖中没有 GPL、AGPL、SSPL、BSL 许可证。需要说明的三类：
  - `elkjs`（EPL-2.0）：由 Prisma 命令行自带的数据库图形工具 Prisma Studio 引入，API 运行时不加载；不修改其源码即无额外义务。
  - `lightningcss`（MPL-2.0）：Tailwind 的 CSS 编译器，只在构建时运行，不进入页面产物。
  - `caniuse-lite`（CC-BY-4.0）：浏览器兼容性数据，只在构建时使用。
- **允许执行安装脚本的依赖**：`@prisma/engines`、`prisma`、`@swc/core`（均为下载或选择本机二进制文件）。
