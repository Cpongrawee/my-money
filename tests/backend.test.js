const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const ROOT = path.resolve(__dirname, '..');

async function freePort() {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function startServer(directory, preload) {
  const port = await freePort();
  const child = spawn(process.execPath, ['--require', preload, path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT:String(port), EXPENSE_DATA_DIR:directory },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { child.kill(); reject(new Error(`Server startup timed out: ${output}`)); }, 10000);
    child.stdout.on('data', bytes => {
      output += bytes.toString();
      if (output.includes('Expense dashboard:')) { clearTimeout(timeout); resolve(); }
    });
    child.stderr.on('data', bytes => { output += bytes.toString(); });
    child.once('error', error => { clearTimeout(timeout); reject(error); });
    child.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server exited (${code}): ${output}`)); });
  });
  return {
    // ส่งคำขอแบบกำหนด header เองได้ทุกตัว (รวม Host) ซึ่ง fetch ไม่ยอมให้ตั้ง
    raw(route, method = 'GET', headers = {}, body = '') {
      return new Promise((resolve, reject) => {
        const req = http.request({ host:'127.0.0.1', port, path:route, method, headers }, res => {
          let text = '';
          res.on('data', chunk => { text += chunk; });
          res.on('end', () => resolve({ status:res.statusCode, body:text ? JSON.parse(text) : null }));
        });
        req.on('error', reject);
        req.end(body);
      });
    },
    async request(route, method = 'GET', body, headers = {}) {
      const response = await fetch(`http://127.0.0.1:${port}${route}`, {
        method,
        headers: body === undefined ? headers : { 'Content-Type':'application/json', ...headers },
        body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      });
      return { status:response.status, body:await response.json() };
    },
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    },
  };
}

