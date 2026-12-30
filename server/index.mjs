"use strict";

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
    createRoom,
    joinRoom,
    leaveRoom,
    startRoomWithBots,
    getRoom,
    getMaskedState,
    handleSelectContract,
    handlePlayCard,
    processBotTurnsIfNeeded,
    nextDeal,
    getPublicRooms
} from './room-manager.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const PORT = process.env.PORT || 3000;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml'
};

const clients = new Map(); // clientKey -> { socket, clientId, roomId, seatIndex }
const roomsMapRef = new Map(); // For broadcasting rooms if needed

// ---- Gelişmiş Loglama ve Hata Takip Sistemi ----
const DATA_DIR = path.join(__dirname, '..', 'data');
const LOGS_DIR = path.join(__dirname, '..', 'logs');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) {}
try { fs.mkdirSync(LOGS_DIR, { recursive: true }); } catch (e) {}

const logBuffer = []; // Son 200 kayıt bellekte
function logEvent(level, eventType, details) {
    const entry = {
        time: new Date().toISOString(),
        level: level || 'info',
        event: eventType || 'GENERAL',
        details: details || null
    };
    logBuffer.push(entry);
    if (logBuffer.length > 200) logBuffer.shift();

    const logLine = JSON.stringify(entry) + '\n';
    try {
        fs.appendFileSync(path.join(LOGS_DIR, 'king.log'), logLine);
        fs.appendFileSync(path.join(DATA_DIR, 'server.log'), logLine);
    } catch (e) {}

    if (level === 'error') {
        console.error(`[${entry.time}] [ERROR] [${entry.event}]`, details);
    } else {
        console.log(`[${entry.time}] [${entry.level.toUpperCase()}] [${entry.event}]`, details);
    }
}

const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (parsedUrl.pathname === '/api/logs') {
        const last100 = logBuffer.slice(-100);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify({ success: true, count: last100.length, logs: last100 }, null, 2));
        return;
    }

    let filePath = path.join(PUBLIC_DIR, req.url === '/' ? 'index.html' : req.url);
    
    if (!filePath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Erişim reddedildi.');
        return;
    }

    fs.stat(filePath, (err, stats) => {
        if (err || stats.isDirectory()) {
            filePath = path.join(PUBLIC_DIR, 'index.html');
        }

        fs.readFile(filePath, (readErr, data) => {
            if (readErr) {
                res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Dosya bulunamadı.');
                return;
            }

            const ext = path.extname(filePath).toLowerCase();
            const contentType = MIME_TYPES[ext] || 'application/octet-stream';
            res.writeHead(200, {
                'Content-Type': contentType,
                'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate'
            });
            res.end(data);
        });
    });
});

// Broadcast room state to all connected clients in a room
function broadcastRoomState(room) {
    if (!room) return;
    for (const client of clients.values()) {
        if (client.roomId === room.roomId) {
            const masked = getMaskedState(room, client.seatIndex);
            sendWsMessage(client.socket, {
                type: 'STATE_UPDATE',
                seatIndex: client.seatIndex,
                room: {
                    roomId: room.roomId,
                    status: room.status,
                    totalDeals: room.totalDeals,
                    players: room.players.map(p => ({ seatIndex: p.seatIndex, name: p.name, isBot: !!p.isBot, connected: p.connected }))
                },
                gameState: masked
            });
        }
    }
}

function broadcastChatMessage(roomId, sender, text) {
    const chatMsg = {
        type: 'CHAT_MESSAGE',
        sender,
        text,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    for (const client of clients.values()) {
        if (client.roomId === roomId) {
            sendWsMessage(client.socket, chatMsg);
        }
    }
}

function sendWsMessage(socket, obj) {
    if (!socket || !socket.writable) return;
    const jsonStr = JSON.stringify(obj);
    const payload = Buffer.from(jsonStr, 'utf8');
    const length = payload.length;

    let frameHeader;
    if (length <= 125) {
        frameHeader = Buffer.alloc(2);
        frameHeader[0] = 0x81; // FIN + Text frame
        frameHeader[1] = length;
    } else if (length <= 65535) {
        frameHeader = Buffer.alloc(4);
        frameHeader[0] = 0x81;
        frameHeader[1] = 126;
        frameHeader.writeUInt16BE(length, 2);
    } else {
        frameHeader = Buffer.alloc(10);
        frameHeader[0] = 0x81;
        frameHeader[1] = 127;
        frameHeader.writeBigUInt64BE(BigInt(length), 2);
    }

    socket.write(Buffer.concat([frameHeader, payload]));
}

server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws' && req.url !== '/') {
        socket.destroy();
        return;
    }

    const wsKey = req.headers['sec-websocket-key'];
    if (!wsKey) {
        socket.destroy();
        return;
    }

    const MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
    const acceptKey = crypto
        .createHash('sha1')
        .update(wsKey + MAGIC_GUID)
        .digest('base64');

    const responseHeaders = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n'
    ];
    socket.write(responseHeaders.join('\r\n'));

    const clientId = 'client_' + crypto.randomBytes(4).toString('hex');
    const clientKey = socket.remoteAddress + ':' + socket.remotePort + '_' + clientId;

    const client = {
        socket,
        clientId,
        roomId: null,
        seatIndex: null,
        buffer: Buffer.alloc(0)
    };
    clients.set(clientKey, client);

    socket.on('data', (chunk) => {
        client.buffer = Buffer.concat([client.buffer, chunk]);
        processClientBuffer(client);
    });

    socket.on('close', () => {
        if (client.roomId) {
            leaveRoom(client.clientId, (r) => {
                broadcastRoomState(r);
                broadcastRoomList();
            });
        }
        clients.delete(clientKey);
    });

    socket.on('error', () => {
        if (client.roomId) {
            leaveRoom(client.clientId, (r) => {
                broadcastRoomState(r);
                broadcastRoomList();
            });
        }
        clients.delete(clientKey);
    });
});

