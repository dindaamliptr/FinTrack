"use strict";

/* =====================================================
   FinTrack - Personal Finance Tracker
   ===================================================== */

const CATS = {
  expense: [
    { n: "Makanan", i: "🍔", c: "#f97316" },
    { n: "Transportasi", i: "🚌", c: "#3b82f6" },
    { n: "Belanja", i: "🛍️", c: "#d97706" },
    { n: "Tagihan", i: "🧾", c: "#3b82f6" },
    { n: "Hiburan", i: "🎮", c: "#14b8a6" },
    { n: "Kesehatan", i: "💊", c: "#ef4444" },
    { n: "Pendidikan", i: "📚", c: "#eab308" },
    { n: "Lainnya", i: "📦", c: "#64748b" },
  ],
  income: [
    { n: "Gaji", i: "💼", c: "#12b76a" },
    { n: "Uang Saku", i: "👛", c: "#22c55e" },
    { n: "Bonus", i: "🎁", c: "#06b6d4" },
    { n: "Investasi", i: "📈", c: "#0891b2" },
    { n: "Lainnya", i: "💵", c: "#64748b" },
  ],
};

const KEY = "fintrack.v2";
const THEME_KEY = "fintrack.theme";
const $ = (id) => document.getElementById(id);

/* ---------------- State ---------------- */
let db = loadDB();
let view = "dashboard";
let month = new Date().toISOString().slice(0, 7);
let pendingFundGoal = null;
let pendingBudgetCat = null;

function loadDB() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.tx)) return { tx: d.tx, budgets: d.budgets || {}, goals: d.goals || [] };
  } catch { /* abaikan */ }
  return { tx: [], budgets: {}, goals: [] };
}
const save = () => localStorage.setItem(KEY, JSON.stringify(db));

/* ---------------- Helpers ---------------- */
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "" + Math.random());
const rp = (n) => (n < 0 ? "-" : "") + "Rp " + Math.round(Math.abs(n)).toLocaleString("id-ID");
const compact = (n) =>
  n >= 1e9 ? (n / 1e9).toFixed(1).replace(".0", "") + " M" :
  n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + " jt" :
  n >= 1e3 ? Math.round(n / 1e3) + " rb" : String(Math.round(n));
const todayStr = () => new Date().toISOString().slice(0, 10);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sum = (arr) => arr.reduce((s, t) => s + t.amount, 0);
const toDate = (s) => new Date(s + "T00:00:00");
const fmtDate = (s, opt) => toDate(s).toLocaleDateString("id-ID", opt || { day: "numeric", month: "short", year: "numeric" });
const monthLabel = (k) => new Date(k + "-01T00:00:00").toLocaleDateString("id-ID", { month: "long", year: "numeric" });
const shiftMonth = (k, d) => {
  const [y, m] = k.split("-").map(Number);
  const dt = new Date(y, m - 1 + d, 1);
  return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
};
const info = (type, name) => CATS[type].find((c) => c.n === name) || { n: name, i: "💰", c: "#64748b" };
const inMonth = (k) => db.tx.filter((t) => t.date.startsWith(k));
const pctChange = (cur, prev) => (prev === 0 ? (cur === 0 ? 0 : 100) : ((cur - prev) / prev) * 100);

/* ---------------- Toast & Confirm ---------------- */
function toast(msg, action) {
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = `<span>${esc(msg)}</span>`;
  if (action) {
    const b = document.createElement("button");
    b.textContent = action.label;
    b.onclick = () => { action.fn(); dismiss(); };
    t.appendChild(b);
  }
  $("toasts").appendChild(t);
  const dismiss = () => { t.classList.add("out"); setTimeout(() => t.remove(), 300); };
  setTimeout(dismiss, action ? 5500 : 2800);
}

function confirmBox(title, text) {
  return new Promise((res) => {
    $("confirmTitle").textContent = title;
    $("confirmText").textContent = text;
    const d = $("dlgConfirm");
    d.returnValue = "";
    d.onclose = () => res(d.returnValue === "ok");
    d.showModal();
  });
}

