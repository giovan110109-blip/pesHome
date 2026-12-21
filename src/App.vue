<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SpritePet from './SpritePet.vue'
import { featureSections } from './features.js'

const brand = (file) => `https://serve.giovan.cn/uploads/brand/v1/${file}`
const blog = 'https://www.giovan.cn/'
const showGameAdmin = import.meta.env.VITE_PET_GAME_PLUGINS_ADMIN === '1'
const onDownloadPage = /^\/download(?:\/index\.html|\/)?$/.test(window.location.pathname)
const homeLink = onDownloadPage ? '/' : '#top'
const homeSection = (target) => onDownloadPage ? '/' + target : target
const releaseDownloads = 'https://github.com/giovan110109-blip/pets-releases/releases/download'
const fallbackVersion = '0.2.26'
const releaseVersion = ref(fallbackVersion)
const platforms = [
  { name: 'Windows', arch: 'x64', format: 'x64.exe', guide: '下载后，双击 .exe 文件并按提示安装。' },
  { name: 'macOS', arch: 'Apple 芯片（arm64）', format: 'arm64.dmg', guide: '下载后，打开 .dmg，将桌宠拖到「应用程序」。' },
]
const releaseRequest = new AbortController()

onMounted(async () => {
  const timeout = window.setTimeout(() => releaseRequest.abort(), 7000)
  try {
    const res = await fetch('https://api.github.com/repos/giovan110109-blip/pets-releases/releases/latest', { signal: releaseRequest.signal })
    if (!res.ok) return
    const release = await res.json()
    const match = /^v((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))$/.exec(release.tag_name)
    if (!match || release.draft || release.prerelease || !Array.isArray(release.assets)) return
    if (match[1].localeCompare(fallbackVersion, 'en', { numeric: true }) < 0) return
    // 双端附件都已上传才显示新版本；地址始终用固定仓库拼接。
    const expected = [
      'latest.yml', 'latest.json', ...platforms.map((platform) => `Pets-Setup-${match[1]}-${platform.format}`),
      `Pets-Setup-${match[1]}-x64.exe.blockmap`, `Pets-Setup-${match[1]}-x64.exe.sig`,
      `Pets-Tauri-${match[1]}-arm64.app.tar.gz`, `Pets-Tauri-${match[1]}-arm64.app.tar.gz.sig`,
    ]
    if (expected.every((name) => release.assets.some((asset) => asset.name === name && asset.state === 'uploaded' && asset.size > 0))) {
      releaseVersion.value = match[1]
    }
  } catch {
    // GitHub API 不可用时，仍给出已验过的 GitHub 下载链接。
  } finally {
    window.clearTimeout(timeout)
  }
})
onBeforeUnmount(() => releaseRequest.abort())

const navigation = [
  { target: '#roles', label: '角色展示' },
  { target: '#play', label: '互动玩法' },
  { target: '#create', label: '动作创作' },
  { target: '#features', label: '功能手册' },
]
const highlights = [
  { target: '#roles', icon: 'interface/home.png', title: '住在桌角', text: '陪你忙，也陪你放空' },
  { target: '#play', icon: 'reactions/love.webp', title: '和好友互动', text: '让爱心和敲敲动起来' },
  { target: '#create', icon: 'interface/stack.webp', title: '创作专属动作', text: '做一个只有它会的动作' },
]
const roles = [
  { id: 'tiger', name: '醒酒器', text: '见到你就想挥挥手的小老虎。', action: '挥手', motion: 'wave', icon: 'interface/pointing.webp' },
  { id: 'aqiang', name: '阿强', text: '认真起来，会推推自己的眼镜。', action: '推眼镜', motion: 'think', icon: 'reactions/thinking.webp' },
  { id: 'jingjing', name: '婧婧', text: '忙起来时，会记得提醒你喝水。', action: '喝水', motion: 'water', icon: 'actions/notifications.png' },
]
const interactions = [
  { id: 'heart', title: '送爱心', button: '送一颗爱心', icon: 'reactions/love.webp', motion: 'loveYou', message: '收到一颗爱心！' },
  { id: 'knock', title: '敲敲', button: '敲敲好友', icon: 'interface/pointing.webp', motion: 'lookAround', message: '有好友敲敲你。' },
  { id: 'water', title: '好友提醒', button: '提醒好友喝水', icon: 'actions/notifications.png', motion: 'water', message: '该喝口水啦。' },
]
const faq = [
  { question: '不登录能用什么？', answer: '可以先使用默认醒酒器、拖动和点击角色。换角色、聊天、好友互动、动作库、个人定时提醒与本机 MCP 要登录。' },
  { question: '关掉更新提示后，怎么继续安装？', answer: '右键桌宠，Mac 点「安装并重启」，Windows 点「退出并安装」。已验签的下载不会因为关掉提示而重下；若安装失败，可打开安装包文件夹或从这里下载后覆盖安装。' },
  { question: '为什么好友看不到我导入的动作？', answer: '普通导入只在本机生效，不会替你公开。要分享素材请使用公开入口；要让好友发某个动作给你，请进一步在动作的用途里设置「好友提醒」。' },
  { question: '记不住从哪里进入功能？', answer: '右键桌宠就有「桌宠聊天」「角色选择」「动作」「我的定时提醒」和「本机 MCP」等入口。若隐藏了底部按钮，也能从同一个菜单恢复。' },
]


