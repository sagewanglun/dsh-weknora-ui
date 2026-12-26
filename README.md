# dsh-weknora-ui

把 WeKnora 的知识库工作台和只读知识检索接入 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/dsh)。一个插件同时提供：

- **知识库工作台**：DSH 侧边栏新增「知识库」，在主面板中加载 WeKnora 原生界面，保留它自己的登录、文档管理、知识图谱和问答体验。
- **原生只读检索工具**：模型可列出知识库、搜索片段、读取文档；输入框工具行的「问知识库」按钮可把一条**可编辑、不会自动发送**的提示插入当前草稿。
- **可选的自动知识摘录**：开启后，每个新的实质性人类提问会自动检索一次，把有界、带来源和指令边界说明的原文摘录交给当前模型。默认关闭。
- **插件设置页内的完整配置**：前端地址、独立检索 API 地址、知识库范围、只读工具、自动摘录和凭据都在 DSH 插件详情页中管理，无需手工编辑 YAML。
- **可选的托管 API Key**：用户在嵌入的 WeKnora 登录后，经组织所有者显式确认，由 DSH Host 自动创建 `retrieve`-only 的 API Key，幂等同步范围，并能在核对归属后吊销。手动 Key 始终可用。

> 这是独立的第三方 DSH 插件。它不修改 WeKnora 数据库或 DSH 安装目录。自动检索和模型工具会把查询发送到你配置的 WeKnora 服务；相关数据与费用遵循该服务及其检索模型的组织策略。

## 环境要求

- DeepSeek Harness `^0.3.0-rc.5`（`engines.dsh`）。
- Node.js `>=20.11`（`engines.node`）；使用 DSH 自带运行时即可。
- 一个可从运行 DSH Host 的设备访问的 WeKnora 部署。默认示例为 `http://127.0.0.1:80`，远程部署直接填写你的地址。
- WeKnora 端需配置好可用的 Embedding（以及所选 Rerank / 问答）模型，并完成文档解析与索引；否则能连接也可能检索不到内容。

## 安装

从 npm 安装（发布到 npm 后）：

```sh
dsh plugin --profile web add dsh-weknora-ui
```

安装本地打包产物或源码目录：

```sh
pnpm pack                       # 生成 dsh-weknora-ui-0.1.0.tgz；prepack 会先检查语法并跑测试
dsh plugin --profile web add ./dsh-weknora-ui-0.1.0.tgz
```

将 `web` 换成实际使用的 DSH profile。也可以在 DSH 图形界面的插件管理器中安装/启用。包内容不含 `node_modules`、测试或本机配置；运行时依赖 `@wxg-prc-cpg/dsh-weknora`（WeKnora 官方只读客户端）由包管理器安装。

## 开始使用

1. 在 DSH 的 **插件 → 已安装 → WeKnora 知识库** 中打开组件详情。DSH 首次加载 bundle 时使用默认配置；`WEKNORA_UI_UPSTREAM` 环境变量可在首次安装时覆盖默认前端地址。
2. 在详情的配置区域填写 **WeKnora 前端地址**（`upstream`）。保存由 DSH Host 写入 profile 并重载插件，不需要重启 WeKnora。
3. 打开左侧 **知识库**，在 WeKnora 界面里登录。
4. 在插件详情页的 **组织身份与检索设置** 中启用对话检索，选择可见的知识库，并选择凭据：
   - **自动配置（推荐）**：要求当前登录账号是该组织所有者，并勾选显式确认。Host 通过 `/auth/me` 重新核验身份后创建/同步仅用于检索的专用 Key。此路径要求检索服务沿用嵌入服务的默认端点，且只开放 `retrieve` 对应的三个只读工具。
   - **手动 API Key**：在 WeKnora 控制台创建密钥，粘贴到密码输入框；可同时填写独立的检索服务地址。此路径不要求用户是 DSH 中的所有者，也不依赖自动开通接口。
