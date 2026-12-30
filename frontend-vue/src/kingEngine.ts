export type Suit = 'S' | 'H' | 'D' | 'C'

export interface Card {
  suit: Suit
  rank: number
  hidden?: boolean
}

export interface TrickEntry {
  playerIndex: number
  card: Card
}

export interface CompletedTrick {
  id: string
  trickNumber: number
  cards: TrickEntry[]
  winnerIndex: number
}

export interface GameAlert {
  id: string
  type: string
  playerIndex: number
  playerName: string
  card: Card
  message: string
}

export interface PlayerChoice {
  penaltiesRemaining: number
  trumpsRemaining: number
  chosenContracts: string[]
}

export interface DealHistoryEntry {
  dealNumber: number
  selector: number
  contract: string
  scores: number[]
  cumulativeScores: number[]
}

export interface DealStats {
  heartsTaken: number[]
  heartsCardsTaken: Card[][]
  kingsAndJacksTaken: number[]
  kingsAndJacksCardsTaken: Card[][]
  queensTaken: number[]
  queensCardsTaken: Card[][]
  rifkiTakenBy: number | null
  lastTwoTricksTakers: number[]
}

export interface GameState {
  totalDeals: number
  dealNumber: number
  players: string[]
  scores: number[]
  history: DealHistoryEntry[]
  phase: 'CONTRACT_SELECTION' | 'PLAYING' | 'DEAL_END' | 'GAME_END'
  selectorIndex: number
  firstDealStarter: number
  currentPlayer: number
  trickNumber: number
  table: TrickEntry[]
  lastCompletedTrick: CompletedTrick | null
  trumpBroken: boolean
  heartsBroken: boolean
  lastAlert: GameAlert | null
  currentContract: string | null
  trumpSuit: Suit | null
  hands: Card[][]
  tricksTaken: number[]
  contractQuotas: Record<string, number>
  playerChoices: PlayerChoice[]
  currentDealStats: DealStats
  seatIndex?: number
}

export const SUITS: Suit[] = ['S', 'H', 'D', 'C']
export const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 }
export const SUIT_SYMBOLS: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' }
export const SUIT_NAMES: Record<Suit, string> = { S: 'Maça', H: 'Kupa', D: 'Karo', C: 'Sinek' }

export const CONTRACT_NAMES: Record<string, string> = {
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

export function rankToString(rank: number): string {
  if (rank === 14) return 'A'
  if (rank === 13) return 'K'
  if (rank === 12) return 'Q'
  if (rank === 11) return 'J'
  return String(rank)
}

export function formatCard(card: Card): string {
  return `${rankToString(card.rank)}${SUIT_SYMBOLS[card.suit] || ''}`
}

export function createEmptyDealStats(): DealStats {
  return {
    heartsTaken: [0, 0, 0, 0],
    heartsCardsTaken: [[], [], [], []],
    kingsAndJacksTaken: [0, 0, 0, 0],
    kingsAndJacksCardsTaken: [[], [], [], []],
    queensTaken: [0, 0, 0, 0],
    queensCardsTaken: [[], [], [], []],
    rifkiTakenBy: null,
    lastTwoTricksTakers: []
  }
}

export function createDeck(): Card[] {
  const deck: Card[] = []
  for (const s of SUITS) {
    for (let r = 2; r <= 14; r++) {
      deck.push({ suit: s, rank: r })
    }
  }
  return deck
}

export function shuffleDeck(deck: Card[]): Card[] {
  const d = [...deck]
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[d[i], d[j]] = [d[j], d[i]]
  }
  return d
}

function dealSortedHands(state: GameState) {
  const deck = shuffleDeck(createDeck())
  state.hands = [deck.slice(0, 13), deck.slice(13, 26), deck.slice(26, 39), deck.slice(39, 52)]
  for (let i = 0; i < 4; i++) {
    state.hands[i].sort((a, b) =>
      SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]
        ? SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit]
        : b.rank - a.rank
    )
  }
}

