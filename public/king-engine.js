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
    getLegalMoves: (state, playerIndex) => {
        const hand = state.hands[playerIndex];
        if (hand.length === 0) return [];
        
        // Rıfkı kuralı: Elde ♥K varsa oynamak zorunludur.
        if (state.currentContract === 'RIFKI') {
            const hasHeartKing = hand.find(c => c.suit === 'H' && c.rank === 13);
            if (hasHeartKing) return [hasHeartKing];
        }
        
        // Son İki kuralı: 12. ve 13. löve için özel mantık (basit)
        if (state.currentContract === 'SON_IKI') {
            // ...
        }

        // Renk takip kuralı
        if (state.table.length > 0) {
            const leadSuit = state.table[0].suit;
            const sameSuitCards = hand.filter(c => c.suit === leadSuit);
            if (sameSuitCards.length > 0) return sameSuitCards;
        }
        
        return hand;
    },
    getSmartHint: (state, playerIndex) => {
        const legalMoves = KingEngine.getLegalMoves(state, playerIndex);
        if (legalMoves.length === 0) return { card: null, message: "Hamle yapılamıyor." };
        
        const card = legalMoves[0];
        let message = "Bu kartı oynamak güvenli görünüyor.";
        
        if (state.currentContract === 'RIFKI') {
            message = "Rıfkı (Kupa Papazı) riskinden kaçınmak için dikkatli olun.";
        } else if (state.currentContract === 'KOZ') {
            message = "Koz oyununda löve kazanmak için bu kartı kullanın.";
        }
        
        return { card, message };
    }
};

globalThis.KingEngine = KingEngine;
