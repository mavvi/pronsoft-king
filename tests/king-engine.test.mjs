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

// 4. Legal moves & suit following test with table[0].card compatibility
const state2 = KingEngine.createInitialGameState(20);
state2.hands[0] = [
    { suit: 'S', rank: 5 },
    { suit: 'H', rank: 14 }
];
state2.currentContract = 'EL_ALMAZ';
state2.table = [{ playerIndex: 1, card: { suit: 'S', rank: 10 } }];
state2.phase = 'PLAYING';

const legal = KingEngine.getLegalMoves(state2, 0);
assert.strictEqual(legal.length, 1); // Only suit 'S' is legal when following lead suit 'S'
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

// 6. Comprehensive Scoring and winnerIdx penalty verification tests
function playTrick(st, cardsP0, cardsP1, cardsP2, cardsP3) {
    KingEngine.playCard(st, 0, cardsP0);
    KingEngine.playCard(st, 1, cardsP1);
    KingEngine.playCard(st, 2, cardsP2);
    KingEngine.playCard(st, 3, cardsP3);
}

// RIFKI (-320) test
const rifkiState = KingEngine.createInitialGameState(20);
rifkiState.currentContract = 'RIFKI';
rifkiState.hands[0] = [{ suit: 'H', rank: 13 }];
rifkiState.hands[1] = [{ suit: 'H', rank: 2 }];
rifkiState.hands[2] = [{ suit: 'H', rank: 3 }];
rifkiState.hands[3] = [{ suit: 'H', rank: 4 }];
rifkiState.phase = 'PLAYING';
rifkiState.currentPlayer = 0;

playTrick(rifkiState, { suit: 'H', rank: 13 }, { suit: 'H', rank: 2 }, { suit: 'H', rank: 3 }, { suit: 'H', rank: 4 });
assert.strictEqual(rifkiState.currentDealStats.rifkiTakenBy, 0);
assert.strictEqual(rifkiState.phase, 'DEAL_END');
assert.strictEqual(rifkiState.scores[0], -320);
console.log("✓ RIFKI (-320) scoring & early deal termination test passed");

// KUPA_ALMAZ (-390) test (13 hearts, each -30)
const kupaState = KingEngine.createInitialGameState(20);
kupaState.currentContract = 'KUPA_ALMAZ';
kupaState.currentDealStats.heartsTaken[0] = 13;
KingEngine.finalizeDeal(kupaState);
assert.strictEqual(kupaState.scores[0], 13 * -30); // -390
console.log("✓ KUPA_ALMAZ (-390) scoring test passed");

// ERKEK_ALMAZ (-480) test (8 kings/jacks, each -60)
const erkekState = KingEngine.createInitialGameState(20);
erkekState.currentContract = 'ERKEK_ALMAZ';
erkekState.currentDealStats.kingsAndJacksTaken[0] = 8;
KingEngine.finalizeDeal(erkekState);
assert.strictEqual(erkekState.scores[0], 8 * -60); // -480
console.log("✓ ERKEK_ALMAZ (-480) scoring test passed");

// KIZ_ALMAZ (-400) test (4 queens, each -100)
const kizState = KingEngine.createInitialGameState(20);
kizState.currentContract = 'KIZ_ALMAZ';
kizState.currentDealStats.queensTaken[0] = 4;
KingEngine.finalizeDeal(kizState);
assert.strictEqual(kizState.scores[0], 4 * -100); // -400
console.log("✓ KIZ_ALMAZ (-400) scoring test passed");

// EL_ALMAZ (-650) test (13 tricks, each -50)
const elState = KingEngine.createInitialGameState(20);
elState.currentContract = 'EL_ALMAZ';
elState.tricksTaken[0] = 13;
KingEngine.finalizeDeal(elState);
assert.strictEqual(elState.scores[0], 13 * -50); // -650
console.log("✓ EL_ALMAZ (-650) scoring test passed");

