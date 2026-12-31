// Kịch bản như người dùng thật, mỗi lỗi đã sửa có ít nhất một kịch bản. Chạy: node kich-ban.test.js
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const FILE = process.argv[2] || path.join(__dirname, '..', 'docs', 'index.html');
const HTML = fs.readFileSync(path.resolve(FILE), 'utf8').replace(/<link[^>]*>/g, '');
let pass = 0, fail = 0;
const errors = [];
const ok = (c, m, x) => { if (c) { pass++; console.log('  ✔', m); } else { fail++; console.log('  ✘ FAIL:', m, x !== undefined ? '=> ' + JSON.stringify(x) : ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
process.on('unhandledRejection', e => errors.push('rejection: ' + String((e && e.message) || e).slice(0, 160)));

function boot(o = {}) {
  return new Promise(res => {
    const vc = new VirtualConsole();
    vc.on('jsdomError', e => errors.push(String(e.message || e).slice(0, 160)));
    let html = HTML;
    if (o.n) html = html.replaceAll('__APPN__', String(o.n));
    if (o.thu) html = html.replaceAll('__APPTHU__', '1');
    const dom = new JSDOM(html, {
      runScripts: 'dangerously', url: 'https://localhost/', pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(w) {
        w.scrollTo = () => {};
        w.__t = new Date(o.at || '2026-12-15T09:00:00').getTime();
        const RD = w.Date;
        class FD extends RD { constructor(...a) { if (a.length) super(...a); else super(w.__t); } static now() { return w.__t; } }
        w.Date = FD;
        if (!w.crypto || !w.crypto.subtle) { try { Object.defineProperty(w, 'crypto', { value: require('node:crypto').webcrypto, configurable: true }); } catch (e) { /* bỏ qua */ } }
        if (!w.TextEncoder) w.TextEncoder = TextEncoder;
        w.fetch = o.fetch || (() => Promise.reject(new Error('không có mạng')));
        for (const [k, v] of Object.entries(o.ls || {})) w.localStorage.setItem(k, v);
        if (o.capacitor) w.Capacitor = o.capacitor;
      }
    });
    dom.window.addEventListener('load', async () => { await sleep(o.wait || 120); res(dom.window); });
  });
}
const KEY = 'vn_finance_tracker_v1', SAMPLE = 'vn_finance_is_sample_v1', GUIDE = 'vn_finance_guide_seen_v1';
const EMPTY = JSON.stringify({ accounts: [], loans: [], installments: [] });
const fresh = o => boot({ ls: { [KEY]: EMPTY, [GUIDE]: '1' }, ...o });
const $ = (w, id) => w.document.getElementById(id);
const nop = { preventDefault() {} };
const E = (w, c) => w.eval(c);
const J = (w, c) => JSON.parse(w.eval(`JSON.stringify(${c})`));
// gõ từng ký tự như bàn phím
function type(w, id, text) {
  const el = typeof id === 'string' ? $(w, id) : id;
  el.focus(); el.value = '';
  if (!text) el.dispatchEvent(new w.Event('input', { bubbles: true }));
  for (const ch of text) { el.value += ch; try { el.setSelectionRange(el.value.length, el.value.length); } catch (e) { /* ô ngày */ } el.dispatchEvent(new w.Event('input', { bubbles: true })); }
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
}
const set = (w, id, v) => { const el = $(w, id); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
const click = (w, text) => {
  const b = [...w.document.querySelectorAll('#modal-overlay:not(.hidden) button, #app-content button, #lock-screen button')].find(x => x.textContent.replace(/\s+/g, ' ').includes(text));
  if (!b) throw new Error('không thấy nút: ' + text);
  if (b.type === 'submit' && b.closest('form')) b.closest('form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); else b.click();
};
const modal = w => ($(w, 'modal-overlay').classList.contains('hidden') ? '' : $(w, 'modal-title').textContent + ' ' + $(w, 'modal-body').textContent.replace(/\s+/g, ' '));
const addAcc = (w, name, bal, kind) => { w.openAccountModal(); set(w, 'acc-name', name); if (kind) set(w, 'acc-type', kind); type(w, kind === 'Credit' ? 'acc-used' : 'acc-balance', bal); if (kind === 'Credit') type(w, 'acc-limit', '50000000'); click(w, 'Lưu tài khoản'); };
const show = (w, hidden) => { Object.defineProperty(w.document, 'hidden', { value: hidden, configurable: true }); Object.defineProperty(w.document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true }); w.document.dispatchEvent(new w.Event('visibilitychange')); };

const CASES = {
  async 'K1 gõ số tiền có dấu chấm'() {
    const w = await fresh();
    for (const [t, v] of [['1.500.000', 1500000], ['500.000', 500000], ['1234567', 1234567], ['1,500,000', 1500000], ['-200000', -200000]]) {
      addAcc(w, 'Ví', t); ok(J(w, 'state.accounts[0].balance') === v, `gõ ${t} lưu đúng ${v}`, J(w, 'state.accounts[0].balance')); E(w, 'state.accounts=[]');
    }
    w.openAccountModal(); type(w, 'acc-balance', '1500000');
    ok($(w, 'acc-balance').value === '1.500.000', 'ô tự chấm hàng nghìn', $(w, 'acc-balance').value);
    ok($(w, 'acc-balance').nextElementSibling.textContent === '1 triệu 500 nghìn', 'đọc lại bằng chữ');
    type(w, 'acc-balance', '500'); ok($(w, 'acc-balance').nextElementSibling.textContent.startsWith('Chỉ 500 đồng'), 'số quá nhỏ thì nhắc');
    const el = $(w, 'acc-balance'); el.value = '1.5900.000'; el.setSelectionRange(4, 4); el.dispatchEvent(new w.Event('input', { bubbles: true }));
    ok(el.value === '15.900.000' && el.selectionStart === 4, 'chèn số ở giữa: con trỏ đứng đúng chỗ', [el.value, el.selectionStart]);
    w.openExpenseModal(); type(w, 'exp-amount', '-5000'); ok($(w, 'exp-amount').value === '5.000', 'ô chi không nhận số âm');
    w.openLoanModal(); type(w, 'loan-principal', '60000000'); type(w, 'loan-rate', '5,5'); ok(E(w, 'readLoanForm().interestRate') === 5.5, 'lãi suất 5,5 không thành 55');
    w.close();
  },
  async 'K2 chốt số dư không làm đổi số lẻ cũ'() {
    const w = await fresh(); E(w, `state.accounts=[{id:'a',name:'A',type:'Ngân hàng',balance:1234.56,limit:0,used:0,updatedAt:''}]`);
    w.openReconcileModal(); w.saveReconcile(nop); ok(E(w, 'state.accounts[0].balance') === 1234.56, 'không sửa thì giữ nguyên'); w.close();
  },
  async 'K3 nhập số thật chồng lên dữ liệu mẫu'() {
    const w = await boot(); w.closeModal(); addAcc(w, 'Tiền thật', '12000000'); await sleep(420);
    ok(modal(w).includes('Bỏ dữ liệu mẫu?') && modal(w).includes('Tiền thật'), 'app hỏi bỏ mẫu, nêu khoản được giữ');
    click(w, 'Bỏ mẫu, giữ số của tôi');
    ok(J(w, 'state.accounts.map(a=>a.name)').join() === 'Tiền thật' && !J(w, 'isUsingSampleData()'), 'chỉ còn số thật, hết dấu mẫu');
    ok(J(w, 'state.installments.length+state.loans.length+state.incomes.length') === 0 && J(w, 'computeKPIs().netWorth') === 12000000, 'tổng đúng');
    ok(J(w, 'listBackups().length') === 1, 'có giữ bản trước đó'); w.close();
  },
  async 'K4 trả khoản mẫu từ ví thật rồi mới bỏ mẫu'() {
    const w = await boot(); w.closeModal(); addAcc(w, 'Tiền thật', '12000000');
    const acc = E(w, 'state.accounts[4].id'), inst = E(w, `state.installments.find(i=>i.sourceId==='sub_1').id`);
    w.toggleInstallmentPaid(inst); set(w, 'pay-account-id', acc); w.confirmPayInstallment(nop, inst);
    ok(E(w, 'state.accounts[4].balance') === 11700000, 'đã trừ 300.000'); w.dropSampleData();
    ok(E(w, 'state.accounts[0].balance') === 12000000, 'bỏ mẫu thì trả lại ví thật'); w.close();
  },
  async 'K5 Hướng dẫn không xóa thẳng dữ liệu'() {
    const w = await boot(); w.closeModal();
    w.openGuideModal(false); click(w, 'Bắt đầu nhập dữ liệu thật'); ok(modal(w).includes('Xác nhận xóa'), 'chỉ có mẫu: vẫn hỏi lại'); w.closeModal();
    addAcc(w, 'Tiền thật', '5000000'); await sleep(420); click(w, 'Giữ mẫu để thử tiếp');
    w.openGuideModal(false); click(w, 'Bắt đầu nhập dữ liệu thật');
    ok(J(w, 'state.accounts.length') === 5 && modal(w).includes('Giữ lại'), 'có số thật: không mất gì, hỏi bỏ mẫu'); w.close();
  },
  async 'K6 người dùng cũ: dữ liệu thật còn mang dấu mẫu'() {
    const st = { accounts: [{ id: 'x1', name: 'VCB', type: 'Ngân hàng', balance: 9e6 }], loans: [], installments: [] };
    const w = await boot({ ls: { [KEY]: JSON.stringify(st), [SAMPLE]: '1', [GUIDE]: '1' } });
    ok(!J(w, 'isUsingSampleData()') && J(w, 'state.accounts.length') === 1, 'tự gỡ dấu, dữ liệu nguyên'); w.close();
  },
  async 'K7 hai tab cùng mở'() {
    const w = await fresh(); addAcc(w, 'Tab 1', '1000000');
    const other = J(w, 'state'); other.accounts.push({ id: 'o', name: 'Tab 2', type: 'Ngân hàng', balance: 5 });
    const raw = JSON.stringify(other); w.localStorage.setItem(KEY, raw);
    w.dispatchEvent(new w.StorageEvent('storage', { key: KEY, newValue: raw }));
    ok(J(w, 'state.accounts.length') === 2, 'tab kia lưu: tab này nạp lại'); addAcc(w, 'Thêm nữa', '7000000');
    ok(JSON.parse(w.localStorage.getItem(KEY)).accounts.length === 3, 'ghi tiếp không mất của ai');
    other.accounts.push({ id: 'o2', name: 'Lén', type: 'Ngân hàng', balance: 5 }); w.localStorage.setItem(KEY, JSON.stringify(other));
    addAcc(w, 'Đụng', '9000000'); await sleep(90);
    ok(JSON.parse(w.localStorage.getItem(KEY)).accounts.some(a => a.name === 'Lén') && modal(w).includes('tab khác'), 'chưa kịp nạp: không ghi đè và báo người dùng');
    ok(J(w, `listBackups()[0].state.accounts.some(a=>a.name==='Đụng')`), 'bản của tab này vẫn được giữ'); w.close();
  },
  async 'K8 nhiều bản sao'() {
    const w = await fresh(); addAcc(w, 'Thật', '5000000');
    E(w, `pendingImport=normalizeState({accounts:[{id:'n',name:'Nhầm',type:'Ngân hàng',balance:1}],loans:[],installments:[]});confirmImport()`); w.closeModal(); w.clearAllData();
    ok(J(w, `listBackups().map(b=>b.state.accounts[0].name)`).join() === 'Nhầm,Thật', 'nhập nhầm rồi xóa sạch: bản thật vẫn còn');
    w.openRestoreBackupModal(); const at = J(w, 'listBackups()[1].at'); w.confirmRestoreBackup(at); click(w, 'Khôi phục');
    ok(E(w, 'state.accounts[0].name') === 'Thật', 'khôi phục đúng bản đã chọn');
    for (let d = 0; d < 8; d++) { w.__t += 86400000; E(w, `state.accounts[0].balance++;tickDay()`); }
    ok(J(w, 'listBackups().filter(b=>b.daily).length') === 5, 'mỗi ngày một bản, giữ 5'); ok(J(w, `listBackups().some(b=>b.state.accounts[0].name==='Nhầm')`), 'bản hằng ngày không đẩy bản trước khi xóa'); w.close();
  },
  async 'K9 bản sao của phiên bản cũ và bộ nhớ đầy'() {
    const old = JSON.stringify({ at: '2026-12-01T00:00:00.000Z', label: 'cũ', state: { accounts: [{ id: 'q', name: 'Bản cũ' }], loans: [], installments: [] } });
    const w = await fresh({ ls: { [KEY]: JSON.stringify({ accounts: [{ id: 'z', name: 'Z', type: 'Tiền mặt', balance: 9000 }], loans: [], installments: [] }), [GUIDE]: '1', vn_finance_backup_before_import_v1: old } });
    ok(J(w, 'listBackups().map(b=>b.state.accounts[0].name)').includes('Bản cũ'), 'bản cũ vẫn khôi phục được'); w.close();
  },
  async 'K10 nhắc xuất file sau 30 ngày'() {
    const w = await fresh(); addAcc(w, 'A', '5000000'); w.switchTab('dashboard'); ok(!$(w, 'app-content').textContent.includes('chưa xuất file'), 'mới dùng: không nhắc');
    w.__t += 40 * 86400000; E(w, 'tickDay()'); ok($(w, 'app-content').textContent.includes('Đã 40 ngày chưa xuất file'), 'quá hạn: nhắc một dòng');
    w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {}; w.HTMLAnchorElement.prototype.click = () => {}; await w.exportJSON(); ok(!$(w, 'app-content').textContent.includes('chưa xuất file'), 'xuất xong: hết nhắc'); w.close();
  },
  async 'K11 rút quỹ tích lũy'() {
    const w = await fresh(); addAcc(w, 'NH', '30000000');
    w.openSavingModal(); set(w, 'sv-name', 'Quỹ'); type(w, 'sv-amount', '2000000'); set(w, 'sv-term', '3'); set(w, 'sv-start', '2026-10-05'); click(w, 'Lưu & Chia kỳ');
    J(w, 'state.installments.map(i=>i.id)').forEach(id => { w.toggleInstallmentPaid(id); w.confirmPayInstallment(nop, id); });
    const nw = () => J(w, 'computeKPIs().netWorth'); ok(nw() === 30000000, 'gửi quỹ: tài sản không đổi');
    const sid = E(w, 'state.savings[0].id'); w.confirmDeleteSource('saving', sid); ok(modal(w).includes('6.000.000'), 'xóa quỹ có tiền: app nói rõ số tiền');
    w.openWithdrawModal(sid); type(w, 'wd-amount', '1000000'); w.confirmWithdraw(nop, sid);
    ok(nw() === 30000000 && J(w, 'computeKPIs().savedTotal') === 5000000 && !J(w, 'state.savings[0].settled'), 'rút một phần', [nw(), J(w, 'computeKPIs().savedTotal')]);
    w.openWithdrawModal(sid); type(w, 'wd-amount', '5100000'); w.confirmWithdraw(nop, sid);
    ok(nw() === 30100000 && J(w, 'computeKPIs().savedTotal') === 0 && J(w, 'state.savings[0].settled'), 'rút hết kèm 100.000 lãi', nw());
    ok(J(w, `monthSummary('2026-12').otherExpense`) === null || J(w, `monthSummary('2026-12').otherExpense`) === 0, 'không sinh chi tiêu ảo');
    ok(J(w, 'state.installments.length') === 3, 'lịch sử gửi còn nguyên'); w.switchTab('savings'); ok($(w, 'app-content').textContent.includes('Đã rút'), 'thẻ hiện Đã rút'); w.close();
  },
  async 'K12 xóa lương đã nhận'() {
    const w = await fresh(); addAcc(w, 'NH', '0'); w.openIncomeModal(); type(w, 'inc-amount', '25000000'); click(w, 'Lưu thu nhập');
    w.confirmDeleteIncome(E(w, 'state.incomes[0].id')); click(w, 'Xóa & trừ lại tiền'); ok(E(w, 'state.accounts[0].balance') === 0 && J(w, 'state.incomes.length') === 0, 'trừ lại ví khi chọn'); w.close();
  },
  async 'K13 kết thúc đăng ký và khoản vay giữ lịch sử'() {
    const w = await fresh(); addAcc(w, 'NH', '30000000'); w.openSubModal(); set(w, 'sub-name', 'Gym'); type(w, 'sub-amount', '300000'); set(w, 'sub-start', '2026-11-05'); click(w, 'Lưu & thêm');
    const i = E(w, 'state.installments[0].id'); w.toggleInstallmentPaid(i); w.confirmPayInstallment(nop, i);
    w.switchTab('subs'); w.confirmDeleteSource('sub', E(w, 'state.subscriptions[0].id')); click(w, 'Kết thúc, giữ 1 kỳ');
    ok(J(w, `monthSummary('2026-11').paid`) === 300000 && J(w, 'state.installments.length') === 1, 'số tháng 11 không đổi'); ok($(w, 'app-content').textContent.includes('Đã kết thúc'), 'thẻ hiện Đã kết thúc');
    w.__t += 40 * 86400000; E(w, 'tickDay()'); ok(J(w, 'state.installments.length') === 1, 'sang tháng sau không tự sinh kỳ mới');
    w.openSubModal(E(w, 'state.subscriptions[0].id')); set(w, 'sub-term-edit', ''); click(w, 'Lưu thay đổi'); ok(J(w, 'state.subscriptions[0].active') && J(w, 'state.installments.length') > 5, 'mở lại đăng ký bằng cách sửa thời hạn'); w.close();
  },
  async 'K14 cách tính khoản vay'() {
    const w = await fresh(); const l = m => J(w, `loanAmounts(60000000,10,12,'${m}')`);
    ok(l('equal')[0] === 5500000 && l('equal')[11] === 5041667 && Math.abs(l('equal').reduce((a, b) => a + b) - 63250000) < 12, 'gốc đều: 5.500.000 giảm tới 5.041.667', l('equal'));
    ok(l('pmt').every(x => x === 5274953), 'trả góp đều như cũ'); addAcc(w, 'NH', '1000000');
    w.openLoanModal(); set(w, 'loan-name', 'Xe'); type(w, 'loan-principal', '60.000.000'); set(w, 'loan-rate', '10'); set(w, 'loan-method', 'equal');
    ok($(w, 'loan-preview-monthly').textContent.replace(/\s/g, ' ').includes('5.500.000 ₫ → 5.041.667'), 'xem trước đúng', $(w, 'loan-preview-monthly').textContent); click(w, 'Lưu & Chia kỳ'); w.closeModal();
    ok(J(w, 'state.installments.map(i=>i.amount)').join() === l('equal').join(), 'lịch trả giảm dần'); ok(Math.abs(J(w, 'computeKPIs().loanPrincipalRemaining') - 60000000) < 1, 'dư nợ gốc đúng'); w.close();
  },
  async 'K15 khoản vay đang trả dở'() {
    const w = await fresh(); addAcc(w, 'NH', '30000000'); w.openLoanModal(); set(w, 'loan-name', 'Xe'); type(w, 'loan-principal', '60000000'); set(w, 'loan-term', '24'); set(w, 'loan-rate', '10'); set(w, 'loan-start', '2026-02-10');
    ok($(w, 'loan-paid').value === '11' && !$(w, 'loan-paid-wrap').classList.contains('hidden'), 'điền sẵn 11 kỳ', $(w, 'loan-paid').value); set(w, 'loan-paid', '10'); click(w, 'Lưu & Chia kỳ');
    ok(J(w, 'state.installments.filter(i=>i.paid).length') === 10 && E(w, 'state.accounts[0].balance') === 30000000, 'ghi 10 kỳ đã trả, không trừ ví'); ok(J(w, 'computeKPIs().unpaidDueThisMonthList.length') === 1, 'chỉ còn kỳ tháng này'); w.close();
  },
  async 'K16 khoản vay cũ quá hạn hàng loạt'() {
    const w = await fresh(); addAcc(w, 'NH', '30000000');
    E(w, `(function(){const l={id:'L',name:'Cũ',lender:'',principal:12000000,interestRate:0,rateUnit:'year',startDate:'2026-06-10',termMonths:12,calcMode:'pmt',monthlyPayment:1000000,disbursedAccountId:''};state.loans.push(l);state.installments.push(...generateInstallmentsForLoan(l,0));switchTab('loans')})()`);
    click(w, '7 kỳ quá hạn'); click(w, 'Đánh dấu đã trả'); ok(J(w, 'state.installments.filter(i=>i.paid).length') === 7 && E(w, 'state.accounts[0].balance') === 30000000, 'đánh dấu 7 kỳ một lần, không trừ ví'); w.close();
  },
  async 'K17 sửa số tiền và ngày trả các kỳ vay'() {
    const w = await fresh(); addAcc(w, 'NH', '30000000');
    E(w, `(function(){const l={id:'L',name:'Nhà',lender:'VCB',principal:12000000,interestRate:12,rateUnit:'year',startDate:'2026-11-30',termMonths:12,calcMode:'pmt',monthlyPayment:1066185,disbursedAccountId:''};state.loans.push(l);state.installments.push(...generateInstallmentsForLoan(l,1));switchTab('loans')})()`);
    const I = () => J(w, `state.installments.map(i=>[i.amount,i.dueDate,i.paid])`), i0 = I();
    w.openEditLoanModal('L'); type(w, 'led-amt', '1200000'); set(w, 'led-day', '31'); click(w, 'Lưu thay đổi'); let a = I();
    ok(a[0].join() === i0[0].join(), 'kỳ đã trả giữ nguyên'); ok(a.slice(1).every(x => x[0] === 1200000), 'các kỳ còn lại đổi số tiền');
    ok(a[1][1] === '2026-12-31' && a[3][1] === '2027-02-28' && a[4][1] === '2027-03-31', 'ngày 31 tự lùi ở tháng ngắn', a.map(x => x[1]));
    w.openEditLoanModal('L'); set(w, 'led-from', '5'); type(w, 'led-amt', '900000'); click(w, 'Xem và sửa riêng từng kỳ');
    const rows = w.document.querySelectorAll('.led-row'); ok(rows.length === 11, 'hiện đủ 11 kỳ'); type(w, rows[2].querySelector('[data-money]'), '2500000'); set(w, 'led-amt', '900000');
    const d = w.document.querySelectorAll('.led-row')[2].querySelector('input[type=date]'); d.value = '2027-03-02'; d.dispatchEvent(new w.Event('change', { bubbles: true }));
    ok($(w, 'led-sum').textContent.includes('Đổi 7 kỳ'), 'tóm tắt trước khi lưu', $(w, 'led-sum').textContent); click(w, 'Lưu thay đổi'); a = I();
    ok(a[3][0] === 2500000 && a[3][1] === '2027-03-02' && a[2][0] === 1200000 && a[6][0] === 900000, 'sửa riêng một kỳ và sửa từ kỳ 7 trở đi', a);
    w.openEditLoanModal('L'); set(w, 'led-amt', '5000000'); w.closeModal(); ok(JSON.stringify(I()) === JSON.stringify(a), 'đóng không lưu: không đổi gì');
    w.openEditLoanModal('L'); set(w, 'led-method', 'equal'); click(w, 'Lưu thay đổi'); ok(I()[1][0] === 1110000 && I()[11][0] === 1010000 && I()[0][0] === 1066185, 'đổi cách tính, giữ kỳ đã trả', I().map(x => x[0]));
    w.openEditLoanModal('L'); click(w, 'Xem và sửa riêng từng kỳ'); type(w, w.document.querySelector('.led-row [data-money]'), ''); click(w, 'Lưu thay đổi'); ok(I()[1][0] === 1110000 && modal(w).includes('Sửa khoản vay'), 'để trống số tiền một kỳ: không cho lưu');
    w.closeModal(); const id = E(w, 'state.installments[4].id'); w.openEditInstallmentModal(id); type(w, 'inst-amount', '777000'); set(w, 'inst-date', '2027-03-05'); $(w, 'inst-rest').checked = true; click(w, 'Lưu thay đổi'); a = I();
    ok(a[4][0] === 777000 && a[11][0] === 777000 && a[5][1] === '2027-04-05' && a[3][0] !== 777000, 'sửa ở Lịch trả, áp dụng cho các kỳ sau', a); w.close();
  },
  async 'K18 sổ tiết kiệm có kỳ hạn'() {
    const w = await fresh(); addAcc(w, 'NH', '200000000');
    ok(J(w, `calculateTermDeposit(1e8,5.5,'year',12,'month','compound','2026-12-01').interest`) === 5500000, 'kỳ hạn 12 tháng không nhập lãi mỗi tháng'); ok(J(w, `calculateTermDeposit(1e8,5.5,'year',6,'month','simple','2026-12-01').interest`) === Math.round(1e8 * .055 * 182 / 365), 'tính theo số ngày / 365');
    E(w, `state.savings.push(normalizeState({savings:[{id:'d',name:'Sổ',kind:'deposit',principal:100000000,interestRate:5.5,termValue:12,termUnit:'month',startDate:'2026-12-01',calcMethod:'simple'}]}).savings[0]);state.savings.push(normalizeState({savings:[{id:'c',name:'Tái tục',kind:'deposit',principal:100000000,interestRate:5,termValue:1,termUnit:'month',startDate:'2026-10-01',calcMethod:'compound'}]}).savings[0])`);
    w.openSettleSavingModal('d'); ok($(w, 'settle-amount').value === '100.003.836', 'rút sau 14 ngày: chỉ lãi không kỳ hạn', $(w, 'settle-amount').value); type(w, 'settle-rate', '0,5'); ok($(w, 'settle-amount').value === '100.019.178', 'đổi lãi không kỳ hạn thì tính lại', $(w, 'settle-amount').value);
    const c = J(w, `depositState(state.savings[1])`); ok(c.rolled === 2 && c.maturity === '2027-01-01' && c.current > 100800000 && c.current < 100850000, 'sổ tái tục đã lăn 2 kỳ', c);
    w.__t = new Date('2027-12-01T09:00:00').getTime(); w.openSettleSavingModal('d'); ok($(w, 'settle-amount').value === '105.500.000' && !$(w, 'settle-rate'), 'đúng ngày đáo hạn: đủ lãi'); w.close();
  },
  async 'K19 hoàn tiền vào thẻ đã trả hết'() {
    const w = await fresh(); addAcc(w, 'NH', '10000000'); addAcc(w, 'Thẻ', '0', 'Credit');
    const [a, c] = J(w, 'state.accounts.map(a=>a.id)'); E(w, `state.installments.push({id:'i',kind:'sub',sourceId:'x',name:'X',periodNumber:1,totalPeriods:null,dueDate:'2026-12-05',amount:3000000,paid:false,accountId:''})`);
    w.toggleInstallmentPaid('i'); set(w, 'pay-account-id', c); w.confirmPayInstallment(nop, 'i'); w.openTransferModal(); set(w, 'tf-from', a); set(w, 'tf-to', c); type(w, 'tf-amount', '3000000'); w.saveTransfer(nop); w.revertInstallmentPaid('i', true);
    ok(J(w, 'totalAssetsNow()-totalCreditDebtNow()') === 10000000, 'không mất 3 triệu'); w.switchTab('accounts'); ok($(w, 'app-content').textContent.includes('Tiền dư'), 'thẻ hiện tiền dư'); w.close();
  },
  async 'K20 app nằm nền qua tháng mới'() {
    const w = await fresh({ at: '2026-12-30T09:00:00' }); addAcc(w, 'NH', '1000000'); w.openFixedIncomeModal(); type(w, 'fi-amount', '20000000'); set(w, 'fi-start', '2026-12-05'); click(w, 'Lưu & Tự động'); w.switchTab('dashboard');
    show(w, true); w.__t = new Date('2027-01-06T09:00:00').getTime(); show(w, false);
    ok(J(w, 'state.incomes.map(i=>i.date)').join() === '2026-12-05,2027-01-05', 'lương tháng 1 tự sinh'); ok($(w, 'header-subtitle').textContent === 'Tháng 01/2027', 'màn hình sang tháng mới'); w.close();
  },
  async 'K21 file nhập có gắn mã'() {
    const w = await fresh(); const bad = { accounts: [{ id: 'a', name: 'x', type: '<img src=x onerror="window.__xss=1">', balance: 1, updatedAt: '<img src=x onerror="window.__xss=1">' }], loans: [], installments: [{ id: 'i', kind: 'sub', dueDate: '2026-12-05', amount: 1, periodNumber: '<b>1</b>', totalPeriods: '<img src=x onerror="window.__xss=1">' }] };
    ok(!J(w, `validateImportData(${JSON.stringify(bad)})`).ok, 'loại tài khoản lạ bị từ chối'); E(w, `state=normalizeState(${JSON.stringify(bad)});['accounts','schedule','dashboard'].forEach(switchTab);openReconcileModal()`);
    ok(!w.document.querySelector('img'), 'dữ liệu đã lưu sẵn cũng không chạy được mã'); const good = J(w, 'normalizeState(buildSampleData())'); ok(J(w, `validateImportData(${JSON.stringify(good)})`).ok, 'file do app xuất vẫn nhập được'); w.close();
  },
  async 'K22 khóa PIN'() {
    let w = await fresh(); addAcc(w, 'Bí mật', '5000000'); E(w, `saveBackupSnapshot(JSON.parse(JSON.stringify(state)),'x')`);
    w.openLockModal(); $(w, 'lock-new').value = '1357'; $(w, 'lock-confirm').value = '1357'; await w.saveLock(nop);
    const keep = () => { const o = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); o[k] = w.localStorage.getItem(k); } return o; };
    let ls = keep(); w.close(); w = await boot({ ls }); for (let i = 0; i < 4; i++) for (const k of '0000') await w.lockPress(k);
    ls = keep(); w.close(); w = await boot({ ls }); for (const k of '0000') await w.lockPress(k); ok($(w, 'lock-msg').textContent.includes('chờ'), 'mở lại app vẫn nhớ 4 lần sai', $(w, 'lock-msg').textContent);
    click(w, 'Quên PIN?'); click(w, 'Xóa dữ liệu trên máy này'); ok($(w, 'lock-screen') && J(w, 'state.accounts.length') === 1, 'bấm một lần chưa xóa'); click(w, 'Bấm lần nữa'); await sleep(60);
    ok(!$(w, 'lock-screen') && J(w, 'state.accounts.length') === 0 && J(w, 'listBackups().length') === 0, 'quên PIN: xóa sạch cả bản sao, không lộ dữ liệu'); w.close();
  },
  async 'K23 báo bản mới trên Android'() {
    const cap = { isNativePlatform: () => true, Plugins: {} }; let calls = 0; const rel = n => async u => { calls++; return { ok: true, json: async () => ({ tag_name: 'v1.0.' + n, assets: [{ name: 'tai-chinh.apk', browser_download_url: String(u).replace('api.github.com/repos', 'github.com').replace('/latest', `/download/v1.0.${n}/tai-chinh.apk`) }] }) }; };
    const go = async (o) => { const w = await boot({ capacitor: cap, ls: { [KEY]: EMPTY, [GUIDE]: '1' }, ...o }); E(w, `Store.useTemporary();hideRecovery()`); await w.startApp(); await sleep(40); return w; };
    let w = await go({ n: 23, fetch: rel(24) }); ok($(w, 'app-content').textContent.includes('Có bản mới 1.0.24'), 'có bản cao hơn: hiện thanh báo'); w.hideUpdate(); ok(!$(w, 'app-content').textContent.includes('Có bản mới'), 'bấm ẩn: thôi nhắc bản đó'); w.openBackupModal(); ok(modal(w).includes('Phiên bản 1.0.23') && modal(w).includes('Tải bản 1.0.24'), 'vẫn tải được trong Sao lưu'); w.close();
    w = await go({ n: 24, fetch: rel(24) }); ok(!$(w, 'app-content').textContent.includes('Có bản mới'), 'cùng bản: im lặng'); w.fetch = rel(25); w.__t += 700000; show(w, true); show(w, false); await sleep(40); ok($(w, 'app-content').textContent.includes('1.0.25'), 'quay lại app thì kiểm lại'); w.close();
    calls = 0; w = await go({ n: 23, thu: true, fetch: rel(99) }); ok(calls === 0, 'bản thử không báo bản chính'); w.close(); w = await go({ n: 23 }); ok($(w, 'app-content').innerHTML.length > 500, 'mất mạng: app vẫn chạy'); w.close();
  },
  async 'K24 số nhỏ bất thường từ bản cũ'() {
    const st = { accounts: [{ id: 'x1', name: 'VCB', type: 'Ngân hàng', balance: 1.5 }, { id: 'x2', name: 'Ví', type: 'Tiền mặt', balance: 0 }], loans: [], installments: [] };
    const w = await boot({ ls: { [KEY]: JSON.stringify(st), [GUIDE]: '1' } }); ok(modal(w).includes('VCB') && !modal(w).includes('Ví '), 'liệt kê đúng khoản nghi sai'); ok(E(w, 'state.accounts[0].balance') === 1.5, 'không tự đổi'); w.close();
  },
  async 'K25 nâng cấp cơ sở dữ liệu Android'() {
    const db = new DatabaseSync(':memory:'); const p = { async createConnection() {}, async open() {}, async execute({ statements }) { db.exec(statements); return {}; }, async query({ statement, values }) { return { values: db.prepare(statement).all(...(values || [])) }; }, async run({ statement, values }) { db.prepare(statement).run(...(values || [])); return {}; }, async executeSet({ set }) { for (const s of set) db.prepare(s.statement).run(...s.values); return {}; } };
    db.exec(`CREATE TABLE meta(key TEXT PRIMARY KEY,value TEXT);INSERT INTO meta VALUES('initialized','1');CREATE TABLE savings(id TEXT PRIMARY KEY NOT NULL,pos INTEGER NOT NULL DEFAULT 0,name TEXT,kind TEXT,mode TEXT,monthly_amount REAL,target_amount REAL,term_months INT,start_date TEXT);INSERT INTO savings(id,name,kind,monthly_amount,term_months,start_date) VALUES('s','Quỹ cũ','recurring',2000000,3,'2026-10-05')`);
    const cap = { isNativePlatform: () => true, Plugins: { CapacitorSQLite: p } }; let w = await boot({ capacitor: cap, wait: 300 }); ok(E(w, 'state.savings[0].name') === 'Quỹ cũ' && E(w, 'state.savings[0].withdrawn') === 0, 'cột mới được thêm, dữ liệu cũ còn');
    E(w, `state.savings[0].withdrawn=700000;saveState()`); await w.eval('flushState()'); w.close(); w = await boot({ capacitor: cap, wait: 300 }); ok(E(w, 'state.savings[0].withdrawn') === 700000, 'lưu và đọc lại được'); w.close();
  }
};
(async () => {
  for (const [name, fn] of Object.entries(CASES)) { console.log(name); try { await fn(); } catch (e) { fail++; console.log('  ✘ FAIL:', name, 'dừng giữa chừng:', String(e && e.stack || e).slice(0, 400)); } }
  if (errors.length) { fail++; console.log('  ✘ FAIL: lỗi JS', errors.slice(0, 5).join(' | ')); }
  console.log(`\nKẾT QUẢ KỊCH BẢN: ${pass} đạt, ${fail} lỗi`);
  process.exit(fail ? 1 : 0);
})();
