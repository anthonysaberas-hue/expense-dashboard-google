// A settlement is one "they paid me" action (Settle all / month / by amount /
// a single Settle). We keep a short log so you can show the person what
// their payment covered, share it, and undo it.
import { toCents, fromCents } from "./money.js";

export const SETTLEMENT_LOG_LIMIT = 40;

const fmt = (n) => "$" + (Number(n) || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

// updates: [{ splitId, repaid, status }] about to be applied to `splits`
export function buildSettlement({ person, kind, updates, splits, expenseMap = {}, at = new Date().toISOString(), id }) {
  const byId = new Map(splits.map((s) => [s.splitId, s]));
  const items = [];
  for (const u of updates) {
    const sp = byId.get(u.splitId);
    if (!sp) continue;
    const applied = fromCents(toCents(u.repaid) - toCents(sp.repaid));
    if (applied === 0 && u.status === sp.status) continue;
    const exp = expenseMap[sp.expenseId];
    items.push({
      splitId: sp.splitId,
      expenseId: sp.expenseId,
      vendor: exp ? exp.vendor || exp.name || "" : "",
      date: exp?.date || "",
      share: sp.share,
      applied,
      from: { repaid: sp.repaid, status: sp.status },
      to: { repaid: u.repaid, status: u.status },
    });
  }
  items.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  return {
    id: id || `st-${Date.parse(at) || Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    person,
    kind,
    at,
    total: fromCents(items.reduce((s, i) => s + toCents(i.applied), 0)),
    items,
    undone: false,
  };
}

// Newest first, capped
export function addToLog(log = [], entry) {
  return [entry, ...log.filter((e) => e.id !== entry.id)].slice(0, SETTLEMENT_LOG_LIMIT);
}

// What undoing would change. Only splits still exactly as this settlement
// left them are reverted — anything edited since is left alone (skipped).
export function undoPlan(entry, splits) {
  const byId = new Map(splits.map((s) => [s.splitId, s]));
  const updates = [];
  const skipped = [];
  for (const item of entry.items) {
    const sp = byId.get(item.splitId);
    const untouched = sp && toCents(sp.repaid) === toCents(item.to.repaid) && sp.status === item.to.status;
    if (untouched) updates.push({ splitId: item.splitId, repaid: item.from.repaid, status: item.from.status });
    else skipped.push(item);
  }
  return { updates, skipped };
}

const shortDate = (d) => {
  if (!d) return "";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
};

// Plain text to send the person (Share / Copy)
export function settlementText(entry, { stillOwed = null } = {}) {
  const when = new Date(entry.at).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });
  const lines = [`${entry.person} — paid ${fmt(entry.total)} on ${when}`, ""];
  for (const i of entry.items) {
    const partial = toCents(i.to.repaid) < toCents(i.share);
    const what = [shortDate(i.date), i.vendor || "Expense"].filter(Boolean).join(" · ");
    lines.push(`• ${what} — ${fmt(i.applied)}${partial ? ` (of ${fmt(i.share)}, ${fmt(fromCents(toCents(i.share) - toCents(i.to.repaid)))} left)` : ""}`);
  }
  lines.push("", `Total: ${fmt(entry.total)}`);
  if (stillOwed !== null) lines.push(stillOwed > 0 ? `Still owing: ${fmt(stillOwed)}` : "All settled ✓");
  return lines.join("\n");
}
