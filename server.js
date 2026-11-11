const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { recognize, parseSlip } = require('./ocr');
const { createPersonalSettings, clientError, isObject } = require('./personal-settings');
const { validDate } = require('./finance');

const ROOT = __dirname;
const DATA = process.env.EXPENSE_DATA_DIR ? path.resolve(process.env.EXPENSE_DATA_DIR) : path.join(ROOT, 'data');
const UPLOADS = path.join(DATA, 'uploads');
const DB = path.join(DATA, 'transactions.json');
const PORT = Number(process.env.PORT) || 8765;
fs.mkdirSync(UPLOADS, { recursive: true });
if (!fs.existsSync(DB)) fs.writeFileSync(DB, '[]', 'utf8');
let items = JSON.parse(fs.readFileSync(DB, 'utf8'));
const personalSettings = createPersonalSettings(DATA);
let queue = Promise.resolve();

function save() {
  // shortcut: one backup per day, never pruned (~55 KB each), delete old ones by hand
  const backup = `${DB}.${new Date().toISOString().slice(0, 10)}.bak`;
  if (!fs.existsSync(backup)) fs.copyFileSync(DB, backup);
  const tmp = `${DB}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2), 'utf8');
  fs.renameSync(tmp, DB);
}
function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req, max = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > max) { reject(new Error('ไฟล์ใหญ่เกิน 25 MB')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
// แอปเปิดเฉพาะในเครื่อง: รับเฉพาะ Host ของเครื่องนี้ (กัน DNS rebinding)
// และไม่รับคำขอที่เปลี่ยนข้อมูลจากเว็บอื่น (กันเว็บอื่นแอบเพิ่ม/ลบรายการ)
const LOCAL_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`]);
function rejectForeignRequest(req) {
  if (!LOCAL_HOSTS.has(String(req.headers.host || '').toLowerCase())) return 'Host ไม่ถูกต้อง';
  if (req.method === 'GET' || req.method === 'HEAD') return '';
  const origin = req.headers.origin;
  if (origin !== undefined && !LOCAL_HOSTS.has(origin.toLowerCase().replace(/^http:\/\//, ''))) return 'ไม่รับคำขอจากเว็บไซต์อื่น';
  if (req.headers['sec-fetch-site'] === 'cross-site') return 'ไม่รับคำขอจากเว็บไซต์อื่น';
  return '';
}
async function readJson(req) {
  if ((req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw clientError('ต้องส่งข้อมูลเป็น application/json', 415);
  }
  let value;
  try { value = JSON.parse((await readBody(req, 100000)).toString('utf8')); }
  catch (error) { throw clientError('ข้อมูล JSON ไม่ถูกต้อง'); }
  if (!isObject(value)) throw clientError('ข้อมูลต้องเป็น JSON object');
  return value;
}
function applyLearnedCategory(item) {
  const rule = personalSettings.matchingRule(item);
  return rule ? { ...item, category:rule.category, categorySource:'learned', learnedRuleId:rule.id } : item;
}
function clearStaleLearning(item, previous) {
  const rule = personalSettings.matchingRule(item);
  const identityChanged = item.type !== previous.type || item.payee !== previous.payee || item.category !== previous.category;
  if (identityChanged || !rule || rule.id !== item.learnedRuleId || rule.category !== item.category) {
    delete item.categorySource;
    delete item.learnedRuleId;
  }
  return item;
}
function cleanItem(input, previous = {}) {
  const type = ['expense','income','transfer'].includes(input.type) ? input.type : 'expense';
  const date = validDate(input.date) ? input.date : '';
  const amount = Number(input.amount);
  if (amount > 1e9) throw clientError('จำนวนเงินต้องไม่เกิน 1,000,000,000 บาท');
  return { ...previous, date, amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null,
    type, category: String(input.category || '').trim().slice(0,80) || 'อื่น ๆ', payee: String(input.payee || '').slice(0,160),
    note: String(input.note || '').slice(0,300), needsReview: !date || !(amount > 0) || Boolean(input.needsReview) };
}
async function importImage(req, res, url) {
  const rawName = (req.headers['x-file-name'] || 'image').toString();
  let name;
  try { name = decodeURIComponent(rawName).slice(0,180); } catch { name = rawName.slice(0,180); }
  const type = (req.headers['content-type'] || '').split(';')[0];
  const ext = { 'image/png':'.png', 'image/jpeg':'.jpg', 'image/webp':'.webp' }[type];
  if (!ext) return json(res, 415, { error:'รองรับ PNG, JPG และ WebP' });
  const bytes = await readBody(req);
  if (!bytes.length) return json(res, 400, { error:'ไฟล์ว่าง' });
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  const duplicate = items.find(x => x.hash === hash);
  if (duplicate) return json(res, 200, { duplicate:true, item:duplicate });
  const imageName = `${hash}${ext}`;
  const imagePath = path.join(UPLOADS, imageName);
  fs.writeFileSync(imagePath, bytes);
  let parsed;
  try {
    const ocr = await recognize(imagePath);
    parsed = parseSlip(ocr.text, name, ocr.confidence);
  } catch (e) {
    parsed = { date:'', amount:null, type:'expense', category:'อื่น ๆ', payee:'', note:'', reference:'', confidence:0, needsReview:true, ocrText:`OCR error: ${e.message}` };
  }
  if (parsed.reference && items.some(x => x.reference === parsed.reference && x.amount === parsed.amount)) {
    fs.unlinkSync(imagePath);
    return json(res, 200, { duplicate:true, reason:'reference' });
  }
  const item = applyLearnedCategory({ id:crypto.randomUUID(), hash, imageName, originalName:name, importedAt:new Date().toISOString(), ...parsed });
  items.unshift(item); save();
  json(res, 201, { duplicate:false, item });
}

const server = http.createServer(async (req,res) => {
  try {
    const foreign = rejectForeignRequest(req);
    if (foreign) return json(res, 403, { error:foreign });
    const url = new URL(req.url, `http://localhost:${PORT}`);
    if (req.method === 'GET' && url.pathname === '/api/items') return json(res, 200, items.map(({ ocrText, ...item }) => item));
    if (req.method === 'GET' && url.pathname === '/api/settings') return json(res, 200, personalSettings.snapshot());
    const budgetMatch = url.pathname.match(/^\/api\/budgets\/([^/]+)$/);
    if (budgetMatch && req.method === 'PUT') {
      const input = await readJson(req);
      const settings = personalSettings.replaceBudgets(budgetMatch[1], input.budgets, input.order);
      return json(res, 200, settings);
    }
    const ruleMatch = url.pathname.match(/^\/api\/category-rules\/([a-f0-9-]+)$/);
    if (ruleMatch && req.method === 'DELETE') {
      personalSettings.removeRule(ruleMatch[1]);
      return json(res, 200, { ok:true });
    }
    if (req.method === 'POST' && url.pathname === '/api/import') {
      queue = queue.catch(() => {}).then(() => importImage(req,res,url));
      return await queue;
    }
    if (req.method === 'POST' && url.pathname === '/api/items') {
      const input = await readJson(req);
      let item = { id:crypto.randomUUID(), importedAt:new Date().toISOString(), manual:true, ...cleanItem(input) };
      if (!String(input.category || '').trim()) item = applyLearnedCategory(item);
      items.unshift(item); save(); return json(res,201,item);
    }
    const idMatch = url.pathname.match(/^\/api\/items\/([a-f0-9-]+)$/);
    if (idMatch && req.method === 'PATCH') {
      const input = await readJson(req);
      // หาตำแหน่งหลัง await เสมอ: ระหว่างรอ การนำเข้าสลิปอาจแทรกรายการและทำให้ตำแหน่งขยับ
      const index = items.findIndex(x => x.id === idMatch[1]);
      if (index < 0) return json(res,404,{error:'ไม่พบรายการ'});
      const previous = items[index];
      const updated = clearStaleLearning(cleanItem({ ...previous, ...input, needsReview:false }, previous), previous);
      const classificationChanged = updated.category !== previous.category || updated.payee !== previous.payee || updated.type !== previous.type;
      if (input.learnCategory === true && classificationChanged) personalSettings.learnCategory(updated);
      items[index] = updated;
      save(); return json(res,200,items[index]);
    }
    if (idMatch && req.method === 'DELETE') {
      const index = items.findIndex(x => x.id === idMatch[1]);
      if (index < 0) return json(res,404,{error:'ไม่พบรายการ'});
      const [removed] = items.splice(index,1); save();
      if (removed.imageName) fs.rmSync(path.join(UPLOADS, removed.imageName), { force:true });
      return json(res,200,{ok:true});
    }
    const imgMatch = url.pathname.match(/^\/images\/([a-f0-9]{64}\.(?:png|jpg|webp))$/);
    if (req.method === 'GET' && imgMatch) {
      const file = path.join(UPLOADS,imgMatch[1]);
      if (!fs.existsSync(file)) return json(res,404,{error:'ไม่พบรูป'});
      res.writeHead(200,{'Content-Type':imgMatch[1].endsWith('.png')?'image/png':imgMatch[1].endsWith('.webp')?'image/webp':'image/jpeg','Cache-Control':'private, max-age=3600'});
      return fs.createReadStream(file).pipe(res);
    }
    const fontMatch = url.pathname.match(/^\/assets\/fonts\/([a-z0-9_-]+\.woff2)$/);
    if (req.method === 'GET' && fontMatch) {
      const file = path.join(ROOT,'assets','fonts',fontMatch[1]);
      if (!fs.existsSync(file)) return json(res,404,{error:'ไม่พบฟอนต์'});
      res.writeHead(200,{'Content-Type':'font/woff2','Cache-Control':'public, max-age=86400'});
      return fs.createReadStream(file).pipe(res);
    }
    const files = { '/':'index.html','/app.js':'app.js','/finance.js':'finance.js','/style.css':'style.css','/assets/logo.svg':'assets/logo.svg' };
    if (req.method === 'GET' && files[url.pathname]) {
      const name = files[url.pathname];
      res.writeHead(200,{'Content-Type':name.endsWith('.js')?'application/javascript; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':name.endsWith('.svg')?'image/svg+xml':'text/html; charset=utf-8','Cache-Control':'no-store'});
      return fs.createReadStream(path.join(ROOT,name)).pipe(res);
    }
    json(res,404,{error:'ไม่พบหน้า'});
  } catch (e) { if (!res.headersSent) json(res,e.status || 500,{error:e.message}); else res.end(); }
});
server.listen(PORT,'127.0.0.1',() => console.log(`Expense dashboard: http://127.0.0.1:${PORT}`));