export function createInitialGameState(totalDeals = 20): GameState {
  const quotaMax = totalDeals === 8 ? 1 : 2
  const penaltiesCount = totalDeals === 8 ? 1 : 3
  const trumpsCount = totalDeals === 8 ? 1 : 2

  return {
    totalDeals,
    dealNumber: 0,
    players: ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'],
    scores: [0, 0, 0, 0],
    history: [],
    phase: 'CONTRACT_SELECTION',
    selectorIndex: 0,
    firstDealStarter: 0,
    currentPlayer: 0,
    trickNumber: 1,
    table: [],
    lastCompletedTrick: null,
    trumpBroken: false,
    heartsBroken: false,
    lastAlert: null,
    currentContract: null,
    trumpSuit: null,
    hands: [[], [], [], []],
    tricksTaken: [0, 0, 0, 0],
    contractQuotas: {
      EL_ALMAZ: quotaMax,
      KUPA_ALMAZ: quotaMax,
      ERKEK_ALMAZ: quotaMax,
      KIZ_ALMAZ: quotaMax,
      RIFKI: quotaMax,
      SON_IKI: quotaMax,
      KOZ: quotaMax * 2
    },
    playerChoices: Array.from({ length: 4 }, () => ({
      penaltiesRemaining: penaltiesCount,
      trumpsRemaining: trumpsCount,
      chosenContracts: []
    })),
    currentDealStats: createEmptyDealStats()
  }
}

export function startNewDeal(state: GameState): GameState {
  state.dealNumber++
  if (state.dealNumber > state.totalDeals) {
    state.phase = 'GAME_END'
    return state
  }
  dealSortedHands(state)
  if (state.dealNumber === 1) {
    state.firstDealStarter = 0
    for (let i = 0; i < 4; i++) {
      if (state.hands[i].some(c => c.suit === 'D' && c.rank === 2)) {
        state.firstDealStarter = i
        break
      }
    }
  }
  state.selectorIndex = (state.firstDealStarter + state.dealNumber - 1) % 4
  state.currentPlayer = state.selectorIndex
  state.trickNumber = 1
  state.table = []
  state.lastCompletedTrick = null
  state.trumpBroken = false
  state.heartsBroken = false
  state.lastAlert = null
  state.currentContract = null
  state.trumpSuit = null
  state.phase = 'CONTRACT_SELECTION'
  state.tricksTaken = [0, 0, 0, 0]
  state.currentDealStats = createEmptyDealStats()
  return state
}

export function checkRifkiRedeal(hands: Card[][]) {
  for (let i = 0; i < 4; i++) {
    const hearts = (hands[i] || []).filter(c => !c.hidden && c.suit === 'H')
    if (hearts.length === 1 && (hearts[0].rank === 14 || hearts[0].rank === 13)) {
      return { invalid: true, playerIndex: i, card: hearts[0] }
    }
  }
  return { invalid: false, playerIndex: -1, card: null as Card | null }
}

export function redealCurrentDeal(state: GameState): GameState {
  dealSortedHands(state)
  state.currentPlayer = state.selectorIndex
  state.trickNumber = 1
  state.table = []
  state.lastCompletedTrick = null
  state.trumpBroken = false
  state.heartsBroken = false
  state.currentContract = null
  state.trumpSuit = null
  state.phase = 'CONTRACT_SELECTION'
  state.tricksTaken = [0, 0, 0, 0]
  state.currentDealStats = createEmptyDealStats()
  return state
}

export function getAvailableContracts(state: GameState, playerIndex: number): string[] {
  const pc = state.playerChoices[playerIndex]
  const available: string[] = []
  const penaltyKeys = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI']
  if (pc && pc.penaltiesRemaining > 0) {
    for (const k of penaltyKeys) {
      if ((state.contractQuotas[k] ?? 0) > 0) available.push(k)
    }
  }
  if (pc && pc.trumpsRemaining > 0 && (state.contractQuotas.KOZ ?? 0) > 0) {
    available.push('KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB')
  }
  if (available.length === 0) {
    available.push('KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB')
  }
  return available
}