// SON_IKI (-360) test (last 2 tricks taken, each -180)
const sonIkiState = KingEngine.createInitialGameState(20);
sonIkiState.currentContract = 'SON_IKI';
sonIkiState.currentDealStats.lastTwoTricksTakers = [0, 0];
KingEngine.finalizeDeal(sonIkiState);
assert.strictEqual(sonIkiState.scores[0], 2 * -180); // -360
console.log("✓ SON_IKI (-360) scoring test passed");

// KOZ (+650) test (13 tricks, each +50)
const kozState = KingEngine.createInitialGameState(20);
kozState.currentContract = 'KOZ';
kozState.tricksTaken[0] = 13;
KingEngine.finalizeDeal(kozState);
assert.strictEqual(kozState.scores[0], 13 * 50); // +650
console.log("✓ KOZ (+650) scoring test passed");

// 7. Early deal termination tests for RIFKI (when ♥K captured) and KIZ_ALMAZ (when 4 queens captured)
const earlyRifkiState = KingEngine.createInitialGameState(20);
earlyRifkiState.currentContract = 'RIFKI';
earlyRifkiState.hands[0] = [{ suit: 'H', rank: 13 }];
earlyRifkiState.hands[1] = [{ suit: 'H', rank: 2 }];
earlyRifkiState.hands[2] = [{ suit: 'H', rank: 3 }];
earlyRifkiState.hands[3] = [{ suit: 'H', rank: 4 }];
earlyRifkiState.phase = 'PLAYING';
earlyRifkiState.currentPlayer = 0;

playTrick(earlyRifkiState, { suit: 'H', rank: 13 }, { suit: 'H', rank: 2 }, { suit: 'H', rank: 3 }, { suit: 'H', rank: 4 });
assert.strictEqual(earlyRifkiState.phase, 'DEAL_END');
console.log("✓ RIFKI early deal termination test passed");

const earlyKizState2 = KingEngine.createInitialGameState(20);
earlyKizState2.currentContract = 'KIZ_ALMAZ';
earlyKizState2.hands[0] = [{ suit: 'S', rank: 12 }];
earlyKizState2.hands[1] = [{ suit: 'H', rank: 12 }];
earlyKizState2.hands[2] = [{ suit: 'D', rank: 12 }];
earlyKizState2.hands[3] = [{ suit: 'C', rank: 12 }];
earlyKizState2.phase = 'PLAYING';
earlyKizState2.currentPlayer = 0;

KingEngine.playCard(earlyKizState2, 0, { suit: 'S', rank: 12 });
KingEngine.playCard(earlyKizState2, 1, { suit: 'H', rank: 12 });
KingEngine.playCard(earlyKizState2, 2, { suit: 'D', rank: 12 });
KingEngine.playCard(earlyKizState2, 3, { suit: 'C', rank: 12 });

assert.strictEqual(earlyKizState2.phase, 'DEAL_END');
console.log("✓ KIZ_ALMAZ early deal termination test passed");

// 8. Master AI (chooseBotCard) tests:
// a) EL_ALMAZ leading: bot should not lead Ace (14), should lead a small card (<=10)
const masterLeadState = KingEngine.createInitialGameState(20);
masterLeadState.currentContract = 'EL_ALMAZ';
masterLeadState.hands[1] = [
    { suit: 'S', rank: 14 },
    { suit: 'S', rank: 5 }
];
masterLeadState.table = [];
const chosenLeadCard = KingEngine.chooseBotCard(masterLeadState, 1);
assert.strictEqual(chosenLeadCard.rank, 5); // Should avoid leading Ace (14) and pick rank 5
console.log("✓ Master AI EL_ALMAZ leading avoids Ace test passed");

// b) Penalty game following & underplay: bot should pick the largest card not exceeding maxLeadRank when available
const masterUnderplayState = KingEngine.createInitialGameState(20);
masterUnderplayState.currentContract = 'EL_ALMAZ';
masterUnderplayState.hands[1] = [
    { suit: 'S', rank: 6 },
    { suit: 'S', rank: 9 },
    { suit: 'S', rank: 13 }
];
masterUnderplayState.table = [{ playerIndex: 0, card: { suit: 'S', rank: 8 } }];
const chosenFollowCard = KingEngine.chooseBotCard(masterUnderplayState, 1);
assert.strictEqual(chosenFollowCard.rank, 6); // maxLeadRank is 8, underplay picks largest <= 8, which is rank 6.
console.log("✓ Master AI underplay logic test passed");

