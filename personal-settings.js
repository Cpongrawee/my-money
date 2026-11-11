const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { normalizePayee } = require('./finance');

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const RULE_TYPES = new Set(['expense', 'income']);

function clientError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateMonth(month) {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) === 0) {
    throw clientError('เดือนต้องอยู่ในรูปแบบ YYYY-MM');
  }
}

function validateBudgets(value) {
  if (!isObject(value)) throw clientError('กรุณาส่งงบประมาณเป็นรายการหมวดหมู่');
  const budgets = Object.create(null);
  for (const [rawCategory, amount] of Object.entries(value)) {
    const category = rawCategory.trim();
    if (!category || category.length > 80 || FORBIDDEN_KEYS.has(category)) throw clientError('ชื่อหมวดหมู่ไม่ถูกต้องหรือยาวเกิน 80 ตัวอักษร');
    if (Object.hasOwn(budgets, category)) throw clientError('ชื่อหมวดหมู่ซ้ำกัน');
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 1e9) {
      throw clientError('งบประมาณต้องเป็นตัวเลขมากกว่า 0 และไม่เกิน 1,000,000,000 บาท');
    }
    const rounded = Math.round((amount + Number.EPSILON) * 100) / 100;
    if (rounded <= 0) throw clientError('งบประมาณต้องมีค่าอย่างน้อย 0.01 บาท');
    budgets[category] = rounded;
  }
  return budgets;
}

function validateOrder(value) {
  if (!Array.isArray(value) || value.length > 500) throw clientError('ลำดับหมวดหมู่ต้องเป็นรายการ');
  const order = [];
  for (const raw of value) {
    const category = typeof raw === 'string' ? raw.trim() : '';
    if (!category || category.length > 80 || FORBIDDEN_KEYS.has(category)) throw clientError('ชื่อหมวดหมู่ไม่ถูกต้องหรือยาวเกิน 80 ตัวอักษร');
    if (!order.includes(category)) order.push(category);
  }
  return order;
}

function createPersonalSettings(dataDirectory) {
  const file = path.join(dataDirectory, 'settings.json');
  let settings = { budgets: Object.create(null), categoryRules: [], budgetOrder: [] };
  if (fs.existsSync(file)) {
    const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!isObject(stored) || !isObject(stored.budgets) || !Array.isArray(stored.categoryRules)) {
      throw new Error('ไฟล์ settings.json มีรูปแบบไม่ถูกต้อง');
    }
    for (const [month, budgets] of Object.entries(stored.budgets)) {
      validateMonth(month);
      settings.budgets[month] = validateBudgets(budgets);
    }
    if (stored.budgetOrder !== undefined) settings.budgetOrder = validateOrder(stored.budgetOrder);
    for (const rule of stored.categoryRules) {
      if (!isObject(rule) || typeof rule.id !== 'string' || !RULE_TYPES.has(rule.type)
        || typeof rule.payee !== 'string' || !normalizePayee(rule.payee)
        || rule.key !== normalizePayee(rule.payee) || typeof rule.category !== 'string' || !rule.category.trim()) {
        throw new Error('กฎหมวดหมู่ใน settings.json มีรูปแบบไม่ถูกต้อง');
      }
      settings.categoryRules.push({ ...rule });
    }
  }

  function snapshot() {
    return JSON.parse(JSON.stringify(settings));
  }

  function persist(next) {
    fs.mkdirSync(dataDirectory, { recursive: true });
    const temporary = `${file}.${crypto.randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify(next, null, 2), 'utf8');
      fs.renameSync(temporary, file);
    } catch (error) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
    settings = next;
  }

  function replaceBudgets(month, budgets, order) {
    validateMonth(month);
    const validated = validateBudgets(budgets);
    const next = snapshot();
    next.budgets[month] = validated;
    const merged = order === undefined ? next.budgetOrder : validateOrder(order);
    for (const months of Object.values(next.budgets)) for (const category of Object.keys(months)) if (!merged.includes(category)) merged.push(category);
    next.budgetOrder = merged;
    persist(next);
    return snapshot();
  }

  function matchingRule(item) {
    if (!RULE_TYPES.has(item.type)) return null;
    const key = normalizePayee(item.payee);
    if (!key) return null;
    const found = settings.categoryRules.find(rule => rule.key === key && rule.type === item.type);
    return found ? { ...found } : null;
  }

  function learnCategory(item) {
    if (!RULE_TYPES.has(item.type) || !normalizePayee(item.payee) || !String(item.category || '').trim()) return null;
    const key = normalizePayee(item.payee);
    const next = snapshot();
    const index = next.categoryRules.findIndex(rule => rule.key === key && rule.type === item.type);
    const rule = {
      id: index < 0 ? crypto.randomUUID() : next.categoryRules[index].id,
      payee: String(item.payee).normalize('NFKC').trim().replace(/\s+/g, ' '),
      key,
      type: item.type,
      category: item.category,
      updatedAt: new Date().toISOString(),
    };
    if (index < 0) next.categoryRules.push(rule);
    else next.categoryRules[index] = rule;
    persist(next);
    return { ...rule };
  }

  function removeRule(id) {
    const next = snapshot();
    const index = next.categoryRules.findIndex(rule => rule.id === id);
    if (index < 0) throw clientError('ไม่พบกฎหมวดหมู่', 404);
    next.categoryRules.splice(index, 1);
    persist(next);
    return snapshot();
  }

  return { snapshot, replaceBudgets, matchingRule, learnCategory, removeRule };
}

module.exports = { createPersonalSettings, clientError, isObject };
