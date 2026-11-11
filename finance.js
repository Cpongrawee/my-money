(function (root, factory) {
  const finance = factory();
  if (typeof module === 'object' && module.exports) module.exports = finance;
  else root.Finance = finance;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function normalizePayee(value) {
    return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  }
  function bangkokToday(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const part = type => parts.find(x => x.type === type).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  }
  function validMonth(month) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '');
  }
  // วันที่ต้องมีอยู่จริงในปฏิทิน เช่น 2025-02-31 หรือ 2025-11-45 ไม่ผ่าน
  function validDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
    const year = Number(date.slice(0, 4)), day = Number(date.slice(8));
    return year >= 2000 && year <= 2100 && validMonth(date.slice(0, 7)) && day >= 1 && day <= daysInMonth(date.slice(0, 7));
  }
  function daysInMonth(month) {
    return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  }
  function previousMonth(month) {
    if (!validMonth(month)) return '';
    const date = new Date(`${month}-01T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() - 1);
    return date.toISOString().slice(0, 7);
  }
  function monthRows(items, month, dayLimit = null) {
    if (!validMonth(month)) return [];
    const lastDay = Math.min(dayLimit || daysInMonth(month), daysInMonth(month));
    return items.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') &&
      x.date.startsWith(`${month}-`) && Number(x.date.slice(8)) >= 1 && Number(x.date.slice(8)) <= lastDay);
  }
  function cents(value) {
    return Number.isFinite(Number(value)) && Number(value) > 0 ? Math.round(Number(value) * 100) : 0;
  }
  function totals(rows) {
    let income = 0, expense = 0;
    for (const item of rows) {
      if (item.type === 'income') income += cents(item.amount);
      if (item.type === 'expense') expense += cents(item.amount);
    }
    return { income: income / 100, expense: expense / 100, net: (income - expense) / 100,
      count: rows.filter(x => x.type === 'income' || x.type === 'expense').length,
      reviewCount: rows.filter(x => (x.type === 'income' || x.type === 'expense') && x.needsReview).length };
  }
  function categoryExpenses(rows) {
    const sums = new Map();
    for (const item of rows) {
      if (item.type !== 'expense') continue;
      const category = item.category || 'อื่น ๆ';
      sums.set(category, (sums.get(category) || 0) + cents(item.amount));
    }
    return sums;
  }
  function budgetStatuses(rows, budgets) {
    const spent = categoryExpenses(rows);
    return Object.entries(budgets || {}).filter(([, amount]) => cents(amount) > 0).map(([category, amount]) => {
      const limit = cents(amount), used = spent.get(category) || 0;
      return { category, limit: limit / 100, spent: used / 100, remaining: (limit - used) / 100,
        percent: used / limit * 100, status: used >= limit ? 'over' : used >= limit * 0.8 ? 'warning' : 'normal' };
    }).sort((a, b) => b.percent - a.percent || a.category.localeCompare(b.category, 'th'));
  }
  function compareMonths(items, month, today = bangkokToday()) {
    if (!validMonth(month)) return null;
    const previous = previousMonth(month), partial = month === today.slice(0, 7);
    const future = month > today.slice(0, 7);
    const dayLimit = partial ? Number(today.slice(8)) : null;
    const previousDayLimit = partial ? Math.min(dayLimit, daysInMonth(previous)) : null;
    const currentRows = monthRows(items, month, dayLimit);
    const previousRows = monthRows(items, previous, previousDayLimit);
    const current = totals(currentRows), prior = totals(previousRows);
    const currentExpenses = categoryExpenses(currentRows), priorExpenses = categoryExpenses(previousRows);
    const categories = new Set([...currentExpenses.keys(), ...priorExpenses.keys()]);
    const changes = [...categories].map(category => {
      const currentCents = currentExpenses.get(category) || 0, priorCents = priorExpenses.get(category) || 0;
      return { category, current: currentCents / 100, previous: priorCents / 100,
        delta: (currentCents - priorCents) / 100,
        percent: priorCents ? (currentCents - priorCents) / priorCents * 100 : null };
    }).filter(x => x.delta !== 0).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
    return { month, previousMonth: previous, partial, future, dayLimit, previousDayLimit,
      current, previous: prior, hasCurrent: current.count > 0, hasPrevious: prior.count > 0, changes };
  }
  // Shared category order across months. `visible` is one month's categories in their new order: they take the slots they already held in `global`, so categories absent from this month keep their place.
  function mergeOrder(global, visible) {
    const vis = new Set(visible), queue = visible.filter(c => global.includes(c));
    let k = 0;
    const merged = global.map(c => vis.has(c) ? queue[k++] : c);
    // New categories go where they were dropped: before the category shown below them, or last when they are last.
    for (let i = visible.length - 1; i >= 0; i--) {
      if (global.includes(visible[i])) continue;
      if (i === visible.length - 1) merged.push(visible[i]);
      else merged.splice(merged.indexOf(visible[i + 1]), 0, visible[i]);
    }
    return merged;
  }
  return { mergeOrder, normalizePayee, bangkokToday, validMonth, validDate, previousMonth, monthRows, totals, budgetStatuses, compareMonths };
});