export function recommendContract(state: GameState, playerIndex: number): string {
  const available = getAvailableContracts(state, playerIndex)
  if (available.length === 0) return 'KOZ_SPADE'
  const hand = (state.hands[playerIndex] || []).filter(c => !c.hidden)
  const highCardCount = hand.filter(c => c.rank >= 12).length
  const lowCardCount = hand.filter(c => c.rank <= 7).length
  const heartCount = hand.filter(c => c.suit === 'H').length
  const hasRifkiKing = hand.some(c => c.suit === 'H' && c.rank === 13)

  const kozCandidates = ([
    { code: 'KOZ_SPADE', suit: 'S' },
    { code: 'KOZ_HEART', suit: 'H' },
    { code: 'KOZ_DIAMOND', suit: 'D' },
    { code: 'KOZ_CLUB', suit: 'C' }
  ] as Array<{ code: string; suit: Suit }>).filter(item => available.includes(item.code))

  if (highCardCount >= 4 && kozCandidates.length > 0) {
    let best = kozCandidates[0]
    let bestScore = -1
    for (const cand of kozCandidates) {
      const suitCards = hand.filter(c => c.suit === cand.suit)
      const score = suitCards.length * 2 + suitCards.filter(c => c.rank >= 11).length
      if (score > bestScore) {
        bestScore = score
        best = cand
      }
    }
    return best.code
  }
  if (heartCount <= 2 && available.includes('KUPA_ALMAZ')) return 'KUPA_ALMAZ'
  if (!hasRifkiKing && heartCount <= 3 && available.includes('RIFKI')) return 'RIFKI'
  if (lowCardCount >= 6 && available.includes('EL_ALMAZ')) return 'EL_ALMAZ'
  for (const pref of ['KIZ_ALMAZ', 'ERKEK_ALMAZ', 'EL_ALMAZ']) {
    if (available.includes(pref)) return pref
  }
  return available[0]
}

export function applyContract(state: GameState, contractCode: string): boolean {
  state.lastAlert = null
  let normalized = contractCode
  let trump: Suit | null = null

  if (contractCode === 'KOZ_SPADE' || contractCode === 'KOZ') { normalized = 'KOZ'; trump = 'S' }
  else if (contractCode === 'KOZ_HEART') { normalized = 'KOZ'; trump = 'H' }
  else if (contractCode === 'KOZ_DIAMOND') { normalized = 'KOZ'; trump = 'D' }
  else if (contractCode === 'KOZ_CLUB') { normalized = 'KOZ'; trump = 'C' }

  if (normalized === 'RIFKI') {
    const check = checkRifkiRedeal(state.hands)
    if (check.invalid && check.card) {
      const cardName = check.card.rank === 14 ? 'Kupa Ası (♥A)' : 'Kupa Papazı (♥K)'
      const playerName = state.players[check.playerIndex] || `Oyuncu ${check.playerIndex + 1}`
      redealCurrentDeal(state)
      state.lastAlert = {
        id: `${Date.now()}-${Math.random()}`,
        type: 'RIFKI_REDEAL',
        playerIndex: check.playerIndex,
        playerName,
        card: { suit: check.card.suit, rank: check.card.rank },
        message: `Rıfkı iptal edildi! ${playerName} oyuncusunda tek kupa olarak ${cardName} geldi. Kağıtlar yeniden dağıtıldı, kontrat tekrar seçilecek.`
      }
      return false
    }
  }

  state.currentContract = normalized
  state.trumpSuit = trump
  if ((state.contractQuotas[normalized] ?? 0) > 0) {
    state.contractQuotas[normalized]--
  }
  const pc = state.playerChoices[state.selectorIndex]
  if (normalized === 'KOZ') pc.trumpsRemaining = Math.max(0, pc.trumpsRemaining - 1)
  else pc.penaltiesRemaining = Math.max(0, pc.penaltiesRemaining - 1)
  pc.chosenContracts.push(contractCode)

  state.phase = 'PLAYING'
  state.currentPlayer = state.selectorIndex
  state.trickNumber = 1
  state.table = []
  state.lastCompletedTrick = null
  state.trumpBroken = false
  state.heartsBroken = false
  state.tricksTaken = [0, 0, 0, 0]
  state.currentDealStats = createEmptyDealStats()
  return true
}

