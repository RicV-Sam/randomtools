const test = require("node:test");
const assert = require("node:assert/strict");
const { emptyRound, advance } = require("../src/assets/fair-turns-v1.js");

test("blank lines and mixed separators are ignored, distinct initials are retained", () => {
  const next = advance(emptyRound(), " Jo H ,\n\n Jo K \r\n  Kim, , ", max => max - 1);
  assert.deepEqual(next, { round: 1, order: ["Jo H", "Jo K", "Kim"], picked: 1 });
});

test("invalid lists never use a draw or silently give a name two turns", () => {
  const noDraw = () => assert.fail("no shuffle expected");
  for (const text of ["", " ,, \n", "Kim"]) {
    assert.match(advance(emptyRound(), text, noDraw).error, /at least two/);
  }
  for (const text of ["Sam, sam", "Jo H\nJo   H", "Jos\u00e9, Jose\u0301"]) {
    assert.match(advance(emptyRound(), text, noDraw).error, /appears twice/);
  }
});

test("three entries can appear in all six orders using the expected shuffle bounds", () => {
  const orders = new Set();
  for (const first of [0, 1, 2]) {
    for (const second of [0, 1]) {
      const choices = [first, second];
      const next = advance(emptyRound(), "A,B,C", max => {
        assert.equal(max, choices.length + 1);
        return choices.shift();
      });
      assert.equal(choices.length, 0);
      assert.deepEqual([...next.order].sort(), ["A", "B", "C"]);
      orders.add(next.order.join(""));
    }
  }
  assert.equal(orders.size, 6);
});

test("every turn advances the original order, with a new draw only after the final turn", () => {
  const text = "A,B,C,D";
  const first = advance(emptyRound(), text, () => 0);
  let current = first;
  const revealed = [current.order[0]];
  for (let i = 2; i <= 4; i++) {
    current = advance(current, text, () => assert.fail("unexpected reshuffle"));
    assert.equal(current.round, 1);
    assert.equal(current.picked, i);
    revealed.push(current.order[i - 1]);
  }
  assert.equal(first.picked, 1);
  assert.deepEqual(revealed, ["B", "C", "D", "A"]);
  const next = advance(current, text, max => max - 1);
  assert.deepEqual(next, { round: 2, order: ["A", "B", "C", "D"], picked: 1 });
});

test("resetting for a list edit clears old names and picks before starting again", () => {
  const current = advance(emptyRound(), "Jo,Pat,Ali");
  const cleared = emptyRound(current.round);
  assert.deepEqual(cleared, { round: 1, order: [], picked: 0 });
  const replacement = advance(cleared, "Kim,Lee");
  assert.equal(replacement.round, 2);
  assert.equal(replacement.picked, 1);
  assert.deepEqual([...replacement.order].sort(), ["Kim", "Lee"]);
});