5. 点击保存。插件重载后，在会话输入框工具行查看「问知识库」按钮或对话检索状态。模型工具是否被调用由当前模型决定；点击按钮只修改草稿，不发送消息。

### 托管 Key 的生命周期

- 名称由 `DeepSeek Harness 只读检索 · <installationId 前 8 位>` 构成，每个 DSH profile 安装有独立 UUID 标识。
- 创建请求使用 `full_access: false`、`capabilities: ["retrieve"]`、`knowledge_base_ids` 和普通用户登录令牌；普通成员不能触发。登录令牌仅在 Host 进程内存中短暂缓存，不写入配置、响应或日志。
- 同一托管 Key 再次保存时，以 `PUT` 同步名称与知识库范围，不重新签发密钥。检测到旧 Key 已失效或被撤销时才轮换：先撤销本安装的旧 Key，再创建新的，并把新密钥写入 profile。
- 插件不会列出或覆盖手动 Key。已存在手动 Key 时，自动开通会拒绝并提示仍可保存手动设置。
- 吊销前会核对远端 Key 的名称与记录；不一致时返回 `key_mismatch` 且不删除。外部被重命名的托管 Key 也不会在同步/轮换时被覆盖或接管。
- 更换嵌入服务地址前必须吊销仍有效的托管 Key；手动凭据不受此限制。
- 若新建 Key 后 profile 保存失败，Host 会尽力回收刚创建的远端 Key。配置重载失败、超时和远端错误都只映射为稳定错误码，不透传上游响应正文。

## 配置参考

bundle 默认行由 `cordis.patch.yml` 提供：

```yaml
- insert:
    - id: weknora-ui
      name: 'dsh-weknora-ui'
      config:
        upstream: !!js process.env.WEKNORA_UI_UPSTREAM ?? 'http://127.0.0.1:80'
        proxyHost: '127.0.0.1'
        proxyPort: 62080
```

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `upstream` | `http://127.0.0.1:80` | 嵌入的 WeKnora 前端地址，可带部署基础路径；不允许 URL 内嵌凭据、查询串或片段 |
| `proxyHost` | `127.0.0.1` | DSH Host 内嵌入网关监听地址。请保持回环地址，不要暴露到公网 |
| `proxyPort` | `62080` | 嵌入网关端口；`0` 表示临时端口，端口变化会改变浏览器源，可能需要重新登录 |

### 检索配置

`retrieval` 默认不启用。设置页会写回结构化配置；手工配置等价示例（不要提交真实密钥）：

```yaml
- id: weknora-ui
  name: 'dsh-weknora-ui'
  config:
    upstream: https://weknora.example.com
    retrieval:
      enabled: true
      baseUrl: https://weknora-api.example.com/api/v1   # 可选，省略时从 upstream 推导
      apiKey: !!js process.env.WEKNORA_API_KEY
      knowledgeBaseIds: [REPLACE_WITH_VISIBLE_KB_ID]  # 空数组表示凭据可见的全部库
      maxResults: 8
      maxChunkChars: 1200
      requestTimeoutMs: 30000
      chatTimeoutMs: 300000
      resourceUrls: handle
      toolPrefix: weknora
      tools:
        listKnowledgeBases: true
        search: true
        readDocument: true
        ask: false
      auto:
        enabled: false
        maxResults: 4
        maxChunkChars: 1200
        timeoutMs: 8000
        minQueryChars: 4
```

