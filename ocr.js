const path = require('path');
const { createWorker } = require('tesseract.js');
const sharp = require('sharp');
const { validDate } = require('./finance');

let workerPromise;
async function getWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('tha+eng', 1, {
      langPath: path.join(__dirname, 'models'),
      gzip: false,
      cacheMethod: 'none',
    }).catch(error => { workerPromise = undefined; throw error; });
  }
  return workerPromise;
}

async function recognize(file) {
  const worker = await getWorker();
  const result = await worker.recognize(file);
  let text = result.data.text || '';
  if (/\.jpe?g$/i.test(file)) {
    const meta = await sharp(file).metadata();
    const width = meta.width, height = meta.height;
    const amountCrop = await sharp(file).extract({ left:0, top:Math.floor(height*.59), width:Math.floor(width*.67), height:Math.floor(height*.33) }).grayscale().normalize().resize({ width:1300 }).png().toBuffer();
    const dateCrop = await sharp(file).extract({ left:0, top:0, width:Math.floor(width*.68), height:Math.floor(height*.18) }).grayscale().normalize().resize({ width:1200 }).png().toBuffer();
    const amountResult = await worker.recognize(amountCrop);
    const dateResult = await worker.recognize(dateCrop);
    text += `\n${dateResult.data.text || ''}\n${amountResult.data.text || ''}`;
  } else if (/\.png$/i.test(file)) {
    const meta = await sharp(file).metadata();
    const paidCrop = await sharp(file).extract({ left:Math.floor(meta.width*.06), top:Math.floor(meta.height*.58), width:Math.floor(meta.width*.87), height:Math.floor(meta.height*.19) }).grayscale().normalize().resize({ width:1500 }).png().toBuffer();
    const paidResult = await worker.recognize(paidCrop);
    text += `\n${paidResult.data.text || ''}`;
  }
  return { text, confidence: result.data.confidence || 0 };
}

function normalizeDigits(s) {
  return s.replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c))).replace(/ํา/g,'ำ');
}

function parseDate(text, filename) {
  const months = { 'ม.ค.':1,'ก.พ.':2,'มี.ค.':3,'เม.ย.':4,'พ.ค.':5,'มิ.ย.':6,'ก.ค.':7,'ส.ค.':8,'ก.ย.':9,'ต.ค.':10,'พ.ย.':11,'ธ.ค.':12 };
  // OCR มักแทรกสระ ุ หรือ ั หลังจุดในชื่อเดือนย่อ เช่น "พ.ุย." แทน "พ.ย." จึงลบออกก่อนจับคู่
  const t = normalizeDigits(text).replace(/\.\s*[ุั]/g, '.').replace(/ก[.\s]*ุ?[.\s]*ย\.?/g,'ก.ย.');
  const ymd = (y, m, d) => `${y}-${String(m).padStart(2,'0')}-${String(Number(d)).padStart(2,'0')}`;
  // คืนเฉพาะวันที่ที่มีอยู่จริง ถ้า OCR อ่านได้วันที่เป็นไปไม่ได้ (เช่น 45 พ.ย.) ให้ลองรูปแบบถัดไป
  const fuzzySeptember = t.match(/(\d{1,2})\s*ก[ุั]?ย\.?\s*(\d{2,4})/);
  if (fuzzySeptember) {
    let y = Number(fuzzySeptember[2]); if (y < 100) y += 2500; if (y > 2400) y -= 543;
    const date = ymd(y, 9, fuzzySeptember[1]);
    if (validDate(date)) return date;
  }
  const match = t.match(/(\d{1,2})\s*(ม\.?\s*ค\.?|ก\.?\s*พ\.?|มี\.?\s*ค\.?|เม\.?\s*ย\.?|พ\.?\s*ค\.?|มิ\.?\s*ย\.?|ก\.?\s*ค\.?|ส\.?\s*ค\.?|ก\.?\s*ย\.?|ต\.?\s*ค\.?|พ\.?\s*ย\.?|ธ\.?\s*ค\.?)\s*(\d{2,4})/);
  if (match) {
    const key = match[2].replace(/\s/g, '');
    const month = months[key];
    let year = Number(match[3]);
    if (year < 100) year += 2500;
    if (year > 2400) year -= 543;
    if (month && validDate(ymd(year, month, match[1]))) return ymd(year, month, match[1]);
  }
  const iso = t.match(/(20\d{2})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso && validDate(ymd(iso[1], iso[2], iso[3]))) return ymd(iso[1], iso[2], iso[3]);
  const fileDate = filename.match(/(20\d{2})[_-](\d{2})[_-](\d{2})/);
  return fileDate && validDate(ymd(fileDate[1], fileDate[2], fileDate[3])) ? ymd(fileDate[1], fileDate[2], fileDate[3]) : '';
}

