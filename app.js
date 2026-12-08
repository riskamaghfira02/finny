/* Catat Uang Yuk — aplikasi pencatat keuangan pribadi (PWA, data tersimpan di perangkat) */
(() => {
  'use strict';

  // ================= Utils =================
  const $ = (s, el = document) => el.querySelector(s);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rp = n => (n < 0 ? '-' : '') + 'Rp ' + Math.round(Math.abs(n || 0)).toLocaleString('id-ID');
  const rpShort = n => {
    const a = Math.abs(n || 0), s = n < 0 ? '-' : '';
    if (a >= 1e9) return s + 'Rp ' + (a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' M';
    if (a >= 1e6) return s + 'Rp ' + (a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' jt';
    return rp(n);
  };
  const gr = n => (n || 0).toLocaleString('id-ID', { maximumFractionDigits: 4 }) + ' gr';
  const pad = n => String(n).padStart(2, '0');
  const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayStr = () => dstr(new Date());
  const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const fmtDate = s => {
    if (!s) return '-';
    if (s.startsWith('0000')) return 'Saldo awal';
    const [y, m, d] = s.split('-'); return `${+d} ${BULAN[+m - 1].slice(0, 3)} ${y}`;
  };
  const sum = (arr, f = x => x) => arr.reduce((a, x) => a + (Number(f(x)) || 0), 0);
  const parseNum = v => Number(String(v).replace(/[^\d]/g, '')) || 0;
  const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
  const isInit = s => !s || s.startsWith('0000');

  // ================= Data =================
  const KEY = 'catatUangYuk.v1';
  const defaults = () => ({
    v: 2,
    settings: { name: '', salary: 0, payday: 1, goldPrice: 1500000, lastWallet: '' },
    incomes: [],   // {id, date, type, source, amount, walletId}
    bills: [],     // pengeluaran wajib {id, name, amount, dueDay}
    billPaid: {},  // {periodKey: {billId: {date, amount, walletId}}}
    expenses: [],  // {id, date, name, category, amount, walletId}
    debts: [],     // {id, kind, person, desc, amount, date, due, walletId, payments:[{id,date,amount,walletId}]}
    wallets: [],   // dompet {id, name, kind:'tunai'|'bank'|'ewallet', initial}
    transfers: [], // pindah saldo antar dompet {id, date, from, to, amount, note}
    assets: [],    // aset/tabungan {id, name, kind, platform, note, value|null, valueDate, txs:[{id,date,amount,cost,grams,walletId,note}]}
  });

  function migrate(d) {
    if (d.v >= 2) return d;
    d.wallets = d.wallets || []; d.transfers = d.transfers || []; d.assets = d.assets || [];
    (d.cash || []).forEach(c => d.assets.push({ id: c.id, name: c.name, kind: 'tabungan', platform: '', note: c.note || '', value: null, txs: c.txs || [] }));
    const golds = (d.gold || []).filter(g => !g.sold);
    if (golds.length) d.assets.push({
      id: uid(), name: 'Emas', kind: 'emas', platform: '', note: '', value: null,
      txs: golds.map(g => ({ id: g.id, date: g.date, amount: g.buyPrice, grams: g.grams, note: g.name || '' })),
    });
    delete d.cash; delete d.gold;
    if (d.settings && !d.settings.salary) d.settings.payday = 1;
    d.v = 2;
    return d;
  }

  let db = load();
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaults();
      const d = migrate(JSON.parse(raw));
      const base = defaults();
      return { ...base, ...d, settings: { ...base.settings, ...(d.settings || {}) } };
    } catch (e) { return defaults(); }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }

  // ================= Periode gajian =================
  // Satu periode dimulai pada tanggal gajian dan berakhir sehari sebelum tanggal gajian berikutnya.
  // Kunci periode = 'YYYY-MM' dari bulan tempat periode dimulai. Gajian tgl 1 = bulan kalender biasa.
  const payday = () => Math.max(1, Math.min(31, Math.round(db.settings.payday || 1)));
  const dim = (y, m) => new Date(y, m, 0).getDate();
  const startDay = (y, m) => Math.min(payday(), dim(y, m));
  const addMonth = (key, n) => {
    let [y, m] = key.split('-').map(Number); m += n;
    while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; }
    return `${y}-${pad(m)}`;
  };
  function periodOf(dateStr) {
    if (isInit(dateStr)) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const key = `${y}-${pad(m)}`;
    return d >= startDay(y, m) ? key : addMonth(key, -1);
  }
  function periodRange(key) {
    const [y, m] = key.split('-').map(Number);
    const start = `${key}-${pad(startDay(y, m))}`;
    const [y2, m2] = addMonth(key, 1).split('-').map(Number);
    const end = dstr(new Date(y2, m2 - 1, startDay(y2, m2) - 1));
    return { start, end };
  }
  function periodLabel(key) {
    const [y, m] = key.split('-').map(Number);
    if (payday() === 1) return `${BULAN[m - 1]} ${y}`;
    const { start, end } = periodRange(key);
    const [sy, sm, sd] = start.split('-').map(Number), [ey, em, ed] = end.split('-').map(Number);
    const sb = BULAN[sm - 1].slice(0, 3), eb = BULAN[em - 1].slice(0, 3);
    return sy === ey ? `${sd} ${sb} – ${ed} ${eb} ${ey}` : `${sd} ${sb} ${sy} – ${ed} ${eb} ${ey}`;
  }
  const inPeriod = (dateStr, key) => periodOf(dateStr) === key;
  // Tanggal jatuh tempo sebuah tagihan (tgl X) di dalam periode
  function dueDateIn(key, dueDay) {
    const [y, m] = key.split('-').map(Number);
    if (dueDay >= startDay(y, m)) return `${key}-${pad(Math.min(dueDay, dim(y, m)))}`;
    const nk = addMonth(key, 1); const [y2, m2] = nk.split('-').map(Number);
    return `${nk}-${pad(Math.min(dueDay, dim(y2, m2)))}`;
  }

  let curP = periodOf(todayStr());
  let page = 'home';
  let debtTab = 'utang';
  let saveTab = 'dompet';
  const isCurrentP = () => curP === periodOf(todayStr());
  const defDate = () => isCurrentP() ? todayStr() : periodRange(curP).start;

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2200);
  }

  // ================= Master data =================
  const WALLET_KINDS = [['tunai', '💵 Uang tunai'], ['bank', '🏦 Rekening bank'], ['ewallet', '📱 E-wallet']];
  const ASSET_KINDS = [
    ['tabungan', '🏦 Tabungan bank'], ['deposito', '🔒 Deposito'], ['reksadana', '📈 Reksa dana'],
    ['emas', '🥇 Emas'], ['saham', '📊 Saham'], ['sbn', '📜 SBN / Obligasi'], ['kripto', '🪙 Kripto'], ['lain', '💼 Lainnya'],
  ];
  const kindIcon = (list, k) => (list.find(x => x[0] === k)?.[1] || '💼').split(' ')[0];
  const kindName = (list, k) => (list.find(x => x[0] === k)?.[1] || 'Lainnya').split(' ').slice(1).join(' ');
  const walletName = id => db.wallets.find(w => w.id === id)?.name || '';
  const CATS = [['makan', '🍽️ Makan & minum'], ['transport', '🛵 Transportasi'], ['belanja', '🛒 Belanja'], ['kesehatan', '💊 Kesehatan'], ['hiburan', '🎬 Hiburan'], ['pendidikan', '📚 Pendidikan'], ['sosial', '🎁 Sosial / sedekah'], ['lain', '📦 Lainnya']];
  const catIcon = c => kindIcon(CATS, c);
  const catName = c => kindName(CATS, c);
  const INCOME_TYPES = [['gaji', 'Gaji'], ['bonus', 'Bonus / THR'], ['lain', 'Lainnya']];

  // ================= Semua transaksi =================
  // amt: efek ke uang (+ masuk, − keluar). flow=true dihitung di arus kas periode.
  function allTx() {
    const rows = [];
    db.incomes.forEach(i => rows.push({ date: i.date, t: i.source || 'Pemasukan', ic: i.type === 'gaji' ? '💼' : '💰', amt: i.amount, w: i.walletId, flow: true, cat: 'income' }));
    db.expenses.forEach(e => rows.push({ date: e.date, t: e.name, ic: catIcon(e.category), amt: -e.amount, w: e.walletId, flow: true, cat: 'other' }));
    Object.values(db.billPaid).forEach(map => Object.entries(map).forEach(([id, p]) => {
      rows.push({ date: p.date, t: (db.bills.find(b => b.id === id)?.name || 'Tagihan') + ' (wajib)', ic: '📋', amt: -p.amount, w: p.walletId, flow: true, cat: 'bill' });
    }));
    db.debts.forEach(d => {
      const ut = d.kind === 'utang';
      rows.push({ date: d.date, t: ut ? `Pinjam dari ${d.person}` : `Meminjamkan ke ${d.person}`, ic: '🤝', amt: ut ? d.amount : -d.amount, w: d.walletId, flow: false, cat: 'principal' });
      d.payments.forEach(p => rows.push({ date: p.date, t: ut ? `Bayar utang ke ${d.person}` : `Terima piutang dari ${d.person}`, ic: '🤝', amt: ut ? -p.amount : p.amount, w: p.walletId, flow: true, cat: ut ? 'debtOut' : 'debtIn' }));
    });
    db.assets.forEach(a => a.txs.forEach(t => {
      if (isInit(t.date)) return;
      rows.push({ date: t.date, t: (t.amount >= 0 ? 'Setor ke ' : 'Tarik dari ') + a.name + (t.grams ? ` (${gr(Math.abs(t.grams))})` : ''), ic: kindIcon(ASSET_KINDS, a.kind), amt: -t.amount, w: t.walletId, flow: true, cat: 'saved' });
    }));
    db.transfers.forEach(tr => {
      rows.push({ date: tr.date, t: `Pindah ke ${walletName(tr.to) || '?'}`, ic: '🔁', amt: -tr.amount, w: tr.from, flow: false, cat: 'transfer' });
      rows.push({ date: tr.date, t: `Pindah dari ${walletName(tr.from) || '?'}`, ic: '🔁', amt: tr.amount, w: tr.to, flow: false, cat: 'transfer' });
    });
    return rows;
  }

  // ================= Kalkulasi =================
  const paidOf = key => db.billPaid[key] || {};
  const debtPaid = d => sum(d.payments, p => p.amount);
  const debtLeft = d => Math.max(0, d.amount - debtPaid(d));
  const walletBalance = (w, txs = allTx()) => (w.initial || 0) + sum(txs.filter(x => x.w === w.id), x => x.amt);
  const assetModal = a => sum(a.txs, t => t.cost ?? t.amount);
  const assetGrams = a => sum(a.txs, t => t.grams || 0);
  const assetValue = a => a.kind === 'emas' ? assetGrams(a) * (db.settings.goldPrice || 0) : (a.value ?? assetModal(a));

  function periodSummary(key) {
    const tx = allTx().filter(x => x.flow && inPeriod(x.date, key));
    const by = c => sum(tx.filter(x => x.cat === c), x => Math.abs(x.amt));
    const paid = paidOf(key);
    const income = by('income'), billsPaid = by('bill'), other = by('other'), debtOut = by('debtOut'), debtIn = by('debtIn');
    const saved = -sum(tx.filter(x => x.cat === 'saved'), x => x.amt);
    const billsTotal = sum(db.bills, b => b.amount);
    const billsUnpaid = sum(db.bills.filter(b => !paid[b.id]), b => b.amount);
    const left = income + debtIn - billsPaid - other - debtOut - saved;
    return { income, billsPaid, billsTotal, billsUnpaid, other, debtOut, debtIn, saved, left };
  }
  function totals() {
    const txs = allTx();
    const wallets = sum(db.wallets, w => walletBalance(w, txs));
    const assets = sum(db.assets, assetValue);
    const modal = sum(db.assets, assetModal);
    const grams = sum(db.assets.filter(a => a.kind === 'emas'), assetGrams);
    const utang = sum(db.debts.filter(d => d.kind === 'utang'), debtLeft);
    const piutang = sum(db.debts.filter(d => d.kind === 'piutang'), debtLeft);
    return { wallets, assets, modal, grams, utang, piutang, net: wallets + assets + piutang - utang };
  }

  // ================= Bottom sheet / form =================
  function openSheet(html, onMount) {
    const sheet = $('#sheet');
    sheet.innerHTML = '<div class="grab"></div>' + html;
    $('#sheetBackdrop').hidden = false;
    document.body.style.overflow = 'hidden';
    sheet.scrollTop = 0;
    onMount && onMount(sheet);
  }
  function closeSheet() { $('#sheetBackdrop').hidden = true; document.body.style.overflow = ''; }
  $('#sheetBackdrop').addEventListener('click', e => { if (e.target.id === 'sheetBackdrop') closeSheet(); });

  const walletOptions = () => db.wallets.length
    ? [['', '— Tidak pakai dompet —'], ...db.wallets.map(w => [w.id, `${kindIcon(WALLET_KINDS, w.kind)} ${w.name}`])]
    : [['', '— Belum ada dompet —']];
  const defWallet = () => db.wallets.some(w => w.id === db.settings.lastWallet) ? db.settings.lastWallet : (db.wallets[0]?.id || '');
  const walletField = (value, label = 'Dompet') => ({
    key: 'walletId', label, type: 'select', options: walletOptions(), value: value ?? defWallet(),
    hint: db.wallets.length ? '' : 'Tambah dompet di menu <b>Simpanan → Dompet</b> agar saldo terlacak.',
  });

  /**
   * fields: [{key,label,type:'text'|'money'|'number'|'date'|'select', value, options, required, hint, step, half, placeholder, show:{key,values}}]
   */
  function openForm({ title, fields, submitText = 'Simpan', onSubmit, onDelete, deleteText = 'Hapus', extraHtml = '' }) {
    const renderField = f => {
      const v = f.value ?? '';
      let input;
      if (f.type === 'select') {
        input = `<select name="${f.key}">${f.options.map(([ov, ol]) => `<option value="${esc(ov)}" ${String(ov) === String(v) ? 'selected' : ''}>${esc(ol)}</option>`).join('')}</select>`;
      } else if (f.type === 'money') {
        input = `<input name="${f.key}" inputmode="numeric" autocomplete="off" data-money value="${v ? Number(v).toLocaleString('id-ID') : ''}" placeholder="0">`;
      } else {
        input = `<input name="${f.key}" type="${f.type || 'text'}" ${f.step ? `step="${f.step}"` : ''} ${f.type === 'number' ? 'inputmode="decimal"' : ''} value="${esc(v)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ''}>`;
      }
      return `<div class="field" data-f="${f.key}">
        <label>${esc(f.label)}</label>${input}${f.hint ? `<div class="hint">${f.hint}</div>` : ''}</div>`;
    };
    let body = '', buf = [];
    fields.forEach(f => {
      if (f.half) { buf.push(f); if (buf.length === 2) { body += `<div class="field-row">${buf.map(renderField).join('')}</div>`; buf = []; } }
      else { if (buf.length) { body += buf.map(renderField).join(''); buf = []; } body += renderField(f); }
    });
    if (buf.length) body += buf.map(renderField).join('');

    openSheet(`
      <h3>${esc(title)}</h3>
      <form id="sheetForm" novalidate>
        ${extraHtml}${body}
        <div class="btn-row">
          ${onDelete ? `<button type="button" class="btn danger" id="btnDel">${esc(deleteText)}</button>` : ''}
          <button type="submit" class="btn">${esc(submitText)}</button>
        </div>
      </form>`, sheet => {
      const form = $('#sheetForm', sheet);
      sheet.querySelectorAll('[data-money]').forEach(inp => inp.addEventListener('input', () => {
        const n = parseNum(inp.value); inp.value = n ? n.toLocaleString('id-ID') : '';
      }));
      const visible = f => !f.show || f.show.values.includes(form.elements[f.show.key].value);
      const applyShow = () => fields.forEach(f => { if (f.show) $(`[data-f="${f.key}"]`, form).hidden = !visible(f); });
      form.addEventListener('change', applyShow); applyShow();

      form.addEventListener('submit', e => {
        e.preventDefault();
        const vals = {};
        for (const f of fields) {
          const el = form.elements[f.key];
          let v = el.value.trim();
          if (f.type === 'money') v = parseNum(v);
          else if (f.type === 'number') v = parseFloat(v.replace(',', '.')) || 0;
          if (f.required && visible(f) && (v === '' || v === 0)) { el.focus(); toast(`${f.label} wajib diisi`); return; }
          vals[f.key] = v;
        }
        if (onSubmit(vals) === false) return;
        if (vals.walletId) db.settings.lastWallet = vals.walletId;
        save(); closeSheet(); render();
      });
      if (onDelete) $('#btnDel', sheet).addEventListener('click', () => {
        if (!confirm('Yakin ingin menghapus data ini?')) return;
        onDelete(); save(); closeSheet(); render(); toast('Data dihapus');
      });
    });
  }

  // ================= Render =================
  const app = $('#app');
  function render() {
    document.querySelectorAll('.bottom-nav button').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    $('#monthNav').hidden = !['home', 'masuk', 'keluar'].includes(page);
    $('#monthLabel').textContent = periodLabel(curP);
    $('#monthSub').textContent = payday() === 1 ? '' : `Periode gajian · tgl ${payday()}`;
    const n = db.settings.name, h = new Date().getHours();
    const sapa = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 19 ? 'Selamat sore' : 'Selamat malam';
    $('#greeting').textContent = `${sapa}${n ? ', ' + n : ''} 👋`;
    ({ home: renderHome, masuk: renderIncome, keluar: renderExpense, utang: renderDebt, simpanan: renderSavings, settings: renderSettings })[page]();
  }
  const go = p => { page = p; render(); window.scrollTo(0, 0); };

  function txRow(r, showWallet = true) {
    const wn = showWallet && r.w ? walletName(r.w) : '';
    return `<div class="item"><div class="ic">${r.ic}</div><div class="main"><div class="t">${esc(r.t)}</div><div class="s">${fmtDate(r.date)}${wn ? ' · ' + esc(wn) : ''}</div></div>
      <div class="amt ${r.amt >= 0 ? 'pos' : 'neg'}">${r.amt >= 0 ? '+' : '−'}${rp(Math.abs(r.amt))}</div></div>`;
  }

  // ---------- Beranda ----------
  function renderHome() {
    const s = periodSummary(curP);
    const T = totals();
    const outTotal = s.billsPaid + s.other + s.debtOut + s.saved;
    const base = Math.max(s.income + s.debtIn, outTotal, 1);
    const seg = [['Wajib', s.billsPaid, '#0f766e'], ['Lain-lain', s.other, '#f59e0b'], ['Bayar utang', s.debtOut, '#ef4444'], ['Ditabung/investasi', s.saved, '#3b82f6']];
    const cur = isCurrentP();
    const alerts = [];
    if (cur && db.settings.salary > 0 && !db.incomes.some(i => i.type === 'gaji' && inPeriod(i.date, curP))) {
      alerts.push(`<div class="alert info"><span>💰</span><div style="flex:1">Gaji periode ini belum dicatat (${rp(db.settings.salary)}, gajian tgl ${payday()}).<div class="btn-row"><button class="btn sm" data-act="quick-salary">Catat gaji sekarang</button></div></div></div>`);
    }
    if (cur) {
      const paid = paidOf(curP), today = todayStr();
      const soon = db.bills.filter(b => !paid[b.id] && b.dueDay && daysBetween(today, dueDateIn(curP, b.dueDay)) <= 3);
      if (soon.length) alerts.push(`<div class="alert"><span>⏰</span><div>Tagihan wajib segera/lewat jatuh tempo: <b>${soon.map(b => `${esc(b.name)} (${fmtDate(dueDateIn(curP, b.dueDay))})`).join(', ')}</b></div></div>`);
    }
    const dueDebts = db.debts.filter(d => debtLeft(d) > 0 && d.due && daysBetween(todayStr(), d.due) <= 7);
    if (dueDebts.length) alerts.push(`<div class="alert"><span>📌</span><div>Jatuh tempo ≤ 7 hari: <b>${dueDebts.map(d => `${d.kind === 'utang' ? 'Utang ke' : 'Piutang dari'} ${esc(d.person)} (${fmtDate(d.due)})`).join(', ')}</b></div></div>`);

    const recent = allTx().filter(x => x.flow && inPeriod(x.date, curP)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);

    app.innerHTML = `
      <div class="hero">
        <div class="label">Sisa uang periode ini</div>
        <div class="big">${rp(s.left)}</div>
        <div class="row">
          <div><div class="k">Pemasukan</div><div class="v">${rpShort(s.income + s.debtIn)}</div></div>
          <div><div class="k">Pengeluaran</div><div class="v">${rpShort(outTotal)}</div></div>
        </div>
      </div>
      ${alerts.join('')}

      <div class="section-title">Ke mana uangku periode ini?</div>
      <div class="card">
        <div class="alloc">${seg.map(([, v, c]) => v > 0 ? `<div style="width:${(v / base * 100).toFixed(2)}%;background:${c}"></div>` : '').join('')}</div>
        <div class="legend">${seg.map(([l, v, c]) => `<span><i class="dot" style="background:${c}"></i>${l} ${rpShort(v)}</span>`).join('')}<span><i class="dot" style="background:#e2e8f0"></i>Sisa ${rpShort(Math.max(0, s.left))}</span></div>
        <div class="kv" style="margin-top:10px"><span>Pengeluaran wajib terbayar</span><b>${rp(s.billsPaid)} <span class="muted" style="font-weight:500">/ ${rp(s.billsTotal)}</span></b></div>
        <div class="kv"><span>Wajib belum dibayar</span><b class="${s.billsUnpaid ? 'neg' : 'pos'}">${rp(s.billsUnpaid)}</b></div>
        <div class="kv"><span>Perkiraan sisa setelah semua wajib</span><b class="${s.left - s.billsUnpaid < 0 ? 'neg' : ''}">${rp(s.left - s.billsUnpaid)}</b></div>
      </div>

      <div class="section-title">Kekayaan bersih <small>semua waktu</small></div>
      <div class="card" style="margin-bottom:10px">
        <div class="muted" style="font-size:13px">Dompet + aset + piutang − utang</div>
        <div style="font-size:24px;font-weight:800" class="${T.net < 0 ? 'neg' : ''}">${rp(T.net)}</div>
      </div>
      <div class="grid g4">
        <button class="stat" data-go="simpanan|dompet"><div class="k"><i class="dot" style="background:#0f766e"></i>Saldo dompet</div><div class="v">${rpShort(T.wallets)}</div></button>
        <button class="stat" data-go="simpanan|aset"><div class="k"><i class="dot" style="background:#3b82f6"></i>Aset & tabungan</div><div class="v">${rpShort(T.assets)}</div></button>
        <button class="stat" data-go="utang|utang"><div class="k"><i class="dot" style="background:#ef4444"></i>Utang saya</div><div class="v neg">${rpShort(T.utang)}</div></button>
        <button class="stat" data-go="utang|piutang"><div class="k"><i class="dot" style="background:#10b981"></i>Piutang</div><div class="v pos">${rpShort(T.piutang)}</div></button>
      </div>

      <div class="section-title">Transaksi terakhir periode ini</div>
      <div class="list">${recent.length ? recent.map(r => txRow(r)).join('') : `<div class="empty">Belum ada transaksi di periode ini.<br>Mulai dengan mencatat gaji di menu <b>Pemasukan</b>.</div>`}</div>`;

    app.querySelector('[data-act="quick-salary"]')?.addEventListener('click', () => {
      db.incomes.push({ id: uid(), date: todayStr(), type: 'gaji', source: 'Gaji', amount: db.settings.salary, walletId: defWallet() });
      save(); render(); toast('Gaji dicatat ✔');
    });
    app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => {
      const [p, tab] = b.dataset.go.split('|');
      if (p === 'utang') debtTab = tab; else saveTab = tab;
      go(p);
    });
  }

  // ---------- Pemasukan ----------
  function renderIncome() {
    const list = db.incomes.filter(i => inPeriod(i.date, curP)).sort((a, b) => b.date.localeCompare(a.date));
    const total = sum(list, i => i.amount);
    const gaji = sum(list.filter(i => i.type === 'gaji'), i => i.amount);
    const { start, end } = periodRange(curP);
    app.innerHTML = `
      <div class="card" style="display:flex;align-items:center;gap:12px">
        <div class="ic-lg">📅</div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:700">Gajian setiap tanggal ${payday()}</div>
          <div class="muted" style="font-size:12px">Periode: ${fmtDate(start)} – ${fmtDate(end)}</div>
        </div>
        <button class="btn sm ghost" id="editPayday">Ubah</button>
      </div>
      <div class="grid" style="margin-top:10px">
        <div class="stat"><div class="k">Total pemasukan</div><div class="v pos">${rp(total)}</div></div>
        <div class="stat"><div class="k">Dari gaji</div><div class="v">${rp(gaji)}</div></div>
      </div>
      <div class="section-title">Daftar pemasukan <small>${list.length} catatan</small></div>
      <div class="list">${list.length ? list.map(i => `
        <button class="item" data-id="${i.id}"><div class="ic">${i.type === 'gaji' ? '💼' : i.type === 'bonus' ? '🎁' : '💰'}</div>
        <div class="main"><div class="t">${esc(i.source || kindName(INCOME_TYPES, i.type))}</div><div class="s">${fmtDate(i.date)} · ${INCOME_TYPES.find(t => t[0] === i.type)?.[1] || ''}${i.walletId ? ' · ' + esc(walletName(i.walletId)) : ''}</div></div>
        <div class="amt pos">+${rp(i.amount)}</div></button>`).join('') : `<div class="empty">Belum ada pemasukan di periode ini.</div>`}</div>
      <button class="fab" id="fab" aria-label="Tambah pemasukan">+</button>`;
    $('#fab').onclick = () => incomeForm();
    $('#editPayday').onclick = paydayForm;
    app.querySelectorAll('.item[data-id]').forEach(el => el.onclick = () => incomeForm(db.incomes.find(i => i.id === el.dataset.id)));
  }
  function paydayForm() {
    openForm({
      title: 'Tanggal gajian',
      fields: [
        { key: 'payday', label: 'Saya gajian setiap tanggal', type: 'number', value: payday(), required: true, hint: 'Isi 1–31. Contoh: 27 → periode 27 Des s/d 26 Jan. Isi <b>1</b> untuk memakai bulan kalender biasa. Jika bulan itu lebih pendek, dipakai tanggal terakhirnya.' },
        { key: 'salary', label: 'Gaji bulanan (opsional)', type: 'money', value: db.settings.salary, hint: 'Untuk tombol cepat "Catat gaji".' },
      ],
      onSubmit: v => {
        const p = Math.round(v.payday);
        if (p < 1 || p > 31) { toast('Tanggal harus 1–31'); return false; }
        // pindahkan status lunas tagihan ke kunci periode yang baru tidak perlu: kunci tetap bulan mulai
        db.settings.payday = p; db.settings.salary = v.salary;
        curP = periodOf(todayStr());
        toast('Tanggal gajian disimpan ✔');
      },
    });
  }
  function incomeForm(item) {
    openForm({
      title: item ? 'Ubah pemasukan' : 'Tambah pemasukan',
      fields: [
        { key: 'type', label: 'Jenis', type: 'select', options: INCOME_TYPES, value: item?.type || 'gaji' },
        { key: 'source', label: 'Keterangan', value: item?.source || '', placeholder: 'mis. Gaji Desember' },
        { key: 'amount', label: 'Jumlah', type: 'money', value: item?.amount ?? (db.settings.salary || ''), required: true },
        { key: 'date', label: 'Tanggal', type: 'date', value: item?.date || defDate(), required: true },
        walletField(item?.walletId, 'Masuk ke dompet'),
      ],
      onSubmit: v => { if (item) Object.assign(item, v); else db.incomes.push({ id: uid(), ...v }); toast('Pemasukan disimpan ✔'); },
      onDelete: item && (() => { db.incomes = db.incomes.filter(i => i !== item); }),
    });
  }

  // ---------- Pengeluaran ----------
  function renderExpense() {
    const paid = paidOf(curP);
    const bills = db.bills.map(b => ({ b, due: b.dueDay ? dueDateIn(curP, b.dueDay) : '9999' })).sort((x, y) => x.due.localeCompare(y.due));
    const s = periodSummary(curP);
    const list = db.expenses.filter(e => inPeriod(e.date, curP)).sort((a, b) => b.date.localeCompare(a.date));
    const byCat = {};
    list.forEach(e => byCat[e.category] = (byCat[e.category] || 0) + e.amount);
    const paidCount = db.bills.filter(b => paid[b.id]).length;

    app.innerHTML = `
      <div class="grid">
        <div class="stat"><div class="k">Wajib terbayar</div><div class="v">${rp(s.billsPaid)}</div><div class="progress"><div style="width:${s.billsTotal ? Math.min(100, s.billsPaid / s.billsTotal * 100) : 0}%"></div></div></div>
        <div class="stat"><div class="k">Pengeluaran lain</div><div class="v neg">${rp(s.other)}</div></div>
      </div>

      <div class="section-title">Pengeluaran wajib <small>${paidCount}/${db.bills.length} lunas</small></div>
      <div class="list">${bills.length ? bills.map(({ b, due }) => {
        const p = paid[b.id];
        return `<div class="item">
          <button class="check ${p ? 'on' : ''}" data-toggle="${b.id}" aria-label="Tandai lunas">${p ? '✓' : ''}</button>
          <button class="main" data-bill="${b.id}" style="border:0;background:none;text-align:left;padding:0">
            <div class="t">${esc(b.name)}</div>
            <div class="s">${b.dueDay ? 'Jatuh tempo ' + fmtDate(due) : 'Tanpa tanggal'} ${p ? `· <span class="badge green">Dibayar ${fmtDate(p.date)}</span>` : ''}</div>
          </button>
          <div class="amt">${rp(p ? p.amount : b.amount)}</div></div>`;
      }).join('') : `<div class="empty">Belum ada daftar pengeluaran wajib.<br>Contoh: kos/kontrakan, listrik, internet, cicilan, BPJS, pulsa.</div>`}</div>
      <div class="btn-row"><button class="btn ghost" id="addBill">+ Tambah pengeluaran wajib</button></div>

      <div class="section-title">Pengeluaran lain <small>${list.length} catatan</small></div>
      ${Object.keys(byCat).length ? `<div class="card" style="margin-bottom:10px">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `<div class="kv"><span>${catIcon(c)} ${catName(c)}</span><b>${rp(v)}</b></div>`).join('')}</div>` : ''}
      <div class="list">${list.length ? list.map(e => `
        <button class="item" data-exp="${e.id}"><div class="ic">${catIcon(e.category)}</div>
        <div class="main"><div class="t">${esc(e.name)}</div><div class="s">${fmtDate(e.date)} · ${catName(e.category)}${e.walletId ? ' · ' + esc(walletName(e.walletId)) : ''}</div></div>
        <div class="amt neg">−${rp(e.amount)}</div></button>`).join('') : `<div class="empty">Belum ada pengeluaran lain di periode ini.</div>`}</div>
      <button class="fab" id="fab" aria-label="Tambah pengeluaran">+</button>`;

    $('#fab').onclick = () => expenseForm();
    $('#addBill').onclick = () => billForm();
    app.querySelectorAll('[data-exp]').forEach(el => el.onclick = () => expenseForm(db.expenses.find(e => e.id === el.dataset.exp)));
    app.querySelectorAll('[data-bill]').forEach(el => el.onclick = () => billForm(db.bills.find(b => b.id === el.dataset.bill)));
    app.querySelectorAll('[data-toggle]').forEach(el => el.onclick = () => {
      const b = db.bills.find(x => x.id === el.dataset.toggle);
      const cur = paidOf(curP)[b.id];
      if (cur) {
        if (!confirm(`Batalkan status lunas "${b.name}"?`)) return;
        delete db.billPaid[curP][b.id]; save(); render(); return;
      }
      openForm({
        title: `Bayar: ${b.name}`, submitText: 'Tandai lunas',
        fields: [
          { key: 'amount', label: 'Jumlah dibayar', type: 'money', value: b.amount, required: true },
          { key: 'date', label: 'Tanggal bayar', type: 'date', value: isCurrentP() ? todayStr() : (b.dueDay ? dueDateIn(curP, b.dueDay) : defDate()), required: true },
          walletField(undefined, 'Bayar dari dompet'),
        ],
        onSubmit: v => { (db.billPaid[curP] = db.billPaid[curP] || {})[b.id] = v; toast('Ditandai lunas ✔'); },
      });
    });
  }
  function billForm(b) {
    openForm({
      title: b ? 'Ubah pengeluaran wajib' : 'Pengeluaran wajib baru',
      fields: [
        { key: 'name', label: 'Nama', value: b?.name || '', required: true, placeholder: 'mis. Listrik PLN, Kos, Cicilan motor' },
        { key: 'amount', label: 'Jumlah per bulan', type: 'money', value: b?.amount || '', required: true, half: true },
        { key: 'dueDay', label: 'Tgl jatuh tempo', type: 'number', value: b?.dueDay || '', half: true, placeholder: '1-31' },
      ],
      onSubmit: v => {
        v.dueDay = Math.max(0, Math.min(31, Math.round(v.dueDay || 0)));
        if (b) Object.assign(b, v); else db.bills.push({ id: uid(), ...v });
        toast('Tersimpan ✔');
      },
      onDelete: b && (() => { db.bills = db.bills.filter(x => x !== b); if (db.billPaid[curP]) delete db.billPaid[curP][b.id]; }),
    });
  }
  function expenseForm(e) {
    openForm({
      title: e ? 'Ubah pengeluaran' : 'Tambah pengeluaran',
      fields: [
        { key: 'name', label: 'Untuk apa?', value: e?.name || '', required: true, placeholder: 'mis. Makan siang' },
        { key: 'amount', label: 'Jumlah', type: 'money', value: e?.amount || '', required: true },
        { key: 'category', label: 'Kategori', type: 'select', options: CATS, value: e?.category || 'makan', half: true },
        { key: 'date', label: 'Tanggal', type: 'date', value: e?.date || defDate(), required: true, half: true },
        walletField(e?.walletId, 'Bayar dari dompet'),
      ],
      onSubmit: v => { if (e) Object.assign(e, v); else db.expenses.push({ id: uid(), ...v }); toast('Pengeluaran disimpan ✔'); },
      onDelete: e && (() => { db.expenses = db.expenses.filter(x => x !== e); }),
    });
  }

  // ---------- Utang & Piutang ----------
  function renderDebt() {
    const T = totals();
    const isUtang = debtTab === 'utang';
    const list = db.debts.filter(d => d.kind === debtTab).sort((x, y) => (debtLeft(x) === 0) - (debtLeft(y) === 0) || (x.due || '9').localeCompare(y.due || '9'));
    app.innerHTML = `
      <div class="seg"><button data-tab="utang" class="${isUtang ? 'on' : ''}">Utang saya</button><button data-tab="piutang" class="${!isUtang ? 'on' : ''}">Piutang saya</button></div>
      <div class="grid" style="margin-top:12px">
        <div class="stat"><div class="k">Sisa utang saya</div><div class="v neg">${rp(T.utang)}</div></div>
        <div class="stat"><div class="k">Sisa piutang</div><div class="v pos">${rp(T.piutang)}</div></div>
      </div>
      <div class="section-title">${isUtang ? 'Saya meminjam dari' : 'Orang yang meminjam dari saya'} <small>${list.filter(d => debtLeft(d) > 0).length} belum lunas</small></div>
      ${list.length ? list.map(d => {
        const left = debtLeft(d), paid = debtPaid(d), pct = d.amount ? paid / d.amount * 100 : 0;
        let badge = '';
        if (left === 0) badge = '<span class="badge green">Lunas</span>';
        else if (d.due) {
          const dd = daysBetween(todayStr(), d.due);
          badge = dd < 0 ? `<span class="badge red">Telat ${-dd} hari</span>` : dd <= 7 ? `<span class="badge amber">${dd === 0 ? 'Hari ini' : dd + ' hari lagi'}</span>` : `<span class="badge">Tempo ${fmtDate(d.due)}</span>`;
        }
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start">
            <div style="min-width:0"><div style="font-weight:700">${esc(d.person)}</div>
            <div class="muted" style="font-size:12px">${esc(d.desc || '')}${d.desc ? ' · ' : ''}${fmtDate(d.date)}</div></div>
            ${badge}
          </div>
          <div style="display:flex;justify-content:space-between;margin-top:10px;font-size:13px"><span class="muted">Sisa</span><b class="${left ? (isUtang ? 'neg' : 'pos') : ''}">${rp(left)}</b></div>
          <div style="display:flex;justify-content:space-between;font-size:12px" class="muted"><span>Sudah ${isUtang ? 'dibayar' : 'diterima'} ${rp(paid)}</span><span>dari ${rp(d.amount)}</span></div>
          <div class="progress"><div style="width:${pct}%;background:${isUtang ? '#ef4444' : '#10b981'}"></div></div>
          ${d.payments.length ? `<div class="history">${d.payments.slice().sort((p, q) => q.date.localeCompare(p.date)).map(p => `<div><span>${fmtDate(p.date)}${p.walletId ? ' · ' + esc(walletName(p.walletId)) : ''}</span><span>${rp(p.amount)} <button class="btn sm danger xs" data-delpay="${d.id}|${p.id}">✕</button></span></div>`).join('')}</div>` : ''}
          <div class="btn-row">
            ${left ? `<button class="btn sm" data-pay="${d.id}">${isUtang ? 'Bayar cicilan' : 'Terima pembayaran'}</button>` : ''}
            <button class="btn sm ghost" data-edit="${d.id}">Ubah</button>
          </div>
        </div>`;
      }).join('') : `<div class="list"><div class="empty">${isUtang ? 'Tidak ada utang. Mantap! 🎉' : 'Belum ada catatan piutang.'}</div></div>`}
      <button class="fab" id="fab" aria-label="Tambah">+</button>`;

    app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { debtTab = b.dataset.tab; render(); });
    $('#fab').onclick = () => debtForm();
    app.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => debtForm(db.debts.find(d => d.id === b.dataset.edit)));
    app.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => {
      const d = db.debts.find(x => x.id === b.dataset.pay);
      const ut = d.kind === 'utang';
      openForm({
        title: (ut ? 'Bayar utang ke ' : 'Terima dari ') + d.person,
        fields: [
          { key: 'amount', label: `Jumlah (sisa ${rp(debtLeft(d))})`, type: 'money', value: debtLeft(d), required: true },
          { key: 'date', label: 'Tanggal', type: 'date', value: todayStr(), required: true },
          walletField(undefined, ut ? 'Bayar dari dompet' : 'Masuk ke dompet'),
        ],
        onSubmit: v => {
          if (v.amount > debtLeft(d)) { toast('Jumlah melebihi sisa'); return false; }
          d.payments.push({ id: uid(), ...v });
          toast(debtLeft(d) === 0 ? 'Lunas! 🎉' : 'Pembayaran dicatat ✔');
        },
      });
    });
    app.querySelectorAll('[data-delpay]').forEach(b => b.onclick = () => {
      const [did, pid] = b.dataset.delpay.split('|');
      if (!confirm('Hapus catatan pembayaran ini?')) return;
      const d = db.debts.find(x => x.id === did); d.payments = d.payments.filter(p => p.id !== pid); save(); render();
    });
  }
  function debtForm(d) {
    openForm({
      title: d ? 'Ubah catatan' : (debtTab === 'utang' ? 'Catat utang baru' : 'Catat piutang baru'),
      fields: [
        { key: 'kind', label: 'Jenis', type: 'select', options: [['utang', 'Utang (saya meminjam)'], ['piutang', 'Piutang (orang meminjam ke saya)']], value: d?.kind || debtTab },
        { key: 'person', label: 'Nama orang / lembaga', value: d?.person || '', required: true, placeholder: 'mis. Budi, Bank BRI, PayLater' },
        { key: 'desc', label: 'Keterangan', value: d?.desc || '', placeholder: 'opsional' },
        { key: 'amount', label: 'Jumlah pinjaman', type: 'money', value: d?.amount || '', required: true },
        { key: 'date', label: 'Tanggal pinjam', type: 'date', value: d?.date || todayStr(), half: true, required: true },
        { key: 'due', label: 'Jatuh tempo', type: 'date', value: d?.due || '', half: true },
        { ...walletField(d ? d.walletId : '', 'Uang pinjaman masuk/keluar dompet'), hint: 'Pilih jika uang pinjaman masuk ke (utang) atau keluar dari (piutang) dompet. Biarkan kosong untuk utang lama.' },
      ],
      onSubmit: v => {
        if (d) Object.assign(d, v); else db.debts.push({ id: uid(), payments: [], ...v });
        debtTab = v.kind; toast('Tersimpan ✔');
      },
      onDelete: d && (() => { db.debts = db.debts.filter(x => x !== d); }),
    });
  }

  // ---------- Simpanan: Dompet & Aset ----------
  function renderSavings() {
    const T = totals();
    const isW = saveTab === 'dompet';
    app.innerHTML = `
      <div class="hero" style="background:linear-gradient(135deg,#1e3a8a,#2563eb 55%,#0f766e)">
        <div class="label">Total uang & aset</div>
        <div class="big">${rp(T.wallets + T.assets)}</div>
        <div class="row">
          <div><div class="k">👛 Dompet</div><div class="v">${rpShort(T.wallets)}</div></div>
          <div><div class="k">📈 Aset & tabungan</div><div class="v">${rpShort(T.assets)}</div></div>
        </div>
      </div>
      <div class="seg" style="margin-top:14px"><button data-tab="dompet" class="${isW ? 'on' : ''}">👛 Dompet</button><button data-tab="aset" class="${!isW ? 'on' : ''}">📈 Aset & Tabungan</button></div>
      ${isW ? walletsView() : assetsView(T)}
      <button class="fab" id="fab" aria-label="Tambah">+</button>`;

    app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { saveTab = b.dataset.tab; render(); });
    $('#fab').onclick = () => isW ? walletForm() : assetForm();
    // dompet
    app.querySelectorAll('[data-w-edit]').forEach(b => b.onclick = () => walletForm(db.wallets.find(w => w.id === b.dataset.wEdit)));
    app.querySelectorAll('[data-w-move]').forEach(b => b.onclick = () => transferForm(db.wallets.find(w => w.id === b.dataset.wMove)));
    app.querySelectorAll('[data-w-hist]').forEach(b => b.onclick = () => walletHistory(db.wallets.find(w => w.id === b.dataset.wHist)));
    $('#addWallet')?.addEventListener('click', () => walletForm());
    // aset
    app.querySelectorAll('[data-a-tx]').forEach(b => b.onclick = () => { const [id, dir] = b.dataset.aTx.split('|'); assetTxForm(db.assets.find(a => a.id === id), dir); });
    app.querySelectorAll('[data-a-val]').forEach(b => b.onclick = () => assetValueForm(db.assets.find(a => a.id === b.dataset.aVal)));
    app.querySelectorAll('[data-a-edit]').forEach(b => b.onclick = () => assetForm(db.assets.find(a => a.id === b.dataset.aEdit)));
    app.querySelectorAll('[data-a-del]').forEach(b => b.onclick = () => {
      const [aid, tid] = b.dataset.aDel.split('|');
      if (!confirm('Hapus catatan ini?')) return;
      const a = db.assets.find(x => x.id === aid); const t = a.txs.find(x => x.id === tid);
      if (a.value != null && a.kind !== 'emas') a.value = Math.max(0, a.value - t.amount);
      a.txs = a.txs.filter(x => x !== t); save(); render();
    });
    $('#goldPriceBtn')?.addEventListener('click', goldPriceForm);
    $('#addAsset')?.addEventListener('click', () => assetForm());
  }

  function walletsView() {
    const txs = allTx();
    return `<div class="section-title">Dompet saya <small>tempat uang untuk dipakai</small></div>
      ${db.wallets.length ? db.wallets.map(w => {
        const bal = walletBalance(w, txs);
        return `<div class="card">
          <div style="display:flex;align-items:center;gap:12px">
            <div class="ic-lg">${kindIcon(WALLET_KINDS, w.kind)}</div>
            <div style="flex:1;min-width:0"><div style="font-weight:700">${esc(w.name)}</div><div class="muted" style="font-size:12px">${kindName(WALLET_KINDS, w.kind)}</div></div>
            <div style="font-weight:800;font-size:17px" class="${bal < 0 ? 'neg' : ''}">${rp(bal)}</div>
          </div>
          <div class="btn-row">
            <button class="btn sm ghost" data-w-hist="${w.id}">Riwayat</button>
            ${db.wallets.length > 1 ? `<button class="btn sm ghost" data-w-move="${w.id}">🔁 Pindah</button>` : ''}
            <button class="btn sm ghost" data-w-edit="${w.id}">Ubah</button>
          </div></div>`;
      }).join('') : `<div class="list"><div class="empty">Belum ada dompet.<br>Tambahkan tempat kamu menyimpan uang harian: uang tunai, rekening bank, GoPay, OVO, DANA, ShopeePay, dll.</div></div>`}
      <div class="btn-row"><button class="btn ghost" id="addWallet">+ Tambah dompet</button></div>
      <div class="alert info"><span>💡</span><div>Saat mencatat pemasukan, pengeluaran, bayar tagihan/utang, atau menabung, pilih dompetnya — saldo akan terhitung otomatis.</div></div>`;
  }
  function walletForm(w) {
    const bal = w ? walletBalance(w) : 0;
    openForm({
      title: w ? 'Ubah dompet' : 'Dompet baru',
      fields: [
        { key: 'name', label: 'Nama dompet', value: w?.name || '', required: true, placeholder: 'mis. Dompet tunai, BCA, GoPay' },
        { key: 'kind', label: 'Jenis', type: 'select', options: WALLET_KINDS, value: w?.kind || 'bank' },
        { key: 'balance', label: w ? 'Saldo sekarang' : 'Saldo awal', type: 'money', value: w ? Math.max(0, bal) : '', hint: w ? 'Ubah jika saldo di aplikasi berbeda dengan saldo asli — selisihnya disesuaikan otomatis.' : 'Saldo yang ada di dompet ini sekarang.' },
      ],
      onSubmit: v => {
        if (w) { w.name = v.name; w.kind = v.kind; w.initial = (w.initial || 0) + (v.balance - bal); }
        else db.wallets.push({ id: uid(), name: v.name, kind: v.kind, initial: v.balance });
        toast('Dompet disimpan ✔');
      },
      onDelete: w && (() => { db.wallets = db.wallets.filter(x => x !== w); }),
      deleteText: 'Hapus dompet',
    });
  }
  function transferForm(from) {
    openForm({
      title: `Pindah saldo dari ${from.name}`, submitText: 'Pindahkan',
      fields: [
        { key: 'to', label: 'Ke dompet', type: 'select', options: db.wallets.filter(w => w !== from).map(w => [w.id, `${kindIcon(WALLET_KINDS, w.kind)} ${w.name}`]) },
        { key: 'amount', label: `Jumlah (saldo ${rp(walletBalance(from))})`, type: 'money', required: true },
        { key: 'date', label: 'Tanggal', type: 'date', value: todayStr(), required: true },
        { key: 'note', label: 'Catatan', placeholder: 'opsional, mis. tarik tunai ATM' },
      ],
      onSubmit: v => { db.transfers.push({ id: uid(), from: from.id, ...v }); toast('Saldo dipindahkan ✔'); },
    });
  }
  function walletHistory(w) {
    const rows = allTx().filter(x => x.w === w.id).sort((a, b) => b.date.localeCompare(a.date));
    const trs = db.transfers.filter(t => t.from === w.id || t.to === w.id);
    openSheet(`
      <h3>${kindIcon(WALLET_KINDS, w.kind)} ${esc(w.name)}</h3>
      <div class="kv"><span>Saldo sekarang</span><b>${rp(walletBalance(w))}</b></div>
      <div class="list" style="margin-top:10px;box-shadow:none;border:1px solid var(--line)">
        ${rows.slice(0, 60).map(r => txRow(r, false)).join('')}
        <div class="item"><div class="ic">🏁</div><div class="main"><div class="t">Saldo awal</div></div><div class="amt">${rp(w.initial || 0)}</div></div>
      </div>
      ${trs.length ? `<div class="section-title" style="margin-top:14px">Pindah saldo</div>
        <div class="history" style="border:0">${trs.sort((a, b) => b.date.localeCompare(a.date)).map(t => `<div><span>${fmtDate(t.date)} · ${esc(walletName(t.from))} → ${esc(walletName(t.to))}</span><span>${rp(t.amount)} <button class="btn sm danger xs" data-del-tr="${t.id}">✕</button></span></div>`).join('')}</div>` : ''}
      <div class="btn-row"><button class="btn ghost" id="closeSheet">Tutup</button></div>`, sheet => {
      $('#closeSheet', sheet).onclick = closeSheet;
      sheet.querySelectorAll('[data-del-tr]').forEach(b => b.onclick = () => {
        if (!confirm('Hapus catatan pindah saldo ini?')) return;
        db.transfers = db.transfers.filter(t => t.id !== b.dataset.delTr); save(); render(); walletHistory(w);
      });
    });
  }

  function assetsView(T) {
    const profit = T.assets - T.modal;
    const hasGold = db.assets.some(a => a.kind === 'emas');
    return `
      <div class="card" style="margin-top:12px">
        <div class="kv"><span>Total modal</span><b>${rp(T.modal)}</b></div>
        <div class="kv"><span>Nilai sekarang</span><b>${rp(T.assets)}</b></div>
        <div class="kv"><span>Untung / rugi</span><b class="${profit >= 0 ? 'pos' : 'neg'}">${profit >= 0 ? '+' : ''}${rp(profit)}${T.modal ? ` (${(profit / T.modal * 100).toFixed(1)}%)` : ''}</b></div>
        ${hasGold ? `<div class="kv"><span>Harga emas (${gr(T.grams)} dimiliki)</span><b class="gold">${rp(db.settings.goldPrice)}/gr</b></div>
        <div class="btn-row"><button class="btn sm ghost" id="goldPriceBtn">Perbarui harga emas</button></div>` : ''}
      </div>
      <div class="section-title">Tempat menabung / investasi <small>${db.assets.length} aset</small></div>
      ${db.assets.length ? db.assets.map(a => {
        const val = assetValue(a), modal = assetModal(a), pl = val - modal, gold = a.kind === 'emas';
        const txs = a.txs.slice().sort((x, y) => y.date.localeCompare(x.date));
        return `<div class="card">
          <div style="display:flex;align-items:center;gap:12px">
            <div class="ic-lg" ${gold ? 'style="background:var(--gold-soft)"' : ''}>${kindIcon(ASSET_KINDS, a.kind)}</div>
            <div style="flex:1;min-width:0">
              <div style="font-weight:700">${esc(a.name)}</div>
              <div class="muted" style="font-size:12px">${kindName(ASSET_KINDS, a.kind)}${a.platform ? ' · ' + esc(a.platform) : ''}${gold ? ' · ' + gr(assetGrams(a)) : ''}</div>
            </div>
            <div style="text-align:right"><div style="font-weight:800;font-size:17px">${rp(val)}</div>
            <div style="font-size:12px" class="${pl >= 0 ? 'pos' : 'neg'}">${pl >= 0 ? '+' : ''}${rpShort(pl)}</div></div>
          </div>
          <div class="muted" style="font-size:12px;margin-top:6px">Modal ${rp(modal)}${!gold && a.valueDate ? ` · nilai diperbarui ${fmtDate(a.valueDate)}` : ''}${a.note ? ' · ' + esc(a.note) : ''}</div>
          ${txs.length ? `<div class="history">${txs.slice(0, 4).map(t => `<div><span>${fmtDate(t.date)}${t.grams ? ' · ' + gr(Math.abs(t.grams)) : ''}${t.note && !isInit(t.date) ? ' · ' + esc(t.note) : ''}</span><span class="${t.amount >= 0 ? 'pos' : 'neg'}">${t.amount >= 0 ? '+' : '−'}${rp(Math.abs(t.amount))} <button class="btn sm danger xs" data-a-del="${a.id}|${t.id}">✕</button></span></div>`).join('')}${txs.length > 4 ? `<div class="muted">… ${txs.length - 4} catatan lebih lama</div>` : ''}</div>` : ''}
          <div class="btn-row">
            <button class="btn sm" data-a-tx="${a.id}|in">+ ${gold ? 'Beli' : 'Setor'}</button>
            <button class="btn sm ghost" data-a-tx="${a.id}|out">− ${gold ? 'Jual' : 'Tarik'}</button>
            ${gold ? '' : `<button class="btn sm ghost" data-a-val="${a.id}">Nilai</button>`}
            <button class="btn sm ghost" data-a-edit="${a.id}">Ubah</button>
          </div></div>`;
      }).join('') : `<div class="list"><div class="empty">Belum ada aset.<br>Tambahkan tempat kamu menabung/berinvestasi, mis. <b>Bibit</b> (reksa dana), <b>Pegadaian</b> (tabungan emas), deposito, saham, dll.</div></div>`}
      <div class="btn-row"><button class="btn ghost" id="addAsset">+ Tambah aset / tempat menabung</button></div>`;
  }
  function assetForm(a) {
    const gold = { key: 'kind', values: ['emas'] }, notGold = { key: 'kind', values: ASSET_KINDS.map(k => k[0]).filter(k => k !== 'emas') };
    openForm({
      title: a ? 'Ubah aset' : 'Aset / tempat menabung baru',
      fields: [
        { key: 'kind', label: 'Jenis aset', type: 'select', options: ASSET_KINDS, value: a?.kind || 'reksadana' },
        { key: 'name', label: 'Nama', value: a?.name || '', required: true, placeholder: 'mis. Reksa dana pasar uang, Tabungan emas' },
        { key: 'platform', label: 'Aplikasi / lembaga', value: a?.platform || '', placeholder: 'mis. Bibit, Pegadaian, Bank Jago, Ajaib' },
        ...(a ? [] : [
          { key: 'initial', label: 'Modal / saldo yang sudah ada', type: 'money', hint: 'Isi jika aset ini sudah punya isi sebelumnya (tidak dihitung pengeluaran periode ini). Kosongkan jika baru mulai.' },
          { key: 'grams', label: 'Jumlah emas yang sudah ada (gram)', type: 'number', step: '0.0001', show: gold },
          { key: 'value', label: 'Nilai sekarang (opsional)', type: 'money', show: notGold, hint: 'Nilai terkini di aplikasi (mis. di Bibit). Kosongkan jika sama dengan modal.' },
        ]),
        { key: 'note', label: 'Catatan', value: a?.note || '', placeholder: 'opsional, mis. dana darurat, target 50 jt' },
      ],
      onSubmit: v => {
        if (a) { Object.assign(a, { kind: v.kind, name: v.name, platform: v.platform, note: v.note }); }
        else {
          const isGold = v.kind === 'emas';
          const txs = (v.initial || (isGold && v.grams)) ? [{ id: uid(), date: '0000-00-00', amount: v.initial, grams: isGold ? v.grams : 0, note: 'Saldo awal' }] : [];
          db.assets.push({ id: uid(), kind: v.kind, name: v.name, platform: v.platform, note: v.note, value: !isGold && v.value ? v.value : null, valueDate: !isGold && v.value ? todayStr() : '', txs });
        }
        saveTab = 'aset'; toast('Aset disimpan ✔');
      },
      onDelete: a && (() => { db.assets = db.assets.filter(x => x !== a); }),
      deleteText: 'Hapus aset',
    });
  }
  function assetTxForm(a, dir) {
    const gold = a.kind === 'emas', isIn = dir === 'in';
    const val = assetValue(a), modal = assetModal(a), grams = assetGrams(a);
    openForm({
      title: `${isIn ? (gold ? 'Beli emas' : 'Setor ke') : (gold ? 'Jual emas' : 'Tarik dari')} ${gold ? '· ' + a.name : a.name}`,
      fields: [
        ...(gold ? [{ key: 'grams', label: `Berat (gram)${isIn ? '' : ` — dimiliki ${gr(grams)}`}`, type: 'number', step: '0.0001', required: true }] : []),
        { key: 'amount', label: isIn ? (gold ? 'Total harga beli' : 'Jumlah setor') : (gold ? 'Uang diterima' : `Jumlah tarik (nilai ${rp(val)})`), type: 'money', required: true },
        { key: 'date', label: 'Tanggal', type: 'date', value: todayStr(), required: true },
        walletField(undefined, isIn ? 'Uang diambil dari dompet' : 'Uang masuk ke dompet'),
        { key: 'note', label: 'Catatan', placeholder: 'opsional' },
      ],
      onSubmit: v => {
        if (!isIn && gold && v.grams > grams + 1e-9) { toast('Gram melebihi yang dimiliki'); return false; }
        if (!isIn && !gold && v.amount > val) { toast('Melebihi nilai aset'); return false; }
        const t = { id: uid(), date: v.date, walletId: v.walletId, note: v.note, amount: isIn ? v.amount : -v.amount };
        if (gold) t.grams = isIn ? v.grams : -v.grams;
        if (!isIn) {
          // modal berkurang proporsional dengan porsi yang ditarik/dijual
          const portion = gold ? (grams ? v.grams / grams : 1) : (val ? v.amount / val : 1);
          t.cost = -Math.round(modal * Math.min(1, portion));
        }
        if (!gold && a.value != null) a.value = Math.max(0, a.value + t.amount);
        a.txs.push(t);
        toast('Tersimpan ✔');
      },
    });
  }
  function assetValueForm(a) {
    openForm({
      title: `Nilai sekarang · ${a.name}`,
      fields: [{ key: 'value', label: 'Nilai aset saat ini', type: 'money', value: assetValue(a), required: true, hint: `Lihat nilai terkini di aplikasi ${esc(a.platform || 'terkait')} lalu masukkan di sini. Modal: ${rp(assetModal(a))}.` }],
      onSubmit: v => { a.value = v.value; a.valueDate = todayStr(); toast('Nilai diperbarui ✔'); },
    });
  }
  function goldPriceForm() {
    openForm({
      title: 'Harga emas per gram',
      fields: [{ key: 'goldPrice', label: 'Harga jual/buyback per gram (Rp)', type: 'money', value: db.settings.goldPrice, required: true, hint: 'Cek harga terbaru di aplikasi Pegadaian/Antam/toko emas, lalu masukkan di sini.' }],
      onSubmit: v => { db.settings.goldPrice = v.goldPrice; toast('Harga emas diperbarui ✔'); },
    });
  }

  // ---------- Pengaturan ----------
  function renderSettings() {
    const s = db.settings;
    app.innerHTML = `
      <div class="section-title">Profil & gaji</div>
      <div class="card">
        <div class="kv"><span>Nama</span><b>${esc(s.name || '-')}</b></div>
        <div class="kv"><span>Gaji bulanan</span><b>${rp(s.salary)}</b></div>
        <div class="kv"><span>Tanggal gajian</span><b>Setiap tgl ${payday()}</b></div>
        <div class="kv"><span>Dompet utama</span><b>${esc(walletName(defWallet()) || '-')}</b></div>
        <div class="kv"><span>Harga emas / gram</span><b>${rp(s.goldPrice)}</b></div>
        <div class="btn-row"><button class="btn" id="editProfile">Ubah pengaturan</button></div>
      </div>

      <div class="section-title">Cadangan data</div>
      <div class="card">
        <div class="muted" style="font-size:13px">Data hanya tersimpan di perangkat ini. Rutin buat cadangan agar data aman jika HP ganti / aplikasi terhapus.</div>
        <div class="btn-row">
          <button class="btn ghost" id="exportBtn">⬇️ Simpan cadangan</button>
          <button class="btn ghost" id="importBtn">⬆️ Pulihkan cadangan</button>
        </div>
        <input type="file" id="importFile" accept="application/json,.json" hidden>
      </div>

      <div class="section-title">Pasang di HP / tablet</div>
      <div class="card" style="font-size:14px">
        <b>Android (Chrome):</b> menu ⋮ → <i>Instal aplikasi</i> / <i>Tambahkan ke layar utama</i>.<br>
        <b>iPhone / iPad (Safari):</b> tombol Bagikan ⬆️ → <i>Tambah ke Layar Utama</i>.
        <div class="btn-row" ${deferredPrompt ? '' : 'hidden'}><button class="btn" id="installBtn">📲 Instal sekarang</button></div>
      </div>

      <div class="section-title">Zona bahaya</div>
      <div class="card"><button class="btn danger block" id="resetBtn">Hapus semua data</button></div>
      <p class="muted" style="text-align:center;font-size:12px;margin-top:18px">Catat Uang Yuk · v1.1</p>`;

    $('#editProfile').onclick = () => openForm({
      title: 'Pengaturan',
      fields: [
        { key: 'name', label: 'Nama panggilan', value: s.name },
        { key: 'salary', label: 'Gaji bulanan', type: 'money', value: s.salary, hint: 'Dipakai untuk tombol cepat "Catat gaji".' },
        { key: 'payday', label: 'Tanggal gajian (1-31)', type: 'number', value: payday(), hint: 'Periode bulanan dihitung dari tanggal ini. Isi 1 untuk bulan kalender biasa.' },
        { key: 'lastWallet', label: 'Dompet utama (pilihan awal di form)', type: 'select', options: walletOptions(), value: defWallet() },
        { key: 'goldPrice', label: 'Harga emas per gram', type: 'money', value: s.goldPrice },
      ],
      onSubmit: v => {
        v.payday = Math.max(1, Math.min(31, Math.round(v.payday || 1)));
        Object.assign(db.settings, v); curP = periodOf(todayStr());
        toast('Pengaturan disimpan ✔');
      },
    });
    $('#exportBtn').onclick = () => {
      const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `catat-uang-backup-${todayStr()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('File cadangan diunduh');
    };
    $('#importBtn').onclick = () => $('#importFile').click();
    $('#importFile').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const d = JSON.parse(r.result);
          if (!d || !Array.isArray(d.incomes) || !d.settings) throw new Error('format');
          if (!confirm('Data sekarang akan diganti dengan isi cadangan. Lanjutkan?')) return;
          localStorage.setItem(KEY, JSON.stringify(d)); db = load(); save(); curP = periodOf(todayStr()); render(); toast('Data dipulihkan ✔');
        } catch (err) { alert('File cadangan tidak valid.'); }
      };
      r.readAsText(f);
    };
    $('#installBtn')?.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt(); await deferredPrompt.userChoice; deferredPrompt = null; render();
    });
    $('#resetBtn').onclick = () => {
      if (!confirm('Semua data akan dihapus permanen dari perangkat ini. Sudah buat cadangan?')) return;
      if (!confirm('Benar-benar hapus semua data?')) return;
      db = defaults(); save(); curP = periodOf(todayStr()); render(); toast('Semua data dihapus');
    };
  }

  // ================= Navigasi =================
  document.querySelectorAll('.bottom-nav button').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
  $('#btnSettings').onclick = () => go('settings');
  $('#prevMonth').onclick = () => { curP = addMonth(curP, -1); render(); };
  $('#nextMonth').onclick = () => { curP = addMonth(curP, 1); render(); };

  // ================= PWA =================
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (page === 'settings') render(); });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  save(); // menyimpan hasil migrasi data lama (jika ada)
  render();
})();
