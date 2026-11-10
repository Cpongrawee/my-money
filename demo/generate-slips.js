// สร้างสลิปปลอมสำหรับเดโมและชุดทดสอบสาธารณะ
// ข้อมูลทั้งหมดในไฟล์นี้เป็นข้อมูลสมมติ ไม่ใช่ธุรกรรมจริง
// รัน: node demo/generate-slips.js  (ต้องมีฟอนต์ไทยในเครื่อง เช่น Leelawadee UI / Tahoma)
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUT = path.join(__dirname, 'slips');
const SENDER = 'นาย ตัวอย่าง ใจดี';
const MONTHS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const FONT = "'Leelawadee UI', Tahoma, 'Noto Sans Thai', sans-serif";

// source: 'bank' = สลิปโอนเงินจากแอปธนาคาร (JPG), 'wallet' = สลิปจ่ายผ่านแอปกระเป๋าเงิน (PNG)
const SLIPS = [
  { file:'bank-01.jpg', source:'bank', date:'2026-10-02', time:'08:15', amount:45, payee:'ร้านกาแฟสายหมอก', note:'อเมริกาโน่เย็น', category:'กาแฟ', type:'expense' },
  { file:'bank-02.jpg', source:'bank', date:'2026-10-04', time:'12:40', amount:60, payee:'ข้าวมันไก่ป้าศรี', note:'ข้าวกลางวัน', category:'อาหารและเครื่องดื่ม', type:'expense' },
  { file:'bank-03.jpg', source:'bank', date:'2026-10-07', time:'18:05', amount:899, payee:'หมูกระทะริมทาง', note:'เลี้ยงเพื่อน', category:'ชาบู-ปิ้งย่าง', type:'expense' },
  { file:'bank-04.jpg', source:'bank', date:'2026-10-10', time:'07:30', amount:1000, payee:'สถานีบริการน้ำมัน ตัวอย่าง', note:'เติมน้ำมัน', category:'น้ำมันรถ', type:'expense' },
  { file:'bank-05.jpg', source:'bank', date:'2026-10-12', time:'20:10', amount:500, payee:'TrueMoney Wallet', note:'เติมเงิน', category:'โอนบัญชีตัวเอง', type:'transfer' },
  { file:'bank-06.jpg', source:'bank', date:'2026-10-15', time:'16:45', amount:120, payee:'ร้านยาสุขใจ', note:'ค่ายา', category:'สุขภาพ', type:'expense' },
  { file:'bank-07.jpg', source:'bank', date:'2026-10-21', time:'06:50', amount:250, payee:'คิวรถตู้หมอชิต', note:'รถตู้ไปบ้าน', category:'เดินทาง', type:'expense' },
  { file:'bank-08.jpg', source:'bank', date:'2026-11-03', time:'08:20', amount:55, payee:'ร้านกาแฟสายหมอก', note:'ลาเต้', category:'กาแฟ', type:'expense' },
  { file:'bank-09.jpg', source:'bank', date:'2026-11-05', time:'19:00', amount:1250, payee:'โฮมโปร สาขาตัวอย่าง', note:'หลอดไฟ', category:'ของใช้ในบ้าน', type:'expense' },
  { file:'bank-10.jpg', source:'bank', date:'2026-11-08', time:'12:15', amount:75, payee:'ข้าวมันไก่ป้าศรี', note:'ข้าว', category:'อาหารและเครื่องดื่ม', type:'expense' },
  { file:'wallet-01.png', source:'wallet', date:'2026-10-03', time:'11:20', amount:58, payee:'ร้านน้ำปั่นหน้าตลาด', note:'อาหาร เครื่องดื่ม', category:'อาหารและเครื่องดื่ม', type:'expense' },
  { file:'wallet-02.png', source:'wallet', date:'2026-10-09', time:'17:35', amount:189, payee:'มินิมาร์ทตัวอย่าง', note:'ซื้อของ', category:'ช้อปปิ้ง', type:'expense' },
  { file:'wallet-03.png', source:'wallet', date:'2026-10-18', time:'13:05', amount:65, payee:'โจ๊กหมูเจ้าเก่า', note:'อาหาร เครื่องดื่ม', category:'อาหารและเครื่องดื่ม', type:'expense' },
  { file:'wallet-04.png', source:'wallet', date:'2026-10-26', time:'09:45', amount:42, payee:'ร้านกาแฟริมคลอง', note:'กาแฟ', category:'กาแฟ', type:'expense' },
  { file:'wallet-05.png', source:'wallet', date:'2026-11-02', time:'18:30', amount:95, payee:'ร้านซาลาเปาร้อน', note:'อาหาร เครื่องดื่ม', category:'อาหารและเครื่องดื่ม', type:'expense' },
  { file:'wallet-06.png', source:'wallet', date:'2026-11-07', time:'15:10', amount:230, payee:'มินิมาร์ทตัวอย่าง', note:'ซื้อของ', category:'ช้อปปิ้ง', type:'expense' },
];

