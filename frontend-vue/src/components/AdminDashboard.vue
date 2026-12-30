<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'

interface CurrentUser {
  email: string
  name: string
  picture?: string
  role: string
}

interface OverviewData {
  uptimeSeconds: number
  startedAt: string
  memoryAllocMB: number
  goroutines: number
  connectedClients: number
  totalRooms: number
  waitingRooms: number
  playingRooms: number
  registeredUsers: number
  adminCount: number
  leaguePlayers: number
  superAdminEmail: string
}

interface RoomItem {
  roomId: string
  status: string
  visibility: string
  totalDeals: number
  dealNumber: number
  phase: string
  currentContract: string
  chatCount: number
  players: Array<{ seatIndex: number; name: string; isBot?: boolean; connected?: boolean }>
}

interface LeagueItem {
  rank: number
  name: string
  points: number
  gamesPlayed: number
  wins: number
  bestScore: number
  lastPlayed?: string
}

interface UserItem {
  email: string
  name: string
  picture?: string
  role: string
  loginCount: number
  firstLogin?: string
  lastLogin?: string
}

interface LogItem {
  time: string
  level: string
  event: string
  details: any
}

const props = defineProps<{
  authToken: string | null
  currentUser: CurrentUser | null
}>()

const emit = defineEmits<{
  (e: 'back'): void
  (e: 'google-login'): void
  (e: 'logout'): void
}>()

type TabId = 'overview' | 'rooms' | 'league' | 'users' | 'logs'
const activeTab = ref<TabId>('overview')
const statusMsg = ref<string | null>(null)
const statusOk = ref(true)
const loading = ref(false)

const overview = ref<OverviewData | null>(null)
const rooms = ref<RoomItem[]>([])
const league = ref<LeagueItem[]>([])
const users = ref<UserItem[]>([])
const logs = ref<LogItem[]>([])

const announceText = ref('')
const newAdminEmail = ref('')
const logLevelFilter = ref<'all' | 'info' | 'error'>('all')
const logSearch = ref('')

const isAuthorized = computed(() =>
  Boolean(props.authToken && props.currentUser && (props.currentUser.role === 'super_admin' || props.currentUser.role === 'admin'))
)
const isSuperAdmin = computed(() => props.currentUser?.role === 'super_admin')

const filteredLogs = computed(() => {
  const q = logSearch.value.trim().toLowerCase()
  return [...logs.value].reverse().filter(l => {
    if (logLevelFilter.value !== 'all' && l.level !== logLevelFilter.value) return false
    if (!q) return true
    return `${l.event} ${JSON.stringify(l.details || '')}`.toLowerCase().includes(q)
  })
})

function notify(msg: string, ok = true) {
  statusMsg.value = msg
  statusOk.value = ok
  setTimeout(() => {
    if (statusMsg.value === msg) statusMsg.value = null
  }, 4000)
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  if (d > 0) return `${d}g ${h}s ${m}d`
  if (h > 0) return `${h}s ${m}d`
  return `${m}d ${sec % 60}sn`
}

function roleLabel(role: string): string {
  if (role === 'super_admin') return '👑 Süper Admin'
  if (role === 'admin') return '🛡️ Admin'
  return 'Oyuncu'
}