// c) Void / Defos situation: bot dumps Q in KIZ_ALMAZ or ♥K in RIFKI
const masterDefosState = KingEngine.createInitialGameState(20);
masterDefosState.currentContract = 'KIZ_ALMAZ';
masterDefosState.hands[1] = [
    { suit: 'S', rank: 2 },
    { suit: 'H', rank: 12 } // Queen
];
masterDefosState.table = [{ playerIndex: 0, card: { suit: 'D', rank: 10 } }]; // Lead is D, bot has no D (void)
const chosenDefosCard = KingEngine.chooseBotCard(masterDefosState, 1);
assert.strictEqual(chosenDefosCard.rank, 12); // Should dump Queen in KIZ_ALMAZ
console.log("✓ Master AI void/defos dumps Queen in KIZ_ALMAZ test passed");

const masterRifkiDefosState = KingEngine.createInitialGameState(20);
masterRifkiDefosState.currentContract = 'RIFKI';
masterRifkiDefosState.hands[1] = [
    { suit: 'S', rank: 2 },
    { suit: 'H', rank: 13 } // Rıfkı (Kupa Papazı)
];
masterRifkiDefosState.table = [{ playerIndex: 0, card: { suit: 'D', rank: 10 } }];
const chosenRifkiDefos = KingEngine.chooseBotCard(masterRifkiDefosState, 1);
assert.strictEqual(chosenRifkiDefos.suit, 'H');
assert.strictEqual(chosenRifkiDefos.rank, 13); // Should dump ♥K in RIFKI
console.log("✓ Master AI void/defos dumps ♥K in RIFKI test passed");

// 9. Rıfkı solo Heart Ace (H-14) redeal test
const rifkiSoloAce = KingEngine.createInitialGameState(20);
KingEngine.startNewDeal(rifkiSoloAce);
const prevDealNumA = rifkiSoloAce.dealNumber;
const prevRifkiQuotaA = rifkiSoloAce.contractQuotas.RIFKI;
const prevPenaltyLeftA = rifkiSoloAce.playerChoices[rifkiSoloAce.selectorIndex].penaltiesRemaining;
rifkiSoloAce.hands = [
    [{ suit: 'H', rank: 14 }, { suit: 'S', rank: 2 }],
    [{ suit: 'H', rank: 2 }, { suit: 'H', rank: 3 }],
    [{ suit: 'H', rank: 4 }, { suit: 'H', rank: 5 }],
    [{ suit: 'H', rank: 6 }, { suit: 'H', rank: 7 }]
];
KingEngine.applyContract(rifkiSoloAce, 'RIFKI');
assert.strictEqual(rifkiSoloAce.phase, 'CONTRACT_SELECTION');
assert.strictEqual(rifkiSoloAce.currentContract, null);
assert.strictEqual(rifkiSoloAce.dealNumber, prevDealNumA);
assert.strictEqual(rifkiSoloAce.contractQuotas.RIFKI, prevRifkiQuotaA);
assert.strictEqual(rifkiSoloAce.playerChoices[rifkiSoloAce.selectorIndex].penaltiesRemaining, prevPenaltyLeftA);
assert.ok(rifkiSoloAce.lastAlert && rifkiSoloAce.lastAlert.type === 'RIFKI_REDEAL');
for (let i = 0; i < 4; i++) {
    assert.strictEqual(rifkiSoloAce.hands[i].length, 13);
}
console.log("✓ RIFKI solo ♥A redeal test passed");

