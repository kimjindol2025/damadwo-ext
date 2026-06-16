// ── 상태 ──────────────────────────────────────────────────────────────────────
let items = [], config = {}, pref = '균형형', filterCat = 'all', curId = null;

const CAT = {
  product: { emoji:'🛍', label:'상품'   },
  travel:  { emoji:'✈️', label:'여행'   },
  car:     { emoji:'🚗', label:'자동차' },
  sub:     { emoji:'💳', label:'구독'   },
  edu:     { emoji:'📚', label:'교육'   },
  other:   { emoji:'📌', label:'기타'   },
};

const ITEM_EMOJI = {
  product: '🛍', travel: '✈️', car: '🚗', sub: '💳', edu: '📚', other: '📌',
};

function uid() { return 'i_' + Date.now() + '_' + Math.random().toString(36).slice(2,6); }
function fmt(n) { return n ? Number(n).toLocaleString('ko-KR') + '원' : ''; }
function ago(ts) {
  if (!ts) return '';
  const m = Math.floor((Date.now()-ts)/60000);
  if (m < 60) return m + '분 전';
  const h = Math.floor(m/60);
  if (h < 24) return h + '시간 전';
  return Math.floor(h/24) + '일 전';
}

// ── 저장/로드 ─────────────────────────────────────────────────────────────────
async function save() { await chrome.storage.local.set({ items, config, pref }); }
async function load() {
  const d = await chrome.storage.local.get(['items','config','pref']);
  items  = d.items  || [];
  config = d.config || {};
  pref   = d.pref   || '균형형';
  syncSettingsUI();
  render();
}

// ── 렌더 ─────────────────────────────────────────────────────────────────────
function render() {
  const el = document.getElementById('listEl');
  const list = filterCat === 'all' ? items : items.filter(i => i.category === filterCat);

  if (!list.length) {
    el.innerHTML = `
      <div class="empty">
        <div class="empty-ico">${filterCat === 'all' ? '📌' : CAT[filterCat]?.emoji || '📌'}</div>
        <div class="empty-title">${filterCat === 'all' ? '아직 담은 항목이 없습니다' : CAT[filterCat]?.label + ' 항목이 없습니다'}</div>
        <div class="empty-desc">위 입력창에 무엇이든 담아보세요<br>AI가 관련 정보를 계속 추적해드립니다</div>
      </div>`;
    return;
  }

  el.innerHTML = list.map(it => {
    const catInfo = CAT[it.category] || CAT.other;
    const priceStr = it.naverData?.minPrice ? fmt(it.naverData.minPrice) : '';
    const mallStr  = it.naverData?.minMall  || '';
    const ts       = ago(it.naverData?.fetchedAt || it.briefedAt);
    const timing   = it.briefing?.timing?.status;
    let dotHtml = '';
    if (timing === 'good')    dotHtml = '<span class="timing-dot dot-good"></span>';
    if (timing === 'wait')    dotHtml = '<span class="timing-dot dot-wait"></span>';
    if (timing === 'caution') dotHtml = '<span class="timing-dot dot-caution"></span>';

    const summary = it.briefing?.summary || it.naverData?.title || '';

    return `
    <div class="icard" data-id="${it.id}">
      <button class="icard-del" data-id="${it.id}">✕</button>
      <div class="icard-top">
        <div class="icard-ico">${catInfo.emoji}</div>
        <div class="icard-body">
          <div class="icard-name">${it.name} <span class="cat-badge">${catInfo.label}</span></div>
          <div class="icard-sub">${dotHtml}${summary || (ts ? ts + ' 조회' : '클릭하면 AI가 분석합니다')}</div>
        </div>
        ${priceStr ? `<div class="icard-price">${priceStr}</div>` : ''}
      </div>
    </div>`;
  }).join('');
}

// ── 브리핑 뷰 ─────────────────────────────────────────────────────────────────
function showBriefing(id) {
  const it = items.find(x => x.id === id);
  if (!it) return;
  curId = id;
  document.getElementById('bvTitle').textContent = it.name;
  document.getElementById('bv').classList.add('on');
  it.briefing && it.naverData ? renderBriefing(it) : loadBriefing(it);
}