async function apiFetch(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> || {}),
    Authorization: `Bearer ${props.authToken || ''}`
  }
  if (init.body) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, { ...init, headers })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`)
  return data
}

async function loadAll() {
  if (!isAuthorized.value) return
  loading.value = true
  try {
    const [ov, rm, lg, us, lgRes] = await Promise.all([
      apiFetch('/api/admin/overview'),
      apiFetch('/api/admin/rooms'),
      apiFetch('/api/admin/league'),
      apiFetch('/api/admin/users'),
      apiFetch('/api/admin/logs')
    ])
    overview.value = ov
    rooms.value = rm.rooms || []
    league.value = (lg.leaderboard || []).map((x: LeagueItem) => ({ ...x }))
    users.value = us.users || []
    logs.value = lgRes.logs || []
  } catch (err: any) {
    notify(err.message || 'Veriler alınamadı.', false)
  } finally {
    loading.value = false
  }
}

async function sendAnnouncement() {
  const text = announceText.value.trim()
  if (!text) return
  try {
    await apiFetch('/api/admin/announce', {
      method: 'POST',
      body: JSON.stringify({ message: text })
    })
    announceText.value = ''
    notify('Duyuru tüm bağlı oyunculara gönderildi!')
    loadAll()
  } catch (err: any) {
    notify(err.message, false)
  }
}

async function closeRoom(roomId: string) {
  if (!confirm(`${roomId} odasını zorla kapatmak istediğinize emin misiniz?`)) return
  try {
    const data = await apiFetch('/api/admin/rooms/close', {
      method: 'POST',
      body: JSON.stringify({ roomId })
    })
    rooms.value = data.rooms || []
    notify(`${roomId} odası kapatıldı.`)
    loadAll()
  } catch (err: any) {
    notify(err.message, false)
  }
}

async function saveLeagueRow(item: LeagueItem) {
  try {
    const data = await apiFetch('/api/admin/league/update', {
      method: 'POST',
      body: JSON.stringify({
        name: item.name,
        points: Number(item.points) || 0,
        gamesPlayed: Number(item.gamesPlayed) || 0,
        wins: Number(item.wins) || 0,
        bestScore: Number(item.bestScore) || 0
      })
    })
    league.value = (data.leaderboard || []).map((x: LeagueItem) => ({ ...x }))
    notify(`${item.name} güncellendi.`)
  } catch (err: any) {
    notify(err.message, false)
  }
}

async function deleteLeagueRow(name: string) {
  if (!confirm(`"${name}" oyuncusunu lig tablosundan silmek istediğinize emin misiniz?`)) return
  try {
    const data = await apiFetch('/api/admin/league/delete', {
      method: 'POST',
      body: JSON.stringify({ name })
    })
    league.value = (data.leaderboard || []).map((x: LeagueItem) => ({ ...x }))
    notify(`${name} silindi.`)
  } catch (err: any) {
    notify(err.message, false)
  }
}

async function resetLeague() {
  if (!confirm('TÜM lig puanları yedeklenip sıfırlanacak. Emin misiniz?')) return
  try {
    const data = await apiFetch('/api/admin/league/reset', { method: 'POST' })
    league.value = []
    notify(`Lig sıfırlandı (Yedek: ${data.backupFile})`)
    loadAll()
  } catch (err: any) {
    notify(err.message, false)
  }
}

function downloadLeagueJson() {
  const blob = new Blob([JSON.stringify(league.value, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `pronsoft-king-league-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(url)
}

async function setUserRole(email: string, role: 'admin' | 'user') {
  try {
    const data = await apiFetch('/api/admin/users/role', {
      method: 'POST',
      body: JSON.stringify({ email, role })
    })
    users.value = data.users || []
    notify(`${email} → ${role === 'admin' ? 'Admin yapıldı' : 'Admin yetkisi alındı'}.`)
  } catch (err: any) {
    notify(err.message, false)
  }
}

async function addAdminByEmail() {
  const email = newAdminEmail.value.trim().toLowerCase()
  if (!email || !email.includes('@')) {
    notify('Geçerli bir Google e-posta adresi girin.', false)
    return
  }
  await setUserRole(email, 'admin')
  newAdminEmail.value = ''
}

watch(isAuthorized, (val) => {
  if (val) loadAll()
})

onMounted(() => {
  if (isAuthorized.value) loadAll()
})
</script>

