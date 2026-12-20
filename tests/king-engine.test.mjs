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

test('Son İki kontratı varlığı', () => {
    const state = {
        currentContract: 'SON_IKI',
        hands: [[{ suit: 'S', rank: 2 }]],
        table: []
    };
    const moves = KingEngine.getLegalMoves(state, 0);
    assert.strictEqual(moves.length, 1, "Son İki'de hamle olmalı");
});
