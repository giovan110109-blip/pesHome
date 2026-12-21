<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Preview from './Preview.vue'
import { ApiError, importPlugin, loginPet, logoutPet, publishPlugin, sessionPet, startPreview, unpublishPlugin, versions } from './api.js'

const username = ref('')
const password = ref('')
const sessionKey = 'peshome.admin.session.v1'
const isSessionToken = (value) => typeof value === 'string' && /^pets_[0-9a-f]{64}$/i.test(value)
const savedSession = () => {
  try {
    const value = window.sessionStorage.getItem(sessionKey)
    if (isSessionToken(value)) return value
    if (value !== null) window.sessionStorage.removeItem(sessionKey)
  } catch { /* Storage unavailable: use a memory-only login. */ }
  return ''
}
const changeSavedSession = (value) => {
  try {
    if (value) window.sessionStorage.setItem(sessionKey, value)
    else window.sessionStorage.removeItem(sessionKey)
  } catch { /* Memory-only mode still works without browser storage. */ }
}
const stage = ref(savedSession() ? 'restore' : 'login')
const entries = ref([])
const playerAvailable = ref(false)
const message = ref('')
const note = ref('')
const busy = ref(false)
const uploading = ref(false)
const preview = ref(null)
const approval = ref(null)
const controller = new AbortController()
let token = ''
const statusName = { draft: '草稿', published: '已发布', archived: '历史版本' }
const publishName = (v) => v.status === 'archived' ? '切回此版本' : '发布'
const submitLabel = computed(() => busy.value ? '正在验证…' : '进入后台')

function clearSession({ forget = true } = {}) {
  if (forget) changeSavedSession('')
  token = ''
  preview.value = null
  entries.value = []
  playerAvailable.value = false
  approval.value = null
  password.value = ''
}

function report(error, task) {
  const status = error instanceof ApiError ? error.status : 0
  if ((stage.value === 'manage' || stage.value === 'restore') && (status === 401 || status === 403)) {
    clearSession()
    stage.value = 'login'
  }
  message.value = status === 401 ? (task === 'login' ? '账号或密码不正确，或会话已失效。' : '桌宠会话已失效，请重新登录。')
    : status === 403 ? '当前账号缺少桌宠使用权限或小游戏管理权限。'
    : status === 404 ? '小游戏后台未启用，或版本已不可用。'
    : status === 409 ? '版本或预览状态已变化。请刷新后再试。'
    : status === 413 ? '游戏包超过大小限制。'
    : status === 400 || status === 415 || status === 422 ? '校验未通过。请检查游戏包清单、资源和规则参数。'
    : status === 503 && error.message === '小游戏后端尚未开放内嵌预览。' ? error.message
    : status === 429 ? '操作太频繁，请稍后再试。'
    : '暂时连不上桌宠服务，请稍后再试。'
}

async function run(fn, task) {
  if (busy.value || controller.signal.aborted) return
  busy.value = true
  message.value = ''
  note.value = ''
  try { await fn() } catch (error) { if (!controller.signal.aborted) report(error, task) }
  finally { busy.value = false }
}

async function refresh() {
  const data = await versions(token, controller.signal)
  if (!Array.isArray(data?.versions)) throw Error()
  entries.value = data.versions
  playerAvailable.value = data.playerAvailable === true
}

async function openManagement(candidate) {
  // A stored token is only a hint; the server must recheck both permissions.
  await sessionPet(candidate, controller.signal)
  const authorized = await versions(candidate, controller.signal)
  if (!Array.isArray(authorized?.versions) || controller.signal.aborted) throw Error()
  token = candidate
  entries.value = authorized.versions
  playerAvailable.value = authorized.playerAvailable === true
  changeSavedSession(candidate)
  stage.value = 'manage'
}

function restoreSession() {
  return run(async () => {
    const candidate = savedSession()
    if (candidate) await openManagement(candidate)
    else useOtherAccount()
  }, 'restore')
}

function useOtherAccount() {
  clearSession()
  message.value = ''
  stage.value = 'login'
}

function signIn() {
  return run(async () => {
    let candidate = ''
    try {
      const data = await loginPet(username.value.trim(), password.value, controller.signal)
      if (!isSessionToken(data?.token)) throw Error()
      candidate = data.token
      await openManagement(candidate)
    } catch (error) {
      if (candidate) void logoutPet(candidate, controller.signal).catch(() => {})
      clearSession()
      throw error
    } finally { password.value = '' }
  }, 'login')
}

function signOut() {
  return run(async () => {
    const current = token
    clearSession()
    stage.value = 'login'
    if (current) await logoutPet(current, controller.signal)
  }, 'logout')
}

function upload(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  if (!/\.zip$/i.test(file.name) || !file.size || file.size > 20 * 1024 * 1024) {
    message.value = '请选择不超过 20 MiB 的 ZIP 文件。'
    return
  }
  void run(async () => {
    uploading.value = true
    try {
      const data = await importPlugin(file, token, controller.signal)
      if (!data?.version?.id) throw Error()
      note.value = '草稿已导入，尚未发布。'
      await refresh()
    } finally { uploading.value = false }
  }, 'upload')
}

function start(version) {
  return run(async () => {
    const data = await startPreview(version, token, controller.signal)
    if (!data?.preview?.token || !data.preview.room?.gameState || data.preview.previewTransport !== 'bundle') throw new ApiError(503, '小游戏后端尚未开放内嵌预览。')
    preview.value = { version, preview: data.preview }
  }, 'preview')
}

