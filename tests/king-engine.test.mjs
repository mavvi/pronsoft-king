import { test } from 'node:test';
import assert from 'node:assert';
import '../public/king-engine.js';

const { KingEngine } = globalThis;

test('Deste 52 kart olmalı', () => {
    const deck = KingEngine.createDeck();
    assert.strictEqual(deck.length, 52);
});

test('Geçerli hamle kuralı: Aynı renkten varsa atmak zorunlu', () => {
    const hand = [
        { suit: 'S', rank: 10 },
        { suit: 'H', rank: 5 }
    ];
    const legalMoves = KingEngine.getLegalMoves(hand, 'S', 'EL_ALMAZ');
    assert.strictEqual(legalMoves.length, 1);
    assert.strictEqual(legalMoves[0].suit, 'S');
});
