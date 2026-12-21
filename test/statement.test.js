import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeStatement,
  applyGroup,
  detectColumns,
  detectDateOrder,
  detectDelimiter,
  draftFromGroup,
  findRecurring,
  matchItem,
  merchantKey,
  merchantName,
  parseAmount,
  parseCsv,
  parseDate,
  periodForDays,
  readTransactions,
  suggestCategory,
} from '../app/statement.js';
import { normalizeItem } from '../app/store.js';

const TODAY = '2026-12-20';

test('amounts in every common spelling', () => {
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('-12.00'), -12);
  assert.equal(parseAmount('(12.00)'), -12);
  assert.equal(parseAmount('$9.99'), 9.99);
  assert.equal(parseAmount('9,99 €'), 9.99);
  assert.equal(parseAmount('₹1,299.00'), 1299);
  assert.equal(parseAmount('12.00 DR'), -12);
  assert.equal(parseAmount('12.00 CR'), 12);
  assert.equal(parseAmount('-$45.10'), -45.1);
  assert.equal(parseAmount('45.10-'), -45.1);
  assert.equal(parseAmount('1.234.567'), 1234567);
  assert.equal(parseAmount('1,234,567'), 1234567);
  assert.equal(parseAmount('12,5'), 12.5);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('Amount'), null);
});

test('dates in every common format', () => {
  assert.equal(parseDate('2026-03-09'), '2026-03-09');
  assert.equal(parseDate('2026-03-09 14:22:01'), '2026-03-09');
  assert.equal(parseDate('09/03/2026', 'dmy'), '2026-03-09');
  assert.equal(parseDate('03/09/2026', 'mdy'), '2026-03-09');
  assert.equal(parseDate('09.03.26'), '2026-03-09');
  assert.equal(parseDate('9 Mar 2026'), '2026-03-09');
  assert.equal(parseDate('Mar 9, 2026'), '2026-03-09');
  assert.equal(parseDate('20260309'), '2026-03-09');
  assert.equal(parseDate('31/02/2026'), null);
  assert.equal(parseDate('NETFLIX'), null);
  assert.equal(detectDateOrder(['01/02/2026', '15/02/2026']), 'dmy');
  assert.equal(detectDateOrder(['01/02/2026', '02/15/2026']), 'mdy');
  assert.equal(detectDateOrder(['01/02/2026'], 'mdy'), 'mdy');
});

test('CSV parsing with quotes, delimiters and a BOM', () => {
  assert.equal(detectDelimiter('a;b;c\n1;2;3\n'), ';');
  assert.equal(detectDelimiter('a\tb\n1\t2\n'), '\t');
  const rows = parseCsv('\uFEFFDate,Description,Amount\n2026-01-05,"NETFLIX.COM, LOS GATOS",-15.49\n2026-01-06,"Say ""hi""",-2\n');
  assert.deepEqual(rows[1], ['2026-01-05', 'NETFLIX.COM, LOS GATOS', '-15.49']);
  assert.deepEqual(rows[2], ['2026-01-06', 'Say "hi"', '-2']);
});

test('merchant keys drop the noise and names read well', () => {
  assert.equal(merchantKey('POS NETFLIX.COM 866-579-7172 CA 12/03'), 'netflix com ca');
  assert.equal(merchantKey('NETFLIX.COM 866-579-7172 #4412'), 'netflix com');
  assert.equal(merchantKey('Spotify AB Stockholm ref 7788123'), 'spotify ab stockholm');
  assert.equal(merchantName('spotify ab stockholm'), 'Spotify Stockholm');
  assert.equal(merchantName('netflix com'), 'Netflix');
  assert.equal(merchantName('bt group'), 'BT Group');
  assert.equal(suggestCategory('Netflix'), 'Subscription');
  assert.equal(suggestCategory('Anytime Fitness'), 'Membership');
  assert.equal(suggestCategory('Geico Insurance'), 'Insurance');
  assert.equal(suggestCategory('British Gas'), 'Home & utilities');
  assert.deepEqual(periodForDays(31), { unit: 'month', interval: 1 });
  assert.deepEqual(periodForDays(366), { unit: 'year', interval: 1 });
  assert.equal(periodForDays(7), null);
});

