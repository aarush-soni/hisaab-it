// report.js - ledger + monthly report logic. Pure JS, no dependencies.
const { categorize } = require('./parser');
const { accountKey, accountLabel, bankOf } = require('./banks');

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

// Filters can be 'all' / a tag name (old style) or { tag, account } where account is an accountKey.
function normaliseFilters(f) {
  if (typeof f === 'string') return { tag: f, account: 'all' };
  return { tag: (f && f.tag) || 'all', account: (f && f.account) || 'all' };
}

// Does a transaction pass the tag and account filters?
function matches(t, filters) {
  const f = normaliseFilters(filters);
  if (f.tag !== 'all' && tagOf(t) !== f.tag) return false;
  if (f.account !== 'all' && accountKey(t) !== f.account) return false;
  return true;
}

// Report from the 1st of `now`'s month up to `now`.
// Works mid-month (running total) and on the last day (full month).
// filters: 'all' | 'personal' | 'business' | { tag, account }.
//   byAccount : every bank account this month, ignoring the filters (so the list never jumps around)
//   byTag     : the personal / business split for the chosen account
//   the totals and categories follow both filters.
function buildReport(transactions, now, userMap = {}, filters = 'all') {
  const f = normaliseFilters(filters);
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
  const byAccount = {};

  for (const t of transactions) {
    if (t.ts < from.getTime() || t.ts > to.getTime()) continue;
    const credit = t.type === 'credit';

    const key = accountKey(t);
    const a = byAccount[key] || (byAccount[key] = { key, bank: bankOf(t), label: accountLabel(t), received: 0, spent: 0, count: 0 });
    a[credit ? 'received' : 'spent'] += t.amount;
    a.count++;

    if (f.account !== 'all' && key !== f.account) continue;
    const tag = tagOf(t);
    byTag[tag][credit ? 'received' : 'spent'] += t.amount;
    if (f.tag !== 'all' && tag !== f.tag) continue;
    count++;
    if (credit) received += t.amount;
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
  for (const k of Object.keys(byAccount)) {
    byAccount[k].received = round(byAccount[k].received);
    byAccount[k].spent = round(byAccount[k].spent);
    byAccount[k].net = round(byAccount[k].received - byAccount[k].spent);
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
    byAccount,
    // accounts sorted by bank name, then label
    accounts: Object.keys(byAccount)
      .map((k) => byAccount[k])
      .sort((x, y) => x.bank.localeCompare(y.bank) || x.label.localeCompare(y.label)),
    tagFilter: f.tag,
    accountFilter: f.account,
    isFullMonth: now.getTime() >= nextMonthStart(now).getTime() - 24 * 3600 * 1000,
  };
}

// Report for a finished month (given any date inside that month).
function buildFullMonthReport(transactions, anyDateInMonth, userMap = {}, filters = 'all') {
  const endOfMonth = new Date(nextMonthStart(anyDateInMonth).getTime() - 1);
  return buildReport(transactions, endOfMonth, userMap, filters);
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

module.exports = { createLedger, buildReport, buildFullMonthReport, monthEndReportDue, monthKey, tagOf, matches };
