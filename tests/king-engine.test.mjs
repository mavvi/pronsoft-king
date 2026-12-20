import { test } from 'node:test';
import assert from 'node:assert';
import '../public/king-engine.js';

const { KingEngine } = globalThis;

test('Deste 52 kart olmalı', () => {
    const deck = KingEngine.createDeck();
    assert.strictEqual(deck.length, 52);
});
