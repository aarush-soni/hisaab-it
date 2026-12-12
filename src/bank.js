// bank.js - decides whether an incoming message is a real bank debit/credit alert.
const { parseAlert } = require('./parser');
const { identifyBank } = require('./banks');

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

// A real one-time-password message carries the code: "OTP is 123456" or "123456 is your OTP".
// Many genuine bank alerts only END with "Never share OTP/CVV/PIN", which has no code. Those must stay.
// Must match OTP in native/NotificationCaptureService.java.
const OTP_CODE_RE =
  /\b(?:otp|verification code|security code|one[- ]time (?:password|code))\b\W{0,12}(?:is\W{0,3})?\d{4,8}\b|\b\d{4,8}\b\s+is\s+(?:your|the|an?)\s+(?:otp|verification code|security code|one[- ]time (?:password|code))/i;

// Messages that mention money but are not a completed transaction.
const NOISE_RE =
  /\b(pre-?approved|apply now|congratulations|will be (?:debited|credited|reversed|refunded|auto-?debited)|is due|due on|min(?:imum)? amount due|requested? (?:money|rs)|has requested|collect request|mandate (?:created|registered|set ?up|revoked|paused|cancell?ed)|failed|declined|unsuccessful|not successful|could not be processed|insufficient (?:funds|balance)|rejected)\b/i;

// sender: SMS header, or the notification's title/app label.
function isBankMessage(sender, body) {
  if (!sender || !body) return false;
  if (!looksLikeBankSender(sender)) return false;
  if (OTP_CODE_RE.test(body) || NOISE_RE.test(body)) return false;
  return parseAlert(body) !== null;
}

// Full pipeline: returns a transaction or null.
// receivedAt = the time the alert arrived (ms since epoch).
function toTransaction(sender, body, receivedAt) {
  if (!isBankMessage(sender, body)) return null;
  const p = parseAlert(body);
  return { ...p, ts: receivedAt, sender: sender.trim(), bank: identifyBank(sender, body) };
}

// A message from a bank sender that looks like a money alert but could not be read.
// The app keeps these so nothing silently disappears.
const AMOUNT_HINT = /(?:^|[^A-Za-z])(?:rs|inr|rupees|रु|₹)\s*\.?\s*[:\-]?\s*[\d०-९]/i;
const TXN_HINT = /\b(debit(?:ed)?|credit(?:ed)?|dr|cr|sent|received|paid|spent|withdrawn|deposited|transfer(?:red)?|txn|transaction|upi)\b/i;

function looksLikeMissedAlert(sender, body) {
  if (!sender || !body) return false;
  if (!looksLikeBankSender(sender)) return false;
  if (OTP_CODE_RE.test(body) || NOISE_RE.test(body)) return false;
  return AMOUNT_HINT.test(body) && TXN_HINT.test(body) && parseAlert(body) === null;
}

module.exports = { isBankMessage, toTransaction, looksLikeMissedAlert, OTP_CODE_RE };
