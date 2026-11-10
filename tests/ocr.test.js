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

test('วันที่ที่ไม่มีจริงในปฏิทินไม่ถูกบันทึก และติดป้ายตรวจสอบ', () => {
  for (const text of ['45 พ.ย. 68', '31 ก.พ. 2569', '32 ก.ย. 69', 'paid 2025-13-40', 'paid 2025-02-30']) {
    const slip = parseSlip(`${text}\nจำนวนเงิน 100.00 บาท`, 'slip.png', 90);
    assert.equal(slip.date, '', text);
    assert.equal(slip.needsReview, true, text);
  }
  assert.equal(dateOf('29 ก.พ. 2571'), '2028-02-29');
  // ถ้าบรรทัดแรกเป็นวันที่เป็นไปไม่ได้ ให้ใช้รูปแบบอื่นที่อ่านได้แทน
  assert.equal(parseSlip('45 พ.ย. 68\nจำนวนเงิน 1.00 บาท', 'slip_2025-11-04.png', 90).date, '2025-11-04');
});

test('ยอดเงินจำนวนเต็มไม่ถูกหาร 100 ในรูป PNG และทุกยอดที่กำกวมต้องติดป้ายตรวจสอบ', () => {
  const png = text => parseSlip(`โอนเงินสำเร็จ\n12 พ.ย. 68\n${text}`, 'slip.png', 90);
  const jpg = text => parseSlip(`โอนเงินสำเร็จ\n12 พ.ย. 68\n${text}`, 'slip.jpg', 90);
  assert.equal(png('จำนวนเงิน 1500 บาท').amount, 1500);
  assert.equal(png('จำนวนเงิน 1500 บาท').needsReview, true);
  assert.equal(png('จำนวนเงิน 25000 บาท').amount, 25000);
  // JPG: OCR มักทำจุดทศนิยมหาย "55212" คือ 552.12
  assert.equal(jpg('จำนวนเงิน 55212 บาท').amount, 552.12);
  assert.equal(jpg('จำนวนเงิน 55212 บาท').needsReview, true);
  // ยอดที่ชัดเจนไม่ต้องติดป้ายเพราะเรื่องยอดเงิน
  for (const text of ['จำนวนเงิน 1,500.00 บาท', 'จำนวนเงิน 1,500 บาท', 'จำนวนเงิน 55 บาท']) {
    assert.equal(png(text).needsReview, false, text);
  }
  assert.equal(png('จำนวนเงิน 1,500 บาท').amount, 1500);
});

test('ข้ามบรรทัดวันที่ที่อ่านเพี้ยนแล้วใช้บรรทัดถัดไปที่อ่านได้', () => {
  assert.equal(dateOf('3 w.u. 69 08:20 น.\n55.00 บาท\n3 พ.ุย. 69 08:20 น.'), '2026-11-03');
});
