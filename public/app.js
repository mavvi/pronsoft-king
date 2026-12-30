// Pronsoft King — UI Controller & Game Loop & Navigation (Phase 12)
"use strict";

let gameState = null;
let soundEnabled = true;
let botDelay = 450; // ms
let showingCompletedTrick = false;
let gameGeneration = 0;
let lastDisplayedTrickId = null;
let lastShownAlertId = null;
let pendingRifkiRedealCallback = null;
let onlineTrickTimer = null;
let currentPlayerName = "Siz";
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playSound(type) {
    if (!soundEnabled) return;
    try {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.type = 'sine';
        osc.frequency.setValueAtTime(type === 'card' ? 440 : type === 'trick' ? 660 : 880, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.12);
    } catch (e) {
        // AudioContext browser restrictions handled gracefully
    }
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    const btn = document.getElementById('sound-toggle');
    if (btn) btn.innerText = `Ses: ${soundEnabled ? 'Açık' : 'Kapalı'}`;
}

window.toggleSpeed = function() {
    botDelay = botDelay === 450 ? 200 : 450;
    const btn = document.getElementById('speed-toggle');
    if (btn) btn.innerText = `Hız: ${botDelay === 200 ? 'Hızlı' : 'Normal'}`;
};

window.toggleColorDeck = function() {
    const table = document.getElementById('king-table');
    if (table) table.classList.toggle('four-color-deck');
};

function showToast(message, isSuccess = false) {
    let toast = document.getElementById('toast-message');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'toast-message';
        document.body.appendChild(toast);
    }
    toast.innerText = message;
    toast.className = isSuccess ? 'success' : '';
    toast.style.display = 'block';
    setTimeout(() => {
        toast.style.display = 'none';
    }, 3500);
}

function rankToString(rank) {
    if (rank === 14) return 'A';
    if (rank === 13) return 'K';
    if (rank === 12) return 'Q';
    if (rank === 11) return 'J';
    return rank.toString();
}

function suitToSymbol(suit) {
    switch(suit) {
        case 'S': return '♠';
        case 'H': return '♥';
        case 'D': return '♦';
        case 'C': return '♣';
        default: return '';
    }
}

function suitToName(suit) {
    switch(suit) {
        case 'S': return 'Maça';
        case 'H': return 'Kupa';
        case 'D': return 'Karo';
        case 'C': return 'Sinek';
        default: return '';
    }
}

function getActivePlayerIndex() {
    if (!gameState) return 0;
    return (typeof gameState.currentPlayer === 'number') ? gameState.currentPlayer : gameState.currentTurn;
}

function getMySeatIndex() {
    return isOnlineMode ? onlinePlayerSeat : 0;
}

function showRifkiRedealWarning(alertObj, onContinue) {
    if (!alertObj) return;
    showToast(alertObj.message, false);
    const msgEl = document.getElementById('rifki-redeal-message');
    if (msgEl) msgEl.innerText = alertObj.message;
    pendingRifkiRedealCallback = typeof onContinue === 'function' ? onContinue : null;
    openModal('rifki-redeal-modal');
}

window.acknowledgeRifkiRedeal = function() {
    closeModal('rifki-redeal-modal');
    const cb = pendingRifkiRedealCallback;
    pendingRifkiRedealCallback = null;
    if (cb) cb();
};

// ==========================================
// EKRAN GEÇİŞLERİ (#auth-screen, #lobby-screen, #king-table)
// ==========================================
window.showScreen = function(screenId) {
    const screens = ['auth-screen', 'lobby-screen', 'king-table'];
    screens.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.style.display = (id === screenId) ? (id === 'king-table' ? 'flex' : 'flex') : 'none';
        }
    });
};

window.handleGoogleLogin = function() {
    if (typeof window.GOOGLE_CLIENT_ID !== 'undefined' && window.GOOGLE_CLIENT_ID && typeof google !== 'undefined' && google.accounts && google.accounts.id) {
        try {
            google.accounts.id.initialize({
                client_id: window.GOOGLE_CLIENT_ID,
                callback: handleGoogleCredential
            });
            google.accounts.id.prompt();
            return;
        } catch (e) {
            console.error("Google Identity Services error:", e);
        }
    }

    // Fallback if GOOGLE_CLIENT_ID is not set or not loaded
    const nameInput = document.getElementById('player-nickname-input');
    currentPlayerName = nameInput && nameInput.value.trim() ? nameInput.value.trim() : 'Google Oyuncusu';
    localStorage.setItem('king_user', JSON.stringify({ name: currentPlayerName, provider: 'google' }));
    showToast(`Google ile giriş yapıldı: ${currentPlayerName} (Hızlı Akış)`, true);
    initLobby();
};