export function getLegalMoves(state: GameState, playerIndex: number): Card[] {
  const hand = (state.hands[playerIndex] || []).filter(c => !c.hidden)
  if (hand.length === 0) return []
  const contract = state.currentContract
  const table = state.table || []

  if (table.length === 0) {
    if ((contract === 'RIFKI' || contract === 'KUPA_ALMAZ') && !state.heartsBroken) {
      const nonHearts = hand.filter(c => c.suit !== 'H')
      if (nonHearts.length > 0) return nonHearts
    }
    if (contract === 'KOZ' && !state.trumpBroken) {
      const nonTrumps = hand.filter(c => c.suit !== state.trumpSuit)
      if (nonTrumps.length > 0) return nonTrumps
    }
    return hand
  }

  const leadSuit = table[0].card.suit
  const sameSuit = hand.filter(c => c.suit === leadSuit)

  if (sameSuit.length > 0) {
    if (contract === 'KOZ') {
      const trickWasTrumped = leadSuit !== state.trumpSuit && table.some(t => t.card.suit === state.trumpSuit)
      if (!trickWasTrumped) {
        const maxLead = Math.max(...table.filter(t => t.card.suit === leadSuit).map(t => t.card.rank))
        const higher = sameSuit.filter(c => c.rank > maxLead)
        if (higher.length > 0) return higher
      }
    }
    return sameSuit
  }

  if (contract === 'RIFKI') {
    const rifki = hand.find(c => c.suit === 'H' && c.rank === 13)
    return rifki ? [rifki] : hand
  }
  if (contract === 'KUPA_ALMAZ') {
    const hearts = hand.filter(c => c.suit === 'H')
    return hearts.length > 0 ? hearts : hand
  }
  if (contract === 'KOZ' && state.trumpSuit) {
    const trumps = hand.filter(c => c.suit === state.trumpSuit)
    if (trumps.length > 0) {
      const tableTrumps = table.filter(t => t.card.suit === state.trumpSuit)
      if (tableTrumps.length > 0) {
        const maxTrump = Math.max(...tableTrumps.map(t => t.card.rank))
        const higherTrumps = trumps.filter(c => c.rank > maxTrump)
        if (higherTrumps.length > 0) return higherTrumps
        return trumps
      }
      return trumps
    }
  }
  return hand
}

