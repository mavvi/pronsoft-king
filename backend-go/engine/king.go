package engine

import (
	"math/rand"
	"sort"
	"strconv"
	"strings"
	"time"
)

// Suit definitions
const (
	Spades   = "S" // Maça
	Hearts   = "H" // Kupa
	Diamonds = "D" // Karo
	Clubs    = "C" // Sinek
)

// Contract definitions
const (
	ContractElAlmaz    = "EL_ALMAZ"
	ContractKupaAlmaz  = "KUPA_ALMAZ"
	ContractErkekAlmaz = "ERKEK_ALMAZ"
	ContractKizAlmaz   = "KIZ_ALMAZ"
	ContractRifki      = "RIFKI"
	ContractSonIki     = "SON_IKI"
	ContractKozSpades  = "KOZ_S"
	ContractKozHearts  = "KOZ_H"
	ContractKozDiams   = "KOZ_D"
	ContractKozClubs   = "KOZ_C"
)

type Card struct {
	Suit string `json:"suit"`
	Rank int    `json:"rank"` // 2..14 (J=11, Q=12, K=13, A=14)
	ID   string `json:"id"`   // e.g. "H14", "S13"
}

type TrickCard struct {
	PlayerIndex int  `json:"playerIndex"`
	Card        Card `json:"card"`
}

type PlayerState struct {
	Index int    `json:"index"`
	Name  string `json:"name"`
	Hand  []Card `json:"hand"`
	Score int    `json:"score"`
}

type DealStats struct {
	HeartsTaken             [4]int    `json:"heartsTaken"`
	HeartsCardsTaken        [4][]Card `json:"heartsCardsTaken"`
	KingsAndJacksTaken      [4]int    `json:"kingsAndJacksTaken"`
	KingsAndJacksCardsTaken [4][]Card `json:"kingsAndJacksCardsTaken"`
	QueensTaken             [4]int    `json:"queensTaken"`
	QueensCardsTaken        [4][]Card `json:"queensCardsTaken"`
	RifkiTakenBy            *int      `json:"rifkiTakenBy"`
	LastTwoTricksTakers     []int     `json:"lastTwoTricksTakers"`
}

type CompletedTrick struct {
	TrickNumber int         `json:"trickNumber"`
	Cards       []TrickCard `json:"cards"`
	WinnerIndex int         `json:"winnerIndex"`
}

type GameAlert struct {
	Type        string `json:"type"`
	PlayerIndex int    `json:"playerIndex"`
	PlayerName  string `json:"playerName"`
	Card        Card   `json:"card"`
	Message     string `json:"message"`
}

type PlayerChoice struct {
	PenaltiesRemaining int      `json:"penaltiesRemaining"`
	TrumpsRemaining    int      `json:"trumpsRemaining"`
	ChosenContracts    []string `json:"chosenContracts"`
}

type GameState struct {
	Phase              string                  `json:"phase"` // "contract_selection", "playing", "deal_summary", "game_over"
	TotalDeals         int                     `json:"totalDeals"`
	CurrentDeal        int                     `json:"currentDeal"`
	TrickNumber        int                     `json:"trickNumber"`
	DealerIndex        int                     `json:"dealerIndex"`
	SelectorIndex      int                     `json:"selectorIndex"`
	ActiveContract     string                  `json:"activeContract"`
	TrumpSuit          string                  `json:"trumpSuit"`
	TrickSuit          string                  `json:"trickSuit"`
	TrumpBroken        bool                    `json:"trumpBroken"`
	HeartsBroken       bool                    `json:"heartsBroken"`
	CurrentPlayer      int                     `json:"currentPlayer"`
	TrickCards         []TrickCard             `json:"trickCards"`
	TricksTaken        [4]int                  `json:"tricksTaken"`
	Players            []PlayerState           `json:"players"`
	ContractCounts     map[int]map[string]int  `json:"contractCounts"`
	ContractQuotas     map[string]int          `json:"contractQuotas"`
	PlayerChoices      [4]PlayerChoice         `json:"playerChoices"`
	CurrentDealStats   DealStats               `json:"currentDealStats"`
	LastCompletedTrick *CompletedTrick         `json:"lastCompletedTrick"`
	LastAlert          *GameAlert              `json:"lastAlert"`
	TrickHistory       [][]TrickCard           `json:"trickHistory"`
	LeadPlayer         int                     `json:"leadPlayer"`
	Message            string                  `json:"message"`
}

