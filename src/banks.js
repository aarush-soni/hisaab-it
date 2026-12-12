// banks.js - which bank (and which account) a transaction belongs to.
//
// 1. The SMS sender code is the most reliable: AX-HDFCBK-S -> HDFCBK -> HDFC Bank.
// 2. Verified senders show a name instead ("HDFC Bank").
// 3. As a last resort the message text itself ("... - Axis Bank").
// Order matters: specific names come before general ones (SBI Card before SBI, State Bank of India
// before Bank of India).

const BANKS = [
  { name: 'SBI Card', codes: ['SBICRD', 'SBICARD'], re: /\bsbi card\b/i },
  { name: 'SBI', codes: ['SBI', 'SBMSMS', 'CBSSBI', 'ATMSBI'], re: /\bsbi\b|state bank of india/i },
  { name: 'HDFC Bank', codes: ['HDFC'], re: /\bhdfc\b/i },
  { name: 'ICICI Bank', codes: ['ICICI'], re: /\bicici\b/i },
  { name: 'Axis Bank', codes: ['AXIS'], re: /\baxis\b/i },
  { name: 'Kotak Mahindra Bank', codes: ['KOTAK', 'KMBL'], re: /\bkotak\b/i },
  { name: 'Punjab National Bank', codes: ['PNB'], re: /punjab national|\bpnb\b/i },
  { name: 'Bank of Baroda', codes: ['BOB', 'BARODA'], re: /bank of baroda|\bbob\b/i },
  { name: 'Canara Bank', codes: ['CANBNK', 'CANARA', 'CANBK', 'CNRB'], re: /\bcanara\b/i },
  { name: 'Union Bank of India', codes: ['UNION', 'UBINBK', 'UBIBNK', 'UBISMS'], re: /union bank/i },
  { name: 'IDFC FIRST Bank', codes: ['IDFC'], re: /\bidfc\b/i },
  { name: 'YES Bank', codes: ['YESBNK', 'YESBK', 'YESBANK'], re: /\byes bank\b/i },
  { name: 'IndusInd Bank', codes: ['INDUS'], re: /indusind/i },
  { name: 'Indian Bank', codes: ['INDBNK', 'INDIANB', 'INDBN'], re: /\bindian bank\b/i },
  { name: 'Indian Overseas Bank', codes: ['IOBC', 'IOBB', 'IOBS'], re: /indian overseas|\biob\b/i },
  { name: 'Central Bank of India', codes: ['CENTBK', 'CBOI', 'CENTRL'], re: /central bank of india/i },
  { name: 'UCO Bank', codes: ['UCOB', 'UCOS'], re: /\buco bank\b/i },
  { name: 'Bank of Maharashtra', codes: ['MAHABK', 'MAHAB', 'BOMBNK'], re: /bank of maharashtra/i },
  { name: 'Bank of India', codes: ['BOIIND', 'BOIB', 'BOIS'], re: /bank of india/i },
  { name: 'Punjab & Sind Bank', codes: ['PSBANK', 'PSBSMS'], re: /punjab (?:&|and) sind/i },
  { name: 'Federal Bank', codes: ['FEDBNK', 'FEDERAL'], re: /federal bank/i },
  { name: 'RBL Bank', codes: ['RBLBNK', 'RBLBK'], re: /\brbl\b/i },
  { name: 'IDBI Bank', codes: ['IDBI'], re: /\bidbi\b/i },
  { name: 'AU Small Finance Bank', codes: ['AUBANK', 'AUSFB'], re: /au small finance/i },
  { name: 'Bandhan Bank', codes: ['BANDHN', 'BDNBNK'], re: /bandhan/i },
  { name: 'South Indian Bank', codes: ['SIBSMS', 'SIBANK'], re: /south indian bank/i },
  { name: 'Karur Vysya Bank', codes: ['KVBANK', 'KVBSMS'], re: /karur vysya/i },
  { name: 'City Union Bank', codes: ['CUBANK', 'CUBSMS'], re: /city union/i },
  { name: 'Karnataka Bank', codes: ['KARBNK', 'KTKBNK'], re: /karnataka bank/i },
  { name: 'J&K Bank', codes: ['JKBANK', 'JKBSMS'], re: /jammu (?:&|and) kashmir bank|\bj&k bank\b/i },
  { name: 'Tamilnad Mercantile Bank', codes: ['TMBANK', 'TMBSMS'], re: /tamilnad mercantile/i },
  { name: 'DCB Bank', codes: ['DCBBNK', 'DCBSMS'], re: /\bdcb bank\b/i },
  { name: 'CSB Bank', codes: ['CSBBNK', 'CSBSMS'], re: /\bcsb bank\b/i },
  { name: 'Paytm Payments Bank', codes: ['PAYTMB', 'PYTMPB', 'PYTMBK'], re: /paytm payments bank/i },
  { name: 'Airtel Payments Bank', codes: ['AIRBNK', 'AIRPAY', 'APBL'], re: /airtel payments bank/i },
  { name: 'India Post Payments Bank', codes: ['IPPB', 'IPBMSG'], re: /india post payments|\bippb\b/i },
  { name: 'Jio Payments Bank', codes: ['JIOPB'], re: /jio payments bank/i },
  { name: 'Fino Payments Bank', codes: ['FINO'], re: /fino payments/i },
  { name: 'Standard Chartered', codes: ['SCBANK'], re: /standard chartered/i },
  { name: 'HSBC', codes: ['HSBC'], re: /\bhsbc\b/i },
  { name: 'Citibank', codes: ['CITI'], re: /\bciti(?:bank)?\b/i },
  { name: 'DBS Bank', codes: ['DBS'], re: /\bdbs\b/i },
  { name: 'Equitas Small Finance Bank', codes: ['EQUTAS', 'EQUITAS'], re: /equitas/i },
  { name: 'Ujjivan Small Finance Bank', codes: ['UJJIV', 'UJVSFB'], re: /ujjivan/i },
];

