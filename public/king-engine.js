const KingEngine = {
    suits: ['S', 'H', 'D', 'C'],
    values: Array.from({ length: 13 }, (_, i) => i + 2),

    createDeck() {
        const deck = [];
        for (const suit of this.suits) {
            for (const value of this.values) {
                deck.push({ suit, value });
            }
        }
        return deck;
    },

    shuffle(deck) {
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    },

    getLegalMoves(state, playerIndex) {
        const hand = state.hands[playerIndex];
        const leadSuit = state.currentTrick[0]?.suit;

        if (!leadSuit) return hand;

        const sameSuit = hand.filter(c => c.suit === leadSuit);
        // [GOTCHA] king-legal-moves-nonempty: getLegalMoves must always return at least 1 legal card
        return sameSuit.length > 0 ? sameSuit : hand;
    }
};

if (typeof window !== "undefined") {
    window.KingEngine = KingEngine;
} else {
    globalThis.KingEngine = KingEngine;
}