export function explainIllegalMove(state: GameState, playerIndex: number, card: Card): string | null {
  const legal = getLegalMoves(state, playerIndex)
  if (legal.some(c => c.suit === card.suit && c.rank === card.rank)) return null
  const hand = (state.hands[playerIndex] || []).filter(c => !c.hidden)
  const table = state.table || []

  if (table.length === 0) {
    if (state.currentContract === 'KOZ' && !state.trumpBroken && card.suit === state.trumpSuit) {
      return 'Koz çıkmadan koz ile oyuna başlanamaz!'
    }
    if ((state.currentContract === 'KUPA_ALMAZ' || state.currentContract === 'RIFKI') && !state.heartsBroken && card.suit === 'H') {
      return 'Kupa çıkmadan kupa ile oyuna başlanamaz!'
    }
  } else {
    const leadSuit = table[0].card.suit
    if (hand.some(c => c.suit === leadSuit)) {
      if (card.suit !== leadSuit) return `Lütfen açılan renk (${SUIT_NAMES[leadSuit]}) kartı oynayın.`
      const trickWasTrumped = leadSuit !== state.trumpSuit && table.some(t => t.card.suit === state.trumpSuit)
      if (state.currentContract === 'KOZ' && !trickWasTrumped) {
        return `Koz oyununda yerdeki ${SUIT_NAMES[leadSuit]} kartını yükseltmek zorundasınız.`
      }
    } else {
      if (state.currentContract === 'RIFKI' && hand.some(c => c.suit === 'H' && c.rank === 13)) {
        return "Rıfkı oyununda açılan renk yoksa elinizdeki Kupa Papazı'nı (♥K) atmak zorundasınız."
      }
      if (state.currentContract === 'KUPA_ALMAZ' && hand.some(c => c.suit === 'H')) {
        return 'Kupa Almaz oyununda açılan renk yoksa kupa atmak zorundasınız.'
      }
      if (state.currentContract === 'KOZ' && state.trumpSuit && hand.some(c => c.suit === state.trumpSuit)) {
        const trumps = hand.filter(c => c.suit === state.trumpSuit)
        const tableTrumps = table.filter(t => t.card.suit === state.trumpSuit)
        if (tableTrumps.length > 0) {
          const maxTrump = Math.max(...tableTrumps.map(t => t.card.rank))
          if (trumps.some(c => c.rank > maxTrump)) return 'Yerdeki kozu yükseltmek zorundasınız!'
          return 'Yerdeki kozu geçemeseniz bile elinizde koz olduğu için koz atmak zorundasınız!'
        }
        return `Açılan renk elinizde yok; koz (${SUIT_NAMES[state.trumpSuit]}) çakmak zorundasınız.`
      }
    }
  }
  return 'Bu kart kurallara göre şu anda oynanamaz.'
}

