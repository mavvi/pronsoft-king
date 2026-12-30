package engine

import "testing"

func TestCreateDeckAndDeal(t *testing.T) {
	deck := CreateDeck()
	if len(deck) != 52 {
		t.Fatalf("expected 52 cards, got %d", len(deck))
	}

	state := NewGame(20)
	StartNewDeal(state)
	for i := 0; i < 4; i++ {
		if len(state.Hands[i]) != 13 {
			t.Fatalf("player %d expected 13 cards, got %d", i, len(state.Hands[i]))
		}
	}
	foundD2 := false
	for _, c := range state.Hands[state.FirstDealStarter] {
		if c.Suit == Diamonds && c.Rank == 2 {
			foundD2 = true
			break
		}
	}
	if !foundD2 {
		t.Fatalf("expected deal 1 starter (%d) to hold 2 of Diamonds", state.FirstDealStarter)
	}
}

func TestRifkiRedealSoloAceAndKing(t *testing.T) {
	for _, rank := range []int{14, 13} {
		state := NewGame(20)
		StartNewDeal(state)
		prevDeal := state.DealNumber
		prevQuota := state.ContractQuotas[ContractRifki]
		prevPen := state.PlayerChoices[state.SelectorIndex].PenaltiesRemaining

		state.Hands = [4][]Card{
			{{Suit: Hearts, Rank: rank}, {Suit: Spades, Rank: 2}},
			{{Suit: Hearts, Rank: 2}, {Suit: Hearts, Rank: 3}},
			{{Suit: Hearts, Rank: 4}, {Suit: Hearts, Rank: 5}},
			{{Suit: Hearts, Rank: 6}, {Suit: Hearts, Rank: 7}},
		}
		if ApplyContract(state, ContractRifki) {
			t.Fatalf("expected redeal for solo Heart rank %d", rank)
		}
		if state.Phase != "CONTRACT_SELECTION" || state.CurrentContract != nil {
			t.Fatalf("expected CONTRACT_SELECTION and nil contract after redeal")
		}
		if state.DealNumber != prevDeal || state.ContractQuotas[ContractRifki] != prevQuota {
			t.Fatalf("expected deal and quota unchanged after redeal")
		}
		if state.PlayerChoices[state.SelectorIndex].PenaltiesRemaining != prevPen {
			t.Fatalf("expected selector penalty quota unchanged after redeal")
		}
		if state.LastAlert == nil || state.LastAlert.Type != "RIFKI_REDEAL" {
			t.Fatalf("expected RIFKI_REDEAL alert")
		}
		for i := 0; i < 4; i++ {
			if len(state.Hands[i]) != 13 {
				t.Fatalf("expected 13 cards redealt to player %d, got %d", i, len(state.Hands[i]))
			}
		}
	}
}

func TestKozRuffBreaksTrumpAndNoRaiseAfterRuff(t *testing.T) {
	state := NewGame(20)
	state.CurrentContract = strPtr(ContractKoz)
	state.TrumpSuit = strPtr(Spades)
	state.Phase = "PLAYING"
	state.Hands[0] = []Card{{Suit: Diamonds, Rank: 7}}
	state.Hands[1] = []Card{{Suit: Spades, Rank: 3}}
	state.Hands[2] = []Card{{Suit: Diamonds, Rank: 14}, {Suit: Diamonds, Rank: 3}}
	state.Hands[3] = []Card{{Suit: Diamonds, Rank: 5}}

	if ok, msg := PlayCard(state, 0, Card{Suit: Diamonds, Rank: 7}); !ok {
		t.Fatalf("lead failed: %s", msg)
	}
	if state.TrumpBroken {
		t.Fatalf("trumpBroken should be false before ruff")
	}
	if ok, msg := PlayCard(state, 1, Card{Suit: Spades, Rank: 3}); !ok {
		t.Fatalf("ruff failed: %s", msg)
	}
	if !state.TrumpBroken {
		t.Fatalf("trumpBroken should be true after ruff")
	}

	legal2 := GetLegalMoves(state, 2)
	if len(legal2) != 2 {
		t.Fatalf("expected no raise obligation after ruff (2 moves), got %d", len(legal2))
	}

	PlayCard(state, 2, Card{Suit: Diamonds, Rank: 3})
	PlayCard(state, 3, Card{Suit: Diamonds, Rank: 5})
	if state.CurrentPlayer != 1 {
		t.Fatalf("expected player 1 to win ruffed trick, got %d", state.CurrentPlayer)
	}
	state.Hands[1] = []Card{{Suit: Spades, Rank: 10}, {Suit: Clubs, Rank: 4}}
	leadAfter := GetLegalMoves(state, 1)
	if len(leadAfter) != 2 {
		t.Fatalf("expected trump lead allowed after trumpBroken, got %+v", leadAfter)
	}
}

