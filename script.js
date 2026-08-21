/* ============================================================
   ① Firebase 設定 — 請依照 README.md 的教學，
      到你自己的 Firebase 專案「複製貼上」這個物件即可。
      在你貼上「真正的」設定之前，網站會自動以「僅本機儲存」
      模式運作，不會出錯，但 MOON / EMMA 不會共用同一份資料。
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

const isFirebaseConfigured = firebaseConfig.apiKey && firebaseConfig.apiKey !== "YOUR_API_KEY";

const $ = (id) => document.getElementById(id);
const LS_ROOM = 'moonEmmaRoomCode';
const LS_LOCAL_STATE = 'moonEmmaLocalState';

let db = null;
let docRef = null;
let unsubscribe = null;
let state = { expenses: [], settlements: [], lastBanner: null };
let roomCode = localStorage.getItem(LS_ROOM) || '';

/* ---------- Firebase init ---------- */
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
  try { return JSON.parse(localStorage.getItem(LS_LOCAL_STATE)) || { expenses: [], settlements: [], lastBanner: null }; }
  catch(e){ return { expenses: [], settlements: [], lastBanner: null }; }
}
function saveLocalState(){
  localStorage.setItem(LS_LOCAL_STATE, JSON.stringify(state));
}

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
        state = { expenses: [], settlements: [], lastBanner: null };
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

/* ---------- Room modal ---------- */
function openRoomModal(prefill){
  $('roomInput').value = prefill || '';
  $('roomModalOverlay').classList.add('show');
}
$('connChangeBtn').addEventListener('click', () => openRoomModal(roomCode));
$('roomCancel').addEventListener('click', () => {
  if(!roomCode){ return; } // must pick one on first load
  $('roomModalOverlay').classList.remove('show');
});
$('roomConfirm').addEventListener('click', () => {
  const val = $('roomInput').value.trim();
  if(!val) { $('roomInput').focus(); return; }
  $('roomModalOverlay').classList.remove('show');
  connectRoom(val);
});

