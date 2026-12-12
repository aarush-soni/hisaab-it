// parser.js - turns a bank/UPI alert text into a structured transaction.
// Pure JS, no dependencies. Works in Termux (node), the browser, and Capacitor.

const DEVANAGARI = '०१२३४५६७८९';

function normalise(text) {
  return String(text)
    .replace(/[०-९]/g, (d) => String(DEVANAGARI.indexOf(d)))
    .replace(/[​-‍﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---- Amount ----------------------------------------------------------------------------
// Words that mean the number after them is not what moved: balances, limits, fees.
const NOT_THE_AMOUNT = /(?:bal(?:ance)?|avl|avail(?:able)?|limit|outstanding|due|charges?|fees?)[^.]{0,30}$/i;

function findAmount(t) {
  // Currency word first, then the number. Handles Rs.6000, Rs 6,000.00, INR 6000, Rs:6000,
  // Rs6000.0, Rs.6,000/-, and the rupee sign. The letter check stops "others 24x7" counting as "rs 24".
  const re = /(^|[^A-Za-z])(?:rs|inr|rupees|रु|₹)\s*\.?\s*[:\-]?\s*\/?\s*(\d[\d,]*(?:\.\d+)?)/gi;
  const found = [];
  let m;
  while ((m = re.exec(t))) {
    const value = parseFloat(m[2].replace(/,/g, ''));
    if (!(value > 0)) continue;
    const start = m.index + m[1].length;
    const before = t.slice(Math.max(0, start - 40), start);
    found.push({ value, skip: NOT_THE_AMOUNT.test(before) });
  }
  if (found.length) return (found.find((f) => !f.skip) || found[0]).value;

  // No currency word, e.g. "debited by 6000.0"
  const f = t.match(/\b(?:debited|credited|withdrawn|deposited|sent|received|paid)\s+(?:by|for|with|of)\s+(\d[\d,]*(?:\.\d+)?)/i);
  if (f) {
    const v = parseFloat(f[1].replace(/,/g, ''));
    if (v > 0) return v;
  }
  return null;
}

// ---- Direction -------------------------------------------------------------------------
const DEBIT_WORDS = /\b(debited|debit|withdrawn|withdrawal|sent|paid|spent|purchased?|deducted|used for|(?:trf|transfer(?:red)?) to)\b/i;
const CREDIT_WORDS = /\b(credited|credit|received|deposited|refund(?:ed)?)\b/i;

function findType(t) {
  // "credit card" and "credit limit" say nothing about which way the money went.
  const s = t.replace(/credit\s+(?:card|limit)|available\s+credit/gi, ' ');
  const d = s.search(DEBIT_WORDS);
  const c = s.search(CREDIT_WORDS);
  if (d !== -1 || c !== -1) {
    if (c === -1) return 'debit';
    if (d === -1) return 'credit';
    return d < c ? 'debit' : 'credit';
  }
  // Short forms some banks use: "Rs.6000 Dr. from A/C ... Cr. to ..."
  const d2 = s.search(/\bdr\b\.?/i);
  const c2 = s.search(/\bcr\b\.?/i);
  if (d2 === -1 && c2 === -1) return null;
  if (c2 === -1) return 'debit';
  if (d2 === -1) return 'credit';
  return d2 < c2 ? 'debit' : 'credit';
}

// ---- Account or card -------------------------------------------------------------------
const ACCT_RE = /\b(?:a\/c|ac(?:ct)?|account)\b\.?\s*(?:no\.?|number|num|ending(?:\s+(?:with|in))?)?\s*[:\-]?\s*[xX*•.\-]*\s*(\d{3,})/i;
const CARD_RE = /\bcard\b\.?\s*(?:no\.?|number|ending(?:\s+(?:with|in))?)?\s*[:\-]?\s*[xX*•.\-]*\s*(\d{4})\b/i;

function findAccount(t) {
  const a = ACCT_RE.exec(t);
  const c = CARD_RE.exec(t);
  const last4 = (d) => (d.length > 4 ? d.slice(-4) : d);
  if (a && (!c || a.index <= c.index)) return { account: last4(a[1]), accountType: 'account' };
  if (c) return { account: c[1], accountType: 'card' };
  // Only a masked number, e.g. "debited from HDFC Bank XX1234"
  const x = /(?:^|[^A-Za-z0-9])[xX*•]+(\d{4})(?!\d)/.exec(t);
  if (x) return { account: x[1], accountType: 'account' };
  return { account: null, accountType: null };
}

// ---- Who was paid / who paid -----------------------------------------------------------
function findMerchant(t, type) {
  const patterns =
    type === 'debit'
      ? [
          /\bto VPA\s+([\w.\-]+@[\w.\-]+)/i,
          /\bUPI\/(?:P2A|P2M|P2P)\/\d+\/([^\/]+?)(?:\/|\s+SMS|$)/i,
          /\b(?:trf|transfer(?:red)?) to\s+(.+?)(?:\s+(?:ref\w*|on|upi)\b|\.|$)/i,
          /\bto\s+([\w.\-]+@[\w.\-]+)/i,
          /\bto\s+(.+?)\s+on\s+\d/i,
          /\bat\s+(.+?)\s+(?:on|ref)\b/i,
          /\bat\s+([A-Z][A-Za-z0-9&'. -]{2,30}?)\./,
        ]
      : [
          /\bfrom VPA\s+([\w.\-]+@[\w.\-]+)/i,
          /\bby UPI from\s+(.+?)(?:\s+(?:ref|on)\b|\.|$)/i,
          /\bfrom\s+([\w.\-]+@[\w.\-]+)/i,
          /\bfrom\s+(.+?)\s+(?:on|ref)\b/i,
          /\bfrom\s+(.+?)(?:\.|$)/i,
        ];
  for (const p of patterns) {
    const m = t.match(p);
    if (m) {
      const cleaned = m[1].replace(/[.,;:]+$/, '').trim();
      if (cleaned && !/^a\/c|^ac(?:ct)?\b|^account\b/i.test(cleaned) && cleaned.length <= 60) return cleaned;
    }
  }
  return null;
}

function findRef(t) {
  const m =
    t.match(/\bref(?:erence)?(?:\s*no\.?)?\s*[:\-]?\s*(\d{6,})/i) ||
    t.match(/\b(?:upi|rrn|utr)\s*(?:ref(?:\s*no\.?)?)?\s*[:\-]\s*(\d{9,})/i);
  return m ? m[1] : null;
}

// ---- Public ----------------------------------------------------------------------------
function parseAlert(text) {
  if (!text || typeof text !== 'string') return null;
  const t = normalise(text);

  const amount = findAmount(t);
  if (amount === null) return null;
  const type = findType(t);
  if (type === null) return null;

  const { account, accountType } = findAccount(t);
  return {
    amount,
    type, // 'debit' | 'credit'
    merchant: findMerchant(t, type), // may be null
    account, // last digits of the account or card, may be null
    accountType, // 'account' | 'card' | null
    ref: findRef(t),
    // Date is not parsed on purpose: use the time the alert arrived.
  };
}

// ---- Rule-based categories ----
const RULES = [
  { category: 'Food', words: ['swiggy', 'zomato', 'dominos', 'mcdonald', 'cafe', 'restaurant', 'bakery', 'tea', 'chai', 'blinkit', 'zepto', 'bigbasket'] },
  { category: 'Transport', words: ['uber', 'ola', 'rapido', 'irctc', 'redbus', 'fastag', 'petrol', 'fuel'] },
  { category: 'Bills', words: ['airtel', 'jio', 'vodafone', 'bsnl', 'electricity', 'recharge', 'broadband', 'gas'] },
  { category: 'Shopping', words: ['amazon', 'flipkart', 'myntra', 'meesho'] },
  { category: 'Entertainment', words: ['netflix', 'spotify', 'hotstar', 'bookmyshow', 'youtube'] },
];

// userMap: { 'tea stall': 'Business Supplies' } - remembered choices win over rules
function categorize(merchant, userMap = {}) {
  if (!merchant) return 'Uncategorized';
  const key = merchant.toLowerCase();
  if (userMap[key]) return userMap[key];
  for (const rule of RULES) {
    if (rule.words.some((w) => key.includes(w))) return rule.category;
  }
  return 'Uncategorized';
}

if (typeof module !== 'undefined') module.exports = { parseAlert, categorize };
