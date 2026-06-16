// Side Panel 열기
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// 카테고리 정의
const CATEGORIES = {
  product:  { emoji: '🛍', label: '상품'   },
  travel:   { emoji: '✈️', label: '여행'   },
  car:      { emoji: '🚗', label: '자동차' },
  sub:      { emoji: '💳', label: '구독'   },
  edu:      { emoji: '📚', label: '교육'   },
  other:    { emoji: '📌', label: '기타'   },
};

// 카테고리 키워드 감지 (GPT 없어도 빠른 로컬 감지)
function detectCategory(name) {
  const n = name.toLowerCase();
  if (/여행|항공|호텔|리조트|유람선|크루즈|투어|숙소|비행|해외|국내|제주|도쿄|오사카|방콕|파리|뉴욕|LA|미국|일본|유럽|동남아|괌|하와이/.test(n)) return 'travel';
  if (/자동차|차|테슬라|모델|현대|기아|제네시스|BMW|벤츠|아우디|EV|전기차|SUV|세단/.test(n)) return 'car';
  if (/구독|플러스|프리미엄|멤버십|GPT|Claude|Netflix|유튜브|스포티파이|월정액/.test(n)) return 'sub';
  if (/공부|학습|강의|코딩|영어|일본어|자격증|시험|강좌|클래스|유데미|인프런/.test(n)) return 'edu';
  if (/맥북|아이폰|갤럭시|노트북|태블릿|에어팟|TV|냉장고|세탁기|에어컨|청소기|카메라|로보락|다이슨/.test(n)) return 'product';
  return 'product'; // 기본값
}

// 메시지 라우터
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'DETECT_CATEGORY') {
    sendResponse({ category: detectCategory(msg.name) });
    return false;
  }
  if (msg.type === 'SEARCH_PRODUCT') {
    searchNaver(msg.query)
      .then(d  => sendResponse({ ok: true,  data: d }))
      .catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
  if (msg.type === 'GET_BRIEFING') {
    getBriefing(msg.item, msg.naverData)
      .then(b  => sendResponse({ ok: true,  briefing: b }))
      .catch(e => sendResponse({ ok: false, error: e.message }));
    return true;
  }
});

// 네이버 쇼핑 검색 (상품 카테고리용)
async function searchNaver(query) {
  const { config } = await chrome.storage.local.get('config');
  const id  = config?.naverClientId     || '';
  const sec = config?.naverClientSecret || '';
  if (!id) throw new Error('네이버 API 키를 설정해주세요');

  const res = await fetch(
    `https://openapi.naver.com/v1/search/shop.json?query=${encodeURIComponent(query)}&display=10&sort=asc`,
    { headers: { 'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': sec } }
  );
  if (!res.ok) throw new Error(`네이버 API ${res.status}`);
  const json = await res.json();
  const items = json.items || [];
  if (!items.length) return null;

  const prices  = items.map(i => parseInt(i.lprice)).filter(Boolean);
  const min     = Math.min(...prices);
  const minItem = items.find(i => parseInt(i.lprice) === min);
  return {
    minPrice: min,
    minMall:  minItem?.mallName || '',
    title:    minItem?.title?.replace(/<[^>]+>/g, '') || query,
    image:    minItem?.image || '',
    allMalls: [...new Set(items.map(i => i.mallName))].slice(0, 8),
    itemCount: items.length,
    fetchedAt: Date.now(),
  };
}

