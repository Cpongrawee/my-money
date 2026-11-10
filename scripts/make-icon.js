// สร้าง assets/app.ico จาก assets/logo.svg สำหรับ shortcut ของ Windows
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const ROOT = path.join(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 256];

(async () => {
  const svg = fs.readFileSync(path.join(ROOT, 'assets/logo.svg'));
  const images = await Promise.all(SIZES.map(size => sharp(svg, { density: 72 * size / 64 * 4 }).resize(size, size).png().toBuffer()));
  // ไฟล์ ICO: header 6 ไบต์ + entry 16 ไบต์ต่อรูป + ข้อมูล PNG
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map((png, i) => {
    const e = Buffer.alloc(16), size = SIZES[i];
    e.writeUInt8(size >= 256 ? 0 : size, 0); e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  fs.writeFileSync(path.join(ROOT, 'assets/app.ico'), Buffer.concat([header, ...entries, ...images]));
  console.log('สร้าง assets/app.ico แล้ว');
})().catch(e => { console.error(e); process.exitCode = 1; });
