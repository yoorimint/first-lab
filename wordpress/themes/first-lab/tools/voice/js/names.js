// 자주 쓰는 영어 낱말의 한글 소리. '영어 읽는 법' 칸을 미리 채움. 아는 낱말로만 된 이름만 채움
const SAID = {
  cafe: '카페', coffee: '커피', mega: '메가', starbucks: '스타벅스', shop: '샵', store: '스토어', mart: '마트', market: '마켓', beauty: '뷰티', hair: '헤어', nail: '네일', food: '푸드', house: '하우스', home: '홈', room: '룸', kitchen: '키친', pizza: '피자', burger: '버거', chicken: '치킨', bakery: '베이커리', studio: '스튜디오', gym: '짐', fitness: '피트니스', yoga: '요가', class: '클래스', academy: '아카데미', center: '센터',
  youtube: '유튜브', shorts: '쇼츠', vlog: '브이로그', instagram: '인스타그램', facebook: '페이스북', tiktok: '틱톡', netflix: '넷플릭스', google: '구글', naver: '네이버', kakao: '카카오', kakaotalk: '카카오톡', kakaopay: '카카오페이', chatgpt: '챗지피티', claude: '클로드', gemini: '제미나이', apple: '애플', iphone: '아이폰', ipad: '아이패드', macbook: '맥북', airpods: '에어팟', samsung: '삼성', galaxy: '갤럭시', windows: '윈도우', excel: '엑셀', word: '워드', zoom: '줌', email: '이메일', app: '앱', web: '웹', online: '온라인', offline: '오프라인', live: '라이브', link: '링크', qr: '큐알',
  sale: '세일', event: '이벤트', new: '뉴', open: '오픈', best: '베스트', set: '세트', free: '프리', one: '원', plus: '플러스', pro: '프로', max: '맥스', mini: '미니', premium: '프리미엄', gift: '기프트', point: '포인트', tip: '팁', team: '팀', good: '굿', day: '데이', happy: '해피', birthday: '벌스데이', merry: '메리', christmas: '크리스마스', love: '러브', hello: '헬로', bye: '바이', ok: '오케이', and: '앤드', the: '더',
};

export function guess(name) {
  const words = name.toLowerCase().split(/\s+/).map((word) => SAID[word]);
  return words.every(Boolean) ? words.join(' ') : '';
}
