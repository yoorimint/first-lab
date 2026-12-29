// 예시 가계부: 오늘을 끝으로 석 달 치 가짜 내역
const MONTHLY = [['관리비 행복아파트', 231400, 25, 'bank'], ['넷플릭스', 17000, 7], ['SKT 통신요금', 69000, 21], ['현대해상 보험', 84200, 10], ['스포애니 역삼', 55000, 3]];
const PLACES = [['스타벅스 역삼점', 6100], ['메가엠지씨커피', 3900], ['이마트 성수점', 74300], ['GS25 역삼타운점', 4800], ['쿠팡이츠', 23800], ['우아한형제들', 27500], ['김밥천국', 9500], ['쿠팡(주)', 38900], ['네이버파이낸셜', 21400], ['카카오모빌리티 택시', 12800], ['티머니 지하철', 2800], ['다이소 강남점', 11000], ['SK에너지 주유소', 60000], ['튼튼정형외과', 14600], ['온누리약국', 7200], ['행복식당', 32000], ['하나로마트', 45200], ['교보문고', 18900], ['대성상회', 26500], ['(주)제이앤비', 41000]];
export function sample(today = new Date()) {
  const rows = [];
  const add = (back, date, who, amount, more = {}) => {
    const day = new Date(today.getFullYear(), today.getMonth() - back, date, 12);
    if (day > today) return;
    rows.push({ day: `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`, time: `${String(8 + (amount % 13)).padStart(2, '0')}:${String(amount % 60).padStart(2, '0')}`, who, amount, way: 'out', approve: '', card: '', sort: '', trade: '', note: '', from: '신한카드', ...more });
  };
  for (let back = 2; back >= 0; back -= 1) {
    for (const [who, amount, date, bank] of MONTHLY) add(back, date, who, amount + (who.startsWith('관리비') ? back * 17300 : 0), bank ? { bank: true, from: '국민은행' } : {});
    add(back, 25, '(주)퍼스트상사', 2850000, { way: 'in', bank: true, from: '국민은행', note: '급여' });
    add(back, 14, '신한카드', 912000 + back * 41000, { bank: true, from: '국민은행', note: '카드대금' });
    for (let i = 0; i < 34; i += 1) { const [who, amount] = PLACES[(i * 7 + back * 5) % PLACES.length]; add(back, 1 + ((i * 5 + back * 3) % 28), who, Math.round((amount * (0.8 + ((i * 13 + back) % 9) / 20)) / 100) * 100); }
  }
  return rows;
}