// CreateDeck returns a fresh 52-card shuffled deck
func CreateDeck() []Card {
	suits := []string{Spades, Hearts, Diamonds, Clubs}
	deck := make([]Card, 0, 52)
	for _, s := range suits {
		for r := 2; r <= 14; r++ {
			deck = append(deck, Card{Suit: s, Rank: r, ID: suitRankToID(s, r)})
		}
	}
	rGen := rand.New(rand.NewSource(time.Now().UnixNano()))
	rGen.Shuffle(len(deck), func(i, j int) {
		deck[i], deck[j] = deck[j], deck[i]
	})
	return deck
}

func suitRankToID(suit string, rank int) string {
	return suit + strconv.Itoa(rank)
}

func newEmptyDealStats() DealStats {
	return DealStats{
		HeartsCardsTaken:        [4][]Card{{}, {}, {}, {}},
		KingsAndJacksCardsTaken: [4][]Card{{}, {}, {}, {}},
		QueensCardsTaken:        [4][]Card{{}, {}, {}, {}},
		LastTwoTricksTakers:     []int{},
	}
}

// NewGame initializes a new King game state
func NewGame(totalDeals int) GameState {
	quotaMax := 2
	penaltiesCount := 3
	trumpsCount := 2
	if totalDeals == 8 {
		quotaMax = 1
		penaltiesCount = 1
		trumpsCount = 1
	}

	deck := CreateDeck()
	players := make([]PlayerState, 4)
	names := []string{"Siz", "Bot Batı", "Bot Kuzey", "Bot Doğu"}

	for i := 0; i < 4; i++ {
		hand := make([]Card, 13)
		copy(hand, deck[i*13:(i+1)*13])
		sortHand(hand)
		players[i] = PlayerState{
			Index: i,
			Name:  names[i],
			Hand:  hand,
			Score: 0,
		}
	}

	contractCounts := make(map[int]map[string]int)
	var playerChoices [4]PlayerChoice
	for i := 0; i < 4; i++ {
		contractCounts[i] = map[string]int{
			ContractElAlmaz:    0,
			ContractKupaAlmaz:  0,
			ContractErkekAlmaz: 0,
			ContractKizAlmaz:   0,
			ContractRifki:      0,
			ContractSonIki:     0,
			ContractKozSpades:  0,
			ContractKozHearts:  0,
			ContractKozDiams:   0,
			ContractKozClubs:   0,
		}
		playerChoices[i] = PlayerChoice{
			PenaltiesRemaining: penaltiesCount,
			TrumpsRemaining:    trumpsCount,
			ChosenContracts:    []string{},
		}
	}

	contractQuotas := map[string]int{
		ContractElAlmaz:    quotaMax,
		ContractKupaAlmaz:  quotaMax,
		ContractErkekAlmaz: quotaMax,
		ContractKizAlmaz:   quotaMax,
		ContractRifki:      quotaMax,
		ContractSonIki:     quotaMax,
		"KOZ":              quotaMax * 2,
	}

	return GameState{
		Phase:            "contract_selection",
		TotalDeals:       totalDeals,
		CurrentDeal:      1,
		TrickNumber:      1,
		DealerIndex:      0,
		SelectorIndex:    0,
		ActiveContract:   "",
		TrumpSuit:        "",
		TrickSuit:        "",
		TrumpBroken:      false,
		HeartsBroken:     false,
		CurrentPlayer:    0,
		TrickCards:       []TrickCard{},
		Players:          players,
		ContractCounts:   contractCounts,
		ContractQuotas:   contractQuotas,
		PlayerChoices:    playerChoices,
		CurrentDealStats: newEmptyDealStats(),
		TrickHistory:     [][]TrickCard{},
		LeadPlayer:       0,
		Message:          "Kontrat seçimi bekleniyor.",
	}
}

func sortHand(hand []Card) {
	sort.Slice(hand, func(i, j int) bool {
		if hand[i].Suit == hand[j].Suit {
			return hand[i].Rank > hand[j].Rank
		}
		return hand[i].Suit < hand[j].Suit
	})
}

func sortCardsDesc(cards []Card) {
	sort.Slice(cards, func(i, j int) bool {
		return cards[i].Rank > cards[j].Rank
	})
}

