const test = require("node:test");
const assert = require("node:assert/strict");
const { splitList, peopleError, takeWheelNames, periodDate, makePlan, planText } =
  require("../src/assets/chore-planner-v1.js");

const example = {
  order: ["Alex", "Sam", "Jo", "Chris"],
  jobs: ["Washing-up", "Bins", "Kitchen", "Hoovering"],
  periods: 4,
  cadence: "Week",
  start: "2026-12-12",
};

test("normalise list separators and guard against missing or ambiguous names", () => {
  assert.deepEqual(splitList(" Jo,\r\nSam \n , Alex"), ["Jo", "Sam", "Alex"]);
  assert.match(peopleError(["Jo"]), /two people/);
  assert.match(peopleError(["Jo", "jo"]), /different name/);
  assert.equal(peopleError(["Jo", "Jo B"]), "");
});

test("read the handoff once and remove invalid data before parsing", () => {
  let value;
  const storage = {
    getItem(key) {
      assert.equal(key, "spinnit.rota.pending.v1");
      return value;
    },
    removeItem(key) {
      assert.equal(key, "spinnit.rota.pending.v1");
      value = null;
    }
  };
  value = JSON.stringify(example.order);
  assert.deepEqual(takeWheelNames(storage), example.order);
  assert.equal(takeWheelNames(storage), null);
  for (const names of [[1, 2], ["a", "A"], ["a", "b,c"], ["", "c"], ["a", "b".repeat(19)], ["a"], "random", "abcdefghi".split("")]) {
    value = JSON.stringify(names);
    assert.equal(takeWheelNames(storage), null);
    assert.equal(value, null);
  }
  value = "not json";
  assert.throws(() => takeWheelNames(storage), SyntaxError);
  assert.equal(value, null);
});

test("a full cycle assigns each job once to every person even with unequal lists", () => {
  const plan = makePlan({ ...example, jobs: [...example.jobs, "Windows"] });
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(new Set(plan.rounds.map(row => row.assignments[i].person)), new Set(example.order));
  }
  assert.deepEqual(plan.totals, [5, 5, 5, 5]);
  assert.match(planText(plan), /Week 2 · 19 Dec 2026\nWashing-up — Sam/);
});

test("cover avoids the absent person, balances job counts and leaves other rounds intact", () => {
  for (let size = 2; size <= 8; size++) {
    const order = Array.from({ length: size }, (_, i) => "Person " + i);
    for (const count of [1, 5, 12]) {
      const jobs = Array.from({ length: count }, (_, i) => "Job " + i);
      const options = { ...example, order, jobs };
      const initial = makePlan(options);
      for (const absent of order) {
        for (let awayPeriod = 0; awayPeriod < example.periods; awayPeriod++) {
          const plan = makePlan({ ...options, absent, awayPeriod });
          assert.equal(plan.totals.reduce((a, b) => a + b), example.periods * count);
          plan.rounds.forEach((round, i) => {
            const before = initial.rounds[i];
            if (i !== awayPeriod) return assert.deepEqual(round, before);
            const loads = order.filter(p => p !== absent).map(p =>
              round.assignments.filter(job => job.person === p).length);
            assert.ok(Math.max(...loads) - Math.min(...loads) <= 1);
            round.assignments.forEach((entry, index) => {
              assert.notEqual(entry.person, absent);
              assert.equal(entry.covered, before.assignments[index].person === absent);
              if (!entry.covered) assert.deepEqual(entry, before.assignments[index]);
            });
          });
        }
      }
    }
  }
});

test("rotate across leap dates, month ends and year boundaries without calendar drift", () => {
  const day = (...args) => periodDate(...args).toISOString().slice(0, 10);
  assert.equal(day("2027-01-31", "Month", 1), "2027-02-28");
  assert.equal(day("2028-01-31", "Month", 1), "2028-02-29");
  assert.equal(day("2028-01-31", "Month", 2), "2028-03-31");
  assert.equal(day("2026-03-28", "Week", 1), "2026-04-04");
  assert.equal(day("2026-12-31", "Day", 1), "2027-01-01");
  assert.equal(periodDate("", "Day", 0), null);
});
