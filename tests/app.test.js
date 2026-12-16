// Bộ kiểm thử cho bản vá (chạy: node verify2.js [file.html])
const {JSDOM, VirtualConsole} = require('jsdom');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const FILE = process.argv[2] || path.join(__dirname, '..', 'docs', 'index.html');
const load = f => fs.readFileSync(path.resolve(f), 'utf8').replace(/<link[^>]*>/g, '');
const errors = [];
let pass = 0, fail = 0;
const ok = (cond, msg, extra) => { if (cond) { pass++; console.log('  ✔', msg); } else { fail++; console.log('  ✘ FAIL:', msg, extra !== undefined ? '=> ' + extra : ''); } };
process.on('unhandledRejection', e => errors.push('unhandledRejection: ' + String((e && e.message) || e).slice(0, 120)));
process.on('uncaughtException', e => errors.push('uncaughtException: ' + String((e && e.message) || e).slice(0, 120)));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function boot(opts = {}) {
  const html = load(opts.file || FILE);
  return new Promise(res => {
    const vc = new VirtualConsole();
    vc.on('jsdomError', e => errors.push(String(e.message || e).slice(0, 160)));
    const dom = new JSDOM(html, {
      runScripts: 'dangerously', url: 'https://localhost/', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) {
        w.scrollTo = () => {};
        if (!w.crypto || !w.crypto.subtle) { try { Object.defineProperty(w, 'crypto', { value: require('node:crypto').webcrypto, configurable: true }); } catch (e) {} }
        if (!w.TextEncoder) w.TextEncoder = TextEncoder;
        w.alert = m => errors.push('alert: ' + m);
        if (opts.ls) for (const [k, v] of Object.entries(opts.ls)) w.localStorage.setItem(k, v);
        if (opts.capacitor) w.Capacitor = opts.capacitor;
      }
    });
    dom.window.addEventListener('load', async () => { await sleep(opts.wait || 300); res(dom.window); });
  });
}
const $ = (w, id) => w.document.getElementById(id);
const fresh = async () => { const w = await boot(); w.eval('state=normalizeState({})'); return w; };
const J = (w, expr) => JSON.parse(w.eval(`JSON.stringify(${expr})`));
const months = w => {
  const cur = w.eval('getCurrentMonthKey()');
  return { cur, prev: w.eval(`addMonths('${cur}-15',-1)`).slice(0, 7), next: w.eval(`addMonths('${cur}-15',1)`).slice(0, 7) };
};
const nop = { preventDefault() {} };
const addBank = (w, id, bal) => w.eval(`state.accounts.push({id:'${id}',name:'${id}',type:'Ngân hàng',balance:${bal},limit:0,used:0,updatedAt:''})`);
const baseline = (w, at, total, credit = 0) => w.eval(`state.snapshots=[{id:'s0',at:'${at}',total:${total},creditDebt:${credit},explained:0}]`);
const liquid = w => w.eval('totalAssetsNow()-totalCreditDebtNow()');

// Fake plugin SQLite dựa trên node:sqlite (mô phỏng API @capacitor-community/sqlite)
function fakeSqlite(db, log = {}) {
  log.writes = 0;
  const p = {
    failOpen: false, failQuery: false,
    async createConnection() {},
    async open() { if (p.failOpen) throw new Error('Cannot open database (mô phỏng)'); },
    async execute({ statements }) { log.writes++; db.exec(statements); return {}; },
    async query({ statement, values }) { if (p.failQuery) throw new Error('query lỗi (mô phỏng)'); return { values: db.prepare(statement).all(...(values || [])) }; },
    async run({ statement, values }) { log.writes++; db.prepare(statement).run(...(values || [])); return {}; },
    async executeSet({ set }) { log.writes++; db.exec('BEGIN'); try { for (const s of set) db.prepare(s.statement).run(...s.values); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } return {}; }
  };
  return p;
}
const capWith = plugin => ({ isNativePlatform: () => true, Plugins: { CapacitorSQLite: plugin } });

