# WeKnora 知识库 · DeepSeek Harness 插件

GitHub 仓库：<https://github.com/sagewanglun/dsh-weknora-ui>

把正在运行的 **WeKnora 前端完整接入 DeepSeek Harness**。安装后，DSH 侧边栏会出现「知识库」入口；点击后，主面板直接显示 WeKnora 原生前端，而不是重写一个功能缩水的搜索框。

## 能做什么

面板加载的是 WeKnora 自带的完整 SPA，因此 WeKnora 前端提供的能力都在同一个界面中，包括但不限于：

- 登录、注册、租户/空间切换与账号设置
- 知识库总览、创建、配置与删除
- 文档上传、解析状态查看、文档管理与知识图谱
- 知识检索、测试与结果查看
- 知识问答、会话与引用来源
- Agent、模型、MCP、系统设置等 WeKnora 官方界面提供的页面

插件不复制、不重写 WeKnora 页面逻辑，也不修改 WeKnora 源码或数据库。WeKnora 升级前端后，插件会直接加载新界面。插件本身只提供 DSH 集成与一层透明的本机网关；它不新增 WeKnora 原本没有的业务功能。

## 使用

1. 保持 WeKnora 服务运行（默认地址 `http://127.0.0.1:80`）。
2. 在 DSH 中打开侧边栏的 **知识库**。
3. 按 WeKnora 原生页面提示登录或注册，然后像使用独立 WeKnora 一样使用全部前端功能。

面板顶部提供：

- **刷新**：重新挂载 WeKnora 页面，重新读取网关配置。
- **新窗口**：在浏览器新标签页打开同一个网关地址；如果嵌入受到浏览器策略影响，可用它作为独立窗口使用。

## 安装

本项目是一个独立的 DSH 本地 bundle，无需单独安装 npm 依赖或构建客户端：

```powershell
git clone https://github.com/sagewanglun/dsh-weknora-ui.git
```

仓库根目录结构：

```text
dsh-weknora-ui
├─ index.js             Host 端：本机 WeKnora 网关 + DSH 配置路由
├─ client.js            Client 端：原生侧边栏入口 + 主面板 iframe
├─ cordis.patch.yml     DSH bundle 配置行
├─ locale/              插件详情的多语言标题与说明
├─ icon.svg             插件图标
└─ test/                网关与客户端自动化测试
```

在已运行的 DSH 中通过 Plugin Manager 安装本目录即可；也可以使用宿主提供的 bundle 安装接口。安装后插件默认启用，无需手工编辑 profile 文件。卸载或禁用插件时，入口和配置路由会被移除，网关也会关闭。

首次安装或更新插件后，如果侧栏还没有出现「知识库」，请重新加载或重启 DSH，让新的客户端模块生效；不需要重启 WeKnora。

## 配置

默认情况下不需要任何配置，插件使用以下值：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `upstream` | `http://127.0.0.1:80` | WeKnora 前端地址。使用 Docker Compose 默认部署时通常是 80 端口；开发模式可能是 `http://127.0.0.1:5173` 等 |
| `proxyHost` | `127.0.0.1` | 网关监听地址。浏览器能访问到的 DSH 本机部署保持回环地址即可 |
| `proxyPort` | `62080` | 网关端口。设为 `0` 由系统分配空闲端口 |

`cordis.patch.yml` 中的默认配置为：

```yaml
- insert:
    - id: weknora-ui
      name: '@local/dsh-weknora-ui'
      config:
        upstream: !!js process.env.WEKNORA_UI_UPSTREAM ?? 'http://127.0.0.1:80'
        proxyHost: '127.0.0.1'
        proxyPort: 62080
```

在 DSH 的 profile 补丁中按 `id: weknora-ui` 覆盖 `config` 即可，例如把 `upstream` 指向 `http://127.0.0.1:8080` 或另一个 WeKnora 前端端口。`upstream` 必须是不含用户名/密码的 `http` 或 `https` 地址，可以带基础路径。

```yaml
- id: weknora-ui
  name: '@local/dsh-weknora-ui'
  config:
    upstream: http://127.0.0.1:5173
    proxyHost: 127.0.0.1
    proxyPort: 62080
```

## 为什么需要本机网关

WeKnora 的 nginx 返回 `X-Frame-Options: SAMEORIGIN`，并且前端使用根路径资源（`/assets/...`）和同源 `/api/v1/...` 接口。直接把 `http://127.0.0.1:80` 塞进 DSH 的 iframe 会被浏览器拒绝，直接改写 WeKnora 源码又会让升级和维护变复杂。

插件采用以下结构：

```text
DSH 页面 (http://127.0.0.1:62009)
  └─ 原生 main 面板
       └─ iframe http://127.0.0.1:62080/
            └─ DSH Host 插件内的本机 HTTP 网关
                 └─ WeKnora 前端 http://127.0.0.1:80
```

DSH 桌面版使用 `dsh-app://app/` 虚拟源，因此客户端不会把回环网关地址替换成页面的 `hostname`（那是 `app`，浏览器无法解析）；只有 `proxyHost` 是通配绑定地址时，才使用页面主机名。

网关透明转发请求、响应、文件上传、下载、SSE 流与 WebSocket 升级，除了去掉阻止嵌入的响应头外不修改前端代码：

