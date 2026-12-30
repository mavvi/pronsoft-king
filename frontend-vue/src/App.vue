<script setup lang="ts">
import { ref, computed } from 'vue'

type ScreenType = 'auth' | 'lobby' | 'table'
type Suit = 'S' | 'H' | 'D' | 'C'

interface Card {
  suit: Suit
  rank: number // 2..14
  key: string
}

interface TrickEntry {
  playerIndex: number
  card: Card
}

interface CompletedTrick {
  trickNumber: number
  cards: TrickEntry[]
  winnerIndex: number
}

interface PlayerChoice {
  penaltiesRemaining: number
  trumpsRemaining: number
  chosenContracts: string[]
}

const SUITS: Suit[] = ['S', 'H', 'D', 'C']
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 }
const SUIT_SYMBOLS: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' }
const SUIT_NAMES: Record<Suit, string> = { S: 'Maça', H: 'Kupa', D: 'Karo', C: 'Sinek' }
const CONTRACT_NAMES: Record<string, string> = {
  EL_ALMAZ: 'El Almaz',
  KUPA_ALMAZ: 'Kupa Almaz',
  ERKEK_ALMAZ: 'Erkek Almaz',
  KIZ_ALMAZ: 'Kız Almaz',
  RIFKI: 'Rıfkı',
  SON_IKI: 'Son İki',
  KOZ: 'Koz',
  KOZ_SPADE: 'Maça Koz',
  KOZ_HEART: 'Kupa Koz',
  KOZ_DIAMOND: 'Karo Koz',
  KOZ_CLUB: 'Sinek Koz'
}

const currentScreen = ref<ScreenType>('auth')
const playerName = ref<string>('Siz')
const totalDeals = ref<number>(20)
const dealNumber = ref<number>(0)
const trickNumber = ref<number>(1)
const selectorIndex = ref<number>(0)
const currentPlayer = ref<number>(0)
const firstDealStarter = ref<number>(0)
const phase = ref<'CONTRACT_SELECTION' | 'PLAYING' | 'DEAL_END' | 'GAME_END'>('CONTRACT_SELECTION')
const currentContract = ref<string | null>(null)
const trumpSuit = ref<Suit | null>(null)
const trumpBroken = ref<boolean>(false)
const heartsBroken = ref<boolean>(false)
const players = ref<string[]>(['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'])
const hands = ref<Card[][]>([[], [], [], []])
const table = ref<TrickEntry[]>([])
const lastCompletedTrick = ref<CompletedTrick | null>(null)
const showingCompletedTrick = ref<boolean>(false)
const scores = ref<number[]>([0, 0, 0, 0])
const tricksTaken = ref<number[]>([0, 0, 0, 0])
const heartsCardsTaken = ref<Card[][]>([[], [], [], []])
const queensCardsTaken = ref<Card[][]>([[], [], [], []])
const kingsAndJacksCardsTaken = ref<Card[][]>([[], [], [], []])
const rifkiTakenBy = ref<number | null>(null)
const lastTwoTricksTakers = ref<number[]>([])
const contractQuotas = ref<Record<string, number>>({})
const playerChoices = ref<PlayerChoice[]>([])
const toastMessage = ref<string | null>(null)
const rifkiRedealMessage = ref<string>('')
let pendingRedealAction: (() => void) | null = null

const showContractModal = ref<boolean>(false)
const showScoreboardModal = ref<boolean>(false)
const showRulesModal = ref<boolean>(false)
const showLastTrickModal = ref<boolean>(false)
const showQuotasModal = ref<boolean>(false)
const showRifkiRedealModal = ref<boolean>(false)
const showDealSummaryModal = ref<boolean>(false)
const showGameOverModal = ref<boolean>(false)

const showToast = (msg: string) => {
  toastMessage.value = msg
  setTimeout(() => {
    if (toastMessage.value === msg) toastMessage.value = null
  }, 3000)
}

const rankLabel = (rank: number) =>
  rank === 14 ? 'A' : rank === 13 ? 'K' : rank === 12 ? 'Q' : rank === 11 ? 'J' : String(rank)
const formatCard = (card: Card) => `${rankLabel(card.rank)}${SUIT_SYMBOLS[card.suit]}`
const cardColorClass = (suit: Suit) => (suit === 'H' || suit === 'D' ? 'hearts' : 'spades')

