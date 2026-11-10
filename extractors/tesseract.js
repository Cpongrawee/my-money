// ตัวอ่านสลิปแบบออฟไลน์: Tesseract OCR + regex
// ตัวอ่านทุกตัวมีรูปแบบเดียวกัน: { name, extract(filePath, originalName) } คืนค่าข้อมูลที่อ่านได้จากสลิป
const { recognize, parseSlip } = require('../ocr');

module.exports = {
  name: 'tesseract',
  async extract(filePath, originalName) {
    const ocr = await recognize(filePath);
    return parseSlip(ocr.text, originalName, ocr.confidence);
  },
};