function hideBriefing() {
  curId = null;
  document.getElementById('bv').classList.remove('on');
}

async function loadBriefing(it) {
  document.getElementById('bvBody').innerHTML =
    `<div class="loading"><div class="spinner"></div><div>AI가 분석 중...</div></div>`;
  try {
    // 네이버 쇼핑 (상품/자동차만)
    if (['product','car'].includes(it.category) && config.naverClientId) {
      const r = await chrome.runtime.sendMessage({ type:'SEARCH_PRODUCT', query: it.name });
      if (r.ok) it.naverData = r.data;
    }
    // GPT 브리핑
    if (config.openaiKey) {
      const r = await chrome.runtime.sendMessage({ type:'GET_BRIEFING', item: it, naverData: it.naverData });
      if (r.ok) { it.briefing = r.briefing; it.briefedAt = Date.now(); }
    }
    await save();
    renderBriefing(it);
    render();
  } catch(e) {
    console.error('브리핑 오류:', e);
    document.getElementById('bvBody').innerHTML =
      `<div class="empty"><div class="empty-ico">⚠️</div><div class="empty-title">분석 실패</div><div class="empty-desc">${e.message}</div></div>`;
  }
}

function renderBriefing(it) {
  const b  = it.briefing || {};
  const nd = it.naverData;
  const cat = it.category;
  const body = document.getElementById('bvBody');

  const timingClass = { good:'chip-good', wait:'chip-wait', caution:'chip-caution' }[b.timing?.status] || 'chip-wait';
  const timingLabel = { good:'✅ 지금 좋아요', wait:'⏳ 조금 기다려요', caution:'⚠️ 주의 필요' }[b.timing?.status] || '분석 중';

  let html = '';

  // 요약
  if (b.summary) html += `<div class="bs"><div class="bs-label">요약</div><div class="bs-val" style="font-size:13px">${b.summary}</div></div>`;

  // 타이밍 (공통)
  if (b.timing) html += `
    <div class="bs">
      <div class="bs-label">타이밍</div>
      <div class="timing-chip ${timingClass}">${timingLabel}</div>
      <div class="bs-sub">${b.timing.reason || ''}</div>
    </div>`;

  // 상품 전용
  if (cat === 'product') {
    if (nd) html += `
      <div class="bs">
        <div class="bs-label">최저가</div>
        <div class="price-big">${fmt(nd.minPrice)}</div>
        <div class="bs-sub">${nd.minMall} · ${nd.itemCount}개 쇼핑몰 비교</div>
      </div>`;
    if (b.recommended) html += `
      <div class="bs rec-box">
        <div class="bs-label">내 성향 추천 (${pref})</div>
        <div class="bs-val">${b.recommended.mall}</div>
        <div class="bs-sub">${b.recommended.reason}</div>
      </div>`;
    if (b.delivery || b.official) html += `<div class="grid2">
      ${b.delivery ? `<div class="bs"><div class="bs-label">📦 배송</div><div class="bs-val">${b.delivery.mall}</div><div class="bs-sub">${b.delivery.type}</div></div>` : ''}
      ${b.official ? `<div class="bs"><div class="bs-label">🛡 공식몰</div><div class="bs-val">${b.official.mall}</div><div class="bs-sub">${b.official.note}</div></div>` : ''}
    </div>`;
    if (nd?.allMalls?.length) html += `<div class="bs"><div class="bs-label">판매처</div><div class="bs-sub">${nd.allMalls.join(' · ')}</div></div>`;
  }

  // 여행 전용
  if (cat === 'travel') {
    if (b.timing?.season) html += `<div class="bs"><div class="bs-label">🗓 시즌</div><div class="bs-val">${b.timing.season}</div></div>`;
    if (b.flight) html += `<div class="bs"><div class="bs-label">✈️ 항공권</div><div class="bs-val">${b.flight.note}</div><div class="bs-sub">${b.flight.tip}</div></div>`;
    if (b.hotel)  html += `<div class="bs"><div class="bs-label">🏨 숙박</div><div class="bs-val">${b.hotel.avgPrice}</div><div class="bs-sub">${b.hotel.note}</div></div>`;
    if (b.visa)   html += `<div class="bs"><div class="bs-label">📋 비자</div><div class="bs-val">${b.visa.required ? '필요' : '불필요'}</div><div class="bs-sub">${b.visa.note}</div></div>`;
    if (b.budget) html += `<div class="bs"><div class="bs-label">💰 예산</div><div class="bs-sub">최소 ${b.budget.min} · 평균 ${b.budget.avg}</div></div>`;
    if (b.tips?.length) html += `<div class="bs"><div class="bs-label">💡 팁</div><ul class="tips-list">${b.tips.map(t=>`<li>${t}</li>`).join('')}</ul></div>`;
  }

  // 자동차 전용
  if (cat === 'car') {
    if (b.price)    html += `<div class="bs"><div class="bs-label">💰 가격</div><div class="bs-val">${b.price.base}</div><div class="bs-sub">${b.price.note}</div></div>`;
    if (b.subsidy)  html += `<div class="bs"><div class="bs-label">🏛 보조금</div><div class="bs-val">${b.subsidy.available ? b.subsidy.amount : '해당 없음'}</div><div class="bs-sub">${b.subsidy.note}</div></div>`;
    if (b.delivery) html += `<div class="bs"><div class="bs-label">🚗 출고</div><div class="bs-val">${b.delivery.period}</div><div class="bs-sub">${b.delivery.note}</div></div>`;
    if (b.promo)    html += `<div class="bs"><div class="bs-label">🎁 프로모션</div><div class="bs-val">${b.promo.active ? '진행 중' : '없음'}</div><div class="bs-sub">${b.promo.note}</div></div>`;
    if (b.newModel) html += `<div class="bs"><div class="bs-label">🆕 신모델</div><div class="bs-val">${b.newModel.expected ? '예정 있음' : '없음'}</div><div class="bs-sub">${b.newModel.note}</div></div>`;
  }

  // 구독 전용
  if (cat === 'sub') {
    if (b.price)       html += `<div class="bs"><div class="bs-label">💳 요금</div><div class="bs-val">${b.price.monthly}</div><div class="bs-sub">${b.price.note}</div></div>`;
    if (b.exchange)    html += `<div class="bs"><div class="bs-label">💱 환율</div><div class="bs-sub">${b.exchange.note}</div></div>`;
    if (b.competitors?.length) html += `<div class="bs"><div class="bs-label">🔀 대안 서비스</div>${b.competitors.map(c=>`<div class="bs-sub" style="margin-top:4px"><strong>${c.name}</strong>: ${c.note}</div>`).join('')}</div>`;
    if (b.recent)      html += `<div class="bs"><div class="bs-label">🆕 최근 변경</div><div class="bs-sub">${b.recent.changes}<br>${b.recent.note}</div></div>`;
  }

  // 교육 전용
  if (cat === 'edu') {
    if (b.platforms?.length) html += `<div class="bs"><div class="bs-label">🎓 플랫폼</div>${b.platforms.map(p=>`<div class="bs-sub" style="margin-top:4px"><strong>${p.name}</strong> ${p.price} — ${p.note}</div>`).join('')}</div>`;
    if (b.freeOptions) html += `<div class="bs"><div class="bs-label">🆓 무료 옵션</div><div class="bs-val">${b.freeOptions.available ? '있음' : '없음'}</div><div class="bs-sub">${b.freeOptions.note}</div></div>`;
    if (b.duration)    html += `<div class="bs"><div class="bs-label">⏱ 예상 기간</div><div class="bs-sub">${b.duration.note}</div></div>`;
    if (b.tips?.length) html += `<div class="bs"><div class="bs-label">💡 학습 팁</div><ul class="tips-list">${b.tips.map(t=>`<li>${t}</li>`).join('')}</ul></div>`;
  }

  // 기타
  if (cat === 'other') {
    if (b.overview) html += `<div class="bs"><div class="bs-sub">${b.overview}</div></div>`;
    if (b.tips?.length) html += `<div class="bs"><div class="bs-label">💡 알아둘 점</div><ul class="tips-list">${b.tips.map(t=>`<li>${t}</li>`).join('')}</ul></div>`;
  }

  // 주의사항 (공통)
  if (b.notice?.length) html += `<div class="bs"><div class="bs-label">📌 주의사항</div><ul class="notice-list">${b.notice.map(n=>`<li>${n}</li>`).join('')}</ul></div>`;

  // 재분석 버튼
  html += `<button class="btn-save" style="margin-top:4px" id="btnReInner">🔄 최신 정보로 다시 분석</button>`;

  body.innerHTML = html;
  document.getElementById('btnReInner')?.addEventListener('click', () => {
    const it2 = items.find(x => x.id === curId);
    if (!it2) return;
    it2.naverData = null; it2.briefing = null; it2.briefedAt = null;
    loadBriefing(it2);
  });
}