/* ---------------- Navigasi ---------------- */
const TITLES = {
  dashboard: ["Dashboard", () => `${greeting()} Ringkasan keuangan ${monthLabel(month)}.`],
  transactions: ["Transaksi", () => "Semua catatan pemasukan dan pengeluaran Anda."],
  budget: ["Anggaran", () => `Batas pengeluaran per kategori, ${monthLabel(month)}.`],
  goals: ["Tabungan", () => "Wujudkan tujuan finansialmu selangkah demi selangkah."],
};
function greeting() {
  const h = new Date().getHours();
  return h < 11 ? "Selamat pagi!" : h < 15 ? "Selamat siang!" : h < 19 ? "Selamat sore!" : "Selamat malam!";
}
function go(v) {
  view = v;
  document.querySelectorAll(".view").forEach((s) => s.classList.toggle("active", s.id === "view-" + v));
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
  $("pageTitle").textContent = TITLES[v][0];
  $("pageSub").textContent = TITLES[v][1]();
  window.scrollTo({ top: 0 });
}
$("nav").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) go(b.dataset.view); });
document.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) go(g.dataset.goto); });

$("monthPicker").addEventListener("change", (e) => {
  if (!e.target.value) return;
  month = e.target.value;
  go(view);
  render();
});

/* ---------------- Dialog umum ---------------- */
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-close]")) e.target.closest("dialog").close();
  if (e.target.tagName === "DIALOG") e.target.close(); // klik backdrop
});

/* =====================================================
   TRANSAKSI (form)
   ===================================================== */
const type = () => document.querySelector('input[name="type"]:checked').value;

function fillCats(selected) {
  $("category").innerHTML = CATS[type()].map((c) => `<option value="${c.n}">${c.i} ${c.n}</option>`).join("");
  if (selected) $("category").value = selected;
}
document.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener("change", () => fillCats()));

function openTx(t) {
  $("txForm").reset();
  $("txError").textContent = "";
  $("txId").value = t ? t.id : "";
  $("txTitle").textContent = t ? "Edit Transaksi" : "Tambah Transaksi";
  $("txSubmit").textContent = t ? "Perbarui" : "Simpan";
  $(t && t.type === "income" ? "tInc" : "tExp").checked = true;
  fillCats(t && t.category);
  $("desc").value = t ? t.desc : "";
  $("amount").value = t ? t.amount : "";
  $("date").value = t ? t.date : todayStr();
  $("dlgTx").showModal();
  $("amount").focus();
}
$("btnAdd").addEventListener("click", () => openTx());

$("txForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const amount = parseFloat($("amount").value);
  const desc = $("desc").value.trim() || $("category").value;
  if (!amount || amount <= 0) return ($("txError").textContent = "Masukkan jumlah yang valid (lebih dari 0).");
  if (!$("date").value) return ($("txError").textContent = "Tanggal wajib diisi.");

  const data = { type: type(), amount, desc, category: $("category").value, date: $("date").value };
  const id = $("txId").value;
  if (id) {
    const i = db.tx.findIndex((t) => t.id === id);
    if (i > -1) db.tx[i] = { ...db.tx[i], ...data };
    toast("Transaksi diperbarui");
  } else {
    db.tx.push({ id: uid(), ...data });
    toast("Transaksi ditambahkan");
  }
  save();
  $("dlgTx").close();
  render();
});

function deleteTx(id) {
  const idx = db.tx.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const [removed] = db.tx.splice(idx, 1);
  save(); render();
  toast("Transaksi dihapus", { label: "Urungkan", fn: () => { db.tx.push(removed); save(); render(); } });
}