function handleGoogleCredential(response) {
    if (!response || !response.credential) {
        showToast("Google kimlik doğrulama başarısız oldu.", false);
        return;
    }
    try {
        const base64Url = response.credential.split('.')[1];
        const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
        const jsonPayload = decodeURIComponent(atob(base64).split('').map(function(c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
        const profile = JSON.parse(jsonPayload);
        currentPlayerName = profile.name || profile.email || 'Google Oyuncusu';
        localStorage.setItem('king_user', JSON.stringify({ name: currentPlayerName, provider: 'google', picture: profile.picture }));
        if (profile.picture) {
            const avatarEl = document.getElementById('lobby-avatar');
            if (avatarEl) {
                avatarEl.innerHTML = `<img src="${profile.picture}" alt="Avatar" style="width:36px; height:36px; border-radius:50%; object-fit:cover; vertical-align:middle;">`;
            }
        }
        showToast(`Hoş geldiniz, ${currentPlayerName}!`, true);
        initLobby();
    } catch (e) {
        console.error("JWT decode error:", e);
        const nameInput = document.getElementById('player-nickname-input');
        currentPlayerName = nameInput && nameInput.value.trim() ? nameInput.value.trim() : 'Google Oyuncusu';
        localStorage.setItem('king_user', JSON.stringify({ name: currentPlayerName, provider: 'google' }));
        showToast(`Google hesabı ile bağlanıldı: ${currentPlayerName}`, true);
        initLobby();
    }
}

window.handleGuestLogin = function() {
    const nameInput = document.getElementById('player-nickname-input');
    currentPlayerName = nameInput && nameInput.value.trim() ? nameInput.value.trim() : 'Misafir Oyuncu';
    localStorage.setItem('king_user', JSON.stringify({ name: currentPlayerName, provider: 'guest' }));
    showToast(`Misafir olarak giriş yapıldı: ${currentPlayerName}`, true);
    initLobby();
};

window.handleLogout = function() {
    localStorage.removeItem('king_user');
    localStorage.removeItem('king_online_session');
    showToast("Hesaptan çıkış yapıldı.");
    showScreen('auth-screen');
};

function initLobby() {
    const nameEl = document.getElementById('lobby-player-name');
    if (nameEl) nameEl.innerText = currentPlayerName;
    const onlineNick = document.getElementById('online-nickname');
    if (onlineNick) onlineNick.value = currentPlayerName;
    showScreen('lobby-screen');
}

window.returnToLobby = function() {
    if (isOnlineMode && onlineRoomCode) {
        leaveOnlineRoom();
    } else {
        isOnlineMode = false;
    }
    showScreen('lobby-screen');
};

window.startSingleGameMode = function(totalDeals = 20) {
    showScreen('king-table');
    startNewGame(totalDeals);
};

window.startNewGame = function(totalDeals = 20) {
    gameGeneration++;
    showingCompletedTrick = false;
    lastDisplayedTrickId = null;
    lastShownAlertId = null;
    pendingRifkiRedealCallback = null;
    if (onlineTrickTimer) {
        clearTimeout(onlineTrickTimer);
        onlineTrickTimer = null;
    }
    closeModal('new-game-modal');
    closeModal('summary-modal');
    closeModal('rifki-redeal-modal');
    gameState = KingEngine.createInitialGameState(totalDeals);
    
    // Oyuncu adını gameState içine kaydet
    if (gameState.players && gameState.players.length > 0) {
        gameState.players[0] = currentPlayerName;
    }

    KingEngine.startNewDeal(gameState);
    window.gameState = gameState;

    // Oyuncu alanı başlığını güncelle
    const displayNameEl = document.getElementById('player-display-name');
    if (displayNameEl) displayNameEl.innerText = `${currentPlayerName} (Siz)`;

    renderGame();

    if (gameState.selectorIndex === 0) {
        openModal('contract-modal');
        updateContractModalInfo();
    } else {
        runBotContractSelection();
    }
};

function updateContractModalInfo() {
    const quotaTracker = document.getElementById('quota-tracker');
    const recommendation = document.getElementById('ai-recommendation');
    const handPreview = document.getElementById('contract-hand-preview');
    if (!gameState) return;

    const mySeat = getMySeatIndex();
    const pChoice = gameState.playerChoices[mySeat] || gameState.playerChoices[0];
    if (quotaTracker && pChoice) {
        quotaTracker.innerText = `Kalan Haklarınız — Ceza: ${pChoice.penaltiesRemaining}, Koz: ${pChoice.trumpsRemaining}`;
    }
    if (recommendation) {
        const recCode = KingEngine.recommendContract(gameState, mySeat);
        recommendation.innerText = `Öneri: ${KingEngine.CONTRACT_NAMES[recCode] || recCode}`;
    }

    const avail = KingEngine.getAvailableContracts(gameState, mySeat);
    const allContractCodes = [
        'EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI',
        'KOZ_SPADE', 'KOZ_HEART', 'KOZ_DIAMOND', 'KOZ_CLUB'
    ];

    allContractCodes.forEach(code => {
        const btn = document.getElementById(`btn-${code}`);
        if (btn) {
            const isAvailable = avail.includes(code);
            btn.disabled = !isAvailable;
            btn.style.opacity = isAvailable ? '1' : '0.4';
            btn.style.cursor = isAvailable ? 'pointer' : 'not-allowed';
        }
    });

    if (handPreview && gameState.hands && gameState.hands[mySeat]) {
        const hand = gameState.hands[mySeat];
        const suits = { S: [], H: [], D: [], C: [] };
        hand.forEach(c => {
            if (suits[c.suit]) suits[c.suit].push(c);
        });
        Object.keys(suits).forEach(s => {
            suits[s].sort((a, b) => b.rank - a.rank);
        });

        let previewHtml = '<strong>Elindeki Kartlar:</strong><div style="display:flex; justify-content:space-around; margin-top:5px; flex-wrap:wrap; gap:10px;">';
        ['S', 'H', 'D', 'C'].forEach(s => {
            const sym = suitToSymbol(s);
            const cardList = suits[s].map(c => rankToString(c.rank)).join(' ');
            const isRedSuit = (s === 'H' || s === 'D');
            const colorStyle = isRedSuit ? 'color: #ff6b6b;' : 'color: #fff;';
            previewHtml += `<div style="${colorStyle}">${sym}: ${cardList || 'Yok'}</div>`;
        });
        previewHtml += '</div>';
        handPreview.innerHTML = previewHtml;
    }
}

window.selectContract = function(contractCode) {
    if (!gameState) return;
    if (isOnlineMode) {
        closeModal('contract-modal');
        sendWsMessage('SELECT_CONTRACT', { roomId: onlineRoomCode, contract: contractCode });
        return;
    }

    const success = KingEngine.applyContract(gameState, contractCode);
    if (!success) {
        showToast("Geçersiz kontrat seçimi!");
        return;
    }

    closeModal('contract-modal');

    if (gameState.lastAlert && gameState.lastAlert.type === 'RIFKI_REDEAL' && gameState.phase === 'CONTRACT_SELECTION') {
        renderGame();
        showRifkiRedealWarning(gameState.lastAlert, () => {
            openModal('contract-modal');
            updateContractModalInfo();
        });
        return;
    }

    showToast(`Kontrat seçildi: ${KingEngine.CONTRACT_NAMES[contractCode] || contractCode}`, true);
    renderGame();
    checkBotTurn();
};

function runBotContractSelection() {
    if (!gameState || gameState.phase !== 'CONTRACT_SELECTION') return;
    
    const botIdx = gameState.selectorIndex;
    const chosenContract = KingEngine.chooseBotContract(gameState, botIdx);
    KingEngine.applyContract(gameState, chosenContract);

    if (gameState.lastAlert && gameState.lastAlert.type === 'RIFKI_REDEAL' && gameState.phase === 'CONTRACT_SELECTION') {
        renderGame();
        showRifkiRedealWarning(gameState.lastAlert, () => {
            setTimeout(runBotContractSelection, botDelay);
        });
        return;
    }
    
    showToast(`${gameState.players[botIdx]} kontrat seçti: ${KingEngine.CONTRACT_NAMES[chosenContract] || chosenContract}`);
    renderGame();

    if (gameState.phase === 'CONTRACT_SELECTION') {
        if (gameState.selectorIndex === 0) {
            openModal('contract-modal');
            updateContractModalInfo();
        } else {
            setTimeout(runBotContractSelection, botDelay);
        }
    } else {
        checkBotTurn();
    }
}

function formatMiniCardChip(card) {
    const isRed = (card.suit === 'H' || card.suit === 'D');
    const sym = suitToSymbol(card.suit);
    const rStr = rankToString(card.rank);
    return `<span class="mini-card-chip ${isRed ? 'red' : 'black'}" data-suit="${card.suit}">${sym}${rStr}</span>`;
}

function renderPenaltyCardsUI(mySeat, seatMap) {
    const tracker = document.getElementById('penalty-tracker');
    const takenIds = ['you-taken-cards', 'west-taken-cards', 'north-taken-cards', 'east-taken-cards'];
    const clearAllTaken = () => {
        takenIds.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = '';
        });
    };

    if (!gameState || !gameState.currentDealStats) {
        if (tracker) tracker.style.display = 'none';
        clearAllTaken();
        return;
    }

    const contract = gameState.currentContract;
    const stats = gameState.currentDealStats;
    const players = gameState.players || ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];

    // Rıfkı için özel canlı takip
    if (contract === 'RIFKI') {
        clearAllTaken();
        const rifkiTakenBy = stats.rifkiTakenBy;
        const hasRifki = typeof rifkiTakenBy === 'number';
        if (hasRifki) {
            const seatToEl = {
                [seatMap.south]: 'you-taken-cards',
                [seatMap.west]: 'west-taken-cards',
                [seatMap.north]: 'north-taken-cards',
                [seatMap.east]: 'east-taken-cards'
            };
            const el = document.getElementById(seatToEl[rifkiTakenBy]);
            if (el) el.innerHTML = formatMiniCardChip({ suit: 'H', rank: 13 });
        }
        if (tracker) {
            const statusHtml = hasRifki
                ? `<span class="remaining-cards-group"><span class="remaining-cards-label">Alındı:</span> <strong>${escapeHtml(players[rifkiTakenBy] || ('Oyuncu ' + (rifkiTakenBy + 1)))}</strong> ${formatMiniCardChip({ suit: 'H', rank: 13 })}</span>`
                : `<span class="remaining-cards-group"><span class="remaining-cards-label">Kalan:</span> ${formatMiniCardChip({ suit: 'H', rank: 13 })} <span style="color:#eee;">Henüz çıkmadı</span></span>`;
            tracker.innerHTML = `<span class="penalty-tracker-title">Rıfkı Takibi (♥K)</span><div class="penalty-tracker-players">${statusHtml}</div>`;
            tracker.style.display = 'flex';
        }
        return;
    }

    let label = null;
    let totalExpected = 0;
    let cardsBySeat = null;
    let expectedCards = null;
    let remainingLabel = null;

    if (contract === 'KUPA_ALMAZ') {
        label = 'Alınan Kupalar';
        totalExpected = 13;
        cardsBySeat = stats.heartsCardsTaken || [[], [], [], []];
    } else if (contract === 'KIZ_ALMAZ') {
        label = 'Alınan Kızlar';
        totalExpected = 4;
        cardsBySeat = stats.queensCardsTaken || [[], [], [], []];
        expectedCards = ['S', 'H', 'D', 'C'].map(s => ({ suit: s, rank: 12 }));
        remainingLabel = 'Kalan Kızlar';
    } else if (contract === 'ERKEK_ALMAZ') {
        label = 'Alınan Erkekler (K/J)';
        totalExpected = 8;
        cardsBySeat = stats.kingsAndJacksCardsTaken || [[], [], [], []];
        expectedCards = ['S', 'H', 'D', 'C'].flatMap(s => [{ suit: s, rank: 13 }, { suit: s, rank: 11 }]);
        remainingLabel = 'Kalan Erkekler';
    }

    if (!label || !cardsBySeat) {
        if (tracker) tracker.style.display = 'none';
        clearAllTaken();
        return;
    }

    const seatElMap = [
        { seat: seatMap.south, elId: 'you-taken-cards' },
        { seat: seatMap.west, elId: 'west-taken-cards' },
        { seat: seatMap.north, elId: 'north-taken-cards' },
        { seat: seatMap.east, elId: 'east-taken-cards' }
    ];

    seatElMap.forEach(({ seat, elId }) => {
        const el = document.getElementById(elId);
        if (!el) return;
        const cards = cardsBySeat[seat] || [];
        el.innerHTML = cards.length > 0 ? cards.map(formatMiniCardChip).join('') : '';
    });

    if (tracker) {
        const allTaken = cardsBySeat.flatMap(arr => arr || []);
        const totalTaken = allTaken.length;
        const remaining = Math.max(0, totalExpected - totalTaken);
        let remainingHtml = '';
        if (expectedCards && remainingLabel) {
            const takenSet = new Set(allTaken.map(c => `${c.suit}-${c.rank}`));
            const leftCards = expectedCards.filter(c => !takenSet.has(`${c.suit}-${c.rank}`));
            const chips = leftCards.length > 0 ? leftCards.map(formatMiniCardChip).join('') : '<span style="color:#51cf66;">Hepsi çıktı</span>';
            remainingHtml = `<span class="remaining-cards-group"><span class="remaining-cards-label">${remainingLabel}:</span> ${chips}</span>`;
        }
        let groupsHtml = '';
        for (let i = 0; i < 4; i++) {
            const seatIdx = (mySeat + i) % 4;
            const cards = cardsBySeat[seatIdx] || [];
            const name = escapeHtml(players[seatIdx] || `Oyuncu ${seatIdx + 1}`);
            const chips = cards.length > 0 ? cards.map(formatMiniCardChip).join('') : '<span style="color:#888;">-</span>';
            groupsHtml += `<span class="penalty-player-group"><span class="penalty-player-name">${name}:</span> ${chips}</span>`;
        }
        tracker.innerHTML = `<span class="penalty-tracker-title">${label} (${totalTaken}/${totalExpected} — Kalan: ${remaining})</span><div class="penalty-tracker-players">${remainingHtml}${groupsHtml}</div>`;
        tracker.style.display = 'flex';
    }
}