const SAMPLE = [
  'Transaction Date,Description,Amount,Balance',
  '03/01/2026,NETFLIX.COM 866-579-7172 CA,-15.49,1000.00',
  '05/01/2026,TESCO STORES 2041,-54.20,945.80',
  '12/01/2026,SPOTIFY AB STOCKHOLM,-9.99,935.81',
  '15/01/2026,SALARY ACME LTD,2500.00,3435.81',
  '20/01/2026,ANYTIME FITNESS DD,-29.00,3406.81',
  '03/02/2026,NETFLIX.COM 866-579-7172 CA,-15.49,3391.32',
  '09/02/2026,TESCO STORES 2041,-12.10,3379.22',
  '12/02/2026,SPOTIFY AB STOCKHOLM,-9.99,3369.23',
  '20/02/2026,ANYTIME FITNESS DD,-29.00,3340.23',
  '03/03/2026,NETFLIX.COM 866-579-7172 CA,-17.99,3322.24',
  '12/03/2026,SPOTIFY AB STOCKHOLM,-9.99,3312.25',
  '14/03/2026,TESCO STORES 2041,-80.00,3232.25',
  '20/03/2026,ANYTIME FITNESS DD,-29.00,3203.25',
  '14/03/2025,DOMAIN NAMES LTD,-12.00,100.00',
  '14/03/2026,DOMAIN NAMES LTD,-12.00,3191.25',
  '',
].join('\n');

test('columns are found from the header and the dates are day-first', () => {
  const rows = parseCsv(SAMPLE);
  const col = detectColumns(rows, { locale: 'en-GB' });
  assert.equal(col.header, true);
  assert.equal(col.date, 0);
  assert.equal(col.description, 1);
  assert.equal(col.amount, 2);
  assert.equal(col.order, 'dmy');
  const { list, skipped } = readTransactions(rows, col, { currency: 'GBP' });
  assert.equal(skipped, 1); // the salary is money in
  assert.equal(list.length, 14);
  assert.equal(list[0].date, '2025-03-14');
  assert.equal(list[1].amount, 15.49);
});

test('columns are found without a header, and card statements that list charges as positive numbers', () => {
  const rows = parseCsv('2026-01-03,NETFLIX.COM,15.49\n2026-02-03,NETFLIX.COM,15.49\n2026-03-03,NETFLIX.COM,15.49\n2026-03-05,CAFE,4.50\n');
  const col = detectColumns(rows);
  assert.equal(col.header, false);
  assert.equal(col.amount, 2);
  const { list } = readTransactions(rows, col);
  assert.equal(list.length, 4);
  assert.equal(list[0].amount, 15.49);
});

test('debit and credit columns', () => {
  const rows = parseCsv('Date;Details;Debit;Credit\n05.01.2026;VODAFONE;25,00;\n05.02.2026;VODAFONE;25,00;\n20.02.2026;REFUND;;10,00\n');
  const col = detectColumns(rows, { locale: 'de' });
  assert.equal(col.debit, 2);
  assert.equal(col.credit, 3);
  const { list } = readTransactions(rows, col, { currency: 'EUR' });
  assert.deepEqual(list.map((t) => t.amount), [25, 25]);
});

