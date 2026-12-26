// BOX/pack calculations always use comparable, per-unit observed transactions.
const boxPurchaseCosts = new Map();
let boxPurchaseFees = {fee:Purchase.defaults.fee, shipping:Purchase.defaults.shipping, buyFees:0};
function renderBoxPurchase() {
  const yen = n => n == null ? '—' : '¥' + Math.floor(n).toLocaleString('ja-JP');
  let panel = document.getElementById('boxPurchase');
  if (!panel) {
    panel = document.createElement('dialog'); panel.id='boxPurchase'; panel.className='purchase-detail';
    panel.setAttribute('aria-label','BOX・パックの利益計算');
    document.getElementById('mainView').append(panel);
    panel.addEventListener('cancel', e => {e.preventDefault(); closeBoxPurchase();});
    document.addEventListener('keydown', e => { if(e.key === 'Escape' && panel.open) {e.preventDefault(); closeBoxPurchase();} });
    panel.addEventListener('click', e => {if(e.target===panel) {const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeBoxPurchase();} });
    matchMedia('(max-width:767px)').addEventListener('change', e => {if(panel.open){panel.close(); e.matches?panel.showModal():panel.show();}});
  }
  const p = productList.find(x => x.apparel_id === selectedId);
  if (!p) { panel.textContent='計算できる商品がありません。'; return; }
  const escBox = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  panel.innerHTML = `<div class="drawer-heading"><span class="purchase-eyebrow">PROFIT CALCULATOR</span><button class="purchase-secondary" id="closeBoxPurchase" aria-label="BOXの商品詳細を閉じる">閉じる</button></div><h2>${escBox(p.product_name)}</h2><p class="purchase-note">1個あたりの仕入商品代金から利益を計算します。<br>データ生成：${escBox(DATA.generated_at)} ／ 日次集計基準日：${escBox(DATA.today)}（日本時間）</p>
    <div class="purchase-grid"><label>仕入商品代金（1${p.product_type === 'BOX' ? 'BOX' : 'パック'}・円）<input type="number" id="boxCost" min="1" max="100000000" step="1" placeholder="仕入価格を入力" value="${boxPurchaseCosts.get(selectedId) || ''}"></label><label>販売手数料（％）<input id="boxFee" type="number" min="0" max="99.9" step="0.1" value="${boxPurchaseFees.fee}" required></label><label>販売送料・梱包等（円）<input id="boxShipping" type="number" min="0" max="1000000" value="${boxPurchaseFees.shipping}" required></label><label>仕入時費用（円）<input id="boxBuyFees" type="number" min="0" max="1000000" value="${boxPurchaseFees.buyFees}" required></label></div>
    <p class="purchase-note">仕入上限は損益分岐点（その商品代金で利益0円）です。「利益条件達成」は利益率10％以上・利益額2,000円以上。費用は試算用の初期値で、販売手数料（初期値8％）は会員ランクに合わせて変更してください。1個あたりの費用を入力してください。</p><div id="boxPurchaseResult" aria-live="polite"></div><button class="purchase-secondary" id="openBoxChart">この商品のチャートを見る</button><a class="purchase-view-link" href="${escBox(p.url)}" target="_blank" rel="noopener noreferrer">SNKRDUNKの商品ページ ↗</a>`;
  document.getElementById('closeBoxPurchase').onclick=closeBoxPurchase;
  document.getElementById('openBoxChart').onclick=()=>{closeBoxPurchase();document.getElementById('boxChartDisclosure').open=true;renderChart();document.getElementById('boxChartDisclosure').scrollIntoView({behavior:'smooth',block:'start'});};
  const now = Date.now(), from = now-7*86400000;
  const txs = DATA.transactions.filter(t=>t.apparel_id === selectedId && t.unit_price>0 && Purchase.timestamp(t.transaction_date) >= from && Purchase.timestamp(t.transaction_date) <= now);
  const prices = txs.map(t=>t.unit_price).sort((a,b)=>a-b);
  const mid=prices.length>>1;
  const sale = prices.length ? Math.floor(prices.length%2 ? prices[mid] : (prices[mid-1]+prices[mid])/2) : null;
  const last = txs.length ? Math.max(...txs.map(t=>Purchase.timestamp(t.transaction_date))) : null;
  function update() {
    const costEl=document.getElementById('boxCost');
    const fields=['boxFee','boxShipping','boxBuyFees'].map(id=>document.getElementById(id));
    if ([costEl,...fields].some(el=>!el.checkValidity())) { document.getElementById('boxPurchaseResult').textContent='入力値を確認してください。金額は0以上、仕入商品代金は1円以上で入力してください。'; return; }
    const settings={fee:Number(fields[0].value),shipping:Number(fields[1].value),buyFees:Number(fields[2].value)};
    boxPurchaseFees = settings; renderBoxFind();
    if (costEl.value) boxPurchaseCosts.set(selectedId,Number(costEl.value)); else boxPurchaseCosts.delete(selectedId);
    const c=Purchase.calculate(sale,Number(costEl.value)||null,settings);
    const sufficient=prices.length>=10 && last!==null && now-last<=3*86400000;
    const status = !sufficient ? 'データ不足' : costEl.value ? c.profit>=2000 && c.roi>=10 ? '利益条件達成' : '利益条件未達' : '仕入価格を入力';
    document.getElementById('boxPurchaseResult').innerHTML=`<span class="purchase-badge">${status}</span><div class="purchase-metrics"><div class="purchase-metric">7日成約中央値<strong>${yen(sale)}</strong></div><div class="purchase-metric">仕入上限＝損益分岐点<strong>${c.limit === 0 ? '費用が売値を上回る' : yen(c.limit)}</strong></div><div class="purchase-metric">入力価格での利益<strong>${c.profit==null?'—':yen(c.profit)}</strong></div></div><p class="purchase-note">取得 ${prices.length}件 / 7日。${!sufficient?'10件未満または3日以内の成約なしのため、上限は参考値です。':''}トレンド判定は含みません。出品最安値は単位の確認ができないため、計算に使用しません。</p><div style="overflow-x:auto"><table class="purchase-scenarios"><thead><tr><th>販売シナリオ</th><th>販売価格</th><th>利益額</th><th>利益率</th></tr></thead><tbody>${[0,5,10].map(drop=>{const value=sale ? Math.floor(sale*(1-drop/100)):null;const result=Purchase.calculate(value,Number(costEl.value)||null,settings);return `<tr><td>${drop?drop+'％下落':'7日中央値'}</td><td>${yen(value)}</td><td>${yen(result.profit)}</td><td>${result.roi==null?'—':result.roi.toFixed(1)+'％'}</td></tr>`;}).join('')}</tbody></table></div>`;
  }
  [panel.querySelector('#boxCost'),...panel.querySelectorAll('#boxFee,#boxShipping,#boxBuyFees')].forEach(el=>el.addEventListener('input',update));
  update();
}

