// Pronsoft King — UI Controller & Game Loop & Navigation (Phase 12)
"use strict";

let gameState = null;
let soundEnabled = true;
let botDelay = 450; // ms
let showingCompletedTrick = false;
let gameGeneration = 0;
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
    isOnlineMode = false;
    showScreen('lobby-screen');
};

window.startSingleGameMode = function(totalDeals = 20) {
    showScreen('king-table');
    startNewGame(totalDeals);
};

window.startNewGame = function(totalDeals = 20) {
    gameGeneration++;
    showingCompletedTrick = false;
    closeModal('new-game-modal');
    closeModal('summary-modal');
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

    const pChoice = gameState.playerChoices[0];
    if (quotaTracker) {
        quotaTracker.innerText = `Kalan Haklarınız — Ceza: ${pChoice.penaltiesRemaining}, Koz: ${pChoice.trumpsRemaining}`;
    }
    if (recommendation) {
        const recCode = KingEngine.recommendContract(gameState, 0);
        recommendation.innerText = `Öneri: ${KingEngine.CONTRACT_NAMES[recCode] || recCode}`;
    }

    const avail = KingEngine.getAvailableContracts(gameState, 0);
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

    if (handPreview && gameState.hands && gameState.hands[0]) {
        const hand = gameState.hands[0];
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
    const success = KingEngine.applyContract(gameState, contractCode);
    if (!success) {
        showToast("Geçersiz kontrat seçimi!");
        return;
    }
    closeModal('contract-modal');
    showToast(`Kontrat seçildi: ${KingEngine.CONTRACT_NAMES[contractCode] || contractCode}`, true);
    renderGame();
    checkBotTurn();
};

function runBotContractSelection() {
    if (!gameState || gameState.phase !== 'CONTRACT_SELECTION') return;
    
    const botIdx = gameState.selectorIndex;
    const chosenContract = KingEngine.chooseBotContract(gameState, botIdx);
    KingEngine.applyContract(gameState, chosenContract);
    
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

function renderGame() {
    if (!gameState) return;

    const currentDealNum = gameState.dealNumber || gameState.currentDeal || 1;
    const totalDealsNum = gameState.totalDeals || 20;

    // Üst durum çubuğu
    document.getElementById('status-deal').innerText = `El: ${currentDealNum}/${totalDealsNum}`;
    document.getElementById('status-contract').innerText = `Kontrat: ${gameState.currentContract ? (KingEngine.CONTRACT_NAMES[gameState.currentContract] || gameState.currentContract) : 'Seçiliyor'}`;
    
    let trumpText = '-';
    if (gameState.currentContract && gameState.currentContract.startsWith('KOZ_')) {
        const suitChar = gameState.currentContract.split('_')[1];
        trumpText = suitToSymbol(suitChar === 'SPADE' ? 'S' : suitChar === 'HEART' ? 'H' : suitChar === 'DIAMOND' ? 'D' : 'C');
    }
    document.getElementById('status-trump').innerText = `Koz: ${trumpText}`;

    const turnNames = gameState.players || ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
    const activeTurnIdx = (typeof gameState.currentPlayer === 'number') ? gameState.currentPlayer : (typeof gameState.currentTurn === 'number' ? gameState.currentTurn : 0);
    const activePlayerName = turnNames[activeTurnIdx] || turnNames[0] || '-';
    document.getElementById('status-turn').innerText = `Sıra: ${activePlayerName}`;

    // Puanlar ve Löveler
    const scores = gameState.scores || [0, 0, 0, 0];
    document.getElementById('score-you').innerText = scores[0];
    document.getElementById('score-west').innerText = scores[1];
    document.getElementById('score-north').innerText = scores[2];
    document.getElementById('score-east').innerText = scores[3];

    const currentDealStats = gameState.currentDealStats || { tricksTaken: [0, 0, 0, 0], heartsTaken: [0, 0, 0, 0], kingsAndJacksTaken: [0, 0, 0, 0], queensTaken: [0, 0, 0, 0], rifkiTakenBy: null, lastTwoTricksTakers: [] };
    const tricksTaken = gameState.tricksTaken || currentDealStats.tricksTaken || [0, 0, 0, 0];
    document.getElementById('you-tricks').innerText = tricksTaken[0];
    document.getElementById('west-tricks').innerText = tricksTaken[1];
    document.getElementById('north-tricks').innerText = tricksTaken[2];
    document.getElementById('east-tricks').innerText = tricksTaken[3];

    // Bot el kart sayıları
    const hands = gameState.hands || [[], [], [], []];
    document.getElementById('west-count').innerText = `${(hands[1] || []).length} Kart`;
    document.getElementById('north-count').innerText = `${(hands[2] || []).length} Kart`;
    document.getElementById('east-count').innerText = `${(hands[3] || []).length} Kart`;

    // Oyuncu eli
    const handContainer = document.getElementById('player-hand');
    handContainer.innerHTML = '';
    
    const playerHand = hands[0] || [];
    const legalMoves = (gameState.phase === 'PLAYING' && activeTurnIdx === 0) ? KingEngine.getLegalMoves(gameState, 0) : [];

    playerHand.forEach((card) => {
        const cardEl = document.createElement('div');
        const isRed = (card.suit === 'H' || card.suit === 'D');
        cardEl.className = `card ${isRed ? 'red' : 'black'}`;
        cardEl.dataset.suit = card.suit;
        cardEl.dataset.rank = card.rank;

        const isLegal = legalMoves.some(m => m.suit === card.suit && m.rank === card.rank);
        const mySeat = isOnlineMode ? onlinePlayerSeat : 0;
        const turnCheckVal = (typeof gameState.currentPlayer === 'number') ? gameState.currentPlayer : gameState.currentTurn;
        const isMyTurn = (gameState.phase === 'PLAYING' && turnCheckVal === mySeat && !showingCompletedTrick);

        if (isMyTurn) {
            if (isLegal) {
                cardEl.classList.add('legal');
                cardEl.onclick = () => playHumanCard(card);
            } else {
                cardEl.classList.add('illegal');
                cardEl.onclick = () => showToast("Bu kartı bu elde oynayamazsınız (kural ihlali).");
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

    // Masa löve alanı (Trick Area)
    const trickArea = document.getElementById('trick-area');
    trickArea.innerHTML = '';

    if (gameState.table) {
        gameState.table.forEach(entry => {
            const card = entry.card;
            const isRed = (card.suit === 'H' || card.suit === 'D');
            const trickCardEl = document.createElement('div');
            trickCardEl.className = `trick-card ${isRed ? 'red' : 'black'}`;

            // Pozisyon ataması (0: Siz, 1: Batı, 2: Kuzey, 3: Doğu)
            const diff = (entry.playerIndex - 0 + 4) % 4;
            let posClass = 'pos-south';
            if (diff === 1) posClass = 'pos-west';
            else if (diff === 2) posClass = 'pos-north';
            else if (diff === 3) posClass = 'pos-east';

            trickCardEl.classList.add(posClass);

            const sym = suitToSymbol(card.suit);
            const rStr = rankToString(card.rank);
            trickCardEl.innerHTML = `
                <div style="font-size:0.75rem;">${rStr}${sym}</div>
                <div style="font-size:1.2rem; text-align:center;">${sym}</div>
                <div style="font-size:0.75rem; text-align:right; transform:rotate(180deg);">${rStr}${sym}</div>
            `;
            trickArea.appendChild(trickCardEl);
        });
    }
}

function onPlayerCardClick(card) {
    playHumanCard(card);
}

function playHumanCard(card) {
    if (!isOnlineMode && showingCompletedTrick) return;
    if (gameState.phase !== 'PLAYING') return;
    const mySeat = isOnlineMode ? onlinePlayerSeat : 0;
    const turnVal = (typeof gameState.currentPlayer === 'number') ? gameState.currentPlayer : gameState.currentTurn;
    if (turnVal !== mySeat) return;

    playSound('card');
    if (isOnlineMode) {
        sendWsMessage('PLAY_CARD', { roomId: onlineRoomCode, card: { suit: card.suit, rank: card.rank } });
    } else {
        const res = KingEngine.playCard(gameState, 0, card);
        if (!res.success) {
            showToast(res.message || "Geçersiz hamle!");
            return;
        }

        renderGame();

        if (gameState.table.length === 0) {
            showingCompletedTrick = true;
            renderGame();
            handleTrickEnd();
        } else {
            checkBotTurn();
        }
    }
}

function checkBotTurn() {
    if (!gameState || gameState.phase !== 'PLAYING' || showingCompletedTrick) return;
    if (gameState.currentTurn === 0) return;

    const botIdx = gameState.currentTurn;
    setTimeout(() => {
        if (!gameState || gameState.phase !== 'PLAYING' || gameState.currentTurn !== botIdx) return;

        const chosenCard = KingEngine.chooseBotCard(gameState, botIdx);

        if (chosenCard) {
            playSound('card');
            KingEngine.playCard(gameState, botIdx, chosenCard);
            renderGame();

            if (gameState.table.length === 0) {
                showingCompletedTrick = true;
                renderGame();
                handleTrickEnd();
            } else {
                checkBotTurn();
            }
        }
    }, botDelay);
}

function handleTrickEnd() {
    playSound('trick');
    const displayDuration = botDelay === 200 ? 200 : 650;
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
    document.getElementById('table-score-you').innerText = gameState.scores[0];
    document.getElementById('table-score-west').innerText = gameState.scores[1];
    document.getElementById('table-score-north').innerText = gameState.scores[2];
    document.getElementById('table-score-east').innerText = gameState.scores[3];
}

window.openModal = function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        if (modalId === 'contract-modal') {
            updateContractModalInfo();
        } else if (modalId === 'scorecard-modal') {
            updateScoreTableModal();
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
// WEBSOCKET & ONLINE MULTIPLAYER (Phase 11)
// ==========================================
let wsClient = null;
let onlineRoomCode = null;
let isOnlineMode = false;
let onlinePlayerSeat = 0;

function getWebSocketUrl() {
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    return proto + location.host;
}

window.connectOnlineWebSocket = function() {
    if (wsClient && wsClient.readyState === WebSocket.OPEN) return wsClient;
    try {
        wsClient = new WebSocket(getWebSocketUrl());
        wsClient.onopen = () => console.log("WebSocket bağlantısı başarılı.");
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
        };
    } catch (e) {
        console.error("WS bağlantı kurulamadı:", e);
    }
    return wsClient;
};

function sendWsMessage(type, payload = {}) {
    const client = connectOnlineWebSocket();
    if (client && client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify({ type, ...payload }));
    } else {
        setTimeout(() => {
            if (client && client.readyState === WebSocket.OPEN) {
                client.send(JSON.stringify({ type, ...payload }));
            } else {
                showToast("Sunucuya bağlanılamadı.");
            }
        }, 800);
    }
}

window.createOnlineRoom = function() {
    const nickname = document.getElementById('online-nickname').value.trim() || currentPlayerName;
    sendWsMessage('CREATE_ROOM', { nickname });
};

window.joinOnlineRoom = function() {
    const code = document.getElementById('room-code-input').value.trim().toUpperCase();
    const nickname = document.getElementById('online-nickname').value.trim() || currentPlayerName;
    if (!code) {
        showToast("Lütfen geçerli bir oda kodu girin.");
        return;
    }
    sendWsMessage('JOIN_ROOM', { roomId: code, nickname });
};

window.leaveOnlineRoom = function() {
    if (onlineRoomCode) {
        sendWsMessage('LEAVE_ROOM', { roomId: onlineRoomCode });
    }
    onlineRoomCode = null;
    isOnlineMode = false;
    localStorage.removeItem('king_online_session');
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
            if (gameState && gameState.table && gameState.table.length > 0) {
                showingCompletedTrick = false;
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
            } else {
                closeModal('online-modal');
                showScreen('king-table');
                renderGame();
                if (gameState.phase === 'CONTRACT_SELECTION' && gameState.selectorIndex === onlinePlayerSeat) {
                    openModal('contract-modal');
                    updateContractModalInfo();
                } else if (gameState.phase === 'DEAL_END') {
                    openDealSummary();
                } else if (gameState.phase === 'GAME_END') {
                    openGameEndSummary();
                }
            }
            break;

        case 'ERROR':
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
        const occupantName = isOccupied ? (p.nickname || `Oyuncu ${i+1}`) : 'Boş Koltuk (Bot)';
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
    if (!gameState || gameState.currentTurn !== 0 || gameState.phase !== 'PLAYING') {
        showToast("Şu anda sıra sizde değil veya oyun oynanmıyor.");
        return;
    }
    const hint = KingEngine.getSmartHint(gameState, 0);
    if (hint && hint.card) {
        showToast(`💡 İpucu: ${hint.message} (${rankToString(hint.card.rank)}${symbolForSuit(hint.card.suit)})`, true);
    } else {
        showToast("Geçerli hamle bulunamadı.");
    }
};

function symbolForSuit(suit) {
    return suitToSymbol(suit);
}

// Sayfa yüklendiğinde başlangıç ekranı (#auth-screen) gösterilir
window.addEventListener('DOMContentLoaded', () => {
    showScreen('auth-screen');
});
