package engine

import (
	"fmt"
	"math/rand"
	"sort"
	"strconv"
	"sync/atomic"
	"time"
)

// Suit constants
const (
	Spades   = "S" // Maça
	Hearts   = "H" // Kupa
	Diamonds = "D" // Karo
	Clubs    = "C" // Sinek
)

// Contract constants
const (
	ContractElAlmaz    = "EL_ALMAZ"
	ContractKupaAlmaz  = "KUPA_ALMAZ"
	ContractErkekAlmaz = "ERKEK_ALMAZ"
	ContractKizAlmaz   = "KIZ_ALMAZ"
	ContractRifki      = "RIFKI"
	ContractSonIki     = "SON_IKI"
	ContractKoz        = "KOZ"
	ContractKozSpade   = "KOZ_SPADE"
	ContractKozHeart   = "KOZ_HEART"
	ContractKozDiamond = "KOZ_DIAMOND"
	ContractKozClub    = "KOZ_CLUB"
)

var (
	idCounter uint64
	rng       = rand.New(rand.NewSource(time.Now().UnixNano()))
)

func nextID(prefix string) string {
	n := atomic.AddUint64(&idCounter, 1)
	return fmt.Sprintf("%s-%d-%d", prefix, time.Now().UnixMilli(), n)
}

func strPtr(s string) *string { return &s }

// ContractNames returns Turkish names for contract codes.
var ContractNames = map[string]string{
	ContractElAlmaz:    "El Almaz",
	ContractKupaAlmaz:  "Kupa Almaz",
	ContractErkekAlmaz: "Erkek Almaz",
	ContractKizAlmaz:   "Kız Almaz",
	ContractRifki:      "Rıfkı",
	ContractSonIki:     "Son İki",
	ContractKoz:        "Koz",
	ContractKozSpade:   "Maça Koz",
	ContractKozHeart:   "Kupa Koz",
	ContractKozDiamond: "Karo Koz",
	ContractKozClub:    "Sinek Koz",
}

type Card struct {
	Suit string `json:"suit"`
	Rank int    `json:"rank"` // 2..14 (J=11, Q=12, K=13, A=14)
}

type TrickEntry struct {
	PlayerIndex int  `json:"playerIndex"`
	Card        Card `json:"card"`
}

type CompletedTrick struct {
	ID          string       `json:"id"`
	TrickNumber int          `json:"trickNumber"`
	Cards       []TrickEntry `json:"cards"`
	WinnerIndex int          `json:"winnerIndex"`
}

