import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alarmTrigger, buildCalendar, escapeText, foldLine, rrule } from '../app/ics.js';

const NOW = new Date(Date.UTC(2026, 11, 20, 8, 30, 0));
const bytes = (s) => new TextEncoder().encode(s).length;

function unfold(text) {
  return text.replace(/\r\n /g, '');
}

test('escapes backslash, semicolon, comma and newlines', () => {
  assert.equal(escapeText('a\\b;c,d\ne\r\nf'), 'a\\\\b\\;c\\,d\\ne\\nf');
  assert.equal(escapeText(null), '');
});

test('folds long lines at 75 octets', () => {
  const line = 'DESCRIPTION:' + 'x'.repeat(200);
  const folded = foldLine(line);
  const physical = folded.split('\r\n');
  assert.ok(physical.length > 1);
  for (const p of physical) assert.ok(bytes(p) <= 75, `line too long: ${bytes(p)}`);
  for (const p of physical.slice(1)) assert.equal(p[0], ' ');
  assert.equal(unfold(folded), line);
});

test('folding never splits a multi-byte character', () => {
  const line = 'SUMMARY:' + 'पासपोर्ट 🛂 €ü'.repeat(12);
  const folded = foldLine(line);
  for (const p of folded.split('\r\n')) {
    assert.ok(bytes(p) <= 75);
    assert.ok(!p.includes('\uFFFD'));
  }
  assert.equal(unfold(folded), line);
});

test('short lines are untouched', () => {
  assert.equal(foldLine('VERSION:2.0'), 'VERSION:2.0');
});

test('repeat rules', () => {
  assert.equal(rrule({ unit: 'none', interval: 0 }, '2027-01-15'), null);
  assert.equal(rrule({ unit: 'month', interval: 1 }, '2027-01-15'), 'FREQ=MONTHLY;INTERVAL=1');
  assert.equal(rrule({ unit: 'month', interval: 3 }, '2027-01-15'), 'FREQ=MONTHLY;INTERVAL=3');
  assert.equal(rrule({ unit: 'year', interval: 2 }, '2027-01-15'), 'FREQ=YEARLY;INTERVAL=2');
  assert.equal(
    rrule({ unit: 'month', interval: 1 }, '2027-01-31', 31),
    'FREQ=MONTHLY;INTERVAL=1;BYMONTHDAY=28,29,30,31;BYSETPOS=-1',
  );
  assert.equal(
    rrule({ unit: 'year', interval: 1 }, '2028-02-29', 29),
    'FREQ=YEARLY;INTERVAL=1;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1',
  );
});

test('alarm triggers fire at 09:00 n days before', () => {
  assert.equal(alarmTrigger(0), 'PT9H');
  assert.equal(alarmTrigger(1), '-PT15H');
  assert.equal(alarmTrigger(7), '-P6DT15H');
  assert.equal(alarmTrigger(30), '-P29DT15H');
});

test('builds a valid calendar with CRLF, all-day events, RRULE and alarms', () => {
  const ics = buildCalendar(
    [
      {
        id: 'abc-123',
        name: 'Car insurance, Policy; "Gold"',
        category: 'Insurance',
        date: '2027-03-31',
        anchorDay: 31,
        repeat: { unit: 'year', interval: 1 },
        autoRenew: false,
        cost: 420,
        currency: 'EUR',
        remindBefore: [7, 30],
        notes: 'Call broker\nAsk about discount',
      },
      {
        id: 'p1',
        name: 'Passport',
        category: 'ID & documents',
        date: '2031-05-02',
        anchorDay: 2,
        repeat: { unit: 'none', interval: 0 },
        autoRenew: false,
        cost: null,
        currency: 'USD',
        remindBefore: [],
        notes: '',
      },
    ],
    { now: NOW, locale: 'en-US' },
  );

  assert.ok(ics.endsWith('\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'every newline must be CRLF');
  for (const line of ics.split('\r\n')) assert.ok(bytes(line) <= 75);

  const text = unfold(ics);
  assert.match(text, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\nPRODID:/);
  assert.equal((text.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.equal((text.match(/END:VEVENT/g) || []).length, 2);
  assert.match(text, /UID:abc-123@cadentia\r\n/);
  assert.match(text, /DTSTAMP:20261220T083000Z\r\n/);
  assert.match(text, /DTSTART;VALUE=DATE:20270331\r\nDTEND;VALUE=DATE:20270401\r\n/);
  assert.match(text, /SUMMARY:Car insurance\\, Policy\\; "Gold" renewal due\r\n/);
  assert.match(text, /DESCRIPTION:Category: Insurance\\nRepeats: Yearly\\nCost: €420\.00\\n\\nCall broker\\nAsk about discount/);
  assert.match(text, /RRULE:FREQ=YEARLY;INTERVAL=1\r\n/);
  assert.equal((text.match(/BEGIN:VALARM/g) || []).length, 2);
  assert.match(text, /TRIGGER:-P29DT15H\r\n/);
  assert.match(text, /TRIGGER:-P6DT15H\r\n/);
  assert.match(text, /SUMMARY:Passport expires\r\n/);
  assert.match(text, /END:VCALENDAR\r\n$/);
});

test('a February date anchored to the month end repeats on Feb 29 in leap years', () => {
  // Jan 31 renewed monthly lands on Feb 28 (anchor 31); switched to yearly, the app moves it to Feb 29 in 2028.
  assert.equal(
    rrule({ unit: 'year', interval: 1 }, '2027-02-28', 31),
    'FREQ=YEARLY;INTERVAL=1;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1',
  );
  assert.equal(rrule({ unit: 'year', interval: 1 }, '2027-02-28', 28), 'FREQ=YEARLY;INTERVAL=1');
});

test('control characters are dropped from text values', () => {
  assert.equal(escapeText('a\u0007b\u0000c\td\u007f'), 'abc\td');
});
