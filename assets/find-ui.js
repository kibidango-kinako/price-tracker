/* 「利益が出る」「高騰」の2つの一覧。3ページ共通の見た目だけを持つ。
   items: [{id, name, img, url, sale, count, surge, chance, warn}] */
const FindUI = (() => {
  const SHOW = 5;
  const e = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const yen = n => n == null || !Number.isFinite(n) ? '—' : '¥' + Math.floor(n).toLocaleString('ja-JP');
  const pct = (n, d=1) => n == null || !Number.isFinite(n) ? '—' : (Number(Math.abs(n).toFixed(d)) === 0 ? '±' : n > 0 ? '+' : '−') + Math.abs(n).toFixed(d) + '%';
  const day = ms => { const d = new Date(ms + 9 * 3600000); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };
  const KIND = {signal:['▲', '高騰の兆し'], rise:['↗', '値上がり'], hot:['!', '急騰・過熱注意'], fall:['↘', '値下がり'], flat:['→', '横ばい']};
  const tag = s => s?.kind ? `<span class="fd-tag k-${s.kind}"><span aria-hidden="true">${KIND[s.kind][0]}</span> ${KIND[s.kind][1]}</span>` : '<span class="fd-tag">成約が不足</span>';
  const ratio = s => s.ratio === null ? '件数の比較は集計中' : `成約ペース ${s.ratio.toFixed(1)}倍`;
  const basis = s => s.basis === 'week' ? '前の7日比' : s.basis === 'short' ? '直近3日の前半と後半の比較' : `${day(s.from)}〜${day(s.to)}の成約比`;
  const tone = n => n >= .05 ? 'up' : n <= -.05 ? 'down' : 'flat';
  // 利益の説明。届いた成約があるか、無ければどれだけ遠いか
  const away = c => `あと${Math.max(c.near, .1).toFixed(c.near < 10 ? 1 : 0)}%安ければ届く`;
  const reach = c => c.ask !== null && c.ask <= c.price ? `<b class="fd-hit">いまの出品最安 ${yen(c.ask)}</b>`
    : c.hits ? `<b class="fd-hit">この値段以下の成約 ${c.hits}件</b>／${c.days}日間${c.sample}件${c.ask ? `・出品最安 ${yen(c.ask)}` : ''}`
    : `${c.ask ? '出品最安 ' + yen(c.ask) : c.days + '日間の最安 ' + yen(c.low)}（${away(c)}）`;

  function row(item, i, type) {
    const s = item.surge, c = item.chance;
    const head = type === 'profit'
      ? `<span class="fd-main">${yen(c.price)}<small>以下で買う</small></span><span class="fd-sub fd-gain">利益 ${yen(c.profit)}〜</span>`
      : `<span class="fd-main mk-chg ${tone(s.change)}">${pct(s.change)}</span><span class="fd-sub">${s.ratio === null ? '件数 集計中' : `件数 ${s.ratio.toFixed(1)}倍`}</span>`;
    const note = type === 'profit' ? `売れる値段 ${yen(item.sale)}・${reach(c)}`
      : `${yen(s.before)} → <b>${yen(s.now)}</b>（${basis(s)}）${c ? `・${yen(c.price)}以下で買えば利益` : ''}`;
    return `<li><button type="button" class="fd-row" data-find-id="${e(item.id)}"><span class="fd-rank">${i + 1}</span>
      ${item.img ? `<img src="${e(item.img)}" alt="" loading="lazy">` : ''}
      <span class="fd-text"><span class="fd-name">${e(item.name)}</span><span class="fd-note">${note}</span>${type === 'surge' || isUp(s) ? `<span class="fd-tags">${tag(s)}</span>` : ''}</span>
      <span class="fd-num">${head}</span></button></li>`;
  }
  const isUp = s => Find.isRising(s);

  function pick(items) {
    return {
      profit: items.filter(x => Find.inReach(x.chance) && !x.warn && !Find.isFalling(x.surge, x.gap3)).sort((a, b) => Find.compareChance(a.chance, b.chance)),
      surge: items.filter(x => Find.isRising(x.surge) && !x.warn).sort((a, b) => Find.compareSurge(a.surge, b.surge))
    };
  }
  function panel(type, items, options) {
    const open = options.open?.has(type), n = items.length, shown = open ? items : items.slice(0, SHOW), hit = items.filter(x => x.chance?.hits).length, sig = items.filter(x => x.surge?.kind === 'signal').length;
    const text = type === 'profit'
      ? {title:'利益が出る', lead:`${options.goal}が残る仕入値。${hit ? `${hit}商品はその値段以下の成約が最近あり、残りは最安が近い順` : 'その値段で成約した商品は最近なく、最安が近い順に表示'}`, empty:`最安があと${Find.NEAR}%以内で利益に届く商品はありません（直近7日の成約が${Find.CHANCE_MIN}件以上の商品で判定）。`}
      : {title:'高騰', lead:`直近3日の成約価格が5%以上アップ。${sig ? `うち${sig}商品は件数も1.5倍以上の「兆し」` : '件数も1.5倍以上に増えると「兆し」として上に出ます'}`, empty:'5%以上値上がりした商品はありません。'};
    return `<section class="fd-panel fd-${type}" aria-labelledby="fd-${type}-title"><header><h3 id="fd-${type}-title">${text.title}<span>${n}商品</span></h3><p>${text.lead}</p></header>
      ${n ? `<ol>${shown.map((x, i) => row(x, i, type)).join('')}</ol>${n > SHOW ? `<button type="button" class="fd-more" data-find-view="${type}">${open ? '上位' + SHOW + '件に戻す' : n + '商品をすべて見る'}</button>` : ''}` : `<p class="fd-empty">${options.noData ? '成約データがまだありません。次の収集のあとに表示されます。' : text.empty}</p>`}</section>`;
  }
  const HELP = `<details class="fd-help"><summary>この2つの見方と、当たりやすさ</summary>
    <p><b>利益が出る</b>：手数料と送料を引いても利益目標が残る仕入値です。スニダンで今その値段で買えるという意味ではありません。過去の成約では、スニダンの安値で買ってスニダンで売る方法はほとんど利益が出ませんでした。メルカリ・ヤフオク・店舗などで、この値段以下を探すために使います。値下がり中の商品と、最安がこの値段より10%以上遠い商品は除いています。</p>
    <p><b>高騰の兆し</b>：直近3日の中央値がその前の7日より5〜20%高く、1日あたりの成約件数も1.5倍以上の商品です。2026年8〜11月のポケモンPSA10では、兆しの28%が5〜9日後にさらに10%以上上がりました（全体は11%）。10%以上下がったのは11%です（全体は18%）。ただし兆しの6割は相場全体が上がった10月のもので、8月は3割が下がりました。件数が増えていない値上がりは、その後の値動きの中央値が全体とほぼ同じでした。20%以上の急騰は、その後10%以上下がる割合が全体より高めです（24%）。ワンピースの兆しは件数が少なく（76件）、さらに上がったのが25%、下がったのが24%でした。</p>
    <p>どちらも過去の成約からの目安で、今後の値動きを保証するものではありません。</p></details>`;
  const render = (picked, options) => `<div class="fd-panels">${panel('profit', picked.profit, options)}${panel('surge', picked.surge, options)}</div>`;
  return {render, pick, tag, ratio, basis, reach, yen, pct, tone, HELP};
})();