// 10. Rıfkı solo Heart King (H-13) redeal test
const rifkiSoloKing = KingEngine.createInitialGameState(20);
KingEngine.startNewDeal(rifkiSoloKing);
const prevDealNumK = rifkiSoloKing.dealNumber;
const prevRifkiQuotaK = rifkiSoloKing.contractQuotas.RIFKI;
rifkiSoloKing.hands = [
    [{ suit: 'H', rank: 2 }, { suit: 'H', rank: 3 }],
    [{ suit: 'H', rank: 4 }, { suit: 'H', rank: 5 }],
    [{ suit: 'H', rank: 13 }, { suit: 'C', rank: 9 }],
    [{ suit: 'H', rank: 6 }, { suit: 'H', rank: 7 }]
];
KingEngine.applyContract(rifkiSoloKing, 'RIFKI');
assert.strictEqual(rifkiSoloKing.phase, 'CONTRACT_SELECTION');
assert.strictEqual(rifkiSoloKing.currentContract, null);
assert.strictEqual(rifkiSoloKing.dealNumber, prevDealNumK);
assert.strictEqual(rifkiSoloKing.contractQuotas.RIFKI, prevRifkiQuotaK);
assert.ok(rifkiSoloKing.lastAlert && rifkiSoloKing.lastAlert.type === 'RIFKI_REDEAL');
for (let i = 0; i < 4; i++) {
    assert.strictEqual(rifkiSoloKing.hands[i].length, 13);
}
console.log("✓ RIFKI solo ♥K redeal test passed");

// 11. Rıfkı NO redeal when holding 2+ hearts including ♥A/♥K, or solo ♥Q
const rifkiValidHands = KingEngine.createInitialGameState(20);
KingEngine.startNewDeal(rifkiValidHands);
rifkiValidHands.hands = [
    [{ suit: 'H', rank: 14 }, { suit: 'H', rank: 2 }],
    [{ suit: 'H', rank: 13 }, { suit: 'H', rank: 3 }],
    [{ suit: 'H', rank: 12 }, { suit: 'S', rank: 4 }], // solo Q -> allowed
    [{ suit: 'H', rank: 5 }, { suit: 'H', rank: 6 }]
];
KingEngine.applyContract(rifkiValidHands, 'RIFKI');
assert.strictEqual(rifkiValidHands.phase, 'PLAYING');
assert.strictEqual(rifkiValidHands.currentContract, 'RIFKI');
assert.strictEqual(rifkiValidHands.lastAlert, null);
console.log("✓ RIFKI valid hands (no redeal) test passed");

// 12. KOZ leading before and after trump is broken
const kozLeadState = KingEngine.createInitialGameState(20);
kozLeadState.currentContract = 'KOZ';
kozLeadState.trumpSuit = 'S';
kozLeadState.trumpBroken = false;
kozLeadState.phase = 'PLAYING';
kozLeadState.table = [];
kozLeadState.hands[0] = [{ suit: 'S', rank: 14 }, { suit: 'D', rank: 5 }];
const kozLeadLegal = KingEngine.getLegalMoves(kozLeadState, 0);
assert.strictEqual(kozLeadLegal.length, 1);
assert.strictEqual(kozLeadLegal[0].suit, 'D');
// Only trumps left -> allowed to lead trump
kozLeadState.hands[0] = [{ suit: 'S', rank: 14 }, { suit: 'S', rank: 2 }];
const kozOnlyTrumps = KingEngine.getLegalMoves(kozLeadState, 0);
assert.strictEqual(kozOnlyTrumps.length, 2);
console.log("✓ KOZ cannot lead trump before broken (unless only trumps) test passed");

