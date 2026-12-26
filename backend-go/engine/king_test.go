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
