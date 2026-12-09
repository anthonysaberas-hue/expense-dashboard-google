"use client";
import { useState, useEffect, useRef } from "react";
import { formatCurrency } from "../lib/constants";
import { settlementText } from "../lib/settlements";
import { toCents } from "../lib/money";

const KIND_LABEL = { all: "Settle all", month: "Settle month", amount: "Payment received", one: "Settled one" };

const prettyDate = (d) => {
  if (!d) return "No date";
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

// "Andrew paid you $236.24" — what one settlement covered, to show or send
// the person, with Undo.
export default function SettlementSheet({ entry, stillOwed = null, onUndo, onClose, justNow = false }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const doneRef = useRef(null);
  const text = settlementText(entry, { stillOwed });
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    doneRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied — paste it in a message");
    } catch {
      setStatus("Couldn't copy on this device");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: `${entry.person} paid ${formatCurrency(entry.total)}`, text });
    } catch (err) {
      if (err?.name !== "AbortError") copy();
    }
  };

  const undo = async () => {
    setBusy(true);
    try {
      const skipped = await onUndo(entry);
      setStatus(skipped > 0
        ? `Undone, except ${skipped} transaction${skipped === 1 ? "" : "s"} you changed since`
        : "Undone");
    } catch (err) {
      setStatus(err.message || "Couldn't undo");
    } finally {
      setBusy(false);
    }
  };

  const when = new Date(entry.at).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-card settlement-sheet" role="dialog" aria-modal="true" aria-label={`${entry.person} paid ${formatCurrency(entry.total)}`}>
        <div className="modal-header">
          <h2 className="modal-title">{justNow ? "Settled" : KIND_LABEL[entry.kind] || "Settlement"}</h2>
          <button onClick={onClose} className="modal-close" aria-label="Close">×</button>
        </div>
        <div className="modal-body">
          <div className="settlement-hero">
            <span className="settlement-person">{entry.person} paid you</span>
            <strong className="settlement-total">{formatCurrency(entry.total)}</strong>
            <span className="settings-row-sub">
              {when} · {entry.items.length} transaction{entry.items.length === 1 ? "" : "s"}
              {entry.undone && <span className="settlement-undone"> · undone</span>}
            </span>
          </div>

          <ul className="settlement-items">
            {entry.items.map((i) => {
              const leftCents = toCents(i.share) - toCents(i.to.repaid);
              return (
                <li key={i.splitId} className="settlement-item">
                  <div className="settings-row-main">
                    <span className="settings-row-title">{i.vendor || "Expense"}</span>
                    <span className="settings-row-sub">
                      {prettyDate(i.date)}
                      {leftCents > 0 && <> · {formatCurrency(leftCents / 100)} of {formatCurrency(i.share)} still owed</>}
                    </span>
                  </div>
                  <strong className="recurring-amount">{formatCurrency(i.applied)}</strong>
                </li>
              );
            })}
          </ul>

          {stillOwed !== null && (
            <p className={`settlement-balance${stillOwed > 0 ? "" : " done"}`}>
              {stillOwed > 0 ? `${entry.person} still owes ${formatCurrency(stillOwed)}` : `${entry.person} is all settled ✓`}
            </p>
          )}

          {status && <p className="settings-help" role="status">{status}</p>}

          <div className="settlement-actions">
            <button className="btn-primary" onClick={canShare ? share : copy}>
              {canShare ? "Share with " + entry.person : "Copy for " + entry.person}
            </button>
            {canShare && <button className="btn-ghost" onClick={copy}>Copy</button>}
            {!entry.undone && onUndo && (
              <button className="btn-ghost" style={{ color: "var(--red)" }} onClick={undo} disabled={busy}>
                {busy ? "Undoing…" : "Undo"}
              </button>
            )}
            <button ref={doneRef} className="btn-ghost" onClick={onClose}>Done</button>
          </div>
        </div>
      </div>
    </div>
  );
}