const createDeck = (): Card[] => {
  const deck: Card[] = []
  for (const s of SUITS) {
    for (let r = 2; r <= 14; r++) {
      deck.push({ suit: s, rank: r, key: `${s}-${r}` })
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = deck[i]
    deck[i] = deck[j]
    deck[j] = tmp
  }
  return deck
}

const sortHand = (cards: Card[]) =>
  cards.sort((a, b) =>
    SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]
      ? SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]
      : b.rank - a.rank
  )

const dealCards = () => {
  const deck = createDeck()
  hands.value = [
    sortHand(deck.slice(0, 13)),
    sortHand(deck.slice(13, 26)),
    sortHand(deck.slice(26, 39)),
    sortHand(deck.slice(39, 52))
  ]
}

const resetDealStats = () => {
  trickNumber.value = 1
  table.value = []
  lastCompletedTrick.value = null
  showingCompletedTrick.value = false
  trumpBroken.value = false
  heartsBroken.value = false
  tricksTaken.value = [0, 0, 0, 0]
  heartsCardsTaken.value = [[], [], [], []]
  queensCardsTaken.value = [[], [], [], []]
  kingsAndJacksCardsTaken.value = [[], [], [], []]
  rifkiTakenBy.value = null
  lastTwoTricksTakers.value = []
}

const checkRifkiRedeal = () => {
  for (let i = 0; i < 4; i++) {
    const h = hands.value[i].filter(c => c.suit === 'H')
    if (h.length === 1 && (h[0].rank === 14 || h[0].rank === 13)) {
      return { invalid: true, playerIndex: i, card: h[0] }
    }
  }
  return { invalid: false, playerIndex: -1, card: null as Card | null }
}

const getAvailableContracts = (pIdx: number) => {
  const pc = playerChoices.value[pIdx]
  const avail: string[] = []
  if (pc && pc.penaltiesRemaining > 0) {
    for (const k of ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI']) {
      if ((contractQuotas.value[k] ?? 0) > 0) avail.push(k)
    }
  }
  if (pc && pc.trumpsRemaining > 0 && (contractQuotas.value.KOZ ?? 0) > 0) {
    avail.push('KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB')
  }
  if (avail.length === 0) avail.push('KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB')
  return avail
}

const getLegalMoves = (pIdx: number): Card[] => {
  const hand = hands.value[pIdx]
  if (!hand || hand.length === 0) return []

  if (table.value.length === 0) {
    if ((currentContract.value === 'RIFKI' || currentContract.value === 'KUPA_ALMAZ') && !heartsBroken.value) {
      const nonHearts = hand.filter(c => c.suit !== 'H')
      if (nonHearts.length > 0) return nonHearts
    }
    if (currentContract.value === 'KOZ' && !trumpBroken.value) {
      const nonTrumps = hand.filter(c => c.suit !== trumpSuit.value)
      if (nonTrumps.length > 0) return nonTrumps
    }
    return hand
  }

  const leadSuit = table.value[0].card.suit
  const sameSuit = hand.filter(c => c.suit === leadSuit)

  if (sameSuit.length > 0) {
    if (currentContract.value === 'KOZ') {
      const trickWasTrumped = leadSuit !== trumpSuit.value && table.value.some(t => t.card.suit === trumpSuit.value)
      if (!trickWasTrumped) {
        const maxLead = Math.max(...table.value.filter(t => t.card.suit === leadSuit).map(t => t.card.rank))
        const higher = sameSuit.filter(c => c.rank > maxLead)
        if (higher.length > 0) return higher
      }
    }
    return sameSuit
  }

  if (currentContract.value === 'RIFKI') {
    const rifki = hand.find(c => c.suit === 'H' && c.rank === 13)
    return rifki ? [rifki] : hand
  }
  if (currentContract.value === 'KUPA_ALMAZ') {
    const hearts = hand.filter(c => c.suit === 'H')
    return hearts.length > 0 ? hearts : hand
  }
  if (currentContract.value === 'KOZ' && trumpSuit.value) {
    const trumps = hand.filter(c => c.suit === trumpSuit.value)
    if (trumps.length > 0) {
      const tableTrumps = table.value.filter(t => t.card.suit === trumpSuit.value)
      if (tableTrumps.length > 0) {
        const maxTrump = Math.max(...tableTrumps.map(t => t.card.rank))
        const higherTrumps = trumps.filter(c => c.rank > maxTrump)
        if (higherTrumps.length > 0) return higherTrumps
        // Yerdeki kozu geçemese bile koz atmak zorunludur
        return trumps
      }
      return trumps
    }
  }
  return hand
}

