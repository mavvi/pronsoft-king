<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import {
  type Card,
  type GameAlert,
  type GameState,
  type Suit,
  SUITS,
  SUIT_NAMES,
  SUIT_SYMBOLS,
  CONTRACT_NAMES,
  formatCard,
  rankToString,
  createInitialGameState,
  startNewDeal,
  getAvailableContracts,
  recommendContract,
  applyContract,
  getLegalMoves,
  explainIllegalMove,
  playCard as enginePlayCard,
  chooseBotCard,
  getSmartHint,
  computeLeaguePoints
} from './kingEngine'
import AdminDashboard from './components/AdminDashboard.vue'

type ScreenType = 'auth' | 'lobby' | 'waiting' | 'table' | 'admin'

interface OnlineRoomPlayer {
  seatIndex: number
  name: string
  isBot?: boolean
  connected?: boolean
}

interface PublicRoomInfo {
  roomId: string
  playerCount: number
  maxPlayers: number
  totalDeals: number
  hostName: string
  visibility: string
}

interface ChatItem {
  sender: string
  text: string
  time: string
  system?: boolean
}

interface LeaderboardEntry {
  rank: number
  name: string
  points: number
  gamesPlayed: number
  wins: number
  bestScore: number
  lastPlayed?: string
}

declare global {
  interface Window {
    GOOGLE_CLIENT_ID?: string
    google?: any
  }
}

const ALL_CONTRACT_CODES = [
  'EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI',
  'KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB'
]
const QUOTA_KEYS = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI', 'KOZ']

// ---- UI State ----
const currentScreen = ref<ScreenType>('auth')
const playerName = ref<string>('Siz')
const avatarPicture = ref<string | null>(null)
const authToken = ref<string | null>(null)
const userEmail = ref<string>('')
const userRole = ref<string>('guest')
const announcementBanner = ref<{ sender: string; message: string; time: string } | null>(null)
let announcementTimer: ReturnType<typeof setTimeout> | null = null
const isAdmin = computed(() => userRole.value === 'super_admin' || userRole.value === 'admin')
const currentUserObj = computed(() =>
  userEmail.value && authToken.value
    ? { email: userEmail.value, name: playerName.value, picture: avatarPicture.value || undefined, role: userRole.value }
    : null
)
const gameState = ref<GameState | null>(null)
const fourColorDeck = ref<boolean>(false)
const soundEnabled = ref<boolean>(true)
const botDelay = ref<number>(450)
const showingCompletedTrick = ref<boolean>(false)
const toastMessage = ref<string | null>(null)
const toastSuccess = ref<boolean>(false)
const hintCardKey = ref<string | null>(null)
let gameGeneration = 0
let leagueSubmittedForGen = -1
let toastTimer: ReturnType<typeof setTimeout> | null = null
let trickTimer: ReturnType<typeof setTimeout> | null = null
let lastDisplayedTrickId: string | null = null
let lastShownAlertId: string | null = null
let pendingRedealAction: (() => void) | null = null

// ---- Modals ----
const showContractModal = ref(false)
const showNewGameModal = ref(false)
const showScorecardModal = ref(false)
const showRulesModal = ref(false)
const showLastTrickModal = ref(false)
const showQuotasModal = ref(false)
const showRifkiRedealModal = ref(false)
const showSummaryModal = ref(false)
const showLeagueModal = ref(false)
const showGameChatModal = ref(false)
const rifkiRedealMessage = ref('')
const leagueSavedNotice = ref(false)

// ---- Lobby, Waiting Room, Chat, League ----
const publicRooms = ref<PublicRoomInfo[]>([])
const leaderboard = ref<LeaderboardEntry[]>([])
const lobbyChatMessages = ref<ChatItem[]>([])
const lobbyChatInput = ref('')
const createRoomDeals = ref<number>(20)
const createRoomVisibility = ref<'public' | 'private'>('public')
const roomCodeInput = ref('')

const isOnlineMode = ref(false)
const onlineRoomCode = ref<string | null>(null)
const onlinePlayerSeat = ref<number>(0)
const onlineHostSeat = ref<number>(0)
const onlineRoomDeals = ref<number>(20)
const onlineRoomVisibility = ref<string>('public')
const onlineNickname = ref('Oyuncu')
const lobbyPlayers = ref<OnlineRoomPlayer[]>([])
const roomChatMessages = ref<ChatItem[]>([])
const roomChatInput = ref('')
const unreadChatCount = ref(0)

const lobbyChatRef = ref<HTMLElement | null>(null)
const waitingChatRef = ref<HTMLElement | null>(null)
const gameChatRef = ref<HTMLElement | null>(null)

let wsClient: WebSocket | null = null
let pendingWsQueue: Array<Record<string, any>> = []
let reconnectTimer: ReturnType<typeof setTimeout> | null = null

// ---- Sound ----
let audioCtx: AudioContext | null = null
function playSound(type: 'card' | 'trick') {
  if (!soundEnabled.value) return
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)()
    const osc = audioCtx.createOscillator()
    const gain = audioCtx.createGain()
    osc.connect(gain)
    gain.connect(audioCtx.destination)
    osc.type = 'sine'
    osc.frequency.setValueAtTime(type === 'card' ? 440 : 660, audioCtx.currentTime)
    gain.gain.setValueAtTime(0.07, audioCtx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12)
    osc.start()
    osc.stop(audioCtx.currentTime + 0.12)
  } catch {}
}

function showToast(msg: string, success = false) {
  toastMessage.value = msg
  toastSuccess.value = success
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toastMessage.value = null }, 3400)
}

function scrollToBottom(el: HTMLElement | null) {
  nextTick(() => {
    if (el) el.scrollTop = el.scrollHeight
  })
}

// ---- Storage helpers ----
function saveUserSession(name: string, provider: string, picture?: string, extra?: { email?: string; role?: string; token?: string | null }) {
  try {
    localStorage.setItem('king_user', JSON.stringify({
      name,
      provider,
      picture,
      email: extra?.email || '',
      role: extra?.role || 'guest',
      token: extra?.token || null
    }))
  } catch {}
}

function openAdminPanel() {
  try { window.history.pushState({}, '', '/admin') } catch {}
  currentScreen.value = 'admin'
}

function closeAdminPanel() {
  try { window.history.pushState({}, '', '/') } catch {}
  if (authToken.value || localStorage.getItem('king_user')) {
    enterLobby()
  } else {
    currentScreen.value = 'auth'
  }
}

function saveOnlineSession(roomId: string, seatIndex: number, nickname: string) {
  try {
    localStorage.setItem('king_online_session', JSON.stringify({ roomId, seatIndex, nickname }))
  } catch {}
}

function clearOnlineSession() {
  try { localStorage.removeItem('king_online_session') } catch {}
}

function loadOnlineSession(): { roomId: string; seatIndex: number; nickname?: string } | null {
  try {
    const raw = localStorage.getItem('king_online_session')
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.roomId === 'string' && parsed.roomId && typeof parsed.seatIndex === 'number') {
      return parsed
    }
  } catch {}
  return null
}

// ---- League API ----
async function fetchLeague() {
  try {
    const res = await fetch('/api/league')
    if (!res.ok) return
    const data = await res.json()
    if (Array.isArray(data.leaderboard)) leaderboard.value = data.leaderboard
  } catch {}
}

async function recordSinglePlayerLeague(scores: number[]) {
  if (leagueSubmittedForGen === gameGeneration) return
  leagueSubmittedForGen = gameGeneration
  try {
    const res = await fetch('/api/league/record', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: playerName.value, scores: scores.slice(0, 4), playerSeat: 0 })
    })
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data.leaderboard)) leaderboard.value = data.leaderboard
      leagueSavedNotice.value = true
    }
  } catch {}
}

function enterLobby() {
  onlineNickname.value = playerName.value
  currentScreen.value = 'lobby'
  fetchLeague()
  connectWebSocket()
  sendWsMessage('GET_ROOM_LIST')
  sendWsMessage('GET_LEAGUE')
}

// ---- Auth & Lobby ----
function handleGoogleLogin() {
  if (window.GOOGLE_CLIENT_ID && window.google?.accounts?.id) {
    try {
      window.google.accounts.id.initialize({
        client_id: window.GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential
      })
      window.google.accounts.id.prompt()
      return
    } catch {}
  }
  const name = playerName.value.trim() || 'Google Oyuncusu'
  playerName.value = name
  saveUserSession(name, 'google')
  showToast(`Google ile giriş yapıldı: ${name} (Hızlı Akış)`, true)
  enterLobby()
}

