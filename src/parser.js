// parser.js - turns a bank/UPI alert text into a structured transaction.
// Pure JS, no dependencies. Works in Termux (node), the browser, and Capacitor.

function parseAlert(text) {
  if (!text || typeof text !== 'string') return null;
  const t = text.replace(/\s+/g, ' ').trim();

  // 1. Amount
  const amountMatch =
    t.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i) ||
    t.match(/(?:debited|credited)\s+by\s+([\d,]+(?:\.\d{1,2})?)/i);
  if (!amountMatch) return null;
  const amount = parseFloat(amountMatch[1].replace(/,/g, ''));
  if (!(amount > 0)) return null;

  // 2. Direction: whichever keyword appears first wins
  const debitIdx = t.search(/\b(debited|sent|paid|spent|withdrawn|purchase)\b/i);
  const creditIdx = t.search(/\b(credited|received|deposited)\b/i);
  if (debitIdx === -1 && creditIdx === -1) return null;
  let type;
  if (debitIdx === -1) type = 'credit';
  else if (creditIdx === -1) type = 'debit';
  else type = debitIdx < creditIdx ? 'debit' : 'credit';

  // 3. Merchant / counterparty
  const patterns =
    type === 'debit'
      ? [
          /\bto VPA\s+([\w.\-]+@[\w.\-]+)/i,
          /\b(?:trf|transfer(?:red)?) to\s+(.+?)(?:\s+(?:ref\w*|on|upi)\b|\.|$)/i,
          /\bto\s+(.+?)\s+on\s+\d/i,
          /\bat\s+(.+?)\s+(?:on|ref)\b/i,
        ]
      : [
          /\bfrom VPA\s+([\w.\-]+@[\w.\-]+)/i,
          /\bby UPI from\s+(.+?)(?:\s+(?:ref|on)\b|\.|$)/i,
          /\bfrom\s+(.+?)\s+(?:on|ref)\b/i,
        ];
  let merchant = null;
  for (const p of patterns) {
    const m = t.match(p);
    if (m) {
      const cleaned = m[1].replace(/[.,;:]+$/, '').trim();
      if (cleaned && !/^a\/c/i.test(cleaned)) {
        merchant = cleaned;
        break;
      }
    }
  }

  // 4. Account last digits and reference number
  const acct = t.match(/(?:a\/c|acct|account)\s*(?:no\.?)?\s*[xX*]*\s*(\d{3,4})\b/i);
  const ref = t.match(/ref(?:erence)?(?:\s*no\.?)?\s*[:\-]?\s*(\d{6,})/i);

  return {
    amount,
    type, // 'debit' | 'credit'
    merchant, // may be null if not found
    account: acct ? acct[1] : null,
    ref: ref ? ref[1] : null,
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
