/* Shared calculation rules. Rates are editable assumptions, not fetched fee schedules. */
(function(root) {
  'use strict';
  // 販売手数料の初期値は8％（スニダンのゴールド会員）。会員ランクで7.0〜9.5％に変わるため、ランクが変わったら変更する
  const defaults = {venue:'snkr', fee:8, shipping:240, extra:0, buyFees:0, targetRoi:10, targetProfit:2000, minTrades:10, maxAge:3, budget:0};
  // 以前の初期値。保存済みの設定がこの値のままなら、新しい初期値に置き換える
  const oldSnkrFees = [9.3, 9.5];
  const migrate = saved => saved && saved.venue === 'snkr' && oldSnkrFees.includes(saved.fee) ? {...saved, fee:defaults.fee} : saved;
  const venueFees = {snkr:{fee:8, shipping:240}, mercari:{fee:10, shipping:160}};
  // 売値の前提。7日中央値と直近3日中央値の低い方（market.js の saleBase）。無ければ7日中央値
  const saleBase = row => row.saleBase > 0 ? row.saleBase : row.med7;
  function timestamp(value) {
    if (!value) return NaN;
    const s = String(value).replace(' ', 'T');
    return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(s) ? s : s + (s.length === 10 ? 'T00:00:00+09:00' : '+09:00'));
  }
  function calculate(sale, cost, settings) {
    const s = {...defaults, ...settings};
    if (!(sale > 0) || !Number.isFinite(sale)) return {net:null, limit:null, profit:null, roi:null};
    const net = sale * (1 - s.fee / 100) - s.shipping - s.extra;
    // 仕入上限は損益分岐点（この商品代金で利益0円）。利益目標は入力した仕入価格の判定にだけ使う
    const limit = Math.max(0, Math.floor(net - s.buyFees));
    const total = cost > 0 && Number.isFinite(cost) ? cost + s.buyFees : null;
    const profit = total === null ? null : net - total;
    return {net, limit, profit, roi:total === null ? null : profit / total * 100};
  }
  function assess(row, settings, cost, now = Date.now()) {
    const s = {...defaults, ...settings};
    const age = (now - timestamp(row.last_tx)) / 86400000;
    const reasons = [];
    if (row.identityUncertain) reasons.push('同名・同型番の商品があります。言語・仕様を商品ページで確認してください');
    if (!(row.med7 > 0) || row.cnt7 === 0) reasons.push('直近7日の成約なし');
    else if (row.cnt7 < s.minTrades) reasons.push('取引件数が設定未満');
    if (!Number.isFinite(age) || age < -1 / 24 || age > s.maxAge) reasons.push('最終取引が古い・日時不明');
    const calc = calculate(saleBase(row), cost, s);
    const ref = calculate(saleBase(row), row.mn7, s);
    const hasCost = cost > 0;
    const basis = hasCost ? calc : ref;
    const withinBudget = !s.budget || (hasCost ? cost : row.mn7) + s.buyFees <= s.budget;
    const profitable = basis.profit !== null && basis.profit + 1e-7 >= s.targetProfit && basis.roi + 1e-7 >= s.targetRoi;
    const trendOK = row.trendScore >= 3;
    const eligible = !reasons.length && profitable && withinBudget && trendOK;
    let label = reasons.length ? 'データ不足' : eligible ? (hasCost ? '条件達成' : '参考候補') : !hasCost ? '価格待ち'
      : profitable && withinBudget ? (row.trendScore > 0 ? '利益は達成・下落に注意' : '利益は達成・相場は未確認') : '見送り';
    if (!reasons.length) {
      if (!withinBudget) reasons.push('予算超過');
      if (!profitable) reasons.push('目標利益に未達');
      if (!trendOK) reasons.push(row.trendScore > 0 ? '相場は下落傾向' : '日数が足りず相場の向きは未確認');
      if (!hasCost) reasons.push('過去安値での試算。実際の仕入価格を入力してください');
    }
    const confidence = row.identityUncertain ? '低' : row.cnt7 >= 20 && age <= 1 ? '高' : row.cnt7 >= s.minTrades && age <= s.maxAge ? '中' : '低';
    const trendOrder = label === 'データ不足' || !(row.trendScore > 0) ? null : row.trendScore;
    const recommendationScore = label === 'データ不足' || trendOrder === null || basis.profit === null ? null
      : !withinBudget || basis.profit <= 0 ? 1
      : !trendOK ? 2 : !profitable ? 3
      : hasCost && confidence === '高' && trendOrder >= 4 ? 5 : 4;
    const recommendationReason = recommendationScore === null ? (label === 'データ不足' ? reasons[0] : 'トレンド不明')
      : !withinBudget ? '予算超過' : basis.profit <= 0 ? '費用を差し引くと利益が出ません'
      : !trendOK ? '利益は見込めますが相場は下落傾向'
      : !profitable ? '利益はプラス・目標利益に未達'
      : recommendationScore === 5 ? '目標達成・上昇傾向・件数と鮮度が良好' : '目標達成・中立以上の相場';
    return {...calc, reference:ref, age, eligible, label, reasons, confidence, hasCost, trendOrder, recommendationScore, recommendationReason};
  }
  // Missing values always follow valid values, regardless of sort direction.
  function compareRows(a,b,key,direction=-1) {
    const x=a[key], y=b[key];
    const missing=v=>v==null || (typeof v==='number' && !Number.isFinite(v)) || v==='' || (key==='rank' && typeof v==='number' && v<=0);
    if(missing(x) && missing(y)) return 0;
    if(missing(x)) return 1;
    if(missing(y)) return -1;
    return direction * (typeof x==='string' || typeof y==='string'
      ? String(x).localeCompare(String(y),'ja',{numeric:true}) : x-y);
  }
  // Search pages on other marketplaces; the keyword is the only thing sent.
  const markets = [
    ['メルカリ', 'https://jp.mercari.com/search?status=on_sale&keyword='],
    ['Yahoo!フリマ', 'https://paypayfleamarket.yahoo.co.jp/search/'],
    ['ヤフオク', 'https://auctions.yahoo.co.jp/search/search?p=']
  ];
  function marketSearches(keyword) {
    const q = String(keyword || '').replace(/[「」『』]/g, ' ').replace(/\s+/g, ' ').trim();
    return q ? markets.map(([label, base]) => ({label, url: base + encodeURIComponent(q)})) : [];
  }
  const api = {defaults, venueFees, migrate, saleBase, timestamp, calculate, assess, compareRows, marketSearches};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Purchase = api;
})(typeof window !== 'undefined' ? window : globalThis);