// 13. KOZ ruffing breaks trump, allowing trump lead on subsequent tricks
const kozBreakState = KingEngine.createInitialGameState(20);
kozBreakState.currentContract = 'KOZ';
kozBreakState.trumpSuit = 'S';
kozBreakState.trumpBroken = false;
kozBreakState.phase = 'PLAYING';
kozBreakState.hands[0] = [{ suit: 'D', rank: 7 }, { suit: 'D', rank: 2 }];
kozBreakState.hands[1] = [{ suit: 'S', rank: 3 }, { suit: 'C', rank: 4 }]; // void in D, ruffs with S-3
kozBreakState.hands[2] = [{ suit: 'D', rank: 14 }, { suit: 'D', rank: 3 }];
kozBreakState.hands[3] = [{ suit: 'D', rank: 5 }, { suit: 'C', rank: 2 }];
KingEngine.playCard(kozBreakState, 0, { suit: 'D', rank: 7 });
assert.strictEqual(kozBreakState.trumpBroken, false);
KingEngine.playCard(kozBreakState, 1, { suit: 'S', rank: 3 }); // ruff!
assert.strictEqual(kozBreakState.trumpBroken, true);
// Player 2 has D-14 and D-3, and trick was ALREADY trumped -> NO obligation to raise D!
const afterRuffLegal = KingEngine.getLegalMoves(kozBreakState, 2);
assert.strictEqual(afterRuffLegal.length, 2);
assert.ok(afterRifkiCheck(afterRuffLegal));
function afterRifkiCheck(cards) {
    return cards.some(c => c.suit === 'D' && c.rank === 3) && cards.some(c => c.suit === 'D' && c.rank === 14);
}
// Finish trick and verify trump lead is now legal for winner (player 1)
KingEngine.playCard(kozBreakState, 2, { suit: 'D', rank: 3 });
KingEngine.playCard(kozBreakState, 3, { suit: 'D', rank: 5 });
assert.strictEqual(kozBreakState.currentPlayer, 1);
kozBreakState.hands[1].push({ suit: 'S', rank: 10 });
const nextLeadLegal = KingEngine.getLegalMoves(kozBreakState, 1);
assert.ok(nextLeadLegal.some(c => c.suit === 'S' && c.rank === 10));
assert.ok(nextLeadLegal.some(c => c.suit === 'C' && c.rank === 4));
console.log("✓ KOZ ruffing breaks trump & removes raise obligation test passed");

// 14. KOZ raise obligation applies when trick has NOT been trumped
const kozRaiseState = KingEngine.createInitialGameState(20);
kozRaiseState.currentContract = 'KOZ';
kozRaiseState.trumpSuit = 'S';
kozRaiseState.phase = 'PLAYING';
kozRaiseState.table = [{ playerIndex: 0, card: { suit: 'D', rank: 7 } }];
kozRaiseState.hands[1] = [{ suit: 'D', rank: 14 }, { suit: 'D', rank: 3 }];
const raiseLegal = KingEngine.getLegalMoves(kozRaiseState, 1);
assert.strictEqual(raiseLegal.length, 1);
assert.strictEqual(raiseLegal[0].rank, 14);
console.log("✓ KOZ raise obligation when not trumped test passed");

// 15. KOZ over-trump and mandatory under-trump when void
const kozOverTrumpState = KingEngine.createInitialGameState(20);
kozOverTrumpState.currentContract = 'KOZ';
kozOverTrumpState.trumpSuit = 'S';
kozOverTrumpState.phase = 'PLAYING';
kozOverTrumpState.table = [
    { playerIndex: 0, card: { suit: 'D', rank: 7 } },
    { playerIndex: 1, card: { suit: 'S', rank: 13 } }
];
// No higher trump -> MUST still play a trump (mandatory under-trump)
kozOverTrumpState.hands[2] = [{ suit: 'S', rank: 3 }, { suit: 'C', rank: 5 }];
const noHigherLegal = KingEngine.getLegalMoves(kozOverTrumpState, 2);
assert.strictEqual(noHigherLegal.length, 1);
assert.strictEqual(noHigherLegal[0].suit, 'S');
assert.strictEqual(noHigherLegal[0].rank, 3);
// Has higher trump -> must over-trump
kozOverTrumpState.hands[3] = [{ suit: 'S', rank: 14 }, { suit: 'C', rank: 5 }];
const hasHigherLegal = KingEngine.getLegalMoves(kozOverTrumpState, 3);
assert.strictEqual(hasHigherLegal.length, 1);
assert.strictEqual(hasHigherLegal[0].suit, 'S');
assert.strictEqual(hasHigherLegal[0].rank, 14);
// No trumps at all -> free to play any card
kozOverTrumpState.hands[0] = [{ suit: 'C', rank: 5 }, { suit: 'H', rank: 9 }];
const noTrumpLegal = KingEngine.getLegalMoves(kozOverTrumpState, 0);
assert.strictEqual(noTrumpLegal.length, 2);
console.log("✓ KOZ over-trump and mandatory under-trump when void test passed");

