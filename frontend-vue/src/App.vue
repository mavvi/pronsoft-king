<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'

// --- Types ---
type ScreenType = 'auth' | 'lobby' | 'table'

interface Player {
  name: string
  score: number
  cards: any[]
}

// --- State ---
const currentScreen = ref<ScreenType>('auth')
const playerName = ref<string>('Siz')
const gameMode = ref<'single' | 'online'>('single')
const totalDeals = ref<number>(20)

// King Engine Simulation State
const currentDeal = ref<number>(1)
const currentTurn = ref<number>(0) // 0: Siz, 1: Batı, 2: Kuzey, 3: Doğu
const selectorIndex = ref<number>(0)
const currentContract = ref<string | null>(null)
const trumpSuit = ref<string | null>(null)
const trickCards = ref<{ [key: number]: any }>({})
const scores = ref<number[]>([0, 0, 0, 0])
const playerHand = ref<any[]>([])
const botCardsCount = ref<number[]>([13, 13, 13, 13])
const toastMessage = ref<string | null>(null)

// Modals
const showContractModal = ref<boolean>(false)
const showScoreboardModal = ref<boolean>(false)
const showRulesModal = ref<boolean>(false)
const showGameOverModal = ref<boolean>(false)

const contractNames: Record<string, string> = {
  EL_ALMAZ: 'El Almaz',
  KUPA_ALMAZ: 'Kupa Almaz',
  ERKEK_ALMAZ: 'Erkek Almaz',
  KIZ_ALMAZ: 'Kız Almaz',
  RIFKI: 'Rıfkı',
  SON_IKI: 'Son İki',
  SPADES: 'Maça Koz',
  HEARTS: 'Kupa Koz',
  DIAMONDS: 'Karo Koz',
  CLUBS: 'Sinek Koz'
}

// --- Methods ---
const showToast = (msg: string) => {
  toastMessage.value = msg
  setTimeout(() => {
    if (toastMessage.value === msg) {
      toastMessage.value = null
    }
  }, 2500)
}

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
  currentScreen.value = 'table'
  initNewGame()
}

const initNewGame = () => {
  currentDeal.value = 1
  scores.value = [0, 0, 0, 0]
  startNewDeal()
}

const startNewDeal = () => {
  trickCards.value = {}
  currentContract.value = null
  trumpSuit.value = null
  
  // Deal 13 random cards to human and bots for demo
  const suits = ['S', 'H', 'D', 'C']
  const generateHand = () => {
    const hand = []
    const used = new Set()
    while (hand.length < 13) {
      const suit = suits[Math.floor(Math.random() * suits.length)]
      const value = Math.floor(Math.random() * 13) + 2
      const key = `${suit}-${value}`
      if (!used.has(key)) {
        used.add(key)
        hand.push({ suit, value, key })
      }
    }
    return hand.sort((a, b) => a.suit.localeCompare(b.suit) || a.value - b.value)
  }

  playerHand.value = generateHand()
  botCardsCount.value = [13, 13, 13, 13]
  
  selectorIndex.value = (currentDeal.value - 1) % 4
  if (selectorIndex.value === 0) {
    showContractModal.value = true
  } else {
    // Bot selects contract
    setTimeout(() => {
      const contracts = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI', 'SPADES']
      const chosen = contracts[Math.floor(Math.random() * contracts.length)]
      selectContract(chosen)
    }, 1000)
  }
}

const selectContract = (contractKey: string) => {
  currentContract.value = contractKey
  if (contractKey.includes('COZ') || contractKey === 'SPADES' || contractKey === 'HEARTS' || contractKey === 'DIAMONDS' || contractKey === 'CLUBS') {
    trumpSuit.value = contractKey === 'SPADES' ? 'S' : contractKey === 'HEARTS' ? 'H' : contractKey === 'DIAMONDS' ? 'D' : 'C'
  }
  showContractModal.value = false
  showToast(`Kontrat seçildi: ${contractNames[contractKey] || contractKey}`)
  currentTurn.value = 0
}

const playCard = (card: any, index: number) => {
  if (currentTurn.value !== 0 || !currentContract.value) {
    showToast('Sıra sizde değil veya henüz kontrat seçilmedi!')
    return
  }

  // Remove from hand
  playerHand.value.splice(index, 1)
  trickCards.value[0] = card
  currentTurn.value = 1

  // Simulate bot turns
  setTimeout(runBotTurn, 800)
}