function txRowHTML(t, actions = true) {
  const c = info(t.type, t.category);
  return `
  <li class="tx-item" data-id="${t.id}">
    ${actions ? `<div class="tx-icon" style="background:${c.c}22">${c.i}</div>` : `<i class="cat-dot" style="background:${c.c}"></i>`}
    <div class="tx-info"><strong>${esc(t.desc)}</strong><small>${t.category} • ${fmtDate(t.date, { day: "numeric", month: "short" })}</small></div>
    <span class="tx-amount ${t.type}">${t.type === "income" ? "+" : "-"}${rp(t.amount)}</span>
    ${actions ? `<div class="tx-actions">
      <button class="icon-btn" data-act="edit" title="Edit"><svg viewBox="0 0 24 24"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
      <button class="icon-btn del" data-act="del" title="Hapus"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
    </div>` : ""}
  </li>`;
}

$("txGroups").addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const id = b.closest("li").dataset.id;
  if (b.dataset.act === "edit") openTx(db.tx.find((t) => t.id === id));
  else deleteTx(id);
});

/* =====================================================
   RENDER: DASHBOARD
   ===================================================== */
function renderDashboard() {
  const cur = inMonth(month);
  const prev = inMonth(shiftMonth(month, -1));
  const inc = sum(cur.filter((t) => t.type === "income"));
  const exp = sum(cur.filter((t) => t.type === "expense"));
  const pInc = sum(prev.filter((t) => t.type === "income"));
  const pExp = sum(prev.filter((t) => t.type === "expense"));
  const totalBalance = sum(db.tx.filter((t) => t.type === "income")) - sum(db.tx.filter((t) => t.type === "expense"));

  $("heroBalance").textContent = rp(totalBalance);
  $("heroIn").textContent = rp(inc);
  $("heroOut").textContent = rp(exp);
  $("statIncome").textContent = rp(inc);
  $("statExpense").textContent = rp(exp);

  setTrend($("trendIncome"), inc, pInc, true);
  setTrend($("trendExpense"), exp, pExp, false);

  const ratio = inc > 0 ? ((inc - exp) / inc) * 100 : 0;
  $("statSaving").textContent = Math.max(0, Math.round(ratio)) + "%";
  $("statSavingSub").textContent = inc === 0 ? "Belum ada pemasukan" : ratio >= 20 ? "Bagus! Target ideal ≥ 20%" : ratio >= 0 ? "Coba tingkatkan hingga 20%" : "Pengeluaran melebihi pemasukan";

  renderDonut(cur.filter((t) => t.type === "expense"), exp);
  renderBars();

  const recent = [...db.tx].sort((a, b) => b.date.localeCompare(a.date) || 0).slice(0, 6);
  $("recentList").innerHTML = recent.length
    ? recent.map((t) => txRowHTML(t, false)).join("")
    : `<div class="empty small">Belum ada transaksi. Klik <b>+ Transaksi</b> untuk memulai.</div>`;

  renderInsights(cur, exp, inc);
}

function setTrend(el, cur, prev, goodWhenUp) {
  if (prev === 0 && cur === 0) { el.className = "trend muted"; el.textContent = "Belum ada data"; return; }
  const ch = pctChange(cur, prev);
  const up = ch >= 0;
  const good = up === goodWhenUp;
  el.className = "trend " + (ch === 0 ? "muted" : good ? "up" : "down");
  el.textContent = `${up ? "+" : "-"}${Math.abs(ch).toFixed(0)}% dari bulan lalu`;
}

const cv = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const hcBase = () => ({
  credits: { enabled: false },
  accessibility: { enabled: false },
  chart: { backgroundColor: "transparent", style: { fontFamily: "inherit" }, spacing: [8, 4, 4, 4] },
  title: { text: undefined },
  tooltip: {
    backgroundColor: cv("--surface"), borderColor: cv("--border"), borderRadius: 8, shadow: false,
    style: { color: cv("--text"), fontSize: "12px" },
  },
});
let donutHC = null, barHC = null;

