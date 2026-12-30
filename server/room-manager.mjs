"use strict";

import '../public/king-engine.js';
const KingEngine = globalThis.KingEngine;

// In-memory room store: roomId -> roomObject
const rooms = new Map();

// Helper to generate a 6-character alphanumeric room code
function generateRoomCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    if (rooms.has(code)) return generateRoomCode();
    return code;
}

export function getRoom(roomId) {
    return rooms.get(roomId) || null;
}

export function getPublicRooms() {
    const list = [];
    for (const room of rooms.values()) {
        if (room.status === 'WAITING') {
            list.push({
                roomId: room.roomId,
                playerCount: room.players.length,
                totalDeals: room.totalDeals,
                hostName: room.players[0]?.name || 'Oyuncu 1'
            });
        }
    }
    return list;
}

export function nextDeal(roomId) {
    const room = rooms.get(roomId);
    if (!room || !room.gameState) throw new Error('Oyun durumu bulunamadı.');
    const gs = room.gameState;
    if (gs.phase !== 'DEAL_END') {
        throw new Error('Yeni ele geçmek için mevcut elin bitmesi gerekiyor.');
    }
    KingEngine.startNewDeal(gs);
    return room;
}

export function createRoom(hostClientId, playerName = 'Oyuncu 1', totalDeals = 20) {
    const roomId = generateRoomCode();
    const room = {
        roomId,
        hostClientId,
        totalDeals,
        status: 'WAITING', // WAITING, PLAYING, FINISHED
        players: [
            { clientId: hostClientId, name: playerName || 'Oyuncu 1', seatIndex: 0, connected: true, ws: null }
        ],
        gameState: null,
        botTimeout: null
    };
    rooms.set(roomId, room);
    return room;
}

export function joinRoom(roomId, clientId, playerName = 'Oyuncu') {
    const room = rooms.get(roomId);
    if (!room) {
        throw new Error('Oda bulunamadı.');
    }
    if (room.status !== 'WAITING') {
        throw new Error('Oyun zaten başladı.');
    }
    // Check if already in room
    const existing = room.players.find(p => p.clientId === clientId);
    if (existing) {
        existing.connected = true;
        return room;
    }
    if (room.players.length >= 4) {
        throw new Error('Oda dolu (Maksimum 4 oyuncu).');
    }

    const seatIndex = room.players.length;
    room.players.push({
        clientId,
        name: playerName || `Oyuncu ${seatIndex + 1}`,
        seatIndex,
        connected: true,
        ws: null
    });
    return room;
}

export function leaveRoom(clientId, broadcastCallback) {
    for (const [roomId, room] of rooms.entries()) {
        const pIndex = room.players.findIndex(p => p.clientId === clientId);
        if (pIndex !== -1) {
            const player = room.players[pIndex];
            player.connected = false;

            if (room.status === 'PLAYING' && !player.isBot) {
                if (player.disconnectTimeout) clearTimeout(player.disconnectTimeout);
                player.disconnectTimeout = setTimeout(() => {
                    if (!player.connected && room.status === 'PLAYING') {
                        player.isBot = true;
                        if (broadcastCallback) broadcastCallback(room);
                        processBotTurnsIfNeeded(room, broadcastCallback);
                    }
                }, 60000);
            }

            // If host left and others remain, transfer host
            if (player.clientId === room.hostClientId) {
                const activePlayer = room.players.find(p => p.connected);
                if (activePlayer) {
                    room.hostClientId = activePlayer.clientId;
                }
            }

            // If all disconnected, cleanup room after a short while or immediately
            const anyConnected = room.players.some(p => p.connected);
            if (!anyConnected && room.status === 'WAITING') {
                if (room.botTimeout) clearTimeout(room.botTimeout);
                rooms.delete(roomId);
            }
            return roomId;
        }
    }
    return null;
}