function renderGame() {
    if (!gameState) return;

    const currentDealNum = gameState.dealNumber || gameState.currentDeal || 1;
    const totalDealsNum = gameState.totalDeals || 20;
    const mySeat = getMySeatIndex();
    const seatMap = {
        south: mySeat,
        west: (mySeat + 1) % 4,
        north: (mySeat + 2) % 4,
        east: (mySeat + 3) % 4
    };

    // Üst durum çubuğu
    document.getElementById('status-deal').innerText = `El: ${currentDealNum}/${totalDealsNum}`;
    let contractLabel = 'Seçiliyor';
    if (gameState.currentContract === 'KOZ' && gameState.trumpSuit) {
        contractLabel = `${suitToName(gameState.trumpSuit)} Koz`;
    } else if (gameState.currentContract) {
        contractLabel = KingEngine.CONTRACT_NAMES[gameState.currentContract] || gameState.currentContract;
    }
    document.getElementById('status-contract').innerText = `Kontrat: ${contractLabel}`;

    let trumpText = 'Koz: -';
    if (gameState.currentContract === 'KOZ' && gameState.trumpSuit) {
        trumpText = `Koz: ${suitToSymbol(gameState.trumpSuit)} ${suitToName(gameState.trumpSuit)} (${gameState.trumpBroken ? 'Çıktı' : 'Çıkmadı'})`;
    } else if (gameState.currentContract === 'KUPA_ALMAZ' || gameState.currentContract === 'RIFKI') {
        trumpText = `Kupa: ${gameState.heartsBroken ? 'Çıktı' : 'Çıkmadı'}`;
    }
    document.getElementById('status-trump').innerText = trumpText;

    const turnNames = gameState.players || ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
    const activeTurnIdx = getActivePlayerIndex();
    const activePlayerName = turnNames[activeTurnIdx] || turnNames[0] || '-';
    document.getElementById('status-turn').innerText = `Sıra: ${activePlayerName}`;

    // Oyuncu adlarını koltuklara göre güncelle
    const displayNameEl = document.getElementById('player-display-name');
    if (displayNameEl) displayNameEl.innerText = `${turnNames[seatMap.south] || currentPlayerName} (Siz)`;
    const westNameEl = document.querySelector('#bot-west .bot-name');
    if (westNameEl) westNameEl.innerText = turnNames[seatMap.west] || 'Bot Batı';
    const northNameEl = document.querySelector('#bot-north .bot-name');
    if (northNameEl) northNameEl.innerText = turnNames[seatMap.north] || 'Bot Kuzey';
    const eastNameEl = document.querySelector('#bot-east .bot-name');
    if (eastNameEl) eastNameEl.innerText = turnNames[seatMap.east] || 'Bot Doğu';

    // Aktif sıra vurgusu
    const panelIds = [
        { id: 'player-section', seat: seatMap.south },
        { id: 'bot-west', seat: seatMap.west },
        { id: 'bot-north', seat: seatMap.north },
        { id: 'bot-east', seat: seatMap.east }
    ];
    panelIds.forEach(({ id, seat }) => {
        const el = document.getElementById(id);
        if (el) {
            el.classList.toggle('active-turn', gameState.phase === 'PLAYING' && !showingCompletedTrick && activeTurnIdx === seat);
        }
    });

    // Puanlar ve Löveler
    const scores = gameState.scores || [0, 0, 0, 0];
    document.getElementById('score-you').innerText = scores[seatMap.south];
    document.getElementById('score-west').innerText = scores[seatMap.west];
    document.getElementById('score-north').innerText = scores[seatMap.north];
    document.getElementById('score-east').innerText = scores[seatMap.east];

    const currentDealStats = gameState.currentDealStats || { tricksTaken: [0, 0, 0, 0], heartsTaken: [0, 0, 0, 0], kingsAndJacksTaken: [0, 0, 0, 0], queensTaken: [0, 0, 0, 0], rifkiTakenBy: null, lastTwoTricksTakers: [] };
    const tricksTaken = gameState.tricksTaken || currentDealStats.tricksTaken || [0, 0, 0, 0];
    document.getElementById('you-tricks').innerText = tricksTaken[seatMap.south];
    document.getElementById('west-tricks').innerText = tricksTaken[seatMap.west];
    document.getElementById('north-tricks').innerText = tricksTaken[seatMap.north];
    document.getElementById('east-tricks').innerText = tricksTaken[seatMap.east];

    // Bot el kart sayıları
    const hands = gameState.hands || [[], [], [], []];
    document.getElementById('west-count').innerText = `${(hands[seatMap.west] || []).length} Kart`;
    document.getElementById('north-count').innerText = `${(hands[seatMap.north] || []).length} Kart`;
    document.getElementById('east-count').innerText = `${(hands[seatMap.east] || []).length} Kart`;

    // Canlı ceza kartları (Kupa Almaz / Kız Almaz / Erkek Almaz)
    renderPenaltyCardsUI(mySeat, seatMap);

    // Oyuncu eli
    const handContainer = document.getElementById('player-hand');
    handContainer.innerHTML = '';
    
    const playerHand = hands[mySeat] || [];
    const legalMoves = (gameState.phase === 'PLAYING' && activeTurnIdx === mySeat && !showingCompletedTrick) ? KingEngine.getLegalMoves(gameState, mySeat) : [];

    playerHand.forEach((card) => {
        if (!card || card.hidden) return;
        const cardEl = document.createElement('div');
        const isRed = (card.suit === 'H' || card.suit === 'D');
        cardEl.className = `card ${isRed ? 'red' : 'black'}`;
        cardEl.dataset.suit = card.suit;
        cardEl.dataset.rank = card.rank;

        const isLegal = legalMoves.some(m => m.suit === card.suit && m.rank === card.rank);
        const isMyTurn = (gameState.phase === 'PLAYING' && activeTurnIdx === mySeat && !showingCompletedTrick);

        if (isMyTurn) {
            if (isLegal) {
                cardEl.classList.add('legal');
                cardEl.onclick = () => playHumanCard(card);
            } else {
                cardEl.classList.add('illegal');
                cardEl.onclick = () => showToast(KingEngine.explainIllegalMove(gameState, mySeat, card) || "Bu kartı bu elde oynayamazsınız (kural ihlali).");
            }
        }

        const sym = suitToSymbol(card.suit);
        const rStr = rankToString(card.rank);
        cardEl.innerHTML = `
            <div class="card-top">${rStr}<br>${sym}</div>
            <div class="card-center">${sym}</div>
            <div class="card-bottom">${rStr}<br>${sym}</div>
        `;
        handContainer.appendChild(cardEl);
    });

    // Masa löve alanı (Trick Area) — Son oyuncunun attığı kart dahil tüm 4 kartı göster
    const trickArea = document.getElementById('trick-area');
    trickArea.innerHTML = '';

    const cardsToShow = (showingCompletedTrick && gameState.lastCompletedTrick && Array.isArray(gameState.lastCompletedTrick.cards))
        ? gameState.lastCompletedTrick.cards
        : (gameState.table || []);

    cardsToShow.forEach(entry => {
        const card = entry.card;
        if (!card) return;
        const isRed = (card.suit === 'H' || card.suit === 'D');
        const trickCardEl = document.createElement('div');
        trickCardEl.className = `trick-card ${isRed ? 'red' : 'black'}`;
        trickCardEl.dataset.suit = card.suit;

        const diff = (entry.playerIndex - mySeat + 4) % 4;
        let posClass = 'pos-south';
        if (diff === 1) posClass = 'pos-west';
        else if (diff === 2) posClass = 'pos-north';
        else if (diff === 3) posClass = 'pos-east';

        trickCardEl.classList.add(posClass);
        if (showingCompletedTrick && gameState.lastCompletedTrick && entry.playerIndex === gameState.lastCompletedTrick.winnerIndex) {
            trickCardEl.classList.add('trick-winner');
        }

        const sym = suitToSymbol(card.suit);
        const rStr = rankToString(card.rank);
        trickCardEl.innerHTML = `
            <div style="font-size:0.75rem;">${rStr}${sym}</div>
            <div style="font-size:1.2rem; text-align:center;">${sym}</div>
            <div style="font-size:0.75rem; text-align:right; transform:rotate(180deg);">${rStr}${sym}</div>
        `;
        trickArea.appendChild(trickCardEl);
    });

    const actionBanner = document.getElementById('action-banner');
    if (actionBanner) {
        if (showingCompletedTrick && gameState.lastCompletedTrick) {
            const wName = turnNames[gameState.lastCompletedTrick.winnerIndex] || `Oyuncu ${gameState.lastCompletedTrick.winnerIndex + 1}`;
            actionBanner.innerText = `🏆 Kazanan: ${wName}`;
            actionBanner.style.display = 'block';
        } else {
            actionBanner.style.display = 'none';
        }
    }
}