const isLegalCard = (card: Card) => {
  if (phase.value !== 'PLAYING' || currentPlayer.value !== 0 || showingCompletedTrick.value) return false
  return getLegalMoves(0).some(c => c.suit === card.suit && c.rank === card.rank)
}

const displayedTrickCards = computed(() => {
  const entries = showingCompletedTrick.value && lastCompletedTrick.value
    ? lastCompletedTrick.value.cards
    : table.value
  const map: Record<number, Card> = {}
  for (const e of entries) map[e.playerIndex] = e.card
  return map
})

const statusTrumpText = computed(() => {
  if (currentContract.value === 'KOZ' && trumpSuit.value) {
    return `Koz: ${SUIT_SYMBOLS[trumpSuit.value]} ${SUIT_NAMES[trumpSuit.value]} (${trumpBroken.value ? 'Çıktı' : 'Çıkmadı'})`
  }
  if (currentContract.value === 'KUPA_ALMAZ' || currentContract.value === 'RIFKI') {
    return `Kupa: ${heartsBroken.value ? 'Çıktı' : 'Çıkmadı'}`
  }
  return 'Koz: -'
})

const totalHeartsTaken = computed(() => heartsCardsTaken.value.reduce((a, b) => a + b.length, 0))
const remainingQueens = computed(() => {
  const taken = new Set(queensCardsTaken.value.flat().map(c => c.key))
  return SUITS.map(s => ({ suit: s, rank: 12, key: `${s}-12` })).filter(c => !taken.has(c.key))
})
const remainingKingsJacks = computed(() => {
  const taken = new Set(kingsAndJacksCardsTaken.value.flat().map(c => c.key))
  return SUITS.flatMap(s => [
    { suit: s, rank: 13, key: `${s}-13` },
    { suit: s, rank: 11, key: `${s}-11` }
  ]).filter(c => !taken.has(c.key))
})

const handleGoogleLogin = () => {
  playerName.value = 'Google Oyuncusu'
  currentScreen.value = 'lobby'
  showToast('Google ile başarıyla giriş yapıldı!')
}

const handleGuestLogin = () => {
  if (!playerName.value.trim()) playerName.value = 'Misafir Oyuncu'
  currentScreen.value = 'lobby'
  showToast(`Hoş geldiniz, ${playerName.value}!`)
}

const startSingleGame = (deals: number) => {
  totalDeals.value = deals
  const qMax = deals === 8 ? 1 : 2
  const pMax = deals === 8 ? 1 : 3
  const tMax = deals === 8 ? 1 : 2
  players.value = [playerName.value, 'Bot Batı', 'Bot Kuzey', 'Bot Doğu']
  scores.value = [0, 0, 0, 0]
  dealNumber.value = 0
  contractQuotas.value = {
    EL_ALMAZ: qMax, KUPA_ALMAZ: qMax, ERKEK_ALMAZ: qMax,
    KIZ_ALMAZ: qMax, RIFKI: qMax, SON_IKI: qMax, KOZ: qMax * 2
  }
  playerChoices.value = Array.from({ length: 4 }, () => ({
    penaltiesRemaining: pMax, trumpsRemaining: tMax, chosenContracts: []
  }))
  currentScreen.value = 'table'
  startNewDeal()
}

const startNewDeal = () => {
  dealNumber.value++
  if (dealNumber.value > totalDeals.value) {
    phase.value = 'GAME_END'
    showGameOverModal.value = true
    return
  }
  dealCards()
  resetDealStats()
  currentContract.value = null
  trumpSuit.value = null
  phase.value = 'CONTRACT_SELECTION'

  if (dealNumber.value === 1) {
    firstDealStarter.value = Math.max(0, hands.value.findIndex(h => h.some(c => c.suit === 'D' && c.rank === 2)))
  }
  selectorIndex.value = (firstDealStarter.value + dealNumber.value - 1) % 4
  currentPlayer.value = selectorIndex.value

  if (selectorIndex.value === 0) {
    showContractModal.value = true
  } else {
    setTimeout(runBotContractSelection, 600)
  }
}

