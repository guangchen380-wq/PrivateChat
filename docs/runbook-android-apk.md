# 安卓安装包（APK）分发：不经应用商店审核

适用于 **OPPO / vivo / 华为 / 夸克 / 自带浏览器** 无法「添加到主屏幕」的客户。

原理：用官方工具把现有聊天站（PWA）打成 **Android 壳应用**，你从自己服务器提供 **HTTPS 下载**，用户手动安装。不经过华为应用市场、OPPO 软件商店等，**没有商店审核**。

## 1. 生成 APK（负责人或开发在电脑上操作，做一次即可）

### 方式 A：仓库脚本（推荐，需 Node 与 GitHub 已 push）

```bash
pnpm prod:static
# 首次须设置签名密码（自行记录；用于生成 keystore，勿提交 Git）
export APK_SIGNING_PASSWORD='你的强密码'   # Windows: $env:APK_SIGNING_PASSWORD='...'
pnpm generate:apk         # 已签名 APK + .well-known/assetlinks.json
pnpm prod:static
DEPLOY_SSH=root@你的VPS pnpm deploy:apk
```

**勿选未签名包**：`signingMode: none` 的 APK 在手机上会提示「应用未安装 / 软件包似乎无效」。脚本默认 `new`/`mine` 签名。

再次打包时保留 `infra/apk-signing/privatechat.keystore`，用同一 `APK_SIGNING_PASSWORD` 执行 `generate:apk` 即可覆盖安装。

线上 `manifest` / 图标暂时 404 时，脚本会用 GitHub Raw 上的 `pwabuilder-manifest.webmanifest` 打包（壳内仍打开 `https://chat.hongyuanchat.com`）。

### 方式 B：PWABuilder 网站（无需 Android Studio）

1. 确保生产站已部署最新前端，且可访问：
   - `https://chat.hongyuanchat.com/`
   - `https://chat.hongyuanchat.com/manifest.webmanifest`
2. 打开 [PWABuilder](https://www.pwabuilder.com/)，输入 `https://chat.hongyuanchat.com`，点 **Start**。
3. 在 **Package for stores** 中选择 **Android**。
4. 按向导生成并下载 **APK**；签名选 **Create new**（不要选 None）。
5. 将文件重命名为 `privatechat-customer.apk`。
6. 复制到仓库：`apps/web/public/downloads/privatechat-customer.apk`。
7. 本地执行 `pnpm prod:static`，在服务器 `git pull` 后同样执行 `pnpm prod:static` 并 `restart caddy`。

**签名**：PWABuilder 会生成或让你提供 keystore。**务必备份 keystore**；以后更新 APK 必须用同一密钥签名，否则用户无法覆盖安装。

### 方式 C：Bubblewrap CLI（需 JDK + Android SDK）

见 Google 文档 [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap)。Manifest URL 填：
`https://chat.hongyuanchat.com/manifest.webmanifest`。

## 2. 客户下载地址

- 网页引导：`https://chat.hongyuanchat.com/download`
- 直链（放好 APK 后）：`https://chat.hongyuanchat.com/downloads/privatechat-customer.apk`

## 3. OPPO / ColorOS 安装步骤（发给客户）

1. 用 **系统浏览器** 或 **Chrome** 打开上面的 **/download** 页（不要用微信内置浏览器）。
2. 点 **下载安卓安装包**，等待下载完成。
3. 打开 **文件管理** → **下载**，点 `privatechat-customer.apk`。
4. 若提示「禁止安装未知应用」：
   - **设置** → **密码与安全** → **系统安全** → **安装外部来源应用**
   - 对 **文件管理**（或你用来安装的浏览器）→ **允许**。
5. 返回继续安装；出现「风险」提示时，选 **继续安装**（这是你方官方包，非商店渠道）。
6. 安装完成后，在桌面打开 **PrivateChat**，登录一次即可。

## 4. 运维注意

- 生产 Caddy 对 `/downloads/*` **单独走静态文件**，缺失 APK 时返回 **404**，不会把 `index.html` 当安装包（否则下载页会误报「已就绪」、用户装不上）。
- APK **不要提交到 Git**（体积大）；用 `.gitignore` 排除 `apps/web/public/downloads/*.apk`，在服务器或 CI 上放置文件后执行 `prod:static`。
- 更新网站后，一般 **不必** 重打 APK（壳内是网页）；仅当修改了 `start_url`、图标或需要改应用名时再重新打包。
- iPhone **无法**用此方式 sideload 给普通客户（需苹果开发者与企业分发，成本高）；iOS 客户仍用 Safari「添加到主屏幕」。

## 5. 合规提示（非法律意见）

自行托管 APK 在中国大陆需注意软件备案、隐私政策等要求；上线前请由负责人确认是否需 ICP / 应用软件备案。技术上看，**不经过商店审核** 不等于 **没有任何监管要求**。