/* ---------- Helpers ---------- */
function fmt(n){ return '$' + Math.round(n).toLocaleString('en-US'); }
function todayStr(){ return new Date().toISOString().slice(0,10); }
function dateLabel(iso){
  if(!iso) return '';
  const [y,m,d] = iso.split('-');
  return `${m}/${d}`;
}
function escapeHtml(str){
  return String(str).replace(/[&<>"']/g, m => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[m]));
}

$('fDate').value = todayStr();

/* ---------- Render ---------- */
function render(){
  const expenses = state.expenses || [];
  const list = $('expenseList');
  list.innerHTML = '';

  if(expenses.length === 0){
    list.innerHTML = '<div class="empty-state">還沒有任何紀錄<br>從上方新增這趟旅行的第一筆花費吧</div>';
  } else {
    expenses.slice().reverse().forEach(exp => {
      const row = document.createElement('div');
      row.className = 'expense-row';
      row.innerHTML = `
        <span class="exp-date">${dateLabel(exp.date)}</span>
        <span class="exp-item">${escapeHtml(exp.item || '（未命名項目）')}</span>
        <span class="exp-payer ${exp.payer}">${exp.payer}</span>
        <span class="exp-amount">${fmt(exp.amount)}</span>
        <button class="exp-del" data-id="${exp.id}" title="刪除">✕</button>
      `;
      list.appendChild(row);
    });
  }

  const moonTotal = expenses.filter(e=>e.payer==='MOON').reduce((s,e)=>s+Number(e.amount),0);
  const emmaTotal = expenses.filter(e=>e.payer==='EMMA').reduce((s,e)=>s+Number(e.amount),0);
  const moonCount = expenses.filter(e=>e.payer==='MOON').length;
  const emmaCount = expenses.filter(e=>e.payer==='EMMA').length;

  $('moonTotal').textContent = fmt(moonTotal);
  $('emmaTotal').textContent = fmt(emmaTotal);
  $('moonCount').textContent = moonCount + ' 筆';
  $('emmaCount').textContent = emmaCount + ' 筆';

  const diff = moonTotal - emmaTotal;
  const half = Math.abs(diff) / 2;

  const settleResult = $('settleResult');
  const settleBtn = $('settleBtn');

  if(expenses.length === 0){
    settleResult.className = 'settle-even';
    settleResult.textContent = '目前尚無花費紀錄';
    settleBtn.disabled = true;
  } else if(Math.round(half) === 0){
    settleResult.className = 'settle-even';
    settleResult.textContent = '雙方花費相等，款項兩平 🎉';
    settleBtn.disabled = true;
  } else if(diff > 0){
    settleResult.className = 'settle-line';
    settleResult.innerHTML = `<span class="e">EMMA</span><span class="arrow">→</span><span class="m">MOON</span><br>需支付 <b>${fmt(half)}</b>`;
    settleBtn.disabled = false;
  } else {
    settleResult.className = 'settle-line';
    settleResult.innerHTML = `<span class="m">MOON</span><span class="arrow">→</span><span class="e">EMMA</span><br>需支付 <b>${fmt(half)}</b>`;
    settleBtn.disabled = false;
  }

  if(expenses.length){
    const dates = expenses.map(e=>e.date).sort();
    $('rangeLabel').textContent = `${dateLabel(dates[0])} – ${dateLabel(dates[dates.length-1])} · ${expenses.length} 筆`;
  } else {
    $('rangeLabel').textContent = '尚無紀錄';
  }

  const settlements = state.settlements || [];
  const historyCard = $('historyCard');
  const historyList = $('historyList');
  if(settlements.length){
    historyCard.style.display = 'block';
    historyList.innerHTML = '';
    settlements.slice().reverse().forEach(s => {
      const item = document.createElement('div');
      item.className = 'history-item';
      item.innerHTML = `
        <span>${s.from} → ${s.to}，於 ${s.settleDateLabel} 支付於「${escapeHtml(s.account)}」</span>
        <span class="mono">${fmt(s.amount)}</span>
      `;
      historyList.appendChild(item);
    });
  } else {
    historyCard.style.display = 'none';
  }

  if(state.lastBanner && expenses.length === 0){
    $('settledBanner').classList.add('show');
    $('settledText').textContent = state.lastBanner.text;
  } else {
    $('settledBanner').classList.remove('show');
  }
}

/* ---------- Actions ---------- */
$('addBtn').addEventListener('click', () => {
  const date = $('fDate').value || todayStr();
  const item = $('fItem').value.trim();
  const amount = Number($('fAmount').value);
  const payer = $('fPayer').value;

  if(!amount || amount <= 0){ $('fAmount').focus(); return; }

  state.expenses = state.expenses || [];
  state.expenses.push({
    id: Date.now().toString(36) + Math.random().toString(36).slice(2,6),
    date, item, amount, payer
  });
  state.lastBanner = null;
  persist();

  $('fItem').value = '';
  $('fAmount').value = '';
  $('fItem').focus();
  render();
});

$('expenseList').addEventListener('click', (e) => {
  const btn = e.target.closest('.exp-del');
  if(!btn) return;
  const id = btn.dataset.id;
  state.expenses = (state.expenses || []).filter(x => x.id !== id);
  persist();
  render();
});

$('settleBtn').addEventListener('click', () => {
  $('settleDate').value = todayStr();
  $('settleAccount').value = '';
  $('modalOverlay').classList.add('show');
});
$('modalCancel').addEventListener('click', () => $('modalOverlay').classList.remove('show'));
$('modalOverlay').addEventListener('click', (e) => {
  if(e.target === $('modalOverlay')) $('modalOverlay').classList.remove('show');
});

$('modalConfirm').addEventListener('click', () => {
  const account = $('settleAccount').value.trim();
  const settleDate = $('settleDate').value || todayStr();
  if(!account){ $('settleAccount').focus(); return; }

  const expenses = state.expenses || [];
  const moonTotal = expenses.filter(e=>e.payer==='MOON').reduce((s,e)=>s+Number(e.amount),0);
  const emmaTotal = expenses.filter(e=>e.payer==='EMMA').reduce((s,e)=>s+Number(e.amount),0);
  const diff = moonTotal - emmaTotal;
  const half = Math.abs(diff) / 2;
  const from = diff > 0 ? 'EMMA' : 'MOON';
  const to = diff > 0 ? 'MOON' : 'EMMA';

  const [y,m,d] = settleDate.split('-');
  const settleDateLabel = `${Number(m)}月${Number(d)}日`;

  state.settlements = state.settlements || [];
  state.settlements.push({
    id: Date.now().toString(36),
    from, to, amount: half,
    settleDate, settleDateLabel, account
  });
  state.lastBanner = { text: `於${settleDateLabel}支付於${account}` };
  state.expenses = [];

  persist();
  $('modalOverlay').classList.remove('show');
  render();
});

/* ---------- Boot ---------- */
if(roomCode){
  connectRoom(roomCode);
} else {
  setConn(null, '尚未設定房間代碼');
  openRoomModal('');
}