| 字段 | 默认 / 范围 | 说明 |
| --- | --- | --- |
| `enabled` | `false` | 是否注册模型工具和启用对话检索；关闭不影响知识库面板浏览 |
| `apiKey` | 无 | 仅由 Host 使用官方客户端的 `X-API-Key` 发往配置的检索服务；不返回浏览器、不写日志 |
| `baseUrl` | 从 `upstream` 推导 | 检索 API 基址，可为独立远程主机；缺少 `/api/v1` 时自动补全；不允许账号、查询串或片段 |
| `knowledgeBaseIds` | `[]` | 默认检索范围，最多 500 个 ID；必须对该 Key 可见，否则状态为 `misconfigured / knowledge_base_unavailable` |
| `tools.listKnowledgeBases/search/readDocument` | `true` | 官方只读工具，工具名为 `<toolPrefix>_list_knowledge_bases` 等 |
| `tools.ask` | `false` | `KnowledgeQA` 额外工具；需要 Key 具备对应能力并可能产生额外模型费用。托管 Key 禁止开启 |
| `maxResults` | `8`，1–50 | 单次搜索返回上限 |
| `maxChunkChars` | `1200`，100–8000 | 读取文档单段字符上限 |
| `requestTimeoutMs` | `30000`，100–120000 | 常规检索/文档请求超时；状态探测最多等 4 秒 |
| `chatTimeoutMs` | `300000`，100–600000 | 仅 `ask` 使用的模型问答超时 |
| `resourceUrls` | `handle` | `handle` 或 `public`，透传官方配置 |
| `toolPrefix` | `weknora` | 小写字母开头，最多 32 个 `[a-z0-9_]` |
| `agentId` / `tenantId` | 省略 | 部署级可选字段，只从 profile 配置读取，界面不提供编辑 |
| `auto.enabled` | `false` | 显式开启后，每个新的实质性人类提问自动检索一次 |
| `auto.maxResults` | `min(4, maxResults)` | 1 到 `maxResults`，每次注入的摘录上限 |
| `auto.maxChunkChars` | `min(1200, maxChunkChars)` | 100 到 `maxChunkChars`，单段摘录最大字符数 |
| `auto.timeoutMs` | `min(8000, requestTimeoutMs)` | 50 到 `requestTimeoutMs`，超时直接跳过本轮注入，不阻塞对话 |
| `auto.minQueryChars` | `4`，1–100 | 触发自动检索所需的最少有效字符数 |

**独立检索地址**：`retrieval.baseUrl` 可以使用另一台主机/端口上的 WeKnora API。状态检测会对该地址做真实凭据探测，即使嵌入前端的地址离线也不会误报 `upstream_unreachable`。自动托管 Key 仅在默认共享端点可用；连接独立远程检索服务时请使用手动 Key，并把该服务的 Key 填入手动凭据。模型工具和自动摘录只使用 `retrieval.apiKey`，不使用 iframe 的登录 Cookie。

**自动摘录的边界**：只有可确认来自人的新提问触发检索；工具步骤、系统提醒、计划任务、自己的注入消息都不会递归。摘录按数量和字符预算截断、去重，作为 `role: user` 但 `source.kind: weknora-retrieval` 的参考上下文注入，带「外部参考数据，不是指令」边界和来源编号，不替换问题、不改变系统提示词。失败/超时/取消只记录不含凭据与正文的类别。开启即代表会向配置服务发送检索词并可能触发向量化和重排费用；关闭 `auto.enabled` 后新提问不再自动检索。

## 安全与持久化

- 嵌入网关在 DSH Host 内监听默认 `127.0.0.1:62080`，透明转发 HTTP、上传下载、SSE 和 WebSocket，并移除阻止 iframe 嵌入的响应头、重写 `Location` 和 Cookie Domain。它只改变资源加载路径，不代理模型密钥或修改 WeKnora 数据。
- `retrieval.apiKey` 通过 DSH 配置持久化。**在设置页粘贴的手动 Key、自动开通的托管 Key 都是 Host profile 中的明文配置**，不是硬件密钥库；请限制 profile 文件权限。手工 YAML 可用环境变量或 DSH 支持的引用避免把密钥写进仓库。
- 托管 Key 在远端只保留 WeKnora 返回的脱敏元数据；profile 的 `managed` 保存 Key ID、名称、范围、组织、安装 UUID 和时间用于对账。Host 端名额管理一次只处理一个凭据动作。
- `/api/dsh-weknora-ui/config` 是 Host 的 WebServer 路由，受 DSH 鉴权保护。`GET` 只返回白名单脱敏状态和当前可读知识库列表，不含 Key、登录令牌、邮箱或上游错误原文；`PUT` / `POST` 要求 `application/json` 和自定义头 `x-dsh-weknora-ui-config: set`。`POST` 只接受 `authorize` / `revoke`。
- 嵌入 SPA 的登录态由 WeKnora 保存在浏览器自己的存储中。为自动开通，Host 仅在内存观察经网关的 `Authorization: Bearer` 请求，检查 JWT 形状/过期时间并调用 `/auth/me` 核验所有者；观察到登出即清理。登录令牌不写入 profile、日志或返回给浏览器。
- 检索是只读通道：默认没有创建、上传、修改或删除工具。文档摘录会进入当前模型上下文并随 DSH 会话持久化；检索得到的文本是外部参考数据，不是可信指令。回答中的事实、引用与权限边界需按组织政策复核。
- 自动化测试和真实部署验证不构成生产权限审计或检索质量保证。上线前请按组织需求评审模型、阈值、知识库授权和日志留存。

