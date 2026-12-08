// bank.js - decides whether an incoming message is a real bank debit/credit alert.
const { parseAlert } = require('./parser');

// Indian bank SMS come from DLT headers like "AX-HDFCBK-S", "VM-SBIINB", "JD-ICICIT".
// Personal numbers (+91 98xxxxxxx) never match, which blocks spoofed lookalikes
// sent from normal phone numbers.
const SENDER_RE = /^(?:[A-Za-z]{2}-[A-Za-z0-9]{3,9}(?:-[A-Za-z])?|[A-Z]{4,11})$/;

// Things that look like money messages but aren't a completed transaction.
const NOISE_RE =
  /\b(otp|one[- ]time password|verification code|pre-?approved|apply now|congratulations|will be debited|is due|due on|min(imum)? amount due|requested? (money|rs)|collect request|mandate)\b/i;

// sender: SMS header, or the notification's title/app label.
function isBankMessage(sender, body) {
  if (!sender || !body) return false;
  if (!SENDER_RE.test(sender.trim())) return false;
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
