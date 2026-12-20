import { test } from 'node:test';
import assert from 'node:assert';
import '../public/king-engine.js';
const { KingEngine } = globalThis;

test('Rıfkı ♥K zorunluluğu testi', () => {
    const state = {
        currentContract: 'RIFKI',
        hands: [[{ suit: 'H', rank: 13 }, { suit: 'S', rank: 2 }]], // Elde Kupa Papazı var
        table: []
    };
    // Rıfkı'da elde Kupa Papazı varsa atılmalı (basit kural)
    const moves = KingEngine.getLegalMoves(state, 0);
    assert.ok(moves.some(m => m.suit === 'H' && m.rank === 13), "Rıfkı'da Kupa Papazı atılabilmeli");
});

test('Koz üste çıkma testi', () => {
    const state = {
        currentContract: 'KOZ',
        trumpSuit: 'S',
        table: [{ suit: 'S', rank: 5 }],
        hands: [[{ suit: 'S', rank: 10 }, { suit: 'S', rank: 3 }]]
    };
    // Koz oyununda üste çıkma zorunluluğu
    const moves = KingEngine.getLegalMoves(state, 0);
    assert.ok(moves.some(m => m.rank > 5), "Koz oyununda üste çıkılmalı");
});