function renderDonut(expenses, total) {
  if (typeof Highcharts === "undefined") return;
  const wrap = $("donutWrap");
  if (donutHC) { donutHC.destroy(); donutHC = null; }
  if (!expenses.length) {
    wrap.innerHTML = `<div class="empty small">Belum ada pengeluaran di ${monthLabel(month)}.</div>`;
    return;
  }
  const by = {};
  expenses.forEach((t) => (by[t.category] = (by[t.category] || 0) + t.amount));
  const rows = Object.entries(by).sort((a, b) => b[1] - a[1]);
  wrap.innerHTML = `
    <div id="donutChart" class="donut-hc"></div>
    <div class="legend">${rows.map(([cat, v]) => `
      <div class="legend-item"><i style="background:${info("expense", cat).c}"></i><span>${cat}</span><b>${compact(v)}</b><small>${((v / total) * 100).toFixed(0)}%</small></div>`).join("")}
    </div>`;
  donutHC = Highcharts.chart("donutChart", {
    ...hcBase(),
    chart: { ...hcBase().chart, type: "pie", height: 220 },
    title: {
      text: `<span style="font-size:11px;color:${cv("--muted")}">Total</span><br><b style="font-size:14px;color:${cv("--text")}">${rp(total)}</b>`,
      useHTML: true, align: "center", verticalAlign: "middle", y: 4,
    },
    tooltip: { ...hcBase().tooltip, pointFormat: "<b>{point.y:,.0f}</b> ({point.percentage:.0f}%)", valueDecimals: 0, valuePrefix: "Rp " },
    plotOptions: { pie: { innerSize: "70%", size: "100%", borderWidth: 3, borderColor: cv("--surface"), dataLabels: { enabled: false }, states: { inactive: { opacity: 0.6 } } } },
    series: [{ name: "Pengeluaran", data: rows.map(([cat, v]) => ({ name: cat, y: v, color: info("expense", cat).c })) }],
  });
}

function renderBars() {
  if (typeof Highcharts === "undefined") { $("barChart").innerHTML = '<div class="empty small">Grafik gagal dimuat.</div>'; return; }
  const keys = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const data = keys.map((k) => {
    const m = inMonth(k);
    return { k, inc: sum(m.filter((t) => t.type === "income")), exp: sum(m.filter((t) => t.type === "expense")) };
  });
  const labels = keys.map((k) => new Date(k + "-01T00:00:00").toLocaleDateString("id-ID", { month: "short" }));
  const muted = cv("--muted");
  if (barHC) barHC.destroy();
  barHC = Highcharts.chart("barChart", {
    ...hcBase(),
    chart: { ...hcBase().chart, type: "column", height: 250 },
    xAxis: {
      categories: labels, lineColor: cv("--border"), tickLength: 0,
      labels: { style: { color: muted, fontSize: "11px" } },
      plotBands: [{ from: 5 - 0.5, to: 5 + 0.5, color: cv("--surface-2") }],
    },
    yAxis: {
      title: { text: undefined }, gridLineColor: cv("--border"), gridLineDashStyle: "Dash", min: 0,
      labels: { style: { color: muted, fontSize: "11px" }, formatter() { return compact(this.value); } },
    },
    legend: { enabled: false },
    tooltip: { ...hcBase().tooltip, shared: true, formatter() {
      return `<b>${this.x}</b><br>` + this.points.map((p) => `<span style="color:${p.color}">●</span> ${p.series.name}: <b>${rp(p.y)}</b>`).join("<br>");
    } },
    plotOptions: { column: { borderWidth: 0, borderRadius: 3, pointPadding: 0.08, groupPadding: 0.22 } },
    series: [
      { name: "Masuk", color: cv("--income"), data: data.map((d) => d.inc) },
      { name: "Keluar", color: cv("--expense"), data: data.map((d) => d.exp) },
    ],
  });
}

function renderInsights(cur, exp, inc) {
  const ex = cur.filter((t) => t.type === "expense");
  const by = {};
  ex.forEach((t) => (by[t.category] = (by[t.category] || 0) + t.amount));
  const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
  const isNow = month === todayStr().slice(0, 7);
  const days = isNow ? new Date().getDate() : new Date(+month.slice(0, 4), +month.slice(5), 0).getDate();
  const biggest = [...ex].sort((a, b) => b.amount - a.amount)[0];

  const items = [
    ["", "Kategori terboros", top ? `${top[0]} • ${rp(top[1])}` : "Belum ada data"],
    ["", "Rata-rata pengeluaran harian", ex.length ? rp(exp / days) : "Belum ada data"],
    ["", "Pengeluaran terbesar", biggest ? `${esc(biggest.desc)} • ${rp(biggest.amount)}` : "Belum ada data"],
    ["", "Jumlah transaksi", `${cur.length} transaksi bulan ini`],
    ["", "Arus kas bersih", rp(inc - exp)],
  ];
  $("insights").innerHTML = items.map(([i, l, v]) => `
    <div class="insight"><small>${l}</small><b>${v}</b></div>`).join("");
}