const guideFromHash = () => featureSections.find((section) => window.location.hash === '#guide-' + section.id)?.id
const activeGuideId = ref(guideFromHash() || featureSections[0].id)
const activeGuide = computed(() => featureSections.find((section) => section.id === activeGuideId.value))
const guideRoles = { desk: 'tiger', friends: 'jingjing', games: 'tiger', reminders: 'jingjing', customize: 'aqiang', 'getting-started': 'tiger' }
function selectGuide(event, id) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  activeGuideId.value = id
  if (window.location.hash !== '#guide-' + id) window.history.pushState(null, '', '#guide-' + id)
}
function syncGuide() {
  activeGuideId.value = guideFromHash() || featureSections[0].id
}
onMounted(() => {
  window.addEventListener('hashchange', syncGuide)
  if (guideFromHash() && !onDownloadPage) document.getElementById('features')?.scrollIntoView({ behavior: 'instant' })
})
onBeforeUnmount(() => window.removeEventListener('hashchange', syncGuide))

const menuOpen = ref(false)
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
const autoBlink = ref(!motionPreference.matches)
const heroPlay = ref(0)
const activeRole = ref('')
const rolePlay = ref(0)
const selectedDemo = ref(interactions[0])
const delivered = ref(false)
const confirmed = ref(false)
const demoPlay = ref(0)
const creatorPlay = ref(0)

function syncMotionPreference(event) {
  autoBlink.value = !event.matches
  heroPlay.value = 0
}
motionPreference.addEventListener('change', syncMotionPreference)
onBeforeUnmount(() => motionPreference.removeEventListener('change', syncMotionPreference))

function toggleBlink() {
  heroPlay.value = 0
  autoBlink.value = !autoBlink.value
}

function playRole(id) {
  activeRole.value = id
  rolePlay.value++
}

function previewOnHover(event, id) {
  if (event.pointerType === 'mouse' && !motionPreference.matches) playRole(id)
}

function chooseDemo(item) {
  selectedDemo.value = item
  delivered.value = false
  confirmed.value = false
}

function sendDemo() {
  delivered.value = true
  confirmed.value = false
  demoPlay.value++
}
</script>

