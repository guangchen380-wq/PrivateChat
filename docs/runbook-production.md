# 生产部署手册（Phase 8）

## 1. 前置条件

- Linux 服务器（建议香港区），已安装 Docker 与 Compose v2
- 域名 `CUSTOMER_DOMAIN`、`ADMIN_DOMAIN` A 记录指向服务器
- 图片：`STORAGE_DRIVER=local`（默认 compose 卷）或 S3 兼容桶；备份桶可选
- 在 `apps/api/.env.production` 与 `infra/.env.production` 中填入密钥（**勿提交 Git**）

## 2. 构建与启动

```bash
pnpm install
cp infra/.env.production.example infra/.env.production
cp apps/api/.env.production.example apps/api/.env.production
# 编辑上述文件

pnpm prod:static
pnpm prod:up
```

- `prod:static`：构建 web/admin 并复制到 `infra/static/`
- `prod:up`：构建 API 镜像并启动 `postgres`、`api`、`caddy`

## 3. 初始化管理员

```bash
docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production \
  exec api pnpm exec node dist/cli/admin-cli.js create ops 服务号
```

CLI 会打印一次性初始密码；首次登录须绑定两步验证。

**忘记运营密码**（在服务器项目目录执行，将 `ops` 换成你的管理员用户名）：

```bash
docker compose -f infra/docker-compose.prod.yml --env-file infra/.env.production \
  exec api pnpm exec node dist/cli/admin-cli.js reset-password ops
```

终端会**只显示一次**新密码；旧会话全部下线。运营站：`https://<ADMIN_DOMAIN>/`

## 4. 备份与恢复（OPS-03 / OPS-04）

**自动/手动备份：**

```bash
pnpm prod:backup
```

输出在 `infra/backups/*.sql.gz`；若配置 `BACKUP_S3_*` 会同步到异地桶。

**恢复演练（新主机）：**

1. 启动空 `postgres`，执行 `gunzip -c backup.sql.gz | psql ...`
2. 若使用 S3：同步附件桶到生产 `STORAGE_S3_BUCKET`；若 `local`：备份 `object_storage` 卷或服务器目录
3. `pnpm prod:up` 后验证聊天记录与图片

## 5. 监控

- 健康检查：`GET https://<CUSTOMER_DOMAIN>/api/health`（经 Caddy 反代）
- Compose 内置 `api` / `postgres` healthcheck
- 建议 crontab：`0 3 * * * cd /opt/privatechat && pnpm prod:backup`

## 6. 试运行（D2）

按 `docs/acceptance-tests.md` **NET-02 / NET-03** 在大陆与海外网络实测，记录延迟写入阶段报告。