const runBotTurn = () => {
  if (currentTurn.value === 0) return

  const botIdx = currentTurn.value
  if (botCardsCount.value[botIdx] > 0) {
    botCardsCount.value[botIdx]--
    const suits = ['S', 'H', 'D', 'C']
    const suit = suits[Math.floor(Math.random() * suits.length)]
    const value = Math.floor(Math.random() * 13) + 2
    trickCards.value[botIdx] = { suit, value, key: `${suit}-${value}` }
  }

  if (currentTurn.value < 3) {
    currentTurn.value++
    setTimeout(runBotTurn, 800)
  } else {
    // Trick complete
    setTimeout(() => {
      trickCards.value = {}
      currentTurn.value = 0
      if (playerHand.value.length === 0) {
        // Deal end
        if (currentDeal.value < totalDeals.value) {
          currentDeal.value++
          showToast(`El ${currentDeal.value - 1} tamamlandı. Yeni el başlıyor...`)
          startNewDeal()
        } else {
          showGameOverModal.value = true
        }
      } else {
        showToast('Löve tamamlandı, yeni löve!')
      }
    }, 1500)
  }
}

const formatCardDisplay = (card: any) => {
  const suitSymbols: Record<string, string> = { S: '♠', H: '♥', D: '♦', C: '♣' }
  const valueNames: Record<number, string> = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }
  const valStr = valueNames[card.value] || card.value.toString()
  return `${valStr}${suitSymbols[card.suit] || card.suit}`
}

const getCardClass = (suit: string) => {
  return suit === 'H' || suit === 'D' ? 'hearts' : 'spades'
}

onMounted(() => {
  // Initialization ready
})
</script>