type GameAlert struct {
	ID          string `json:"id"`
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

type DealHistoryEntry struct {
	DealNumber       int    `json:"dealNumber"`
	Selector         int    `json:"selector"`
	Contract         string `json:"contract"`
	Scores           [4]int `json:"scores"`
	CumulativeScores [4]int `json:"cumulativeScores"`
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

type GameState struct {
	TotalDeals         int                `json:"totalDeals"`
	DealNumber         int                `json:"dealNumber"`
	Players            [4]string          `json:"players"`
	Scores             [4]int             `json:"scores"`
	History            []DealHistoryEntry `json:"history"`
	Phase              string             `json:"phase"` // CONTRACT_SELECTION, PLAYING, DEAL_END, GAME_END
	SelectorIndex      int                `json:"selectorIndex"`
	FirstDealStarter   int                `json:"firstDealStarter"`
	CurrentPlayer      int                `json:"currentPlayer"`
	TrickNumber        int                `json:"trickNumber"`
	Table              []TrickEntry       `json:"table"`
	LastCompletedTrick *CompletedTrick    `json:"lastCompletedTrick"`
	TrumpBroken        bool               `json:"trumpBroken"`
	HeartsBroken       bool               `json:"heartsBroken"`
	LastAlert          *GameAlert         `json:"lastAlert"`
	CurrentContract    *string            `json:"currentContract"`
	TrumpSuit          *string            `json:"trumpSuit"`
	Hands              [4][]Card          `json:"hands"`
	TricksTaken        [4]int             `json:"tricksTaken"`
	ContractQuotas     map[string]int     `json:"contractQuotas"`
	PlayerChoices      [4]PlayerChoice    `json:"playerChoices"`
	CurrentDealStats   DealStats          `json:"currentDealStats"`
}

func suitOrder(suit string) int {
	switch suit {
	case Spades:
		return 0
	case Hearts:
		return 1
	case Clubs:
		return 2
	case Diamonds:
		return 3
	default:
		return 4
	}
}

func suitName(suit string) string {
	switch suit {
	case Spades:
		return "Maça"
	case Hearts:
		return "Kupa"
	case Diamonds:
		return "Karo"
	case Clubs:
		return "Sinek"
	default:
		return suit
	}
}

// CreateDeck builds a standard 52-card deck.
func CreateDeck() []Card {
	suits := []string{Spades, Hearts, Diamonds, Clubs}
	deck := make([]Card, 0, 52)
	for _, s := range suits {
		for r := 2; r <= 14; r++ {
			deck = append(deck, Card{Suit: s, Rank: r})
		}
	}
	return deck
}

// ShuffleDeck returns a shuffled copy of deck.
func ShuffleDeck(deck []Card) []Card {
	d := make([]Card, len(deck))
	copy(d, deck)
	r := rand.New(rand.NewSource(time.Now().UnixNano() + int64(atomic.AddUint64(&idCounter, 1))))
	r.Shuffle(len(d), func(i, j int) {
		d[i], d[j] = d[j], d[i]
	})
	return d
}

func sortHand(hand []Card) {
	sort.Slice(hand, func(i, j int) bool {
		if suitOrder(hand[i].Suit) != suitOrder(hand[j].Suit) {
			return suitOrder(hand[i].Suit) < suitOrder(hand[j].Suit)
		}
		return hand[i].Rank > hand[j].Rank
	})
}

func sortCardsDesc(cards []Card) {
	sort.Slice(cards, func(i, j int) bool {
		return cards[i].Rank > cards[j].Rank
	})
}

func newEmptyDealStats() DealStats {
	return DealStats{
		HeartsCardsTaken:        [4][]Card{{}, {}, {}, {}},
		KingsAndJacksCardsTaken: [4][]Card{{}, {}, {}, {}},
		QueensCardsTaken:        [4][]Card{{}, {}, {}, {}},
		LastTwoTricksTakers:     []int{},
	}
}

func dealSortedHands(state *GameState) {
	deck := ShuffleDeck(CreateDeck())
	for i := 0; i < 4; i++ {
		h := make([]Card, 13)
		copy(h, deck[i*13:(i+1)*13])
		sortHand(h)
		state.Hands[i] = h
	}
}

// NewGame initializes a new game state (20 deals standard or 8 deals quick).
func NewGame(totalDeals int) *GameState {
	if totalDeals != 8 {
		totalDeals = 20
	}
	quotaMax := 2
	penaltiesCount := 3
	trumpsCount := 2
	if totalDeals == 8 {
		quotaMax = 1
		penaltiesCount = 1
		trumpsCount = 1
	}

	var choices [4]PlayerChoice
	for i := 0; i < 4; i++ {
		choices[i] = PlayerChoice{
			PenaltiesRemaining: penaltiesCount,
			TrumpsRemaining:    trumpsCount,
			ChosenContracts:    []string{},
		}
	}

	return &GameState{
		TotalDeals:       totalDeals,
		DealNumber:       0,
		Players:          [4]string{"Siz", "Bot Batı", "Bot Kuzey", "Bot Doğu"},
		History:          []DealHistoryEntry{},
		Phase:            "CONTRACT_SELECTION",
		SelectorIndex:    0,
		FirstDealStarter: 0,
		CurrentPlayer:    0,
		TrickNumber:      1,
		Table:            []TrickEntry{},
		Hands:            [4][]Card{{}, {}, {}, {}},
		ContractQuotas: map[string]int{
			ContractElAlmaz:    quotaMax,
			ContractKupaAlmaz:  quotaMax,
			ContractErkekAlmaz: quotaMax,
			ContractKizAlmaz:   quotaMax,
			ContractRifki:      quotaMax,
			ContractSonIki:     quotaMax,
			ContractKoz:        quotaMax * 2,
		},
		PlayerChoices:    choices,
		CurrentDealStats: newEmptyDealStats(),
	}
}

// StartNewDeal advances DealNumber, deals 13 sorted cards per player, and resets deal state.
func StartNewDeal(state *GameState) *GameState {
	state.DealNumber++
	if state.DealNumber > state.TotalDeals {
		state.Phase = "GAME_END"
		return state
	}

	dealSortedHands(state)

	if state.DealNumber == 1 {
		state.FirstDealStarter = 0
		for i := 0; i < 4; i++ {
			for _, c := range state.Hands[i] {
				if c.Suit == Diamonds && c.Rank == 2 {
					state.FirstDealStarter = i
					break
				}
			}
		}
	}

	state.SelectorIndex = (state.FirstDealStarter + state.DealNumber - 1) % 4
	state.CurrentPlayer = state.SelectorIndex
	state.TrickNumber = 1
	state.Table = []TrickEntry{}
	state.LastCompletedTrick = nil
	state.TrumpBroken = false
	state.HeartsBroken = false
	state.LastAlert = nil
	state.CurrentContract = nil
	state.TrumpSuit = nil
	state.Phase = "CONTRACT_SELECTION"
	state.TricksTaken = [4]int{}
	state.CurrentDealStats = newEmptyDealStats()
	return state
}

// CheckRifkiRedeal detects whether any player has a single Heart and it is Ace (14) or King (13).
func CheckRifkiRedeal(hands [4][]Card) (bool, int, Card) {
	for i := 0; i < 4; i++ {
		var hearts []Card
		for _, c := range hands[i] {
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

// RedealCurrentDeal reshuffles cards without incrementing DealNumber or changing SelectorIndex.
func RedealCurrentDeal(state *GameState) *GameState {
	dealSortedHands(state)
	state.CurrentPlayer = state.SelectorIndex
	state.TrickNumber = 1
	state.Table = []TrickEntry{}
	state.LastCompletedTrick = nil
	state.TrumpBroken = false
	state.HeartsBroken = false
	state.CurrentContract = nil
	state.TrumpSuit = nil
	state.Phase = "CONTRACT_SELECTION"
	state.TricksTaken = [4]int{}
	state.CurrentDealStats = newEmptyDealStats()
	return state
}

// GetAvailableContracts returns selectable contract codes for playerIndex.
func GetAvailableContracts(state *GameState, playerIndex int) []string {
	pc := state.PlayerChoices[playerIndex]
	avail := []string{}
	penaltyKeys := []string{
		ContractElAlmaz, ContractKupaAlmaz, ContractErkekAlmaz,
		ContractKizAlmaz, ContractRifki, ContractSonIki,
	}

	if pc.PenaltiesRemaining > 0 {
		for _, k := range penaltyKeys {
			if state.ContractQuotas[k] > 0 {
				avail = append(avail, k)
			}
		}
	}

	if pc.TrumpsRemaining > 0 && state.ContractQuotas[ContractKoz] > 0 {
		avail = append(avail, ContractKozSpade, ContractKozHeart, ContractKozDiamond, ContractKozClub)
	}

	if len(avail) == 0 {
		avail = append(avail, ContractKozSpade, ContractKozHeart, ContractKozDiamond, ContractKozClub)
	}
	return avail
}

func containsStr(list []string, target string) bool {
	for _, s := range list {
		if s == target {
			return true
		}
	}
	return false
}

// RecommendContract suggests the best contract for playerIndex based on hand strength.
func RecommendContract(state *GameState, playerIndex int) string {
	avail := GetAvailableContracts(state, playerIndex)
	if len(avail) == 0 {
		return ContractKozSpade
	}
	hand := state.Hands[playerIndex]
	highCardCount := 0
	lowCardCount := 0
	heartCount := 0
	hasRifkiKing := false
	for _, c := range hand {
		if c.Rank >= 12 {
			highCardCount++
		}
		if c.Rank <= 7 {
			lowCardCount++
		}
		if c.Suit == Hearts {
			heartCount++
			if c.Rank == 13 {
				hasRifkiKing = true
			}
		}
	}

	type kozCand struct {
		code string
		suit string
	}
	allKoz := []kozCand{
		{ContractKozSpade, Spades},
		{ContractKozHeart, Hearts},
		{ContractKozDiamond, Diamonds},
		{ContractKozClub, Clubs},
	}
	var kozAvail []kozCand
	for _, k := range allKoz {
		if containsStr(avail, k.code) {
			kozAvail = append(kozAvail, k)
		}
	}

	if highCardCount >= 4 && len(kozAvail) > 0 {
		best := kozAvail[0]
		bestScore := -1
		for _, cand := range kozAvail {
			score := 0
			for _, c := range hand {
				if c.Suit == cand.suit {
					score += 2
					if c.Rank >= 11 {
						score++
					}
				}
			}
			if score > bestScore {
				bestScore = score
				best = cand
			}
		}
		return best.code
	}

	if heartCount <= 2 && containsStr(avail, ContractKupaAlmaz) {
		return ContractKupaAlmaz
	}
	if !hasRifkiKing && heartCount <= 3 && containsStr(avail, ContractRifki) {
		return ContractRifki
	}
	if lowCardCount >= 6 && containsStr(avail, ContractElAlmaz) {
		return ContractElAlmaz
	}
	for _, pref := range []string{ContractKizAlmaz, ContractErkekAlmaz, ContractElAlmaz} {
		if containsStr(avail, pref) {
			return pref
		}
	}
	return avail[0]
}

// ChooseBotContract selects a contract for a bot seat.
func ChooseBotContract(state *GameState, botIndex int) string {
	return RecommendContract(state, botIndex)
}

// ApplyContract validates Rıfkı redeal rule, deducts quotas, and enters PLAYING phase.
// Returns true if the contract took effect, false if Rıfkı triggered a redeal.
func ApplyContract(state *GameState, contractCode string) bool {
	state.LastAlert = nil
	normalized := contractCode
	var trump *string

	switch contractCode {
	case ContractKozSpade, "KOZ_S", ContractKoz:
		normalized = ContractKoz
		trump = strPtr(Spades)
	case ContractKozHeart, "KOZ_H":
		normalized = ContractKoz
		trump = strPtr(Hearts)
	case ContractKozDiamond, "KOZ_D":
		normalized = ContractKoz
		trump = strPtr(Diamonds)
	case ContractKozClub, "KOZ_C":
		normalized = ContractKoz
		trump = strPtr(Clubs)
	}

	if normalized == ContractRifki {
		if invalid, pIdx, card := CheckRifkiRedeal(state.Hands); invalid {
			cardName := "Kupa Papazı (♥K)"
			if card.Rank == 14 {
				cardName = "Kupa Ası (♥A)"
			}
			playerName := state.Players[pIdx]
			if playerName == "" {
				playerName = "Oyuncu " + strconv.Itoa(pIdx+1)
			}
			RedealCurrentDeal(state)
			state.LastAlert = &GameAlert{
				ID:          nextID("alert"),
				Type:        "RIFKI_REDEAL",
				PlayerIndex: pIdx,
				PlayerName:  playerName,
				Card:        card,
				Message:     fmt.Sprintf("Rıfkı iptal edildi! %s oyuncusunda tek kupa olarak %s geldi. Kağıtlar yeniden dağıtıldı, kontrat tekrar seçilecek.", playerName, cardName),
			}
			return false
		}
	}

	state.CurrentContract = strPtr(normalized)
	state.TrumpSuit = trump

	if q, ok := state.ContractQuotas[normalized]; ok && q > 0 {
		state.ContractQuotas[normalized] = q - 1
	}

	sel := state.SelectorIndex
	if normalized == ContractKoz {
		if state.PlayerChoices[sel].TrumpsRemaining > 0 {
			state.PlayerChoices[sel].TrumpsRemaining--
		}
	} else {
		if state.PlayerChoices[sel].PenaltiesRemaining > 0 {
			state.PlayerChoices[sel].PenaltiesRemaining--
		}
	}
	state.PlayerChoices[sel].ChosenContracts = append(state.PlayerChoices[sel].ChosenContracts, contractCode)

	state.Phase = "PLAYING"
	state.CurrentPlayer = state.SelectorIndex
	state.TrickNumber = 1
	state.Table = []TrickEntry{}
	state.LastCompletedTrick = nil
	state.TrumpBroken = false
	state.HeartsBroken = false
	state.TricksTaken = [4]int{}
	state.CurrentDealStats = newEmptyDealStats()
	return true
}

func currentContractVal(state *GameState) string {
	if state.CurrentContract == nil {
		return ""
	}
	return *state.CurrentContract
}

func trumpSuitVal(state *GameState) string {
	if state.TrumpSuit == nil {
		return ""
	}
	return *state.TrumpSuit
}

// GetLegalMoves enforces full Turkish King rules.
func GetLegalMoves(state *GameState, playerIndex int) []Card {
	hand := state.Hands[playerIndex]
	if len(hand) == 0 {
		return []Card{}
	}

	contract := currentContractVal(state)
	trump := trumpSuitVal(state)
	table := state.Table

	// Leading a trick
	if len(table) == 0 {
		if (contract == ContractRifki || contract == ContractKupaAlmaz) && !state.HeartsBroken {
			var nonHearts []Card
			for _, c := range hand {
				if c.Suit != Hearts {
					nonHearts = append(nonHearts, c)
				}
			}
			if len(nonHearts) > 0 {
				return nonHearts
			}
		}
		if contract == ContractKoz && !state.TrumpBroken {
			var nonTrumps []Card
			for _, c := range hand {
				if c.Suit != trump {
					nonTrumps = append(nonTrumps, c)
				}
			}
			if len(nonTrumps) > 0 {
				return nonTrumps
			}
		}
		out := make([]Card, len(hand))
		copy(out, hand)
		return out
	}

	// Following lead suit
	leadSuit := table[0].Card.Suit
	var sameSuit []Card
	for _, c := range hand {
		if c.Suit == leadSuit {
			sameSuit = append(sameSuit, c)
		}
	}

	if len(sameSuit) > 0 {
		if contract == ContractKoz {
			trickWasTrumped := false
			if leadSuit != trump {
				for _, t := range table {
					if t.Card.Suit == trump {
						trickWasTrumped = true
						break
					}
				}
			}
			// If a trump was already played on a non-trump lead, no raise obligation on lead suit.
			if !trickWasTrumped {
				maxLeadRank := 0
				for _, t := range table {
					if t.Card.Suit == leadSuit && t.Card.Rank > maxLeadRank {
						maxLeadRank = t.Card.Rank
					}
				}
				var higher []Card
				for _, c := range sameSuit {
					if c.Rank > maxLeadRank {
						higher = append(higher, c)
					}
				}
				if len(higher) > 0 {
					return higher
				}
			}
		}
		return sameSuit
	}

	// Void in lead suit
	if contract == ContractRifki {
		for _, c := range hand {
			if c.Suit == Hearts && c.Rank == 13 {
				return []Card{c}
			}
		}
		out := make([]Card, len(hand))
		copy(out, hand)
		return out
	}

	if contract == ContractKupaAlmaz {
		var hearts []Card
		for _, c := range hand {
			if c.Suit == Hearts {
				hearts = append(hearts, c)
			}
		}
		if len(hearts) > 0 {
			return hearts
		}
		out := make([]Card, len(hand))
		copy(out, hand)
		return out
	}

	if contract == ContractKoz && trump != "" {
		var trumps []Card
		for _, c := range hand {
			if c.Suit == trump {
				trumps = append(trumps, c)
			}
		}
		if len(trumps) > 0 {
			hasTableTrump := false
			maxTableTrump := 0
			for _, t := range table {
				if t.Card.Suit == trump {
					hasTableTrump = true
					if t.Card.Rank > maxTableTrump {
						maxTableTrump = t.Card.Rank
					}
				}
			}
			if hasTableTrump {
				var higherTrumps []Card
				for _, tc := range trumps {
					if tc.Rank > maxTableTrump {
						higherTrumps = append(higherTrumps, tc)
					}
				}
				if len(higherTrumps) > 0 {
					return higherTrumps
				}
				// Even if unable to beat table trump, MUST still play a trump.
				return trumps
			}
			return trumps
		}
	}

	out := make([]Card, len(hand))
	copy(out, hand)
	return out
}

// ExplainIllegalMove returns a clear Turkish explanation if card cannot be played.
func ExplainIllegalMove(state *GameState, playerIndex int, card Card) string {
	legal := GetLegalMoves(state, playerIndex)
	for _, c := range legal {
		if c.Suit == card.Suit && c.Rank == card.Rank {
			return ""
		}
	}
	contract := currentContractVal(state)
	trump := trumpSuitVal(state)
	hand := state.Hands[playerIndex]

	if len(state.Table) == 0 {
		if contract == ContractKoz && !state.TrumpBroken && card.Suit == trump {
			return "Koz çıkmadan koz ile oyuna başlanamaz!"
		}
		if (contract == ContractKupaAlmaz || contract == ContractRifki) && !state.HeartsBroken && card.Suit == Hearts {
			return "Kupa çıkmadan kupa ile oyuna başlanamaz!"
		}
	} else {
		leadSuit := state.Table[0].Card.Suit
		hasLead := false
		for _, c := range hand {
			if c.Suit == leadSuit {
				hasLead = true
				break
			}
		}
		if hasLead {
			if card.Suit != leadSuit {
				return fmt.Sprintf("Lütfen açılan renk (%s) kartı oynayın.", suitName(leadSuit))
			}
			trickWasTrumped := false
			if leadSuit != trump {
				for _, t := range state.Table {
					if t.Card.Suit == trump {
						trickWasTrumped = true
						break
					}
				}
			}
			if contract == ContractKoz && !trickWasTrumped {
				return fmt.Sprintf("Koz oyununda yerdeki %s kartını yükseltmek zorundasınız.", suitName(leadSuit))
			}
		} else {
			if contract == ContractRifki {
				for _, c := range hand {
					if c.Suit == Hearts && c.Rank == 13 {
						return "Rıfkı oyununda açılan renk yoksa elinizdeki Kupa Papazı'nı (♥K) atmak zorundasınız."
					}
				}
			}
			if contract == ContractKupaAlmaz {
				for _, c := range hand {
					if c.Suit == Hearts {
						return "Kupa Almaz oyununda açılan renk yoksa kupa atmak zorundasınız."
					}
				}
			}
			if contract == ContractKoz {
				var trumps []Card
				for _, c := range hand {
					if c.Suit == trump {
						trumps = append(trumps, c)
					}
				}
				if len(trumps) > 0 {
					hasTableTrump := false
					maxTableTrump := 0
					for _, t := range state.Table {
						if t.Card.Suit == trump {
							hasTableTrump = true
							if t.Card.Rank > maxTableTrump {
								maxTableTrump = t.Card.Rank
							}
						}
					}
					if hasTableTrump {
						for _, tc := range trumps {
							if tc.Rank > maxTableTrump {
								return "Yerdeki kozu yükseltmek zorundasınız!"
							}
						}
						return "Yerdeki kozu geçemeseniz bile elinizde koz olduğu için koz atmak zorundasınız!"
					}
					return fmt.Sprintf("Açılan renk elinizde yok; koz (%s) çakmak zorundasınız.", suitName(trump))
				}
			}
		}
	}
	return "Bu kart kurallara göre şu anda oynanamaz."
}

// PlayCard validates and executes a move for playerIndex.
func PlayCard(state *GameState, playerIndex int, card Card) (bool, string) {
	legal := GetLegalMoves(state, playerIndex)
	valid := false
	for _, c := range legal {
		if c.Suit == card.Suit && c.Rank == card.Rank {
			valid = true
			break
		}
	}
	if !valid {
		return false, ExplainIllegalMove(state, playerIndex, card)
	}

	hand := state.Hands[playerIndex]
	idx := -1
	for i, c := range hand {
		if c.Suit == card.Suit && c.Rank == card.Rank {
			idx = i
			break
		}
	}
	if idx >= 0 {
		state.Hands[playerIndex] = append(hand[:idx], hand[idx+1:]...)
	}

	contract := currentContractVal(state)
	trump := trumpSuitVal(state)
	if contract == ContractKoz && card.Suit == trump {
		state.TrumpBroken = true
	}
	if card.Suit == Hearts {
		state.HeartsBroken = true
	}

	state.Table = append(state.Table, TrickEntry{PlayerIndex: playerIndex, Card: card})

	if len(state.Table) == 4 {
		winnerIdx := state.Table[0].PlayerIndex
		winningCard := state.Table[0].Card
		leadSuit := state.Table[0].Card.Suit

		for i := 1; i < 4; i++ {
			t := state.Table[i]
			c := t.Card
			if trump != "" && c.Suit == trump && winningCard.Suit != trump {
				winningCard = c
				winnerIdx = t.PlayerIndex
			} else if trump != "" && c.Suit == trump && winningCard.Suit == trump {
				if c.Rank > winningCard.Rank {
					winningCard = c
					winnerIdx = t.PlayerIndex
				}
			} else if trump == "" || winningCard.suitEqualsNot(trump) {
				if c.Suit == leadSuit && winningCard.Suit != leadSuit {
					winningCard = c
					winnerIdx = t.PlayerIndex
				} else if c.Suit == winningCard.Suit && c.Rank > winningCard.Rank {
					winningCard = c
					winnerIdx = t.PlayerIndex
				}
			}
		}

		state.TricksTaken[winnerIdx]++
		state.CurrentPlayer = winnerIdx

		for _, t := range state.Table {
			c := t.Card
			if c.Suit == Hearts {
				state.CurrentDealStats.HeartsTaken[winnerIdx]++
				state.CurrentDealStats.HeartsCardsTaken[winnerIdx] = append(state.CurrentDealStats.HeartsCardsTaken[winnerIdx], c)
				if c.Rank == 13 {
					w := winnerIdx
					state.CurrentDealStats.RifkiTakenBy = &w
				}
			}
			if c.Rank == 13 || c.Rank == 11 {
				state.CurrentDealStats.KingsAndJacksTaken[winnerIdx]++
				state.CurrentDealStats.KingsAndJacksCardsTaken[winnerIdx] = append(state.CurrentDealStats.KingsAndJacksCardsTaken[winnerIdx], c)
			}
			if c.Rank == 12 {
				state.CurrentDealStats.QueensTaken[winnerIdx]++
				state.CurrentDealStats.QueensCardsTaken[winnerIdx] = append(state.CurrentDealStats.QueensCardsTaken[winnerIdx], c)
			}
		}

		sortCardsDesc(state.CurrentDealStats.HeartsCardsTaken[winnerIdx])
		sortCardsDesc(state.CurrentDealStats.KingsAndJacksCardsTaken[winnerIdx])
		sortCardsDesc(state.CurrentDealStats.QueensCardsTaken[winnerIdx])

		if state.TrickNumber == 12 || state.TrickNumber == 13 {
			state.CurrentDealStats.LastTwoTricksTakers = append(state.CurrentDealStats.LastTwoTricksTakers, winnerIdx)
		}

		cardsCopy := make([]TrickEntry, 4)
		copy(cardsCopy, state.Table)
		state.LastCompletedTrick = &CompletedTrick{
			ID:          nextID("trick"),
			TrickNumber: state.TrickNumber,
			Cards:       cardsCopy,
			WinnerIndex: winnerIdx,
		}
		state.Table = []TrickEntry{}
		state.TrickNumber++

		totalQ := 0
		totalKJ := 0
		totalH := 0
		for i := 0; i < 4; i++ {
			totalQ += state.CurrentDealStats.QueensTaken[i]
			totalKJ += state.CurrentDealStats.KingsAndJacksTaken[i]
			totalH += state.CurrentDealStats.HeartsTaken[i]
		}

		if contract == ContractRifki && state.CurrentDealStats.RifkiTakenBy != nil {
			FinalizeDeal(state)
		} else if contract == ContractKizAlmaz && totalQ == 4 {
			FinalizeDeal(state)
		} else if contract == ContractErkekAlmaz && totalKJ == 8 {
			FinalizeDeal(state)
		} else if contract == ContractKupaAlmaz && totalH == 13 {
			FinalizeDeal(state)
		} else if state.TrickNumber > 13 {
			FinalizeDeal(state)
		}
	} else {
		state.CurrentPlayer = (state.CurrentPlayer + 1) % 4
	}

	return true, ""
}

func (c Card) suitEqualsNot(s string) bool {
	return c.Suit != s
}

// FinalizeDeal computes scores for the finished deal and advances phase.
func FinalizeDeal(state *GameState) {
	contract := currentContractVal(state)
	var dealScores [4]int

	switch contract {
	case ContractElAlmaz:
		for i := 0; i < 4; i++ {
			dealScores[i] = state.TricksTaken[i] * -50
		}
	case ContractKupaAlmaz:
		for i := 0; i < 4; i++ {
			dealScores[i] = state.CurrentDealStats.HeartsTaken[i] * -30
		}
	case ContractErkekAlmaz:
		for i := 0; i < 4; i++ {
			dealScores[i] = state.CurrentDealStats.KingsAndJacksTaken[i] * -60
		}
	case ContractKizAlmaz:
		for i := 0; i < 4; i++ {
			dealScores[i] = state.CurrentDealStats.QueensTaken[i] * -100
		}
	case ContractRifki:
		if state.CurrentDealStats.RifkiTakenBy != nil {
			idx := *state.CurrentDealStats.RifkiTakenBy
			if idx >= 0 && idx < 4 {
				dealScores[idx] = -320
			}
		}
	case ContractSonIki:
		for _, idx := range state.CurrentDealStats.LastTwoTricksTakers {
			if idx >= 0 && idx < 4 {
				dealScores[idx] += -180
			}
		}
	case ContractKoz:
		for i := 0; i < 4; i++ {
			dealScores[i] = state.TricksTaken[i] * 50
		}
	}

	for i := 0; i < 4; i++ {
		state.Scores[i] += dealScores[i]
	}

	state.History = append(state.History, DealHistoryEntry{
		DealNumber:       state.DealNumber,
		Selector:         state.SelectorIndex,
		Contract:         contract,
		Scores:           dealScores,
		CumulativeScores: state.Scores,
	})

	if state.DealNumber >= state.TotalDeals {
		state.Phase = "GAME_END"
	} else {
		state.Phase = "DEAL_END"
	}
}

// ChooseBotCard implements the master-level King AI heuristics.
func ChooseBotCard(state *GameState, botIndex int) *Card {
	legal := GetLegalMoves(state, botIndex)
	if len(legal) == 0 {
		return nil
	}

	contract := currentContractVal(state)
	trump := trumpSuitVal(state)
	table := state.Table

	if contract == ContractKoz {
		if len(table) == 0 {
			sorted := make([]Card, len(legal))
			copy(sorted, legal)
			sortCardsDesc(sorted)
			c := sorted[0]
			return &c
		}
		leadSuit := table[0].Card.Suit
		winningSuit := leadSuit
		maxRank := 0
		for _, t := range table {
			if t.Card.Suit == trump && winningSuit != trump {
				winningSuit = trump
				maxRank = t.Card.Rank
			} else if t.Card.Suit == winningSuit && t.Card.Rank > maxRank {
				maxRank = t.Card.Rank
			}
		}
		var beaters []Card
		for _, c := range legal {
			if winningSuit == trump {
				if c.Suit == trump && c.Rank > maxRank {
					beaters = append(beaters, c)
				}
			} else {
				if c.Suit == trump || (c.Suit == winningSuit && c.Rank > maxRank) {
					beaters = append(beaters, c)
				}
			}
		}
		if len(beaters) > 0 {
			sort.Slice(beaters, func(i, j int) bool { return beaters[i].Rank < beaters[j].Rank })
			c := beaters[0]
			return &c
		}
		sorted := make([]Card, len(legal))
		copy(sorted, legal)
		sort.Slice(sorted, func(i, j int) bool { return sorted[i].Rank < sorted[j].Rank })
		c := sorted[0]
		return &c
	}

	// Penalty contracts AI
	if len(table) == 0 {
		var safe []Card
		for _, c := range legal {
			if c.Rank <= 10 {
				safe = append(safe, c)
			}
		}
		if len(safe) > 0 {
			sort.Slice(safe, func(i, j int) bool { return safe[i].Rank < safe[j].Rank })
			c := safe[0]
			return &c
		}
		sorted := make([]Card, len(legal))
		copy(sorted, legal)
		sort.Slice(sorted, func(i, j int) bool { return sorted[i].Rank < sorted[j].Rank })
		c := sorted[0]
		return &c
	}

	leadSuit := table[0].Card.Suit
	var suitCards []Card
	for _, c := range legal {
		if c.Suit == leadSuit {
			suitCards = append(suitCards, c)
		}
	}
	if len(suitCards) > 0 {
		maxLead := 0
		for _, t := range table {
			if t.Card.Suit == leadSuit && t.Card.Rank > maxLead {
				maxLead = t.Card.Rank
			}
		}
		var underplay []Card
		for _, c := range suitCards {
			if c.Rank <= maxLead {
				underplay = append(underplay, c)
			}
		}
		if len(underplay) > 0 {
			sortCardsDesc(underplay)
			c := underplay[0]
			return &c
		}
		sort.Slice(suitCards, func(i, j int) bool { return suitCards[i].Rank < suitCards[j].Rank })
		if len(table) == 3 {
			c := suitCards[len(suitCards)-1]
			return &c
		}
		c := suitCards[0]
		return &c
	}

	// Void / defos: dump highest danger card first
	switch contract {
	case ContractRifki:
		for _, c := range legal {
			if c.Suit == Hearts && c.Rank == 13 {
				cc := c
				return &cc
			}
		}
	case ContractKizAlmaz:
		for _, c := range legal {
			if c.Rank == 12 {
				cc := c
				return &cc
			}
		}
	case ContractErkekAlmaz:
		for _, c := range legal {
			if c.Rank == 13 || c.Rank == 11 {
				cc := c
				return &cc
			}
		}
	case ContractKupaAlmaz:
		for _, c := range legal {
			if c.Suit == Hearts {
				cc := c
				return &cc
			}
		}
	}

	sorted := make([]Card, len(legal))
	copy(sorted, legal)
	sortCardsDesc(sorted)
	c := sorted[0]
	return &c
}

// unused helper anchor for future seed support
var _ = rng