export function startRoomWithBots(roomId, hostClientId, totalDeals = 20) {
    const room = rooms.get(roomId);
    if (!room) throw new Error('Oda bulunamadı.');
    if (room.hostClientId !== hostClientId) throw new Error('Sadece oda kurucusu oyunu başlatabilir.');

    // Fill remaining seats with bots
    const botNames = ['Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
    let botIdx = 0;
    while (room.players.length < 4) {
        const seatIndex = room.players.length;
        room.players.push({
            clientId: `bot_${roomId}_${seatIndex}`,
            name: botNames[botIdx++] || `Bot ${seatIndex}`,
            seatIndex,
            connected: true,
            isBot: true,
            ws: null
        });
    }

    room.totalDeals = totalDeals;
    room.status = 'PLAYING';
    room.gameState = KingEngine.createInitialGameState(totalDeals);
    KingEngine.startNewDeal(room.gameState);

    // Update player names in gameState
    room.gameState.players = room.players.map(p => p.name);

    return room;
}

// Mask gameState for a specific player (hide other players' cards, send only cardCount)
export function getMaskedState(room, playerSeatIndex) {
    if (!room || !room.gameState) return null;
    const gs = room.gameState;
    
    // Deep clone or construct masked copy
    const masked = JSON.parse(JSON.stringify(gs));
    
    // Ensure all required fields are fully populated and never undefined
    masked.dealNumber = masked.dealNumber ?? 1;
    masked.totalDeals = masked.totalDeals ?? 20;
    masked.players = masked.players ?? ['Siz', 'Bot Batı', 'Bot Kuzey', 'Bot Doğu'];
    masked.currentPlayer = masked.currentPlayer ?? 0;
    masked.selectorIndex = masked.selectorIndex ?? 0;
    masked.hands = masked.hands ?? [[], [], [], []];
    masked.table = masked.table ?? [];
    masked.currentContract = masked.currentContract ?? null;
    masked.trumpSuit = masked.trumpSuit ?? null;
    masked.trumpBroken = !!masked.trumpBroken;
    masked.heartsBroken = !!masked.heartsBroken;
    masked.lastCompletedTrick = masked.lastCompletedTrick ?? null;
    masked.lastAlert = masked.lastAlert ?? null;
    masked.scores = masked.scores ?? [0, 0, 0, 0];
    masked.tricksTaken = masked.tricksTaken ?? [0, 0, 0, 0];
    masked.history = masked.history ?? [];
    masked.playerChoices = masked.playerChoices ?? [];
    masked.currentDealStats = masked.currentDealStats ?? {
        heartsTaken: [0, 0, 0, 0],
        heartsCardsTaken: [[], [], [], []],
        kingsAndJacksTaken: [0, 0, 0, 0],
        kingsAndJacksCardsTaken: [[], [], [], []],
        queensTaken: [0, 0, 0, 0],
        queensCardsTaken: [[], [], [], []],
        rifkiTakenBy: null,
        lastTwoTricksTakers: []
    };
    masked.currentDealStats.heartsCardsTaken = masked.currentDealStats.heartsCardsTaken ?? [[], [], [], []];
    masked.currentDealStats.kingsAndJacksCardsTaken = masked.currentDealStats.kingsAndJacksCardsTaken ?? [[], [], [], []];
    masked.currentDealStats.queensCardsTaken = masked.currentDealStats.queensCardsTaken ?? [[], [], [], []];

    // Mask hands
    if (masked.hands) {
        masked.hands = masked.hands.map((hand, idx) => {
            if (idx === playerSeatIndex) {
                return hand; // Full view for self
            } else {
                return hand.map(() => ({ hidden: true })); // Hide card details
            }
        });
    }
    
    // Also include player metadata and seat assignment
    masked.seatIndex = playerSeatIndex;
    masked.roomPlayers = room.players.map(p => ({
        seatIndex: p.seatIndex,
        name: p.name,
        isBot: !!p.isBot,
        connected: p.connected
    }));
    
    return masked;
}

export function handleSelectContract(roomId, playerSeatIndex, contractKey) {
    const room = rooms.get(roomId);
    if (!room || !room.gameState) throw new Error('Oyun durumu bulunamadı.');
    const gs = room.gameState;

    if (gs.phase !== 'CONTRACT_SELECTION') {
        throw new Error('Şu an kontrat seçimi aşamasında değil.');
    }
    if (gs.selectorIndex !== playerSeatIndex) {
        throw new Error('Sıra sizde değil.');
    }

    KingEngine.applyContract(gs, contractKey);
    return room;
}

export function handlePlayCard(roomId, playerSeatIndex, cardIndex, cardObj) {
    const room = rooms.get(roomId);
    if (!room || !room.gameState) throw new Error('Oyun durumu bulunamadı.');
    const gs = room.gameState;

    if (gs.phase !== 'PLAYING') {
        throw new Error('Şu an oyun oynama aşamasında değil.');
    }
    if (gs.currentPlayer !== playerSeatIndex) {
        throw new Error('Sıra sizde değil.');
    }

    let targetCard = null;
    if (cardObj && cardObj.suit && cardObj.rank !== undefined) {
        const normalizedSuit = String(cardObj.suit);
        const normalizedRank = Number(cardObj.rank);
        const hand = gs.hands[playerSeatIndex];
        const foundIndex = hand.findIndex(c => c.suit === normalizedSuit && c.rank === normalizedRank);
        if (foundIndex !== -1) {
            targetCard = hand[foundIndex];
            cardIndex = foundIndex;
        }
    }

    if (targetCard === null) {
        if (cardIndex !== undefined && cardIndex !== null && gs.hands[playerSeatIndex][cardIndex]) {
            targetCard = gs.hands[playerSeatIndex][cardIndex];
        } else {
            throw new Error('Geçersiz kart seçimi.');
        }
    }

    const legalMoves = KingEngine.getLegalMoves(gs, playerSeatIndex);
    const isLegal = legalMoves.some(m => m.suit === targetCard.suit && m.rank === targetCard.rank);
    if (!isLegal) {
        throw new Error('Bu kartı oynamak kurallara aykırı!');
    }

    const res = KingEngine.playCard(gs, playerSeatIndex, targetCard);
    if (!res.success) {
        throw new Error(res.message || 'Bu kartı oynamak kurallara aykırı!');
    }
    return room;
}

// Bot automation runner
export function processBotTurnsIfNeeded(room, broadcastCallback) {
    if (!room || !room.gameState || room.status !== 'PLAYING') return;
    const gs = room.gameState;

    if (gs.phase === 'GAME_END') {
        broadcastCallback(room);
        return;
    }

    // Check if current selector or current player is a bot
    let isBotTurn = false;
    let activeSeat = -1;

    if (gs.phase === 'CONTRACT_SELECTION') {
        activeSeat = gs.selectorIndex;
    } else if (gs.phase === 'PLAYING') {
        activeSeat = gs.currentPlayer;
    }

    const playerObj = room.players.find(p => p.seatIndex === activeSeat);
    if (playerObj && playerObj.isBot) {
        // Bot action delay
        if (room.botTimeout) clearTimeout(room.botTimeout);
        room.botTimeout = setTimeout(() => {
            try {
                if (gs.phase === 'CONTRACT_SELECTION') {
                    const botContract = KingEngine.chooseBotContract(gs, activeSeat);
                    KingEngine.applyContract(gs, botContract);
                } else if (gs.phase === 'PLAYING') {
                    const botCard = KingEngine.chooseBotCard(gs, activeSeat);
                    if (botCard) {
                        KingEngine.playCard(gs, activeSeat, botCard);
                    }
                }
                broadcastCallback(room);
                processBotTurnsIfNeeded(room, broadcastCallback);
            } catch (err) {
                console.error('Bot turn error:', err);
            }
        }, 500);
    }
}
