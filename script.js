/* ============================================================
   ① Firebase 設定 — 請依照 README.md 的教學，
      到你自己的 Firebase 專案「複製貼上」這個物件即可。
      在你貼上「真正的」設定之前，網站會自動以「僅本機儲存」
      模式運作，不會出錯，但大家不會共用同一份資料。
   ============================================================ */
const firebaseConfig = {
  apiKey: "AIzaSyDqPguXTcIV2YzCPc5JgPQG6iD_mK6jrPI",
  authDomain: "moon-emma-ledger.firebaseapp.com",
  projectId: "moon-emma-ledger",
  storageBucket: "moon-emma-ledger.firebasestorage.app",
  messagingSenderId: "121501552704",
  appId: "1:121501552704:web:dfc4a990d62c459c464fa5",
  measurementId: "G-JPP6HW96JR"
};

/* ============================================================
   ② 可自行調整的設定
   ============================================================ */
// 平分的兩位成員（會出現在付款人下拉選單的前兩個選項）。
// 目前結算邏輯以「兩人平分」為前提，若要改名字，直接改這裡即可。
const MEMBERS = ['MOON', 'EMMA'];
// 支付方式選項
const METHODS = ['現金', '刷卡', '行動支付'];
// 付款人下拉選單中「其他（家人代墊）」的內部代號（請勿修改）
const OTHER = 'OTHER';

const isFirebaseConfigured = firebaseConfig.apiKey && firebaseConfig.apiKey !== "YOUR_API_KEY";

const $ = (id) => document.getElementById(id);
const LS_ROOM = 'moonEmmaRoomCode';
const LS_LOCAL_STATE = 'moonEmmaLocalState';
const LS_LAST = 'splitLedgerLastInput';

let db = null;
let docRef = null;
let unsubscribe = null;
let state = emptyState();
let roomCode = localStorage.getItem(LS_ROOM) || '';

function emptyState(){ return { expenses: [], settlements: [], lastBanner: null }; }

/* ============================================================
   Firebase 初始化 / 連線
   ============================================================ */
if(isFirebaseConfigured){
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  firebase.auth().signInAnonymously().catch(err=>{
    console.error('匿名登入失敗', err);
    setConn('offline', '雲端連線失敗（驗證錯誤）');
  });
} else {
  $('connWarn').classList.add('show');
}

function setConn(mode, text){
  const dot = $('connDot');
  dot.classList.remove('online','offline');
  if(mode) dot.classList.add(mode);
  $('connText').textContent = text;
}

function loadLocalState(){
  try { return Object.assign(emptyState(), JSON.parse(localStorage.getItem(LS_LOCAL_STATE)) || {}); }
  catch(e){ return emptyState(); }
}
function saveLocalState(){ localStorage.setItem(LS_LOCAL_STATE, JSON.stringify(state)); }

function connectRoom(code){
  roomCode = code.trim();
  if(!roomCode) return;
  localStorage.setItem(LS_ROOM, roomCode);

  if(unsubscribe) unsubscribe();

  if(isFirebaseConfigured && db){
    setConn(null, '連線中…');
    docRef = db.collection('ledgers').doc(roomCode);
    unsubscribe = docRef.onSnapshot(snap => {
      if(snap.exists){
        const data = snap.data();
        state = {
          expenses: data.expenses || [],
          settlements: data.settlements || [],
          lastBanner: data.lastBanner || null
        };
      } else {
        state = emptyState();
        docRef.set(state).catch(err=>console.error(err));
      }
      setConn('online', `雲端已連線 · 房間「${roomCode}」`);
      render();
    }, err => {
      console.error(err);
      setConn('offline', '雲端連線失敗，改用本機資料');
      state = loadLocalState();
      render();
    });
  } else {
    state = loadLocalState();
    setConn('offline', `本機模式 · 房間「${roomCode}」`);
    render();
  }
}

function persist(){
  if(isFirebaseConfigured && docRef){
    docRef.set(state, {merge:true}).catch(err=>{
      console.error(err);
      setConn('offline', '雲端寫入失敗，請檢查網路');
    });
  } else {
    saveLocalState();
  }
}