function onPlayerCardClick(card) {
    playHumanCard(card);
}

function playHumanCard(card) {
    if (isOnlineMode) {
        playSound('card');
        sendWsMessage('PLAY_CARD', { roomId: onlineRoomCode, card: { suit: card.suit, rank: card.rank } });
        return;
    }
    if (showingCompletedTrick) return;
    if (gameState.phase !== 'PLAYING') return;
    const mySeat = 0;
    const turnVal = (typeof gameState.currentPlayer === 'number') ? gameState.currentPlayer : gameState.currentTurn;
    if (turnVal !== mySeat) return;

    playSound('card');
    const res = KingEngine.playCard(gameState, 0, card);
    if (!res.success) {
        showToast(res.message || "Geçersiz hamle!");
        return;
    }

    renderGame();

    if (gameState.table.length === 0 && gameState.lastCompletedTrick) {
        showingCompletedTrick = true;
        renderGame();
        handleTrickEnd();
    } else {
        checkBotTurn();
    }
}

function checkBotTurn() {
    if (!gameState || gameState.phase !== 'PLAYING' || showingCompletedTrick) return;
    const activeIdx = getActivePlayerIndex();
    if (activeIdx === 0) return;

    const botIdx = activeIdx;
    const gen = gameGeneration;
    setTimeout(() => {
        if (gen !== gameGeneration) return;
        if (!gameState || gameState.phase !== 'PLAYING' || showingCompletedTrick || getActivePlayerIndex() !== botIdx) return;

        const chosenCard = KingEngine.chooseBotCard(gameState, botIdx);

        if (chosenCard) {
            playSound('card');
            KingEngine.playCard(gameState, botIdx, chosenCard);

            if (gameState.table.length === 0 && gameState.lastCompletedTrick) {
                showingCompletedTrick = true;
                renderGame();
                handleTrickEnd();
            } else {
                renderGame();
                checkBotTurn();
            }
        }
    }, botDelay);
}

