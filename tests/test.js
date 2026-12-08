// Run: node test.js
// Add your OWN bank alerts to `samples` (remove names/account numbers first).
const { parseAlert, categorize } = require('../src/parser');

const samples = [
  {
    text: 'Rs.250.00 debited from A/c XX1234 on 07-12-26 to VPA swiggy@icici (UPI Ref No 123456789012)',
    expect: { amount: 250, type: 'debit', merchant: 'swiggy@icici', account: '1234', ref: '123456789012' },
  },
  {
    text: 'Sent Rs.150.00 From HDFC Bank A/C *1234 To TEA STALL On 07/12/26 Ref 123456789012',
    expect: { amount: 150, type: 'debit', merchant: 'TEA STALL', account: '1234', ref: '123456789012' },
  },
  {
    text: 'Dear UPI user A/C X1234 debited by 150.0 on date 07Dec26 trf to RAVI KUMAR Refno 123456789012',
    expect: { amount: 150, type: 'debit', merchant: 'RAVI KUMAR', account: '1234', ref: '123456789012' },
  },
  {
    text: 'Rs 5,000.00 credited to A/c XX1234 on 07-12-26 by UPI from ANITA SHARMA Ref 987654321098',
    expect: { amount: 5000, type: 'credit', merchant: 'ANITA SHARMA', account: '1234', ref: '987654321098' },
  },
];

let failed = 0;
for (const s of samples) {
  const got = parseAlert(s.text);
  for (const key of Object.keys(s.expect)) {
    if (!got || got[key] !== s.expect[key]) {
      failed++;
      console.log('FAIL:', s.text.slice(0, 60) + '...');
      console.log('  field:', key, '| expected:', s.expect[key], '| got:', got && got[key]);
    }
  }
}

console.log('categorize swiggy@icici ->', categorize('swiggy@icici'));
console.log('categorize TEA STALL ->', categorize('TEA STALL'));
console.log('remembered choice ->', categorize('TEA STALL', { 'tea stall': 'Business Supplies' }));
console.log(failed === 0 ? 'All parser tests passed' : failed + ' check(s) failed');
