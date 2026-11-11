const $ = id => document.getElementById(id);
const money = n => { const v=Number(n||0); return (v<0?'−':'')+'฿'+Math.abs(v).toLocaleString('th-TH',{minimumFractionDigits:2,maximumFractionDigits:2}); };
const mono = n => `<span class="num">${money(n)}</span>`;
const dateText = d => d ? new Date(`${d}T12:00:00`).toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'numeric'}) : 'ไม่ทราบวันที่';
const escapeHtml = x => String(x ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let flowDate = null, items = [], settings = { budgets: {}, categoryRules: [] }, page = 'dashboard', currentId = null, toastTimer, drilldown = null;
let categoryWasEdited = false, suggestedRuleId = null, printed = false;
const pieSlices = { expense: [], income: [], budget: [] };
const categories = ['อาหารและเครื่องดื่ม','กาแฟ','ชาบู-ปิ้งย่าง','7-eleven','ของใช้ในบ้าน','เดินทาง','น้ำมันรถ','ช้อปปิ้ง','สุขภาพ','ที่พักและบิล','การศึกษา','เงินเดือน','อื่น ๆ'];

function toast(message) { const el=$('toast'); el.textContent=message; el.hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.hidden=true,4500); }
async function api(url,options) { const r=await fetch(url,options); const data=await r.json(); if(!r.ok) throw new Error(data.error||'เกิดข้อผิดพลาด'); return data; }
async function load() {
  [items, settings] = await Promise.all([api('/api/items'), api('/api/settings')]);
  updateMonthOptions(); updateCategoryOptions(); render();
  if(document.visibilityState==='visible'&&!printed){printed=true;document.body.classList.add('loaded');setTimeout(()=>document.body.classList.remove('loaded'),900);}
}
function monthText(month) { return new Date(month+'-01T12:00:00').toLocaleDateString('th-TH',{month:'long',year:'numeric'}); }
function currentMonth() { return Finance.bangkokToday().slice(0,7); }
function updateMonthOptions() {
  const select=$('monthFilter'), old=select.value;
  const months=[...new Set([currentMonth(), Finance.previousMonth(currentMonth()),
    ...items.map(x=>x.date?.slice(0,7)), ...Object.keys(settings.budgets)])].filter(Finance.validMonth).sort().reverse();
  select.innerHTML='<option value="all">ทุกช่วงเวลา</option>'+months.map(m=>`<option value="${m}">${monthText(m)}</option>`).join('');
  select.value=months.includes(old)?old:'all';
}
// Dates are shown as DD/MM/YY (Gregorian); stored as YYYY-MM-DD.
function formatDmy(iso) { const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(iso||''); return m?`${m[3]}/${m[2]}/${m[1].slice(2)}`:''; }
function parseDmy(text) {
  const m=/^\s*(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{2}|\d{4})\s*$/.exec(text||''); if(!m) return null;
  const y=m[3].length===2?2000+Number(m[3]):Number(m[3]), mo=Number(m[2]), d=Number(m[1]);
  const date=new Date(Date.UTC(y,mo-1,d)); if(date.getUTCFullYear()!==y||date.getUTCMonth()!==mo-1||date.getUTCDate()!==d) return null;
  return `${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
(function setupDateField(){
  const text=$('fieldDate'), pick=$('fieldDatePicker');
  $('fieldDateBtn').onclick=()=>{ pick.value=parseDmy(text.value)||''; try{pick.showPicker();}catch{pick.focus();} };
  pick.onchange=()=>{ if(pick.value) text.value=formatDmy(pick.value); };
})();
let categoryByType = { expense:new Set(), income:new Set(), transfer:new Set() };
const defaultCategories = { income:['เงินเดือน','รายได้เสริม','เงินคืน','อื่น ๆ'], expense:categories.filter(n=>n!=='เงินเดือน') };
function hiddenCategories() { try { return new Set(JSON.parse(localStorage.getItem('hiddenCategories')||'[]')); } catch { return new Set(); } }
function saveHiddenCategories(set) { try { localStorage.setItem('hiddenCategories',JSON.stringify([...set])); } catch {} }
function updateCategoryOptions() {
  const hidden=hiddenCategories();
  categoryByType={expense:new Set(),income:new Set(),transfer:new Set()};
  const add=(type,name)=>{ if(name&&!hidden.has(name)&&categoryByType[type]) categoryByType[type].add(name); };
  defaultCategories.expense.forEach(n=>add('expense',n)); defaultCategories.income.forEach(n=>add('income',n)); add('transfer','โอนบัญชีตัวเอง');
  items.forEach(x=>add(x.type,x.category)); settings.categoryRules.forEach(x=>add(x.type,x.category));
  Object.values(settings.budgets).flatMap(x=>Object.keys(x)).forEach(n=>add('expense',n));
  $('manageRulesBtn').textContent=`หมวดที่แอปจำ (${settings.categoryRules.length})`;
}
// Custom combo box: always lists every category (a native datalist filters by the current text), with a × to hide unused ones.
function makeCategoryCombo(input,getType=()=>'expense') {
  input.removeAttribute('list'); input.autocomplete='off'; input.classList.add('combo-input');
  const wrap=document.createElement('span'); wrap.className='combo';
  input.parentNode.insertBefore(wrap,input); wrap.appendChild(input);
  const toggle=document.createElement('button'); toggle.type='button'; toggle.className='combo-toggle'; toggle.setAttribute('aria-label','เปิดรายการหมวดหมู่'); toggle.tabIndex=-1;
  const menu=document.createElement('div'); menu.className='combo-menu'; menu.hidden=true; menu.setAttribute('role','listbox');
  wrap.append(toggle,menu);
  const close=()=>{menu.hidden=true;};
  const open=filter=>{
    const q=(filter||'').trim().toLowerCase();
    const names=[...(categoryByType[getType()]||[])].filter(n=>!q||n.toLowerCase().includes(q));
    menu.innerHTML=names.length?names.map(n=>`<div class="combo-item" role="option"><button type="button" class="combo-pick" data-name="${escapeHtml(n)}">${escapeHtml(n)}</button><button type="button" class="combo-del" data-name="${escapeHtml(n)}" aria-label="ลบหมวด ${escapeHtml(n)} ออกจากรายการ" title="ลบออกจากรายการ">×</button></div>`).join(''):'<div class="combo-empty">ไม่มีหมวดที่ตรงกัน — พิมพ์ชื่อใหม่ได้เลย</div>';
    menu.hidden=false;
  };
  toggle.onclick=()=>{ if(menu.hidden){open('');input.focus();} else close(); };
  input.addEventListener('input',()=>{ if(!menu.hidden) open(input.value); });
  input.addEventListener('keydown',e=>{ if(e.key==='ArrowDown'&&menu.hidden){e.preventDefault();open('');} else if(e.key==='Escape'&&!menu.hidden){e.stopPropagation();e.preventDefault();close();} });
  menu.addEventListener('mousedown',e=>e.preventDefault());
  menu.addEventListener('click',e=>{
    const pick=e.target.closest('.combo-pick'), del=e.target.closest('.combo-del');
    if(pick){ input.value=pick.dataset.name; close(); input.dispatchEvent(new Event('input',{bubbles:true})); }
    else if(del){ const hidden=hiddenCategories(); hidden.add(del.dataset.name); saveHiddenCategories(hidden); updateCategoryOptions(); open(''); toast(`ลบหมวด “${del.dataset.name}” ออกจากรายการแล้ว (รายการเก่ายังคงเดิม)`); }
  });
  input.addEventListener('blur',()=>setTimeout(()=>{ if(!wrap.contains(document.activeElement)) close(); },120));
}
function unhideCategory(name) { const hidden=hiddenCategories(); if(hidden.delete(name)) { saveHiddenCategories(hidden); updateCategoryOptions(); } }
function filtered() { const month=$('monthFilter').value; return month==='all'?items.slice():Finance.monthRows(items,month); }
const plain = n => money(n).replace('฿','');
const ledgerHead = '<div class="row-head" aria-hidden="true"><span>วันที่</span><span>รายการ</span><span>รายจ่าย (บาท)</span><span>รายรับ (บาท)</span></div>';
function row(x) {
  const typeLabel={income:'รายรับ',expense:'รายจ่าย',transfer:'โอนบัญชีตัวเอง'}[x.type];
  const label=x.payee||x.note||typeLabel;
  const amounts=`<div class="row-amount expense">${x.type==='expense'?plain(x.amount):''}</div><div class="row-amount income">${x.type==='income'?plain(x.amount):''}</div>`;
  const transfer=x.type==='transfer'?` · โอน ${mono(x.amount)}`:'';
  return `<div class="row" data-id="${x.id}" role="button" tabindex="0" aria-label="${escapeHtml(label)} ${typeLabel} ${money(x.amount)}"><div class="row-date">${dateText(x.date)}</div><div class="row-main"><strong><span class="row-name">${escapeHtml(label)}</span>${x.needsReview?'<span class="badge">ตรวจสอบ</span>':''}</strong><small>${escapeHtml(x.category||'อื่น ๆ')}${transfer} · ${escapeHtml(x.originalName||'เพิ่มเอง')}</small></div>${amounts}</div>`;
}
function transactionRows(rows=filtered()) {
  const type=$('typeFilter').value;
  return rows.filter(x=>(type==='all'||x.type===type)&&(!drilldown?.category||(x.category||'อื่น ๆ')===drilldown.category)&&(!drilldown?.dayLimit||Number(x.date?.slice(8))<=drilldown.dayLimit));
}
function render() {
  const rows=filtered().sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.importedAt||'').localeCompare(a.importedAt||''));
  const income=rows.filter(x=>x.type==='income').reduce((s,x)=>s+Number(x.amount||0),0);
  const expense=rows.filter(x=>x.type==='expense').reduce((s,x)=>s+Number(x.amount||0),0);
  const net=income-expense, netText=money(net), figure=$('netAmount');
  figure.innerHTML=netText.replace(/[,.]/g,c=>`<i>${c}</i>`);
  figure.classList.toggle('negative',net<0);
  figure.style.setProperty('--n',(netText.length-(netText.match(/[,.]/g)||[]).length*.5).toFixed(1));
  $('incomeAmount').textContent=money(income);
  $('expenseAmount').textContent=money(expense);
  $('transactionCount').textContent=`${rows.length} รายการ`;
  $('recentList').innerHTML=rows.length?ledgerHead+rows.slice(0,5).map(row).join(''):empty('ยังไม่มีรายการ ลากรูปสลิปเข้ามาได้เลย');
  const list=transactionRows(rows);
  $('transactionList').innerHTML=list.length?ledgerHead+list.map(row).join(''):empty('ไม่พบรายการในช่วงที่เลือก');
  $('listCount').textContent=`${list.length} รายการ`;
  renderDrilldown(list);
  renderCategories(rows); renderTrend(rows); renderFlow(rows); renderPies(rows); renderReviewBanner(rows);
  syncBudgetPage(); renderComparison();
}
function renderDrilldown(list) {
  const bar=$('drilldownBar');
  bar.hidden=!drilldown;
  if(!drilldown)return;
  $('drilldownTitle').textContent=`หมวดหมู่: ${drilldown.category}`;
  const total=list.reduce((s,x)=>s+Number(x.amount||0),0);
  $('drilldownSummary').innerHTML=`${list.length} รายการ · ยอดรวม ${mono(total)}${drilldown.dayLimit?` · วันที่ 1–${drilldown.dayLimit}`:''}`;
}
function renderFlow(rows) {
  const dates=[...new Set(rows.map(x=>x.date).filter(Boolean))].sort().slice(-14);
  if(!dates.includes(flowDate))flowDate=dates[dates.length-1]||null;
  renderTrend(rows,'flowChart',flowDate);
  if(!flowDate){$('flowTitle').textContent='ยังไม่มีรายการ';$('flowSummary').textContent='';$('flowList').innerHTML=empty('กราฟจะแสดงเมื่อมีรายการ');return;}
  const list=rows.filter(x=>x.date===flowDate);
  const sum=t=>list.filter(x=>x.type===t).reduce((s,x)=>s+Number(x.amount||0),0);
  $('flowTitle').textContent=`วันที่ ${dateText(flowDate)}`;
  $('flowSummary').innerHTML=`${list.length} รายการ · รายรับ ${mono(sum('income'))} · รายจ่าย ${mono(sum('expense'))} (ไม่รวมเงินโอนบัญชีตัวเอง)`;
  $('flowList').innerHTML=ledgerHead+list.map(row).join('');
}
function openFlow(date) {
  if(date)flowDate=date;
  showPage('flow');
  render();
  window.scrollTo({top:0,behavior:'smooth'});
}
function openDrilldown(filter) {
  if(filter.month){ const select=$('monthFilter'); if(![...select.options].some(o=>o.value===filter.month))select.add(new Option(monthText(filter.month),filter.month)); select.value=filter.month; }
  drilldown=filter;
  $('typeFilter').value=filter.type||'all';
  showPage('transactions');
  render();
  window.scrollTo({top:0,behavior:'smooth'});
}
function showAllTransactions() {
  drilldown=null;
  $('typeFilter').value='all';
  showPage('transactions');
  render();
}
function empty(t){return `<div class="empty">${t}</div>`;}
function renderReviewBanner(rows){const count=rows.filter(x=>x.needsReview).length;const banner=$('reviewBanner');banner.hidden=!count;if(count)banner.innerHTML=`<strong>มี ${count} รายการรอตรวจสอบ</strong><span>ยอดใน Dashboard รวมรายการเหล่านี้อยู่ กรุณาตรวจวันที่และจำนวนเงินก่อนใช้อ้างอิง</span><button id="reviewLink">ดูรายการ<span class="ico ico-arrow" aria-hidden="true"></span></button>`;const link=$('reviewLink');if(link)link.onclick=showAllTransactions;}
// Seven passbook inks, ordered so neighbours differ in hue and lightness (CVD-checked); smaller categories fall back to alternating grays.
// Indexed by a category's rank among the period's expenses, so the top-categories bars and the expense donut colour each category alike.
const CATEGORY_INKS=['#08805a','#cf9a2e','#3d6fb8','#c4573a','#14a6a3','#8b4f9c','#97a12f'],CATEGORY_TAIL=['#9aa8a0','#c6cfc9'];
function categoryInk(rank){return rank<CATEGORY_INKS.length?CATEGORY_INKS[rank]:CATEGORY_TAIL[(rank-CATEGORY_INKS.length)%2];}
function renderCategories(rows){const sums=Object.create(null); for(const x of rows) if(x.type==='expense'&&x.amount) sums[x.category||'อื่น ๆ']=(sums[x.category||'อื่น ๆ']||0)+Number(x.amount); const sorted=Object.entries(sums).sort((a,b)=>b[1]-a[1]).slice(0,6); const max=sorted[0]?.[1]||1; $('categoryChart').innerHTML=sorted.length?sorted.map(([name,value],i)=>`<button type="button" class="cat-row category-link" data-category="${escapeHtml(name)}" data-type="expense" aria-label="ดูรายการหมวด ${escapeHtml(name)}"><div class="cat-top"><span>${escapeHtml(name)}</span><strong>${money(value)}</strong></div><div class="track"><div class="fill" style="width:${value/max*100}%;background:${categoryInk(i)}"></div></div></button>`).join(''):empty('ยังไม่มีรายจ่าย');}
function budgetPercent(percent) { return (Math.floor(percent*10)/10).toLocaleString('th-TH',{maximumFractionDigits:1}); }
function changeText(delta) { return delta===0?'เท่าเดิม':`${delta>0?'เพิ่ม':'ลด'} ${mono(Math.abs(delta))}`; }
function renderComparison() {
  const comparison=Finance.compareMonths(items,$('monthFilter').value);
  $('comparisonChanges').innerHTML='';
  $('comparisonFootnote').textContent='';
  if(!comparison){
    $('comparisonSubtitle').textContent='เลือกเดือนเพื่อดูว่าเงินเข้าออกเปลี่ยนไปอย่างไร';
    $('comparisonSummary').innerHTML='<div class="feature-empty"><strong>เห็นความเปลี่ยนแปลงทีละเดือน</strong><p>ดูยอดและหมวดที่เพิ่มหรือลด พร้อมกดดูรายการ</p><button class="secondary" id="chooseComparisonMonthBtn">ดูเดือนล่าสุดที่มีรายการ</button></div>';
    return;
  }
  const {month,previousMonth,partial,dayLimit,previousDayLimit,current,previous}=comparison;
  $('comparisonSubtitle').textContent=partial?`วันที่ 1–${dayLimit} ${monthText(month)} เทียบ 1–${previousDayLimit} ${monthText(previousMonth)}`:`${monthText(month)} เทียบ ${monthText(previousMonth)}`;
  $('comparisonFootnote').textContent='จากรายการที่บันทึก · ไม่นับเงินโอนบัญชีตัวเอง'+(current.reviewCount+previous.reviewCount>0?' · มีรายการรอตรวจสอบในช่วงที่เทียบ':'');
  if(comparison.future||!comparison.hasCurrent||!comparison.hasPrevious){
    const message=comparison.future?'เดือนที่เลือกยังมาไม่ถึง':!comparison.hasCurrent?'ยังไม่มีรายรับหรือรายจ่ายในช่วงวันที่ของเดือนที่เลือก':`ยังไม่มีข้อมูลรายรับหรือรายจ่ายของ ${monthText(previousMonth)} ในช่วงที่เทียบ`;
    $('comparisonSummary').innerHTML=`<div class="feature-empty compact"><strong>${escapeHtml(message)}</strong><p>เมื่อมีข้อมูลทั้งสองช่วง แอปจะแสดงยอดที่เปลี่ยนไป</p></div>`;
    return;
  }
  const metrics=[['รายรับ','income'],['รายจ่าย','expense'],['เงินสุทธิ','net']];
  const scaleMax=Math.max(1,...metrics.flatMap(([,key])=>[Math.abs(current[key]),Math.abs(previous[key])]));
  const scaleBar=(value,cls)=>`<i class="scale ${cls}${value<0?' neg':''}" style="width:${Math.max(1,Math.abs(value)/scaleMax*100)}%" aria-hidden="true"></i>`;
  $('comparisonSummary').innerHTML=`<div class="comparison-metrics">${metrics.map(([label,key])=>{
    const delta=Math.round((current[key]-previous[key])*100)/100;
    const tone=delta===0?'neutral':((key==='expense'?delta<0:delta>0)?'positive':'negative');
    return `<div class="comparison-metric"><small>${label}</small><strong>${money(current[key])}</strong>${scaleBar(current[key],'now')}<small class="prev-line">เดือนก่อน ${mono(previous[key])}</small>${scaleBar(previous[key],'prev')}<span class="tone ${tone}">${changeText(delta)}</span></div>`;
  }).join('')}</div>`;
  const changes=comparison.changes.slice(0,6);
  $('comparisonChanges').innerHTML=changes.length?`<div class="changes-heading">หมวดรายจ่ายที่เปลี่ยนมากที่สุด</div><div class="comparison-head" aria-hidden="true"><span>หมวด</span><span>เดือนที่เลือก</span><span>เดือนก่อน</span><span>เปลี่ยน</span></div>${changes.map(x=>`<div class="comparison-row"><div class="comparison-row-top"><strong>${escapeHtml(x.category)}</strong><small>${x.percent===null?'เดือนก่อนไม่มีรายจ่ายหมวดนี้':`${Math.abs(x.percent).toFixed(1)}% ${x.delta>0?'เพิ่มขึ้น':'ลดลง'}`}</small></div><button type="button" class="comparison-link num" data-label="เดือนที่เลือก" aria-label="ดูรายการหมวด ${escapeHtml(x.category)} เดือนที่เลือก ${money(x.current)}" data-category="${escapeHtml(x.category)}" data-month="${month}" ${dayLimit?`data-day-limit="${dayLimit}"`:''}>${money(x.current)}</button><button type="button" class="comparison-link num" data-label="เดือนก่อน" aria-label="ดูรายการหมวด ${escapeHtml(x.category)} เดือนก่อน ${money(x.previous)}" data-category="${escapeHtml(x.category)}" data-month="${previousMonth}" ${previousDayLimit?`data-day-limit="${previousDayLimit}"`:''}>${money(x.previous)}</button><span class="comparison-delta ${x.delta>0?'negative':'positive'}" data-label="เปลี่ยน">${changeText(x.delta)}</span></div>`).join('')}`:'<p class="unchanged-note">ยอดรายจ่ายแต่ละหมวดเท่ากับเดือนก่อน</p>';
}
let budgetEditorMonth=null,budgetDirty=false,budgetEditing=false,budgetViewMonth=null,pendingMonth=null,budgetOutsideOpen=false;
// The budget page owns its month: null follows the header picker, a value is whatever the stepper chose (so next month can be set up before it has any data).
function budgetMonth() { return budgetViewMonth||($('monthFilter').value==='all'?currentMonth():$('monthFilter').value); }
function shiftMonth(month,delta) { const [y,m]=month.split('-').map(Number),d=new Date(Date.UTC(y,m-1+delta,1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}`; }
// One category order shared by every month: the stored list, then any budgeted category it does not mention yet.
function budgetOrderList(){const order=[...(settings.budgetOrder||[])];for(const months of Object.values(settings.budgets))for(const c of Object.keys(months))if(!order.includes(c))order.push(c);return order;}
function expenseRanking(rows){const sums=new Map();for(const x of rows){if(x.type!=='expense'||!Number(x.amount))continue;const c=x.category||'อื่น ๆ';sums.set(c,(sums.get(c)||0)+Number(x.amount));}return [...sums].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);}
function setBudgetDirty(v){budgetDirty=v;$('budgetDirty').hidden=!v;$('saveBudgetBtn').disabled=!v;}
function readBudgetRows(){return [...$('budgetEditor').querySelectorAll('.budget-edit-row')].map(row=>({row,category:row.querySelector('.budget-category').value.trim(),amount:Number(row.querySelector('.budget-amount').value)}));}
function budgetsFromRows(entries){const b=Object.create(null);for(const e of entries)if(e.category&&e.amount>0&&!Object.hasOwn(b,e.category))b[e.category]=e.amount;return b;}
// Bar colour: green up to 60% used, easing to red at 100% (mixed in OKLCH so the middle stays clean, not muddy).
function barColor(percent){const t=Math.min(1,Math.max(0,(percent-60)/40));return t?`color-mix(in oklch, var(--in-bar), var(--out) ${Math.round(t*100)}%)`:'';}
const progressAttrs=(pct,label)=>`role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(Math.min(100,pct))}" aria-label="${escapeHtml(label)}"`;
function addBudgetRow(category='',amount='') {
  const row=document.createElement('div'); row.className='budget-edit-row';
  row.innerHTML=`<button type="button" class="be-grip" aria-label="จัดลำดับหมวด ใช้ลูกศรขึ้นลงเพื่อเลื่อน" title="ลากเพื่อจัดลำดับ"><i aria-hidden="true"></i></button><span class="be-dot" aria-hidden="true"></span><div class="be-cat"><input class="budget-category" aria-label="หมวดหมู่" maxlength="80" value="${escapeHtml(category)}" placeholder="เลือกหรือพิมพ์หมวด"></div><div class="be-amt"><input class="budget-amount" aria-label="งบ (บาท)" type="number" min="0.01" max="1000000000" step="0.01" value="${escapeHtml(amount)}" placeholder="เช่น 1500"></div><div class="be-status"><div class="track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><div class="fill"></div></div><div class="be-meta"><span class="be-spent"></span><strong class="be-left"></strong></div></div><button type="button" class="text-button be-view" hidden>ดูรายการ<span class="ico ico-arrow" aria-hidden="true"></span></button><button type="button" class="remove-budget-row" aria-label="ลบหมวดงบ"><span class="ico ico-close" aria-hidden="true"></span></button>`;
  makeCategoryCombo(row.querySelector('.budget-category'),()=>'expense');
  row.querySelector('.remove-budget-row').onclick=()=>{row.remove();setBudgetDirty(true);updateBudgetLive();};
  $('budgetEditor').appendChild(row);
  return row;
}
function renderBudgetEditor(month,source=settings.budgets[month]||{}) {
  $('budgetEditor').innerHTML=''; $('budgetFormError').hidden=true;
  const order=budgetOrderList();
  Object.entries(source).sort((a,b)=>order.indexOf(a[0])-order.indexOf(b[0])).forEach(([category,amount])=>addBudgetRow(category,amount));
  if(!Object.keys(source).length)addBudgetRow();
  setBudgetDirty(false);
}
function hasSavedBudget(month){return Object.keys(settings.budgets[month]||{}).length>0;}
function enterBudgetEdit(focusAmountOf=null) {
  budgetEditing=true; updateBudgetLive();
  const rows=[...document.querySelectorAll('.budget-edit-row')];
  const target=focusAmountOf?focusAmountOf.querySelector('.budget-amount'):(rows.find(r=>!r.querySelector('.budget-category').value)||rows[0])?.querySelector('.budget-category');
  target?.focus();
}
function exitBudgetEdit() { budgetEditing=false; renderBudgetEditor(budgetEditorMonth||budgetMonth()); updateBudgetLive(); }
function copyBudgetFromPrevious() {
  const month=budgetEditorMonth||budgetMonth(), source=settings.budgets[Finance.previousMonth(month)];
  if(!source||!Object.keys(source).length)return;
  renderBudgetEditor(month,source); budgetEditing=true; setBudgetDirty(true); updateBudgetLive();
}
function applyBudgetMonth(month) { budgetViewMonth=month; budgetEditorMonth=null; budgetEditing=false; pendingMonth=null; $('budgetGuard').hidden=true; render(); }
function goBudgetMonth(month) {
  if(!Finance.validMonth(month)||month===budgetMonth())return;
  if(budgetDirty){pendingMonth=month;$('budgetGuardText').textContent=`มีการแก้ที่ยังไม่บันทึกใน${monthText(budgetEditorMonth||budgetMonth())} จะไป${monthText(month)}เลยไหม`;$('budgetGuard').hidden=false;$('guardStay').focus();return;}
  applyBudgetMonth(month);
}
function syncBudgetPage() {
  const month=budgetMonth();
  if(budgetEditorMonth!==month){budgetEditorMonth=month;budgetEditing=false;$('budgetGuard').hidden=true;renderBudgetEditor(month);}
  updateBudgetLive();
}
// Everything beside the inputs (status, summary, outside-budget list, pie) is computed from the rows, so it follows typing before anything is saved.
function updateBudgetLive() {
  const month=budgetEditorMonth||budgetMonth(), rows=Finance.monthRows(items,month);
  const entries=readBudgetRows(), budgets=budgetsFromRows(entries);
  const statuses=Finance.budgetStatuses(rows,budgets), byCat=new Map(statuses.map(x=>[x.category,x]));
  // Categories with spending keep the colour they have in the expense pie; budget-only categories take the next unused inks.
  const header=$('monthFilter').value, ranking=expenseRanking(header==='all'||header===month?filtered():rows), colorOf=new Map(); let extra=0;
  for(const category of Object.keys(budgets)){const i=ranking.indexOf(category);colorOf.set(category,categoryInk(i>=0?i:ranking.length+extra++));}
  for(const e of entries){
    const st=byCat.get(e.category)&&budgets[e.category]===e.amount?byCat.get(e.category):null, r=e.row;
    r.className='budget-edit-row'+(st&&st.remaining<0?' over':'');
    r.querySelector('.be-dot').style.background=st?colorOf.get(e.category):'transparent';
    const track=r.querySelector('.track');
    track.setAttribute('aria-valuenow',st?Math.round(Math.min(100,st.percent)):0);track.setAttribute('aria-label',e.category||'งบ');
    const fill=r.querySelector('.fill');fill.style.width=st?Math.min(100,st.percent)+'%':'0';fill.style.background=st?barColor(st.percent):'';
    r.querySelector('.be-spent').innerHTML=st?`${mono(st.spent)} / ${mono(st.limit)} · ${budgetPercent(st.percent)}%`:'';
    r.querySelector('.be-left').textContent=st?(st.remaining<0?`เกิน ${money(-st.remaining)}`:`เหลือ ${money(st.remaining)}`):'';
    r.querySelector('.be-view').hidden=!e.category;
  }
  const totalLimit=statuses.reduce((sum,x)=>sum+Math.round(x.limit*100),0)/100;
  const totalSpent=statuses.reduce((sum,x)=>sum+Math.round(x.spent*100),0)/100;
  const remaining=Math.round((totalLimit-totalSpent)*100)/100, pct=totalLimit?totalSpent/totalLimit*100:0;
  // Header: the one answer the owner opens this page for.
  $('budgetMonthLabel').textContent=monthText(month);$('budgetToday').hidden=month===currentMonth();
  $('budgetSummaryBody').hidden=!statuses.length;
  $('budgetHeadline').className='budget-headline'+(remaining<0?' over':'');
  $('budgetHeadline').innerHTML=remaining<0?`เกินงบรวม <strong class="num">${money(-remaining)}</strong> จากงบ <span class="num">${money(totalLimit)}</span>`:`เหลือทั้งเดือน <strong class="num">${money(remaining)}</strong> จากงบ <span class="num">${money(totalLimit)}</span>`;
  const total=$('budgetTotalTrack');total.className='track total';total.setAttribute('aria-valuenow',Math.round(Math.min(100,pct)));total.setAttribute('aria-label','ใช้ไปแล้วของงบรวม');
  $('budgetTotalFill').style.width=Math.min(100,pct)+'%';$('budgetTotalFill').style.background=barColor(pct);
  $('budgetOverview').innerHTML=`ใช้ในหมวดที่ตั้งงบ ${money(totalSpent)} จากงบรวม ${money(totalLimit)} (${budgetPercent(pct)}%)`;
  // Spending that no budget covers: shown as an action, not a footnote.
  const spentBy=new Map();
  for(const x of rows){if(x.type!=='expense'||!Number(x.amount))continue;const c=x.category||'อื่น ๆ';spentBy.set(c,(spentBy.get(c)||0)+Math.round(Number(x.amount)*100));}
  const outside=[...spentBy].filter(([c])=>!Object.hasOwn(budgets,c)).sort((a,b)=>b[1]-a[1]);
  const outsideTotal=outside.reduce((s,x)=>s+x[1],0)/100;
  $('budgetOutsideWrap').hidden=!outside.length;
  $('budgetOutsideBtn').innerHTML=`${mono(outsideTotal)} อยู่นอกงบ (${outside.length} หมวด) <span class="ico ico-arrow ${budgetOutsideOpen?'down':''}" aria-hidden="true"></span>`;
  $('budgetOutsideBtn').setAttribute('aria-expanded',String(budgetOutsideOpen));
  $('budgetOutside').hidden=!budgetOutsideOpen||!outside.length;
  $('budgetOutside').innerHTML=outside.slice(0,8).map(([c,v])=>`<div class="outside-row"><span class="outside-name">${escapeHtml(c)}</span><span class="num">${mono(v/100)}</span><button type="button" class="text-button be-add-outside" data-category="${escapeHtml(c)}"><span class="ico ico-plus" aria-hidden="true"></span>ตั้งงบ</button></div>`).join('')+(outside.length>8?`<p class="feature-footnote">และอีก ${outside.length-8} หมวด</p>`:'');
  $('budgetFootnote').innerHTML=`ไม่นับเงินโอนบัญชีตัวเอง${rows.some(x=>x.type==='expense'&&x.needsReview)?' · รวมรายการรอตรวจสอบ':''}`;
  // Read-only ledger (the default view) and the mode switch.
  const saved=hasSavedBudget(month), previous=settings.budgets[Finance.previousMonth(month)]||{};
  $('budgetLedger').innerHTML=statuses.length?Object.keys(budgets).map(c=>byCat.get(c)).filter(Boolean).map(st=>`<div class="ledger-line ${st.remaining<0?'over':''}"><span class="be-dot" style="background:${colorOf.get(st.category)}" aria-hidden="true"></span><strong class="ll-name">${escapeHtml(st.category)}</strong><div class="ll-status"><div class="track" ${progressAttrs(st.percent,st.category)}><div class="fill" style="width:${Math.min(100,st.percent)}%;background:${barColor(st.percent)}"></div></div><div class="be-meta"><span class="be-spent">${mono(st.spent)} / ${mono(st.limit)} · ${budgetPercent(st.percent)}%</span><strong class="be-left">${st.remaining<0?`เกิน ${money(-st.remaining)}`:`เหลือ ${money(st.remaining)}`}</strong></div></div><button type="button" class="text-button ledger-view" data-category="${escapeHtml(st.category)}">ดูรายการ<span class="ico ico-arrow" aria-hidden="true"></span></button></div>`).join(''):'';
  $('budgetCard').classList.toggle('editing',budgetEditing);
  $('budgetLedger').hidden=budgetEditing||!statuses.length;
  $('budgetEditPanel').hidden=!budgetEditing;
  $('editBudgetBtn').hidden=budgetEditing||!saved;
  $('budgetEditActions').hidden=!budgetEditing;
  $('budgetIntro').hidden=saved;
  $('startBudgetBtn').hidden=budgetEditing;
  $('copyBudgetBtn').hidden=saved||!Object.keys(previous).length;
  $('copyBudgetBtn').textContent=`คัดลอกจาก${monthText(Finance.previousMonth(month))}`;
  $('budgetSubtitle').textContent=budgetEditing?(matchMedia('(max-width:650px)').matches?'แก้งบแล้วกดบันทึกงบ':'ลากที่จับหรือใช้ลูกศรขึ้นลงเพื่อจัดลำดับ · Ctrl+S เพื่อบันทึก'):(saved?`${Object.keys(settings.budgets[month]).length} หมวดที่ตั้งงบ`:'ยังไม่ได้ตั้งงบเดือนนี้');
  // Pie: shares of the budget, in the row order.
  if(!statuses.length){
    pieSlices.budget=[];$('budgetPie').innerHTML=empty('ตั้งงบเพื่อดูสัดส่วน');
  }else{
    const slices=Object.keys(budgets).map(c=>[c,byCat.get(c).limit]);
    pieSlices.budget=sliceOrder(slices,true).map(i=>({category:slices[i][0],share:slices[i][1]/totalLimit}));
    $('budgetPie').innerHTML=donutMarkup(slices,slices.map(([c])=>colorOf.get(c)),{type:'budget',legendType:'expense',month,ariaLabel:'งบ',holeLabel:'งบรวม',bySize:true});
  }
}
function matchingRule() {
  return settings.categoryRules.find(rule=>rule.key===Finance.normalizePayee($('fieldPayee').value)&&rule.type===$('fieldType').value);
}
function updateMemoryHint(allowSuggestion=false) {
  const rule=matchingRule(), transfer=$('fieldType').value==='transfer';
  $('learnCategoryControl').hidden=!currentId||transfer;
  $('learnCategory').disabled=!Finance.normalizePayee($('fieldPayee').value)||transfer;
  if(allowSuggestion&&!currentId&&!categoryWasEdited){
    $('fieldCategory').value=rule?.category||''; suggestedRuleId=rule?.id||null;
  }
  const original=items.find(x=>x.id===currentId);
  const learned=original?.categorySource==='learned'&&original.category===$('fieldCategory').value;
  const show=rule&&!transfer;
  $('categoryHint').hidden=!show&&!learned;
  $('categoryHint').textContent=show?`${learned?'หมวดนี้มาจากที่แอปจำ':'แอปจำไว้สำหรับรายการใหม่'}: ${rule.category}`:learned?'หมวดนี้มาจากที่คุณเคยแก้ไว้':'';
}
function renderRules() {
  $('rulesList').innerHTML=settings.categoryRules.length?settings.categoryRules.map(rule=>`<div class="rule-row"><div><strong>${escapeHtml(rule.payee)}</strong><small>${rule.type==='income'?'รายรับ':'รายจ่าย'} <span class="ico ico-arrow" aria-hidden="true"></span> ${escapeHtml(rule.category)}</small></div><button type="button" class="secondary forget-rule" data-rule-id="${escapeHtml(rule.id)}">ลืมหมวดนี้</button></div>`).join(''):'<div class="feature-empty compact"><strong>ยังไม่มีหมวดที่จำไว้</strong><p>แก้หมวดในรายการที่มีชื่อผู้รับ และเปิดตัวเลือกจำหมวดไว้</p></div>';
}
function renderPies(rows){renderPie('expensePie',rows,'expense');renderPie('incomePie',rows,'income');}
function renderPie(target,rows,type){
  const sums=new Map();
  for(const x of rows){if(x.type!==type||!Number(x.amount))continue;const category=x.category||'อื่น ๆ';sums.set(category,(sums.get(category)||0)+Number(x.amount));}
  const entries=[...sums].sort((a,b)=>b[1]-a[1]);
  if(!entries.length){pieSlices[type]=[];$(target).innerHTML=empty(type==='income'?'ยังไม่มีรายรับในช่วงนี้':'ยังไม่มีรายจ่ายในช่วงนี้');return;}
  pieSlices[type]=entries.map(([category,value])=>({category,share:value/entries.reduce((s,x)=>s+x[1],0)}));
  $(target).innerHTML=donutMarkup(entries,entries.map((_,i)=>categoryInk(i)),{type,legendType:type,ariaLabel:type==='income'?'รายรับ':'รายจ่าย',holeLabel:'รวม'});
}
function sliceOrder(entries,bySize){const order=entries.map((_,i)=>i);return bySize?order.sort((a,b)=>entries[b][1]-entries[a][1]||a-b):order;}
function donutMarkup(entries,colors,o){
  const total=entries.reduce((s,x)=>s+x[1],0), gap=entries.length>1?0.5:0;let start=0;
  // Slices run largest first from 12 o'clock when o.bySize is set; the legend always keeps the order of `entries`.
  const order=sliceOrder(entries,o.bySize);
  const segments=order.flatMap(i=>{const value=entries[i][1];const end=start+value/total*100;const g=Math.min(gap,(end-start)/3);const part=[`${colors[i]} ${start.toFixed(3)}% ${(end-g).toFixed(3)}%`];if(g)part.push(`var(--sheet) ${(end-g).toFixed(3)}% ${end.toFixed(3)}%`);start=end;return part;});
  const legend=entries.map(([name,value],i)=>`<button type="button" class="pie-legend-row category-link" data-category="${escapeHtml(name)}" data-type="${o.legendType}"${o.month?` data-month="${o.month}"`:''} aria-label="ดูรายการหมวด ${escapeHtml(name)}"><span class="pie-dot" style="background:${colors[i]}"></span><span class="pie-name">${escapeHtml(name)}</span><strong>${(value/total*100).toFixed(1)}%</strong><small>${money(value)}</small></button>`).join('');
  return `<div class="pie-content"><div class="donut" data-type="${o.type}" title="คลิกส่วนของวงกลมเพื่อดูรายการ" role="img" aria-label="${o.ariaLabel}ตามหมวดหมู่" style="background:conic-gradient(${segments.join(',')})"><div class="donut-hole"><small>${o.holeLabel}</small><strong>${money(total)}</strong></div></div><div class="pie-legend">${legend}</div></div>`;
}
function renderTrend(rows,target='trendChart',selected=null){ const dates=[...new Set(rows.map(x=>x.date).filter(Boolean))].sort().slice(-14); if(!dates.length){$(target).innerHTML=empty('กราฟจะแสดงเมื่อมีรายการ');return;} const sums=dates.map(d=>({d,income:rows.filter(x=>x.date===d&&x.type==='income').reduce((s,x)=>s+Number(x.amount||0),0),expense:rows.filter(x=>x.date===d&&x.type==='expense').reduce((s,x)=>s+Number(x.amount||0),0)})); const max=Math.max(1,...sums.flatMap(x=>[x.income,x.expense])); $(target).innerHTML=`<div class="chart-ref" aria-hidden="true">${mono(max)}</div>`+sums.map(x=>`<div class="chart-col${x.d===selected?' selected':''}" data-date="${x.d}" role="button" tabindex="0" aria-pressed="${x.d===selected}" aria-label="ดูรายการวันที่ ${dateText(x.d)}" title="${dateText(x.d)} · รายรับ ${money(x.income)} · รายจ่าย ${money(x.expense)}"><div class="bars"><div class="bar" style="height:${Math.max(2,x.income/max*90)}%"></div><div class="bar out" style="height:${Math.max(2,x.expense/max*90)}%"></div></div><div class="chart-label">${Number(x.d.slice(-2))}</div></div>`).join(''); }
const PAGES={dashboard:['dashboardPage','ภาพรวมการเงิน','ดูเงินเข้าออกได้ง่าย ๆ จากรูปสลิปของคุณ'],flow:['flowPage','เงินเข้าออก','คลิกแท่งกราฟเพื่อดูรายการของแต่ละวัน'],budget:['budgetPage','งบรายเดือน','ตั้งงบแต่ละหมวด แล้วดูยอดที่ใช้และเงินที่เหลือ'],transactions:['transactionsPage','รายการทั้งหมด','ค้นหา ตรวจสอบ และแก้ไขรายการได้ที่นี่']};
function showPage(next){page=next;document.body.dataset.view=next;for(const [k,v] of Object.entries(PAGES))$(v[0]).hidden=k!==next;$('pageTitle').textContent=PAGES[next][1];$('pageSubtitle').textContent=PAGES[next][2];document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===next));}
function openItem(id) {
  const x=items.find(z=>z.id===id); currentId=id||null; categoryWasEdited=false; suggestedRuleId=null;
  $('dialogTitle').textContent=x?'รายละเอียดรายการ':'เพิ่มรายการเอง';
  $('fieldDate').value=formatDmy(x?.date||Finance.bangkokToday()); $('fieldAmount').value=x?.amount||'';
  $('fieldType').value=x?.type||'expense'; $('fieldCategory').value=x?.category||'';
  $('fieldPayee').value=x?.payee||''; $('fieldNote').value=x?.note||'';
  $('learnCategory').checked=true; $('reviewNotice').hidden=!x?.needsReview; $('deleteBtn').hidden=!x;
  $('imagePane').innerHTML=x?.imageName?`<img src="/images/${x.imageName}" alt="สลิปต้นฉบับ">`:'ไม่มีรูปสลิป';
  updateMemoryHint(); $('itemDialog').showModal();
}
async function importFiles(files){const images=[...files].filter(f=>/^image\/(png|jpeg|webp)$/.test(f.type));if(!images.length){toast('เลือกไฟล์ PNG, JPG หรือ WebP');return;}let added=0,duplicates=0,failed=0;for(let i=0;i<images.length;i++){const f=images[i];toast(`กำลังอ่านสลิป ${i+1}/${images.length}: ${f.name}`);try{const result=await api('/api/import',{method:'POST',headers:{'Content-Type':f.type,'X-File-Name':encodeURIComponent(f.name)},body:f});if(result.duplicate)duplicates++;else added++;}catch(e){failed++;console.error(e);}}await load();toast(`เพิ่ม ${added} รายการ · ซ้ำ ${duplicates} · ไม่สำเร็จ ${failed}`);if(added)showAllTransactions();}

