// csv.js - turns a month of transactions into a CSV that opens cleanly in Excel / Google Sheets.
const { categorize } = require('./parser');
const { tagOf } = require('./report');
const { bankOf, accountKey, accountPlainLabel } = require('./banks');

const pad = (n) => String(n).padStart(2, '0');
const dateStr = (ts) => {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
};
const timeStr = (ts) => {
  const d = new Date(ts);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
};

// Merchant names and references come from SMS text, which anyone can write. Spreadsheet apps run
// cells that start with = + - @ as formulas, so those get a leading apostrophe.
function safeText(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s;
}

function cell(v) {
  const s = String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

const money = (n) => (Math.round(n * 100) / 100).toFixed(2);

// Transactions from `from` to `to` (Date objects), oldest first, then a summary block.
function buildCsv(transactions, from, to, userMap = {}) {
  const rows = [['Date', 'Time', 'Type', 'Amount (INR)', 'Merchant', 'Category', 'Tag', 'Bank', 'Account', 'Bank ref']];
  const list = transactions
    .filter((t) => t.ts >= from.getTime() && t.ts <= to.getTime())
    .sort((a, b) => a.ts - b.ts);

  let received = 0, spent = 0;
  const tags = { personal: { received: 0, spent: 0 }, business: { received: 0, spent: 0 } };
  const cats = {};
  const accts = {};

  for (const t of list) {
    const credit = t.type === 'credit';
    const tag = tagOf(t);
    const category = credit ? 'Income' : categorize(t.merchant, userMap);
    if (credit) received += t.amount; else spent += t.amount;
    tags[tag][credit ? 'received' : 'spent'] += t.amount;
    if (!credit) cats[category] = (cats[category] || 0) + t.amount;
    const ak = accountKey(t);
    const a = accts[ak] || (accts[ak] = { label: accountPlainLabel(t), received: 0, spent: 0 });
    a[credit ? 'received' : 'spent'] += t.amount;
    rows.push([
      dateStr(t.ts), timeStr(t.ts), credit ? 'Received' : 'Spent', money(t.amount),
      safeText(t.merchant), safeText(category), tag === 'business' ? 'Business' : 'Personal',
      safeText(bankOf(t)), t.account ? (t.accountType === 'card' ? 'Card xx' : 'xx') + String(t.account).slice(-4) : '',
      safeText(t.ref),
    ]);
  }

  rows.push([]);
  rows.push(['Summary']);
  rows.push(['Period', dateStr(from.getTime()) + ' to ' + dateStr(to.getTime())]);
  rows.push(['Total received', money(received)]);
  rows.push(['Total spent', money(spent)]);
  rows.push(['Net', money(received - spent)]);
  rows.push(['Personal received', money(tags.personal.received)]);
  rows.push(['Personal spent', money(tags.personal.spent)]);
  rows.push(['Business received', money(tags.business.received)]);
  rows.push(['Business spent', money(tags.business.spent)]);
  rows.push([]);
  rows.push(['By account', 'Received', 'Spent']);
  for (const k of Object.keys(accts).sort()) rows.push([safeText(accts[k].label), money(accts[k].received), money(accts[k].spent)]);
  rows.push([]);
  rows.push(['Spent by category']);
  for (const c of Object.keys(cats).sort((a, b) => cats[b] - cats[a])) rows.push([safeText(c), money(cats[c])]);

  // BOM so Excel reads the file as UTF-8 (rupee sign, Hindi names).
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

// Hisaab-It-2026-12.csv, or Hisaab-It-2026-12-to-09.csv when the month isn't finished.
// `scope` (optional) is added to the name, e.g. an account: Hisaab-It-2026-12-HDFC-Bank-xx1234.csv
function csvFileName(from, to, scope) {
  const lastDay = new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate();
  let base = 'Hisaab-It-' + from.getFullYear() + '-' + pad(from.getMonth() + 1);
  const safe = String(scope || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (safe) base += '-' + safe;
  return to.getDate() === lastDay && to.getMonth() === from.getMonth()
    ? base + '.csv'
    : base + '-to-' + pad(to.getDate()) + '.csv';
}

module.exports = { buildCsv, csvFileName, safeText };
