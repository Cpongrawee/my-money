const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname,'..');

test('budgets, remembered categories and comparison work through the browser', { timeout:90000 }, async t => {
  const temporaryRoot=path.resolve(os.tmpdir());
  const directory=fs.mkdtempSync(path.join(temporaryRoot,'expense-ui-'));
  const makeItem=(date,amount,type,category,payee)=>({ id:crypto.randomUUID(),date,amount,type,category,payee,note:'',manual:true,needsReview:false,importedAt:'2026-10-04T05:00:00Z' });
  const teacher=makeItem('2026-10-02',20,'expense','อื่น ๆ','Cafe Luna');
  const fixture=[
    makeItem('2026-10-01',800,'expense','กาแฟ','Cafe A'),
    makeItem('2026-10-05',200,'expense','กาแฟ','Future Coffee'),
    makeItem('2026-09-01',300,'expense','กาแฟ','Cafe A'),
    makeItem('2026-09-05',9999,'expense','กาแฟ','Later September'),
    makeItem('2026-10-02',500,'expense','อาหารและเครื่องดื่ม','Lunch'),
    makeItem('2026-09-02',600,'expense','อาหารและเครื่องดื่ม','Lunch'),
    makeItem('2026-10-01',10000,'income','เงินเดือน','Employer'),
    makeItem('2026-09-01',9000,'income','เงินเดือน','Employer'),
    makeItem('2026-10-01',90000,'transfer','กาแฟ','Own Account'),
    makeItem('2026-09-01',80000,'transfer','กาแฟ','Own Account'),
    makeItem('2026-08-01',8500,'income','เงินเดือน','Employer'),
    makeItem('',60000,'expense','กาแฟ','Unknown Date'),teacher,
  ];
  fs.writeFileSync(path.join(directory,'transactions.json'),JSON.stringify(fixture));
  const listener=net.createServer();listener.listen(0,'127.0.0.1');await once(listener,'listening');
  const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
  const child=spawn(process.execPath,[path.join(ROOT,'server.js')],{
    cwd:ROOT,env:{...process.env,PORT:String(port),EXPENSE_DATA_DIR:directory},windowsHide:true,stdio:['ignore','pipe','pipe'],
  });
  let browser;
  t.after(async()=>{
    if(browser)await browser.close();
    if(child.exitCode===null&&child.signalCode===null){const exited=once(child,'exit');child.kill();await exited;}
    const resolved=path.resolve(directory);
    assert.ok(resolved.startsWith(temporaryRoot+path.sep)&&path.basename(resolved).startsWith('expense-ui-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  });
  await new Promise((resolve,reject)=>{
    let output='';const timer=setTimeout(()=>reject(new Error('Server startup timeout: '+output)),10000);
    child.stdout.on('data',chunk=>{output+=chunk;if(output.includes('Expense dashboard:')){clearTimeout(timer);resolve();}});
    child.stderr.on('data',chunk=>{output+=chunk;});
    child.once('error',error=>{clearTimeout(timer);reject(error);});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error('Server exited: '+code+' '+output));});
  });
  const executable=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',chromium.executablePath(),
  ].find(candidate=>fs.existsSync(candidate));
  browser=await chromium.launch({headless:true,...(executable?{executablePath:executable}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:1100}});
  await page.clock.install({time:new Date('2026-10-04T05:00:00Z')});
  const pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));
  const base=`http://127.0.0.1:${port}`;
  async function request(route,method='GET',body){
    const response=await fetch(base+route,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    assert.equal(response.ok,true,`${method} ${route}: ${response.status}`);return response.json();
  }
  async function setMonth(month){
    await page.click('[data-page="dashboard"]');await page.selectOption('#monthFilter',month);
  }
  async function openBudgetEdit(){
    await page.click('[data-page="budget"]');
    if(!(await page.locator('#budgetEditPanel').isVisible()))await page.locator('#editBudgetBtn:visible, #startBudgetBtn:visible').first().click();
  }
  async function saveBudget(amount){
    await openBudgetEdit();
    await page.locator('.budget-category').first().fill('กาแฟ');
    await page.locator('.budget-amount').first().fill(String(amount));
    await page.click('#saveBudgetBtn');await page.locator('#budgetDirty').waitFor({state:'hidden'});
  }
  async function newManual(payee,category){
    await page.click('[data-page="transactions"]');await page.click('#addManualBtn');
    await page.fill('#fieldAmount','25');await page.fill('#fieldPayee',payee);
    if(category!==undefined)await page.fill('#fieldCategory',category);
    await page.click('#itemForm [type="submit"]');await page.locator('#itemDialog').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('บันทึก'));
    return (await request('/api/items'))[0];
  }
  await page.goto(base);await page.waitForFunction(()=>document.querySelector('#transactionCount').textContent==='13 รายการ');
  await setMonth('2026-10');

  await t.test('budgets persist, exclude transfers and the bar eases from green to red with no warning boxes',async()=>{
    const fill=()=>page.locator('.budget-edit-row .fill').evaluate(el=>el.style.background);
    await saveBudget(1250);
    assert.equal(await page.locator('#budgetAlerts, .budget-alert').count(),0);
    assert.ok((await fill()).includes('color-mix')&&(await fill()).includes('50%'));
    assert.ok((await page.locator('.budget-edit-row').textContent()).includes('฿1,000.00'));
    assert.ok((await page.locator('.budget-edit-row').textContent()).includes('เหลือ ฿250.00'));
    assert.deepEqual((await request('/api/settings')).budgets['2026-10'],{'กาแฟ':1250});
    await page.reload();await page.waitForFunction(()=>document.querySelector('#transactionCount').textContent==='13 รายการ');
    await setMonth('2026-10');
    await saveBudget(1000);
    assert.ok((await fill()).includes('var(--out) 100%'));
    assert.ok((await page.locator('.budget-edit-row').textContent()).includes('เหลือ ฿0.00'));
    assert.equal(await page.locator('.budget-edit-row.over').count(),0);
    await saveBudget(900);
    assert.ok((await page.locator('.budget-edit-row').textContent()).includes('เกิน ฿100.00'));
    assert.equal(await page.locator('.budget-edit-row.over').count(),1);
    await saveBudget(5000);
    assert.equal(await fill(),'');
    await saveBudget(1250);
  });

  await t.test('budget page pie uses expense pie colours and previews unsaved edits',async()=>{
    await setMonth('2026-10');await openBudgetEdit();
    const colors=await page.evaluate(()=>{const pick=q=>Object.fromEntries([...document.querySelectorAll(q+' .pie-legend-row')].map(r=>[r.dataset.category,r.querySelector('.pie-dot').style.background]));return {b:pick('#budgetPie'),e:pick('#expensePie')};});
    assert.ok(Object.keys(colors.b).length>0);
    for(const [category,color] of Object.entries(colors.b))if(colors.e[category])assert.equal(color,colors.e[category],category);
    await page.locator('.budget-amount').first().fill('2500');
    assert.equal(await page.locator('#budgetDirty').isVisible(),true);
    assert.ok((await page.locator('#budgetOverview').textContent()).includes('฿2,500.00'));
    await page.locator('.budget-category').nth(1).fill('ชาบู-ปิ้งย่าง');await page.locator('.budget-amount').nth(1).fill('500');
    await page.locator('.budget-category').nth(2).fill('อาหารและเครื่องดื่ม');await page.locator('.budget-amount').nth(2).fill('3000');
    const pie=await page.evaluate(()=>({legend:[...document.querySelectorAll('#budgetPie .pie-name')].map(x=>x.textContent),slices:pieSlices.budget.map(x=>x.category),firstStop:(()=>{const hex=document.querySelector('#budgetPie .donut').style.background.match(/(#[0-9a-f]{6})/i)[1],probe=document.createElement('i');probe.style.background=hex;return probe.style.background;})(),dots:Object.fromEntries([...document.querySelectorAll('#budgetPie .pie-legend-row')].map(r=>[r.dataset.category,r.querySelector('.pie-dot').style.background]))}));
    assert.deepEqual(pie.legend,['กาแฟ','ชาบู-ปิ้งย่าง','อาหารและเครื่องดื่ม'],'legend keeps the order the owner set');
    assert.deepEqual(pie.slices,['อาหารและเครื่องดื่ม','กาแฟ','ชาบู-ปิ้งย่าง'],'slices run largest first');
    assert.equal(pie.firstStop,pie.dots['อาหารและเครื่องดื่ม'],'first slice is the largest category');
    assert.deepEqual((await request('/api/settings')).budgets['2026-10'],{'กาแฟ':1250});
    await page.reload();await page.waitForFunction(()=>document.querySelector('#transactionCount').textContent==='13 รายการ');
    await setMonth('2026-10');
  });

  await t.test('budget rows reorder with the keyboard and the order is saved for every month',async()=>{
    await setMonth('2026-10');await openBudgetEdit();
    const names=()=>page.locator('.budget-category').evaluateAll(l=>l.map(i=>i.value).filter(Boolean));
    await page.click('#addBudgetRowBtn');
    await page.locator('.budget-category').nth(1).fill('ชาบู-ปิ้งย่าง');await page.locator('.budget-amount').nth(1).fill('100');
    await page.locator('.be-grip').nth(1).focus();await page.keyboard.press('ArrowUp');
    assert.deepEqual(await names(),['ชาบู-ปิ้งย่าง','กาแฟ']);
    assert.equal(await page.locator('#budgetDirty').isVisible(),true);
    await page.click('#saveBudgetBtn');await page.locator('#budgetDirty').waitFor({state:'hidden'});
    let settings=await request('/api/settings');
    assert.deepEqual(settings.budgetOrder.slice(0,2),['ชาบู-ปิ้งย่าง','กาแฟ']);
    assert.deepEqual(Object.keys(settings.budgets['2026-10']),['ชาบู-ปิ้งย่าง','กาแฟ']);
    assert.deepEqual(await names(),['ชาบู-ปิ้งย่าง','กาแฟ']);
    await openBudgetEdit();await page.locator('.remove-budget-row').first().click();await page.click('#saveBudgetBtn');await page.locator('#budgetDirty').waitFor({state:'hidden'});
    settings=await request('/api/settings');
    assert.deepEqual(settings.budgets['2026-10'],{'กาแฟ':1250});
    await setMonth('2026-10');
    assert.deepEqual(pageErrors,[]);
  });

  await t.test('budget month stepper reaches a new month, copies last month and guards unsaved edits',async()=>{
    await setMonth('2026-10');await page.click('[data-page="budget"]');
    const label=()=>page.locator('#budgetMonthLabel').textContent();
    assert.ok((await label()).includes('ตุลาคม'));
    await page.click('#budgetNext');
    assert.ok((await label()).includes('พฤศจิกายน'));
    assert.equal(await page.locator('#budgetIntro').isVisible(),true);
    await page.click('#copyBudgetBtn');
    assert.equal(await page.locator('#budgetDirty').isVisible(),true);
    assert.deepEqual(await page.locator('.budget-category').evaluateAll(l=>l.map(i=>i.value).filter(Boolean)),['กาแฟ']);
    await page.click('#budgetPrev');
    assert.equal(await page.locator('#budgetGuard').isVisible(),true);
    await page.click('#guardStay');
    assert.ok((await label()).includes('พฤศจิกายน'));
    await page.click('#budgetPrev');await page.click('#guardDiscard');
    assert.ok((await label()).includes('ตุลาคม'));
    assert.equal((await request('/api/settings')).budgets['2026-11'],undefined);
    await page.click('#budgetNext');await page.click('#copyBudgetBtn');await page.click('#saveBudgetBtn');await page.locator('#editBudgetBtn').waitFor({state:'visible'});
    assert.deepEqual((await request('/api/settings')).budgets['2026-11'],{'กาแฟ':1250});
    await page.click('#editBudgetBtn');await page.locator('.remove-budget-row').first().click();await page.click('#saveBudgetBtn');await page.locator('#startBudgetBtn').waitFor({state:'visible'});
    assert.deepEqual((await request('/api/settings')).budgets['2026-11'],{});
    await setMonth('2026-10');
    assert.deepEqual(pageErrors,[]);
  });

  await t.test('comparison uses equal date ranges and both drilldowns match the displayed sums',async()=>{
    assert.ok((await page.locator('#comparisonSubtitle').textContent()).includes('1–4'));
    const coffee=page.locator('.comparison-row').filter({has:page.locator('.comparison-row-top strong',{hasText:'กาแฟ'})});
    assert.ok((await coffee.textContent()).includes('เพิ่ม ฿500.00'));
    await coffee.locator('.comparison-link').first().click();
    assert.equal(await page.locator('#listCount').textContent(),'1 รายการ');
    assert.ok((await page.locator('#drilldownSummary').textContent()).includes('฿800.00'));
    assert.ok(!(await page.locator('#transactionList').textContent()).includes('Future Coffee'));
    await setMonth('2026-10');
    await coffee.locator('.comparison-link').nth(1).click();
    assert.equal(await page.inputValue('#monthFilter'),'2026-09');
    assert.equal(await page.locator('#listCount').textContent(),'1 รายการ');
    assert.ok((await page.locator('#drilldownSummary').textContent()).includes('฿300.00'));
    assert.ok(!(await page.locator('#transactionList').textContent()).includes('Later September'));
    await page.selectOption('#monthFilter','2026-10');
    assert.equal(await page.locator('#listCount').textContent(),'4 รายการ','month change clears comparison cutoff and keeps expense type');
    await setMonth('2026-08');
    assert.ok((await page.locator('#comparisonSummary').textContent()).includes('ยังไม่มีข้อมูล'));
    assert.equal(await page.locator('.comparison-row').count(),0);
    await setMonth('2026-10');
  });

  await t.test('desktop and mobile controls render without overflow or script errors',async()=>{
    const qa=path.join(ROOT,'qa');fs.mkdirSync(qa,{recursive:true});
    await page.screenshot({path:path.join(qa,'features-desktop.png'),fullPage:true,style:'#toast { visibility:hidden; }'});
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.pie-legend-row strong')].every(el=>el.scrollWidth<=el.clientWidth)),true,'pie percentages must fit');
    await page.screenshot({path:path.join(qa,'features-mobile.png'),fullPage:true,style:'#toast { visibility:hidden; }'});
    await page.click('[data-page="budget"]');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.click('#editBudgetBtn');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:path.join(qa,'budget-editor-mobile.png'),fullPage:true,style:'#toast { visibility:hidden; }'});
    await page.setViewportSize({width:1440,height:1100});
    assert.deepEqual(pageErrors,[]);
  });

  await t.test('editing teaches a category, manual entry suggests it, and explicit choices remain authoritative',async()=>{
    await page.click('[data-page="transactions"]');
    await page.locator(`#transactionList .row[data-id="${teacher.id}"]`).click();
    assert.equal(await page.isChecked('#learnCategory'),true);
    await page.fill('#fieldCategory','การศึกษา');await page.click('#itemForm [type="submit"]');
    await page.locator('#itemDialog').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.querySelector('#manageRulesBtn').textContent.includes('(1)'));
    const rule=(await request('/api/settings')).categoryRules[0];
    assert.equal(rule.category,'การศึกษา');
    assert.equal((await request('/api/items')).find(x=>x.id===teacher.id).categorySource,undefined);
    await page.click('#addManualBtn');await page.fill('#fieldPayee','  CAFE   LUNA  ');
    assert.equal(await page.inputValue('#fieldCategory'),'การศึกษา');
    assert.equal(await page.locator('#categoryHint').isVisible(),true);
    await page.fill('#fieldAmount','25');await page.click('#itemForm [type="submit"]');
    await page.locator('#itemDialog').waitFor({state:'hidden'});
    const learned=(await request('/api/items'))[0];
    assert.equal(learned.category,'การศึกษา');assert.equal(learned.categorySource,'learned');
    const explicit=await newManual('Cafe Luna','สุขภาพ');
    assert.equal(explicit.category,'สุขภาพ');assert.equal(explicit.categorySource,undefined);
    await page.locator(`#transactionList .row[data-id="${teacher.id}"]`).click();
    await page.fill('#fieldCategory','ช้อปปิ้ง');await page.uncheck('#learnCategory');
    await page.click('#itemForm [type="submit"]');await page.locator('#itemDialog').waitFor({state:'hidden'});
    assert.equal((await request('/api/settings')).categoryRules[0].category,'การศึกษา');
    await page.click('#manageRulesBtn');
    assert.ok((await page.locator('#rulesList').textContent()).includes('การศึกษา'));
    const before=await request('/api/items');await page.click('.forget-rule');
    await page.waitForFunction(()=>document.querySelector('#rulesList').textContent.includes('ยังไม่มีหมวด'));
    assert.deepEqual(await request('/api/items'),before);
    await page.click('#closeRulesDialog');
    await page.click('#addManualBtn');await page.fill('#fieldPayee','Cafe Luna');
    assert.equal(await page.inputValue('#fieldCategory'),'');await page.click('#cancelBtn');
    assert.deepEqual(pageErrors,[]);
  });

  await t.test('removing a budget saves the empty month without modifying transactions',async()=>{
    const before=await request('/api/items');await setMonth('2026-10');await openBudgetEdit();
    await page.click('.remove-budget-row');await page.click('#saveBudgetBtn');
    await page.locator('#budgetDirty').waitFor({state:'hidden'});
    assert.deepEqual((await request('/api/settings')).budgets['2026-10'],{});
    assert.deepEqual(await request('/api/items'),before);
    assert.deepEqual(pageErrors,[]);
  });
});