function handleTrickEnd() {
    playSound('trick');
    const displayDuration = botDelay === 200 ? 550 : 1200;
    const gen = gameGeneration;

    setTimeout(() => {
        if (gen !== gameGeneration) return;
        showingCompletedTrick = false;
        renderGame();
        if (gameState.phase === 'DEAL_END') {
            openDealSummary();
        } else if (gameState.phase === 'GAME_END') {
            openGameEndSummary();
        } else {
            checkBotTurn();
        }
    }, displayDuration);
}

function openDealSummary() {
    const lastHistory = gameState.history[gameState.history.length - 1];
    if (!lastHistory) return;

    openModal('summary-modal');
    document.getElementById('summary-title').innerText = `${lastHistory.dealNumber}. El Tamamlandı`;
    
    let html = `<p>Kontrat: <strong>${KingEngine.CONTRACT_NAMES[lastHistory.contract] || lastHistory.contract}</strong></p>`;
    html += `<table style="width:100%; margin-top:10px; border-collapse:collapse;">`;
    html += `<tr style="border-bottom:1px solid gold;"><th>Oyuncu</th><th>Bu El Puan</th><th>Toplam Puan</th></tr>`;
    for (let i = 0; i < 4; i++) {
        html += `<tr><td>${gameState.players[i]}</td><td style="color:${lastHistory.scores[i] < 0 ? '#ff6b6b' : '#51cf66'}">${lastHistory.scores[i]}</td><td style="font-weight:bold; color:gold;">${gameState.scores[i]}</td></tr>`;
    }
    html += `</table>`;

    document.getElementById('summary-body').innerHTML = html;
    updateScoreTableModal();
}

function openGameEndSummary() {
    openModal('summary-modal');
    document.getElementById('summary-title').innerText = `Oyun Sona Erdi! Şampiyon Belli Oldu`;

    let maxScore = Math.max(...gameState.scores);
    let winnerIdx = gameState.scores.indexOf(maxScore);

    let html = `<h3 style="color:gold;">Kazanan: ${gameState.players[winnerIdx]} (${maxScore} Puan)</h3>`;
    html += `<table style="width:100%; margin-top:10px; border-collapse:collapse;">`;
    html += `<tr style="border-bottom:1px solid gold;"><th>Oyuncu</th><th>Toplam Puan</th></tr>`;
    for (let i = 0; i < 4; i++) {
        html += `<tr><td>${gameState.players[i]}</td><td style="font-weight:bold; color:gold;">${gameState.scores[i]}</td></tr>`;
    }
    html += `</table>`;

    document.getElementById('summary-body').innerHTML = html;
    updateScoreTableModal();
}

window.nextDealOrRestart = function() {
    closeModal('summary-modal');
    if (isOnlineMode) {
        if (gameState && gameState.phase === 'GAME_END') {
            showScreen('lobby-screen');
            return;
        }
        sendWsMessage('NEXT_DEAL', { roomId: onlineRoomCode });
        return;
    }

    if (gameState.phase === 'GAME_END') {
        showScreen('lobby-screen');
        return;
    }

    KingEngine.startNewDeal(gameState);
    renderGame();

    if (gameState.selectorIndex === 0) {
        openModal('contract-modal');
        updateContractModalInfo();
    } else {
        runBotContractSelection();
    }
};

