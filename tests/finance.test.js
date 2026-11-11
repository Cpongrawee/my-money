const test = require('node:test');
const assert = require('node:assert/strict');
const { mergeOrder, normalizePayee, bangkokToday, monthRows, totals, budgetStatuses, compareMonths } = require('../finance');
const expense = (date, amount, category = 'กาแฟ') => ({ date, amount, category, type: 'expense' });

test('budgets count expenses only and warn exactly at 80% / 100%', () => {
  const rows = [expense('2026-09-01', 80), { type: 'income', amount: 999, category: 'กาแฟ' },
    { type: 'transfer', amount: 999, category: 'กาแฟ' }];
  assert.deepEqual(budgetStatuses(rows, { 'กาแฟ': 100 })[0], {
    category: 'กาแฟ', limit: 100, spent: 80, remaining: 20, percent: 80, status: 'warning',
  });
  rows.push(expense('2026-09-02', 20.01));
  const result = budgetStatuses(rows, { 'กาแฟ': 100 })[0];
  assert.equal(result.status, 'over');
  assert.equal(result.remaining, -0.01);
});
test('month rows reject unknown dates and invalid days, totals round money in cents', () => {
  const rows = [expense('2026-02-28', 0.1), expense('2026-02-28', 0.2), expense('2026-02-29', 900),
    expense('', 900), expense('2026-03-01', 900)];
  assert.equal(totals(monthRows(rows, '2026-02')).expense, 0.3);
});
test('current month compares equal day ranges, including January year rollover', () => {
  const rows = [expense('2026-01-04', 100), expense('2026-01-05', 500),
    expense('2025-12-04', 40), expense('2025-12-05', 900),
    { date: '2026-01-01', type: 'transfer', amount: 50000, category: 'กาแฟ' }];
  const comparison = compareMonths(rows, '2026-01', '2026-01-04');
  assert.equal(comparison.previousMonth, '2025-12');
  assert.equal(comparison.partial, true);
  assert.equal(comparison.dayLimit, 4);
  assert.equal(comparison.current.expense, 100);
  assert.equal(comparison.previous.expense, 40);
  assert.equal(comparison.changes[0].delta, 60);
});
test('comparison clamps February and preserves categories present only in previous month', () => {
  const rows = [expense('2026-03-30', 10, 'ใหม่'), expense('2026-02-28', 50, 'เก่า')];
  const comparison = compareMonths(rows, '2026-03', '2026-03-30');
  assert.equal(comparison.previousDayLimit, 28);
  assert.equal(comparison.changes[0].category, 'เก่า');
  assert.equal(comparison.changes[0].delta, -50);
  assert.equal(comparison.changes.find(x => x.category === 'ใหม่').percent, null);
});
test('missing comparison records are distinct from a recorded zero-expense baseline', () => {
  const missing = compareMonths([expense('2026-09-01', 100)], '2026-09', '2026-10-04');
  assert.equal(missing.hasPrevious, false);
  const zero = compareMonths([expense('2026-09-01', 100), { date: '2026-08-01', amount: 10, type: 'income' }],
    '2026-09', '2026-10-04');
  assert.equal(zero.hasPrevious, true);
  assert.equal(zero.previous.expense, 0);
  assert.equal(zero.changes[0].percent, null);
  assert.equal(compareMonths([], 'all'), null);
});
test('Bangkok dates and exact normalized merchant matching do not depend on host timezone', () => {
  assert.equal(bangkokToday(new Date('2026-10-03T18:00:00Z')), '2026-10-04');
  assert.equal(normalizePayee('  ＣＡＦＥ   A  '), 'cafe a');
  assert.notEqual(normalizePayee('cafe a'), normalizePayee('cafe ab'));
});

test('mergeOrder reorders visible categories in place and puts new ones where they were dropped', () => {
  assert.deepEqual(mergeOrder(['a', 'b', 'c', 'd'], ['c', 'a']), ['c', 'b', 'a', 'd']);
  assert.deepEqual(mergeOrder(['a', 'b', 'c'], ['b', 'x']), ['a', 'b', 'c', 'x']);
  assert.deepEqual(mergeOrder([], ['q', 'p']), ['q', 'p']);
  assert.deepEqual(mergeOrder(['a', 'b'], ['n', 'b']), ['a', 'n', 'b']);
});
