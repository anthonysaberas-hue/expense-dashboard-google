// People you split with: spotting duplicates ("andrew" / "Andrew",
// "Refund" / "Refunded") and merging one name into another.

const norm = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");

// Looks like an amount or other junk typed into the name box ("51.74")
export const looksLikeJunkName = (name) => !/\p{L}/u.test(String(name || ""));

const SUFFIXES = ["s", "es", "d", "ed"];

// Pairs that are probably the same person. Same name ignoring case/spaces,
// or one is the other plus a plural/past-tense ending (Refund → Refunded).
// `counts` = { name: number of splits }. The suggested name to keep is the
// capitalised one, then the one with more splits.
export function likelyDuplicates(counts) {
  const names = Object.keys(counts).filter((n) => n && !looksLikeJunkName(n));
  const pairs = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const [a, b] = [names[i], names[j]];
      const [na, nb] = [norm(a), norm(b)];
      const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
      const same = na === nb || (short.length >= 4 && long.startsWith(short) && SUFFIXES.includes(long.slice(short.length)));
      if (!same) continue;
      const score = (n) => (/^\p{Lu}/u.test(n) ? 1000000 : 0) + (counts[n] || 0);
      const keep = score(a) >= score(b) ? a : b;
      pairs.push({ keep, merge: keep === a ? b : a });
    }
  }
  return pairs;
}

// Split updates that move every split from `from` to `to`
export function mergePlan(splits, from, to) {
  return splits.filter((s) => s.person === from).map((s) => ({ splitId: s.splitId, person: to }));
}

// Settlement log entries re-labelled after a merge
export function renameInLog(log = [], from, to) {
  return log.map((e) => (e.person === from ? { ...e, person: to } : e));
}

// Suggestion list after a merge: drop `from`, keep `to` once
export function renameInKnownPeople(list = [], from, to) {
  return [...new Set(list.map((n) => (n === from ? to : n)))];
}
