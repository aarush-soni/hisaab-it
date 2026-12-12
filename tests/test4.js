// Run: node tests/test4.js  (sample alerts, banks and accounts)
const { isBankMessage, toTransaction, looksLikeMissedAlert } = require('../src/bank');
const { identifyBank, accountKey, accountLabel } = require('../src/banks');
const { createLedger, buildReport, matches } = require('../src/report');
const { buildCsv, csvFileName } = require('../src/csv');
const corpus = require('./corpus-data');

let failed = 0;
const check = (name, ok, extra) => { if (!ok) { failed++; console.log('FAIL:', name, extra === undefined ? '' : extra); } };

// ---- Every sample alert: accepted/ignored correctly, and read correctly ----
for (const c of corpus) {
  const label = c.text.slice(0, 55);
  const tx = toTransaction(c.sender, c.text, 1);
  if (!c.accept) { check('ignored: ' + label, tx === null); continue; }
  check('accepted: ' + label, tx !== null);
  if (!tx) continue;
  for (const k of ['amount', 'type', 'account', 'accountType', 'ref', 'merchant', 'bank']) {
    if (c[k] !== undefined) check(k + ' of: ' + label, tx[k] === c[k], 'got ' + JSON.stringify(tx[k]) + ' expected ' + JSON.stringify(c[k]));
  }
}

// ---- Specific bug regressions ----
const okBody = 'Rs.6,000.00 debited from A/c XX1234 on 11-12-26 to VPA ravi@ybl (UPI Ref No 634512345678). Never share OTP, CVV or PIN with anyone.';
check('"Never share OTP" footer does not hide a real alert', isBankMessage('AX-HDFCBK-S', okBody));
check('real OTP message is dropped', !isBankMessage('AX-HDFCBK-S', 'Your OTP is 482913 for Rs.6,000.00 payment. Debit pending.'));
check('amount 6000 not 2', toTransaction('AX-HDFCBK-S', okBody, 1).amount === 6000);
check('balance is never the amount', toTransaction('AX-HDFCBK-S', 'Avl Bal Rs 2,000.00. Rs 6000.00 debited from A/c XX1234', 1).amount === 6000);
check('"others 24x7" is not a rupee amount', toTransaction('AX-HDFCBK-S', 'Others 24x7 helpline 1800. Rs.6000.00 debited from A/c XX1234', 1).amount === 6000);

// ---- Missed-alert safety net ----
check('unreadable alert is flagged', looksLikeMissedAlert('AX-HDFCBK-S', 'Txn of Rs 6000 UPI done on your acct'));
check('readable alert is not flagged', !looksLikeMissedAlert('AX-HDFCBK-S', okBody));
check('otp is not flagged', !looksLikeMissedAlert('AX-HDFCBK-S', 'Your OTP is 482913 for Rs.6000 txn'));
check('contact message is not flagged', !looksLikeMissedAlert('Rahul', 'Txn of Rs 6000 UPI done on your acct'));

// ---- Bank + account detection ----
check('same account, different sender codes', accountKey({ sender: 'VM-HDFCBN', account: '1234' }) === accountKey({ sender: 'HDFC Bank', account: '1234' }));
check('card and account are different', accountKey({ sender: 'HDFC Bank', account: '1234' }) !== accountKey({ sender: 'HDFC Bank', account: '1234', accountType: 'card' }));
check('different digits are different accounts', accountKey({ sender: 'HDFC Bank', account: '1234' }) !== accountKey({ sender: 'HDFC Bank', account: '5678' }));
check('label', accountLabel({ sender: 'AX-HDFCBK-S', account: '1234' }) === 'HDFC Bank ••1234');
check('UPI handle does not decide the bank', identifyBank('AX-UNKNWN-S', 'Rs 5 debited to VPA shop@icici') === null);
check('State Bank is not Bank of India', identifyBank('X', 'from State Bank of India') === 'SBI');
check('SBI Card is not SBI', identifyBank('VM-SBICRD-S', '') === 'SBI Card');

