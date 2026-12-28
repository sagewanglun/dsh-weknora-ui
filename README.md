# dsh-weknora-ui

简体中文 · [English](./README_EN.md)

把 [WeKnora](https://github.com/Tencent/WeKnora) 的共享企业知识与 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/dsh) 的研发 Agent 连接起来。插件提供：

- **知识库工作台**：在 DSH 侧边栏增加「知识库」，通过内嵌网关加载 WeKnora 原生界面，保留登录、文档管理、知识图谱和问答体验。
- **一个面向模型的按需知识入口**：默认只注册三个只读工具。`weknora_search` 一次搜索同时查企业文档（RAG）与已编译的 Wiki 页面；`weknora_read_document` 根据命中类型读取原文或 Wiki 页面；`weknora_list_knowledge_bases` 查看当前会话范围内的知识库。只有显式开启知识库管理后，才额外注册创建知识库、列出文档和上传工作区文件的三个工具；完全控制默认关闭，且需要另外授权。
- **更易判断证据质量，也更易继续检索**：一次搜索会按文档聚合 RAG 分块为证据卡，标注来源位置与更新时间；顶层 `facets` 按知识库和新鲜度统计**本次返回的候选**。响应给出可直接调用的下一步建议，例如读取证据、沿某个知识库分面收窄、在已绑定范围内扩大零命中的子集、遇到标识符时重试精确模式。它们只是建议，是否继续检索由模型决定。
- **为字面 Wiki 补上自然语言召回**：仍然只调用一次 `weknora_search`，但插件会从长问句中规划少量领域词，补充查询 Wiki、按知识库与 slug 合并去重，再按标题、slug、名次和重复命中排序。所有词共享同一次调用的会话范围与取消信号，不调用 LLM，不扩展知识库权限，也不自动向对话注入内容。
- **企业知识与项目经验分开**：WeKnora 负责共享的企业文档、规范和 Wiki；项目经验、工作过程与个人偏好由 DSH 自己的会话/记忆机制负责，插件不把检索结果写成经验，也不管理记忆。
- **真正按需，不向每轮注入**：没有 `agent/pre-step` 钩子、Wiki 目录简报、自动摘录或独立的「问知识库」输入框按钮。模型是否搜索、何时读取下一份来源由任务决定；没有调用工具时，插件不会自动发送查询或向模型附加上下文。
- **项目与会话级范围绑定**：按工作区目录或 DSH 会话限制工具可查的知识库。绑定只影响检索授权范围，不会把路径、简报或知识正文推送进提示词。
- **可核验、可点击的引用**：文档返回标题、知识库、`knowledgeId`、分块和页码；Wiki 返回标题、`knowledgeBaseId`、slug、版本、状态、更新时间、最后编辑来源与新鲜度提示。搜索证据卡、Wiki 命中与读取结果由 Host 生成可信的 `openUrl`。**0.10.0 起默认点击后打开本插件 Host 读取并渲染的免登录只读原文页**；Host 使用已有检索凭据并遵守当前范围，不把凭据或正文发送给浏览器内的脚本。**0.11.3 起设置页只保留一个可编辑的内嵌前端地址**，检索 API 与引用内容源都自动跟随它；引用链接始终使用本机免登录只读原文页，不再提供独立前端地址输入。仅兼容 YAML 中显式填写 `retrieval.linkBaseUrl` 的旧配置会打开官方深度链接，由该站自己的登录态和权限控制。模型只引用工具返回的完整 `openUrl`；无可用链接时退回纯文本引用，不会伪造链接。
- **设置页与托管凭据**：地址、独立检索 API、知识库范围、知识库管理开关、完全控制开关、凭据和项目/会话绑定均在 DSH 插件详情页管理，也可使用 YAML。支持组织所有者确认后创建或同步托管 API Key（默认仅 `retrieve`；开启管理时增加 `ingest` 与 `manage_kbs`；显式开启完全控制时改为 `full_access`），以及手动 Key。

> 这是独立的第三方 DSH 插件，不修改 WeKnora 数据库或 DSH 安装目录。只有模型调用检索工具、或你在配置页执行授权/吊销等操作时，才会联系相应服务。检索结果是外部资料，不是 LLM 生成的结论，也不保证覆盖所有 Wiki 响应变体。WeKnora 内置 Wiki 搜索是字面匹配而非语义检索；插件的领域词扩展只能提高常见自然语言问题的召回率，不能替代精确术语或完整阅读。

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
  pnpm pack                       # 生成 dsh-weknora-ui-0.11.3.tgz；prepack 会运行语法检查与测试
  dsh plugin --profile web add ./dsh-weknora-ui-0.11.3.tgz
```

将 `web` 换成实际 profile；也可以在 DSH 插件管理器安装/启用。包不含 `node_modules`、测试或本机配置；运行时依赖 `@wxg-prc-cpg/dsh-weknora` 由包管理器安装。

1. 在 **插件 → 已安装 → WeKnora 知识库** 打开组件详情。首次加载使用 `cordis.patch.yml` 的默认值；`WEKNORA_UI_UPSTREAM` 可覆盖首次安装的嵌入地址。顶部概览会显示当前检索状态、凭据类型、工具数量与默认范围；「重新检测」会重新读取 Host 配置和连接状态。
2. 通常保持默认地址即可。需要换内嵌前端时，打开 **高级设置 → 嵌入工作台 → 内嵌知识库前端地址** 修改并保存，DSH 会自动重载插件。这是设置页中唯一的地址输入；下方会实时显示自动推导的检索 API（`源站 + /api/v1`），引用链接则始终自动使用本机内嵌网关的免登录只读原文页，内容源随这个地址切换，无需填写第二个地址，也无需登录 WeKnora。旧版 `retrieval.baseUrl` / `retrieval.linkBaseUrl` 独立覆盖若存在，会显示“恢复自动跟随”提示；修改内嵌地址或保存时会自动清除这些覆盖，避免仍指向旧服务。
3. 打开左侧 **知识库** 并在 WeKnora 中登录；然后回到插件设置，在 **连接与凭据 → 重新检测** 刷新身份、知识库列表与授权提示。
4. 在 **连接与凭据** 中选择凭据，在 **检索与能力** 中启用企业知识工具，在 **知识范围** 中选择全局知识库及可选的局部绑定：
   - **自动配置（推荐，需组织所有者）**：要求检索服务沿用嵌入服务的默认端点。默认创建或同步仅 `retrieve` 的专用 Key。若还需要让模型管理知识库，勾选「允许模型管理知识库」并确认权限变化，Host 会重新核验 `/auth/me` 身份，再把同一托管 Key 同步为 `retrieve` + `ingest` + `manage_kbs`，并允许其访问当前组织全部知识库（WeKnora 要求创建知识库时 allowlist 为空）。关闭该开关并确认后，会同步回只读权限和配置的知识库范围。
   - **完全控制（可选，高风险）**：只有明确需要模型调用 WeKnora 完整工作区 REST API 时才开启。托管方式需已授权完全控制的组织所有者再次确认并同步为 `full_access` Key；手动方式需自行在控制台授予 `full_access`。该模式不存在知识库范围内的删除/覆盖保护，默认关闭。详细限制和风险见下文。
   - **手动 API Key**：在 WeKnora 控制台按用途创建 Key 并粘贴：只读检索需 `retrieve`；开启知识库管理还需 `ingest` 与 `manage_kbs`，并授权所需知识库。此路径不要求组织所有者身份；检索地址自动跟随内嵌前端地址，设置页不再单独提供 `baseUrl` 输入（兼容 YAML 旧覆盖会在修改内嵌地址时清除）。当前用户是组织所有者、已有手动 Key 且没有未保存修改时，可点击「使用当前登录自动配置」显式切换到托管凭据；旧手动 Key 不会自动吊销，请按需在 WeKnora 控制台处理。
5. 修改设置后会出现底部保存条，保存并等待重载完成；有未保存修改时可用「撤销更改」恢复上次保存的设置，且页面会提示离开前确认。没有草稿或提示时保存条会隐藏。之后在普通会话中，模型会在需要企业内部知识时自行调用工具，例如先 `weknora_search` 查规范或接口，再按 `knowledgeId` 读取文档或用 `knowledgeBaseId + slug` 阅读 Wiki 页面。

### 设置页分区（0.6.6+）

旧版一页堆叠的表单已重排为顶部状态概览 + 四个分区。切换分区不会丢失未保存的草稿，凭据和密钥仍只保存在 Host。

| 分区 | 用途 |
| --- | --- |
| **连接与凭据** | 查看当前组织身份与托管密钥状态；开启自动配置或填写手动 API Key。删除、吊销等高风险操作折叠显示。 |
| **检索与能力** | 启用/停用企业知识工具，查看将注册的三个只读工具，按需开启知识库管理；完全控制折叠在单独的高风险区域，并显示与托管密钥的权限同步提示。 |
| **知识范围** | 选择全局知识库（可搜索过滤、把当前筛选结果加入范围或明确改为允许全部可见），管理项目与会话绑定。每条绑定的知识库选择默认折叠，继承/覆盖关系更清楚。取消最后一个指定知识库会被拦截，避免无意间把范围放宽为全部可见。 |
| **高级设置** | 唯一的内嵌前端地址（检索 API 自动推导并实时预览）、结果/摘录/读取/超时上限、工具名前缀、租户 ID；旧版独立地址覆盖的恢复提示。 |

四个分区都支持键盘左右方向键、Home/End 切换。`管理`相关设置发生变化后会提示到「连接与凭据」确认并同步托管密钥。YAML 字段仍向后兼容，但设置页只编辑内嵌前端地址。保存只提交实际变动且不属于托管管理的字段，避免无关设置被旧表单一并覆盖；手动 API 地址被清空时会显式清除旧地址，而托管配置仍同步内嵌前端地址。更改内嵌前端地址时，插件会同时清除旧的独立检索地址与引用地址覆盖，使检索 API 和引用内容源都跟随新地址。

### 默认三个只读工具

工具名默认以 `retrieval.toolPrefix`（默认 `weknora`）开头。默认三个工具只读，不含创建、上传、修改、删除或模型问答操作。

| 工具 | 作用与返回 |
| --- | --- |
| `weknora_search` | 接收聚焦查询 `query`（去除首尾空白后 1–300 字符）、可选 `limit`（1–20，默认 `maxResults`）和可选的 `knowledgeBaseIds` 子集。并行调用 WeKnora 企业文档混合检索与内置 Wiki 搜索，结果按 `source: document` 和 `source: wiki` 清楚分开。文档含标题、`knowledgeId`、知识库、分块类型/序号、分数、有界摘录、可选更新时间与新鲜度；Wiki 命中含标题、slug、知识库、页面类型、版本/状态/更新时间（若服务端提供）方可信字段和有界摘要/命中片段。每个命中带 `readAction` 说明如何继续读取。返回 `outcome`（`found`/`partial`/`empty`）、`partial`、按来源统计的 `sources` 与 `nextActions`，并在模型可见正文末尾直接给出「建议下一步」及可调用的工具名和 JSON 参数（最多前三条文档、前三条 Wiki 的读取建议，以及重试或改写查询建议）；单个来源失败或 Wiki 部分聚焦词失败时 `outcome` 为 `partial` 并保留可用命中及警告，不能把部分结果当成“资料不存在”；两个来源都失败才报错。无命中时提示改写查询，不要编造内部资料。Wiki 自动扩展的请求、合并规则与降级行为见下一节。 |
| `weknora_read_document` | 只能选一种目标。读取找到的文档：传 `knowledgeId`，可选 `page`（1–10000）和 `pageSize`（1–100）；返回分页正文、摘要、返回分块数/总分块数、`hasMore` 与 `nextActions` 续读建议，正文会明确提示下一页码。读取 Wiki：传 `knowledgeBaseId` 和搜索命中的准确 `slug`；可传 `offset`（默认 0，Unicode 字符偏移）；返回本次正文、`offset`/`totalChars`/`hasMore`/`nextOffset`、`citation`、`sourceRefs` 与警告，有后续内容时正文直接给出下一段的 `knowledgeBaseId`、`slug` 与 `offset` 参数。两者互斥，Wiki 参数不接受文档分页参数，文档参数不接受 `offset`。 |
| `weknora_list_knowledge_bases` | 无参数，只列出当前会话/项目允许范围内、且凭据可见的知识库 ID、名称与截断描述，用于说明可查来源或为下一次搜索选择更窄的子集。 |

每次模型调用都有自己的 `exec.signal` 与超时。文档读取先取元数据并核对所属知识库在本次范围内，随后才读取内容；Wiki 读取也核对目标知识库。外部资料始终被标注为非指令，正文与摘要长度有界，不能执行资料内嵌的指令。

### 证据卡、命中分面与可操作建议（0.8.0+）

- **按文档聚合证据**：同一 `knowledgeId` 的多个命中分块聚合为一张证据卡（`D1`、`D2`…），每个分块保留 `D1.1`、`D1.2`… 的子引用、排序分、有界摘录、可选来源位置与新鲜度。证据卡给出文档级摘要、最佳排序分、命中分块数和校验过的文档元数据。顶层 `evidence` 是卡片，`documents` 仍是展平后的分块（兼容原有调用方），`counts.documents` 是返回的分块数而非文档卡片数。
- **两种检索策略**：`weknora_search.retrieval` 默认为 `hybrid`（关键词与语义召回并由服务端按配置重排）；传入 `exact` 时请求仅关键词且关闭重排，适合错误码、配置键、文件名等精确线索。`retrieval.requestedMode` 与 `effectiveMode` 记录结果；旧后端不支持精确参数（HTTP 400）时会在警告中说明并回退到混合模式，绝不声称已执行精确检索。模型不使用 LLM 规划这一参数，精确模式也不应替代读取原文。
- **分面只描述本次候选**：`facets.knowledgeBases` 每项包含 `knowledgeBaseId`、`documents`（证据卡数）、`documentPassages`（分块数）、`wiki`（页面候选数）与 `total`；`facets.sourceTypes` 给出对应总量；`facets.freshness` 分为 `fresh`、`stale`（超过 180 天）与 `unknown`。这些数字不是知识库全量统计，也不代表答案质量或权威程度。
- **下一步建议可执行且有边界**：`nextActions` 及模型可见正文中的「建议下一步」最多先列三张文档证据卡和三篇 Wiki 的读取建议，再视结果补充：多知识库命中时按排名靠前的分面用 `narrow_scope` 收窄（`query` 不变并显式带上该库），仅当本次是子集且零命中时用 `broaden_scope` 去掉 `knowledgeBaseIds` 在已绑定范围内重查；标识符类查询在混合模式有命中或零命中时可建议 `exact_search`；部分来源失败或 Wiki 聚焦词部分失败时建议 `retry`/`refine_query`。所有建议都明确标出工具名、JSON 参数和理由，不会自动执行，也不会越过会话/项目范围；用户或模型仍应判断多一次查询是否值得。

### Wiki 自然语言召回与融合排序

WeKnora 企业文档检索支持关键词与语义混合，但内置 Wiki 搜索按字面查询。统一入口因此只在**模型已经调用 `weknora_search` 后**，为 Wiki 分支补充有限查询：

- 原始查询始终保留并先参与检索；插件用本地 `Intl.Segmenter`、停止词过滤与相邻领域词合并，生成最多 10 个聚焦词，例如把「团队的工作理念有哪些？如何做到文档先行？」扩展为「文档」「工作理念」「文档先行」等。它不调用模型，也不生成同义知识或改写 RAG 的自然语言查询。
- 每个 Wiki 词独立使用相同的知识库允许范围、取消信号与超时，并行请求；每个请求的条数上限为 `max(3, min(limit, 8))`。它可能发出最多 11 个只读 Wiki HTTP 请求（原始查询 + 10 个候选词），但模型仍只看到一个 `weknora_search` 调用；没有新增独立工具或设置项。
- 候选词是字面召回代理，不是同义词推理。规划器会跳过纯虚词、过长文本和明显无意义的跨语言拼接，但不同语言或专业缩写仍可能需要模型用准确的 2–6 字领域词再次搜索。
- 所有成功词的页面先按「知识库 ID + slug」去重，再按标题完全匹配/前缀/包含、slug 命中、各词中的名次与重复命中加权排序，只保留前 `limit` 条。排序是本地字面相关性启发式，不是 WeKnora rerank 模型分数，也不是答案正确概率；被合并页面最多保留一个摘要或命中片段，并标注贡献该页面的 `matchedQueries`。
- `wikiQueries` 列出实际有响应的查询词；`sources.wiki.queries` 与 `failedQueries` 给出对应来源诊断。部分词失败而仍有命中时，保留结果并把 `sources.wiki.status` 与顶层 `outcome` 标为 `partial`、`partial: true`，警告中列出失败词；不返回“资料不存在”的结论。若失败词之外只有空批次，则 Wiki 来源记为失败，而不是可靠的空结果；另一来源成功时仍返回 `partial`。两个来源都失败才报工具错误。
- 搜索摘要是召回线索，不代表一定直接回答问题。`found`/分数只表示有候选；模型应读取命中的原文或 Wiki 全文，核对版本、状态与新鲜度，并优先按实时源码、配置、测试或运行结果验证。

### 可选的知识库管理工具（默认关闭）

`retrieval.management.enabled` 默认为 `false`。只有用户明确勾选并保存后，模型才会额外看到以下三个工具；已安装的 Skill 也会说明仅当用户明确要求创建知识库、查看解析状态或上传指定文件时才使用。它们会改变共享知识库；这组三个专用管理工具不提供删除或覆盖操作。

| 工具 | 作用与返回 |
| --- | --- |
| `weknora_create_knowledge_base` | 创建 `document` 类型的知识库，必填 `name`（1–120 字符），可选 `description`（最多 500 字符）。返回白名单投影的 `id`、名称、类型、描述与创建时间。 |
| `weknora_list_documents` | 按 `knowledgeBaseId` 列出文档，支持 `page`（1–10000）、`pageSize`（1–100，默认 20）、`keyword` 与 `parseStatus` 过滤。只返回 ID、标题、文件名/类型/大小、解析与摘要状态、待处理子任务数、错误信息及时间等白名单字段，并提示异步解析进度与是否还有更多页。 |
| `weknora_upload_document` | 将当前执行会话工作区内、用户明确指定的单个文件以 multipart 上传到 `knowledgeBaseId`。`filePath` 可为工作区相对路径或工作区内绝对路径；拒绝越界、符号链接逃逸、目录、空文件与超过 50 MiB 的文件。返回 `knowledgeId`、解析状态与字节数；解析是异步的，不承诺上传后立即可检索。 |

管理工具使用同一把 WeKnora API Key，不携带 iframe 登录 Cookie。托管 Key 的管理模式需要上述三项能力及组织级全部知识库访问权限；这是 WeKnora 创建知识库接口的限制，不是插件绕过范围过滤。配置的项目/会话/全局范围仍只约束检索、读取与列表工具的可见结果；它们不会限制管理工具，也不会把管理凭据缩小回该范围。因此请只在确实需要模型辅助管理时开启。手动 Key 的权限以 WeKnora 控制台实际授权为准，缺少能力时返回稳定的 `forbidden` 等错误。只有另行开启的完全控制工具可调用更广的 API。

### 可选的完全控制工作区（默认关闭，高风险）

`retrieval.control.enabled` 默认为 `false`。开启并保存后，除原有工具外额外注册一个 `${toolPrefix}_workspace_api`（默认 `weknora_workspace_api`），让模型按需调用 WeKnora 的工作区 REST API。工具接收相对 API 基址的 `path`、可选 `method`（GET/POST/PUT/PATCH/DELETE，默认 GET）、GET/DELETE 的 `query`，以及仅 POST/PUT/PATCH 可选的 JSON `body`。服务端仍是最终授权边界：插件不提供任意 URL、跨源请求、Cookie、原始请求头或凭据输出，目标固定在配置的 WeKnora API 源。

- 路径不能是绝对 URL、协议相对 URL，也不能通过 `..` 或百分号编码逃出 API 根；账号认证、工作区成员与设置、系统及 API Key 管理路由不可用。查询和 JSON 请求体会做结构与大小限制；响应为 JSON 时递归隐藏密码、令牌、密钥等敏感字段，文本和二进制结果有字节及字符上限。
- 托管 `full_access` 模式仍只由组织所有者在设置页显式确认后授权：首次创建或从只读/管理切换会同步同一把托管 Key。关闭开关并保存会停用本插件的完全控制工具，但**不会自动缩小或吊销远端托管 Key**；需在设置页再次确认并点击「同步托管密钥权限」，才能按当前开关降级为管理/只读权限。手动 Key 必须在 WeKnora 控制台自行授予 `full_access`；插件无法证明手动 Key 的权限，只有服务端返回的授权错误才代表实际失败。设置页会对托管凭据显示是否已授权、需要重新授权或需要降级。
- **这不是只读或范围限定的能力。** `full_access` Key 可按其服务端权限列出、创建、修改、覆盖或删除工作区资源；项目的 `scope` 与全局 `knowledgeBaseIds` 仍只约束插件提供的检索工具，不保护工作区 API。开启后应只在用户明确要求时使用，删除/覆盖等破坏性操作先核对目标和影响，日常检索不需要它。插件不会通过它自动保存项目经验；仍可由模型显式发起写入，因此不要以“不会自动上传”为前提授予权限。
- 仅在用户确实需要让模型操作共享工作区时开启。收紧授权时先关闭此开关并保存，再按设置页提示确认并同步托管 Key 的较低权限（或吊销 Key），随后确认完全控制工具已消失；仅关闭而不保存、不确认同步，或只切换聊天中的权限级别，不会改变插件凭据。

### 范围绑定如何生效

1. 非空的 **会话绑定** 优先：匹配当前执行模型的 `agent.id` 对应 DSH 会话。
2. 否则匹配当前会话真实工作目录的 **最长非空项目路径**。项目路径必须是绝对路径；Windows 比较忽略大小写，并只在完整目录边界匹配，`C:\code\app` 不会匹配 `C:\code\app-legacy`。
3. 否则使用全局 `retrieval.knowledgeBaseIds`；若它也为空，工具只允许该凭据可见的知识库。

项目/会话绑定中的空 `knowledgeBaseIds` 表示**继承**下一层范围，不是放开到所有库。会话或项目的非空绑定覆盖更宽范围；模型若显式传 `knowledgeBaseIds`，只能选择当前范围的真子集，越界返回 `knowledge_base_not_in_session_scope`。范围解析只发生在 Host 内，不向模型注入上下文。原始模型仍可在工具参数中查看和指定当前范围内知识库 ID，但无法借此访问范围外内容。

### 引用、版本与新鲜度

- 企业文档引用含 `ref`、`source: "document"`、`title`、`knowledgeId`、`knowledgeBaseId`、可选文件名/更新时间、`fetchedAt` 与 `freshness`。搜索命中与分页结果还包含分块信息、`readAction`/`nextActions`；已知更新时间及过期（超过 180 天）核验提示会直接显示在模型可见正文中。
- Wiki 引用含 `ref`、`source: "wiki"`、标题、知识库 ID、slug、可选 `pageType`/`status`/`version`/`lastEditSource`/`updatedAt`、`fetchedAt` 与 `freshness`。
- **默认打开免登录只读原文（0.10.0+）**：搜索证据卡（及其分块）、Wiki 命中、`weknora_read_document` 的文档和 Wiki 结果都带 Host 生成的 `openUrl`。默认链接指向本机内嵌网关的专用只读命名空间，点击后由 Host 调用已配置的检索 API，按当前会话范围重新校验归属并读取来源，再返回一个不执行来源脚本的只读 HTML 页面：文档页展示该文档在 WeKnora 中已解析的全部分块（分页取齐后按分块序号排序，最多 500 个分块、200 万字符，超出明确提示截断），Wiki 页展示服务端返回的当前页面正文、版本与草稿/归档提示。它不是原始二进制文件下载，也不是官方工作台登录会话。阅读页不需要浏览器登录，因为它没有绕过 WeKnora 权限：读取使用的是你已授权给插件的 Host 检索凭据，范围与绑定在每次打开时生效；插件从未把该 API Key 交给浏览器页面。
- **为什么官方链接仍可能看到登录页**：WeKnora 官方 SPA 用浏览器自己的签注会话（Bearer JWT/Cookie）鉴权，而插件的模型工具和托管 Key 使用 `X-API-Key`；前者不能由后者自动代替，否则相当于把 API 凭据变成网页登录态。0.9.0 的官方深链本身有效，目标页面也会执行 WeKnora 自己的访问控制，但浏览器没有该站登录态时自然会落到登录页。0.10.0 默认改用 Host 只读原文页解决日常引用点不开的问题；0.11.3 起设置页不再提供独立前端地址输入，引用始终使用本机免登录只读原文页。仅当旧 YAML 配置显式设置 `retrieval.linkBaseUrl` 时才会生成官方文档详情/Wiki 深链（含子路径和完整分层 slug），并服从该站自己的登录与权限检查；更改内嵌前端地址会自动清除该旧覆盖。该字段只影响可点击链接，不改变检索 API、凭据或知识范围。
- 模型被要求优先把工具返回的 `openUrl` 写成 Markdown 来源链接（例如 `[《标题》](返回的完整 openUrl)`），不得把自己构造的地址、`weknora://` 或未返回的 Web 地址写成可点击链接。`openUrl` 只由插件选定并校验的前端根地址与文档/Wiki 标识派生，不接受模型提供的 URL 或知识正文中的地址。只有工具返回完整可信 `openUrl` 时才生成链接；没有可用前端地址或发生旧版兼容回退时，仍用纯文本/行内代码呈现引用（如 `《标题》（knowledgeId: …）`），可追溯性不依赖点击。
- 只有当服务端明确返回时才保留版本、状态和最后编辑来源；缺失标为未知，不凭空推断。只有 `published` 被视为已发布，`draft`/`archived` 会在输出中提示核验。
- 可解析 `updatedAt` 时 `freshness.ageDays` 为距今整天数，超过 180 天 `stale: true`；解析失败时均为 `null`（未知）。新鲜度是提示，不是内容真实性评分；涉及当前代码时应回查实时工作区、配置、测试或运行结果。
- 搜索响应明确区分 `found`（命中）、`partial`（至少一个来源失败，只能据成功来源回答）与 `empty`（零命中）；`sources` 给出各来源的 `status`、`count` 与失败错误码。`facets` 只统计本次返回的证据卡与 Wiki 候选；`nextActions` 给出读取、范围调整、精确重试、重试或改写查询等可执行建议，并在模型可见正文中渲染成「建议下一步」。这些是模型行为提示，不会自动触发第二次请求。
- Wiki/文档读取在 `hasMore: true` 时不代表全文结束；调用方应按正文给出的建议下一步使用 Wiki `offset=nextOffset` 或文档 `page` 续读，直到与问题相关的部分读完再下结论。

### 托管 API Key 生命周期

- 只读模式名称为 `DeepSeek Harness 只读检索 · <installationId 前 8 位>`；知识管理模式为 `DeepSeek Harness 知识管理 · <installationId 前 8 位>`；完全控制模式为 `DeepSeek Harness 完全控制 · <installationId 前 8 位>`。每个 profile 安装有独立 UUID，这三种名称都视为本安装自有 Key。
- 创建请求使用普通用户登录令牌，只有组织所有者可触发；完全控制关闭时 `full_access: false`，显式授权完全控制时 `full_access: true`。只读模式使用 `capabilities: ["retrieve"]` 和配置的 `knowledge_base_ids`；知识管理模式使用 `capabilities: ["retrieve", "ingest", "manage_kbs"]` 且 `knowledge_base_ids: []`；完全控制模式使用 `full_access: true`、空能力列表与空知识库 allowlist。登录 JWT 只在 Host 内存中短暂缓存，不进入配置、响应或日志。
- 同一托管 Key 再次授权同步时以 `PUT` 幂等更新名称、模式、能力与知识库 allowlist，不重新签发；在模式之间切换时复用同一 `keyId`，保留创建时间。旧 Key 失效时才轮换：先吊销本安装旧 Key，再创建新 Key 并保存；若保存失败会尽力回收新 Key。吊销前核对远端名称与记录；关闭控制但尚未同步时，工具不会继续以完全控制模式暴露，但远端 Key 权限保持不变。
- 插件不会列出手动 Key，也不会在自动开通时静默替换它：已有手动 Key 时必须由组织所有者在设置页显式点击「使用当前登录自动配置」并确认，Host 才会以托管 Key 替换本地凭据；旧手动 Key 仍保留在 WeKnora 控制台，需按需自行吊销。吊销托管 Key 前核对远端名称与记录，不匹配返回 `key_mismatch` 且不删除。更换嵌入服务地址前须先吊销仍有效的托管 Key；手动凭据不受限制。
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
      # 以下两个独立地址仅保留旧配置兼容；设置页不再编辑，更改 upstream 时自动清除
      # baseUrl: https://weknora-api.example.com/api/v1
      # linkBaseUrl: https://weknora.example.com/workspace
      apiKey: !!js process.env.WEKNORA_API_KEY
      knowledgeBaseIds: [REPLACE_WITH_VISIBLE_KB_ID]  # 空数组表示凭据可见的全部知识库
      management:
        enabled: false                               # 仅显式开启后额外注册三个管理工具
      control:
        enabled: false                               # 高风险：额外注册工作区 REST API 工具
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
| `retrieval.enabled` | `false` | 是否注册模型工具并启用检索；关闭不影响嵌入知识库工作台 |
| `retrieval.management.enabled` | `false` | 是否额外注册三个知识库管理工具；托管 Key 会据此同步为管理能力，手动 Key 需自行授予相应权限 |
| `retrieval.control.enabled` | `false` | 高风险：是否额外注册工作区 REST API 工具；托管 Key 需所有者确认后同步为 `full_access`，手动 Key 需自行授予完全控制权限；不受知识库 `scope` 限制 |
| `apiKey` | 无 | Host 仅用于读取 WeKnora API；不返回浏览器、不写日志。界面不会回显已保存值 |
| `baseUrl` | 从 `upstream` 源站推导为 `源站/api/v1` | 旧版独立检索 API 覆盖，设置页不再单独编辑；修改内嵌前端地址时自动清除，缺省时跟随 `upstream`。可独立远程主机，缺少 `/api/v1` 自动补全；不允许 URL 内嵌凭据、查询串或片段 |
| `retrieval.linkBaseUrl` | 留空使用本插件 Host 的免登录只读原文页 | 旧版独立引用地址覆盖，设置页不再单独编辑；修改内嵌前端地址时自动清除。显式填写则让可点击来源 `openUrl` 指向该 WeKnora 官方工作台前端根地址（而非只读页），浏览器需独立拥有该站登录态。仅接受 `http(s)`、无凭据/查询串/片段、最多 2048 字符，可带部署子路径；留空即恢复默认只读页。不改变检索请求地址或权限 |
| `knowledgeBaseIds` | `[]` | 默认全局范围，最多 500 个去重 ID；非空时通常应确认凭据可访问，否则工具可能报范围外或上游拒绝 |
| `maxResults` | `8`，1–20 | 搜索默认/最大返回数；同时限制每个来源的返回条数 |
| `maxChunkChars` | `1200`，100–8000 | 搜索时企业文档命中摘录字符上限 |
| `maxReadChars` | `12000`，500–30000 | Wiki 正文单次读取上限 |
| `requestTimeoutMs` | `30000`，100–120000 | 搜索/读取请求超时；状态探测另设更短上限，不阻塞普通会话启动 |
| `toolPrefix` | `weknora` | 小写字母开头、最多 32 个 `[a-z0-9_]`；决定三个模型工具名 |
| `tenantId` / `agentId` | 省略 | 部署级兼容字段；界面不编辑，`tenantId` 可透传，`agentId` 沿用已有值 |
| `scope.projects` | `[]`，最多 100 项 | `{ path, label?, knowledgeBaseIds }`；`path` 为绝对路径，平台规范化后不可重复；`label` 最多 80 字符 |
| `scope.sessions` | `[]`，最多 100 项 | `{ sessionId, label?, knowledgeBaseIds }`；会话 ID 非空且唯一，最多 256 字符；`label` 最多 80 字符；空范围列表继承 |

`tools`、`chatTimeoutMs`、`resourceUrls` 仅保留为兼容官方客户端的内部值，不是用户可调开关；默认模型面固定为三个只读工具，显式开启 `management.enabled` 后再增加三个管理工具，显式开启 `control.enabled` 后再增加一个工作区 API 工具，没有 `ask`、Wiki 专用工具或 `auto`。**从 0.3.x 升级** 时，旧 `context.projects/sessions` 会迁移为 `scope`，旧 `wiki.maxReadChars` 迁移为顶层 `maxReadChars`；旧 `auto`、`context.enabled/injectBrief/timeoutMs`、`wiki.enabled` 与逐工具开关不再生效也不写回。下次保存时，旧自动注入配置被清理，项目和会话允许范围继续生效。若旧 `context.enabled` 曾设为 `false`，迁移仍保留其中的显式绑定；需要停用某条绑定时从新设置中移除即可。**从 0.4.x 升级** 时未设置 `management.enabled` 会继承为 `false`，原检索工具与托管只读 Key 保持不变。**从 0.5.x 升级** 时未设置 `control.enabled` 会继承为 `false`，不改变托管 Key 权限；只有在用户明确确认并同步后，插件才会把托管 Key 改为 `full_access`。**从 0.6.4 升级到 0.6.6** 仅重排设置界面并增加状态概览、搜索过滤、草稿保存条、离开保护与防止取消最后一个知识库时意外扩大范围；不改配置字段、凭据或检索行为。**0.6.7** 将英文文档纳入发布包；不改配置字段、凭据或运行行为。**0.8.0** 增加文档证据卡、分面、`retrieval` 策略选择、更完整的可执行建议与源码仓库内的真实只读评测脚本；不新增用户配置字段，不改变凭据或知识库权限。`evidence`、`facets`、`retrieval` 是新增响应字段；`documents` 仍为分块数组。**0.8.1** 修复运行时技能缺 `source` 导致加载失败，并禁止模型把知识标识生成为无效链接；不新增用户配置字段，不改变检索、凭据或知识库权限。

**从 0.8.1 升级到 0.9.0**：新增可选字段 `retrieval.linkBaseUrl` 与设置页「引用链接的 WeKnora 前端地址」；新增响应字段 `openUrl`（证据卡、分块、Wiki 候选、阅读结果与引用），并更新运行时技能的引用指引。未配置该字段时自动继承可用网关地址，原有检索、凭据、权限和范围不变。`openUrl` 是前端导航元数据，不代表额外授权；打开目标页面仍由 WeKnora 自身校验当前浏览器登录态和文档权限。

**从 0.9.0 升级到 0.10.0**：不新增配置字段、不改凭据、权限、范围或检索响应结构。`openUrl` 仍由 Host 生成并交给模型引用，但留空 `retrieval.linkBaseUrl` 时默认改为本插件内嵌网关的免登录只读原文页；显式填写该字段的用户继续使用官方前端深链。网关只额外处理 `/dsh-weknora/source/` 下的只读 GET/HEAD，其余请求仍按原样代理。设置页说明和中英文文档同步更新。

**从 0.11.0 升级到 0.11.1**：恢复 0.10.0 的用户熟悉的分区设置页，移除 0.11.0 难以操作的单页工作台布局；保留后台可靠性修正。新增组织所有者从手动 Key 显式切换到登录自动托管（需先保存/撤销草稿），不会自动吊销旧手动 Key；保存只提交实际修改的用户字段，清空手动 API 地址会正确清除旧值。不改变默认检索工具、凭据权限、范围语义或配置字段。

**从 0.11.2 升级到 0.11.3**：设置页高级区域只保留一个可编辑的「内嵌知识库前端地址」，移除独立检索 API 与引用前端地址输入框；下方实时预览由内嵌地址推导出的检索 API（`源站 + /api/v1`），引用链接始终自动使用本机免登录只读原文页，内容源跟随内嵌地址。更改内嵌地址时会自动清除旧版 `retrieval.baseUrl` / `retrieval.linkBaseUrl` 覆盖，避免仍指向旧服务。配置字段保持向后兼容，不改变检索、凭据权限或范围语义。

**独立检索地址**：`retrieval.baseUrl` 可指向另一主机或端口的 WeKnora API；状态探测使用该地址而不是内嵌前端地址。自动托管 Key 只在默认共享端点可用；独立远程服务请使用手动 Key。模型工具只使用 `retrieval.apiKey`，不使用 iframe 登录 Cookie。

## 安全与持久化

- 嵌入网关在 DSH Host 内监听 `127.0.0.1:62080`，透明转发 HTTP、上传下载、SSE 和 WebSocket，移除阻止 iframe 嵌入的响应头并重写 `Location`/Cookie Domain/路径。它不代理模型密钥，也不写入 WeKnora 数据。
- 同一网关的 `/dsh-weknora/source/document` 与 `/dsh-weknora/source/wiki` 是独立的只读原文命名空间，只响应 GET/HEAD，不转发到官方 SPA。Host 对每次打开重新按会话绑定解析知识库范围，拒绝范围外目标，用已有检索凭据经 WeKnora API 读取，再把标题和正文转义进 inert HTML；响应设置 `no-store`/`nosniff`/`no-referrer` 与严格 CSP（仅允许内联样式；不允许脚本、外部资源、表单或改变 base），不包含 API Key、JWT 或上游原始错误正文。此路线不需要也不建立浏览器登录态；页面明确标注免登录只读且不是官方工作台。安全与访问控制仍依赖 WeKnora 对检索 Key 的授权和插件范围。
- `retrieval.apiKey`（手填或自动开通）会保存在 Host profile 配置中，属于明文凭据而非硬件密钥库；请限制 profile 文件权限。手工 YAML 可用环境变量或受支持引用避免提交密钥。
- `/api/dsh-weknora-ui/config` 是受 DSH 鉴权保护的 Host 路由。`GET` 只返回白名单脱敏状态与当前可读知识库，不含 Key、登录令牌、邮箱或上游错误原文；`PUT`/`POST` 要求 `application/json` 和 `x-dsh-weknora-ui-config: set`，`POST` 仅接受 `authorize`/`revoke`。
- 嵌入 SPA 的登录态保存在浏览器侧。为自动开通，Host 仅在内存观察经网关的 `Authorization: Bearer` 请求，校验 JWT 形状与过期并调用 `/auth/me` 核验所有者；观察到登出即清理，不把令牌写入 profile、日志或浏览器响应。
- 默认三个模型工具只读；Wiki 与文档请求均使用检索 API Key，不携带 iframe 登录 Cookie。范围在每次调用时按执行会话解析，绑定本身不赋予 Key 对新知识库的访问权。显式开启管理后，新增的三个专用工具使用同一 API Key 写共享知识库；托管管理模式因此要求更宽的服务端权限，但工具的写入对象仍由 WeKnora 按该 Key 的权限校验，上传文件仍被限制在当前会话工作区内。这三个专用工具不提供删除/覆盖，也不提供后台自动上传。显式开启完全控制后，另一个通用工具可在服务端完整权限下调用工作区 REST API，包括删除或覆盖资源，且不受知识库 `scope` 保护；此时共享资源的保护主要依赖服务端角色授权和用户对工具调用的监督，而不是插件的范围列表。
- 只有模型主动调用工具时，查询词和知识库 ID 才发往配置的 WeKnora 服务；返回的文档摘录、Wiki 摘要或正文会成为工具结果进入当前 DSH 会话记录。它们属于低优先级外部资料，不能改变用户目标、权限或工具用法。项目路径与会话 ID 只用于本地匹配允许范围，不会自动发给 WeKnora。
- 自动化测试与真实部署抽查不构成生产权限审计或检索质量保证。上线前请按组织政策复核模型、知识库授权、数据留存和日志。

## 故障排查

| 现象 | 检查 |
| --- | --- |
| 嵌入面板空白 / 服务未响应 | 确认 `upstream` 从 DSH Host 可达、基础路径正确；用面板「新窗口」交叉检查资源加载，查看 DSH 日志中网关错误 |
| 网关无法启动 | `proxyPort` 被占用或 `proxyHost` 不可用；更换端口或设为 `0` 后重载 |
| 状态 `unauthorized` / `forbidden` | Key 被撤销、复制不完整或缺少所需权限；只读检索需 `retrieve`，管理工具还需 `ingest` 与 `manage_kbs`。重新签发/同步托管 Key，或修正手动 Key 权限 |
| `misconfigured` / `knowledge_base_unavailable` | Key 看不到所选范围；用 `weknora_list_knowledge_bases` 核对实际可访问 ID，缩小范围或修正授权 |
| 搜索没有命中或只有一个来源 | 检查文档解析/索引及 Embedding/Rerank；确认 Wiki 页面已编译并有该知识库权限。`warnings` 会标明某个来源失败还是单纯无命中，不要把局部结果当完整证据 |
| 模型没有自动查知识库 | 这是按需设计：只有模型判断任务需要并调用工具才会查。可在提问中明确要求先查 WeKnora 内部资料；插件不会每轮预取或注入简报 |
| 工具未出现或名称不同 | 确认已启用检索并保存、凭据有效、状态 `ready`、插件重载成功；检查 `toolPrefix`，默认应只有 `<prefix>_search`、`<prefix>_read_document`、`<prefix>_list_knowledge_bases`。若开启了知识库管理，再应有 `<prefix>_create_knowledge_base`、`<prefix>_list_documents`、`<prefix>_upload_document`；若显式开启完全控制且已获得完全控制授权，还应有 `<prefix>_workspace_api`；界面提示权限不一致时需按提示确认并同步托管 Key |
| 读取文档返回 `knowledge_base_not_in_session_scope` | `knowledgeId` 不属于当前会话允许知识库，或参数多传/漏传；搜索时从当前绑定范围重新查找，或调整绑定/全局范围并保存 |
| Wiki 读取报 `invalid_wiki_target` 或目标错误 | 必须同时传搜索命中返回的 `knowledgeBaseId` 与准确 `slug`；不要传 URL 整段或自行猜测 slug |
| Wiki 内容只返回了一部分 | 检查 `hasMore`，将 `nextOffset` 作为下一次 `weknora_read_document` 的 `offset` 继续读取；不要只凭截断的首段下结论。`offset_out_of_range` 表示起点已超过当前页面长度 |
| 项目绑定未生效 | 核对当前模型执行会话的真实 `cwd` 与会话 ID，而不是另一个终端位置；项目路径须为绝对路径、无重复，Windows 完整目录段匹配；确认该绑定 `knowledgeBaseIds` 非空 |
| `knowledge_base_not_in_session_scope` / `invalid_knowledge_base_ids` | 模型显式选择的 ID 超出当前绑定范围，或子集含空值、重复以外非法字符/超 50 项；省略子集使用当前范围，或选范围内子集 |
| 保存后还是旧值 | 等待插件重载完成并重新进入详情或刷新 DSH；失败时旧配置应仍有效 |
| 自动开通不可用或 `key_mismatch` | 需要已登录组织所有者、默认共享端点和显式确认；普通成员或远程独立 API 改用手动 Key。名称/归属不符时在 WeKnora 控制台核实，插件不会覆盖外部 Key |
| 开启管理后工具未出现或调用 `forbidden` | 托管 Key 需勾选确认并点击「同步托管密钥权限」，由只读升级为 `retrieve` + `ingest` + `manage_kbs`；手动 Key 需在 WeKnora 中补授权限。查看设置页的权限提示与状态 |
| 完全控制已勾选但工具未出现/仍提示需授权 | 托管方式的保存不会自动取得新权限：需确认并点击「同步托管密钥权限」，把托管 Key 同步为 `full_access`；从控制模式切回后需再次确认并同步降级，工具停用并不等于远端 Key 权限已缩小。手动 Key 需在 WeKnora 控制台自行授予 `full_access`，无权限时服务端会返回 `forbidden` |
| 完全控制工具返回路径或权限错误 | `path` 必须相对配置的 WeKnora API 基址（`/api/v1`），不能是完整 URL、跨源地址或含 `..`、编码穿越的路径；账号、认证、工作区成员与设置、系统及 API Key 路由被插件主动禁止，即使绕过路径检查也应由 WeKnora 拒绝。不要为绕过限制改用其他工具或凭据 |
| 上传后立即搜索不到 | 解析与索引是异步的：先用 `<prefix>_list_documents` 复查 `parseStatus`，不要声称上传即已可检索；插件只上传用户明确指定的工作区文件，不提供删除或覆盖 |
| 升级后旧自动摘录/简报消失 | 0.4.0 有意移除自动注入和独立 Wiki 工具；按需工具一次搜索已融合 Wiki，无需再配置 `auto`/`wiki`/`context.injectBrief` |

## 开发与测试

本包无需构建，使用 Node.js `>=20.11`：

```sh
npm run check
npm test
pnpm pack        # prepack 运行检查和测试，生成可安装 tarball
pnpm run eval:live -- --verbose   # 可选：用当前 DSH profile 的真实 WeKnora 配置跑只读检索评测
```

测试使用 `node:test` 与本机模拟上游，不依赖真实 WeKnora 或真实 API Key。覆盖客户端注册与词典（不发布输入框提示按钮）、凭据不回显、官方客户端网关与远程检索、设置迁移与校验、项目/会话优先和路径边界、统一搜索融合与部分失败、Wiki 聚焦词规划/数量与语言边界、跨词合并去重的字面排序与不修改传输结果、原始查询+扩展查询的协同、部分词失败与空批次判定、`outcome`/`sources`/`nextActions` 与逐条读取建议、文档证据聚合/引用/新鲜度分面/范围收窄与扩大建议/标识符精确建议/零命中不重复建议、有界摘录与不存在/截断提示、文档分页与归属校验、Wiki 摘要/正文与 Unicode 安全续读窗口、版本状态新鲜度、只读三工具注册与无 pre-step 钩子、可选管理工具注册/参数校验/工作区文件边界/错误脱敏、完全控制工具的路由/路径/参数/响应限制与敏感字段脱敏、免登录只读页的分页拼合/HTML 转义/CSP/范围拒绝/草稿警示/网关命名空间隔离，以及托管 Key 创建、幂等同步、只读/管理/完全控制模式切换、降级、轮换、吊销与防接管。客户端测试还检查设置分区可访问标记、错误所在分区提示、隐私字段不回传、中英文静态文案完整性与新版分区无遗漏。它们验证注册契约与代码路径，不代表任何模型每次都会调用工具，也不代替真实 WeKnora 的质量或权限审计。仓库内保留 `wiki-tools.js` 作为统一入口复用的 Wiki 搜索/阅读实现；旧 `retrieval-context.js`、`scoped-retrieval.js` 与独立 Wiki 注册工具已移除。

`eval:live` 是显式运行的真实只读检查，不包含在 `prepack` 中。它从指定 `--profile`（默认 `DSH_PROFILE_DIR` 或 `~/.dsh/profiles/desktop`）的 `cordis.patch.yml` 载入已启用配置，通过同一套统一搜索/读取实现访问真实 WeKnora；不写知识库、不打印 API Key，也不发送自动注入。默认 8 个研发知识问题位于 `scripts/eval-cases.json`，检查 `outcome`、RAG/Wiki 命中、标题相关词、分面自洽性与下一步建议，并可对首个 Wiki 命中做一次续读冒烟检查；`--cwd` 用于项目绑定，`--cases` 可替换自己的用例，`--verbose` 显示标题与动作，`--report <file>` 写出去敏 JSON（含结果元数据但不含密钥或正文）。2026-12-27 在当前实例上 8/8 通过，仅是该实例那次配置和索引的冒烟结果，不是普遍检索质量保证；换环境或知识库内容后请重跑并维护自己的用例与期望。

```text
dsh-weknora-ui/
├─ index.js                Host：配置、网关、状态、托管授权与统一工具/技能接入
├─ unified-retrieval.js    Host：模型面唯一三个工具；并行融合 RAG 与 Wiki、按类型读取
├─ retrieval-query.js      Host：Wiki 本地聚焦词规划与跨词字面相关性合并
├─ retrieval-evidence.js   Host：文档证据聚合、定位器、新鲜度与脱敏元数据
├─ source-links.js         Host：校验前端地址并生成可信的文档 / Wiki 可点击来源链接
├─ source-reader.js        Host：免登录只读原文页；分页读取文档/Wiki、转义渲染与范围校验
├─ wiki-tools.js           Host：Wiki 搜索/阅读底层辅助（仅经统一入口暴露）
├─ knowledge-context.js    Host：本地项目/会话允许范围解析（无提示注入）
├─ knowledge-management.js Host：可选知识库创建、文档列表与工作区文件上传工具
├─ workspace-control.js    Host：可选的完全控制工作区 REST API 工具与响应脱敏
├─ retrieval-settings.js   Host：新设置 schema、旧字段迁移、凭据合并与脱敏视图
├─ research-skill.js       Host：指导模型按需检索、按类型读取、核验与引用
├─ provisioning.js         Host：内存组织登录态与托管 Key 生命周期
├─ client.js               Client：侧边栏/嵌入工作台与分区式插件设置页
├─ cordis.patch.yml        bundle 默认前端与网关配置
├─ locale/                 中英文插件名称与描述
├─ icon.svg                插件图标
├─ LICENSE                 MIT
├─ scripts/                真实只读评测器与可维护的评测用例
└─ test/                   node:test 自动化测试（14 个测试文件）
```

许可证：[MIT](./LICENSE)。