function updateScoreTableModal() {
    if (!gameState) return;
    const players = gameState.players || ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
    const scoreIds = ['table-score-you', 'table-score-west', 'table-score-north', 'table-score-east'];
    scoreIds.forEach((id, idx) => {
        const el = document.getElementById(id);
        if (el) {
            el.innerText = gameState.scores[idx];
            const nameCell = el.previousElementSibling;
            if (nameCell) nameCell.innerText = players[idx] || nameCell.innerText;
        }
    });

    const historyLog = document.getElementById('deal-history-log');
    if (historyLog) {
        if (!gameState.history || gameState.history.length === 0) {
            historyLog.innerHTML = '<strong>El Geçmişi:</strong> Henüz tamamlanan el yok.';
        } else {
            let html = '<strong>El Geçmişi:</strong><div style="margin-top:6px;">';
            gameState.history.forEach(h => {
                const cName = KingEngine.CONTRACT_NAMES[h.contract] || h.contract;
                const scoreSummary = h.scores.map((s, idx) => `${escapeHtml(players[idx] || ('O' + (idx + 1)))}: ${s > 0 ? '+' : ''}${s}`).join(' | ');
                html += `<div style="padding:2px 0; border-bottom:1px solid rgba(255,215,0,0.12);">${h.dealNumber}. El — <strong>${cName}</strong> (${scoreSummary})</div>`;
            });
            html += '</div>';
            historyLog.innerHTML = html;
        }
    }
}

window.openLastTrickModal = function() {
    if (!gameState || !gameState.lastCompletedTrick || !Array.isArray(gameState.lastCompletedTrick.cards) || gameState.lastCompletedTrick.cards.length === 0) {
        showToast("Henüz tamamlanan löve yok.");
        return;
    }
    const lt = gameState.lastCompletedTrick;
    const players = gameState.players || ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
    const mySeat = getMySeatIndex();

    const titleEl = document.getElementById('last-trick-title');
    if (titleEl) titleEl.innerText = `${lt.trickNumber}. Löve Özeti`;

    const winnerEl = document.getElementById('last-trick-winner');
    if (winnerEl) winnerEl.innerText = `🏆 Kazanan: ${players[lt.winnerIndex] || ('Oyuncu ' + (lt.winnerIndex + 1))}`;

    const board = document.getElementById('last-trick-board');
    if (board) {
        board.innerHTML = '';
        lt.cards.forEach(entry => {
            const card = entry.card;
            if (!card) return;
            const isRed = (card.suit === 'H' || card.suit === 'D');
            const diff = (entry.playerIndex - mySeat + 4) % 4;
            let posClass = 'pos-south';
            if (diff === 1) posClass = 'pos-west';
            else if (diff === 2) posClass = 'pos-north';
            else if (diff === 3) posClass = 'pos-east';

            const el = document.createElement('div');
            el.className = `trick-card ${isRed ? 'red' : 'black'} ${posClass}${entry.playerIndex === lt.winnerIndex ? ' trick-winner' : ''}`;
            el.dataset.suit = card.suit;
            const sym = suitToSymbol(card.suit);
            const rStr = rankToString(card.rank);
            const ownerName = escapeHtml(players[entry.playerIndex] || `O${entry.playerIndex + 1}`);
            el.innerHTML = `
                <div style="font-size:0.85rem; font-weight:bold;">${rStr}${sym}</div>
                <div style="font-size:1.3rem;">${sym}</div>
                <div class="trick-card-owner" title="${ownerName}">${ownerName}</div>
            `;
            board.appendChild(el);
        });
    }

    openModal('last-trick-modal');
};

function updateQuotasModal() {
    if (!gameState) return;
    const globalBar = document.getElementById('global-quotas-bar');
    const tbody = document.getElementById('quotas-table-body');
    const quotas = gameState.contractQuotas || {};
    const quotaKeys = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI', 'KOZ'];

    if (globalBar) {
        globalBar.innerHTML = quotaKeys.map(k => {
            const count = quotas[k] ?? 0;
            const name = KingEngine.CONTRACT_NAMES[k] || k;
            return `<span class="quota-pill${count <= 0 ? ' exhausted' : ''}">${name}: ${count}</span>`;
        }).join('');
    }

    if (tbody) {
        const players = gameState.players || ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
        const choices = gameState.playerChoices || [];
        tbody.innerHTML = players.map((pName, idx) => {
            const pc = choices[idx] || { penaltiesRemaining: 0, trumpsRemaining: 0, chosenContracts: [] };
            const chosenText = (pc.chosenContracts && pc.chosenContracts.length > 0)
                ? pc.chosenContracts.map(c => KingEngine.CONTRACT_NAMES[c] || c).join(', ')
                : 'Henüz yok';
            return `<tr style="border-bottom: 1px solid rgba(255,215,0,0.2);">
                <td style="padding:8px; font-weight:bold; color:gold;">${escapeHtml(pName)}</td>
                <td style="padding:8px;">${pc.penaltiesRemaining}</td>
                <td style="padding:8px;">${pc.trumpsRemaining}</td>
                <td style="padding:8px; text-align:left; font-size:0.82rem;">${escapeHtml(chosenText)}</td>
            </tr>`;
        }).join('');
    }
}

window.openModal = function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        if (modalId === 'contract-modal') {
            updateContractModalInfo();
        } else if (modalId === 'scorecard-modal') {
            updateScoreTableModal();
        } else if (modalId === 'quotas-modal') {
            updateQuotasModal();
        }
    }
};

window.closeModal = function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'none';
    }
};

// ==========================================
// WEBSOCKET & ONLINE MULTIPLAYER (Phase 11 + REJOIN_ROOM)
// ==========================================
let wsClient = null;
let onlineRoomCode = null;
let isOnlineMode = false;
let onlinePlayerSeat = 0;
let pendingWsQueue = [];
let reconnectTimer = null;

function saveOnlineSession(roomId, seatIndex, nickname) {
    try {
        if (!roomId || typeof seatIndex !== 'number') return;
        localStorage.setItem('king_online_session', JSON.stringify({
            roomId,
            seatIndex,
            nickname: nickname || currentPlayerName
        }));
    } catch (e) {}
}

function clearOnlineSession() {
    try {
        localStorage.removeItem('king_online_session');
    } catch (e) {}
}