/* =====================================================
   RENDER: TRANSAKSI
   ===================================================== */
function filteredTx() {
  const q = $("search").value.trim().toLowerCase();
  const ty = $("filterType").value, cat = $("filterCat").value, range = $("filterRange").value;
  return db.tx
    .filter((t) => ty === "all" || t.type === ty)
    .filter((t) => cat === "all" || t.category === cat)
    .filter((t) => range === "all" || t.date.startsWith(month))
    .filter((t) => !q || t.desc.toLowerCase().includes(q) || t.category.toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function renderTransactions() {
  const items = filteredTx();
  const inc = sum(items.filter((t) => t.type === "income"));
  const exp = sum(items.filter((t) => t.type === "expense"));
  $("txSummary").innerHTML = `
    <span class="chip">Transaksi <b>${items.length}</b></span>
    <span class="chip inc">Pemasukan <b>${rp(inc)}</b></span>
    <span class="chip exp">Pengeluaran <b>${rp(exp)}</b></span>
    <span class="chip">Selisih <b>${rp(inc - exp)}</b></span>`;

  $("txEmpty").hidden = items.length > 0;
  const groups = {};
  items.forEach((t) => (groups[t.date] = groups[t.date] || []).push(t));
  $("txGroups").innerHTML = Object.entries(groups).map(([date, list]) => {
    const net = sum(list.filter((t) => t.type === "income")) - sum(list.filter((t) => t.type === "expense"));
    return `
      <div class="group-head"><span>${fmtDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span><span>${rp(net)}</span></div>
      <ul class="tx-list">${list.map((t) => txRowHTML(t)).join("")}</ul>`;
  }).join("");
}

function fillFilterCats() {
  const all = [...new Set([...CATS.expense, ...CATS.income].map((c) => c.n))];
  $("filterCat").innerHTML = `<option value="all">Semua kategori</option>` + all.map((c) => `<option>${c}</option>`).join("");
}
["search", "filterType", "filterCat", "filterRange"].forEach((id) => $(id).addEventListener("input", renderTransactions));

/* =====================================================
   RENDER: ANGGARAN
   ===================================================== */
function renderBudget() {
  const spent = {};
  inMonth(month).filter((t) => t.type === "expense").forEach((t) => (spent[t.category] = (spent[t.category] || 0) + t.amount));

  const totalBudget = Object.values(db.budgets).reduce((s, v) => s + v, 0);
  const budgetedSpent = Object.keys(db.budgets).reduce((s, c) => s + (spent[c] || 0), 0);
  const pct = totalBudget ? (budgetedSpent / totalBudget) * 100 : 0;
  const color = pct > 100 ? "var(--expense)" : pct > 75 ? "var(--warn)" : "var(--income)";
  const R = 50, C = 2 * Math.PI * R;

  $("budgetTotal").innerHTML = totalBudget ? `
    <div class="ring"><svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="${R}"/><circle class="val" cx="60" cy="60" r="${R}" stroke="${color}" stroke-dasharray="${Math.min(pct / 100, 1) * C} ${C}"/></svg><div class="ring-center">${Math.round(pct)}%</div></div>
    <div class="info">
      <h2>Total Anggaran ${monthLabel(month)}</h2>
      <p>${pct > 100 ? "Anggaran terlampaui. Kurangi pengeluaran di kategori yang merah." : pct > 75 ? "Hati-hati, pengeluaran mendekati batas anggaran." : "Pengeluaran Anda masih dalam batas aman."}</p>
      <div class="budget-nums">
        <div><small>Anggaran</small><b>${rp(totalBudget)}</b></div>
        <div><small>Terpakai</small><b>${rp(budgetedSpent)}</b></div>
        <div><small>Sisa</small><b style="color:${totalBudget - budgetedSpent < 0 ? "var(--expense)" : "var(--income)"}">${rp(totalBudget - budgetedSpent)}</b></div>
      </div>
    </div>` : `
    <div class="info"><h2>Belum ada anggaran</h2><p>Atur batas pengeluaran bulanan di tiap kategori di bawah ini untuk mulai memantau.</p></div>`;

  $("budgetGrid").innerHTML = CATS.expense.map((c) => {
    const b = db.budgets[c.n] || 0, s = spent[c.n] || 0;
    const p = b ? (s / b) * 100 : 0;
    const cls = p > 100 ? "over" : p > 75 ? "warn" : "";
    const badge = !b ? "" : p > 100 ? `<span class="badge over">Melebihi</span>` : p > 75 ? `<span class="badge warn">Hampir habis</span>` : `<span class="badge ok">Aman</span>`;
    return `
    <div class="budget-card">
      <div class="budget-top">
        <div class="tx-icon" style="background:${c.c}22">${c.i}</div>
        <div><strong>${c.n}</strong><small>${b ? "Batas " + rp(b) : "Belum diatur"}</small></div>
        <button class="btn btn-ghost btn-sm" data-budget="${c.n}">${b ? "Ubah" : "Atur"}</button>
      </div>
      <div class="progress ${cls}"><i style="width:${Math.min(p, 100)}%"></i></div>
      <div class="budget-meta"><span>Terpakai <b>${rp(s)}</b></span>${b ? `<span>${badge} ${b - s >= 0 ? "Sisa " + rp(b - s) : "Lebih " + rp(s - b)}</span>` : ""}</div>
    </div>`;
  }).join("");
}

$("budgetGrid").addEventListener("click", (e) => {
  const b = e.target.closest("[data-budget]");
  if (!b) return;
  pendingBudgetCat = b.dataset.budget;
  $("budgetTitle").textContent = "Anggaran " + pendingBudgetCat;
  $("budgetHint").textContent = "Batas pengeluaran bulanan untuk kategori ini.";
  $("budgetAmount").value = db.budgets[pendingBudgetCat] || "";
  $("dlgBudget").showModal();
  $("budgetAmount").focus();
});
$("budgetForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = parseFloat($("budgetAmount").value);
  if (v > 0) db.budgets[pendingBudgetCat] = v; else delete db.budgets[pendingBudgetCat];
  save(); $("dlgBudget").close(); render(); toast("Anggaran disimpan");
});

/* =====================================================
   RENDER: TABUNGAN
   ===================================================== */
function renderGoals() {
  if (!db.goals.length) {
    $("goalGrid").innerHTML = `<div class="panel empty" style="grid-column:1/-1"><div class="empty-art">🎯</div><h3>Belum ada target tabungan</h3><p>Buat target pertamamu, misalnya dana darurat atau gadget impian.</p></div>`;
    return;
  }
  $("goalGrid").innerHTML = db.goals.map((g) => {
    const p = Math.min((g.saved / g.target) * 100, 100);
    const done = g.saved >= g.target;
    let sub = "Tanpa batas waktu";
    if (g.date) {
      const left = Math.ceil((toDate(g.date) - toDate(todayStr())) / 864e5);
      sub = done ? "Tercapai 🎉" : left < 0 ? `Lewat ${-left} hari` : left === 0 ? "Hari ini" : `${left} hari lagi • ${fmtDate(g.date, { day: "numeric", month: "short", year: "numeric" })}`;
    } else if (done) sub = "Tercapai 🎉";
    return `
    <div class="goal-card ${done ? "done" : ""}" data-id="${g.id}">
      <div class="goal-top">
        <div class="goal-emoji">${g.icon}</div>
        <div><strong>${esc(g.name)}</strong><small>${sub}</small></div>
        <button class="icon-btn del" data-gdel title="Hapus"><svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button>
      </div>
      <div class="goal-amount"><b>${rp(g.saved)}</b><span>dari ${rp(g.target)}</span></div>
      <div class="progress"><i style="width:${p}%"></i></div>
      <div class="goal-foot"><small>${p.toFixed(0)}% tercapai${done ? "" : " • kurang " + rp(g.target - g.saved)}</small>
        ${done ? "" : `<button class="btn btn-primary btn-sm" data-fund>+ Dana</button>`}</div>
    </div>`;
  }).join("");
}

$("btnAddGoal").addEventListener("click", () => {
  $("goalForm").reset();
  $("goalError").textContent = "";
  $("dlgGoal").showModal();
  $("goalName").focus();
});
$("goalForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("goalName").value.trim(), target = parseFloat($("goalTarget").value), saved = parseFloat($("goalSaved").value) || 0;
  if (!name) return ($("goalError").textContent = "Nama target wajib diisi.");
  if (!target || target <= 0) return ($("goalError").textContent = "Nominal target harus lebih dari 0.");
  db.goals.push({ id: uid(), name, target, saved: Math.max(saved, 0), date: $("goalDate").value, icon: $("goalIcon").value });
  save(); $("dlgGoal").close(); render(); toast("Target tabungan dibuat");
});
$("goalGrid").addEventListener("click", async (e) => {
  const card = e.target.closest(".goal-card");
  if (!card) return;
  const g = db.goals.find((x) => x.id === card.dataset.id);
  if (e.target.closest("[data-fund]")) {
    pendingFundGoal = g;
    $("fundTitle").textContent = "Tambah dana: " + g.name;
    $("fundAmount").value = "";
    $("dlgFund").showModal();
    $("fundAmount").focus();
  } else if (e.target.closest("[data-gdel]")) {
    if (await confirmBox("Hapus target?", `Target "${g.name}" akan dihapus permanen.`)) {
      db.goals = db.goals.filter((x) => x.id !== g.id);
      save(); render(); toast("Target dihapus");
    }
  }
});
$("fundForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const v = parseFloat($("fundAmount").value);
  if (!v || v <= 0) return;
  pendingFundGoal.saved += v;
  save(); $("dlgFund").close(); render();
  toast(pendingFundGoal.saved >= pendingFundGoal.target ? "🎉 Selamat, target tercapai!" : "Dana ditambahkan");
});

