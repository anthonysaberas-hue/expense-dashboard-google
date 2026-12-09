import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSettlement, addToLog, undoPlan, settlementText, SETTLEMENT_LOG_LIMIT } from "../app/lib/settlements.js";
import { likelyDuplicates, mergePlan, renameInLog, renameInKnownPeople, looksLikeJunkName } from "../app/lib/people.js";

const splits = [
  { splitId: "a", expenseId: "e1", person: "Andrew", share: 19.7, repaid: 0, status: "pending" },
  { splitId: "b", expenseId: "e2", person: "Andrew", share: 33.1, repaid: 5, status: "partial" },
  { splitId: "c", expenseId: "e3", person: "Andrew", share: 10, repaid: 10, status: "settled" },
];
const expenseMap = {
  e1: { vendor: "saq", date: "2026-10-02" },
  e2: { vendor: "Maxi", date: "2026-09-06" },
  e3: { vendor: "Bixi", date: "2026-08-01" },
};
const settle = (updates) =>
  buildSettlement({ person: "Andrew", kind: "all", updates, splits, expenseMap, at: "2026-12-09T15:00:00.000Z", id: "s1" });

test("a settlement lists what was paid, oldest first, with exact totals", () => {
  const s = settle([
    { splitId: "a", repaid: 19.7, status: "settled" },
    { splitId: "b", repaid: 20, status: "partial" },
  ]);
  assert.equal(s.total, 34.7);
  assert.deepEqual(s.items.map((i) => [i.vendor, i.applied]), [["Maxi", 15], ["saq", 19.7]]);
  assert.deepEqual(s.items[0].from, { repaid: 5, status: "partial" });
});

test("splits that don't change aren't listed", () => {
  const s = settle([{ splitId: "c", repaid: 10, status: "settled" }, { splitId: "zzz", repaid: 1, status: "settled" }]);
  assert.equal(s.items.length, 0);
  assert.equal(s.total, 0);
});

test("undo reverts only what hasn't been edited since", () => {
  const s = settle([
    { splitId: "a", repaid: 19.7, status: "settled" },
    { splitId: "b", repaid: 33.1, status: "settled" },
  ]);
  const now = [
    { ...splits[0], repaid: 19.7, status: "settled" },
    { ...splits[1], repaid: 0, status: "pending" }, // reset by hand afterwards
    splits[2],
  ];
  const { updates, skipped } = undoPlan(s, now);
  assert.deepEqual(updates, [{ splitId: "a", repaid: 0, status: "pending" }]);
  assert.deepEqual(skipped.map((i) => i.splitId), ["b"]);
});

test("undo skips splits that were deleted", () => {
  const s = settle([{ splitId: "a", repaid: 19.7, status: "settled" }]);
  assert.deepEqual(undoPlan(s, []).skipped.map((i) => i.splitId), ["a"]);
});

test("log keeps the newest first and is capped", () => {
  let log = [];
  for (let i = 0; i < SETTLEMENT_LOG_LIMIT + 5; i++) log = addToLog(log, { id: `s${i}` });
  assert.equal(log.length, SETTLEMENT_LOG_LIMIT);
  assert.equal(log[0].id, `s${SETTLEMENT_LOG_LIMIT + 4}`);
});

test("share text lists each transaction and says what's left", () => {
  const s = settle([
    { splitId: "a", repaid: 19.7, status: "settled" },
    { splitId: "b", repaid: 20, status: "partial" },
  ]);
  const text = settlementText(s, { stillOwed: 13.1 });
  assert.match(text, /^Andrew — paid \$34\.70 on Dec 9, 2026/);
  assert.match(text, /• Sep 6 · Maxi — \$15\.00 \(of \$33\.10, \$13\.10 left\)/);
  assert.match(text, /• Oct 2 · saq — \$19\.70\n/);
  assert.match(text, /Total: \$34\.70\nStill owing: \$13\.10$/);
  assert.match(settlementText(s, { stillOwed: 0 }), /All settled ✓$/);
});

test("duplicates: same name in a different case", () => {
  assert.deepEqual(likelyDuplicates({ andrew: 13, Andrew: 5, Leeza: 53 }), [{ keep: "Andrew", merge: "andrew" }]);
});

test("duplicates: plural or past-tense endings", () => {
  assert.deepEqual(likelyDuplicates({ Refund: 3, Refunded: 5 }), [{ keep: "Refunded", merge: "Refund" }]);
  assert.deepEqual(likelyDuplicates({ Peter: 2, "Peter k": 3 }), []); // different people, maybe
  assert.deepEqual(likelyDuplicates({ Jo: 2, Jos: 3 }), []); // too short to guess
});

test("junk names are never suggested", () => {
  assert.ok(looksLikeJunkName("51.74"));
  assert.ok(!looksLikeJunkName("Peter k"));
  assert.deepEqual(likelyDuplicates({ "51.74": 1, "51.74 ": 1 }), []);
});

test("merging moves every split and renames the log and suggestions", () => {
  const all = [...splits, { splitId: "d", person: "andrew" }, { splitId: "e", person: "Leeza" }];
  assert.deepEqual(mergePlan(all, "andrew", "Andrew"), [{ splitId: "d", person: "Andrew" }]);
  assert.deepEqual(renameInLog([{ person: "andrew" }, { person: "Leeza" }], "andrew", "Andrew"), [{ person: "Andrew" }, { person: "Leeza" }]);
  assert.deepEqual(renameInKnownPeople(["Leeza", "andrew", "Andrew"], "andrew", "Andrew"), ["Leeza", "Andrew"]);
});
