/* 「高騰」と「利益が出る」を見つけるための計算。3ページ共通。純粋な関数だけで、画面には触らない。
   trades は [{t: epoch ms, p: 1個あたりの価格}]。根拠と検証結果は README の「高騰・利益の見つけ方」。 */
(function(root) {
  'use strict';
  const DAY = 86400000;
  const RULE = {
    recentDays:3, priorDays:7, minRecent:3, minPrior:4,
    olderDays:21, olderCount:10,   // 前の7日に成約が足りないときは、さらに前へ最大21日さかのぼる
    minShort:8,                    // 直近3日の前半と後半を比べるのに必要な成約数
    minCoveredDays:3,              // 件数の比較に必要な「前の7日のうち収集できている日数」
    rise:5, hot:20, volume:1.5,    // ％、％、倍
    fall:-5, gap:-4                // 利益の候補から外す下落（％）
  };
  const CHANCE_MIN = 5;            // 利益の候補に必要な直近7日の成約数
  const NEAR = 10;                 // 利益の候補に含める「最安との差」の上限（％）
  function median(values) {
    if (!values.length) return null;
    const s = [...values].sort((a,b) => a-b), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2;
  }

  /* 収集が止まっていた日を探す。全商品の成約時刻を asOf から24時間ごとに区切り、
     件数がふだん（直近30日の中央値）の2割に満たない区切りを「収集なし」とする。
     商品ごとの収集範囲（covered_from）が無いデータで、空白明けを件数の急増と取り違えないために使う。 */
  function gapDays(times, asOf, days=RULE.recentDays + RULE.priorDays) {
    const counts = Array(30).fill(0);
    times.forEach(t => { const d = Math.floor((asOf - t) / DAY); if (d >= 0 && d < 30) counts[d]++; });
    const usual = median(counts.filter(Boolean)) || 0, gaps = new Set();
    for (let d = 0; d < days; d++) if (counts[d] < usual * .2 || !counts[d]) gaps.add(d);
    return gaps;
  }

  /* 直近3日の中央値を、その前の7日の中央値と比べる。
     kind: signal＝高騰の兆し（+5〜20％かつ成約ペース1.5倍以上）、rise＝値上がり、hot＝急騰（+20％以上）、
           fall＝値下がり、flat＝横ばい、null＝成約が足りない。
     ratio は1日あたり成約件数の倍率。前の7日を収集できていないときは null（0倍や急増とは扱わない）。 */
  function surge(trades, asOf, options={}) {
    const start = options.start ?? -Infinity, gaps = options.gaps || new Set();
    const split = asOf - RULE.recentDays * DAY, from = split - RULE.priorDays * DAY;
    const recent = trades.filter(x => x.t > split && x.t <= asOf);
    let prior = trades.filter(x => x.t > from && x.t <= split), basis = 'week';
    const none = {kind:null, change:null, ratio:null, recentCount:recent.length, now:recent.length >= RULE.minRecent ? median(recent.map(x => x.p)) : null, before:null, basis:null, from:null, to:null};
    if (prior.length < RULE.minPrior) {
      basis = 'older';
      prior = trades.filter(x => x.t > split - RULE.olderDays * DAY && x.t <= split).sort((a,b) => b.t - a.t).slice(0, RULE.olderCount);
    }
    if (prior.length < RULE.minPrior && recent.length >= RULE.minShort) {
      // 成約が直近3日に集中していて前と比べられない商品は、その成約の前半と後半を比べる。
      // 件数の伸びは分からないので「兆し」にはしない。下げている途中の商品を見落とさないためのもの
      const list = [...recent].sort((a,b) => a.t - b.t), half = list.length >> 1, old = list.slice(0, half), late = list.slice(-half);
      const before = median(old.map(x => x.p)), now = median(late.map(x => x.p)), change = (now - before) / before * 100;
      return {...none, kind:change >= RULE.rise ? 'rise' : change <= RULE.fall ? 'fall' : 'flat', change, now, before, basis:'short', from:old[0].t, to:old.at(-1).t};
    }
    if (recent.length < RULE.minRecent || prior.length < RULE.minPrior) return none;
    const before = median(prior.map(x => x.p)), change = (none.now - before) / before * 100;
    let ratio = null;
    if (basis === 'week') {
      let covered = 0, recentCovered = 0;
      for (let d = 0; d < RULE.recentDays + RULE.priorDays; d++) {
        if (gaps.has(d) || asOf - (d + 1) * DAY < start) continue;
        d < RULE.recentDays ? recentCovered++ : covered++;
      }
      if (covered >= RULE.minCoveredDays && recentCovered) {
        // 収集できた日の成約だけを数える
        const inside = x => { const d = Math.floor((asOf - x.t) / DAY); return !gaps.has(d) && asOf - (d + 1) * DAY >= start; };
        const past = prior.filter(inside).length / covered;
        if (past > 0) ratio = recent.filter(inside).length / recentCovered / past;
      }
    }
    const kind = change >= RULE.hot && basis === 'week' ? 'hot'
      : change >= RULE.rise ? (basis === 'week' && change < RULE.hot && ratio !== null && ratio >= RULE.volume ? 'signal' : 'rise')
      : change <= RULE.fall ? 'fall' : 'flat';
    const times = prior.map(x => x.t);
    return {...none, kind, change, ratio, before, basis, from:Math.min(...times), to:Math.max(...times)};
  }
  const ORDER = {signal:0, rise:1, hot:2};
  // 高騰の並び順。兆し → 値上がり → 急騰。兆しの中は成約ペースの伸び、その他は「前の7日」と比べられたものを先に、値上がり率が大きい順
  function compareSurge(a, b) {
    if (a.kind !== b.kind) return ORDER[a.kind] - ORDER[b.kind];
    return a.kind === 'signal' ? b.ratio - a.ratio || b.change - a.change
      : (b.basis === 'week') - (a.basis === 'week') || b.change - a.change;
  }
  const isRising = s => !!s && s.kind in ORDER;

  /* 利益が出る仕入値。最低利益額と最低利益率の両方を満たす、いちばん高い商品代金。 */
  function target(sale, settings) {
    if (!(sale > 0)) return null;
    const net = sale * (1 - settings.fee / 100) - settings.shipping - (settings.extra || 0), buy = settings.buyFees || 0;
    const price = Math.floor(Math.min(net - buy - settings.targetProfit, net / (1 + settings.targetRoi / 100) - buy));
    return price > 0 ? {price, profit:net - buy - price, discount:(1 - price / sale) * 100} : null;
  }
  /* その仕入値以下で成立した成約を数える。ふだんは直近7日、値上がり中（options.rising）は直近3日だけを見る。
     上がる前の安い成約は、もう買えない値段だから。count は候補の条件に使う7日の件数。
     options.ask はいまの出品最安（BOXのみ）。near は「最安が何％安くなれば届くか」。0なら届いている。 */
  function chance(trades, asOf, sale, settings, options={}) {
    const goal = target(sale, settings); if (!goal) return null;
    const within = d => trades.filter(x => x.t > asOf - d * DAY && x.t <= asOf).map(x => x.p);
    const days = options.rising ? RULE.recentDays : 7, count = within(7).length, prices = within(days);
    if (!prices.length) return null;
    const ask = options.ask > 0 ? options.ask : null, low = Math.min(...prices), hits = prices.filter(p => p <= goal.price).length;
    return {...goal, days, count, sample:prices.length, hits, share:hits / prices.length, low, ask,
      near:Math.max(0, (1 - goal.price / (ask ?? low)) * 100)};
  }
  // 利益の候補に出す範囲。届いた成約があるか、最安があと NEAR ％以内
  const inReach = c => !!c && c.count >= CHANCE_MIN && (c.hits > 0 || c.near <= NEAR);
  // 利益の候補の並び順。いまの出品が届いているもの → 届いた成約の割合が高い順 → 最安値が近い順
  const askHit = c => c.ask !== null && c.ask <= c.price ? 1 : 0;
  const compareChance = (a, b) => askHit(b) - askHit(a) || b.share - a.share || a.near - b.near;
  // 下げている途中の商品は、売値の前提が崩れやすいので利益の候補から外す
  const isFalling = (s, gap3=null) => s?.kind === 'fall' || (gap3 !== null && gap3 <= RULE.gap);

  const api = {RULE, CHANCE_MIN, NEAR, DAY, median, gapDays, surge, compareSurge, isRising, target, chance, inReach, compareChance, isFalling};
  if (typeof module !== 'undefined') module.exports = api;
  else root.Find = api;
})(typeof window !== 'undefined' ? window : globalThis);