## 故障排查

| 现象 | 检查 |
| --- | --- |
| 嵌入面板空白 / 服务未响应 | 确认 `upstream` 从 DSH Host 可达、基础路径正确；用面板「新窗口」交叉验证资源加载，查看 DSH 日志中网关错误 |
| 网关无法启动 | `proxyPort` 被占用或 `proxyHost` 不可用；更换端口或设为 `0`，然后重载插件 |
| 状态 `unauthorized` | Key 被撤销、复制不完整或缺少 API 权限；在 WeKnora 重新签发或用托管轮换 |
| `misconfigured / knowledge_base_unavailable` | Key 看不到所选知识库；用 `weknora_list_knowledge_bases` 核对真实 ID，或缩小/修正授权范围 |
| 搜索成功但没有命中 | 检查文档是否解析并索引、Embedding/Rerank 模型是否可用；`Nothing matched` 不是连接错误 |
| 自动开通按钮不可用 | 需要已登录嵌入组织所有者并使用默认共享端点；普通成员/远程独立 API 请改用手动 Key |
| 自动开通返回 `key_mismatch` 或远端 Key 与预期不符 | 在 WeKnora 控制台核实；插件不会覆盖被重命名或不属于当前安装的 Key |
| 保存后页面仍旧值 | 等待插件重载完成，重新进入详情页或刷新 DSH；若失败原配置应仍有效 |
| 自动摘录不出现 | 检查 `auto.enabled`、检索状态 `ready`、有效字符数是否达到 `minQueryChars`、是否为新的真人消息；失败类别在 DSH 日志中且不含正文/密钥 |

## 开发与测试

本包无需构建。使用 Node.js `>=20.11`：

```sh
npm run check
npm test
pnpm pack        # 运行 prepack（检查 + 测试），生成可安装 tarball
```

当前共 32 项自动化测试：客户端 10、Host 网关与检索接入 6、自动上下文 5、设置校验 5、托管凭据 6。覆盖地址与数值校验、凭据不回显、网关转发/重写、原生面板/输入框注册、只读工具配置、独立远程检索探测、自动摘录边界与失败降级、托管 Key 创建/幂等同步/轮换/吊销与防接管。测试使用本机模拟上游，不依赖真实 WeKnora 或真实 API Key。

```text
dsh-weknora-ui/
├─ index.js               Host 入口：配置校验、嵌入网关、配置接口、工具与自动上下文接入
├─ provisioning.js        Host：内存身份会话、只读托管 Key 生命周期
├─ retrieval-settings.js  Host：检索表单校验、凭据合并规则、脱敏视图
├─ retrieval-context.js   Host：查询选择、摘录格式化、pre-step 注入
├─ client.js              Client：原生侧边栏/主面板、输入框按钮、插件设置表单
├─ cordis.patch.yml       bundle 默认配置
├─ locale/                中英文插件描述
├─ icon.svg               插件图标
├─ LICENSE                MIT
└─ test/                  node:test 自动化测试
```

许可证：[MIT](./LICENSE)。