// ── 이벤트 ────────────────────────────────────────────────────────────────────
document.getElementById('btnAdd').addEventListener('click', addItem);
document.getElementById('si').addEventListener('keydown', e => { if (e.key==='Enter') addItem(); });

async function addItem() {
  const input = document.getElementById('si');
  const name  = input.value.trim();
  if (!name) return;
  if (items.find(i => i.name === name)) { toast('이미 담은 항목입니다'); return; }

  // 카테고리 자동 감지
  const r = await chrome.runtime.sendMessage({ type:'DETECT_CATEGORY', name });
  const category = r?.category || 'other';

  items.unshift({ id: uid(), name, category, naverData: null, briefing: null, addedAt: Date.now() });
  await save();
  input.value = '';
  render();
  toast(`"${name}" 담겼습니다 ${CAT[category]?.emoji || ''}`);
}

document.getElementById('listEl').addEventListener('click', async e => {
  const del = e.target.closest('.icard-del');
  if (del) { e.stopPropagation(); items = items.filter(i => i.id !== del.dataset.id); await save(); render(); return; }
  const card = e.target.closest('.icard');
  if (card) showBriefing(card.dataset.id);
});

document.getElementById('btnBack').addEventListener('click', hideBriefing);
document.getElementById('btnRe').addEventListener('click', () => {
  const it = items.find(x => x.id === curId);
  if (!it) return;
  it.naverData = null; it.briefing = null; it.briefedAt = null;
  loadBriefing(it);
});

