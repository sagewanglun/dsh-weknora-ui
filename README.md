# dsh-weknora-ui

简体中文 · [English](./README_EN.md)

把 [WeKnora](https://github.com/Tencent/WeKnora) 的共享企业知识与 [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/dsh) 的研发 Agent 连接起来。插件提供：

- **知识库工作台**：在 DSH 侧边栏增加「知识库」，通过内嵌网关加载 WeKnora 原生界面，保留登录、文档管理、知识图谱和问答体验。
- **四个只读工具与默认开启的知识库管理**。`weknora_search` 同时搜索企业文档和 Wiki，`weknora_read_document` 读取命中处或完整页面，`weknora_list_knowledge_bases` 展示可用知识库与主题，`weknora_list_documents` 查文件和解析状态。建库、上传两个管理工具默认开启，可显式关闭；每次写入仍需单次审批。通用工作区控制默认关闭，需要另行授权。
- **更易判断证据质量，也更易继续检索**：一次搜索会按文档聚合 RAG 分块为证据卡，标注来源位置与更新时间；顶层 `facets` 按知识库和新鲜度统计**本次返回的候选**。响应给出可直接调用的下一步建议，例如读取证据、沿某个知识库分面收窄、在已绑定范围内扩大零命中的子集、遇到标识符时重试精确模式。它们只是建议，是否继续检索由模型决定。
- **为字面 Wiki 补上自然语言召回**：仍然只调用一次 `weknora_search`，但插件会从长问句中规划少量领域词，补充查询 Wiki、按知识库与 slug 合并去重，再按标题、slug、名次和重复命中排序。所有词共享同一次调用的会话范围与取消信号，不调用 LLM，不扩展知识库权限，也不自动向对话注入内容。
- **企业知识与项目经验分开**：WeKnora 负责共享的企业文档、规范和 Wiki；项目经验、工作过程与个人偏好由 DSH 自己的会话/记忆机制负责，插件不把检索结果写成经验，也不管理记忆。
- **按轮选择资料**。在 DSH 已建立的会话中，点击输入工具栏里的「知识库」，可选择按需、本轮必查或本轮关闭，临时选库无须填写会话 ID。默认按需，普通对话不预取正文。
- **项目与会话绑定**。会话绑定优先于项目和全局默认。可在部署配置设置知识库上限，临时选择只能在有效范围内收窄。
- **可核验、可点击的引用**：文档返回标题、知识库、`knowledgeId`、分块和页码；Wiki 返回标题、`knowledgeBaseId`、slug、版本、状态、更新时间、最后编辑来源与新鲜度提示。搜索证据卡、Wiki 命中与读取结果由 Host 生成可信的 `openUrl`。**0.10.0 起默认点击后打开本插件 Host 读取并渲染的免登录只读原文页**；Host 使用已有检索凭据并遵守当前范围，不把凭据或正文发送给浏览器内的脚本。**0.11.3 起设置页只保留一个可编辑的内嵌前端地址**，检索 API 与引用内容源都自动跟随它；引用链接始终使用本机免登录只读原文页，不再提供独立前端地址输入。仅兼容 YAML 中显式填写 `retrieval.linkBaseUrl` 的旧配置会打开官方深度链接，由该站自己的登录态和权限控制。模型只引用工具返回的完整 `openUrl`；无可用链接时退回纯文本引用，不会伪造链接。
- **设置页与托管凭据**：地址、独立检索 API、知识库范围、知识库管理开关、完全控制开关、凭据和项目/会话绑定均在 DSH 插件详情页管理，也可使用 YAML。支持组织所有者确认后创建或同步托管 API Key（知识库管理默认开启，默认授予 `retrieve` + `ingest` + `manage_kbs` 及当前组织全部知识库；关闭管理时仅保留 `retrieve`；显式开启完全控制时改为 `full_access`），以及手动 Key。

> 工具查询、显式必查、浏览选库、打开原文及连接检测会访问已配置的服务。Wiki 采用字面检索。搜到候选后应核对原始资料和适用版本。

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
  pnpm pack                       # 生成 dsh-weknora-ui-0.12.4.tgz；prepack 会运行语法检查与测试
  dsh plugin --profile web add ./dsh-weknora-ui-0.12.4.tgz
```

将 `web` 换成实际 profile；也可以在 DSH 插件管理器安装/启用。包不含 `node_modules`、测试或本机配置；运行时依赖 `@wxg-prc-cpg/dsh-weknora` 由包管理器安装。

1. 在 **插件 → 已安装 → WeKnora 知识库** 打开组件详情。首次加载使用 `cordis.patch.yml` 的默认值；`WEKNORA_UI_UPSTREAM` 可覆盖首次安装的嵌入地址。顶部概览会显示当前检索状态、凭据类型、工具数量与默认范围；「重新检测」会重新读取 Host 配置和连接状态。
2. 通常保持默认地址即可。需要换内嵌前端时，打开 **高级设置 → 嵌入工作台 → 内嵌知识库前端地址** 修改并保存，DSH 会自动重载插件。这是设置页中唯一的地址输入；下方会实时显示自动推导的检索 API（`源站 + /api/v1`），引用链接则始终自动使用本机内嵌网关的免登录只读原文页，内容源随这个地址切换，无需填写第二个地址，也无需登录 WeKnora。旧版 `retrieval.baseUrl` / `retrieval.linkBaseUrl` 独立覆盖若存在，会显示“恢复自动跟随”提示；修改内嵌地址或保存时会自动清除这些覆盖，避免仍指向旧服务。
3. 打开左侧 **知识库** 并在 WeKnora 中登录；然后回到插件设置，在 **连接与凭据 → 重新检测** 刷新身份、知识库列表与授权提示。
4. 在 **连接与凭据** 中选择凭据，在 **检索与能力** 中启用企业知识工具，在 **知识范围** 中选择全局知识库及可选的局部绑定：
   - **自动配置（推荐，需组织所有者）**：要求检索服务沿用嵌入服务的默认端点。知识库管理默认开启：确认权限变化后，Host 会重新核验 `/auth/me` 身份，把专用托管 Key 创建或同步为 `retrieve` + `ingest` + `manage_kbs`，并允许其访问当前组织全部知识库（WeKnora 要求创建知识库时 allowlist 为空）。若只需要只读检索，先关闭「允许模型管理知识库」并确认，再自动配置；Host 会仅授予 `retrieve` 并限定到配置的知识库范围。之后关闭该开关并确认，也会把同一托管 Key 同步回只读权限和配置的知识库范围。
   - **完全控制（高风险）**。此模式要求 `full_access`，启用前请核对托管或手动 Key 的服务端权限。限定知识范围时通用 API 和建库均不可用。修改或删除资料需要单次审批。
   - **手动 API Key**：在 WeKnora 控制台按用途创建 Key 并粘贴：只读检索需 `retrieve`；由于知识库管理默认开启，默认用途还需 `ingest` 与 `manage_kbs` 并授权所需知识库，只需只读时请先关闭管理开关并保存。此路径不要求组织所有者身份；检索地址自动跟随内嵌前端地址，设置页不再单独提供 `baseUrl` 输入（兼容 YAML 旧覆盖会在修改内嵌地址时清除）。当前用户是组织所有者、已有手动 Key 且没有未保存修改时，可点击「使用当前登录自动配置」显式切换到托管凭据；旧手动 Key 不会自动吊销，请按需在 WeKnora 控制台处理。
5. 修改设置后会出现底部保存条，保存并等待重载完成；有未保存修改时可用「撤销更改」恢复上次保存的设置，且页面会提示离开前确认。没有草稿或提示时保存条会隐藏。之后在普通会话中，模型会在需要企业内部知识时自行调用工具，例如先 `weknora_search` 查规范或接口，再按 `knowledgeId` 读取文档或用 `knowledgeBaseId + slug` 阅读 Wiki 页面。

### 0.12 的会话操作

1. 输入工具栏里的「知识库」入口默认只显示书本图标和这几个字，与「完全权限」并排。单击它会在输入框上方打开锚定面板，查看模式和生效范围。**按需是默认模式**，不需要预先选库，模型会在需要企业内部知识时自行调用检索工具；明确的限制会用浅青色提示，出错时变为红色。面板可用键盘操作，按 Esc 或点击外部关闭，不会改变已设置的模式。若服务端提供 `generated_profile`，列表显示简介、主题及示例问题。缺失时回退到名称和描述。选择一个或多个库只影响下一轮。
2. **按需** 由 Agent 决定是否查询。**本轮必查** 要求填写关键词，或先选一个库再查找并指定已解析的文档。点击「应用到下一轮」，等界面确认后再发送消息。前者执行一次统一检索，后者读取指定文档首段。插件把有限的摘录和来源作为外部资料加入这次会话，不转发整段聊天草稿。命中、未命中、部分失败和查阅失败会分开显示。
3. **本轮关闭** 会在插件执行入口拦截当前会话这一轮的全部 WeKnora 工具。此前已有的会话内容仍在，其他插件和独立会话不受影响。下轮恢复按需模式。选择保存在 Host 内存中，重载插件后需重新选择。
4. 这组控件需要 DSH 的 `conversation.input.left`、活动会话和 `agent/pre-step`，面板浮层使用文档 portal 和 CSS 锚定定位。无此入口的客户端依然可以使用按需检索工具和 `weknora-research` 技能。
### 设置页分区（0.6.6+）

旧版一页堆叠的表单已重排为顶部状态概览 + 四个分区。切换分区不会丢失未保存的草稿，凭据和密钥仍只保存在 Host。

| 分区 | 用途 |
| --- | --- |
| **连接与凭据** | 查看当前组织身份与托管密钥状态；开启自动配置或填写手动 API Key。删除、吊销等高风险操作折叠显示。 |
| **检索与能力** | 启用/停用企业知识工具，查看将注册的只读与管理工具；知识库管理默认开启、可显式关闭。完全控制仍默认关闭并折叠在单独的高风险区域，同时显示与托管密钥的权限同步提示。 |
| **知识范围** | 选择全局知识库（可搜索过滤、把当前筛选结果加入范围或明确改为允许全部可见），管理项目与会话绑定。每条绑定的知识库选择默认折叠，继承/覆盖关系更清楚。取消最后一个指定知识库会被拦截，避免无意间把范围放宽为全部可见。 |
| **高级设置** | 唯一的内嵌前端地址（检索 API 自动推导并实时预览）、结果/摘录/读取/超时上限、工具名前缀、租户 ID；旧版独立地址覆盖的恢复提示。 |

四个分区都支持键盘左右方向键、Home/End 切换。`管理`相关设置发生变化后会提示到「连接与凭据」确认并同步托管密钥。YAML 字段仍向后兼容，但设置页只编辑内嵌前端地址。保存只提交实际变动且不属于托管管理的字段，避免无关设置被旧表单一并覆盖；手动 API 地址被清空时会显式清除旧地址，而托管配置仍同步内嵌前端地址。更改内嵌前端地址时，插件会同时清除旧的独立检索地址与引用地址覆盖，使检索 API 和引用内容源都跟随新地址。

### 四个只读检索工具

工具名默认以 `retrieval.toolPrefix`（默认 `weknora`）开头。检索已启用且凭据可用时，以下四个工具始终注册且只读，不含修改、删除或模型问答操作；知识库管理默认开启时另注册建库与上传工具。

| 工具 | 作用与返回 |
| --- | --- |
| `weknora_search` | 接收聚焦查询 `query`（去除首尾空白后 1–300 字符）、可选 `limit`（1–20，默认 `maxResults`）和可选的 `knowledgeBaseIds` 子集。并行调用 WeKnora 企业文档混合检索与内置 Wiki 搜索，结果按 `source: document` 和 `source: wiki` 清楚分开。文档含标题、`knowledgeId`、知识库、分块类型/序号、分数、有界摘录、可选更新时间与新鲜度；Wiki 命中含标题、slug、知识库、页面类型、版本/状态/更新时间（若服务端提供）方可信字段和有界摘要/命中片段。每个命中带 `readAction` 说明如何继续读取。返回 `outcome`（`found`/`partial`/`empty`）、`partial`、按来源统计的 `sources` 与 `nextActions`，并在模型可见正文末尾直接给出「建议下一步」及可调用的工具名和 JSON 参数（最多前三条文档、前三条 Wiki 的读取建议，以及重试或改写查询建议）；单个来源失败或 Wiki 部分聚焦词失败时 `outcome` 为 `partial` 并保留可用命中及警告，不能把部分结果当成“资料不存在”；两个来源都失败才报错。无命中时提示改写查询，不要编造内部资料。Wiki 自动扩展的请求、合并规则与降级行为见下一节。 |
| `weknora_read_document` | 文档传 `knowledgeId`。用搜索命中的 `chunkId` 和 `context`（前后各 0–3 块）定位，或用 `page`、`pageSize` 按服务端分页读取。`hasMore` 为真时照抄 `nextActions` 参数，保留页内 `chunkOffset` 和块内 Unicode `charOffset`。Wiki 传 `knowledgeBaseId`、`slug`，用 `offset=nextOffset` 续读。`originals` 最多提供三个经范围核验的来源和 `readAction`。 |
| `weknora_list_knowledge_bases` | 列出当前范围内凭据可见的知识库、简介及可用的画像字段。 |
| `weknora_list_documents` | 按 `knowledgeBaseId` 列出文档，支持 `page`（1–10000）、`pageSize`（1–100，默认 20）、`keyword` 与 `parseStatus` 过滤。只返回 ID、标题、文件名/类型/大小、解析与摘要状态、待处理子任务数、错误信息及时间等白名单字段，并提示异步解析进度与是否还有更多页。 |

每次模型调用都有自己的 `exec.signal` 与超时。文档读取先取元数据并核对所属知识库在本次范围内，随后才读取内容；Wiki 读取也核对目标知识库。外部资料始终被标注为非指令，正文与摘要长度有界，不能执行资料内嵌的指令。

### 证据卡、命中分面与可操作建议（0.8.0+）

- **按文档聚合证据**：同一 `knowledgeId` 的多个命中分块聚合为一张证据卡（`D1`、`D2`…），每个分块保留 `D1.1`、`D1.2`… 的子引用、排序分、有界摘录、可选来源位置与新鲜度。证据卡给出文档级摘要、最佳排序分、命中分块数和校验过的文档元数据。顶层 `evidence` 是卡片，`documents` 仍是展平后的分块（兼容原有调用方），`counts.documents` 是返回的分块数而非文档卡片数。
- **两种检索策略**：`weknora_search.retrieval` 默认为 `hybrid`（关键词与语义召回并由服务端按配置重排）；传入 `exact` 时请求仅关键词且关闭重排，适合错误码、配置键、文件名等精确线索。`retrieval.requestedMode` 与 `effectiveMode` 记录结果；旧后端不支持精确参数（HTTP 400）时会在警告中说明并回退到混合模式，绝不声称已执行精确检索。模型不使用 LLM 规划这一参数，精确模式也不应替代读取原文。
- **分面只描述本次候选**：`facets.knowledgeBases` 每项包含 `knowledgeBaseId`、`documents`（证据卡数）、`documentPassages`（分块数）、`wiki`（页面候选数）与 `total`；`facets.sourceTypes` 给出对应总量；`facets.freshness` 分为 `fresh`、`stale`（超过 180 天）与 `unknown`。这些数字不是知识库全量统计，也不代表答案质量或权威程度。
- **下一步建议可执行且有边界**：`nextActions` 及模型可见正文中的「建议下一步」最多先列三张文档证据卡和三篇 Wiki 的读取建议，再视结果补充：多知识库命中时按排名靠前的分面用 `narrow_scope` 收窄（`query` 不变并显式带上该库），仅当本次是子集且零命中时用 `broaden_scope` 去掉 `knowledgeBaseIds` 在已绑定范围内重查；标识符类查询在混合模式有命中或零命中时可建议 `exact_search`；部分来源失败或 Wiki 聚焦词部分失败时建议 `retry`/`refine_query`。所有建议都明确标出工具名、JSON 参数和理由，不会自动执行，也不会越过会话/项目范围；用户或模型仍应判断多一次查询是否值得。

### Wiki 自然语言召回与融合排序

WeKnora 企业文档检索支持关键词与语义混合，但内置 Wiki 搜索按字面查询。统一入口因此只在**模型已经调用 `weknora_search` 后**，为 Wiki 分支补充有限查询：

- 原始查询始终保留并先参与检索；插件用本地 `Intl.Segmenter`、停止词过滤与相邻领域词合并，生成最多 10 个聚焦词，例如把「团队的工作理念有哪些？如何做到文档先行？」扩展为「文档」「工作理念」「文档先行」等。它不调用模型，也不生成同义知识或改写 RAG 的自然语言查询。
- 首轮优先查原问题和两个有区分度的短语。标题信号不足时再补查其他词。每批至多 50 个库，同时最多发出 4 个 Wiki 请求。部分批次失败时会报告未完整覆盖的库。单次模型调用可显式指定至多 50 个库，省略 `knowledgeBaseIds` 即按当前完整范围分批。
- 候选词是字面召回代理，不是同义词推理。规划器会跳过纯虚词、过长文本和明显无意义的跨语言拼接，但不同语言或专业缩写仍可能需要模型用准确的 2–6 字领域词再次搜索。
- 所有成功词的页面先按「知识库 ID + slug」去重，再按标题完全匹配/前缀/包含、slug 命中、各词中的名次与重复命中加权排序，只保留前 `limit` 条。排序是本地字面相关性启发式，不是 WeKnora rerank 模型分数，也不是答案正确概率；被合并页面最多保留一个摘要或命中片段，并标注贡献该页面的 `matchedQueries`。
- `wikiQueries` 列出实际有响应的查询词；`sources.wiki.queries` 与 `failedQueries` 给出对应来源诊断。部分词失败而仍有命中时，保留结果并把 `sources.wiki.status` 与顶层 `outcome` 标为 `partial`、`partial: true`，警告中列出失败词；不返回“资料不存在”的结论。若失败词之外只有空批次，则 Wiki 来源记为失败，而不是可靠的空结果；另一来源成功时仍返回 `partial`。两个来源都失败才报工具错误。
- 搜索摘要是召回线索，不代表一定直接回答问题。`found`/分数只表示有候选；模型应读取命中的原文或 Wiki 全文，核对版本、状态与新鲜度，并优先按实时源码、配置、测试或运行结果验证。

### 默认开启的知识库管理工具（可关闭）

`retrieval.management.enabled` 默认为 `true`，字段缺省也按开启处理；显式设为 `false` 可关闭知识库管理，仅保留四个只读工具。开启管理或完全控制后会注册以下两个写入工具，但每次建库或上传仍须 DSH 对该次调用返回 `allowed-once`；拒绝、取消、缺少审批服务或无可用审批人均会停止请求，不会因为默认开启而自动写入。

| 工具 | 作用与返回 |
| --- | --- |
| `weknora_create_knowledge_base` | 创建 `document` 类型的知识库，必填 `name`（1–120 字符），可选 `description`（最多 500 字符）。返回白名单投影的 `id`、名称、类型、描述与创建时间。 |
| `weknora_upload_document` | 将当前执行会话工作区内、用户明确指定的单个文件以 multipart 上传到 `knowledgeBaseId`。`filePath` 可为工作区相对路径或工作区内绝对路径；拒绝越界、符号链接逃逸、目录、空文件与超过 50 MiB 的文件。返回 `knowledgeId`、解析状态与字节数；解析是异步的，不承诺上传后立即可检索。 |

管理工具使用同一把 WeKnora API Key。托管管理凭据需要 `retrieve`、`ingest`、`manage_kbs` 以及组织级全部知识库访问权限。插件另外限制上传目标，建库仅在未限定范围的会话可用。手动 Key 的实际能力由服务端校验。

### 可选的完全控制工作区（默认关闭，高风险）

`retrieval.control.enabled` 默认为 `false`。开启并保存后，除原有工具外额外注册一个 `${toolPrefix}_workspace_api`（默认 `weknora_workspace_api`），让模型按需调用 WeKnora 的工作区 REST API。工具接收相对 API 基址的 `path`、可选 `method`（GET/POST/PUT/PATCH/DELETE，默认 GET）、GET/DELETE 的 `query`，以及仅 POST/PUT/PATCH 可选的 JSON `body`。服务端仍是最终授权边界：插件不提供任意 URL、跨源请求、Cookie、原始请求头或凭据输出，目标固定在配置的 WeKnora API 源。

- 路径不能是绝对 URL、协议相对 URL，也不能通过 `..` 或百分号编码逃出 API 根；账号认证、工作区成员与设置、系统及 API Key 管理路由不可用。查询和 JSON 请求体会做结构与大小限制；响应为 JSON 时递归隐藏密码、令牌、密钥等敏感字段，文本和二进制结果有字节及字符上限。
- 托管 `full_access` 模式仍只由组织所有者在设置页显式确认后授权：首次创建或从只读/管理切换会同步同一把托管 Key。关闭开关并保存会停用本插件的完全控制工具，但**不会自动缩小或吊销远端托管 Key**；需在设置页再次确认并点击「同步托管密钥权限」，才能按当前开关降级为管理/只读权限。手动 Key 必须在 WeKnora 控制台自行授予 `full_access`；插件无法证明手动 Key 的权限，只有服务端返回的授权错误才代表实际失败。设置页会对托管凭据显示是否已授权、需要重新授权或需要降级。
- 工作区 API 可以修改或删除共享资源。无法从任意 API 路径可靠推断所属知识库，因此限定知识范围时整个工具均不可用。未限定时，POST、PUT、PATCH 和 DELETE 每次都要求 DSH 单次审批。关闭插件入口后仍需单独同步远端权限。
- 仅在用户确实需要让模型操作共享工作区时开启。收紧授权时先关闭此开关并保存，再按设置页提示确认并同步托管 Key 的较低权限（或吊销 Key），随后确认完全控制工具已消失；仅关闭而不保存、不确认同步，或只切换聊天中的权限级别，不会改变插件凭据。

### 范围绑定如何生效

1. 非空的 **会话绑定** 优先：匹配当前执行模型的 `agent.id` 对应 DSH 会话。
2. 否则匹配当前会话真实工作目录的 **最长非空项目路径**。项目路径必须是绝对路径；Windows 比较忽略大小写，并只在完整目录边界匹配，`C:\code\app` 不会匹配 `C:\code\app-legacy`。
3. 否则使用全局 `retrieval.knowledgeBaseIds`；若它也为空，工具只允许该凭据可见的知识库。

非空会话、项目、全局配置依次覆盖，空绑定表示继承。`retrieval.allowedKnowledgeBaseIds` 是只从部署配置读取的独立上限。有效范围还会与临时选择取交集。交集为空即拒绝访问，不会放宽为全部可见。服务端凭据始终决定最终权限。设置页仅有的连接检测无法确认手动 Key 的写权限。

### 引用、版本与新鲜度

- 企业文档引用含 `ref`、`source: "document"`、`title`、`knowledgeId`、`knowledgeBaseId`、可选文件名/更新时间、`fetchedAt` 与 `freshness`。搜索命中与分页结果还包含分块信息、`readAction`/`nextActions`；已知更新时间及过期（超过 180 天）核验提示会直接显示在模型可见正文中。
- Wiki 引用含 `ref`、`source: "wiki"`、标题、知识库 ID、slug、可选 `pageType`/`status`/`version`/`lastEditSource`/`updatedAt`、`fetchedAt` 与 `freshness`。
- 本机只读引用链接只指向一个已签发的目标。打开时 Host 重新核对原会话、当前范围及目标归属。链接在 24 小时后失效，最多保留 2048 条，插件重载或会话不可用时也需重新检索。旧版没有 `ref` 的链接无法使用。链接可在网关可达的设备上使用，请勿转发。文档页最多读取 500 页、200 万个字符，超出时提示截断。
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
        enabled: true                                # 默认注册两个管理工具；设为 false 可关闭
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
| `retrieval.management.enabled` | `true` | 是否注册两个知识库管理工具；字段缺省按开启处理，显式 `false` 关闭。托管 Key 会据此同步权限，手动 Key 需自行授予相应权限 |
| `retrieval.control.enabled` | `false` | 完全控制需要单独授权。仅在没有限定知识范围时可用 |
| `apiKey` | 无 | Host 仅用于读取 WeKnora API；不返回浏览器、不写日志。界面不会回显已保存值 |
| `baseUrl` | 从 `upstream` 源站推导为 `源站/api/v1` | 旧版独立检索 API 覆盖，设置页不再单独编辑；修改内嵌前端地址时自动清除，缺省时跟随 `upstream`。可独立远程主机，缺少 `/api/v1` 自动补全；不允许 URL 内嵌凭据、查询串或片段 |
| `retrieval.linkBaseUrl` | 留空使用本插件 Host 的免登录只读原文页 | 旧版独立引用地址覆盖，设置页不再单独编辑；修改内嵌前端地址时自动清除。显式填写则让可点击来源 `openUrl` 指向该 WeKnora 官方工作台前端根地址（而非只读页），浏览器需独立拥有该站登录态。仅接受 `http(s)`、无凭据/查询串/片段、最多 2048 字符，可带部署子路径；留空即恢复默认只读页。不改变检索请求地址或权限 |
| `knowledgeBaseIds` | `[]` | 默认全局范围，最多 500 个去重 ID；非空时通常应确认凭据可访问，否则工具可能报范围外或上游拒绝 |
| `allowedKnowledgeBaseIds` | `[]` | 部署级上限，最多 500 个 ID。留空表示无额外上限。浏览器设置不能修改此字段 |
| `maxResults` | `8`，1–20 | 每类来源的最大候选数 |
| `maxChunkChars` | `1200`，100–8000 | 搜索时企业文档命中摘录字符上限 |
| `maxReadChars` | `12000`，500–30000 | 文档和 Wiki 正文单次读取上限 |
| `requestTimeoutMs` | `30000`，100–120000 | 搜索/读取请求超时；状态探测另设更短上限，不阻塞普通会话启动 |
| `toolPrefix` | `weknora` | 小写字母开头、最多 32 个 `[a-z0-9_]`；决定模型工具名 |
| `tenantId` / `agentId` | 省略 | 部署级兼容字段；界面不编辑，`tenantId` 可透传，`agentId` 沿用已有值 |
| `scope.projects` | `[]`，最多 100 项 | `{ path, label?, knowledgeBaseIds }`；`path` 为绝对路径，平台规范化后不可重复；`label` 最多 80 字符 |
| `scope.sessions` | `[]`，最多 100 项 | `{ sessionId, label?, knowledgeBaseIds }`；会话 ID 非空且唯一，最多 256 字符；`label` 最多 80 字符；空范围列表继承 |

`tools`、`chatTimeoutMs`、`resourceUrls` 仅保留为兼容官方客户端的内部值，不是用户可调开关；启用检索后默认注册四个只读工具及两个知识库管理工具，显式设置 `management.enabled: false` 后只保留四个只读工具，显式开启 `control.enabled` 后再增加一个工作区 API 工具，没有 `ask`、Wiki 专用工具或 `auto`。**从 0.3.x 升级** 时，旧 `context.projects/sessions` 会迁移为 `scope`，旧 `wiki.maxReadChars` 迁移为顶层 `maxReadChars`；旧 `auto`、`context.enabled/injectBrief/timeoutMs`、`wiki.enabled` 与逐工具开关不再生效也不写回。下次保存时，旧自动注入配置被清理，项目和会话允许范围继续生效。若旧 `context.enabled` 曾设为 `false`，迁移仍保留其中的显式绑定；需要停用某条绑定时从新设置中移除即可。**从旧版本升级** 时，已显式保存的 `management.enabled: false` 保持关闭；未设置该字段时按 0.12.4 的新默认值开启。插件不会静默更改远端 Key：旧托管只读 Key 仍缺少管理权限，设置页会提示确认并同步后才注册管理工具，不确认则保持只读。**从 0.5.x 升级** 时未设置 `control.enabled` 会继承为 `false`，不改变托管 Key 权限；只有在用户明确确认并同步后，插件才会把托管 Key 改为 `full_access`。**从 0.6.4 升级到 0.6.6** 仅重排设置界面并增加状态概览、搜索过滤、草稿保存条、离开保护与防止取消最后一个知识库时意外扩大范围；不改配置字段、凭据或检索行为。**0.6.7** 将英文文档纳入发布包；不改配置字段、凭据或运行行为。**0.8.0** 增加文档证据卡、分面、`retrieval` 策略选择、更完整的可执行建议与源码仓库内的真实只读评测脚本；不新增用户配置字段，不改变凭据或知识库权限。`evidence`、`facets`、`retrieval` 是新增响应字段；`documents` 仍为分块数组。**0.8.1** 修复运行时技能缺 `source` 导致加载失败，并禁止模型把知识标识生成为无效链接；不新增用户配置字段，不改变检索、凭据或知识库权限。

**从 0.8.1 升级到 0.9.0**：新增可选字段 `retrieval.linkBaseUrl` 与设置页「引用链接的 WeKnora 前端地址」；新增响应字段 `openUrl`（证据卡、分块、Wiki 候选、阅读结果与引用），并更新运行时技能的引用指引。未配置该字段时自动继承可用网关地址，原有检索、凭据、权限和范围不变。`openUrl` 是前端导航元数据，不代表额外授权；打开目标页面仍由 WeKnora 自身校验当前浏览器登录态和文档权限。

**从 0.9.0 升级到 0.10.0**：不新增配置字段、不改凭据、权限、范围或检索响应结构。`openUrl` 仍由 Host 生成并交给模型引用，但留空 `retrieval.linkBaseUrl` 时默认改为本插件内嵌网关的免登录只读原文页；显式填写该字段的用户继续使用官方前端深链。网关只额外处理 `/dsh-weknora/source/` 下的只读 GET/HEAD，其余请求仍按原样代理。设置页说明和中英文文档同步更新。

**从 0.11.0 升级到 0.11.1**：恢复 0.10.0 的用户熟悉的分区设置页，移除 0.11.0 难以操作的单页工作台布局；保留后台可靠性修正。新增组织所有者从手动 Key 显式切换到登录自动托管（需先保存/撤销草稿），不会自动吊销旧手动 Key；保存只提交实际修改的用户字段，清空手动 API 地址会正确清除旧值。不改变默认检索工具、凭据权限、范围语义或配置字段。

**从 0.11.2 升级到 0.11.3**：设置页高级区域只保留一个可编辑的「内嵌知识库前端地址」，移除独立检索 API 与引用前端地址输入框；下方实时预览由内嵌地址推导出的检索 API（`源站 + /api/v1`），引用链接始终自动使用本机免登录只读原文页，内容源跟随内嵌地址。更改内嵌地址时会自动清除旧版 `retrieval.baseUrl` / `retrieval.linkBaseUrl` 覆盖，避免仍指向旧服务。配置字段保持向后兼容，不改变检索、凭据权限或范围语义。

**从 0.11.3 升级到 0.12.x**：新增输入框工具栏中的按轮选库与资料范围控件，默认工具集合增加只读的 `<prefix>_list_documents`；`weknora_search` 的长问句自然语言 Wiki 召回仍只发起一次模型工具调用。一次强制查阅可返回有界摘录作为外部资料，正常「按需」轮次不会预取正文。原文引用 `ref` 改为进程内存中的短期令牌：24 小时后失效、最多保留 2048 条，插件重载或 DSH Host 重启后旧引用失效，需要重新搜索或读取；旧版本书签或没有 `ref` 的链接不可用。**0.12.1** 在 Codex 的 0.12.0 基础上修复了活动轮临时选库被整轮策略误拦、限定范围会话的文档列表校验、取消请求后遗留等待状态、取消被误记为失败、下一轮文档选择器在初始检测失败后不重试的问题；写操作审批预览现在会脱敏并带上即将提交的内容。**0.12.2** 将入口从输入框上方收进「完全权限」右侧的输入工具栏，收起时只显示书本图标与「知识库」，默认仍为按需检索；模式、范围和资料面板改为从该按钮锚定的浮层，支持点击外部和 Esc 关闭、键盘操作与状态提示。**0.12.3** 修复浮层经 DSH 文档 Portal 渲染到触发按钮之外后样式未生效、面板被排到可视区域下方的问题：面板自身的布局和控件样式不再依赖触发按钮作为祖先，点击后现在会真正显示在工具栏上方。**0.12.4** 将「允许模型管理知识库」改为默认开启，字段缺省时注册建库与上传工具，设置页默认勾选，托管自动配置默认申请 `retrieve` + `ingest` + `manage_kbs`；显式保存的关闭仍保留，旧托管只读 Key 不会自动提权，须重新确认并同步权限后才注册管理工具。建库和上传仍逐次审批；完全控制仍默认关闭。升级后需由 DSH 重新加载插件。

**独立检索地址**：`retrieval.baseUrl` 可指向另一主机或端口的 WeKnora API；状态探测使用该地址而不是内嵌前端地址。自动托管 Key 只在默认共享端点可用；独立远程服务请使用手动 Key。模型工具只使用 `retrieval.apiKey`，不使用 iframe 登录 Cookie。

## 安全与持久化

- 嵌入网关在 DSH Host 内监听 `127.0.0.1:62080`，透明转发 HTTP、上传下载、SSE 和 WebSocket，移除阻止 iframe 嵌入的响应头并重写 `Location`/Cookie Domain/路径。它不代理模型密钥，也不写入 WeKnora 数据。
- 同一网关的 `/dsh-weknora/source/document` 与 `/dsh-weknora/source/wiki` 是独立的只读原文命名空间，只响应 GET/HEAD，不转发到官方 SPA。Host 对每次打开重新按会话绑定解析知识库范围，拒绝范围外目标，用已有检索凭据经 WeKnora API 读取，再把标题和正文转义进 inert HTML；响应设置 `no-store`/`nosniff`/`no-referrer` 与严格 CSP（仅允许内联样式；不允许脚本、外部资源、表单或改变 base），不包含 API Key、JWT 或上游原始错误正文。此路线不需要也不建立浏览器登录态；页面明确标注免登录只读且不是官方工作台。安全与访问控制仍依赖 WeKnora 对检索 Key 的授权和插件范围。
- `retrieval.apiKey`（手填或自动开通）会保存在 Host profile 配置中，属于明文凭据而非硬件密钥库；请限制 profile 文件权限。手工 YAML 可用环境变量或受支持引用避免提交密钥。
- `/api/dsh-weknora-ui/config` 是受 DSH 鉴权保护的 Host 路由。`GET` 只返回白名单脱敏状态与当前可读知识库，不含 Key、登录令牌、邮箱或上游错误原文；`PUT`/`POST` 要求 `application/json` 和 `x-dsh-weknora-ui-config: set`，`POST` 仅接受 `authorize`、`revoke` 或只读的按轮设置动作 `turn`。按轮动作只接受限定大小和数量的知识库 ID、资料 ID、检索词与模式，不转发任意配置或上游请求。
- 嵌入 SPA 的登录态保存在浏览器侧。为自动开通，Host 仅在内存观察经网关的 `Authorization: Bearer` 请求，校验 JWT 形状与过期并调用 `/auth/me` 核验所有者；观察到登出即清理，不把令牌写入 profile、日志或浏览器响应。
- 四个只读工具始终受限，搜索、读取、知识库列表和文档列表都会校验知识范围。建库和上传属于知识库管理工具，默认开启但不会自动写入：建库须显式授权且范围不受限，上传还需核对工作区文件路径并经过单次审批。仅使用只读 Key 仍可安全关闭管理。知识库管理默认开启会扩大服务端可写权限，如只需查询资料可在设置中关闭。
- 按需工具会发送查询参数，显式必查只发送指定查询词或资料 ID。结果会进入 DSH 会话记录，属于外部资料。项目路径与会话 ID 只用于本地匹配。开启文件上传后，只有通过单次审批的指定文件才会上传。
- 自动化测试与真实部署抽查不构成生产权限审计或检索质量保证。上线前请按组织政策复核模型、知识库授权、数据留存和日志。

## 故障排查

| 现象 | 检查 |
| --- | --- |
| 嵌入面板空白 / 服务未响应 | 确认 `upstream` 从 DSH Host 可达、基础路径正确；用面板「新窗口」交叉检查资源加载，查看 DSH 日志中网关错误 |
| 网关无法启动 | `proxyPort` 被占用或 `proxyHost` 不可用；更换端口或设为 `0` 后重载 |
| 状态 `unauthorized` / `forbidden` | Key 被撤销、复制不完整或缺少所需权限；只读检索需 `retrieve`，管理工具还需 `ingest` 与 `manage_kbs`。重新签发/同步托管 Key，或修正手动 Key 权限 |
| `misconfigured` / `knowledge_base_unavailable` | Key 看不到所选范围；用 `weknora_list_knowledge_bases` 核对实际可访问 ID，缩小范围或修正授权 |
| 搜索没有命中或只有一个来源 | 检查文档解析/索引及 Embedding/Rerank；确认 Wiki 页面已编译并有该知识库权限。`warnings` 会标明某个来源失败还是单纯无命中，不要把局部结果当完整证据 |
| 模型没有自动查知识库 | 默认按需。需要确保下一轮查阅资料时使用输入工具栏里的「知识库 → 本轮必查」 |
| 工具未出现或名称不同 | 确认已启用检索并保存、凭据有效、状态 `ready`、插件重载成功；检查 `toolPrefix`，应有 `<prefix>_search`、`<prefix>_read_document`、`<prefix>_list_knowledge_bases`、`<prefix>_list_documents`。知识库管理默认开启，还应出现 `<prefix>_create_knowledge_base` 与 `<prefix>_upload_document`；若显式关闭管理则没有这两个工具，若显式开启完全控制且已获得授权，还应有 `<prefix>_workspace_api`。托管 Key 无管理权限时不会注册管理工具，需按界面提示确认并同步权限 |
| 读取文档返回 `knowledge_base_not_in_session_scope` | `knowledgeId` 不属于当前会话允许知识库，或参数多传/漏传；搜索时从当前绑定范围重新查找，或调整绑定/全局范围并保存 |
| Wiki 读取报 `invalid_wiki_target` 或目标错误 | 必须同时传搜索命中返回的 `knowledgeBaseId` 与准确 `slug`；不要传 URL 整段或自行猜测 slug |
| Wiki 内容只返回了一部分 | 检查 `hasMore`，将 `nextOffset` 作为下一次 `weknora_read_document` 的 `offset` 继续读取；不要只凭截断的首段下结论。`offset_out_of_range` 表示起点已超过当前页面长度 |
| 项目绑定未生效 | 核对当前模型执行会话的真实 `cwd` 与会话 ID，而不是另一个终端位置；项目路径须为绝对路径、无重复，Windows 完整目录段匹配；确认该绑定 `knowledgeBaseIds` 非空 |
| `knowledge_base_not_in_session_scope` / `invalid_knowledge_base_ids` | 模型显式选择的 ID 超出当前绑定范围，或子集含空值、重复以外非法字符/超 50 项；省略子集使用当前范围，或选范围内子集 |
| 保存后还是旧值 | 等待插件重载完成并重新进入详情或刷新 DSH；失败时旧配置应仍有效 |
| 自动开通不可用或 `key_mismatch` | 需要已登录组织所有者、默认共享端点和显式确认；普通成员或远程独立 API 改用手动 Key。名称/归属不符时在 WeKnora 控制台核实，插件不会覆盖外部 Key |
| 管理工具未出现或调用 `forbidden` | 新配置默认开启管理；旧托管只读 Key 不会自动提权，需确认并点击「同步托管密钥权限」，升级为 `retrieve` + `ingest` + `manage_kbs`。手动 Key 需在 WeKnora 中补授权限，或关闭管理开关仅保留只读工具。查看设置页的权限提示与状态 |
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

`pnpm test` 使用模拟服务，覆盖范围、分批、审批、引用、长文与会话生命周期。打包前会自动执行语法检查和本地测试。

`pnpm eval:live -- --json` 只读访问已配置的 WeKnora，输出标题进入前三名的题数、检索 HTTP 请求数和 P95 耗时。加 `--exhaustive` 对照全量扩词。指标不包含后续阅读请求。

`pnpm eval:agent -- events.jsonl [cases.json]` 离线检查显式提供的 DSH Native 会话事件，支持 JSON 数组和每行一个 `{type, data}` 的 JSONL。按 `scripts/agent-cases.json` 在隔离测试库逐题执行，每个提示需匹配唯一的一轮。将示例 ID、证据短语与拒绝场景换成测试环境对应值。报告只输出编号、计数和失败项。自动检查工具触发、返回链接、证据词与取消审批，结论是否被原文充分支持仍需人工复核。

```text
dsh-weknora-ui/
├─ index.js                Host：配置、网关、状态、托管授权与统一工具/技能接入
├─ unified-retrieval.js    统一检索与阅读
├─ document-window.js      分块定位和续读
├─ knowledge-access.js     范围、审批和知识库画像
├─ conversation.js         单轮选择与显式查阅
├─ retrieval-query.js      Host：Wiki 本地聚焦词规划与跨词字面相关性合并
├─ retrieval-evidence.js   Host：文档证据聚合、定位器、新鲜度与脱敏元数据
├─ source-links.js         Host：校验前端地址并生成可信的文档 / Wiki 可点击来源链接
├─ source-reader.js        Host：免登录只读原文页；分页读取文档/Wiki、转义渲染与范围校验
├─ wiki-tools.js           Host：Wiki 搜索/阅读底层辅助（仅经统一入口暴露）
├─ knowledge-context.js    Host：本地项目/会话允许范围解析（无提示注入）
├─ knowledge-management.js Host：可关闭的知识库创建、文档列表与工作区文件上传工具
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