const runBotContractSelection = () => {
  if (phase.value !== 'CONTRACT_SELECTION' || selectorIndex.value === 0) return
  const avail = getAvailableContracts(selectorIndex.value)
  selectContract(avail[0])
}

const acknowledgeRifkiRedeal = () => {
  showRifkiRedealModal.value = false
  const action = pendingRedealAction
  pendingRedealAction = null
  if (action) action()
}

const selectContract = (contractCode: string) => {
  let normalized = contractCode
  let trump: Suit | null = null
  if (contractCode === 'KOZ_SPADE') { normalized = 'KOZ'; trump = 'S' }
  else if (contractCode === 'KOZ_HEART') { normalized = 'KOZ'; trump = 'H' }
  else if (contractCode === 'KOZ_DIAMOND') { normalized = 'KOZ'; trump = 'D' }
  else if (contractCode === 'KOZ_CLUB') { normalized = 'KOZ'; trump = 'C' }

  if (normalized === 'RIFKI') {
    const check = checkRifkiRedeal()
    if (check.invalid && check.card) {
      const cardName = check.card.rank === 14 ? 'Kupa Ası (♥A)' : 'Kupa Papazı (♥K)'
      rifkiRedealMessage.value = `Rıfkı iptal edildi! ${players.value[check.playerIndex]} oyuncusunda tek kupa olarak ${cardName} geldi. Kağıtlar yeniden dağıtıldı, kontrat tekrar seçilecek.`
      dealCards()
      resetDealStats()
      showContractModal.value = false
      showRifkiRedealModal.value = true
      pendingRedealAction = () => {
        if (selectorIndex.value === 0) showContractModal.value = true
        else setTimeout(runBotContractSelection, 500)
      }
      return
    }
  }

  currentContract.value = normalized
  trumpSuit.value = trump
  if ((contractQuotas.value[normalized] ?? 0) > 0) contractQuotas.value[normalized]--
  const pc = playerChoices.value[selectorIndex.value]
  if (normalized === 'KOZ') pc.trumpsRemaining = Math.max(0, pc.trumpsRemaining - 1)
  else pc.penaltiesRemaining = Math.max(0, pc.penaltiesRemaining - 1)
  pc.chosenContracts.push(contractCode)

  phase.value = 'PLAYING'
  currentPlayer.value = selectorIndex.value
  showContractModal.value = false
  showToast(`Kontrat seçildi: ${CONTRACT_NAMES[contractCode] || contractCode}`)
  if (currentPlayer.value !== 0) setTimeout(runBotTurn, 450)
}

