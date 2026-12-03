/* 유류분 계산기: 상속인 구성(배우자·자녀 수 또는 부모 수)·내 자리·남은 재산·계산에 넣는 생전 증여·채무·내가 받은 증여와 유증·내 순상속분액
 * → 법정상속분, 유류분 비율, 기초재산, 유류분액, 부족액.
 * 기초재산 = 상속개시 때 재산 + 산입되는 증여 − 채무 전액 (민법 제1113조①)
 * 유류분 비율 = 법정상속분 × 1/2(자녀 등 직계비속·배우자) 또는 1/3(부모 등 직계존속) (민법 제1112조), 법정상속분은 같은 순위 균분·배우자 5할 가산 (제1009조)
 * 부족액 = 유류분액 − 특별수익액 − 순상속분액, 순상속분액은 구체적 상속분 − 부담 상속채무 (음수면 그만큼 부족액이 늘어남)
 *   (대법원 2022. 1. 27. 선고 2017다265884 판결, 2021. 8. 19. 선고 2017다235791 판결) — 한정승인했으면 순상속분액 0 (2022. 8. 11. 선고 2020다247428 판결)
 * 비율·상한은 data/forced-heirship.json */
(function () {
  'use strict';

  FirstLabCalc.register({
    id: 'forced-heirship',
    title: '유류분 계산기 (기초재산·유류분액·부족액)',
    intro: '상속인 구성과 재산·증여·빚을 넣으면 내 유류분 비율, 유류분액, 실제로 청구할 수 있는 부족액이 나와요.',
    inputs: [
      { name: 'spouse', label: '배우자가 상속인인가요?', type: 'choice', default: 'yes', options: [
        ['yes', '네 (살아 있는 배우자 있음)'],
        ['no', '아니요'],
      ], help: '돌아가신 분의 법률상 배우자예요.' },
      { name: 'group', label: '배우자 말고 누가 상속인인가요?', type: 'choice', default: 'children', options: [
        ['children', '자녀 (직계비속)'],
        ['parents', '부모·조부모 (자녀 없을 때)'],
        ['none', '없음 (배우자 혼자)'],
      ], help: '자녀가 한 명이라도 상속인이면 부모는 상속인이 아니에요. 형제자매에게는 유류분이 없어요.' },
      { name: 'count', label: '자녀 또는 부모 수 (명)', type: 'number', min: 1, step: 1, default: '2', help: "위에서 '없음'을 골랐으면 쓰지 않아요." },
      { name: 'me', label: '나는 누구인가요?', type: 'choice', default: 'child', options: [
        ['child', '자녀'],
        ['spouse', '배우자'],
        ['parent', '부모'],
      ] },
      { name: 'estate', label: '돌아가실 때 남은 재산 (원)', type: 'number', min: 0, step: 1000000, help: '유언으로 넘긴 재산(유증)도 여기에 넣어요. 돌아가신 날 시가 기준이에요.' },
      { name: 'gifts', label: '계산에 넣는 생전 증여 합계 (원)', type: 'number', min: 0, step: 1000000, default: '0', help: '상속인이 받은 증여는 시기와 상관없이, 상속인이 아닌 사람이 받은 증여는 보통 사망 전 1년 것만 넣어요.' },
      { name: 'debt', label: '돌아가신 분의 빚 (원)', type: 'number', min: 0, step: 1000000, default: '0', help: '빚은 전액을 빼요.' },
      { name: 'mine', label: '내가 받은 증여·유증 (원)', type: 'number', min: 0, step: 1000000, default: '0', help: "내가 미리 받은 증여와 유언으로 받는 재산이에요 ('특별수익')." },
      { name: 'net', label: '내가 상속으로 실제 받는 몫 (원)', type: 'number', step: 1000000, default: '0', help: "남은 재산을 나눌 때 내가 받는 몫에서 내가 떠안는 빚을 뺀 금액이에요 ('순상속분액'). 빚이 더 많으면 마이너스로 넣어요. 한정승인을 했다면 0을 넣어요." },
    ],

    compute(v, d, u) {
      const spouse = v.spouse === 'no' ? false : true;
      const group = ['children', 'parents', 'none'].includes(v.group) ? v.group : 'children';
      const me = ['child', 'spouse', 'parent'].includes(v.me) ? v.me : 'child';
      let n = 0;
      if (group !== 'none') {
        n = Number(v.count);
        if (!Number.isInteger(n) || n < 1) throw new u.InputError('자녀 또는 부모 수를 1명 이상 정수로 넣어 주세요.');
        if (group === 'children' && n > d.max_children) throw new u.InputError(`자녀 수는 ${d.max_children}명 이하로 넣어 주세요.`);
        if (group === 'parents' && n > d.max_parents) throw new u.InputError(`부모·조부모 등 직계존속은 ${d.max_parents}명까지 넣을 수 있어요.`);
      }
      if (group === 'none' && !spouse) throw new u.InputError('배우자도 자녀·부모도 없으면 이 계산기로 계산할 유류분이 없어요. 형제자매에게는 유류분이 없어요.');
      if (me === 'spouse' && !spouse) throw new u.InputError("'나'를 배우자로 골랐다면 배우자가 상속인이라고 골라 주세요.");
      if (me === 'child' && group !== 'children') throw new u.InputError("'나'를 자녀로 골랐다면 상속인에서 자녀를 골라 주세요.");
      if (me === 'parent' && group !== 'parents') throw new u.InputError("'나'를 부모로 골랐다면 상속인에서 부모를 골라 주세요.");

      const amt = (x, name, allowNeg) => {
        const s = x === undefined || x === null ? '' : String(x).trim();
        const a = s === '' ? 0 : Number(s);
        if (!Number.isInteger(a)) throw new u.InputError(`${name}은 1원 단위 정수로 넣어 주세요.`);
        if (!allowNeg && a < 0) throw new u.InputError(`${name}은 0원 이상으로 넣어 주세요.`);
        if (Math.abs(a) > d.max_amount) throw new u.InputError(`${name}이 너무 커요. 1조 원 이하로 넣어 주세요.`);
        return a;
      };
      if (v.estate === undefined || String(v.estate).trim() === '') throw new u.InputError('돌아가실 때 남은 재산을 넣으면 결과가 나와요.');
      const estate = amt(v.estate, '남은 재산');
      const gifts = amt(v.gifts, '생전 증여 합계');
      const debt = amt(v.debt, '빚');
      const mine = amt(v.mine, '내가 받은 증여·유증');
      const net = amt(v.net, '내가 실제 받는 몫', true);

      // 법정상속분: 같은 순위 균분, 배우자는 5할 가산 → 가중치 배우자 3, 나머지 2 (제1009조)
      const wSpouse = d.weight.spouse;
      const wOther = d.weight.other;
      const total = (spouse ? wSpouse : 0) + n * wOther;
      const myW = me === 'spouse' ? wSpouse : wOther;
      const k = me === 'parent' ? d.divisor.ascendant : d.divisor.descendant_spouse; // 유류분 = 법정상속분 × 1/k
      const g = (a, b) => (b === 0 ? a : g(b, a % b));
      const shareG = g(myW, total);
      const rateNum = myW;
      const rateDen = total * k;
      const rateG = g(rateNum, rateDen);

      const base = estate + gifts - debt;
      // 빚이 재산+증여 이상이면 계산법을 정한 공식 근거가 없어 금액을 내지 않음 (2차 검수 12/3)
      if (base <= 0) throw new u.InputError('빚이 재산과 증여를 합한 것보다 많거나 같아요. 이 경우는 계산 방법을 따로 따져야 하니 변호사나 법률구조 상담으로 확인해 보세요.');
      const reserve = Number((BigInt(base) * BigInt(rateNum)) / BigInt(rateDen));
      const shortfall = reserve - mine - net;
      const claim = Math.max(0, shortfall);

      const rows = [
        ['법정상속분', `${myW / shareG}/${total / shareG}`],
        ['유류분 비율', `${rateNum / rateG}/${rateDen / rateG} (법정상속분의 1/${k})`],
        ['기초재산', `${u.won(estate)} + ${u.won(gifts)} − ${u.won(debt)} = ${u.won(base)}`],
        ['유류분액', u.won(reserve)],
        ['부족액', `${u.won(reserve)} − ${u.won(mine)} − (${u.won(net)}) = ${u.won(shortfall)}`],
        ['청구할 수 있는 금액', u.won(claim)],
      ];
      const notes = [
        '부족액 = 유류분액 − 내가 받은 증여·유증 − 내가 상속으로 실제 받는 몫이에요. 유류분액에서 1원 미만은 버렸어요.',
        '형제자매에게는 유류분이 없어요. 상속인이 아닌 사람이 받은 증여는 사망 전 1년 것만 넣는 게 원칙이에요.',
      ];
      if (claim === 0) notes.push('부족액이 0원 이하라 유류분을 청구할 금액이 없어요.');
      if (net < 0) notes.push('내가 떠안는 빚이 받는 몫보다 많아 순상속분액이 마이너스예요. 그만큼 부족액이 늘어나요. 다만 한정승인을 했다면 순상속분액을 0원으로 넣어 다시 계산해요.');
      if (group === 'parents') notes.push('부모는 자녀·손자녀가 한 명도 상속인이 아닐 때만 상속인이 돼요.');
      notes.push('2026년 3월 17일 개정으로 특별히 부양하거나 재산을 늘리는 데 기여한 보상으로 받은 증여·유증은 기여에 맞는 만큼 특별수익으로 보지 않아요(2024년 4월 25일 이후 시작된 상속부터). 이 부분은 증여 합계와 내가 받은 증여에서 빼고 넣어요.');
      return { values: { share_num: myW / shareG, share_den: total / shareG, rate_num: rateNum / rateG, rate_den: rateDen / rateG, base, reserve, shortfall, claim }, rows, notes };
    },
  });
})();