// คืน { value, ambiguous } — ambiguous เมื่อยอดที่เลือกเป็นจำนวนเต็มไม่มีทศนิยม
// รูป JPG: OCR มักทำจุดทศนิยมหาย ("55212" แทน "552.12") จึงหาร 100 ส่วนรูปอื่นถือเป็นบาทเต็ม
// ทั้งสองกรณีไม่แน่ชัด จึงต้องติดป้ายตรวจสอบ
function parseAmount(text, filename = '') {
  const dropsDecimal = /\.jpe?g$/i.test(filename);
  const lines = normalizeDigits(text).split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const amountPattern = /(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?/g;
  const candidates = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/ค่าธรรมเนียม|fee|ส่วนลด|สิทธิ|cashback|เงินคืน/i.test(line)) continue;
    if (!/บาท|baht|thb|จำนวนเงินที่ชำระ|จํานวนเงินที่ชําระ|amount|total/i.test(line) && !/จำนวน|จํานวน|amount|total/i.test(lines[i-1]||'')) continue;
    for (const match of line.matchAll(amountPattern)) {
      let value = Number(match[0].replace(/,/g, ''));
      const ambiguous = /^\d{4,}$/.test(match[0]);
      if (dropsDecimal && ambiguous) value /= 100;
      if (!(value > 0 && value < 100000000)) continue;
      const context = `${lines[Math.max(0,i-1)]} ${line} ${lines[Math.min(lines.length-1,i+1)]}`;
      let score = 0;
      if (/จำนวนเงินที่ชำระ|ยอดชำระ|จำนวนเงินโอน|จำนวนเงิน|ยอดเงิน|amount|total/i.test(context)) score += 5;
      if (/บาท|baht|thb/i.test(line)) score += 2;
      if (/\.\d{2}$/.test(match[0])) score += 3;
      if (match[0].includes(',')) score += 1;
      score += Math.min(1, Math.log10(value + 1) / 4);
      if (/^0\.00$/.test(match[0])) score -= 10;
      score += i / lines.length;
      if (score >= 2) candidates.push({ value, score, ambiguous });
    }
  }
  candidates.sort((a,b) => b.score-a.score);
  return { value: candidates[0]?.value || null, ambiguous: Boolean(candidates[0]?.ambiguous) };
}

function parseSlip(text, filename, confidence) {
  const lines = text.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  const date = parseDate(text, filename);
  const { value: amount, ambiguous: amountAmbiguous } = parseAmount(text, filename);
  const reference = normalizeDigits(text).match(/(?:เลขที่รายการ|รหัสอ้างอิง|เลขอ้างอิง|reference|transaction id)[^\n]*\n?\s*([A-Z0-9-]{10,})/i)?.[1] || '';
  const isIncome = /รับเงินสำเร็จ|เงินเข้า|received|รับโอน/i.test(text) && !/จ่ายบิลสำเร็จ|โอนเงินสำเร็จ|จำนวนเงินที่ชำระ/i.test(text);
  let payee = '';
  const arrow = lines.findIndex(l => /^[↓➜→]$/.test(l));
  if (arrow >= 0) payee = lines.slice(arrow+1,arrow+4).find(l => !/^ธ\.|^xxx|^\d/.test(l)) || '';
  if (!payee) payee = lines.find(l => /บริษัท|ปริษัท|ร้าน|จำกัด|จํากัด|market|shop|store/i.test(l)) || '';
  const noteLine = lines.find(l => /บันทึกช่วยจ(?:ำ|ํา)|หมายเหตุ|memo|note/i.test(l)) || '';
  const note = cleanNote(noteLine.replace(/^.*?(?:บันทึกช่วยจ(?:ำ|ํา)|หมายเหตุ|memo|note)\s*[:：]?\s*/i,''));
  const isOwnWalletTransfer = /\.jpe?g$/i.test(filename) && /G[\s-]?Wallet|True\s*Money|ทรูมันนี่|ทรู\s*มันนี่/i.test(text);
  const type = isOwnWalletTransfer ? 'transfer' : isIncome ? 'income' : 'expense';
  const category = type === 'transfer' ? 'โอนบัญชีตัวเอง' : inferCategory(payee, note, text);
  const needsReview = !date || !amount || amountAmbiguous || confidence < 60 || /\.jpe?g$/i.test(filename);
  return { date, amount, type, category, payee, note, reference, confidence: Math.round(confidence), needsReview, ocrText: text };
}