/* ============================================================
   小工具
   ============================================================ */
function fmt(n){
  const v = Math.round(Number(n) * 100) / 100;
  return '$' + v.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
// 以「本機時區」取得今天日期（避免 UTC 在台灣清晨變成前一天）
function todayStr(){
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
function dateLabel(iso){
  if(!iso) return '';
  const p = iso.split('-');
  return `${p[1]}/${p[2]}`;
}
function esc(str){
  return String(str == null ? '' : str).replace(/[&<>"']/g, m => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[m]));
}
function newId(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

let toastTimer;
function toast(msg){
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>t.classList.remove('show'), 2400);
}

/* ---------- 付款人相關 ---------- */
// payer 欄位一律存「算在誰身上」的成員名稱（MOON / EMMA），結算只看這個。
// proxyName（選填）是實際代墊的家人姓名，只做標註，不參與計算。
// 舊版用「其他」記下的紀錄（payer 不是成員）視為「尚未指定歸屬」。
function isMember(p){ return MEMBERS.includes(p); }
function isUnassigned(e){ return !isMember(e.payer); }
function proxyOf(e){
  if(isMember(e.payer)) return e.proxyName || '';
  return e.otherName || (e.payer && e.payer !== OTHER ? e.payer : '');
}
function ownerCls(e){
  const i = MEMBERS.indexOf(e.payer);
  return i >= 0 ? 'p' + i : 'pWarn';
}
function ownerLabel(e){ return isMember(e.payer) ? e.payer : '未指定'; }
// 純文字說明，例如「EMMA（kobe 代墊）」
function whoText(e){
  const px = proxyOf(e);
  if(isMember(e.payer)) return px ? `${e.payer}（${px} 代墊）` : e.payer;
  return `${px || '其他'}（未指定歸屬）`;
}
function nameCls(name){
  const i = MEMBERS.indexOf(name);
  return i >= 0 ? 'c' + i : 'cOther';
}

/* ============================================================
   結算計算
   規則：
   1. 結算只有 MOON 與 EMMA 兩人：兩人各自「算在自己身上」的付款總額相減，
      付得少的人補差額的一半給付得多的人。
   2. 家人代墊（proxyName）只是標註，金額照樣算在所屬成員的付款裡，不會再多一個人分攤。
   3. 舊版留下、尚未指定歸屬的「其他」紀錄不計入結算，並會提醒使用者先處理。
   ============================================================ */
function calc(expenses){
  const paid = {}, counts = {}, proxy = {};
  MEMBERS.forEach(m => { paid[m] = 0; counts[m] = 0; proxy[m] = 0; });
  const unassigned = { count: 0, total: 0, firstId: null };
  let total = 0;

  expenses.forEach(e => {
    const a = Number(e.amount) || 0;
    if(isMember(e.payer)){
      paid[e.payer] += a;
      counts[e.payer] += 1;
      total += a;
      if(e.proxyName) proxy[e.payer] += a;
    } else {
      unassigned.count += 1;
      unassigned.total += a;
      if(!unassigned.firstId) unassigned.firstId = e.id;
    }
  });

  const transfers = [];
  const A = MEMBERS[0], B = MEMBERS[1];
  const diff = paid[A] - paid[B];
  if(Math.abs(diff) >= 0.005){
    transfers.push(diff > 0
      ? { from: B, to: A, amount: diff / 2, kind: 'pair' }
      : { from: A, to: B, amount: -diff / 2, kind: 'pair' });
  }
  return { paid, counts, proxy, unassigned, transfers, total };
}

/* ============================================================
   表單元件：付款人下拉、支付方式按鈕、代墊人與歸屬
   ============================================================ */
function fillPayerSelect(sel){
  sel.innerHTML = MEMBERS.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('')
    + `<option value="${OTHER}">其他（家人代墊）</option>`;
}
function syncOther(selId, wrapId, inputId, focus){
  const show = $(selId).value === OTHER;
  $(wrapId).hidden = !show;
  if(show && focus) $(inputId).focus();
}

function buildSeg(el, list){
  el.innerHTML = list.map(m => `<button type="button" class="seg-btn" data-val="${esc(m)}">${esc(m)}</button>`).join('');
  el.addEventListener('click', ev => {
    const b = ev.target.closest('.seg-btn');
    if(b) setSeg(el, b.dataset.val);
  });
}
function setSeg(el, val){
  el.dataset.value = val || '';
  el.querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.val === val));
}
function getSeg(el){ return el.dataset.value || ''; }

// 已知代墊人 → 算在誰身上（越新的紀錄優先），輸入姓名時自動帶出歸屬
function proxyOwnerMap(){
  const map = {};
  const feed = list => (list || []).forEach(e => {
    if(isMember(e.payer) && e.proxyName) map[e.proxyName.toLowerCase()] = e.payer;
  });
  (state.settlements || []).forEach(s => feed(s.expenses));
  feed(state.expenses);
  return map;
}
function autoOwner(nameId, ownerId){
  const owner = proxyOwnerMap()[$(nameId).value.trim().toLowerCase()];
  if(owner) setSeg($(ownerId), owner);
}

function loadLast(){
  try { return JSON.parse(localStorage.getItem(LS_LAST)) || {}; } catch(e){ return {}; }
}
function saveLast(obj){
  try { localStorage.setItem(LS_LAST, JSON.stringify(obj)); } catch(e){}
}
function applyLast(){
  const last = loadLast();
  const validPayer = last.payer && (isMember(last.payer) || last.payer === OTHER);
  $('fPayer').value = validPayer ? last.payer : MEMBERS[0];
  $('fOtherName').value = last.proxyName || last.otherName || '';
  setSeg($('fOwner'), MEMBERS.includes(last.owner) ? last.owner : '');
  syncOther('fPayer', 'fOtherWrap', 'fOtherName', false);
  setSeg($('fMethod'), METHODS.includes(last.method) ? last.method : METHODS[0]);
}

/* 代墊人姓名不可與成員同名 */
function otherNameClash(name){
  return MEMBERS.some(m => m.toLowerCase() === name.toLowerCase());
}

/* 讀取付款人欄位（prefix：新增表單 'f'、修改視窗 'e'）
   回傳 { payer, proxyName? }；資料不完整時回傳 null */
function readPayer(prefix){
  const sel = $(prefix + 'Payer').value;
  if(sel !== OTHER) return { payer: sel };
  const name = $(prefix + 'OtherName').value.trim();
  const owner = getSeg($(prefix + 'Owner'));
  if(!name){ $(prefix + 'OtherName').focus(); return null; }
  if(otherNameClash(name)){ toast(`「${name}」是平分成員，請直接從付款人選單選取`); return null; }
  if(!owner){ toast('請選擇這筆代墊算在誰身上'); return null; }
  return { payer: owner, proxyName: name };
}

/* ============================================================
   畫面切換（首頁 / 完整明細）
   ============================================================ */
function currentView(){ return location.hash === '#detail' ? 'detail' : 'home'; }
function applyView(){
  const v = currentView();
  $('viewHome').hidden = v !== 'home';
  $('viewDetail').hidden = v !== 'detail';
  document.body.classList.toggle('view-detail', v === 'detail');
  window.scrollTo(0, 0);
}
function goHome(){
  if(location.hash){
    history.pushState(null, '', location.pathname + location.search);
  }
  applyView();
}
window.addEventListener('hashchange', applyView);
$('toDetailBtn').addEventListener('click', () => { location.hash = '#detail'; });
$('backBtn').addEventListener('click', goHome);

/* ============================================================
   畫面繪製
   ============================================================ */
function rowHTML(e, mode){
  const chip = (mode === 'home' || isUnassigned(e))
    ? `<span class="exp-payer ${ownerCls(e)}">${esc(ownerLabel(e))}</span>` : '';
  const px = proxyOf(e);
  const proxy = px ? `<span class="exp-proxy">${esc(px)} 代墊</span>` : '';
  const method = e.method ? `<span class="exp-method">${esc(e.method)}</span>` : '';
  return `
    <div class="expense-row" data-id="${esc(e.id)}" role="button" tabindex="0">
      <span class="exp-date">${esc(dateLabel(e.date))}</span>
      <div class="exp-main">
        <div class="exp-item">${esc(e.item || '（未命名項目）')}</div>
        <div class="exp-meta">${chip}${proxy}${method}</div>
      </div>
      <span class="exp-amount">${fmt(e.amount)}</span>
      <span class="exp-edit" aria-hidden="true">✎</span>
    </div>`;
}

function lineHTML(t){
  return `<div class="settle-line"><span class="${nameCls(t.from)}">${esc(t.from)}</span><span class="arrow">→</span><span class="${nameCls(t.to)}">${esc(t.to)}</span>　需支付 <b>${fmt(t.amount)}</b></div>`;
}

function render(){
  const expenses = state.expenses || [];
  const c = calc(expenses);

  renderHeader(expenses);
  renderAssignWarn(c);
  renderToday(expenses);
  renderPass(expenses, c);
  renderHistory();
  renderSticky(expenses, c);
  renderBanner(expenses);
  renderOtherNames();
  renderDetail(expenses);
}

function renderHeader(expenses){
  if(expenses.length){
    const dates = expenses.map(e => e.date).sort();
    $('rangeLabel').textContent = `${dateLabel(dates[0])} – ${dateLabel(dates[dates.length-1])} · ${expenses.length} 筆`;
  } else {
    $('rangeLabel').textContent = '尚無紀錄';
  }
}

// 舊版「其他」紀錄尚未指定算在誰身上時的提醒
function renderAssignWarn(c){
  const u = c.unassigned;
  $('assignWarn').hidden = !u.count;
  if(u.count){
    $('assignWarnText').textContent = `有 ${u.count} 筆代墊（${fmt(u.total)}）尚未指定算在誰身上，指定後才能結算`;
  }
}
$('assignWarnBtn').addEventListener('click', () => {
  const c = calc(state.expenses || []);
  if(c.unassigned.firstId) openEdit(c.unassigned.firstId);
});

function renderToday(expenses){
  const today = todayStr();
  const todays = expenses.filter(e => e.date === today).reverse();
  $('todayLabel').textContent = dateLabel(today);
  const sum = todays.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  $('todayTotal').textContent = todays.length ? `今日合計 ${fmt(sum)}` : '';

  const list = $('expenseList');
  if(todays.length){
    list.innerHTML = todays.map(e => rowHTML(e, 'home')).join('');
  } else if(expenses.length){
    list.innerHTML = `<div class="empty-state">今天還沒有紀錄<br>其他日期共 ${expenses.length} 筆，可按下方按鈕查看</div>`;
  } else {
    list.innerHTML = '<div class="empty-state">還沒有任何紀錄<br>從上方新增這趟旅行的第一筆花費吧</div>';
  }
}

function renderPass(expenses, c){
  $('passTop').innerHTML = MEMBERS.map((m, i) => `
    <div class="pass-side p${i}">
      <div class="pass-label">${esc(m)} 已付</div>
      <div class="pass-amount">${fmt(c.paid[m])}</div>
      <div class="pass-sub">${c.counts[m]} 筆${c.proxy[m] ? `・含代墊 ${fmt(c.proxy[m])}` : ''}</div>
    </div>`).join('');

  const box = $('settleResult');
  const btn = $('settleBtn');

  if(!expenses.length){
    box.innerHTML = '<div class="settle-even">目前尚無花費紀錄</div>';
    btn.disabled = true;
    return;
  }

  let html = '';
  if(c.unassigned.count){
    html += `<div class="settle-note">⚠ 尚有 ${c.unassigned.count} 筆代墊未指定算在誰身上，以下金額暫不含這些款項</div>`;
  }
  if(c.transfers.length){
    html += `<div class="settle-group"><div class="settle-tag">兩人互相結算</div>${c.transfers.map(lineHTML).join('')}</div>`;
  } else if(!c.unassigned.count){
    html += '<div class="settle-even">雙方花費相等，款項兩平 🎉</div>';
  }
  box.innerHTML = html;
  btn.disabled = !c.transfers.length || c.unassigned.count > 0;
}

function renderSticky(expenses, c){
  const bar = $('stickyBar');
  bar.hidden = expenses.length === 0;
  if(!expenses.length) return;
  let html = c.transfers.length
    ? c.transfers.map(t => `<span class="${nameCls(t.from)}">${esc(t.from)}</span>→<span class="${nameCls(t.to)}">${esc(t.to)}</span> ${fmt(t.amount)}`).join('<span class="dot"> · </span>')
    : (c.unassigned.count ? '' : '款項兩平 🎉');
  if(c.unassigned.count){
    html += `${html ? '<span class="dot"> · </span>' : ''}⚠ ${c.unassigned.count} 筆未指定歸屬`;
  }
  $('stickyText').innerHTML = html;
}

function renderBanner(expenses){
  if(state.lastBanner && expenses.length === 0){
    $('settledBanner').classList.add('show');
    $('settledText').textContent = state.lastBanner.text;
  } else {
    $('settledBanner').classList.remove('show');
  }
}

// 代墊人姓名建議清單（輸入時可快速選取）
function renderOtherNames(){
  const names = new Set();
  const collect = list => (list || []).forEach(e => { const p = proxyOf(e); if(p) names.add(p); });
  collect(state.expenses);
  (state.settlements || []).forEach(s => collect(s.expenses));
  $('otherNames').innerHTML = [...names].map(n => `<option value="${esc(n)}"></option>`).join('');
}

/* ---------- 結清歷史 ---------- */
function renderHistory(){
  const settlements = state.settlements || [];
  const card = $('historyCard');
  if(!settlements.length){ card.hidden = true; return; }
  card.hidden = false;

  $('historyList').innerHTML = settlements.slice().reverse().map(s => {
    const lines = s.transfers
      ? s.transfers.map(t => `${esc(t.from)} → ${esc(t.to)} ${fmt(t.amount)}`)
      : (s.from ? [`${esc(s.from)} → ${esc(s.to)} ${fmt(s.amount)}`] : []);
    const hasDetail = s.expenses && s.expenses.length;
    const detail = hasDetail ? `
      <button class="hi-toggle" data-sid="${esc(s.id)}">查看當時明細（${s.expenses.length} 筆）▾</button>
      <div class="hi-detail" hidden>
        ${s.expenses.slice().sort((a,b) => (a.date > b.date) - (a.date < b.date)).map(e => `
          <div class="hi-row">
            <span>${esc(dateLabel(e.date))}　${esc(e.item || '（未命名項目）')}・${esc(whoText(e))}${e.method ? '・' + esc(e.method) : ''}</span>
            <span class="mono">${fmt(e.amount)}</span>
          </div>`).join('')}
      </div>` : '';
    return `
      <div class="history-item">
        <div class="hi-top">於${esc(s.settleDateLabel)}支付於「${esc(s.account)}」</div>
        <div class="hi-lines">${lines.join('<br>')}</div>
        ${detail}
      </div>`;
  }).join('');
}
$('historyList').addEventListener('click', e => {
  const btn = e.target.closest('.hi-toggle');
  if(!btn) return;
  const box = btn.nextElementSibling;
  box.hidden = !box.hidden;
  btn.textContent = btn.textContent.replace(/[▾▴]$/, box.hidden ? '▾' : '▴');
});

/* ---------- 完整明細頁 ---------- */
let filterDate = '';
let filterMethod = '';
const collapsed = new Set();

function renderDetail(expenses){
  // 篩選選單
  const dates = [...new Set(expenses.map(e => e.date))].sort();
  if(filterDate && !dates.includes(filterDate)) filterDate = '';
  $('fltDate').innerHTML = '<option value="">全部日期</option>'
    + dates.map(d => `<option value="${esc(d)}"${d === filterDate ? ' selected' : ''}>${esc(dateLabel(d))}</option>`).join('');

  const hasNoMethod = expenses.some(e => !e.method);
  if(filterMethod && filterMethod !== '__none' && !METHODS.includes(filterMethod)) filterMethod = '';
  if(filterMethod === '__none' && !hasNoMethod) filterMethod = '';
  $('fltMethod').innerHTML = '<option value="">全部支付方式</option>'
    + METHODS.map(m => `<option value="${esc(m)}"${m === filterMethod ? ' selected' : ''}>${esc(m)}</option>`).join('')
    + (hasNoMethod ? `<option value="__none"${filterMethod === '__none' ? ' selected' : ''}>未填</option>` : '');

  const filtered = expenses.filter(e =>
    (!filterDate || e.date === filterDate) &&
    (!filterMethod || (filterMethod === '__none' ? !e.method : e.method === filterMethod)));
  const isFiltered = !!(filterDate || filterMethod);
  const total = filtered.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const hasUnassigned = filtered.some(isUnassigned);

  // 代墊合計：依「代墊人＋算在誰身上」彙總（只是對帳參考，已包含在該成員的付款中）
  const px = {};
  filtered.filter(e => isMember(e.payer) && e.proxyName).forEach(e => {
    const k = e.proxyName + '|' + e.payer;
    if(!px[k]) px[k] = { name: e.proxyName, owner: e.payer, total: 0 };
    px[k].total += Number(e.amount) || 0;
  });
  const pxList = Object.values(px);
  const proxyHtml = pxList.length ? `
    <div class="ds-proxy">
      <div class="ds-proxy-title">代墊合計（已算入該成員的付款）</div>
      ${pxList.map(p => `
        <div class="ds-proxy-row">
          <span>${esc(p.name)} 代墊</span>
          <span><b>${fmt(p.total)}</b>　→ 算在 <b class="${nameCls(p.owner)}">${esc(p.owner)}</b></span>
        </div>`).join('')}
    </div>` : '';

  $('detailSummary').innerHTML = `
    <div class="ds-label">共 ${filtered.length} 筆${isFiltered ? '（已篩選）' : ''}・總額</div>
    <div class="ds-total">${fmt(total)}</div>
    ${(!isFiltered && expenses.length && !hasUnassigned) ? `<div class="ds-sub">平均每人應分攤 ${fmt(total / MEMBERS.length)}</div>` : ''}
    ${proxyHtml}`;

  // 依「算在誰身上」分塊；舊版未指定歸屬的紀錄放在最上方提醒
  const byDate = (a, b) => (a.date > b.date) - (a.date < b.date);
  const block = (name, cls, rows, showProxy) => {
    const sum = rows.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const pxSum = showProxy ? rows.filter(e => e.proxyName).reduce((s, e) => s + (Number(e.amount) || 0), 0) : 0;
    return `
      <details class="pblock ${cls}" data-name="${esc(name)}"${collapsed.has(name) ? '' : ' open'}>
        <summary>
          <span class="pb-name">${esc(name)}</span>
          <span class="pb-sum">小計 ${fmt(sum)}・${rows.length} 筆${pxSum ? `<small class="pb-proxy">含代墊 ${fmt(pxSum)}</small>` : ''}</span>
        </summary>
        <div class="pb-rows">
          ${rows.length ? rows.slice().sort(byDate).map(e => rowHTML(e, 'block')).join('') : '<div class="pb-empty">沒有紀錄</div>'}
        </div>
      </details>`;
  };

  const unassignedRows = filtered.filter(isUnassigned);
  const memberBlocks = MEMBERS.map((m, i) =>
    block(m, 'p' + i, filtered.filter(e => e.payer === m), true)).join('');

  $('detailBlocks').innerHTML =
    (unassignedRows.length ? `<div class="detail-unassigned">${block('尚未指定歸屬', 'pWarn', unassignedRows, false)}</div>` : '') +
    `<div class="detail-pair">${memberBlocks}</div>`;

  // 支付方式小計
  const mSum = {};
  filtered.forEach(e => {
    const k = e.method || '未填';
    mSum[k] = (mSum[k] || 0) + (Number(e.amount) || 0);
  });
  const order = [...METHODS, '未填'];
  $('methodTotals').innerHTML = order.filter(k => mSum[k])
    .map(k => `<span class="mt-chip">${esc(k)}<b>${fmt(mSum[k])}</b></span>`).join('');
}

$('fltDate').addEventListener('change', e => { filterDate = e.target.value; render(); });
$('fltMethod').addEventListener('change', e => { filterMethod = e.target.value; render(); });
// 記住各付款人區塊的展開／收合狀態（toggle 事件不會冒泡，需用 capture）
$('detailBlocks').addEventListener('toggle', e => {
  const d = e.target;
  if(!d.dataset || !d.dataset.name) return;
  if(d.open) collapsed.delete(d.dataset.name); else collapsed.add(d.dataset.name);
}, true);

/* ============================================================
   房間代碼視窗
   ============================================================ */
function openRoomModal(prefill){
  $('roomInput').value = prefill || '';
  $('roomModalOverlay').classList.add('show');
}
$('connChangeBtn').addEventListener('click', () => openRoomModal(roomCode));
$('roomCancel').addEventListener('click', () => {
  if(!roomCode) return; // 第一次使用必須先設定房間代碼
  $('roomModalOverlay').classList.remove('show');
});
$('roomConfirm').addEventListener('click', () => {
  const val = $('roomInput').value.trim();
  if(!val){ $('roomInput').focus(); return; }
  $('roomModalOverlay').classList.remove('show');
  connectRoom(val);
});

/* ============================================================
   新增花費
   ============================================================ */
$('fPayer').addEventListener('change', () => syncOther('fPayer', 'fOtherWrap', 'fOtherName', true));
$('fOtherName').addEventListener('input', () => autoOwner('fOtherName', 'fOwner'));

$('addBtn').addEventListener('click', () => {
  const date = $('fDate').value || todayStr();
  const item = $('fItem').value.trim();
  const amount = Number($('fAmount').value);
  const method = getSeg($('fMethod'));

  if(!amount || amount <= 0){ $('fAmount').focus(); return; }
  const who = readPayer('f');
  if(!who) return;

  const exp = { id: newId(), date, item, amount, payer: who.payer, method };
  if(who.proxyName) exp.proxyName = who.proxyName;

  state.expenses = state.expenses || [];
  state.expenses.push(exp);
  state.lastBanner = null;
  persist();

  const last = loadLast();
  saveLast({
    payer: $('fPayer').value,
    proxyName: who.proxyName || last.proxyName || '',
    owner: who.proxyName ? who.payer : (last.owner || ''),
    method
  });

  $('fItem').value = '';
  $('fAmount').value = '';
  $('fItem').focus();
  render();
  toast(date === todayStr() ? '已加入' : '已加入（日期非今日，請到「完整明細」查看）');
});

['fItem', 'fAmount', 'fOtherName'].forEach(id => {
  $(id).addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); $('addBtn').click(); } });
});