// CheckRifkiRedeal checks whether any player holds exactly one Heart and it is Ace (14) or King (13).
func CheckRifkiRedeal(players []PlayerState) (bool, int, Card) {
	for i, p := range players {
		var hearts []Card
		for _, c := range p.Hand {
			if c.Suit == Hearts {
				hearts = append(hearts, c)
			}
		}
		if len(hearts) == 1 && (hearts[0].Rank == 14 || hearts[0].Rank == 13) {
			return true, i, hearts[0]
		}
	}
	return false, -1, Card{}
}

// RedealCurrentDeal reshuffles and redeals 13 cards to each player without changing CurrentDeal or SelectorIndex.
func RedealCurrentDeal(state *GameState) {
	deck := CreateDeck()
	for i := 0; i < 4; i++ {
		hand := make([]Card, 13)
		copy(hand, deck[i*13:(i+1)*13])
		sortHand(hand)
		state.Players[i].Hand = hand
	}
	state.CurrentPlayer = state.SelectorIndex
	state.LeadPlayer = state.SelectorIndex
	state.TrickNumber = 1
	state.TrickCards = []TrickCard{}
	state.TrickSuit = ""
	state.TrickHistory = [][]TrickCard{}
	state.TricksTaken = [4]int{}
	state.TrumpBroken = false
	state.HeartsBroken = false
	state.ActiveContract = ""
	state.TrumpSuit = ""
	state.Phase = "contract_selection"
	state.CurrentDealStats = newEmptyDealStats()
	state.LastCompletedTrick = nil
}

// ApplyContract validates Rıfkı redeal rule, applies contract quotas, and transitions to "playing".
func ApplyContract(state *GameState, contract string) bool {
	state.LastAlert = nil
	normalized := contract
	trump := ""
	switch contract {
	case ContractKozSpades, "KOZ_SPADE", "KOZ":
		normalized = ContractKozSpades
		trump = Spades
	case ContractKozHearts, "KOZ_HEART":
		normalized = ContractKozHearts
		trump = Hearts
	case ContractKozDiams, "KOZ_DIAMOND":
		normalized = ContractKozDiams
		trump = Diamonds
	case ContractKozClubs, "KOZ_CLUB":
		normalized = ContractKozClubs
		trump = Clubs
	}

	if normalized == ContractRifki {
		if invalid, pIdx, card := CheckRifkiRedeal(state.Players); invalid {
			cardName := "Kupa Papazı (♥K)"
			if card.Rank == 14 {
				cardName = "Kupa Ası (♥A)"
			}
			playerName := state.Players[pIdx].Name
			RedealCurrentDeal(state)
			msg := "Rıfkı iptal edildi! " + playerName + " oyuncusunda tek kupa olarak " + cardName + " geldi. Kağıtlar yeniden dağıtıldı, kontrat tekrar seçilecek."
			state.LastAlert = &GameAlert{
				Type:        "RIFKI_REDEAL",
				PlayerIndex: pIdx,
				PlayerName:  playerName,
				Card:        card,
				Message:     msg,
			}
			state.Message = msg
			return false
		}
	}

	state.ActiveContract = normalized
	state.TrumpSuit = trump
	state.Phase = "playing"
	state.CurrentPlayer = state.SelectorIndex
	state.LeadPlayer = state.SelectorIndex
	state.TrickNumber = 1
	state.TrickCards = []TrickCard{}
	state.TrickSuit = ""
	state.TrickHistory = [][]TrickCard{}
	state.TricksTaken = [4]int{}
	state.TrumpBroken = false
	state.HeartsBroken = false
	state.CurrentDealStats = newEmptyDealStats()
	state.LastCompletedTrick = nil

	if state.ContractQuotas != nil {
		if isTrumpContract(normalized) {
			if state.ContractQuotas["KOZ"] > 0 {
				state.ContractQuotas["KOZ"]--
			}
		} else if state.ContractQuotas[normalized] > 0 {
			state.ContractQuotas[normalized]--
		}
	}

	if state.ContractCounts != nil && state.ContractCounts[state.SelectorIndex] != nil {
		state.ContractCounts[state.SelectorIndex][normalized]++
	}

	sel := state.SelectorIndex
	if sel >= 0 && sel < 4 {
		if isTrumpContract(normalized) {
			if state.PlayerChoices[sel].TrumpsRemaining > 0 {
				state.PlayerChoices[sel].TrumpsRemaining--
			}
		} else {
			if state.PlayerChoices[sel].PenaltiesRemaining > 0 {
				state.PlayerChoices[sel].PenaltiesRemaining--
			}
		}
		state.PlayerChoices[sel].ChosenContracts = append(state.PlayerChoices[sel].ChosenContracts, normalized)
	}

	state.Message = "Oyun başladı! İlk löve oynanıyor."
	return true
}