function closePreview() {
  preview.value = null
  void run(refresh)
}

function deniedPreview(status) {
  preview.value = null
  report(new ApiError(status), 'preview')
}

function apply() {
  const p = approval.value
  if (!p) return
  approval.value = null
  void run(async () => {
    if (p.unpublish) await unpublishPlugin(p.version, token, controller.signal)
    else await publishPlugin(p.version, token, controller.signal)
    note.value = p.unpublish ? '游戏已下架。' : '发布版本已切换。'
    await refresh()
  }, 'publish')
}

onMounted(() => {
  if (stage.value === 'restore') void restoreSession()
})
onBeforeUnmount(() => {
  controller.abort()
  clearSession({ forget: false })
})
</script>

<template>
  <main class="admin-shell">
    <header class="admin-top">
      <a href="/" class="brand-lockup" aria-label="返回醒酒器桌宠官网">
        <span class="brand-logo"><img src="https://serve.giovan.cn/uploads/brand/v1/logo-dark.png" alt="" width="330" height="90" /></span>
        <span class="brand-product">桌宠</span>
      </a>
      <button v-if="stage === 'manage'" class="admin-quiet" :disabled="busy" @click="signOut">退出登录</button>
      <a v-else class="admin-quiet" href="/">返回官网</a>
    </header>
    <section v-if="stage === 'restore'" class="admin-card admin-login">
      <h1>小游戏后台</h1>
      <p v-if="message" class="admin-error" role="alert">{{ message }}</p>
      <p v-else role="status">正在恢复登录…</p>
      <div v-if="message" class="admin-actions">
        <button class="btn btn-primary" :disabled="busy" @click="restoreSession">重试</button>
        <button class="btn btn-light" :disabled="busy" @click="useOtherAccount">重新登录</button>
      </div>
    </section>
    <section v-else-if="stage === 'login'" class="admin-card admin-login">
      <h1>小游戏后台</h1>
      <form class="admin-form" @submit.prevent="signIn">
        <label for="admin-user">桌宠账号</label>
        <input id="admin-user" v-model="username" name="username" required maxlength="80" autocomplete="username" :disabled="busy" />
        <label for="admin-password">密码</label>
        <input id="admin-password" v-model="password" name="password" type="password" required autocomplete="current-password" :disabled="busy" />
        <p v-if="message" class="admin-error" role="alert">{{ message }}</p>
        <button type="submit" class="btn btn-primary" :disabled="busy">{{ submitLabel }}</button>
      </form>
    </section>
    <section v-else class="admin-card">
      <div class="admin-section-head">
        <h1>小游戏管理</h1>
        <div class="admin-actions">
          <label class="btn btn-primary admin-file" :aria-disabled="busy">
            导入 ZIP
            <input type="file" aria-label="导入 ZIP" accept=".zip,application/zip" :disabled="busy" @change="upload" />
          </label>
          <button class="btn btn-light" :disabled="busy" @click="run(refresh)">刷新</button>
        </div>
      </div>
      <p v-if="!playerAvailable" class="admin-note">可以导入、预览和发布；桌宠大厅入口未开放。</p>
      <p v-if="uploading" role="status">正在上传并校验…</p>
      <p v-else-if="note" class="admin-note" role="status">{{ note }}</p>
      <p v-if="message" class="admin-error" role="alert">{{ message }}</p>
      <p v-if="!entries.length" class="admin-empty">暂无扩展游戏</p>
      <ul v-else class="admin-games" aria-label="扩展游戏版本">
        <li v-for="v in entries" :key="v.id + '@' + v.version" class="admin-game">
          <div class="admin-game-name"><strong>{{ v.name }}</strong><span>{{ v.version }}</span><span class="admin-status">{{ statusName[v.status] ?? '不可用' }}</span></div>
          <div class="admin-actions">
            <button class="admin-quiet" :disabled="busy" @click="start(v)">预览</button>
            <button v-if="v.status === 'published'" class="admin-quiet" :disabled="busy" @click="approval = { version: v, unpublish: true }">下架</button>
            <button v-else-if="v.status === 'draft' || v.status === 'archived'" class="admin-quiet" :disabled="busy || !v.previewed" :title="!v.previewed ? '先完成双人预览' : ''" @click="approval = { version: v, unpublish: false }">{{ publishName(v) }}</button>
          </div>
        </li>
      </ul>
    </section>

    <Preview v-if="preview" :key="preview.preview.token" :version="preview.version" :preview="preview.preview" :session="token" @close="closePreview" @denied="deniedPreview" />
    <dialog v-if="approval" open class="admin-dialog admin-confirm" aria-labelledby="admin-confirm-title" @keydown.esc="approval = null">
      <h2 id="admin-confirm-title">{{ approval.unpublish ? '确认下架' : '确认' + publishName(approval.version) }}</h2>
      <p>{{ approval.version.name }} · {{ approval.version.version }}</p>
      <p>只影响新邀请，不修改已开始的对局。</p>
      <div class="admin-actions">
        <button class="btn btn-light" @click="approval = null">取消</button>
        <button class="btn btn-primary" @click="apply">确认</button>
      </div>
    </dialog>
  </main>
</template>