/* ============================================================
   修改 / 刪除花費
   ============================================================ */
let editingId = null;
let delArmed = false;
let delTimer;

function resetDelete(){
  delArmed = false;
  clearTimeout(delTimer);
  const b = $('editDelete');
  b.classList.remove('armed');
  b.textContent = '刪除';
}

function openEdit(id){
  const e = (state.expenses || []).find(x => x.id === id);
  if(!e) return;
  editingId = id;
  resetDelete();
  const px = proxyOf(e);
  $('eDate').value = e.date || todayStr();
  $('ePayer').value = (isMember(e.payer) && !px) ? e.payer : OTHER;
  $('eOtherName').value = px;
  setSeg($('eOwner'), isMember(e.payer) ? e.payer : '');
  syncOther('ePayer', 'eOtherWrap', 'eOtherName', false);
  $('eItem').value = e.item || '';
  $('eAmount').value = e.amount;
  setSeg($('eMethod'), e.method || '');
  $('editOverlay').classList.add('show');
}
function closeEdit(){
  $('editOverlay').classList.remove('show');
  editingId = null;
  resetDelete();
}

// 點明細列（首頁 / 完整明細頁）開啟修改視窗
function onRowActivate(ev){
  const row = ev.target.closest('.expense-row');
  if(row) openEdit(row.dataset.id);
}
['expenseList', 'detailBlocks'].forEach(id => {
  $(id).addEventListener('click', onRowActivate);
  $(id).addEventListener('keydown', ev => {
    if(ev.key === 'Enter' && ev.target.classList && ev.target.classList.contains('expense-row')) onRowActivate(ev);
  });
});

