# 醒酒器桌宠官网 Docker 部署

在本项目目录执行以下命令。官网通过 Docker 构建 Vue 静态文件，由 Nginx 提供服务。

```sh
docker compose up -d --build --wait
docker compose ps
```

官网后台的窄 API 路由通过已有外部 Docker 网络 `homepage_homepage-network` 连接桌宠网关 `pets-backend-canary-gateway:9000`。请先确保该网络和网关已由现有部署启动；官网不会创建或发布网关。官网的公开 HTTPS 入口、后台鉴权和安装包下载方式不变。

- [官网首页](http://localhost:40007/)
- [下载页](http://localhost:40007/download/)

修改代码后重新执行启动命令即可更新。使用 `docker compose logs -f client` 查看日志，使用 `docker compose down` 停止服务。

## 安装包下载

[官网下载安装包](https://pets.giovan.cn/download/) 直连 [GitHub Releases](https://github.com/giovan110109-blip/pets-releases/releases/latest)，不由官网服务器传输安装包。官网自动识别最新的正式 Release；附件不齐或 GitHub API 暂时不可用时，仍提供已核验的 GitHub 链接。

发版顺序：
1. 在独立的公开发布仓库使用 `vX.Y.Z` 标签，上传 Windows EXE、对应 blockmap、`latest.yml` 和 macOS DMG。不要上传源码、配置或密钥。
2. 确认附件对未登录访问者可下载，再在原桌宠后台按平台发布同一份包。后台验 GitHub 附件大小和 SHA-512；不一致时不会推进正式更新渠道。
3. 已安装的新更新器仍从原服务登录和检查更新，随后直连 GitHub 下载。未支持 GitHub 的旧更新器保留原下载路径，直到用户安装支持该来源的新版本。

现有 `/installers/` 下的 0.2.16 分享链接会跳转到 GitHub；更早的历史链接不受本次切换影响。