// "AX-HDFCBK-S" -> "HDFCBK", "HDFCBK" -> "HDFCBK", "HDFC Bank" -> "HDFCBANK"
function senderCode(sender) {
  const s = String(sender || '').trim();
  const m = s.match(/^[A-Za-z]{2}-([A-Za-z0-9]{3,9})(?:-[A-Za-z])?$/);
  return (m ? m[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// Returns the bank name, or null when it can't be told.
function identifyBank(sender, body) {
  const code = senderCode(sender);
  if (code) {
    for (const b of BANKS) {
      if (b.codes.some((c) => code === c || code.startsWith(c))) return b.name;
    }
  }
  const s = String(sender || '');
  for (const b of BANKS) if (b.re.test(s)) return b.name;

  // Message text. UPI handles like swiggy@icici name the shop's bank, not yours, so drop them first.
  const text = String(body || '').replace(/\S+@\S+/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  for (const b of BANKS) if (b.re.test(text)) return b.name;
  return null;
}

// ---- Accounts -------------------------------------------------------------------------
const OTHER = 'Other bank';

function bankOf(t) {
  return t.bank || identifyBank(t.sender, '') || OTHER;
}

function lastDigits(t) {
  return t.account ? String(t.account).slice(-4) : '';
}

// One id per bank account or card, e.g. "HDFC Bank|account|1234".
function accountKey(t) {
  return bankOf(t) + '|' + (t.accountType === 'card' ? 'card' : 'account') + '|' + lastDigits(t);
}

// "HDFC Bank ••1234", "HDFC Bank card ••4321", or just "HDFC Bank" when the digits are unknown.
function accountLabel(t) {
  const d = lastDigits(t);
  return bankOf(t) + (t.accountType === 'card' ? ' card' : '') + (d ? ' ••' + d : '');
}

// Same label without special characters, for spreadsheets and file names.
function accountPlainLabel(t) {
  const d = lastDigits(t);
  return bankOf(t) + (t.accountType === 'card' ? ' card' : '') + (d ? ' xx' + d : '');
}

if (typeof module !== 'undefined') {
  module.exports = { identifyBank, senderCode, bankOf, accountKey, accountLabel, accountPlainLabel, BANKS, OTHER };
}