func TestKozRaiseWhenNotRuffedAndMandatoryUnderTrump(t *testing.T) {
	state := NewGame(20)
	state.CurrentContract = strPtr(ContractKoz)
	state.TrumpSuit = strPtr(Spades)
	state.Phase = "PLAYING"
	state.Table = []TrickEntry{{PlayerIndex: 0, Card: Card{Suit: Diamonds, Rank: 7}}}
	state.Hands[1] = []Card{{Suit: Diamonds, Rank: 14}, {Suit: Diamonds, Rank: 3}}
	legalRaise := GetLegalMoves(state, 1)
	if len(legalRaise) != 1 || legalRaise[0].Rank != 14 {
		t.Fatalf("expected mandatory raise D14, got %+v", legalRaise)
	}

	state.Table = []TrickEntry{
		{PlayerIndex: 0, Card: Card{Suit: Diamonds, Rank: 7}},
		{PlayerIndex: 1, Card: Card{Suit: Spades, Rank: 13}},
	}
	state.Hands[2] = []Card{{Suit: Spades, Rank: 3}, {Suit: Clubs, Rank: 5}}
	legalUnder := GetLegalMoves(state, 2)
	if len(legalUnder) != 1 || legalUnder[0].Suit != Spades || legalUnder[0].Rank != 3 {
		t.Fatalf("expected mandatory under-trump S3, got %+v", legalUnder)
	}

	state.Hands[3] = []Card{{Suit: Spades, Rank: 14}, {Suit: Clubs, Rank: 5}}
	legalOver := GetLegalMoves(state, 3)
	if len(legalOver) != 1 || legalOver[0].Suit != Spades || legalOver[0].Rank != 14 {
		t.Fatalf("expected mandatory over-trump S14, got %+v", legalOver)
	}
}

func TestHeartsBrokenAndTrackingAndEarlyEnd(t *testing.T) {
	state := NewGame(20)
	state.CurrentContract = strPtr(ContractKupaAlmaz)
	state.Phase = "PLAYING"
	state.Hands[0] = []Card{{Suit: Spades, Rank: 10}, {Suit: Hearts, Rank: 2}}
	state.Hands[1] = []Card{{Suit: Hearts, Rank: 14}}
	state.Hands[2] = []Card{{Suit: Hearts, Rank: 10}}
	state.Hands[3] = []Card{{Suit: Spades, Rank: 2}}

	before := GetLegalMoves(state, 0)
	if len(before) != 1 || before[0].Suit != Spades {
		t.Fatalf("expected hearts blocked before broken, got %+v", before)
	}
	PlayCard(state, 0, Card{Suit: Spades, Rank: 10})
	PlayCard(state, 1, Card{Suit: Hearts, Rank: 14})
	if !state.HeartsBroken {
		t.Fatalf("expected heartsBroken true after heart discarded")
	}
	PlayCard(state, 2, Card{Suit: Hearts, Rank: 10})
	PlayCard(state, 3, Card{Suit: Spades, Rank: 2})

	if len(state.CurrentDealStats.HeartsCardsTaken[0]) != 2 {
		t.Fatalf("expected 2 hearts tracked, got %d", len(state.CurrentDealStats.HeartsCardsTaken[0]))
	}
	if state.LastCompletedTrick == nil || len(state.LastCompletedTrick.Cards) != 4 {
		t.Fatalf("expected lastCompletedTrick with 4 cards")
	}
	after := GetLegalMoves(state, 0)
	if len(after) != 1 || after[0].Suit != Hearts {
		t.Fatalf("expected heart lead allowed after broken")
	}
}

func TestMasterBotHeuristicsAndRifkiScoring(t *testing.T) {
	leadState := NewGame(20)
	leadState.CurrentContract = strPtr(ContractElAlmaz)
	leadState.Hands[1] = []Card{{Suit: Spades, Rank: 14}, {Suit: Spades, Rank: 5}}
	chosen := ChooseBotCard(leadState, 1)
	if chosen == nil || chosen.Rank != 5 {
		t.Fatalf("expected bot to avoid leading Ace in EL_ALMAZ, got %+v", chosen)
	}

	rifki := NewGame(20)
	rifki.CurrentContract = strPtr(ContractRifki)
	rifki.Phase = "PLAYING"
	rifki.Hands[0] = []Card{{Suit: Hearts, Rank: 13}}
	rifki.Hands[1] = []Card{{Suit: Hearts, Rank: 2}}
	rifki.Hands[2] = []Card{{Suit: Hearts, Rank: 3}}
	rifki.Hands[3] = []Card{{Suit: Hearts, Rank: 4}}
	rifki.HeartsBroken = true
	PlayCard(rifki, 0, Card{Suit: Hearts, Rank: 13})
	PlayCard(rifki, 1, Card{Suit: Hearts, Rank: 2})
	PlayCard(rifki, 2, Card{Suit: Hearts, Rank: 3})
	PlayCard(rifki, 3, Card{Suit: Hearts, Rank: 4})
	if rifki.Phase != "DEAL_END" || rifki.Scores[0] != -320 {
		t.Fatalf("expected RIFKI early end with -320 for player 0, got phase=%s score=%d", rifki.Phase, rifki.Scores[0])
	}
}
