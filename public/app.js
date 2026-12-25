// Pronsoft King — UI Controller & Game Loop (Studio Task D)
"use strict";

let gameState = null;
let soundEnabled = true;
let botDelay = 450; // ms
let showingCompletedTrick = false;
let gameGeneration = 0;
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

window.startNewGame = function(totalDeals = 20) {
    gameGeneration++;
    showingCompletedTrick = false;
    closeModal('new-game-modal');
    closeModal('summary-modal');
    gameState = KingEngine.createInitialGameState(totalDeals);
    KingEngine.startNewDeal(gameState);
    window.gameState = gameState;

    renderGame();

    if (gameState.selectorIndex === 0) {
        openModal('contract-modal');
        updateContractModalInfo();
    } else {
        // Bot kontrat seçecek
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

    // Available contracts array (e.g. ['EL_ALMAZ', ...])
    const avail = KingEngine.getAvailableContracts(gameState, 0);
    
    // All possible contract buttons to check and disable/enable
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

    // Populate hand preview by suits (♠, ♥, ♣, ♦) with red color for ♥ and ♦
    if (handPreview && gameState.hands && gameState.hands[0]) {
        const hand = gameState.hands[0];
        const suits = { S: [], H: [], D: [], C: [] };
        hand.forEach(c => {
            if (suits[c.suit]) suits[c.suit].push(c);
        });
        // Sort ranks descending
        Object.keys(suits).forEach(s => {
            suits[s].sort((a, b) => b.rank - a.rank);
        });

        let previewHtml = '<strong>Elindeki Kartlar:</strong><div style="display:flex; justify-content:space-around; margin-top:5px; flex-wrap:wrap; gap:10px;">';
        ['S', 'H', 'D', 'C'].forEach(s => {
            const sym = suitToSymbol(s);
            const cardList = suits[s].map(c => rankToString(c.rank)).join(' ');
            const isRedSuit = (s === 'H' || s === 'D');
            const colorStyle = isRedSuit ? 'color: #ff6b6b;' : 'color: #fff;';
            previewHtml += `<span style="${colorStyle}">${sym} (${suits[s].length}): ${cardList || 'Yok'}</span>`;
        });
        previewHtml += '</div>';
        handPreview.innerHTML = previewHtml;
    }
}

function runBotContractSelection() {
    if (!gameState || gameState.phase !== 'CONTRACT_SELECTION') return;
    const botIdx = gameState.selectorIndex;
    if (botIdx === 0) return; // İnsan

    const gen = gameGeneration;
    setTimeout(() => {
        if (gen !== gameGeneration) return;
        if (!gameState || gameState.phase !== 'CONTRACT_SELECTION') return;
        const chosen = KingEngine.chooseBotContract(gameState, botIdx);
        KingEngine.applyContract(gameState, chosen);
        showToast(`${gameState.players[botIdx]} kontrat seçti: ${KingEngine.CONTRACT_NAMES[chosen] || chosen}`, true);
        renderGame();
        checkBotTurn();
    }, botDelay);
}

window.selectContract = function(type) {
    if (!gameState) return;
    KingEngine.applyContract(gameState, type);
    closeModal('contract-modal');
    showToast(`Kontrat seçildi: ${KingEngine.CONTRACT_NAMES[type] || type}`, true);
    renderGame();
    checkBotTurn();
};

function renderGame() {
    if (!gameState) return;

    // Durum çubuğu
    document.getElementById('status-deal').innerText = `El: ${gameState.dealNumber}/${gameState.totalDeals}`;
    const contractText = gameState.currentContract ? (KingEngine.CONTRACT_NAMES[gameState.currentContract] || gameState.currentContract) : 'Seçiliyor';
    document.getElementById('status-contract').innerText = `Kontrat: ${contractText}`;
    
    let trumpText = '-';
    if (gameState.trumpSuit) {
        trumpText = suitToSymbol(gameState.trumpSuit);
    }
    document.getElementById('status-trump').innerText = `Koz: ${trumpText}`;

    const currentPlayerName = gameState.players[gameState.currentPlayer];
    document.getElementById('status-turn').innerText = `Sıra: ${currentPlayerName}`;

    // Puanlar ve löveler
    document.getElementById('score-you').innerText = gameState.scores[0];
    document.getElementById('score-west').innerText = gameState.scores[1];
    document.getElementById('score-north').innerText = gameState.scores[2];
    document.getElementById('score-east').innerText = gameState.scores[3];

    document.getElementById('you-tricks').innerText = gameState.tricksTaken[0];
    document.getElementById('west-tricks').innerText = gameState.tricksTaken[1];
    document.getElementById('north-tricks').innerText = gameState.tricksTaken[2];
    document.getElementById('east-tricks').innerText = gameState.tricksTaken[3];

    // Kart sayıları
    document.getElementById('west-count').innerText = `${gameState.hands[1].length} Kart`;
    document.getElementById('north-count').innerText = `${gameState.hands[2].length} Kart`;
    document.getElementById('east-count').innerText = `${gameState.hands[3].length} Kart`;

    // Aktif sıra vurgusu (bot panelleri)
    document.getElementById('bot-west').classList.toggle('active-turn', gameState.currentPlayer === 1);
    document.getElementById('bot-north').classList.toggle('active-turn', gameState.currentPlayer === 2);
    document.getElementById('bot-east').classList.toggle('active-turn', gameState.currentPlayer === 3);

    // Oyuncu eli ve hamle geçerliliği
    renderPlayerHand();

    // Yerdeki kartlar
    renderTrickArea();
}

function renderPlayerHand() {
    const handContainer = document.getElementById('player-hand');
    handContainer.innerHTML = '';

    if (!gameState || !gameState.hands[0]) return;

    const hand = gameState.hands[0];
    const legalMoves = (gameState.phase === 'PLAYING' && gameState.currentPlayer === 0 && !showingCompletedTrick) 
        ? KingEngine.getLegalMoves(gameState, 0) 
        : [];

    hand.forEach(card => {
        const cardEl = document.createElement('div');
        const isRed = (card.suit === 'H' || card.suit === 'D');
        const isLegal = legalMoves.some(c => c.suit === card.suit && c.rank === card.rank);
        const cardStr = `${card.suit}-${card.rank}`;

        cardEl.className = `card ${isRed ? 'red' : 'black'} ${isLegal ? 'legal' : 'illegal'}`;
        cardEl.setAttribute('data-card', cardStr);
        cardEl.setAttribute('data-legal', isLegal ? 'true' : 'false');

        const rankStr = rankToString(card.rank);
        const suitSym = suitToSymbol(card.suit);

        cardEl.innerHTML = `
            <div class="card-top">${rankStr} ${suitSym}</div>
            <div class="card-center">${suitSym}</div>
            <div class="card-bottom">${rankStr} ${suitSym}</div>
        `;

        cardEl.onclick = () => {
            if (showingCompletedTrick) return;
            if (gameState.phase !== 'PLAYING') return;
            if (gameState.currentPlayer !== 0) {
                showToast('Sıra sizde değil!');
                return;
            }

            if (!isLegal) {
                const explanation = KingEngine.explainIllegalMove(gameState, 0, card);
                showToast(explanation || 'Bu kart kurallara göre oynanamaz.');
                playSound('illegal');
                return;
            }

            playHumanCard(card);
        };

        handContainer.appendChild(cardEl);
    });
}

function renderTrickArea() {
    const trickArea = document.getElementById('trick-area');
    trickArea.innerHTML = '';

    if (!gameState) return;

    const cardsToShow = (showingCompletedTrick && gameState.table.length === 0 && gameState.lastCompletedTrick) 
        ? gameState.lastCompletedTrick.cards 
        : gameState.table;

    if (!cardsToShow) return;

    cardsToShow.forEach(item => {
        const card = item.card;
        const playerIdx = item.playerIndex;
        const isRed = (card.suit === 'H' || card.suit === 'D');
        const cardEl = document.createElement('div');

        // Pozisyon sınıfı
        let posClass = 'south';
        if (playerIdx === 1) posClass = 'west';
        else if (playerIdx === 2) posClass = 'north';
        else if (playerIdx === 3) posClass = 'east';

        let extraStyle = '';
        if (showingCompletedTrick && gameState.lastCompletedTrick && playerIdx === gameState.lastCompletedTrick.winnerIndex) {
            extraStyle = ' box-shadow: 0 0 16px gold, 0 0 25px orange; border: 2px solid gold; z-index: 10;';
        }

        cardEl.className = `table-card trick-card card ${posClass} ${isRed ? 'red' : 'black'}`;
        cardEl.setAttribute('data-card', `${card.suit}-${card.rank}`);
        if (extraStyle) cardEl.style.cssText += extraStyle;

        const rankStr = rankToString(card.rank);
        const suitSym = suitToSymbol(card.suit);

        cardEl.innerHTML = `
            <div class="card-top">${rankStr} ${suitSym}</div>
            <div class="card-center">${suitSym}</div>
            <div class="card-bottom">${rankStr} ${suitSym}</div>
        `;

        trickArea.appendChild(cardEl);
    });
}

function playHumanCard(card) {
    playSound('card');
    const res = KingEngine.playCard(gameState, 0, card);
    renderGame();

    if (gameState.table.length === 0) {
        showingCompletedTrick = true;
        renderGame();
        handleTrickEnd();
    } else {
        checkBotTurn();
    }
}

function checkBotTurn() {
    if (!gameState || gameState.phase !== 'PLAYING') return;
    if (gameState.currentPlayer === 0) return; // Sıra insan oyuncuda

    const gen = gameGeneration;
    setTimeout(() => {
        if (gen !== gameGeneration) return;
        if (!gameState || gameState.phase !== 'PLAYING') return;
        const botIdx = gameState.currentPlayer;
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
    
    // 4. kart oynandığında tabloyu tam dolu göster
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
        openModal('new-game-modal');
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

// Modal Yönetimi
window.openModal = function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        if (modalId === 'contract-modal') {
            updateContractModalInfo();
        } else if (modalId === 'score-modal') {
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

// Sayfa yüklendiğinde yeni oyun başlat
window.addEventListener('DOMContentLoaded', () => {
    startNewGame(20);
});
// İpucu fonksiyonu
window.getHint = function() {
    if (!gameState || gameState.currentTurn !== 0 || gameState.phase !== 'PLAYING') {
        showToast("Şu anda sıra sizde değil veya oyun oynanmıyor.");
        return;
    }
    const hint = KingEngine.getSmartHint(gameState, 0);
    if (hint && hint.card) {
        showToast(`💡 İpucu: ${hint.message} (${rankToString(hint.card.rank)}${suitToSymbol(hint.card.suit)})`, true);
        // İlgili kartı ekranda vurgula
        const cardEls = document.querySelectorAll('#player-hand .card');
        cardEls.forEach(el => {
            if (el.dataset.suit === hint.card.suit && parseInt(el.dataset.rank) === hint.card.rank) {
                el.style.transform = 'translateY(-15px)';
                el.style.boxShadow = '0 0 15px gold';
                setTimeout(() => {
                    el.style.transform = '';
                    el.style.boxShadow = '';
                }, 2000);
            }
        });
    } else {
        showToast("Geçerli hamle bulunamadı.");
    }
};
// Pronsoft King — WebSocket Client & Online Multiplayer Sync (Phase 11)
"use strict";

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
        
        wsClient.onopen = () => {
            console.log("WebSocket bağlantısı başarılı.");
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
            console.log("WebSocket bağlantısı kapandı.");
            if (isOnlineMode) {
                showToast("Sunucu bağlantısı koptu. Offline moda dönülüyor.");
                isOnlineMode = false;
            }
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
    const nickname = document.getElementById('online-nickname').value.trim() || 'Oyuncu';
    sendWsMessage('CREATE_ROOM', { nickname });
};

window.joinOnlineRoom = function() {
    const code = document.getElementById('room-code-input').value.trim().toUpperCase();
    const nickname = document.getElementById('online-nickname').value.trim() || 'Oyuncu';
    if (!code) {
        showToast("Lütfen geçerli bir oda kodu girin.");
        return;
    }
    sendWsMessage('JOIN_ROOM', { roomCode: code, nickname });
};

window.leaveOnlineRoom = function() {
    if (onlineRoomCode) {
        sendWsMessage('LEAVE_ROOM', { roomCode: onlineRoomCode });
    }
    onlineRoomCode = null;
    isOnlineMode = false;
    document.getElementById('online-view-main').style.display = 'block';
    document.getElementById('online-view-lobby').style.display = 'none';
    showToast("Odadan ayrıldınız.");
};

window.startOnlineGameAsHost = function() {
    if (onlineRoomCode) {
        sendWsMessage('START_GAME', { roomCode: onlineRoomCode });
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
            
            // Koltuk listesini güncelle
            renderLobbySeats(msg.players || []);
            
            // Eğer host ise ve oyun henüz başlamadıysa başlat butonunu göster
            const hostControls = document.getElementById('host-controls');
            if (hostControls) {
                const isHost = (msg.hostSeat === onlinePlayerSeat || msg.players[0]?.id === wsClient?.id);
                hostControls.style.display = (msg.status === 'WAITING') ? 'block' : 'none';
            }
            break;

        case 'STATE_UPDATE':
            isOnlineMode = true;
            gameState = msg.gameState;
            window.gameState = gameState;
            closeModal('online-modal');
            renderGame();
            if (gameState.phase === 'CONTRACT_SELECTION' && gameState.selectorIndex === onlinePlayerSeat) {
                openModal('contract-modal');
                updateContractModalInfo();
            } else if (gameState.phase === 'DEAL_END') {
                openDealSummary();
            } else if (gameState.phase === 'GAME_END') {
                openGameEndSummary();
            }
            break;

        case 'ERROR':
            showToast(msg.message || 'Bir hata oluştu.');
            break;

        default:
            console.log("Bilinmeyen mesaj türü:", msg.type);
            break;
    }
}

function renderLobbySeats(players) {
    const listContainer = document.getElementById('lobby-seats-list');
    if (!listContainer) return;
    
    let html = '';
    for (let i = 0; i < 4; i++) {
        const p = players[i];
        const isOccupied = !!p;
        const seatName = i === 0 ? 'Siz (Oda Kurucu)' : `Oyuncu ${i+1}`;
        const occupantName = isOccupied ? (p.nickname || `Oyuncu ${i+1}`) : 'Boş Koltuk (Bot)';
        
        html += `
            <div class="seat-card ${isOccupied ? 'occupied' : ''}">
                <div>
                    <div style="font-size:0.8rem; color:#aaa;">Koltuk ${i+1} (${seatName})</div>
                    <div class="seat-name">${occupantName}</div>
                </div>
                <div class="seat-status">${isOccupied ? 'Bağlı' : 'Bot'}</div>
            </div>
        `;
    }
    listContainer.innerHTML = html;
}
