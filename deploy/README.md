# Container Loader 部署

运行时使用 Node 24、Next.js standalone 和 SQLite。数据保存在 `/data`，Codex 配置与会话保存在 `/home/node/.codex`。应用以 UID/GID 1000 运行，健康检查覆盖首页、构建产物和 SQLite。

## 本地 Compose

```bash
docker compose -f docker-compose.local.yml build
docker compose -f docker-compose.local.yml up -d --wait
curl -fsS http://127.0.0.1:3000/api/health
```

`docker-compose.local.yml` 继承主文件的 app 配置并添加本地构建，可单独通过 `-f` 使用。默认监听主机回环地址，可通过 `APP_PORT=3100` 调整映射端口。具名卷由 Compose 项目管理，后续启动应沿用相同项目名。普通停机使用 `docker compose -f docker-compose.local.yml down`，保留持久卷。

## 生产主机初始化

主机需要 Docker Engine、Compose 2.24.0 或更新版本（支持可选 `env_file` 和 `--wait-timeout`）、Bash、Python 3、util-linux、rsync 和 OpenSSH。构建节点还需要 Git 与可用的 Docker Buildx。部署目录和共享目录必须为实际目录，部署用户需要 Docker 权限及目录写权限。

```bash
sudo install -d -m 700 -o "$USER" -g "$(id -gn)" /opt/container-loader /opt/container-loader/shared
test -w /opt/container-loader && test -w /opt/container-loader/shared
install -m 600 deploy/production.env.example /opt/container-loader/shared/production.env
```

编辑 `production.env` 后启动流水线。发布目录包含 `incoming/`、`releases/`、指向当前发布的 `current` 符号链接及 `shared/image-transfer/image.tar` 增量传输基线。每次发布使用独立 SHA/构建号，校验归档 SHA256、镜像 ID 与 OCI revision，获取 `flock` 后启动应用并等待健康检查，随后同步 Magpie、原子更新 `current`。失败时自动恢复上一发布并重新同步网关。

## HTTPS 与 SSE 反向代理

反向代理需传递访问域名及协议，允许 50 MB 请求体，关闭响应缓冲并提高读取超时。以下 Nginx 配置放在已有 HTTPS server 内。

```nginx
client_max_body_size 50m;
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_read_timeout 3600s;
}
```

Caddy 可使用以下站点配置，`flush_interval -1` 即时刷新流式响应。

```caddyfile
loader.example.com {
    request_body {
        max_size 50MB
    }
    reverse_proxy 127.0.0.1:3000 {
        header_up X-Forwarded-Host {http.request.host}
        header_up X-Forwarded-Proto {http.request.scheme}
        flush_interval -1
    }
}
```

`CONTAINER_LOADER_TRUST_PROXY` 默认为 `false`。仅在 Nginx、Caddy 等反向代理覆盖 `X-Forwarded-Host` 和 `X-Forwarded-Proto`，且 `APP_BIND_ADDRESS=127.0.0.1` 时将其设为 `true`。

`CONTAINER_LOADER_ALLOWED_ORIGINS` 是服务端源白名单，用于同一部署通过反向代理或多个域名访问时补充允许的来源。使用逗号分隔完整的源，单一同源访问可留空。第三方跨站 CORS 维持关闭。

`INTERNAL_MCP_URL` 接受完整 HTTP(S) MCP 地址，默认连接容器内部 `PORT=3000`，映射主机端口后仍可使用。

## Codex 配置与 Magpie

镜像包含固定版本 `@openai/codex@0.174.0`。健康检查成功后，可将主机配置导入正在运行的应用。

### 文件解析与沙箱

Codex 在 `/data/workspaces` 下使用各客户端独立的工作目录。原始附件复制到只读的 `uploads/`，派生文件写入 `artifacts/`。Linux 文件权限策略限定 shell 可见的目录，并关闭网络。镜像提供 Node.js 24、只读 Python 环境 `/opt/office`、LibreOffice、Poppler、Pandoc、Tesseract 英文与简体中文 OCR 和 Noto CJK 字体。LibreOffice 转换需在容器运行环境执行，其本地 IPC 依赖的系统调用受 Codex 沙箱限制。工具清单位于镜像内 `/usr/local/lib/container-loader/office-tools.md`。

应用以 UID 1000 运行并启用 `no-new-privileges:true`。镜像使用 Codex 自带的 `bwrap`。发布包包含经 SHA256 校验的 `deploy/seccomp-codex-bwrap.json`，允许 `bwrap` 使用所需的命名空间和挂载系统调用。可通过 `APP_SECCOMP_PROFILE` 覆盖该路径。

在启用 AppArmor 用户命名空间限制的 Ubuntu 24.04+/26.04 主机上，从包含 `deploy/` 的仓库目录安装并加载策略。

```bash
sudo install -m 644 deploy/apparmor-container-loader-app /etc/apparmor.d/container-loader-app && sudo apparmor_parser -r /etc/apparmor.d/container-loader-app
```

在 `shared/production.env` 设置 `APP_APPARMOR_PROFILE=container-loader-app` 后重新创建容器。Compose 默认使用 `docker-default`，适用于无需加载上述主机策略的环境。

### 导入主机配置

```bash
bash deploy/import-codex-config.sh --project container-loader --source "$HOME/.codex" --restart
```