document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>b.dataset.page==='transactions'?showAllTransactions():b.dataset.page==='flow'?openFlow():b.dataset.page==='budget'?(showPage('budget'),syncBudgetPage()):showPage('dashboard'));
$('showAllBtn').onclick=showAllTransactions;
$('clearDrilldownBtn').onclick=showAllTransactions;
$('backDashboardBtn').onclick=()=>showPage('dashboard');
$('uploadBtn').onclick=()=>$('fileInput').click();
$('fileInput').onchange=e=>{importFiles(e.target.files);e.target.value='';};
$('monthFilter').onchange=()=>{drilldown=null;budgetViewMonth=budgetDirty?budgetEditorMonth:null;render();};
$('typeFilter').onchange=()=>{drilldown=null;render();};
$('addManualBtn').onclick=()=>openItem(null);
$('closeDialog').onclick=$('cancelBtn').onclick=()=>$('itemDialog').close();
$('addBudgetRowBtn').onclick=()=>{const row=addBudgetRow();setBudgetDirty(true);updateBudgetLive();row.querySelector('.budget-category').focus();};
$('editBudgetBtn').onclick=()=>enterBudgetEdit();
$('startBudgetBtn').onclick=()=>enterBudgetEdit();
$('copyBudgetBtn').onclick=copyBudgetFromPrevious;
$('cancelBudgetBtn').onclick=exitBudgetEdit;
$('saveBudgetBtn').onclick=()=>saveBudgetData();
$('budgetPrev').onclick=()=>goBudgetMonth(shiftMonth(budgetMonth(),-1));
$('budgetNext').onclick=()=>goBudgetMonth(shiftMonth(budgetMonth(),1));
$('budgetToday').onclick=()=>goBudgetMonth(currentMonth());
$('guardStay').onclick=()=>{$('budgetGuard').hidden=true;pendingMonth=null;};
$('guardDiscard').onclick=()=>{const m=pendingMonth;setBudgetDirty(false);if(m)applyBudgetMonth(m);};
$('guardSave').onclick=async()=>{const m=pendingMonth;if(m&&await saveBudgetData())applyBudgetMonth(m);};
$('budgetOutsideBtn').onclick=()=>{budgetOutsideOpen=!budgetOutsideOpen;updateBudgetLive();};
// Typing: everything recalculates; filling the last row opens the next one.
$('budgetEditor').addEventListener('input',()=>{
  setBudgetDirty(true);
  const last=readBudgetRows().pop();
  if(last&&last.category&&last.amount>0)addBudgetRow();
  updateBudgetLive();
});
// Enter walks the form: category -> amount -> next row's category (a new row after the last one).
$('budgetEditor').addEventListener('keydown',e=>{
  if(e.key!=='Enter')return;
  const row=e.target.closest('.budget-edit-row');if(!row)return;
  if(e.target.matches('.budget-category')){e.preventDefault();row.querySelector('.combo-menu').hidden=true;row.querySelector('.budget-amount').focus();}
  else if(e.target.matches('.budget-amount')){e.preventDefault();(row.nextElementSibling||addBudgetRow()).querySelector('.budget-category').focus();}
});
document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='s'||page!=='budget'||!budgetEditing)return;
  e.preventDefault();if(budgetDirty)saveBudgetData();
});
// Reordering: drag a row by its grip (mouse), or focus the grip and press ArrowUp / ArrowDown. The row's own slot stays as the gap while it floats under the pointer.
function budgetOrderChanged(){setBudgetDirty(true);updateBudgetLive();}
$('budgetEditor').addEventListener('pointerdown',e=>{
  const grip=e.target.closest('.be-grip');
  if(!grip||e.button!==0||e.pointerType==='touch')return;
  e.preventDefault();
  document.activeElement?.blur?.();document.querySelectorAll('#budgetEditor .combo-menu').forEach(m=>{m.hidden=true;});
  const editor=$('budgetEditor'),row=grip.closest('.budget-edit-row'),before=[...editor.children].indexOf(row);
  const grab=e.clientY-row.getBoundingClientRect().top;
  row.classList.add('dragging');
  const move=ev=>{
    row.style.transform='';
    const others=[...editor.children].filter(r=>r!==row),next=others.find(r=>{const b=r.getBoundingClientRect();return ev.clientY<b.top+b.height/2;});
    if(next!==row.nextElementSibling)editor.insertBefore(row,next||null);
    row.style.transform=`translateY(${ev.clientY-grab-row.getBoundingClientRect().top}px)`;
    if(ev.clientY<80)window.scrollBy(0,-18);else if(ev.clientY>innerHeight-80)window.scrollBy(0,18);
  };
  const end=()=>{
    document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',end);
    row.classList.remove('dragging');row.style.transform='';grip.focus();
    if([...editor.children].indexOf(row)!==before)budgetOrderChanged();
  };
  document.addEventListener('pointermove',move);document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
});
$('budgetEditor').addEventListener('keydown',e=>{
  const grip=e.target.closest('.be-grip');
  if(!grip||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;
  e.preventDefault();
  const row=grip.closest('.budget-edit-row'),editor=$('budgetEditor');
  if(e.key==='ArrowUp'&&row.previousElementSibling)editor.insertBefore(row,row.previousElementSibling);
  else if(e.key==='ArrowDown'&&row.nextElementSibling)editor.insertBefore(row.nextElementSibling,row);
  else return;
  grip.focus();budgetOrderChanged();
});
$('manageRulesBtn').onclick=()=>{renderRules();$('rulesDialog').showModal();};
$('closeRulesDialog').onclick=()=>$('rulesDialog').close();
$('fieldPayee').oninput=() => updateMemoryHint(true);
$('fieldType').onchange=() => updateMemoryHint(true);
makeCategoryCombo($('fieldCategory'),()=>$('fieldType').value);
$('fieldCategory').oninput=()=>{categoryWasEdited=true;suggestedRuleId=null;updateMemoryHint();};
document.body.addEventListener('click',e=>{
  if(e.target.closest('#chooseComparisonMonthBtn')){
    const months=items.filter(x=>x.type==='income'||x.type==='expense').map(x=>x.date?.slice(0,7)).filter(Finance.validMonth).sort().reverse();
    $('monthFilter').value=months[0]||currentMonth();drilldown=null;render();return;
  }
  const view=e.target.closest('.be-view');
  if(view){const category=view.closest('.budget-edit-row').querySelector('.budget-category').value.trim();if(category)openDrilldown({category,type:'expense',month:budgetEditorMonth});return;}
  const ledgerView=e.target.closest('.ledger-view');
  if(ledgerView){openDrilldown({category:ledgerView.dataset.category,type:'expense',month:budgetEditorMonth});return;}
  const outside=e.target.closest('.be-add-outside');
  if(outside){
    if(!budgetEditing){budgetEditing=true;updateBudgetLive();}
    const rows=[...document.querySelectorAll('.budget-edit-row')],blank=rows.find(r=>!r.querySelector('.budget-category').value.trim()&&!r.querySelector('.budget-amount').value)||addBudgetRow();
    blank.querySelector('.budget-category').value=outside.dataset.category;setBudgetDirty(true);updateBudgetLive();enterBudgetEdit(blank);return;
  }
  const comparison=e.target.closest('.comparison-link');
  if(comparison){openDrilldown({category:comparison.dataset.category,type:'expense',month:comparison.dataset.month,dayLimit:Number(comparison.dataset.dayLimit)||null});return;}
  const forget=e.target.closest('.forget-rule');
  if(forget){forgetRule(forget);return;}
  const row=e.target.closest('.row');if(row){openItem(row.dataset.id);return;}
  const category=e.target.closest('.category-link');if(category){openDrilldown({category:category.dataset.category,type:category.dataset.type,...(category.dataset.month?{month:category.dataset.month}:{})});return;}
  const day=e.target.closest('.chart-col[data-date]');if(day){if(day.closest('#flowChart')){flowDate=day.dataset.date;render();}else openFlow(day.dataset.date);return;}
  const donut=e.target.closest('.donut[data-type]');
  if(donut){
    const rect=donut.getBoundingClientRect(),dx=e.clientX-(rect.left+rect.width/2),dy=e.clientY-(rect.top+rect.height/2);
    const radius=Math.hypot(dx,dy);
    if(radius<rect.width*.32||radius>rect.width/2)return;
    const share=((Math.atan2(dy,dx)*180/Math.PI+90+360)%360)/360;
    let cumulative=0;
    for(const slice of pieSlices[donut.dataset.type]){cumulative+=slice.share;if(share<=cumulative+1e-6){const budgetPie=donut.dataset.type==='budget';openDrilldown({category:slice.category,type:budgetPie?'expense':donut.dataset.type,...(budgetPie?{month:budgetEditorMonth}:{})});break;}}
  }
});
document.body.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;if(e.target.matches('.chart-col[data-date]')){e.preventDefault();e.target.click();}else if(e.target.matches('.row[data-id]')){e.preventDefault();openItem(e.target.dataset.id);}});
$('itemForm').onsubmit=async e=>{
  e.preventDefault();
  const isoDate=parseDmy($('fieldDate').value);
  if(!isoDate){toast('วันที่ไม่ถูกต้อง กรอกเป็น วว/ดด/ปป เช่น 11/02/26');$('fieldDate').focus();return;}
  const body={date:isoDate,amount:$('fieldAmount').value,type:$('fieldType').value,
    category:$('fieldCategory').value.trim(),payee:$('fieldPayee').value.trim(),note:$('fieldNote').value,
    learnCategory:Boolean(currentId&&$('learnCategory').checked&&!$('learnCategory').disabled)};
  if(!currentId&&suggestedRuleId&&!categoryWasEdited)delete body.category;
  if(body.category)unhideCategory(body.category);
  const submit=$('itemForm').querySelector('[type="submit"]');submit.disabled=true;
  try{
    const previousRules=JSON.stringify(settings.categoryRules);
    await api(currentId?`/api/items/${currentId}`:'/api/items',{method:currentId?'PATCH':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    $('itemDialog').close();await load();
    toast(previousRules!==JSON.stringify(settings.categoryRules)?'บันทึกแล้ว · แอปจำหมวดนี้สำหรับรายการใหม่':'บันทึกรายการแล้ว');
  }catch(err){toast(err.message);}finally{submit.disabled=false;}
};
async function saveBudgetData(){
  $('budgetFormError').hidden=true;
  try{
    const budgets=Object.create(null);
    for(const {category,amount} of readBudgetRows()){
      if(!category&&!amount)continue;
      if(!category||!Number.isFinite(amount)||amount<=0)throw new Error('ระบุหมวดและงบที่มากกว่า 0 ให้ครบ หรือลบแถวที่ไม่ใช้');
      if(Object.hasOwn(budgets,category))throw new Error(`ตั้งงบหมวด ${category} ซ้ำ กรุณารวมเป็นแถวเดียว`);
      budgets[category]=amount;
    }
    const month=budgetEditorMonth;$('saveBudgetBtn').disabled=true;
    const order=Finance.mergeOrder(budgetOrderList(),Object.keys(budgets));
    settings=await api(`/api/budgets/${month}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({budgets,order})});
    updateMonthOptions();updateCategoryOptions();drilldown=null;budgetEditorMonth=null;budgetEditing=false;render();
    toast('บันทึกงบรายเดือนแล้ว');
    return true;
  }catch(err){$('budgetFormError').textContent=err.message;$('budgetFormError').hidden=false;return false;}
  finally{$('saveBudgetBtn').disabled=!budgetDirty;}
}
async function forgetRule(button) {
  button.disabled=true;
  try{await api(`/api/category-rules/${button.dataset.ruleId}`,{method:'DELETE'});await load();renderRules();toast('ลืมหมวดแล้ว รายการเก่ายังคงเดิม');}
  catch(err){toast(err.message);button.disabled=false;}
}
$('deleteBtn').onclick=async()=>{if(!currentId||!confirm('ลบรายการนี้และรูปที่นำเข้า?'))return;try{await api(`/api/items/${currentId}`,{method:'DELETE'});$('itemDialog').close();await load();toast('ลบรายการแล้ว');}catch(e){toast(e.message);}};
$('exportBtn').onclick=()=>{const headers=['วันที่','ประเภท','หมวดหมู่','จำนวนเงิน','ผู้รับ/ร้านค้า','บันทึก','ไฟล์ต้นฉบับ'];const vals=transactionRows().map(x=>[x.date,x.type,x.category,x.amount,x.payee,x.note,x.originalName]);const csv='\ufeff'+[headers,...vals].map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='transactions.csv';a.click();URL.revokeObjectURL(url);};
let dragDepth=0;window.addEventListener('dragenter',e=>{e.preventDefault();dragDepth++;$('dropOverlay').hidden=false;});window.addEventListener('dragleave',e=>{e.preventDefault();dragDepth--;if(dragDepth<=0){dragDepth=0;$('dropOverlay').hidden=true;}});window.addEventListener('dragover',e=>e.preventDefault());window.addEventListener('drop',e=>{e.preventDefault();dragDepth=0;$('dropOverlay').hidden=true;importFiles(e.dataTransfer.files);});
load().catch(e=>toast(`โหลดข้อมูลไม่สำเร็จ: ${e.message}`));



