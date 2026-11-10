// เปิดแอปด้วยข้อมูลตัวอย่าง โดยไม่แตะข้อมูลจริงใน data/
// รัน: npm run demo  แล้วเปิด http://127.0.0.1:8766
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DEMO_DATA = path.join(ROOT, '.demo-data');
const UPLOADS = path.join(DEMO_DATA, 'uploads');
const PORT = process.env.PORT || '8766';
const slips = require('./slips.expected.json');

function buildDemoData() {
  fs.rmSync(DEMO_DATA, { recursive:true, force:true });
  fs.mkdirSync(UPLOADS, { recursive:true });
  const items = slips.map((slip, i) => {
    const bytes = fs.readFileSync(path.join(__dirname, 'slips', slip.file));
    const hash = crypto.createHash('sha256').update(bytes).digest('hex');
    const imageName = `${hash}${path.extname(slip.file)}`;
    fs.writeFileSync(path.join(UPLOADS, imageName), bytes);
    return {
      id: crypto.randomUUID(), hash, imageName, originalName: slip.file,
      importedAt: `${slip.date}T12:00:00.000Z`,
      date: slip.date, amount: slip.amount, type: slip.type, category: slip.category,
      payee: slip.payee, note: slip.note, reference: slip.reference,
      confidence: 90, needsReview: i % 5 === 3, ocrText: '',
    };
  });
  const manual = (date, amount, type, category, payee, note = '') => ({
    id: crypto.randomUUID(), importedAt: `${date}T09:00:00.000Z`, manual: true,
    date, amount, type, category, payee, note, needsReview: false,
  });
  items.push(
    manual('2026-10-01', 25000, 'income', 'เงินเดือน', 'บริษัท ตัวอย่าง จำกัด'),
    manual('2026-10-20', 3500, 'income', 'งานเสริม', 'ลูกค้างานออกแบบ'),
    manual('2026-11-01', 25000, 'income', 'เงินเดือน', 'บริษัท ตัวอย่าง จำกัด'),
    manual('2026-10-05', 4500, 'expense', 'ค่าที่พัก', 'หอพักตัวอย่าง', 'ค่าห้องเดือนตุลาคม'),
    manual('2026-11-05', 4500, 'expense', 'ค่าที่พัก', 'หอพักตัวอย่าง', 'ค่าห้องเดือนพฤศจิกายน'),
  );
  items.sort((a, b) => b.date.localeCompare(a.date));
  fs.writeFileSync(path.join(DEMO_DATA, 'transactions.json'), JSON.stringify(items, null, 2), 'utf8');
  fs.writeFileSync(path.join(DEMO_DATA, 'settings.json'), JSON.stringify({
    budgets: {
      '2026-10': { 'อาหารและเครื่องดื่ม': 1500, 'กาแฟ': 300, 'เดินทาง': 1500 },
      '2026-11': { 'อาหารและเครื่องดื่ม': 1500, 'กาแฟ': 100, 'ของใช้ในบ้าน': 1000 },
    },
    categoryRules: [],
  }, null, 2), 'utf8');
  return items.length;
}

const count = buildDemoData();
console.log(`เตรียมข้อมูลตัวอย่าง ${count} รายการใน .demo-data/`);
const server = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
  cwd: ROOT, stdio: 'inherit', env: { ...process.env, PORT, EXPENSE_DATA_DIR: DEMO_DATA },
});
server.on('exit', code => process.exit(code ?? 0));
process.on('SIGINT', () => server.kill('SIGINT'));
