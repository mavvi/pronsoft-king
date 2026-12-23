import assert from 'node:assert';
import '../public/king-engine.js';
const { KingEngine } = globalThis;

console.log("Running KingEngine tests...");

// 1. Init test
const state = KingEngine.createInitialGameState(20);
assert.strictEqual(state.totalDeals, 20);
assert.strictEqual(state.scores.length, 4);
assert.strictEqual(state.phase, 'CONTRACT_SELECTION');
console.log("✓ Game state initialization test passed");

// 2. Deal start and 13 cards test
KingEngine.startNewDeal(state);
assert.strictEqual(state.hands.length, 4);
for (let i = 0; i < 4; i++) {
    assert.strictEqual(state.hands[i].length, 13);
}
assert.strictEqual(state.phase, 'CONTRACT_SELECTION');
console.log("✓ Deal start and 13 cards distribution test passed");

// 3. Contract application test
const available = KingEngine.getAvailableContracts(state, 0);
assert.ok(available.length > 0);
KingEngine.applyContract(state, available[0]);
assert.strictEqual(state.phase, 'PLAYING');
assert.notStrictEqual(state.currentContract, null);
console.log("✓ Contract application test passed");

// 4. Legal moves & suit following test
const state2 = KingEngine.createInitialGameState(20);
state2.hands[0] = [
    { suit: 'S', rank: 5 },
    { suit: 'H', rank: 14 }
];
state2.currentContract = 'EL_ALMAZ';
state2.table = [{ playerIndex: 1, card: { suit: 'S', rank: 10 } }];
state2.phase = 'PLAYING';

const legal = KingEngine.getLegalMoves(state2, 0);
assert.strictEqual(legal.length, 1);
assert.strictEqual(legal[0].suit, 'S');
console.log("✓ Legal moves & suit following test passed");

// 5. Bot card choice and playCard test
const state3 = KingEngine.createInitialGameState(20);
KingEngine.startNewDeal(state3);
KingEngine.applyContract(state3, 'KOZ');
const botCard = KingEngine.chooseBotCard(state3, 0);
assert.ok(botCard !== null);
const res = KingEngine.playCard(state3, 0, botCard);
assert.strictEqual(res.success, true);
assert.strictEqual(state3.table.length, 1);
console.log("✓ Bot card choice and playCard test passed");

console.log("All KingEngine tests passed successfully!");
process.exit(0);
