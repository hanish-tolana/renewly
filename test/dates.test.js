import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addMonths,
  addYears,
  countdownText,
  daysBetween,
  daysInMonth,
  formatDate,
  isLeapYear,
  isValidDate,
  nextOnOrAfter,
  todayLocal,
} from '../app/dates.js';

test('validates real calendar dates only', () => {
  assert.equal(isValidDate('2028-02-29'), true);
  assert.equal(isValidDate('2027-02-29'), false);
  assert.equal(isValidDate('2026-04-31'), false);
  assert.equal(isValidDate('2026-13-01'), false);
  assert.equal(isValidDate('2026-1-01'), false);
  assert.equal(isValidDate(''), false);
  assert.equal(isValidDate(null), false);
});

test('leap years', () => {
  assert.equal(isLeapYear(2024), true);
  assert.equal(isLeapYear(2100), false);
  assert.equal(isLeapYear(2000), true);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(daysInMonth(2027, 2), 28);
});

test('adding months clamps to the end of shorter months', () => {
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2028-01-31', 1), '2028-02-29');
  assert.equal(addMonths('2026-08-31', 1), '2026-09-30');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
  assert.equal(addMonths('2026-11-30', 3), '2027-02-28');
});

test('anchor day restores the intended day after a short month', () => {
  assert.equal(addMonths('2027-02-28', 1, 31), '2027-03-31');
  assert.equal(addMonths('2027-02-28', 2, 30), '2027-04-30');
});

test('adding years handles Feb 29', () => {
  assert.equal(addYears('2028-02-29', 1), '2029-02-28');
  assert.equal(addYears('2029-02-28', 3, 29), '2032-02-29');
  assert.equal(addYears('2026-06-15', 10), '2036-06-15');
});

test('day arithmetic is timezone independent', () => {
  assert.equal(daysBetween('2026-12-20', '2027-01-01'), 12);
  assert.equal(daysBetween('2027-03-27', '2027-03-29'), 2); // across DST changes
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(todayLocal(new Date(2026, 11, 20, 23, 59)), '2026-12-20');
});

test('next occurrence on or after today', () => {
  const monthly = { unit: 'month', interval: 1 };
  const yearly = { unit: 'year', interval: 1 };
  assert.equal(nextOnOrAfter('2026-12-25', monthly, '2026-12-20'), '2026-12-25');
  assert.equal(nextOnOrAfter('2026-01-31', monthly, '2026-12-20', 31), '2026-12-31');
  assert.equal(nextOnOrAfter('2026-01-31', monthly, '2027-02-10', 31), '2027-02-28');
  assert.equal(nextOnOrAfter('2020-06-01', yearly, '2026-06-01'), '2026-06-01');
  assert.equal(nextOnOrAfter('2020-06-01', yearly, '2026-06-02'), '2027-06-01');
  assert.equal(nextOnOrAfter('2024-02-29', yearly, '2026-03-01', 29), '2027-02-28');
  assert.equal(nextOnOrAfter('2024-02-29', yearly, '2027-03-01', 29), '2028-02-29');
  assert.equal(nextOnOrAfter('2026-01-10', { unit: 'month', interval: 3 }, '2026-12-20'), '2027-01-10');
  assert.equal(nextOnOrAfter('2026-01-10', { unit: 'none', interval: 0 }, '2026-12-20'), '2026-01-10');
});

test('countdown text', () => {
  assert.equal(countdownText(0, 'en'), 'today');
  assert.equal(countdownText(1, 'en'), 'tomorrow');
  assert.equal(countdownText(-1, 'en'), 'yesterday');
  assert.equal(countdownText(12, 'en'), 'in 12 days');
  assert.equal(countdownText(-3, 'en'), '3 days ago');
  assert.equal(countdownText(120, 'en'), 'in 4 months');
  assert.equal(countdownText(800, 'en'), 'in 2 years');
});

test('formats dates without shifting the day', () => {
  assert.equal(formatDate('2027-01-01', 'en-US'), 'Jan 1, 2027');
  assert.equal(formatDate('2026-12-31', 'en-GB'), '31 Dec 2026');
});