test('settings and learned categories remain isolated, persistent, and intentional', async t => {
  const temporaryRoot = path.resolve(os.tmpdir());
  const directory = fs.mkdtempSync(path.join(temporaryRoot, 'expense-backend-'));
  // Only OCR is stubbed. All HTTP, validation, settings and transaction persistence use the real server.
  const preload = path.join(directory, 'stub-ocr.cjs');
  fs.writeFileSync(preload, `
    const Module = require('node:module');
    const fs = require('node:fs');
    const originalLoad = Module._load;
    Module._load = function(request, parent, isMain) {
      if (request === './ocr' && parent && parent.filename === ${JSON.stringify(path.join(ROOT, 'server.js'))}) {
        return {
          recognize: async file => ({ text:fs.readFileSync(file, 'utf8'), confidence:99 }),
          parseSlip: text => JSON.parse(text),
        };
      }
      return originalLoad.apply(this, arguments);
    };
  `, 'utf8');
  let server = await startServer(directory, preload);
  t.after(async () => {
    await server.stop();
    const resolvedDirectory = path.resolve(directory);
    assert.ok(resolvedDirectory.startsWith(temporaryRoot + path.sep));
    assert.ok(path.basename(resolvedDirectory).startsWith('expense-backend-'));
    fs.rmSync(resolvedDirectory, { recursive:true, force:true });
  });
  const request = (...args) => server.request(...args);
  const createItem = async (overrides = {}) => {
    const result = await request('/api/items', 'POST', { date:'2026-10-04', amount:100, type:'expense', payee:'Cafe Luna', ...overrides });
    assert.equal(result.status, 201);
    return result.body;
  };
  const patchItem = async (id, changes) => {
    const result = await request(`/api/items/${id}`, 'PATCH', changes);
    assert.equal(result.status, 200);
    return result.body;
  };
  let ruleId;

  await t.test('GET defaults does not write a settings file', async () => {
    const result = await request('/api/settings');
    assert.equal(result.status, 200);
    assert.deepEqual(result.body, { budgets:{}, categoryRules:[], budgetOrder:[] });
    assert.equal(fs.existsSync(path.join(directory, 'settings.json')), false);
  });

  await t.test('budget replacement rounds cents and preserves other months', async () => {
    let result = await request('/api/budgets/2026-10', 'PUT', { budgets:{ ' กาแฟ ':1500.126, 'หมวดส่วนตัว':222.22 } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.budgets['2026-10'], { 'กาแฟ':1500.13, 'หมวดส่วนตัว':222.22 });
    result = await request('/api/budgets/2026-09', 'PUT', { budgets:{ 'อาหาร':3000 } });
    assert.equal(result.status, 200);
    result = await request('/api/budgets/2026-10', 'PUT', { budgets:{ 'กาแฟ':999 } });
    assert.deepEqual(result.body.budgets, { '2026-09':{ 'อาหาร':3000 }, '2026-10':{ 'กาแฟ':999 } });
    result = await request('/api/budgets/2026-11', 'PUT', { budgets:{} });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.budgets['2026-11'], {});
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'settings.json'), 'utf8')), result.body);
    assert.equal(fs.readdirSync(directory).some(name => /^settings\.json\..*\.tmp$/.test(name)), false);
  });

  await t.test('budget order is shared across months, keeps new categories last and rejects bad input', async () => {
    let result = await request('/api/budgets/2026-10', 'PUT', { budgets:{ 'หมวดส่วนตัว':10, 'กาแฟ':20 }, order:['หมวดส่วนตัว', 'กาแฟ', 'อาหาร'] });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.budgetOrder, ['หมวดส่วนตัว', 'กาแฟ', 'อาหาร']);
    result = await request('/api/budgets/2026-12', 'PUT', { budgets:{ 'ใหม่':5 } });
    assert.deepEqual(result.body.budgetOrder, ['หมวดส่วนตัว', 'กาแฟ', 'อาหาร', 'ใหม่']);
    result = await request('/api/budgets/2026-12', 'PUT', { budgets:{ 'ใหม่':5 }, order:['ใหม่'] });
    assert.deepEqual(result.body.budgetOrder, ['ใหม่', 'หมวดส่วนตัว', 'กาแฟ', 'อาหาร']);
    for (const order of ['x', [1], [''], ['__proto__'], [{}]]) {
      assert.equal((await request('/api/budgets/2026-12', 'PUT', { budgets:{ 'ใหม่':5 }, order })).status, 400);
    }
  });

  await t.test('invalid amounts, months, prototype keys and malformed JSON cannot change settings', async () => {
    const before = (await request('/api/settings')).body;
    for (const amount of [0, -1, 0.001, 1e9 + 1, null, '', '500', true]) {
      const result = await request('/api/budgets/2026-10', 'PUT', { budgets:{ 'กาแฟ':amount } });
      assert.equal(result.status, 400, `unexpected status for amount ${JSON.stringify(amount)}`);
    }
    for (const month of ['2026-00', '2026-13', '0000-10', '26-10', '2026-1', '__proto__']) {
      assert.equal((await request(`/api/budgets/${month}`, 'PUT', { budgets:{} })).status, 400);
    }
    for (const category of ['__proto__', 'constructor', 'prototype', '  ', 'x'.repeat(81)]) {
      assert.equal((await request('/api/budgets/2026-10', 'PUT', { budgets:{ [category]:100 } })).status, 400);
    }
    for (const body of ['{"budgets":', [], null, { budgets:[] }, {}]) {
      assert.equal((await request('/api/budgets/2026-10', 'PUT', body)).status, 400);
    }
    assert.deepEqual((await request('/api/settings')).body, before);
    assert.equal({}.polluted, undefined);
  });

  await t.test('corrections learn an exact normalized merchant/type rule without changing history', async () => {
    const historic = await createItem();
    const teacher = await createItem({ payee:'  ＣＡＦＥ   Luna  ', category:'อื่น ๆ' });
    const corrected = await patchItem(teacher.id, { category:' กาแฟ ', learnCategory:true });
    assert.equal(corrected.category, 'กาแฟ');
    assert.equal(corrected.categorySource, undefined);
    assert.equal(corrected.learnedRuleId, undefined);
    const settings = (await request('/api/settings')).body;
    assert.equal(settings.categoryRules.length, 1);
    const rule = settings.categoryRules[0];
    ruleId = rule.id;
    assert.equal(rule.key, 'cafe luna');
    assert.equal(rule.type, 'expense');
    assert.equal(rule.category, 'กาแฟ');
    assert.ok(rule.updatedAt);
    const items = (await request('/api/items')).body;
    assert.equal(items.find(item => item.id === historic.id).category, 'อื่น ๆ');

    const automatic = await createItem({ payee:'cafe   LUNA' });
    assert.equal(automatic.category, 'กาแฟ');
    assert.equal(automatic.categorySource, 'learned');
    assert.equal(automatic.learnedRuleId, ruleId);
    assert.equal((await createItem({ category:'' })).categorySource, 'learned');
    assert.equal((await createItem({ category:'  ' })).categorySource, 'learned');
    const explicit = await createItem({ category:'การศึกษา' });
    assert.equal(explicit.category, 'การศึกษา');
    assert.equal(explicit.categorySource, undefined);
    assert.equal((await createItem({ payee:'Cafe Luna Downtown' })).category, 'อื่น ๆ');
    assert.equal((await createItem({ type:'income' })).category, 'อื่น ๆ');
    assert.equal((await createItem({ type:'transfer' })).category, 'อื่น ๆ');
    assert.equal((await createItem({ payee:'' })).category, 'อื่น ๆ');

    const noted = await patchItem(automatic.id, { note:'edited note', learnCategory:true });
    assert.equal(noted.categorySource, 'learned');
    assert.equal(noted.learnedRuleId, ruleId);
    assert.deepEqual((await request('/api/settings')).body, settings);
    const manual = await patchItem(automatic.id, { category:'สุขภาพ' });
    assert.equal(manual.categorySource, undefined);
    assert.equal(manual.learnedRuleId, undefined);
    assert.equal((await createItem()).category, 'กาแฟ');
  });

  await t.test('rules upsert per type and never learn transfers or blank merchants', async () => {
    const teacher = await createItem({ category:'อาหาร' });
    await patchItem(teacher.id, { category:'ช้อปปิ้ง', learnCategory:true });
    let settings = (await request('/api/settings')).body;
    assert.equal(settings.categoryRules.length, 1);
    assert.equal(settings.categoryRules[0].id, ruleId);
    assert.equal(settings.categoryRules[0].category, 'ช้อปปิ้ง');

    const income = await createItem({ type:'income', category:'อื่น ๆ' });
    await patchItem(income.id, { category:'เงินเดือน', learnCategory:true });
    assert.equal((await createItem({ type:'income' })).category, 'เงินเดือน');
    assert.equal((await request('/api/settings')).body.categoryRules.length, 2);
    const transfer = await createItem({ type:'transfer', category:'โอนบัญชีตัวเอง' });
    await patchItem(transfer.id, { category:'กาแฟ', learnCategory:true });
    const unnamed = await createItem({ payee:'', category:'อื่น ๆ' });
    await patchItem(unnamed.id, { category:'กาแฟ', learnCategory:true });
    settings = (await request('/api/settings')).body;
    assert.equal(settings.categoryRules.length, 2);

    const learned = await createItem();
    const transferEdit = await patchItem(learned.id, { type:'transfer', learnCategory:true });
    assert.equal(transferEdit.categorySource, undefined);
    assert.equal(transferEdit.learnedRuleId, undefined);
    assert.equal((await request('/api/settings')).body.categoryRules.length, 2);
  });

  await t.test('OCR imports apply learned rules while retaining source metadata and skipping transfers', async () => {
    const parsed = { date:'2026-10-03', amount:75.25, type:'expense', category:'อื่น ๆ', payee:'CAFE LUNA', note:'OCR note', reference:'TEST000000001', confidence:99, needsReview:false, ocrText:'original OCR text' };
    const imported = await request('/api/import', 'POST', JSON.stringify(parsed), { 'Content-Type':'image/png', 'X-File-Name':'fixture.png' });
    assert.equal(imported.status, 201);
    assert.equal(imported.body.item.category, 'ช้อปปิ้ง');
    assert.equal(imported.body.item.categorySource, 'learned');
    assert.equal(imported.body.item.learnedRuleId, ruleId);
    assert.equal(imported.body.item.ocrText, parsed.ocrText);
    assert.equal(imported.body.item.confidence, 99);
    assert.ok(imported.body.item.imageName);
    const edited = await patchItem(imported.body.item.id, { note:'manual note' });
    assert.equal(edited.imageName, imported.body.item.imageName);
    assert.equal(edited.ocrText, parsed.ocrText);
    assert.equal(edited.reference, parsed.reference);
    const duplicate = await request('/api/import', 'POST', JSON.stringify(parsed), { 'Content-Type':'image/png', 'X-File-Name':'second.png' });
    assert.equal(duplicate.body.duplicate, true);
    // รูปคนละไฟล์ (hash ต่าง) แต่เลขอ้างอิงและยอดเดียวกัน ต้องถูกกันซ้ำ
    const sameReference = await request('/api/import', 'POST', JSON.stringify({ ...parsed, ocrText:'different bytes' }), { 'Content-Type':'image/png' });
    assert.deepEqual(sameReference.body, { duplicate:true, reason:'reference' });
    const transfer = await request('/api/import', 'POST', JSON.stringify({ ...parsed, type:'transfer', category:'โอนบัญชีตัวเอง', reference:'TEST000000002' }), { 'Content-Type':'image/png' });
    assert.equal(transfer.body.item.category, 'โอนบัญชีตัวเอง');
    assert.equal(transfer.body.item.categorySource, undefined);
  });

  await t.test('settings and transactions survive restart, and deleting a rule leaves history intact', async () => {
    const before = (await request('/api/settings')).body;
    const beforeItems = (await request('/api/items')).body;
    await server.stop();
    server = await startServer(directory, preload);
    assert.deepEqual((await request('/api/settings')).body, before);
    assert.deepEqual((await request('/api/items')).body, beforeItems);
    assert.equal((await request('/api/category-rules/00000000-0000-0000-0000-000000000000', 'DELETE')).status, 404);
    assert.equal((await request(`/api/category-rules/${ruleId}`, 'DELETE')).status, 200);
    assert.equal((await request('/api/settings')).body.categoryRules.length, 1);
    assert.deepEqual((await request('/api/items')).body, beforeItems);
    assert.equal((await createItem()).category, 'อื่น ๆ');
    const oldLearned = beforeItems.find(item => item.categorySource === 'learned' && item.type === 'expense');
    const edited = await patchItem(oldLearned.id, { note:'after rule removal' });
    assert.equal(edited.categorySource, undefined);
    assert.equal(edited.learnedRuleId, undefined);
    assert.equal(edited.category, oldLearned.category);
  });

  await t.test('impossible dates are stored blank and flagged for review', async () => {
    for (const date of ['2025-02-31', '2025-13-01', '2025-11-45', '1999-12-31']) {
      const created = await request('/api/items', 'POST', { date, amount:10, type:'expense' });
      assert.equal(created.status, 201);
      assert.equal(created.body.date, '', date);
      assert.equal(created.body.needsReview, true, date);
    }
    const leap = await createItem({ date:'2028-02-29' });
    assert.equal(leap.date, '2028-02-29');
    assert.equal(leap.needsReview, false);
  });

  await t.test('amounts above 1,000,000,000 are rejected and the list hides raw OCR text', async () => {
    assert.equal((await request('/api/items', 'POST', { date:'2026-10-04', amount:1e22, type:'expense' })).status, 400);
    assert.ok((await request('/api/items')).body.every(item => !('ocrText' in item)));
  });

  await t.test('requests from other sites or hosts cannot read or change data', async () => {
    const before = (await request('/api/items')).body;
    const body = JSON.stringify({ date:'2026-10-04', amount:999, type:'expense' });
    // text/plain เป็น "simple request" ที่เว็บอื่นส่งข้ามมาได้โดยไม่ต้อง preflight
    assert.equal((await server.raw('/api/items', 'POST', { 'Content-Type':'text/plain' }, body)).status, 415);
    assert.equal((await server.raw('/api/items', 'POST', { 'Content-Type':'application/json', Origin:'https://evil.example' }, body)).status, 403);
    assert.equal((await server.raw('/api/items', 'POST', { 'Content-Type':'application/json', 'Sec-Fetch-Site':'cross-site' }, body)).status, 403);
    assert.equal((await server.raw(`/api/items/${before[0].id}`, 'DELETE', { Origin:'http://localhost:1' })).status, 403);
    // DNS rebinding: ชื่อโดเมนอื่นที่ชี้มาที่เครื่องนี้ต้องอ่านข้อมูลไม่ได้
    assert.equal((await server.raw('/api/items', 'GET', { Host:'attacker.example' })).status, 403);
    assert.deepEqual((await request('/api/items')).body, before);
  });

  await t.test('a malformed file-name header does not break import', async () => {
    const parsed = { date:'2026-10-05', amount:12, type:'expense', category:'อื่น ๆ', payee:'', note:'', reference:'', confidence:99, needsReview:false };
    const result = await request('/api/import', 'POST', JSON.stringify(parsed), { 'Content-Type':'image/png', 'X-File-Name':'%E0%A4%A' });
    assert.equal(result.status, 201);
    assert.equal(result.body.item.originalName, '%E0%A4%A');
  });
});
