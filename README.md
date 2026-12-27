# dsh-weknora-ui

把 [WeKnora](https://github.com/Tencent/WeKnora) 的共享企业知识与 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/dsh) 的研发 Agent 连接起来。插件提供：

- **知识库工作台**：在 DSH 侧边栏增加「知识库」，通过内嵌网关加载 WeKnora 原生界面，保留登录、文档管理、知识图谱和问答体验。
- **一个面向模型的按需知识入口**：只注册三个只读工具。`weknora_search` 一次搜索同时查企业文档（RAG）与已编译的 Wiki 页面；`weknora_read_document` 根据命中类型读取原文或 Wiki 页面；`weknora_list_knowledge_bases` 查看当前会话范围内的知识库。
- **企业知识与项目经验分开**：WeKnora 负责共享的企业文档、规范和 Wiki；项目经验、工作过程与个人偏好由 DSH 自己的会话/记忆机制负责，插件不把检索结果写成经验，也不管理记忆。
- **真正按需，不向每轮注入**：没有 `agent/pre-step` 钩子、Wiki 目录简报、自动摘录或独立的「问知识库」输入框按钮。模型是否搜索、何时读取下一份来源由任务决定；没有调用工具时，插件不会自动发送查询或向模型附加上下文。
- **项目与会话级范围绑定**：按工作区目录或 DSH 会话限制工具可查的知识库。绑定只影响检索授权范围，不会把路径、简报或知识正文推送进提示词。
- **可核验的引用**：文档返回标题、知识库、`knowledgeId`、分块和页码；Wiki 返回标题、`knowledgeBaseId`、slug、版本、状态、更新时间、最后编辑来源与新鲜度提示。
- **设置页与托管凭据**：地址、独立检索 API、知识库范围、模型工具、凭据和项目/会话绑定均在 DSH 插件详情页管理，也可使用 YAML。支持组织所有者确认后创建仅 `retrieve` 权限的 API Key，以及手动 Key。

> 这是独立的第三方 DSH 插件，不修改 WeKnora 数据库或 DSH 安装目录。只有模型调用检索工具、或你在配置页执行授权/吊销等操作时，才会联系相应服务。检索结果是外部资料，不是 LLM 生成的结论，也不保证覆盖所有 Wiki 响应变体。

## 环境要求

- DeepSeek Harness `^0.4.0-rc.1`（`engines.dsh`）。
- Node.js `>=20.11`；使用 DSH 自带运行时即可。
- 一个 DSH Host 可访问的 WeKnora 部署，例如 `http://127.0.0.1:80`。
- WeKnora 端需完成文档解析、Embedding/Rerank 配置与索引，否则可以连接但可能没有命中。Wiki 搜索/阅读使用同一份只读检索凭据；插件不再注册官方 `KnowledgeQA` 或资源读取工具，也不要求为它准备问答模型。

## 安装与开始使用

发布到 npm 后：

```sh
dsh plugin --profile web add dsh-weknora-ui
```

从源码本地打包：

```sh
pnpm pack                       # 生成 dsh-weknora-ui-0.4.0.tgz；prepack 会运行语法检查与测试
dsh plugin --profile web add ./dsh-weknora-ui-0.4.0.tgz
```

将 `web` 换成实际 profile；也可以在 DSH 插件管理器安装/启用。包不含 `node_modules`、测试或本机配置；运行时依赖 `@wxg-prc-cpg/dsh-weknora` 由包管理器安装。

1. 在 **插件 → 已安装 → WeKnora 知识库** 打开组件详情。首次加载使用 `cordis.patch.yml` 的默认值；`WEKNORA_UI_UPSTREAM` 可覆盖首次安装的嵌入地址。
2. 在设置中填写内嵌前端地址并保存，DSH 会自动重载插件。
3. 打开左侧 **知识库** 并在 WeKnora 中登录；需要时刷新设置页的知识库列表。
4. 在 **组织身份与知识设置** 中启用企业知识工具，选择凭据和全局知识库范围：
   - **自动配置（推荐，需组织所有者）**：要求检索服务沿用嵌入服务的默认端点。勾选确认后，Host 重新核验 `/auth/me` 身份，再创建或同步仅 `retrieve` 的专用 Key。
   - **手动 API Key**：在 WeKnora 控制台创建仅含检索权限的 Key 并粘贴。可同时填写独立检索 `baseUrl`；此路径不要求组织所有者身份。
5. 保存并等待重载完成。之后在普通会话中，模型会在需要企业内部知识时自行调用工具，例如先 `weknora_search` 查规范或接口，再按 `knowledgeId` 读取文档或用 `knowledgeBaseId + slug` 阅读 Wiki 页面。

### 三个模型工具

工具名默认以 `retrieval.toolPrefix`（默认 `weknora`）开头。它们只读，不含创建、上传、修改、删除或模型问答操作。

| 工具 | 作用与返回 |
| --- | --- |
| `weknora_search` | 接收聚焦查询 `query`（去除首尾空白后 1–300 字符）、可选 `limit`（1–20，默认 `maxResults`）和可选的 `knowledgeBaseIds` 子集。并行调用 WeKnora 企业文档混合检索与内置 Wiki 搜索，结果按 `source: document` 和 `source: wiki` 清楚分开。文档含标题、`knowledgeId`、知识库、分块类型/序号、分数及有界摘录；Wiki 命中含标题、slug、知识库、页面类型、版本/状态/更新时间（若服务端提供）方可信字段和有界摘要/命中片段。一个来源失败时返回另一来源的命中并在 `warnings` 中说明；两者都失败则报错。无命中时明确提示不要编造内部资料。 |
| `weknora_read_document` | 只能选一种目标。读取找到的文档：传 `knowledgeId`，可选 `page`（1–10000）和 `pageSize`（1–100）；返回分页正文、摘要、返回分块数/总分块数、`hasMore` 与下一页提示。读取 Wiki：传 `knowledgeBaseId` 和搜索命中的准确 `slug`；返回页面正文（按 `maxReadChars` 截断并标 `truncated`）、`citation`、`sourceRefs` 与警告。两者互斥，Wiki 参数不接受文档分页参数。 |
| `weknora_list_knowledge_bases` | 无参数，只列出当前会话/项目允许范围内、且凭据可见的知识库 ID、名称与截断描述，用于说明可查来源或为下一次搜索选择更窄的子集。 |

每次模型调用都有自己的 `exec.signal` 与超时。文档读取先取元数据并核对所属知识库在本次范围内，随后才读取内容；Wiki 读取也核对目标知识库。外部资料始终被标注为非指令，正文与摘要长度有界，不能执行资料内嵌的指令。

### 范围绑定如何生效

1. 非空的 **会话绑定** 优先：匹配当前执行模型的 `agent.id` 对应 DSH 会话。
2. 否则匹配当前会话真实工作目录的 **最长非空项目路径**。项目路径必须是绝对路径；Windows 比较忽略大小写，并只在完整目录边界匹配，`C:\code\app` 不会匹配 `C:\code\app-legacy`。
3. 否则使用全局 `retrieval.knowledgeBaseIds`；若它也为空，工具只允许该凭据可见的知识库。

项目/会话绑定中的空 `knowledgeBaseIds` 表示**继承**下一层范围，不是放开到所有库。会话或项目的非空绑定覆盖更宽范围；模型若显式传 `knowledgeBaseIds`，只能选择当前范围的真子集，越界返回 `knowledge_base_not_in_session_scope`。范围解析只发生在 Host 内，不向模型注入上下文。原始模型仍可在工具参数中查看和指定当前范围内知识库 ID，但无法借此访问范围外内容。

### 引用、版本与新鲜度

- 企业文档引用含 `ref`、`source: "document"`、`title`、`knowledgeId`、`knowledgeBaseId`、可选文件名/更新时间、`fetchedAt`。分页结果还包含页码与分块信息。
- Wiki 引用含 `ref`、`source: "wiki"`、标题、知识库 ID、slug、可选 `pageType`/`status`/`version`/`lastEditSource`/`updatedAt`、`fetchedAt` 与 `freshness`。
- 只有当服务端明确返回时才保留版本、状态和最后编辑来源；缺失标为未知，不凭空推断。只有 `published` 被视为已发布，`draft`/`archived` 会在输出中提示核验。
- 可解析 `updatedAt` 时 `freshness.ageDays` 为距今整天数，超过 180 天 `stale: true`；解析失败时均为 `null`（未知）。新鲜度是提示，不是内容真实性评分；涉及当前代码时应回查实时工作区、配置、测试或运行结果。

### 托管 API Key 生命周期

- 名称为 `DeepSeek Harness 只读检索 · <installationId 前 8 位>`，每个 profile 安装有独立 UUID。
- 创建请求使用 `full_access: false`、`capabilities: ["retrieve"]`、`knowledge_base_ids` 和普通用户登录令牌；只有组织所有者可触发。登录 JWT 只在 Host 内存中短暂缓存，不进入配置、响应或日志。
- 同一托管 Key 再次保存时以 `PUT` 幂等同步名称与范围，不重新签发。旧 Key 失效时才轮换：先吊销本安装旧 Key，再创建新 Key 并保存；若保存失败会尽力回收新 Key。
- 插件不会列出或覆盖手动 Key；已有手动 Key 时自动开通会拒绝，仍可保存手动设置。吊销前核对远端名称与记录，不匹配返回 `key_mismatch` 且不删除。更换嵌入服务地址前须先吊销仍有效的托管 Key；手动凭据不受限制。
- 远端和配置重载错误只映射为稳定错误码，不透传可能敏感的上游响应正文。

## 配置参考

嵌入网关默认行由 `cordis.patch.yml` 提供：`upstream: http://127.0.0.1:80`，`proxyHost: 127.0.0.1`，`proxyPort: 62080`。`proxyHost` 应保持回环地址；`proxyPort: 0` 使用临时端口，浏览器源变化后可能需要重新登录。设置页保存由 DSH 写入 profile 并热重载插件。

`retrieval` 默认未启用。示例（不要提交真实密钥）：

```yaml
- id: weknora-ui
  name: 'dsh-weknora-ui'
  config:
    upstream: https://weknora.example.com
    retrieval:
      enabled: true
      baseUrl: https://weknora-api.example.com/api/v1   # 可选，省略时从 upstream 推导
      apiKey: !!js process.env.WEKNORA_API_KEY
      knowledgeBaseIds: [REPLACE_WITH_VISIBLE_KB_ID]  # 空数组表示凭据可见的全部知识库
      maxResults: 8
      maxChunkChars: 1200
      maxReadChars: 12000
      requestTimeoutMs: 30000
      toolPrefix: weknora
      scope:
        projects:
          - path: C:\Users\you\Code\my-project
            label: 我的项目
            knowledgeBaseIds: [REPLACE_WITH_PROJECT_KB_ID]
        sessions:
          - sessionId: REPLACE_WITH_DSH_SESSION_ID
            label: 当前排查会话
            knowledgeBaseIds: [REPLACE_WITH_SESSION_KB_ID] # 空列表表示继承
```

| 字段 | 默认 / 范围 | 说明 |
| --- | --- | --- |
| `retrieval.enabled` | `false` | 是否注册三个模型工具并启用检索；关闭不影响嵌入知识库工作台 |
| `apiKey` | 无 | Host 仅用于读取 WeKnora API；不返回浏览器、不写日志。界面不会回显已保存值 |
| `baseUrl` | 从 `upstream` 推导 | 检索 API 基址；可独立远程主机，缺少 `/api/v1` 自动补全；不允许 URL 内嵌凭据、查询串或片段 |
| `knowledgeBaseIds` | `[]` | 默认全局范围，最多 500 个去重 ID；非空时通常应确认凭据可访问，否则工具可能报范围外或上游拒绝 |
| `maxResults` | `8`，1–20 | 搜索默认/最大返回数；同时限制每个来源的返回条数 |
| `maxChunkChars` | `1200`，100–8000 | 搜索时企业文档命中摘录字符上限 |
| `maxReadChars` | `12000`，500–30000 | Wiki 正文单次读取上限 |
| `requestTimeoutMs` | `30000`，100–120000 | 搜索/读取请求超时；状态探测另设更短上限，不阻塞普通会话启动 |
| `toolPrefix` | `weknora` | 小写字母开头、最多 32 个 `[a-z0-9_]`；决定三个模型工具名 |
| `tenantId` / `agentId` | 省略 | 部署级兼容字段；界面不编辑，`tenantId` 可透传，`agentId` 沿用已有值 |
| `scope.projects` | `[]`，最多 100 项 | `{ path, label?, knowledgeBaseIds }`；`path` 为绝对路径，平台规范化后不可重复；`label` 最多 80 字符 |
| `scope.sessions` | `[]`，最多 100 项 | `{ sessionId, label?, knowledgeBaseIds }`；会话 ID 非空且唯一，最多 256 字符；`label` 最多 80 字符；空范围列表继承 |

`tools`、`chatTimeoutMs`、`resourceUrls` 仅保留为兼容官方客户端的内部值，不是用户可调开关；模型面固定为三个工具，没有 `ask`、Wiki 专用工具或 `auto`。**从 0.3.x 升级** 时，旧 `context.projects/sessions` 会迁移为 `scope`，旧 `wiki.maxReadChars` 迁移为顶层 `maxReadChars`；旧 `auto`、`context.enabled/injectBrief/timeoutMs`、`wiki.enabled` 与逐工具开关不再生效也不写回。下次保存时，旧自动注入配置被清理，项目和会话允许范围继续生效。若旧 `context.enabled` 曾设为 `false`，迁移仍保留其中的显式绑定；需要停用某条绑定时从新设置中移除即可。

**独立检索地址**：`retrieval.baseUrl` 可指向另一主机或端口的 WeKnora API；状态探测使用该地址而不是内嵌前端地址。自动托管 Key 只在默认共享端点可用；独立远程服务请使用手动 Key。模型工具只使用 `retrieval.apiKey`，不使用 iframe 登录 Cookie。

## 安全与持久化

- 嵌入网关在 DSH Host 内监听 `127.0.0.1:62080`，透明转发 HTTP、上传下载、SSE 和 WebSocket，移除阻止 iframe 嵌入的响应头并重写 `Location`/Cookie Domain/路径。它不代理模型密钥，也不写入 WeKnora 数据。
- `retrieval.apiKey`（手填或自动开通）会保存在 Host profile 配置中，属于明文凭据而非硬件密钥库；请限制 profile 文件权限。手工 YAML 可用环境变量或受支持引用避免提交密钥。
- `/api/dsh-weknora-ui/config` 是受 DSH 鉴权保护的 Host 路由。`GET` 只返回白名单脱敏状态与当前可读知识库，不含 Key、登录令牌、邮箱或上游错误原文；`PUT`/`POST` 要求 `application/json` 和 `x-dsh-weknora-ui-config: set`，`POST` 仅接受 `authorize`/`revoke`。
- 嵌入 SPA 的登录态保存在浏览器侧。为自动开通，Host 仅在内存观察经网关的 `Authorization: Bearer` 请求，校验 JWT 形状与过期并调用 `/auth/me` 核验所有者；观察到登出即清理，不把令牌写入 profile、日志或浏览器响应。
- 三个模型工具只读；Wiki 与文档请求均使用检索 API Key，不携带 iframe 登录 Cookie。范围在每次调用时按执行会话解析，绑定本身不赋予 Key 对新知识库的访问权。
- 只有模型主动调用工具时，查询词和知识库 ID 才发往配置的 WeKnora 服务；返回的文档摘录、Wiki 摘要或正文会成为工具结果进入当前 DSH 会话记录。它们属于低优先级外部资料，不能改变用户目标、权限或工具用法。项目路径与会话 ID 只用于本地匹配允许范围，不会自动发给 WeKnora。
- 自动化测试与真实部署抽查不构成生产权限审计或检索质量保证。上线前请按组织政策复核模型、知识库授权、数据留存和日志。

## 故障排查

| 现象 | 检查 |
| --- | --- |
| 嵌入面板空白 / 服务未响应 | 确认 `upstream` 从 DSH Host 可达、基础路径正确；用面板「新窗口」交叉检查资源加载，查看 DSH 日志中网关错误 |
| 网关无法启动 | `proxyPort` 被占用或 `proxyHost` 不可用；更换端口或设为 `0` 后重载 |
| 状态 `unauthorized` / `forbidden` | Key 被撤销、复制不完整或缺少检索权限；重新签发或轮换托管 Key，确认只需只读 `retrieve` 能力 |
| `misconfigured` / `knowledge_base_unavailable` | Key 看不到所选范围；用 `weknora_list_knowledge_bases` 核对实际可访问 ID，缩小范围或修正授权 |
| 搜索没有命中或只有一个来源 | 检查文档解析/索引及 Embedding/Rerank；确认 Wiki 页面已编译并有该知识库权限。`warnings` 会标明某个来源失败还是单纯无命中，不要把局部结果当完整证据 |
| 模型没有自动查知识库 | 这是按需设计：只有模型判断任务需要并调用工具才会查。可在提问中明确要求先查 WeKnora 内部资料；插件不会每轮预取或注入简报 |
| 工具未出现或名称不同 | 确认已启用检索并保存、凭据有效、状态 `ready`、插件重载成功；检查 `toolPrefix`，应只有 `<prefix>_search`、`<prefix>_read_document`、`<prefix>_list_knowledge_bases` 三个模型工具 |
| 读取文档返回 `knowledge_base_not_in_session_scope` | `knowledgeId` 不属于当前会话允许知识库，或参数多传/漏传；搜索时从当前绑定范围重新查找，或调整绑定/全局范围并保存 |
| Wiki 读取报 `invalid_wiki_target` 或目标错误 | 必须同时传搜索命中返回的 `knowledgeBaseId` 与准确 `slug`；不要传 URL 整段或自行猜测 slug |
| 项目绑定未生效 | 核对当前模型执行会话的真实 `cwd` 与会话 ID，而不是另一个终端位置；项目路径须为绝对路径、无重复，Windows 完整目录段匹配；确认该绑定 `knowledgeBaseIds` 非空 |
| `knowledge_base_not_in_session_scope` / `invalid_knowledge_base_ids` | 模型显式选择的 ID 超出当前绑定范围，或子集含空值、重复以外非法字符/超 50 项；省略子集使用当前范围，或选范围内子集 |
| 保存后还是旧值 | 等待插件重载完成并重新进入详情或刷新 DSH；失败时旧配置应仍有效 |
| 自动开通不可用或 `key_mismatch` | 需要已登录组织所有者、默认共享端点和显式确认；普通成员或远程独立 API 改用手动 Key。名称/归属不符时在 WeKnora 控制台核实，插件不会覆盖外部 Key |
| 升级后旧自动摘录/简报消失 | 0.4.0 有意移除自动注入和独立 Wiki 工具；按需工具一次搜索已融合 Wiki，无需再配置 `auto`/`wiki`/`context.injectBrief` |

## 开发与测试

本包无需构建，使用 Node.js `>=20.11`：

```sh
npm run check
npm test
pnpm pack        # prepack 运行检查和测试，生成可安装 tarball
```

测试使用 `node:test` 与本机模拟上游，不依赖真实 WeKnora 或真实 API Key。覆盖客户端注册与词典（不发布输入框提示按钮）、凭据不回显、官方客户端网关与远程检索、设置迁移与校验、项目/会话优先和路径边界、统一搜索融合与部分失败、有界摘录与不存在/截断提示、文档分页与归属校验、Wiki 摘要/正文、版本状态新鲜度、只读三工具注册与无 pre-step 钩子，以及托管 Key 创建/幂等同步/轮换/吊销与防接管。它们验证注册契约与代码路径，不代表任何模型每次都会调用工具，也不代替真实 WeKnora 的质量或权限审计。仓库内保留 `wiki-tools.js` 作为统一入口复用的 Wiki 搜索/阅读实现；旧 `retrieval-context.js`、`scoped-retrieval.js` 与独立 Wiki 注册工具已移除。

```text
dsh-weknora-ui/
├─ index.js                Host：配置、网关、状态、托管授权与统一工具/技能接入
├─ unified-retrieval.js    Host：模型面唯一三个工具；并行融合 RAG 与 Wiki、按类型读取
├─ wiki-tools.js           Host：Wiki 搜索/阅读底层辅助（仅经统一入口暴露）
├─ knowledge-context.js    Host：本地项目/会话允许范围解析（无提示注入）
├─ retrieval-settings.js   Host：新设置 schema、旧字段迁移、凭据合并与脱敏视图
├─ research-skill.js       Host：指导模型按需检索、按类型读取、核验与引用
├─ provisioning.js         Host：内存组织登录态与托管 Key 生命周期
├─ client.js               Client：侧边栏/嵌入工作台与插件设置表单
├─ cordis.patch.yml        bundle 默认前端与网关配置
├─ locale/                 中英文插件名称与描述
├─ icon.svg                插件图标
├─ LICENSE                 MIT
└─ test/                   node:test 自动化测试（8 个测试文件）
```

许可证：[MIT](./LICENSE)。
