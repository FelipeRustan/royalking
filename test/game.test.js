'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGuess, randomRecipe, score, gasPower, morseSymbol } = require('../server');

test('recipe is valid and totals 100', () => {
  for (let i = 0; i < 50; i += 1) {
    const recipe = randomRecipe();
    assert.equal(recipe.reduce((sum, value) => sum + value, 0), 100);
    assert.ok(recipe.slice(0, 4).every((value) => value > 0));
    assert.deepEqual(recipe.slice(7), [0, 0, 5]);
  }
});

test('guess rejects invalid totals and milk', () => {
  assert.throws(() => parseGuess({ name: 'qa', values: [20, 15, 15, 15, 10, 10, 10, 0, 0, 6] }));
  assert.throws(() => parseGuess({ name: 'qa', values: [20, 15, 15, 15, 10, 10, 0, 0, 0, 5] }));
  assert.doesNotThrow(() => parseGuess({ name: 'qa', values: [20, 15, 15, 15, 10, 10, 10, 0, 0, 5] }));
});

test('score follows absolute-distance accuracy', () => {
  const recipe = [20, 15, 15, 15, 10, 10, 10, 0, 0, 5];
  assert.equal(score(recipe, recipe), 100);
  assert.equal(score([25, 10, 15, 15, 10, 10, 10, 0, 0, 5], recipe), 95);
});

test('ingredient weights can create gas above 100 with a full plate', () => {
  assert.ok(gasPower([20, 15, 15, 15, 10, 10, 10, 0, 0, 5]) > 100);
});

test('morse uses short and long pulse thresholds', () => {
  assert.equal(morseSymbol(80), '•');
  assert.equal(morseSymbol(220), '—');
});