async function handleGoogleCredential(response: any) {
  if (!response?.credential) {
    showToast('Google kimlik doğrulama başarısız oldu.')
    return
  }
  try {
    const res = await fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: response.credential })
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || !data.success || !data.user) {
      showToast(data.message || 'Google doğrulaması başarısız oldu.')
      return
    }
    playerName.value = data.user.name || data.user.email || 'Google Oyuncusu'
    userEmail.value = data.user.email || ''
    userRole.value = data.user.role || 'user'
    authToken.value = data.token || null
    avatarPicture.value = data.user.picture || null
    saveUserSession(playerName.value, 'google', data.user.picture, {
      email: userEmail.value,
      role: userRole.value,
      token: authToken.value
    })
    showToast(`Hoş geldiniz, ${playerName.value}!`, true)
    if (currentScreen.value === 'admin' || window.location.pathname === '/admin') {
      currentScreen.value = 'admin'
    } else {
      enterLobby()
    }
  } catch {
    showToast('Google oturum doğrulaması sırasında bağlantı hatası oluştu.')
  }
}

function handleGuestLogin() {
  const name = playerName.value.trim() || 'Misafir Oyuncu'
  playerName.value = name
  authToken.value = null
  userEmail.value = ''
  userRole.value = 'guest'
  saveUserSession(name, 'guest')
  showToast(`Misafir olarak giriş yapıldı: ${name}`, true)
  enterLobby()
}

function handleLogout() {
  try { localStorage.removeItem('king_user') } catch {}
  try { window.history.pushState({}, '', '/') } catch {}
  clearOnlineSession()
  if (onlineRoomCode.value) leaveOnlineRoom()
  avatarPicture.value = null
  authToken.value = null
  userEmail.value = ''
  userRole.value = 'guest'
  showToast('Hesaptan çıkış yapıldı.')
  currentScreen.value = 'auth'
}

function returnToLobby() {
  if (isOnlineMode.value && onlineRoomCode.value) {
    leaveOnlineRoom()
  } else {
    isOnlineMode.value = false
  }
  showContractModal.value = false
  showSummaryModal.value = false
  showGameChatModal.value = false
  unreadChatCount.value = 0
  enterLobby()
}

function openGameChat() {
  unreadChatCount.value = 0
  showGameChatModal.value = true
  scrollToBottom(gameChatRef.value)
}

function openLeagueModal() {
  fetchLeague()
  showLeagueModal.value = true
}

// ---- Computed Game Views ----
const mySeat = computed(() => (isOnlineMode.value ? onlinePlayerSeat.value : 0))
const seatMap = computed(() => ({
  south: mySeat.value,
  west: (mySeat.value + 1) % 4,
  north: (mySeat.value + 2) % 4,
  east: (mySeat.value + 3) % 4
}))

const contractLabel = computed(() => {
  const gs = gameState.value
  if (!gs || !gs.currentContract) return 'Seçiliyor'
  if (gs.currentContract === 'KOZ' && gs.trumpSuit) return `${SUIT_NAMES[gs.trumpSuit]} Koz`
  return CONTRACT_NAMES[gs.currentContract] || gs.currentContract
})

const statusTrumpText = computed(() => {
  const gs = gameState.value
  if (!gs) return 'Koz: -'
  if (gs.currentContract === 'KOZ' && gs.trumpSuit) {
    return `Koz: ${SUIT_SYMBOLS[gs.trumpSuit]} ${SUIT_NAMES[gs.trumpSuit]} (${gs.trumpBroken ? 'Çıktı' : 'Çıkmadı'})`
  }
  if (gs.currentContract === 'KUPA_ALMAZ' || gs.currentContract === 'RIFKI') {
    return `Kupa: ${gs.heartsBroken ? 'Çıktı' : 'Çıkmadı'}`
  }
  return 'Koz: -'
})

const playerHand = computed(() => {
  const gs = gameState.value
  if (!gs) return []
  return (gs.hands[mySeat.value] || []).filter(c => !c.hidden)
})

const legalMoveSet = computed(() => {
  const gs = gameState.value
  if (!gs || gs.phase !== 'PLAYING' || gs.currentPlayer !== mySeat.value || showingCompletedTrick.value) {
    return new Set<string>()
  }
  return new Set(getLegalMoves(gs, mySeat.value).map(c => `${c.suit}-${c.rank}`))
})

const displayedTrickEntries = computed(() => {
  const gs = gameState.value
  if (!gs) return []
  if (showingCompletedTrick.value && gs.lastCompletedTrick) return gs.lastCompletedTrick.cards
  return gs.table || []
})

function posClassForSeat(playerIndex: number): string {
  const diff = (playerIndex - mySeat.value + 4) % 4
  if (diff === 1) return 'pos-west'
  if (diff === 2) return 'pos-north'
  if (diff === 3) return 'pos-east'
  return 'pos-south'
}

const isMyTurn = computed(() => {
  const gs = gameState.value
  return Boolean(gs && gs.phase === 'PLAYING' && gs.currentPlayer === mySeat.value && !showingCompletedTrick.value)
})

const availableContractSet = computed(() => {
  const gs = gameState.value
  if (!gs) return new Set<string>()
  return new Set(getAvailableContracts(gs, mySeat.value))
})

const recommendedContractCode = computed(() => {
  const gs = gameState.value
  if (!gs) return 'KOZ_SPADE'
  return recommendContract(gs, mySeat.value)
})

const handPreviewBySuit = computed(() => {
  const suits: Record<Suit, Card[]> = { S: [], H: [], D: [], C: [] }
  const gs = gameState.value
  if (!gs) return suits
  for (const c of (gs.hands[mySeat.value] || []).filter(x => !x.hidden)) {
    suits[c.suit].push(c)
  }
  SUITS.forEach(s => suits[s].sort((a, b) => b.rank - a.rank))
  return suits
})

const penaltyTrackerInfo = computed(() => {
  const gs = gameState.value
  if (!gs || !gs.currentDealStats) return null
  const stats = gs.currentDealStats
  const c = gs.currentContract
  if (c === 'RIFKI') return { kind: 'RIFKI' as const, rifkiTakenBy: stats.rifkiTakenBy }
  if (c === 'KUPA_ALMAZ') {
    const bySeat = stats.heartsCardsTaken || [[], [], [], []]
    const total = bySeat.reduce((a, b) => a + b.length, 0)
    return { kind: 'LIST' as const, title: `Alınan Kupalar (${total}/13 — Kalan: ${13 - total})`, bySeat, remaining: [] as Card[], remainingLabel: '' }
  }
  if (c === 'KIZ_ALMAZ') {
    const bySeat = stats.queensCardsTaken || [[], [], [], []]
    const takenKeys = new Set(bySeat.flat().map(x => `${x.suit}-${x.rank}`))
    const remaining = SUITS.map(s => ({ suit: s, rank: 12 })).filter(x => !takenKeys.has(`${x.suit}-${x.rank}`))
    const total = bySeat.reduce((a, b) => a + b.length, 0)
    return { kind: 'LIST' as const, title: `Alınan Kızlar (${total}/4 — Kalan: ${4 - total})`, bySeat, remaining, remainingLabel: 'Kalan Kızlar' }
  }
  if (c === 'ERKEK_ALMAZ') {
    const bySeat = stats.kingsAndJacksCardsTaken || [[], [], [], []]
    const takenKeys = new Set(bySeat.flat().map(x => `${x.suit}-${x.rank}`))
    const remaining = SUITS.flatMap(s => [{ suit: s, rank: 13 }, { suit: s, rank: 11 }]).filter(x => !takenKeys.has(`${x.suit}-${x.rank}`))
    const total = bySeat.reduce((a, b) => a + b.length, 0)
    return { kind: 'LIST' as const, title: `Alınan Erkekler (K/J) (${total}/8 — Kalan: ${8 - total})`, bySeat, remaining, remainingLabel: 'Kalan Erkekler' }
  }
  return null
})

function takenCardsForSeat(seat: number): Card[] {
  const gs = gameState.value
  if (!gs || !gs.currentDealStats) return []
  const c = gs.currentContract
  if (c === 'KUPA_ALMAZ') return gs.currentDealStats.heartsCardsTaken?.[seat] || []
  if (c === 'KIZ_ALMAZ') return gs.currentDealStats.queensCardsTaken?.[seat] || []
  if (c === 'ERKEK_ALMAZ') return gs.currentDealStats.kingsAndJacksCardsTaken?.[seat] || []
  if (c === 'RIFKI' && gs.currentDealStats.rifkiTakenBy === seat) return [{ suit: 'H', rank: 13 }]
  return []
}

const lastDealSummary = computed(() => {
  const gs = gameState.value
  if (!gs || gs.history.length === 0) return null
  return gs.history[gs.history.length - 1]
})

const finalStandings = computed(() => {
  const gs = gameState.value
  if (!gs) return []
  const awarded = computeLeaguePoints(gs.scores)
  return gs.players
    .map((name, seat) => ({
      name,
      seat,
      score: gs.scores[seat] || 0,
      leaguePoints: awarded[seat] || 0
    }))
    .sort((a, b) => b.score - a.score)
    .map((item, idx) => ({ ...item, rank: idx + 1 }))
})