function cleanNote(value) {
  return String(value || '').replace(/^\s*[าํ]\s*[:：]\s*/, '').replace(/^[:：]\s*/, '').trim();
}

function inferCategory(payee, note, ocrText = '') {
  const primary = `${payee || ''} ${note || ''}`.toLowerCase();
  const full = `${primary} ${ocrText || ''}`.toLowerCase();
  if (/ชาบู|ปิ้งย่าง|หมูกระทะ|ตี๋น้อย|ตี้น้อย|สุกี้ตี้น้อย|\bbbq\b|\bgrill\b/.test(full)) return 'ชาบู-ปิ้งย่าง';
  if (/7[\s-]?(?:eleven|11)|เซเว่น|seven[\s-]?eleven/.test(full)) return '7-eleven';
  if (/กาแฟ|coffee|café|cafe|อเมริกาโน|ลาเต้|คาปูชิโน/.test(full)) return 'กาแฟ';
  if (/หลอดไฟ|ของใช้ในบ้าน|เครื่องใช้ในบ้าน|homepro|โฮมโปร|ทิชชู่|น้ำยาล้าง/.test(full)) return 'ของใช้ในบ้าน';
  if (/น้ำมันรถ|เติมน้ำมัน|ค่าน้ำมัน|สถานีบริการน้ำมัน|\bfuel\b|\bpetrol\b|gas station|ปตท\.?|ptt\s*station|pttstation|บางจาก|เชลล์|คาลเท็กซ์|caltex/.test(full)) return 'น้ำมันรถ';
  if (/เดินทาง|รถไฟ|รถตู้|ค่าจอดรถ|แท็กซี่|เครื่องบิน|\bgrab\b|\bbts\b|\bmrt\b/.test(primary)) return 'เดินทาง';
  if (/whey|protein|สุขภาพ|โรงพยาบาล|fitness|\bgym\b|ค่ายา|ร้านยา/.test(primary)) return 'สุขภาพ';
  if (/อาหาร|เครื่องดื่ม|ข้าว|ซาลาเปา|โจ๊ก|โจ้ก|น้ำเย็น|น้าเย็น|\bfood\b|restaurant|^\s*ชา\s*$/.test(primary)) return 'อาหารและเครื่องดื่ม';
  if (/ขายของ|ซื้อของ|ซุปเปอร์มาร์เก็ต|มินิมาร์ท|ของชำ|ของชํา/.test(full)) return 'ช้อปปิ้ง';
  if (/อาหาร|เครื่องดื่ม|ข้าว|\bfood\b|restaurant/.test(full)) return 'อาหารและเครื่องดื่ม';
  if (/เดินทาง|รถไฟ|รถตู้|ค่าจอดรถ|แท็กซี่|เครื่องบิน|\bgrab\b|\bbts\b|\bmrt\b/.test(full)) return 'เดินทาง';
  if (/whey|protein|สุขภาพ|โรงพยาบาล|fitness|\bgym\b/.test(full)) return 'สุขภาพ';
  return 'อื่น ๆ';
}

module.exports = { recognize, parseSlip, cleanNote, inferCategory };
