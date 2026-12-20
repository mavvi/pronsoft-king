const KingEngine = {
    createDeck: () => {
        const suits = ['S', 'H', 'D', 'C'];
        const deck = [];
        for (let suit of suits) {
            for (let rank = 2; rank <= 14; rank++) {
                deck.push({ suit, rank });
            }
        }
        return deck;
    },
    shuffle: (deck) => {
        for (let i = deck.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [deck[i], deck[j]] = [deck[j], deck[i]];
        }
        return deck;
    },
    getLegalMoves: (hand, leadSuit, contract) => {
        if (!leadSuit) return hand;
        const sameSuit = hand.filter(card => card.suit === leadSuit);
        return sameSuit.length > 0 ? sameSuit : hand;
    }
};

if (typeof globalThis !== "undefined") {
    globalThis.KingEngine = KingEngine;
}