(async () => {
  console.log('T0 khởi động & addMonths');
  let w = await boot();
  ok(errors.length === 0, 'boot không lỗi JS', errors.join('|'));
  ok(w.eval(`addMonths('2026-01-31',1)`) === '2026-02-28' && w.eval(`addMonths('2028-01-31',1)`) === '2028-02-29' && w.eval(`addMonths('2026-12-15',1)`) === '2027-01-15', 'addMonths đúng');
  ok($(w, 'app-content').innerHTML.length > 500, 'màn hình có nội dung');
  w.close();

  console.log('T1 giải ngân vay hôm nay, kỳ 1 tháng sau');
  w = await fresh(); let { cur, prev, next } = months(w);
  addBank(w, 'b', 10000000); baseline(w, `${prev}-28T10:00:00`, 10000000);
  w.eval(`(function(){const l={id:'L',name:'Vay',lender:'',principal:60000000,interestRate:10,rateUnit:'year',startDate:'${next}-08',termMonths:12,calcMode:'pmt',monthlyPayment:calculateMonthlyPayment(60000000,10,12,'pmt',0),disbursedAccountId:''};state.loans.push(l);state.installments.push(...generateInstallmentsForLoan(l,0));})()`);
  w.openLoanDisburseModal('L'); $(w, 'loan-disburse-account').value = 'b'; w.confirmLoanDisburse(nop, 'L');
  let a = J(w, `monthSummary('${cur}')`);
  ok(a.journal === true, 'dùng chế độ nhật ký');
  ok(a.net === 60000000 && a.otherExpense === 0, 'giải ngân 60tr: net=+60tr, chi tiêu phát sinh = 0', `net=${a.net} other=${a.otherExpense}`);
  w.close();

  console.log('T2 tiết kiệm định kỳ đã gửi vẫn là tài sản');
  w = await fresh(); ({ cur, prev, next } = months(w));
  addBank(w, 'b', 10000000);
  w.eval(`const sv={id:'sv',name:'Quỹ',kind:'recurring',freq:'month',mode:'monthly',monthlyAmount:2000000,targetAmount:24000000,termMonths:12,termValue:12,termUnit:'month',startDate:'${cur}-01'};
          state.savings.push(normalizeState({accounts:[],loans:[],installments:[],savings:[sv]}).savings[0]); state.installments.push(...generateSavingInstallments(state.savings[0]));`);
  const nw0 = w.eval('computeKPIs().netWorth'); const sid = w.eval(`state.installments.find(i=>i.kind==='saving').id`);
  w.toggleInstallmentPaid(sid); $(w, 'pay-account-id').value = 'b'; w.confirmPayInstallment(nop, sid);
  ok(w.eval('computeKPIs().netWorth') === nw0, 'Net Worth không đổi khi chuyển tiền sang tiết kiệm', `${nw0} -> ${w.eval('computeKPIs().netWorth')}`);
  ok(w.eval('computeKPIs().savedTotal') === 2000000, 'đã tiết kiệm = 2tr');
  w.close();

  console.log('T3 trả thẻ Credit');
  w = await fresh();
  w.eval(`state.accounts.push({id:'b',name:'Bank',type:'Ngân hàng',balance:10000000,limit:0,used:0,updatedAt:''},{id:'c',name:'Credit',type:'Credit',balance:0,limit:50000000,used:1000000,updatedAt:''});`);
  const liqA = liquid(w);
  w.openTransferModal(); $(w, 'tf-from').value = 'b'; $(w, 'tf-to').value = 'c'; $(w, 'tf-amount').value = '3000000'; w.saveTransfer(nop);
  ok(w.eval('state.accounts[0].balance') === 10000000 && w.eval('state.accounts[1].used') === 1000000, 'trả vượt dư nợ bị chặn, số dư không đổi');
  $(w, 'tf-amount').value = '1000000'; w.saveTransfer(nop);
  ok(w.eval('state.accounts[0].balance') === 9000000 && w.eval('state.accounts[1].used') === 0, 'trả đúng dư nợ chạy bình thường');
  ok(liquid(w) === liqA, 'tiền ròng không đổi sau khi trả thẻ');
  w.close();

  console.log('T4 Net Worth theo dư nợ gốc');
  w = await fresh();
  addBank(w, 'b', 0);
  w.eval(`const l={id:'L',name:'Vay',lender:'',principal:12000000,interestRate:12,rateUnit:'year',startDate:'2027-01-05',termMonths:12,calcMode:'pmt',monthlyPayment:calculateMonthlyPayment(12000000,12,12,'pmt',0),disbursedAccountId:''};
    state.loans.push(l); state.installments.push(...generateInstallmentsForLoan(l,0));`);
  w.openLoanDisburseModal('L'); $(w, 'loan-disburse-account').value = 'b'; w.confirmLoanDisburse(nop, 'L');
  ok(Math.abs(w.eval('computeKPIs().netWorth')) < 1, 'vừa vay 12tr nhận vào ví: Net Worth ≈ 0', w.eval('computeKPIs().netWorth'));
  const nwL = w.eval('computeKPIs().netWorth'); const first = w.eval(`state.installments.find(i=>i.kind==='loan'&&i.periodNumber===1).id`);
  w.toggleInstallmentPaid(first); $(w, 'pay-account-id').value = 'b'; w.confirmPayInstallment(nop, first);
  ok(Math.abs((nwL - w.eval('computeKPIs().netWorth')) - 120000) < 1, 'trả kỳ 1: Net Worth chỉ giảm đúng phần lãi (120.000)', nwL - w.eval('computeKPIs().netWorth'));
  ok(Math.abs(w.eval('computeKPIs().loanPrincipalRemaining') - (12000000 - (w.eval('state.installments[0].amount') - 120000))) < 1, 'dư nợ gốc còn lại = gốc - phần gốc kỳ 1');
  // flat + manual + lãi theo tháng
  w.eval(`state.loans=[];state.installments=[];`);
  w.eval(`[{id:'F',calcMode:'flat',interestRate:10,rateUnit:'year'},{id:'M',calcMode:'manual',interestRate:0,rateUnit:'year'},{id:'R',calcMode:'pmt',interestRate:1,rateUnit:'month'}].forEach(x=>{const l={...x,name:x.id,lender:'',principal:6000000,startDate:'2027-01-05',termMonths:6,monthlyPayment:1100000,disbursedAccountId:''};state.loans.push(l);state.installments.push(...generateInstallmentsForLoan(l,0));})`);
  ok(Math.abs(w.eval('computeKPIs().loanPrincipalRemaining') - 18000000) < 1, 'chưa trả kỳ nào: dư nợ gốc = tổng gốc 3 khoản (flat/manual/pmt tháng)', w.eval('computeKPIs().loanPrincipalRemaining'));
  w.close();

  console.log('T5 xóa tài khoản / thêm tài khoản');
  w = await fresh(); ({ cur, prev, next } = months(w));
  w.eval(`state.accounts.push({id:'a',name:'A',type:'Ngân hàng',balance:10000000,limit:0,used:0,updatedAt:''},{id:'b',name:'B',type:'Tiền mặt',balance:5000000,limit:0,used:0,updatedAt:''});`);
  baseline(w, `${prev}-28T10:00:00`, 15000000);
  w.deleteAccount('b'); a = J(w, `monthSummary('${cur}')`);
  ok(a.net === -5000000 && a.otherExpense === 0, 'xóa TK 5tr: chi tiêu phát sinh = 0', `net=${a.net} other=${a.otherExpense}`);
  w.openAccountModal(); $(w, 'acc-name').value = 'C'; $(w, 'acc-type').value = 'Ngân hàng'; $(w, 'acc-balance').value = '2000000';
  w.saveAccount(nop, null); a = J(w, `monthSummary('${cur}')`);
  ok(a.otherExpense === 0, 'thêm TK 2tr: không sinh "thu nhập ngoài ghi chép"', a.otherExpense);
  w.close();

  console.log('T6 trả khoản đến hạn tháng trước vào tháng này');
  w = await fresh(); ({ cur, prev, next } = months(w));
  addBank(w, 'b', 10000000); baseline(w, `${prev}-28T10:00:00`, 10000000);
  w.eval(`state.installments.push({id:'i1',kind:'sub',sourceId:'x',name:'Gym',category:'',periodNumber:1,totalPeriods:null,dueDate:'${prev}-25',amount:1000000,paid:false,accountId:''});`);
  w.toggleInstallmentPaid('i1'); $(w, 'pay-account-id').value = 'b'; w.confirmPayInstallment(nop, 'i1');
  a = J(w, `monthSummary('${cur}')`);
  ok(a.net === -1000000 && a.otherExpense === 0, 'trả muộn 1tr: không còn 1tr "chi phát sinh" ảo', `net=${a.net} other=${a.otherExpense}`);
  // đánh dấu đã trả nhưng KHÔNG trừ ví
  w.eval(`state.installments.push({id:'i2',kind:'sub',sourceId:'x',name:'Net',category:'',periodNumber:2,totalPeriods:null,dueDate:'${cur}-02',amount:500000,paid:false,accountId:''});`);
  w.toggleInstallmentPaid('i2'); $(w, 'pay-account-id').value = ''; w.confirmPayInstallment(nop, 'i2');
  a = J(w, `monthSummary('${cur}')`);
  ok(a.otherExpense === 0, 'đánh dấu đã trả không trừ ví: không ảnh hưởng chi phát sinh', a.otherExpense);
  // sửa số dư tay = chi ngoài ghi chép
  w.openAccountModal && 0;
  w.eval(`state.accounts[0].balance -= 300000; recordAssetSnapshot();`);
  a = J(w, `monthSummary('${cur}')`);
  ok(a.otherExpense === 300000, 'trừ tay 300k số dư => chi phát sinh 300k', a.otherExpense);
  w.close();

  console.log('T7 import file hỏng không được phá dữ liệu');
  errors.length = 0;
  w = await boot();
  const before = w.localStorage.getItem('vn_finance_tracker_v1') || w.eval('JSON.stringify(state)');
  const accBefore = w.eval('state.accounts.length');
  const bad = { accounts: [], loans: [], installments: [{ id: 'x', kind: 'loan', sourceId: 'L', name: 'n', amount: 1 }], incomes: [] };
  w.handleImportJSON({ target: { files: [new w.File([JSON.stringify(bad)], 'b.json')], value: '' } }); await sleep(300);
  ok($(w, 'modal-body').innerHTML.includes('Không thể nhập') || $(w, 'modal-body').textContent.includes('chưa có gì bị thay đổi'), 'hiện lý do từ chối');
  ok(w.eval('state.accounts.length') === accBefore, 'state không đổi');
  const after = w.localStorage.getItem('vn_finance_tracker_v1');
  ok(!after || !after.includes('"x"'), 'dữ liệu hỏng KHÔNG được lưu');
  const ls = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); ls[k] = w.localStorage.getItem(k); } w.close();
  errors.length = 0; const w2 = await boot({ ls });
  ok($(w2, 'app-content').innerHTML.length > 500 && errors.length === 0, 'mở lại app vẫn bình thường', errors.slice(0, 2).join('|'));
  w2.close();
  for (const [name, doc] of [
    ['không phải JSON', 'not json {{{'],
    ['mảng thay vì object', '[]'],
    ['dueDate sai định dạng', JSON.stringify({ accounts: [], loans: [], installments: [{ id: 'x', dueDate: '2026-13-45', amount: 1 }] })],
    ['amount là chữ', JSON.stringify({ accounts: [], loans: [], installments: [{ id: 'x', dueDate: '2026-01-01', amount: 'abc' }] })],
    ['id trùng', JSON.stringify({ accounts: [{ id: 'a' }, { id: 'a' }], loans: [], installments: [] })],
    ['phần tử không phải object', JSON.stringify({ accounts: [1], loans: [], installments: [] })],
    ['thiếu loans', JSON.stringify({ accounts: [], installments: [] })]
  ]) {
    const wx = await boot(); const n0 = wx.eval('JSON.stringify(state)');
    wx.handleImportJSON({ target: { files: [new wx.File([doc], 'x.json')], value: '' } }); await sleep(250);
    ok(wx.eval('JSON.stringify(state)') === n0 && wx.eval('pendingImport') === null, `từ chối: ${name}`);
    wx.close();
  }

  console.log('T7b import hợp lệ + sao lưu + khôi phục');
  w = await boot();
  const okDoc = { accounts: [{ id: 'acc_x', name: 'Mới', type: 'Ngân hàng', balance: 123, limit: 0, used: 0, updatedAt: '' }], loans: [], installments: [], incomes: [], snapshots: [{ at: '2026-01-01T10:00:00', total: 123, creditDebt: 0 }] };
  const oldAccCount = w.eval('state.accounts.length');
  w.localStorage.removeItem('vn_finance_is_sample_v1'); // coi như dữ liệu thật để buộc tạo bản dự phòng
  w.handleImportJSON({ target: { files: [new w.File([JSON.stringify(okDoc)], 'ok.json')], value: '' } }); await sleep(250);
  ok($(w, 'modal-body').textContent.includes('Xác nhận nhập dữ liệu') || w.eval('pendingImport') !== null, 'hiện hộp xác nhận, chưa ghi gì');
  ok(w.eval('state.accounts.length') === oldAccCount, 'chưa thay thế trước khi xác nhận');
  w.confirmImport();
  ok(w.eval('state.accounts.length') === 1 && w.eval('state.accounts[0].id') === 'acc_x', 'nhập xong: có dữ liệu mới');
  const bk = w.eval('readBackup()');
  ok(bk && bk.state.accounts.length === oldAccCount, 'đã tự sao lưu bản trước đó');
  w.restoreBackup();
  ok(w.eval('state.accounts.length') === oldAccCount, 'khôi phục bản trước đó chạy được');
  w.close();

  console.log('T8 id độc hại');
  w = await boot();
  const evil = { accounts: [{ id: "a');window.__pwned=1;//", name: 'X', type: 'Ngân hàng', balance: 1, limit: 0, used: 0, updatedAt: '' }], loans: [], installments: [], incomes: [] };
  w.handleImportJSON({ target: { files: [new w.File([JSON.stringify(evil)], 'e.json')], value: '' } }); await sleep(250);
  ok(w.eval('pendingImport') === null && !w.eval('JSON.stringify(state)').includes('__pwned'), 'bị từ chối, không nạp vào state');
  w.close();

  console.log('T9 dữ liệu cũ (snapshot chưa có explained) giữ công thức cũ');
  w = await fresh(); ({ cur, prev, next } = months(w));
  addBank(w, 'b', 10000000);
  w.eval(`state.snapshots=[{id:'s0',at:'${prev}-28T10:00:00',total:10000000,creditDebt:0},{id:'s1',at:'${cur}-10T10:00:00',total:12000000,creditDebt:0}];
          state.incomes.push({id:'in1',date:'${cur}-05',source:'L',amount:5000000,received:true,accountId:'b',fixedId:''});
          state.installments.push({id:'p1',kind:'sub',sourceId:'x',name:'g',category:'',periodNumber:1,totalPeriods:null,dueDate:'${cur}-06',amount:1000000,paid:true,accountId:'b'});`);
  a = J(w, `monthSummary('${cur}')`);
  ok(a.journal === false && a.otherExpense === 5000000 - 1000000 - 2000000, 'công thức cũ: 5tr - 1tr - 2tr = 2tr', a.otherExpense);
  w.close();

  console.log('T10 bất biến ngẫu nhiên: mọi thao tác có ghi chép => chi phát sinh = 0');
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  for (let round = 0; round < 25; round++) {
    w = await fresh(); ({ cur, prev, next } = months(w));
    w.eval(`state.accounts.push({id:'a1',name:'a1',type:'Ngân hàng',balance:50000000,limit:0,used:0,updatedAt:''},{id:'a2',name:'a2',type:'Tiền mặt',balance:8000000,limit:0,used:0,updatedAt:''},{id:'c1',name:'c1',type:'Credit',balance:0,limit:50000000,used:3000000,updatedAt:''});`);
    baseline(w, `${prev}-28T10:00:00`, 58000000, 3000000);
    let bad = null;
    for (let step = 0; step < 14 && !bad; step++) {
      const ids = J(w, 'state.accounts.map(a=>a.id)');
      if (!ids.length) break;
      const pick = () => ids[Math.floor(rnd() * ids.length)];
      const amt = Math.round(rnd() * 4000000 + 1000);
      const op = Math.floor(rnd() * 5);
      if (op === 0) w.eval(`applyAccountDelta('${pick()}',${amt},'out')`);
      else if (op === 1) w.eval(`applyAccountDelta('${pick()}',${amt},'in')`);
      else if (op === 2 && ids.length >= 2) {
        const cashIds = J(w, `state.accounts.filter(a=>a.type!=='Credit').map(a=>a.id)`);
        if (cashIds.length) { w.openTransferModal && 0; const f = cashIds[Math.floor(rnd() * cashIds.length)]; let t = pick(); if (t === f) continue; w.eval(`document.body.insertAdjacentHTML('beforeend','<select id="tf-from"><option value="${f}">f</option></select><select id="tf-to"><option value="${t}">t</option></select><input id="tf-amount" value="${amt}">'); saveTransfer({preventDefault(){}}); ['tf-from','tf-to','tf-amount'].forEach(i=>document.getElementById(i).remove());`); }
      } else if (op === 3) { w.eval(`state.accounts.push({id:'n${step}',name:'n',type:'Ngân hàng',balance:${amt},limit:0,used:0,updatedAt:''}); recordAssetSnapshot(${amt});`); }
      else if (op === 4 && ids.length > 1) w.deleteAccount(pick());
      const s = J(w, `monthSummary('${cur}')`);
      if (s.net !== null && s.otherExpense !== 0) bad = `step ${step} op ${op}: other=${s.otherExpense} net=${s.net} explained=${s.explained}`;
    }
    ok(!bad, `vòng ${round + 1}: chi phát sinh luôn = 0`, bad);
    w.close();
    if (bad) break;
  }

  console.log('T11 SQLite: lưu, nạp lại, nâng cấp từ schema cũ');
  {
    const db = new DatabaseSync(':memory:'); const log = {}; const plug = fakeSqlite(db, log);
    w = await boot({ capacitor: capWith(plug), wait: 500 });
    ok(w.eval('Store.backend') === 'sqlite', 'backend = sqlite');
    w.eval(`state.accounts.push({id:'z',name:'Z',type:'Ngân hàng',balance:777,limit:0,used:0,updatedAt:''}); recordAssetSnapshot(777); saveState();`); await w.eval('flushState()');
    w.close();
    w = await boot({ capacitor: capWith(plug), wait: 500 });
    ok(w.eval(`state.accounts.some(a=>a.id==='z')`), 'dữ liệu còn sau khi mở lại');
    ok(w.eval(`state.snapshots.some(s=>typeof s.explained==='number')`), 'cột explained được lưu & đọc lại');
    w.close();
  }
  {
    // DB có schema của PHIÊN BẢN CŨ (chưa có cột explained), nạp từ fixtures/old-schema.sql
    const db = new DatabaseSync(':memory:'); const plug = fakeSqlite(db);
    db.exec(fs.readFileSync(path.join(__dirname, 'fixtures', 'old-schema.sql'), 'utf8'));
    db.exec(`INSERT INTO meta(key,value) VALUES('initialized','1');
      INSERT INTO accounts(id,pos,name,type,balance,credit_limit,used,updated_at) VALUES('old1',0,'Old','Ngân hàng',555,0,0,'');
      INSERT INTO snapshots(id,pos,at,total,credit_debt) VALUES('sn1',0,'2026-11-01T10:00:00',555,0);`);
    const colsOld = db.prepare(`PRAGMA table_info(snapshots)`).all().map(c => c.name);
    ok(!colsOld.includes('explained'), 'xác nhận DB cũ chưa có cột explained');
    errors.length = 0;
    w = await boot({ capacitor: capWith(plug), wait: 600 });
    const colsNew = db.prepare(`PRAGMA table_info(snapshots)`).all().map(c => c.name);
    ok(colsNew.includes('explained'), 'ALTER TABLE thêm cột explained');
    ok(db.prepare("select count(*) c from sqlite_master where name='transactions'").get().c === 1, 'bảng transactions tự được tạo khi nâng cấp');
    ok(w.eval('Store.backend') === 'sqlite' && w.eval(`state.accounts.some(a=>a.id==='old1')`), 'nâng cấp xong vẫn đọc được dữ liệu cũ');
    ok(w.eval('state.snapshots.length') >= 1 && w.eval(`state.snapshots.find(s=>s.id==='sn1').explained===null`), 'snapshot cũ có explained = null (dùng công thức cũ)');
    w.eval(`state.snapshots.forEach(s=>s.at='2020-01-01T00:00:00'); applyAccountDelta('old1', 100, 'in'); saveState();`); await w.eval('flushState()');
    const rows = db.prepare('SELECT explained FROM snapshots').all();
    ok(rows.some(r => r.explained !== null), 'ghi explained mới xuống DB được', JSON.stringify(rows));
    ok(errors.length === 0, 'không lỗi JS khi nâng cấp', errors.join('|'));
    w.close();
  }

  console.log('T15 sổ cái: tổng giao dịch = thay đổi tiền ròng (mọi loại thao tác)');
  {
    let seed2 = 777; const r2 = () => (seed2 = (seed2 * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let round = 0; round < 15; round++) {
      w = await fresh();
      w.eval(`state.accounts.push({id:'a1',name:'a1',type:'Ngân hàng',balance:50000000,limit:0,used:0,updatedAt:''},{id:'a2',name:'a2',type:'Tiền mặt',balance:8000000,limit:0,used:0,updatedAt:''},{id:'c1',name:'c1',type:'Credit',balance:0,limit:50000000,used:3000000,updatedAt:''});`);
      const start = w.eval('state.accounts.reduce((s,a)=>s+accountLiquid(a),0)');
      let sumBad = null;
      for (let step = 0; step < 16 && !sumBad; step++) {
        const ids = J(w, 'state.accounts.map(a=>a.id)'); if (!ids.length) break;
        const pick = () => ids[Math.floor(r2() * ids.length)];
        const amt = Math.round(r2() * 3000000 + 1000); const op = Math.floor(r2() * 7);
        const meta = `{kind:'installment_pay'}`;
        if (op === 0) w.eval(`applyAccountDelta('${pick()}',${amt},'out',${meta})`);
        else if (op === 1) w.eval(`applyAccountDelta('${pick()}',${amt},'in',{kind:'income_receive'})`);
        else if (op === 2) { const cash = J(w, `state.accounts.filter(a=>a.type!=='Credit').map(a=>a.id)`); if (cash.length) { const f = cash[Math.floor(r2() * cash.length)]; const t = pick(); if (t !== f) w.eval(`document.body.insertAdjacentHTML('beforeend','<select id="tf-from"><option value="${f}">f</option></select><select id="tf-to"><option value="${t}">t</option></select><input id="tf-amount" value="${amt}">'); saveTransfer({preventDefault(){}}); ['tf-from','tf-to','tf-amount'].forEach(i=>document.getElementById(i).remove());`); } }
        else if (op === 3) { w.openAccountModal(); $(w, 'acc-name').value = 'N' + step; $(w, 'acc-type').value = 'Ngân hàng'; $(w, 'acc-balance').value = String(amt); w.saveAccount(nop, null); }
        else if (op === 4 && ids.length > 1) w.deleteAccount(pick());
        else if (op === 5) { w.openReconcileModal(); w.document.querySelectorAll('[data-reconcile-cash],[data-reconcile-credit]').forEach(el => { if (r2() < 0.6) el.value = String(Math.round(r2() * 20000000)); }); w.saveReconcile(nop); }
        else if (op === 6) { const id = pick(); w.eval(`openAccountModal && 0; (function(){const a=state.accounts.find(x=>x.id==='${id}'); const b=accountLiquid(a); if(a.type==='Credit'){a.used+=${amt};}else{a.balance+=${amt};} recordTx(a.id, accountLiquid(a)-b, 'manual_edit'); recordAssetSnapshot();})()`); }
        const nowLiq = w.eval('state.accounts.reduce((s,a)=>s+accountLiquid(a),0)');
        const sum = w.eval('state.transactions.reduce((s,t)=>s+t.amount,0)');
        if (Math.abs(start + sum - nowLiq) > 0.5) sumBad = `bước ${step} op ${op}: đầu ${start} + sổ cái ${sum} != hiện tại ${nowLiq}`;
      }
      ok(!sumBad, `vòng ${round + 1}: sổ cái khớp tiền ròng`, sumBad);
      w.close(); if (sumBad) break;
    }
  }
  {
    w = await fresh();
    addBank(w, 'b', 1000);
    w.eval(`state.transactions=[]; applyAccountDelta('b',500,'in',{kind:'income_receive',refId:'x1'});`);
    ok(w.eval('state.transactions.length') === 1 && w.eval('state.transactions[0].kind') === 'income_receive' && w.eval('state.transactions[0].amount') === 500, 'ghi đúng loại, số tiền, tham chiếu');
    w.openLedgerModal(); ok($(w, 'modal-body').textContent.includes('Nhận thu nhập'), 'màn hình sổ cái hiển thị');
    const exp = JSON.parse(w.eval('JSON.stringify(state)'));
    ok(w.eval(`validateImportData(${JSON.stringify(exp)}).ok`) === true, 'file xuất (có transactions) vượt qua kiểm tra import');
    ok(w.eval(`validateImportData({accounts:[],loans:[],installments:[],transactions:[{at:'2026-01-01T00:00:00',amount:'abc'}]}).ok`) === false, 'giao dịch sai kiểu bị từ chối');
    w.close();
  }

  console.log('T16 khóa PIN');
  {
    w = await fresh();
    ok(w.eval('lockSupported()') === true, 'môi trường hỗ trợ khóa PIN');
    w.openLockModal();
    $(w, 'lock-new').value = '2468'; $(w, 'lock-confirm').value = '2468'; $(w, 'lock-timeout').value = '0';
    await w.saveLock(nop);
    const raw = w.localStorage.getItem('vn_finance_lock_v1');
    ok(!!raw && !raw.includes('2468'), 'đã lưu cấu hình, không chứa PIN rõ');
    w.openLockModal(); $(w, 'lock-current').value = '2468'; $(w, 'lock-new').value = '1111'; $(w, 'lock-confirm').value = '2222';
    await w.saveLock(nop);
    ok(w.eval('verifyPin') && (await w.verifyPin('2468')) === true, 'PIN không đổi khi hai lần nhập không khớp');
    const lsKeep = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); lsKeep[k] = w.localStorage.getItem(k); }
    lsKeep.vn_finance_guide_seen_v1 = '1';
    w.close();

    w = await boot({ ls: lsKeep });
    ok(!!$(w, 'lock-screen'), 'mở app khi đã bật khóa: hiện màn hình khóa');
    for (const d of '1111') await w.lockPress(d);
    ok(!!$(w, 'lock-screen') && $(w, 'lock-msg').textContent.includes('Sai PIN'), 'nhập sai: vẫn khóa, có thông báo');
    for (const d of '2468') await w.lockPress(d);
    ok(!$(w, 'lock-screen'), 'nhập đúng: mở khóa');
    w.eval(`openLockModal(); document.getElementById('lock-timeout').value='0'`);
    w.onAppHidden(); w.onAppVisible();
    ok(!!$(w, 'lock-screen'), 'rời app (timeout 0) rồi quay lại: khóa lại');
    for (const d of '2468') await w.lockPress(d);
    // timeout dài
    w.eval(`(function(){const c=readLockCfg(); c.timeoutSec=300; localStorage.setItem(LOCK_KEY, JSON.stringify(c));})()`);
    w.onAppHidden(); w.onAppVisible();
    ok(!$(w, 'lock-screen'), 'rời app ngắn hơn thời gian chờ: không khóa');
    w.eval(`(function(){const c=readLockCfg(); c.timeoutSec=0; localStorage.setItem(LOCK_KEY, JSON.stringify(c));})()`);
    w.onAppHidden(); w.onAppVisible();
    for (let n = 0; n < 5; n++) for (const d of '9999') await w.lockPress(d);
    ok($(w, 'lock-msg').textContent.includes('chờ'), 'sai 5 lần: bị khóa tạm thời');
    for (const d of '2468') await w.lockPress(d);
    ok(!!$(w, 'lock-screen'), 'trong thời gian khóa tạm, PIN đúng cũng chưa được nhận');
    w.close();

    w = await boot({ ls: lsKeep });
    for (const d of '2468') await w.lockPress(d);
    w.openLockModal(); $(w, 'lock-current').value = '0000';
    await w.disableLock();
    ok(!!w.localStorage.getItem('vn_finance_lock_v1'), 'tắt khóa với PIN sai: bị từ chối');
    $(w, 'lock-current').value = '2468'; await w.disableLock();
    ok(!w.localStorage.getItem('vn_finance_lock_v1'), 'tắt khóa với PIN đúng: được');
    w.close();
  }

  console.log('T12 SQLite lỗi: không fallback âm thầm');
  {
    const db = new DatabaseSync(':memory:'); const log = {}; const plug = fakeSqlite(db, log); plug.failOpen = true;
    errors.length = 0;
    w = await boot({ capacitor: capWith(plug), wait: 500 });
    ok(w.eval('Store.backend') === 'failed', 'backend = failed');
    ok(!!$(w, 'recovery-screen') && $(w, 'recovery-screen').textContent.includes('Không mở được cơ sở dữ liệu'), 'hiện màn hình chặn, có giải thích');
    ok(!errors.some(e => e.startsWith('alert')), 'không dùng alert()');
    const writes0 = log.writes;
    w.eval(`state.accounts.push({id:'q',name:'Q',type:'Ngân hàng',balance:1,limit:0,used:0,updatedAt:''}); saveState();`); await sleep(250);
    ok(log.writes === writes0 && !w.localStorage.getItem('vn_finance_tracker_v1'), 'saveState khi lỗi: không ghi SQLite, không ghi localStorage');
    w.recoveryUseTemp(); await sleep(400);
    ok(w.eval('Store.backend') === 'local' && !$(w, 'recovery-screen') && $(w, 'app-content').innerHTML.length > 500, 'chọn "bộ nhớ tạm" mới chạy tiếp');
    w.close();

    plug.failOpen = false; plug.failQuery = true;
    w = await boot({ capacitor: capWith(plug), wait: 500 });
    ok(w.eval('Store.backend') === 'failed' && !!$(w, 'recovery-screen'), 'lỗi khi đọc dữ liệu cũng chặn (không ghi đè)');
    w.close();
  }

  console.log('T13 màn hình khôi phục khi render lỗi');
  w = await boot();
  w.eval(`renderDashboard = function(){ throw new Error('boom test'); }`);
  w.renderApp();
  ok(!!$(w, 'recovery-screen') && $(w, 'recovery-screen').textContent.includes('boom test'), 'render lỗi => màn hình khôi phục thay vì trắng');
  ok($(w, 'recovery-screen').textContent.includes('Xuất dữ liệu') && $(w, 'recovery-screen').textContent.includes('Thử lại'), 'có nút xuất dữ liệu & thử lại');
  w.close();
  w = await boot();
  w.eval(`ensureFixedIncomes = function(){ throw new Error('boot boom'); }`);
  await w.startApp();
  ok(!!$(w, 'recovery-screen') && $(w, 'recovery-screen').textContent.includes('boot boom'), 'khởi động lỗi => màn hình khôi phục');
  w.close();

  console.log('T14 dữ liệu lưu có dòng hỏng không làm app trắng');
  {
    const corrupt = { accounts: [{ id: 'a', name: 'A', type: 'Ngân hàng', balance: 1 }, 5, null], loans: [], installments: [{ id: 'i', kind: 'sub', name: 'n', amount: 5 }, 'x'], incomes: [{ id: 'k', amount: 'zz' }] };
    errors.length = 0;
    w = await boot({ ls: { vn_finance_tracker_v1: JSON.stringify(corrupt), vn_finance_guide_seen_v1: '1' } });
    ok(!$(w, 'recovery-screen') && $(w, 'app-content').innerHTML.length > 500 && errors.length === 0, 'dòng hỏng được làm sạch, app vẫn mở', errors.join('|'));
    w.close();
  }


  console.log('T17 nhắc đến hạn');
  {
    const mkNotif = (grant = true) => {
      const n = { pending: [], scheduled: [], cancelled: 0, asked: 0, granted: false };
      n.api = {
        async checkPermissions() { return { display: n.granted ? 'granted' : 'prompt' }; },
        async requestPermissions() { n.asked++; n.granted = grant; return { display: grant ? 'granted' : 'denied' }; },
        async getPending() { return { notifications: n.pending.map(id => ({ id })) }; },
        async cancel({ notifications }) { n.cancelled += notifications.length; n.pending = []; },
        async schedule({ notifications }) { n.scheduled.push(...notifications); n.pending = notifications.map(x => x.id); }
      };
      return n;
    };
    const capN = n => ({ isNativePlatform: () => true, Plugins: { LocalNotifications: n.api } });
    // web: không có nút
    w = await fresh();
    w.openBackupModal();
    ok(!$(w, 'modal-body').innerHTML.includes('toggleReminders'), 'trên web không hiện nút nhắc đến hạn');
    w.close();
    // từ chối quyền => không bật
    let n = mkNotif(false);
    w = await boot({ capacitor: capN(n) });
    w.eval('state=normalizeState({})');
    await w.toggleReminders();
    ok(n.asked === 1 && !w.localStorage.getItem('vn_finance_notif_v1') && n.scheduled.length === 0, 'từ chối quyền => không bật, không lên lịch');
    w.close();
    // cấp quyền
    n = mkNotif(true);
    w = await boot({ capacitor: capN(n) });
    w.eval('state=normalizeState({})');
    const dd = k => w.eval(`addMonths(getTodayStr(), 0)`) && w.eval(`(function(){const d=new Date();d.setDate(d.getDate()+${k});return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');})()`);
    w.eval(`state.installments=[
      {id:'i1',kind:'expense',name:'Tiền điện',amount:123456,dueDate:'${dd(5)}',paid:false},
      {id:'i2',kind:'expense',name:'Đã trả',amount:1,dueDate:'${dd(5)}',paid:true},
      {id:'i3',kind:'expense',name:'Quá khứ',amount:1,dueDate:'${dd(-5)}',paid:false},
      {id:'i4',kind:'expense',name:'Quá xa',amount:1,dueDate:'${dd(200)}',paid:false}]`);
    w.openBackupModal();
    ok($(w, 'modal-body').innerHTML.includes('Bật nhắc đến hạn'), 'trong app có nút bật nhắc');
    await w.toggleReminders();
    ok(n.asked === 1 && !!w.localStorage.getItem('vn_finance_notif_v1'), 'đã xin quyền và bật');
    ok(n.scheduled.length === 2 && n.scheduled.every(x => x.body === 'Tiền điện'), 'chỉ lên lịch khoản chưa trả, trong tương lai gần (2 mốc)', JSON.stringify(n.scheduled));
    ok(n.scheduled.every(x => !/\d{4,}/.test(x.title + x.body)) && new Set(n.scheduled.map(x => x.id)).size === n.scheduled.length, 'không lộ số tiền; id không trùng');
    ok(n.scheduled.every(x => new Date(x.schedule.at).getHours() === 8), 'báo lúc 8:00');
    // lên lịch lại không nhân đôi
    n.scheduled.length = 0;
    w.eval(`state.installments.find(i=>i.id==='i1').paid=true`);
    await w.syncReminders();
    ok(n.scheduled.length === 0 && n.pending.length === 0, 'trả xong => hủy nhắc cũ');
    // nhiều khoản: giới hạn
    w.eval(`state.installments=[]; for(let k=0;k<100;k++) state.installments.push({id:'m'+k,kind:'expense',name:'K'+k,amount:1,dueDate:'${dd(3)}',paid:false});`);
    await w.syncReminders();
    ok(n.scheduled.length === 40, 'giới hạn 40 nhắc', String(n.scheduled.length));
    // tắt
    await w.toggleReminders();
    ok(!w.localStorage.getItem('vn_finance_notif_v1') && n.pending.length === 0, 'tắt => xóa cấu hình và hủy lịch');
    w.close();
  }


  console.log('T18 lịch trả theo tháng + sửa thời hạn subscription');
  {
    w = await fresh();
    const { cur, prev, next } = months(w);
    const day = k => `${k}-10`;
    w.eval(`state.installments=[
      {id:'a1',kind:'expense',name:'Chưa trả này',amount:100000,dueDate:'${day(cur)}',paid:false},
      {id:'a2',kind:'expense',name:'Đã trả này',amount:200000,dueDate:'${day(cur)}',paid:true},
      {id:'b1',kind:'expense',name:'Khoản kỳ sau',amount:300000,dueDate:'${day(next)}',paid:false},
      {id:'p1',kind:'expense',name:'Khoản nợ cũ',amount:400000,dueDate:'${day(prev)}',paid:false}]`);
    w.switchTab('schedule');
    const html = () => $(w, 'app-content').innerHTML;
    ok(html().includes('Chưa trả này') && html().includes('Đã trả này') && !html().includes('Khoản kỳ sau') && !html().includes('Khoản nợ cũ'), 'mặc định chỉ hiện tháng hiện tại');
    ok(html().includes('quá hạn chưa trả ở các tháng trước') || prev === cur, 'có cảnh báo khoản quá hạn tháng trước');
    ok(html().includes('line-through') && html().includes('w-5 h-5 rounded-md'), 'khoản đã trả hiện dạng dòng gọn');
    const ev = (x0, x1) => [{ target: w.document.body, touches: [{ clientX: x0, clientY: 100 }] }, { changedTouches: [{ clientX: x1, clientY: 105 }] }];
    let [a, b] = ev(300, 100); w.schedTouchStart(a); w.schedTouchEnd(b);
    ok(w.eval('scheduleMonth') === next && html().includes('Khoản kỳ sau'), 'vuốt trái => sang tháng sau');
    [a, b] = ev(100, 300); w.schedTouchStart(a); w.schedTouchEnd(b);
    ok(w.eval('scheduleMonth') === null, 'vuốt phải => về tháng này');
    [a, b] = ev(100, 300); w.schedTouchStart(a); w.schedTouchEnd(b);
    ok(w.eval('scheduleMonth') === prev && html().includes('Khoản nợ cũ'), 'vuốt phải nữa => tháng trước');
    [a, b] = ev(100, 300); w.schedTouchStart(a); w.schedTouchEnd(b);
    ok(w.eval('scheduleMonth') === prev, 'không vuốt vượt quá tháng đầu tiên có dữ liệu');
    [a, b] = ev(100, 130); w.schedTouchStart(a); w.schedTouchEnd(b);
    ok(w.eval('scheduleMonth') === prev, 'vuốt ngắn không đổi tháng');
    w.setScheduleMonth(null); w.setScheduleView('all');
    ok(html().includes('Chưa trả này') && html().includes('Khoản kỳ sau'), 'chế độ Tất cả hiện nhiều tháng');
    w.toggleScheduleFilters();
    ok(html().includes('Xóa bộ lọc') === false && html().includes('Chưa trả') , 'bộ lọc mở được');
    w.setScheduleView('month');

    // subscription: đổi thời hạn
    w.eval('state=normalizeState({})');
    const start = w.eval(`getTodayStr()`);
    w.eval(`state.subscriptions=[{id:'s1',name:'Gym',note:'',amount:300000,startDate:'${start}',termMonths:6,active:true}]; state.installments=generateSubInstallments(state.subscriptions[0],new Set());`);
    const cnt = () => w.eval(`state.installments.filter(i=>i.sourceId==='s1').length`);
    ok(cnt() === 6, 'sub 6 tháng có 6 kỳ');
    w.eval(`state.installments.find(i=>i.periodNumber===1).paid=true`);
    const setTerm = async v => { w.openSubModal('s1'); $(w, 'sub-term-edit').value = v; await w.saveSub(nop, 's1'); };
    await setTerm('3');
    ok(cnt() === 3 && w.eval(`state.subscriptions[0].termMonths`) === 3 && w.eval(`state.installments.every(i=>i.totalPeriods===3)`), 'rút ngắn còn 3 tháng: xóa kỳ thừa chưa trả');
    await setTerm('9');
    ok(cnt() === 9 && w.eval(`state.installments.filter(i=>i.paid).length`) === 1, 'kéo dài lên 9 tháng: thêm kỳ mới, giữ kỳ đã trả');
    w.eval(`state.installments.find(i=>i.periodNumber===2).paid=true`);
    await setTerm('1');
    ok(cnt() === 9 && w.eval(`state.subscriptions[0].termMonths`) === 9, 'không cho đặt thời hạn nhỏ hơn số kỳ đã trả');
    await setTerm('');
    ok(w.eval(`state.subscriptions[0].termMonths`) === 0 && w.eval(`state.installments.every(i=>i.totalPeriods===null)`) && cnt() >= 9, 'đổi sang không giới hạn');
    ok(w.eval(`new Set(state.installments.filter(i=>i.sourceId==='s1').map(i=>i.periodNumber)).size`) === cnt(), 'không trùng kỳ');
    w.close();
  }

  console.log(`\nKẾT QUẢ: ${pass} đạt, ${fail} lỗi; lỗi JS bắt được: ${errors.length ? errors.join(' | ') : 'không'}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('LỖI TEST', e); process.exit(2); });