// 16. KUPA_ALMAZ & RIFKI heartsBroken rule
for (const cName of ['KUPA_ALMAZ', 'RIFKI']) {
    const hState = KingEngine.createInitialGameState(20);
    hState.currentContract = cName;
    hState.heartsBroken = false;
    hState.phase = 'PLAYING';
    hState.table = [];
    hState.hands[0] = [{ suit: 'S', rank: 5 }, { suit: 'H', rank: 2 }];
    const beforeBreak = KingEngine.getLegalMoves(hState, 0);
    assert.strictEqual(beforeBreak.length, 1);
    assert.strictEqual(beforeBreak[0].suit, 'S');
    // Simulate heart being discarded on trick -> breaks hearts
    hState.hands[1] = [{ suit: 'H', rank: 9 }, { suit: 'D', rank: 3 }];
    hState.hands[2] = [{ suit: 'S', rank: 2 }, { suit: 'D', rank: 4 }];
    hState.hands[3] = [{ suit: 'S', rank: 3 }, { suit: 'D', rank: 5 }];
    KingEngine.playCard(hState, 0, { suit: 'S', rank: 5 });
    KingEngine.playCard(hState, 1, { suit: 'H', rank: 9 });
    assert.strictEqual(hState.heartsBroken, true);
    KingEngine.playCard(hState, 2, { suit: 'S', rank: 2 });
    KingEngine.playCard(hState, 3, { suit: 'S', rank: 3 });
    const afterBreak = KingEngine.getLegalMoves(hState, 0);
    assert.ok(afterBreak.some(c => c.suit === 'H'));
}
console.log("✓ KUPA_ALMAZ & RIFKI heartsBroken leading rule test passed");

// 17. KUPA_ALMAZ heartsCardsTaken & lastCompletedTrick tracking test
const kupaTrackState = KingEngine.createInitialGameState(20);
kupaTrackState.currentContract = 'KUPA_ALMAZ';
kupaTrackState.phase = 'PLAYING';
kupaTrackState.hands[0] = [{ suit: 'S', rank: 10 }, { suit: 'D', rank: 2 }];
kupaTrackState.hands[1] = [{ suit: 'H', rank: 14 }, { suit: 'D', rank: 3 }];
kupaTrackState.hands[2] = [{ suit: 'H', rank: 10 }, { suit: 'D', rank: 4 }];
kupaTrackState.hands[3] = [{ suit: 'S', rank: 2 }, { suit: 'D', rank: 5 }];
playTrick(kupaTrackState, { suit: 'S', rank: 10 }, { suit: 'H', rank: 14 }, { suit: 'H', rank: 10 }, { suit: 'S', rank: 2 });
assert.strictEqual(kupaTrackState.currentDealStats.heartsTaken[0], 2);
assert.strictEqual(kupaTrackState.currentDealStats.heartsCardsTaken[0].length, 2);
assert.strictEqual(kupaTrackState.currentDealStats.heartsCardsTaken[0][0].rank, 14);
assert.strictEqual(kupaTrackState.currentDealStats.heartsCardsTaken[0][1].rank, 10);
assert.ok(kupaTrackState.lastCompletedTrick !== null);
assert.strictEqual(kupaTrackState.lastCompletedTrick.cards.length, 4);
assert.strictEqual(kupaTrackState.lastCompletedTrick.winnerIndex, 0);
console.log("✓ KUPA_ALMAZ heartsCardsTaken & lastCompletedTrick tracking test passed");

console.log("All KingEngine tests passed successfully!");
process.exit(0);