function processClientBuffer(client) {
    const buf = client.buffer;
    if (buf.length < 2) return;

    const firstByte = buf[0];
    const secondByte = buf[1];

    const fin = (firstByte & 0x80) !== 0;
    const opcode = firstByte & 0x0f;
    const masked = (secondByte & 0x80) !== 0;
    let payloadLen = secondByte & 0x7f;

    let dataStartIndex = 2;
    if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        dataStartIndex = 4;
    } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        dataStartIndex = 10;
    }

    let maskingKey = null;
    if (masked) {
        if (buf.length < dataStartIndex + 4) return;
        maskingKey = buf.slice(dataStartIndex, dataStartIndex + 4);
        dataStartIndex += 4;
    }

    if (buf.length < dataStartIndex + payloadLen) {
        // Incomplete frame, wait for more data
        return;
    }

    const payloadData = buf.slice(dataStartIndex, dataStartIndex + payloadLen);
    client.buffer = buf.slice(dataStartIndex + payloadLen); // Consume frame

    // Unmask if masked (client-to-server frames are always masked per RFC 6455)
    if (masked && maskingKey) {
        for (let i = 0; i < payloadData.length; i++) {
            payloadData[i] ^= maskingKey[i % 4];
        }
    }

    // Handle opcodes
    if (opcode === 0x8) {
        // Close frame
        client.socket.end();
        return;
    }
    if (opcode === 0x9) {
        // Ping -> Pong
        const pongHeader = Buffer.from([0x8a, 0x00]);
        client.socket.write(pongHeader);
        return;
    }
    if (opcode === 0x1) {
        // Text frame
        const textMessage = payloadData.toString('utf8');
        try {
            const msg = JSON.parse(textMessage);
            handleClientMessage(client, msg);
        } catch (e) {
            console.error('Invalid JSON message:', e);
        }
    }

    // Process any remaining frames in buffer
    if (client.buffer.length >= 2) {
        processClientBuffer(client);
    }
}