<template>
  <div class="app-container">
    <!-- Toast Notification -->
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

        <button @click="handleGoogleLogin" class="btn btn-google">
          <span>🔵</span> Google ile Giriş Yap
        </button>

        <button @click="handleGuestLogin" class="btn btn-primary">
          <span>🎮</span> Misafir Olarak Başla
        </button>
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

        <div class="lobby-card">
          <h3>🌐 Online Lobi (Çok Oyunculu)</h3>
          <p>Arkadaşlarınızla veya çevrimiçi oyuncularla masaya otur.</p>
          <button @click="showToast('Online oda sistemi yakında aktif!')" class="btn btn-primary">Oda Kur / Katıl</button>
        </div>
      </div>
    </div>

    <!-- 3. KING TABLE SCREEN -->
    <div v-else-if="currentScreen === 'table'" class="king-table-container">
      <!-- Top Bar -->
      <div class="top-bar">
        <div class="status-info">
          <span>El: {{ currentDeal }} / {{ totalDeals }}</span>
          <span>Kontrat: {{ currentContract ? contractNames[currentContract] || currentContract : 'Seçiliyor' }}</span>
          <span v-if="trumpSuit">Koz: {{ trumpSuit }}</span>
        </div>
        <div class="action-buttons">
          <button @click="showScoreboardModal = true" class="btn-sm">Puan Tablosu</button>
          <button @click="showRulesModal = true" class="btn-sm">Nasıl Oynanır</button>
          <button @click="currentScreen = 'lobby'" class="btn-sm">Lobiye Dön</button>
        </div>
      </div>

      <!-- Main Table Area -->
      <div class="table-area">
        <!-- North Bot -->
        <div :class="['seat', 'seat-north', { 'active-turn': currentTurn === 2 }]">
          <div class="seat-name">Bot Kuzey ({{ botCardsCount[2] }} kart)</div>
          <div class="seat-score">Puan: {{ scores[2] }}</div>
        </div>

        <!-- West Bot -->
        <div :class="['seat', 'seat-west', { 'active-turn': currentTurn === 1 }]">
          <div class="seat-name">Bot Batı ({{ botCardsCount[1] }} kart)</div>
          <div class="seat-score">Puan: {{ scores[1] }}</div>
        </div>

        <!-- East Bot -->
        <div :class="['seat', 'seat-east', { 'active-turn': currentTurn === 3 }]">
          <div class="seat-name">Bot Doğu ({{ botCardsCount[3] }} kart)</div>
          <div class="seat-score">Puan: {{ scores[3] }}</div>
        </div>

        <!-- Center Trick Cards Area -->
        <div id="king-table" class="trick-area">
          <div v-if="trickCards[2]" class="trick-card north" :class="getCardClass(trickCards[2].suit)">
            <span>{{ formatCardDisplay(trickCards[2]) }}</span>
          </div>
          <div v-if="trickCards[1]" class="trick-card west" :class="getCardClass(trickCards[1].suit)">
            <span>{{ formatCardDisplay(trickCards[1]) }}</span>
          </div>
          <div v-if="trickCards[3]" class="trick-card east" :class="getCardClass(trickCards[3].suit)">
            <span>{{ formatCardDisplay(trickCards[3]) }}</span>
          </div>
          <div v-if="trickCards[0]" class="trick-card south" :class="getCardClass(trickCards[0].suit)">
            <span>{{ formatCardDisplay(trickCards[0]) }}</span>
          </div>
        </div>
      </div>

      <!-- Player Hand Area -->
      <div class="player-hand-container">
        <div class="player-info-bar">
          <span>{{ playerName }} (Siz)</span>
          <span>Puan: {{ scores[0] }}</span>
        </div>
        <div class="hand-cards">
          <div 
            v-for="(card, index) in playerHand" 
            :key="card.key"
            @click="playCard(card, index)"
            :class="['card', getCardClass(card.suit), { 'legal': currentTurn === 0 && currentContract }]">
            <div class="card-top">{{ formatCardDisplay(card) }}</div>
            <div class="card-center">{{ card.suit }}</div>
            <div class="card-bottom">{{ formatCardDisplay(card) }}</div>
          </div>
        </div>
      </div>

      <!-- Contract Selection Modal -->
      <div v-if="showContractModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Kontrat Seçimi</h2>
          <div class="contract-grid">
            <button @click="selectContract('EL_ALMAZ')" class="contract-btn">El Almaz (-50)</button>
            <button @click="selectContract('KUPA_ALMAZ')" class="contract-btn">Kupa Almaz (-30)</button>
            <button @click="selectContract('ERKEK_ALMAZ')" class="contract-btn">Erkek Almaz (-60)</button>
            <button @click="selectContract('KIZ_ALMAZ')" class="contract-btn">Kız Almaz (-100)</button>
            <button @click="selectContract('RIFKI')" class="contract-btn">Rıfkı (-320)</button>
            <button @click="selectContract('SON_IKI')" class="contract-btn">Son İki (-180)</button>
            <button @click="selectContract('SPADES')" class="contract-btn">Maça Koz (+50)</button>
            <button @click="selectContract('HEARTS')" class="contract-btn">Kupa Koz (+50)</button>
          </div>
        </div>
      </div>

      <!-- Scoreboard Modal -->
      <div v-if="showScoreboardModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Puan Tablosu</h2>
          <div style="margin-bottom: 20px; text-align: left;">
            <p><strong>{{ playerName }}:</strong> {{ scores[0] }} Puan</p>
            <p><strong>Bot Batı:</strong> {{ scores[1] }} Puan</p>
            <p><strong>Bot Kuzey:</strong> {{ scores[2] }} Puan</p>
            <p><strong>Bot Doğu:</strong> {{ scores[3] }} Puan</p>
          </div>
          <button @click="showScoreboardModal = false" class="btn btn-primary">Kapat</button>
        </div>
      </div>

      <!-- Rules Modal -->
      <div v-if="showRulesModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Nasıl Oynanır?</h2>
          <p style="text-align: left; font-size: 0.9rem; color: #cbd5e1; margin-bottom: 20px; line-height: 1.5;">
            King, 52 kartlık desteyle oynanan 4 kişilik bir Türk iskambil oyunudur. 
            Tam oyunda 12 ceza ve 8 koz eli oynanır. Açılan renkten kart varsa atmak zorunludur. 
            Cezalarda hedef en az ceza puanını toplamak, koz oyunlarında ise en çok löveyi almaktır.
          </p>
          <button @click="showRulesModal = false" class="btn btn-primary">Anladım</button>
        </div>
      </div>

      <!-- Game Over Modal -->
      <div v-if="showGameOverModal" class="modal-overlay">
        <div class="modal-content">
          <h2>Oyun Bitti! Şampiyon Bellendi 🏆</h2>
          <p style="margin-bottom: 20px; color: var(--gold-light);">Tebrikler, tüm eller başarıyla tamamlandı.</p>
          <button @click="showGameOverModal = false; currentScreen = 'lobby'" class="btn btn-primary">Lobiye Dön</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* Scoped overrides if needed */
.card-top { align-self: flex-start; }
.card-center { align-self: center; font-size: 1.4rem; }
.card-bottom { align-self: flex-end; transform: rotate(180deg); }
</style>
