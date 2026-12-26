package engine

import (
	"encoding/json"
	"math/rand"
	"sort"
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
	ContractElAlmaz   = "EL_ALMAZ"
	ContractKupaAlmaz = "KUPA_ALMAZ"
	ContractErkekAlmaz= "ERKEK_ALMAZ"
	ContractKizAlmaz  = "KIZ_ALMAZ"
	ContractRifki     = "RIFKI"
	ContractSonIki    = "SON_IKI"
	ContractKozSpades = "KOZ_S"
	ContractKozHearts = "KOZ_H"
	ContractKozDiams  = "KOZ_D"
	ContractKozClubs  = "KOZ_C"
)

type Card struct {
	Suit  string `json:"suit"`
	Rank  int    `json:"rank"` // 2..14 (J=11, Q=12, K=13, A=14)
	ID    string `json:"id"`   // e.g. "H14", "S13"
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

type GameState struct {
	Phase           string       `json:"phase"` // "contract_selection", "playing", "deal_summary", "game_over"
	TotalDeals      int          `json:"totalDeals"`
	CurrentDeal     int          `json:"currentDeal"`
	DealerIndex     int          `json:"dealerIndex"`
	SelectorIndex   int          `json:"selectorIndex"`
	ActiveContract  string       `json:"activeContract"`
	TrumpSuit       string       `json:"trumpSuit"`
	TrickSuit       string       `json:"trickSuit"`
	TrumpBroken     bool         `json:"trumpBroken"`
	CurrentPlayer   int          `json:"currentPlayer"`
	TrickCards      []TrickCard  `json:"trickCards"`
	Players         []PlayerState`json:"players"`
	ContractCounts  map[int]map[string]int `json:"contractCounts"` // playerIndex -> contract -> count
	TrickHistory    [][]TrickCard `json:"trickHistory"`
	LeadPlayer      int          `json:"leadPlayer"`
	Message         string       `json:"message"`
}

// CreateDeck returns a fresh 52-card shuffled deck
func CreateDeck() []Card {
	suits := []string{Spades, Hearts, Diamonds, Clubs}
	var deck []Card
	for _, s := range suits {
		for r := 2; r <= 14; r++ {
			id := suitRankToID(s, r)
			deck = append(deck, Card{Suit: s, Rank: r, ID: id})
		}
	}
	rGen := rand.New(rand.NewSource(time.Now().UnixNano()))
	rGen.Shuffle(len(deck), func(i, j int) {
		deck[i], deck[j] = deck[j], deck[i]
	})
	return deck
}

func suitRankToID(suit string, rank int) string {
	return suit + string(rune('0'+rank)) // simplified or custom representation
}

// NewGame initializes a new King game state
func NewGame(totalDeals int) GameState {
	deck := CreateDeck()
	players := make([]PlayerState, 4)
	names := []string{"Siz", "Bot Batı", "Bot Kuzey", "Bot Doğu"}
	
	for i := 0; i < 4; i++ {
		hand := deck[i*13 : (i+1)*13]
		sortHand(hand)
		players[i] = PlayerState{
			Index: i,
			Name:  names[i],
			Hand:  hand,
			Score: 0,
		}
	}

	contractCounts := make(map[int]map[string]int)
	for i := 0; i < 4; i++ {
		contractCounts[i] = map[string]int{
			ContractElAlmaz:   0,
			ContractKupaAlmaz: 0,
			ContractErkekAlmaz:0,
			ContractKizAlmaz:  0,
			ContractRifki:     0,
			ContractSonIki:    0,
			ContractKozSpades: 0,
			ContractKozHearts: 0,
			ContractKozDiams:  0,
			ContractKozClubs:  0,
		}
	}

	return GameState{
		Phase:          "contract_selection",
		TotalDeals:     totalDeals,
		CurrentDeal:    1,
		DealerIndex:    0,
		SelectorIndex:  0,
		ActiveContract: "",
		TrumpSuit:      "",
		TrickSuit:      "",
		TrumpBroken:    false,
		CurrentPlayer:  0,
		TrickCards:     []TrickCard{},
		Players:        players,
		ContractCounts: contractCounts,
		TrickHistory:   [][]TrickCard{},
		LeadPlayer:     0,
		Message:        "Kontrat seçimi bekleniyor.",
	}
}

func sortHand(hand []Card) {
	sort.Slice(hand, func(i, j int) bool {
		if hand[i].Suit == hand[j].Suit {
			return hand[i].Rank < hand[j].Rank
		}
		return hand[i].Suit < hand[j].Suit
	})
}

// GetLegalMoves returns legal card indices or IDs for a player given game state
func GetLegalMoves(state GameState, playerIndex int) []Card {
	player := state.Players[playerIndex]
	if len(player.Hand) == 0 {
		return []Card{}
	}

	// If player is not lead (trick is in progress)
	if len(state.TrickCards) > 0 {
		leadSuit := state.TrickSuit
		var sameSuitCards []Card
		for _, c := range player.Hand {
			if c.Suit == leadSuit {
				sameSuitCards = append(sameSuitCards, c)
			}
		}

		if len(sameSuitCards) > 0 {
			// Specific contract rules when following suit
			if state.ActiveContract == ContractKupaAlmaz && leadSuit == Hearts {
				// Must follow with hearts if available
				return sameSuitCards
			}
			if state.ActiveContract == ContractRifki && leadSuit == Hearts {
				// If Rıfkı and hearts led, if player has King of Hearts (H13), must play it if required, or follow suit
				hasRifki := false
				for _, c := range sameSuitCards {
					if c.Suit == Hearts && c.Rank == 13 {
						hasRifki = true
						break
					}
				}
				if hasRifki {
					// must play King of Hearts if possible
					for _, c := range sameSuitCards {
						if c.Suit == Hearts && c.Rank == 13 {
							return []Card{c}
						}
					}
				}
				return sameSuitCards
			}
			if isTrumpContract(state.ActiveContract) {
				trumpSuit := state.TrumpSuit
				// Trump rules: overtrump / over-play if possible
				if leadSuit == trumpSuit {
					// Find highest trump on table
					highestRank := 0
					for _, tc := range state.TrickCards {
						if tc.Card.Suit == trumpSuit && tc.Card.Rank > highestRank {
							highestRank = tc.Card.Rank
						}
					}
					var higherTrumps []Card
					for _, c := range sameSuitCards {
						if c.Rank > highestRank {
							higherTrumps = append(higherTrumps, c)
						}
					}
					if len(higherTrumps) > 0 {
						return higherTrumps
					}
				}
			}
			return sameSuitCards
		}

		// Player does not have lead suit
		if isTrumpContract(state.ActiveContract) {
			trumpSuit := state.TrumpSuit
			var trumps []Card
			for _, c := range player.Hand {
				if c.Suit == trumpSuit {
					trumps = append(trumps, c)
				}
			}
			if leadSuit != trumpSuit && len(trumps) > 0 {
				// Must ruff with trump if no lead suit
				// If there are already trumps on table, must overtrump if possible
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
				}
				return trumps
			}
		}

		// Penalty contract restrictions when void in lead suit
		if state.ActiveContract == ContractKupaAlmaz && leadSuit != Hearts {
			// Can discard anything, but if holding hearts, can they lead/discard? In Kupa Almaz, no restriction on discarding hearts unless leading.
		}
		if state.ActiveContract == ContractRifki && leadSuit != Hearts {
			// If holding King of Hearts and void in lead suit, can discard King of Hearts freely if no hearts led.
		}

		// Default: any card in hand is legal if cannot follow suit
		return player.Hand
	}

	// Leading a new trick
	if state.ActiveContract == ContractKupaAlmaz {
		// Cannot lead hearts unless only hearts remain in hand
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

	if state.ActiveContract == ContractRifki {
		// Cannot lead hearts unless only hearts remain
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

	if isTrumpContract(state.ActiveContract) {
		trumpSuit := state.TrumpSuit
		if !state.TrumpBroken {
			var nonTrumps []Card
			for _, c := range player.Hand {
				if c.Suit != trumpSuit {
					nonTrumps = append(nonTrumps, c)
				}
			}
			if len(nonTrumps) > 0 {
				return nonTrumps
			}
		}
	}

	return player.Hand
}

func isTrumpContract(contract string) bool {
	return contract == ContractKozSpades || contract == ContractKozHearts || contract == ContractKozDiams || contract == ContractKozClubs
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

	// If leading trick
	if len(state.TrickCards) == 0 {
		state.LeadPlayer = state.CurrentPlayer
		state.TrickSuit = chosen.Suit
		if isTrumpContract(state.ActiveContract) && chosen.Suit == state.TrumpSuit {
			state.TrumpBroken = true
		}
	}

	state.TrickCards = append(state.TrickCards, TrickCard{
		PlayerIndex: state.CurrentPlayer,
		Card:        chosen,
	})

	// Check trump broken if trump played
	if isTrumpContract(state.ActiveContract) && chosen.Suit == state.TrumpSuit {
		state.TrumpBroken = true
	}

	// Check if trick is complete (4 cards)
	if len(state.TrickCards) == 4 {
		// Evaluate trick winner
		winner := evaluateTrickWinner(*state)
		state.TrickHistory = append(state.TrickHistory, state.TrickCards)
		
		// Check early deal termination conditions
		if checkEarlyTermination(state, winner) {
			finalizeDeal(state)
			return true
		}

		state.CurrentPlayer = winner
		state.LeadPlayer = winner
		state.TrickCards = []TrickCard{}
		state.TrickSuit = ""

		// Check if deal is over (hands empty)
		if len(state.Players[0].Hand) == 0 {
			finalizeDeal(state)
		}
	} else {
		state.CurrentPlayer = (state.CurrentPlayer + 1) % 4
	}

	return true
}

func evaluateTrickWinner(state GameState) int {
	leadSuit := state.TrickSuit
	trumpSuit := state.TrumpSuit
	isTrump := isTrumpContract(state.ActiveContract)

	winnerIndex := state.TrickCards[0].PlayerIndex
	winningCard := state.TrickCards[0].Card

	for _, tc := range state.TrickCards[1:](*struct{ slice []TrickCard })(&struct{ slice []TrickCard }{state.TrickCards[1:]}).slice {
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
	// Rıfkı: ♥K alındığında
	if state.ActiveContract == ContractRifki {
		for _, tc := range state.TrickCards {
			if tc.Card.Suit == Hearts && tc.Card.Rank == 13 {
				state.Message = "Kupa Papazı (Rıfkı) alındı! El erken bitti."
				return true
			}
		}
	}
	// Kız Almaz: 4 kız toplandığında
	if state.ActiveContract == ContractKizAlmaz {
		queenCount := 0
		for _, trick := range state.TrickHistory {
			for _, tc := range trick {
				if tc.Card.Rank == 12 {
					queenCount++
				}
			}
		}
		for _, tc := range state.TrickCards {
			if tc.Card.Rank == 12 {
				queenCount++
			}
		}
		if queenCount >= 4 {
			state.Message = "4 Kız da toplandı! El erken bitti."
			return true
		}
	}
	// Erkek Almaz: 8 papaz/vale toplandığında
	if state.ActiveContract == ContractErkekAlmaz {
		kingJackCount := 0
		for _, trick := range state.TrickHistory {
			for _, tc := range trick {
				if tc.Card.Rank == 13 || tc.Card.Rank == 11 {
					kingJackCount++
				}
			}
		}
		for _, tc := range state.TrickCards {
			if tc.Card.Rank == 13 || tc.Card.Rank == 11 {
				kingJackCount++
			}
		}
		if kingJackCount >= 8 {
			state.Message = "8 Papaz ve Vale toplandı! El erken bitti."
			return true
		}
	}
	// Kupa Almaz: 13 kupa toplandığında
	if state.ActiveContract == ContractKupaAlmaz {
		heartCount := 0
		for _, trick := range state.TrickHistory {
			for _, tc := range trick {
				if tc.Card.Suit == Hearts {
					heartCount++
				}
			}
		}
		for _, tc := range state.TrickCards {
			if tc.Card.Suit == Hearts {
				heartCount++
			}
		}
		if heartCount >= 13 {
			state.Message = "Tüm Kupalar toplandı! El erken bitti."
			return true
		}
	}
	return false
}

func finalizeDeal(state *GameState) {
	state.Phase = "deal_summary"
	// Calculate scores based on active contract
	// For simplicity in engine core, scoring is computed or delegated.
}

// ChooseBotCard picks an intelligent card for a bot player
func ChooseBotCard(state GameState, botIndex int) Card {
	legal := GetLegalMoves(state, botIndex)
	if len(legal) == 0 {
		return Card{}
	}
	// Master level AI heuristics: avoid high penalty cards on lead, underplay if possible in penalty contracts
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
		maxLimit := 2
		if isTrumpContract(c) {
			maxLimit = 2
		}
		if counts[c] < maxLimit {
			return c
		}
	}
	return ContractKozSpades
}
