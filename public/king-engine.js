const KingEngine = {
    CONTRACTS: {
        EL_ALMAZ: 'EL_ALMAZ',
        KUPA_ALMAZ: 'KUPA_ALMAZ',
        ERKEK_ALMAZ: 'ERKEK_ALMAZ',
        KIZ_ALMAZ: 'KIZ_ALMAZ',
        RIFKI: 'RIFKI',
        SON_IKI: 'SON_IKI',
        KOZ: 'KOZ'
    },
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
