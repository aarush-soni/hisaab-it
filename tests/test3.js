// Run: node tests/test3.js  (tags + CSV export)
const { buildReport, tagOf } = require('../src/report');
const { buildCsv, csvFileName, safeText } = require('../src/csv');

let failed = 0;
const check = (name, ok) => { if (!ok) { failed++; console.log('FAIL:', name); } };
const at = (day, h = 12) => new Date(2026, 11, day, h).getTime();

const items = [
  { amount: 5000, type: 'credit', merchant: 'ANITA SHARMA', ts: at(2), tag: 'business', ref: '111' },
  { amount: 250, type: 'debit', merchant: 'swiggy@icici', ts: at(5), ref: '222', account: '1234' },          // untagged = personal
  { amount: 1200, type: 'debit', merchant: 'AMAZON, SELLER "X"', ts: at(6), tag: 'business', ref: '333' },    // comma + quotes
  { amount: 80, type: 'debit', merchant: '=HYPERLINK("http://evil.example","pay")', ts: at(7), tag: 'personal', ref: '+444' },
  { amount: 999, type: 'debit', merchant: 'Old Month Shop', ts: new Date(2026, 10, 20).getTime() },          // November
];

// ---- Tags ----
check('untagged is personal', tagOf({}) === 'personal' && tagOf(null) === 'personal');
check('business tag', tagOf({ tag: 'business' }) === 'business');
check('junk tag is personal', tagOf({ tag: 'hacker' }) === 'personal');

const now = new Date(2026, 11, 9, 20);
const all = buildReport(items, now);
check('all received', all.received === 5000);
check('all spent', all.spent === 1530);
check('split business', all.byTag.business.received === 5000 && all.byTag.business.spent === 1200);
check('split personal', all.byTag.personal.received === 0 && all.byTag.personal.spent === 330);

const biz = buildReport(items, now, {}, 'business');
check('business view totals', biz.received === 5000 && biz.spent === 1200 && biz.count === 2);
check('business view keeps full split', biz.byTag.personal.spent === 330);
const per = buildReport(items, now, {}, 'personal');
check('personal view totals', per.received === 0 && per.spent === 330 && per.count === 2);
check('november excluded', all.count === 4);

// ---- CSV ----
const csv = buildCsv(items, new Date(2026, 11, 1), now);
check('has BOM', csv.charCodeAt(0) === 0xfeff);
check('CRLF line endings', csv.includes('\r\n') && !/[^\r]\n/.test(csv));
const lines = csv.replace('﻿', '').split('\r\n');
check('header', lines[0] === 'Date,Time,Type,Amount (INR),Merchant,Category,Tag,Bank,Account,Bank ref');
check('oldest first', lines[1].startsWith('2026-12-02') && lines[2].startsWith('2026-12-05'));
check('november not exported', !csv.includes('Old Month Shop'));
check('amount two decimals', lines[2].includes(',250.00,'));
check('income row', lines[1] === '2026-12-02,12:00,Received,5000.00,ANITA SHARMA,Income,Business,Other bank,,111');
check('account masked', lines[2].endsWith(',Other bank,xx1234,222'));
check('comma and quote escaped', csv.includes('"AMAZON, SELLER ""X"""'));
check('formula merchant neutralised', csv.includes(`"'=HYPERLINK(""http://evil.example"",""pay"")"`));
check('formula ref neutralised', csv.includes(",'+444\r\n"));
check('bank + account columns', csv.includes(',Personal,Other bank,xx1234,222'));
check('by-account block', csv.includes('By account,Received,Spent'));
check('no raw formula cell', !/(^|,)=HYPERLINK/m.test(csv));
check('summary totals', csv.includes('Total received,5000.00') && csv.includes('Total spent,1530.00') && csv.includes('Net,3470.00'));
check('summary tags', csv.includes('Business spent,1200.00') && csv.includes('Personal spent,330.00'));
check('category block', csv.includes('Spent by category') && csv.includes('Food,250.00'));

check('safeText leaves normal text', safeText('Swiggy') === 'Swiggy' && safeText(null) === '');
check('safeText minus', safeText('-5') === "'-5");

// ---- File names ----
check('full month name', csvFileName(new Date(2026, 11, 1), new Date(2026, 11, 31, 23, 59)) === 'Hisaab-It-2026-12.csv');
check('mid-month name', csvFileName(new Date(2026, 11, 1), new Date(2026, 11, 9)) === 'Hisaab-It-2026-12-to-09.csv');
check('feb leap year full month', csvFileName(new Date(2028, 1, 1), new Date(2028, 1, 29, 23, 59)) === 'Hisaab-It-2028-02.csv');

console.log(failed === 0 ? 'All tag + CSV tests passed' : failed + ' check(s) failed');
process.exitCode = failed ? 1 : 0;