<template>
  <a class="skip-link" href="#main">跳到正文</a>
  <header id="top" class="site-header">
    <div class="shell header-inner">
      <a class="brand-lockup" :href="homeLink" aria-label="醒酒器桌宠首页" @click="menuOpen = false">
        <span class="brand-logo"><img :src="brand('logo-dark.png')" width="330" height="90" alt="" /></span>
        <span class="brand-product">桌宠</span>
      </a>
      <nav class="desktop-nav" aria-label="主导航">
        <a v-for="item in navigation" :key="item.target" :href="homeSection(item.target)">{{ item.label }}</a>
        <a :href="blog">博客</a>
      </nav>
      <div class="header-actions">
        <a class="btn btn-header" :href="onDownloadPage ? homeLink : '/download/'" @click="menuOpen = false">
          <img :src="brand('actions/download.png')" alt="" width="24" height="24" />{{ onDownloadPage ? '返回首页' : '查看下载' }}
        </a>
        <button class="menu-button" type="button" :aria-label="menuOpen ? '关闭导航' : '打开导航'"
          :aria-expanded="menuOpen" aria-controls="mobile-nav" @click="menuOpen = !menuOpen">
          <img :src="brand(menuOpen ? 'interface/close.webp' : 'interface/menu.webp')" alt="" width="27" height="27" />
        </button>
      </div>
    </div>
    <nav v-show="menuOpen" id="mobile-nav" class="mobile-nav" aria-label="手机导航">
      <a v-for="item in navigation" :key="item.target" :href="homeSection(item.target)" @click="menuOpen = false">{{ item.label }}</a>
      <a :href="blog" @click="menuOpen = false">博客</a>
    </nav>
  </header>

  <main id="main">
    <template v-if="!onDownloadPage">
    <section class="hero shell" aria-labelledby="hero-title">
      <div class="hero-copy">
        <p class="eyebrow"><img :src="brand('paw.png')" width="20" height="20" alt="" />你桌角的小伙伴</p>
        <h1 id="hero-title">
          <span>一只会陪你，</span>
          <span>也会替你</span>
          <span><em>打招呼</em>的桌宠。</span>
        </h1>
        <p class="hero-description">忙的时候，它提醒你喝水和休息。想朋友了，就送颗爱心、跑去串个门，或者在聊天里约一局。</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="/download/"><img :src="brand('actions/download.png')" alt="" width="24" height="24" />查看下载</a>
          <a class="btn btn-light" href="#play"><img :src="brand('interface/pointing.webp')" alt="" width="23" height="23" />看它怎么玩</a>
        </div>
        <p class="hero-platform">Windows / macOS 桌面应用</p>
      </div>

      <div class="hero-preview" aria-label="桌宠桌面预览">
        <div class="preview-window">
          <div class="window-header">
            <div class="window-dots" aria-hidden="true"><i></i><i></i><i></i></div>
            <span>我的桌面</span>
            <button type="button" class="text-button" @click="toggleBlink">{{ autoBlink ? '暂停动效' : '开启动效' }}</button>
          </div>
          <div class="wallpaper">
            <span class="wallpaper-sun" aria-hidden="true"></span>
            <span class="wallpaper-hills" aria-hidden="true"></span>
            <span class="wallpaper-land" aria-hidden="true"></span>
            <div class="desktop-shortcut" aria-hidden="true">
              <img :src="brand('app-icon.png')" alt="" width="43" height="43" />
              <span>醒酒器桌宠</span>
            </div>
            <img class="wallpaper-spark spark-one" :src="brand('spark.png')" alt="" width="46" height="46" />
            <img class="wallpaper-spark spark-two" :src="brand('spark.png')" alt="" width="30" height="30" />
            <span class="speech">嗨，我是醒酒器！</span>
            <button type="button" class="hero-pet" aria-label="让醒酒器挥手" @click="heroPlay++">
              <SpritePet role="tiger" :motion="heroPlay ? 'wave' : 'idle'" :play-id="heroPlay" :auto-blink="autoBlink" />
            </button>
            <div class="taskbar" aria-hidden="true">
              <img :src="brand('interface/home.png')" alt="" width="26" height="26" />
              <img :src="brand('interface/calendar.webp')" alt="" width="26" height="26" />
              <img :src="brand('actions/message.png')" alt="" width="26" height="26" />
              <img :src="brand('reactions/love.webp')" alt="" width="26" height="26" />
            </div>
          </div>
          <button class="preview-caption" type="button" @click="heroPlay++">
            <img :src="brand('interface/pointing.webp')" alt="" width="21" height="21" />点点小老虎，和它打个招呼
          </button>
        </div>
      </div>
    </section>

    <nav class="highlights shell" aria-label="玩法速览">
      <a v-for="item in highlights" :key="item.target" :href="item.target" class="highlight">
        <span class="highlight-icon"><img :src="brand(item.icon)" alt="" width="36" height="36" /></span>
        <span><strong>{{ item.title }}</strong><span>{{ item.text }}</span></span>
      </a>
    </nav>

    <section id="roles" class="section roles shell" aria-labelledby="roles-title">
      <div class="section-title centered">
        <h2 id="roles-title">谁来陪你坐一会儿？</h2>
        <p>三位桌角小伙伴，点一下就能看到各自的小动作。</p>
      </div>
      <div class="role-grid">
        <button v-for="role in roles" :key="role.id" class="role-card" :class="`role-${role.id}`"
          type="button" :aria-label="`${role.name}：播放${role.action}`"
          @click="playRole(role.id)" @pointerenter="previewOnHover($event, role.id)">
          <span class="role-stage">
            <span class="role-halo" aria-hidden="true"></span>
            <SpritePet :role="role.id" :motion="activeRole === role.id ? role.motion : 'idle'"
              :play-id="activeRole === role.id ? rolePlay : 0" />
          </span>
          <span class="role-info">
            <span><strong>{{ role.name }}</strong><span class="role-description">{{ role.text }}</span></span>
            <span class="role-action"><img :src="brand(role.icon)" alt="" width="21" height="21" />{{ role.action }}</span>
          </span>
        </button>
      </div>
    </section>

    <section id="play" class="play-section" aria-labelledby="play-title">
      <div class="shell play-layout">
        <div class="section-title">
          <p class="eyebrow"><img :src="brand('reactions/love.webp')" width="23" height="23" alt="" />好友互动</p>
          <h2 id="play-title">把关心送到<br />好友的桌角。</h2>
          <p>添加好友后，可以送爱心、敲敲、串门送花，还能在聊天里约一局。先试试这三个小演示，看看关心怎么送到对方桌上。</p>
          <div class="demo-options" role="group" aria-label="选择互动演示">
            <button v-for="item in interactions" :key="item.id" type="button"
              :aria-pressed="selectedDemo.id === item.id" @click="chooseDemo(item)">
              <img :src="brand(item.icon)" alt="" width="22" height="22" />{{ item.title }}
            </button>
          </div>
        </div>
        <div class="demo-window">
          <div class="demo-header"><span>双人互动演示</span><span>在网页试一试</span></div>
          <div class="demo-desktops">
            <div class="demo-desk sender">
              <span class="desk-label">你的桌面</span>
              <SpritePet role="tiger" />
              <button class="btn demo-send" type="button" @click="sendDemo">
                <img :src="brand(selectedDemo.icon)" alt="" width="22" height="22" />{{ selectedDemo.button }}
              </button>
            </div>
            <div class="demo-desk receiver">
              <span class="desk-label">好友的桌面</span>
              <SpritePet role="jingjing" :motion="delivered ? selectedDemo.motion : 'idle'" :play-id="demoPlay" />
              <div class="demo-message" aria-live="polite">
                <span>{{ confirmed ? '已确认收到' : delivered ? selectedDemo.message : '等你打个招呼' }}</span>
                <button v-if="delivered && selectedDemo.id === 'water' && !confirmed" type="button" @click="confirmed = true">收到啦</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section id="create" class="section shell create-section" aria-labelledby="create-title">
      <div class="section-title">
        <p class="eyebrow"><img :src="brand('interface/stack.webp')" width="23" height="23" alt="" />动作创作</p>
        <h2 id="create-title">给它一个<br />只有它会做的动作。</h2>
        <p>从原尺寸参考图开始，给喜欢的角色画新动作。透明图集先预览，再导入动作库；导入不等于公开。</p>
        <button class="btn btn-light" type="button" @click="creatorPlay++">
          <img :src="brand('actions/refresh.png')" alt="" width="22" height="22" />播放打字动作
        </button>
      </div>
      <div class="create-preview">
        <div class="create-tile original">
          <SpritePet role="aqiang" />
          <span>原角色</span>
        </div>
        <div class="create-tile frames">
          <div class="frame-strip">
            <SpritePet v-for="pose in [0, 1, 2]" :key="pose" role="aqiang" motion="typing" :pose="pose" />
          </div>
          <span>逐帧查看</span>
        </div>
        <div class="create-tile result">
          <SpritePet role="aqiang" motion="typing" :play-id="creatorPlay" :pose="creatorPlay ? undefined : 2" />
          <span>动作预览</span>
        </div>
      </div>
    </section>

    <section id="features" class="feature-guide shell" aria-labelledby="features-title">
      <div class="section-title">
        <p class="eyebrow"><img :src="brand('paw.png')" width="21" height="21" alt="" />桌角功能手册</p>
        <h2 id="features-title">这只桌宠都能做什么？</h2>
        <p>从摆上桌到拉好友开一局。这里按真实客户端写，告诉你能做什么，也告诉你从哪里打开。</p>
      </div>
      <div class="guide-layout">
        <nav class="guide-index" aria-label="功能手册目录">
          <a v-for="item in featureSections" :key="item.id" :href="'#guide-' + item.id"
            :aria-current="activeGuideId === item.id ? 'true' : undefined"
            aria-controls="guide-detail" @click="selectGuide($event, item.id)">
            <img :src="brand(item.icon)" width="24" height="24" alt="" loading="lazy" />
            <span>{{ item.label }}</span>
          </a>
        </nav>
        <article id="guide-detail" class="guide-card" aria-labelledby="guide-detail-title">
          <div class="guide-stage" :data-guide="activeGuide.id">
            <div class="guide-stage-copy">
              <p class="guide-label">{{ activeGuide.label }}</p>
              <h3 id="guide-detail-title">{{ activeGuide.title }}</h3>
              <p class="guide-intro">{{ activeGuide.intro }}</p>
            </div>
            <div class="guide-mascot" aria-hidden="true">
              <SpritePet :role="guideRoles[activeGuide.id]" motion="idle" />
            </div>
          </div>
          <ol class="guide-list">
            <li v-for="([title, detail], index) in activeGuide.features" :key="title">
              <span class="guide-number" aria-hidden="true">0{{ index + 1 }}</span>
              <div><h4>{{ title }}</h4><p>{{ detail }}</p></div>
            </li>
          </ol>
        </article>
      </div>
    </section>

    </template>

    <section id="download" class="downloads" aria-labelledby="download-title">
      <div class="shell">
        <div class="section-title centered">
          <component :is="onDownloadPage ? 'h1' : 'h2'" id="download-title">下载醒酒器桌宠</component>
          <p>选择与你电脑匹配的版本下载安装。</p>
          <p v-if="onDownloadPage">装过旧版？右键点「检查更新」。新版会在后台下载并验签，完成后再问是否安装。需要手动更新时，先退出桌宠再覆盖安装。</p>
        </div>
        <div class="download-grid">
          <article v-for="platform in platforms" :key="platform.name" class="download-card">
            <img :src="brand('actions/download.png')" width="40" height="40" alt="" />
            <div class="download-card-body">
              <h3>{{ platform.name }}</h3>
              <p>{{ platform.arch }} · {{ releaseVersion }}</p>
              <a class="btn btn-light download-button" :key="releaseVersion" :href="`${releaseDownloads}/v${releaseVersion}/Pets-Setup-${releaseVersion}-${platform.format}`">下载 {{ platform.name }} 版</a>
              <p v-if="onDownloadPage" class="download-note">{{ platform.guide }}</p>
            </div>
          </article>
        </div>
        <p class="release-link"><a :href="`https://github.com/giovan110109-blip/pets-releases/releases/tag/v${releaseVersion}`">查看 {{ releaseVersion }} 更新日志和完整附件</a></p>
        <div id="faq" class="faq">
          <h3>常见问题</h3>
          <details v-for="item in faq" :key="item.question">
            <summary>{{ item.question }}<img :src="brand('interface/chevron.webp')" alt="" width="21" height="21" /></summary>
            <p>{{ item.answer }}</p>
          </details>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="shell footer-inner">
      <a class="brand-lockup" :href="homeLink" :aria-label="onDownloadPage ? '醒酒器桌宠首页' : '醒酒器桌宠，返回顶部'">
        <span class="brand-logo"><img :src="brand('logo-dark.png')" width="330" height="90" alt="" /></span>
        <span class="brand-product">桌宠</span>
      </a>
      <nav class="footer-nav" aria-label="页脚导航">
        <a :href="blog">博客</a>
        <a href="#faq">常见问题</a>
        <a v-if="showGameAdmin" class="footer-admin" href="/admin/">后台管理</a>
      </nav>
    </div>
  </footer>
</template>
