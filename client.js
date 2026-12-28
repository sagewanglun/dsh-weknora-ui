/**
 * Client half of dsh-weknora-ui.
 *
 * Registers a native DSH sidebar entry ("知识库") and the matching main-panel
 * key. The panel hosts the live WeKnora frontend through the Host gateway.
 */
window.__ModuleLoader__.load({
  id: 'dsh-weknora-ui',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const CONFIG_PATH = '/api/dsh-weknora-ui/config'
    const PANEL_ID = 'weknora'
    const LOCALE_NS = 'dsh-weknora-ui'

    const ZH = {
      turnTitle: "下一轮知识库",
      turn_auto: "按需",
      turn_required: "本轮必查",
      turn_off: "本轮关闭",
      turnHelp_auto: "由 Agent 按需查询。可临时收窄下一轮的知识范围。",
      turnHelp_required: "发送下一条消息时，先查询下方关键词或读取指定文档。只发送所填关键词或所选资料标识，结果会进入会话。",
      turnHelp_off: "下一轮禁止调用此插件的所有知识工具，已有对话记录保留。",
      turnQuery: "输入要查的关键词，如「灰度发布例外」",
      turnFilter: "按文档标题筛选（可选）",
      turnInherit: "沿用当前范围",
      turnSingle: "选择一个知识库后，也可直接指定文档。",
      turnBrowse: "查找文档",
      turnSelect: "选择一篇文档",
      turnNoDocs: "未找到已解析的文档",
      turnEmpty: "没有可选的知识库",
      turnSave: "应用到下一轮",
      turnCancel: "取消",
      turnError: "未能同步，请重新打开确认",
      turnResult_found: "已查到候选资料",
      turnResult_empty: "未命中",
      turnResult_partial: "部分来源失败",
      turnResult_failed: "查阅失败",
      turnResult_searching: "正在查阅…",
      turnResult_off: "本次已关闭",
      turnResult_scoped: "已应用临时范围",
      turnSource_global: "全局默认",
      turnSource_project: "项目绑定",
      turnSource_session: "会话绑定",
      adminToolDocumentsDesc: "在允许范围内查找文档、查看解析状态",
      adminGrantUnknown: "远端写入权限未核实",
      adminGrantControl: "完全控制入口已开启",
      adminGrantWrite: "建库与上传已开启",
      adminGrantRead: "仅开放只读工具",
      adminCeiling: "管理员上限为 {n} 个库",
      adminApproval: "写入和删除须由 DSH 逐次审批。已限定知识范围时，通用工作区 API 和建库不可用。",
      sidebar: '知识库',
      panelTitle: 'WeKnora 知识库',
      subtitle: '原生完整界面',
      refresh: '刷新',
      refreshTitle: '重新加载 WeKnora',
      openExternal: '新窗口',
      openTitle: '在浏览器新窗口打开 WeKnora',
      iframeTitle: 'WeKnora 知识库前端',
      loading: '正在载入 WeKnora…',
      connecting: '正在连接 WeKnora 网关',
      slow: '仍在连接 WeKnora，请稍候…',
      retry: '重试',
      configErrorTitle: '无法打开 WeKnora 知识库',
      configErrorHint: '请确认 DeepSeek Harness 页面仍处于登录状态，然后重试。',
      gatewayError: 'WeKnora 嵌入网关启动失败',
      gatewayHint: '另一个程序可能占用了代理端口，或插件配置中的地址无效。请检查插件配置后重新启用插件。',
      unreachableTitle: 'WeKnora 服务未响应',
      unreachableHint: 'DSH 内的网关已就绪，但无法连接配置的 WeKnora 前端。请确认服务已启动且地址可访问（默认地址为 http://127.0.0.1:80），然后重试。',
      upstreamLabel: '上游地址：',
      noProxy: '未能获取可用的网关地址',
      retrievalReady: '对话检索已连接',
      retrievalLoading: '正在检查检索…',
      retrievalDisabled: '对话检索未启用',
      retrievalNotConfigured: '检索待配置',
      retrievalMisconfigured: '检索配置有误',
      retrievalUnauthorized: '检索凭证无效',
      retrievalUnreachable: '检索服务不可用',
      retrievalError: '检索状态异常',
      retrievalUnknown: '检索状态未知',
      retrievalTipReady: 'WeKnora 只读工具已就绪。Agent 会先查工作区，再按需检索内部文档。',
      retrievalTipLoading: '正在检查知识库检索工具是否可用。',
      retrievalTipDisabled: '可正常浏览知识库；如需在对话中检索，请在插件配置中启用 retrieval。',
      retrievalTipNotConfigured: '已启用对话检索，但尚未配置 API 凭据。',
      retrievalTipMisconfigured: '对话检索配置未通过校验，请检查插件设置。',
      retrievalTipUnauthorized: 'WeKnora 未接受当前 API 凭据，请检查密钥或权限。',
      retrievalTipUnreachable: '无法连接 WeKnora 检索服务，请检查服务地址及运行状态。',
      retrievalTipError: 'WeKnora 检索接口返回异常，请稍后重试或查看插件日志。',
      configTitle: 'WeKnora 前端地址',
      configDesc: '配置 DSH 内嵌面板加载的 WeKnora 地址。请填写可从运行 DeepSeek Harness 的设备访问的地址；保存后插件会自动重新加载。',
      configLabel: '前端地址',
      configPlaceholder: '例如 https://weknora.example.com 或 http://127.0.0.1:80',
      configHint: '支持 http:// 或 https://，可包含部署的基础路径。这里只修改面板加载地址，不会改动已配置的对话检索工具。',
      configLoading: '正在读取当前配置…',
      configLoadFailed: '无法读取当前配置',
      configRetry: '重试',
      configSave: '保存',
      configSaving: '正在保存…',
      configSaved: '已保存，插件正在重新加载。新地址会在「知识库」面板生效；如未刷新，请重新进入「知识库」。',
      configDirty: '有未保存的修改',
      configUnchanged: '当前配置已是最新',
      configUnavailable: '当前运行环境不支持在界面中修改此配置。请检查插件是否已启用，或编辑插件配置文件后重启。',
      configInvalidUrl: '请输入完整的 http:// 或 https:// 地址。',
      configInvalidCredentials: '地址中不能包含用户名或密码，请改用私有网络地址。',
      configInvalidQuery: '前端地址不能包含 ? 查询参数或 # 片段。',
      configSaveFailed: '保存失败，原地址仍然有效。请稍后重试或检查插件日志。',
      configReloadHint: '保存会重新加载插件，已打开的 WeKnora 内嵌页面可能短暂断开。',
      adminTag: 'WeKnora 知识设置',
      adminStatusTitle: '按需企业知识检索',
      adminStatusDesc: '默认按需查阅企业文档和 Wiki。在对话框上方可指定下一轮必查的资料，或临时关闭知识工具。',
      adminAgentTitle: '企业知识按需检索',
      adminAgentDesc: '团队规范可以直接查库。涉及代码变更时，请将规范与当前实现和测试对照。一次搜索同时覆盖文档 RAG 与 Wiki，再按命中类型读取原文或页面并标注来源、版本和时间。WeKnora 是共享企业知识源；项目经验与工作过程由 DSH 自身管理。',
      adminEnabled: '启用企业知识工具',
      adminEnabledHint: '关闭后仍可打开知识库页面，但模型不会获得 WeKnora 工具。',
      adminSessionChecking: '正在通过 DSH Host 检查 WeKnora 登录状态…',
      adminSignedOut: '尚未检测到知识库页面登录',
      adminSignedOutHint: '请先打开左侧「知识库」，在 WeKnora 内完成组织登录。验证令牌只保留在 DSH 后端内存里，不写入配置、日志或返回给浏览器。登录后点击重新检测。',
      adminRecheck: '重新检测',
      adminMember: '当前成员：',
      adminWorkspace: '组织：',
      adminRolePrefix: '角色：',
      adminOwner: '组织所有者',
      adminNeedOwner: '只有组织所有者可以自动开通托管密钥。你仍可使用已有 API Key 手动配置。',
      adminLoginExpired: '登录状态已失效，请回到「知识库」重新登录。',
      adminManagedTitle: '自动配置（推荐）',
      adminManagedDesc: 'DSH 使用你当前在知识库页面登录的组织所有者身份，向嵌入的 WeKnora 服务创建一个专用 API Key。密钥只写入 DSH Host 的配置，不回传到浏览器。',
      adminManagedScope: '托管密钥权限随“检索与能力”中的“允许模型管理知识库”开关同步：关闭时仅知识检索（retrieve）；开启时增加文档写入/解析（ingest）和知识库创建（manage_kbs），并允许访问当前组织全部知识库。不授予完整管理员权限或模型问答。',
      adminManagedName: '密钥名称：',
      adminManagedKbHint: '关闭知识库管理时，未选择知识库表示该密钥可检索当前组织可见的全部知识库；开启管理后密钥可访问全部知识库。检索、读取、文档列表和上传均受当前知识范围限制。',
      adminConfirm: '我确认以组织所有者身份开通仅用于只读检索的托管密钥',
      adminConfirmManagement: '我确认以组织所有者身份开通或同步知识管理托管密钥：增加文档写入/解析（ingest）与知识库创建（manage_kbs）权限，并允许访问当前组织全部知识库',
      adminAuthorize: '自动开通托管密钥',
      adminReauthorize: '同步托管密钥权限',
      adminAuthorizing: '正在配置…',
      adminManagedActive: '已由 DSH 自动托管密钥',
      adminManagedKeyName: '托管密钥',
      adminManagedWorkspace: '所属组织',
      adminRevokeConfirm: '我确认吊销 DSH 托管的密钥并清除已保存的凭证',
      adminRevoke: '吊销托管密钥',
      adminRevoking: '正在吊销…',
      adminRevokeOnly: '只能吊销由本插件自动创建的密钥，不会操作手动填写的密钥。',
      adminManualTitle: '手动 API Key',
      adminManualDesc: '无法自动开通时，可在 WeKnora 的 API Key 页面创建密钥：只读检索需 retrieve；知识库管理还需 ingest 与 manage_kbs，并允许访问所需知识库。',
      adminCredentialSaved: '已保存 API Key（出于安全考虑不会回显）',
      adminCredentialMissing: '尚未保存 API Key',
      adminCredentialManaged: '当前使用 DSH 托管密钥。如需改用手动 Key，请先吊销托管密钥。',
      adminKeyLabel: 'WeKnora API Key',
      adminKeyPlaceholderSaved: '已保存；留空保持不变，输入新值可替换',
      adminKeyPlaceholder: '粘贴所需权限的 API Key',
      adminKeyPlaceholderManaged: '由自动配置托管',
      adminKeyHint: '密钥仅提交给 DSH Host，由后端使用 X-API-Key 调用配置的 WeKnora 服务。留空不会清除已保存的密钥。',
      adminClear: '保存时清除已保存的手动 API Key',
      adminBaseLabel: 'WeKnora 检索服务地址（可选）',
      adminBaseHint: '留空即使用默认服务地址（输入框里的灰色文字是默认地址提示，不是已保存的值）。填写时须为不含账号、查询参数或片段的 API 基地址；缺少 /api/v1 会自动补全。',
      adminLinkBaseLabel: '引用链接的 WeKnora 前端地址（可选）',
      adminLinkBaseHint: '灰色文字只是默认地址提示，不是已填的值，一般留空即可。留空时点击引用由本插件在后端读取并展示免登录的只读原文页；只有想进入 WeKnora 官方工作台（该站点自行管理登录态）时才填写其公开前端地址。官方工作台不会被检索 API Key 自动登录。不要填 /api/v1，不要包含账号、查询参数或片段。',
      adminLinkBasePlaceholder: '留空 = 免登录直接看原文',
      adminLinkModeReader: '当前方式：免登录直接看原文。点击引用时由插件用只读检索凭据在后台取回正文，浏览器无需登录 WeKnora，也不会打开登录页。',
      adminLinkModeOfficial: '当前方式：跳转到填写的官方前端。浏览器需已登录该站点的 WeKnora 账号；检索用的 API Key 不会让浏览器自动登录。',
      adminLinkBaseEffective: '当前引用链接前缀：{url}',
      adminDerivedApi: '当前检索 API（自动跟随内嵌前端地址）：{url}',
      adminDerivedApiPending: '请先填写有效的内嵌前端地址；检索 API 会自动推导为「地址的源站 + /api/v1」。',
      adminDerivedCitation: '引用链接：自动使用本机免登录只读原文页，内容源随上方内嵌地址切换；无需填写前端地址，也无需登录 WeKnora。',
      adminLegacyOverrides: '检测到旧版独立地址设置。它们会覆盖自动推导，建议恢复自动跟随。',
      adminLegacyReset: '恢复自动跟随',
      adminInvalidLinkBaseUrl: '引用链接地址必须是不含账号、查询参数或片段的 http:// 或 https:// 前端地址（最多 2048 个字符）。',
      adminKbLabel: '允许检索的知识库范围',
      adminKbHint: '只会向模型暴露所选知识库的检索结果。未登录时可保存手动 Key，然后在知识库页面登录以刷新列表。',
      adminKbLoading: '正在等待登录后的知识库列表；留空表示允许访问凭据可见的全部知识库。',
      adminKbNone: '当前没有可列出的知识库。留空表示允许访问该凭据可见的全部知识库。',
      adminKbCount: '已选择 {selected} 个，当前发现 {visible} 个知识库。',
      adminToolsLabel: '模型可用的知识工具',
      adminToolSearch: '检索片段',
      adminToolRead: '读取整篇文档',
      adminToolList: '列出知识库',
      adminToolAsk: '模型问答（ask）',
      adminToolsManagedHint: '只读入口：weknora_search 同时检索企业文档与 Wiki；weknora_read_document 按命中来源读取原文或 Wiki 页面；weknora_list_knowledge_bases 查看当前范围。',
      adminManagementLabel: '允许模型管理知识库（默认开启）',
      adminManagementHint: '开启后可建库、上传工作区文件。上传仅限当前范围，限定范围时无法建库。每次写入都需要 DSH 审批。',
      adminManagementManualHint: '手动 API Key 需由你在 WeKnora 中授予 retrieve、ingest 与 manage_kbs；仅含 retrieve 时管理调用会被服务端拒绝。',
      adminManagementScopeRead: '托管密钥当前权限：只读检索（retrieve）。',
      adminManagementScopeWrite: '托管密钥当前权限：知识检索、文档写入/解析（ingest）与创建知识库（manage_kbs）。为允许创建知识库，此密钥可访问当前组织全部知识库；检索、读取、列文档与上传均按当前范围过滤。',
      adminManagementSync: '当前托管密钥的权限与管理开关不一致，模型尚未获得管理工具。请到“连接与凭据”勾选确认，再点击“同步托管密钥权限”。',
      adminToolsManagementHint: '已开启知识库管理，额外工具：weknora_create_knowledge_base、weknora_upload_document。上传后文档异步解析，需用列表工具复查状态。',
      adminInvalidManagement: '知识库管理设置无效，请刷新后重试。',
      adminControlLabel: '允许模型完全控制 WeKnora（默认关闭，高风险）',
      adminControlHint: '开启后，模型可通过全权托管密钥和通用 REST 工具创建、修改或删除知识库、文档、分块等该密钥可访问的工作区资源。全权工作区密钥不等于平台超级管理员；账号认证、工作区成员与设置、系统及 API Key 管理仍不可用。只应在用户明确要求时调用，删除或覆盖操作前必须核对目标和意图。',
      adminControlManualHint: '手动 API Key 必须在 WeKnora 中设为 full_access；插件无法验证手动 Key 的实际权限，服务端会拒绝超出该 Key 权限的调用。',
      adminControlConfirm: '我确认以组织所有者身份开通或同步完全控制托管密钥：授予 full_access（当前组织全部知识库的完整 API 访问）。模型将能修改或删除共享知识库资源。',
      adminControlScope: '当前托管密钥权限：full_access，可访问当前组织全部知识库及其对 API Key 开放的读写管理接口（插件工具仍排除账号认证、工作区成员与设置、系统和 API Key 管理）。',
      adminControlSyncAuth: '当前托管密钥不是 full_access，完全控制尚未生效。请到“连接与凭据”勾选确认，再点击“同步托管密钥权限”。',
      adminControlSyncDown: '当前托管密钥拥有 full_access，但完全控制已关闭。请到“连接与凭据”勾选确认并同步为较低权限，或重新启用完全控制。',
      adminControlToolsHint: '已开启完全控制：额外提供知识库创建、工作区文件上传，以及通用 weknora_workspace_api（按相对路径调用 WeKnora REST API，支持查询、创建、修改和删除）。',
      adminInvalidControl: '完全控制设置无效，请刷新后重试。',
      adminAutoLabel: '按需检索（不自动注入）',
      adminAutoHint: '模型只在任务需要时主动检索，不会每轮自动搜索或向提示词注入目录、简报。',
      adminAutoMax: '自动检索返回上限',
      adminAutoChunk: '单条摘录字符上限',
      adminWikiTitle: '项目与会话知识范围',
      adminWikiDesc: 'WeKnora 负责共享的企业文档与 Wiki；这里只决定工具可查的范围，不保存项目经验记忆，也不自动注入知识。优先级为会话、匹配当前工作目录的最长项目路径、全局默认。',
      adminWikiEnabled: '启用内置 Wiki（统一检索始终包含 Wiki）',
      adminWikiMax: '单次读取字符上限（500–30000）',
      adminContextLabel: '自动注入当前项目的知识简报',
      adminContextHint: '绑定只决定模型主动调用检索工具时可见的知识库范围；不会自动发起检索、调用模型或向问题添加上下文。',
      adminContextEnable: '启用项目知识上下文',
      adminContextInject: '处理提问前注入精简知识简报',
      adminContextTimeout: '简报请求超时 ms',
      adminProjectTitle: '项目绑定（按当前工作目录）',
      adminProjectItem: '项目 #{n}',
      adminProjectHint: '填写本机项目的绝对路径。可为项目选择独立知识库范围；未勾选时沿用全局范围。',
      adminProjectPath: '项目绝对路径',
      adminProjectLabel: '显示名称（可选）',
      adminProjectKb: '项目知识库范围（未勾选则继承）',
      adminProjectAdd: '添加项目绑定',
      adminProjectRemove: '移除此项目',
      adminProjectEmpty: '尚未绑定项目。',
      adminSessionTitle: '会话绑定（可选，优先级最高）',
      adminSessionItem: '会话 #{n}',
      adminSessionHint: '填写 DSH 会话 ID。可单独指定知识库；未勾选时沿用项目或全局范围。',
      adminSessionId: 'DSH 会话 ID',
      adminSessionKb: '会话知识库范围（未勾选则继承）',
      adminSessionAdd: '添加会话绑定',
      adminSessionRemove: '移除此会话',
      adminSessionEmpty: '尚未绑定会话。',
      adminBindingResetKb: '清空此绑定的知识库范围',
      adminAdvanced: '高级检索参数',
      adminMaxResults: '单次检索结果数（1–20）',
      adminMaxChunk: '检索摘录单条字符上限（100–8000）',
      adminReqTimeout: '检索请求超时 ms（100–120000）',
      adminChatTimeout: '模型问答超时 ms（100–600000）',
      adminResourceUrls: '是否返回资源 URL',
      adminPrefix: '工具名前缀',
      adminAgentId: 'Agent ID（可选）',
      adminTenantId: '租户 ID（可选）',
      adminSave: '保存检索配置',
      adminSaving: '正在保存…',
      adminSaved: '已保存，插件正在重新加载。重新打开此页面可查看最新状态。',
      adminDirty: '有未保存的修改',
      adminUpstreamLabel: '内嵌知识库前端地址',
      adminUpstreamHint: '只影响 DSH 中的知识库页面地址。托管密钥与创建它的服务绑定，更换地址前需先吊销托管密钥。',
      adminInvalidNumber: '请检查数值范围与必填项。',
      adminInvalidNoTool: '至少启用一个模型工具。',
      adminInvalidManagedAsk: '托管密钥不支持模型问答，请取消该选项。',
      adminInvalidManualManaged: '托管密钥由插件管理；请先吊销后再填写手动 Key。',
      adminInvalidBaseUrl: '服务地址必须是不含账号、查询参数或片段的 http:// 或 https:// 地址。',
      adminInvalidKb: '知识库 ID 无效：不能为空、包含控制字符或超过 128 个字符。',
      adminInvalidPrefix: '工具名前缀只能包含小写字母、数字和下划线，且以字母开头，最长 32 个字符。',
      adminInvalidId: 'Agent ID 或租户 ID 不能包含控制字符或超过 128 个字符。',
      adminNeedEnable: '自动开通前请先在本页启用对话检索。',
      adminNeedDefaultEndpoint: '自动开通要求检索服务地址留空，沿用与管理端相同的默认 WeKnora 端点。',
      adminSessionExpired: 'WeKnora 登录已失效，请回到知识库重新登录。',
      adminNotOwner: '只有组织所有者可以开通托管密钥，你仍可填写手动 API Key。',
      adminManualPresent: '已存在手动保存的 API Key，插件不会自动覆盖它。可继续编辑并保存，也可以显式切换为登录自动配置。',
      adminSwitchToManaged: '使用当前登录自动配置',
      adminSwitchCancel: '继续使用手动 API Key',
      adminSwitchToManagedNote: '切换后 DSH 会改用当前登录身份创建的托管密钥，不再使用现有手动密钥；原手动密钥不会被自动吊销。检索服务地址将沿用默认值。',
      adminSwitchDirtyHint: '请先保存或撤销当前的未保存修改。',
      adminProvisionFailed: '自动开通失败，未保存托管密钥。请稍后重试或改用手动 API Key。',
      adminRevokeFailed: '吊销失败，已保存的托管凭证尚未清除。请确认登录状态后重试。',
      adminKeyMismatch: '远端密钥与托管记录不一致，未执行删除。请到 WeKnora 控制台核实。',
      adminBusy: '另一个密钥操作正在进行，请稍候。',
      adminManageDone: '托管密钥已就绪，相关检索配置已保存。',
      adminRevokeDone: '托管密钥已吊销，已保存的托管凭证已清除。',
      adminNoWorkspace: '尚未检测到组织工作区，请确认已登录组织账号。',
      adminSavedRestart: '已保存。插件正在重载，请稍后重新打开本页。',
      adminNoKbSelected: '当前未限制知识库：允许检索该凭据可见的全部知识库。',
      adminShowAdvanced: '展开高级参数',
      adminManualOpen: '使用已有 API Key 手动配置',
      adminManagedProgress: '正在向 WeKnora 申请最小权限密钥并保存到 DSH 配置…',
      adminRotateHint: '如果现有托管密钥已失效或被手动撤销，再次点击会自动轮换：创建新密钥并替换已保存的凭证。',
      configManagedLocked: '托管密钥仍处于启用状态，不能更换服务地址。请先吊销托管密钥。',
      adminInvalidApiKey: 'API Key 须为 8–4096 个可打印 ASCII 字符，且不能包含空格。',
      adminInvalidScope: '知识库范围无效，最多选择 500 个。',
      adminInvalidInteger: '请填写有效整数，并确保自动摘录上限不超过对应的总上限。',
      adminInvalidProject: '项目绑定无效：路径须为本机绝对路径、最多 100 条且不可重复；名称最多 80 字。',
      adminInvalidSession: '会话绑定无效：会话 ID 必填、不可重复、最多 100 条；名称最多 80 字。',
      adminUnknownKb: '当前未列出的知识库（保留原有范围）；取消勾选可移除',
      adminNoCredential: '未保存检索凭据，输入框不会开放知识工具。',
      adminOverviewCredential: '当前凭据',
      adminOverviewTools: '可用知识工具',
      adminOverviewScope: '默认知识范围',
      adminOverviewManaged: '托管密钥',
      adminOverviewManual: '手动 API Key',
      adminOverviewNone: '尚未配置',
      adminOverviewToolsOn: '{n} 个工具',
      adminOverviewNoTools: '未开放',
      adminOverviewAllKb: '全部可见知识库',
      adminOverviewKbCount: '已选 {n} 个知识库',
      adminOverviewBindings: '{n} 个局部绑定',
      adminTestConnection: '重新检测',
      adminTesting: '检测中…',
      adminTestDirtyHint: '有未保存的修改，请先保存或撤销后再检测。',
      adminTabsLabel: 'WeKnora 设置分区',
      adminTabConnection: '连接与凭据',
      adminTabCapabilities: '检索与能力',
      adminTabScope: '知识范围',
      adminTabAdvanced: '高级设置',
      adminSectionConnectionDesc: '选择 DSH 如何连接 WeKnora。推荐由组织所有者自动开通；也可使用已有的 API Key。',
      adminSectionCapabilitiesDesc: '按最小权限开放能力。模型只在任务需要时调用工具；关闭总开关后不再向模型提供知识工具。',
      adminSectionScopeDesc: '用知识库、项目路径或会话限制工具可以查询的范围。这里只做范围控制，不会自动检索或注入 Wiki 目录。',
      adminSectionAdvancedDesc: '通常保持默认即可。只有自定义部署、代理入口，或需要调整工具名和超时时间时才修改。',
      adminFixedToolsLabel: '只读工具（随总开关启用）',
      adminToolSearchDesc: '一次检索企业文档与 Wiki',
      adminToolReadDesc: '按命中来源读取原文或 Wiki 页面',
      adminToolListDesc: '列出当前允许范围的知识库',
      adminHighRiskSummary: '完全控制（高风险）',
      adminHighRiskOff: '未启用',
      adminHighRiskOn: '已启用',
      adminHighRiskHint: '仅在需要模型直接修改或删除共享资源时开启。',
      adminManualShow: '使用已有的 API Key',
      adminManualHide: '收起手动配置',
      adminRevokeSummary: '吊销当前托管密钥',
      adminManagedDetails: '权限与范围说明',
      adminSavedState: '没有未保存的修改',
      adminDirtyTitle: '有未保存的修改',
      adminDirtyHint: '保存后会自动应用；高风险能力的凭据变更可能需要重新授权。',
      adminDiscard: '撤销更改',
      adminKbFilter: '筛选知识库',
      adminKbFilterPlaceholder: '按名称、类型或说明筛选…',
      adminKbSelectVisible: '选择筛选结果',
      adminKbAllowAll: '允许全部可见',
      adminKbAllCount: '当前允许全部可见知识库（共发现 {visible} 个）。',
      adminKbMinimum: '至少保留一个指定知识库。若要允许全部可见知识库，请点击“允许全部可见”。',
      adminKbNoMatch: '没有匹配的知识库。',
      adminKbHidden: '另有 {n} 个已保存的条目不在当前列表中。',
      adminScopeEffective: '生效优先级：会话绑定 → 匹配的当前项目路径 → 全局默认。',
      adminScopeBadgeAll: '全部',
      adminBindingInherit: '继承外层范围',
      adminBindingOverride: '已选 {n} 个知识库',
      adminBindingKbLabel: '覆盖外层范围（不选则继承）',
      adminBaseEffective: '当前已生效：{url}',
      adminUpstreamEffective: '当前已生效：{url}',
      adminAdvancedServiceTitle: 'WeKnora 检索服务',
      adminAdvancedLimitsTitle: '检索与读取限制',
      adminAdvancedToolTitle: '工具标识与租户',
      adminAdvancedFrontendTitle: '嵌入工作台',
    }

    const EN = {
      turnTitle: "Next turn",
      turn_auto: "Auto",
      turn_required: "Look up",
      turn_off: "Off",
      turnHelp_auto: "The agent searches when needed. Optionally narrow the next turn.",
      turnHelp_required: "Before answering your next message, look up these keywords or read the selected document. Only the query or document ID is sent. Results enter this chat.",
      turnHelp_off: "Block all tools from this plugin for the next turn. Prior chat content remains available.",
      turnQuery: "Enter keywords, e.g. rollout exceptions",
      turnFilter: "Filter by title (optional)",
      turnInherit: "Use current scope",
      turnSingle: "Select one knowledge base to pick a document.",
      turnBrowse: "Find documents",
      turnSelect: "Choose a document",
      turnNoDocs: "No processed documents found",
      turnEmpty: "No available knowledge bases",
      turnSave: "Apply to next turn",
      turnCancel: "Cancel",
      turnError: "Sync failed. Reopen to check.",
      turnResult_found: "Sources found",
      turnResult_empty: "No matches",
      turnResult_partial: "Partial results",
      turnResult_failed: "Lookup failed",
      turnResult_searching: "Looking up…",
      turnResult_off: "Disabled for one turn",
      turnResult_scoped: "Temporary scope used",
      turnSource_global: "Global default",
      turnSource_project: "Project binding",
      turnSource_session: "Session binding",
      adminToolDocumentsDesc: "Find documents and check parsing status in scope",
      adminGrantUnknown: "Remote write grants unverified",
      adminGrantControl: "Full control enabled",
      adminGrantWrite: "Creation and upload enabled",
      adminGrantRead: "Read-only tools",
      adminCeiling: "Admin limit of {n} bases",
      adminApproval: "DSH approval is required per write or deletion. Scoped sessions cannot use the workspace API or create bases.",
      sidebar: 'Knowledge',
      panelTitle: 'WeKnora knowledge',
      subtitle: 'Full native interface',
      refresh: 'Reload',
      refreshTitle: 'Reload WeKnora',
      openExternal: 'New window',
      openTitle: 'Open WeKnora in a new browser window',
      iframeTitle: 'WeKnora knowledge base',
      loading: 'Loading WeKnora…',
      connecting: 'Connecting to the WeKnora gateway',
      slow: 'Still connecting to WeKnora. Please wait…',
      retry: 'Retry',
      configErrorTitle: 'WeKnora knowledge base could not be opened',
      configErrorHint: 'Check that this DeepSeek Harness page is still signed in, then retry.',
      gatewayError: 'The local WeKnora gateway could not start',
      gatewayHint: 'Another program may be using the proxy port, or the configured address is invalid. Check the plugin configuration and enable the plugin again.',
      unreachableTitle: 'WeKnora is not responding',
      unreachableHint: 'The gateway inside DSH is ready, but it cannot reach the configured WeKnora frontend. Check that the service is running and reachable (the default is http://127.0.0.1:80), then retry.',
      upstreamLabel: 'Upstream address: ',
      noProxy: 'No usable gateway address was returned',
      retrievalReady: 'Chat retrieval connected',
      retrievalLoading: 'Checking retrieval…',
      retrievalDisabled: 'Chat retrieval off',
      retrievalNotConfigured: 'Retrieval needs setup',
      retrievalMisconfigured: 'Retrieval misconfigured',
      retrievalUnauthorized: 'Retrieval credential rejected',
      retrievalUnreachable: 'Retrieval service offline',
      retrievalError: 'Retrieval error',
      retrievalUnknown: 'Retrieval status unknown',
      retrievalTipReady: 'WeKnora read-only tools are ready. The agent checks the live workspace first and consults internal documentation on demand.',
      retrievalTipLoading: 'Checking whether the knowledge base retrieval tools are available.',
      retrievalTipDisabled: 'Browsing works normally. Enable retrieval in the plugin configuration to use the knowledge base in chat.',
      retrievalTipNotConfigured: 'Conversational retrieval is enabled, but no API credential has been configured.',
      retrievalTipMisconfigured: 'The retrieval configuration did not pass validation. Check the plugin settings.',
      retrievalTipUnauthorized: 'WeKnora rejected the current API credential. Check the key and its permissions.',
      retrievalTipUnreachable: 'The WeKnora retrieval service cannot be reached. Check its address and status.',
      retrievalTipError: 'The WeKnora retrieval API returned an error. Retry later or inspect the plugin logs.',
      configTitle: 'WeKnora frontend address',
      configDesc: 'Set the WeKnora address loaded in the embedded DSH panel. Use an address reachable from the device running DeepSeek Harness. Saving reloads the plugin automatically.',
      configLabel: 'Frontend address',
      configPlaceholder: 'e.g. https://weknora.example.com or http://127.0.0.1:80',
      configHint: 'Use http:// or https://, optionally with a deployment base path. This only changes the embedded frontend, not the configured chat retrieval tools.',
      configLoading: 'Loading the current configuration…',
      configLoadFailed: 'Could not load the current configuration',
      configRetry: 'Retry',
      configSave: 'Save',
      configSaving: 'Saving…',
      configSaved: 'Saved. The plugin is reloading. The new address will be used by the Knowledge panel; reopen it if it has not refreshed.',
      configDirty: 'Unsaved changes',
      configUnchanged: 'The configuration is already up to date',
      configUnavailable: 'This runtime cannot change the setting from the UI. Check that the plugin is enabled, or edit the plugin configuration and restart.',
      configInvalidUrl: 'Enter a complete http:// or https:// address.',
      configInvalidCredentials: 'The address must not include a username or password. Use a private network address instead.',
      configInvalidQuery: 'The frontend address must not contain a ? query string or # fragment.',
      configSaveFailed: 'The save failed; the previous address is still in use. Retry or inspect the plugin logs.',
      configReloadHint: 'Saving reloads the plugin. An already open embedded WeKnora page may disconnect briefly.',
      adminTag: 'WeKnora knowledge settings',
      adminStatusTitle: 'On-demand enterprise knowledge',
      adminStatusDesc: 'Search documents and Wiki on demand. Above the composer you can require a lookup or turn off knowledge tools for one turn.',
      adminAgentTitle: 'Knowledge for coding and research agents',
      adminAgentDesc: 'Consult internal policies directly and compare them with live code for engineering tasks. When a task needs organizational knowledge, the model searches WeKnora on its own. One search covers document RAG and compiled Wiki; the follow-up read follows the hit type and reports source, version and update time. WeKnora is the shared enterprise source; the working process and project experience stay with DSH.',
      adminEnabled: 'Enable enterprise knowledge tools',
      adminEnabledHint: 'When off, the Knowledge page remains available but the model receives no WeKnora tools.',
      adminSessionChecking: 'Checking your WeKnora login through the DSH Host…',
      adminSignedOut: 'No login detected from the knowledge page',
      adminSignedOutHint: 'Open Knowledge on the left and complete workspace sign-in in WeKnora first. The verification token stays in DSH backend memory only; it is never written to config, logs, or returned to the browser. Recheck after signing in.',
      adminRecheck: 'Check again',
      adminMember: 'Member: ',
      adminWorkspace: 'Workspace: ',
      adminRolePrefix: 'Role: ',
      adminOwner: 'Workspace owner',
      adminNeedOwner: 'Only a workspace owner can provision a managed key automatically. You can still configure an existing API key manually.',
      adminLoginExpired: 'Your login has expired. Return to Knowledge and sign in again.',
      adminManagedTitle: 'Automatic setup (recommended)',
      adminManagedDesc: 'DSH uses the workspace-owner identity you signed in with on the Knowledge page to create a dedicated API key in the embedded WeKnora service. The key is written only into the DSH Host configuration and is never sent back to the browser.',
      adminManagedScope: 'The managed key follows the “Allow the model to manage knowledge bases” switch under Retrieval & capabilities: off grants retrieval only (retrieve); on adds document ingest (ingest) and knowledge-base creation (manage_kbs) and allows access to all knowledge bases in this workspace. It grants no full-admin or model-question permissions.',
      adminManagedName: 'Key name: ',
      adminManagedKbHint: 'With knowledge management off, no selected knowledge bases lets the key search every knowledge base visible to the workspace. With management on the key can reach all knowledge bases. Search, reading, listing and uploads respect the current knowledge scope.',
      adminConfirm: 'I confirm provisioning a read-only managed key as the workspace owner',
      adminConfirmManagement: 'I confirm provisioning or syncing the knowledge-management managed key as the workspace owner: adding document ingest and knowledge-base creation (ingest and manage_kbs), with access to every knowledge base in this workspace',
      adminAuthorize: 'Provision managed key',
      adminReauthorize: 'Sync managed key permissions',
      adminAuthorizing: 'Configuring…',
      adminManagedActive: 'DSH manages this API key',
      adminManagedKeyName: 'Managed key',
      adminManagedWorkspace: 'Workspace',
      adminRevokeConfirm: 'I confirm revoking the DSH-managed key and clearing the saved credential',
      adminRevoke: 'Revoke managed key',
      adminRevoking: 'Revoking…',
      adminRevokeOnly: 'Only keys created automatically by this plugin can be revoked here. Manually entered keys are never touched.',
      adminManualTitle: 'Manual API key',
      adminManualDesc: 'If automatic setup is unavailable, create a key on WeKnora’s API keys page: retrieval needs retrieve; knowledge management additionally needs ingest and manage_kbs, with access to the needed knowledge bases.',
      adminCredentialSaved: 'An API key is saved (never displayed again)',
      adminCredentialMissing: 'No API key saved yet',
      adminCredentialManaged: 'A DSH-managed key is active. Revoke it first to switch to a manual key.',
      adminKeyLabel: 'WeKnora API key',
      adminKeyPlaceholderSaved: 'Saved; leave blank to keep it, or enter a replacement',
      adminKeyPlaceholder: 'Paste an API key with the required permissions',
      adminKeyPlaceholderManaged: 'Managed automatically',
      adminKeyHint: 'The key is sent only to the DSH Host, which calls the configured WeKnora service with X-API-Key. Leaving it blank keeps the saved key.',
      adminClear: 'Clear the saved manual API key when saving',
      adminBaseLabel: 'WeKnora retrieval service URL (optional)',
      adminBaseHint: 'Leave blank to use the default service (the grey text inside the box is only the default-address hint, not a saved value). A custom address must be an API base without user info, query, or fragment; /api/v1 is appended when missing.',
      adminLinkBaseLabel: 'WeKnora front-end URL for citation links (optional)',
      adminLinkBaseHint: 'The grey text is only a default-address hint, not a saved value; leaving this blank is normal. Leave blank and the plugin reads the source on the host and shows a login-free, read-only page. Only enter a public front-end URL to open the official WeKnora workspace instead (with that site managing its own sign-in). An API credential does not sign the official workspace in automatically. Do not append /api/v1 or include user info, query parameters, or a fragment.',
      adminLinkBasePlaceholder: 'Blank = login-free source page',
      adminLinkModeReader: 'Current mode: login-free source page. Clicking a citation makes the plugin fetch the text on the host with its read-only retrieval key; your browser never needs a WeKnora sign-in.',
      adminLinkModeOfficial: 'Current mode: open the official front-end URL entered above. Your browser must already be signed in to that WeKnora site; the retrieval API key does not sign your browser in.',
      adminLinkBaseEffective: 'Current citation link prefix: {url}',
      adminDerivedApi: 'Current retrieval API (automatically follows the embedded front-end URL): {url}',
      adminDerivedApiPending: 'Enter a valid embedded front-end URL first; the retrieval API will be derived automatically as "the URL origin + /api/v1".',
      adminDerivedCitation: 'Citation links automatically use the local login-free, read-only source page, and the content source follows the embedded URL above. No front-end address or WeKnora sign-in is needed.',
      adminLegacyOverrides: 'Legacy standalone address settings were detected. They override automatic derivation; restore automatic following.',
      adminLegacyReset: 'Restore automatic following',
      adminInvalidLinkBaseUrl: 'The citation link URL must be an http:// or https:// front-end address without user info, query, or fragment (at most 2048 characters).',
      adminKbLabel: 'Knowledge bases this configuration may search',
      adminKbHint: 'The model can only see results from the selected knowledge bases. Sign in on the Knowledge page to refresh this list; a manual key can be saved before signing in.',
      adminKbLoading: 'Waiting for the signed-in knowledge base list. Leaving this empty allows all knowledge bases visible to the credential.',
      adminKbNone: 'No knowledge bases are currently listed. Leaving this empty allows all knowledge bases visible to the credential.',
      adminKbCount: 'Selected {selected}; {visible} currently discovered.',
      adminToolsLabel: 'Knowledge tools available to the model',
      adminToolSearch: 'Search passages',
      adminToolRead: 'Read a whole document',
      adminToolList: 'List knowledge bases',
      adminToolAsk: 'Model Q&A (ask)',
      adminToolsManagedHint: 'Read-only entry points: weknora_search queries enterprise documents and Wiki together; weknora_read_document reads the original document or Wiki page according to the hit; weknora_list_knowledge_bases shows the current scope.',
      adminManagementLabel: 'Allow the model to manage knowledge bases (on by default)',
      adminManagementHint: 'Adds creation and upload with one-time approval. Scoped sessions can only upload to their selected bases and cannot create new bases.',
      adminManagementManualHint: 'For a manual API key, grant retrieve, ingest, and manage_kbs in WeKnora. With retrieve only, management calls are rejected by the server.',
      adminManagementScopeRead: 'Managed key permissions: read-only retrieval (retrieve).',
      adminManagementScopeWrite: 'Managed key permissions: retrieval, document ingest (ingest), and knowledge-base creation (manage_kbs). Creating knowledge bases requires access to all knowledge bases in this workspace; search, reading, listing and uploads respect the scope.',
      adminManagementSync: 'The managed key’s permissions do not match the management switch, so management tools are not available to the model yet. Confirm under Connection & credentials, then click “Sync managed key permissions”.',
      adminToolsManagementHint: 'Knowledge-base management is enabled. Extra tools: weknora_create_knowledge_base, weknora_upload_document. Uploaded documents parse asynchronously; use the list tool to check status.',
      adminInvalidManagement: 'The knowledge-base management setting is invalid. Refresh and try again.',
      adminControlLabel: 'Allow the model full control of WeKnora (default off; high risk)',
      adminControlHint: 'When enabled, the model can create, modify, or delete knowledge bases, documents, chunks, and other workspace resources through a full-access managed key and a generic REST tool. A full-access workspace key is not a platform super-admin: account authentication, workspace member/settings, system, and API-key management remain unavailable. Use only at the user’s explicit request, and verify targets and intent before deletion or overwrite.',
      adminControlManualHint: 'A manual API key must have full_access in WeKnora. The plugin cannot verify a manual key’s actual permissions; the server rejects calls beyond the key’s grant.',
      adminControlConfirm: 'I confirm provisioning or syncing the full-control managed key as the workspace owner: granting full_access (complete API access to all knowledge bases in this workspace). The model will be able to modify or delete shared knowledge resources.',
      adminControlScope: 'Managed key grant: full_access, covering every knowledge base in this workspace and read/write management endpoints open to API keys (plugin tools still exclude account authentication, workspace member/settings, system, and API-key management).',
      adminControlSyncAuth: 'The managed key is not full_access, so full control is not active. Confirm under Connection & credentials, then click “Sync managed key permissions”.',
      adminControlSyncDown: 'The managed key has full_access, but full control is turned off. Confirm under Connection & credentials and sync to a lower grant, or re-enable full control.',
      adminControlToolsHint: 'Full control is enabled: extra tools include knowledge-base creation, workspace file upload, and generic weknora_workspace_api (relative-path WeKnora REST calls for queries, creates, updates, and deletes).',
      adminInvalidControl: 'The full-control setting is invalid. Refresh and try again.',
      adminAutoLabel: 'On-demand retrieval (no automatic injection)',
      adminAutoHint: 'The model retrieves only when a task needs it. No automatic search, Wiki index or brief is injected on every turn.',
      adminAutoMax: 'Automatic search result limit',
      adminAutoChunk: 'Characters per excerpt',
      adminWikiTitle: 'Project and session knowledge scope',
      adminWikiDesc: 'WeKnora owns shared enterprise documents and Wiki. These settings only bound what the tools may query; they store no project-experience memory and inject no knowledge. Precedence is session, longest matching project path for the current working directory, then global default.',
      adminWikiEnabled: 'Enable built-in Wiki (always included in unified search)',
      adminWikiMax: 'Characters per document or Wiki read (500–30000)',
      adminContextLabel: 'Add a compact brief for the current project',
      adminContextHint: 'Bindings only determine which knowledge bases a model-initiated tool call can see. Nothing searches automatically, calls a model, or appends context to your question.',
      adminContextEnable: 'Enable project knowledge context',
      adminContextInject: 'Inject the compact brief before processing a question',
      adminContextTimeout: 'Brief request timeout, ms',
      adminProjectTitle: 'Project bindings (by current working directory)',
      adminProjectItem: 'Project #{n}',
      adminProjectHint: 'Enter an absolute workspace path on this machine. Choose project-specific knowledge bases, or leave all unchecked to inherit the global scope.',
      adminProjectPath: 'Absolute project path',
      adminProjectLabel: 'Display name (optional)',
      adminProjectKb: 'Project knowledge bases (unchecked inherits)',
      adminProjectAdd: 'Add project binding',
      adminProjectRemove: 'Remove this project',
      adminProjectEmpty: 'No project bindings yet.',
      adminSessionTitle: 'Session bindings (optional, highest priority)',
      adminSessionItem: 'Session #{n}',
      adminSessionHint: 'Enter a DSH session id. Choose its knowledge bases, or leave all unchecked to inherit the project or global scope.',
      adminSessionId: 'DSH session id',
      adminSessionKb: 'Session knowledge bases (unchecked inherits)',
      adminSessionAdd: 'Add session binding',
      adminSessionRemove: 'Remove this session',
      adminSessionEmpty: 'No session bindings yet.',
      adminBindingResetKb: 'Clear this binding’s knowledge-base scope',
      adminAdvanced: 'Advanced retrieval parameters',
      adminMaxResults: 'Search results per call (1–20)',
      adminMaxChunk: 'Characters per retrieved excerpt (100–8000)',
      adminReqTimeout: 'Retrieval request timeout, ms (100–120000)',
      adminChatTimeout: 'Model Q&A timeout, ms (100–600000)',
      adminResourceUrls: 'Return resource URLs',
      adminPrefix: 'Tool-name prefix',
      adminAgentId: 'Agent ID (optional)',
      adminTenantId: 'Tenant ID (optional)',
      adminSave: 'Save retrieval settings',
      adminSaving: 'Saving…',
      adminSaved: 'Saved. The plugin is reloading; reopen this page to see the latest state.',
      adminDirty: 'Unsaved changes',
      adminUpstreamLabel: 'Embedded knowledge frontend URL',
      adminUpstreamHint: 'Only changes the knowledge page loaded inside DSH. A managed key is bound to the service that created it; revoke it before switching services.',
      adminInvalidNumber: 'Check the numeric ranges and required fields.',
      adminInvalidNoTool: 'Enable at least one model tool.',
      adminInvalidManagedAsk: 'Managed keys do not support model Q&A. Clear that option.',
      adminInvalidManualManaged: 'The managed key is plugin-controlled. Revoke it before entering a manual key.',
      adminInvalidBaseUrl: 'The service URL must use http:// or https:// and have no user info, query, or fragment.',
      adminInvalidKb: 'Knowledge base IDs must be non-empty, have no control characters, and be at most 128 characters.',
      adminInvalidPrefix: 'The tool-name prefix must start with a lowercase letter and contain only lowercase letters, digits, or underscores (max 32).',
      adminInvalidId: 'Agent ID and tenant ID must contain no control characters and be at most 128 characters.',
      adminNeedEnable: 'Enable conversational retrieval on this page before provisioning.',
      adminNeedDefaultEndpoint: 'Automatic provisioning requires a blank retrieval service URL so it uses the same default WeKnora endpoint as the admin API.',
      adminSessionExpired: 'Your WeKnora login has expired. Return to Knowledge and sign in again.',
      adminNotOwner: 'Only a workspace owner can provision a managed key. You can still enter a manual API key.',
      adminManualPresent: 'A manually saved API key already exists and will not be overwritten automatically. Keep editing it and save, or explicitly switch to login-based automatic setup.',
      adminSwitchToManaged: 'Use login-based automatic setup',
      adminSwitchCancel: 'Keep using the manual API key',
      adminSwitchToManagedNote: 'Switching makes DSH use a managed key created from your current login identity instead of the manual key. The old manual key is not revoked automatically. The retrieval service URL returns to its default.',
      adminSwitchDirtyHint: 'Save or discard your current unsaved changes first.',
      adminProvisionFailed: 'Automatic provisioning failed; no managed key was saved. Retry or use a manual API key.',
      adminRevokeFailed: 'Revocation failed and the saved managed credential has not been cleared. Confirm your login and retry.',
      adminKeyMismatch: 'The remote key does not match the managed record, so nothing was deleted. Verify it in the WeKnora console.',
      adminBusy: 'Another key operation is in progress. Please wait.',
      adminManageDone: 'The managed key is ready and the retrieval settings were saved.',
      adminRevokeDone: 'The managed key was revoked and the saved credential was cleared.',
      adminNoWorkspace: 'No workspace was detected. Confirm that you signed in with a workspace account.',
      adminSavedRestart: 'Saved. The plugin is reloading; reopen this page shortly.',
      adminNoKbSelected: 'All knowledge bases visible to the credential are allowed when no scope is selected.',
      adminShowAdvanced: 'Show advanced parameters',
      adminManualOpen: 'Use an existing API key manually',
      adminManagedProgress: 'Requesting a least-privilege key from WeKnora and saving it locally…',
      adminRotateHint: 'If the managed key was revoked manually or is invalid, click again to rotate: a new key is created and the saved credential replaced.',
      configManagedLocked: 'The managed key is still configured, so the service URL cannot be changed. Revoke the managed key first.',
      adminInvalidApiKey: 'The API key must be 8–4096 printable ASCII characters with no spaces.',
      adminInvalidScope: 'The knowledge base scope is invalid or exceeds 500 entries.',
      adminInvalidInteger: 'Enter valid integers and keep automatic excerpt limits within their corresponding total limits.',
      adminInvalidProject: 'Invalid project binding: use absolute paths, at most 100 unique entries, and labels of at most 80 characters.',
      adminInvalidSession: 'Invalid session binding: a unique non-empty session id is required, at most 100 entries, and labels of at most 80 characters.',
      adminUnknownKb: 'Knowledge base not currently listed (kept from saved scope); uncheck to remove',
      adminNoCredential: 'No retrieval credential is saved; knowledge tools are not exposed.',
      adminOverviewCredential: 'Credential',
      adminOverviewTools: 'Knowledge tools',
      adminOverviewScope: 'Default knowledge scope',
      adminOverviewManaged: 'Managed key',
      adminOverviewManual: 'Manual API key',
      adminOverviewNone: 'Not configured',
      adminOverviewToolsOn: '{n} tools',
      adminOverviewNoTools: 'Not exposed',
      adminOverviewAllKb: 'All visible knowledge bases',
      adminOverviewKbCount: '{n} knowledge bases selected',
      adminOverviewBindings: '{n} scoped bindings',
      adminTestConnection: 'Check again',
      adminTesting: 'Checking…',
      adminTestDirtyHint: 'Save or discard unsaved changes before checking the saved configuration.',
      adminTabsLabel: 'WeKnora setting sections',
      adminTabConnection: 'Connection & credentials',
      adminTabCapabilities: 'Retrieval & capabilities',
      adminTabScope: 'Knowledge scope',
      adminTabAdvanced: 'Advanced',
      adminSectionConnectionDesc: 'Choose how DSH reaches WeKnora. Automatic setup by an organization owner is recommended; an existing API key also works.',
      adminSectionCapabilitiesDesc: 'Expose capabilities with least privilege. The model invokes tools only when a task needs them; turning the master switch off removes the knowledge tools.',
      adminSectionScopeDesc: 'Bound what tools may query by knowledge base, project path, or session. This only sets scope: nothing searches automatically or injects a Wiki directory.',
      adminSectionAdvancedDesc: 'Defaults work for most deployments. Change these only for custom hosting or proxies, or to tune tool names and timeouts.',
      adminFixedToolsLabel: 'Read-only tools (follow the master switch)',
      adminToolSearchDesc: 'Search enterprise documents and Wiki together',
      adminToolReadDesc: 'Read the original document or Wiki page matched by a hit',
      adminToolListDesc: 'List knowledge bases in the current allowed scope',
      adminHighRiskSummary: 'Full control (high risk)',
      adminHighRiskOff: 'Off',
      adminHighRiskOn: 'On',
      adminHighRiskHint: 'Enable only when the model should directly modify or delete shared resources.',
      adminManualShow: 'Use an existing API key',
      adminManualHide: 'Hide manual setup',
      adminRevokeSummary: 'Revoke the current managed key',
      adminManagedDetails: 'Permissions and scope details',
      adminSavedState: 'No unsaved changes',
      adminDirtyTitle: 'Unsaved changes',
      adminDirtyHint: 'Changes apply when saved; credential changes for high-risk capabilities may require authorization again.',
      adminDiscard: 'Discard changes',
      adminKbFilter: 'Filter knowledge bases',
      adminKbFilterPlaceholder: 'Filter by name, type, or description…',
      adminKbSelectVisible: 'Select filtered results',
      adminKbAllowAll: 'Allow all visible',
      adminKbAllCount: 'All visible knowledge bases are allowed ({visible} found).',
      adminKbMinimum: 'Keep at least one specific knowledge base, or choose “Allow all visible”.',
      adminKbNoMatch: 'No knowledge bases match this filter.',
      adminKbHidden: '{n} saved entries are not in the current list.',
      adminScopeEffective: 'Precedence: session binding → matching current project path → global default.',
      adminScopeBadgeAll: 'All',
      adminBindingInherit: 'Inherit outer scope',
      adminBindingOverride: '{n} knowledge bases selected',
      adminBindingKbLabel: 'Override outer scope (leave all unchecked to inherit)',
      adminBaseEffective: 'Effective now: {url}',
      adminUpstreamEffective: 'Effective now: {url}',
      adminAdvancedServiceTitle: 'WeKnora retrieval service',
      adminAdvancedLimitsTitle: 'Retrieval and read limits',
      adminAdvancedToolTitle: 'Tool identifier and tenant',
      adminAdvancedFrontendTitle: 'Embedded workspace',
    }

    const defaultTranslate = (key) => ZH[key] || key
    let translate = defaultTranslate
    let subscribeLocale = () => () => {}

    function t(key) {
      try {
        const value = translate(key)
        if (typeof value === 'string' && value !== '' && value !== key) return value
      } catch {
        // Fall through to the built-in Chinese text.
      }
      return ZH[key] || key
    }

    function BookGlyph({ size = 18, active = false }) {
      const color = active ? 'var(--dsw-alias-brand-primary)' : 'currentColor'
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: 'false',
        style: { display: 'block', color, flex: 'none' },
      },
      h('path', {
        d: 'M12 7.4C10.1 6 7.5 5.3 4.6 5.7v12.4c2.9-.4 5.5.3 7.4 1.7 1.9-1.4 4.5-2.1 7.4-1.7V5.7C16.5 5.3 13.9 6 12 7.4Z',
        stroke: 'currentColor', strokeWidth: 1.65, strokeLinejoin: 'round',
        fill: active ? 'var(--dsw-alias-bg-layer-2)' : 'none',
      }),
      h('path', {
        d: 'M12 7.6v11.7M15.5 9.4c.9-.1 1.7-.1 2.7 0M15.5 12.4c.9-.1 1.7-.1 2.7 0',
        stroke: 'currentColor', strokeWidth: 1.55, strokeLinecap: 'round',
      }),
      h('circle', { cx: 8.3, cy: 10.1, r: 0.75, fill: 'currentColor' }))
    }

    function RefreshGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false', style: { display: 'block', flex: 'none' },
      },
      h('path', {
        d: 'M13.2 6.2A5.4 5.4 0 1 0 13.4 9M13.2 2.9v3.5H9.7',
        stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function ExternalGlyph({ size = 14 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
        'aria-hidden': true, focusable: 'false', style: { display: 'block', flex: 'none' },
      },
      h('path', {
        d: 'M9.2 2.8h4v4M13 3 6.8 9.2M12.2 9.2v2.9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4.8a1 1 0 0 1 1-1h2.9',
        stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round',
      }))
    }

    function AlertGlyph({ size = 20 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 20 20', fill: 'none',
        'aria-hidden': true, focusable: 'false', style: { display: 'block' },
      },
      h('path', {
        d: 'M10 2.8 18 16.3H2L10 2.8Z', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round',
      }),
      h('path', { d: 'M10 7.3v4.3', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }),
      h('circle', { cx: 10, cy: 14.1, r: 0.9, fill: 'currentColor' }))
    }

    function SidebarIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 18
      return h(BookGlyph, { size, active: Boolean(props?.active) })
    }

    function buildProxyUrl(config) {
      const port = Number(config?.proxyPort)
      if (!Number.isInteger(port) || port <= 0 || port > 65535) return ''
      let host = String(config?.proxyHost || '')
      // Desktop serves DSH from a virtual host (for example "app"), so a
      // loopback gateway must keep its own address. Only wildcard bindings
      // need the host name the user opened DSH with.
      if (!host || host === '0.0.0.0' || host === '::') {
        host = window.location.hostname || '127.0.0.1'
      }
      if (host.includes(':') && !host.startsWith('[')) host = `[${host}]`
      return `http://${host}:${port}/`
    }

    /**
     * Validate the address in the plugin settings form before sending it to
     * the Host. Returns a translated-message key instead of echoing arbitrary
     * input back into the UI.
     */
    function validateFrontendAddress(value) {
      const address = typeof value === 'string' ? value.trim() : ''
      if (address === '') return { ok: false, key: 'configInvalidUrl' }
      let parsed
      try {
        parsed = new URL(address)
      } catch {
        return { ok: false, key: 'configInvalidUrl' }
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, key: 'configInvalidUrl' }
      }
      if (parsed.username || parsed.password) {
        return { ok: false, key: 'configInvalidCredentials' }
      }
      if (parsed.search || parsed.hash) {
        return { ok: false, key: 'configInvalidQuery' }
      }
      return { ok: true, value: address }
    }

    /**
     * Preview the retrieval API derived from the single embedded front-end
     * address. The Host applies the same rule (origin + /api/v1); keeping the
     * preview in the browser makes the address visibly follow the input before
     * a save round-trip. A deployment subpath stays part of the embedded URL,
     * while the API stays at the origin root as WeKnora's front-end proxy does.
     */
    function deriveAutoBaseUrl(upstream) {
      const validated = validateFrontendAddress(upstream)
      if (!validated.ok) return ''
      try {
        return `${new URL(validated.value).origin}/api/v1`
      } catch {
        return ''
      }
    }

    const CONFIG_SAVE_ERROR_KEYS = Object.freeze({
      invalid_upstream: 'configInvalidUrl',
      credentials_forbidden: 'configInvalidCredentials',
      query_forbidden: 'configInvalidQuery',
      config_unavailable: 'configUnavailable',
      save_failed: 'configSaveFailed',
      invalid_request: 'configSaveFailed',
      invalid_settings: 'adminInvalidNumber',
      invalid_management: 'adminInvalidManagement',
      invalid_control: 'adminInvalidControl',
      invalid_api_key: 'adminInvalidApiKey',
      invalid_enabled: 'adminInvalidNumber',
      invalid_tools: 'adminInvalidNoTool',
      no_tools: 'adminInvalidNoTool',
      managed_readonly_tools: 'adminInvalidManagedAsk',
      managed_credential_locked: 'adminInvalidManualManaged',
      managed_revoke_required: 'adminInvalidManualManaged',
      invalid_base_url: 'adminInvalidBaseUrl',
      base_url_credentials_forbidden: 'adminInvalidBaseUrl',
      invalid_link_base_url: 'adminInvalidLinkBaseUrl',
      link_base_url_credentials_forbidden: 'adminInvalidLinkBaseUrl',
      invalid_scope: 'adminInvalidScope',
      invalid_max_results: 'adminInvalidInteger',
      invalid_max_chunk_chars: 'adminInvalidInteger',
      invalid_timeout: 'adminInvalidInteger',
      invalid_resource_urls: 'adminInvalidInteger',
      invalid_tool_prefix: 'adminInvalidPrefix',
      invalid_agent_id: 'adminInvalidId',
      invalid_tenant_id: 'adminInvalidId',
      invalid_auto: 'adminInvalidNumber',
      invalid_wiki: 'adminInvalidInteger',
      invalid_context: 'adminInvalidInteger',
      invalid_context_projects: 'adminInvalidProject',
      invalid_context_sessions: 'adminInvalidSession',
      enable_required: 'adminNeedEnable',
      managed_requires_default_endpoint: 'adminNeedDefaultEndpoint',
      session_expired: 'adminSessionExpired',
      not_authenticated: 'adminSignedOut',
      not_owner: 'adminNeedOwner',
      no_workspace: 'adminNoWorkspace',
      manual_credential_present: 'adminManualPresent',
      managed_upstream_locked: 'configManagedLocked',
      provision_busy: 'adminBusy',
      not_managed: 'adminRevokeFailed',
      key_mismatch: 'adminKeyMismatch',
      not_found: 'adminRevokeFailed',
      unreachable: 'adminProvisionFailed',
      unreachable_timeout: 'adminProvisionFailed',
      invalid_response: 'adminProvisionFailed',
      api_error: 'adminProvisionFailed',
      provision_failed: 'adminProvisionFailed',
      revoke_failed: 'adminRevokeFailed',
    })

    const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
    const boundedInt = (value, fallback, min, max) =>
      Number.isInteger(value) && value >= min && value <= max ? value : fallback
    const safeString = (value, max = 256) => typeof value === 'string' ? value.slice(0, max) : ''

    /**
     * Browser-side whitelist of what the settings panel may observe. The host
     * already strips credentials; this second boundary guarantees that a
     * future host field named apiKey/token still cannot reach DOM state.
     */
    function normalizeAdminSnapshot(data, responseOk = true) {
      if (!responseOk || !record(data) || data.ok !== true) return null
      const raw = record(data.settings) ? data.settings : {}
      const rawScope = record(raw.scope) ? raw.scope : {}
      const rawManaged = record(raw.managed) ? raw.managed : null
      const rawManagement = record(raw.management) ? raw.management : {}
      const rawControl = record(raw.control) ? raw.control : {}
      const maxResults = boundedInt(raw.maxResults, 8, 1, 20)
      const maxChunkChars = boundedInt(raw.maxChunkChars, 1200, 100, 8000)
      const maxReadChars = boundedInt(raw.maxReadChars, 12000, 500, 30000)
      const requestTimeoutMs = boundedInt(raw.requestTimeoutMs, 30000, 100, 120000)
      const settings = {
        enabled: raw.enabled === true,
        baseUrl: safeString(raw.baseUrl, 2048),
        linkBaseUrl: safeString(raw.linkBaseUrl, 2048),
        effectiveLinkBaseUrl: safeString(raw.effectiveLinkBaseUrl, 2048),
        credentialSaved: raw.credentialSaved === true,
        ceilingCount: Array.isArray(raw.allowedKnowledgeBaseIds) ? raw.allowedKnowledgeBaseIds.length : 0,
        managedCredential: raw.managedCredential === true,
        managed: rawManaged ? {
          name: safeString(rawManaged.name, 140),
          workspaceName: safeString(rawManaged.workspaceName, 100),
          createdAt: safeString(rawManaged.createdAt, 40),
        } : null,
        knowledgeBaseIds: Array.isArray(raw.knowledgeBaseIds)
          ? [...new Set(raw.knowledgeBaseIds.filter((entry) => typeof entry === 'string' && entry.length <= 128))].slice(0, 500)
          : [],
        maxResults,
        maxChunkChars,
        maxReadChars,
        requestTimeoutMs,
        toolPrefix: /^[a-z][a-z0-9_]{0,31}$/.test(raw.toolPrefix) ? raw.toolPrefix : 'weknora',
        tenantId: safeString(raw.tenantId, 128),
        management: {
          enabled: rawManagement.enabled === true,
          managedCapabilities: Array.isArray(rawManagement.managedCapabilities)
            ? [...new Set(rawManagement.managedCapabilities.filter((capability) => ['retrieve', 'ingest', 'manage_kbs'].includes(capability)))]
            : [],
          needsAuthorization: rawManagement.needsAuthorization === true,
          needsDowngrade: rawManagement.needsDowngrade === true,
        },
        control: {
          enabled: rawControl.enabled === true,
          managedFullAccess: rawControl.managedFullAccess === true,
          needsAuthorization: rawControl.needsAuthorization === true,
          needsDowngrade: rawControl.needsDowngrade === true,
        },
        scope: {
          projects: Array.isArray(rawScope.projects)
            ? rawScope.projects.filter(record).map((entry) => ({
                ...(safeString(entry.label, 80) ? { label: safeString(entry.label, 80) } : {}),
                path: safeString(entry.path, 1000),
                knowledgeBaseIds: Array.isArray(entry.knowledgeBaseIds)
                  ? [...new Set(entry.knowledgeBaseIds.filter((id) => typeof id === 'string' && id.length <= 128))].slice(0, 500)
                  : [],
              })).filter((entry) => entry.path !== '').slice(0, 100)
            : [],
          sessions: Array.isArray(rawScope.sessions)
            ? rawScope.sessions.filter(record).map((entry) => ({
                ...(safeString(entry.label, 80) ? { label: safeString(entry.label, 80) } : {}),
                sessionId: safeString(entry.sessionId, 256),
                knowledgeBaseIds: Array.isArray(entry.knowledgeBaseIds)
                  ? [...new Set(entry.knowledgeBaseIds.filter((id) => typeof id === 'string' && id.length <= 128))].slice(0, 500)
                  : [],
              })).filter((entry) => entry.sessionId !== '').slice(0, 100)
            : [],
        },
        effectiveBaseUrl: safeString(raw.effectiveBaseUrl, 2048),
      }
      const provision = record(data.provision) ? data.provision : {}
      const rawSession = record(provision.session) ? provision.session : {}
      const rawUser = record(rawSession.user) ? rawSession.user : {}
      const rawWorkspace = record(rawSession.workspace) ? rawSession.workspace : {}
      const session = {
        authenticated: rawSession.authenticated === true,
        workspaceRequired: rawSession.workspaceRequired === true,
        user: { username: safeString(rawUser.username, 100), email: safeString(rawUser.email, 200) },
        workspace: {
          id: safeString(rawWorkspace.id, 80),
          name: safeString(rawWorkspace.name, 100),
          role: ['owner', 'admin', 'member', 'viewer', 'unknown'].includes(rawWorkspace.role) ? rawWorkspace.role : 'unknown',
          canProvision: rawWorkspace.canProvision === true,
        },
      }
      const knowledgeBases = Array.isArray(provision.knowledgeBases)
        ? provision.knowledgeBases.filter(record).map((base) => ({
            id: safeString(base.id, 64),
            name: safeString(base.name, 100),
            description: safeString(base.description, 320),
            type: safeString(base.type, 32),
          })).filter((base) => base.id !== '').slice(0, 500)
        : []
      return {
        editable: data.editable === true,
        upstreamUrl: safeString(data.upstreamUrl, 2048),
        retrieval: normalizeRetrievalSnapshot(data, responseOk),
        settings,
        provision: { session, knowledgeBases, busy: provision.busy === true },
      }
    }

    // An empty saved allowlist means "all visible knowledge bases". Never
    // create that state as a side effect of unchecking the last explicit
    // knowledge base: widening access must be an intentional action.
    function toggleKnowledgeBaseSelection(selected, id, checked) {
      const current = Array.isArray(selected) ? selected : []
      if (checked) {
        return { selected: [...new Set([...current, id])], blocked: false }
      }
      if (current.length === 1 && current[0] === id) {
        return { selected: current, blocked: true }
      }
      return { selected: current.filter((entry) => entry !== id), blocked: false }
    }

    function adminFormFromSettings(settings) {
      const value = record(settings) ? settings : {}
      const scope = record(value.scope) ? value.scope : {}
      return {
        enabled: value.enabled === true,
        baseUrl: typeof value.baseUrl === 'string' ? value.baseUrl : '',
        linkBaseUrl: typeof value.linkBaseUrl === 'string' ? value.linkBaseUrl : '',
        apiKey: '',
        clearCredential: false,
        knowledgeBaseIds: Array.isArray(value.knowledgeBaseIds) ? [...value.knowledgeBaseIds] : [],
        maxResults: String(boundedInt(value.maxResults, 8, 1, 20)),
        maxChunkChars: String(boundedInt(value.maxChunkChars, 1200, 100, 8000)),
        maxReadChars: String(boundedInt(value.maxReadChars, 12000, 500, 30000)),
        requestTimeoutMs: String(boundedInt(value.requestTimeoutMs, 30000, 100, 120000)),
        toolPrefix: typeof value.toolPrefix === 'string' && value.toolPrefix ? value.toolPrefix : 'weknora',
        tenantId: typeof value.tenantId === 'string' ? value.tenantId : '',
        management: typeof value.management?.enabled === 'boolean' ? value.management.enabled : true,
        control: value.control?.enabled === true,
        scope: {
          projects: Array.isArray(scope.projects) ? scope.projects.map((entry) => ({
            label: typeof entry?.label === 'string' ? entry.label : '',
            path: typeof entry?.path === 'string' ? entry.path : '',
            knowledgeBaseIds: Array.isArray(entry?.knowledgeBaseIds) ? [...entry.knowledgeBaseIds] : [],
          })) : [],
          sessions: Array.isArray(scope.sessions) ? scope.sessions.map((entry) => ({
            label: typeof entry?.label === 'string' ? entry.label : '',
            sessionId: typeof entry?.sessionId === 'string' ? entry.sessionId : '',
            knowledgeBaseIds: Array.isArray(entry?.knowledgeBaseIds) ? [...entry.knowledgeBaseIds] : [],
          })) : [],
        },
      }
    }

    function adminFormSignature(form, managedCredential) {
      return JSON.stringify({ ...form, apiKey: form.apiKey ? 'draft' : '', managedCredential: Boolean(managedCredential) })
    }

    function validateAdminForm(form, options = {}) {
      if (typeof form.management !== 'boolean') return { ok: false, key: 'adminInvalidManagement' }
      if (typeof form.control !== 'boolean') return { ok: false, key: 'adminInvalidControl' }
      if (options.forProvision && form.enabled !== true) return { ok: false, key: 'adminNeedEnable' }
      if (options.forProvision && String(form.baseUrl || '').trim() !== '') return { ok: false, key: 'adminNeedDefaultEndpoint' }
      if (options.managedCredential && String(form.apiKey || '').trim() !== '') return { ok: false, key: 'adminInvalidManualManaged' }
      if (!options.managedCredential && String(form.apiKey || '').trim() !== '') {
        const key = form.apiKey.trim()
        if (key.length < 8 || key.length > 4096 || !/^[\x21-\x7E]+$/.test(key)) return { ok: false, key: 'adminInvalidApiKey' }
      }
      const base = String(form.baseUrl || '').trim()
      if (base !== '') {
        let parsed
        try { parsed = new URL(base) } catch { return { ok: false, key: 'adminInvalidBaseUrl' } }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false, key: 'adminInvalidBaseUrl' }
        if (parsed.username || parsed.password || parsed.search || parsed.hash) return { ok: false, key: 'adminInvalidBaseUrl' }
      }
      const linkBase = String(form.linkBaseUrl || '').trim()
      if (linkBase !== '') {
        if (linkBase.length > 2048 || /[\u0000-\u001F\u007F]/.test(linkBase)) return { ok: false, key: 'adminInvalidLinkBaseUrl' }
        let parsed
        try { parsed = new URL(linkBase) } catch { return { ok: false, key: 'adminInvalidLinkBaseUrl' } }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return { ok: false, key: 'adminInvalidLinkBaseUrl' }
        if (parsed.username || parsed.password || parsed.search || parsed.hash) return { ok: false, key: 'adminInvalidLinkBaseUrl' }
      }
      if (!Array.isArray(form.knowledgeBaseIds) || form.knowledgeBaseIds.length > 500) return { ok: false, key: 'adminInvalidScope' }
      if (form.knowledgeBaseIds.some((id) => typeof id !== 'string' || id.trim() === '' || id.length > 128 || /[\u0000-\u001F\u007F]/.test(id))) {
        return { ok: false, key: 'adminInvalidKb' }
      }
      const int = (value) => {
        const text = String(value ?? '').trim()
        return /^\d+$/.test(text) ? Number(text) : NaN
      }
      const maxResults = int(form.maxResults)
      const maxChunkChars = int(form.maxChunkChars)
      const maxReadChars = int(form.maxReadChars)
      const requestTimeoutMs = int(form.requestTimeoutMs)
      if (!(maxResults >= 1 && maxResults <= 20 && maxChunkChars >= 100 && maxChunkChars <= 8000
        && maxReadChars >= 500 && maxReadChars <= 30000 && requestTimeoutMs >= 100 && requestTimeoutMs <= 120000)) {
        return { ok: false, key: 'adminInvalidInteger' }
      }
      if (!/^[a-z][a-z0-9_]{0,31}$/.test(form.toolPrefix)) return { ok: false, key: 'adminInvalidPrefix' }
      const tenantId = String(form.tenantId || '').trim()
      if (tenantId.length > 128 || /[\u0000-\u001F\u007F]/.test(tenantId)) {
        return { ok: false, key: 'adminInvalidId' }
      }
      const scope = record(form.scope) ? form.scope : {}
      const invalidId = (value) => typeof value !== 'string' || value.trim() === '' || value.length > 128 || /[\u0000-\u001F\u007F]/.test(value)
      const bindingLabel = (value) => typeof value === 'string' && value.trim().length <= 80 && !/[\u0000-\u001F\u007F]/.test(value)
      if (!Array.isArray(scope.projects) || scope.projects.length > 100) return { ok: false, key: 'adminInvalidProject' }
      const absolutePath = (value) => /^(?:[a-zA-Z]:[\\/]|\\\\|\/)/.test(value)
      const seenPaths = new Set()
      for (const entry of scope.projects) {
        if (!record(entry) || !bindingLabel(entry.label) || !Array.isArray(entry.knowledgeBaseIds)
          || entry.knowledgeBaseIds.length > 500 || entry.knowledgeBaseIds.some(invalidId)) return { ok: false, key: 'adminInvalidProject' }
        const rawPath = typeof entry.path === 'string' ? entry.path.trim() : ''
        if (!rawPath || rawPath.length > 1000 || /[\u0000-\u001F\u007F]/.test(rawPath) || !absolutePath(rawPath)) {
          return { ok: false, key: 'adminInvalidProject' }
        }
        const pathKey = rawPath.replace(/[\\/]+$/, '').toLowerCase()
        if (seenPaths.has(pathKey)) return { ok: false, key: 'adminInvalidProject' }
        seenPaths.add(pathKey)
      }
      if (!Array.isArray(scope.sessions) || scope.sessions.length > 100) return { ok: false, key: 'adminInvalidSession' }
      const seenSessions = new Set()
      for (const entry of scope.sessions) {
        if (!record(entry) || !bindingLabel(entry.label) || !Array.isArray(entry.knowledgeBaseIds)
          || entry.knowledgeBaseIds.length > 500 || entry.knowledgeBaseIds.some(invalidId)) return { ok: false, key: 'adminInvalidSession' }
        const sessionId = typeof entry.sessionId === 'string' ? entry.sessionId.trim() : ''
        if (!sessionId || sessionId.length > 256 || /[\u0000-\u001F\u007F]/.test(sessionId) || seenSessions.has(sessionId)) {
          return { ok: false, key: 'adminInvalidSession' }
        }
        seenSessions.add(sessionId)
      }
      return { ok: true }
    }

    /**
     * Build the explicitly enumerated PUT/POST payload. Unsaved API keys are
     * never included for managed credentials, and omission preserves a key
     * already stored in the Host profile.
     */
    function buildAdminRequestPayload(form, options = {}) {
      const managed = options.managedCredential === true
      const key = managed ? '' : String(form.apiKey || '').trim()
      const baseUrl = String(form.baseUrl || '').trim()
      const linkBaseUrl = String(form.linkBaseUrl || '').trim()
      const id = (value) => String(value ?? '').trim()
      const scope = record(form.scope) ? form.scope : {}
      const ids = (values) => [...new Set((Array.isArray(values) ? values : []).map(id).filter(Boolean))].slice(0, 500)
      const retrieval = {
        enabled: form.enabled === true,
        management: { enabled: form.management === true },
        control: { enabled: form.control === true },
        knowledgeBaseIds: ids(form.knowledgeBaseIds),
        maxResults: Number(id(form.maxResults)),
        maxChunkChars: Number(id(form.maxChunkChars)),
        maxReadChars: Number(id(form.maxReadChars)),
        requestTimeoutMs: Number(id(form.requestTimeoutMs)),
        toolPrefix: id(form.toolPrefix),
        scope: {
          projects: (Array.isArray(scope.projects) ? scope.projects : []).map((entry) => ({
            ...(String(entry.label || '').trim() !== '' ? { label: String(entry.label).trim() } : {}),
            path: String(entry.path || '').trim(),
            knowledgeBaseIds: ids(entry.knowledgeBaseIds),
          })),
          sessions: (Array.isArray(scope.sessions) ? scope.sessions : []).map((entry) => ({
            ...(String(entry.label || '').trim() !== '' ? { label: String(entry.label).trim() } : {}),
            sessionId: String(entry.sessionId || '').trim(),
            knowledgeBaseIds: ids(entry.knowledgeBaseIds),
          })),
        },
      }
      if (key !== '') retrieval.apiKey = key
      else if (!managed && form.clearCredential === true) retrieval.clearCredential = true
      // Always send this field: an explicit empty string clears a legacy
      // manual endpoint override instead of preserving it by omission.
      retrieval.baseUrl = baseUrl
      // Always send this field: an explicit empty string restores the default
      // embedded workspace; omission would preserve the previous override.
      retrieval.linkBaseUrl = linkBaseUrl
      const tenantId = id(form.tenantId)
      if (tenantId !== '') retrieval.tenantId = tenantId
      if (options.includeUpstream === true) {
        return { upstream: id(form.upstream), retrieval }
      }
      return { retrieval }
    }

    /**
     * Send only the settings groups that actually changed. This keeps a save
     * from rewriting an unrelated endpoint or unrelated credential settings.
     */
    function buildAdminSaveRequest(form, snapshot, managedCredential) {
      const savedForm = { ...adminFormFromSettings(snapshot?.settings), upstream: String(snapshot?.upstreamUrl || '') }
      const current = String(form?.upstream || '').trim()
      const savedUpstream = String(snapshot?.upstreamUrl || '')
      const upstreamChanged = current !== savedUpstream
      const retrievalChanged = adminFormSignature({ ...form, upstream: savedForm.upstream }, managedCredential)
        !== adminFormSignature(savedForm, managedCredential)
      if (!retrievalChanged && !upstreamChanged) return null
      if (!retrievalChanged) return { upstream: current }
      return buildAdminRequestPayload(form, { managedCredential, includeUpstream: upstreamChanged })
    }

    function adminErrorKey(code, fallback = 'configSaveFailed') {
      return Object.prototype.hasOwnProperty.call(CONFIG_SAVE_ERROR_KEYS, code)
        ? CONFIG_SAVE_ERROR_KEYS[code]
        : fallback
    }

    function adminErrorTab(key) {
      if (key === 'adminInvalidApiKey' || key === 'adminInvalidManualManaged') return 'connection'
      if (['adminInvalidManagement', 'adminInvalidControl', 'adminInvalidNoTool', 'adminInvalidManagedAsk', 'adminNeedEnable'].includes(key)) return 'capabilities'
      if (['adminInvalidKb', 'adminInvalidScope', 'adminInvalidProject', 'adminInvalidSession'].includes(key)) return 'scope'
      if (['adminInvalidNumber', 'adminInvalidInteger', 'adminInvalidBaseUrl', 'adminInvalidLinkBaseUrl', 'adminInvalidPrefix', 'adminInvalidId',
        'adminNeedDefaultEndpoint', 'configInvalidUrl', 'configInvalidCredentials', 'configInvalidQuery'].includes(key)) return 'advanced'
      return null
    }

    const CSS = `
.dsh-weknora-panel {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
}
.dsh-weknora-bar {
  flex: 0 0 auto;
  min-height: 44px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 12px;
  background: var(--dsw-alias-bg-base);
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.dsh-weknora-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.dsh-weknora-mark {
  width: 26px;
  height: 26px;
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-weknora-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: .01em;
}
.dsh-weknora-subtitle {
  flex: none;
  padding-left: 8px;
  border-left: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
}
.dsh-weknora-retrieval {
  flex: 0 1 auto;
  min-width: 0;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.4;
  white-space: nowrap;
}
.dsh-weknora-retrieval-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dsh-weknora-retrieval-dot {
  width: 6px;
  height: 6px;
  flex: none;
  box-sizing: border-box;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
}
.dsh-weknora-retrieval.is-ready .dsh-weknora-retrieval-dot {
  background: var(--dsw-alias-state-success-primary, #1a9b65);
}
.dsh-weknora-retrieval.is-loading .dsh-weknora-retrieval-dot {
  background: transparent;
  border: 1px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  animation: dsh-weknora-spin .8s linear infinite;
}
.dsh-weknora-retrieval.is-disabled .dsh-weknora-retrieval-dot {
  background: #8a94a3;
}
.dsh-weknora-retrieval.is-warning .dsh-weknora-retrieval-dot {
  background: #c88719;
}
.dsh-weknora-retrieval.is-error .dsh-weknora-retrieval-dot {
  background: var(--dsw-alias-state-error-primary, #d1453b);
}
.dsh-weknora-actions {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
}
.dsh-weknora-btn {
  height: 28px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 1;
  text-decoration: none;
  cursor: pointer;
  transition: background-color .15s ease, color .15s ease, border-color .15s ease;
}
.dsh-weknora-btn:hover {
  background: var(--dsw-alias-bg-layer-2);
  border-color: var(--dsw-alias-border-l2);
  color: var(--dsw-alias-label-primary);
}
.dsh-weknora-btn:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-weknora-viewport {
  position: relative;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  background: var(--dsw-alias-bg-base);
}
.dsh-weknora-frame {
  flex: 1 1 auto;
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: var(--dsw-alias-bg-base);
}
.dsh-weknora-state {
  position: absolute;
  inset: 0;
  z-index: 1;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 24px;
  text-align: center;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
}
.dsh-weknora-state h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
}
.dsh-weknora-state p {
  max-width: 540px;
  margin: 0;
  color: var(--dsw-alias-label-secondary);
  font-size: 12.5px;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
.dsh-weknora-state code {
  padding: 1px 5px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 5px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11.5px;
}
.dsh-weknora-state-icon {
  width: 40px;
  height: 40px;
  margin-bottom: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 11px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-state-error-primary);
}
.dsh-weknora-spinner {
  width: 22px;
  height: 22px;
  margin-bottom: 6px;
  box-sizing: border-box;
  border: 2px solid var(--dsw-alias-border-l2);
  border-top-color: var(--dsw-alias-brand-primary);
  border-radius: 50%;
  animation: dsh-weknora-spin .8s linear infinite;
}
.dsh-weknora-retry {
  margin-top: 8px;
  color: var(--dsw-alias-label-primary);
}
@keyframes dsh-weknora-spin {
  to { transform: rotate(360deg); }
}
@media (max-width: 640px) {
  .dsh-weknora-subtitle { display: none; }
  .dsh-weknora-btn span { display: none; }
  .dsh-weknora-btn { width: 28px; padding: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-weknora-spinner { animation-duration: 1.8s; }
}
`

    const CONFIG_CSS = `
.dsh-weknora-config {
  margin: 14px 0 0;
  padding: 16px;
  box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  text-align: left;
}
.dsh-weknora-config-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.dsh-weknora-config-title {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-weknora-config-current {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 55%;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-weknora-config-desc {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--dsw-alias-label-secondary);
}
.dsh-weknora-config-form {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.dsh-weknora-config-field {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.dsh-weknora-config-label {
  font-size: 12px;
  line-height: 1.4;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-weknora-config-input {
  width: 100%;
  height: 36px;
  box-sizing: border-box;
  margin: 0;
  padding: 0 11px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 13px;
  line-height: 34px;
  transition: border-color .15s ease;
}
.dsh-weknora-config-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .78; }
.dsh-weknora-config-input:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
.dsh-weknora-config-input:focus-visible {
  border-color: var(--dsw-alias-brand-primary);
  outline: 2px solid var(--dsw-alias-brand-primary);
  outline-offset: 1px;
}
.dsh-weknora-config-input:disabled { opacity: .6; cursor: not-allowed; }
.dsh-weknora-config-save {
  flex: none;
  height: 36px;
  box-sizing: border-box;
  margin: 0;
  padding: 0 18px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-bg-base);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  line-height: 34px;
  white-space: nowrap;
  cursor: pointer;
  transition: opacity .15s ease;
}
.dsh-weknora-config-save:hover:not(:disabled) { opacity: .86; }
.dsh-weknora-config-save:focus-visible {
  outline: 2px solid var(--dsw-alias-label-primary);
  outline-offset: 2px;
}
.dsh-weknora-config-save:disabled { opacity: .42; cursor: not-allowed; }
.dsh-weknora-config-hint {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.65;
  color: var(--dsw-alias-label-secondary);
}
.dsh-weknora-config-msg {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin: 10px 0 0;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--dsw-alias-bg-layer-2);
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-secondary);
}
.dsh-weknora-config-msg.is-success { color: var(--dsw-alias-state-success-primary); }
.dsh-weknora-config-msg.is-error { color: var(--dsw-alias-state-error-primary); }
.dsh-weknora-config-msg.is-warning {
  color: var(--dsw-alias-brand-primary);
}
.dsh-weknora-config-msg-actions { flex: none; display: inline-flex; align-items: center; gap: 8px; }
.dsh-weknora-config-link {
  flex: none;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  line-height: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.dsh-weknora-config-link:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 2px; }
@media (max-width: 640px) {
  .dsh-weknora-config-head { align-items: flex-start; flex-direction: column; gap: 6px; }
  .dsh-weknora-config-current { max-width: 100%; }
  .dsh-weknora-config-form { align-items: stretch; flex-direction: column; }
  .dsh-weknora-config-save { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .dsh-weknora-config-input, .dsh-weknora-config-save { transition: none; }
}
.dsh-weknora-admin {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 14px 0 0;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  text-align: left;
}
.dsh-weknora-admin-card {
  padding: 16px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-base);
}
.dsh-weknora-admin-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
}
.dsh-weknora-admin-title {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  font-weight: 600;
}
.dsh-weknora-admin-desc {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--dsw-alias-label-secondary);
}
.dsh-weknora-admin-kicker {
  flex: none;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
}
.dsh-weknora-admin-identity {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
  margin-top: 10px;
  padding: 9px 11px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
  overflow-wrap: anywhere;
}
.dsh-weknora-admin-identity strong { color: var(--dsw-alias-label-primary); font-weight: 600; }
.dsh-weknora-admin-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.65;
  color: var(--dsw-alias-label-primary);
  cursor: pointer;
}
.dsh-weknora-admin-check input {
  flex: none;
  width: 15px;
  height: 15px;
  margin: 2px 0 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: pointer;
}
.dsh-weknora-admin-check:has(input:disabled) { opacity: .6; cursor: not-allowed; }
.dsh-weknora-admin-note {
  margin: 8px 0 0;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--dsw-alias-label-secondary);
}
.dsh-weknora-admin-stack { display: flex; flex-direction: column; gap: 12px; margin-top: 12px; }
.dsh-weknora-admin-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px;
}
.dsh-weknora-admin-row > .dsh-weknora-config-field { flex: 1 1 240px; }
.dsh-weknora-admin-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 14px;
  margin-top: 12px;
}
.dsh-weknora-admin-grid > .dsh-weknora-config-field { min-width: 0; }
.dsh-weknora-admin-fieldset {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.dsh-weknora-admin-fieldset > legend {
  margin: 0 0 6px;
  padding: 0;
  font-size: 12px;
  line-height: 1.4;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.dsh-weknora-admin-check-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 14px;
}
.dsh-weknora-kb-list {
  max-height: 220px;
  overflow: auto;
  margin-top: 6px;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
}
.dsh-weknora-kb-item { display: flex; align-items: flex-start; gap: 8px; padding: 5px 3px; }
.dsh-weknora-kb-item input {
  flex: none; width: 15px; height: 15px; margin: 2px 0 0;
  accent-color: var(--dsw-alias-brand-primary); cursor: pointer;
}
.dsh-weknora-kb-copy { min-width: 0; display: flex; flex-direction: column; gap: 1px; font-size: 12px; line-height: 1.55; cursor: pointer; }
.dsh-weknora-kb-name { color: var(--dsw-alias-label-primary); font-weight: 500; overflow-wrap: anywhere; }
.dsh-weknora-kb-meta { color: var(--dsw-alias-label-secondary); font-size: 11px; overflow-wrap: anywhere; }
.dsh-weknora-admin details { margin-top: 12px; }
.dsh-weknora-admin summary {
  width: fit-content;
  list-style-position: inside;
  font-size: 12px;
  line-height: 1.6;
  font-weight: 600;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-weknora-admin summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 3px; }
.dsh-weknora-admin-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 14px; }
.dsh-weknora-config-save.is-secondary {
  border-color: var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-primary);
}
.dsh-weknora-config-save.is-danger {
  border-color: var(--dsw-alias-state-error-primary);
  background: transparent;
  color: var(--dsw-alias-state-error-primary);
}
.dsh-weknora-config-save.is-small { height: 32px; padding: 0 12px; font-size: 12px; line-height: 30px; }
.dsh-weknora-admin-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 1.5;
}
.dsh-weknora-admin-pill.is-good { color: var(--dsw-alias-state-success-primary, #1a9b65); }
.dsh-weknora-admin-pill.is-warn { color: #c88719; }
.dsh-weknora-admin-pill.is-bad { color: var(--dsw-alias-state-error-primary); }
.dsh-weknora-bindings { margin-top: 16px; }
.dsh-weknora-binding-section-title {
  margin: 0 0 8px;
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  font-weight: 600;
}
.dsh-weknora-binding {
  margin-top: 10px;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1);
}
.dsh-weknora-binding-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.dsh-weknora-binding-title { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.dsh-weknora-binding .dsh-weknora-admin-fieldset { margin-top: 12px; }
.dsh-weknora-binding-scope-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.dsh-weknora-binding-scope-head > legend { float: left; }
.dsh-weknora-binding-scope-head .dsh-weknora-config-link { border: 0; padding: 0; background: transparent; font: inherit; font-size: 11px; }
.dsh-weknora-binding .dsh-weknora-admin-note { margin-bottom: 0; }
.dsh-weknora-admin-divider { height: 1px; margin: 14px 0; background: var(--dsw-alias-border-l1); }
.dsh-weknora-config-input[type="password"] { letter-spacing: .08em; }
.dsh-weknora-summary {
  padding: 18px;
  background: var(--dsw-alias-bg-layer-1);
  background: linear-gradient(135deg, color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, var(--dsw-alias-bg-base)), var(--dsw-alias-bg-base) 54%);
}
.dsh-weknora-summary-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 18px; }
.dsh-weknora-summary-copy { min-width: 0; }
.dsh-weknora-summary-kicker { margin-bottom: 3px; color: var(--dsw-alias-brand-primary); font-size: 11px; font-weight: 600; line-height: 1.5; letter-spacing: .02em; }
.dsh-weknora-summary-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dsh-weknora-summary .dsh-weknora-admin-title { font-size: 19px; line-height: 1.35; letter-spacing: -.01em; }
.dsh-weknora-summary .dsh-weknora-admin-desc { max-width: 720px; margin-top: 6px; font-size: 12.5px; }
.dsh-weknora-status-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; line-height: 1.5; }
.dsh-weknora-status-pill::before { content: ''; width: 6px; height: 6px; flex: none; border-radius: 50%; background: currentColor; }
.dsh-weknora-status-pill.is-good, .dsh-weknora-status-pill.is-ready { color: var(--dsw-alias-state-success-primary, #1a9b65); background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #1a9b65) 10%, transparent); }
.dsh-weknora-status-pill.is-warn, .dsh-weknora-status-pill.is-warning { color: #b27a12; background: color-mix(in srgb, #c88719 12%, transparent); }
.dsh-weknora-status-pill.is-bad, .dsh-weknora-status-pill.is-error { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsh-weknora-status-pill.is-muted, .dsh-weknora-status-pill.is-disabled { color: var(--dsw-alias-label-secondary); }
.dsh-weknora-summary-actions { flex: none; display: flex; align-items: center; gap: 8px; }
.dsh-weknora-summary-actions .dsh-weknora-config-save { width: auto; }
.dsh-weknora-overview { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 16px; }
.dsh-weknora-stat { min-width: 0; padding: 10px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 76%, transparent); }
.dsh-weknora-stat-label { display: block; margin-bottom: 3px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.45; }
.dsh-weknora-stat-value { display: block; overflow: hidden; color: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 600; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }
.dsh-weknora-stat-note { display: block; margin-top: 1px; color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.5; }
.dsh-weknora-tabs {
  display: flex; gap: 3px; padding: 4px; overflow-x: auto;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-2);
  scrollbar-width: thin;
}
.dsh-weknora-tab {
  flex: 1 0 auto; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 34px; padding: 6px 11px; border: 1px solid transparent; border-radius: 7px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font: inherit; font-size: 12.5px; font-weight: 500; line-height: 1.4; white-space: nowrap; cursor: pointer;
}
.dsh-weknora-tab:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-bg-base) 62%, transparent); }
.dsh-weknora-tab.is-active { border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 1px 3px rgba(0, 0, 0, .08); }
.dsh-weknora-tab:focus-visible, .dsh-weknora-link-button:focus-visible, .dsh-weknora-summary-actions button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsh-weknora-tab-badge { min-width: 17px; padding: 0 5px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 10px; font-weight: 600; line-height: 1.65; text-align: center; }
.dsh-weknora-tab.is-active .dsh-weknora-tab-badge { background: var(--dsw-alias-bg-layer-2); }
.dsh-weknora-tab-badge.is-warn { color: #b27a12; }
.dsh-weknora-panel { padding: 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }
.dsh-weknora-panel-head { margin-bottom: 16px; }
.dsh-weknora-panel-title { margin: 0; font-size: 15px; font-weight: 650; line-height: 1.45; }
.dsh-weknora-panel-desc { margin: 4px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.7; }
.dsh-weknora-subsection { margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-weknora-subsection:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
.dsh-weknora-subsection-title-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px; margin-bottom: 8px; }
.dsh-weknora-subsection-title { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.5; }
.dsh-weknora-toggle-card {
  display: flex; align-items: flex-start; gap: 10px; padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1);
}
.dsh-weknora-toggle-card.is-primary {
  border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 4%, var(--dsw-alias-bg-base));
}
.dsh-weknora-toggle-card > input[type="checkbox"] {
  flex: none; width: 16px; height: 16px; margin: 2px 0 0;
  accent-color: var(--dsw-alias-brand-primary); cursor: pointer;
}
.dsh-weknora-toggle-card > input[type="checkbox"]:disabled { opacity: .55; cursor: not-allowed; }
.dsh-weknora-toggle-copy { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.dsh-weknora-toggle-title { color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 600; line-height: 1.55; cursor: pointer; }
.dsh-weknora-toggle-hint { color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.7; }
.dsh-weknora-capability-list { display: grid; gap: 7px; margin-top: 10px; }
.dsh-weknora-capability { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 9px; font-size: 12px; line-height: 1.65; }
.dsh-weknora-capability-desc { color: var(--dsw-alias-label-secondary); }
.dsh-weknora-code {
  display: inline-block; padding: 0 6px; border-radius: 5px;
  background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; line-height: 1.75;
  overflow-wrap: anywhere;
}
.dsh-weknora-high-risk {
  margin-top: 14px; padding: 0 12px 12px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 32%, var(--dsw-alias-border-l1));
  border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 3%, var(--dsw-alias-bg-base));
}
.dsh-weknora-high-risk.is-idle { border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.dsh-weknora-high-risk > summary { width: 100%; padding: 11px 0; color: var(--dsw-alias-state-error-primary); font-size: 12.5px; }
.dsh-weknora-high-risk.is-idle > summary { color: var(--dsw-alias-label-secondary); }
.dsh-weknora-high-risk > summary .dsh-weknora-admin-pill { float: right; margin-left: 8px; }
.dsh-weknora-high-risk .dsh-weknora-admin-check { margin-top: 10px; }
.dsh-weknora-high-risk .dsh-weknora-admin-note { margin-top: 7px; }
.dsh-weknora-manual-panel { margin-top: 14px; padding-top: 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-weknora-link-button {
  appearance: none; flex: none; padding: 3px 5px; border: 0; border-radius: 5px;
  background: transparent; color: var(--dsw-alias-brand-primary);
  font: inherit; font-size: 11.5px; font-weight: 600; line-height: 1.5; cursor: pointer;
}
.dsh-weknora-link-button:hover:not(:disabled) { text-decoration: underline; text-underline-offset: 2px; }
.dsh-weknora-link-button:disabled { opacity: .45; cursor: not-allowed; }
.dsh-weknora-danger-zone { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-weknora-danger-zone > summary { color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.dsh-weknora-danger-zone > .dsh-weknora-admin-stack { margin-top: 10px; }
.dsh-weknora-managed-details { margin-top: 4px; }
.dsh-weknora-managed-details > summary { font-weight: 500; font-size: 11.5px; }
.dsh-weknora-info-disclosure { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsh-weknora-info-disclosure > summary { font-weight: 600; font-size: 12px; }
.dsh-weknora-info-disclosure .dsh-weknora-admin-desc { margin-top: 7px; }
.dsh-weknora-tools-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 8px 0 2px; }
.dsh-weknora-tools-bar .dsh-weknora-config-input { flex: 1 1 190px; min-width: 0; width: auto; height: 32px; line-height: 30px; font-size: 12px; }
.dsh-weknora-kb-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 4px 0 0; }
.dsh-weknora-kb-list { max-height: 252px; }
.dsh-weknora-binding-scope { margin-top: 8px; }
.dsh-weknora-binding-scope > summary { width: fit-content; color: var(--dsw-alias-label-secondary); font-weight: 500; font-size: 11.5px; }
.dsh-weknora-binding-scope .dsh-weknora-kb-list { margin-top: 8px; }
.dsh-weknora-binding-scope .dsh-weknora-admin-fieldset { margin-top: 4px; }
.dsh-weknora-binding-scope-head > legend { font-size: 11.5px; }
.dsh-weknora-effective-url { margin: 6px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }
.dsh-weknora-link-mode { margin: 8px 0 0; padding: 8px 11px; border-radius: 8px; font-size: 12px; line-height: 1.6; background: var(--dsw-alias-fill-tsp-secondary); color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l2); }
.dsh-weknora-link-mode-official { border-color: rgba(196, 138, 32, .35); }
.dsh-weknora-legacy-overrides { margin-top: 8px; padding: 8px 11px; border-radius: 8px; background: var(--dsw-alias-fill-tsp-secondary); border: 1px solid var(--dsw-alias-border-l2); }
.dsh-weknora-savebar {
  position: sticky; bottom: 8px; z-index: 4; margin-top: 2px; padding: 12px 16px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-base); box-shadow: 0 6px 20px rgba(0, 0, 0, .14);
}
.dsh-weknora-savebar-main { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 18px; }
.dsh-weknora-savebar-copy { min-width: 150px; display: flex; flex-direction: column; gap: 1px; }
.dsh-weknora-savebar-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; line-height: 1.5; }
.dsh-weknora-savebar-title.is-dirty { color: #b27a12; }
.dsh-weknora-savebar-hint { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
.dsh-weknora-savebar-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dsh-weknora-savebar .dsh-weknora-config-msg { margin-top: 10px; margin-bottom: 0; }
@media (max-width: 640px) {
  .dsh-weknora-admin-grid, .dsh-weknora-admin-check-grid { grid-template-columns: 1fr; }
  .dsh-weknora-admin-row > .dsh-weknora-config-field { flex-basis: 100%; }
  .dsh-weknora-admin-actions .dsh-weknora-config-save { width: 100%; }
  .dsh-weknora-summary-head { flex-direction: column; }
  .dsh-weknora-summary-actions { align-self: flex-start; }
  .dsh-weknora-overview { grid-template-columns: 1fr; }
  .dsh-weknora-panel, .dsh-weknora-summary { padding: 14px; }
  .dsh-weknora-savebar { bottom: 4px; padding: 11px 12px; }
  .dsh-weknora-savebar-actions { width: 100%; }
  .dsh-weknora-savebar-actions .dsh-weknora-config-save { flex: 1 1 auto; width: auto; }
}
`

    const RETRIEVAL_TTL_MS = 15000
    const RETRIEVAL_PHASES = new Set([
      'ready', 'disabled', 'not_configured', 'misconfigured', 'unauthorized', 'unreachable', 'error',
    ])
    const RETRIEVAL_META = {
      ready: { label: 'retrievalReady', tip: 'retrievalTipReady', tone: 'ready' },
      loading: { label: 'retrievalLoading', tip: 'retrievalTipLoading', tone: 'loading' },
      disabled: { label: 'retrievalDisabled', tip: 'retrievalTipDisabled', tone: 'disabled' },
      not_configured: { label: 'retrievalNotConfigured', tip: 'retrievalTipNotConfigured', tone: 'warning' },
      misconfigured: { label: 'retrievalMisconfigured', tip: 'retrievalTipMisconfigured', tone: 'warning' },
      unauthorized: { label: 'retrievalUnauthorized', tip: 'retrievalTipUnauthorized', tone: 'error' },
      unreachable: { label: 'retrievalUnreachable', tip: 'retrievalTipUnreachable', tone: 'error' },
      error: { label: 'retrievalError', tip: 'retrievalTipError', tone: 'error' },
      unknown: { label: 'retrievalUnknown', tip: 'retrievalTipError', tone: 'warning' },
    }

    let retrievalSnapshot = Object.freeze({ status: 'loading', enabled: true, tools: [] })
    let retrievalInFlight = null
    let retrievalFetchedAt = 0
    const retrievalListeners = new Set()

    function retrievalMeta(status) {
      return RETRIEVAL_META[status] || RETRIEVAL_META.unknown
    }

    /**
     * Reduce the host's sanitized status to one of the states the UI knows.
     * Only the whitelisted status, enabled flag, reason code and tool names
     * cross into the browser; credentials and upstream error bodies never do.
     */
    function normalizeRetrievalSnapshot(data, responseOk = true) {
      if (!responseOk || !data || typeof data !== 'object' || data.ok !== true) {
        return Object.freeze({ status: 'error', enabled: true, tools: [], reason: 'status_unavailable' })
      }
      const raw = data.retrieval
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return Object.freeze({ status: 'unknown', enabled: false, tools: [], reason: 'missing_status' })
      }
      let status = typeof raw.status === 'string' && RETRIEVAL_PHASES.has(raw.status) ? raw.status : 'error'
      if (raw.enabled !== true && status !== 'disabled') status = 'disabled'
      if (data.reachable === false && status === 'ready') status = 'unreachable'
      const tools = Array.isArray(raw.tools)
        ? raw.tools.filter((name) => typeof name === 'string').slice(0, 8)
        : []
      return Object.freeze({
        status,
        enabled: raw.enabled === true,
        tools: Object.freeze(tools),
        reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 64) : null,
      })
    }

    function publishRetrieval(next) {
      retrievalSnapshot = next
      for (const listener of retrievalListeners) {
        try { listener() } catch { /* one view must not break the others */ }
      }
    }

    async function refreshRetrieval(force = false) {
      if (retrievalInFlight) return retrievalInFlight
      if (!force && retrievalFetchedAt && Date.now() - retrievalFetchedAt < RETRIEVAL_TTL_MS) {
        return retrievalSnapshot
      }
      if (retrievalSnapshot.status !== 'loading') {
        publishRetrieval(Object.freeze({ ...retrievalSnapshot, status: 'loading' }))
      }
      const task = (async () => {
        let next
        try {
          const response = await fetch(`${CONFIG_PATH}?retrieval=${Date.now()}`, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          let data = null
          try { data = await response.json() } catch { /* DSH auth page or empty body */ }
          next = normalizeRetrievalSnapshot(data, response.ok)
        } catch {
          next = Object.freeze({ status: 'error', enabled: true, tools: [], reason: 'status_unavailable' })
        } finally {
          retrievalFetchedAt = Date.now()
          retrievalInFlight = null
        }
        publishRetrieval(next)
        return next
      })()
      retrievalInFlight = task
      return task
    }

    function useRetrievalStatus() {
      const [snapshot, setSnapshot] = React.useState(() => retrievalSnapshot)
      React.useEffect(() => {
        const onStoreChange = () => setSnapshot(retrievalSnapshot)
        retrievalListeners.add(onStoreChange)
        onStoreChange()
        if (retrievalInFlight || Date.now() - retrievalFetchedAt >= RETRIEVAL_TTL_MS) {
          refreshRetrieval()
        }
        return () => { retrievalListeners.delete(onStoreChange) }
      }, [])
      return snapshot
    }

    function RetrievalBadge({ status }) {
      const meta = retrievalMeta(status)
      return h('span', {
        className: `dsh-weknora-retrieval is-${meta.tone}`,
        title: t(meta.tip),
        role: 'status',
        'aria-label': t(meta.label),
      },
      h('span', { className: 'dsh-weknora-retrieval-dot', 'aria-hidden': 'true' }),
      h('span', { className: 'dsh-weknora-retrieval-text' }, t(meta.label)))
    }

    function LoadingState({ slow }) {
      return h('div', { className: 'dsh-weknora-state', role: 'status', 'aria-live': 'polite' },
        h('div', { className: 'dsh-weknora-spinner', 'aria-hidden': 'true' }),
        h('h3', null, t('loading')),
        h('p', null, slow ? t('slow') : t('connecting')))
    }

    function ErrorState({ title, message, hint, onRetry }) {
      return h('div', { className: 'dsh-weknora-state', role: 'alert' },
        h('div', { className: 'dsh-weknora-state-icon' }, h(AlertGlyph, { size: 20 })),
        h('h3', null, title),
        hint ? h('p', null, hint) : null,
        message ? h('p', null, h('code', null, message)) : null,
        h('button', { type: 'button', className: 'dsh-weknora-btn dsh-weknora-retry', onClick: onRetry },
          h(RefreshGlyph, { size: 14 }),
          h('span', null, t('retry'))))
    }

    function WeknoraPanel() {
      const [, forceLocale] = React.useReducer((value) => value + 1, 0)
      React.useEffect(() => subscribeLocale(() => forceLocale()), [])
      const retrieval = useRetrievalStatus()

      const [revision, setRevision] = React.useState(0)
      const [config, setConfig] = React.useState({ status: 'loading' })
      const [loaded, setLoaded] = React.useState(false)
      const [slow, setSlow] = React.useState(false)
      const iframeRef = React.useRef(null)

      React.useEffect(() => {
        let alive = true
        const controller = new AbortController()
        setLoaded(false)
        setSlow(false)
        setConfig({ status: 'loading' })
        const slowTimer = window.setTimeout(() => {
          if (alive) setSlow(true)
        }, 8000)

        async function loadConfig() {
          try {
            const response = await fetch(`${CONFIG_PATH}?t=${Date.now()}_${revision}`, {
              method: 'GET',
              credentials: 'same-origin',
              cache: 'no-store',
              headers: { accept: 'application/json' },
              signal: controller.signal,
            })
            let data = null
            try {
              data = await response.json()
            } catch {
              // A non-JSON response usually means DSH's own auth page answered.
            }
            if (!alive) return
            if (!response.ok || !data || !data.ok) {
              const isGateway = data?.code === 'GATEWAY_UNAVAILABLE'
              setConfig({
                status: 'error',
                title: isGateway ? t('gatewayError') : t('configErrorTitle'),
                hint: isGateway ? t('gatewayHint') : t('configErrorHint'),
                message: data?.error || `HTTP ${response.status}`,
              })
              return
            }
            if (!data.reachable) {
              setConfig({
                status: 'error',
                title: t('unreachableTitle'),
                hint: t('unreachableHint'),
                message: `${t('upstreamLabel')}${data.upstream || ''}`,
              })
              return
            }
            const url = buildProxyUrl(data)
            if (!url) {
              setConfig({ status: 'error', title: t('configErrorTitle'), hint: t('configErrorHint'), message: t('noProxy') })
              return
            }
            setConfig({ status: 'ready', url })
          } catch (error) {
            if (!alive || error?.name === 'AbortError') return
            setConfig({
              status: 'error',
              title: t('configErrorTitle'),
              hint: t('configErrorHint'),
              message: error?.message || String(error),
            })
          }
        }

        loadConfig()
        return () => {
          alive = false
          controller.abort()
          window.clearTimeout(slowTimer)
        }
      }, [revision])

      const reload = React.useCallback(() => {
        setRevision((value) => value + 1)
        refreshRetrieval(true)
      }, [])
      const showLoading = config.status === 'loading' || (config.status === 'ready' && !loaded)

      return h('section', { className: 'dsh-weknora-panel', 'aria-label': t('panelTitle') },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h('header', { className: 'dsh-weknora-bar' },
          h('div', { className: 'dsh-weknora-brand' },
            h('span', { className: 'dsh-weknora-mark' }, h(BookGlyph, { size: 17 })),
            h('span', { className: 'dsh-weknora-title' }, t('panelTitle')),
            h('span', { className: 'dsh-weknora-subtitle' }, t('subtitle')),
            h(RetrievalBadge, { status: retrieval.status })),
          h('div', { className: 'dsh-weknora-actions' },
            h('button', {
              type: 'button', className: 'dsh-weknora-btn', onClick: reload,
              title: t('refreshTitle'), 'aria-label': t('refreshTitle'),
            },
            h(RefreshGlyph, { size: 14 }),
            h('span', null, t('refresh'))),
            config.status === 'ready'
              ? h('a', {
                  className: 'dsh-weknora-btn', href: config.url, target: '_blank',
                  rel: 'noopener noreferrer', title: t('openTitle'), 'aria-label': t('openTitle'),
                },
                h(ExternalGlyph, { size: 14 }),
                h('span', null, t('openExternal')))
              : null)),
        h('div', { className: 'dsh-weknora-viewport' },
          config.status === 'ready'
            ? h('iframe', {
                key: revision,
                ref: iframeRef,
                className: 'dsh-weknora-frame',
                title: t('iframeTitle'),
                src: config.url,
                allow: 'clipboard-read; clipboard-write; fullscreen; microphone; camera',
                onLoad: () => {
                  setLoaded(true)
                  setSlow(false)
                },
              })
            : null,
          showLoading ? h(LoadingState, { slow }) : null,
          config.status === 'error'
            ? h(ErrorState, {
                title: config.title,
                message: config.message,
                hint: config.hint,
                onRetry: reload,
              })
            : null))
    }

    /**
     * Inline settings for the plugin-manager bundle detail page
     * (`plugins.bundle.config`, keyed by the bundle package name).
     *
     * The gateway serves the current, non-sensitive address on GET. Saving
     * goes through the Host config editor (PUT), which owns validation,
     * persistence and the plugin reload. The form never sees or edits the
     * retrieval credential block.
     */
    function WeKnoraConfigurator() {
      const [, forceLocale] = React.useReducer((value) => value + 1, 0)
      React.useEffect(() => subscribeLocale(() => forceLocale()), [])

      const [phase, setPhase] = React.useState('loading')
      const [attempt, setAttempt] = React.useState(0)
      const [snapshot, setSnapshot] = React.useState(null)
      const [form, setForm] = React.useState(() => adminFormFromSettings(null))
      const [baseline, setBaseline] = React.useState(() => JSON.stringify(adminFormFromSettings(null)))
      const [busy, setBusy] = React.useState(null)
      const [message, setMessage] = React.useState(null)
      const [confirmManaged, setConfirmManaged] = React.useState(false)
      const [confirmRevoke, setConfirmRevoke] = React.useState(false)
      const [activeTab, setActiveTab] = React.useState('connection')
      const [manualOpen, setManualOpen] = React.useState(false)
      const [manualSwitchOpen, setManualSwitchOpen] = React.useState(false)
      const [kbFilter, setKbFilter] = React.useState('')
      const [controlOpen, setControlOpen] = React.useState(false)

      React.useEffect(() => {
        let alive = true
        setPhase('loading')
        setMessage(null)
        setBusy(null)
        setConfirmManaged(false)
        setConfirmRevoke(false)
        setManualOpen(false)
        setManualSwitchOpen(false)
        setKbFilter('')
        setControlOpen(false)
        fetch(`${CONFIG_PATH}?settings=${Date.now()}_${attempt}`, {
          method: 'GET', credentials: 'same-origin', cache: 'no-store',
          headers: { accept: 'application/json' },
        }).then(async (response) => {
          const data = await response.json().catch(() => null)
          if (!alive) return
          const next = normalizeAdminSnapshot(data, response.ok)
          if (!next) { setPhase('error'); return }
          const initial = { ...adminFormFromSettings(next.settings), upstream: next.upstreamUrl }
          setSnapshot(next)
          setForm(initial)
          setBaseline(adminFormSignature(initial, next.settings.managedCredential))
          setPhase('ready')
        }).catch(() => { if (alive) setPhase('error') })
        return () => { alive = false }
      }, [attempt])

      const editable = snapshot?.editable === true
      const settings = snapshot?.settings || normalizeAdminSnapshot({ ok: true })?.settings || {}
      const session = snapshot?.provision?.session || {}
      const managedCredential = settings.credentialSaved === true && settings.managedCredential === true
      const hasManualKey = settings.credentialSaved === true && settings.managedCredential !== true
      const managedCapabilities = Array.isArray(settings.management?.managedCapabilities) ? settings.management.managedCapabilities : []
      const managedHasManagement = ['retrieve', 'ingest', 'manage_kbs'].every((capability) => managedCapabilities.includes(capability))
      const managedFullAccess = managedCredential && settings.control?.managedFullAccess === true
      const controlSyncNeeded = managedCredential && ((form.control === true) !== managedFullAccess)
      const managementSyncNeeded = managedCredential && !managedFullAccess && ((form.management === true) !== managedHasManagement)
      const controlToolsEnabled = form.control === true && (!managedCredential || managedFullAccess)
      const managementToolsEnabled = (form.management === true && (!managedCredential || managedHasManagement || managedFullAccess)) || controlToolsEnabled
      const workspace = session.workspace || {}
      const authenticatedWorkspace = session.authenticated === true && session.workspaceRequired !== true
      const ownerReady = authenticatedWorkspace && workspace.canProvision === true
      const dirty = adminFormSignature(form, managedCredential) !== baseline
      const locked = busy !== null || !editable
      const provisionReady = form.enabled === true
      const noticeRole = message?.tone === 'error' ? 'alert' : 'status'
      const visibleBases = snapshot?.provision?.knowledgeBases || []
      const knownIds = new Set(visibleBases.map((base) => base.id))
      const hiddenSelected = form.knowledgeBaseIds.filter((id) => !knownIds.has(id))
      const retrieval = snapshot?.retrieval || Object.freeze({ status: 'unknown', enabled: false, tools: [] })
      const retrievalInfo = retrievalMeta(retrieval.status)
      const statusClass = retrievalInfo.tone === 'ready' ? 'is-good'
        : retrievalInfo.tone === 'error' ? 'is-bad'
          : retrievalInfo.tone === 'disabled' ? 'is-muted' : 'is-warn'
      const manualForced = !ownerReady || hasManualKey
      const showManual = (manualOpen || manualForced) && !manualSwitchOpen
      React.useEffect(() => {
        if (form.control === true || controlSyncNeeded) setControlOpen(true)
      }, [form.control, controlSyncNeeded])
      React.useEffect(() => {
        if (!dirty) return undefined
        const warnBeforeUnload = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', warnBeforeUnload)
        return () => window.removeEventListener('beforeunload', warnBeforeUnload)
      }, [dirty])

      function clearNotice() { if (message) setMessage(null) }
      function update(patch) {
        setForm((previous) => ({ ...previous, ...patch }))
        clearNotice()
      }
      function updateNumber(name, value) {
        setForm((previous) => ({ ...previous, [name]: value }))
        clearNotice()
      }
      function updateBinding(kind, index, patch) {
        setForm((previous) => ({
          ...previous,
          scope: {
            ...previous.scope,
            [kind]: previous.scope[kind].map((entry, position) => position === index ? { ...entry, ...patch } : entry),
          },
        }))
        clearNotice()
      }
      function addBinding(kind) {
        setForm((previous) => {
          if (previous.scope[kind].length >= 100) return previous
          const empty = kind === 'projects'
            ? { label: '', path: '', knowledgeBaseIds: [] }
            : { label: '', sessionId: '', knowledgeBaseIds: [] }
          return { ...previous, scope: { ...previous.scope, [kind]: [...previous.scope[kind], empty] } }
        })
        clearNotice()
      }
      function removeBinding(kind, index) {
        setForm((previous) => ({
          ...previous,
          scope: { ...previous.scope, [kind]: previous.scope[kind].filter((_, position) => position !== index) },
        }))
        clearNotice()
      }
      function toggleBindingBase(kind, index, id, checked) {
        setForm((previous) => ({
          ...previous,
          scope: {
            ...previous.scope,
            [kind]: previous.scope[kind].map((entry, position) => position === index ? {
              ...entry,
              knowledgeBaseIds: checked
                ? [...new Set([...entry.knowledgeBaseIds, id])]
                : entry.knowledgeBaseIds.filter((candidate) => candidate !== id),
            } : entry),
          },
        }))
        clearNotice()
      }
      function toggleBase(id, checked) {
        const next = toggleKnowledgeBaseSelection(form.knowledgeBaseIds, id, checked)
        if (next.blocked) {
          setMessage({ tone: 'warning', key: 'adminKbMinimum' })
          return
        }
        setForm((previous) => ({ ...previous, knowledgeBaseIds: next.selected }))
        clearNotice()
      }
      function selectBases(ids) {
        setForm((previous) => ({
          ...previous,
          knowledgeBaseIds: [...new Set([...previous.knowledgeBaseIds, ...ids])],
        }))
        clearNotice()
      }
      function allowAllBases() {
        setForm((previous) => ({ ...previous, knowledgeBaseIds: [] }))
        clearNotice()
      }
      function discard() {
        if (locked) return
        const initial = { ...adminFormFromSettings(settings), upstream: snapshot.upstreamUrl }
        setForm(initial)
        setBaseline(adminFormSignature(initial, managedCredential))
        setConfirmManaged(false)
        setConfirmRevoke(false)
        setManualSwitchOpen(false)
        setMessage(null)
      }
      function scheduleReload() {
        window.setTimeout(() => setAttempt((value) => value + 1), 1200)
      }
      async function sendConfig(method, body) {
        try {
          const response = await fetch(CONFIG_PATH, {
            method, credentials: 'same-origin', cache: 'no-store',
            headers: {
              accept: 'application/json',
              'content-type': 'application/json',
              'x-dsh-weknora-ui-config': 'set',
            },
            body: JSON.stringify(body),
          })
          const data = await response.json().catch(() => ({}))
          return { response, data }
        } catch {
          return null
        }
      }
      function showError(key) {
        const tab = adminErrorTab(key)
        if (tab) setActiveTab(tab)
        setMessage({ tone: 'error', key })
      }
      function errorMessage(code, fallback) {
        const key = adminErrorKey(code, fallback)
        const tab = adminErrorTab(key)
        if (tab) setActiveTab(tab)
        setMessage({ tone: 'error', key })
      }

      async function save(event) {
        if (event?.preventDefault) event.preventDefault()
        if (locked) return
        const checked = validateAdminForm(form, { managedCredential })
        if (!checked.ok) { showError(checked.key); return }
        const upstream = String(form.upstream || '').trim()
        if (upstream !== snapshot.upstreamUrl) {
          const address = validateFrontendAddress(upstream)
          if (!address.ok) { showError(address.key); return }
        }
        const payload = buildAdminSaveRequest(form, snapshot, managedCredential)
        if (!payload) { setMessage({ tone: 'info', key: 'configUnchanged' }); return }
        setBusy('save')
        setMessage(null)
        const result = await sendConfig('PUT', payload)
        if (!result) { setBusy(null); errorMessage('', 'configSaveFailed'); return }
        if (result.response.ok && result.data?.ok === true) {
          const savedForm = { ...form, upstream: result.data.upstreamUrl || upstream, apiKey: '', clearCredential: false }
          setForm(savedForm)
          setBaseline(adminFormSignature(savedForm, managedCredential))
          setBusy(null)
          setMessage({ tone: 'success', key: 'adminSaved' })
          scheduleReload()
        } else {
          setBusy(null)
          errorMessage(result.data?.error, 'configSaveFailed')
        }
      }

      async function authorize() {
        if (locked || !confirmManaged) return
        const provisionForm = { ...form, baseUrl: '' }
        const checked = validateAdminForm(provisionForm, { managedCredential: true, forProvision: true })
        if (!checked.ok) { showError(checked.key); return }
        if (!ownerReady) { setMessage({ tone: 'error', key: 'adminNeedOwner' }); return }
        setBusy('authorize')
        setMessage({ tone: 'info', key: 'adminManagedProgress' })
        const payload = {
          action: 'authorize',
          retrieval: buildAdminRequestPayload(provisionForm, { managedCredential: true }).retrieval,
          ...(hasManualKey ? { replaceManual: true } : {}),
        }
        const result = await sendConfig('POST', payload)
        if (!result) { setBusy(null); errorMessage('', 'adminProvisionFailed'); return }
        if (result.response.ok && result.data?.ok === true) {
          const savedForm = { ...form, baseUrl: '', apiKey: '', clearCredential: false }
          setForm(savedForm)
          setBaseline(adminFormSignature(savedForm, managedCredential))
          setConfirmManaged(false)
          setConfirmRevoke(false)
          setManualSwitchOpen(false)
          setBusy(null)
          setMessage({ tone: 'success', key: 'adminManageDone' })
          scheduleReload()
        } else {
          setBusy(null)
          errorMessage(result.data?.error, 'adminProvisionFailed')
        }
      }

      async function revoke() {
        if (locked || !confirmRevoke) return
        setBusy('revoke')
        setMessage({ tone: 'info', key: 'adminRevoking' })
        const result = await sendConfig('POST', { action: 'revoke' })
        if (!result) { setBusy(null); errorMessage('', 'adminRevokeFailed'); return }
        if (result.response.ok && result.data?.ok === true) {
          setConfirmRevoke(false)
          setBusy(null)
          setMessage({ tone: 'success', key: 'adminRevokeDone' })
          scheduleReload()
        } else {
          setBusy(null)
          errorMessage(result.data?.error, 'adminRevokeFailed')
        }
      }

      async function recheck() {
        if (locked || dirty) return
        setBusy('check')
        setMessage(null)
        try {
          const response = await fetch(`${CONFIG_PATH}?settings=${Date.now()}_recheck`, {
            method: 'GET', credentials: 'same-origin', cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          const data = await response.json().catch(() => null)
          const next = normalizeAdminSnapshot(data, response.ok)
          if (!next) {
            setBusy(null)
            setMessage({ tone: 'error', key: 'configLoadFailed' })
            return
          }
          const initial = { ...adminFormFromSettings(next.settings), upstream: next.upstreamUrl }
          setSnapshot(next)
          setForm(initial)
          setBaseline(adminFormSignature(initial, next.settings.managedCredential))
          setConfirmManaged(false)
          setConfirmRevoke(false)
          setManualSwitchOpen(false)
          const meta = retrievalMeta(next.retrieval.status)
          setBusy(null)
          setMessage({
            tone: meta.tone === 'error' ? 'error' : meta.tone === 'ready' ? 'success' : meta.tone === 'disabled' ? 'info' : 'warning',
            key: meta.tip,
          })
        } catch {
          setBusy(null)
          setMessage({ tone: 'error', key: 'configLoadFailed' })
        }
      }

      function notice() {
        if (message) {
          return h('div', {
            className: `dsh-weknora-config-msg is-${message.tone}`,
            role: noticeRole, 'aria-live': noticeRole === 'alert' ? 'assertive' : 'polite',
          }, h('span', null, t(message.key)))
        }
        return null
      }

      function numericField(id, labelKey, value, onChange, options = {}) {
        return h('div', { className: 'dsh-weknora-config-field' },
          h('label', { className: 'dsh-weknora-config-label', htmlFor: id }, t(labelKey)),
          h('input', {
            id, type: 'text', inputMode: options.inputMode || 'numeric', className: 'dsh-weknora-config-input',
            value, disabled: locked || options.disabled === true, autoComplete: 'off', spellCheck: false,
            onChange: (event) => onChange(event?.target?.value ?? ''),
          }))
      }

      if (phase === 'loading' || phase === 'error') {
        return h('section', { className: 'dsh-weknora-admin', 'aria-label': t('adminStatusTitle') },
          h('style', { dangerouslySetInnerHTML: { __html: CONFIG_CSS } }),
          h('section', { className: 'dsh-weknora-admin-card' },
            h('h3', { className: 'dsh-weknora-admin-title' }, t('adminStatusTitle')),
            h('p', { className: 'dsh-weknora-admin-desc' }, t('configDesc')),
            phase === 'loading'
              ? h('div', { className: 'dsh-weknora-config-msg', role: 'status' }, h('span', null, t('configLoading')))
              : h('div', { className: 'dsh-weknora-config-msg is-error', role: 'alert' },
                  h('span', null, t('configLoadFailed')),
                  h('button', {
                    type: 'button', className: 'dsh-weknora-config-link',
                    onClick: () => setAttempt((value) => value + 1),
                  }, t('configRetry')))))
      }

      const identity = authenticatedWorkspace
        ? h('div', { className: 'dsh-weknora-admin-identity' },
            h('span', null, t('adminMember'), h('strong', null, session.user?.username || session.user?.email || '—')),
            h('span', null, t('adminWorkspace'), h('strong', null, workspace.name || workspace.id || '—')),
            h('span', null, t('adminRolePrefix'), h('strong', null, workspace.role === 'owner' ? t('adminOwner') : workspace.role)))
        : null

      const statusMessage = (tone, key) => h('div', {
        className: `dsh-weknora-config-msg is-${tone}`,
        role: 'status',
      }, h('span', null, t(key)))

      const toolCount = retrieval.tools.length
      const bindingCount = form.scope.projects.length + form.scope.sessions.length
      const credentialValue = managedCredential ? t('adminOverviewManaged')
        : settings.credentialSaved ? t('adminOverviewManual') : t('adminOverviewNone')
      const credentialNote = managedCredential ? settings.managed?.workspaceName
        : settings.credentialSaved ? t('adminGrantUnknown') : null
      const full = retrieval.tools.some(name => name.endsWith('_workspace_api'))
      const write = full || retrieval.tools.some(name => name.endsWith('_upload_document') || name.endsWith('_create_knowledge_base'))
      const grant = full ? 'adminGrantControl' : write ? 'adminGrantWrite' : 'adminGrantRead'
      const toolsValue = toolCount > 0
        ? t('adminOverviewToolsOn').replace('{n}', String(toolCount)) : t('adminOverviewNoTools')
      const scopeValue = form.knowledgeBaseIds.length > 0
        ? t('adminOverviewKbCount').replace('{n}', String(form.knowledgeBaseIds.length)) : t('adminOverviewAllKb')
      const scopeNote = [
        bindingCount > 0 && t('adminOverviewBindings').replace('{n}', String(bindingCount)),
        settings.ceilingCount && t('adminCeiling').replace('{n}', String(settings.ceilingCount)),
      ].filter(Boolean).join(' · ')
      const stat = (labelKey, value, note) => h('div', { className: 'dsh-weknora-stat' },
        h('span', { className: 'dsh-weknora-stat-label' }, t(labelKey)),
        h('span', { className: 'dsh-weknora-stat-value', title: value }, value),
        note ? h('span', { className: 'dsh-weknora-stat-note' }, note) : null)

      const summary = h('section', { className: 'dsh-weknora-admin-card dsh-weknora-summary' },
        h('div', { className: 'dsh-weknora-summary-head' },
          h('div', { className: 'dsh-weknora-summary-copy' },
            h('div', { className: 'dsh-weknora-summary-kicker' }, t('adminTag')),
            h('div', { className: 'dsh-weknora-summary-title-row' },
              h('h3', { className: 'dsh-weknora-admin-title' }, t('adminStatusTitle')),
              h('span', { className: `dsh-weknora-status-pill ${statusClass}` }, t(retrievalInfo.label))),
            h('p', { className: 'dsh-weknora-admin-desc' }, t('adminStatusDesc'))),
          h('div', { className: 'dsh-weknora-summary-actions' },
            h('button', {
              type: 'button', className: 'dsh-weknora-config-save is-secondary is-small',
              disabled: locked || dirty || busy === 'check',
              title: dirty ? t('adminTestDirtyHint') : undefined,
              onClick: recheck,
            }, t(busy === 'check' ? 'adminTesting' : 'adminTestConnection')))),
        h('div', { className: 'dsh-weknora-overview' },
          stat('adminOverviewCredential', credentialValue, credentialNote),
          stat('adminOverviewTools', toolsValue, toolCount ? t(grant) : null),
          stat('adminOverviewScope', scopeValue, scopeNote)),
        write ? statusMessage('warning', 'adminApproval') : null,
        !editable ? statusMessage('warning', 'configUnavailable') : null)

      const tabDefs = [
        {
          id: 'connection', label: 'adminTabConnection',
          badge: !settings.credentialSaved ? '!' : null, warn: !settings.credentialSaved,
        },
        {
          id: 'capabilities', label: 'adminTabCapabilities', badge: String(toolCount),
          warn: managementSyncNeeded || controlSyncNeeded,
        },
        {
          id: 'scope', label: 'adminTabScope',
          badge: form.knowledgeBaseIds.length > 0 ? String(form.knowledgeBaseIds.length) : t('adminScopeBadgeAll'),
          warn: false,
        },
        { id: 'advanced', label: 'adminTabAdvanced', badge: null, warn: false },
      ]
      function handleTabKey(event, index) {
        let next = index
        if (event.key === 'ArrowRight') next = (index + 1) % tabDefs.length
        else if (event.key === 'ArrowLeft') next = (index - 1 + tabDefs.length) % tabDefs.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = tabDefs.length - 1
        else return
        event.preventDefault()
        const nextId = tabDefs[next].id
        setActiveTab(nextId)
        document.getElementById(`dsh-weknora-tab-${nextId}`)?.focus()
      }
      const tabBar = h('div', {
        className: 'dsh-weknora-tabs', role: 'tablist', 'aria-label': t('adminTabsLabel'),
      }, tabDefs.map((tab, index) => h('button', {
        key: tab.id, id: `dsh-weknora-tab-${tab.id}`, type: 'button', role: 'tab',
        className: `dsh-weknora-tab${activeTab === tab.id ? ' is-active' : ''}`,
        'aria-selected': activeTab === tab.id,
        'aria-controls': `dsh-weknora-panel-${tab.id}`,
        tabIndex: activeTab === tab.id ? 0 : -1,
        onClick: () => setActiveTab(tab.id),
        onKeyDown: (event) => handleTabKey(event, index),
      }, t(tab.label), tab.badge
        ? h('span', { className: `dsh-weknora-tab-badge${tab.warn ? ' is-warn' : ''}` }, tab.badge)
        : null)))

      const panelProps = (id) => ({
        role: 'tabpanel', id: `dsh-weknora-panel-${id}`, 'aria-labelledby': `dsh-weknora-tab-${id}`,
        className: 'dsh-weknora-panel',
      })
      const panelHead = (titleKey, descKey) => h('div', { className: 'dsh-weknora-panel-head' },
        h('h4', { className: 'dsh-weknora-panel-title' }, t(titleKey)),
        h('p', { className: 'dsh-weknora-panel-desc' }, t(descKey)))

      const managedSection = ownerReady && (!hasManualKey || manualSwitchOpen)
        ? h('section', { className: 'dsh-weknora-subsection' },
            h('div', { className: 'dsh-weknora-subsection-title-row' },
              h('h4', { className: 'dsh-weknora-subsection-title' }, t('adminManagedTitle')),
              managedCredential ? h('span', { className: 'dsh-weknora-admin-pill is-good' }, t('adminManagedActive')) : null),
            managedCredential
              ? h('div', { className: 'dsh-weknora-admin-identity' },
                  h('span', null, t('adminManagedKeyName'), h('strong', null, settings.managed?.name || '—')),
                  h('span', null, t('adminManagedWorkspace'), h('strong', null, settings.managed?.workspaceName || '—')))
              : null,
            h('p', { className: 'dsh-weknora-admin-desc' }, t('adminManagedDesc')),
            hasManualKey ? h('p', { className: 'dsh-weknora-admin-note' }, t('adminSwitchToManagedNote')) : null,
            h('details', { className: 'dsh-weknora-managed-details' },
              h('summary', null, t('adminManagedDetails')),
              h('p', { className: 'dsh-weknora-admin-note' },
                t(form.control === true || managedFullAccess ? 'adminControlScope' : 'adminManagedScope')),
              h('p', { className: 'dsh-weknora-admin-note' }, t('adminManagedKbHint')),
              managedCredential ? h('p', { className: 'dsh-weknora-admin-note' }, t('adminRotateHint')) : null),
            !form.enabled ? statusMessage('warning', 'adminNeedEnable') : null,
            h('div', { style: { marginTop: '12px' } },
              h('label', { className: 'dsh-weknora-admin-check' },
                h('input', {
                  type: 'checkbox', checked: confirmManaged, disabled: locked,
                  onChange: (event) => setConfirmManaged(event?.target?.checked === true),
                }),
                h('span', null, t(form.control === true ? 'adminControlConfirm'
                  : form.management === true ? 'adminConfirmManagement' : 'adminConfirm')))),
            h('div', { className: 'dsh-weknora-admin-actions' },
              h('button', {
                type: 'button', className: 'dsh-weknora-config-save',
                disabled: locked || !confirmManaged || !provisionReady,
                onClick: authorize,
              }, t(busy === 'authorize' ? 'adminAuthorizing'
                : managedCredential ? 'adminReauthorize' : 'adminAuthorize'))),
            managedCredential
              ? h('details', { className: 'dsh-weknora-danger-zone' },
                  h('summary', null, t('adminRevokeSummary')),
                  h('div', { className: 'dsh-weknora-admin-stack' },
                    h('label', { className: 'dsh-weknora-admin-check' },
                      h('input', {
                        type: 'checkbox', checked: confirmRevoke, disabled: locked,
                        onChange: (event) => setConfirmRevoke(event?.target?.checked === true),
                      }),
                      h('span', null, t('adminRevokeConfirm'))),
                    h('p', { className: 'dsh-weknora-admin-note' }, t('adminRevokeOnly')),
                    h('div', { className: 'dsh-weknora-admin-actions' },
                      h('button', {
                        type: 'button', className: 'dsh-weknora-config-save is-danger',
                        disabled: locked || !confirmRevoke, onClick: revoke,
                      }, t(busy === 'revoke' ? 'adminRevoking' : 'adminRevoke')))))
              : null)
        : null

      const manualBody = h(React.Fragment, null,
        h('div', { className: 'dsh-weknora-subsection-title-row' },
          h('h4', { className: 'dsh-weknora-subsection-title' }, t('adminManualTitle')),
          !manualForced
            ? h('button', {
                type: 'button', className: 'dsh-weknora-link-button', disabled: locked,
                onClick: () => setManualOpen(false),
              }, t('adminManualHide'))
            : null),
        h('p', { className: 'dsh-weknora-admin-desc' }, t('adminManualDesc')),
        h('div', { className: 'dsh-weknora-admin-stack' },
          h('div', null, h('span', {
            className: `dsh-weknora-admin-pill ${settings.credentialSaved ? 'is-good' : 'is-warn'}`,
          }, t(managedCredential ? 'adminCredentialManaged'
            : settings.credentialSaved ? 'adminCredentialSaved' : 'adminCredentialMissing'))),
          h('div', { className: 'dsh-weknora-config-field' },
            h('label', { className: 'dsh-weknora-config-label', htmlFor: 'dsh-weknora-config-key' }, t('adminKeyLabel')),
            h('input', {
              id: 'dsh-weknora-config-key', name: 'weknora-api-key', type: 'password',
              className: 'dsh-weknora-config-input', value: form.apiKey,
              placeholder: t(managedCredential ? 'adminKeyPlaceholderManaged'
                : settings.credentialSaved ? 'adminKeyPlaceholderSaved' : 'adminKeyPlaceholder'),
              disabled: locked || managedCredential, autoComplete: 'new-password', spellCheck: false,
              onChange: (event) => update({ apiKey: event?.target?.value ?? '', clearCredential: false }),
            }),
            h('p', { className: 'dsh-weknora-config-hint' }, t('adminKeyHint'))),
          !managedCredential && settings.credentialSaved
            ? h('label', { className: 'dsh-weknora-admin-check' },
                h('input', {
                  type: 'checkbox', checked: form.clearCredential,
                  disabled: locked || form.apiKey.trim() !== '',
                  onChange: (event) => {
                    update({ clearCredential: event?.target?.checked === true })
                    setConfirmManaged(false)
                  },
                }),
                h('span', null, t('adminClear')))
            : null))

      const manualPanel = showManual
        ? h('section', {
            className: ownerReady && !hasManualKey ? 'dsh-weknora-subsection' : 'dsh-weknora-manual-panel',
          }, manualBody)
        : h('div', { className: 'dsh-weknora-admin-actions', style: { marginTop: '8px' } },
            h('button', {
              type: 'button', className: 'dsh-weknora-link-button', disabled: locked,
              onClick: () => setManualOpen(true),
            }, t('adminManualShow')))

      const connectionPanel = h('div', panelProps('connection'),
        panelHead('adminTabConnection', 'adminSectionConnectionDesc'),
        !session.authenticated
          ? h('div', { className: 'dsh-weknora-subsection' },
              h('h4', { className: 'dsh-weknora-subsection-title' }, t('adminSignedOut')),
              h('p', { className: 'dsh-weknora-admin-desc' }, t('adminSignedOutHint')),
              h('div', { className: 'dsh-weknora-admin-actions' },
                h('button', {
                  type: 'button', className: 'dsh-weknora-config-save is-secondary is-small',
                  disabled: locked || dirty,
                  title: dirty ? t('adminTestDirtyHint') : undefined,
                  onClick: recheck,
                }, t(busy === 'check' ? 'adminTesting' : 'adminRecheck'))))
          : h(React.Fragment, null,
              h('div', { className: 'dsh-weknora-subsection' },
                identity,
                !authenticatedWorkspace ? statusMessage('warning', 'adminNoWorkspace')
                  : !ownerReady && !hasManualKey ? statusMessage('warning', 'adminNeedOwner') : null,
                hasManualKey ? statusMessage('warning', 'adminManualPresent') : null,
                hasManualKey && ownerReady
                  ? h('div', { className: 'dsh-weknora-admin-actions', style: { marginTop: '10px' } },
                      h('button', {
                        type: 'button', className: 'dsh-weknora-config-save is-secondary is-small',
                        'aria-expanded': manualSwitchOpen,
                        disabled: locked || dirty,
                        title: dirty ? t('adminSwitchDirtyHint') : undefined,
                        onClick: () => {
                          setManualSwitchOpen((open) => !open)
                          setConfirmManaged(false)
                        },
                      }, t(manualSwitchOpen ? 'adminSwitchCancel' : 'adminSwitchToManaged')))
                  : null),
              managedSection),
        manualPanel)

      const filterText = kbFilter.trim().toLowerCase()
      const filteredVisible = filterText
        ? visibleBases.filter((base) => [base.name, base.id, base.description, base.type]
            .some((value) => String(value || '').toLowerCase().includes(filterText)))
        : visibleBases
      const scopeRows = [
        ...filteredVisible.map((base) => ({ ...base, unknown: false })),
        ...hiddenSelected.map((id) => ({ id, name: '', description: '', type: '', unknown: true })),
      ]
      const kbList = scopeRows.length > 0
        ? h('div', { className: 'dsh-weknora-kb-list', role: 'group', 'aria-label': t('adminKbLabel') },
            filterText && filteredVisible.length === 0
              ? h('p', { className: 'dsh-weknora-admin-note', style: { margin: '0 0 6px' } }, t('adminKbNoMatch'))
              : null,
            scopeRows.map((base) => {
              const inputId = `dsh-weknora-kb-${base.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
              return h('div', { className: 'dsh-weknora-kb-item', key: base.id },
                h('input', {
                  id: inputId, type: 'checkbox', checked: form.knowledgeBaseIds.includes(base.id), disabled: locked,
                  onChange: (event) => toggleBase(base.id, event?.target?.checked === true),
                }),
                h('label', { className: 'dsh-weknora-kb-copy', htmlFor: inputId },
                  h('span', { className: 'dsh-weknora-kb-name' }, base.unknown ? t('adminUnknownKb') : base.name || base.id),
                  h('span', { className: 'dsh-weknora-kb-meta' },
                    base.unknown ? base.id : `${base.type || 'document'}${base.description ? ` · ${base.description}` : ''}`)))
            }))
        : h('p', { className: 'dsh-weknora-admin-note' }, t(visibleBases.length > 0
            ? 'adminKbNoMatch' : authenticatedWorkspace ? 'adminKbNone' : 'adminKbLoading'))
      const kbCountText = form.knowledgeBaseIds.length === 0
        ? t('adminKbAllCount').replace('{visible}', String(visibleBases.length))
        : t('adminKbCount')
            .replace('{selected}', String(form.knowledgeBaseIds.length))
            .replace('{visible}', String(visibleBases.length))

      function bindingEditor(kind) {
        const projects = kind === 'projects'
        const entries = form.scope?.[kind] || []
        const heading = (index) => t(projects ? 'adminProjectItem' : 'adminSessionItem').replace('{n}', String(index + 1))
        const cards = entries.map((entry, index) => {
          const selected = entry.knowledgeBaseIds || []
          const hidden = selected.filter((id) => !knownIds.has(id))
          const rows = [...visibleBases, ...hidden.map((id) => ({ id, name: '', description: '', type: '', unknown: true }))]
          const fieldKey = projects ? 'path' : 'sessionId'
          const prefix = `dsh-weknora-binding-${kind}-${index}`
          const bases = rows.length > 0
            ? h('div', {
                className: 'dsh-weknora-kb-list', role: 'group',
                'aria-label': t(projects ? 'adminProjectKb' : 'adminSessionKb'),
              }, rows.map((base) => {
                const inputId = `${prefix}-${base.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`
                return h('div', { className: 'dsh-weknora-kb-item', key: base.id },
                  h('input', {
                    id: inputId, type: 'checkbox', checked: selected.includes(base.id), disabled: locked,
                    onChange: (event) => toggleBindingBase(kind, index, base.id, event?.target?.checked === true),
                  }),
                  h('label', { className: 'dsh-weknora-kb-copy', htmlFor: inputId },
                    h('span', { className: 'dsh-weknora-kb-name' }, base.unknown ? t('adminUnknownKb') : base.name || base.id),
                    h('span', { className: 'dsh-weknora-kb-meta' },
                      base.unknown ? base.id : `${base.type || 'document'}${base.description ? ` · ${base.description}` : ''}`)))
              }))
            : h('p', { className: 'dsh-weknora-admin-note' }, t('adminKbNone'))
          const scopeSummary = selected.length > 0
            ? t('adminBindingOverride').replace('{n}', String(selected.length))
            : t('adminBindingInherit')
          return h('div', { className: 'dsh-weknora-binding', key: `${kind}-${index}` },
            h('div', { className: 'dsh-weknora-binding-head' },
              h('strong', { className: 'dsh-weknora-binding-title' }, heading(index)),
              h('button', {
                type: 'button', className: 'dsh-weknora-config-save is-secondary is-small', disabled: locked,
                onClick: () => removeBinding(kind, index),
              }, t(projects ? 'adminProjectRemove' : 'adminSessionRemove'))),
            h('div', { className: 'dsh-weknora-admin-grid' },
              h('div', { className: 'dsh-weknora-config-field' },
                h('label', { className: 'dsh-weknora-config-label', htmlFor: `${prefix}-${fieldKey}` },
                  t(projects ? 'adminProjectPath' : 'adminSessionId')),
                h('input', {
                  id: `${prefix}-${fieldKey}`, type: 'text', className: 'dsh-weknora-config-input',
                  value: entry[fieldKey], disabled: locked, autoComplete: 'off', spellCheck: false,
                  placeholder: projects ? 'C:\\Users\\you\\Code\\my-project' : 'session-id',
                  onChange: (event) => updateBinding(kind, index, { [fieldKey]: event?.target?.value ?? '' }),
                })),
              h('div', { className: 'dsh-weknora-config-field' },
                h('label', { className: 'dsh-weknora-config-label', htmlFor: `${prefix}-label` }, t('adminProjectLabel')),
                h('input', {
                  id: `${prefix}-label`, type: 'text', className: 'dsh-weknora-config-input',
                  value: entry.label, disabled: locked, autoComplete: 'off', spellCheck: false, maxLength: 80,
                  onChange: (event) => updateBinding(kind, index, { label: event?.target?.value ?? '' }),
                }))),
            h('details', { className: 'dsh-weknora-binding-scope' },
              h('summary', null, scopeSummary),
              h('fieldset', { className: 'dsh-weknora-admin-fieldset' },
                h('legend', null, t('adminBindingKbLabel')),
                selected.length > 0
                  ? h('div', { className: 'dsh-weknora-kb-actions' },
                      h('button', {
                        type: 'button', className: 'dsh-weknora-link-button', disabled: locked,
                        onClick: () => updateBinding(kind, index, { knowledgeBaseIds: [] }),
                      }, t('adminBindingResetKb')))
                  : null,
                bases)),
            h('p', { className: 'dsh-weknora-admin-note' }, t(projects ? 'adminProjectHint' : 'adminSessionHint')))
        })
        return h('div', { className: 'dsh-weknora-bindings' },
          h('h5', { className: 'dsh-weknora-binding-section-title' }, t(projects ? 'adminProjectTitle' : 'adminSessionTitle')),
          cards.length > 0 ? cards
            : h('p', { className: 'dsh-weknora-admin-note' }, t(projects ? 'adminProjectEmpty' : 'adminSessionEmpty')),
          h('div', { className: 'dsh-weknora-admin-actions' },
            h('button', {
              type: 'button', className: 'dsh-weknora-config-save is-secondary is-small',
              disabled: locked || entries.length >= 100, onClick: () => addBinding(kind),
            }, t(projects ? 'adminProjectAdd' : 'adminSessionAdd'))))
      }

      const scopePanel = h('div', panelProps('scope'),
        panelHead('adminTabScope', 'adminSectionScopeDesc'),
        h('div', { className: 'dsh-weknora-subsection' },
          h('div', { className: 'dsh-weknora-subsection-title-row' },
            h('h5', { className: 'dsh-weknora-subsection-title' }, t('adminKbLabel')),
            h('span', { className: 'dsh-weknora-admin-pill' }, scopeValue)),
          h('p', { className: 'dsh-weknora-admin-note', style: { marginTop: 0 } }, t('adminKbHint')),
          visibleBases.length > 0 || hiddenSelected.length > 0
            ? h('div', { className: 'dsh-weknora-tools-bar' },
                h('input', {
                  type: 'search', id: 'dsh-weknora-kb-filter', className: 'dsh-weknora-config-input',
                  value: kbFilter, disabled: locked || visibleBases.length === 0,
                  placeholder: t('adminKbFilterPlaceholder'), 'aria-label': t('adminKbFilter'),
                  autoComplete: 'off', spellCheck: false,
                  onChange: (event) => setKbFilter(event?.target?.value ?? ''),
                }),
                h('button', {
                  type: 'button', className: 'dsh-weknora-link-button',
                  disabled: locked || filteredVisible.length === 0,
                  onClick: () => selectBases(filteredVisible.map((base) => base.id)),
                }, t('adminKbSelectVisible')),
                h('button', {
                  type: 'button', className: 'dsh-weknora-link-button',
                  disabled: locked || form.knowledgeBaseIds.length === 0, onClick: allowAllBases,
                }, t('adminKbAllowAll')))
            : null,
          kbList,
          hiddenSelected.length > 0
            ? h('p', { className: 'dsh-weknora-admin-note' },
                t('adminKbHidden').replace('{n}', String(hiddenSelected.length)))
            : null,
          h('p', { className: 'dsh-weknora-admin-note' },
            visibleBases.length > 0 ? kbCountText : t('adminNoKbSelected'))),
        h('div', { className: 'dsh-weknora-subsection' },
          h('h5', { className: 'dsh-weknora-subsection-title' }, t('adminWikiTitle')),
          h('p', { className: 'dsh-weknora-admin-desc' }, t('adminWikiDesc')),
          h('p', { className: 'dsh-weknora-admin-note' }, t('adminScopeEffective')),
          bindingEditor('projects'),
          bindingEditor('sessions')))

      const capability = (suffix, descKey) => {
        const toolName = `${form.toolPrefix || 'weknora'}_${suffix}`
        return h('div', { className: 'dsh-weknora-capability' },
          h('code', { className: 'dsh-weknora-code' }, toolName),
          h('span', { className: 'dsh-weknora-capability-desc' }, t(descKey)))
      }
      const extraToolHint = controlToolsEnabled ? 'adminControlToolsHint'
        : managementToolsEnabled ? 'adminToolsManagementHint' : null
      const capabilitiesPanel = h('div', panelProps('capabilities'),
        panelHead('adminTabCapabilities', 'adminSectionCapabilitiesDesc'),
        h('label', { className: 'dsh-weknora-toggle-card is-primary' },
          h('input', {
            type: 'checkbox', checked: form.enabled, disabled: locked,
            onChange: (event) => {
              update({ enabled: event?.target?.checked === true })
              setConfirmManaged(false)
            },
          }),
          h('span', { className: 'dsh-weknora-toggle-copy' },
            h('span', { className: 'dsh-weknora-toggle-title' }, t('adminEnabled')),
            h('span', { className: 'dsh-weknora-toggle-hint' }, t('adminEnabledHint')))),
        !settings.credentialSaved && !form.apiKey.trim()
          ? statusMessage('warning', 'adminNoCredential') : null,
        h('div', { className: 'dsh-weknora-subsection' },
          h('h5', { className: 'dsh-weknora-subsection-title' }, t('adminFixedToolsLabel')),
          h('div', { className: 'dsh-weknora-capability-list' },
            capability('search', 'adminToolSearchDesc'),
            capability('read_document', 'adminToolReadDesc'),
            capability('list_knowledge_bases', 'adminToolListDesc'),
            capability('list_documents', 'adminToolDocumentsDesc')),
          extraToolHint ? h('p', { className: 'dsh-weknora-admin-note' }, t(extraToolHint)) : null),
        h('div', { className: 'dsh-weknora-subsection' },
          h('label', { className: 'dsh-weknora-toggle-card' },
            h('input', {
              type: 'checkbox', checked: form.management === true, disabled: locked,
              onChange: (event) => {
                update({ management: event?.target?.checked === true })
                setConfirmManaged(false)
              },
            }),
            h('span', { className: 'dsh-weknora-toggle-copy' },
              h('span', { className: 'dsh-weknora-toggle-title' }, t('adminManagementLabel')),
              h('span', { className: 'dsh-weknora-toggle-hint' }, t('adminManagementHint')))),
          form.management === true && !managedCredential
            ? h('p', { className: 'dsh-weknora-admin-note' }, t('adminManagementManualHint')) : null,
          managedCredential
            ? h('p', { className: 'dsh-weknora-admin-note' },
                t(managedHasManagement ? 'adminManagementScopeWrite' : 'adminManagementScopeRead')) : null,
          managementSyncNeeded ? statusMessage('warning', 'adminManagementSync') : null),
        h('details', {
          className: `dsh-weknora-high-risk${form.control === true || controlSyncNeeded ? '' : ' is-idle'}`,
          open: controlOpen,
          onToggle: (event) => setControlOpen(Boolean(event?.currentTarget?.open)),
        },
          h('summary', null, t('adminHighRiskSummary'),
            h('span', {
              className: `dsh-weknora-admin-pill${form.control === true ? ' is-bad' : ''}`,
            }, t(form.control === true ? 'adminHighRiskOn' : 'adminHighRiskOff'))),
          h('p', { className: 'dsh-weknora-admin-note', style: { marginTop: 0 } }, t('adminHighRiskHint')),
          h('label', { className: 'dsh-weknora-admin-check' },
            h('input', {
              type: 'checkbox', checked: form.control === true, disabled: locked,
              onChange: (event) => {
                update({ control: event?.target?.checked === true })
                setConfirmManaged(false)
              },
            }),
            h('span', null, t('adminControlLabel'))),
          h('p', { className: 'dsh-weknora-admin-note' }, t('adminControlHint')),
          form.control === true && !managedCredential
            ? h('p', { className: 'dsh-weknora-admin-note' }, t('adminControlManualHint')) : null,
          controlSyncNeeded
            ? statusMessage('warning', managedFullAccess && form.control !== true ? 'adminControlSyncDown' : 'adminControlSyncAuth')
            : null),
        h('details', { className: 'dsh-weknora-info-disclosure' },
          h('summary', null, t('adminAgentTitle')),
          h('p', { className: 'dsh-weknora-admin-desc' }, t('adminAgentDesc')),
          h('p', { className: 'dsh-weknora-admin-note' }, t('adminAutoHint'))))

      const upstreamLocked = locked || managedCredential
      const derivedBaseUrl = deriveAutoBaseUrl(form.upstream)
      const hasLegacyAddressOverrides = String(form.baseUrl || '').trim() !== ''
        || String(form.linkBaseUrl || '').trim() !== ''
      const advancedPanel = h('div', panelProps('advanced'),
        panelHead('adminTabAdvanced', 'adminSectionAdvancedDesc'),
        h('div', { className: 'dsh-weknora-subsection' },
          h('h5', { className: 'dsh-weknora-subsection-title' }, t('adminAdvancedFrontendTitle')),
          h('div', { className: 'dsh-weknora-config-field' },
            h('label', { className: 'dsh-weknora-config-label', htmlFor: 'dsh-weknora-config-upstream' }, t('adminUpstreamLabel')),
            h('input', {
              id: 'dsh-weknora-config-upstream', name: 'upstream', type: 'text', inputMode: 'url',
              className: 'dsh-weknora-config-input', value: form.upstream,
              placeholder: t('configPlaceholder'), disabled: upstreamLocked,
              spellCheck: false, autoComplete: 'off', autoCapitalize: 'off',
              onChange: (event) => {
                const upstream = event?.target?.value ?? ''
                // Changing the single editable front-end address must not
                // leave stale legacy overrides behind: clear both so the API
                // and citation source automatically follow the new address.
                update({ upstream, baseUrl: '', linkBaseUrl: '' })
              },
            }),
            h('p', { className: 'dsh-weknora-config-hint' }, t('adminUpstreamHint')),
            managedCredential
              ? h('p', { className: 'dsh-weknora-admin-note' }, t('configManagedLocked')) : null,
            snapshot.upstreamUrl
              ? h('p', { className: 'dsh-weknora-effective-url' },
                  t('adminUpstreamEffective').replace('{url}', () => snapshot.upstreamUrl))
              : null,
            h('p', { className: 'dsh-weknora-effective-url' },
              derivedBaseUrl
                ? t('adminDerivedApi').replace('{url}', () => derivedBaseUrl)
                : t('adminDerivedApiPending')),
            h('p', { className: 'dsh-weknora-link-mode' }, t('adminDerivedCitation')),
            hasLegacyAddressOverrides
              ? h('div', { className: 'dsh-weknora-legacy-overrides' },
                  h('p', { className: 'dsh-weknora-admin-note' }, t('adminLegacyOverrides')),
                  h('button', {
                    type: 'button', className: 'dsh-weknora-config-save is-secondary',
                    disabled: locked,
                    onClick: () => update({ baseUrl: '', linkBaseUrl: '' }),
                  }, t('adminLegacyReset')))
              : null)),
        h('div', { className: 'dsh-weknora-subsection' },
          h('h5', { className: 'dsh-weknora-subsection-title' }, t('adminAdvancedLimitsTitle')),
          h('div', { className: 'dsh-weknora-admin-grid' },
            numericField('dsh-weknora-max-results', 'adminMaxResults', form.maxResults, (value) => updateNumber('maxResults', value)),
            numericField('dsh-weknora-max-chunk', 'adminMaxChunk', form.maxChunkChars, (value) => updateNumber('maxChunkChars', value)),
            numericField('dsh-weknora-wiki-read', 'adminWikiMax', form.maxReadChars, (value) => updateNumber('maxReadChars', value)),
            numericField('dsh-weknora-req-timeout', 'adminReqTimeout', form.requestTimeoutMs, (value) => updateNumber('requestTimeoutMs', value)))),
        h('div', { className: 'dsh-weknora-subsection' },
          h('h5', { className: 'dsh-weknora-subsection-title' }, t('adminAdvancedToolTitle')),
          h('div', { className: 'dsh-weknora-admin-grid' },
            numericField('dsh-weknora-tool-prefix', 'adminPrefix', form.toolPrefix,
              (value) => update({ toolPrefix: value }), { inputMode: 'text' }),
            numericField('dsh-weknora-tenant-id', 'adminTenantId', form.tenantId,
              (value) => update({ tenantId: value })))),
        )

      return h('section', { className: 'dsh-weknora-admin', 'aria-label': t('adminStatusTitle') },
        h('style', { dangerouslySetInnerHTML: { __html: CONFIG_CSS } }),
        summary,
        tabBar,
        activeTab === 'connection' ? connectionPanel
          : activeTab === 'capabilities' ? capabilitiesPanel
            : activeTab === 'scope' ? scopePanel : advancedPanel,
        dirty || message
          ? h('div', { className: 'dsh-weknora-savebar' },
              h('div', { className: 'dsh-weknora-savebar-main' },
                h('div', { className: 'dsh-weknora-savebar-copy' },
                  h('span', { className: `dsh-weknora-savebar-title${dirty ? ' is-dirty' : ''}` },
                    t(dirty ? 'adminDirtyTitle' : 'adminSavedState')),
                  h('span', { className: 'dsh-weknora-savebar-hint' },
                    dirty ? t('adminDirtyHint') : t('configReloadHint'))),
                h('div', { className: 'dsh-weknora-savebar-actions' },
                  h('button', {
                    type: 'button', className: 'dsh-weknora-config-save is-secondary',
                    disabled: locked || !dirty, onClick: discard,
                  }, t('adminDiscard')),
                  h('button', {
                    type: 'button', className: 'dsh-weknora-config-save',
                    disabled: locked || !dirty, onClick: save,
                  }, t(busy === 'save' ? 'adminSaving' : 'adminSave')))),
              notice())
          : null)
    }


    async function requestTurn(sessionId, operation, data = {}) {
      const response = await fetch(CONFIG_PATH, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json', 'x-dsh-weknora-ui-config': 'set' },
        body: JSON.stringify({ ...data, action: 'turn', sessionId, operation }),
      })
      const result = await response.json()
      if (!response.ok || !result.ok) throw new Error('turn_request_failed')
      return result
    }

    function KnowledgeDock({ knowledgeSession, useDocumentPortal }) {
      return h(TurnPicker, { key: knowledgeSession, sessionId: knowledgeSession, useDocumentPortal })
    }

    function TurnPicker({ sessionId, useDocumentPortal }) {
      const [, forceLocale] = React.useReducer(n => n + 1, 0)
      React.useEffect(() => subscribeLocale(() => forceLocale()), [])
      const [state, setState] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [bases, setBases] = React.useState([])
      const [docs, setDocs] = React.useState(null)
      const [keyword, setKeyword] = React.useState('')
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(false)
      const rootRef = React.useRef(null)
      const triggerRef = React.useRef(null)
      const panelRef = React.useRef(null)
      const panelId = 'wk-turn-' + String(React.useId()).replace(/[^\w-]/g, '')
      const anchorName = '--' + panelId
        // Use DSH's root-provided document portal, just like the native composer
        // controls. The portal is outside .wk-turn, so every panel rule below must
        // be rooted at .wk-turn-panel rather than scoped to the trigger wrapper.
        const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      const draftOpen = !!draft
      React.useEffect(() => {
        if (!draftOpen) return
        // Focus the dialog itself first: its controls can still be loading.
        // One Tab then lands on the first ready control inside the surface.
        panelRef.current?.focus({ preventScroll: true })
      }, [draftOpen])
      React.useEffect(() => {
        if (!draftOpen) return
        const dismissOutside = event => {
          if (busy) return
          if (rootRef.current?.contains(event.target) || panelRef.current?.contains(event.target)) return
          setDraft(null)
        }
        const dismissWithEscape = event => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          if (busy) return
          setDraft(null)
          triggerRef.current?.focus()
        }
        document.addEventListener('pointerdown', dismissOutside, true)
        document.addEventListener('keydown', dismissWithEscape, true)
        return () => {
          document.removeEventListener('pointerdown', dismissOutside, true)
          document.removeEventListener('keydown', dismissWithEscape, true)
        }
      }, [draftOpen, busy])
      React.useEffect(() => {
        if (!sessionId || draft || busy) return
        let alive = true
        let timer
        let failures = 0
        let seen = false
        const refresh = async () => {
          let next
          try {
            next = await requestTurn(sessionId, 'status')
            if (!alive) return
            failures = 0
            seen = true
            setState(next)
            setError(false)
          } catch {
            if (!alive) return
            failures += 1
            if (seen) setError(true)
            // The old host returns 503 here: retry briefly, then stay hidden.
            // Once visible, keep retrying so a transient failure never makes
            // the knowledge controls disappear for the rest of the session.
            if (seen || failures <= 3) {
              timer = setTimeout(refresh, Math.min(seen ? 8000 : 4000, 600 * (2 ** Math.min(failures - 1, 4))))
            }
            return
          }
          const busyTurn = next.pending.mode !== 'auto' || !!next.pending.knowledgeBaseIds.length || !!next.active
          if (alive && busyTurn) timer = setTimeout(refresh, 1600)
        }
        refresh()
        return () => { alive = false; clearTimeout(timer) }
      }, [sessionId, draft, busy])
      if (!state) return null
      const run = async (fn) => {
        setBusy(true)
        setError(false)
        try { await fn() } catch { setError(true) } finally { setBusy(false) }
      }
      const open = () => {
        setDraft(state.pending)
        setBases([])
        setDocs(null)
        setKeyword('')
        run(async () => {
          const result = await requestTurn(sessionId, 'choices')
          setState(result)
          setDraft(result.pending)
          setBases(result.bases)
        })
      }
      const save = () => run(async () => {
        setState(await requestTurn(sessionId, 'set', draft))
        setDraft(null)
        triggerRef.current?.focus()
      })
      const lookup = () => run(async () => {
        const result = await requestTurn(sessionId, 'documents', { knowledgeBaseId: draft.knowledgeBaseIds[0], keyword })
        setDocs(result.documents)
      })
      const active = state.active || state.pending
      const ids = active.knowledgeBaseIds.length ? active.knowledgeBaseIds : state.scope.knowledgeBaseIds
      const names = ids.map(id => bases.find(b => b.id === id)?.name).filter(Boolean)
      const label = names.length === ids.length && ids.length > 0 && ids.length <= 2 ? names.join('、')
        : ids.length ? t('adminOverviewKbCount').replace('{n}', String(ids.length)) : t('adminOverviewAllKb')
      const outcome = state.outcome && t('turnResult_' + state.outcome)
      const selected = draft?.knowledgeBaseIds || []
      const mode = draft?.mode
      const canSave = mode !== 'required' || !!draft.query?.trim() || !!draft.knowledgeId
      const accessibleLabel = [t('sidebar'), t('turn_' + active.mode), active.mode === 'off' ? '' : label].filter(Boolean).join(' · ')
      const status = error ? t('turnError') : busy ? t('loading') : outcome || ''
      const explicitScope = active.mode === 'required' || (active.mode === 'auto' && active.knowledgeBaseIds.length > 0)
      const closeDraft = () => {
        setDraft(null)
        triggerRef.current?.focus()
      }
      const setSelection = (knowledgeBaseIds) => {
        setDraft({ ...draft, knowledgeBaseIds, knowledgeId: undefined })
        setDocs(null)
        setKeyword('')
      }
      const button = (text, onClick, props = {}) => h('button', { type: 'button', disabled: busy, onClick, ...props }, text)
      const single = selected.length === 1
      const keepComposerShortcutsOut = event => {
        if (draftOpen) event.stopPropagation()
      }
      const panel = draft ? h('section', {
        ref: panelRef, id: panelId, className: 'wk-turn-panel', role: 'dialog', tabIndex: -1,
        'aria-label': t('turnTitle'), style: { positionAnchor: anchorName },
      },
        h('div', { className: 'wk-turn-row' },
          h('strong', null, t('turnTitle')), h('span', null, t('turnSource_' + state.scope.source))),
        h('div', { className: 'wk-turn-modes' }, ['auto', 'required', 'off'].map(value =>
          button(t('turn_' + value), () => setDraft({ ...draft, mode: value }), { key: value, 'aria-pressed': mode === value }))),
        h('p', null, t('turnHelp_' + mode)),
        mode !== 'off' ? h(React.Fragment, null,
          h('div', { className: 'wk-turn-row' }, h('strong', null, t('adminTabScope')),
            button(t('turnInherit'), () => setSelection([]), { 'aria-pressed': !selected.length })),
          h('div', { className: 'wk-turn-list' },
            bases.map(base => h('label', { key: base.id },
              h('input', { type: 'checkbox', disabled: busy, checked: selected.includes(base.id),
                onChange: event => setSelection(event.target.checked ? [...selected, base.id] : selected.filter(id => id !== base.id)) }),
              h('span', null, base.name || base.id, h('small', null,
                [base.gist || base.description, base.topics?.join(' · '), base.questions?.[0]].filter(Boolean).join(' / '))))),
            !bases.length && !busy ? h('p', null, t('turnEmpty')) : null)) : null,
        mode === 'required' ? h(React.Fragment, null,
          h('input', { type: 'text', maxLength: 300, value: draft.query || '', disabled: busy,
            placeholder: t('turnQuery'), 'aria-label': t('turnQuery'),
            onChange: event => setDraft({ ...draft, query: event.target.value, knowledgeId: undefined }) }),
          single ? h('div', { className: 'wk-turn-row' },
            h('input', { type: 'text', value: keyword, maxLength: 128, placeholder: t('turnFilter'), 'aria-label': t('turnFilter'),
              onChange: event => setKeyword(event.target.value), onKeyDown: event => {
                if (event.key === 'Enter' && !busy) { event.preventDefault(); lookup() }
              } }),
            button(t('turnBrowse'), lookup)) : h('p', null, t('turnSingle')),
          single && (docs || draft.knowledgeId) ? h('select', {
            'aria-label': t('turnBrowse'), disabled: busy, value: draft.knowledgeId || '',
            onChange: event => setDraft({ ...draft, query: '', knowledgeId: event.target.value || undefined }),
          }, h('option', { value: '' }, docs?.length === 0 ? t('turnNoDocs') : t('turnSelect')),
          draft.knowledgeId && !docs?.some(doc => doc.id === draft.knowledgeId)
            ? h('option', { value: draft.knowledgeId }, draft.knowledgeId) : null,
          docs?.map(doc => h('option', { key: doc.id, value: doc.id }, doc.title || doc.id))) : null) : null,
        h('div', { className: 'wk-turn-row wk-end' }, button(t('turnCancel'), closeDraft),
          button(t('turnSave'), save, { className: 'wk-primary', disabled: busy || !canSave }))) : null
      return h(React.Fragment, null,
        h('span', { ref: rootRef, className: 'wk-turn', style: { anchorName }, onKeyDown: keepComposerShortcutsOut },
        h('style', null, TURN_STYLES),
          h('button', {
            ref: triggerRef, type: 'button', className: 'wk-turn-trigger',
            'aria-haspopup': 'dialog', 'aria-expanded': draftOpen, 'aria-controls': draftOpen ? panelId : undefined,
            'aria-label': accessibleLabel, 'aria-busy': busy || undefined,
            title: accessibleLabel + ' · ' + t('turnSource_' + state.scope.source),
            'data-on': explicitScope, 'data-mode': active.mode, 'data-error': error || undefined,
            disabled: busy, onClick: () => draftOpen ? closeDraft() : open(),
          }, h(BookGlyph, { size: 15, key: 'icon' }), h('span', { key: 'label', className: 'wk-turn-label' }, t('sidebar'))),
          h('span', { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true',
            className: 'wk-turn-status' + (error ? ' wk-err' : '') }, status)),
        draft ? (Portal ? h(Portal, { onKeyDown: keepComposerShortcutsOut }, panel) : panel) : null)
    }

    const TURN_STYLES = `
.wk-turn { position:relative; display:inline-flex; align-items:center; flex:none; color:var(--dsw-alias-label-tertiary,inherit); font-family:inherit; font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1px); font-weight:400; line-height:calc(20px + var(--dsh-content-font-delta-secondary,0px)); white-space:nowrap; }
.wk-turn .wk-turn-trigger { display:inline-flex; align-items:center; gap:5px; flex:none; padding:1px 8px; border:none; border-radius:var(--dsw-radius-sm,8px); background:transparent; color:inherit; font:inherit; cursor:pointer; white-space:nowrap; }
.wk-turn .wk-turn-trigger svg { flex:none; }
.wk-turn .wk-turn-trigger[aria-expanded=true] { background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12)); color:var(--dsw-alias-label-secondary,inherit); }
.wk-turn .wk-turn-trigger[data-on=true] { color:var(--dsw-alias-brand-primary,#0c887c); background:color-mix(in srgb,currentColor 11%,transparent); }
.wk-turn .wk-turn-trigger[data-error=true] { color:#cb5537; }
.wk-turn .wk-turn-trigger:focus-visible { outline:2px solid var(--dsw-alias-brand-primary,#0c887c); outline-offset:2px; }
.wk-turn .wk-turn-trigger:disabled { opacity:.55; cursor:default; }
@media (hover:hover) { .wk-turn .wk-turn-trigger:hover { background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12)); color:var(--dsw-alias-label-secondary,inherit); } .wk-turn .wk-turn-trigger[data-on=true]:hover { color:var(--dsw-alias-brand-primary,#0c887c); } }
.wk-turn .wk-turn-status { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
.wk-turn-panel { position:fixed; z-index:1100; box-sizing:border-box; display:grid; gap:10px; width:min(360px,calc(100vw - 24px)); max-width:calc(100vw - 24px); max-height:calc(100dvh - 24px - max(12px,var(--dsh-frame-overlay-top,12px))); overflow-x:hidden; overflow-y:auto; overscroll-behavior:contain; padding:14px; border:0; border-radius:var(--dsw-radius-lg,14px); background:var(--dsw-specific-menu,Canvas); backdrop-filter:var(--dsw-menu-backdrop-filter); box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.22)); color:var(--dsw-alias-label-secondary,inherit); font-family:inherit; font-size:12px; font-weight:400; line-height:18px; text-align:left; white-space:normal; cursor:default; --dsh-scrollbar-thumb:var(--dsw-alias-scrollbar-bg-l2); --dsh-scrollbar-thumb-hover:var(--dsw-alias-scrollbar-hover-l2); position-area:top span-right; margin:max(12px,var(--dsh-frame-overlay-top,12px)) 12px 8px 0; align-self:end; justify-self:start; position-try-fallbacks:flip-block,flip-inline,--wk-turn-window; }
.wk-turn-panel:focus { outline:none; }
@position-try --wk-turn-window { position-area:top span-all; margin:max(12px,var(--dsh-frame-overlay-top,12px)) 12px 8px; align-self:safe end; justify-self:safe end; }
.wk-turn-panel .wk-turn-row { display:flex; align-items:center; gap:8px; min-width:0; }
.wk-turn-panel button,.wk-turn-panel input[type=text],.wk-turn-panel select { color:inherit; background:transparent; border:1px solid color-mix(in srgb,currentColor 14%,transparent); border-radius:var(--dsw-radius-md,8px); font:inherit; font-size:12px; line-height:18px; padding:5px 9px; }
.wk-turn-panel button { cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:5px; white-space:nowrap; }
.wk-turn-panel button:hover,.wk-turn-panel button[aria-pressed=true] { background:color-mix(in srgb,#0d9488 14%,transparent); color:var(--dsw-alias-brand-primary,#0c887c); }
.wk-turn-panel input[type=checkbox] { accent-color:#087c70; }
.wk-turn-panel button:disabled { opacity:.55; cursor:default; }
.wk-turn-panel .wk-turn-modes { display:flex; gap:5px; }
.wk-turn-panel .wk-turn-modes button { flex:1; }
.wk-turn-panel strong { color:var(--dsw-alias-label-primary,inherit); font-weight:600; }
.wk-turn-panel small,.wk-turn-panel p { display:block; color:var(--dsw-alias-label-tertiary,inherit); font-size:11px; line-height:16px; margin:0; }
.wk-turn-panel .wk-turn-list { max-height:132px; overflow:auto; }
.wk-turn-panel label { display:flex; align-items:start; gap:6px; padding:5px 0; overflow-wrap:anywhere; cursor:pointer; }
.wk-turn-panel input[type=text],.wk-turn-panel select { width:100%; min-width:0; box-sizing:border-box; }
.wk-turn-panel input[type=text]::placeholder { color:var(--dsw-alias-label-tertiary,inherit); opacity:1; }
.wk-turn-panel .wk-end { justify-content:flex-end; }
.wk-turn-panel button.wk-primary { color:#fff; background:#087c70; border-color:#087c70; }
.wk-turn-panel button.wk-primary:hover { background:#0b8b7e; color:#fff; }
.wk-turn .wk-err { color:#cb5537; }
`

    const api = {
      inject: ['slots', 'locale'],
      apply(ctx) {
        if (!ctx?.slots?.inject || !ctx?.slots?.register) return

        // The locale service is declared in inject, so Cordis provides it
        // before apply(). Keep registration defensive and fall back to the
        // built-in Chinese labels if a host ever exposes a different shape.
        try {
          if (ctx.locale && typeof ctx.locale.register === 'function') {
            ctx.effect(() => {
              const disposers = []
              const offZh = ctx.locale.register(LOCALE_NS, 'zh', ZH)
              const offEn = ctx.locale.register(LOCALE_NS, 'en', EN)
              if (typeof offZh === 'function') disposers.push(offZh)
              if (typeof offEn === 'function') disposers.push(offEn)
              if (typeof ctx.locale.bind === 'function') {
                const bound = ctx.locale.bind(LOCALE_NS)
                translate = (key) => bound(key)
              }
              if (typeof ctx.locale.subscribe === 'function') {
                subscribeLocale = (listener) => ctx.locale.subscribe(listener)
              }
              return () => {
                for (const dispose of disposers) {
                  try { dispose() } catch { /* already gone */ }
                }
                translate = defaultTranslate
                subscribeLocale = () => () => {}
              }
            }, 'dsh-weknora-ui: locale')
          }
        } catch (error) {
          console.error('[dsh-weknora-ui] locale registration failed:', error)
        }

        // A fresh id creates a native global-panel icon; the same id selects
        // the native main-panel key registered below.
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 30,
          label: () => t('sidebar'),
        }, SidebarIcon))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
        }, WeknoraPanel))

        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left', id: 'weknora-turn', order: -100,
          inject: sessionId => ({ knowledgeSession: sessionId }),
        }, KnowledgeDock))

        // Inline settings on this bundle's plugin-manager detail page, next to
        // the enable switch and README rather than in a separate row drawer.
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: 'dsh-weknora-ui',
        }, WeKnoraConfigurator))
      },
    }

    // Keep the browser entry free of test-only properties in production.
    if (window.__DSH_WEKNORA_TEST__ === true) {
      api.__test = {
        buildProxyUrl, normalizeRetrievalSnapshot, retrievalMeta,
        validateFrontendAddress, deriveAutoBaseUrl, CONFIG_SAVE_ERROR_KEYS, ZH, EN,
        normalizeAdminSnapshot, adminFormFromSettings, validateAdminForm, buildAdminRequestPayload, buildAdminSaveRequest, adminErrorKey,
        adminErrorTab, toggleKnowledgeBaseSelection,
      }
    }

    return api
  },
})