/* =====================================================
   FOOTER SIDEBAR: tema, ekspor
   ===================================================== */
function applyTheme(t) { document.documentElement.dataset.theme = t; }
$("btnTheme").addEventListener("click", () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem(THEME_KEY, t); } catch { /* abaikan */ }
  applyTheme(t);
  render();
});
applyTheme(localStorage.getItem(THEME_KEY) || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

$("btnExport").addEventListener("click", () => {
  if (!db.tx.length) return toast("Belum ada data untuk diekspor");
  if (typeof XLSX === "undefined") return toast("Library Excel gagal dimuat");
  const rows = [["Tanggal", "Tipe", "Kategori", "Deskripsi", "Jumlah (Rp)"]];
  [...db.tx].sort((a, b) => a.date.localeCompare(b.date))
    .forEach((t) => rows.push([t.date, t.type === "income" ? "Pemasukan" : "Pengeluaran", t.category, t.desc, t.amount]));
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 12 }, { wch: 13 }, { wch: 16 }, { wch: 34 }, { wch: 16 }];
  for (let r = 2; r <= rows.length; r++) ws["E" + r].z = "#,##0";
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Transaksi");
  XLSX.writeFile(wb, "fintrack-transaksi.xlsx");
  toast("File Excel diunduh");
});

/* =====================================================
   INIT
   ===================================================== */
function render() {
  $("pageSub").textContent = TITLES[view][1]();
  renderDashboard();
  renderTransactions();
  renderBudget();
  renderGoals();
}

$("monthPicker").value = month;
fillFilterCats();
fillCats();
go("dashboard");
render();
