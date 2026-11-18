# Phase 4 报告：图片聊天

- 日期：2026-11-19
- 范围：图片经 API 上传、校验、去元数据、缩略图、对象存储、图片消息、鉴权下载、未引用附件清理；不含客户端 UI（Phase 5/6）
- 依据：`docs/architecture.md` §8、`docs/api-design.md` §5.2/6.3、`docs/acceptance-tests.md` IMG-*、ISO-04

## 1. 结果

- **数据表**（迁移 `20261119110000_attachments`）：`attachments`；`messages.attachment_id` 外键与唯一约束。
- **存储**：`STORAGE_DRIVER=local`（开发与测试默认）或 `s3`（生产必填）；S3 兼容实现（`@aws-sdk/client-s3`）。开发可选 Docker **SeaweedFS**（`infra/docker-compose.dev.yml`）。
- **处理**：`sharp` 校验 JPEG/PNG/WebP、4000 万像素上限、去 EXIF、长边 480 WebP 缩略图；并发处理槽默认 4。
- **HTTP**：
  - 客户 `POST /api/c/attachments`、`GET /api/c/attachments/:id?variant=thumb|original`
  - 运营 `POST /api/a/conversations/:id/attachments`、同上 GET
  - `POST .../messages` 支持 `kind: image` + `attachmentId`
- **清理**：`pending` 附件超过 24 小时未关联消息则删除（测试可调用 `AttachmentService.purgeStalePending()`；非 test 环境每小时定时任务）。

## 2. 检查结果

| 检查                  | 结果                                                             |
| --------------------- | ---------------------------------------------------------------- |
| `pnpm format:check`   | 通过                                                             |
| `pnpm lint`           | 通过                                                             |
| `pnpm typecheck`      | 通过                                                             |
| `pnpm test`           | 通过：**197** 个（含 API E2E **93**，新增 `images.e2e-spec.ts`） |
| `pnpm build`          | 通过                                                             |
| `pnpm check:external` | 通过（NET-01）                                                   |
| `pnpm audit`          | 无已知漏洞                                                       |

### 验收项对照

| 项     | 结果   | 说明                                                                        |
| ------ | ------ | --------------------------------------------------------------------------- |
| IMG-01 | 通过   | `images.e2e-spec.ts`                                                        |
| IMG-02 | 通过   | 413 `UPLOAD_TOO_LARGE`                                                      |
| IMG-03 | 部分   | 自动化覆盖 HTML/SVG；GIF/HEIC 与重命名 HTML 行为与 SVG 同类拒绝，未逐条列测 |
| IMG-04 | 通过   | 超大图返回 400/415                                                          |
| IMG-05 | 通过   | 存储原图无 EXIF                                                             |
| IMG-06 | 通过   | 跨客户 404、未登录 401                                                      |
| IMG-07 | 通过   | FakeClock + `purgeStalePending`                                             |
| IMG-08 | 待人工 | 客户端重试 UI → Phase 5                                                     |
| IMG-09 | 待人工 | 真机相册/拍照 → Phase 5/9                                                   |
| ISO-04 | 通过   | 同上跨客户访问                                                              |

## 3. 与计划的差异

- 生产仍要求 `STORAGE_DRIVER=s3`；本地默认可用 `local` 目录，与文档「开发 SeaweedFS」并存（Compose 已加服务，`.env.example` 已说明切换）。
- Origin 中间件对 `multipart/form-data` 仅放行附件上传路径，其它 POST 仍须 JSON。

## 4. 遗留问题

- 客户端上传进度、失败重试（IMG-08）留 Phase 5。
- GIF/HEIC 等格式未单独列 E2E，依赖魔数/解码拒绝（与 IMG-03 意图一致）。

## 5. 安全检查

- 对象存储不对公网开放；图片仅经鉴权 API 流出，`Cache-Control: private, no-store`。
- 附件仅能由上传者在同一会话内引用一次；越权访问返回 404。
- 上传 10MB 硬限制（Multer + 业务层）。

## 6. 依赖

- 已安装：`sharp@0.35.x`、`@aws-sdk/client-s3@3.x`、`multer`；见 `docs/dependencies.md`。

## 7. 部署与迁移

1. `pnpm --filter @privatechat/api prisma migrate deploy`
2. 生产配置 S3 环境变量；可选香港同厂商桶（D3）。
3. 开发：`pnpm db:up` 后可选启动 `seaweedfs` 服务。

## 8. 后续阶段

- **Phase 5**：客户聊天 UI 展示缩略图/大图、上传控件。
- **Phase 6**：运营端聊天与备注等。

## 9. 结论

Phase 4 服务端图片能力**已就绪**，门控检查通过。代码尚未提交；需负责人确认后再 `feat: Phase 4` 提交并打 `phase-4` 标签、推送远程。
