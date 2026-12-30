// 준비된 대화. 한 줄 = 말하는 이 | 영어 | 우리말 | 한글로 적은 소리. 고치면 automation/make_shadow_sounds.cjs 를 다시 돌려 소리도 새로 만든다 (tests/test_shadow_tool.mjs 가 확인)
// place: 고르는 자리, a·b: 말하는 이를 부르는 말 (혼자 말하면 비움)
const talk = (id, level, title, { place, a, b }, text) => ({ id, level, title, place, lines: text.trim().split('\n').map((line) => { const [who, en, ko, read] = line.split('|').map((part) => part.trim()); return { who, by: who === 'A' ? a : b, en, ko, read }; }) });

export const LEVELS = ['쉬움', '보통', '어려움'];
export const PLACES = ['trip', 'life', 'work'];
export const LESSONS = [
  talk('hello', 0, '처음 만난 사람과 인사하기', { place: 'life', a: '대니얼', b: '제니' }, `
A | Hi, I don't think we've met. | 안녕하세요, 우리 처음 뵙는 것 같아요. | 하이, 아이 돈 띵크 위브 멧
B | No, we haven't. I'm Jenny. | 네, 처음이에요. 저는 제니예요. | 노우, 위 해븐트. 아임 제니
A | Nice to meet you, Jenny. I'm Daniel. | 만나서 반가워요, 제니. 저는 대니얼이에요. | 나이스 투 미츄, 제니. 아임 대니얼
B | Nice to meet you, too. | 저도 반가워요. | 나이스 투 미츄, 투
A | Where are you from? | 어디서 오셨어요? | 웨어 아 유 프럼?
B | I'm from Korea, but I live here now. | 한국에서 왔는데, 지금은 여기 살아요. | 아임 프럼 코리아, 벗 아이 리브 히어 나우
A | How long have you been here? | 여기 계신 지 얼마나 됐어요? | 하우 롱 해뷰 빈 히어?
B | For about two years. | 2년쯤 됐어요. | 포 어바웃 투 이어즈
A | Do you like it here? | 여기 지내기 괜찮아요? | 두 유 라이킷 히어?
B | Yes, I love it. Everyone is so friendly. | 네, 정말 좋아요. 다들 정말 친절해요. | 예스, 아이 러빗. 에브리원 이즈 쏘 프렌들리`),
  talk('cafe', 0, '카페에서 주문하기', { place: 'trip', a: '점원', b: '손님' }, `
A | Hi, what can I get for you? | 안녕하세요, 무엇을 드릴까요? | 하이, 왓 캔 아이 겟 포 유?
B | Can I get an iced coffee, please? | 아이스커피 한 잔 주세요. | 캔 아이 게런 아이스트 커피, 플리즈?
A | Sure. What size would you like? | 네. 어떤 크기로 드릴까요? | 슈어. 왓 사이즈 우쥬 라이크?
B | Medium, please. | 중간 크기로 주세요. | 미디엄, 플리즈
A | Do you want milk or sugar in it? | 우유나 설탕 넣어 드릴까요? | 두 유 원트 밀크 오어 슈거 이닛?
B | Just a little milk, please. | 우유만 조금 넣어 주세요. | 저스트 어 리를 밀크, 플리즈
A | Is that for here or to go? | 드시고 가세요, 가져가세요? | 이즈 댓 포 히어 오어 투 고우?
B | To go, please. | 가져갈게요. | 투 고우, 플리즈
A | That'll be four dollars. | 4달러입니다. | 대를 비 포 달러즈
B | Here you go. Thank you. | 여기 있어요. 고맙습니다. | 히어 유 고우. 땡큐`),
  talk('way', 0, '길 묻기', { place: 'trip', a: '길 묻는 사람', b: '동네 사람' }, `
A | Excuse me. How do I get to the station? | 실례합니다. 역에 어떻게 가나요? | 익스큐즈 미. 하우 두 아이 겟 투 더 스테이션?
B | Go straight for two blocks. | 두 블록 곧장 가세요. | 고우 스트레이트 포 투 블락스
A | Two blocks. And then? | 두 블록이요. 그다음은요? | 투 블락스. 앤 덴?
B | Turn left at the bank. | 은행에서 왼쪽으로 도세요. | 턴 레프트 앳 더 뱅크
A | Is it far from here? | 여기서 먼가요? | 이즈 잇 파 프럼 히어?
B | No, it's about a five minute walk. | 아니요, 걸어서 5분쯤이에요. | 노우, 잇츠 어바웃 어 파이브 미닛 워크
A | Is there a bathroom near the station? | 역 근처에 화장실이 있나요? | 이즈 데어 어 배쓰룸 니어 더 스테이션?
B | Yes, there's one on the first floor. | 네, 1층에 하나 있어요. | 예스, 데어즈 원 온 더 퍼스트 플로어
A | Great. Thanks for your help. | 잘됐네요. 도와주셔서 고맙습니다. | 그레잇. 땡스 포 유어 헬프
B | No problem. Have a good day. | 별말씀을요. 좋은 하루 보내세요. | 노우 프라블럼. 해버 굿 데이`),
  talk('shop', 0, '옷 가게에서 사기', { place: 'life', a: '점원', b: '손님' }, `
A | Are you looking for something? | 찾으시는 거 있으세요? | 아 유 루킹 포 썸띵?
B | I'm just looking around, thanks. | 그냥 둘러보고 있어요, 고맙습니다. | 아임 저스트 루킹 어라운드, 땡스
A | Let me know if you need any help. | 도움이 필요하면 말씀하세요. | 렛 미 노우 이퓨 니드 애니 헬프
B | Actually, do you have this in black? | 저, 이거 검은색으로 있나요? | 액츄얼리, 두 유 해브 디스 인 블랙?
A | Yes, we do. What size do you wear? | 네, 있어요. 몇 사이즈 입으세요? | 예스, 위 두. 왓 사이즈 두 유 웨어?
B | I wear a small. Can I try it on? | 스몰 입어요. 입어 봐도 돼요? | 아이 웨어 어 스몰. 캔 아이 트라이 이론?
A | Of course. The fitting room is over there. | 물론이죠. 탈의실은 저쪽이에요. | 오브 코스. 더 피팅 룸 이즈 오버 데어
B | It's a little tight. Do you have a bigger one? | 조금 끼네요. 더 큰 거 있나요? | 잇츠 어 리를 타잇. 두 유 해버 비거 원?
A | Here's a medium. | 여기 미디엄이요. | 히어즈 어 미디엄
B | This is perfect. I'll take it. | 딱 맞네요. 이걸로 할게요. | 디스 이즈 퍼펙트. 아일 테이킷`),
  talk('weekend', 0, '주말에 뭐 했는지 말하기', { place: 'life', a: '친구 1', b: '친구 2' }, `
A | How was your weekend? | 주말 어떻게 보냈어? | 하우 워즈 유어 위켄드?
B | It was good. I went hiking with my family. | 좋았어. 가족이랑 등산 갔다 왔어. | 잇 워즈 굿. 아이 웬트 하이킹 위드 마이 패밀리
A | That sounds fun. Was it cold? | 재밌었겠다. 추웠어? | 댓 사운즈 펀. 워즈 잇 콜드?
B | A little, but the view was amazing. | 조금, 그래도 경치가 끝내줬어. | 어 리를, 벗 더 뷰 워즈 어메이징
A | Did you take any pictures? | 사진은 찍었어? | 디쥬 테이크 애니 픽쳐즈?
B | Yes, I took a lot. Do you want to see them? | 응, 많이 찍었지. 볼래? | 예스, 아이 툭 얼랏. 두 유 원트 투 씨 뎀?
A | Of course. Wow, this one is beautiful. | 당연하지. 와, 이거 예쁘다. | 오브 코스. 와우, 디스 원 이즈 뷰리풀
B | How about you? What did you do? | 너는? 뭐 했어? | 하우 어바웃 유? 왓 디쥬 두?
A | Nothing special. I stayed home and slept. | 별거 없었어. 집에서 잤어. | 낫띵 스페셜. 아이 스테이드 홈 앤 슬렙트
B | That sounds nice, too. | 그것도 좋네. | 댓 사운즈 나이스, 투`),
  talk('family', 0, '가족 이야기하기', { place: 'life', a: '친구 1', b: '친구 2' }, `
A | Do you have any brothers or sisters? | 형제나 자매가 있어요? | 두 유 해브 애니 브라더즈 오어 시스터즈?
B | Yes, I have an older sister. | 네, 언니가 한 명 있어요. | 예스, 아이 해번 올더 시스터
A | What does she do? | 언니는 무슨 일을 해요? | 왓 더즈 쉬 두?
B | She's a nurse. She works at a big hospital. | 간호사예요. 큰 병원에서 일해요. | 쉬즈 어 널스. 쉬 웍스 애러 빅 하스피틀
A | Do you see her often? | 자주 만나요? | 두 유 씨 허 오픈?
B | We have dinner together every Sunday. | 일요일마다 같이 저녁을 먹어요. | 위 해브 디너 투게더 에브리 썬데이
A | That's nice. I live far away from my family. | 좋네요. 저는 가족과 멀리 떨어져 살아요. | 대츠 나이스. 아이 리브 파러웨이 프럼 마이 패밀리
B | You must miss them a lot. | 많이 보고 싶겠어요. | 유 머스트 미스 뎀 얼랏
A | I do. But I call them every day. | 그래요. 그래도 매일 전화해요. | 아이 두. 벗 아이 콜 뎀 에브리 데이
B | I'm sure they love that. | 가족들이 정말 좋아하실 거예요. | 아임 슈어 데이 러브 댓`),
  talk('taxi', 0, '택시 타기', { place: 'trip', a: '기사', b: '손님' }, `
A | Hi, where are you going? | 안녕하세요, 어디로 가세요? | 하이, 웨어 아 유 고잉?
B | To this address, please. | 이 주소로 가 주세요. | 투 디스 애드레스, 플리즈
A | Okay. It'll take about twenty minutes. | 네. 20분쯤 걸릴 거예요. | 오케이. 이를 테이크 어바웃 트웨니 미닛츠
B | Is there a lot of traffic right now? | 지금 차가 많이 막히나요? | 이즈 데어러 랏 오브 트래픽 라잇 나우?
A | A little. It's always busy at this time. | 조금요. 이 시간에는 늘 붐벼요. | 어 리를. 잇츠 올웨이즈 비지 앳 디스 타임
B | I see. I have a meeting at three. | 그렇군요. 3시에 회의가 있어서요. | 아이 씨. 아이 해버 미링 앳 뜨리
A | Don't worry. You'll be there on time. | 걱정 마세요. 제시간에 도착할 거예요. | 돈 워리. 유을 비 데어 온 타임
B | Could you stop in front of that building? | 저 건물 앞에 세워 주시겠어요? | 쿠쥬 스탑 인 프런트 오브 댓 빌딩?
A | Sure. That's eighteen dollars. | 그럼요. 18달러입니다. | 슈어. 대츠 에이틴 달러즈
B | Keep the change. Thank you. | 잔돈은 괜찮아요. 고맙습니다. | 킵 더 체인지. 땡큐`),
  talk('restaurant', 0, '식당에서 주문하고 부탁하기', { place: 'trip', a: '종업원', b: '손님' }, `
A | Good evening. Do you have a reservation? | 안녕하세요. 예약하셨나요? | 굿 이브닝. 두 유 해버 레저베이션?
B | Yes, under the name Kim. For two people. | 네, 김으로요. 두 명이요. | 예스, 언더 더 네임 킴. 포 투 피플
A | Right this way. Here are your menus. | 이쪽으로 오세요. 메뉴판 여기 있습니다. | 라잇 디스 웨이. 히어 아 유어 메뉴즈
B | What do you recommend here? | 여기는 뭐가 맛있어요? | 왓 두 유 레커멘드 히어?
A | The grilled salmon is very popular. | 연어구이가 인기가 아주 많아요. | 더 그릴드 새먼 이즈 베리 파퓰러
B | I'll have that. Does it come with a salad? | 그걸로 할게요. 샐러드가 같이 나오나요? | 아일 해브 댓. 더즈 잇 컴 위더 샐러드?
A | Yes, it does. Anything to drink? | 네, 나와요. 마실 것은요? | 예스, 잇 더즈. 애니띵 투 드링크?
B | Just water for now, please. | 일단 물만 주세요. | 저스트 워러 포 나우, 플리즈
A | I'll be right back with your drinks. | 음료 바로 가져다드릴게요. | 아일 비 라잇 백 위드 유어 드링스
B | Sorry, could we also get an extra plate? | 저기, 접시도 하나 더 주실 수 있을까요? | 쏘리, 쿠드 위 올쏘 게런 엑스트라 플레이트?`),
  talk('checkin', 0, '공항에서 짐 부치고 표 받기', { place: 'trip', a: '항공사 직원', b: '손님' }, `
A | Good morning. May I see your passport? | 안녕하세요. 여권 보여 주시겠어요? | 굿 모닝. 메이 아이 씨 유어 패스포트?
B | Here you go. I'm flying to New York. | 여기요. 뉴욕으로 가요. | 히어 유 고우. 아임 플라잉 투 뉴욕
A | Do you have any bags to check? | 부치실 짐 있으세요? | 두 유 해브 애니 백즈 투 체크?
B | Just this one. Is it too heavy? | 이거 하나요. 너무 무거운가요? | 저스트 디스 원. 이즈 잇 투 헤비?
A | No, it's fine. Window or aisle? | 아니요, 괜찮아요. 창가요, 통로요? | 노우, 잇츠 파인. 윈도우 오어 아일?
B | A window seat, please. | 창가 자리로 주세요. | 어 윈도우 씻, 플리즈
A | Here is your boarding pass. | 탑승권 여기 있습니다. | 히어 이즈 유어 보딩 패스
B | Thank you. Where is the gate? | 고맙습니다. 탑승구는 어디예요? | 땡큐. 웨어 이즈 더 게이트?
A | Go through security and turn right. | 보안 검색대를 지나 오른쪽으로 가세요. | 고우 뜨루 씨큐리티 앤 턴 라잇
B | What time does boarding start? | 탑승은 몇 시에 시작해요? | 왓 타임 더즈 보딩 스타트?`),
  talk('arrive', 0, '입국 심사받기', { place: 'trip', a: '심사관', b: '여행객' }, `
A | Next, please. What's the purpose of your visit? | 다음 분이요. 방문 목적이 무엇인가요? | 넥스트, 플리즈. 왓츠 더 퍼포즈 오브 유어 비짓?
B | I'm here on vacation. | 휴가로 왔어요. | 아임 히어 온 베이케이션
A | How long are you staying? | 얼마나 머무르세요? | 하우 롱 아 유 스테잉?
B | For ten days. | 열흘이요. | 포 텐 데이즈
A | Where will you be staying? | 어디에서 묵으세요? | 웨어 윌 유 비 스테잉?
B | At a hotel near the station. Here's the address. | 역 근처 호텔이요. 주소 여기 있어요. | 애러 호텔 니어 더 스테이션. 히어즈 디 애드레스
A | Are you traveling alone? | 혼자 여행하세요? | 아 유 트래블링 얼론?
B | No, I'm with my family. | 아니요, 가족과 함께요. | 노우, 아임 위드 마이 패밀리
A | Do you have anything to declare? | 신고할 물건 있으세요? | 두 유 해브 애니띵 투 디클레어?
B | No, I don't. | 아니요, 없어요. | 노우, 아이 돈트`),
  talk('hotel', 1, '호텔에서 체크인하기', { place: 'trip', a: '호텔 직원', b: '손님' }, `
A | Welcome. How can I help you? | 어서 오세요. 무엇을 도와드릴까요? | 웰컴. 하우 캔 아이 헬프 유?
B | I'd like to check in, please. | 체크인하려고요. | 아이드 라이크 투 체크인, 플리즈
A | May I see your passport? | 여권을 보여 주시겠어요? | 메이 아이 씨 유어 패스포트?
B | Here it is. I booked a room for three nights. | 여기 있어요. 3박 예약했어요. | 히어 이리즈. 아이 북트 어 룸 포 뜨리 나잇츠
A | Your room is on the seventh floor. | 방은 7층입니다. | 유어 룸 이즈 온 더 세븐쓰 플로어
B | What time is breakfast served? | 아침 식사는 몇 시에 나오나요? | 왓 타임 이즈 브렉퍼스트 서브드?
A | From six thirty to ten, on the second floor. | 6시 반부터 10시까지, 2층에서요. | 프럼 씩스 써리 투 텐, 온 더 세컨드 플로어
B | Could I leave my bags here after I check out? | 체크아웃한 뒤에 가방을 맡길 수 있나요? | 쿠드 아이 리브 마이 백즈 히어 애프터 아이 체크아웃?
A | Of course. Just bring them to the front desk. | 물론이죠. 프런트로 가져오시면 됩니다. | 오브 코스. 저스트 브링 뎀 투 더 프런트 데스크
B | Perfect. Is there a gym in the hotel? | 좋네요. 호텔에 헬스장이 있나요? | 퍼펙트. 이즈 데어러 짐 인 더 호텔?`),
  talk('airport', 1, '공항에서 비행기 놓쳤을 때', { place: 'trip', a: '손님', b: '항공사 직원' }, `
A | Excuse me, I think I missed my flight. | 저기요, 비행기를 놓친 것 같아요. | 익스큐즈 미, 아이 띵크 아이 미스트 마이 플라잇
B | Let me check. Can I see your ticket? | 확인해 볼게요. 표를 보여 주시겠어요? | 렛 미 체크. 캔 아이 씨 유어 티켓?
A | Here you are. My first flight was delayed. | 여기요. 첫 번째 비행기가 늦어졌어요. | 히어 유 아. 마이 퍼스트 플라잇 워즈 딜레이드
B | I'm sorry about that. Let me find another one. | 죄송합니다. 다른 비행기를 찾아볼게요. | 아임 쏘리 어바웃 댓. 렛 미 파인드 어나더 원
A | Is there anything leaving today? | 오늘 떠나는 게 있을까요? | 이즈 데어 애니띵 리빙 투데이?
B | There's one at nine o'clock. It has two seats left. | 9시 것이 있어요. 두 자리 남았네요. | 데어즈 원 앳 나인 어클락. 잇 해즈 투 싯츠 레프트
A | I'll take it. Do I have to pay extra? | 그걸로 할게요. 돈을 더 내야 하나요? | 아일 테이킷. 두 아이 해브 투 페이 엑스트라?
B | No, there's no extra charge. | 아니요, 추가 요금은 없습니다. | 노우, 데어즈 노우 엑스트라 차지
A | What about my suitcase? | 제 여행 가방은요? | 왓 어바웃 마이 수트케이스?
B | It will be moved to your new flight. | 새 비행기로 옮겨질 거예요. | 잇 윌 비 무브드 투 유어 뉴 플라잇`),
  talk('doctor', 1, '병원에서 아픈 곳 설명하기', { place: 'life', a: '의사', b: '환자' }, `
A | What seems to be the problem? | 어디가 불편하세요? | 왓 씸즈 투 비 더 프라블럼?
B | I've had a sore throat since yesterday. | 어제부터 목이 아파요. | 아이브 해더 쏘어 뜨로트 씬스 예스터데이
A | Do you have a fever? | 열이 있나요? | 두 유 해버 피버?
B | I think so. I felt really cold last night. | 그런 것 같아요. 어젯밤에 정말 추웠어요. | 아이 띵크 쏘. 아이 펠트 리얼리 콜드 래스트 나잇
A | Let me take a look. Open your mouth, please. | 한번 볼게요. 입을 벌려 보세요. | 렛 미 테이커 룩. 오픈 유어 마우쓰, 플리즈
B | Is it serious? | 심한가요? | 이즈 잇 씨리어스?
A | No, but you should get some rest. | 아니요, 그래도 좀 쉬셔야 해요. | 노우, 벗 유 슈드 겟 썸 레스트
B | Do I need to take any medicine? | 약을 먹어야 하나요? | 두 아이 니드 투 테이크 애니 메디슨?
A | Take this twice a day, after meals. | 이걸 하루에 두 번, 식사 뒤에 드세요. | 테이크 디스 트와이스 어 데이, 애프터 밀즈
B | Got it. When should I come back? | 알겠습니다. 언제 다시 오면 되나요? | 가릿. 웬 슈드 아이 컴 백?`),
  talk('phone', 1, '전화로 예약 바꾸기', { place: 'work', a: '직원', b: '손님' }, `
A | Thank you for calling. How may I help you? | 전화 주셔서 감사합니다. 무엇을 도와드릴까요? | 땡큐 포 콜링. 하우 메이 아이 헬프 유?
B | I'd like to change my appointment. | 예약을 바꾸고 싶은데요. | 아이드 라이크 투 체인지 마이 어포인먼트
A | No problem. What's your name, please? | 네, 성함이 어떻게 되세요? | 노우 프라블럼. 왓츠 유어 네임, 플리즈?
B | It's Minji Lee. My appointment is on Friday. | 이민지예요. 예약은 금요일이고요. | 잇츠 민지 리. 마이 어포인먼트 이즈 온 프라이데이
A | When would you like to come in instead? | 대신 언제 오시겠어요? | 웬 우쥬 라이크 투 컴 인 인스테드?
B | Do you have anything open next Monday? | 다음 주 월요일에 빈 시간이 있나요? | 두 유 해브 애니띵 오픈 넥스트 먼데이?
A | We have ten in the morning or four in the afternoon. | 오전 10시나 오후 4시가 있어요. | 위 해브 텐 인 더 모닝 오어 포 인 디 애프터눈
B | Four o'clock works better for me. | 저는 4시가 더 좋아요. | 포 어클락 웍스 베러 포 미
A | All right. I've changed it to Monday at four. | 네. 월요일 4시로 바꿔 드렸습니다. | 올 라잇. 아이브 체인지딧 투 먼데이 앳 포
B | Thank you so much. See you then. | 정말 고맙습니다. 그때 뵐게요. | 땡큐 쏘 머치. 씨 유 덴`),
  talk('refund', 1, '물건 바꾸거나 돌려받기', { place: 'life', a: '손님', b: '점원' }, `
A | Hi, I'd like to return this, please. | 안녕하세요, 이거 반품하고 싶어요. | 하이, 아이드 라이크 투 리턴 디스, 플리즈
B | Is there something wrong with it? | 무슨 문제가 있나요? | 이즈 데어 썸띵 롱 위딧?
A | It stopped working after two days. | 이틀 만에 고장 났어요. | 잇 스탑트 워킹 애프터 투 데이즈
B | I'm sorry to hear that. Do you have the receipt? | 죄송합니다. 영수증 있으세요? | 아임 쏘리 투 히어 댓. 두 유 해브 더 리씻?
A | Yes, right here. I bought it last week. | 네, 여기요. 지난주에 샀어요. | 예스, 라잇 히어. 아이 보릿 래스트 윅
B | Would you like a refund or a new one? | 환불해 드릴까요, 새것으로 드릴까요? | 우쥬 라이커 리펀드 오어 어 뉴 원?
A | I'd rather get my money back. | 돈으로 돌려받는 게 좋겠어요. | 아이드 래더 겟 마이 머니 백
B | Sure. Can I have the card you paid with? | 네. 결제하신 카드를 주시겠어요? | 슈어. 캔 아이 해브 더 카드 유 페이드 위드?
A | How long will the refund take? | 환불은 얼마나 걸려요? | 하우 롱 윌 더 리펀드 테이크?
B | You should see it in three to five days. | 3일에서 5일이면 들어올 거예요. | 유 슈드 씨 잇 인 뜨리 투 파이브 데이즈`),
  talk('friend', 1, '약속 잡기', { place: 'life', a: '친구 1', b: '친구 2' }, `
A | Are you free this Saturday? | 이번 토요일에 시간 있어? | 아 유 프리 디스 쌔러데이?
B | I think so. What's up? | 그럴걸. 왜? | 아이 띵크 쏘. 왓츠 업?
A | I was thinking we could see a movie. | 영화 볼까 해서. | 아이 워즈 띵킹 위 쿠드 씨 어 무비
B | I'd love to. What do you want to see? | 좋지. 뭐 보고 싶은데? | 아이드 러브 투. 왓 두 유 원트 투 씨?
A | There's a new comedy everyone is talking about. | 다들 얘기하는 새 코미디가 있어. | 데어즈 어 뉴 카머디 에브리원 이즈 토킹 어바웃
B | Sounds good. What time should we meet? | 좋아. 몇 시에 만날까? | 사운즈 굿. 왓 타임 슈드 위 밋?
A | How about six? We can grab dinner first. | 6시 어때? 저녁 먼저 먹고. | 하우 어바웃 씩스? 위 캔 그랩 디너 퍼스트
B | I have to work until six. Can we make it seven? | 나 6시까지 일해야 해. 7시로 할까? | 아이 해브 투 워크 언틸 씩스. 캔 위 메이킷 쎄븐?
A | Sure, seven works. I'll get the tickets. | 그래, 7시 좋아. 표는 내가 살게. | 슈어, 쎄븐 웍스. 아일 겟 더 티켓츠
B | Great. Then dinner is on me. | 좋아. 그럼 저녁은 내가 낼게. | 그레잇. 덴 디너 이즈 온 미`),
  talk('home', 1, '집 구하기', { place: 'life', a: '집 구하는 사람', b: '집주인' }, `
A | Hi, I'm calling about the apartment. | 안녕하세요, 그 아파트 때문에 전화드렸어요. | 하이, 아임 콜링 어바웃 디 아파트먼트
B | Yes, it's still available. | 네, 아직 비어 있어요. | 예스, 잇츠 스틸 어베일러블
A | How much is the rent? | 월세가 얼마예요? | 하우 머치 이즈 더 렌트?
B | It's twelve hundred a month, plus utilities. | 한 달에 천이백 달러이고, 공과금은 따로예요. | 잇츠 트웰브 헌드레드 어 먼쓰, 플러스 유틸리티즈
A | Is it close to public transportation? | 대중교통이랑 가깝나요? | 이즈 잇 클로우스 투 퍼블릭 트랜스포테이션?
B | The subway is only a few minutes away. | 지하철이 몇 분 거리예요. | 더 썹웨이 이즈 온리 어 퓨 미닛츠 어웨이
A | Are pets allowed? I have a small dog. | 반려동물 되나요? 작은 개가 있어요. | 아 펫츠 얼라우드? 아이 해버 스몰 도그
B | Small dogs are fine. | 작은 개는 괜찮아요. | 스몰 도그즈 아 파인
A | Could I come and see it tomorrow? | 내일 가서 볼 수 있을까요? | 쿠드 아이 컴 앤 씨 잇 투마로우?
B | Sure. How does five thirty sound? | 네. 5시 반 어떠세요? | 슈어. 하우 더즈 파이브 써리 사운드?`),
  talk('work', 1, '회사에서 동료와 이야기하기', { place: 'work', a: '동료 1', b: '동료 2' }, `
A | Hey, do you have a minute? | 저기, 잠깐 시간 돼요? | 헤이, 두 유 해버 미닛?
B | Sure, what do you need? | 그럼요, 무슨 일이에요? | 슈어, 왓 두 유 니드?
A | I'm having trouble with this report. | 이 보고서가 잘 안 풀려서요. | 아임 해빙 트러블 위드 디스 리포트
B | Let me see. Which part is it? | 어디 봐요. 어느 부분이에요? | 렛 미 씨. 위치 파트 이즈 잇?
A | These numbers are different from last month. | 이 숫자들이 지난달과 달라요. | 디즈 넘버즈 아 디퍼런트 프럼 래스트 먼쓰
B | Oh, I think you're looking at the wrong file. | 아, 다른 파일을 보고 계신 것 같아요. | 오우, 아이 띵크 유어 루킹 앳 더 롱 파일
A | Really? Can you send me the right one? | 정말요? 맞는 걸 보내 주실래요? | 리얼리? 캔 유 쎈드 미 더 라잇 원?
B | I just sent it. Check your email. | 방금 보냈어요. 이메일 확인해 보세요. | 아이 저스트 쎈팃. 체크 유어 이메일
A | Thanks. You saved me a lot of time. | 고마워요. 덕분에 시간 많이 아꼈어요. | 땡스. 유 쎄이브드 미 얼랏 오브 타임
B | No problem. Let's get some coffee later. | 언제든지요. 이따 커피나 한잔해요. | 노우 프라블럼. 렛츠 겟 썸 커피 레이러`),
  talk('interview', 2, '영어 면접 보기', { place: 'work', a: '면접관', b: '지원자' }, `
A | Tell me a little about yourself. | 자기소개를 간단히 해 주세요. | 텔 미 어 리를 어바웃 유어쎌프
B | I've been working in marketing for five years. | 저는 5년 동안 마케팅 일을 해 왔습니다. | 아이브 빈 워킹 인 마케링 포 파이브 이어즈
A | What made you interested in this position? | 이 자리에 왜 관심을 갖게 되셨나요? | 왓 메이쥬 인터레스티드 인 디스 포지션?
B | I've always wanted to work with a global team. | 늘 세계 여러 나라 사람들로 된 팀에서 일하고 싶었습니다. | 아이브 올웨이즈 원티드 투 워크 위더 글로벌 팀
A | What would you say is your greatest strength? | 가장 큰 장점은 무엇이라고 생각하세요? | 왓 우쥬 쎄이 이즈 유어 그레이티스트 스트렝쓰?
B | I stay calm and organized, even under pressure. | 압박을 받아도 침착하고 꼼꼼하게 일합니다. | 아이 스테이 캄 앤 오거나이즈드, 이븐 언더 프레셔
A | Can you tell me about a time you made a mistake? | 실수했던 경험을 말해 주시겠어요? | 캔 유 텔 미 어바우러 타임 유 메이더 미스테이크?
B | I once missed a deadline, and I learned to ask for help earlier. | 한번은 마감을 놓쳤고, 더 일찍 도움을 구하는 법을 배웠습니다. | 아이 원스 미스터 데드라인, 앤 아이 런드 투 애스크 포 헬프 얼리어
A | Do you have any questions for us? | 저희에게 궁금한 점이 있으세요? | 두 유 해브 애니 퀘스쳔즈 포 어스?
B | Yes. What does a typical day look like in this role? | 네. 이 일을 하면 보통 하루가 어떻게 흘러가나요? | 예스. 왓 더저 티피컬 데이 룩 라이크 인 디스 롤?`),
  talk('meeting', 2, '회의에서 의견 말하기', { place: 'work', a: '진행하는 사람', b: '팀원' }, `
A | Let's get started. We have a lot to cover today. | 시작합시다. 오늘 다룰 게 많아요. | 렛츠 겟 스타티드. 위 해버 랏 투 커버 투데이
B | Before we begin, could I add one more item? | 시작하기 전에 안건을 하나 더 넣어도 될까요? | 비포 위 비긴, 쿠드 아이 애드 원 모어 아이템?
A | Go ahead. What's on your mind? | 말씀하세요. 어떤 내용이에요? | 고우 어헤드. 왓츠 온 유어 마인드?
B | I'm worried that we won't finish by the end of the month. | 이달 말까지 못 끝낼까 봐 걱정돼요. | 아임 워리드 댓 위 워운트 피니쉬 바이 디 엔드 오브 더 먼쓰
A | I see your point, but we can't move the date. | 무슨 말인지는 알겠지만 날짜는 못 바꿔요. | 아이 씨 유어 포인트, 벗 위 캔트 무브 더 데이트
B | In that case, we'll need two more people. | 그렇다면 두 사람이 더 필요할 거예요. | 인 댓 케이스, 위을 니드 투 모어 피플
A | Let me talk to the manager and get back to you. | 부장님께 말씀드려 보고 다시 알려 드릴게요. | 렛 미 톡 투 더 매니저 앤 겟 백 투 유
B | That would be great. How soon can you let us know? | 그래 주시면 좋겠어요. 언제쯤 알려 주실 수 있나요? | 댓 우드 비 그레잇. 하우 쑨 캔 유 렛 어스 노우?
A | By tomorrow afternoon at the latest. | 늦어도 내일 오후까지요. | 바이 투마로우 애프터눈 앳 더 레이리스트
B | Sounds good. I'll update the schedule until then. | 좋아요. 그때까지 일정을 고쳐 둘게요. | 사운즈 굿. 아일 업데이트 더 스케줄 언틸 덴`),
  talk('present', 2, '발표 시작하고 끝내기', { place: 'work' }, `
A | Good morning, everyone. Thank you for being here. | 안녕하세요, 여러분. 와 주셔서 감사합니다. | 굿 모닝, 에브리원. 땡큐 포 비잉 히어
A | Today, I'd like to talk about how our customers have changed. | 오늘은 우리 고객이 어떻게 달라졌는지 말씀드리려고 합니다. | 투데이, 아이드 라이크 투 톡 어바웃 하우 아워 커스터머즈 해브 체인지드
A | I'll keep it short, so please hold your questions until the end. | 짧게 할 테니 질문은 끝에 해 주세요. | 아일 킵 잇 쇼트, 쏘 플리즈 홀드 유어 퀘스쳔즈 언틸 디 엔드
A | Let's take a look at this chart. | 이 그래프를 보시죠. | 렛츠 테이커 룩 앳 디스 차트
A | As you can see, sales went up by twenty percent. | 보시다시피 판매가 20퍼센트 늘었습니다. | 애즈 유 캔 씨, 쎄일즈 웬트 업 바이 트웨니 퍼센트
A | There are three main reasons for this. | 여기에는 크게 세 가지 이유가 있습니다. | 데어 아 뜨리 메인 리즌즈 포 디스
A | Now, let's move on to the next slide. | 이제 다음 장으로 넘어가겠습니다. | 나우, 렛츠 무브 온 투 더 넥스트 슬라이드
A | To sum up, we need to focus on younger customers. | 정리하면, 우리는 젊은 고객에게 집중해야 합니다. | 투 썸 업, 위 니드 투 포커스 온 영거 커스터머즈
A | That's all I have for today. | 오늘 준비한 내용은 여기까지입니다. | 대츠 올 아이 해브 포 투데이
A | If you have any questions, I'd be happy to answer them. | 질문이 있으시면 기꺼이 답해 드리겠습니다. | 이퓨 해브 애니 퀘스쳔즈, 아이드 비 해피 투 앤써 뎀`),
  talk('opinion', 2, '생각이 다를 때 부드럽게 말하기', { place: 'work', a: '동료 1', b: '동료 2' }, `
A | I think everyone should work from home. | 저는 모두 집에서 일해야 한다고 생각해요. | 아이 띵크 에브리원 슈드 워크 프럼 홈
B | I'm not sure I agree with that. | 그 말에는 잘 모르겠어요. | 아임 낫 슈어 아이 어그리 위드 댓
A | Why not? It saves so much time. | 왜요? 시간이 정말 많이 절약되잖아요. | 와이 낫? 잇 쎄이브즈 쏘 머치 타임
B | That's true, but it can also be lonely. | 맞아요, 하지만 외로울 수도 있죠. | 대츠 트루, 벗 잇 캔 올쏘 비 로운리
A | I hadn't thought about it that way. | 그렇게는 생각 못 해 봤네요. | 아이 해든트 또트 어바우릿 댓 웨이
B | Some people work better when they're around others. | 어떤 사람은 다른 사람과 같이 있어야 일이 더 잘돼요. | 썸 피플 워크 베러 웬 데이어 어라운드 아더즈
A | Fair enough. What about two days at home? | 일리 있네요. 집에서 이틀은 어때요? | 페어 이너프. 왓 어바웃 투 데이즈 앳 홈?
B | That sounds like a good balance. | 적당한 것 같아요. | 댓 사운즈 라이커 굿 밸런스
A | Should we bring it up at the next meeting? | 다음 회의에서 꺼내 볼까요? | 슈드 위 브링 이럽 앳 더 넥스트 미링?
B | Yes, let's see what everyone else thinks. | 네, 다른 분들 생각도 들어 보죠. | 예스, 렛츠 씨 왓 에브리원 엘스 띵스`),
  talk('news', 2, '뉴스처럼 긴 문장 읽기', { place: 'work' }, `
A | Good evening, and welcome to the evening news. | 안녕하십니까, 저녁 뉴스입니다. | 굿 이브닝, 앤 웰컴 투 디 이브닝 뉴즈
A | Heavy snow is expected to hit the northern part of the country tonight. | 오늘 밤 북부 지방에 많은 눈이 내릴 것으로 보입니다. | 헤비 스노우 이즈 익스펙티드 투 힛 더 노던 파트 오브 더 컨트리 투나잇
A | Officials are asking people to stay home unless it's absolutely necessary. | 당국은 꼭 필요한 일이 아니면 집에 머물러 달라고 당부하고 있습니다. | 어피셜즈 아 애스킹 피플 투 스테이 홈 언레스 잇츠 앱쏠루틀리 네써쎄리
A | Several flights have already been canceled. | 이미 항공편 여러 편이 취소됐습니다. | 쎄버럴 플라잇츠 해브 올레디 빈 캔쓸드
A | In other news, gas prices have fallen for the third week in a row. | 다른 소식입니다. 기름값이 3주 연속 내렸습니다. | 인 아더 뉴즈, 개스 프라이시즈 해브 폴런 포 더 써드 위크 이너 로우
A | Experts say the drop is likely to continue through the spring. | 전문가들은 봄까지 계속 내릴 가능성이 크다고 말합니다. | 엑스퍼츠 쎄이 더 드랍 이즈 라이클리 투 컨티뉴 뜨루 더 스프링
A | And finally, a school in the city has a very unusual student. | 끝으로, 시내의 한 학교에 아주 특별한 학생이 있습니다. | 앤 파이널리, 어 스쿨 인 더 씨티 해저 베리 언유주얼 스튜던트
A | An eighty-year-old woman is learning to read for the first time. | 여든 살 할머니가 처음으로 글 읽기를 배우고 있습니다. | 언 에이리 이어 올드 우먼 이즈 러닝 투 리드 포 더 퍼스트 타임
A | She says it's never too late to start something new. | 할머니는 새로운 일을 시작하기에 늦은 때란 없다고 말합니다. | 쉬 쎄즈 잇츠 네버 투 레이트 투 스타트 썸띵 뉴
A | That's all for tonight. Have a good evening. | 오늘 소식은 여기까지입니다. 좋은 저녁 보내십시오. | 대츠 올 포 투나잇. 해버 굿 이브닝`),
];
