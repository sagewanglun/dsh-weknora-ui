/**
 * Client half of @local/dsh-weknora-ui.
 *
 * Registers a native DSH sidebar entry ("知识库") and the matching main-panel
 * key. The panel hosts the live WeKnora frontend through the Host gateway.
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-weknora-ui',
  factory(require) {
    'use strict'

    const React = require('react')
    const h = React.createElement
    const CONFIG_PATH = '/api/dsh-weknora-ui/config'
    const PANEL_ID = 'weknora'
    const LOCALE_NS = 'dsh-weknora-ui'

    const ZH = {
      sidebar: '知识库',
      panelTitle: 'WeKnora 知识库',
      subtitle: '原生完整界面',
      refresh: '刷新',
      refreshTitle: '重新加载 WeKnora',
      openExternal: '新窗口',
      openTitle: '在浏览器新窗口打开 WeKnora',
      iframeTitle: 'WeKnora 知识库前端',
      loading: '正在载入 WeKnora…',
      connecting: '正在连接本机 WeKnora 网关',
      slow: '仍在连接 WeKnora，请稍候…',
      retry: '重试',
      configErrorTitle: '无法打开 WeKnora 知识库',
      configErrorHint: '请确认 DeepSeek Harness 页面仍处于登录状态，然后重试。',
      gatewayError: '本地 WeKnora 网关启动失败',
      gatewayHint: '另一个程序可能占用了代理端口，或插件配置中的地址无效。请检查插件配置后重新启用插件。',
      unreachableTitle: 'WeKnora 服务未响应',
      unreachableHint: '本地网关已就绪，但无法连接上游 WeKnora。请确认 WeKnora 已启动（默认地址为 http://127.0.0.1:80），然后重试。',
      upstreamLabel: '上游地址：',
      noProxy: '未能获取可用的网关地址',
    }

    const EN = {
      sidebar: 'Knowledge',
      panelTitle: 'WeKnora knowledge',
      subtitle: 'Full native interface',
      refresh: 'Reload',
      refreshTitle: 'Reload WeKnora',
      openExternal: 'New window',
      openTitle: 'Open WeKnora in a new browser window',
      iframeTitle: 'WeKnora knowledge base',
      loading: 'Loading WeKnora…',
      connecting: 'Connecting to the local WeKnora gateway',
      slow: 'Still connecting to WeKnora. Please wait…',
      retry: 'Retry',
      configErrorTitle: 'WeKnora knowledge base could not be opened',
      configErrorHint: 'Check that this DeepSeek Harness page is still signed in, then retry.',
      gatewayError: 'The local WeKnora gateway could not start',
      gatewayHint: 'Another program may be using the proxy port, or the configured address is invalid. Check the plugin configuration and enable the plugin again.',
      unreachableTitle: 'WeKnora is not responding',
      unreachableHint: 'The local gateway is ready, but it cannot reach the upstream WeKnora service. Start WeKnora (the default address is http://127.0.0.1:80), then retry.',
      upstreamLabel: 'Upstream address: ',
      noProxy: 'No usable gateway address was returned',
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

      const reload = React.useCallback(() => setRevision((value) => value + 1), [])
      const showLoading = config.status === 'loading' || (config.status === 'ready' && !loaded)

      return h('section', { className: 'dsh-weknora-panel', 'aria-label': t('panelTitle') },
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h('header', { className: 'dsh-weknora-bar' },
          h('div', { className: 'dsh-weknora-brand' },
            h('span', { className: 'dsh-weknora-mark' }, h(BookGlyph, { size: 17 })),
            h('span', { className: 'dsh-weknora-title' }, t('panelTitle')),
            h('span', { className: 'dsh-weknora-subtitle' }, t('subtitle'))),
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
      },
    }

    // Keep the browser entry free of test-only properties in production.
    if (window.__DSH_WEKNORA_TEST__ === true) {
      api.__test = { buildProxyUrl }
    }

    return api
  },
})
