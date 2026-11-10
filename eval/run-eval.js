// วัดความแม่นยำของตัวอ่านสลิปเทียบกับคำตอบที่ถูกต้อง
//
// node eval/run-eval.js                      ชุดสลิปปลอม (demo) ด้วย tesseract
// node eval/run-eval.js --set private        ชุดสลิปจริงในเครื่อง (ไม่ขึ้น git)
// node eval/run-eval.js --extractor <name>   เลือกตัวอ่านใน extractors/
// node eval/run-eval.js --save-baseline      บันทึกผลเป็นค่าตั้งต้น
// node eval/run-eval.js --check              ล้มเหลวถ้าความแม่นยำช่องใดต่ำกว่าค่าตั้งต้น
const fs = require('fs');
const path = require('path');
const { normalizePayee } = require('../finance');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const flag = name => args.includes(`--${name}`);

const SETS = {
  demo: () => ({
    cases: require(path.join(ROOT, 'demo/slips.expected.json')).map(c => ({ ...c, image: path.join(ROOT, 'demo/slips', c.file), originalName: c.file })),
    resultDir: path.join(__dirname, 'results'),
  }),
  private: () => {
    const truthFile = path.join(__dirname, 'private/truth.json');
    if (!fs.existsSync(truthFile)) throw new Error('ไม่พบ eval/private/truth.json — สั่ง node eval/build-private-truth.js ก่อน');
    const uploads = path.join(ROOT, 'data/uploads');
    return {
      cases: JSON.parse(fs.readFileSync(truthFile, 'utf8')).map(c => ({ ...c, image: path.join(uploads, c.file) })),
      resultDir: path.join(__dirname, 'private'),
    };
  },
};

// ช่องที่ให้คะแนน: ค่าที่อ่านได้ต้องตรงกับคำตอบเป๊ะ (ชื่อผู้รับเทียบหลังปรับช่องว่างและตัวพิมพ์)
const FIELDS = {
  date: (got, want) => got.date === want.date,
  amount: (got, want) => got.amount === want.amount,
  type: (got, want) => got.type === want.type,
  category: (got, want) => got.category === want.category,
  reference: (got, want) => !want.reference ? null : got.reference === want.reference,
  payee: (got, want) => !want.payee ? null : normalizePayee(got.payee) === normalizePayee(want.payee),
};
// ความผิดพลาดที่ทำให้ยอดรวมผิด
const CRITICAL = ['date', 'amount', 'type'];

const pct = (n, d) => d ? Math.round(n / d * 1000) / 10 : null;

async function main() {
  const setName = option('set', 'demo');
  const extractorName = option('extractor', 'tesseract');
  if (!SETS[setName]) throw new Error(`ไม่รู้จักชุดข้อมูล ${setName}`);
  const extractor = require(path.join(ROOT, 'extractors', extractorName));
  const { cases, resultDir } = SETS[setName]();

  const rows = [];
  const started = Date.now();
  for (const c of cases) {
    const t0 = Date.now();
    let got, error = null;
    try { got = await extractor.extract(c.image, c.originalName); }
    catch (e) { got = {}; error = e.message; }
    const fields = Object.fromEntries(Object.entries(FIELDS).map(([k, score]) => [k, score(got, c)]));
    const criticalWrong = CRITICAL.filter(k => fields[k] === false);
    rows.push({
      file: c.originalName || c.file, ms: Date.now() - t0, error, fields,
      needsReview: Boolean(got.needsReview),
      silentError: criticalWrong.length > 0 && !got.needsReview,
      wrong: Object.entries(fields).filter(([, ok]) => ok === false).map(([k]) => ({ field: k, got: got[k] ?? null, want: c[k] })),
    });
    process.stdout.write('.');
  }
  process.stdout.write('\n');

  const accuracy = {};
  for (const k of Object.keys(FIELDS)) {
    const scored = rows.filter(r => r.fields[k] !== null);
    accuracy[k] = { correct: scored.filter(r => r.fields[k]).length, total: scored.length, percent: pct(scored.filter(r => r.fields[k]).length, scored.length) };
  }
  const summary = {
    set: setName, extractor: extractor.name, slips: rows.length, accuracy,
    allCriticalCorrect: pct(rows.filter(r => CRITICAL.every(k => r.fields[k])).length, rows.length),
    reviewRate: pct(rows.filter(r => r.needsReview).length, rows.length),
    silentErrorRate: pct(rows.filter(r => r.silentError).length, rows.length),
    avgMsPerSlip: Math.round((Date.now() - started) / rows.length),
  };

  console.log(`\nชุด: ${setName} · ตัวอ่าน: ${extractor.name} · ${rows.length} สลิป\n`);
  console.table(Object.fromEntries(Object.entries(accuracy).map(([k, v]) => [k, { ถูก: `${v.correct}/${v.total}`, '%': v.percent }])));
  console.log(`ช่องสำคัญ (วันที่ ยอด ประเภท) ถูกครบ: ${summary.allCriticalCorrect}%`);
  console.log(`ติดป้ายตรวจสอบ: ${summary.reviewRate}%`);
  console.log(`ผิดโดยไม่ติดป้าย (อันตรายที่สุด): ${summary.silentErrorRate}%`);
  console.log(`เวลาเฉลี่ย: ${summary.avgMsPerSlip} ms/สลิป\n`);
  for (const r of rows.filter(r => r.wrong.length || r.error)) {
    console.log(`  ${r.file}${r.silentError ? '  ⚠ ผิดโดยไม่ติดป้าย' : ''}${r.error ? `  error: ${r.error}` : ''}`);
    for (const w of r.wrong) console.log(`    ${w.field}: ได้ ${JSON.stringify(w.got)} ต้องเป็น ${JSON.stringify(w.want)}`);
  }

  fs.mkdirSync(resultDir, { recursive: true });
  fs.writeFileSync(path.join(resultDir, `${setName}-${extractor.name}.json`), JSON.stringify({ summary, rows }, null, 2) + '\n', 'utf8');

  const baselineFile = path.join(__dirname, `baseline.${setName}.${extractor.name}.json`);
  if (flag('save-baseline')) {
    fs.writeFileSync(baselineFile, JSON.stringify(summary, null, 2) + '\n', 'utf8');
    console.log(`บันทึกค่าตั้งต้นที่ ${path.relative(ROOT, baselineFile)}`);
  }
  if (flag('check')) {
    if (!fs.existsSync(baselineFile)) throw new Error(`ไม่พบค่าตั้งต้น ${path.relative(ROOT, baselineFile)}`);
    const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
    const drops = Object.entries(accuracy).filter(([k, v]) => baseline.accuracy[k] && v.percent < baseline.accuracy[k].percent);
    if (summary.silentErrorRate > baseline.silentErrorRate) drops.push(['silentErrorRate']);
    if (drops.length) {
      console.error(`ความแม่นยำลดลงจากค่าตั้งต้น: ${drops.map(([k]) => k).join(', ')}`);
      process.exitCode = 1;
    } else console.log('ไม่มีช่องใดแย่กว่าค่าตั้งต้น');
  }
}

main().then(() => process.exit()).catch(e => { console.error(e.message); process.exit(1); });