function rankMedal(rank: number): string {
  if (rank === 1) return '🥇'
  if (rank === 2) return '🥈'
  if (rank === 3) return '🥉'
  return `${rank}.`
}

function cardColorClass(suit: Suit) {
  return suit === 'H' || suit === 'D' ? 'red' : 'black'
}

// ---- Single Player Flow ----
function startSingleGameMode(deals = 20) {
  isOnlineMode.value = false
  showNewGameModal.value = false
  showSummaryModal.value = false
  showRifkiRedealModal.value = false
  showGameChatModal.value = false
  leagueSavedNotice.value = false
  gameGeneration++
  showingCompletedTrick.value = false
  lastDisplayedTrickId = null
  lastShownAlertId = null
  hintCardKey.value = null
  if (trickTimer) { clearTimeout(trickTimer); trickTimer = null }

  const gs = createInitialGameState(deals)
  gs.players[0] = playerName.value
  startNewDeal(gs)
  gameState.value = gs
  currentScreen.value = 'table'

  if (gs.selectorIndex === 0) showContractModal.value = true
  else setTimeout(runBotContractSelection, botDelay.value)
}

function showRifkiWarning(alert: GameAlert, onContinue: () => void) {
  showToast(alert.message, false)
  rifkiRedealMessage.value = alert.message
  pendingRedealAction = onContinue
  showRifkiRedealModal.value = true
}

function acknowledgeRifkiRedeal() {
  showRifkiRedealModal.value = false
  const cb = pendingRedealAction
  pendingRedealAction = null
  if (cb) cb()
}

function selectContract(code: string) {
  const gs = gameState.value
  if (!gs) return
  if (isOnlineMode.value) {
    showContractModal.value = false
    sendWsMessage('SELECT_CONTRACT', { roomId: onlineRoomCode.value, contract: code })
    return
  }

  const ok = applyContract(gs, code)
  showContractModal.value = false
  if (!ok && gs.lastAlert && gs.lastAlert.type === 'RIFKI_REDEAL') {
    showRifkiWarning(gs.lastAlert, () => { showContractModal.value = true })
    return
  }
  showToast(`Kontrat seçildi: ${CONTRACT_NAMES[code] || code}`, true)
  checkBotTurn()
}

function runBotContractSelection() {
  const gs = gameState.value
  if (!gs || gs.phase !== 'CONTRACT_SELECTION' || isOnlineMode.value) return
  const botIdx = gs.selectorIndex
  const chosen = recommendContract(gs, botIdx)
  const ok = applyContract(gs, chosen)
  if (!ok && gs.lastAlert && gs.lastAlert.type === 'RIFKI_REDEAL') {
    showRifkiWarning(gs.lastAlert, () => { setTimeout(runBotContractSelection, botDelay.value) })
    return
  }
  showToast(`${gs.players[botIdx]} kontrat seçti: ${CONTRACT_NAMES[chosen] || chosen}`)
  if (gs.phase === 'CONTRACT_SELECTION') {
    if (gs.selectorIndex === 0) showContractModal.value = true
    else setTimeout(runBotContractSelection, botDelay.value)
  } else {
    checkBotTurn()
  }
}

function onPlayerCardClick(card: Card) {
  const gs = gameState.value
  if (!gs || !isMyTurn.value) return
  const key = `${card.suit}-${card.rank}`
  if (!legalMoveSet.value.has(key)) {
    showToast(explainIllegalMove(gs, mySeat.value, card) || 'Bu kart kurallara göre şu anda oynanamaz.')
    return
  }
  hintCardKey.value = null
  playSound('card')

  if (isOnlineMode.value) {
    sendWsMessage('PLAY_CARD', { roomId: onlineRoomCode.value, card: { suit: card.suit, rank: card.rank } })
    return
  }

  const res = enginePlayCard(gs, 0, card)
  if (!res.success) {
    showToast(res.message || 'Geçersiz hamle!')
    return
  }
  if (gs.table.length === 0 && gs.lastCompletedTrick) handleTrickEnd()
  else checkBotTurn()
}

function checkBotTurn() {
  const gs = gameState.value
  if (!gs || isOnlineMode.value || gs.phase !== 'PLAYING' || showingCompletedTrick.value) return
  if (gs.currentPlayer === 0) return
  const botIdx = gs.currentPlayer
  const gen = gameGeneration
  setTimeout(() => {
    const cur = gameState.value
    if (gen !== gameGeneration || !cur || cur.phase !== 'PLAYING' || showingCompletedTrick.value || cur.currentPlayer !== botIdx) return
    const chosen = chooseBotCard(cur, botIdx)
    if (!chosen) return
    playSound('card')
    enginePlayCard(cur, botIdx, chosen)
    if (cur.table.length === 0 && cur.lastCompletedTrick) handleTrickEnd()
    else checkBotTurn()
  }, botDelay.value)
}

function handleTrickEnd() {
  showingCompletedTrick.value = true
  playSound('trick')
  const gen = gameGeneration
  const duration = botDelay.value === 200 ? 550 : 1200
  if (trickTimer) clearTimeout(trickTimer)
  trickTimer = setTimeout(() => {
    trickTimer = null
    if (gen !== gameGeneration || !gameState.value) return
    showingCompletedTrick.value = false
    if (gameState.value.phase === 'DEAL_END') {
      showSummaryModal.value = true
    } else if (gameState.value.phase === 'GAME_END') {
      recordSinglePlayerLeague(gameState.value.scores)
      showSummaryModal.value = true
    } else {
      checkBotTurn()
    }
  }, duration)
}

function nextDealOrRestart() {
  const gs = gameState.value
  if (!gs) return
  if (gs.phase === 'GAME_END') {
    showSummaryModal.value = false
    if (isOnlineMode.value) clearOnlineSession()
    isOnlineMode.value = false
    onlineRoomCode.value = null
    enterLobby()
    return
  }
  showSummaryModal.value = false
  if (isOnlineMode.value) {
    sendWsMessage('NEXT_DEAL', { roomId: onlineRoomCode.value })
    return
  }
  startNewDeal(gs)
  if (gs.selectorIndex === 0) showContractModal.value = true
  else setTimeout(runBotContractSelection, botDelay.value)
}

function getHint() {
  const gs = gameState.value
  if (!gs || !isMyTurn.value) {
    showToast('Şu anda sıra sizde değil veya oyun oynanmıyor.')
    return
  }
  const hint = getSmartHint(gs, mySeat.value)
  if (hint.card) {
    hintCardKey.value = `${hint.card.suit}-${hint.card.rank}`
    showToast(`💡 İpucu: ${hint.message} (${formatCard(hint.card)})`, true)
  } else {
    showToast('Geçerli hamle bulunamadı.')
  }
}

function openLastTrick() {
  const gs = gameState.value
  if (!gs?.lastCompletedTrick || gs.lastCompletedTrick.cards.length === 0) {
    showToast('Henüz tamamlanan löve yok.')
    return
  }
  showLastTrickModal.value = true
}

// ---- WebSocket Online Multiplayer ----
function getWebSocketUrl() {
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://'
  return `${proto}${location.host}/ws`
}

function connectWebSocket(): WebSocket {
  if (wsClient && (wsClient.readyState === WebSocket.OPEN || wsClient.readyState === WebSocket.CONNECTING)) {
    return wsClient
  }
  wsClient = new WebSocket(getWebSocketUrl())
  wsClient.onopen = () => {
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
    const queue = pendingWsQueue.splice(0, pendingWsQueue.length)
    let sentRejoin = false
    for (const msg of queue) {
      if (msg.type === 'REJOIN_ROOM') sentRejoin = true
      wsClient?.send(JSON.stringify(msg))
    }
    if (!sentRejoin && isOnlineMode.value && onlineRoomCode.value) {
      wsClient?.send(JSON.stringify({
        type: 'REJOIN_ROOM',
        roomId: onlineRoomCode.value,
        seatIndex: onlinePlayerSeat.value,
        playerName: playerName.value
      }))
    }
  }
  wsClient.onmessage = (event) => {
    try { handleServerMessage(JSON.parse(event.data)) } catch {}
  }
  wsClient.onerror = () => {
    showToast('Online sunucu bağlantı hatası!')
  }
  wsClient.onclose = () => {
    wsClient = null
    if (isOnlineMode.value && onlineRoomCode.value && !reconnectTimer) {
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null
        if (isOnlineMode.value && onlineRoomCode.value) connectWebSocket()
      }, 2000)
    }
  }
  return wsClient
}

function sendWsMessage(type: string, payload: Record<string, any> = {}) {
  const msg = { type, ...payload }
  const client = connectWebSocket()
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify(msg))
  } else {
    pendingWsQueue.push(msg)
  }
}

function createOnlineRoom() {
  const nick = onlineNickname.value.trim() || playerName.value
  playerName.value = nick
  roomChatMessages.value = []
  unreadChatCount.value = 0
  sendWsMessage('CREATE_ROOM', {
    nickname: nick,
    totalDeals: createRoomDeals.value,
    visibility: createRoomVisibility.value
  })
}