$('ePayer').addEventListener('change', () => syncOther('ePayer', 'eOtherWrap', 'eOtherName', true));
$('eOtherName').addEventListener('input', () => autoOwner('eOtherName', 'eOwner'));
$('editCancel').addEventListener('click', closeEdit);
$('editOverlay').addEventListener('click', e => { if(e.target === $('editOverlay')) closeEdit(); });

$('editSave').addEventListener('click', () => {
  const idx = (state.expenses || []).findIndex(x => x.id === editingId);
  if(idx < 0){ toast('這筆紀錄已被刪除'); closeEdit(); return; }

  const date = $('eDate').value || todayStr();
  const item = $('eItem').value.trim();
  const amount = Number($('eAmount').value);
  const method = getSeg($('eMethod'));

  if(!amount || amount <= 0){ $('eAmount').focus(); return; }
  const who = readPayer('e');
  if(!who) return;

  const updated = { id: editingId, date, item, amount, payer: who.payer, method };
  if(who.proxyName) updated.proxyName = who.proxyName;
  state.expenses[idx] = updated;
  persist();
  closeEdit();
  render();
  toast('已更新');
});

$('editDelete').addEventListener('click', () => {
  if(!delArmed){
    delArmed = true;
    const b = $('editDelete');
    b.classList.add('armed');
    b.textContent = '確定刪除？';
    delTimer = setTimeout(resetDelete, 3000);
    return;
  }
  state.expenses = (state.expenses || []).filter(x => x.id !== editingId);
  persist();
  closeEdit();
  render();
  toast('已刪除');
});