function loadOnlineSession() {
    try {
        const raw = localStorage.getItem('king_online_session');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.roomId === 'string' && parsed.roomId && typeof parsed.seatIndex === 'number') {
            return parsed;
        }
        return null;
    } catch (e) {
        return null;
    }
}

function getWebSocketUrl() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return proto + location.host;
}

window.connectOnlineWebSocket = function() {
    if (wsClient && (wsClient.readyState === WebSocket.OPEN || wsClient.readyState === WebSocket.CONNECTING)) {
        return wsClient;
    }
    try {
        wsClient = new WebSocket(getWebSocketUrl());
        wsClient.onopen = () => {
            console.log("WebSocket bağlantısı başarılı.");
            if (reconnectTimer) {
                clearTimeout(reconnectTimer);
                reconnectTimer = null;
            }
            const queue = pendingWsQueue.splice(0, pendingWsQueue.length);
            let sentRejoin = false;
            queue.forEach(payload => {
                if (payload.type === 'REJOIN_ROOM') sentRejoin = true;
                wsClient.send(JSON.stringify(payload));
            });
            if (!sentRejoin && isOnlineMode && onlineRoomCode) {
                wsClient.send(JSON.stringify({
                    type: 'REJOIN_ROOM',
                    roomId: onlineRoomCode,
                    seatIndex: onlinePlayerSeat,
                    playerName: currentPlayerName
                }));
            }
        };
        wsClient.onmessage = (event) => {
            try {
                const msg = JSON.parse(event.data);
                handleServerMessage(msg);
            } catch (e) {
                console.error("WS mesaj ayrıştırma hatası:", e);
            }
        };
        wsClient.onerror = (err) => {
            console.error("WebSocket hatası:", err);
            showToast("Online sunucu bağlantı hatası!");
        };
        wsClient.onclose = () => {
            console.log("WebSocket kapandı.");
            wsClient = null;
            if (isOnlineMode && onlineRoomCode && !reconnectTimer) {
                reconnectTimer = setTimeout(() => {
                    reconnectTimer = null;
                    if (isOnlineMode && onlineRoomCode) {
                        connectOnlineWebSocket();
                    }
                }, 2000);
            }
        };
    } catch (e) {
        console.error("WS bağlantı kurulamadı:", e);
    }
    return wsClient;
};

function sendWsMessage(type, payload = {}) {
    const message = { type, ...payload };
    const client = connectOnlineWebSocket();
    if (client && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
    } else {
        pendingWsQueue.push(message);
    }
}

window.createOnlineRoom = function() {
    const nickname = document.getElementById('online-nickname').value.trim() || currentPlayerName;
    currentPlayerName = nickname;
    sendWsMessage('CREATE_ROOM', { nickname });
};

window.joinOnlineRoom = function() {
    const code = document.getElementById('room-code-input').value.trim().toUpperCase();
    const nickname = document.getElementById('online-nickname').value.trim() || currentPlayerName;
    currentPlayerName = nickname;
    if (!code) {
        showToast("Lütfen geçerli bir oda kodu girin.");
        return;
    }
    sendWsMessage('JOIN_ROOM', { roomId: code, nickname });
};

window.leaveOnlineRoom = function() {
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
    if (onlineRoomCode) {
        sendWsMessage('LEAVE_ROOM', { roomId: onlineRoomCode });
    }
    onlineRoomCode = null;
    isOnlineMode = false;
    clearOnlineSession();
    document.getElementById('online-view-main').style.display = 'block';
    document.getElementById('online-view-lobby').style.display = 'none';
    showToast("Odadan ayrıldınız.");
};

window.startOnlineGameAsHost = function() {
    if (onlineRoomCode) {
        sendWsMessage('START_GAME', { roomId: onlineRoomCode });
    }
};

function handleServerMessage(msg) {
    switch (msg.type) {
        case 'ROOM_CREATED':
        case 'ROOM_JOINED':
        case 'ROOM_UPDATE':
            onlineRoomCode = msg.roomCode;
            onlinePlayerSeat = msg.seatIndex !== undefined ? msg.seatIndex : 0;
            isOnlineMode = true;
            saveOnlineSession(onlineRoomCode, onlinePlayerSeat, currentPlayerName);
            document.getElementById('lobby-room-code-badge').innerText = onlineRoomCode;
            document.getElementById('online-view-main').style.display = 'none';
            document.getElementById('online-view-lobby').style.display = 'block';
            renderLobbySeats(msg.players || []);
            const hostControls = document.getElementById('host-controls');
            if (hostControls) {
                hostControls.style.display = (msg.status === 'WAITING') ? 'block' : 'none';
            }
            break;

        case 'CHAT_MESSAGE': {
            appendChatMessage(msg.sender, msg.text, msg.time);
            break;
        }

        case 'STATE_UPDATE':
            isOnlineMode = true;
            gameState = msg.gameState;
            window.gameState = gameState;
            if (typeof msg.seatIndex === 'number') {
                onlinePlayerSeat = msg.seatIndex;
            } else if (gameState && typeof gameState.seatIndex === 'number') {
                onlinePlayerSeat = gameState.seatIndex;
            }
            if (msg.room && msg.room.roomId) {
                onlineRoomCode = msg.room.roomId;
            }
            if (onlineRoomCode && (!gameState || gameState.phase !== 'GAME_END')) {
                saveOnlineSession(onlineRoomCode, onlinePlayerSeat, currentPlayerName);
            } else if (gameState && gameState.phase === 'GAME_END') {
                clearOnlineSession();
            }
            if (gameState && gameState.table && gameState.table.length > 0) {
                showingCompletedTrick = false;
                if (onlineTrickTimer) {
                    clearTimeout(onlineTrickTimer);
                    onlineTrickTimer = null;
                }
            }
            if (msg.room && msg.room.status === 'WAITING') {
                // Stay in waiting room, update seats
                onlineRoomCode = msg.room.roomId;
                document.getElementById('lobby-room-code-badge').innerText = onlineRoomCode;
                document.getElementById('online-view-main').style.display = 'none';
                document.getElementById('online-view-lobby').style.display = 'block';
                renderLobbySeats(msg.room.players || []);
                const hc = document.getElementById('host-controls');
                if (hc) hc.style.display = 'block';
                openModal('online-modal');
            } else {
                closeModal('online-modal');
                showScreen('king-table');

                // Rıfkı yeniden dağıtım uyarısı (online)
                if (gameState && gameState.lastAlert && gameState.lastAlert.type === 'RIFKI_REDEAL' && gameState.lastAlert.id !== lastShownAlertId) {
                    lastShownAlertId = gameState.lastAlert.id;
                    closeModal('contract-modal');
                    renderGame();
                    showRifkiRedealWarning(gameState.lastAlert, () => {
                        if (gameState && gameState.phase === 'CONTRACT_SELECTION' && gameState.selectorIndex === onlinePlayerSeat) {
                            openModal('contract-modal');
                            updateContractModalInfo();
                        }
                    });
                    break;
                }

                // Son oyuncunun attığı kağıdı ve kazananı kısa süre görünür tut (online)
                const completed = gameState && gameState.lastCompletedTrick;
                if (gameState && gameState.table && gameState.table.length === 0 && completed && completed.id && completed.id !== lastDisplayedTrickId) {
                    lastDisplayedTrickId = completed.id;
                    showingCompletedTrick = true;
                    renderGame();
                    playSound('trick');
                    if (onlineTrickTimer) clearTimeout(onlineTrickTimer);
                    onlineTrickTimer = setTimeout(() => {
                        onlineTrickTimer = null;
                        showingCompletedTrick = false;
                        renderGame();
                        if (gameState && gameState.phase === 'DEAL_END') {
                            openDealSummary();
                        } else if (gameState && gameState.phase === 'GAME_END') {
                            openGameEndSummary();
                        }
                    }, 1100);
                    break;
                }

                renderGame();
                if (gameState && gameState.phase === 'CONTRACT_SELECTION' && gameState.selectorIndex === onlinePlayerSeat) {
                    closeModal('online-modal');
                    openModal('contract-modal');
                    updateContractModalInfo();
                } else if (gameState && gameState.phase === 'DEAL_END' && !showingCompletedTrick) {
                    openDealSummary();
                } else if (gameState && gameState.phase === 'GAME_END' && !showingCompletedTrick) {
                    openGameEndSummary();
                }
            }
            break;

        case 'ERROR':
            if (msg.message && /Oda bulunamadı|Oyuncu koltuğu bulunamadı/i.test(msg.message)) {
                clearOnlineSession();
                isOnlineMode = false;
                onlineRoomCode = null;
                if (reconnectTimer) {
                    clearTimeout(reconnectTimer);
                    reconnectTimer = null;
                }
                const savedUser = (() => {
                    try { return JSON.parse(localStorage.getItem('king_user') || 'null'); } catch { return null; }
                })();
                showScreen(savedUser && savedUser.name ? 'lobby-screen' : 'auth-screen');
            }
            showToast(msg.message || 'Bir hata oluştu.');
            break;

        default:
            break;
    }
}