function joinOnlineRoom(explicitCode?: string) {
  const code = (explicitCode ?? roomCodeInput.value).trim().toUpperCase()
  const nick = onlineNickname.value.trim() || playerName.value
  if (!code) {
    showToast('Lütfen geçerli bir oda kodu girin.')
    return
  }
  playerName.value = nick
  roomChatMessages.value = []
  unreadChatCount.value = 0
  sendWsMessage('JOIN_ROOM', { roomId: code, nickname: nick })
}

function leaveOnlineRoom() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
  if (onlineRoomCode.value) sendWsMessage('LEAVE_ROOM', { roomId: onlineRoomCode.value })
  onlineRoomCode.value = null
  isOnlineMode.value = false
  roomChatMessages.value = []
  unreadChatCount.value = 0
  clearOnlineSession()
  showToast('Odadan ayrıldınız.')
  enterLobby()
}

function startOnlineGameAsHost() {
  if (onlineRoomCode.value) {
    sendWsMessage('START_GAME', { roomId: onlineRoomCode.value, totalDeals: onlineRoomDeals.value })
  }
}

function copyRoomCode() {
  if (!onlineRoomCode.value) return
  navigator.clipboard?.writeText(onlineRoomCode.value)
    .then(() => showToast('Oda kodu panoya kopyalandı!', true))
    .catch(() => showToast(`Oda kodu: ${onlineRoomCode.value}`))
}

function sendLobbyChat() {
  const text = lobbyChatInput.value.trim()
  if (!text) return
  sendWsMessage('LOBBY_CHAT', { sender: playerName.value, text })
  lobbyChatInput.value = ''
}

function sendRoomChat() {
  const text = roomChatInput.value.trim()
  if (!text || !onlineRoomCode.value) return
  sendWsMessage('CHAT_MESSAGE', { roomId: onlineRoomCode.value, text })
  roomChatInput.value = ''
}

function handleServerMessage(msg: any) {
  switch (msg.type) {
    case 'ROOM_LIST':
      publicRooms.value = Array.isArray(msg.rooms) ? msg.rooms : []
      break

    case 'LEAGUE_UPDATE':
      if (Array.isArray(msg.leaderboard)) leaderboard.value = msg.leaderboard
      break

    case 'ANNOUNCEMENT':
      announcementBanner.value = { sender: msg.sender || 'Yönetici', message: msg.message || '', time: msg.time || '' }
      showToast(`📢 Duyuru: ${msg.message}`, true)
      if (announcementTimer) clearTimeout(announcementTimer)
      announcementTimer = setTimeout(() => { announcementBanner.value = null }, 9000)
      break

    case 'LOBBY_CHAT_HISTORY':
      lobbyChatMessages.value = Array.isArray(msg.messages) ? msg.messages : []
      scrollToBottom(lobbyChatRef.value)
      break

    case 'LOBBY_CHAT':
      lobbyChatMessages.value.push({ sender: msg.sender, text: msg.text, time: msg.time || '' })
      if (lobbyChatMessages.value.length > 50) lobbyChatMessages.value.shift()
      scrollToBottom(lobbyChatRef.value)
      break

    case 'CHAT_HISTORY':
      roomChatMessages.value = Array.isArray(msg.messages) ? msg.messages : []
      scrollToBottom(waitingChatRef.value)
      scrollToBottom(gameChatRef.value)
      break

    case 'CHAT_MESSAGE':
      roomChatMessages.value.push({
        sender: msg.sender,
        text: msg.text,
        time: msg.time || '',
        system: Boolean(msg.system)
      })
      if (currentScreen.value === 'table' && !showGameChatModal.value && !msg.system) {
        unreadChatCount.value++
      }
      scrollToBottom(waitingChatRef.value)
      scrollToBottom(gameChatRef.value)
      break

    case 'STATE_UPDATE': {
      isOnlineMode.value = true
      if (typeof msg.seatIndex === 'number') onlinePlayerSeat.value = msg.seatIndex
      if (msg.room?.roomId) onlineRoomCode.value = msg.room.roomId
      if (typeof msg.room?.hostSeat === 'number') onlineHostSeat.value = msg.room.hostSeat
      if (typeof msg.room?.totalDeals === 'number') onlineRoomDeals.value = msg.room.totalDeals
      if (typeof msg.room?.visibility === 'string') onlineRoomVisibility.value = msg.room.visibility
      if (Array.isArray(msg.room?.players)) lobbyPlayers.value = msg.room.players

      const gs = msg.gameState as GameState | null
      if (onlineRoomCode.value && (!gs || gs.phase !== 'GAME_END')) {
        saveOnlineSession(onlineRoomCode.value, onlinePlayerSeat.value, playerName.value)
      } else if (gs?.phase === 'GAME_END') {
        leagueSavedNotice.value = true
        clearOnlineSession()
      }

      if (msg.room?.status === 'WAITING') {
        currentScreen.value = 'waiting'
        showContractModal.value = false
        showSummaryModal.value = false
        scrollToBottom(waitingChatRef.value)
        return
      }

      if (!gs) return
      currentScreen.value = 'table'
      gameState.value = gs

      if (gs.table && gs.table.length > 0) {
        showingCompletedTrick.value = false
        if (trickTimer) { clearTimeout(trickTimer); trickTimer = null }
      }

      if (gs.lastAlert && gs.lastAlert.type === 'RIFKI_REDEAL' && gs.lastAlert.id !== lastShownAlertId) {
        lastShownAlertId = gs.lastAlert.id
        showContractModal.value = false
        showRifkiWarning(gs.lastAlert, () => {
          if (gameState.value?.phase === 'CONTRACT_SELECTION' && gameState.value.selectorIndex === onlinePlayerSeat.value) {
            showContractModal.value = true
          }
        })
        return
      }

      const completed = gs.lastCompletedTrick
      if (gs.table && gs.table.length === 0 && completed && completed.id && completed.id !== lastDisplayedTrickId) {
        lastDisplayedTrickId = completed.id
        showingCompletedTrick.value = true
        playSound('trick')
        if (trickTimer) clearTimeout(trickTimer)
        trickTimer = setTimeout(() => {
          trickTimer = null
          showingCompletedTrick.value = false
          if (gameState.value?.phase === 'DEAL_END' || gameState.value?.phase === 'GAME_END') {
            showSummaryModal.value = true
          }
        }, 1100)
        return
      }

      showContractModal.value = gs.phase === 'CONTRACT_SELECTION' && gs.selectorIndex === onlinePlayerSeat.value
      showSummaryModal.value = (gs.phase === 'DEAL_END' || gs.phase === 'GAME_END') && !showingCompletedTrick.value
      break
    }

    case 'ERROR':
      if (msg.message && /Oda bulunamadı|Oyuncu koltuğu bulunamadı/i.test(msg.message)) {
        clearOnlineSession()
        isOnlineMode.value = false
        onlineRoomCode.value = null
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
        const saved = localStorage.getItem('king_user')
        if (saved) enterLobby()
        else currentScreen.value = 'auth'
      }
      showToast(msg.message || 'Bir hata oluştu.')
      break
  }
}

onMounted(async () => {
  const isAdminPath = window.location.pathname === '/admin'
  try {
    const rawUser = localStorage.getItem('king_user')
    if (rawUser) {
      const u = JSON.parse(rawUser)
      if (u?.name) {
        playerName.value = u.name
        onlineNickname.value = u.name
        avatarPicture.value = u.picture || null
        userEmail.value = u.email || ''
        userRole.value = u.role || 'guest'
        authToken.value = u.token || null

        if (u.token) {
          try {
            const meRes = await fetch('/api/auth/me', {
              headers: { Authorization: `Bearer ${u.token}` }
            })
            if (meRes.ok) {
              const meData = await meRes.json()
              if (meData.user) {
                playerName.value = meData.user.name || playerName.value
                userEmail.value = meData.user.email || userEmail.value
                userRole.value = meData.user.role || 'user'
                avatarPicture.value = meData.user.picture || avatarPicture.value
                saveUserSession(playerName.value, 'google', avatarPicture.value || undefined, {
                  email: userEmail.value,
                  role: userRole.value,
                  token: authToken.value
                })
              }
            } else if (meRes.status === 401) {
              authToken.value = null
              userRole.value = 'user'
            }
          } catch {}
        }

        if (isAdminPath) {
          currentScreen.value = 'admin'
          return
        }
        enterLobby()
      }
    }
  } catch {}

  if (isAdminPath) {
    currentScreen.value = 'admin'
    return
  }

  const savedSession = loadOnlineSession()
  if (savedSession) {
    onlineRoomCode.value = savedSession.roomId
    onlinePlayerSeat.value = savedSession.seatIndex
    isOnlineMode.value = true
    showToast('Önceki online odaya yeniden bağlanılıyor...')
    sendWsMessage('REJOIN_ROOM', {
      roomId: savedSession.roomId,
      seatIndex: savedSession.seatIndex,
      playerName: savedSession.nickname || playerName.value
    })
  }
})