const executePlay = (pIdx: number, card: Card) => {
  const hand = hands.value[pIdx]
  const idx = hand.findIndex(c => c.suit === card.suit && c.rank === card.rank)
  if (idx !== -1) hand.splice(idx, 1)

  if (currentContract.value === 'KOZ' && card.suit === trumpSuit.value) trumpBroken.value = true
  if (card.suit === 'H') heartsBroken.value = true
  table.value.push({ playerIndex: pIdx, card })

  if (table.value.length === 4) {
    let winnerIdx = table.value[0].playerIndex
    let winCard = table.value[0].card
    const leadSuit = table.value[0].card.suit
    for (let i = 1; i < 4; i++) {
      const e = table.value[i]
      if (trumpSuit.value && e.card.suit === trumpSuit.value && winCard.suit !== trumpSuit.value) {
        winnerIdx = e.playerIndex; winCard = e.card
      } else if (trumpSuit.value && e.card.suit === trumpSuit.value && winCard.suit === trumpSuit.value && e.card.rank > winCard.rank) {
        winnerIdx = e.playerIndex; winCard = e.card
      } else if ((!trumpSuit.value || winCard.suit !== trumpSuit.value) && e.card.suit === leadSuit && e.card.rank > winCard.rank) {
        winnerIdx = e.playerIndex; winCard = e.card
      }
    }

    tricksTaken.value[winnerIdx]++
    for (const e of table.value) {
      if (e.card.suit === 'H') {
        heartsCardsTaken.value[winnerIdx].push(e.card)
        if (e.card.rank === 13) rifkiTakenBy.value = winnerIdx
      }
      if (e.card.rank === 13 || e.card.rank === 11) kingsAndJacksCardsTaken.value[winnerIdx].push(e.card)
      if (e.card.rank === 12) queensCardsTaken.value[winnerIdx].push(e.card)
    }
    if (trickNumber.value === 12 || trickNumber.value === 13) lastTwoTricksTakers.value.push(winnerIdx)

    lastCompletedTrick.value = { trickNumber: trickNumber.value, cards: [...table.value], winnerIndex: winnerIdx }
    table.value = []
    trickNumber.value++
    currentPlayer.value = winnerIdx
    showingCompletedTrick.value = true

    setTimeout(() => {
      showingCompletedTrick.value = false
      const totalQ = queensCardsTaken.value.reduce((a, b) => a + b.length, 0)
      const totalKJ = kingsAndJacksCardsTaken.value.reduce((a, b) => a + b.length, 0)
      const earlyDone =
        (currentContract.value === 'RIFKI' && rifkiTakenBy.value !== null) ||
        (currentContract.value === 'KIZ_ALMAZ' && totalQ === 4) ||
        (currentContract.value === 'ERKEK_ALMAZ' && totalKJ === 8) ||
        (currentContract.value === 'KUPA_ALMAZ' && totalHeartsTaken.value === 13) ||
        trickNumber.value > 13

      if (earlyDone) {
        finalizeDeal()
      } else if (currentPlayer.value !== 0) {
        setTimeout(runBotTurn, 400)
      }
    }, 1000)
  } else {
    currentPlayer.value = (currentPlayer.value + 1) % 4
    if (currentPlayer.value !== 0) setTimeout(runBotTurn, 400)
  }
}

const finalizeDeal = () => {
  for (let i = 0; i < 4; i++) {
    if (currentContract.value === 'EL_ALMAZ') scores.value[i] += tricksTaken.value[i] * -50
    else if (currentContract.value === 'KUPA_ALMAZ') scores.value[i] += heartsCardsTaken.value[i].length * -30
    else if (currentContract.value === 'ERKEK_ALMAZ') scores.value[i] += kingsAndJacksCardsTaken.value[i].length * -60
    else if (currentContract.value === 'KIZ_ALMAZ') scores.value[i] += queensCardsTaken.value[i].length * -100
    else if (currentContract.value === 'RIFKI' && rifkiTakenBy.value === i) scores.value[i] += -320
    else if (currentContract.value === 'SON_IKI') scores.value[i] += lastTwoTricksTakers.value.filter(x => x === i).length * -180
    else if (currentContract.value === 'KOZ') scores.value[i] += tricksTaken.value[i] * 50
  }
  if (dealNumber.value >= totalDeals.value) {
    phase.value = 'GAME_END'
    showGameOverModal.value = true
  } else {
    phase.value = 'DEAL_END'
    showDealSummaryModal.value = true
  }
}

const playCard = (card: Card) => {
  if (!isLegalCard(card)) {
    showToast('Bu kart kurallara göre şu anda oynanamaz!')
    return
  }
  executePlay(0, card)
}

const runBotTurn = () => {
  if (phase.value !== 'PLAYING' || currentPlayer.value === 0 || showingCompletedTrick.value) return
  const legal = getLegalMoves(currentPlayer.value)
  if (legal.length === 0) return
  const chosen = currentContract.value === 'KOZ'
    ? [...legal].sort((a, b) => b.rank - a.rank)[0]
    : [...legal].sort((a, b) => a.rank - b.rank)[0]
  executePlay(currentPlayer.value, chosen)
}

const openLastTrick = () => {
  if (!lastCompletedTrick.value) {
    showToast('Henüz tamamlanan löve yok.')
    return
  }
  showLastTrickModal.value = true
}
</script>

