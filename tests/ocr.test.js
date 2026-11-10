const test = require('node:test');
const assert = require('node:assert/strict');
const { parseSlip } = require('../ocr');

const dateOf = text => parseSlip(text, 'slip.png', 90).date;

test('อ่านชื่อเดือนย่อภาษาไทยได้ครบ 12 เดือน ทั้งปี พ.ศ. 2 หลักและ 4 หลัก', () => {
  const months = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  months.forEach((m, i) => {
    const mm = String(i + 1).padStart(2, '0');
    assert.equal(dateOf(`โอนเงินสำเร็จ\n5 ${m} 69 12:30 น.`), `2026-${mm}-05`, m);
    assert.equal(dateOf(`ทำรายการสำเร็จ\n15 ${m} 2569 12:30 น.`), `2026-${mm}-15`, m);
  });
});

test('สระที่ OCR แทรกหลังจุดในชื่อเดือนไม่ทำให้อ่านวันที่ไม่ได้', () => {
  assert.equal(dateOf('3 พ.ุย. 69 08:20 น.'), '2026-11-03');
  assert.equal(dateOf('2 พ.ุย. 2569 18:30 น.'), '2026-11-02');
  assert.equal(dateOf('27 ก.ุย. 2569 18:13 น.'), '2026-09-27');
  assert.equal(dateOf('9 ต.ัค. 69 10:00 น.'), '2026-10-09');
});

test('ข้ามบรรทัดวันที่ที่อ่านเพี้ยนแล้วใช้บรรทัดถัดไปที่อ่านได้', () => {
  assert.equal(dateOf('3 w.u. 69 08:20 น.\n55.00 บาท\n3 พ.ุย. 69 08:20 น.'), '2026-11-03');
});