onBeforeUnmount(() => {
  if (reconnectTimer) clearTimeout(reconnectTimer)
  if (trickTimer) clearTimeout(trickTimer)
  if (toastTimer) clearTimeout(toastTimer)
  if (announcementTimer) clearTimeout(announcementTimer)
})
</script>

<template>
  <div class="app-root">
    <!-- Toast & Duyuru -->
    <div v-if="announcementBanner" class="announcement-banner">
      📢 <strong>{{ announcementBanner.sender }}:</strong> {{ announcementBanner.message }}
      <button class="banner-close" @click="announcementBanner = null">✕</button>
    </div>
    <div v-if="toastMessage" id="toast-message" :class="{ success: toastSuccess }">{{ toastMessage }}</div>

    <!-- 0. ADMIN DASHBOARD -->
    <AdminDashboard
      v-if="currentScreen === 'admin'"
      :auth-token="authToken"
      :current-user="currentUserObj"
      @back="closeAdminPanel"
      @google-login="handleGoogleLogin"
      @logout="handleLogout"
    />

    <!-- 1. GİRİŞ EKRANI -->
    <div v-else-if="currentScreen === 'auth'" id="auth-screen" class="screen-container">
      <div class="auth-card">
        <div class="logo-badge">👑</div>
        <h1>Pronsoft King</h1>
        <p class="subtitle">Klasik Türk King Deneyimi — Go & Vue 3</p>
        <div class="auth-form">
          <div class="input-group">
            <label for="player-nickname-input">Oyuncu Adınız</label>
            <input id="player-nickname-input" v-model="playerName" type="text" maxlength="20" placeholder="Adınızı girin..." />
          </div>
          <button class="btn-auth google-btn" @click="handleGoogleLogin">Google ile Giriş Yap</button>
          <button class="btn-auth guest-btn" @click="handleGuestLogin">Misafir Olarak Oyna</button>
        </div>
        <div class="auth-footer">Pronsoft Studio — %100 Türkçe & Go Authoritative Engine</div>
      </div>
    </div>

    <!-- 2. TAM LOBİ EKRANI -->
    <div v-else-if="currentScreen === 'lobby'" id="lobby-screen" class="screen-container">
      <div class="lobby-card">
        <div class="lobby-header">
          <div class="profile-badge">
            <span id="lobby-avatar">
              <img v-if="avatarPicture" :src="avatarPicture" alt="Avatar" class="avatar-img" />
              <template v-else>👑</template>
            </span>
            <div>
              <div class="lobby-name">{{ playerName }}</div>
              <div class="lobby-sub">Pronsoft King Lobisi — Canlı Go Sunucusu</div>
            </div>
          </div>
          <div class="mode-actions">
            <button v-if="isAdmin" class="btn-mini" @click="openAdminPanel">🛡️ Admin</button>
            <button class="btn-danger" @click="handleLogout">Çıkış Yap</button>
          </div>
        </div>

        <!-- Oyun Modları -->
        <div class="lobby-modes-grid">
          <div class="mode-card">
            <h3>🤖 Tekli Oyna (Yapay Zekaya Karşı)</h3>
            <p>Bot Batı, Bot Kuzey ve Bot Doğu'ya karşı usta yapay zeka ile hemen oynayın. Oyun sonu puanınız lig tablosuna kaydedilir.</p>
            <div class="mode-actions">
              <button class="btn-mode primary" @click="startSingleGameMode(20)">Tam Oyun (20 El)</button>
              <button class="btn-mode secondary" @click="startSingleGameMode(8)">Hızlı Oyun (8 El)</button>
            </div>
          </div>

          <div class="mode-card">
            <h3>🌐 Online Oda Kur / Katıl</h3>
            <div class="room-create-options">
              <select v-model.number="createRoomDeals" class="mini-select">
                <option :value="20">20 El (Tam)</option>
                <option :value="8">8 El (Hızlı)</option>
              </select>
              <select v-model="createRoomVisibility" class="mini-select">
                <option value="public">Açık Oda</option>
                <option value="private">Özel Oda</option>
              </select>
              <button class="btn-mode primary" @click="createOnlineRoom">Oda Kur</button>
            </div>
            <div class="room-join-row">
              <input v-model="roomCodeInput" type="text" placeholder="Oda Kodu" class="code-input-full" @keydown.enter="joinOnlineRoom()" />
              <button class="btn-mode secondary" @click="joinOnlineRoom()">Kod ile Katıl</button>
            </div>
          </div>
        </div>

        <!-- Açık Odalar + Genel Lobi Sohbeti -->
        <div class="lobby-social-grid">
          <div class="lobby-panel">
            <div class="panel-header">
              <h3>🚪 Açık Odalar ({{ publicRooms.length }})</h3>
              <button class="btn-mini" @click="sendWsMessage('GET_ROOM_LIST')">Yenile</button>
            </div>
            <div v-if="publicRooms.length === 0" class="empty-state">
              Şu anda bekleyen açık oda yok. Yeni bir oda kurarak arkadaşlarınızı davet edin!
            </div>
            <div v-else class="rooms-list">
              <div v-for="r in publicRooms" :key="r.roomId" class="room-row">
                <div>
                  <span class="room-badge">{{ r.roomId }}</span>
                  <strong>{{ r.hostName }}</strong>
                  <span class="muted"> · {{ r.playerCount }}/{{ r.maxPlayers || 4 }} · {{ r.totalDeals }} El</span>
                </div>
                <button class="btn-mini btn-green-solid" @click="joinOnlineRoom(r.roomId)">Katıl</button>
              </div>
            </div>
          </div>

          <div class="lobby-panel">
            <div class="panel-header">
              <h3>💬 Genel Lobi Sohbeti</h3>
            </div>
            <div ref="lobbyChatRef" class="chat-messages lobby-chat-box">
              <div v-if="lobbyChatMessages.length === 0" class="muted">Lobide sohbete başlayın...</div>
              <div v-for="(m, idx) in lobbyChatMessages" :key="`lc-${idx}`" class="chat-line">
                <span class="muted">[{{ m.time }}]</span> <strong class="gold-text">{{ m.sender }}:</strong> {{ m.text }}
              </div>
            </div>
            <div class="chat-input-row">
              <input v-model="lobbyChatInput" type="text" placeholder="Lobiye mesaj yazın..." @keydown.enter="sendLobbyChat" />
              <button class="btn-green" @click="sendLobbyChat">Gönder</button>
            </div>
          </div>
        </div>

        <!-- Lig / Puan Durumu Tablosu -->
        <div class="lobby-panel league-panel">
          <div class="panel-header">
            <h3>🏆 Lig / Puan Durumu Tablosu</h3>
            <button class="btn-mini" @click="fetchLeague">Yenile</button>
          </div>
          <p class="league-rule-note">Lig Puanlama: Tek kişi (+) → <strong>+6</strong> · İki kişi (+) → <strong>+3'er</strong> · Üç kişi (+) → <strong>+2'şer</strong> Lig Puanı (0 ve altı → 0)</p>
          <div v-if="leaderboard.length === 0" class="empty-state">
            Henüz kayıtlı lig puanı yok. İlk oyunu tamamlayarak zirveye yerleşin!
          </div>
          <div v-else class="table-scroll">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Sıra</th>
                  <th>Oyuncu</th>
                  <th>Lig Puanı</th>
                  <th>Oyun</th>
                  <th>Galibiyet</th>
                  <th>En İyi Oyun Skoru</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="entry in leaderboard"
                  :key="`lg-${entry.name}`"
                  :class="{ 'current-user-row': entry.name === playerName }"
                >
                  <td>{{ rankMedal(entry.rank) }}</td>
                  <td class="gold-text">{{ entry.name }}</td>
                  <td :class="entry.points < 0 ? 'neg' : 'pos'">{{ entry.points }}</td>
                  <td>{{ entry.gamesPlayed }}</td>
                  <td>{{ entry.wins }}</td>
                  <td>{{ entry.bestScore }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. TAM EKRAN BEKLEME ODASI -->
    <div v-else-if="currentScreen === 'waiting'" id="waiting-screen" class="screen-container">
      <div class="waiting-card">
        <div class="waiting-header">
          <div class="waiting-title-group">
            <h2>Bekleme Odası</h2>
            <div class="waiting-badges">
              <span class="room-badge big-badge">{{ onlineRoomCode }}</span>
              <button class="btn-mini" @click="copyRoomCode">📋 Kopyala</button>
              <span class="quota-pill">{{ onlineRoomDeals }} El</span>
              <span class="quota-pill">{{ onlineRoomVisibility === 'private' ? '🔒 Özel Oda' : '🌐 Açık Oda' }}</span>
            </div>
          </div>
          <button class="btn-danger" @click="leaveOnlineRoom">🚪 Odadan Ayrıl</button>
        </div>

        <div class="waiting-grid">
          <!-- Sol: 4 Koltuk & Başlat -->
          <div class="lobby-panel">
            <h3>Oyuncular (Boş koltukları Bot devralır)</h3>
            <div class="seats-grid mt-10">
              <div
                v-for="i in [0, 1, 2, 3]"
                :key="`wseat-${i}`"
                class="seat-box waiting-seat"
                :class="{ occupied: !!lobbyPlayers[i], 'me-seat': onlinePlayerSeat === i }"
              >
                <div class="seat-label">
                  {{ i === onlineHostSeat ? '👑 Oda Kurucu' : `Oyuncu ${i + 1}` }}
                  <span v-if="onlinePlayerSeat === i" class="you-tag">(Siz)</span>
                </div>
                <div class="seat-occupant">
                  {{ lobbyPlayers[i]?.name || 'Boş Koltuk (Bot)' }}
                </div>
                <div class="seat-status">
                  <template v-if="lobbyPlayers[i]">
                    <span :class="lobbyPlayers[i].connected === false ? 'neg' : 'pos'">
                      {{ lobbyPlayers[i].isBot ? '🤖 Bot' : (lobbyPlayers[i].connected === false ? '● Bağlantı Koptu' : '● Hazır') }}
                    </span>
                  </template>
                  <span v-else class="muted">○ Bekleniyor</span>
                </div>
              </div>
            </div>

            <div class="host-action-box">
              <button v-if="onlinePlayerSeat === onlineHostSeat || onlinePlayerSeat === 0" class="btn-full btn-start-game" @click="startOnlineGameAsHost">
                🚀 Oyunu Başlat (Boş Koltuklar Bot)
              </button>
              <p v-else class="muted waiting-hint">
                ⏳ Oda kurucusunun oyunu başlatması bekleniyor...
              </p>
            </div>
          </div>

          <!-- Sağ: Bekleme Odası Canlı Sohbet -->
          <div class="lobby-panel waiting-chat-panel">
            <h3>💬 Oda Sohbeti</h3>
            <div ref="waitingChatRef" class="chat-messages waiting-chat-box">
              <div v-if="roomChatMessages.length === 0" class="muted">Sohbet odasına hoş geldiniz...</div>
              <div
                v-for="(m, idx) in roomChatMessages"
                :key="`wc-${idx}`"
                class="chat-line"
                :class="{ 'system-msg': m.system }"
              >
                <span class="muted">[{{ m.time }}]</span>
                <template v-if="m.system"> <em>{{ m.text }}</em></template>
                <template v-else> <strong class="gold-text">{{ m.sender }}:</strong> {{ m.text }}</template>
              </div>
            </div>
            <div class="chat-input-row">
              <input v-model="roomChatInput" type="text" placeholder="Odaya mesaj yazın..." @keydown.enter="sendRoomChat" />
              <button class="btn-green" @click="sendRoomChat">Gönder</button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 4. OYUN MASASI -->
    <div v-else id="king-table" class="screen-container" :class="{ 'four-color-deck': fourColorDeck }">
      <header>
        <div class="brand-group">
          <button class="btn-lobby-back" @click="returnToLobby">🏠 Lobi</button>
          <h1>Pronsoft King</h1>
        </div>
        <div id="status-bar">
          <span>El: {{ gameState?.dealNumber || 1 }}/{{ gameState?.totalDeals || 20 }}</span>
          <span>Kontrat: {{ contractLabel }}</span>
          <span>{{ statusTrumpText }}</span>
          <span>Sıra: {{ gameState?.players[gameState.currentPlayer] || '-' }}</span>
        </div>
        <nav>
          <button @click="getHint">İpucu</button>
          <button v-if="isOnlineMode" class="chat-nav-btn" @click="openGameChat">
            💬 Sohbet
            <span v-if="unreadChatCount > 0" class="chat-badge">{{ unreadChatCount }}</span>
          </button>
          <button @click="openLeagueModal">🏆 Lig</button>
          <button @click="showScorecardModal = true">Puan</button>
          <button @click="openLastTrick">Son Löve</button>
          <button @click="showQuotasModal = true">Haklar</button>
          <button @click="showRulesModal = true">Kurallar</button>
          <button v-if="!isOnlineMode" @click="showNewGameModal = true">Yeni Oyun</button>
          <button @click="fourColorDeck = !fourColorDeck">4-Renk</button>
          <button @click="soundEnabled = !soundEnabled">Ses: {{ soundEnabled ? 'Açık' : 'Kapalı' }}</button>
          <button @click="botDelay = botDelay === 450 ? 200 : 450">Hız: {{ botDelay === 200 ? 'Hızlı' : 'Normal' }}</button>
        </nav>
      </header>

      <!-- Canlı Ceza Kartları Şeridi -->
      <div v-if="penaltyTrackerInfo" class="penalty-tracker">
        <template v-if="penaltyTrackerInfo.kind === 'RIFKI'">
          <span class="penalty-tracker-title">Rıfkı Takibi (♥K)</span>
          <div class="penalty-tracker-players">
            <span v-if="penaltyTrackerInfo.rifkiTakenBy !== null" class="remaining-cards-group">
              <span class="remaining-cards-label">Alındı:</span>
              <strong>{{ gameState?.players[penaltyTrackerInfo.rifkiTakenBy] }}</strong>
              <span class="mini-card-chip red" data-suit="H">♥K</span>
            </span>
            <span v-else class="remaining-cards-group">
              <span class="remaining-cards-label">Kalan:</span>
              <span class="mini-card-chip red" data-suit="H">♥K</span>
              <span>Henüz çıkmadı</span>
            </span>
          </div>
        </template>
        <template v-else>
          <span class="penalty-tracker-title">{{ penaltyTrackerInfo.title }}</span>
          <div class="penalty-tracker-players">
            <span v-if="penaltyTrackerInfo.remainingLabel" class="remaining-cards-group">
              <span class="remaining-cards-label">{{ penaltyTrackerInfo.remainingLabel }}:</span>
              <span v-for="c in penaltyTrackerInfo.remaining" :key="`rem-${c.suit}-${c.rank}`" class="mini-card-chip" :class="cardColorClass(c.suit)" :data-suit="c.suit">
                {{ formatCard(c) }}
              </span>
              <span v-if="penaltyTrackerInfo.remaining.length === 0" class="done-tag">Hepsi çıktı</span>
            </span>
            <span v-for="i in [0, 1, 2, 3]" :key="`pt-${i}`" class="penalty-player-group">
              <span class="penalty-player-name">{{ gameState?.players[(mySeat + i) % 4] }}:</span>
              <span v-for="c in (penaltyTrackerInfo.bySeat[(mySeat + i) % 4] || [])" :key="`t-${i}-${c.suit}-${c.rank}`" class="mini-card-chip" :class="cardColorClass(c.suit)" :data-suit="c.suit">
                {{ formatCard(c) }}
              </span>
              <span v-if="!(penaltyTrackerInfo.bySeat[(mySeat + i) % 4]?.length)" class="muted">-</span>
            </span>
          </div>
        </template>
      </div>

      <!-- Masa -->
      <div id="game-area">
        <div
          v-for="pos in [
            { id: 'bot-north', seat: seatMap.north },
            { id: 'bot-west', seat: seatMap.west },
            { id: 'bot-east', seat: seatMap.east }
          ]"
          :key="pos.id"
          :id="pos.id"
          class="player-area bot-panel"
          :class="{ 'active-turn': gameState?.phase === 'PLAYING' && !showingCompletedTrick && gameState.currentPlayer === pos.seat }"
        >
          <div class="bot-name">{{ gameState?.players[pos.seat] }}</div>
          <div class="bot-info">Löve: {{ gameState?.tricksTaken[pos.seat] || 0 }} | Puan: {{ gameState?.scores[pos.seat] || 0 }}</div>
          <div class="bot-card-count">{{ gameState?.hands[pos.seat]?.length || 0 }} Kart</div>
          <div class="taken-cards">
            <span v-for="c in takenCardsForSeat(pos.seat)" :key="`tc-${pos.seat}-${c.suit}-${c.rank}`" class="mini-card-chip" :class="cardColorClass(c.suit)" :data-suit="c.suit">
              {{ formatCard(c) }}
            </span>
          </div>
        </div>

        <div id="table-center">
          <div id="trick-area">
            <div
              v-for="entry in displayedTrickEntries"
              :key="`trick-${entry.playerIndex}-${entry.card.suit}-${entry.card.rank}`"
              class="trick-card"
              :class="[
                cardColorClass(entry.card.suit),
                posClassForSeat(entry.playerIndex),
                { 'trick-winner': showingCompletedTrick && gameState?.lastCompletedTrick?.winnerIndex === entry.playerIndex }
              ]"
              :data-suit="entry.card.suit"
            >
              <div>{{ formatCard(entry.card) }}</div>
              <div class="trick-sym">{{ SUIT_SYMBOLS[entry.card.suit] }}</div>
              <div class="trick-rot">{{ formatCard(entry.card) }}</div>
            </div>
          </div>
          <div v-if="showingCompletedTrick && gameState?.lastCompletedTrick" id="action-banner">
            🏆 Kazanan: {{ gameState.players[gameState.lastCompletedTrick.winnerIndex] }}
          </div>
        </div>
      </div>

      <!-- Oyuncu Eli -->
      <div id="player-section" class="player-area" :class="{ 'active-turn': isMyTurn }">
        <div class="player-header">
          <span>{{ gameState?.players[mySeat] || playerName }} (Siz)</span>
          <span>Löve: {{ gameState?.tricksTaken[mySeat] || 0 }} | Puan: {{ gameState?.scores[mySeat] || 0 }}</span>
        </div>
        <div id="you-taken-cards" class="taken-cards">
          <span v-for="c in takenCardsForSeat(mySeat)" :key="`ytc-${c.suit}-${c.rank}`" class="mini-card-chip" :class="cardColorClass(c.suit)" :data-suit="c.suit">
            {{ formatCard(c) }}
          </span>
        </div>
        <div id="player-hand">
          <div
            v-for="card in playerHand"
            :key="`${card.suit}-${card.rank}`"
            class="card"
            :class="[
              cardColorClass(card.suit),
              {
                legal: isMyTurn && legalMoveSet.has(`${card.suit}-${card.rank}`),
                illegal: isMyTurn && !legalMoveSet.has(`${card.suit}-${card.rank}`),
                hint: hintCardKey === `${card.suit}-${card.rank}`
              }
            ]"
            :data-suit="card.suit"
            @click="onPlayerCardClick(card)"
          >
            <div class="card-top">{{ rankToString(card.rank) }}<br />{{ SUIT_SYMBOLS[card.suit] }}</div>
            <div class="card-center">{{ SUIT_SYMBOLS[card.suit] }}</div>
            <div class="card-bottom">{{ rankToString(card.rank) }}<br />{{ SUIT_SYMBOLS[card.suit] }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- MODALLAR -->
    <div v-if="showContractModal && gameState" class="modal">
      <div class="modal-content">
        <h2>Kontrat Seçimi</h2>
        <p class="gold-text">Sıra sizde: Kontrat seçiminizi yapın</p>
        <p class="quota-text">
          Kalan Haklarınız — Ceza: {{ gameState.playerChoices[mySeat]?.penaltiesRemaining || 0 }}, Koz: {{ gameState.playerChoices[mySeat]?.trumpsRemaining || 0 }}
        </p>
        <div class="hand-preview">
          <strong>Elinizdeki Kartlar:</strong>
          <div class="hand-preview-grid">
            <div v-for="s in SUITS" :key="s" :class="s === 'H' || s === 'D' ? 'preview-red' : ''">
              {{ SUIT_SYMBOLS[s] }}: {{ handPreviewBySuit[s].map(c => rankToString(c.rank)).join(' ') || 'Yok' }}
            </div>
          </div>
        </div>
        <div class="contract-category-title">Ceza Kontratları</div>
        <div class="contract-options">
          <button v-for="code in ALL_CONTRACT_CODES.slice(0, 6)" :key="code" :disabled="!availableContractSet.has(code)" @click="selectContract(code)">
            {{ CONTRACT_NAMES[code] }}
          </button>
        </div>
        <div class="contract-category-title">Koz Kontratları</div>
        <div class="trump-options">
          <button v-for="code in ALL_CONTRACT_CODES.slice(6)" :key="code" :disabled="!availableContractSet.has(code)" @click="selectContract(code)">
            {{ CONTRACT_NAMES[code] }}
          </button>
        </div>
        <div class="rec-badge">Öneri: {{ CONTRACT_NAMES[recommendedContractCode] || recommendedContractCode }}</div>
      </div>
    </div>

    <div v-if="showRifkiRedealModal" class="modal">
      <div class="modal-content danger-modal">
        <h2 class="danger-title">⚠️ Rıfkı İptal — Yeniden Dağıtım</h2>
        <p class="modal-desc">{{ rifkiRedealMessage }}</p>
        <button @click="acknowledgeRifkiRedeal">Tamam, Devam Et</button>
      </div>
    </div>

    <div v-if="showLastTrickModal && gameState?.lastCompletedTrick" class="modal">
      <div class="modal-content">
        <h2>{{ gameState.lastCompletedTrick.trickNumber }}. Löve Özeti</h2>
        <p class="gold-text">🏆 Kazanan: {{ gameState.players[gameState.lastCompletedTrick.winnerIndex] }}</p>
        <div class="last-trick-board">
          <div
            v-for="e in gameState.lastCompletedTrick.cards"
            :key="`lt-${e.playerIndex}`"
            class="trick-card"
            :class="[cardColorClass(e.card.suit), posClassForSeat(e.playerIndex), { 'trick-winner': gameState.lastCompletedTrick.winnerIndex === e.playerIndex }]"
            :data-suit="e.card.suit"
          >
            <div>{{ formatCard(e.card) }}</div>
            <div class="trick-sym">{{ SUIT_SYMBOLS[e.card.suit] }}</div>
            <div class="trick-card-owner">{{ gameState.players[e.playerIndex] }}</div>
          </div>
        </div>
        <button class="mt-14" @click="showLastTrickModal = false">Kapat</button>
      </div>
    </div>

    <div v-if="showQuotasModal && gameState" class="modal">
      <div class="modal-content wide-modal">
        <h2>Kontrat Hak Tablosu</h2>
        <div class="global-quotas-bar">
          <span v-for="k in QUOTA_KEYS" :key="k" class="quota-pill" :class="{ exhausted: (gameState.contractQuotas[k] ?? 0) <= 0 }">
            {{ CONTRACT_NAMES[k] }}: {{ gameState.contractQuotas[k] ?? 0 }}
          </span>
        </div>
        <table class="data-table">
          <thead><tr><th>Oyuncu</th><th>Kalan Ceza</th><th>Kalan Koz</th><th>Seçilen Kontratlar</th></tr></thead>
          <tbody>
            <tr v-for="(p, idx) in gameState.players" :key="`q-${idx}`">
              <td class="gold-text">{{ p }}</td>
              <td>{{ gameState.playerChoices[idx]?.penaltiesRemaining || 0 }}</td>
              <td>{{ gameState.playerChoices[idx]?.trumpsRemaining || 0 }}</td>
              <td class="left-cell">{{ gameState.playerChoices[idx]?.chosenContracts.map(c => CONTRACT_NAMES[c] || c).join(', ') || 'Henüz yok' }}</td>
            </tr>
          </tbody>
        </table>
        <button @click="showQuotasModal = false">Kapat</button>
      </div>
    </div>

    <div v-if="showScorecardModal && gameState" class="modal">
      <div class="modal-content wide-modal">
        <h2>Puan Tablosu ve El Geçmişi</h2>
        <table class="data-table">
          <thead><tr><th>Oyuncu</th><th>Toplam Puan</th></tr></thead>
          <tbody>
            <tr v-for="(p, idx) in gameState.players" :key="`sc-${idx}`">
              <td>{{ p }}</td>
              <td class="gold-text">{{ gameState.scores[idx] }}</td>
            </tr>
          </tbody>
        </table>
        <div class="table-scroll history-log">
          <table v-if="gameState.history.length > 0" class="data-table scoreboard-matrix">
            <thead>
              <tr>
                <th>El</th>
                <th>Kontrat</th>
                <th v-for="(p, idx) in gameState.players" :key="`hph-${idx}`">{{ p }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="h in gameState.history" :key="`hm-${h.dealNumber}`">
                <td>{{ h.dealNumber }}</td>
                <td>{{ CONTRACT_NAMES[h.contract] || h.contract }}</td>
                <td v-for="(s, idx) in h.scores" :key="`hs-${h.dealNumber}-${idx}`" :class="s < 0 ? 'neg' : s > 0 ? 'pos' : ''">
                  {{ s > 0 ? '+' : '' }}{{ s }}
                </td>
              </tr>
            </tbody>
          </table>
          <div v-else class="muted">Henüz tamamlanan el yok.</div>
        </div>
        <button @click="showScorecardModal = false">Kapat</button>
      </div>
    </div>

    <!-- EL SONU / OYUN SONU TAM SKOR TABLOSU -->
    <div v-if="showSummaryModal && gameState" class="modal">
      <div class="modal-content" :class="{ 'wide-modal': gameState.phase === 'GAME_END' }">
        <template v-if="gameState.phase === 'GAME_END'">
          <h2>🏆 Oyun Sona Erdi — Final Skor Tablosu</h2>
          <p v-if="leagueSavedNotice" class="pos saved-banner">✅ Lig puanları Puan Durumu tablosuna kaydedildi!</p>
          <p class="league-rule-note">Lig Kuralı: Tek (+) → <strong>+6</strong> · İki (+) → <strong>+3'er</strong> · Üç (+) → <strong>+2'şer</strong> Lig Puanı</p>
          <div class="standings-list">
            <div v-for="s in finalStandings" :key="`st-${s.seat}`" class="standing-row" :class="{ 'champion-row': s.rank === 1 }">
              <span>{{ rankMedal(s.rank) }} <strong>{{ s.name }}</strong></span>
              <span class="standing-scores">
                <span class="gold-text">{{ s.score }} Oyun Skoru</span>
                <span class="league-pts-badge" :class="{ earned: s.leaguePoints > 0 }">{{ s.leaguePoints > 0 ? `+${s.leaguePoints}` : '0' }} Lig</span>
              </span>
            </div>
          </div>

          <h3 class="mt-14 gold-text">El-El Skor Matrisi</h3>
          <div class="table-scroll history-log">
            <table class="data-table scoreboard-matrix">
              <thead>
                <tr>
                  <th>El</th>
                  <th>Kontrat</th>
                  <th v-for="(p, idx) in gameState.players" :key="`fph-${idx}`">{{ p }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="h in gameState.history" :key="`fh-${h.dealNumber}`">
                  <td>{{ h.dealNumber }}</td>
                  <td>{{ CONTRACT_NAMES[h.contract] || h.contract }}</td>
                  <td v-for="(s, idx) in h.scores" :key="`fhs-${h.dealNumber}-${idx}`" :class="s < 0 ? 'neg' : s > 0 ? 'pos' : ''">
                    {{ s > 0 ? '+' : '' }}{{ s }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr class="total-row">
                  <td colspan="2"><strong>TOPLAM</strong></td>
                  <td v-for="(sc, idx) in gameState.scores" :key="`ft-${idx}`" class="gold-text"><strong>{{ sc }}</strong></td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div class="modal-actions mt-14">
            <button @click="openLeagueModal">🏆 Lig Tablosu</button>
            <button v-if="!isOnlineMode" class="btn-green" @click="startSingleGameMode(gameState.totalDeals)">🔄 Yeni Oyun</button>
            <button class="btn-secondary" @click="nextDealOrRestart">🏠 Lobiye Dön</button>
          </div>
        </template>

        <template v-else>
          <h2>{{ lastDealSummary?.dealNumber || gameState.dealNumber }}. El Tamamlandı</h2>
          <p v-if="lastDealSummary">Kontrat: <strong>{{ CONTRACT_NAMES[lastDealSummary.contract] || lastDealSummary.contract }}</strong></p>
          <table class="data-table">
            <thead><tr><th>Oyuncu</th><th>Bu El</th><th>Toplam</th></tr></thead>
            <tbody>
              <tr v-for="(p, idx) in gameState.players" :key="`sum-${idx}`">
                <td>{{ p }}</td>
                <td :class="(lastDealSummary?.scores[idx] || 0) < 0 ? 'neg' : 'pos'">{{ lastDealSummary?.scores[idx] || 0 }}</td>
                <td class="gold-text">{{ gameState.scores[idx] }}</td>
              </tr>
            </tbody>
          </table>
          <button @click="nextDealOrRestart">Devam Et</button>
        </template>
      </div>
    </div>

    <!-- LİG MODAL -->
    <div v-if="showLeagueModal" class="modal">
      <div class="modal-content wide-modal">
        <h2>🏆 Lig / Puan Durumu Tablosu</h2>
        <p class="league-rule-note">Tek kişi (+) → <strong>+6</strong> · İki kişi (+) → <strong>+3'er</strong> · Üç kişi (+) → <strong>+2'şer</strong> Lig Puanı (0 ve altı → 0)</p>
        <div v-if="leaderboard.length === 0" class="empty-state">Henüz kayıtlı lig puanı yok.</div>
        <div v-else class="table-scroll">
          <table class="data-table">
            <thead>
              <tr><th>Sıra</th><th>Oyuncu</th><th>Lig Puanı</th><th>Oyun</th><th>Galibiyet</th><th>En İyi Oyun Skoru</th></tr>
            </thead>
            <tbody>
              <tr v-for="entry in leaderboard" :key="`lm-${entry.name}`" :class="{ 'current-user-row': entry.name === playerName }">
                <td>{{ rankMedal(entry.rank) }}</td>
                <td class="gold-text">{{ entry.name }}</td>
                <td :class="entry.points < 0 ? 'neg' : 'pos'">{{ entry.points }}</td>
                <td>{{ entry.gamesPlayed }}</td>
                <td>{{ entry.wins }}</td>
                <td>{{ entry.bestScore }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="modal-actions mt-14">
          <button class="btn-green" @click="fetchLeague">Yenile</button>
          <button class="btn-secondary" @click="showLeagueModal = false">Kapat</button>
        </div>
      </div>
    </div>

    <!-- OYUN İÇİ ODA SOHBETİ MODAL -->
    <div v-if="showGameChatModal" class="modal">
      <div class="modal-content">
        <h2>💬 Oda Sohbeti ({{ onlineRoomCode }})</h2>
        <div ref="gameChatRef" class="chat-messages waiting-chat-box">
          <div v-if="roomChatMessages.length === 0" class="muted">Henüz mesaj yok...</div>
          <div v-for="(m, idx) in roomChatMessages" :key="`gc-${idx}`" class="chat-line" :class="{ 'system-msg': m.system }">
            <span class="muted">[{{ m.time }}]</span>
            <template v-if="m.system"> <em>{{ m.text }}</em></template>
            <template v-else> <strong class="gold-text">{{ m.sender }}:</strong> {{ m.text }}</template>
          </div>
        </div>
        <div class="chat-input-row mt-10">
          <input v-model="roomChatInput" type="text" placeholder="Mesajınızı yazın..." @keydown.enter="sendRoomChat" />
          <button class="btn-green" @click="sendRoomChat">Gönder</button>
        </div>
        <button class="btn-secondary mt-14" @click="showGameChatModal = false">Kapat</button>
      </div>
    </div>

    <div v-if="showRulesModal" class="modal">
      <div class="modal-content wide-modal rules-modal">
        <h2>Pronsoft King — Kurallar ve Nasıl Oynanır</h2>
        <ul>
          <li><strong>El Almaz:</strong> Her löve -50 | <strong>Kupa Almaz:</strong> Her kupa -30 | <strong>Erkek Almaz:</strong> Her K/J -60</li>
          <li><strong>Kız Almaz:</strong> Her Q -100 | <strong>Rıfkı:</strong> ♥K -320 | <strong>Son İki:</strong> 12-13. löveler -180 | <strong>Koz:</strong> Her löve +50</li>
          <li><strong>Rıfkı Yeniden Dağıtım:</strong> Rıfkı seçildiğinde oyunculardan birinde yalnızca tek kupa olup o da As (♥A) veya Papaz (♥K) ise uyarı verilir ve kağıtlar yeniden dağıtılır.</li>
          <li><strong>Koz Çıkma:</strong> Koz çıkmadan (çakılmadan) koz ile oyuna başlanamaz (elde yalnızca koz varsa başlanabilir). İlk koz çıktıktan sonra koz ile devam edilebilir.</li>
          <li><strong>Koz Yükseltme &amp; Çakma:</strong> Yerdeki kağıda koz çakıldıysa açılan rengi yükseltme zorunluluğu yoktur. Elde açılan renk yoksa koz çakmak zorunludur; yerde koz varsa üste çıkmak, geçemese bile koz atmak zorunludur.</li>
          <li><strong>Kupa Çıkma &amp; Canlı Takip:</strong> Kupa Almaz ve Rıfkı'da kupa çıkmadan kupa ile başlanamaz; kupa çıktıktan sonra kupa ile başlanabilir. Alınan kupalar, kalan kız/erkek ve Rıfkı durumu masada canlı görünür.</li>
          <li><strong>Lig Puanlama Kuralı:</strong> Oyunu tek kişi (+) skorda bitirirse <strong>+6</strong>, 2 kişi (+) bitirirse her ikisine <strong>+3'er</strong>, 3 kişi (+) bitirirse üçüne <strong>+2'şer</strong> Lig Puanı verilir (0 ve eksi bitirenler 0 Lig Puanı alır).</li>
        </ul>
        <button @click="showRulesModal = false">Anladım</button>
      </div>
    </div>

    <div v-if="showNewGameModal" class="modal">
      <div class="modal-content">
        <h2>Yeni Oyun Modu Seçin</h2>
        <div class="modal-actions">
          <button @click="startSingleGameMode(20)">Tam Oyun (20 El)</button>
          <button @click="startSingleGameMode(8)">Hızlı Oyun (8 El)</button>
          <button class="btn-secondary" @click="showNewGameModal = false">İptal</button>
        </div>
      </div>
    </div>
  </div>
</template>