- 移除 `X-Frame-Options`、`Content-Security-Policy`、`Content-Security-Policy-Report-Only` 以及会妨碍嵌入的 COOP/COEP 头。
- 将绝对 `Location` 重写为网关地址，支持登录跳转。
- 去掉 `Set-Cookie` 中的 `Domain=`，让 Cookie 绑定到网关源。

插件 Host 端只注册一个带 DSH 鉴权的配置接口 `GET /api/dsh-weknora-ui/config`，返回网关端口、上游是否可达等信息。iframe 的所有地址由插件根据这份配置生成。

## 安全与数据

- 网关默认只监听 `127.0.0.1`。同一台机器上能访问该端口的程序或用户可以直接连接它，这与本机其他开发服务类似；不要把 `proxyHost` 改成公网地址。
- 配置接口走 DSH 自带 WebServer 的默认鉴权，未登录 DSH 的请求会被宿主拒绝。
- WeKnora 的登录令牌由 WeKnora 前端保存在浏览器 localStorage 中，数据仍由 WeKnora 后端处理；插件不读取、不缓存、不上传令牌或知识库内容。
- 网关不记录请求正文。插件只写启动与关闭日志。
- 因为保留了 WeKnora 自带的完整前端，iframe 内页面的主题、字体与语言由 WeKnora 自己控制，不会继承 DSH 的深浅色主题或界面语言。DSH 外层的入口、工具栏和加载/错误提示仍使用 DSH 主题 token 与中英文 locale。
- 更换 `proxyPort` 会改变浏览器源（origin），已有登录状态可能需要重新登录；WeKnora 自身若已持久化在对应源的 localStorage，则刷新即可恢复。

## 故障排查

| 现象 | 原因与处理 |
| --- | --- |
| 顶部显示「WeKnora 服务未响应」 | WeKnora 没有运行、`upstream` 地址写错，或容器端口没有映射到预期地址。先确认 `upstream` 可以直接在浏览器打开，再点击「重试」 |
| 显示「本地 WeKnora 网关启动失败」 | 默认端口 `62080` 已被占用，或 `proxyHost` 在本机不可用。把 `proxyPort` 改为 `0` 或另一个空闲端口，或释放端口后重启/重新启用插件 |
| 显示「无法打开 WeKnora 知识库」 | DSH 自身会话过期、配置路由无法访问，或网关返回了非 JSON 响应。重新登录 DSH 后点击「重试」 |
| 面板显示连接提示超过几秒 | 查看 WeKnora 容器状态、DNS/代理环境；点击「刷新」重建连接 |
| 已加载但页面空白 | 打开 DSH 开发者工具查看 iframe 请求与控制台，确认 `/assets/...` 资源能通过网关返回 200；用「新窗口」交叉验证 |
| 刚安装或更新后没有「知识库」入口 | 重新加载或重启 DSH，让新的客户端模块生效；WeKnora 服务本身无需重启 |
| 新建知识库时停在「模型配置」 | 当前 WeKnora 账号/租户还没有为知识库选择 LLM 与 Embedding 模型。这是 WeKnora 原生页面要求，先在 WeKnora 中配置可用模型即可继续 |
| 改为 `proxyPort: 0` 后每次重启都需要重新登录 | 系统分配端口会变化，浏览器 origin 随之变化。改回一个固定空闲端口可保留登录源 |

## 开发与验证

需要 Node.js 20+。无需 `npm install`：

```powershell
npm run check
npm test
```

当前共 7 项测试，覆盖配置校验、网关路径/请求转发、删除嵌入限制头、Cookie 与 Location 重写、SSE 流式响应、配置路由与卸载清理；客户端测试还覆盖 `locale` 服务注入、DSH 桌面虚拟源下的回环网关地址、通配绑定、IPv6 与非法端口。

已在 Windows 上的当前 DSH 桌面版中完成以下真实验证：

- 通过 Plugin Manager 安装并启用，侧栏出现原生「知识库」入口，主面板工具栏显示刷新、新窗口与嵌入状态。
- iframe 经插件网关成功加载 WeKnora 完整 SPA，桌面虚拟源下地址正确为 `http://127.0.0.1:62080/`。
- 在插件面板内成功登录 WeKnora；通过同一网关还加载了知识库、智能体、自动化、工具箱、共享空间、产物页面，未见控制台错误。
- 网关的静态资源、SPA 路由、登录 API、流式响应与配置鉴权可用，停用/重新启用时端口会关闭/恢复。

验证边界：本次测试用的 WeKnora 环境没有为测试租户配置 LLM 与 Embedding 模型，因此原生「新建知识库」向导停在必填的「模型配置」步骤，未能继续验证文档上传、检索与问答等依赖模型的功能。这是 WeKnora 服务的数据配置条件，不是插件加载或嵌入故障；在 WeKnora 中配置模型后即可使用完整前端。

## 目录

- [index.js](./index.js)：Host 插件入口，校验配置、启动/关闭回环网关、注册 DSH 配置路由
- [client.js](./client.js)：Client 模块，通过原生 `sidebar.panellist`、`main` 槽位呈现入口和面板
- [cordis.patch.yml](./cordis.patch.yml)：bundle 默认配置
- [locale/zh.json](./locale/zh.json)、[locale/en.json](./locale/en.json)：插件详情页文案
- [icon.svg](./icon.svg)：插件图标
- [test/gateway.test.mjs](./test/gateway.test.mjs)：网关与 Host 插件自动化测试
- [test/client.test.mjs](./test/client.test.mjs)：客户端地址构造、服务注入与测试加载