window.copyRoomCode = function() {
    if (!onlineRoomCode) return;
    navigator.clipboard.writeText(onlineRoomCode).then(() => {
        showToast("Oda kodu panoya kopyalandı!", true);
    }).catch(() => {
        showToast(`Oda kodu: ${onlineRoomCode}`);
    });
};

window.sendRoomChatMessage = function() {
    const input = document.getElementById('room-chat-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;
    sendWsMessage('CHAT_MESSAGE', { roomId: onlineRoomCode, text });
    input.value = '';
};

function appendChatMessage(sender, text, time) {
    const chatContainer = document.getElementById('room-chat-messages');
    if (!chatContainer) return;
    const div = document.createElement('div');
    div.style.marginBottom = '4px';
    div.innerHTML = `<span style="color: #aaa; font-size: 0.75rem;">[${time || ''}]</span> <strong style="color: gold;">${sender}:</strong> ${escapeHtml(text)}`;
    chatContainer.appendChild(div);
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function escapeHtml(str) {
    return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderLobbySeats(players) {
    const listContainer = document.getElementById('lobby-seats-list');
    if (!listContainer) return;
    let html = '';
    for (let i = 0; i < 4; i++) {
        const p = players[i];
        const isOccupied = !!p;
        const seatName = i === 0 ? 'Oda Kurucu' : `Oyuncu ${i+1}`;
        const occupantName = isOccupied ? (p.name || p.nickname || `Oyuncu ${i+1}`) : 'Boş Koltuk (Bot)';
        html += `
            <div style="background: rgba(0,20,10,0.6); border:1px solid ${isOccupied ? 'gold' : 'rgba(255,215,0,0.3)'}; padding:10px; border-radius:8px; text-align:center;">
                <div style="font-size:0.75rem; color:#aaa;">${seatName}</div>
                <div style="font-weight:bold; color:${isOccupied ? 'gold' : '#ccc'};">${occupantName}</div>
            </div>
        `;
    }
    listContainer.innerHTML = html;
}

// İpucu fonksiyonu
window.getHint = function() {
    const mySeat = getMySeatIndex();
    if (!gameState || getActivePlayerIndex() !== mySeat || gameState.phase !== 'PLAYING') {
        showToast("Şu anda sıra sizde değil veya oyun oynanmıyor.");
        return;
    }
    const hint = KingEngine.getSmartHint(gameState, mySeat);
    if (hint && hint.card) {
        showToast(`💡 İpucu: ${hint.message} (${rankToString(hint.card.rank)}${symbolForSuit(hint.card.suit)})`, true);
    } else {
        showToast("Geçerli hamle bulunamadı.");
    }
};

function symbolForSuit(suit) {
    return suitToSymbol(suit);
}

// Sayfa yüklendiğinde oturum ve varsa önceki online oda (REJOIN_ROOM) geri yüklenir
window.addEventListener('DOMContentLoaded', () => {
    let savedUser = null;
    try {
        savedUser = JSON.parse(localStorage.getItem('king_user') || 'null');
    } catch (e) {
        savedUser = null;
    }

    if (savedUser && savedUser.name) {
        currentPlayerName = savedUser.name;
        const nameInput = document.getElementById('player-nickname-input');
        if (nameInput) nameInput.value = currentPlayerName;
        if (savedUser.picture) {
            const avatarEl = document.getElementById('lobby-avatar');
            if (avatarEl) {
                avatarEl.innerHTML = `<img src="${savedUser.picture}" alt="Avatar" style="width:36px; height:36px; border-radius:50%; object-fit:cover; vertical-align:middle;">`;
            }
        }
        initLobby();
    } else {
        showScreen('auth-screen');
    }

    const savedSession = loadOnlineSession();
    if (savedSession) {
        onlineRoomCode = savedSession.roomId;
        onlinePlayerSeat = savedSession.seatIndex;
        isOnlineMode = true;
        showToast("Önceki online odaya yeniden bağlanılıyor...");
        sendWsMessage('REJOIN_ROOM', {
            roomId: savedSession.roomId,
            seatIndex: savedSession.seatIndex,
            playerName: savedSession.nickname || currentPlayerName
        });
    }
});
