// report.js - ledger + monthly report logic. Pure JS, no dependencies.
const { categorize } = require('./parser');

// ---- Ledger (in-memory here; the app will persist this array to local storage) ----
function createLedger(initial = []) {
  const items = [...initial];
  return {
    items,
    // Returns false if it's a duplicate (same bank ref, or same amount/type/merchant within 2 min).
    add(tx) {
      const dup = items.some(
        (t) =>
          (tx.ref && t.ref === tx.ref) ||
          (!tx.ref &&
            t.amount === tx.amount &&
            t.type === tx.type &&
            t.merchant === tx.merchant &&
            Math.abs(t.ts - tx.ts) < 120000)
      );
      if (dup) return false;
      items.push(tx);
      return true;
    },
  };
}

// ---- Month helpers (device local time) ----
function monthStart(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
}
function nextMonthStart(d) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 1, 0, 0, 0, 0);
}
function monthKey(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

// 'business' or 'personal'. Older entries and anything untagged count as personal.
function tagOf(t) {
  return t && t.tag === 'business' ? 'business' : 'personal';
}

// Report from the 1st of `now`'s month up to `now`.
// Works mid-month (running total) and on the last day (full month).
// tagFilter: 'all' (default), 'personal' or 'business'. byTag always shows the full split.
function buildReport(transactions, now, userMap = {}, tagFilter = 'all') {
  const from = monthStart(now);
  const to = now;
  let received = 0,
    spent = 0,
    count = 0;
  const byCategory = {};
  const byTag = {
    personal: { received: 0, spent: 0 },
    business: { received: 0, spent: 0 },
  };

  for (const t of transactions) {
    if (t.ts < from.getTime() || t.ts > to.getTime()) continue;
    const tag = tagOf(t);
    byTag[tag][t.type === 'credit' ? 'received' : 'spent'] += t.amount;
    if (tagFilter !== 'all' && tag !== tagFilter) continue;
    count++;
    if (t.type === 'credit') received += t.amount;
    else {
      spent += t.amount;
      const cat = categorize(t.merchant, userMap);
      byCategory[cat] = (byCategory[cat] || 0) + t.amount;
    }
  }

  const round = (n) => Math.round(n * 100) / 100;
  for (const k of Object.keys(byCategory)) byCategory[k] = round(byCategory[k]);
  for (const k of Object.keys(byTag)) {
    byTag[k].received = round(byTag[k].received);
    byTag[k].spent = round(byTag[k].spent);
  }

  return {
    month: monthKey(now),
    from,
    to,
    received: round(received),
    spent: round(spent),
    net: round(received - spent), // positive = saved, negative = overspent
    count,
    byCategory,
    byTag,
    tagFilter,
    isFullMonth: now.getTime() >= nextMonthStart(now).getTime() - 24 * 3600 * 1000,
  };
}

// Report for a finished month (given any date inside that month).
function buildFullMonthReport(transactions, anyDateInMonth, userMap = {}, tagFilter = 'all') {
  const endOfMonth = new Date(nextMonthStart(anyDateInMonth).getTime() - 1);
  return buildReport(transactions, endOfMonth, userMap, tagFilter);
}

// Auto-show rule. Call on every app open AND from a daily background check.
// - lastShownMonth: 'YYYY-MM' of the last month-end report the user was shown (or null).
// - Shows on the last day of the month, AND catches up if the app wasn't opened that day:
//   the first open of a new month shows the previous month's report.
// Returns the month key to show, or null.
function monthEndReportDue(now, lastShownMonth) {
  const isLastDay = now.getDate() === new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  if (isLastDay && lastShownMonth !== monthKey(now)) return monthKey(now);

  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  if (lastShownMonth !== monthKey(prev) && lastShownMonth !== monthKey(now)) {
    // new month started and the previous month's report was never shown
    return lastShownMonth === null ? null : monthKey(prev);
  }
  return null;
}

module.exports = { createLedger, buildReport, buildFullMonthReport, monthEndReportDue, monthKey, tagOf };
