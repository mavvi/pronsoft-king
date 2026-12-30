package engine

import (
	"testing"
)

func TestCreateDeck(t *testing.T) {
	deck := CreateDeck()
	if len(deck) != 52 {
		t.Fatalf("Expected 52 cards, got %d", len(deck))
	}
}

func TestNewGame(t *testing.T) {
	game := NewGame(20)
	if len(game.Players) != 4 {
		t.Fatalf("Expected 4 players, got %d", len(game.Players))
	}
	for i, p := range game.Players {
		if len(p.Hand) != 13 {
			t.Errorf("Player %d expected 13 cards, got %d", i, len(p.Hand))
		}
	}
}

func TestGetLegalMoves(t *testing.T) {
	game := NewGame(20)
	game.ActiveContract = ContractElAlmaz
	game.CurrentPlayer = 0

	legal := GetLegalMoves(game, 0)
	if len(legal) == 0 {
		t.Errorf("Expected legal moves for player 0, got 0")
	}
}

func TestEarlyTerminationCheck(t *testing.T) {
	game := NewGame(20)
	game.ActiveContract = ContractRifki
	game.TrickCards = []TrickCard{
		{PlayerIndex: 0, Card: Card{Suit: Hearts, Rank: 13, ID: "H13"}},
	}
	terminated := checkEarlyTermination(&game, 0)
	if !terminated {
		t.Errorf("Expected early termination on Rıfkı (King of Hearts)")
	}
}

func TestRifkiRedealSoloAceOrKing(t *testing.T) {
	game := NewGame(20)
	game.Players[0].Hand = []Card{{Suit: Hearts, Rank: 14, ID: "H14"}, {Suit: Spades, Rank: 2, ID: "S2"}}
	game.Players[1].Hand = []Card{{Suit: Hearts, Rank: 2, ID: "H2"}, {Suit: Hearts, Rank: 3, ID: "H3"}}
	game.Players[2].Hand = []Card{{Suit: Hearts, Rank: 4, ID: "H4"}, {Suit: Hearts, Rank: 5, ID: "H5"}}
	game.Players[3].Hand = []Card{{Suit: Hearts, Rank: 6, ID: "H6"}, {Suit: Hearts, Rank: 7, ID: "H7"}}

	applied := ApplyContract(&game, ContractRifki)
	if applied {
		t.Fatalf("Expected Rıfkı to trigger redeal for solo Heart Ace")
	}
	if game.Phase != "contract_selection" {
		t.Fatalf("Expected phase contract_selection after redeal, got %s", game.Phase)
	}
	if game.LastAlert == nil || game.LastAlert.Type != "RIFKI_REDEAL" {
		t.Fatalf("Expected RIFKI_REDEAL alert")
	}
}

func TestKozRuffBreaksTrumpAndNoRaiseAfterRuff(t *testing.T) {
	game := NewGame(20)
	game.ActiveContract = ContractKozSpades
	game.TrumpSuit = Spades
	game.Phase = "playing"
	game.CurrentPlayer = 0
	game.Players[0].Hand = []Card{{Suit: Diamonds, Rank: 7, ID: "D7"}}
	game.Players[1].Hand = []Card{{Suit: Spades, Rank: 3, ID: "S3"}}
	game.Players[2].Hand = []Card{{Suit: Diamonds, Rank: 14, ID: "D14"}, {Suit: Diamonds, Rank: 3, ID: "D3"}}
	game.Players[3].Hand = []Card{{Suit: Diamonds, Rank: 5, ID: "D5"}}

	if !PlayCard(&game, Card{Suit: Diamonds, Rank: 7}) {
		t.Fatalf("Expected lead card to be valid")
	}
	if game.TrumpBroken {
		t.Fatalf("Expected trumpBroken false before ruff")
	}
	if !PlayCard(&game, Card{Suit: Spades, Rank: 3}) {
		t.Fatalf("Expected ruff card to be valid")
	}
	if !game.TrumpBroken {
		t.Fatalf("Expected trumpBroken true after ruff")
	}

	legal := GetLegalMoves(game, 2)
	if len(legal) != 2 {
		t.Fatalf("Expected no raise obligation after ruff (2 legal cards), got %d", len(legal))
	}
}

func TestKozMandatoryUnderTrumpWhenVoid(t *testing.T) {
	game := NewGame(20)
	game.ActiveContract = ContractKozSpades
	game.TrumpSuit = Spades
	game.Phase = "playing"
	game.TrickSuit = Diamonds
	game.TrickCards = []TrickCard{
		{PlayerIndex: 0, Card: Card{Suit: Diamonds, Rank: 7, ID: "D7"}},
		{PlayerIndex: 1, Card: Card{Suit: Spades, Rank: 13, ID: "S13"}},
	}
	game.Players[2].Hand = []Card{{Suit: Spades, Rank: 3, ID: "S3"}, {Suit: Clubs, Rank: 5, ID: "C5"}}

	legal := GetLegalMoves(game, 2)
	if len(legal) != 1 || legal[0].Suit != Spades || legal[0].Rank != 3 {
		t.Fatalf("Expected mandatory under-trump S3, got %+v", legal)
	}
}

func TestHeartsBrokenAndTracking(t *testing.T) {
	game := NewGame(20)
	game.ActiveContract = ContractKupaAlmaz
	game.Phase = "playing"
	game.CurrentPlayer = 0
	game.Players[0].Hand = []Card{{Suit: Spades, Rank: 10, ID: "S10"}, {Suit: Hearts, Rank: 2, ID: "H2"}}
	game.Players[1].Hand = []Card{{Suit: Hearts, Rank: 14, ID: "H14"}}
	game.Players[2].Hand = []Card{{Suit: Hearts, Rank: 10, ID: "H10"}}
	game.Players[3].Hand = []Card{{Suit: Spades, Rank: 2, ID: "S2"}}

	before := GetLegalMoves(game, 0)
	if len(before) != 1 || before[0].Suit != Spades {
		t.Fatalf("Expected Hearts blocked before broken, got %+v", before)
	}
	PlayCard(&game, Card{Suit: Spades, Rank: 10})
	PlayCard(&game, Card{Suit: Hearts, Rank: 14})
	if !game.HeartsBroken {
		t.Fatalf("Expected HeartsBroken true after Heart discarded")
	}
	PlayCard(&game, Card{Suit: Hearts, Rank: 10})
	PlayCard(&game, Card{Suit: Spades, Rank: 2})

	if len(game.CurrentDealStats.HeartsCardsTaken[0]) != 2 {
		t.Fatalf("Expected 2 hearts tracked for player 0, got %d", len(game.CurrentDealStats.HeartsCardsTaken[0]))
	}
}