export function playCard(state: GameState, playerIndex: number, card: Card): { success: boolean; message?: string } {
  const legal = getLegalMoves(state, playerIndex)
  if (!legal.some(c => c.suit === card.suit && c.rank === card.rank)) {
    return { success: false, message: explainIllegalMove(state, playerIndex, card) || 'Geçersiz hamle.' }
  }

  const hand = state.hands[playerIndex]
  const idx = hand.findIndex(c => c.suit === card.suit && c.rank === card.rank)
  if (idx !== -1) hand.splice(idx, 1)

  if (state.currentContract === 'KOZ' && card.suit === state.trumpSuit) state.trumpBroken = true
  if (card.suit === 'H') state.heartsBroken = true

  state.table.push({ playerIndex, card: { suit: card.suit, rank: card.rank } })

  if (state.table.length === 4) {
    let winnerIdx = state.table[0].playerIndex
    let winCard = state.table[0].card
    const leadSuit = state.table[0].card.suit
    for (let i = 1; i < 4; i++) {
      const e = state.table[i]
      if (state.trumpSuit && e.card.suit === state.trumpSuit && winCard.suit !== state.trumpSuit) {
        winnerIdx = e.playerIndex
        winCard = e.card
      } else if (state.trumpSuit && e.card.suit === state.trumpSuit && winCard.suit === state.trumpSuit && e.card.rank > winCard.rank) {
        winnerIdx = e.playerIndex
        winCard = e.card
      } else if ((!state.trumpSuit || winCard.suit !== state.trumpSuit) && e.card.suit === leadSuit && e.card.rank > winCard.rank) {
        winnerIdx = e.playerIndex
        winCard = e.card
      }
    }

    state.tricksTaken[winnerIdx]++
    state.currentPlayer = winnerIdx
    const stats = state.currentDealStats
    for (const e of state.table) {
      const c = e.card
      if (c.suit === 'H') {
        stats.heartsTaken[winnerIdx]++
        stats.heartsCardsTaken[winnerIdx].push({ suit: c.suit, rank: c.rank })
        if (c.rank === 13) stats.rifkiTakenBy = winnerIdx
      }
      if (c.rank === 13 || c.rank === 11) {
        stats.kingsAndJacksTaken[winnerIdx]++
        stats.kingsAndJacksCardsTaken[winnerIdx].push({ suit: c.suit, rank: c.rank })
      }
      if (c.rank === 12) {
        stats.queensTaken[winnerIdx]++
        stats.queensCardsTaken[winnerIdx].push({ suit: c.suit, rank: c.rank })
      }
    }
    stats.heartsCardsTaken[winnerIdx].sort((a, b) => b.rank - a.rank)
    stats.kingsAndJacksCardsTaken[winnerIdx].sort((a, b) => b.rank - a.rank)
    stats.queensCardsTaken[winnerIdx].sort((a, b) => b.rank - a.rank)
    if (state.trickNumber === 12 || state.trickNumber === 13) {
      stats.lastTwoTricksTakers.push(winnerIdx)
    }

    state.lastCompletedTrick = {
      id: `${Date.now()}-${Math.random()}`,
      trickNumber: state.trickNumber,
      cards: state.table.map(e => ({ playerIndex: e.playerIndex, card: { suit: e.card.suit, rank: e.card.rank } })),
      winnerIndex: winnerIdx
    }
    state.table = []
    state.trickNumber++

    const totalQ = stats.queensTaken.reduce((a, b) => a + b, 0)
    const totalKJ = stats.kingsAndJacksTaken.reduce((a, b) => a + b, 0)
    const totalH = stats.heartsTaken.reduce((a, b) => a + b, 0)

    if (
      (state.currentContract === 'RIFKI' && stats.rifkiTakenBy !== null) ||
      (state.currentContract === 'KIZ_ALMAZ' && totalQ === 4) ||
      (state.currentContract === 'ERKEK_ALMAZ' && totalKJ === 8) ||
      (state.currentContract === 'KUPA_ALMAZ' && totalH === 13) ||
      state.trickNumber > 13
    ) {
      finalizeDeal(state)
    }
  } else {
    state.currentPlayer = (state.currentPlayer + 1) % 4
  }

  return { success: true }
}

export function finalizeDeal(state: GameState) {
  const dealScores = [0, 0, 0, 0]
  const c = state.currentContract
  if (c === 'EL_ALMAZ') {
    for (let i = 0; i < 4; i++) dealScores[i] = state.tricksTaken[i] * -50
  } else if (c === 'KUPA_ALMAZ') {
    for (let i = 0; i < 4; i++) dealScores[i] = state.currentDealStats.heartsTaken[i] * -30
  } else if (c === 'ERKEK_ALMAZ') {
    for (let i = 0; i < 4; i++) dealScores[i] = state.currentDealStats.kingsAndJacksTaken[i] * -60
  } else if (c === 'KIZ_ALMAZ') {
    for (let i = 0; i < 4; i++) dealScores[i] = state.currentDealStats.queensTaken[i] * -100
  } else if (c === 'RIFKI') {
    if (state.currentDealStats.rifkiTakenBy !== null) dealScores[state.currentDealStats.rifkiTakenBy] = -320
  } else if (c === 'SON_IKI') {
    for (let i = 0; i < 4; i++) {
      dealScores[i] = state.currentDealStats.lastTwoTricksTakers.filter(x => x === i).length * -180
    }
  } else if (c === 'KOZ') {
    for (let i = 0; i < 4; i++) dealScores[i] = state.tricksTaken[i] * 50
  }

  for (let i = 0; i < 4; i++) state.scores[i] += dealScores[i]
  state.history.push({
    dealNumber: state.dealNumber,
    selector: state.selectorIndex,
    contract: c || '',
    scores: [...dealScores],
    cumulativeScores: [...state.scores]
  })
  state.phase = state.dealNumber >= state.totalDeals ? 'GAME_END' : 'DEAL_END'
}