function openBoxPurchase() {
  const y=window.scrollY, panel=document.getElementById('boxPurchase');
  if(!panel.open) {window.innerWidth<768?panel.showModal():panel.show();}
  document.body.classList.add('detail-open');
  document.getElementById('closeBoxPurchase').focus({preventScroll:true});
  window.scrollTo({top:y,behavior:'instant'});
  requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'instant'}));
}
function closeBoxPurchase() {
  document.getElementById('boxPurchase').close(); document.body.classList.remove('detail-open');
  const row=[...document.querySelectorAll('#tblBody tr')].find(el=>el.dataset.id===selectedId);
  row?.querySelector('button')?.focus({preventScroll:true});
}
// 「利益が出る」「高騰」の一覧。BOXは出品最安（収集時点）もあるので、いま届く値段かどうかまで出す
const boxFindOpen = new Set();
const BOX_GOAL = {targetProfit:0, targetRoi:Purchase.defaults.targetRoi};
function renderBoxFind() {
  const lists = new Map(), all = [];
  DATA.transactions.forEach(x => {
    const t = Purchase.timestamp(x.transaction_date || x.collected_date), p = Number(x.unit_price);
    if (!Number.isFinite(t) || !(p > 0)) return;
    const id = String(x.apparel_id); if (!lists.has(id)) lists.set(id, []);
    lists.get(id).push({t, p}); all.push(t);
  });
  const asOf = all.reduce((a, b) => Math.max(a, b), 0), gaps = Find.gapDays(all, asOf);
  const goal = {...boxPurchaseFees, ...BOX_GOAL};
  const items = productList.filter(p => lists.has(String(p.apparel_id))).map(p => {
    const list = lists.get(String(p.apparel_id)), within = d => Find.median(list.filter(x => x.t > asOf - d * Find.DAY).map(x => x.p));
    const start = list.reduce((a, x) => Math.min(a, x.t), Infinity), surge = Find.surge(list, asOf, {start, gaps});
    const med7 = within(7), sale = surge.now === null ? med7 : Math.min(med7, surge.now);
    // パックの出品最安は数量の条件が分からないので使わない
    const ask = p.product_type === 'BOX' ? (askByProduct[p.apparel_id] || {})[DATA.today] : null;
    return {id:p.apparel_id, name:p.product_name.replace(/^ポケモンカードゲーム\s*/, ''), sale, surge, gap3:med7 && surge.now ? (surge.now / med7 - 1) * 100 : null, chance:Find.chance(list, asOf, sale, goal, {rising:Find.isRising(surge), ask})};
  });
  document.getElementById('boxFind').innerHTML = FindUI.render(FindUI.pick(items), {goal:`手数料と送料を引いて${BOX_GOAL.targetRoi}%以上の利益`, open:boxFindOpen});
}
function initBoxLayout() {
  const main=document.getElementById('mainView'), chart=main.querySelector('.panel');
  const disclosure=document.createElement('details'); disclosure.id='boxChartDisclosure'; disclosure.className='box-chart-disclosure';
  disclosure.innerHTML='<summary>価格推移・商品を選択</summary>'; main.append(disclosure); disclosure.append(chart);
  disclosure.addEventListener('toggle',()=>{if(disclosure.open&&DATA)renderChart();});
  main.insertAdjacentHTML('afterbegin','<section class="purchase-intro"><div><h2>利益が出るBOX・高騰中のBOX</h2><p>スニダンのBOX・パック、1個あたりの成約から。</p></div></section><div id="boxFind"></div>'+FindUI.HELP+'');
  document.getElementById('tblBody').closest('table').classList.add('box-market-table');
  const list=document.getElementById('tblBody').closest('.panel');
  list.querySelector('.tbl-outer').insertAdjacentHTML('beforebegin','<div class="mobile-sort-bar"><label for="boxSortSelect">並替:</label><select id="boxSortSelect" aria-label="BOX一覧の並び順"><option value="count">取引件数</option><option value="avg_price">平均単価</option><option value="chg">前回取引日比</option><option value="units">販売個数</option><option value="product_name">商品名</option><option value="product_type">種別</option><option value="min_price">最小単価</option><option value="max_price">最大単価</option><option value="lowest_price">出品最安</option></select><button class="mobile-sort-btn" id="boxSortDirection">↓ 降順</button></div>');
  document.getElementById('boxSortSelect').onchange=e=>{sortKey=e.target.value;renderTable();};
  document.getElementById('boxSortDirection').onclick=()=>{sortDir*=-1;renderTable();};
  document.getElementById('boxFind').addEventListener('click',e=>{
    const more=e.target.closest('[data-find-view]'), row=e.target.closest('[data-find-id]');
    if(more){const k=more.dataset.findView;boxFindOpen.has(k)?boxFindOpen.delete(k):boxFindOpen.add(k);renderBoxFind();}
    if(row){selectedId=row.dataset.findId;renderSelect();renderChart();highlightRow();openBoxPurchase();}
  });
  const search=document.getElementById('tableSearch'); search.classList.add('search-input');search.setAttribute('aria-label','BOX・パックの商品名で検索');
}
