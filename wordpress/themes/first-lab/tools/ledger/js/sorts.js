// 쓴 곳 이름 → 분류. 자주 쓰는 가게 이름은 여기 적고, 사람이 고친 것은 따로 기억함(book.js 의 rules)
/** 분류. 이름은 엑셀에도 그대로 나감 */
export const SORTS = {
  food: '외식·배달', cafe: '카페·간식', mart: '장보기·편의점', shop: '쇼핑', ride: '교통·택시', car: '자동차', home: '집·공과금', phone: '통신·구독',
  health: '병원·약국', school: '교육', fun: '여가·여행', money: '보험·세금·이자', gift: '경조사·선물', etc: '그 밖에', none: '아직 안 나눔',
};
/** 쓴 돈으로 세지 않는 것 */
export const ASIDE = { bill: '카드값', move: '세지 않기' };
export const EARNED = { pay: '월급·들어온 돈' };
export const nameOf = (id) => SORTS[id] ?? ASIDE[id] ?? EARNED[id] ?? SORTS.none;

/** 긴 말이 이김 ('쿠팡이츠'는 '쿠팡'보다 배달, '이자카야'는 '이자'보다 술집). none 은 짧은 말에 잘못 걸리는 것 */
const BOOK = [
  ['none', '스마트 스마트폰 마라톤 카카오페이 네이버페이 토스페이'],
  ['food', '쿠팡이츠 배달의민족 우아한형제 배민 요기요 위대한상상 땡겨요 먹깨비'],
  ['phone', '유튜브 youtube 넷플릭스 netflix 티빙 tving 웨이브 콘텐츠웨이브 왓챠 디즈니 disney 멜론 지니뮤직 스포티파이 spotify 벅스 밀리의서재 리디 윌라 네이버플러스 쿠팡와우 로켓와우 와우멤버십 애플서비스 apple.com/bill itunes 구글플레이 googleplay 구글페이먼트 googleone google*google openai chatgpt anthropic claude 노션 notion 어도비 adobe 마이크로소프트 microsoft 캔바 canva dropbox 드롭박스 icloud skt sk텔레콤 에스케이텔레콤 kt통신 케이티통신 케이티 lgu+ lg유플러스 엘지유플러스 유플러스 알뜰폰 헬로모바일 티플러스 프리티 리브모바일 sk브로드밴드 에스케이브로드밴드 lg헬로비전 통신요금 휴대폰요금 카카오톡이모티콘 톡서랍'],
  ['car', '주유소 주유 칼텍스 s-oil 에쓰오일 에스오일 sk에너지 현대오일뱅크 hd현대오일뱅크 알뜰주유 충전소 lpg 세차 카센터 스피드메이트 오토큐 블루핸즈 타이어 주차 파킹 parking 카카오t주차 모두의주차 아이파킹 하이패스 hi-pass 도로공사 통행료 고속도로 신공항하이웨이 자동차검사 오토바이 정비 차지비 에버온 환경부충전 테슬라'],
  ['home', '관리비 아파트아이 한국전력 한전 도시가스 가스공사 예스코 삼천리 서울가스 코원에너지 경동도시가스 수도요금 상수도 수도사업 난방공사 월세 임대료 정수기 코웨이 sk매직 쿠쿠홈시스 청호나이스 세탁 크린토피아 런드리 포장이사 이삿짐 집수리 철물 렌탈 경동나비엔 귀뚜라미 보일러 lg전자렌탈 세스코 쓰레기봉투 전기요금'],
  ['money', '보험 화재 생명 손해 해상 국민연금 건강보험 국민건강 국세 지방세 세무서 위택스 홈택스 인터넷지로 과태료 범칙금 등기 대출이자 이자 수수료 연회비 할부수수료 캐피탈 저축은행 증권 메리츠 디비손보'],
  ['health', '병원 의원 약국 한의원 치과 안과 이비인후과 내과 외과 피부과 산부인과 소아과 소아청소년 정형외과 재활의학 신경과 정신건강 비뇨 보건소 의료원 메디컬 클리닉 검진 한방 온누리 헬스케어 안경 렌즈 동물병원 요양'],
  ['school', '학원 교습 어학원 유치원 어린이집 학교 대학교 교육 스터디 독서실 문고 교보 예스24 yes24 알라딘 영풍 인프런 클래스101 패스트캠퍼스 메가스터디 이투스 대성마이맥 ebs 웅진 눈높이 구몬 교원 빨간펜 해커스 에듀 토익 시원스쿨 서점 방과후 과외'],
  ['fun', 'cgv 씨지브이 메가박스 롯데시네마 영화 극장 인터파크 티켓 놀이공원 에버랜드 롯데월드 서울랜드 키자니아 노래방 노래연습장 코인노래 pc방 피씨방 볼링 당구 골프 스크린 헬스 휘트니스 피트니스 필라테스 요가 짐 수영장 스포츠 스포애니 야놀자 여기어때 놀유니버스 에어비앤비 airbnb 아고다 agoda 부킹닷컴 booking 익스피디아 트립닷컴 trip.com 호텔 모텔 펜션 리조트 콘도 캠핑 글램핑 대한항공 아시아나 제주항공 진에어 티웨이 에어부산 이스타 에어서울 하나투어 모두투어 마이리얼트립 클룩 여행 면세점 렌터카 렌트카 쏘카 그린카 스팀 steam 넥슨 엔씨소프트 닌텐도 네이버웹툰 카카오페이지 playstation 플레이스테이션 게임 박물관 미술관 워터파크 스키 레저 찜질방 사우나 목욕'],
  ['ride', '티머니 tmoney 캐시비 이동의즐거움 지하철 메트로 서울교통공사 코레일 korail ktx 한국철도 철도공사 srt 수서고속 에스알 고속버스 시외버스 버스 택시 카카오t 카카오모빌리티 우티 uber 타다 아이엠택시 따릉이 킥고잉 지쿠 빔모빌리티 공항철도 공항리무진 교통카드 후불교통 교통대금 신분당선'],
  ['cafe', '스타벅스 starbucks 투썸 이디야 메가엠지씨 메가커피 메가mgc 컴포즈 빽다방 커피빈 할리스 엔제리너스 파스쿠찌 폴바셋 탐앤탐스 더벤티 매머드 하삼동 블루보틀 공차 팔공티 카페 cafe 커피 coffee 로스터 베이커리 제과 빵 파리바게뜨 파리바게트 뚜레쥬르 성심당 던킨 크리스피크림 배스킨라빈스 비알코리아 설빙 디저트 케이크 케익 도넛 와플 아이스크림 요거트 요아정 마카롱 노티드 떡집 쥬씨 쥬스 주스 과자 탕후루 앤티앤스'],
  ['mart', '이마트 롯데마트 홈플러스 코스트코 costco 트레이더스 하나로마트 농협하나로 농산물 축산 정육 수산 청과 과일 반찬 마트 슈퍼 수퍼 gs더프레시 노브랜드 킴스클럽 식자재 컬리 마켓컬리 오아시스 ssg 정육각 초록마을 한살림 자연드림 gs25 지에스25 cu 씨유 세븐일레븐 코리아세븐 이마트24 미니스톱 스토리웨이 편의점 시장 떡방앗간'],
  ['gift', '축의 부의 조의 경조 화환 꽃집 플라워 꽃 카카오선물하기 선물하기 기부 후원 유니세프 월드비전 굿네이버스 초록우산 적십자 교회 성당 헌금 용돈'],
  ['food', '맥도날드 버거킹 롯데리아 맘스터치 kfc 케이에프씨 노브랜드버거 쉐이크쉑 써브웨이 subway 이삭토스트 피자 도미노 파파존스 치킨 비비큐 bbq bhc 교촌 굽네 네네 푸라닭 처갓집 김밥 분식 떡볶이 신전 엽기 국밥 국수 냉면 칼국수 만두 라면 라멘 우동 돈까스 돈카츠 초밥 스시 횟집 회센터 고기 갈비 삼겹 곱창 막창 족발 보쌈 순대 해장국 설렁탕 곰탕 감자탕 찌개 백반 한식 중식 일식 양식 중국집 반점 짜장 짬뽕 마라 훠궈 쌀국수 파스타 스테이크 뷔페 애슐리 빕스 아웃백 본죽 죽 한솥 도시락 식당 식품접객 음식점 레스토랑 다이닝 키친 포차 주점 호프 맥주 이자카야 술집 와인 푸드 밥 집밥 쭈꾸미 낙지 오리고기 오리구이 닭 닭갈비 장어 추어탕 샤브 덮밥 밥상 카레 타코 샐러드 샐러디 구내식당 급식 아워홈 cj프레시웨이 휴게소'],
  ['shop', '쿠팡 coupang 네이버 naver npay 11번가 십일번가 g마켓 지마켓 옥션 이베이 위메프 티몬 인터파크쇼핑 카카오커머스 톡딜 알리익스프레스 aliexpress 알리페이 테무 temu 쉬인 shein 아마존 amazon 무신사 29cm 이십구센티 에이블리 지그재그 카카오스타일 브랜디 크림 kream 당근 번개장터 중고나라 다이소 아성다이소 올리브영 씨제이올리브영 랄라블라 시코르 이케아 ikea 오늘의집 버킷플레이스 한샘 무인양품 유니클로 uniqlo 자라 zara 에이치앤엠 h&m 스파오 탑텐 나이키 nike 아디다스 뉴발란스 신세계 현대백화점 롯데백화점 갤러리아 백화점 아울렛 스타필드 하이마트 전자랜드 삼성전자 애플스토어 apple 문구 아트박스 화장품 의류 옷 신발 안경 가구 홈쇼핑 cj온스타일 gs샵 gsshop 미용 헤어 네일 이발 바버 뷰티 살롱 레이저 왁싱 펫 반려 세포라 사진관 스튜디오 옷가게 네이버쇼핑'],
];
const clean = (text) => String(text).normalize('NFKC').toLowerCase().replace(/[\s_]+/g, '').replace(/주식회사|\(주\)|㈜|유한회사|\(유\)/g, '');
const WORDS = BOOK.map(([id, list]) => [id, list.split(' ').map((w) => (/^[a-z]{2,3}$/.test(w) ? new RegExp(`(^|[^a-z])${w}([^a-z]|$)`) : w.length === 1 ? new RegExp(`${w}$`) : clean(w) || w)).map((word, i) => [word, list.split(' ')[i].length])]);
const has = (text, word) => (word instanceof RegExp ? word.test(text) : text.includes(word));
/** 이름에 든 말 가운데 가장 긴 것의 분류 */
function hit(text) {
  let [best, most] = [null, 0];
  if (text) for (const [id, list] of WORDS) for (const [word, size] of list) if (size > most && has(text, word)) [best, most] = [id, size];
  return best === 'none' ? null : best;
}
/** 업종·분류 칸에 적힌 말 → 분류 (카드사와 다른 가계부의 말) */
const SAID = { 식비: 'food', 외식: 'food', 배달: 'food', 음식점: 'food', 일반음식점: 'food', '카페/간식': 'cafe', 카페: 'cafe', 간식: 'cafe', 생활: 'home', '주거/통신': 'home', 주거: 'home', 공과금: 'home', 통신: 'phone', 교통: 'ride', 자동차: 'car', '의료/건강': 'health', 의료: 'health', 병원: 'health', '교육/학습': 'school', 교육: 'school', '문화/여가': 'fun', 문화: 'fun', '여행/숙박': 'fun', 여행: 'fun', 온라인쇼핑: 'shop', '패션/쇼핑': 'shop', '뷰티/미용': 'shop', 쇼핑: 'shop', 금융: 'money', 보험: 'money', 세금: 'money', '경조/선물': 'gift', 경조사: 'gift', 급여: 'pay', 월급: 'pay', 편의점: 'mart', 마트: 'mart', 슈퍼마켓: 'mart', 할인점: 'mart', 주유: 'car', 주유소: 'car', 이체: 'move', 내계좌이체: 'move', 카드대금: 'bill', 저축: 'move', 투자: 'move' };
const OURS = Object.fromEntries(Object.entries({ ...SORTS, ...ASIDE, ...EARNED }).map(([id, name]) => [clean(name), id]));

const BILL = /(신한|삼성|현대|롯데|하나|우리|국민|kb|bc|비씨|nh|농협|씨티|ibk)카드|카드(대금|값|결제대금|이용대금|출금)/;
/** 쓴 곳 하나의 분류를 짐작. 모르면 none */
export function guess({ who, sort, trade, note = '', way, bank }) {
  const said = sort && (OURS[clean(sort)] ?? SAID[clean(sort)]);
  if (said && said !== 'none') return said;
  const name = clean(who);
  if (way === 'in') return 'pay';
  if (bank && (BILL.test(name) || /카드대금/.test(clean(note))) && !/체크|교통/.test(name + clean(note))) return 'bill';
  if (bank && /적금|예금|청약|저축|isa|irp|투자|cma/.test(name)) return 'move';
  return hit(name) ?? SAID[clean(trade)] ?? hit(clean(trade)) ?? 'none';
}
/** 같은 가게로 볼 이름 */
export const whoKey = (who) => clean(who).replace(/[^0-9a-z가-힣ㄱ-ㆎ一-龥ぁ-ヿ]/g, '') || clean(who);