['eItem', 'eAmount', 'eOtherName'].forEach(id => {
  $(id).addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); $('editSave').click(); } });
});

/* ============================================================
   結清（已支付完成）
   ============================================================ */
$('settleBtn').addEventListener('click', () => {
  $('settleDate').value = todayStr();
  $('settleAccount').value = '';
  $('modalOverlay').classList.add('show');
});
$('modalCancel').addEventListener('click', () => $('modalOverlay').classList.remove('show'));
$('modalOverlay').addEventListener('click', e => {
  if(e.target === $('modalOverlay')) $('modalOverlay').classList.remove('show');
});

$('modalConfirm').addEventListener('click', () => {
  const account = $('settleAccount').value.trim();
  const settleDate = $('settleDate').value || todayStr();
  if(!account){ $('settleAccount').focus(); return; }

  const expenses = state.expenses || [];
  const c = calc(expenses);
  if(c.unassigned.count){
    $('modalOverlay').classList.remove('show');
    toast('尚有代墊未指定算在誰身上，請先處理');
    return;
  }
  if(!c.transfers.length){ $('modalOverlay').classList.remove('show'); return; }

  const p = settleDate.split('-');
  const settleDateLabel = `${Number(p[1])}月${Number(p[2])}日`;

  state.settlements = state.settlements || [];
  state.settlements.push({
    id: newId(),
    settleDate, settleDateLabel, account,
    total: c.total,
    transfers: c.transfers.map(t => ({ from: t.from, to: t.to, amount: t.amount, kind: t.kind })),
    expenses: expenses.slice()   // 封存這一輪的明細，之後可在「結清歷史」查看
  });
  state.lastBanner = { text: `於${settleDateLabel}支付於${account}` };
  state.expenses = [];

  persist();
  $('modalOverlay').classList.remove('show');
  goHome();
  render();
});

/* ============================================================
   固定結算條：點一下回到首頁的結算卡
   ============================================================ */
$('stickyBar').addEventListener('click', () => {
  if(currentView() === 'detail') goHome();
  $('passCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

/* ============================================================
   啟動
   ============================================================ */
fillPayerSelect($('fPayer'));
fillPayerSelect($('ePayer'));
buildSeg($('fMethod'), METHODS);
buildSeg($('eMethod'), METHODS);
buildSeg($('fOwner'), MEMBERS);
buildSeg($('eOwner'), MEMBERS);
$('fDate').value = todayStr();
applyLast();
applyView();
render();

if(roomCode){
  connectRoom(roomCode);
} else {
  setConn(null, '尚未設定房間代碼');
  openRoomModal('');
}
