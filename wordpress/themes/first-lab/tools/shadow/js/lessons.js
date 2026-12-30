// 준비된 대화. 한 줄 = 말하는 이 | 영어 | 우리말. 고치면 automation/make_shadow_sounds.cjs 를 다시 돌려 소리도 새로 만든다 (tests/test_shadow_tool.mjs 가 확인)
// place: 고르는 자리, a·b: 말하는 이를 부르는 말 (혼자 말하면 비움)
const talk = (id, level, title, { place, a, b }, text) => ({ id, level, title, place, lines: text.trim().split('\n').map((line) => { const [who, en, ko] = line.split('|').map((part) => part.trim()); return { who, by: who === 'A' ? a : b, en, ko }; }) });

export const LEVELS = ['쉬움', '보통', '어려움'];
export const PLACES = ['trip', 'life', 'work'];
export const LESSONS = [
  talk('hello', 0, '처음 만난 사람과 인사하기', { place: 'life', a: '대니얼', b: '제니' }, `
A | Hi, I don't think we've met. | 안녕하세요, 우리 처음 뵙는 것 같아요.
B | No, we haven't. I'm Jenny. | 네, 처음이에요. 저는 제니예요.
A | Nice to meet you, Jenny. I'm Daniel. | 만나서 반가워요, 제니. 저는 대니얼이에요.
B | Nice to meet you, too. | 저도 반가워요.
A | Where are you from? | 어디서 오셨어요?
B | I'm from Korea, but I live here now. | 한국에서 왔는데, 지금은 여기 살아요.
A | How long have you been here? | 여기 계신 지 얼마나 됐어요?
B | For about two years. | 2년쯤 됐어요.
A | Do you like it here? | 여기 지내기 괜찮아요?
B | Yes, I love it. Everyone is so friendly. | 네, 정말 좋아요. 다들 정말 친절해요.`),
  talk('cafe', 0, '카페에서 주문하기', { place: 'trip', a: '점원', b: '손님' }, `
A | Hi, what can I get for you? | 안녕하세요, 무엇을 드릴까요?
B | Can I get an iced coffee, please? | 아이스커피 한 잔 주세요.
A | Sure. What size would you like? | 네. 어떤 크기로 드릴까요?
B | Medium, please. | 중간 크기로 주세요.
A | Do you want milk or sugar in it? | 우유나 설탕 넣어 드릴까요?
B | Just a little milk, please. | 우유만 조금 넣어 주세요.
A | Is that for here or to go? | 드시고 가세요, 가져가세요?
B | To go, please. | 가져갈게요.
A | That'll be four dollars. | 4달러입니다.
B | Here you go. Thank you. | 여기 있어요. 고맙습니다.`),
  talk('way', 0, '길 묻기', { place: 'trip', a: '길 묻는 사람', b: '동네 사람' }, `
A | Excuse me. How do I get to the station? | 실례합니다. 역에 어떻게 가나요?
B | Go straight for two blocks. | 두 블록 곧장 가세요.
A | Two blocks. And then? | 두 블록이요. 그다음은요?
B | Turn left at the bank. | 은행에서 왼쪽으로 도세요.
A | Is it far from here? | 여기서 먼가요?
B | No, it's about a five minute walk. | 아니요, 걸어서 5분쯤이에요.
A | Is there a bathroom near the station? | 역 근처에 화장실이 있나요?
B | Yes, there's one on the first floor. | 네, 1층에 하나 있어요.
A | Great. Thanks for your help. | 잘됐네요. 도와주셔서 고맙습니다.
B | No problem. Have a good day. | 별말씀을요. 좋은 하루 보내세요.`),
  talk('shop', 0, '옷 가게에서 사기', { place: 'life', a: '점원', b: '손님' }, `
A | Are you looking for something? | 찾으시는 거 있으세요?
B | I'm just looking around, thanks. | 그냥 둘러보고 있어요, 고맙습니다.
A | Let me know if you need any help. | 도움이 필요하면 말씀하세요.
B | Actually, do you have this in black? | 저, 이거 검은색으로 있나요?
A | Yes, we do. What size do you wear? | 네, 있어요. 몇 사이즈 입으세요?
B | I wear a small. Can I try it on? | 스몰 입어요. 입어 봐도 돼요?
A | Of course. The fitting room is over there. | 물론이죠. 탈의실은 저쪽이에요.
B | It's a little tight. Do you have a bigger one? | 조금 끼네요. 더 큰 거 있나요?
A | Here's a medium. | 여기 미디엄이요.
B | This is perfect. I'll take it. | 딱 맞네요. 이걸로 할게요.`),
  talk('weekend', 0, '주말에 뭐 했는지 말하기', { place: 'life', a: '친구 1', b: '친구 2' }, `
A | How was your weekend? | 주말 어떻게 보냈어?
B | It was good. I went hiking with my family. | 좋았어. 가족이랑 등산 갔다 왔어.
A | That sounds fun. Was it cold? | 재밌었겠다. 추웠어?
B | A little, but the view was amazing. | 조금, 그래도 경치가 끝내줬어.
A | Did you take any pictures? | 사진은 찍었어?
B | Yes, I took a lot. Do you want to see them? | 응, 많이 찍었지. 볼래?
A | Of course. Wow, this one is beautiful. | 당연하지. 와, 이거 예쁘다.
B | How about you? What did you do? | 너는? 뭐 했어?
A | Nothing special. I stayed home and slept. | 별거 없었어. 집에서 잤어.
B | That sounds nice, too. | 그것도 좋네.`),
  talk('family', 0, '가족 이야기하기', { place: 'life', a: '친구 1', b: '친구 2' }, `
A | Do you have any brothers or sisters? | 형제나 자매가 있어요?
B | Yes, I have an older sister. | 네, 언니가 한 명 있어요.
A | What does she do? | 언니는 무슨 일을 해요?
B | She's a nurse. She works at a big hospital. | 간호사예요. 큰 병원에서 일해요.
A | Do you see her often? | 자주 만나요?
B | We have dinner together every Sunday. | 일요일마다 같이 저녁을 먹어요.
A | That's nice. I live far away from my family. | 좋네요. 저는 가족과 멀리 떨어져 살아요.
B | You must miss them a lot. | 많이 보고 싶겠어요.
A | I do. But I call them every day. | 그래요. 그래도 매일 전화해요.
B | I'm sure they love that. | 가족들이 정말 좋아하실 거예요.`),
  talk('taxi', 0, '택시 타기', { place: 'trip', a: '기사', b: '손님' }, `
A | Hi, where are you going? | 안녕하세요, 어디로 가세요?
B | To this address, please. | 이 주소로 가 주세요.
A | Okay. It'll take about twenty minutes. | 네. 20분쯤 걸릴 거예요.
B | Is there a lot of traffic right now? | 지금 차가 많이 막히나요?
A | A little. It's always busy at this time. | 조금요. 이 시간에는 늘 붐벼요.
B | I see. I have a meeting at three. | 그렇군요. 3시에 회의가 있어서요.
A | Don't worry. You'll be there on time. | 걱정 마세요. 제시간에 도착할 거예요.
B | Could you stop in front of that building? | 저 건물 앞에 세워 주시겠어요?
A | Sure. That's eighteen dollars. | 그럼요. 18달러입니다.
B | Keep the change. Thank you. | 잔돈은 괜찮아요. 고맙습니다.`),
  talk('restaurant', 0, '식당에서 주문하고 부탁하기', { place: 'trip', a: '종업원', b: '손님' }, `
A | Good evening. Do you have a reservation? | 안녕하세요. 예약하셨나요?
B | Yes, under the name Kim. For two people. | 네, 김으로요. 두 명이요.
A | Right this way. Here are your menus. | 이쪽으로 오세요. 메뉴판 여기 있습니다.
B | What do you recommend here? | 여기는 뭐가 맛있어요?
A | The grilled salmon is very popular. | 연어구이가 인기가 아주 많아요.
B | I'll have that. Does it come with a salad? | 그걸로 할게요. 샐러드가 같이 나오나요?
A | Yes, it does. Anything to drink? | 네, 나와요. 마실 것은요?
B | Just water for now, please. | 일단 물만 주세요.
A | I'll be right back with your drinks. | 음료 바로 가져다드릴게요.
B | Sorry, could we also get an extra plate? | 저기, 접시도 하나 더 주실 수 있을까요?`),
  talk('checkin', 0, '공항에서 짐 부치고 표 받기', { place: 'trip', a: '항공사 직원', b: '손님' }, `
A | Good morning. May I see your passport? | 안녕하세요. 여권 보여 주시겠어요?
B | Here you go. I'm flying to New York. | 여기요. 뉴욕으로 가요.
A | Do you have any bags to check? | 부치실 짐 있으세요?
B | Just this one. Is it too heavy? | 이거 하나요. 너무 무거운가요?
A | No, it's fine. Window or aisle? | 아니요, 괜찮아요. 창가요, 통로요?
B | A window seat, please. | 창가 자리로 주세요.
A | Here is your boarding pass. | 탑승권 여기 있습니다.
B | Thank you. Where is the gate? | 고맙습니다. 탑승구는 어디예요?
A | Go through security and turn right. | 보안 검색대를 지나 오른쪽으로 가세요.
B | What time does boarding start? | 탑승은 몇 시에 시작해요?`),
  talk('arrive', 0, '입국 심사받기', { place: 'trip', a: '심사관', b: '여행객' }, `
A | Next, please. What's the purpose of your visit? | 다음 분이요. 방문 목적이 무엇인가요?
B | I'm here on vacation. | 휴가로 왔어요.
A | How long are you staying? | 얼마나 머무르세요?
B | For ten days. | 열흘이요.
A | Where will you be staying? | 어디에서 묵으세요?
B | At a hotel near the station. Here's the address. | 역 근처 호텔이요. 주소 여기 있어요.
A | Are you traveling alone? | 혼자 여행하세요?
B | No, I'm with my family. | 아니요, 가족과 함께요.
A | Do you have anything to declare? | 신고할 물건 있으세요?
B | No, I don't. | 아니요, 없어요.`),
  talk('hotel', 1, '호텔에서 체크인하기', { place: 'trip', a: '호텔 직원', b: '손님' }, `
A | Welcome. How can I help you? | 어서 오세요. 무엇을 도와드릴까요?
B | I'd like to check in, please. | 체크인하려고요.
A | May I see your passport? | 여권을 보여 주시겠어요?
B | Here it is. I booked a room for three nights. | 여기 있어요. 3박 예약했어요.
A | Your room is on the seventh floor. | 방은 7층입니다.
B | What time is breakfast served? | 아침 식사는 몇 시에 나오나요?
A | From six thirty to ten, on the second floor. | 6시 반부터 10시까지, 2층에서요.
B | Could I leave my bags here after I check out? | 체크아웃한 뒤에 가방을 맡길 수 있나요?
A | Of course. Just bring them to the front desk. | 물론이죠. 프런트로 가져오시면 됩니다.
B | Perfect. Is there a gym in the hotel? | 좋네요. 호텔에 헬스장이 있나요?`),
  talk('airport', 1, '공항에서 비행기 놓쳤을 때', { place: 'trip', a: '손님', b: '항공사 직원' }, `
A | Excuse me, I think I missed my flight. | 저기요, 비행기를 놓친 것 같아요.
B | Let me check. Can I see your ticket? | 확인해 볼게요. 표를 보여 주시겠어요?
A | Here you are. My first flight was delayed. | 여기요. 첫 번째 비행기가 늦어졌어요.
B | I'm sorry about that. Let me find another one. | 죄송합니다. 다른 비행기를 찾아볼게요.
A | Is there anything leaving today? | 오늘 떠나는 게 있을까요?
B | There's one at nine o'clock. It has two seats left. | 9시 것이 있어요. 두 자리 남았네요.
A | I'll take it. Do I have to pay extra? | 그걸로 할게요. 돈을 더 내야 하나요?
B | No, there's no extra charge. | 아니요, 추가 요금은 없습니다.
A | What about my suitcase? | 제 여행 가방은요?
B | It will be moved to your new flight. | 새 비행기로 옮겨질 거예요.`),
  talk('doctor', 1, '병원에서 아픈 곳 설명하기', { place: 'life', a: '의사', b: '환자' }, `
A | What seems to be the problem? | 어디가 불편하세요?
B | I've had a sore throat since yesterday. | 어제부터 목이 아파요.
A | Do you have a fever? | 열이 있나요?
B | I think so. I felt really cold last night. | 그런 것 같아요. 어젯밤에 정말 추웠어요.
A | Let me take a look. Open your mouth, please. | 한번 볼게요. 입을 벌려 보세요.
B | Is it serious? | 심한가요?
A | No, but you should get some rest. | 아니요, 그래도 좀 쉬셔야 해요.
B | Do I need to take any medicine? | 약을 먹어야 하나요?
A | Take this twice a day, after meals. | 이걸 하루에 두 번, 식사 뒤에 드세요.
B | Got it. When should I come back? | 알겠습니다. 언제 다시 오면 되나요?`),
  talk('phone', 1, '전화로 예약 바꾸기', { place: 'work', a: '직원', b: '손님' }, `
A | Thank you for calling. How may I help you? | 전화 주셔서 감사합니다. 무엇을 도와드릴까요?
B | I'd like to change my appointment. | 예약을 바꾸고 싶은데요.
A | No problem. What's your name, please? | 네, 성함이 어떻게 되세요?
B | It's Minji Lee. My appointment is on Friday. | 이민지예요. 예약은 금요일이고요.
A | When would you like to come in instead? | 대신 언제 오시겠어요?
B | Do you have anything open next Monday? | 다음 주 월요일에 빈 시간이 있나요?
A | We have ten in the morning or four in the afternoon. | 오전 10시나 오후 4시가 있어요.
B | Four o'clock works better for me. | 저는 4시가 더 좋아요.
A | All right. I've changed it to Monday at four. | 네. 월요일 4시로 바꿔 드렸습니다.
B | Thank you so much. See you then. | 정말 고맙습니다. 그때 뵐게요.`),
  talk('refund', 1, '물건 바꾸거나 돌려받기', { place: 'life', a: '손님', b: '점원' }, `
A | Hi, I'd like to return this, please. | 안녕하세요, 이거 반품하고 싶어요.
B | Is there something wrong with it? | 무슨 문제가 있나요?
A | It stopped working after two days. | 이틀 만에 고장 났어요.
B | I'm sorry to hear that. Do you have the receipt? | 죄송합니다. 영수증 있으세요?
A | Yes, right here. I bought it last week. | 네, 여기요. 지난주에 샀어요.
B | Would you like a refund or a new one? | 환불해 드릴까요, 새것으로 드릴까요?
A | I'd rather get my money back. | 돈으로 돌려받는 게 좋겠어요.
B | Sure. Can I have the card you paid with? | 네. 결제하신 카드를 주시겠어요?
A | How long will the refund take? | 환불은 얼마나 걸려요?
B | You should see it in three to five days. | 3일에서 5일이면 들어올 거예요.`),
  talk('friend', 1, '약속 잡기', { place: 'life', a: '친구 1', b: '친구 2' }, `
A | Are you free this Saturday? | 이번 토요일에 시간 있어?
B | I think so. What's up? | 그럴걸. 왜?
A | I was thinking we could see a movie. | 영화 볼까 해서.
B | I'd love to. What do you want to see? | 좋지. 뭐 보고 싶은데?
A | There's a new comedy everyone is talking about. | 다들 얘기하는 새 코미디가 있어.
B | Sounds good. What time should we meet? | 좋아. 몇 시에 만날까?
A | How about six? We can grab dinner first. | 6시 어때? 저녁 먼저 먹고.
B | I have to work until six. Can we make it seven? | 나 6시까지 일해야 해. 7시로 할까?
A | Sure, seven works. I'll get the tickets. | 그래, 7시 좋아. 표는 내가 살게.
B | Great. Then dinner is on me. | 좋아. 그럼 저녁은 내가 낼게.`),
  talk('home', 1, '집 구하기', { place: 'life', a: '집 구하는 사람', b: '집주인' }, `
A | Hi, I'm calling about the apartment. | 안녕하세요, 그 아파트 때문에 전화드렸어요.
B | Yes, it's still available. | 네, 아직 비어 있어요.
A | How much is the rent? | 월세가 얼마예요?
B | It's twelve hundred a month, plus utilities. | 한 달에 천이백 달러이고, 공과금은 따로예요.
A | Is it close to public transportation? | 대중교통이랑 가깝나요?
B | The subway is only a few minutes away. | 지하철이 몇 분 거리예요.
A | Are pets allowed? I have a small dog. | 반려동물 되나요? 작은 개가 있어요.
B | Small dogs are fine. | 작은 개는 괜찮아요.
A | Could I come and see it tomorrow? | 내일 가서 볼 수 있을까요?
B | Sure. How does five thirty sound? | 네. 5시 반 어떠세요?`),
  talk('work', 1, '회사에서 동료와 이야기하기', { place: 'work', a: '동료 1', b: '동료 2' }, `
A | Hey, do you have a minute? | 저기, 잠깐 시간 돼요?
B | Sure, what do you need? | 그럼요, 무슨 일이에요?
A | I'm having trouble with this report. | 이 보고서가 잘 안 풀려서요.
B | Let me see. Which part is it? | 어디 봐요. 어느 부분이에요?
A | These numbers are different from last month. | 이 숫자들이 지난달과 달라요.
B | Oh, I think you're looking at the wrong file. | 아, 다른 파일을 보고 계신 것 같아요.
A | Really? Can you send me the right one? | 정말요? 맞는 걸 보내 주실래요?
B | I just sent it. Check your email. | 방금 보냈어요. 이메일 확인해 보세요.
A | Thanks. You saved me a lot of time. | 고마워요. 덕분에 시간 많이 아꼈어요.
B | No problem. Let's get some coffee later. | 언제든지요. 이따 커피나 한잔해요.`),
  talk('interview', 2, '영어 면접 보기', { place: 'work', a: '면접관', b: '지원자' }, `
A | Tell me a little about yourself. | 자기소개를 간단히 해 주세요.
B | I've been working in marketing for five years. | 저는 5년 동안 마케팅 일을 해 왔습니다.
A | What made you interested in this position? | 이 자리에 왜 관심을 갖게 되셨나요?
B | I've always wanted to work with a global team. | 늘 세계 여러 나라 사람들로 된 팀에서 일하고 싶었습니다.
A | What would you say is your greatest strength? | 가장 큰 장점은 무엇이라고 생각하세요?
B | I stay calm and organized, even under pressure. | 압박을 받아도 침착하고 꼼꼼하게 일합니다.
A | Can you tell me about a time you made a mistake? | 실수했던 경험을 말해 주시겠어요?
B | I once missed a deadline, and I learned to ask for help earlier. | 한번은 마감을 놓쳤고, 더 일찍 도움을 구하는 법을 배웠습니다.
A | Do you have any questions for us? | 저희에게 궁금한 점이 있으세요?
B | Yes. What does a typical day look like in this role? | 네. 이 일을 하면 보통 하루가 어떻게 흘러가나요?`),
  talk('meeting', 2, '회의에서 의견 말하기', { place: 'work', a: '진행하는 사람', b: '팀원' }, `
A | Let's get started. We have a lot to cover today. | 시작합시다. 오늘 다룰 게 많아요.
B | Before we begin, could I add one more item? | 시작하기 전에 안건을 하나 더 넣어도 될까요?
A | Go ahead. What's on your mind? | 말씀하세요. 어떤 내용이에요?
B | I'm worried that we won't finish by the end of the month. | 이달 말까지 못 끝낼까 봐 걱정돼요.
A | I see your point, but we can't move the date. | 무슨 말인지는 알겠지만 날짜는 못 바꿔요.
B | In that case, we'll need two more people. | 그렇다면 두 사람이 더 필요할 거예요.
A | Let me talk to the manager and get back to you. | 부장님께 말씀드려 보고 다시 알려 드릴게요.
B | That would be great. How soon can you let us know? | 그래 주시면 좋겠어요. 언제쯤 알려 주실 수 있나요?
A | By tomorrow afternoon at the latest. | 늦어도 내일 오후까지요.
B | Sounds good. I'll update the schedule until then. | 좋아요. 그때까지 일정을 고쳐 둘게요.`),
  talk('present', 2, '발표 시작하고 끝내기', { place: 'work' }, `
A | Good morning, everyone. Thank you for being here. | 안녕하세요, 여러분. 와 주셔서 감사합니다.
A | Today, I'd like to talk about how our customers have changed. | 오늘은 우리 고객이 어떻게 달라졌는지 말씀드리려고 합니다.
A | I'll keep it short, so please hold your questions until the end. | 짧게 할 테니 질문은 끝에 해 주세요.
A | Let's take a look at this chart. | 이 그래프를 보시죠.
A | As you can see, sales went up by twenty percent. | 보시다시피 판매가 20퍼센트 늘었습니다.
A | There are three main reasons for this. | 여기에는 크게 세 가지 이유가 있습니다.
A | Now, let's move on to the next slide. | 이제 다음 장으로 넘어가겠습니다.
A | To sum up, we need to focus on younger customers. | 정리하면, 우리는 젊은 고객에게 집중해야 합니다.
A | That's all I have for today. | 오늘 준비한 내용은 여기까지입니다.
A | If you have any questions, I'd be happy to answer them. | 질문이 있으시면 기꺼이 답해 드리겠습니다.`),
  talk('opinion', 2, '생각이 다를 때 부드럽게 말하기', { place: 'work', a: '동료 1', b: '동료 2' }, `
A | I think everyone should work from home. | 저는 모두 집에서 일해야 한다고 생각해요.
B | I'm not sure I agree with that. | 그 말에는 잘 모르겠어요.
A | Why not? It saves so much time. | 왜요? 시간이 정말 많이 절약되잖아요.
B | That's true, but it can also be lonely. | 맞아요, 하지만 외로울 수도 있죠.
A | I hadn't thought about it that way. | 그렇게는 생각 못 해 봤네요.
B | Some people work better when they're around others. | 어떤 사람은 다른 사람과 같이 있어야 일이 더 잘돼요.
A | Fair enough. What about two days at home? | 일리 있네요. 집에서 이틀은 어때요?
B | That sounds like a good balance. | 적당한 것 같아요.
A | Should we bring it up at the next meeting? | 다음 회의에서 꺼내 볼까요?
B | Yes, let's see what everyone else thinks. | 네, 다른 분들 생각도 들어 보죠.`),
  talk('news', 2, '뉴스처럼 긴 문장 읽기', { place: 'work' }, `
A | Good evening, and welcome to the evening news. | 안녕하십니까, 저녁 뉴스입니다.
A | Heavy snow is expected to hit the northern part of the country tonight. | 오늘 밤 북부 지방에 많은 눈이 내릴 것으로 보입니다.
A | Officials are asking people to stay home unless it's absolutely necessary. | 당국은 꼭 필요한 일이 아니면 집에 머물러 달라고 당부하고 있습니다.
A | Several flights have already been canceled. | 이미 항공편 여러 편이 취소됐습니다.
A | In other news, gas prices have fallen for the third week in a row. | 다른 소식입니다. 기름값이 3주 연속 내렸습니다.
A | Experts say the drop is likely to continue through the spring. | 전문가들은 봄까지 계속 내릴 가능성이 크다고 말합니다.
A | And finally, a school in the city has a very unusual student. | 끝으로, 시내의 한 학교에 아주 특별한 학생이 있습니다.
A | An eighty-year-old woman is learning to read for the first time. | 여든 살 할머니가 처음으로 글 읽기를 배우고 있습니다.
A | She says it's never too late to start something new. | 할머니는 새로운 일을 시작하기에 늦은 때란 없다고 말합니다.
A | That's all for tonight. Have a good evening. | 오늘 소식은 여기까지입니다. 좋은 저녁 보내십시오.`),
];