// GPT 브리핑 — 카테고리별 다른 프롬프트
async function getBriefing(item, naverData) {
  const { config, pref } = await chrome.storage.local.get(['config', 'pref']);
  const key = config?.openaiKey || '';
  if (!key) throw new Error('OpenAI API 키를 설정해주세요');

  const today    = new Date().toISOString().split('T')[0];
  const category = item.category || 'product';
  const userPref = pref || '균형형';

  const PROMPTS = {
    product: `
상품명: ${item.name}
오늘: ${today}
최저가: ${naverData?.minPrice ? naverData.minPrice.toLocaleString() + '원 (' + naverData.minMall + ')' : '모름'}
판매처: ${naverData?.allMalls?.join(', ') || ''}
사용자 성향: ${userPref}

JSON으로 응답:
{
  "summary": "한 줄 요약 (30자)",
  "lowestPrice": { "price": 숫자, "mall": "몰명", "note": "설명" },
  "recommended": { "mall": "성향기준 추천몰", "reason": "이유" },
  "timing": { "status": "good|wait|caution", "reason": "이유" },
  "delivery": { "mall": "몰명", "type": "배송종류" },
  "official": { "mall": "공식판매처", "note": "설명" },
  "notice": ["주의사항1", "주의사항2"]
}`,

    travel: `
여행지/상품: ${item.name}
오늘: ${today}

JSON으로 응답 (한국인 기준):
{
  "summary": "한 줄 요약 (30자)",
  "timing": { "status": "good|wait|caution", "season": "현재 시즌", "reason": "지금 가기 좋은/나쁜 이유" },
  "flight": { "note": "항공권 현황", "tip": "저렴하게 사는 팁" },
  "hotel": { "note": "숙박 현황", "avgPrice": "평균 가격대" },
  "visa": { "required": true또는false, "note": "비자/ESTA 설명" },
  "budget": { "min": "최소 예산", "avg": "평균 예산" },
  "tips": ["알아둘 팁1", "알아둘 팁2", "알아둘 팁3"],
  "notice": ["주의사항1"]
}`,

    car: `
차량: ${item.name}
오늘: ${today}

JSON으로 응답 (한국 기준):
{
  "summary": "한 줄 요약 (30자)",
  "price": { "base": "기본가격", "note": "가격 설명" },
  "subsidy": { "available": true또는false, "amount": "보조금 금액", "note": "보조금 설명" },
  "delivery": { "period": "출고 대기기간", "note": "출고 현황" },
  "promo": { "active": true또는false, "note": "현재 프로모션" },
  "newModel": { "expected": true또는false, "note": "신형/부분변경 소식" },
  "timing": { "status": "good|wait|caution", "reason": "구매 타이밍 이유" },
  "notice": ["주의사항1", "주의사항2"]
}`,

    sub: `
구독 서비스: ${item.name}
오늘: ${today}

JSON으로 응답:
{
  "summary": "한 줄 요약 (30자)",
  "price": { "monthly": "월정액", "note": "요금 설명" },
  "exchange": { "note": "환율 영향 (해외서비스인 경우)" },
  "competitors": [{ "name": "경쟁서비스", "note": "비교 설명" }],
  "recent": { "changes": "최근 변경사항", "note": "주요 업데이트" },
  "timing": { "status": "good|wait|caution", "reason": "구독 시작 타이밍" },
  "notice": ["주의사항1"]
}`,

    edu: `
교육/학습: ${item.name}
오늘: ${today}

JSON으로 응답:
{
  "summary": "한 줄 요약 (30자)",
  "platforms": [{ "name": "플랫폼명", "price": "가격", "note": "특징" }],
  "freeOptions": { "available": true또는false, "note": "무료 학습 옵션" },
  "duration": { "note": "목표 달성 예상 기간" },
  "timing": { "status": "good|wait|caution", "reason": "지금 시작하기 좋은 이유" },
  "tips": ["학습 팁1", "학습 팁2"],
  "notice": ["주의사항1"]
}`,

    other: `
관심 항목: ${item.name}
오늘: ${today}

JSON으로 응답:
{
  "summary": "한 줄 요약 (30자)",
  "overview": "전반적인 정보 설명",
  "timing": { "status": "good|wait|caution", "reason": "이유" },
  "tips": ["알아둘 점1", "알아둘 점2", "알아둘 점3"],
  "notice": ["주의사항"]
}`,
  };

  const prompt = `당신은 한국 사용자를 위한 AI 정보 비서입니다.\n${PROMPTS[category] || PROMPTS.other}\n\nJSON만 반환하세요.`;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      max_tokens: 700,
    })
  });
  if (!res.ok) throw new Error(`OpenAI ${res.status}`);
  const data = await res.json();
  const text = data.choices[0].message.content.trim().replace(/^```json?\n?/, '').replace(/\n?```$/, '');
  return JSON.parse(text);
}
