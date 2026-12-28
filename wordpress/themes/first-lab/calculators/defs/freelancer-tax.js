/* 프리랜서 3.3% 계산기: 원천징수대상 사업소득 소득세(2026년까지 3%, 2027.1.1 지급분부터 인적용역 2%·일부 3%) + 개인지방소득세(소득세의 10%), 10원 미만 버림, 소액부징수(계속·반복 인적용역은 예외).
   세전 지급액 → 실수령액, 받고 싶은 실수령액 → 세전 금액(역산). 요율은 data/freelancer-tax.json 의 rates (지급일 from 부터, 소득 종류별) */
(function () {
  'use strict';

  const pct = (r) => `${Math.round(r * 1000) / 10}%`;

  const KINDS = ['repeat', 'sales', 'other'];

  /** 지급일·소득 종류에 맞는 소득세율 (소득세법 제129조①3호, 법률 제22151호 부칙 제16조: 시행 이후 지급분부터) */
  const rateOn = (paid, kind, d) => d.rates.filter((x) => x.from <= paid).pop()[kind];

  /** 세전 지급액 하나의 원천징수 (소득세법 제129조①3호·제86조1호, 지방세법 제103조의13, 국고금관리법 제47조①) */
  function withhold(gross, rate, repeat, d) {
    const f = FirstLabCalc.util.floor;
    let incomeTax = f((gross * Math.round(rate * 1000)) / 1000 / 10) * 10;
    let smallExempt = false;
    if (!repeat && incomeTax < d.small_exempt_below) {
      incomeTax = 0;
      smallExempt = true;
    }
    const localTax = f((incomeTax * Math.round(d.local_rate * 100)) / 100 / 10) * 10;
    const total = incomeTax + localTax;
    return { gross, income_tax: incomeTax, local_tax: localTax, total, net: gross - total, small_exempt: smallExempt };
  }

  FirstLabCalc.register({
    id: 'freelancer-tax',
    title: '프리랜서 3.3% 계산기',
    intro: '세전 금액을 넣으면 떼는 세금과 실수령액이 나와요. 2027년 1월 1일부터 받는 돈은 대부분 3.3%가 아니라 2.2%로 계산해요.',
    inputs: [
      {
        name: 'mode', label: '무엇을 계산할까요?', type: 'choice', default: 'gross',
        options: [
          ['gross', '세전 금액 → 실수령액'],
          ['net', '실수령액 → 세전 금액'],
        ],
        help: '아래쪽은 받고 싶은 실수령액을 넣으면 세전 금액을 거꾸로 구해요.',
      },
      { name: 'amount', label: '금액 (원)', type: 'number', min: 0, step: 1, help: '한 번에 지급받는 금액(1건)을 넣어요.' },
      { name: 'paid', label: '돈을 받는 날 (지급일)', type: 'date', default: 'today', help: '일한 날이 아니라 돈을 주는 날로 세율이 정해져요.' },
      {
        name: 'kind', label: '어떤 일로 받은 돈인가요?', type: 'choice', default: 'repeat',
        options: [
          ['repeat', '일반 프리랜서 일'],
          ['sales', '보험 모집·방문판매 수당 등'],
          ['other', '의료보건 용역'],
        ],
        help: '고용관계 없이 같은 일을 계속·반복해 주고 받는 돈(인적용역)이면 \'일반 프리랜서 일\'이에요. 실적에 따라 수당을 받는 보험 모집인·방문판매원·음료 배달 판매원은 두 번째예요. 외국인 프로 운동선수는 세율이 달라 계산하지 않아요.',
      },
    ],

    compute(v, d, u) {
      const amount = Number(v.amount);
      if (!(amount > 0)) throw new u.InputError('금액을 넣으면 결과가 나와요.');
      if (!Number.isInteger(amount)) throw new u.InputError('금액은 1원 단위 정수로 넣어 주세요.');
      if (amount > d.max_input) throw new u.InputError('금액이 너무 커요. 1,000억 원 이하로 넣어 주세요.');
      if (!KINDS.includes(v.kind)) throw new u.InputError('소득 종류를 골라 주세요.');
      const paid = v.paid === 'today' || !v.paid ? u.todayIso() : v.paid;
      if (u.parseDate(paid) === null) throw new u.InputError('지급일을 다시 확인해 주세요.');
      if (paid < d.rates[0].from) throw new u.InputError(`${u.korDate(d.rates[0].from)} 지급분부터 계산해요.`);
      const rate = rateOn(paid, v.kind, d);
      const repeat = v.kind !== 'other';
      const notes = [];
      let r;
      if (v.mode === 'gross') {
        r = withhold(amount, rate, repeat, d);
      } else if (v.mode === 'net') {
        // 실수령액은 10원 단위 버림 때문에 금액이 1원 늘 때 줄기도 해서, 목표 이상이 되는 가장 작은 세전 금액을 찾는다
        // 소액 부징수로 세금이 0원이면 실수령액 = 세전 금액 (11/6 검수: 그 밖의 사업소득 3,000~33,333원 역산이 크게 나옴)
        r = withhold(amount, rate, repeat, d);
        let g = amount;
        if (r.net < amount) {
          g = Math.max(amount, FirstLabCalc.util.floor((amount * 1000) / (1000 - Math.round(rate * 1100))) - 100);
          r = withhold(g, rate, repeat, d);
        }
        while (r.net < amount) {
          g += 1;
          r = withhold(g, rate, repeat, d);
        }
        if (r.net !== amount) notes.push(`세금을 10원 단위로 버려서 실수령액이 딱 ${u.won(amount)}이 되는 금액이 없어요. 그 이상이 되는 가장 작은 금액이에요.`);
        else notes.push('세금 끝자리를 버리는 방식 때문에 같은 실수령액이 되는 세전 금액이 여러 개일 수 있어요. 그중 가장 작은 금액이에요.');
      } else {
        throw new u.InputError('계산할 항목을 골라 주세요.');
      }
      const rows = [
        ['돈을 받는 날', u.korDate(paid)],
        ['세전 금액 (지급액)', u.won(r.gross)],
        [`소득세 (${pct(rate)})`, u.won(r.income_tax)],
        [`지방소득세 (소득세의 ${pct(d.local_rate)})`, u.won(r.local_tax)],
        ['떼는 세금 합계', u.won(r.total)],
        ['실수령액', u.won(r.net)],
      ];
      notes.push('세금은 10원 미만을 버렸어요.');
      if (paid >= d.cut_from && v.kind === 'repeat') notes.push('2027년 1월 1일부터 받는 돈은 소득세 2%와 지방소득세를 더해 2.2%를 떼요.');
      if (paid >= d.cut_from && v.kind === 'sales') notes.push('이 수당은 2027년에도 소득세 3%와 지방소득세를 더해 3.3%를 떼요.');
      if (paid >= d.cut_from && v.kind === 'other') notes.push('3%를 떼는 의료보건 용역의 범위는 아직 시행령이 나오지 않았어요. 범위에 들지 않으면 2.2%를 떼요.');
      if (r.small_exempt) notes.push(`소득세가 ${u.won(d.small_exempt_below)} 미만이라 떼지 않아요 (소액 부징수).`);
      if (repeat && r.income_tax > 0 && r.income_tax < d.small_exempt_below) notes.push(`계속·반복하는 인적용역 소득은 소득세가 ${u.won(d.small_exempt_below)} 미만이어도 떼요.`);
      notes.push(v.kind === 'sales'
        ? '회사가 다음 해 2월에 연말정산을 해 주면 5월 신고를 안 해도 될 수 있어요. 아니면 5월 종합소득세 신고 때 정산해요.'
        : '떼인 세금은 다음 해 5월 종합소득세 신고 때 낼 세금에서 빼고, 더 냈으면 돌려받아요.');
      return { values: r, rows, notes };
    },
  });
})();
