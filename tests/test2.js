// Run: node test2.js
const { isBankMessage, toTransaction } = require('../src/bank');
const { createLedger, buildReport, buildFullMonthReport, monthEndReportDue } = require('../src/report');

let failed = 0;
const check = (name, ok) => {
  if (!ok) { failed++; console.log('FAIL:', name); }
};

// ---- 1. Bank detection ----
const debit = 'Rs.250.00 debited from A/c XX1234 on 07-12-26 to VPA swiggy@icici (UPI Ref No 123456789012)';
const credit = 'Rs 5,000.00 credited to A/c XX1234 on 07-12-26 by UPI from ANITA SHARMA Ref 987654321098';
check('bank debit accepted', isBankMessage('AX-HDFCBK-S', debit));
check('bank credit accepted', isBankMessage('VM-SBIINB', credit));
check('personal number rejected', !isBankMessage('+919876543210', debit));
check('otp rejected', !isBankMessage('AX-HDFCBK-S', 'Your OTP for Rs.250.00 payment is 123456. Do not share.'));
check('promo rejected', !isBankMessage('AX-HDFCBK-S', 'Pre-approved loan of Rs.5,00,000 credited instantly! Apply now'));
check('autopay notice rejected', !isBankMessage('AX-HDFCBK-S', 'Rs.499.00 will be debited from A/c XX1234 on 10-12-26'));
check('non-money text rejected', !isBankMessage('AX-HDFCBK-S', 'Your statement is ready to view.'));

// ---- 2 & 3. Reports ----
const d = (y, m, day, h = 12) => new Date(y, m - 1, day, h).getTime();
const ledger = createLedger();
const mk = (sender, text, ts) => toTransaction(sender, text, ts);

// November (a finished month)
ledger.add(mk('AX-HDFCBK-S', credit.replace('987654321098', '111111111111'), d(2026, 11, 3)));
ledger.add(mk('AX-HDFCBK-S', debit.replace('123456789012', '222222222222'), d(2026, 11, 28)));
// December
ledger.add(mk('AX-HDFCBK-S', credit, d(2026, 12, 2)));              // +5000
ledger.add(mk('AX-HDFCBK-S', debit, d(2026, 12, 5)));               // -250 Food
ledger.add(mk('AX-HDFCBK-S', 'Rs.100.00 debited from A/c XX1234 on 07-12-26 to VPA uber@axis (UPI Ref No 333333333333)', d(2026, 12, 6)));

check('duplicate blocked', ledger.add(mk('AX-HDFCBK-S', debit, d(2026, 12, 5))) === false);
check('ledger size', ledger.items.length === 5);

// Mid-month: check on 7 Dec -> only 1-7 Dec counted, November ignored
const mid = buildReport(ledger.items, new Date(2026, 11, 7, 20));
check('mid received', mid.received === 5000);
check('mid spent', mid.spent === 350);
check('mid net', mid.net === 4650);
check('mid category', mid.byCategory.Food === 250 && mid.byCategory.Transport === 100);

// Checking on 4 Dec shouldn't include the 5th/6th
const early = buildReport(ledger.items, new Date(2026, 11, 4, 20));
check('early spent', early.spent === 0 && early.received === 5000);

// Full November
const nov = buildFullMonthReport(ledger.items, new Date(2026, 10, 15));
check('nov full', nov.received === 5000 && nov.spent === 250);

// ---- Month-end trigger ----
check('last day shows report', monthEndReportDue(new Date(2026, 11, 31, 9), '2026-11') === '2026-12');
check('not shown twice', monthEndReportDue(new Date(2026, 11, 31, 22), '2026-12') === null);
check('mid month nothing', monthEndReportDue(new Date(2026, 11, 15), '2026-11') === null);
check('catch-up next month', monthEndReportDue(new Date(2027, 0, 2), '2026-11') === '2026-12');
check('first run no spam', monthEndReportDue(new Date(2027, 0, 2), null) === null);
check('feb leap-safe last day', monthEndReportDue(new Date(2028, 1, 29, 9), '2028-01') === '2028-02');

console.log(failed === 0 ? 'All bank + report tests passed' : failed + ' check(s) failed');

// ---- Sender header shapes ----
(function () {
  const { isBankMessage } = require('../src/bank');
  const body = 'Rs.250.00 debited from A/c XX1234 on 07-12-26 to VPA swiggy@icici (UPI Ref No 123456789012)';
  const ok = (n, v) => { if (!v) { console.log('FAIL:', n); process.exitCode = 1; } };
  ok('brand-only header accepted', isBankMessage('HDFCBK', body));
  ok('DLT header with suffix accepted', isBankMessage('AX-HDFCBK-S', body));
  ok('saved contact name rejected', !isBankMessage('Rahul', body));
  ok('contact with digits rejected', !isBankMessage('Rahul 2', body));
  ok('phone number rejected', !isBankMessage('+919876543210', body));
  ok('verified name HDFC Bank accepted', isBankMessage('HDFC Bank', body));
  ok('verified name ICICI Bank accepted', isBankMessage('ICICI Bank', body));
  ok('Paytm accepted', isBankMessage('Paytm', body));
  ok('long personal text as sender rejected', !isBankMessage('Rahul told me about the bank yesterday evening ok', body));
  ok('friend name rejected', !isBankMessage('Priya Sharma', body));
  console.log('Sender header tests done');
})();
