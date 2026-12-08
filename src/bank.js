// bank.js - decides whether an incoming message is a real bank debit/credit alert.
const { parseAlert } = require('./parser');

// Indian bank SMS come from DLT headers like "AX-HDFCBK-S", "VM-SBIINB", "JD-ICICIT".
// Personal numbers (+91 98xxxxxxx) never match, which blocks spoofed lookalikes
// sent from normal phone numbers.
const SENDER_RE = /^(?:[A-Za-z]{2}-[A-Za-z0-9]{3,9}(?:-[A-Za-z])?|[A-Z]{4,11})$/;

// Verified business names shown by Google Messages or Truecaller, e.g. "HDFC Bank".
const BANK_NAME_RE =
  /\b(bank|upi|hdfc|icici|sbi|axis|kotak|pnb|canara|idfc|indusind|bandhan|federal|rbl|paytm|phonepe|gpay|google pay|amazon pay|bhim)\b/i;

function looksLikeBankSender(sender) {
  const s = sender.trim();
  return SENDER_RE.test(s) || (s.length <= 40 && BANK_NAME_RE.test(s));
}

// Things that look like money messages but aren't a completed transaction.
const NOISE_RE =
  /\b(otp|one[- ]time password|verification code|pre-?approved|apply now|congratulations|will be debited|is due|due on|min(imum)? amount due|requested? (money|rs)|collect request|mandate)\b/i;

// sender: SMS header, or the notification's title/app label.
function isBankMessage(sender, body) {
  if (!sender || !body) return false;
  if (!looksLikeBankSender(sender)) return false;
  if (NOISE_RE.test(body)) return false;
  return parseAlert(body) !== null;
}

// Full pipeline: returns a transaction or null.
// receivedAt = the time the alert arrived (ms since epoch).
function toTransaction(sender, body, receivedAt) {
  if (!isBankMessage(sender, body)) return null;
  const p = parseAlert(body);
  return { ...p, ts: receivedAt, sender: sender.trim() };
}

module.exports = { isBankMessage, toTransaction };
