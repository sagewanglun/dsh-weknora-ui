# dsh-weknora-ui

English · [简体中文](./README.md)

Connect shared enterprise knowledge in [WeKnora](https://github.com/Tencent/WeKnora) with coding and research agents in [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/dsh). The plugin provides:

- **Embedded knowledge workspace**: adds a **Knowledge** sidebar entry and loads the native WeKnora interface through an embedded gateway, keeping sign-in, document management, knowledge graphs, and Q&A available.
- **Four read-only tools plus knowledge-base management enabled by default**. Search documents and Wiki, read passages or pages, list knowledge bases and list documents. The two management tools for creating a base and uploading a file are on by default and can be explicitly turned off; every write still requires one-time approval. Generic workspace control stays off by default and requires separate authorization.
- **Better evidence triage and follow-up searches**: one search groups RAG passages by document into evidence cards with source locations and update times. Top-level `facets` summarize only the candidates returned by that invocation, by knowledge base and freshness. The result includes directly callable next steps such as reading evidence, narrowing to a knowledge-base facet, broadening a zero-hit subset within the bound scope, or retrying an identifier query in exact mode. These are suggestions only; the model decides whether another request is worthwhile.
- **Better natural-language recall for a lexical Wiki**: there is still only one `weknora_search` call. The plugin plans a small set of domain terms from a longer question, adds focused Wiki queries, deduplicates pages by knowledge base and slug, then ranks them by title, slug, per-term rank, and repeated matches. Every term shares the invocation's session scope and cancellation signal. This uses no LLM, grants no extra knowledge-base access, and injects nothing into the conversation automatically.
- **Enterprise knowledge stays separate from project-experience memory**: WeKnora owns shared enterprise documents, standards, and Wiki pages; project experience, working history, and personal preferences belong to DSH's own session and memory mechanisms. The plugin does not turn retrieval results into memory or manage memory.
- **Use it directly in conversation, without per-turn switches**. Version 0.13.0 removes the knowledge picker from the composer toolbar. The model retrieves on demand without requiring a mode or source selection, and ordinary turns do not prefetch content.
- **Project and session bindings**. A session binding overrides project and global defaults. Configure bindings in settings or YAML. A deployment can also set a knowledge-base ceiling; tools can read only within the effective scope, and optional model-supplied subsets can narrow it but never widen it.
- **Verifiable, clickable citations**: document results include title, knowledge base, `knowledgeId`, chunk and page information; Wiki results include title, `knowledgeBaseId`, slug, version, status, update time, last edit source, and freshness hints. The Host attaches a trusted `openUrl` to evidence cards, Wiki hits, and read results. **Since 0.10.0, the default click target is a login-free, read-only source page served by this plugin's Host.** The Host reads with the existing retrieval credential under the current scope and never sends that credential or source content to browser scripts. **Since 0.11.3 the settings page has only one editable embedded front-end URL**; the retrieval API and citation content source both follow it automatically, and citations always use the local login-free reader. Only legacy YAML with an explicit `retrieval.linkBaseUrl` still produces official deep links, governed by that site's own sign-in state and permissions. The model links only to complete `openUrl` values returned by tools; without a usable link it falls back to plain-text citations rather than fabricating links.
- **Settings and managed credentials**: manage endpoints, standalone retrieval API, knowledge-base scope, management and full-control switches, credentials, and project/session bindings in the DSH plugin detail page or in YAML. After explicit confirmation by an organization owner, a managed API key can be created or synchronized: management is on by default, so the default grant is `retrieve` + `ingest` + `manage_kbs` with access to all knowledge bases in the organization; turning management off keeps `retrieve` only; `full_access` is granted only when full control is explicitly enabled. Manual API keys are also supported.

> The plugin contacts the configured service for model tool calls, source reads, connection checks and settings actions. Wiki retrieval uses lexical search. Check source documents for applicable versions and exceptions.

## Requirements

- DeepSeek Harness `^0.4.0-rc.1` (`engines.dsh`).
- Node.js `>=20.11`; the runtime bundled with DSH is sufficient.
- A WeKnora deployment reachable from the DSH Host, for example `http://127.0.0.1:80`.
- Document parsing, embeddings, reranking, and indexing must be configured and completed on WeKnora. Connectivity alone does not imply search hits. Wiki search/read uses the same read-only retrieval credential. The plugin no longer registers the official `KnowledgeQA` or resource-reading tools and does not require a Q&A model for them.

## Installation and first use

After publishing to npm:

```sh
dsh plugin --profile web add dsh-weknora-ui
```

Pack locally from source:

```sh
  pnpm pack                       # creates dsh-weknora-ui-0.13.0.tgz; prepack runs checks and tests
  dsh plugin --profile web add ./dsh-weknora-ui-0.13.0.tgz
```

Replace `web` with your actual profile, or install and enable the package in the DSH plugin manager. The package excludes `node_modules`, tests, and local configuration. The runtime dependency `@wxg-prc-cpg/dsh-weknora` is installed by the package manager.

1. Open the component detail page for **Plugins → Installed → WeKnora Knowledge**. First load uses defaults from `cordis.patch.yml`; `WEKNORA_UI_UPSTREAM` can override the initially installed embedded endpoint. The overview at the top shows retrieval status, credential type, tool count, and default scope. **Refresh status** re-reads Host configuration and connection state.
2. Normally keep the default endpoint. To use a different embedded frontend, open **Advanced settings → Embedded workspace → Embedded knowledge workspace URL**, change it, and save. DSH reloads the plugin automatically. This is the only editable address in the settings page. Below it, the retrieval API derived automatically from the address (origin + `/api/v1`) is previewed live, while citation links always use the local embedded gateway's login-free read-only source page whose content source follows this address. No second address or WeKnora sign-in is needed. Legacy `retrieval.baseUrl` / `retrieval.linkBaseUrl` overrides, if present, show a **Restore automatic following** notice; changing the embedded address or saving clears those overrides so they cannot keep pointing at the old service.
3. Open **Knowledge** in the left sidebar and sign in to WeKnora. Then return to plugin settings and use **Connection & credentials → Refresh status** to update identity, knowledge-base list, and authorization hints.
4. Under **Connection & credentials**, choose a credential. Under **Retrieval & capabilities**, enable enterprise knowledge tools. Under **Knowledge scope**, select global knowledge bases and optional local bindings:
   - **Managed setup (recommended; organization owner required)**: the retrieval service must use the same default endpoint as the embedded service. Knowledge-base management is on by default: after confirming the permission change, the Host re-verifies `/auth/me`, then creates or synchronizes the dedicated managed key to `retrieve` + `ingest` + `manage_kbs` with access to all knowledge bases in the current organization (WeKnora requires an empty allowlist for knowledge-base creation). For read-only retrieval, turn off **Allow the model to manage knowledge bases** and confirm before managed setup; the Host then grants only `retrieve` on the configured knowledge-base scope. Turning management off later and confirming also synchronizes the same managed key back to read-only permissions and the configured scope.
   - **Full control** requires `full_access`. Every write requires approval. Generic API access and knowledge-base creation are unavailable when a knowledge scope is set.
   - **Manual API key**: create a key for the intended purpose in the WeKnora console and paste it here. Read-only retrieval needs `retrieve`; because knowledge-base management is on by default, the default purpose also needs `ingest` and `manage_kbs` for the required knowledge bases. For read-only use, first turn management off and save. This path does not require organization-owner identity. The retrieval endpoint follows the embedded front-end URL automatically, and the settings page no longer exposes a separate `baseUrl` input (legacy YAML overrides are cleared when the embedded address changes). When the current user is an organization owner, a manual key is present, and there are no unsaved changes, **Use current sign-in for managed setup** explicitly switches to a managed credential. The old manual key is not revoked automatically; manage it in the WeKnora console as needed.
5. After changing settings, a save bar appears at the bottom. Save and wait for reload to finish. With unsaved changes, **Discard changes** restores the last saved settings and leaving the page prompts for confirmation. The save bar hides when there is no draft or message. In normal conversations, the model then calls tools on its own when internal knowledge is needed: for example, use `weknora_search` to look up standards or API details, then read a document by `knowledgeId` or read a Wiki page using `knowledgeBaseId + slug`.

### Use it directly in conversation (0.13.0)

No per-turn mode or knowledge-base picker is needed. Simply tell the agent what you want, for example, "Look up our company's release standards in the knowledge base and give me the original links," or ask it to upload a specific workspace file you have explicitly chosen. The model calls `weknora_search`, `weknora_read_document` and other tools on demand, then brings sourced excerpts or citations into its reply. This works in any DSH client that exposes tools.

Whether a tool is called is the model's judgment based on the request and evidence gaps. Natural language guides behavior; it does not force an invocation or define a permission boundary. Knowledge scope comes from the configured global scope and project/session bindings, and the model cannot widen it. To stop exposing knowledge tools, disable retrieval or management in settings rather than relying on a per-turn phrase. Version 0.13.0 prefetches no sources, injects no automatic lookup results, and has no per-turn forced-lookup or one-turn disable control. The optional `weknora-research` skill still provides on-demand retrieval, verification and citation guidance.

### Settings sections (0.6.6+)

The older single long form is replaced by a top status overview and four sections. Switching sections keeps unsaved drafts, and credentials remain on the Host only.

| Section | Purpose |
| --- | --- |
| **Connection & credentials** | View current organization identity and managed-key status; enable managed setup or enter a manual API key. High-risk actions such as deletion and revocation are collapsed. |
| **Retrieval & capabilities** | Enable or disable enterprise knowledge tools and see which read-only and management tools will be registered. Knowledge-base management is on by default and can be explicitly turned off. Full control remains off by default in a separate high-risk area that shows when managed-key permissions need synchronization. |
| **Knowledge scope** | Select global knowledge bases (filter by name, add filtered results, or explicitly allow all visible bases), and manage project/session bindings. Each binding's knowledge-base picker is collapsed by default for clearer inheritance and overrides. Removing the last explicitly selected base is blocked to avoid accidentally widening scope to all visible bases. |
| **Advanced settings** | The single embedded front-end URL (with a live preview of the derived retrieval API), result/excerpt/read/timeout limits, tool-name prefix, tenant ID, and recovery from legacy standalone address overrides. |

All four sections support the left/right arrow keys and Home/End for keyboard navigation. Changes to management-related settings prompt you to confirm and synchronize the managed key under **Connection & credentials**. YAML fields remain backward compatible, but the settings page only edits the embedded front-end URL. Saving submits only fields that actually changed and that are not managed by the provisioning flow, so unrelated settings are not overwritten by stale form values. Clearing the manual API endpoint explicitly clears the stored URL, while managed configuration continues to synchronize the embedded frontend URL. Changing the embedded front-end URL also clears legacy standalone retrieval and citation address overrides so both derived endpoints follow the new address.

### The four read-only retrieval tools

Tool names use `retrieval.toolPrefix` (default `weknora`) as their prefix. When retrieval is enabled with a usable credential, the following four tools are always registered and read-only, with no update, delete, or model-Q&A operations. With management enabled by default, the plugin also registers the create-base and upload tools.

| Tool | Behavior and result |
| --- | --- |
| `weknora_search` | Accepts a focused `query` (1–300 characters after trimming), optional `limit` (1–20, defaults to `maxResults`), and an optional `knowledgeBaseIds` subset. Calls WeKnora enterprise-document hybrid search and built-in Wiki search in parallel and separates results by `source: document` and `source: wiki`. Document hits include title, `knowledgeId`, knowledge base, chunk type/order, score, bounded excerpt, optional update time, and freshness. Wiki hits include title, slug, knowledge base, page type, version/status/update time only when the server supplies them, and a bounded summary or matching passage. Every hit carries a `readAction` explaining how to read further. The result contains `outcome` (`found`/`partial`/`empty`), `partial`, per-source `sources`, and `nextActions`. Suggested next steps with callable tool names and JSON arguments appear directly at the end of model-visible text (up to three document reads, three Wiki reads, and retry or query-rewrite suggestions). If a source fails or only some focused Wiki terms fail, `outcome` is `partial`, available hits and warnings are preserved, and partial results must not be treated as "the material does not exist." The tool errors only when both sources fail. With no hits it suggests rewriting the query and not inventing internal material. See the next section for Wiki query expansion, merging, and degradation behavior. |
| `weknora_read_document` | Supply `knowledgeId` and either `chunkId` plus `context` (0–3 neighbours per side) or `page` and `pageSize` for sequential reads. Follow the exact `nextActions` arguments, including `chunkOffset` and Unicode `charOffset`. For Wiki, use `knowledgeBaseId`, `slug` and `offset=nextOffset`. `originals` carries up to three verified documents with read actions. |
| `weknora_list_knowledge_bases` | List visible bases in scope, descriptions and available profile fields. |
| `weknora_list_documents` | Lists documents for `knowledgeBaseId`, with optional `page` (1–10000), `pageSize` (1–100, default 20), `keyword`, and `parseStatus` filters. Returns allowlisted fields such as ID, title, filename/type/size, parse and summary status, pending subtask count, error information, and timestamps, and indicates asynchronous parsing progress and whether more pages exist. |

Every model invocation has its own `exec.signal` and timeout. Document reads first retrieve metadata and verify that the owning knowledge base is in scope before fetching content; Wiki reads verify the target knowledge base as well. External material is always labeled as non-instruction data; content and summary lengths are bounded, and instructions embedded in retrieved material must not be executed.

### Evidence cards, result facets, and actionable suggestions (0.8.0+)

- **Document-grouped evidence**: passages from the same `knowledgeId` are grouped into one evidence card (`D1`, `D2`, …). Each passage keeps a child reference such as `D1.1` or `D1.2`, its ranking score, bounded excerpt, optional source locators, and freshness. Cards carry a document summary, best score, matched-passage count, and verified document metadata. Top-level `evidence` holds the cards; `documents` remains the flattened passage array for existing callers. `counts.documents` counts returned passages, not document cards.
- **Two retrieval strategies**: `weknora_search.retrieval` defaults to `hybrid` (keyword and semantic recall with server-configured reranking). `exact` requests keyword-only retrieval with reranking disabled, useful for error codes, configuration keys, filenames, and other literal clues. `retrieval.requestedMode` and `effectiveMode` record what happened. If an older backend rejects the exact overrides with HTTP 400, the plugin adds a warning and falls back to hybrid; it never claims exact retrieval ran. An LLM does not plan this parameter, and exact mode is not a substitute for reading the original source.
- **Facets describe this result set only**: each `facets.knowledgeBases` entry contains `knowledgeBaseId`, `documents` (evidence-card count), `documentPassages` (passage count), `wiki` (Wiki-page candidate count), and `total`. `facets.sourceTypes` gives matching totals, and `facets.freshness` reports `fresh`, `stale` (more than 180 days old), and `unknown`. These are not full knowledge-base statistics and imply nothing about answer quality or authority.
- **Suggestions are callable and bounded**: `nextActions` and the model-visible "Suggested next steps" first offer reads for up to three document cards and three Wiki pages. Depending on the result they may then suggest `narrow_scope` with the unchanged query and an explicit knowledge-base subset when hits span multiple bases; `broaden_scope` without `knowledgeBaseIds` only when the invocation used a proper subset and returned zero hits; `exact_search` for identifier-like queries in hybrid mode; or `retry`/`refine_query` for partial failures or failed Wiki focused terms. Every suggestion names the tool, JSON arguments, and rationale. Nothing executes automatically and no suggestion exceeds the session/project scope; the agent should still decide whether an extra request is worth making.

### Natural-language Wiki recall and ranked merging

WeKnora enterprise-document search combines keywords and semantic recall, but built-in Wiki search matches literal queries. After the model calls `weknora_search`, the unified entry therefore adds a bounded, Wiki-only expansion:

- The original query always participates first. Local `Intl.Segmenter` tokenization, stop-word filtering, and merging of adjacent domain terms produce up to 10 focused terms; for example, “团队的工作理念有哪些？如何做到文档先行？” yields “文档”, “工作理念”, “文档先行”, and other candidates. No model is called, no synonyms are invented, and the natural-language RAG query is not rewritten.
- The first round searches the original query and up to two distinctive phrases. Additional terms run when title evidence is weak. Wiki batches contain at most 50 bases with four concurrent requests. Partial results identify affected groups. Omit the explicit 50-ID search filter to include the entire active scope.
- Candidate terms are lexical recall probes, not synonym inference. The planner skips pure function words, oversized inputs, and obvious meaningless cross-language joins, but other languages or specialist abbreviations may still benefit from the model repeating the search with an exact 2–6 character domain term.
- Pages from all successful terms are deduplicated by knowledge-base ID plus slug, then ranked by title exact/prefix/substring matches, slug matches, position within each term's results, and repeated hits. Only the first `limit` pages remain. This local lexical heuristic is neither a WeKnora rerank-model score nor a probability that an answer is correct. A merged page keeps at most one summary or matching snippet and records contributing terms in `matchedQueries`.
- `wikiQueries` lists terms with successful responses; `sources.wiki.queries` and `failedQueries` provide per-source diagnostics. If some focused terms fail but usable hits remain, results are preserved and `sources.wiki.status` and top-level `outcome` are `partial` with `partial: true`; warnings list failed terms. This is not evidence that a page does not exist. If failed terms are accompanied only by empty successful batches, the Wiki source is reported as failed rather than as a reliable empty result; a successful other source still yields `partial`. The tool throws only when both sources fail.
- Summaries are recall leads, not proof that a source directly answers the question. `found` or a score only indicates candidates. The model should read the original document or full Wiki page, check version, status, and freshness, and verify against live source code, configuration, tests, or runtime results.

### Knowledge-base management tools (on by default, can be turned off)

`retrieval.management.enabled` defaults to `true`, including when the field is absent. Set it explicitly to `false` to turn management off and keep only the four read-only tools. Enabling management or full control registers two writes, but every creation or upload still requires `allowed-once` from DSH for that call. Rejection, cancellation and missing approval services stop the request; being on by default never performs an automatic write.

| Tool | Behavior and result |
| --- | --- |
| `weknora_create_knowledge_base` | Creates a `document` knowledge base. Required `name` is 1–120 characters; optional `description` is at most 500 characters. Returns an allowlisted projection containing `id`, name, type, description, and creation time. |
| `weknora_upload_document` | Uploads one explicitly user-specified multipart file from the current execution session's workspace to `knowledgeBaseId`. `filePath` may be workspace-relative or an absolute path inside that workspace. Paths outside the workspace, symlink escapes, directories, empty files, and files over 50 MiB are rejected. Returns `knowledgeId`, parse status, and byte count. Parsing is asynchronous and searchability immediately after upload is not promised. |

Management uses the retrieval credential. Managed keys need `retrieve`, `ingest`, `manage_kbs` and workspace-wide authorization. Uploads respect the current scope. Creation requires an unrestricted scope. The server enforces the actual capabilities of a manual key.

### Optional full-control workspace (off by default, high risk)

`retrieval.control.enabled` defaults to `false`. When enabled and saved, one additional `${toolPrefix}_workspace_api` tool (default `weknora_workspace_api`) is registered alongside existing tools, allowing the model to call the WeKnora workspace REST API when needed. It accepts a `path` relative to the API base, optional `method` (GET/POST/PUT/PATCH/DELETE, default GET), `query` for GET/DELETE, and an optional JSON `body` only for POST/PUT/PATCH. The server remains the final authorization boundary. The plugin exposes no arbitrary URL, cross-origin requests, cookies, raw headers, or credential output; the target is pinned to the configured WeKnora API origin.

- Paths cannot be absolute URLs or scheme-relative URLs, and `..` or percent-encoding cannot escape the API root. Account authentication, workspace member/settings, system, and API-key management routes are unavailable. Query strings and JSON request bodies have structural and size limits. JSON responses have sensitive fields such as passwords, tokens, and keys recursively redacted; text and binary results have byte and character limits.
- Managed `full_access` is still authorized only after explicit confirmation by the organization owner in settings. Initial creation or switching from read-only/management synchronizes the same managed key. Turning the switch off and saving removes this plugin's full-control tool but **does not automatically reduce or revoke the remote managed key**. To downgrade the managed key, confirm again in settings and use **Synchronize managed-key permissions** so it follows the current switch. A manual key must be granted `full_access` in the WeKnora console; the plugin cannot prove a manual key's permissions, and an authorization error from the server is the actual failure signal. Settings indicate whether a managed credential is granted, needs reauthorization, or should be downgraded.
- Generic REST operations may delete or overwrite shared resources. They are disabled in scoped sessions because an arbitrary route cannot reliably be attributed to a base. POST, PUT, PATCH and DELETE require a fresh approval for each call.
- Enable only when you truly want the model to operate a shared workspace. To tighten authorization, first turn the switch off and save. Then follow the settings prompt to confirm and synchronize the managed key to lower permissions (or revoke it), and verify the full-control tool disappears. Merely turning the switch off without saving, declining confirmation, or changing a chat permission level does not alter plugin credentials.

### How scope bindings work

1. A non-empty **session binding** wins: it matches the DSH session for the executing model's `agent.id`.
2. Otherwise, the **longest non-empty project path** matching the current session's real working directory is used. Project paths must be absolute. Windows comparisons ignore case and match only at complete directory boundaries; `C:\code\app` does not match `C:\code\app-legacy`.
3. Otherwise global `retrieval.knowledgeBaseIds` applies. If that is also empty, tools may use all knowledge bases visible to the credential.

Empty bindings inherit the next default. A deployment can set `retrieval.allowedKnowledgeBaseIds` as a separate upper bound. The plugin intersects the resolved scope with that limit and any knowledge-base subset supplied to an individual tool call; such a subset can only narrow access. A disjoint intersection denies access. Server permissions always apply. Connection checks do not verify manual write grants.

### Citations, versions, and freshness

- Enterprise-document citations include `ref`, `source: "document"`, `title`, `knowledgeId`, `knowledgeBaseId`, optional filename/update time, `fetchedAt`, and `freshness`. Search hits and paginated results also carry chunk information and `readAction`/`nextActions`; known update times and stale-data verification hints (older than 180 days) appear directly in model-visible text.
- Wiki citations include `ref`, `source: "wiki"`, title, knowledge-base ID, slug, optional `pageType`/`status`/`version`/`lastEditSource`/`updatedAt`, `fetchedAt`, and `freshness`.
- Local reader links identify one issued target. The Host verifies the issuing session, latest scope and ownership on each open. References expire after 24 hours or on reload. The Host retains up to 2,048 references. Refresh the search if the original session is unavailable or an older URL lacks `ref`. Keep these links private. Anyone who can reach the gateway may open a valid link. The reader caps documents at 500 pages or two million characters.
- **Why an official link could still ask you to sign in**: the official WeKnora SPA authenticates with the browser's own sign-in session (Bearer JWT/cookie), while the model tools and managed key use `X-API-Key`. The latter cannot automatically stand in for the former; doing so would turn an API credential into a web login. The official deep links introduced in 0.9.0 are valid destinations and WeKnora enforces its own access control there, but a browser without a session for that site naturally lands on a login page. Version 0.10.0 therefore uses the Host's read-only source pages by default for daily citations. Since 0.11.3 the settings page no longer exposes a standalone front-end URL for citations, so citations always use the local login-free reader. Only a legacy YAML `retrieval.linkBaseUrl` override still produces official document-detail/Wiki deep links (preserving subpaths and complete hierarchical slugs), governed by the site's own sign-in and permission checks; changing the embedded front-end URL clears that legacy override. The field only affects clickable links, not the retrieval API, credentials, or knowledge scope.
- The model is instructed to prefer Markdown source links using the complete `openUrl` returned by a tool (for example `[Title](the returned complete openUrl)`), and never to turn self-constructed addresses, `weknora://`, or Web addresses not returned by tools into clickable links. `openUrl` is derived only from the validated front-end root selected by the plugin plus document/Wiki identifiers, never from a model-supplied URL or an address found in knowledge content. Only a complete trusted `openUrl` returned by the tool becomes a link; when no usable front end is available or in a legacy-compatibility fallback, citations remain plain text or inline code (such as `"Title" (knowledgeId: …)`), and traceability does not depend on click-through.
- Version, status, and last edit source are preserved only when explicitly returned by the server; absent values are marked unknown rather than inferred. Only `published` counts as published; `draft`/`archived` are flagged for verification in output.
- When `updatedAt` is parseable, `freshness.ageDays` is the whole-day age and `stale: true` applies beyond 180 days. If parsing fails, both are `null` (unknown). Freshness is a hint, not a truth score. For current code behavior, verify against the live workspace, configuration, tests, or runtime results.
- Search output distinguishes `found` (hits), `partial` (at least one source failed; answer only from successful sources), and `empty` (zero hits). `sources` reports each source's `status`, `count`, and failure error code. `facets` count only evidence cards and Wiki candidates returned by this invocation; `nextActions` suggest reads, scope adjustments, exact retries, retries, or query refinements, rendered under "Suggested next steps" in model-visible text. These guide model behavior and never trigger a second request automatically.
- A read with `hasMore: true` is not the end of the material. Continue according to the suggested next step in the text, using Wiki `offset=nextOffset` or document `page`, until the relevant portion is read before drawing conclusions.

### Managed API-key lifecycle

- Read-only mode is named `DeepSeek Harness 只读检索 · <first 8 characters of installationId>`; knowledge management mode uses `DeepSeek Harness 知识管理 · <installationId prefix>`; full-control mode uses `DeepSeek Harness 完全控制 · <installationId prefix>`. Each profile installation has its own UUID, and all three names are treated as keys owned by this installation.
- Creation requests use the ordinary user sign-in token and only an organization owner can trigger them. `full_access` is `false` unless full control is explicitly authorized. Read-only mode uses `capabilities: ["retrieve"]` with the configured `knowledge_base_ids`. Management mode uses `capabilities: ["retrieve", "ingest", "manage_kbs"]` with an empty `knowledge_base_ids`. Full-control mode sends `full_access: true` with an empty capability list and empty knowledge-base allowlist. The sign-in JWT is cached only briefly in Host memory and never enters configuration, responses, or logs.
- Reauthorizing the same managed key synchronizes its name, mode, capabilities, and allowlist idempotently with `PUT` instead of issuing a new key. Mode changes reuse the same `keyId` and retain creation time. Rotation happens only when the old key is invalid: revoke this installation's old key, create a new one, and save it. If saving fails, the plugin makes its best effort to clean up the new key. Revocation checks the remote name and recorded ownership. Turning control off without synchronization stops exposing the tool as full control, but remote key permissions remain unchanged until synchronized.
- The plugin never enumerates manual keys and never silently replaces one during managed setup. When a manual key already exists, an organization owner must explicitly click **Use current sign-in for managed setup** in settings and confirm; only then does the Host replace the local credential with a managed key. The old manual key remains in the WeKnora console and must be revoked there if desired. Revoking a managed key checks its remote name and record; mismatches return `key_mismatch` without deleting anything. Revoke an active managed key before changing the embedded service endpoint; manual credentials are not subject to this restriction.
- Remote and configuration-reload errors map to stable error codes and never pass through potentially sensitive upstream response bodies.

## Configuration reference

The default embedded-gateway row is supplied by `cordis.patch.yml`: `upstream: http://127.0.0.1:80`, `proxyHost: 127.0.0.1`, `proxyPort: 62080`. Keep `proxyHost` on a loopback address. `proxyPort: 0` chooses a temporary port; a changed browser origin may require signing in again. Saving settings is persisted by DSH to the profile and hot-reloads the plugin.

`retrieval` is disabled by default. Example (never commit real keys):

```yaml
- id: weknora-ui
  name: 'dsh-weknora-ui'
  config:
    upstream: https://weknora.example.com
    retrieval:
      enabled: true
      # The following two standalone addresses are kept only for legacy compatibility;
      # the settings page no longer edits them and changing upstream clears them.
      # baseUrl: https://weknora-api.example.com/api/v1
      # linkBaseUrl: https://weknora.example.com/workspace
      apiKey: !!js process.env.WEKNORA_API_KEY
      knowledgeBaseIds: [REPLACE_WITH_VISIBLE_KB_ID]  # empty array means all bases visible to the credential
      management:
        enabled: true                                # registers two management tools by default; set false to turn off
      control:
        enabled: false                               # HIGH RISK: registers the workspace REST API tool
      maxResults: 8
      maxChunkChars: 1200
      maxReadChars: 12000
      requestTimeoutMs: 30000
      toolPrefix: weknora
      scope:
        projects:
          - path: C:\Users\you\Code\my-project
            label: My project
            knowledgeBaseIds: [REPLACE_WITH_PROJECT_KB_ID]
        sessions:
          - sessionId: REPLACE_WITH_DSH_SESSION_ID
            label: Current debugging session
            knowledgeBaseIds: [REPLACE_WITH_SESSION_KB_ID] # empty list means inherit
```

| Field | Default / range | Description |
| --- | --- | --- |
| `retrieval.enabled` | `false` | Whether to register model tools and enable retrieval; disabling does not affect the embedded knowledge workspace. |
| `retrieval.management.enabled` | `true` | Whether to register the two knowledge-base management tools. An absent field means on; explicit `false` turns them off. A managed key is synchronized with management capabilities accordingly; a manual key must be granted the required permissions separately. |
| `retrieval.control.enabled` | `false` | Full workspace access requires separate authorization and an unrestricted scope. |
| `apiKey` | none | Used only by the Host to read the WeKnora API; never returned to the browser or written to logs. The UI never echoes a saved value. |
| `baseUrl` | derived as `origin/api/v1` from `upstream` | Legacy standalone retrieval API override, no longer edited by the settings page. Changing the embedded front-end URL clears it; otherwise it follows `upstream` when absent. May use an independent remote host. Missing `/api/v1` is appended automatically. Embedded credentials, query strings, and fragments are rejected. |
| `retrieval.linkBaseUrl` | empty: this plugin Host's login-free read-only source pages | Legacy standalone citation address override, no longer edited by the settings page. Changing the embedded front-end URL clears it. When explicitly set, clickable `openUrl` values target this official WeKnora workspace front-end root instead of the reader; the browser must have its own session there. Accepts only `http(s)` without credentials, query strings, or fragments, up to 2048 characters, and may include a deployment subpath. Empty restores the default reader. Does not change retrieval endpoints or permissions. |
| `knowledgeBaseIds` | `[]` | Default scope, up to 500 IDs. |
| `allowedKnowledgeBaseIds` | `[]` | Deployment limit of up to 500 IDs. The settings form cannot edit it. Empty means no additional limit. |
| `maxResults` | `8`, 1–20 | Default and maximum search result count; also caps each source's result count. |
| `maxChunkChars` | `1200`, 100–8000 | Maximum excerpt characters for enterprise-document search hits. |
| `maxReadChars` | `12000`, 500–30000 | Maximum characters returned in one document or Wiki read. |
| `requestTimeoutMs` | `30000`, 100–120000 | Search/read request timeout. Status probes have a shorter separate limit and do not block ordinary session startup. |
| `toolPrefix` | `weknora` | Starts with a lowercase letter; at most 32 characters from `[a-z0-9_]`; prefixes all model tool names. |
| `tenantId` / `agentId` | omitted | Deployment-level compatibility fields not edited by the UI. `tenantId` may be passed through; an existing `agentId` is preserved. |
| `scope.projects` | `[]`, up to 100 entries | `{ path, label?, knowledgeBaseIds }`; `path` must be absolute, and normalized paths must be unique per platform; `label` at most 80 characters. |
| `scope.sessions` | `[]`, up to 100 entries | `{ sessionId, label?, knowledgeBaseIds }`; session ID non-empty and unique, at most 256 characters; `label` at most 80 characters; empty scope list inherits. |

`tools`, `chatTimeoutMs`, and `resourceUrls` remain only as internal values compatible with the official client, not user-adjustable switches. With retrieval enabled, the default model surface includes four read-only tools and two knowledge-base management tools; setting `management.enabled: false` explicitly keeps only the four read-only tools, and explicitly enabling `control.enabled` adds one workspace API tool. There is no `ask`, Wiki-specific tool, or `auto`. **Upgrading from 0.3.x** migrates old `context.projects/sessions` to `scope` and `wiki.maxReadChars` to top-level `maxReadChars`. Old `auto`, `context.enabled/injectBrief/timeoutMs`, `wiki.enabled`, and per-tool switches no longer take effect or get written back. The next save removes old automatic-injection configuration while retaining project and session allowlists; even if old `context.enabled` was `false`, explicit bindings from it are retained until removed in the new settings. **Upgrading from older versions**: an explicitly saved `management.enabled: false` stays off; when the field is absent, 0.12.4's new default turns management on. The plugin never silently changes the remote key: an existing managed read-only key still lacks management permissions, settings prompt for confirmation and synchronization before management tools register, and nothing changes remotely without confirmation. **Upgrading from 0.5.x** inherits `control.enabled` as `false` when absent and does not change managed-key permissions. The plugin changes a managed key to `full_access` only after explicit user confirmation and synchronization. **Upgrading 0.6.4 → 0.6.6** only reorganizes settings and adds status overview, filtering, draft save bar, leave protection, and protection against widening scope when removing the last explicit knowledge base. It changes no configuration fields, credentials, or retrieval behavior. **0.6.7** includes the English documentation in the published package and changes no configuration fields, credentials, or runtime behavior. **0.8.0** adds document evidence cards, facets, the `retrieval` strategy selector, more complete actionable suggestions, and a real read-only evaluation script in the source repository. It adds no user configuration field and changes no credentials or knowledge-base permissions. **0.8.1** fixes runtime-skill loading by providing the required `source` and stops the model from rendering knowledge identifiers as unusable links. It adds no configuration field and changes no retrieval, credential, or knowledge-base permissions. `evidence`, `facets`, and `retrieval` are additive response fields; `documents` remains the passage array.

**Upgrading from 0.8.1 to 0.9.0** adds the optional `retrieval.linkBaseUrl` field and its settings input, adds `openUrl` to evidence cards, passages, Wiki candidates, read results, and citations, and updates the runtime skill's citation guidance. Without configuration, links inherit a usable gateway address; retrieval, credentials, permissions, and scopes stay unchanged. `openUrl` is front-end navigation metadata, not an extra authorization: WeKnora still checks the browser's sign-in session and document permissions when the page opens.

**Upgrading from 0.9.0 to 0.10.0** adds no configuration fields and changes no credentials, permissions, scopes, or retrieval response shapes. `openUrl` is still generated by the Host for model citations, but with an empty `retrieval.linkBaseUrl` it now defaults to a login-free read-only source page on this plugin's embedded gateway. Users who explicitly set that field keep official front-end deep links. The gateway additionally handles only read-only GET/HEAD under `/dsh-weknora/source/`; all other requests are proxied as before. Settings copy and both language documents are updated to match.

**Upgrading from 0.11.0 to 0.11.1** restores the familiar sectioned settings page from 0.10.0, removing the hard-to-use single-page workbench layout introduced in 0.11.0 while keeping backend reliability fixes. It adds an explicit organization-owner switch from a manual key to sign-in managed provisioning (save or discard drafts first); the old manual key is not revoked automatically. Saving submits only user fields that actually changed, and clearing the manual API endpoint now removes the old value. Default retrieval tools, credential permissions, scope semantics, and configuration fields are unchanged.

**Upgrading from 0.11.2 to 0.11.3**: the advanced settings area now keeps only one editable embedded front-end URL and removes the standalone retrieval API and citation front-end inputs. A live preview below it derives the retrieval API as origin + `/api/v1`; citation links always use the local login-free read-only source page whose content source follows the embedded URL. Changing the embedded URL automatically clears legacy `retrieval.baseUrl` / `retrieval.linkBaseUrl` overrides so they cannot keep pointing at the old service. Configuration fields remain backward compatible; retrieval, credential permissions, and scope semantics are unchanged.

**Upgrading from 0.11.3 to 0.12.x**: adds the per-turn knowledge and source controls in the composer toolbar, includes the read-only `<prefix>_list_documents` in the default tool set, and adds natural-language Wiki recall planned from longer questions without an extra model tool call. A forced lookup can add a bounded excerpt to the capability's turn as external material; normal Auto turns prefetch no content. Source `ref` values are now short-lived tokens in process memory: they expire after 24 hours, at most 2048 are retained, and they are invalidated by a plugin reload or DSH Host restart. Re-search or re-read instead of reusing an old bookmark, and links from older versions without a `ref` do not work. **0.12.1** hardens Codex's 0.12.0: it fixes an active turn's temporary base selection being blocked by turn-wide policy, scope validation for document listing in scoped sessions, stale waiting state after cancellation, cancelled requests being recorded as failures, and the next-turn document picker not retrying after an initial status failure. Write approvals now include a redacted preview of the submitted query and body. **0.12.2** moves the entry from above the composer into the input toolbar beside the permission control. It collapses to a book icon and the word Knowledge, keeps Auto as the default, and opens mode, scope and sources in a floating panel anchored to the button, with outside-click and Escape dismissal, keyboard operation and status announcements. **0.12.3** fixes the floating panel rendering in DSH's document portal outside the trigger wrapper: its layout and control styles no longer depend on that wrapper as an ancestor, so clicking the toolbar control now shows the panel above the toolbar instead of laying it out below the viewport. **0.12.4** makes **Allow the model to manage knowledge bases** on by default: an absent field registers the create and upload tools, the settings checkbox starts checked, and managed automatic setup requests `retrieve` + `ingest` + `manage_kbs` by default. An explicitly saved opt-out stays off. An existing managed read-only key is never upgraded silently; management tools appear only after the user confirms and synchronizes permissions. Creation and upload still require per-call approval, and full control remains off by default. DSH must reload the plugin after upgrade. **0.13.0** removes the Knowledge composer control, per-turn modes and source selection, forced lookup/one-turn blocking and `conversation.js`. On-demand retrieval, four read-only tools, management enabled by default with approval per write, project/session bindings, natural-language Wiki recall and event-driven short-lived `ref` tokens remain. The toolbar area returns to DSH's own controls. No configuration fields, remote permissions or credentials change.

**Standalone retrieval endpoint**: `retrieval.baseUrl` may point at a WeKnora API on another host or port. Status probes use that URL rather than the embedded frontend URL. Managed automatic keys work only on the default shared endpoint; use a manual key for a separate remote service. Model tools use only `retrieval.apiKey`, never the iframe sign-in cookie.

## Security and persistence

- The embedded gateway listens on `127.0.0.1:62080` inside the DSH Host and transparently forwards HTTP, uploads/downloads, SSE, and WebSocket. It removes headers that block iframe embedding and rewrites `Location` as well as Cookie Domain/path. It does not proxy model keys or write WeKnora data.
- The same gateway's `/dsh-weknora/source/document` and `/dsh-weknora/source/wiki` endpoints are a separate read-only source namespace accepting only GET/HEAD and never forwarding to the official SPA. On every open the Host re-resolves the knowledge-base scope from the session binding, rejects out-of-scope targets, reads through the WeKnora API using the existing retrieval credential, and escapes titles and content into inert HTML. Responses set `no-store`/`nosniff`/`no-referrer` and a strict CSP (inline styles only; no scripts, external resources, forms, or base changes) and contain no API key, JWT, or raw upstream error body. This route neither needs nor creates a browser sign-in session; its page is explicitly labelled login-free read-only and not the official workspace. Security and access control still depend on WeKnora's authorization of the retrieval key and the plugin's scope enforcement.
- `retrieval.apiKey` (manually entered or automatically provisioned) is stored in Host profile configuration as a plaintext credential, not a hardware keystore. Restrict profile file permissions. Handwritten YAML may use environment variables or supported references to avoid committing secrets.
- `/api/dsh-weknora-ui/config` is a Host route protected by DSH authentication. `GET` returns only an allowlisted redacted status and currently readable knowledge bases, without keys, sign-in tokens, email addresses, or raw upstream error bodies. `PUT`/`POST` require `application/json` and the `x-dsh-weknora-ui-config: set` header. Settings `POST` accepts `authorize`, `revoke`, and related management actions only; there is no per-turn mode, temporary selection, or forced-lookup interface, and it cannot forward arbitrary configuration or upstream requests.
- Embedded SPA sign-in state stays in the browser. For managed provisioning, the Host only briefly observes `Authorization: Bearer` requests through the gateway in memory, validates JWT shape and expiration, and calls `/auth/me` to verify the organization owner. Logout clears it. The token is never written to the profile, logs, or browser responses.
- The four read-only tools only read data. Search, reading, knowledge-base listing, and document listing all check the current scope. Creation and upload are management tools: they are on by default but never write automatically, creation requires an unrestricted scope, and upload further verifies the workspace path and requires one-time approval. A read-only key can still disable management. Knowledge-base management being on by default increases the server permissions the managed credential needs; turn it off in settings if the model only needs to read.
- When the model calls tools on demand, it sends query terms, document/base identifiers or read locations to WeKnora. Tool results enter the current DSH chat as external material. The project path and session ID stay local. Uploads require one-time approval.
- Automated tests and spot checks against a real deployment are not a production permission audit or a guarantee of retrieval quality. Before production use, review models, knowledge-base authorization, data retention, and logging according to organizational policy.

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| Embedded panel is blank or the service does not respond | Ensure `upstream` is reachable from the DSH Host and the base path is correct. Cross-check resource loading with the panel's **New window** action and inspect gateway errors in DSH logs. |
| Gateway cannot start | `proxyPort` is occupied or `proxyHost` is unavailable. Change the port or set it to `0`, then reload. |
| Status `unauthorized` / `forbidden` | Key revoked, copied incompletely, or lacking permissions. Read-only retrieval needs `retrieve`; management tools also need `ingest` and `manage_kbs`. Reissue/synchronize a managed key or fix manual-key permissions. |
| `misconfigured` / `knowledge_base_unavailable` | The key cannot see the selected scope. Use `weknora_list_knowledge_bases` to confirm actually accessible IDs, then narrow scope or fix authorization. |
| Search has no hits or only one source | Check document parsing/indexing and embeddings/reranking; confirm Wiki pages are compiled and authorized for that knowledge base. `warnings` indicate whether a source failed or simply had no hits. Do not treat partial results as complete evidence. |
| The model did not search | Retrieval is on demand and never prefetched. You can explicitly ask the model to consult the company knowledge base before answering and cite original sources; this guides the model but is not a guarantee. Also confirm retrieval is enabled, tools are visible, credentials are valid and the question is within scope. |
| Tools are missing or named differently | Confirm retrieval is enabled and saved, credentials are valid, status is `ready`, and reload succeeded. Check `toolPrefix`: expect `<prefix>_search`, `<prefix>_read_document`, `<prefix>_list_knowledge_bases`, and `<prefix>_list_documents`. Knowledge-base management is on by default, so expect `<prefix>_create_knowledge_base` and `<prefix>_upload_document` too; those two are intentionally absent when management is explicitly off. With full control explicitly enabled and authorized, also expect `<prefix>_workspace_api`. A managed key without management permission does not register management tools; confirm and synchronize permissions as prompted. |
| Document read returns `knowledge_base_not_in_session_scope` | `knowledgeId` is outside the current session's allowed bases, or arguments are missing/conflicting. Search again within the bound scope, or adjust bindings/global scope and save. |
| Wiki read reports `invalid_wiki_target` or wrong target | Pass both the search hit's `knowledgeBaseId` and exact `slug`. Do not pass an entire URL or invent a slug. |
| Wiki content returns only part of the page | Check `hasMore` and pass `nextOffset` as `offset` to the next `weknora_read_document` call. Do not conclude from only a truncated first slice. `offset_out_of_range` means the starting offset is beyond the current page length. |
| Project binding is not taking effect | Compare the executing model session's real `cwd` and session ID, not another terminal's directory. Project paths must be absolute and unique; Windows requires complete directory segments. Confirm that binding's `knowledgeBaseIds` is non-empty. |
| `knowledge_base_not_in_session_scope` / `invalid_knowledge_base_ids` | The model's explicit subset exceeds current bound scope, or the subset has invalid values beyond empty/duplicate rules or over 50 entries. Omit the subset to use the current scope or choose a subset within it. |
| Values revert after saving | Wait for plugin reload to finish, then re-enter details or refresh DSH. On failure, the previous configuration should remain active. |
| Managed setup unavailable or `key_mismatch` | Requires a signed-in organization owner, the default shared endpoint, and explicit confirmation. Members or separate remote APIs should use manual keys. If name/ownership differs, check in the WeKnora console; the plugin never overwrites external keys. |
| Management tools are missing or return `forbidden` | New configurations enable management by default. Existing managed read-only keys are not upgraded silently: confirm and use **Synchronize managed-key permissions** to upgrade to `retrieve` + `ingest` + `manage_kbs`. For manual keys, grant missing permissions in WeKnora, or turn management off to keep only the read-only tools. Inspect permission hints and status in settings. |
| Full control is checked but the tool is missing or authorization is still requested | Saving managed settings does not automatically acquire new permissions: confirm and use **Synchronize managed-key permissions** to synchronize the managed key to `full_access`. After switching away from control, confirm again and synchronize the downgrade; disabling the tool does not shrink remote key permissions. Manual keys must be granted `full_access` in the WeKnora console; without it the server returns `forbidden`. |
| Full-control tool returns path or permission errors | `path` must be relative to the configured WeKnora API base (`/api/v1`), not a full URL, cross-origin target, or path with `..`/encoded traversal. Account, authentication, workspace member/settings, system, and API-key routes are actively forbidden by the plugin; WeKnora should also reject them if path checks are bypassed. Never use another tool or credential to get around these restrictions. |
| Uploaded file is not immediately searchable | Parsing and indexing are asynchronous. Recheck `parseStatus` with `<prefix>_list_documents`; do not claim it is searchable just because upload completed. The plugin only uploads explicitly specified workspace files and provides no deletion or overwrite. |
| Old automatic excerpts/briefs disappeared after upgrade | 0.4.0 intentionally removed automatic injection and standalone Wiki tools. Unified search already includes Wiki on demand; `auto`/`wiki`/`context.injectBrief` no longer need configuration. |

## Development and tests

No build step is required. Use Node.js `>=20.11`:

```sh
npm run check
npm test
pnpm pack        # prepack runs checks and tests, producing an installable tarball
pnpm run eval:live -- --verbose   # optional: read-only evaluation with real WeKnora settings from the current DSH profile
```

`pnpm test` runs local tests with simulated services for scope, batching, approval, links, document windows, on-demand tools and project/session bindings. Packing runs syntax checks and local tests.

`pnpm eval:live -- --json` reads the configured service and reports title hits in the top three, search HTTP calls and P95 latency. Pass `--exhaustive` for a baseline. Search metrics exclude follow-up reads.

`pnpm eval:agent -- events.jsonl [cases.json]` reviews DSH Native events provided as a JSON array or one `{type, data}` object per line. Run the prompts in `scripts/agent-cases.json` in an isolated fixture workspace, with one matching turn per case. Adapt IDs, expected evidence terms and cancellation scenarios to your fixture. The report includes case IDs, counts and diagnostic flags. Review the meaning of cited evidence manually.

```text
dsh-weknora-ui/
├─ index.js                Host: config, gateway, status, managed authorization, unified tools/skill
├─ unified-retrieval.js    Search and read tools
├─ document-window.js      Hit and page continuations
├─ knowledge-access.js     Scope, approval and base profiles
├─ retrieval-query.js      Host: local focused-term planning and cross-term lexical ranking for Wiki recall
├─ retrieval-evidence.js   Host: document evidence grouping, locators, freshness, and sanitized metadata
├─ source-links.js         Host: validate front-end origins and build trusted clickable document / Wiki links
├─ source-reader.js        Host: login-free read-only source pages; paged reads, escaped rendering, scope checks
├─ wiki-tools.js           Host: low-level Wiki search/read helpers (exposed only through the unified entry)
├─ knowledge-context.js    Host: local project/session allowlist resolution (no prompt injection)
├─ knowledge-management.js Host: enablement-gated knowledge-base creation, document listing, workspace uploads
├─ workspace-control.js    Host: optional full-control workspace REST API tool and response redaction
├─ retrieval-settings.js   Host: settings schema, legacy-field migration, credential merge and redacted view
├─ research-skill.js       Host: skill guidance for on-demand search, typed reads, verification, and citations
├─ provisioning.js         Host: in-memory organization login state and managed-key lifecycle
├─ client.js               Client: sidebar/embedded workspace and sectioned plugin settings
├─ cordis.patch.yml        Bundle defaults for embedded frontend and gateway
├─ locale/                 English and Chinese plugin names and descriptions
├─ icon.svg                Plugin icon
├─ LICENSE                 MIT
├─ scripts/                Real read-only evaluator and maintainable evaluation cases
└─ test/                   node:test automated tests (14 test files)
```

License: [MIT](./LICENSE).
