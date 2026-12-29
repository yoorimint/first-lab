/* 종부세 계산기 (주택분, 개인, 2027년 개정법): 공시가격 합계 − 공제 → ×공정시장가액비율 = 과세표준 → 세율 → 재산세 공제 → 1세대 1주택 세액공제 → 농어촌특별세 20%.
 * 2027년부터 그 집에 사는지에 따라 공제가 다르고, 세액공제는 가진 햇수 대신 산 햇수가 기준. 값은 data/property-holding-tax.json */
(function () {
  'use strict';

  const KIND = [
    ['one', '1세대 1주택자'],
    ['joint', '부부 공동명의 1주택'],
    ['two', '2주택 이하'],
    ['three', '3주택 이상'],
  ];

  // 누진 구간마다 천분율을 곱해 더한다 (법 제9조 표와 같은 값)
  function progressive(base, brackets) {
    let tax = 0;
    let lo = 0;
    for (const b of brackets) {
      const hi = b.upto === null ? base : Math.min(base, b.upto);
      if (hi > lo) tax += ((hi - lo) * b.permille) / 1000;
      if (b.upto === null || base <= b.upto) break;
      lo = b.upto;
    }
    return FirstLabCalc.util.floor(tax);
  }

  const pick = (table, n) => (table.find((t) => n >= t.from) || { pct: 0 }).pct;

  /** 빼 주는 금액 (법 제8조①). 2주택 이상은 4억 + 5억 × (사는 집 공시가격 ÷ 합계) */
  function deductionOf(kind, price, v, d) {
    if (d.deduction[kind]) return d.deduction[kind][v.live === 'no' ? 'no' : 'yes'];
    const home = Math.min(Number(v.home) || 0, price);
    return d.deduction_many.base + FirstLabCalc.util.floor((d.deduction_many.home_share * home) / price);
  }

  FirstLabCalc.register({
    id: 'property-holding-tax',
    title: '종부세 계산기 (2027년 주택분)',
    intro: '집 공시가격 합계와 집이 몇 채인지 넣으면 2027년에 낼 종부세와 농어촌특별세가 나와요.',
    inputs: [
      { name: 'price', label: '집 공시가격 합계 (원)', type: 'number', min: 0, step: 10000000, help: '6월 1일 기준 내 명의 주택의 공시가격을 모두 더해요. 부부 공동명의 1주택은 내 지분만큼, 부부 중 한 사람 앞으로 계산하는 특례라면 집 전체 공시가격을 1세대 1주택자로 넣어요.' },
      { name: 'kind', label: '집이 몇 채인가요?', type: 'choice', default: 'one', options: KIND },
      { name: 'live', label: '6월 1일에 그 집에 살고 있나요?', type: 'choice', default: 'yes', options: [['yes', '네'], ['no', '아니요']], show: { kind: ['one', 'joint'] }, help: '살면 공제가 더 커요. 1세대 1주택자는 살면 14억 원, 안 살면 12억 원이에요. 공동명의는 한 사람당 9억 원과 6억 원이에요.' },
      { name: 'home', label: '그중 내가 사는 집의 공시가격 (원)', type: 'number', min: 0, step: 10000000, default: 0, show: { kind: ['two', 'three'] }, help: '내 명의 집에 살지 않으면 0 그대로 둬요. 사는 집 비중이 클수록 공제가 4억 원에서 9억 원까지 커져요.' },
      { name: 'age', label: '만 나이', type: 'number', min: 0, step: 1, default: 0, show: { kind: ['one'] }, help: '6월 1일 기준 만 나이. 60세 미만이면 0 그대로 둬요.' },
      { name: 'lived', label: '그 집에 산 햇수', type: 'number', min: 0, step: 1, default: 0, show: { kind: ['one'] }, help: '가진 동안 실제로 산 기간을 모두 더해요. 5년 미만이면 0 그대로 둬요.' },
      { name: 'years', label: '그 집을 가진 햇수', type: 'number', min: 0, step: 1, default: 0, show: { kind: ['one'] }, help: '2027년에는 산 햇수와 가진 햇수 중 공제가 큰 쪽을 써요. 2028년부터는 산 햇수만 봐요.' },
    ],

    compute(v, d, u) {
      const price = Number(v.price);
      const kind = v.kind;
      const [age, lived, years, home] = [v.age, v.lived, v.years, v.home].map((n) => Number(n) || 0);
      if (!(price > 0)) throw new u.InputError('공시가격 합계를 넣으면 결과가 나와요.');
      if (!(kind in d.threshold)) throw new u.InputError('주택 수를 골라 주세요.');
      if (Math.min(age, lived, years, home) < 0) throw new u.InputError('나이와 햇수, 금액은 0 이상으로 넣어 주세요.');
      if (kind === 'one' && lived > years && years > 0) throw new u.InputError('산 햇수가 가진 햇수보다 길 수 없어요.');
      if ((kind === 'two' || kind === 'three') && home > price) throw new u.InputError('사는 집 공시가격이 합계보다 커요.');

      const liable = price > d.threshold[kind]; // 법 제7조①: 공제와 따로 정한 문턱 (1세대 1주택자는 안 살아도 14억 원 이하면 대상 아님)
      const deduction = deductionOf(kind, price, v, d);
      const base = liable ? u.floor((Math.max(0, price - deduction) * d.fair_ratio_pct) / 100) : 0;
      const tax = progressive(base, d.brackets[kind === 'three' ? 'three' : 'two']);
      // 재산세 공정시장가액비율: 공동명의여도 재산세는 1세대 1주택(지방세법 시행령 제109조①2호)
      const ratio = kind === 'one' || kind === 'joint' ? d.property_tax.ratio_pct_one : d.property_tax.ratio_pct_other;
      const propertyCredit = Math.min(tax, u.floor((base * ratio * d.property_tax.top_rate_permille) / 100000));
      const calcTax = tax - propertyCredit;
      let creditPct = 0;
      if (kind === 'one') creditPct = Math.min(d.credit_max_pct, pick(d.age_credit, age) + Math.max(pick(d.live_credit, lived), pick(d.hold_credit, years)));
      const credit = Math.min(d.credit_max_won, u.floor((calcTax * creditPct) / 100));
      // 낼 종부세·농특세는 10원 미만 버림 (국고금관리법 제47조①)
      const jongbu = u.floor10(calcTax - credit);
      const rural = u.floor10((jongbu * d.rural_pct) / 100);
      const total = jongbu + rural;

      const rows = [
        ['공제 금액', u.won(deduction)],
        [`과세표준 (공제 후 × ${d.fair_ratio_pct}%)`, u.won(base)],
        ['세율 적용 세액', u.won(tax)],
        ['재산세 중복분 공제', `-${u.won(propertyCredit)}`],
      ];
      if (kind === 'one') rows.push([`나이·거주기간 공제 (${creditPct}%)`, `-${u.won(credit)}`]);
      rows.push(['종합부동산세', u.won(jongbu)]);
      rows.push(['농어촌특별세 (20%)', u.won(rural)]);
      rows.push(['합계', u.won(total)]);

      const notes = [
        `${d.year}년 6월 1일에 가진 집을 기준으로 12월에 내는 세금이에요.`,
        `공제 뒤 금액에 곱하는 비율은 법이 정한 가장 낮은 ${d.fair_ratio_pct}%로 계산했어요. 시행령에서 더 높게 정하면 세금이 늘어요.`,
        '재산세 중복분은 재산세가 표준세율로 나왔고, 1주택 재산세 비율이 2026년과 같다고 보고 뺐어요. 고지서 금액과 조금 다를 수 있어요.',
        '작년보다 세금(재산세+종부세)이 1.5배를 넘으면 넘는 부분은 안 내요. 이 세부담 상한은 작년 세액이 있어야 해서 계산에 넣지 않았어요.',
      ];
      if (!liable) notes.push(`공시가격 합계가 ${u.won(d.threshold[kind])} 이하라서 종부세 대상이 아니에요.`);
      if (kind === 'one' && credit === d.credit_max_won) notes.push(`나이·거주기간 공제는 ${u.won(d.credit_max_won)}까지만 빼 줘요.`);
      if (jongbu > d.installment_over) notes.push('종부세가 250만 원을 넘으면 일부를 납부기한 뒤 6개월 안에 나눠 낼 수 있어요.');
      return {
        values: { deduction, base, tax, property_credit: propertyCredit, calc_tax: calcTax, credit_pct: creditPct, credit, jongbu, rural, total },
        rows,
        notes,
      };
    },
  });
})();