<template>
  <div id="admin-screen" class="screen-container">
    <!-- Giriş Yapılmamış -->
    <div v-if="!currentUser || !authToken" class="auth-card">
      <div class="logo-badge">🛡️</div>
      <h1>Admin Paneli</h1>
      <p class="subtitle">Sadece yetkili Google hesapları (erkanakgun@gmail.com ve atanan adminler) erişebilir.</p>
      <div class="auth-form">
        <button class="btn-auth google-btn" @click="emit('google-login')">Google ile Giriş Yap</button>
        <button class="btn-auth btn-secondary" @click="emit('back')">🏠 Ana Ekrana Dön</button>
      </div>
    </div>

    <!-- Yetkisiz Kullanıcı -->
    <div v-else-if="!isAuthorized" class="auth-card danger-modal">
      <div class="logo-badge">⛔</div>
      <h1 class="danger-title">Yetkisiz Erişim</h1>
      <p class="subtitle">
        <strong>{{ currentUser.email }}</strong> hesabının yönetim paneli yetkisi bulunmuyor.
        Yetki tanımlanması için Süper Admin ile iletişime geçin.
      </p>
      <div class="auth-form">
        <button class="btn-auth guest-btn" @click="emit('back')">🏠 Lobiye Dön</button>
        <button class="btn-auth btn-danger" @click="emit('logout')">Çıkış Yap</button>
      </div>
    </div>

    <!-- Yetkili Dashboard -->
    <div v-else class="admin-card">
      <div class="lobby-header">
        <div class="profile-badge">
          <span id="lobby-avatar">
            <img v-if="currentUser.picture" :src="currentUser.picture" alt="Avatar" class="avatar-img" />
            <template v-else>🛡️</template>
          </span>
          <div>
            <div class="lobby-name">
              Pronsoft King — Admin Dashboard
              <span class="role-badge" :class="currentUser.role">{{ roleLabel(currentUser.role) }}</span>
            </div>
            <div class="lobby-sub">{{ currentUser.name }} ({{ currentUser.email }})</div>
          </div>
        </div>
        <div class="mode-actions">
          <button class="btn-mini" :disabled="loading" @click="loadAll">🔄 Yenile</button>
          <button class="btn-mini btn-secondary" @click="emit('back')">🏠 Lobi</button>
          <button class="btn-danger" @click="emit('logout')">Çıkış</button>
        </div>
      </div>

      <div v-if="statusMsg" class="admin-toast" :class="{ ok: statusOk, err: !statusOk }">{{ statusMsg }}</div>

      <div class="admin-tabs">
        <button :class="{ active: activeTab === 'overview' }" @click="activeTab = 'overview'">📊 Genel Bakış</button>
        <button :class="{ active: activeTab === 'rooms' }" @click="activeTab = 'rooms'">🚪 Canlı Odalar ({{ rooms.length }})</button>
        <button :class="{ active: activeTab === 'league' }" @click="activeTab = 'league'">🏆 Lig Yönetimi ({{ league.length }})</button>
        <button :class="{ active: activeTab === 'users' }" @click="activeTab = 'users'">👥 Kullanıcılar ({{ users.length }})</button>
        <button :class="{ active: activeTab === 'logs' }" @click="activeTab = 'logs'">📜 Loglar ({{ logs.length }})</button>
      </div>

      <!-- TAB: OVERVIEW -->
      <div v-if="activeTab === 'overview'" class="admin-tab-body">
        <div class="kpi-grid">
          <div class="kpi-card">
            <span class="kpi-label">Aktif Bağlantı</span>
            <span class="kpi-value">{{ overview?.connectedClients ?? 0 }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Canlı Oda</span>
            <span class="kpi-value">{{ overview?.totalRooms ?? 0 }}</span>
            <span class="kpi-sub">Bekleyen: {{ overview?.waitingRooms ?? 0 }} · Oynanan: {{ overview?.playingRooms ?? 0 }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Kayıtlı Kullanıcı</span>
            <span class="kpi-value">{{ overview?.registeredUsers ?? 0 }}</span>
            <span class="kpi-sub">Admin: {{ overview?.adminCount ?? 0 }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Lig Oyuncusu</span>
            <span class="kpi-value">{{ overview?.leaguePlayers ?? 0 }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Çalışma Süresi</span>
            <span class="kpi-value">{{ formatUptime(overview?.uptimeSeconds ?? 0) }}</span>
          </div>
          <div class="kpi-card">
            <span class="kpi-label">Bellek / Goroutine</span>
            <span class="kpi-value">{{ (overview?.memoryAllocMB ?? 0).toFixed(1) }} MB</span>
            <span class="kpi-sub">{{ overview?.goroutines ?? 0 }} goroutine</span>
          </div>
        </div>

        <div class="lobby-panel mt-14">
          <h3>📢 Tüm Oyunculara Genel Duyuru Gönder</h3>
          <div class="chat-input-row">
            <input v-model="announceText" type="text" placeholder="Duyuru metnini yazın..." @keydown.enter="sendAnnouncement" />
            <button class="btn-green" @click="sendAnnouncement">Gönder</button>
          </div>
        </div>
      </div>

      <!-- TAB: ROOMS -->
      <div v-else-if="activeTab === 'rooms'" class="admin-tab-body">
        <div v-if="rooms.length === 0" class="empty-state">Şu anda aktif oda bulunmuyor.</div>
        <div v-else class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Oda Kodu</th><th>Durum</th><th>Tür</th><th>El / Kontrat</th><th>Oyuncular</th><th>Sohbet</th><th>İşlem</th></tr>
            </thead>
            <tbody>
              <tr v-for="r in rooms" :key="r.roomId">
                <td><span class="room-badge">{{ r.roomId }}</span></td>
                <td>{{ r.status }}</td>
                <td>{{ r.visibility === 'private' ? 'Özel' : 'Açık' }}</td>
                <td>{{ r.dealNumber }}/{{ r.totalDeals }} · {{ r.currentContract || '-' }}</td>
                <td class="left-cell">{{ r.players.map(p => `${p.name}${p.isBot ? ' (Bot)' : ''}`).join(', ') }}</td>
                <td>{{ r.chatCount }}</td>
                <td><button class="btn-danger btn-mini" @click="closeRoom(r.roomId)">Odayı Kapat</button></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- TAB: LEAGUE -->
      <div v-else-if="activeTab === 'league'" class="admin-tab-body">
        <div class="admin-toolbar">
          <button class="btn-mini btn-green-solid" @click="downloadLeagueJson">📥 JSON İndir</button>
          <button class="btn-danger btn-mini" @click="resetLeague">🗑️ Tüm Ligi Sıfırla</button>
        </div>
        <div v-if="league.length === 0" class="empty-state">Lig tablosu boş.</div>
        <div v-else class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Sıra</th><th>Oyuncu</th><th>Lig Puanı</th><th>Oyun</th><th>Galibiyet</th><th>En İyi Skor</th><th>İşlem</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in league" :key="item.name">
                <td>{{ item.rank }}</td>
                <td class="gold-text">{{ item.name }}</td>
                <td><input v-model.number="item.points" type="number" class="admin-num-input" /></td>
                <td><input v-model.number="item.gamesPlayed" type="number" class="admin-num-input" /></td>
                <td><input v-model.number="item.wins" type="number" class="admin-num-input" /></td>
                <td><input v-model.number="item.bestScore" type="number" class="admin-num-input" /></td>
                <td class="admin-row-actions">
                  <button class="btn-mini btn-green-solid" @click="saveLeagueRow(item)">Kaydet</button>
                  <button class="btn-danger btn-mini" @click="deleteLeagueRow(item.name)">Sil</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- TAB: USERS -->
      <div v-else-if="activeTab === 'users'" class="admin-tab-body">
        <div v-if="isSuperAdmin" class="lobby-panel mb-12">
          <h3>➕ Yeni Admin E-postası Ekle (Ön Yetkilendirme)</h3>
          <div class="chat-input-row">
            <input v-model="newAdminEmail" type="email" placeholder="ornek@gmail.com" @keydown.enter="addAdminByEmail" />
            <button class="btn-green" @click="addAdminByEmail">Admin Olarak Ekle</button>
          </div>
        </div>
        <p v-else class="league-rule-note">Rol atama/kaldırma işlemleri yalnızca Süper Admin ({{ overview?.superAdminEmail }}) tarafından yapılabilir.</p>

        <div class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Kullanıcı</th><th>E-posta</th><th>Rol</th><th>Giriş</th><th>Son Giriş</th><th v-if="isSuperAdmin">Rol Yönetimi</th></tr>
            </thead>
            <tbody>
              <tr v-for="u in users" :key="u.email">
                <td class="left-cell">
                  <img v-if="u.picture" :src="u.picture" alt="" class="mini-avatar" />
                  <strong>{{ u.name || u.email }}</strong>
                </td>
                <td>{{ u.email }}</td>
                <td><span class="role-badge" :class="u.role">{{ roleLabel(u.role) }}</span></td>
                <td>{{ u.loginCount }}</td>
                <td>{{ u.lastLogin ? new Date(u.lastLogin).toLocaleString('tr-TR') : 'Henüz girmedi' }}</td>
                <td v-if="isSuperAdmin">
                  <span v-if="u.role === 'super_admin'" class="muted">Sabit</span>
                  <button v-else-if="u.role === 'admin'" class="btn-danger btn-mini" @click="setUserRole(u.email, 'user')">Adminliği Al</button>
                  <button v-else class="btn-mini btn-green-solid" @click="setUserRole(u.email, 'admin')">Admin Yap</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- TAB: LOGS -->
      <div v-else-if="activeTab === 'logs'" class="admin-tab-body">
        <div class="admin-toolbar">
          <select v-model="logLevelFilter" class="mini-select">
            <option value="all">Tümü</option>
            <option value="info">INFO</option>
            <option value="error">ERROR</option>
          </select>
          <input v-model="logSearch" type="text" placeholder="Olay veya detay ara..." class="log-search-input" />
        </div>
        <div class="table-scroll logs-scroll">
          <table class="data-table log-table">
            <thead><tr><th>Zaman</th><th>Seviye</th><th>Olay</th><th>Detay</th></tr></thead>
            <tbody>
              <tr v-for="(l, idx) in filteredLogs" :key="`log-${idx}`">
                <td class="nowrap">{{ new Date(l.time).toLocaleString('tr-TR') }}</td>
                <td :class="l.level === 'error' ? 'neg' : 'pos'">{{ l.level.toUpperCase() }}</td>
                <td><strong>{{ l.event }}</strong></td>
                <td class="left-cell mono">{{ JSON.stringify(l.details) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