// ---- Per-account report ----
const at = (day, h = 12) => new Date(2026, 11, day, h).getTime();
const ledger = createLedger();
const add = (sender, text, ts) => ledger.add(toTransaction(sender, text, ts));
add('AX-HDFCBK-S', 'Rs.5,000.00 credited to a/c XXXXXX1234 on 02-12-26 by a/c linked to VPA anita@okicici (UPI Ref No 100000000001).', at(2));
add('AX-HDFCBK-S', 'Sent Rs.250.00 From HDFC Bank A/C *1234 To SWIGGY On 05/12/26 Ref 100000000002', at(5));
add('VM-SBIINB', 'Dear SBI UPI User, ur A/c X9876-debited by Rs1200.0 on 06Dec26 trf to RAVI KUMAR Refno 100000000003.', at(6));
add('AD-KOTAKB', 'Received Rs.800.00 in your Kotak Bank AC X4455 from anita@okaxis on 07-12-26.UPI Ref:100000000004.', at(7));
add('AX-HDFCBK-S', 'Spent Rs.300.00 On HDFC Bank Card x4321 At AMAZON On 2026-12-08:10:11:12.', at(8));
ledger.add({ amount: 99, type: 'debit', merchant: 'Old', ts: at(3), sender: 'VM-SBIINB' }); // saved by an older version: no bank field

const now = new Date(2026, 11, 9, 20);
const all = buildReport(ledger.items, now);
check('five accounts: HDFC, HDFC card, Kotak, SBI, and SBI entries with no digits', all.accounts.length === 5, all.accounts.map((a) => a.label).join(' | '));
check('overall totals', all.received === 5800 && all.spent === 250 + 1200 + 300 + 99);
const byLabel = Object.fromEntries(all.accounts.map((a) => [a.label, a]));
check('HDFC account', byLabel['HDFC Bank ••1234'].received === 5000 && byLabel['HDFC Bank ••1234'].spent === 250);
check('HDFC card separate', byLabel['HDFC Bank card ••4321'].spent === 300 && byLabel['HDFC Bank card ••4321'].received === 0);
check('Kotak account', byLabel['Kotak Mahindra Bank ••4455'].received === 800);
check('SBI account', byLabel['SBI ••9876'].spent === 1200);
check('legacy entry grouped by sender bank, no digits', byLabel['SBI'] && byLabel['SBI'].spent === 99, Object.keys(byLabel).join(' | '));
check('accounts sorted by bank name', all.accounts.map((a) => a.bank).join() === [...all.accounts.map((a) => a.bank)].sort().join());

const hdfcKey = accountKey({ sender: 'AX-HDFCBK-S', account: '1234' });
const hdfc = buildReport(ledger.items, now, {}, { tag: 'all', account: hdfcKey });
check('account filter totals', hdfc.received === 5000 && hdfc.spent === 250 && hdfc.count === 2);
check('account list ignores the filter', hdfc.accounts.length === 5);
check('account filter + tag filter', buildReport(ledger.items, now, {}, { tag: 'business', account: hdfcKey }).count === 0);
check('old string filter still works', buildReport(ledger.items, now, {}, 'personal').count === 6);
check('matches()', matches(ledger.items[0], { account: hdfcKey }) && !matches(ledger.items[2], { account: hdfcKey }));

// ---- CSV for one account ----
const only = ledger.items.filter((t) => matches(t, { account: hdfcKey }));
const csv = buildCsv(only, new Date(2026, 11, 1), now);
check('csv only has that account', csv.includes('HDFC Bank,xx1234') && !csv.includes('Kotak') && !csv.includes('SBI'));
check('csv by-account block', csv.includes('HDFC Bank xx1234,5000.00,250.00'));
check('csv card account column', buildCsv(ledger.items, new Date(2026, 11, 1), now).includes('HDFC Bank,Card xx4321'));
check('file name with account', csvFileName(new Date(2026, 11, 1), new Date(2026, 11, 9), 'HDFC Bank xx1234') === 'Hisaab-It-2026-12-HDFC-Bank-xx1234-to-09.csv');
check('file name without scope unchanged', csvFileName(new Date(2026, 11, 1), new Date(2026, 11, 9)) === 'Hisaab-It-2026-12-to-09.csv');

console.log(failed === 0 ? 'All sample-alert, bank and account tests passed (' + corpus.length + ' alerts)' : failed + ' check(s) failed');
process.exitCode = failed ? 1 : 0;
