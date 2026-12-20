const KingEngine = {
    createDeck: () => {
        const suits = ['S', 'H', 'D', 'C'];
        const deck = [];
        for (let s of suits) {
            for (let r = 2; r <= 14; r++) deck.push({ suit: s, rank: r });
        }
        return deck;
    },
    getLegalMoves: (state, playerIndex) => {
        // Basit kural: Eldeki kartları döndür (Gerçek kurallar Faz 2'de detaylanacak)
        return state.hands[playerIndex];
    }
};

globalThis.KingEngine = KingEngine;