// 필터
document.getElementById('filters').addEventListener('click', e => {
  const btn = e.target.closest('.ftab');
  if (!btn) return;
  document.querySelectorAll('.ftab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  filterCat = btn.dataset.cat;
  document.getElementById('listEl').style.display = '';
  document.getElementById('sv').classList.remove('on');
  render();
});

// 설정 버튼
document.getElementById('btnCfg').addEventListener('click', () => {
  const on = document.getElementById('sv').classList.toggle('on');
  document.getElementById('listEl').style.display = on ? 'none' : '';
});

document.getElementById('btnSave').addEventListener('click', async () => {
  config.naverClientId     = document.getElementById('nid').value.trim();
  config.naverClientSecret = document.getElementById('nsec').value.trim();
  config.openaiKey         = document.getElementById('okey').value.trim();
  await save();
  toast('설정 저장됨');
});

function syncSettingsUI() {
  document.getElementById('nid').value  = config.naverClientId     || '';
  document.getElementById('nsec').value = config.naverClientSecret || '';
  document.getElementById('okey').value = config.openaiKey         || '';
  document.querySelectorAll('.pref-btn').forEach(b => b.classList.toggle('active', b.dataset.p === pref));
}

document.getElementById('prefGrid').addEventListener('click', async e => {
  const btn = e.target.closest('.pref-btn');
  if (!btn) return;
  pref = btn.dataset.p;
  document.querySelectorAll('.pref-btn').forEach(b => b.classList.toggle('active', b === btn));
  await save();
  toast('성향: ' + pref);
});

// 토스트
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2200);
}

load();