export function chooseBotCard(state: GameState, botIndex: number): Card | null {
  const legal = getLegalMoves(state, botIndex)
  if (legal.length === 0) return null
  const contract = state.currentContract
  const table = state.table

  if (contract === 'KOZ') {
    if (table.length === 0) {
      return [...legal].sort((a, b) => b.rank - a.rank)[0]
    }
    const leadSuit = table[0].card.suit
    const trump = state.trumpSuit
    let winSuit: Suit = leadSuit
    let maxRank = 0
    for (const t of table) {
      if (t.card.suit === trump && winSuit !== trump) {
        winSuit = trump
        maxRank = t.card.rank
      } else if (t.card.suit === winSuit && t.card.rank > maxRank) {
        maxRank = t.card.rank
      }
    }
    const beaters = legal.filter(c =>
      winSuit === trump ? c.suit === trump && c.rank > maxRank : c.suit === trump || (c.suit === winSuit && c.rank > maxRank)
    )
    if (beaters.length > 0) return beaters.sort((a, b) => a.rank - b.rank)[0]
    return [...legal].sort((a, b) => a.rank - b.rank)[0]
  }

  if (table.length === 0) {
    const safe = legal.filter(c => c.rank <= 10).sort((a, b) => a.rank - b.rank)
    if (safe.length > 0) return safe[0]
    return [...legal].sort((a, b) => a.rank - b.rank)[0]
  }

  const leadSuit = table[0].card.suit
  const suitCards = legal.filter(c => c.suit === leadSuit)
  if (suitCards.length > 0) {
    const maxLead = Math.max(...table.filter(t => t.card.suit === leadSuit).map(t => t.card.rank))
    const underplay = suitCards.filter(c => c.rank <= maxLead).sort((a, b) => b.rank - a.rank)
    if (underplay.length > 0) return underplay[0]
    suitCards.sort((a, b) => a.rank - b.rank)
    return table.length === 3 ? suitCards[suitCards.length - 1] : suitCards[0]
  }

  if (contract === 'RIFKI') {
    const r = legal.find(c => c.suit === 'H' && c.rank === 13)
    if (r) return r
  } else if (contract === 'KIZ_ALMAZ') {
    const q = legal.find(c => c.rank === 12)
    if (q) return q
  } else if (contract === 'ERKEK_ALMAZ') {
    const kj = legal.find(c => c.rank === 13 || c.rank === 11)
    if (kj) return kj
  } else if (contract === 'KUPA_ALMAZ') {
    const h = legal.find(c => c.suit === 'H')
    if (h) return h
  }
  return [...legal].sort((a, b) => b.rank - a.rank)[0]
}

export function computeLeaguePoints(scores: number[]): number[] {
  const awarded = [0, 0, 0, 0]
  const posIdx: number[] = []
  for (let i = 0; i < 4; i++) {
    if ((scores[i] || 0) > 0) posIdx.push(i)
  }
  const perPlayer =
    posIdx.length === 1 ? 6 :
    posIdx.length === 2 ? 3 :
    posIdx.length === 3 ? 2 :
    posIdx.length === 4 ? 1 : 0
  for (const idx of posIdx) awarded[idx] = perPlayer
  return awarded
}

export function getSmartHint(state: GameState, playerIndex: number): { card: Card | null; message: string } {
  const card = chooseBotCard(state, playerIndex)
  if (!card) return { card: null, message: 'Hamle yapılamıyor.' }
  if (state.currentContract === 'RIFKI') {
    return { card, message: 'Rıfkı (Kupa Papazı) cezasından kaçınmak için önerilen kart.' }
  }
  if (state.currentContract === 'KOZ') {
    return { card, message: 'Koz oyununda löve kazanmak için en avantajlı kartınız.' }
  }
  return { card, message: 'Ceza oyununda en düşük riskli kartınız.' }
}
