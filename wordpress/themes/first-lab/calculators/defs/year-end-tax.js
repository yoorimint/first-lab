/* 연말정산 계산기: 총급여·공제·이미 낸 소득세 → 근로소득공제, 과세표준, 산출세액, 근로소득세액공제(한도), 자녀·표준세액공제,
   결정세액, 환급(추가 납부) 소득세·지방소득세. 공제표·세율표는 data/year-end-tax.json (소득세법 제47조·제55조·제59조·제59조의2·제59조의4) */
(function () {
  'use strict';

  /** 근로소득공제 (원 미만 버림, 최대 2,000만 원, 총급여보다 클 수 없음) */
  function wageDeduction(salary, d) {
    const r = d.wage_deduction.find((x) => x.upto === null || salary <= x.upto);
    const amount = r.base + FirstLabCalc.util.floor(((salary - r.over) * r.rate_pct) / 100);
    return Math.min(amount, d.wage_deduction_max, salary);
  }

  function baseTax(base, brackets) {
    const b = brackets.find((x) => x.upto === null || base <= x.upto);
    return { tax: Math.max(0, FirstLabCalc.util.floor((base * b.rate_pct) / 100) - b.deduction), rate: b.rate_pct };
  }

  /** 근로소득세액공제 = min(산출세액 기준 공제액, 총급여 기준 한도) */
  function wageCredit(tax, salary, c) {
    const raw = tax <= c.threshold
      ? FirstLabCalc.util.floor((tax * c.low_pct) / 100)
      : c.high_base + FirstLabCalc.util.floor(((tax - c.threshold) * c.high_pct) / 100);
    const l = c.limits.find((x) => x.upto === null || salary <= x.upto);
    const limit = Math.max(l.floor, l.start - FirstLabCalc.util.floor(((salary - l.over) * l.per_mille) / 1000));
    return { credit: Math.min(raw, limit), limit };
  }

  function childCredit(n, c) {
    if (n <= 0) return 0;
    if (n === 1) return c.one;
    return c.two + (n - 2) * c.per_extra;
  }

  FirstLabCalc.register({
    id: 'year-end-tax',
    title: '연말정산 계산기',
    intro: '총급여와 공제, 1년 동안 월급에서 떼인 소득세를 넣으면 결정세액과 돌려받을(더 낼) 세금을 지방소득세까지 계산해요.',
    inputs: [
      { name: 'salary', label: '총급여 (원)', type: 'number', min: 0, step: 10000, help: '1년 급여에서 비과세 소득(식대 등)을 뺀 금액이에요. 근로소득 원천징수영수증의 총급여 칸 값이에요.' },
      { name: 'people', label: '기본공제 인원 (본인 포함)', type: 'number', min: 1, step: 1, default: 1, help: '본인과 요건을 갖춘 배우자·부양가족 1명당 150만 원씩 빠져요. 가족은 연 소득금액 100만 원(월급만 있으면 총급여 500만 원) 이하여야 하고, 2027년 소득분부터는 300만 원(총급여 750만 원) 이하로 늘어요.' },
      { name: 'other_deduction', label: '그 밖의 소득공제 합계 (원)', type: 'number', min: 0, step: 10000, default: 0, help: '국민연금·건강·장기요양·고용보험료(근로자 부담분), 신용카드 소득공제, 주택자금 공제, 추가공제 등을 더한 금액' },
      { name: 'children', label: '자녀세액공제 대상 자녀 수', type: 'number', min: 0, step: 1, default: 0, help: '2026년분과 2027년분은 모두 2016년까지 태어난 기본공제 대상 자녀·손자녀예요. 2026년까지 낳거나 입양한 아이의 출산·입양 공제는 아래 세액공제 칸에 더해요 (2027년에 낳은 아이부터는 없어졌어요).' },
      { name: 'other_credit', label: '그 밖의 세액공제 합계 (원)', type: 'number', min: 0, step: 1000, default: 0, help: '연금계좌·보험료·의료비·교육비·기부금·월세 세액공제 등 (근로소득·자녀·표준세액공제는 빼고)' },
      {
        name: 'special', label: '보험료·의료비 같은 공제를 받나요?', type: 'choice', default: 'yes',
        options: [['yes', '하나라도 받아요'], ['no', '하나도 안 받아요']],
        help: "건강·고용보험료·주택자금 소득공제, 보험료·의료비·교육비·기부금·월세 세액공제 중 하나라도 받으면 '받아요'. 하나도 안 받으면 대신 표준세액공제 13만 원이 빠져요. '안 받아요'를 고르면 위 두 칸에 건강·고용보험료·주택자금 공제와 보험료·의료비·교육비·기부금·월세 공제를 넣지 않아요 (같이 받을 수 없음, 소득세법 제59조의4⑨).",
      },
      { name: 'prepaid', label: '1년 동안 떼인 소득세 (원)', type: 'number', min: 0, step: 1000, default: 0, help: '기납부세액: 매달 월급에서 원천징수된 소득세 합계 (지방소득세는 빼고)' },
    ],

    compute(v, d, u) {
      const salary = Number(v.salary);
      const people = Number(v.people ?? 1);
      const children = Number(v.children) || 0;
      const other = Number(v.other_deduction) || 0;
      const otherCredit = Number(v.other_credit) || 0;
      const prepaid = Number(v.prepaid) || 0;
      if (!(salary > 0)) throw new u.InputError('총급여를 넣으면 결과가 나와요.');
      if (!Number.isInteger(people) || people < 1) throw new u.InputError('기본공제 인원은 본인 포함 1명 이상으로 넣어 주세요.');
      if (!Number.isInteger(children) || children < 0) throw new u.InputError('자녀 수는 0 이상 정수로 넣어 주세요.');
      if (other < 0 || otherCredit < 0 || prepaid < 0) throw new u.InputError('공제와 떼인 세금은 0 이상으로 넣어 주세요.');
      // 자녀세액공제는 '기본공제대상자인 자녀'만 (제59조의2①) → 자녀 수는 기본공제 인원 − 본인을 넘을 수 없음 (11/5 검수)
      if (children > people - 1) throw new u.InputError('자녀세액공제 대상 자녀는 기본공제 인원에도 넣어 주세요 (자녀 수는 기본공제 인원 − 1명까지).');

      const wageDed = wageDeduction(salary, d);
      const earned = salary - wageDed;
      const deduction = people * d.basic_deduction_per_person + other;
      const base = Math.max(0, FirstLabCalc.util.floor(earned - deduction)); // 과세표준 1원 미만 버림 (국고금관리법 제47조②)
      const { tax, rate } = baseTax(base, d.brackets);
      const { credit: wage, limit } = wageCredit(tax, salary, d.wage_credit);
      const child = childCredit(children, d.child_credit);
      const standard = v.special === 'no' ? d.standard_credit : 0;
      const credits = wage + child + standard + otherCredit;
      const determined = Math.max(0, tax - credits);
      // 더 낼·돌려받을 금액은 10원 미만 버림 (국고금관리법 제47조①, 지방세기본법 제59조) — 환급은 0 쪽으로 버려야 환급액이 커지지 않음
      const trunc10 = (n) => FirstLabCalc.util.trunc(n / 10) * 10;
      const due = trunc10(determined - prepaid);
      const local = FirstLabCalc.util.floor(determined / d.local_ratio_div);
      const localDue = trunc10(local - FirstLabCalc.util.floor(prepaid / d.local_ratio_div));
      const total = due + localDue;

      const rows = [
        ['근로소득공제', u.won(wageDed)],
        ['근로소득금액', u.won(earned)],
        ['소득공제 합계 (기본공제 포함)', u.won(deduction)],
        ['과세표준', u.won(base)],
        ['적용 세율', `${rate}%`],
        ['산출세액', u.won(tax)],
        ['근로소득세액공제 (한도 ' + u.won(limit) + ')', u.won(wage)],
        ['자녀세액공제', u.won(child)],
        ['표준세액공제', u.won(standard)],
        ['결정세액 (소득세)', u.won(determined)],
        due >= 0 ? ['더 낼 소득세', u.won(due)] : ['돌려받을 소득세', u.won(-due)],
        localDue >= 0 ? ['더 낼 지방소득세', u.won(localDue)] : ['돌려받을 지방소득세', u.won(-localDue)],
        total >= 0 ? ['합계: 더 낼 세금', u.won(total)] : ['합계: 돌려받을 세금', u.won(-total)],
      ];
      const familyNotes = [];
      if (people > 1) familyNotes.push('배우자·부양가족 소득 기준은 2026년분이 연 소득금액 100만 원(월급만 있으면 총급여 500만 원), 2027년분부터 300만 원(총급여 750만 원) 이하예요.');
      return {
        values: { wage_deduction: wageDed, earned, deduction, base, rate, tax, wage_credit: wage, wage_limit: limit, child_credit: child, standard_credit: standard, determined, due, local, local_due: localDue, total },
        rows,
        notes: [
          ...familyNotes,
          '세액공제가 산출세액보다 많으면 결정세액은 0원이고 남는 공제는 돌려받지 못해요 (기부금 세액공제 초과분은 10년 안에 이월 공제).',
          '지방소득세는 결정세액의 10%로, 떼인 소득세의 10%만큼 지방소득세도 미리 냈다고 봤어요.',
          '중도 입사·두 곳 이상 근무, 외국납부세액공제 같은 경우는 넣지 않았어요. 실제 금액은 회사가 내주는 원천징수영수증으로 확인해요.',
        ],
      };
    },
  });
})();