test('recurring charges are found with their rhythm, price changes and next date', () => {
  const rows = parseCsv(SAMPLE);
  const col = detectColumns(rows, { locale: 'en-GB' });
  const { list } = readTransactions(rows, col, { currency: 'GBP' });
  const groups = findRecurring(list, '2026-03-25');
  const names = groups.map((g) => g.name);
  assert.ok(names.includes('Netflix'), names.join());
  assert.ok(names.includes('Spotify Stockholm'));
  assert.ok(names.includes('Anytime Fitness'));
  assert.ok(names.includes('Domain Names'));
  assert.ok(!names.some((n) => /tesco/i.test(n)), 'a shop with different amounts is not a subscription');
  const netflix = groups.find((g) => g.name === 'Netflix');
  assert.equal(netflix.amount, 17.99);
  assert.equal(netflix.priceChanged, true);
  assert.deepEqual(netflix.period, { unit: 'month', interval: 1 });
  assert.equal(netflix.next, '2026-04-03');
  assert.equal(netflix.count, 3);
  assert.equal(netflix.confidence, 'high');
  assert.equal(netflix.category, 'Subscription');
  const domain = groups.find((g) => g.name === 'Domain Names');
  assert.deepEqual(domain.period, { unit: 'year', interval: 1 });
  assert.equal(domain.next, '2027-03-14');
  assert.equal(groups[0].name, 'Anytime Fitness', 'biggest yearly cost first');
});

test('a draft from a group becomes a valid item with charges and price history', () => {
  const rows = parseCsv(SAMPLE);
  const col = detectColumns(rows, { locale: 'en-GB' });
  const { list } = readTransactions(rows, col, { currency: 'GBP' });
  const netflix = findRecurring(list, '2026-03-25').find((g) => g.name === 'Netflix');
  const draft = draftFromGroup(netflix, { currency: 'USD' });
  const { item, error } = normalizeItem(draft);
  assert.equal(error, undefined);
  assert.equal(item.currency, 'GBP');
  assert.equal(item.autoRenew, true);
  assert.equal(item.merchant, netflix.key);
  assert.equal(item.charges.length, 3);
  assert.deepEqual(
    item.history.map((p) => p.cost),
    [15.49, 17.99],
  );
});

test('an existing item is matched by merchant or name and updated from the statement', () => {
  const rows = parseCsv(SAMPLE);
  const col = detectColumns(rows, { locale: 'en-GB' });
  const { list } = readTransactions(rows, col, { currency: 'GBP' });
  const groups = findRecurring(list, '2026-03-25');
  const netflix = groups.find((g) => g.name === 'Netflix');
  const existing = normalizeItem({ name: 'Netflix', category: 'Subscription', date: '2026-03-03', repeat: { unit: 'month', interval: 1 }, autoRenew: true, cost: 15.49, currency: 'GBP', createdAt: Date.UTC(2026, 0, 1) }).item;
  assert.equal(matchItem(netflix, [existing]), existing);
  const updated = applyGroup(existing, netflix, '2026-03-25');
  assert.equal(updated.cost, 17.99);
  assert.equal(updated.date, '2026-04-03');
  assert.equal(updated.merchant, netflix.key);
  assert.equal(updated.charges.length, 3);
  assert.deepEqual(
    updated.history.map((p) => p.cost),
    [15.49, 17.99],
  );
  // Importing the same statement again changes nothing more.
  const again = applyGroup(updated, netflix, '2026-03-25');
  assert.equal(again.charges.length, 3);
  assert.equal(again.history.length, 2);
  // An unrelated item is not matched.
  assert.equal(matchItem(netflix, [normalizeItem({ name: 'Car insurance', date: '2027-01-01' }).item]), null);
});

test('analyzeStatement does the whole job and explains failures', () => {
  const r = analyzeStatement(SAMPLE, { today: '2026-03-25', locale: 'en-GB', currency: 'GBP' });
  assert.equal(r.transactions, 14);
  assert.equal(r.from, '2025-03-14');
  assert.equal(r.to, '2026-03-20');
  assert.equal(r.groups.length, 4);
  assert.ok(analyzeStatement('hello', { today: TODAY }).error);
  assert.ok(analyzeStatement('a,b\nc,d\ne,f\n', { today: TODAY }).error);
  assert.ok(analyzeStatement('Date;Details;Debit;Credit\n05.01.2026;SALARY;;2000\n', { today: TODAY }).error);
});