<template>
  <div class="app-container">
    <div v-if="toastMessage" class="toast">{{ toastMessage }}</div>

    <!-- 1. AUTH SCREEN -->
    <div v-if="currentScreen === 'auth'" class="auth-screen">
      <div class="auth-card">
        <h1>Pronsoft King</h1>
        <p>Klasik Türk King Oyunu — Vue 3 & TypeScript</p>
        <div class="form-group">
          <label>Oyuncu Adı</label>
          <input v-model="playerName" type="text" placeholder="Adınızı girin..." />
        </div>
        <button @click="handleGoogleLogin" class="btn btn-google"><span>🔵</span> Google ile Giriş Yap</button>
        <button @click="handleGuestLogin" class="btn btn-primary"><span>🎮</span> Misafir Olarak Başla</button>
      </div>
    </div>

    <!-- 2. LOBBY SCREEN -->
    <div v-else-if="currentScreen === 'lobby'" class="lobby-screen">
      <div class="lobby-header">
        <div class="player-info">
          <h2>Hoş Geldiniz, {{ playerName }}</h2>
          <p>Seviye: Usta King Oyuncusu</p>
        </div>
        <button @click="currentScreen = 'auth'" class="btn-sm">Çıkış Yap</button>
      </div>
      <div class="lobby-grid">
        <div class="lobby-card">
          <h3>🤖 Tekli Yapay Zeka (20 El)</h3>
          <p>Tam Oyun (12 Ceza + 8 Koz) zeki botlara karşı.</p>
          <button @click="startSingleGame(20)" class="btn btn-primary">Tam Oyun Başlat</button>
        </div>
        <div class="lobby-card">
          <h3>⚡ Hızlı Oyun (8 El)</h3>
          <p>Hızlı mod ile kısa sürede King heyecanı yaşayın.</p>
          <button @click="startSingleGame(8)" class="btn btn-primary">Hızlı Oyun Başlat</button>
        </div>
      </div>
    </div>

    <!-- 3. KING TABLE SCREEN -->
    <div v-else-if="currentScreen === 'table'" class="king-table-container">
      <div class="top-bar">
        <div class="status-info">
          <span>El: {{ dealNumber }} / {{ totalDeals }}</span>
          <span>Kontrat: {{ currentContract ? (currentContract === 'KOZ' && trumpSuit ? `${SUIT_NAMES[trumpSuit]} Koz` : CONTRACT_NAMES[currentContract]) : 'Seçiliyor' }}</span>
          <span>{{ statusTrumpText }}</span>
          <span>Sıra: {{ players[currentPlayer] }}</span>
        </div>
        <div class="action-buttons">
          <button @click="openLastTrick" class="btn-sm">Son Löve</button>
          <button @click="showQuotasModal = true" class="btn-sm">Haklar</button>
          <button @click="showScoreboardModal = true" class="btn-sm">Puan</button>
          <button @click="showRulesModal = true" class="btn-sm">Kurallar</button>
          <button @click="currentScreen = 'lobby'" class="btn-sm">Lobi</button>
        </div>
      </div>

      <!-- Canlı Ceza Kartları Takibi -->
      <div v-if="currentContract === 'KUPA_ALMAZ'" class="penalty-tracker">
        <strong>Alınan Kupalar ({{ totalHeartsTaken }}/13 — Kalan: {{ 13 - totalHeartsTaken }})</strong>
        <span v-for="(p, i) in players" :key="i" class="penalty-group">
          {{ p }}:
          <span v-for="c in heartsCardsTaken[i]" :key="c.key" class="mini-card-chip red">{{ formatCard(c) }}</span>
          <span v-if="heartsCardsTaken[i].length === 0">-</span>
        </span>
      </div>
      <div v-else-if="currentContract === 'KIZ_ALMAZ'" class="penalty-tracker">
        <strong>Kalan Kızlar:</strong>
        <span v-for="c in remainingQueens" :key="c.key" class="mini-card-chip" :class="c.suit === 'H' || c.suit === 'D' ? 'red' : 'black'">{{ formatCard(c) }}</span>
      </div>
      <div v-else-if="currentContract === 'ERKEK_ALMAZ'" class="penalty-tracker">
        <strong>Kalan Erkekler:</strong>
        <span v-for="c in remainingKingsJacks" :key="c.key" class="mini-card-chip" :class="c.suit === 'H' || c.suit === 'D' ? 'red' : 'black'">{{ formatCard(c) }}</span>
      </div>
      <div v-else-if="currentContract === 'RIFKI'" class="penalty-tracker">
        <strong v-if="rifkiTakenBy !== null">Rıfkı (♥K) Alındı: {{ players[rifkiTakenBy] }}</strong>
        <strong v-else>Rıfkı (♥K): Henüz çıkmadı</strong>
      </div>

      <div class="table-area">
        <div :class="['seat', 'seat-north', { 'active-turn': currentPlayer === 2 && !showingCompletedTrick }]">
          <div class="seat-name">{{ players[2] }} ({{ hands[2].length }} kart)</div>
          <div class="seat-score">Löve: {{ tricksTaken[2] }} | Puan: {{ scores[2] }}</div>
        </div>
        <div :class="['seat', 'seat-west', { 'active-turn': currentPlayer === 1 && !showingCompletedTrick }]">
          <div class="seat-name">{{ players[1] }} ({{ hands[1].length }} kart)</div>
          <div class="seat-score">Löve: {{ tricksTaken[1] }} | Puan: {{ scores[1] }}</div>
        </div>
        <div :class="['seat', 'seat-east', { 'active-turn': currentPlayer === 3 && !showingCompletedTrick }]">
          <div class="seat-name">{{ players[3] }} ({{ hands[3].length }} kart)</div>
          <div class="seat-score">Löve: {{ tricksTaken[3] }} | Puan: {{ scores[3] }}</div>
        </div>

        <div id="king-table" class="trick-area">
          <div v-for="seatIdx in [2, 1, 3, 0]" :key="seatIdx">
            <div
              v-if="displayedTrickCards[seatIdx]"
              class="trick-card"
              :class="[
                seatIdx === 2 ? 'north' : seatIdx === 1 ? 'west' : seatIdx === 3 ? 'east' : 'south',
                cardColorClass(displayedTrickCards[seatIdx].suit),
                { 'trick-winner': showingCompletedTrick && lastCompletedTrick?.winnerIndex === seatIdx }
              ]"
            >
              <span>{{ formatCard(displayedTrickCards[seatIdx]) }}</span>
            </div>
          </div>
          <div v-if="showingCompletedTrick && lastCompletedTrick" class="winner-banner">
            🏆 {{ players[lastCompletedTrick.winnerIndex] }}
          </div>
        </div>
      </div>

      <div class="player-hand-container">
        <div class="player-info-bar">
          <span>{{ playerName }} (Siz)</span>
          <span>Löve: {{ tricksTaken[0] }} | Puan: {{ scores[0] }}</span>
        </div>
        <div class="hand-cards">
          <div
            v-for="card in hands[0]"
            :key="card.key"
            @click="playCard(card)"
            :class="['card', cardColorClass(card.suit), { legal: isLegalCard(card), illegal: phase === 'PLAYING' && currentPlayer === 0 && !showingCompletedTrick && !isLegalCard(card) }]"
          >
            <div class="card-top">{{ formatCard(card) }}</div>
            <div class="card-center">{{ SUIT_SYMBOLS[card.suit] }}</div>
            <div class="card-bottom">{{ formatCard(card) }}</div>
          </div>
        </div>
      </div>

      <!-- Kontrat Seçim Modalı -->
      <div v-if="showContractModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Kontrat Seçimi</h2>
          <div class="contract-grid">
            <button v-for="code in getAvailableContracts(0)" :key="code" @click="selectContract(code)" class="contract-btn">
              {{ CONTRACT_NAMES[code] || code }}
            </button>
          </div>
        </div>
      </div>

      <!-- Rıfkı Yeniden Dağıtım Uyarı Modalı -->
      <div v-if="showRifkiRedealModal" class="modal-overlay">
        <div class="modal-content">
          <h2>⚠️ Rıfkı İptal — Yeniden Dağıtım</h2>
          <p style="margin-bottom: 20px;">{{ rifkiRedealMessage }}</p>
          <button @click="acknowledgeRifkiRedeal" class="btn btn-primary">Tamam, Devam Et</button>
        </div>
      </div>

      <!-- Son Löve Modalı -->
      <div v-if="showLastTrickModal && lastCompletedTrick" class="modal-overlay">
        <div class="modal-content">
          <h2>{{ lastCompletedTrick.trickNumber }}. Löve Özeti</h2>
          <p style="margin-bottom: 12px; color: var(--gold-light);">🏆 Kazanan: {{ players[lastCompletedTrick.winnerIndex] }}</p>
          <div class="last-trick-board">
            <div
              v-for="e in lastCompletedTrick.cards"
              :key="e.playerIndex"
              class="trick-card"
              :class="[
                e.playerIndex === 2 ? 'north' : e.playerIndex === 1 ? 'west' : e.playerIndex === 3 ? 'east' : 'south',
                cardColorClass(e.card.suit),
                { 'trick-winner': lastCompletedTrick.winnerIndex === e.playerIndex }
              ]"
            >
              <span>{{ formatCard(e.card) }}</span>
              <small>{{ players[e.playerIndex] }}</small>
            </div>
          </div>
          <button @click="showLastTrickModal = false" class="btn btn-primary" style="margin-top: 14px;">Kapat</button>
        </div>
      </div>

      <!-- Haklar Modalı -->
      <div v-if="showQuotasModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Kontrat Hak Tablosu</h2>
          <div class="global-quotas-bar">
            <span v-for="(val, key) in contractQuotas" :key="key" class="quota-pill">{{ CONTRACT_NAMES[key] || key }}: {{ val }}</span>
          </div>
          <div style="margin: 14px 0; text-align: left; font-size: 0.85rem;">
            <p v-for="(p, i) in players" :key="i" style="margin-bottom: 6px;">
              <strong>{{ p }}:</strong> Ceza: {{ playerChoices[i]?.penaltiesRemaining }}, Koz: {{ playerChoices[i]?.trumpsRemaining }}
              ({{ playerChoices[i]?.chosenContracts.map(c => CONTRACT_NAMES[c] || c).join(', ') || 'Henüz yok' }})
            </p>
          </div>
          <button @click="showQuotasModal = false" class="btn btn-primary">Kapat</button>
        </div>
      </div>

      <!-- Puan Tablosu Modalı -->
      <div v-if="showScoreboardModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Puan Tablosu</h2>
          <div style="margin-bottom: 20px; text-align: left;">
            <p v-for="(p, i) in players" :key="i"><strong>{{ p }}:</strong> {{ scores[i] }} Puan</p>
          </div>
          <button @click="showScoreboardModal = false" class="btn btn-primary">Kapat</button>
        </div>
      </div>

      <!-- El Sonu Modalı -->
      <div v-if="showDealSummaryModal" class="modal-overlay">
        <div class="modal-content">
          <h2>{{ dealNumber }}. El Tamamlandı</h2>
          <div style="margin-bottom: 16px; text-align: left;">
            <p v-for="(p, i) in players" :key="i"><strong>{{ p }}:</strong> {{ scores[i] }} Puan</p>
          </div>
          <button @click="showDealSummaryModal = false; startNewDeal()" class="btn btn-primary">Sonraki El</button>
        </div>
      </div>

      <!-- Kurallar Modalı -->
      <div v-if="showRulesModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Nasıl Oynanır?</h2>
          <p style="text-align: left; font-size: 0.85rem; color: #cbd5e1; margin-bottom: 16px; line-height: 1.5;">
            Rıfkı'da bir oyuncuda tek kupa olarak ♥A veya ♥K varsa uyarı verilir ve kağıtlar yeniden dağıtılır.
            Koz çıkmadan koz ile oyuna başlanamaz; koz çakıldıktan sonra koz ile başlanabilir.
            Koz oyununda yere koz çakıldıysa açılan rengi yükseltme zorunluluğu yoktur; elde açılan renk yoksa koz çakmak (kozu geçemese bile koz atmak) zorunludur.
            Kupa Almaz ve Rıfkı'da kupa çıkmadan kupa ile başlanamaz.
          </p>
          <button @click="showRulesModal = false" class="btn btn-primary">Anladım</button>
        </div>
      </div>

      <!-- Oyun Sonu Modalı -->
      <div v-if="showGameOverModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Oyun Bitti! Şampiyon Belli Oldu 🏆</h2>
          <p v-for="(p, i) in players" :key="i"><strong>{{ p }}:</strong> {{ scores[i] }} Puan</p>
          <button @click="showGameOverModal = false; currentScreen = 'lobby'" class="btn btn-primary" style="margin-top: 14px;">Lobiye Dön</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.card-top { align-self: flex-start; }
.card-center { align-self: center; font-size: 1.4rem; }
.card-bottom { align-self: flex-end; transform: rotate(180deg); }
</style>
