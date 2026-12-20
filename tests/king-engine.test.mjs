import { strict as assert } from 'node:assert';
import '../public/king-engine.js';

const { KingEngine } = globalThis;

// Test 1: Deck Creation
const deck = KingEngine.createDeck();
assert.strictEqual(deck.length, 52);

// Test 2: Legal Moves (Simple)
const state = {
    hands: [[{ suit: 'S', value: 10 }, { suit: 'H', value: 5 }]],
    currentTrick: [{ suit: 'S', value: 2 }]
};
const legal = KingEngine.getLegalMoves(state, 0);
assert.strictEqual(legal.length, 1);
assert.strictEqual(legal[0].suit, 'S');

console.log("All tests passed!");
