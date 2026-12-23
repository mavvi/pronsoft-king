const KingEngine = {
    CONTRACTS: {
        EL_ALMAZ: 'EL_ALMAZ',
        KUPA_ALMAZ: 'KUPA_ALMAZ',
        ERKEK_ALMAZ: 'ERKEK_ALMAZ',
        KIZ_ALMAZ: 'KIZ_ALMAZ',
        RIFKI: 'RIFKI',
        SON_IKI: 'SON_IKI',
        KOZ: 'KOZ',
        KOZ_SPADE: 'KOZ_SPADE',
        KOZ_HEART: 'KOZ_HEART',
        KOZ_DIAMOND: 'KOZ_DIAMOND',
        KOZ_CLUB: 'KOZ_CLUB'
    },

    CONTRACT_NAMES: {
        EL_ALMAZ: 'El Almaz',
        KUPA_ALMAZ: 'Kupa Almaz',
        ERKEK_ALMAZ: 'Erkek Almaz',
        KIZ_ALMAZ: 'Kız Almaz',
        RIFKI: 'Rıfkı',
        SON_IKI: 'Son İki',
        KOZ: 'Koz',
        KOZ_SPADE: 'Maça Koz',
        KOZ_HEART: 'Kupa Koz',
        KOZ_DIAMOND: 'Karo Koz',
        KOZ_CLUB: 'Sinek Koz'
    },

    createDeck: () => {
        const suits = ['S', 'H', 'D', 'C'];
        const deck = [];
        for (let s of suits) {
            for (let r = 2; r <= 14; r++) {
                deck.push({ suit: s, rank: r });
            }
        }
        return deck;
    },

    shuffleDeck: (deck) => {
        const d = [...deck];
        for (let i = d.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [d[i], d[j]] = [d[j], d[i]];
        }
        return d;
    },

    createInitialGameState: (totalDeals = 20) => {
        const quotaMax = totalDeals === 8 ? 1 : 2;
        const penaltiesCount = totalDeals === 8 ? 1 : 3;
        const trumpsCount = totalDeals === 8 ? 1 : 2;

        return {
            totalDeals,
            dealNumber: 0,
            players: ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'],
            scores: [0, 0, 0, 0],
            history: [],
            phase: 'CONTRACT_SELECTION', // CONTRACT_SELECTION, PLAYING, DEAL_END, GAME_END
            selectorIndex: 0,
            currentPlayer: 0,
            trickNumber: 1,
            table: [], // [{ playerIndex, card }]
            trumpBroken: false,
            currentContract: null,
            trumpSuit: null, // 'S', 'H', 'D', 'C'
            hands: [[], [], [], []],
            tricksTaken: [0, 0, 0, 0],
            contractQuotas: {
                EL_ALMAZ: quotaMax,
                KUPA_ALMAZ: quotaMax,
                ERKEK_ALMAZ: quotaMax,
                KIZ_ALMAZ: quotaMax,
                RIFKI: quotaMax,
                SON_IKI: quotaMax,
                KOZ: quotaMax * 2
            },
            playerChoices: Array(4).fill(0).map(() => ({
                penaltiesRemaining: penaltiesCount,
                trumpsRemaining: trumpsCount,
                chosenContracts: []
            })),
            currentDealStats: {
                heartsTaken: [0, 0, 0, 0],
                kingsAndJacksTaken: [0, 0, 0, 0],
                queensTaken: [0, 0, 0, 0],
                rifkiTakenBy: null,
                lastTwoTricksTakers: []
            }
        };
    },

    startNewDeal: (state) => {
        state.dealNumber++;
        if (state.dealNumber > state.totalDeals) {
            state.phase = 'GAME_END';
            return state;
        }

        const deck = KingEngine.shuffleDeck(KingEngine.createDeck());
        state.hands = [
            deck.slice(0, 13),
            deck.slice(13, 26),
            deck.slice(26, 39),
            deck.slice(39, 52)
        ];

        // Kartları sırala (S, H, C, D; rank 2..14)
        const suitOrder = { 'S': 0, 'H': 1, 'C': 2, 'D': 3 };
        for (let i = 0; i < 4; i++) {
            state.hands[i].sort((a, b) => {
                if (suitOrder[a.suit] !== suitOrder[b.suit]) {
                    return suitOrder[a.suit] - suitOrder[b.suit];
                }
                return b.rank - a.rank;
            });
        }

        state.selectorIndex = (state.dealNumber - 1) % 4;
        state.currentPlayer = state.selectorIndex;
        state.trickNumber = 1;
        state.table = [];
        state.trumpBroken = false;
        state.currentContract = null;
        state.trumpSuit = null;
        state.phase = 'CONTRACT_SELECTION';
        state.tricksTaken = [0, 0, 0, 0];
        state.currentDealStats = {
            heartsTaken: [0, 0, 0, 0],
            kingsAndJacksTaken: [0, 0, 0, 0],
            queensTaken: [0, 0, 0, 0],
            rifkiTakenBy: null,
            lastTwoTricksTakers: []
        };

        return state;
    },

    getAvailableContracts: (state, playerIndex) => {
        const pChoice = state.playerChoices[playerIndex];
        const available = [];
        const quotaMax = state.totalDeals === 8 ? 1 : 2;

        const canPickPenalty = pChoice.penaltiesRemaining > 0;
        const canPickTrump = pChoice.trumpsRemaining > 0;

        const penaltyKeys = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI'];

        if (canPickPenalty) {
            for (const key of penaltyKeys) {
                if (state.contractQuotas[key] > 0) {
                    available.push(key);
                }
            }
        }

        if (canPickTrump) {
            if (state.contractQuotas['KOZ'] > 0) {
                available.push('KOZ', 'KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB');
            }
        }

        // Eğer hiç kontrat kalmadıysa (kota doldu vb.), güvenli fallback olarak KOZ ver
        if (available.length === 0) {
            available.push('KOZ', 'KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB');
        }

        return available;
    },

    recommendContract: (state, playerIndex) => {
        const available = KingEngine.getAvailableContracts(state, playerIndex);
        if (available.length === 0) return 'KOZ';

        const hand = state.hands[playerIndex];
        // Basit akıllı öneri: Elinde en çok hangi renk/güç varsa ona göre
        // Örn: Çok fazla yüksek kart varsa Koz, hiç yoksa El Almaz veya Kupa Almaz
        const highCardCount = hand.filter(c => c.rank >= 12).length;
        const heartCount = hand.filter(c => c.suit === 'H').length;

        if (highCardCount >= 5 && available.includes('KOZ')) {
            return 'KOZ';
        }
        if (heartCount >= 4 && available.includes('KUPA_ALMAZ')) {
            return 'KUPA_ALMAZ';
        }
        if (available.includes('EL_ALMAZ')) {
            return 'EL_ALMAZ';
        }
        return available[0];
    },

    chooseBotContract: (state, botIndex) => {
        return KingEngine.recommendContract(state, botIndex);
    },

    applyContract: (state, contractCode) => {
        let normalized = contractCode;
        let trump = null;

        if (contractCode === 'KOZ_SPADE') { normalized = 'KOZ'; trump = 'S'; }
        else if (contractCode === 'KOZ_HEART') { normalized = 'KOZ'; trump = 'H'; }
        else if (contractCode === 'KOZ_DIAMOND') { normalized = 'KOZ'; trump = 'D'; }
        else if (contractCode === 'KOZ_CLUB') { normalized = 'KOZ'; trump = 'C'; }
        else if (contractCode === 'KOZ') { normalized = 'KOZ'; trump = 'S'; } // varsayılan maça koz veya bot seçimi

        state.currentContract = normalized;
        state.trumpSuit = trump;

        // Kotayı düş
        if (state.contractQuotas[normalized] !== undefined) {
            state.contractQuotas[normalized]--;
        }

        const selector = state.selectorIndex;
        const pChoice = state.playerChoices[selector];
        const penaltyKeys = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI'];

        if (penaltyKeys.includes(normalized)) {
            pChoice.penaltiesRemaining = Math.max(0, pChoice.penaltiesRemaining - 1);
        } else if (normalized === 'KOZ') {
            pChoice.trumpsRemaining = Math.max(0, pChoice.trumpsRemaining - 1);
        }
        pChoice.chosenContracts.push(contractCode);

        state.phase = 'PLAYING';
        state.currentPlayer = state.selectorIndex;
        state.trickNumber = 1;
        state.table = [];
        state.trumpBroken = false;
        state.tricksTaken = [0, 0, 0, 0];

        return state;
    },

    getLegalMoves: (state, playerIndex) => {
        const hand = state.hands[playerIndex];
        if (!hand || hand.length === 0) return [];

        const contract = state.currentContract;
        const table = state.table;

        // 1. Rıfkı Kuralı: Elde ♥K varsa ve Kupa çıkılıyorsa veya elde başka kart yoksa vs.
        // Kural motoru: Rıfkı'da elde ♥K (H 13) varsa ve başka kural engellemiyorsa atılabilir.
        // Özel kural: "açılan renk elde yoksa RIFKI'da ♥K varsa ♥K zorunlu, KUPA_ALMAZ'da ♥ varsa ♥ zorunlu"
        if (contract === 'RIFKI') {
            const hasHeartKing = hand.find(c => c.suit === 'H' && c.rank === 13);
            if (table.length === 0) {
                // Elde kupa dışı kart varsa kupa ile başlanamaz
                const nonHearts = hand.filter(c => c.suit !== 'H');
                if (nonHearts.length > 0) {
                    return nonHearts;
                }
            } else {
                const leadSuit = table[0].suit;
                const sameSuit = hand.filter(c => c.suit === leadSuit);
                if (sameSuit.length > 0) {
                    return sameSuit;
                } else if (hasHeartKing) {
                    return [hasHeartKing];
                }
            }
        }

        if (contract === 'KUPA_ALMAZ') {
            if (table.length === 0) {
                const nonHearts = hand.filter(c => c.suit !== 'H');
                if (nonHearts.length > 0) {
                    return nonHearts;
                }
            } else {
                const leadSuit = table[0].suit;
                const sameSuit = hand.filter(c => c.suit === leadSuit);
                if (sameSuit.length > 0) {
                    return sameSuit;
                } else {
                    const hearts = hand.filter(c => c.suit === 'H');
                    if (hearts.length > 0) {
                        return hearts;
                    }
                }
            }
        }

        // Genel Renk Takibi & Koz Kuralları
        if (table.length === 0) {
            // Elde ilk kart çıkılıyor
            if (contract === 'KOZ' && !state.trumpBroken) {
                const nonTrumps = hand.filter(c => c.suit !== state.trumpSuit);
                if (nonTrumps.length > 0) {
                    return nonTrumps;
                }
            }
            return hand;
        }

        // Yerde kart var, renk takip edilecek
        const leadSuit = table[0].suit;
        const sameSuitCards = hand.filter(c => c.suit === leadSuit);

        if (sameSuitCards.length > 0) {
            // Açılan renkten var
            if (contract === 'KOZ') {
                // Yerdeki en yüksek kartı geçebiliyorsa üste çıkmak zorunlu mu?
                // "açılan renk elde varsa ve yerde koz yoksa yerdeki en yüksek kartı geçebiliyorsa üste çıkmak zorunludur"
                const currentLeadCards = table.filter(c => c.card.suit === leadSuit);
                const maxLeadRank = currentLeadCards.length > 0 ? Math.max(...currentLeadCards.map(c => c.card.rank)) : 0;
                const higherCards = sameSuitCards.filter(c => c.rank > maxLeadRank);
                if (higherCards.length > 0) {
                    return higherCards;
                }
            }
            return sameSuitCards;
        }

        // Açılan renkten yok
        if (contract === 'KOZ') {
            const trumpCards = hand.filter(c => c.suit === state.trumpSuit);
            if (trumpCards.length > 0) {
                // Koz çakmak zorunlu
                // "elde koz varsa koz çakmak zorunludur (yerde koz varsa daha büyük koz ile üste koz çakmak zorunludur)"
                const tableTrumps = table.filter(c => c.card.suit === state.trumpSuit);
                if (tableTrumps.length > 0) {
                    const maxTableTrumpRank = Math.max(...tableTrumps.map(c => c.card.rank));
                    const higherTrumps = trumpCards.filter(c => c.rank > maxTableTrumpRank);
                    if (higherTrumps.length > 0) {
                        return higherTrumps;
                    }
                }
                return trumpCards;
            }
        }

        return hand;
    },

    explainIllegalMove: (state, playerIndex, card) => {
        const legal = KingEngine.getLegalMoves(state, playerIndex);
        if (legal.some(c => c.suit === card.suit && c.rank === card.rank)) {
            return null;
        }
        if (state.table.length > 0) {
            const leadSuit = state.table[0].suit;
            if (card.suit !== leadSuit) {
                return `Lütfen açılan renk (${leadSuit === 'S' ? 'Maça' : leadSuit === 'H' ? 'Kupa' : leadSuit === 'D' ? 'Karo' : 'Sinek'}) kartı oynayın.`;
            }
        }
        return 'Bu kart kurallara göre şu anda oynanamaz.';
    },

    playCard: (state, playerIndex, card) => {
        const legal = KingEngine.getLegalMoves(state, playerIndex);
        const isValid = legal.some(c => c.suit === card.suit && c.rank === card.rank);
        if (!isValid) {
            return { success: false, message: KingEngine.explainIllegalMove(state, playerIndex, card) };
        }

        // Elden çıkar
        const hand = state.hands[playerIndex];
        const cardIndex = hand.findIndex(c => c.suit === card.suit && c.rank === card.rank);
        if (cardIndex !== -1) {
            hand.splice(cardIndex, 1);
        }

        // Eğer ilk kartsa ve koz ise trumpBroken
        if (state.table.length === 0 && state.currentContract === 'KOZ' && card.suit === state.trumpSuit) {
            state.trumpBroken = true;
        }

        state.table.push({ playerIndex, card });

        // İstatistikler için kaydet
        if (card.suit === 'H') {
            state.currentDealStats.heartsTaken[playerIndex]++;
            if (card.rank === 13) {
                state.currentDealStats.rifkiTakenBy = playerIndex;
            }
        }
        if ((card.suit === 'H' || card.suit === 'D' || card.suit === 'S' || card.suit === 'C') && (card.rank === 13 || card.rank === 11)) {
            state.currentDealStats.kingsAndJacksTaken[playerIndex]++;
        }
        if (card.rank === 12) {
            state.currentDealStats.queensTaken[playerIndex]++;
        }

        // Eğer 4 kart tamamlandıysa löveyi sonuçlandır
        if (state.table.length === 4) {
            const leadSuit = state.table[0].card.suit;
            const trumpSuit = state.trumpSuit;

            let winnerIdx = state.table[0].playerIndex;
            let winningCard = state.table[0].card;

            for (let i = 1; i < 4; i++) {
                const t = state.table[i];
                const c = t.card;

                // Koz kontrolü
                if (trumpSuit && c.suit === trumpSuit && winningCard.suit !== trumpSuit) {
                    winningCard = c;
                    winnerIdx = t.playerIndex;
                } else if (trumpSuit && c.suit === trumpSuit && winningCard.suit === trumpSuit) {
                    if (c.rank > winningCard.rank) {
                        winningCard = c;
                        winnerIdx = t.playerIndex;
                    }
                } else if (!trumpSuit || winningCard.suit !== trumpSuit) {
                    if (c.suit === winningCard.suit && c.rank > winningCard.rank) {
                        winningCard = c;
                        winnerIdx = t.playerIndex;
                    }
                }
            }

            state.tricksTaken[winnerIdx]++;
            state.currentPlayer = winnerIdx;

            // Son iki löve takibi (12. ve 13. löveler)
            if (state.trickNumber === 12 || state.trickNumber === 13) {
                state.currentDealStats.lastTwoTricksTakers.push(winnerIdx);
            }

            // Löve bitti, temizle ve sonraki löveye geç
            setTimeoutSnapshot = { table: [...state.table], winnerIdx }; // yardımcı
            state.table = [];
            state.trickNumber++;

            if (state.trickNumber > 13) {
                // El bitti, puanları hesapla
                KingEngine.finalizeDeal(state);
            }
        } else {
            state.currentPlayer = (state.currentPlayer + 1) % 4;
        }

        return { success: true };
    },

    finalizeDeal: (state) => {
        const contract = state.currentContract;
        const dealScores = [0, 0, 0, 0];

        if (contract === 'EL_ALMAZ') {
            for (let i = 0; i < 4; i++) {
                dealScores[i] = state.tricksTaken[i] * -50;
            }
        } else if (contract === 'KUPA_ALMAZ') {
            for (let i = 0; i < 4; i++) {
                dealScores[i] = state.currentDealStats.heartsTaken[i] * -30;
            }
        } else if (contract === 'ERKEK_ALMAZ') {
            for (let i = 0; i < 4; i++) {
                dealScores[i] = state.currentDealStats.kingsAndJacksTaken[i] * -60;
            }
        } else if (contract === 'KIZ_ALMAZ') {
            for (let i = 0; i < 4; i++) {
                dealScores[i] = state.currentDealStats.queensTaken[i] * -100;
            }
        } else if (contract === 'RIFKI') {
            for (let i = 0; i < 4; i++) {
                if (i === state.currentDealStats.rifkiTakenBy) {
                    dealScores[i] = -320;
                } else {
                    dealScores[i] = 0;
                }
            }
        } else if (contract === 'SON_IKI') {
            const takers = state.currentDealStats.lastTwoTricksTakers;
            for (let i = 0; i < 4; i++) {
                const count = takers.filter(idx => idx === i).length;
                dealScores[i] = count * -180;
            }
        } else if (contract === 'KOZ') {
            for (let i = 0; i < 4; i++) {
                dealScores[i] = state.tricksTaken[i] * 50;
            }
        }

        for (let i = 0; i < 4; i++) {
            state.scores[i] += dealScores[i];
        }

        state.history.push({
            dealNumber: state.dealNumber,
            selector: state.selectorIndex,
            contract: state.currentContract,
            scores: [...dealScores],
            cumulativeScores: [...state.scores]
        });

        if (state.dealNumber >= state.totalDeals) {
            state.phase = 'GAME_END';
        } else {
            state.phase = 'DEAL_END';
        }
    },

    chooseBotCard: (state, botIndex) => {
        const legal = KingEngine.getLegalMoves(state, botIndex);
        if (legal.length === 0) return null;

        const contract = state.currentContract;

        // Basit akıllı bot stratejisi:
        // Ceza oyunlarında küçük kart atmaya çalış, Koz oyunlarında büyük kart atmaya çalış.
        if (contract === 'KOZ') {
            // Yerdeki karta göre ya en yüksek kazanacak kartı ya da en küçük çöpü at
            return legal[legal.length - 1]; // Genelde sıralı olduğu için son eleman en büyük
        } else {
            // Ceza oyunlarında en küçük kartı at
            return legal[0];
        }
    },

    getSmartHint: (state, playerIndex) => {
        const legal = KingEngine.getLegalMoves(state, playerIndex);
        if (legal.length === 0) return { card: null, message: "Hamle yapılamıyor." };

        const card = legal[0];
        let message = "Bu kartı oynamak kurallara uygundur.";

        if (state.currentContract === 'RIFKI') {
            message = "Rıfkı (Kupa Papazı) cezasından kaçınmak için güvenli bir kart seçin.";
        } else if (state.currentContract === 'KOZ') {
            message = "Koz oyununda löve kazanmak için en avantajlı kartınız.";
        } else {
            message = "Ceza oyununda en az ceza puanı alacak kartı seçtiniz.";
        }

        return { card, message };
    }
};

if (typeof window !== 'undefined') {
    window.KingEngine = KingEngine;
}
globalThis.KingEngine = KingEngine;
