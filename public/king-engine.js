"use strict";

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
            phase: 'CONTRACT_SELECTION',
            selectorIndex: 0,
            currentPlayer: 0,
            trickNumber: 1,
            table: [],
            lastCompletedTrick: null,
            trumpBroken: false,
            heartsBroken: false,
            lastAlert: null,
            currentContract: null,
            trumpSuit: null,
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
                heartsCardsTaken: [[], [], [], []],
                kingsAndJacksTaken: [0, 0, 0, 0],
                kingsAndJacksCardsTaken: [[], [], [], []],
                queensTaken: [0, 0, 0, 0],
                queensCardsTaken: [[], [], [], []],
                rifkiTakenBy: null,
                lastTwoTricksTakers: []
            }
        };
    },

    _createEmptyDealStats: () => ({
        heartsTaken: [0, 0, 0, 0],
        heartsCardsTaken: [[], [], [], []],
        kingsAndJacksTaken: [0, 0, 0, 0],
        kingsAndJacksCardsTaken: [[], [], [], []],
        queensTaken: [0, 0, 0, 0],
        queensCardsTaken: [[], [], [], []],
        rifkiTakenBy: null,
        lastTwoTricksTakers: []
    }),

    _dealSortedHands: (state) => {
        const deck = KingEngine.shuffleDeck(KingEngine.createDeck());
        state.hands = [
            deck.slice(0, 13),
            deck.slice(13, 26),
            deck.slice(26, 39),
            deck.slice(39, 52)
        ];

        const suitOrder = { 'S': 0, 'H': 1, 'C': 2, 'D': 3 };
        for (let i = 0; i < 4; i++) {
            state.hands[i].sort((a, b) => {
                if (suitOrder[a.suit] !== suitOrder[b.suit]) {
                    return suitOrder[a.suit] - suitOrder[b.suit];
                }
                return b.rank - a.rank;
            });
        }
    },

    checkRifkiRedeal: (hands) => {
        for (let i = 0; i < 4; i++) {
            const hearts = ((hands && hands[i]) || []).filter(c => c.suit === 'H');
            if (hearts.length === 1 && (hearts[0].rank === 14 || hearts[0].rank === 13)) {
                return { invalid: true, playerIndex: i, card: hearts[0] };
            }
        }
        return { invalid: false, playerIndex: -1, card: null };
    },

    redealCurrentDeal: (state) => {
        KingEngine._dealSortedHands(state);
        state.currentPlayer = state.selectorIndex;
        state.trickNumber = 1;
        state.table = [];
        state.lastCompletedTrick = null;
        state.trumpBroken = false;
        state.heartsBroken = false;
        state.currentContract = null;
        state.trumpSuit = null;
        state.phase = 'CONTRACT_SELECTION';
        state.tricksTaken = [0, 0, 0, 0];
        state.currentDealStats = KingEngine._createEmptyDealStats();
        return state;
    },

    startNewDeal: (state) => {
        state.dealNumber++;
        if (state.dealNumber > state.totalDeals) {
            state.phase = 'GAME_END';
            return state;
        }

        KingEngine._dealSortedHands(state);

        if (state.dealNumber === 1) {
            state.firstDealStarter = 0;
            for (let i = 0; i < 4; i++) {
                const hasTwoOfDiamonds = state.hands[i].some(card => card.suit === 'D' && card.rank === 2);
                if (hasTwoOfDiamonds) {
                    state.firstDealStarter = i;
                    break;
                }
            }
        }

        if (typeof state.firstDealStarter !== 'number') {
            state.firstDealStarter = 0;
        }

        state.selectorIndex = (state.firstDealStarter + state.dealNumber - 1) % 4;
        state.currentPlayer = state.selectorIndex;
        state.trickNumber = 1;
        state.table = [];
        state.lastCompletedTrick = null;
        state.trumpBroken = false;
        state.heartsBroken = false;
        state.lastAlert = null;
        state.currentContract = null;
        state.trumpSuit = null;
        state.phase = 'CONTRACT_SELECTION';
        state.tricksTaken = [0, 0, 0, 0];
        state.currentDealStats = KingEngine._createEmptyDealStats();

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

        if (available.length === 0) {
            available.push('KOZ', 'KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB');
        }

        return available;
    },

    recommendContract: (state, playerIndex) => {
        const available = KingEngine.getAvailableContracts(state, playerIndex);
        if (available.length === 0) return 'KOZ';

        const hand = state.hands[playerIndex];
        const highCardCount = hand.filter(c => c.rank >= 12).length;
        const lowCardCount = hand.filter(c => c.rank <= 7).length;
        const heartCount = hand.filter(c => c.suit === 'H').length;
        const hasRifkiKing = hand.some(c => c.suit === 'H' && c.rank === 13);
        const spadeCount = hand.filter(c => c.suit === 'S').length;

        // Çok yüksek kart varsa ve koz oynanabilirse en güçlü rengi KOZ öner
        const kozCandidates = [
            { code: 'KOZ_SPADE', suit: 'S' },
            { code: 'KOZ_HEART', suit: 'H' },
            { code: 'KOZ_DIAMOND', suit: 'D' },
            { code: 'KOZ_CLUB', suit: 'C' }
        ].filter(item => available.includes(item.code));

        if (highCardCount >= 4 && kozCandidates.length > 0) {
            let best = kozCandidates[0];
            let bestScore = -1;
            for (const cand of kozCandidates) {
                const suitCards = hand.filter(c => c.suit === cand.suit);
                const suitScore = suitCards.length * 2 + suitCards.filter(c => c.rank >= 11).length;
                if (suitScore > bestScore) {
                    bestScore = suitScore;
                    best = cand;
                }
            }
            return best.code;
        }
        // Kupa az veya hiç yoksa KUPA_ALMAZ
        if (heartCount <= 2 && available.includes('KUPA_ALMAZ')) {
            return 'KUPA_ALMAZ';
        }
        // Rıfkı kralı elde yoksa veya çok güçlüyse RIFKI
        if (!hasRifkiKing && heartCount <= 3 && available.includes('RIFKI')) {
            return 'RIFKI';
        }
        // Düşük kartlar çoğunluktaysa EL_ALMAZ veya KIZ_ALMAZ
        if (lowCardCount >= 6 && available.includes('EL_ALMAZ')) {
            return 'EL_ALMAZ';
        }
        if (available.includes('KIZ_ALMAZ')) {
            return 'KIZ_ALMAZ';
        }
        if (available.includes('ERKEK_ALMAZ')) {
            return 'ERKEK_ALMAZ';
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
        state.lastAlert = null;
        let normalized = contractCode;
        let trump = null;

        if (contractCode === 'KOZ_SPADE') { normalized = 'KOZ'; trump = 'S'; }
        else if (contractCode === 'KOZ_HEART') { normalized = 'KOZ'; trump = 'H'; }
        else if (contractCode === 'KOZ_DIAMOND') { normalized = 'KOZ'; trump = 'D'; }
        else if (contractCode === 'KOZ_CLUB') { normalized = 'KOZ'; trump = 'C'; }
        else if (contractCode === 'KOZ') { normalized = 'KOZ'; trump = 'S'; }

        // Rıfkı kontrolü: Herhangi bir oyuncuda tek kupa olarak yalnızca As (14) veya Papaz (13) varsa kağıtlar yeniden dağıtılır
        if (normalized === 'RIFKI') {
            const check = KingEngine.checkRifkiRedeal(state.hands);
            if (check.invalid) {
                const cardName = check.card.rank === 14 ? 'Kupa Ası (♥A)' : 'Kupa Papazı (♥K)';
                const playerName = (state.players && state.players[check.playerIndex]) || (`Oyuncu ${check.playerIndex + 1}`);
                KingEngine.redealCurrentDeal(state);
                state.lastAlert = {
                    id: Date.now() + Math.random(),
                    type: 'RIFKI_REDEAL',
                    playerIndex: check.playerIndex,
                    playerName,
                    card: { suit: check.card.suit, rank: check.card.rank },
                    message: `Rıfkı iptal edildi! ${playerName} oyuncusunda tek kupa olarak ${cardName} geldi. Kağıtlar yeniden dağıtıldı, kontrat tekrar seçilecek.`
                };
                return state;
            }
        }

        state.currentContract = normalized;
        state.trumpSuit = trump;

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
        state.lastCompletedTrick = null;
        state.trumpBroken = false;
        state.heartsBroken = false;
        state.tricksTaken = [0, 0, 0, 0];
        state.currentDealStats = KingEngine._createEmptyDealStats();

        return state;
    },

    getLegalMoves: (state, playerIndex) => {
        const hand = state.hands[playerIndex];
        if (!hand || hand.length === 0) return [];

        const contract = state.currentContract;
        const table = state.table || [];
        const cardOf = (entry) => (entry && entry.card ? entry.card : entry);

        // İlk kart çıkış (Lead) kuralları
        if (table.length === 0) {
            if ((contract === 'RIFKI' || contract === 'KUPA_ALMAZ') && !state.heartsBroken) {
                const nonHearts = hand.filter(c => c.suit !== 'H');
                if (nonHearts.length > 0) {
                    return nonHearts;
                }
            }
            if (contract === 'KOZ' && !state.trumpBroken) {
                const nonTrumps = hand.filter(c => c.suit !== state.trumpSuit);
                if (nonTrumps.length > 0) {
                    return nonTrumps;
                }
            }
            return hand;
        }

        // Renk takip (Following) kuralları
        const leadSuit = cardOf(table[0]).suit;
        const sameSuitCards = hand.filter(c => c.suit === leadSuit);

        if (sameSuitCards.length > 0) {
            if (contract === 'KOZ') {
                // Yerdeki kağıda koz çakıldıysa açılan rengi yükseltme zorunluluğu yoktur
                const trickWasTrumped = leadSuit !== state.trumpSuit && table.some(t => cardOf(t).suit === state.trumpSuit);
                if (!trickWasTrumped) {
                    const currentLeadCards = table.filter(t => cardOf(t).suit === leadSuit);
                    const maxLeadRank = currentLeadCards.length > 0 ? Math.max(...currentLeadCards.map(t => cardOf(t).rank)) : 0;
                    const higherCards = sameSuitCards.filter(c => c.rank > maxLeadRank);
                    if (higherCards.length > 0) {
                        return higherCards;
                    }
                }
            }
            return sameSuitCards;
        }

        // Açılan renkten kart yoksa (Void / Defos / Çakma)
        if (contract === 'RIFKI') {
            const hasHeartKing = hand.find(c => c.suit === 'H' && c.rank === 13);
            if (hasHeartKing) {
                return [hasHeartKing];
            }
            return hand;
        }

        if (contract === 'KUPA_ALMAZ') {
            const hearts = hand.filter(c => c.suit === 'H');
            if (hearts.length > 0) {
                return hearts;
            }
            return hand;
        }

        if (contract === 'KOZ') {
            const trumpCards = hand.filter(c => c.suit === state.trumpSuit);
            if (trumpCards.length > 0) {
                const tableTrumps = table.filter(t => cardOf(t).suit === state.trumpSuit);
                if (tableTrumps.length > 0) {
                    const maxTableTrumpRank = Math.max(...tableTrumps.map(t => cardOf(t).rank));
                    const higherTrumps = trumpCards.filter(c => c.rank > maxTableTrumpRank);
                    if (higherTrumps.length > 0) {
                        return higherTrumps;
                    }
                    // Elde yerdeki kozdan daha büyük koz yoksa yine de koz atmak zorunludur
                    return trumpCards;
                }
                // Yerde henüz koz yoksa koz çakmak zorunludur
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

        const suitName = (s) => (s === 'S' ? 'Maça' : s === 'H' ? 'Kupa' : s === 'D' ? 'Karo' : 'Sinek');
        const table = state.table || [];
        const cardOf = (entry) => (entry && entry.card ? entry.card : entry);
        const hand = state.hands[playerIndex] || [];

        if (table.length === 0) {
            if (state.currentContract === 'KOZ' && !state.trumpBroken && card.suit === state.trumpSuit) {
                return 'Koz çıkmadan koz ile oyuna başlanamaz!';
            }
            if ((state.currentContract === 'KUPA_ALMAZ' || state.currentContract === 'RIFKI') && !state.heartsBroken && card.suit === 'H') {
                return 'Kupa çıkmadan kupa ile oyuna başlanamaz!';
            }
        } else {
            const leadSuit = cardOf(table[0]).suit;
            const sameSuitCards = hand.filter(c => c.suit === leadSuit);
            if (sameSuitCards.length > 0) {
                if (card.suit !== leadSuit) {
                    return `Lütfen açılan renk (${suitName(leadSuit)}) kartı oynayın.`;
                }
                const trickWasTrumped = leadSuit !== state.trumpSuit && table.some(t => cardOf(t).suit === state.trumpSuit);
                if (state.currentContract === 'KOZ' && !trickWasTrumped) {
                    return `Koz oyununda yerdeki ${suitName(leadSuit)} kartını yükseltmek zorundasınız.`;
                }
            } else {
                if (state.currentContract === 'RIFKI' && hand.some(c => c.suit === 'H' && c.rank === 13)) {
                    return 'Rıfkı oyununda açılan renk yoksa elinizdeki Kupa Papazı\'nı (♥K) atmak zorundasınız.';
                }
                if (state.currentContract === 'KUPA_ALMAZ' && hand.some(c => c.suit === 'H')) {
                    return 'Kupa Almaz oyununda açılan renk yoksa kupa atmak zorundasınız.';
                }
                if (state.currentContract === 'KOZ' && hand.some(c => c.suit === state.trumpSuit)) {
                    const trumpCards = hand.filter(c => c.suit === state.trumpSuit);
                    const tableTrumps = table.filter(t => cardOf(t).suit === state.trumpSuit);
                    if (tableTrumps.length > 0) {
                        const maxTableTrumpRank = Math.max(...tableTrumps.map(t => cardOf(t).rank));
                        const higherTrumps = trumpCards.filter(c => c.rank > maxTableTrumpRank);
                        if (higherTrumps.length > 0) {
                            return 'Yerdeki kozu yükseltmek zorundasınız!';
                        }
                        return 'Yerdeki kozu geçemeseniz bile elinizde koz olduğu için koz atmak zorundasınız!';
                    }
                    return `Açılan renk elinizde yok; koz (${suitName(state.trumpSuit)}) çakmak zorundasınız.`;
                }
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

        const hand = state.hands[playerIndex];
        const cardIndex = hand.findIndex(c => c.suit === card.suit && c.rank === card.rank);
        if (cardIndex !== -1) {
            hand.splice(cardIndex, 1);
        }

        // Koz çakıldığında veya atıldığında koz çıkmış sayılır
        if (state.currentContract === 'KOZ' && card.suit === state.trumpSuit) {
            state.trumpBroken = true;
        }
        // Kupa oynandığında veya atıldığında kupa çıkmış sayılır
        if (card.suit === 'H') {
            state.heartsBroken = true;
        }

        state.table.push({ playerIndex, card });

        if (state.table.length === 4) {
            const trumpSuit = state.trumpSuit;

            let winnerIdx = state.table[0].playerIndex;
            let winningCard = state.table[0].card;
            const leadSuit = state.table[0].card.suit;

            for (let i = 1; i < 4; i++) {
                const t = state.table[i];
                const c = t.card;

                if (trumpSuit && c.suit === trumpSuit && winningCard.suit !== trumpSuit) {
                    winningCard = c;
                    winnerIdx = t.playerIndex;
                } else if (trumpSuit && c.suit === trumpSuit && winningCard.suit === trumpSuit) {
                    if (c.rank > winningCard.rank) {
                        winningCard = c;
                        winnerIdx = t.playerIndex;
                    }
                } else if (!trumpSuit || winningCard.suit !== trumpSuit) {
                    if (c.suit === leadSuit && winningCard.suit !== leadSuit) {
                        winningCard = c;
                        winnerIdx = t.playerIndex;
                    } else if (c.suit === winningCard.suit && c.rank > winningCard.rank) {
                        winningCard = c;
                        winnerIdx = t.playerIndex;
                    }
                }
            }

            state.tricksTaken[winnerIdx]++;
            state.currentPlayer = winnerIdx;

            if (!state.currentDealStats.heartsCardsTaken) {
                state.currentDealStats.heartsCardsTaken = [[], [], [], []];
            }
            if (!state.currentDealStats.kingsAndJacksCardsTaken) {
                state.currentDealStats.kingsAndJacksCardsTaken = [[], [], [], []];
            }
            if (!state.currentDealStats.queensCardsTaken) {
                state.currentDealStats.queensCardsTaken = [[], [], [], []];
            }

            // Ceza istatistiklerini ve alınan kartları löveyi kazanan winnerIdx'e yaz
            for (const t of state.table) {
                const c = t.card;
                if (c.suit === 'H') {
                    state.currentDealStats.heartsTaken[winnerIdx]++;
                    state.currentDealStats.heartsCardsTaken[winnerIdx].push({ suit: c.suit, rank: c.rank });
                    if (c.rank === 13) {
                        state.currentDealStats.rifkiTakenBy = winnerIdx;
                    }
                }
                if ((c.suit === 'H' || c.suit === 'D' || c.suit === 'S' || c.suit === 'C') && (c.rank === 13 || c.rank === 11)) {
                    state.currentDealStats.kingsAndJacksTaken[winnerIdx]++;
                    state.currentDealStats.kingsAndJacksCardsTaken[winnerIdx].push({ suit: c.suit, rank: c.rank });
                }
                if (c.rank === 12) {
                    state.currentDealStats.queensTaken[winnerIdx]++;
                    state.currentDealStats.queensCardsTaken[winnerIdx].push({ suit: c.suit, rank: c.rank });
                }
            }

            state.currentDealStats.heartsCardsTaken[winnerIdx].sort((a, b) => b.rank - a.rank);
            state.currentDealStats.kingsAndJacksCardsTaken[winnerIdx].sort((a, b) => b.rank - a.rank);
            state.currentDealStats.queensCardsTaken[winnerIdx].sort((a, b) => b.rank - a.rank);

            if (state.trickNumber === 12 || state.trickNumber === 13) {
                state.currentDealStats.lastTwoTricksTakers.push(winnerIdx);
            }

            state.lastCompletedTrick = {
                id: Date.now() + Math.random(),
                trickNumber: state.trickNumber,
                cards: state.table.map(t => ({ playerIndex: t.playerIndex, card: { suit: t.card.suit, rank: t.card.rank } })),
                winnerIndex: winnerIdx
            };
            state.table = [];
            state.trickNumber++;

            // Gerçek Türk King erken el bitirme kuralları (Rıfkı, Kız Almaz, Erkek Almaz, Kupa Almaz)
            const totalQueens = Object.values(state.currentDealStats.queensTaken).reduce((a, b) => a + b, 0);
            const totalKingsAndJacks = Object.values(state.currentDealStats.kingsAndJacksTaken).reduce((a, b) => a + b, 0);
            const totalHearts = Object.values(state.currentDealStats.heartsTaken).reduce((a, b) => a + b, 0);

            if (state.currentContract === 'RIFKI' && state.currentDealStats.rifkiTakenBy !== null) {
                KingEngine.finalizeDeal(state);
            } else if (state.currentContract === 'KIZ_ALMAZ' && totalQueens === 4) {
                KingEngine.finalizeDeal(state);
            } else if (state.currentContract === 'ERKEK_ALMAZ' && totalKingsAndJacks === 8) {
                KingEngine.finalizeDeal(state);
            } else if (state.currentContract === 'KUPA_ALMAZ' && totalHearts === 13) {
                KingEngine.finalizeDeal(state);
            } else if (state.trickNumber > 13) {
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
        const table = state.table;
        const hand = state.hands[botIndex];

        if (contract === 'KOZ') {
            if (table.length === 0) {
                // Koz oyununda ilk çıkışta en yüksek / güçlü kartı oyna
                const highCards = legal.filter(c => c.rank >= 11).sort((a, b) => b.rank - a.rank);
                if (highCards.length > 0) return highCards[0];
                return [...legal].sort((a, b) => b.rank - a.rank)[0];
            } else {
                const leadSuit = table[0].card.suit;
                const trumpSuit = state.trumpSuit;
                let maxRank = 0;
                let winningSuit = leadSuit;

                for (const t of table) {
                    if (t.card.suit === trumpSuit && winningSuit !== trumpSuit) {
                        winningSuit = trumpSuit;
                        maxRank = t.card.rank;
                    } else if (t.card.suit === winningSuit && t.card.rank > maxRank) {
                        maxRank = t.card.rank;
                    }
                }

                // Geçebilen en ekonomik (en küçük kazanan) kartı bul
                const beaters = legal.filter(c => {
                    if (winningSuit === trumpSuit) {
                        return c.suit === trumpSuit && c.rank > maxRank;
                    } else {
                        if (c.suit === trumpSuit) return true;
                        return c.suit === winningSuit && c.rank > maxRank;
                    }
                });

                if (beaters.length > 0) {
                    beaters.sort((a, b) => a.rank - b.rank);
                    return beaters[0];
                } else {
                    // Geçemiyorsa en küçük çöp kartını at
                    const sortedLegal = [...legal].sort((a, b) => a.rank - b.rank);
                    return sortedLegal[0];
                }
            }
        } else {
            // CEZA OYUNLARI USTA SEVİYE BOT (EL_ALMAZ, KUPA_ALMAZ, ERKEK_ALMAZ, KIZ_ALMAZ, RIFKI, SON_IKI)
            if (table.length === 0) {
                // a) İlk kart çıkarken: As (14) veya Papaz (13) gibi yüksek kartları ASLA çekme. En güvenli/en küçük kartı oyna.
                const safeCards = legal.filter(c => c.rank <= 10);
                if (safeCards.length > 0) {
                    safeCards.sort((a, b) => a.rank - b.rank);
                    return safeCards[0];
                }
                const sortedLegal = [...legal].sort((a, b) => a.rank - b.rank);
                return sortedLegal[0];
            } else {
                const leadSuit = table[0].card.suit;
                const hasLeadSuit = legal.some(c => c.suit === leadSuit);

                if (hasLeadSuit) {
                    // b) Renk takip ederken: Masadaki leadSuit kartlarının en yüksek rankını (maxLeadRank) bul.
                    let maxLeadRank = 0;
                    for (const t of table) {
                        if (t.card.suit === leadSuit && t.card.rank > maxLeadRank) {
                            maxLeadRank = t.card.rank;
                        }
                    }

                    const suitCards = legal.filter(c => c.suit === leadSuit);
                    // maxLeadRank'tan küçük veya eşit kartlar (underplay)
                    const underplayCards = suitCards.filter(c => c.rank <= maxLeadRank);

                    if (underplayCards.length > 0) {
                        // underplay: maxLeadRank'ı geçmeyen en büyük kartı oyna (böylece yüksek karttan kurtulursun ama löve almazsın)
                        underplayCards.sort((a, b) => b.rank - a.rank);
                        return underplayCards[0];
                    } else {
                        // Tüm kartlar maxLeadRank'tan büyükse
                        suitCards.sort((a, b) => a.rank - b.rank);
                        if (table.length === 3) {
                            // Son oyuncuysan en yüksek kartını atabilirsin (löve almak zorundaysan ceza yükünden kurtul veya en az zararla at)
                            return suitCards[suitCards.length - 1];
                        } else {
                            // Ara oyuncuysan en küçük kazananı oyna
                            return suitCards[0];
                        }
                    }
                } else {
                    // c) Açılan renkten elinde YOKSA (void / defos): Masadaki en tehlikeli ceza kartını derhal boşalt!
                    // Öncelik: RIFKI'da ♥K (H-13), KIZ_ALMAZ'da en büyük Kız (Q-12), ERKEK_ALMAZ'da K/J (13/11), KUPA_ALMAZ'da en büyük Kupa (H), EL_ALMAZ/SON_IKI'de eldeki en yüksek ranklı kart (14, 13, 12...).
                    if (contract === 'RIFKI') {
                        const rifkiKing = legal.find(c => c.suit === 'H' && c.rank === 13);
                        if (rifkiKing) return rifkiKing;
                    } else if (contract === 'KIZ_ALMAZ') {
                        const queen = legal.find(c => c.rank === 12);
                        if (queen) return queen;
                    } else if (contract === 'ERKEK_ALMAZ') {
                        const kj = legal.find(c => c.rank === 13 || c.rank === 11);
                        if (kj) return kj;
                    } else if (contract === 'KUPA_ALMAZ') {
                        const heart = legal.find(c => c.suit === 'H');
                        if (heart) return heart;
                    }

                    // Genel defos: Eldeki en tehlikeli/yüksek kartı (As, Papaz vb.) boşalt
                    const sortedLegal = [...legal].sort((a, b) => b.rank - a.rank);
                    return sortedLegal[0];
                }
            }
        }
    },

    getSmartHint: (state, playerIndex) => {
        const legal = KingEngine.getLegalMoves(state, playerIndex);
        if (legal.length === 0) return { card: null, message: "Hamle yapılamıyor." };

        const contract = state.currentContract;
        const card = (contract === 'KOZ') ? legal[0] : legal[legal.length - 1];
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
