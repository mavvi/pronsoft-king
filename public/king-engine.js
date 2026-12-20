const KingEngine = {
    createDeck: () => {
        const suits = ['S', 'H', 'D', 'C'];
        const deck = [];
        for (let s of suits) {
            for (let r = 2; r <= 14; r++) deck.push({ suit: s, rank: r });
        }
        return deck;
    },
    // KingEngine.getLegalMoves(state, playerIndex) must always return at least 1 legal card when hand is non-empty
    getLegalMoves: (state, playerIndex) => {
        const hand = state.hands[playerIndex];
        if (hand.length === 0) return [];
        return hand; // Geçici: Tüm kartlar legal
    }
};

globalThis.KingEngine = KingEngine;