function handleClientMessage(client, msg) {
    const { type, roomId, playerName, nickname, totalDeals, visibility, contract, cardIndex, card, text, limit, message, stack, context } = msg;

    try {
        switch (type) {
            case 'CREATE_ROOM': {
                const roomName = playerName || nickname || 'Oyuncu 1';
                const room = createRoom(client.clientId, roomName, totalDeals || 20, visibility || 'private');
                client.roomId = room.roomId;
                client.seatIndex = 0;
                broadcastRoomState(room);
                broadcastRoomList();
                logEvent('info', 'CREATE_ROOM', { roomId: room.roomId, visibility: room.visibility, host: roomName });
                break;
            }
            case 'JOIN_ROOM': {
                const roomName = playerName || nickname || 'Oyuncu';
                const room = joinRoom(roomId, client.clientId, roomName);
                client.roomId = room.roomId;
                const playerEntry = room.players.find(p => p.clientId === client.clientId);
                client.seatIndex = playerEntry ? playerEntry.seatIndex : 0;
                broadcastRoomState(room);
                broadcastRoomList();
                logEvent('info', 'JOIN_ROOM', { roomId: room.roomId, playerName: roomName, seatIndex: client.seatIndex });
                break;
            }
            case 'LEAVE_ROOM': {
                if (client.roomId) {
                    const leftRoomId = client.roomId;
                    leaveRoom(client.clientId, (r) => {
                        broadcastRoomState(r);
                        broadcastRoomList();
                    });
                    const leftRoom = getRoom(leftRoomId);
                    if (leftRoom) broadcastRoomState(leftRoom);
                    client.roomId = null;
                    client.seatIndex = null;
                    broadcastRoomList();
                    logEvent('info', 'LEAVE_ROOM', { roomId: leftRoomId });
                }
                break;
            }
            case 'REJOIN_ROOM': {
                const { roomId, seatIndex, playerName } = msg;
                const room = getRoom(roomId);
                if (!room) throw new Error('Oda bulunamadı.');
                const player = room.players.find(p => p.seatIndex === seatIndex);
                if (!player) throw new Error('Oyuncu koltuğu bulunamadı.');

                client.roomId = room.roomId;
                client.seatIndex = seatIndex;
                player.clientId = client.clientId;
                player.connected = true;
                player.isBot = false;
                if (playerName || nickname) player.name = playerName || nickname;

                if (player.disconnectTimeout) {
                    clearTimeout(player.disconnectTimeout);
                    player.disconnectTimeout = null;
                }
                if (seatIndex === 0) room.hostClientId = client.clientId;

                broadcastRoomState(room);
                processBotTurnsIfNeeded(room, (r) => {
                    broadcastRoomState(r);
                });
                logEvent('info', 'REJOIN_ROOM', { roomId, seatIndex, playerName: player.name });
                break;
            }
            case 'START_GAME': {
                const room = getRoomByClient(client) || getRoom(roomId);
                if (!room) throw new Error('Oda bulunamadı.');
                if (room.hostClientId !== client.clientId && client.seatIndex !== 0) {
                    throw new Error('Sadece oda kurucusu oyunu başlatabilir.');
                }
                startRoomWithBots(room.roomId, client.clientId, room.totalDeals || 20);
                broadcastRoomState(room);
                broadcastRoomList();
                processBotTurnsIfNeeded(room, (r) => {
                    broadcastRoomState(r);
                });
                logEvent('info', 'START_GAME', { roomId: room.roomId, totalDeals: room.totalDeals });
                break;
            }
            case 'CHAT_MESSAGE': {
                const room = getRoomByClient(client);
                if (!room) throw new Error('Oda bulunamadı.');
                const senderName = room.players.find(p => p.seatIndex === client.seatIndex)?.name || msg.sender || 'Oyuncu';
                if (text && text.trim()) {
                    broadcastChatMessage(room.roomId, senderName, text.trim());
                }
                break;
            }
            case 'SELECT_CONTRACT': {
                const room = getRoomByClient(client);
                if (!room) throw new Error('Oda bulunamadı.');
                handleSelectContract(room.roomId, client.seatIndex, contract);
                broadcastRoomState(room);
                processBotTurnsIfNeeded(room, (r) => {
                    broadcastRoomState(r);
                });
                logEvent('info', 'SELECT_CONTRACT', { roomId: room.roomId, seatIndex: client.seatIndex, contract });
                break;
            }
            case 'PLAY_CARD': {
                const room = getRoomByClient(client);
                if (!room) throw new Error('Oda bulunamadı.');
                const cardParam = card || msg.card;
                handlePlayCard(room.roomId, client.seatIndex, cardIndex, cardParam);
                broadcastRoomState(room);
                processBotTurnsIfNeeded(room, (r) => {
                    broadcastRoomState(r);
                });
                logEvent('info', 'PLAY_CARD', { roomId: room.roomId, seatIndex: client.seatIndex, card: cardParam });
                break;
            }
            case 'NEXT_DEAL': {
                const room = getRoomByClient(client);
                if (!room) throw new Error('Oda bulunamadı.');
                nextDeal(room.roomId);
                broadcastRoomState(room);
                processBotTurnsIfNeeded(room, (r) => {
                    broadcastRoomState(r);
                });
                logEvent('info', 'NEXT_DEAL', { roomId: room.roomId, dealNumber: room.gameState?.dealNumber });
                break;
            }
            case 'CLIENT_ERROR': {
                logEvent('error', 'CLIENT_ERROR', { message: message || 'client error', stack, context });
                break;
            }
            case 'GET_ERROR_LOG': {
                sendWsMessage(client.socket, { type: 'ERROR_LOG', entries: logBuffer.slice(-(limit || 50)) });
                break;
            }
            default:
                console.warn('Unknown message type:', type);
        }
    } catch (err) {
        logEvent('error', 'server', err.message || 'Bir hata oluştu.', { stack: err.stack, type });
        sendWsMessage(client.socket, {
            type: 'ERROR',
            message: err.message || 'Bir hata oluştu.'
        });
    }
}

function broadcastRoomList() {
    const list = getPublicRooms();
    const msg = { type: 'ROOM_LIST', rooms: list };
    for (const client of clients.values()) {
        sendWsMessage(client.socket, msg);
    }
}

function getRoomByClient(client) {
    if (!client.roomId) return null;
    return getRoom(client.roomId);
}

// Alternatively, let's update room-manager to export getRoom(roomId)
server.listen(PORT, () => {
    console.log(`Pronsoft King WebSocket & Static Server running at http://localhost:${PORT}`);
});
