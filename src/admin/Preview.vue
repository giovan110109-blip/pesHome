<script setup>
import { onMounted, onBeforeUnmount, ref, toRaw } from 'vue'
import { ApiError, previewAction, previewRoom } from './api.js'
const props = defineProps({ version: Object, preview: Object, session: String })
const emit = defineEmits(['close', 'denied'])
const frame = ref()
const dialog = ref()
const src = ref('')
const problem = ref('')
const connected = ref(false)
const controller = new AbortController()
const channelName = 'giovan.game.v1'
let room = props.preview.room
let port = null
let loaded = false
let ready = false
let submitting = false
let timer = 0
let stopped = false

function stop(message = '') {
  stopped = true
  controller.abort()
  window.removeEventListener('message', hello)
  window.clearTimeout(timer)
  port?.close()
  port = null
  src.value = ''
  problem.value = message
}

// 只给游戏它当前可见的规则视图，不透出房间标识、预览凭据或后台会话。
function view(r) {
  return {
    selfSeat: r.selfSeat, turnSeat: r.turnSeat, status: r.status, revision: r.revision,
    deadlineAt: r.deadlineAt, serverNow: r.serverNow, gameState: structuredClone(toRaw(r.gameState)),
    result: r.result ? { winnerSeat: r.result.winnerSeat, reason: r.result.reason } : null,
  }
}

function validAction(a) {
  if (!a || typeof a !== 'object') return false
  const v = a
  if (typeof v.type !== 'string' || !/^[a-z][a-zA-Z0-9_.-]{0,47}$/.test(v.type)
      || typeof v.actionId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.actionId)
      || !Number.isSafeInteger(v.expectedRevision) || (v.expectedRevision ?? -1) < 0
      || !v.payload || typeof v.payload !== 'object' || Array.isArray(v.payload)) return false
  let budget = 2048
  const valid = (obj, depth) => {
    if (--budget < 0 || depth > 8) return false
    if (obj === null || typeof obj === 'boolean') return true
    if (typeof obj === 'number') return Number.isFinite(obj)
    if (typeof obj === 'string') { budget -= obj.length; return budget >= 0 }
    if (Array.isArray(obj)) return obj.length <= 128 && obj.every((item) => valid(item, depth + 1))
    if (typeof obj !== 'object' || Object.getPrototypeOf(obj) !== Object.prototype) return false
    const keys = Object.keys(obj)
    return keys.length <= 64 && keys.every((k) => k.length <= 64 && !['__proto__', 'prototype', 'constructor'].includes(k) && valid(obj[k], depth + 1))
  }
  return valid(v.payload, 0)
}

function bind() {
  const child = frame.value?.contentWindow
  if (stopped || !child || !ready || !loaded || port) return
  const ch = new MessageChannel()
  port = ch.port1
  port.onmessage = async ({ data }) => {
    if (stopped || !data || typeof data !== 'object') return
    if (data.type === 'exit') { stop(); emit('close'); return }
    if (data.type !== 'action' || typeof data.id !== 'string' || !data.id || data.id.length > 100) return
    if (submitting || !validAction(data.action)) {
      port?.postMessage({ type: 'reply', id: data.id, ok: false, message: '动作暂不可用' })
      return
    }
    submitting = true
    try {
      const a = data.action
      // URL 只使用宿主选中的插件/房间；不允许子页面指定请求地址或其他操作。
      const response = await previewAction(props.version, props.preview.token, { actionId: a.actionId, expectedRevision: a.expectedRevision, type: a.type, payload: a.payload }, props.session, controller.signal)
      const next = response?.room
      if (!next || !Number.isSafeInteger(next.revision) || !next.gameState) throw new Error()
      if (stopped) return
      if (next.revision >= room.revision) room = next
      port?.postMessage({ type: 'reply', id: data.id, ok: true, room: view(room) })
      port?.postMessage({ type: 'state', room: view(room) })

    } catch (err) {
      if (err instanceof ApiError && [401, 403].includes(err.status)) { stop(); emit('denied', err.status); return }
      if (err instanceof ApiError && err.status === 409 && !stopped) {
        try {
          const current = (await previewRoom(props.version, props.preview.token, props.session, controller.signal))?.room
          if (current && current.revision >= room.revision && !stopped) {
            room = current
            port?.postMessage({ type: 'state', room: view(room) })
          }
        } catch { /* 保留已知快照；不再自动发送过时动作。 */ }
      }
      port?.postMessage({ type: 'reply', id: data.id, ok: false, message: '未确认动作。可重试或重新开始预览。' })
    } finally { submitting = false }
  }
  port.onmessageerror = () => stop('预览连接异常，请重新打开。')
  // sandbox 采用不透明 origin，只对已验证的当前 frame 定点交付能力受限的端口。
  child.postMessage({ channel: channelName, type: 'connect', room: view(room) }, '*', [ch.port2])
  connected.value = true
  window.clearTimeout(timer)
}

