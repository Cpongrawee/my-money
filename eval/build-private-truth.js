// สร้างคำตอบที่ถูกต้องของชุดสลิปจริงจากรายการที่ตรวจแล้วในแอป
// ไฟล์ผลลัพธ์ eval/private/truth.json อยู่ในเครื่องเท่านั้น (ไม่ขึ้น git)
//
// ก่อนรัน: เปิดแอป ตรวจทุกรายการที่มาจากสลิปให้ถูกต้อง (โดยเฉพาะรายการที่ติดป้าย ตรวจสอบ)
// รายการที่ยังติดป้าย ตรวจสอบ จะถูกข้าม เพราะยังไม่ใช่คำตอบที่เชื่อถือได้
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/transactions.json'), 'utf8'));
const fromSlips = items.filter(x => x.imageName);
const confirmed = fromSlips.filter(x => !x.needsReview && x.date && x.amount);
const truth = confirmed.map(x => ({
  file: x.imageName, originalName: x.originalName,
  date: x.date, amount: x.amount, type: x.type, category: x.category,
  payee: x.payee || '', reference: x.reference || '',
}));

const out = path.join(__dirname, 'private');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'truth.json'), JSON.stringify(truth, null, 2) + '\n', 'utf8');
console.log(`บันทึกคำตอบ ${truth.length} รายการใน eval/private/truth.json`);
if (fromSlips.length > confirmed.length) {
  console.log(`ข้าม ${fromSlips.length - confirmed.length} รายการที่ยังติดป้าย ตรวจสอบ หรือข้อมูลไม่ครบ — ตรวจในแอปแล้วรันสคริปต์นี้อีกครั้ง`);
}
