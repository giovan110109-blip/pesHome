<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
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
const query = ref('')
const filter = ref('all')
const confirmDialog = ref(null)
const filters = { all: '全部', ...statusName }
const modeNames = { 'shared-care': '共同养成', 'turn-based': '回合对战', cooperative: '合作经营' }
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
const visible = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return entries.value.filter(v => (filter.value === 'all' || v.status === filter.value)
    && [v.name, v.id, v.version].some(text => text.toLowerCase().includes(keyword)))
})
function resetFilters() {
  query.value = ''
  filter.value = 'all'
}
async function confirmAction(version) {
  const current = entries.value.find(v => v.id === version.id && v.status === 'published')
  const unpublish = version.status === 'published'
  approval.value = { version, unpublish, current, label: unpublish ? '下架' : publishName(version) }
  await nextTick()
  confirmDialog.value?.showModal()
}
const publishName = (v) => v.status === 'archived' ? '切回此版本' : '发布'
const submitLabel = computed(() => busy.value ? '正在验证…' : '进入后台')

function clearSession({ forget = true } = {}) {
  if (forget) changeSavedSession('')
  resetFilters()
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
    : status === 409 && task === 'upload' ? '此游戏版本已存在，请更新版本号后再导入。'
    : status === 409 ? '版本状态已变化，请刷新列表后再试。'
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
  note.value = ''
  if (!/\.zip$/i.test(file.name) || !file.size || file.size > 20 * 1024 * 1024) {
    message.value = '请选择不超过 20 MiB 的 ZIP 文件。'
    return
  }
  void run(async () => {
    uploading.value = true
    try {
      const data = await importPlugin(file, token, controller.signal)
      if (!data?.version?.id) throw Error()
      resetFilters()
      note.value = data.version.name + ' v' + data.version.version + ' 已导入，可直接发布。'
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
    note.value = p.version.name + ' v' + p.version.version + (p.unpublish ? ' 已下架。' : ' 已发布。')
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
    <section v-else class="library">
      <div class="admin-section-head">
        <div>
          <h1>小游戏管理</h1>
          <p class="availability" :class="{ online: playerAvailable }">{{ playerAvailable ? '桌宠大厅已开放' : '桌宠大厅未开放，发布后暂不对玩家展示' }}</p>
        </div>
        <div class="admin-actions">
          <button class="btn btn-light" :disabled="busy" @click="run(refresh)">刷新</button>
          <label class="btn btn-primary admin-file" :aria-disabled="busy">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 16V3m-6 6 6-6 6 6M4 15v6h16v-6"/></svg>
            {{ uploading ? '正在导入…' : '导入 ZIP' }}
            <input type="file" aria-label="导入 ZIP" accept=".zip,application/zip" :disabled="busy" @change="upload" />
          </label>
        </div>
      </div>
      <p v-if="note" class="admin-note" role="status">{{ note }}</p>
      <p v-if="message" class="admin-error" role="alert">{{ message }}</p>
      <div class="library-panel">
        <div class="toolbar">
          <div class="filters" aria-label="版本状态" role="group">
            <button v-for="(title, key) in filters" :key="key" :aria-pressed="filter === key" @click="filter = key">
              {{ title }} <small>{{ key === 'all' ? entries.length : entries.filter(v => v.status === key).length }}</small>
            </button>
          </div>
          <label class="search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
            <input v-model="query" type="search" aria-label="搜索游戏名称、ID 或版本" placeholder="搜索名称、ID 或版本" />
          </label>
        </div>
        <div v-if="!visible.length" class="admin-empty">
          <template v-if="entries.length">没有匹配的版本 <button class="admin-quiet" @click="resetFilters">清除筛选</button></template>
          <template v-else>还没有游戏。导入 20 MiB 以内的 ZIP 即可创建草稿。</template>
        </div>
        <template v-else>
          <div class="version-row columns" aria-hidden="true"><span>游戏 / ID</span><span>版本</span><span>状态</span><span>导入时间</span><span>操作</span></div>
          <ul class="admin-games" aria-label="扩展游戏版本">
            <li v-for="v in visible" :key="v.id + '@' + v.version" class="version-row">
              <div class="identity">
                <span class="game-icon" :data-mode="v.manifest?.mode" aria-hidden="true">{{ Array.from(v.name)[0] }}</span>
                <div><strong>{{ v.name }}</strong><small>{{ v.id }}</small></div>
              </div>
              <div class="version">v{{ v.version }}<small>{{ modeNames[v.manifest?.mode] || v.manifest?.mode }}</small></div>
              <span class="admin-status" :data-status="v.status">{{ statusName[v.status] ?? '不可用' }}</span>
              <time :datetime="v.createdAt">{{ dateFormat.format(new Date(v.createdAt)) }}</time>
              <div class="admin-actions">
                <button class="admin-quiet" :disabled="busy" @click="start(v)">预览</button>
                <button v-if="statusName[v.status]" class="release" :data-status="v.status" :disabled="busy" @click="confirmAction(v)">{{ v.status === 'published' ? '下架' : publishName(v) }}</button>
              </div>
            </li>
          </ul>
        </template>
      </div>
    </section>

    <Preview v-if="preview" :key="preview.preview.token" :version="preview.version" :preview="preview.preview" :session="token" @close="closePreview" @denied="deniedPreview" />
    <dialog v-if="approval" ref="confirmDialog" class="admin-dialog admin-confirm" aria-labelledby="admin-confirm-title" @cancel="approval = null">
      <h2 id="admin-confirm-title">确认{{ approval.label }}？</h2>
      <strong>{{ approval.version.name }} · v{{ approval.version.version }}</strong>
      <p v-if="approval.unpublish">下架后将停止接受新邀请，已有对局不受影响。</p>
      <p v-else-if="approval.current">将替换当前的 v{{ approval.current.version }}，已有对局继续使用原版本。</p>
      <p v-else>新邀请将使用此版本，已有对局不受影响。</p>
      <p v-if="!approval.unpublish && !playerAvailable">桌宠大厅尚未开放，玩家暂时无法看到这个版本。</p>
      <div class="admin-actions">
        <button autofocus class="btn btn-light" @click="approval = null">取消</button>
        <button class="btn btn-primary" @click="apply">确认{{ approval.label }}</button>
      </div>
    </dialog>
  </main>
</template>