function hello(event) {
  if (stopped || event.origin !== 'null' || !frame.value || event.source !== frame.value.contentWindow) return
  if (event.data?.channel !== channelName || event.data?.type !== 'ready') return
  ready = true
  bind()
}

function onLoad() {
  if (stopped) return
  if (loaded) { stop('预览页发生跳转，请重新打开。'); return }
  loaded = true
  bind()
}

onMounted(() => {
  dialog.value.showModal()
  try {
    if (!/^[a-f0-9]{48}$/.test(props.preview.token)) throw new Error()
    const configured = import.meta.env.VITE_GIOVAN_GAME_PLUGIN_ASSET_ORIGIN?.trim()
    if (!configured) { stop('尚未配置独立预览资源站点。'); return }
    const assets = new URL(configured)
    const site = assets.hostname.toLowerCase().replace(/\.$/, '')
    if (assets.protocol !== 'https:' || assets.username || assets.password || assets.pathname !== '/' || assets.search || assets.hash || site === 'giovan.cn' || site.endsWith('.giovan.cn') || site === window.location.hostname) throw new Error()
    const u = new URL(props.preview.entryUrl)
    const prefix = '/game-plugins/preview/' + encodeURIComponent(props.preview.token) + '/'
    if (u.origin !== assets.origin || u.username || u.password || u.search || u.hash || !u.pathname.startsWith(prefix) || !/^[a-zA-Z0-9_./-]+\.html?$/.test(u.pathname.slice(prefix.length))) throw new Error()
    if (!window.isSecureContext || !('credentialless' in HTMLIFrameElement.prototype) || typeof MessageChannel !== 'function') {
      stop('当前浏览器不支持无凭证隔离预览。请用支持此功能的浏览器。')
      return
    }
    window.addEventListener('message', hello)
    timer = window.setTimeout(() => stop('游戏未就绪，请检查包的入口和 SDK。'), 15000)
    src.value = u.href
  } catch { stop('预览地址无效或未配置。') }
})
onBeforeUnmount(() => stop())
</script>

<template>
  <dialog ref="dialog" class="admin-dialog admin-preview" aria-labelledby="admin-preview-title" @cancel.prevent="emit('close')">
    <div class="admin-section-head">
      <h2 id="admin-preview-title">{{ version.name }} · {{ version.version }}</h2>
      <button type="button" class="admin-quiet" @click="emit('close')">关闭</button>
    </div>
    <p v-if="problem" class="admin-error" role="alert">{{ problem }}</p>
    <template v-else>
      <p v-if="!connected" role="status">正在连接预览房…</p>
      <iframe v-if="src" ref="frame" :src="src" sandbox="allow-scripts" credentialless="" referrerpolicy="no-referrer" allow="camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'" class="admin-frame" title="隔离小游戏预览" @load="onLoad" />
    </template>
  </dialog>
</template>