脚本复制 `config.toml`、可选的 `auth.json` 以及 `model_catalog_json` 引用文件，重写目录后通过容器内 Codex CLI 验证，备份后原子替换。可使用 `--container` 指定容器。重新启动会中断当前任务，应在空闲时执行。

使用环境变量认证的 provider 可将 `OPENAI_API_KEY` 等变量写入 `/opt/container-loader/shared/provider.env`，执行 `chmod 600 /opt/container-loader/shared/provider.env`，并在 `production.env` 中设置 `CODEX_PROVIDER_ENV_FILE=/opt/container-loader/shared/provider.env`。Compose 创建容器时会注入文件中的环境变量。Jenkins 部署会保留 `shared/` 下的文件。

若主机 Codex 使用 `127.0.0.1:3425` 的 Magpie 服务，请以运行该用户级 systemd 服务的非 root 用户执行以下操作。

```bash
bash deploy/import-codex-config.sh --project container-loader --magpie-gateway --restart
```

此操作创建专用 `container-loader-` 网关密钥，将 provider 设置为 `container_loader_magpie`，写入 `~/.local/state/container-loader/magpie-gateway.json` 和用户级 `magpie.service.d/zz-container-loader-gateway.conf`，重启 Magpie，并验证排除客户端 403、缺少密钥 401、应用密钥 200。配置和密钥状态按 0700/0600 保存，失败后恢复原配置。主机需 Python 3 与 flock，运行镜像通过 Node 和 smol-toml 处理配置。每次重建容器后执行 `--sync-magpie-gateway` 更新容器 IP 白名单，Jenkins 发布脚本会自动执行。SSH 部署用户应为同一个 Magpie 服务所有者。

### 自动保持与主机模型一致

当主机 Magpie 刷新 `magpie-models.json` 或修改 `~/.codex/config.toml` 默认模型时，可执行轻量幂等同步（不重启 Magpie，配置无变化时直接跳过，支持实时重载的镜像会在空闲时自动重载 `codex app-server`，无需重启容器）：

```bash
bash /opt/container-loader/current/import-codex-config.sh --project container-loader --sync-config --restart-legacy
```

如需在主机文件变更时自动同步，可安装用户级 systemd `.path` 监听器（默认监听 `$HOME/.codex/config.toml` 及其中引用的 `model_catalog_json` 文件）：

```bash
bash /opt/container-loader/current/import-codex-config.sh --project container-loader --install-sync-watcher
```

如需停用并清理该监听器：

```bash
bash /opt/container-loader/current/import-codex-config.sh --remove-sync-watcher
```

## Jenkins 与 GHCR

Jenkins 节点标签为 `docker-linux`，SCM 分支设为 `*/deploy`，启用 GitHub webhook。配置以下凭据。

- `container-loader-deploy-ssh` 为 SSH 私钥凭据，用户名使用部署用户。
- `container-loader-known-hosts` 为预先核实指纹的 known_hosts 文件凭据。

首次手动填写 `DEPLOY_HOST`，其余参数默认端口 22、目录 `/opt/container-loader`、项目 `container-loader`。流水线验证 deploy 分支当前 HEAD，构建 Linux `test`、`runtime-test` 和 `runtime` 阶段，流式导出镜像和校验和，经严格主机校验的 SSH/rsync `--copy-dest` 增量传输，健康后激活。保留当前及上一成功发布的镜像，并保护容器正在引用的镜像。`.ci/` 产物不会进入构建上下文。

推送 `v*` tag 或手动启动 GitHub Actions 会在原生 amd64/arm64 runner 分别测试和构建，推送到小写 `ghcr.io/<owner>/<repo>`，再合并多架构 manifest。私有 GHCR 拉取需预先登录。该流程发布镜像，生产自动部署由 Jenkins 管理。

## 回滚与备份

失败发布会尝试恢复上一镜像，并保留失败现场。手动回滚时选择已验证的历史 release，沿用共享配置及原项目名。

```bash
set -Eeuo pipefail
root=/opt/container-loader
previous="$root/releases/<sha>-<build>"
project="$(cat "$root/shared/project-name")"
APP_IMAGE="$(cat "$previous/image-ref")" docker compose --project-name "$project" \
  --env-file "$previous/runtime.env" --env-file "$root/shared/production.env" \
  --env-file "$previous/image.env" -f "$previous/compose.yml" \
  up -d --no-deps --no-build --pull never --wait --wait-timeout 120 app
container="$(docker ps -q --filter "label=com.docker.compose.project=$project" --filter label=com.docker.compose.service=app)"
bash "$previous/import-codex-config.sh" --container "$container" --sync-magpie-gateway
ln -s "releases/$(basename "$previous")" "$root/.current-rollback"
mv -Tf "$root/.current-rollback" "$root/current"
```

手动回滚期间暂停发布，并在回滚后更新 `shared/retained-images` 为当前和希望保留的上一镜像引用，再进行清理。发布回滚保留数据卷内容。备份时暂停 app，归档其 `/data` 和 `/home/node/.codex` 两个卷，同时保存共享环境配置及 Magpie 私有状态，然后启动 app。SQLite 备份应包含 WAL/SHM，或在停机后归档整个 `/data`。恢复目录归属 UID/GID 1000，权限 0700。密钥和认证备份按私密文件保管。