// GetLegalMoves returns legal cards for a player given game state
func GetLegalMoves(state GameState, playerIndex int) []Card {
	player := state.Players[playerIndex]
	if len(player.Hand) == 0 {
		return []Card{}
	}

	// Leading a new trick
	if len(state.TrickCards) == 0 {
		if (state.ActiveContract == ContractKupaAlmaz || state.ActiveContract == ContractRifki) && !state.HeartsBroken {
			var nonHearts []Card
			for _, c := range player.Hand {
				if c.Suit != Hearts {
					nonHearts = append(nonHearts, c)
				}
			}
			if len(nonHearts) > 0 {
				return nonHearts
			}
		}
		if isTrumpContract(state.ActiveContract) && !state.TrumpBroken {
			var nonTrumps []Card
			for _, c := range player.Hand {
				if c.Suit != state.TrumpSuit {
					nonTrumps = append(nonTrumps, c)
				}
			}
			if len(nonTrumps) > 0 {
				return nonTrumps
			}
		}
		return player.Hand
	}

	leadSuit := state.TrickSuit
	if leadSuit == "" && len(state.TrickCards) > 0 {
		leadSuit = state.TrickCards[0].Card.Suit
	}

	var sameSuitCards []Card
	for _, c := range player.Hand {
		if c.Suit == leadSuit {
			sameSuitCards = append(sameSuitCards, c)
		}
	}

	// Following lead suit
	if len(sameSuitCards) > 0 {
		if isTrumpContract(state.ActiveContract) {
			trumpSuit := state.TrumpSuit
			trickWasTrumped := false
			if leadSuit != trumpSuit {
				for _, tc := range state.TrickCards {
					if tc.Card.Suit == trumpSuit {
						trickWasTrumped = true
						break
					}
				}
			}
			// Yerdeki kağıda koz çakıldıysa açılan rengi yükseltme zorunluluğu yoktur
			if !trickWasTrumped {
				highestRank := 0
				for _, tc := range state.TrickCards {
					if tc.Card.Suit == leadSuit && tc.Card.Rank > highestRank {
						highestRank = tc.Card.Rank
					}
				}
				var higherCards []Card
				for _, c := range sameSuitCards {
					if c.Rank > highestRank {
						higherCards = append(higherCards, c)
					}
				}
				if len(higherCards) > 0 {
					return higherCards
				}
			}
		}
		return sameSuitCards
	}

	// Void in lead suit
	if state.ActiveContract == ContractRifki {
		for _, c := range player.Hand {
			if c.Suit == Hearts && c.Rank == 13 {
				return []Card{c}
			}
		}
		return player.Hand
	}

	if state.ActiveContract == ContractKupaAlmaz {
		var hearts []Card
		for _, c := range player.Hand {
			if c.Suit == Hearts {
				hearts = append(hearts, c)
			}
		}
		if len(hearts) > 0 {
			return hearts
		}
		return player.Hand
	}

	if isTrumpContract(state.ActiveContract) {
		trumpSuit := state.TrumpSuit
		var trumps []Card
		for _, c := range player.Hand {
			if c.Suit == trumpSuit {
				trumps = append(trumps, c)
			}
		}
		if len(trumps) > 0 {
			highestTrumpRank := 0
			hasTrumpOnTable := false
			for _, tc := range state.TrickCards {
				if tc.Card.Suit == trumpSuit {
					hasTrumpOnTable = true
					if tc.Card.Rank > highestTrumpRank {
						highestTrumpRank = tc.Card.Rank
					}
				}
			}
			if hasTrumpOnTable {
				var higherTrumps []Card
				for _, t := range trumps {
					if t.Rank > highestTrumpRank {
						higherTrumps = append(higherTrumps, t)
					}
				}
				if len(higherTrumps) > 0 {
					return higherTrumps
				}
				// Yerdeki kozu geçemese bile elde koz varsa koz atmak zorunludur
				return trumps
			}
			return trumps
		}
	}

	return player.Hand
}

func isTrumpContract(contract string) bool {
	return strings.HasPrefix(contract, "KOZ_")
}

