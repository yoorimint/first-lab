/* 부동산 양도소득세 계산기: 양도가액·취득가액·필요경비·보유/거주기간·주택 상황 → 양도차익, 장기보유특별공제, 과세표준, 세율, 양도소득세, 지방소득세.
   12억 원 고가주택 안분(소득세법 시행령 제160조), 장특공 표1·표2(소득세법 제95조), 단기·중과 세율(제104조). 요율은 data/capital-gains-tax.json
   파는 날(양도일)의 값으로 계산한다: 2027년 장기거주주택 기본공제 2,500만 원(제103조① 단서)·한시 중과 5/10%p(제104조⑧),
   2028년 장기거주 소득공제(보유+거주, 한도 20억)·한시 중과 10/15%p, 2029년 거주만·한도 10억 (법률 제22151호, 2026.12.22. 공포).
   한시 중과 대상 주택은 시행령에 맡겨져 있어, 나오기 전(heavy_low.decided = false)에는 원래 중과로 계산하고 낮은 금액을 같이 보여 준다. */
(function () {
  'use strict';

  /** 과세표준 × (기본세율 + 가산) − 누진공제 (원 미만 버림). 세율은 % 정수로 계산 */
  function progressive(base, brackets, addPct) {
    const b = brackets.find((x) => x.upto === null || base <= x.upto);
    return { tax: Math.max(0, FirstLabCalc.util.floor((base * (b.rate_pct + addPct)) / 100) - b.deduction), rate: b.rate_pct + addPct };
  }
  const flat = (base, pct) => ({ tax: FirstLabCalc.util.floor((base * pct) / 100), rate: pct });
  const bigger = (a, b) => (b.tax > a.tax ? b : a);
  const years = (n, perYear, max) => Math.min(max, n * perYear);

  /** 장기보유특별공제율(2028년부터 이름은 장기거주·장기보유 소득공제) % — 중과 주택은 없음 (제95조) */
  function lthdPctOf(asset, status, hold, live, d) {
    if (status.startsWith('heavy')) return 0;
    const one = d.lthd_one_house;
    if (status === 'one' && hold >= one.min_hold && live >= one.min_live) {
      return years(hold, one.hold_pct_per_year, one.hold_max_pct) + years(live, one.live_pct_per_year, one.live_max_pct); // 표 2
    }
    if (asset === 'land') return hold >= d.lthd_general.min_years ? years(hold, d.lthd_general.pct_per_year, d.lthd_general.max_pct) : 0;
    const h = d.lthd_house; // 표 1: 보유·거주 공제율 중 높은 것
    if (hold < h.min_hold) return 0;
    return Math.max(years(hold, h.hold_pct_per_year, h.hold_max_pct), live >= h.min_live ? years(live, h.live_pct_per_year, h.live_max_pct) : 0);
  }

  FirstLabCalc.register({
    id: 'capital-gains-tax',
    title: '부동산 양도소득세 계산기',
    intro: '파는 날, 판 가격, 산 가격, 들어간 비용, 갖고 있던 기간을 넣으면 내야 할 양도소득세와 지방소득세가 나와요.',
    inputs: [
      { name: 'sale_date', label: '파는 날 (잔금 받는 날)', type: 'date', default: 'today', help: "'양도일'이에요. 잔금을 받기 전에 등기를 먼저 넘기면 등기를 접수한 날이에요. 어느 해에 파는지에 따라 공제와 세율이 달라요." },
      { name: 'asset', label: '무엇을 파나요?', type: 'choice', default: 'house', options: [['house', '주택 (아파트·빌라·단독)'], ['land', '토지·상가 등']], help: '토지·상가 등은 주택이 아닌 땅과 건물이에요.' },
      { name: 'status', label: '어떤 경우인가요?', type: 'choice', default: 'one', help: '1주택 비과세는 1세대 1주택 비과세 요건(2년 보유 등)을 채운 경우예요. 비과세도 중과도 아니면 "일반"을, 토지·상가도 "일반"을 골라요. 중과는 조정대상지역 주택에 세금을 더 매기는 거예요.',
        options: [['one', '1주택 비과세'], ['general', '일반'], ['heavy2', '조정지역 2주택 중과'], ['heavy3', '조정지역 3주택 이상 중과']] },
      { name: 'sale', label: '판 가격 (원)', type: 'number', min: 0, step: 1000000, help: "'양도가액'이에요." },
      { name: 'acquire', label: '산 가격 (원)', type: 'number', min: 0, step: 1000000, help: "'취득가액'이에요. 취득세 같은 취득 부대비용은 여기에 더해 넣어요." },
      { name: 'expense', label: '그 밖에 든 비용 (원)', type: 'number', min: 0, step: 100000, default: 0, help: "'필요경비'예요. 산 가격 말고 따로 든 자본적지출액과 양도비(중개수수료 등)예요." },
      { name: 'hold', label: '갖고 있던 기간 (만 몇 년)', type: 'number', min: 0, step: 1, default: 0, help: "'보유기간'이에요. 취득일부터 양도일까지 꽉 채운 햇수 (1년 미만이면 0)" },
      { name: 'live', label: '그 집에 산 기간 (만 몇 년)', type: 'number', min: 0, step: 1, default: 0, help: "'거주기간'이에요. 그 집에 실제로 산 기간이에요. 1세대 1주택일 때와, 2028년부터 파는 집에 써요." },
    ],

    compute(v, dToday, u) {
      const saleDate = u.parseDate(v.sale_date) !== null ? v.sale_date : u.todayIso();
      const d = dToday.raw ? u.dataOn(dToday.raw, saleDate) : dToday; // 파는 날의 값
      if (saleDate < d.covered_from) throw new u.InputError(`${d.covered_from} 이후에 파는 경우만 계산할 수 있어요.`);
      const asset = v.asset === 'land' ? 'land' : 'house';
      const status = asset === 'land' ? 'general' : (v.status || 'one');
      const sale = Number(v.sale);
      const acquire = Number(v.acquire);
      const expense = Number(v.expense) || 0;
      const hold = Number(v.hold ?? 0);
      const live = Number(v.live ?? 0);
      if (!(sale > 0) || !(acquire >= 0) || Number.isNaN(acquire)) throw new u.InputError('양도가액과 취득가액을 넣으면 결과가 나와요.');
      if (expense < 0) throw new u.InputError('필요경비는 0 이상으로 넣어 주세요.');
      if (!Number.isInteger(hold) || hold < 0 || !Number.isInteger(live) || live < 0) throw new u.InputError('보유·거주 기간은 0 이상의 정수(만 몇 년)로 넣어 주세요.');
      if (live > hold) throw new u.InputError('거주기간은 보유기간보다 길 수 없어요.');
      if (status === 'one' && hold < 2) throw new u.InputError('1세대 1주택 비과세는 2년 이상 보유해야 해요. 2년 미만이면 "일반"으로 계산해요.');

      if (status.startsWith('heavy') && saleDate < d.heavy_from && hold >= 2) throw new u.InputError('2026년 5월 9일까지 판 2년 이상 가진 집은 중과가 미뤄져 있었어요. "일반"으로 계산해요.');

      const gain = Math.max(0, sale - acquire - expense);
      const longLive = status === 'one' && d.long_live.deduction > d.basic_deduction && live >= d.long_live.min_live && sale <= d.long_live.max_sale; // 장기거주주택 (제103조① 단서)
      const deduction = longLive ? d.long_live.deduction : d.basic_deduction;
      const dedText = `${(deduction / 10000).toLocaleString('ko-KR')}만 원`;
      // 공동명의: 12억 판정은 집 전체 값(시행령 제156조①), 세금은 사람별(기본공제 각각 250만 원, 제103조①) — 11/7 #1862 검수:
      // 자기 지분(7.5억)만 넣으면 비과세로 잘못 나옴
      const JOINT = '이 계산은 한 사람이 집 전체를 가진 경우예요. 공동명의면 12억 원 판정은 집 전체 값으로 하고, 세금은 지분별로 따로 계산해요(기본공제도 사람마다 250만 원).' + (longLive ? ' 이 집처럼 10년 이상 산 집은 부부 공동명의면 한 사람마다 2,500만 원, 다른 공동명의는 2,500만 원을 지분대로 나눠 빼요.' : '');
      const notes = [];
      if (status === 'one' && sale <= d.high_price) {
        return {
          values: { gain, taxable_gain: 0, lthd_pct: 0, lthd: 0, income: 0, base: 0, rate: 0, tax: 0, local: 0, total: 0, exempt: true },
          rows: [['양도차익', u.won(gain)], ['결과', '양도가액 12억 원 이하 1세대 1주택이라 비과세 (낼 세금 0원)']],
          notes: ['비과세여도 조정대상지역에서 취득한 집은 2년 이상 거주해야 하는 등 요건이 있어요. 요건은 홈택스 모의계산이나 세무서에서 한 번 더 확인해요.', JOINT],
        };
      }

      // 12억 초과 1세대 1주택: 12억 넘는 부분 비율만 과세 (시행령 제160조)
      const taxableGain = status === 'one' ? FirstLabCalc.util.floor((gain * (sale - d.high_price)) / sale) : gain;

      const lthdPct = lthdPctOf(asset, status, hold, live, d);
      const lthdFull = FirstLabCalc.util.floor((taxableGain * lthdPct) / 100);
      const capped = asset === 'house' && d.lthd_house_cap !== null && lthdFull > d.lthd_house_cap; // 제95조⑤ 한도 (2028년 20억, 2029년부터 10억 원)
      const lthd = capped ? d.lthd_house_cap : lthdFull;
      const income = taxableGain - lthd;
      const base = Math.max(0, income - deduction);

      const sr = d.short_rates[asset];
      // 낼 세액은 10원 미만 버림 (양도소득세 국고금관리법 제47조①, 지방소득세 지방회계법 제55조)
      const taxWith = (addPct) => {
        let r = progressive(base, d.brackets, addPct);
        if (hold < 1) r = bigger(r, flat(base, sr.under1));
        else if (hold < 2) r = bigger(r, flat(base, sr.under2));
        const tax = FirstLabCalc.util.floor10(r.tax);
        const local = FirstLabCalc.util.floor10(FirstLabCalc.util.floor(r.tax / d.local_ratio_div));
        return { rate: r.rate, tax, local, total: tax + local };
      };
      const heavy = status.startsWith('heavy');
      const fullAdd = heavy ? d.heavy_add_pct[status] : 0;
      // 2027·2028년 한시로 낮은 중과 (제104조⑧, 2026년 5월 10일 이후 판 집도 2027년에 신고하면 적용 — 법률 제22151호 부칙 제14조②)
      const lowAdd = heavy && d.heavy_low.add && hold >= d.heavy_low.min_hold ? d.heavy_low.add[status] : null;
      const add = lowAdd !== null && d.heavy_low.decided ? lowAdd : fullAdd;
      const r = taxWith(add);
      const { tax, local } = r;
      const low = lowAdd !== null && !d.heavy_low.decided ? taxWith(lowAdd) : null;

      notes.push(JOINT);
      if (status === 'one') notes.push('12억 원을 넘는 1세대 1주택이라 양도차익 중 (양도가액 − 12억 원) ÷ 양도가액 비율만 과세했어요.');
      if (longLive) notes.push('10년 이상 산 1세대 1주택을 30억 원 이하에 파는 경우라 기본공제를 250만 원 대신 2,500만 원으로 계산했어요(소득세법 제103조, 2027년에 파는 집부터). 친족 같은 특수관계인에게 팔면 250만 원이에요. 자세한 기준을 정하는 시행령은 아직 나오지 않았어요.');
      if (status === 'one' && live < d.lthd_one_house.min_live && hold >= 3) notes.push(`거주기간이 2년 미만이라 ${lthdPct ? `장기보유특별공제는 1년에 ${d.lthd_house.hold_pct_per_year}%(최대 ${d.lthd_house.hold_max_pct}%) 표로 계산했어요` : '장기보유특별공제가 없어요'}.`);
      if (asset === 'house' && d.lthd_house_cap !== null && !heavy) notes.push(`2028년에 파는 집부터는 오래 산 기간을 더 쳐 주고 오래 갖고만 있던 기간은 덜 쳐 줘요(소득세법 제95조). 2029년부터는 산 기간만 봐요. 공제는 한 사람이 1년에, 또 집 한 채에 ${d.lthd_house_cap / 100000000}억 원까지예요.`);
      if (capped) notes.push(`공제가 한도를 넘어 ${d.lthd_house_cap / 100000000}억 원만 뺐어요.`);
      if (status === 'one' && live < d.lthd_one_house.min_live) notes.push('취득할 때 조정대상지역이었던 주택은 2년 이상 거주해야 비과세가 돼요(소득세법 시행령 제154조). 거주 요건을 못 채웠다면 양도차익 전체가 과세될 수 있어요.');
      if (add) notes.push(`중과 대상이라 기본세율에 ${add}%p를 더했고 장기보유특별공제는 빠져요.`);
      if (low) {
        notes.push(`${saleDate < '2027-01-01' ? '2026년 5월 10일부터 12월 31일 사이에 판 집도 2027년에 예정신고나 확정신고를 하면' : `${saleDate.slice(0, 4)}년에 파는 집은`} ${fullAdd}%p 대신 ${lowAdd}%p만 더하는 경우가 있어요(소득세법 제104조⑧${saleDate < '2027-01-01' ? '·부칙' : ''}). 어떤 집이 되는지는 시행령으로 정하는데 아직 나오지 않아 두 금액을 함께 보여 드려요. 정부는 2년 이상 가진 집이라고 발표했어요(2026년 8월 세제개편안).`);
      }
      if (heavy && saleDate <= d.heavy_grace_until) notes.push(`2026년 5월 9일까지 계약(토지거래허가 대상이면 허가 신청)한 2년 이상 보유 주택을 정해진 기한(늦어도 2026년 11월 9일) 안에 판 경우는 경과 규정으로 중과에서 빠질 수 있으니(소득세법 시행령 ${status === 'heavy3' ? '제167조의3' : '제167조의10'}①12의2) 국세청에 확인해요.`);
      notes.push(longLive ? '같은 해에 다른 부동산을 먼저 팔며 기본공제를 받았다면 그만큼 빼고 남은 금액만 공제해요. 그러면 세액이 더 나와요.' : '기본공제 250만 원은 같은 해의 부동산 양도 전체에서 한 번만 받아요(소득세법 제103조). 같은 해에 이미 받았다면 세액이 더 나와요.');
      notes.push('지방소득세는 양도소득세의 10%로 계산했어요. 분양권·조합원입주권·비사업용 토지·미등기와 감면 특례는 넣지 않았어요.');

      return {
        values: { gain, taxable_gain: taxableGain, lthd_pct: lthdPct, lthd, deduction, income, base, rate: r.rate, tax, local, total: r.total, tax_low: low ? low.tax : null, total_low: low ? low.total : null, exempt: false },
        rows: [
          ['양도차익', u.won(gain)],
          ...(status === 'one' ? [['과세되는 양도차익 (12억 초과분)', u.won(taxableGain)]] : []),
          [d.lthd_names[asset], `${u.won(lthd)} (${capped ? '한도' : `${lthdPct}%`})`],
          ['양도소득금액', u.won(income)],
          [`과세표준 (기본공제 ${dedText} 뒤)`, u.won(base)],
          ['적용 세율', `${r.rate}%`],
          ['양도소득세', u.won(tax)],
          ['지방소득세', u.won(local)],
          ['합계', u.won(r.total)],
          ...(low ? [[`중과 ${lowAdd}%p만 붙는 집이면 합계`, u.won(low.total)]] : []),
        ],
        notes,
      };
    },
  });
})();