const esc = s => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function thaiDate(iso, fullYear) {
  const [y, m, d] = iso.split('-').map(Number);
  const be = y + 543;
  return `${d} ${MONTHS[m-1]} ${fullYear ? be : String(be).slice(2)}`;
}
function money(n) { return n.toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 }); }
function seeded(n) { let x = n * 9301 + 49297; return () => (x = (x * 9301 + 49297) % 233280) / 233280; }
function bankRef(i, s) { return `0${s.date.replace(/-/g,'').slice(2)}${s.time.replace(':','')}DEMO${String(10000 + i * 7919).slice(-5)}`; }
function walletRef(i) { const r = seeded(i + 1); return Array.from({ length:32 }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join(''); }
function fakeQr(x, y, size, seed) {
  const r = seeded(seed), cells = 25, c = size / cells; let out = `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="#fff"/>`;
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) if (r() > .55) out += `<rect x="${x + i*c}" y="${y + j*c}" width="${c}" height="${c}" fill="#222"/>`;
  return out;
}

function bankSlip(s, i) {
  const ref = bankRef(i, s);
  return { ref, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="990" height="1356" font-family="${FONT}">
  <rect width="990" height="1356" fill="#eef0ee"/>
  <text x="495" y="760" font-size="150" fill="#dfe3df" text-anchor="middle" transform="rotate(-30 495 760)">ตัวอย่าง DEMO</text>
  <rect x="45" y="35" width="10" height="120" fill="#3cb39a"/>
  <text x="75" y="85" font-size="46" fill="#333">โอนเงินสำเร็จ</text>
  <text x="75" y="148" font-size="40" fill="#333">${thaiDate(s.date)}  ${s.time} น.</text>
  <text x="860" y="125" font-size="60" font-weight="bold" fill="#1f8a3b" text-anchor="middle">DEMO</text>
  <line x1="45" y1="203" x2="945" y2="203" stroke="#aaa" stroke-width="2"/>
  <circle cx="124" cy="330" r="70" fill="#fff" stroke="#888" stroke-width="8"/>
  <text x="262" y="298" font-size="40" fill="#333">${esc(SENDER)}</text>
  <text x="262" y="362" font-size="40" fill="#333">ธ.ตัวอย่าง</text>
  <text x="262" y="428" font-size="40" fill="#333">xxx-x-x1234-x</text>
  <text x="124" y="525" font-size="70" fill="#666" text-anchor="middle">↓</text>
  <circle cx="124" cy="660" r="70" fill="#fff" stroke="#888" stroke-width="8"/>
  <text x="262" y="630" font-size="40" fill="#333">${esc(s.payee)}</text>
  <text x="262" y="695" font-size="40" fill="#333">ธ.ตัวอย่าง</text>
  <text x="262" y="762" font-size="40" fill="#333">xxx-x-x${String(5000 + i * 37).slice(-4)}-x</text>
  <text x="45" y="902" font-size="36" fill="#333">เลขที่รายการ:</text>
  <text x="570" y="962" font-size="36" fill="#333" text-anchor="end">${ref}</text>
  <line x1="45" y1="982" x2="570" y2="982" stroke="#aaa" stroke-width="2"/>
  <text x="45" y="1027" font-size="36" fill="#333">จำนวน:</text>
  <text x="570" y="1090" font-size="40" fill="#333" text-anchor="end">${money(s.amount)} บาท</text>
  <line x1="45" y1="1110" x2="570" y2="1110" stroke="#aaa" stroke-width="2"/>
  <text x="45" y="1155" font-size="36" fill="#333">ค่าธรรมเนียม:</text>
  <text x="570" y="1218" font-size="40" fill="#333" text-anchor="end">0.00 บาท</text>
  ${fakeQr(655, 895, 280, i + 100)}
  <rect y="1240" width="990" height="116" fill="#e2e2e2"/>
  <text x="45" y="1318" font-size="32" fill="#333">บันทึกช่วยจำ: ${esc(s.note)}</text>
</svg>` };
}

function walletSlip(s, i) {
  const ref = walletRef(i);
  return { ref, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="2340" font-family="${FONT}">
  <rect width="1080" height="2340" fill="#eaf0fd"/>
  <rect x="48" y="68" width="984" height="1596" rx="24" fill="#fafbfd"/>
  <rect x="48" y="68" width="984" height="236" rx="24" fill="#d9e4fb"/>
  <text x="540" y="215" font-size="80" font-weight="bold" fill="#5a63d8" text-anchor="middle">กระเป๋าตัวอย่าง</text>
  <text x="540" y="1150" font-size="150" fill="#eef0f6" text-anchor="middle" transform="rotate(-30 540 1150)">ตัวอย่าง DEMO</text>
  <circle cx="335" cy="410" r="34" fill="#4cb71a"/>
  <text x="408" y="428" font-size="50" font-weight="bold" fill="#222">ทำรายการสำเร็จ</text>
  <text x="540" y="520" font-size="34" fill="#555" text-anchor="middle">รหัสอ้างอิง ${ref}</text>
  <text x="540" y="580" font-size="34" fill="#555" text-anchor="middle">${thaiDate(s.date, true)} ${s.time} น.</text>
  <line x1="97" y1="645" x2="983" y2="645" stroke="#e3e6ee" stroke-width="3"/>
  <circle cx="168" cy="768" r="70" fill="#fff" stroke="#ddd" stroke-width="3"/>
  <text x="290" y="750" font-size="44" font-weight="bold" fill="#222">ตัวอย่าง ใ***</text>
  <text x="290" y="815" font-size="34" fill="#666">Wallet ID: **** ******* ${String(1000 + i * 13).slice(-4)}</text>
  <text x="168" y="915" font-size="70" fill="#334" text-anchor="middle">↓</text>
  <circle cx="168" cy="1020" r="70" fill="#fff" stroke="#ddd" stroke-width="3"/>
  <text x="290" y="1005" font-size="44" font-weight="bold" fill="#222">${esc(s.payee)}</text>
  <text x="290" y="1068" font-size="34" fill="#666">${esc(s.note)}</text>
  <line x1="97" y1="1142" x2="983" y2="1142" stroke="#e3e6ee" stroke-width="3"/>
  <text x="97" y="1252" font-size="40" fill="#222">ค่าสินค้า/บริการ</text>
  <text x="983" y="1252" font-size="44" fill="#222" text-anchor="end">${s.amount} บาท</text>
  <line x1="97" y1="1428" x2="983" y2="1428" stroke="#e3e6ee" stroke-width="3"/>
  <text x="97" y="1530" font-size="40" fill="#222">จำนวนเงินที่ชำระ</text>
  <text x="983" y="1530" font-size="56" font-weight="bold" fill="#272b7a" text-anchor="end">${s.amount} บาท</text>
</svg>` };
}

(async () => {
  fs.mkdirSync(OUT, { recursive:true });
  const truth = [];
  for (const [i, s] of SLIPS.entries()) {
    const { ref, svg } = s.source === 'bank' ? bankSlip(s, i) : walletSlip(s, i);
    const img = sharp(Buffer.from(svg));
    await (s.file.endsWith('.jpg') ? img.jpeg({ quality:88 }) : img.png()).toFile(path.join(OUT, s.file));
    const { file, source, time, ...expected } = s;
    truth.push({ file, source, ...expected, reference:ref });
  }
  fs.writeFileSync(path.join(__dirname, 'slips.expected.json'), JSON.stringify(truth, null, 2) + '\n', 'utf8');
  console.log(`สร้างสลิปตัวอย่าง ${SLIPS.length} ใบใน demo/slips และคำตอบที่ถูกต้องใน demo/slips.expected.json`);
})().catch(e => { console.error(e); process.exitCode = 1; });