// PlayCard plays a card for the current player
func PlayCard(state *GameState, cardCard Card) bool {
	legalMoves := GetLegalMoves(*state, state.CurrentPlayer)
	isLegal := false
	var chosen Card
	for _, m := range legalMoves {
		if m.Suit == cardCard.Suit && m.Rank == cardCard.Rank {
			isLegal = true
			chosen = m
			break
		}
	}

	if !isLegal {
		return false
	}

	// Remove card from player hand
	player := &state.Players[state.CurrentPlayer]
	var newHand []Card
	cardRemoved := false
	for _, c := range player.Hand {
		if !cardRemoved && c.Suit == chosen.Suit && c.Rank == chosen.Rank {
			cardRemoved = true
			continue
		}
		newHand = append(newHand, c)
	}
	player.Hand = newHand

	if len(state.TrickCards) == 0 {
		state.LeadPlayer = state.CurrentPlayer
		state.TrickSuit = chosen.Suit
	}

	if isTrumpContract(state.ActiveContract) && chosen.Suit == state.TrumpSuit {
		state.TrumpBroken = true
	}
	if chosen.Suit == Hearts {
		state.HeartsBroken = true
	}

	state.TrickCards = append(state.TrickCards, TrickCard{
		PlayerIndex: state.CurrentPlayer,
		Card:        chosen,
	})

	if len(state.TrickCards) == 4 {
		winner := evaluateTrickWinner(*state)
		trickCopy := make([]TrickCard, len(state.TrickCards))
		copy(trickCopy, state.TrickCards)
		state.TrickHistory = append(state.TrickHistory, trickCopy)
		state.TricksTaken[winner]++

		for _, tc := range trickCopy {
			c := tc.Card
			if c.Suit == Hearts {
				state.CurrentDealStats.HeartsTaken[winner]++
				state.CurrentDealStats.HeartsCardsTaken[winner] = append(state.CurrentDealStats.HeartsCardsTaken[winner], c)
				if c.Rank == 13 {
					wCopy := winner
					state.CurrentDealStats.RifkiTakenBy = &wCopy
				}
			}
			if c.Rank == 13 || c.Rank == 11 {
				state.CurrentDealStats.KingsAndJacksTaken[winner]++
				state.CurrentDealStats.KingsAndJacksCardsTaken[winner] = append(state.CurrentDealStats.KingsAndJacksCardsTaken[winner], c)
			}
			if c.Rank == 12 {
				state.CurrentDealStats.QueensTaken[winner]++
				state.CurrentDealStats.QueensCardsTaken[winner] = append(state.CurrentDealStats.QueensCardsTaken[winner], c)
			}
		}

		sortCardsDesc(state.CurrentDealStats.HeartsCardsTaken[winner])
		sortCardsDesc(state.CurrentDealStats.KingsAndJacksCardsTaken[winner])
		sortCardsDesc(state.CurrentDealStats.QueensCardsTaken[winner])

		if state.TrickNumber == 12 || state.TrickNumber == 13 {
			state.CurrentDealStats.LastTwoTricksTakers = append(state.CurrentDealStats.LastTwoTricksTakers, winner)
		}

		state.LastCompletedTrick = &CompletedTrick{
			TrickNumber: state.TrickNumber,
			Cards:       trickCopy,
			WinnerIndex: winner,
		}

		earlyEnd := checkEarlyTermination(state, winner)
		state.CurrentPlayer = winner
		state.LeadPlayer = winner
		state.TrickCards = []TrickCard{}
		state.TrickSuit = ""
		state.TrickNumber++

		if earlyEnd || state.TrickNumber > 13 || len(state.Players[0].Hand) == 0 {
			finalizeDeal(state)
		}
	} else {
		state.CurrentPlayer = (state.CurrentPlayer + 1) % 4
	}

	return true
}

func evaluateTrickWinner(state GameState) int {
	leadSuit := state.TrickSuit
	if leadSuit == "" && len(state.TrickCards) > 0 {
		leadSuit = state.TrickCards[0].Card.Suit
	}
	trumpSuit := state.TrumpSuit
	isTrump := isTrumpContract(state.ActiveContract)

	winnerIndex := state.TrickCards[0].PlayerIndex
	winningCard := state.TrickCards[0].Card

	for _, tc := range state.TrickCards[1:] {
		c := tc.Card
		if isTrump {
			if c.Suit == trumpSuit {
				if winningCard.Suit != trumpSuit || c.Rank > winningCard.Rank {
					winningCard = c
					winnerIndex = tc.PlayerIndex
					continue
				}
			} else if winningCard.Suit != trumpSuit && c.Suit == leadSuit {
				if c.Rank > winningCard.Rank {
					winningCard = c
					winnerIndex = tc.PlayerIndex
				}
			}
		} else {
			if c.Suit == leadSuit && winningCard.Suit == leadSuit {
				if c.Rank > winningCard.Rank {
					winningCard = c
					winnerIndex = tc.PlayerIndex
				}
			}
		}
	}
	return winnerIndex
}

