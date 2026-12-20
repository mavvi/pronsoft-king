import { test } from 'node:test';
import assert from 'node:assert';
import '../public/king-engine.js';

const { KingEngine } = globalThis;

test('Deste 52 kart olmalı', () => {
    const deck = KingEngine.createDeck();
    assert.strictEqual(deck.length, 52);
});

test('Kontrat türleri tanımlı olmalı', () => {
    const contracts = ['EL_ALMAZ', 'KUPA_ALMAZ', 'ERKEK_ALMAZ', 'KIZ_ALMAZ', 'RIFKI', 'SON_IKI', 'KOZ'];
    contracts.forEach(c => {
        assert.ok(KingEngine.CONTRACTS[c], `Kontrat ${c} tanımlı değil`);
    });
});