func checkEarlyTermination(state *GameState, winnerIndex int) bool {
	if state.ActiveContract == ContractRifki {
		for _, tc := range state.TrickCards {
			if tc.Card.Suit == Hearts && tc.Card.Rank == 13 {
				state.Message = "Kupa Papazı (Rıfkı) alındı! El erken bitti."
				return true
			}
		}
	}
	if state.ActiveContract == ContractKizAlmaz {
		queenCount := 0
		for _, q := range state.CurrentDealStats.QueensTaken {
			queenCount += q
		}
		if queenCount >= 4 {
			state.Message = "4 Kız da toplandı! El erken bitti."
			return true
		}
	}
	if state.ActiveContract == ContractErkekAlmaz {
		kingJackCount := 0
		for _, kj := range state.CurrentDealStats.KingsAndJacksTaken {
			kingJackCount += kj
		}
		if kingJackCount >= 8 {
			state.Message = "8 Papaz ve Vale toplandı! El erken bitti."
			return true
		}
	}
	if state.ActiveContract == ContractKupaAlmaz {
		heartCount := 0
		for _, h := range state.CurrentDealStats.HeartsTaken {
			heartCount += h
		}
		if heartCount >= 13 {
			state.Message = "Tüm Kupalar toplandı! El erken bitti."
			return true
		}
	}
	return false
}

func finalizeDeal(state *GameState) {
	switch state.ActiveContract {
	case ContractElAlmaz:
		for i := 0; i < 4; i++ {
			state.Players[i].Score += state.TricksTaken[i] * -50
		}
	case ContractKupaAlmaz:
		for i := 0; i < 4; i++ {
			state.Players[i].Score += state.CurrentDealStats.HeartsTaken[i] * -30
		}
	case ContractErkekAlmaz:
		for i := 0; i < 4; i++ {
			state.Players[i].Score += state.CurrentDealStats.KingsAndJacksTaken[i] * -60
		}
	case ContractKizAlmaz:
		for i := 0; i < 4; i++ {
			state.Players[i].Score += state.CurrentDealStats.QueensTaken[i] * -100
		}
	case ContractRifki:
		if state.CurrentDealStats.RifkiTakenBy != nil {
			idx := *state.CurrentDealStats.RifkiTakenBy
			if idx >= 0 && idx < 4 {
				state.Players[idx].Score += -320
			}
		}
	case ContractSonIki:
		for _, idx := range state.CurrentDealStats.LastTwoTricksTakers {
			if idx >= 0 && idx < 4 {
				state.Players[idx].Score += -180
			}
		}
	default:
		if isTrumpContract(state.ActiveContract) {
			for i := 0; i < 4; i++ {
				state.Players[i].Score += state.TricksTaken[i] * 50
			}
		}
	}

	if state.CurrentDeal >= state.TotalDeals {
		state.Phase = "game_over"
	} else {
		state.Phase = "deal_summary"
	}
}

// ChooseBotCard picks a legal card for a bot player
func ChooseBotCard(state GameState, botIndex int) Card {
	legal := GetLegalMoves(state, botIndex)
	if len(legal) == 0 {
		return Card{}
	}
	rGen := rand.New(rand.NewSource(time.Now().UnixNano() + int64(botIndex)))
	return legal[rGen.Intn(len(legal))]
}

// ChooseBotContract picks a contract for a bot when it's their turn to select
func ChooseBotContract(state GameState, botIndex int) string {
	counts := state.ContractCounts[botIndex]
	contracts := []string{
		ContractElAlmaz, ContractKupaAlmaz, ContractErkekAlmaz,
		ContractKizAlmaz, ContractRifki, ContractSonIki,
		ContractKozSpades, ContractKozHearts, ContractKozDiams, ContractKozClubs,
	}
	for _, c := range contracts {
		if counts[c] < 2 {
			return c
		}
	}
	return ContractKozSpades
}
