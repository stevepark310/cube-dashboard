'use strict';
const $=id=>document.getElementById(id), tabs=['현황','위원회','피드','일별 손익','로그','사무실'];
const money=n=>Number.isFinite(n)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n):'—';
const num=n=>Number.isFinite(n)?new Intl.NumberFormat('ko-KR',{maximumFractionDigits:3}).format(n):'—';
const pct=n=>Number.isFinite(n)?num(n)+'%':'—', sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
let data,base,token='',tab=0,selected='',cycle=0,logRows=[],more=false,logBusy=false,dialogId=0;
function E(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function add(n,...children){n.append(...children);return n}
function button(t,fn,cls){const b=E('button',t,cls);b.onclick=fn;return b}
function panel(t){return add(E('section',null,'panel'),E('h2',t))}
function row(a,b){return add(E('div',null,'row'),E('span',a),E('strong',b))}
function fields(entries){const dl=E('dl');for(const [k,v] of entries)dl.append(E('dt',k),E('dd',v??'—'));return dl}
function table(head,rows){const t=E('table');const h=E('tr');head.forEach(x=>h.append(E('th',x)));t.append(add(E('thead'),h));const body=E('tbody');for(const vals of rows){const tr=E('tr');vals.forEach(x=>tr.append(E('td',x??'—')));body.append(tr)}return add(E('div',null,'tablewrap'),add(t,body))}
function stats(items,cls='stats'){const wrap=E('div',null,cls);for(const [k,v] of items)wrap.append(add(E('div',null,cls==='kpis'?'kpi':'stat'),E('small',k),E('strong',v)));return wrap}
function dialog(title,...nodes){dialogId++;$('detailTitle').textContent=title;$('detailBody').replaceChildren(...nodes);if(!$('detail').open)$('detail').showModal();return dialogId}
$('close').onclick=()=>$('detail').close();$('detail').addEventListener('close',()=>{dialogId++});
function textButton(title,sub,end,fn){return add(button(null,fn,'item'),add(E('div',null,'row'),E('strong',title),E('span',end,'tag')),E('small',sub))}
function rate(w,l,f){return w+l+f?100*w/(w+l+f):null}
function period(){
 const ds=data.days, total=k=>sum(ds,d=>d[k]), realized=total('profit'), un=data.account.unrealized_pnl_usd;
 return {realized,net:Number.isFinite(un)?realized+un:null,w:total('wins'),l:total('losses'),flat:total('flat'),unknown:total('unknown')};
}
function overview(){
 const a=data.account,p=period();
 $('overview').replaceChildren(stats([['총자산',money(a.current_total_equity_usd)],['예수금',money(a.cash_deposit_usd)],['12월 1일부터 실현손익',money(p.realized)],['가용 현금',money(a.cash_buffer_usd)]],'kpis'),E('p','계좌 동기화 '+(a.last_synced||'—')+' · USD','stamp'));
 const select=$('sessionDay'),old=selected;
 select.replaceChildren(...[...data.days].reverse().map(d=>{const o=E('option',d.date+(d.open?'':' · 휴장'));o.value=d.date;return o}));
 selected=data.days.some(d=>d.date===old)?old:data.days.at(-1)?.date;select.value=selected||'';timeline();
}
$('sessionDay').onchange=e=>{selected=e.target.value;timeline()};
const minute=s=>s?Number(s.slice(0,2))*60+Number(s.slice(3,5)):null;
function timeline(){
 const v=$('timeline');v.replaceChildren();const d=data.days.find(x=>x.date===selected);if(!d)return;
 const close=minute(d.close),span=close-240,track=E('div',null,'track'),pre=E('div','프리장','segment'),reg=E('div','정규장','segment regular');
 pre.style.width=(330/span*100)+'%';reg.style.flex='1';track.append(pre,reg);
 const occupied=[];const chips=E('div',null,'chips');
 d.fills.forEach(f=>{
   const m=minute(f.time_et),label=f.side==='BUY'?'매수':'매도',short=label+' '+f.ticker+' '+(f.time_et?.slice(0,5)||'시각 미확인');
   if(m!==null&&m>=240&&m<=close){
     const left=Math.min(97,Math.max(3,(m-240)/span*100));let lane=0;while(occupied[lane]!=null&&left-occupied[lane]<9)lane++;occupied[lane]=left;
     const b=button(f.side==='BUY'?'▲':'▼',()=>showFill(f), 'point'+(f.side==='SELL'?' sell':''));b.setAttribute('aria-label',short);b.title=short;b.style.left=left+'%';b.style.top=(26+lane*24)+'px';track.append(b);
   }
   chips.append(button(short,()=>showFill(f)));
 });
 track.style.minHeight=(40+Math.max(1,occupied.length)*24)+'px';
 v.append(track,add(E('div',null,'axis'),E('span','04:00 ET'),E('span','정규장 09:30 – '+d.close+' ET')),chips);
 if(!d.fills.length)v.append(E('p',d.open?'확인된 체결 없음':'휴장','muted'));
}
async function showFill(f){
 const target=E('div');const paint=(q,msg)=>target.replaceChildren(fields([['체결',f.side==='BUY'?'매수':'매도'],['미국 동부 시각',f.time_et||'체결 시각 미확인'],['기록 시각',f.recorded_kst+' KST'],['수량',num(f.qty)+'주'],['매수가 · FIFO 평단',money(f.entry)],['체결가',money(f.price)],['현재가 · 최근 시세',money(q?.price)],['가격 기준 시각',q?.as_of||'미수신']]),E('p',msg,'muted'));
 const id=dialog(f.ticker+' · 체결 상세',target),fallback=data.prices[f.ticker];paint(fallback,'최근 1분봉 조회 중');
 async function quote(){
 try{const q=await api('/quotes/'+encodeURIComponent(f.ticker));if(id===dialogId){paint(q,q.source+' · 거래소 시세가 지연될 수 있습니다.');if(q.book)target.append(E('h3','NH 실시간 호가'),table(['호가','매수 / 잔량','매도 / 잔량'],q.book.levels.map((l,i)=>[i+1,money(l.bid)+' / '+num(l.bid_size),money(l.ask)+' / '+num(l.ask_size)])),E('small','호가 수신 '+q.book.received,'stamp'))}}
 catch{if(id===dialogId)paint(fallback,'1분봉 조회 지연 · 저장된 시세 기준')}
 if(id===dialogId)setTimeout(()=>{if(id===dialogId)quote()},30000);
 }quote();
}
function positions(){
 const s=panel('보유 포지션'),grid=E('div',null,'positions');
 for(const p of data.positions){const px=p.market_price,dist=l=>px>0&&l>0?pct(100*(l/px-1)):null;
 grid.append(add(E('article',null,'tile'),row(p.ticker,num(p.qty)+'주'),fields([['평단가',money(p.avg_price)],['현재가',money(px)],['익절 기준',p.target?money(p.target):p.target_note],['익절까지',dist(p.target)||'—'],['손절 기준',money(p.stop)],['손절까지',dist(p.stop)||'—']]),E('small',p.price_as_of||'시세 시각 미확인','muted')))}
 s.append(grid);if(!grid.childElementCount)s.append(E('p','보유 종목 없음'));
 const m=data.macro,a=m.composite,o=m.outlook,b=panel('CUBE-M8 선행지표');
 b.append(table(['지수','점수 / 100','기대 수익 · '+o.horizon_days+'거래일'],[[num(a.index),num(a.score),pct(o.expected_return_pct)]]),E('p',(a.regime_ko||'')+' · 관측 '+m.as_of+' · 산출 '+m.at+' KST','stamp'),E('p',o.source||'','stamp'));
 for(const g of m.blocks){const det=E('details');det.append(E('summary',g.name+' · Z '+num(g.z)),table(['구성 지표','변환값','관측 기간'],g.members.map(x=>[x.label,x.available?num(x.latest_value):'미수신',x.last_period])));b.append(det)}
 if(m.yields)b.append(table(['미 국채','3개월','2년','10년','30년'],[['수익률',...['3m','2y','10y','30y'].map(k=>pct(m.yields[k]))]]),E('small','채권 스냅샷 '+m.yield_at+' KST','stamp'));const sections=[s,b],g=data.gold;if(g){const card=panel('KRX 금현물 · 원화 전용');card.append(stats([['주문 가능',num(g.cash)+'원'],['보유 평가·매입 상한 기준',num(g.exposure)+'원'],['1회 한도',g.limit==null?'별도 한도 없음':num(g.limit)+'원'],['총 보유 한도',g.total==null?'별도 한도 없음':num(g.total)+'원']]),E('small',g.at+' KST','stamp'));for(const r of g.rows){const detail=E('details');detail.append(E('summary',(r.code==='M04020000'?'금 1kg':'미니금 100g')+' · '+num(r.trade?.cheprice?Number(r.trade.cheprice):r.price)+'원/g · '+r.qty+'g'),E('p',r.funding_request||r.status),fields([['위원회',r.decision||'심의 대기'],['찬성',r.yes??'—'],['매수 1호가',r.book?.p_bid||'수신 대기'],['매도 1호가',r.book?.p_offer||'수신 대기'],['예상체결가',r.auction?.eqprice||'수신 대기']]));card.append(detail)}sections.push(card)}return sections;
}
function committee(){
 const e=data.entries,h=data.holdings,n=e.filter(r=>r.decision==='APPROVED_FOR_ENTRY').length;
 const head=panel('매수 안건 집계');head.append(stats([['후보',e.length],['가결',n],['부결',e.length-n]]));
 function ballot(r,hold){return textButton(r.ticker,hold?(r.decision==='EXIT'?'매도 가결':'보유 유지'):(r.decision==='APPROVED_FOR_ENTRY'?'가결':'기각'),hold?'매도 '+r.yes_exit+' : 보유 '+r.no_exit:'찬성 '+r.yes_count+' : 반대 '+r.no_count,()=>{
 const body=E('div');body.append(E('p',r.summary_ko));for(const x of r.votes)body.append(add(E('article'),row(x.person,[x.initial,x.vote].map(v=>({YES:'찬성',NO:'반대',EXIT:'매도',HOLD:'보유'})[v]||v||'—').join(' → ')),E('p',x.reason),E('small',x.response||'','muted'),E('small',x.report?' · 10분 보고 '+x.report:'','stamp')));dialog(r.ticker+' · 위원별 의결',body)})}
 const held=panel('보유 종목 의결'),entry=panel('매수 후보 의결');held.append(...h.map(r=>ballot(r,true)));entry.append(add(E('div',null,'scroll'),...e.map(r=>ballot(r,false))),E('p',data.committee_at+' KST','stamp'));
 const staff=panel('직원별 담당 업무');staff.append(add(E('div',null,'people'),...data.agents.map(a=>add(button(null,()=>dialog(a.person+' · '+a.title,E('p',a.specialty),E('p',a.duty),E('p',a.description),E('p',a.summary),E('small',a.last_run,'muted')),'tile'),E('strong',a.person+' · '+a.title),E('p',a.specialty,'muted')))));
 head.append(button('최근 12회 표결 기록',()=>pastBallots('US')));return [head,held,entry,staff];
}
function feed(){
 const s=panel('10분 업무 보고'),list=E('div',null,'scroll');list.dataset.scroll='feed';
 function drawPost(p){const line=p.summary||(p.content||'').split('\n')[0];return textButton(p.agent_person,line,p.timestamp,()=>{
 const body=E('div');body.append(E('small','출처 · CUBE 미국장 10분 업무보고 · '+p.timestamp,'stamp'),E('p',p.content),E('h3','다음 업무'),E('p',p.action_required||'기록 없음'));
 for(const m of p.metrics||[])body.append(row(m.label,m.value));
 const sources=p.improvement?.market_sources||[],ratings=p.improvement?.consensus||[];
 function sourceLink(label,url){if(!url?.startsWith('https://'))return;const link=E('a',label,'item research');link.href=url;link.target='_blank';link.rel='noopener noreferrer';body.append(link)}
 if(sources.length){body.append(E('h3','담당 업무 관련 시장 자료'));for(const r of sources)sourceLink(r.source+' · '+new Date(r.published).toLocaleString('ko-KR')+' · '+r.title,r.link)}
 if(ratings.length){body.append(E('h3','Nasdaq 증권사 컨센서스'));for(const r of ratings)sourceLink(r.symbol+' · '+r.rating+' · '+r.count+'명 · 조회 '+new Date(r.observed*1000).toLocaleString('ko-KR'),r.url)}
 const im=p.improvement;if(im){body.append(E('h3','직전 보고 대비'));body.append(E('p',im.changes.length?im.changes.map(x=>x.label+'  '+x.before+' → '+x.after).join('\n'):im.prior_at?'비교 지표 변화 없음':'비교할 이전 보고 없음'));
 if(im.research){const r=im.research;body.append(E('h3','기술 검토 자료'),E('p',r.project+' · '+r.title),E('p',r.excerpt),E('p','검증 과제 · '+r.question));if(r.url.startsWith('https://github.com/')){const a=E('a','공식 릴리스 보기','research');a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';body.append(a)}}}dialog(p.agent_person+' · 업무 보고',body)})}
 for(const p of data.posts)list.append(drawPost(p));s.append(list);
 const t=panel('텔레그램 · 국내외 시장 소식'),tg=data.telegram||{channels:{},posts:[],count:0};
 t.append(E('p','최근 24시간 중복 제외 '+tg.count+'건 · 원문 게시 시각 기준','stamp'));
 const msgs=E('div',null,'scroll');for(const m of tg.posts){const a=E('a',m.title,'item research');a.href=m.link;a.target='_blank';a.rel='noreferrer noopener';msgs.append(add(E('article'),E('small','@'+m.channel+' · '+new Date(m.published).toLocaleString('ko-KR'),'muted'),a))}
 t.append(msgs);const health=E('details');health.append(E('summary','수집 채널 상태'));for(const [k,v] of Object.entries(tg.channels))health.append(row('@'+k,v.status));t.append(health);
 return [s,t];
}
function dayDetail(d){
 const reportButton=button('손익 분석 보고서',()=>showUsReport(d));
 const trades=d.wins+d.losses+d.flat;
 dialog(d.date+' · 미국 거래일',fields([['실현손익',money(d.profit)],['승률',pct(rate(d.wins,d.losses,d.flat))],['결과',trades+'전 '+d.wins+'승 '+d.losses+'패 '+d.flat+'무'],['손익 미확정',d.unknown+'건'],['매수 / 매도',money(d.buy)+' / '+money(d.sell)]]),table(['종목','구분','수량','체결가'],d.fills.map(f=>[f.ticker,f.side==='BUY'?'매수':'매도',f.qty,money(f.price)])),...(d.open?[reportButton]:[]));
}
async function showUsReport(d){
 const back=()=>button('거래일 상세로 돌아가기',()=>dayDetail(d));
 const title=d.date+' · 미국장 손익 분석',id=dialog(title,E('p','보고서를 불러오는 중입니다.'),back());
 try{
  const r=await api('/us/reports/'+d.date);
  if(id!==dialogId)return;
  const body=E('div'),sells=r.trades.filter(t=>t.side==='SELL'),known=sells.filter(t=>Number.isFinite(t.profit));
  body.append(stats([['FIFO 실현손익 · 비용 전',money(r.realized)],['체결',r.trades.length+'건'],['손익 확인 청산',known.length+' / '+sells.length+'건']]));
  if(!r.trades.length)body.append(E('p','확인된 체결이 없는 거래일입니다.'));
  if(known.length)body.append(E('h3','손익 기여도'),table(['종목','매입 평단','매도 체결가','수익률','손익'],[...known].sort((a,b)=>a.profit-b.profit).map(t=>[t.symbol,money(t.entry),money(t.price),pct(t.pct),money(t.profit)])));
  for(const t of r.trades){
   body.append(E('h3',t.symbol+' · '+(t.side==='BUY'?'매수':'매도')+' '+num(t.qty)+'주 · '+money(t.price)),E('p',t.reason),
    E('small',t.match+' · 주문 '+(t.order_time||'시각 미확인')+' · 체결 기록 '+(t.time||'시각 미확인')+' (미 동부)','stamp'));
   for(const lot of t.entry_lots||[])body.append(E('p','FIFO 매수 근거 · '+lot.day+' · '+num(lot.qty)+'주 × '+money(lot.price)+' · '+lot.reason));
   for(const line of t.observations)body.append(E('p',line));
   if(!t.observations.some(x=>x.includes('직전 30분')))body.append(E('p','직전 분봉 자료가 부족해 더 유리한 가격에 거래할 수 있었는지 평가를 보류합니다.','muted'));
   if(!t.news.length)body.append(E('small','대조 가능한 당시 종목·거시 뉴스 기록 없음','stamp'));
   for(const n of t.news){const a=E('a',n.category+' · '+n.at+' ET · '+n.source+' · '+n.title,'item research');if(n.url.startsWith('https://')){a.href=n.url;a.target='_blank';a.rel='noopener noreferrer';body.append(a)}}
  }
  body.append(E('h3','누적 거래에서 검증 중인 진입 조건'),E('p','같은 반대 근거가 있던 당일 왕복 거래를 날짜순 두 구간으로 나눕니다. 6거래일 이상, 구간별 5건 이상이고 양쪽 모두 손실이면 다음 거래일부터 연구 담당 위원의 재표결에 반영합니다.','stamp'));
  for(const v of Object.values(r.learning))body.append(row(v.label,v.n+'건 · '+money(v.net)+' · '+(v.checked?'재표결 반영':'검증 대기')));
  dialog(title,body,back());
 }catch(e){if(id===dialogId)dialog(title,E('p',String(e.message).includes('404')?'이 거래일은 아직 보고서가 없습니다. 미국 정규장 마감 후 생성됩니다.':'보고서를 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.'),back())}
}
function pnl(){
 const p=period(),a=data.account,ds=data.days,head=panel('12월 1일부터의 손익');
 head.append(stats([['실현 손익',money(p.realized)],['기간 수익률',data.opening_equity>0?pct((a.current_total_equity_usd/data.opening_equity-1)*100):'산출 보류'],['청산 승률',pct(rate(p.w,p.l,p.flat))],['평가 손익',money(a.unrealized_pnl_usd)],['순손익 · 수수료 제외',money(p.net)],['거래 결과',(p.w+p.l+p.flat)+'전 '+p.w+'승 '+p.l+'패 '+p.flat+'무']]),E('p','미국 거래일 · FIFO 청산 기준 · 순손익은 기간 실현손익과 현재 평가손익의 합계입니다.','stamp'));
 if(!data.opening_equity)head.append(E('p','12월 1일 개장 전 계좌 평가액이 없어 기간 수익률을 계산할 수 없습니다.','stamp'));
 if(p.unknown)head.append(E('p','매입 원가 미확인 청산 '+p.unknown+'건은 손익 집계에서 제외됩니다.','stamp'));
 const chart=panel('일별 실현손익'),bars=E('div',null,'chart');const max=Math.max(1,...ds.map(d=>Math.abs(d.profit)));
 for(const d of ds){const b=button(null,()=>dayDetail(d),'bar'),plot=E('span',null,'barplot'),i=E('i',null,d.profit<0?'loss':d.profit===0?'zero':'');i.style.height=Math.max(2,Math.abs(d.profit)/max*48)+'px';i.style[d.profit<0?'top':'bottom']='50%';plot.append(i);b.append(plot,E('span',d.date.slice(5)));b.title=d.date+' '+money(d.profit);b.setAttribute('aria-label',b.title);bars.append(b)}chart.append(bars);
 const history=panel('거래 일지'),list=E('div',null,'scroll');for(const d of [...ds].reverse())list.append(textButton(d.date,d.open?'체결 '+d.fills.length+'건 · 청산 '+(d.wins+d.losses+d.flat+d.unknown)+'건 · 매수 '+money(d.buy)+' / 매도 '+money(d.sell):'휴장',money(d.profit),()=>dayDetail(d)));history.append(list);return [head,chart,history];
}
function logs(){
 const s=panel('운영 로그'),list=E('div',null,'scroll');list.dataset.scroll='logs';
 for(const x of logRows)list.append(add(E('article',null,'item'),E('small',x.at+' · '+x.job),E('p',x.message)));
 if(!logRows.length)list.append(E('p',logBusy?'조회 중…':'표시할 로그 없음'));
 s.append(list);if(more)s.append(button('이전 로그 더 보기',()=>fetchLogs(true)));return [s];
}
async function fetchLogs(older=false){
 if(logBusy||!token)return;const session=token;logBusy=true;
 try{const d=await api('/logs'+(older&&logRows.length?'?before='+logRows.at(-1).id:''));if(session!==token)return;
 if(older){logRows.push(...d.events);more=d.more}else{const rows=new Map([...logRows,...d.events].map(r=>[r.id,r]));if(logRows.length&&d.events.length&&d.events.at(-1).id>logRows[0].id){logRows=d.events;more=d.more}else{if(!logRows.length)more=d.more;logRows=[...rows.values()].sort((a,b)=>b.id-a.id)}}}
 catch{if(token)$('message').textContent='로그를 불러오지 못했습니다.'}finally{logBusy=false;if(token&&tab===4)render()}
}
function render(){
 const prior=$('view').querySelector('[data-scroll]'),top=prior?.scrollTop,key=prior?.dataset.scroll;
 $('tabs').replaceChildren(...tabs.map((t,i)=>{const b=button(t,()=>{tab=i;render();if(i===4)fetchLogs()});b.setAttribute('aria-current',String(i===tab));return b}));
 $('view').replaceChildren(...[positions,committee,feed,pnl,logs,()=>[office(data.agents)]][tab]());
 const fresh=$('view').querySelector('[data-scroll]');if(fresh&&fresh.dataset.scroll===key)fresh.scrollTop=top;
}
function lock(){market='US';krTab=0;krSnapshot=null;krLogs=[];krMore=false;++krSeq;domesticView.replaceChildren();selectMarket();++cycle;token='';data=null;tab=0;logRows=[];more=false;selected='';$('detail').close();for(const id of ['view','overview','timeline','tabs','sessionDay','detailBody'])$(id).replaceChildren();$('live').hidden=true;$('logout').hidden=true;$('lock').hidden=false;$('pin').value='';$('message').textContent=''}
async function endpoint(){const r=await fetch('./endpoint.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('휴대폰 연결 주소가 아직 등록되지 않았습니다.');const u=new URL((await r.json()).endpoint);if(u.protocol!=='https:'||u.pathname!=='/'||u.username||u.password)throw Error('연결 설정을 확인해 주세요.');return u.origin}
async function api(path){const session=token;const r=await fetch(base+'/api/v1'+path,{headers:{Authorization:'Bearer '+session},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});if(r.status===401&&session===token){lock();$('message').textContent='세션이 만료되었습니다. 다시 로그인해 주세요.'}if(!r.ok)throw Error('조회 실패 '+r.status);return r.json()}
async function refresh(){if(!token)return;const seq=++cycle;try{if(market==='GOLD'){const fresh=await api('/status');if(seq!==cycle)return;data=fresh;showGold(fresh.gold);return}if(market==='KR'){const [domestic,common]=await Promise.all([api('/domestic'),api('/status')]);if(seq!==cycle)return;data=common;krSnapshot=domestic;showDomestic(domestic);if(krTab===4)krLoadLogs(false);$('message').textContent='최근 조회 '+new Date().toLocaleTimeString('ko-KR');return}const fresh=await api('/status');if(seq!==cycle)return;data=fresh;overview();render();$('message').textContent='최근 조회 '+new Date().toLocaleTimeString('ko-KR');if(tab===4)fetchLogs()}catch{if(seq===cycle)$('message').textContent='PC 응답 지연 · 표시된 자료의 기준 시각을 확인해 주세요.'}}
async function setup(){try{base=await endpoint();$('form').hidden=false;$('message').textContent=''}catch(e){$('message').replaceChildren(E('span',e.message+' '),button('다시 확인',setup))}}
$('form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button');b.disabled=true;try{base=await endpoint();const r=await fetch(base+'/api/v1/login',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({pin:$('pin').value}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(r.status===401?'비밀번호가 일치하지 않습니다.':r.status===429?'15분 뒤 다시 시도해 주세요.':'PC에 연결할 수 없습니다.');token=(await r.json()).token;$('pin').value='';$('lock').hidden=true;$('live').hidden=false;$('logout').hidden=false;await refresh()}catch(err){$('message').textContent=err.message}finally{b.disabled=false}};
$('logout').onclick=lock;setup();setInterval(()=>{if(token&&!document.hidden)refresh()},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});

async function pushPost(path,payload){
 const r=await fetch(base+'/api/v1/push/'+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error(r.status===401?'다시 로그인해 주세요.':'알림 등록 또는 전송에 실패했습니다.');return r.json()
}
$('registerPush').onclick=async()=>{
 const msg=$('pushStatus');try{
 if(!('serviceWorker'in navigator)||!('PushManager'in window)||!('Notification'in window))throw Error('이 브라우저에서 푸시를 사용할 수 없습니다. iPhone은 홈 화면에 추가한 아이콘으로 열어 주세요.');
 if(await Notification.requestPermission()!=='granted')throw Error('휴대폰의 사이트 알림 권한을 허용해 주세요.');
 const registration=await navigator.serviceWorker.register('./push-worker.js');await navigator.serviceWorker.ready;
 const key=(await api('/push/key')).publicKey.replace(/-/g,'+').replace(/_/g,'/');
 let sub=await registration.pushManager.getSubscription();if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(key),c=>c.charCodeAt(0))});
 const device=(await pushPost('subscribe',sub.toJSON())).device;await pushPost('test',{device});msg.textContent='테스트 알림 전송을 요청했습니다. 휴대폰 알림 센터에서 확인해 주세요.';
 }catch(e){msg.textContent=e.message}
};
$('removePush').onclick=async()=>{try{const r=await navigator.serviceWorker.getRegistration('./');const s=await r?.pushManager.getSubscription();if(s)await s.unsubscribe();$('pushStatus').textContent='이 기기의 알림 연결이 해제되었습니다.'}catch{$('pushStatus').textContent='휴대폰 설정에서 알림 권한을 확인해 주세요.'}};
let market='US',krTab=0,krSnapshot=null,krDay='',krLogs=[],krMore=false,krSeq=0;
const marketBar=panel('시장 선택'), domesticView=E('section');
const overseasNodes=Array.from($('live').children);
const marketButtons=['US','KR','GOLD'].map((value,i)=>button(['해외주식','국내주식','금현물'][i],()=>{
 market=value;
 $('detail').close();
 selectMarket();
 refresh();
}));
marketBar.classList.add('market-switch');marketBar.append(...marketButtons);
$('live').prepend(marketBar);
$('live').append(domesticView);
function selectMarket(){
 const domestic=market!=='US';
 for(const node of overseasNodes)node.hidden=domestic;
 domesticView.hidden=!domestic;
 marketButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(market===['US','KR','GOLD'][i])));
 if(domestic)domesticView.replaceChildren(E('p','시장 자료 조회 중…'));
}
selectMarket();
/* Read-only cross-market control room over the existing mobile session. */
const controlRoomButton=button('관제실',openControlRoom);
controlRoomButton.setAttribute('aria-haspopup','dialog');
marketBar.style.flexWrap='wrap';
marketBar.append(controlRoomButton);
function controlTime(value){
 if(typeof value!=='string')return NaN;
 const v=value.trim().replace(/ KST$/,'+09:00').replace(' ','T');
 const m=v.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d:\d\d)?$/);
 return m?Date.parse(m[1]+(m[2]||'+09:00')):NaN;
}
function controlClock(value,limit,now){
 const t=controlTime(value);
 if(!Number.isFinite(t)||t>now+60000)return '시각 미확인';
 const time=new Date(t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});
 return time+' KST · '+(now-t>limit*60000?'최근 '+limit+'분 내 갱신 없음':'최근 갱신');
}
function controlCounts(rows){
 if(!Array.isArray(rows))return null;
 const out={buy:0,sell:0,hold:0,reject:0,other:0};
 for(const r of rows){
  switch(r?.decision){
   case 'APPROVED_FOR_ENTRY':out.buy++;break;
   case 'EXIT':out.sell++;break;
   case 'HOLD':out.hold++;break;
   case 'REJECTED':out.reject++;break;
   default:out.other++;
  }
 }
 return out;
}
function controlCard(name,rows,clocks,now){
 const box=panel(name),c=controlCounts(rows);
 if(c)box.append(stats([['매수 가결',String(c.buy)],['매도 가결',String(c.sell)],['보유 의결',String(c.hold)],['부결',String(c.reject)]]),
  E('p',rows.length?'전체 '+rows.length+'건'+(c.other?' · 기타/미의결 '+c.other+'건':''):'기록된 의결 없음','stamp'));
 else box.append(E('p','시장 자료를 불러오지 못했습니다.','muted'));
 box.append(fields(clocks.map(([name,at,mins])=>[name,controlClock(at,mins,now)])));
 return box;
}
function openControlRoom(){
 if(!token)return;
 const content=E('div'),note=E('p','PC 자료를 조회하는 중…','stamp'),update=button('새로고침',loadRoom);
 const title='CUBE 관제실',id=dialog(title,E('p','의결 집계는 주문이나 체결을 뜻하지 않습니다. 장외에는 마지막 기록이 표시됩니다.','muted'),add(E('div',null,'line'),note,update),content);
 const session=token;let busy=false,timer;
 const active=()=>id===dialogId&&$('detail').open&&session===token;
 const detail=$('detail');
 const cleanup=()=>{clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);detail.removeEventListener('close',cleanup)};
 function onVisible(){if(!document.hidden)loadRoom()}
 detail.addEventListener('close',cleanup,{once:true});
 document.addEventListener('visibilitychange',onVisible);
 timer=setInterval(()=>{if(!active())cleanup();else if(!document.hidden)loadRoom()},30000);
 async function loadRoom(){
  if(busy||!active())return;
  busy=true;update.disabled=true;
  try{
   const [status,domestic]=await Promise.allSettled([api('/status'),api('/domestic')]);
   if(!active())return;
   const now=Date.now(),s=status.value,d=domestic.value,g=s?.gold;
   const us=Array.isArray(s?.entries)&&Array.isArray(s?.holdings)?[...s.entries,...s.holdings]:null;
   const wire=panel('뉴스 수집 · 텔레그램'),tg=s?.telegram;
   if(tg&&Number.isSafeInteger(tg.count)&&tg.count>=0)wire.append(E('p','최근 24시간 수집 '+tg.count+'건'));
   else wire.append(E('p','수집 자료 없음','muted'));
   const channels=Object.entries(tg?.channels||{}).slice(0,30);
   if(channels.length)wire.append(table(['채널','수집 결과','마지막 확인'],channels.map(([name,v])=>[
    name,v?.status==='OK'?'성공':v?.status==='NO_POSTS'?'게시물 없음':'확인 필요',controlClock(v?.at,15,now)
   ])));
   wire.append(E('p','텔레그램 수집 기준입니다. 외신 RSS 원본 피드는 이 화면에 연결되지 않았습니다.','stamp'));
   content.replaceChildren(
    controlCard('해외주식 · 미국',us,[['표결 기록',s?.committee_at,15]],now),
    controlCard('국내주식 · KRX',d?.board,[['시장 자료',d?.at,3],['표결 기록',d?.review_at,12]],now),
    controlCard('금현물 · KRX',g?.rows,[['시장 자료',g?.at,15]],now),
    wire
   );
   note.textContent=(status.status==='fulfilled'&&domestic.status==='fulfilled'?'마지막 조회 ':'일부 조회 실패 · ')+new Date(now).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'})+' KST';
  }finally{busy=false;update.disabled=false}
 }
 loadRoom();
}
function showDomestic(d){
 const won=n=>Number.isFinite(n)?num(n)+'원':'—';
 const summary=panel('국내주식 · KRX'), holdings=panel('보유 포지션'), decisions=panel('10인 위원회'),fills=panel('오늘 주문 및 체결'),profits=panel('일별 실현손익');
 summary.append(stats([['예수금',won(d.deposit)],['가용 원화',won(d.cash)],['보유 종목',String(new Set(d.positions.map(p=>p.iem_cd)).size)],['운영',d.live?'실주문 설정':'점검 모드']],'kpis'),
 E('p',d.session+' · 기준 '+new Date(d.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST','stamp'));
 holdings.append(d.positions.length?table(['종목','수량','평단가','현재가','평가손익'],d.positions.map(p=>[p.iem_nm,num(p.itg_bnc_qty),won(p.phs_pr),won(p.now_pr),won(p.eal_pls_amt)])):E('p','국내 보유 종목 없음'));
 for(const r of d.board){
  const title=r.name+' · '+r.code;
  const label={APPROVED_FOR_ENTRY:'매수 가결',REJECTED:'매수 부결',EXIT:'매도 가결',HOLD:'보유 유지'}[r.decision]||r.decision;
  decisions.append(textButton(title,label+' · '+(r.eligible?'지정가 감시 중':'주문 조건 대기'),voteCount(r),()=>showBallot(title,r)));
 }
 fills.append(d.orders.length?table(['종목','구분','주문','체결','미체결','지정가'],d.orders.map(o=>[o.iem_nm,o.sby_dit_cd_nm,num(o.orr_qty),num(o.tot_cns_qty),num(o.ny_cns_qty),won(o.orr_pr)])):E('p','오늘 국내 주문 없음'));
 profits.append(d.pnl.length?table(['거래일','매수','매도','실현손익'],[...d.pnl].sort((a,b)=>b.sby_dt.localeCompare(a.sby_dt)).map(p=>[p.sby_dt,won(p.byn_amt),won(p.sll_amt),won(p.pls_amt)])):E('p','12월 1일 이후 국내 매매 내역 없음'));
 const scan=panel('시가총액 순위 · 신규 매수 심사'),items=Object.entries(d.screening||{});
 const labels={foreign:'외국인 순매수',confirmation:'지분율·거래원 확인',sector:'동일 업종 흐름',global_market:'미국·글로벌 종가',technical:'기술적 진입 조건'};
 scan.append(stats([['코스피',items.filter(([,r])=>r.market==='KOSPI').length+'종목'],['코스닥',items.filter(([,r])=>r.market==='KOSDAQ').length+'종목'],['백테스트 통과',items.filter(([,r])=>r.history?.pass).length+'종목'],['신규 매수 심사 대상',items.filter(([,r])=>r.pass_entry).length+'종목']]));
 scan.append(E('small',d.research_at?'분석 '+new Date(d.research_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST':'국내 순위 자료 대기','stamp'));
 const ranking=E('details'),list=E('div',null,'scroll');
 ranking.append(E('summary','종목별 검증 결과 보기'));
 for(const [code,r] of items.sort((a,b)=>b[1].market.localeCompare(a[1].market)||a[1].rank-b[1].rank)){
  const h=r.history;
  list.append(textButton(r.name,r.market+' '+r.rank+'위',r.pass_entry?'심사 대상':'대기',()=>dialog(r.name+' · '+code,
   fields([['기준 거래일',r.asof],['백테스트',h?.reason||r.reason||'자료 부족'],['검증 거래 수',h?.trades],
    ['두 검증구간 순수익률',h?.fold_net_pct?.map(pct).join(' / ')],['왕복 비용 가정',pct(h?.roundtrip_cost_pct)],
    ...Object.entries(r.checks||{}).map(([key,value])=>[labels[key]||key,value?'통과':'미충족'])]))));
 }
 ranking.append(list);scan.append(ranking);
 if(!d.board.length)decisions.append(E('p','현재 심사할 매수 후보와 보유 종목이 없습니다.'));
 

 const heldTable=holdings.querySelector('.tablewrap');if(heldTable)heldTable.replaceWith(table(['종목','수량','평단가','현재가','익절 기준','익절까지','손절 기준','손절까지','평가손익'],d.positions.map(p=>{const r=d.board.find(x=>x.code===p.iem_cd),gap=v=>v>0&&p.now_pr>0?pct((v/p.now_pr-1)*100):'—';return [p.iem_nm,num(p.itg_bnc_qty),won(p.phs_pr),won(p.now_pr),won(r?.target),gap(r?.target),won(r?.stop),gap(r?.stop),won(p.eal_pls_amt)]})));
 const nav=E('nav');nav.setAttribute('aria-label','국내주식 메뉴');nav.append(...tabs.map((t,i)=>{const b=button(t,()=>{krTab=i;showDomestic(d);if(i===4)krLoadLogs(false)});b.setAttribute('aria-current',String(i===krTab));return b}));
 const body=E('div',null,'workspace-grid'),trades=panel('국내 거래 타임라인');
 const track=E('div',null,'track'),axis=add(E('div',null,'axis'),E('span','09:00 KST'),E('span','15:30 KST'));
 track.append(E('span','KRX 정규장','segment regular'));trades.append(track,axis);
 const days=[...new Set([d.date,...(d.fills||[]).map(f=>f.day)])].sort().reverse();
 const sel=E('select');sel.setAttribute('aria-label','국내 거래일');for(const day of days){const o=E('option',day);o.value=day;sel.append(o)}sel.value=days.includes(krDay)?krDay:d.date;sel.onchange=()=>{krDay=sel.value;showDomestic(d)};trades.insertBefore(sel,track);
 const today=(d.fills||[]).filter(x=>x.day===sel.value);
 for(const [i,f] of today.entries()){
  const date=new Date(f.observed),m=Number(f.observed.slice(11,13))*60+Number(f.observed.slice(14,16));
  const sell=f.sby_dit_cd_nm?.includes('매도'),tx=f.iem_nm+' · '+f.sby_dit_cd_nm;
  const btn=button(sell?'▼':'▲',()=>dialog(tx,fields([['PC 체결 확인 시각',date.toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})],['주문 누적 체결량',num(f.tot_cns_qty)],['평균 체결가',won(f.cns_avg_uit_pr)]])),'point'+(sell?' sell':''));
  btn.title=tx;btn.setAttribute('aria-label',tx);if(m>=540&&m<=930){btn.style.left=Math.max(3,Math.min(97,(m-540)/390*100))+'%';btn.style.top=(24+(i%3)*22)+'px';track.style.minHeight='94px';track.append(btn)}else {btn.className='';btn.textContent=tx+' · 장외 확인';trades.append(btn)}
 }
 trades.append(E('small',today.length?'표식은 PC가 누적 체결량 증가를 확인한 시각입니다.':'오늘 확인된 체결 없음','stamp'));
 const reports=panel('국내 업무 피드'),stream=E('div',null,'scroll');
 for(const r of d.staff||[])stream.append(textButton(r.person+' · '+r.role,r.summary,r.at.slice(11,16),()=>dialog(r.person+' · 국내 업무 보고',E('p',r.summary),fields([['보고 시각',r.at],['출처',r.source],['자료 기준',r.source_at],['현재 업무 요청',r.assignment||'없음'],['요청 검토 결과',r.finding||'—']]))));
 if(!d.staff?.length)for(const r of d.feed||[])stream.append(row(r.at.slice(11,16),r.text));
 if(!stream.childElementCount)stream.append(E('p','국내 업무 기록 대기'));reports.append(stream);
 const chart=panel('일별 실현손익 · 원화'),bars=E('div',null,'chart');
 const rec=d.realized||[],wins=rec.filter(x=>x.profit>0).length,losses=rec.filter(x=>x.profit<0).length;
 chart.append(stats([['승률 · 매도내역 기준',rec.length?pct(100*wins/rec.length):'—'],['매도 결과',wins+'승 '+losses+'패 '+(rec.length-wins-losses)+'무'],['기간 수익률','기준 원금 미확인']]));
 const scale=Math.max(1,...d.pnl.map(p=>Math.abs(p.pls_amt)));
 for(const p of [...d.pnl].sort((a,b)=>a.sby_dt.localeCompare(b.sby_dt))){
  const b=button(null,()=>dialog(p.sby_dt+' · 국내 손익',fields([['실현손익',won(p.pls_amt)],['매수',won(p.byn_amt)],['매도',won(p.sll_amt)]])),'bar');
  const plot=E('span',null,'barplot'),bar=E('i',null,p.pls_amt<0?'loss':'');bar.style.height=Math.max(2,48*Math.abs(p.pls_amt)/scale)+'px';bar.style[p.pls_amt<0?'top':'bottom']='50%';plot.append(bar);b.append(plot,E('small',p.sby_dt.slice(4)));bars.append(b);
 }
 chart.append(stats([['누적 실현손익',won(sum(d.pnl,r=>r.pls_amt))],['평가손익',won(sum(d.positions,r=>r.eal_pls_amt))]]),bars);
 if(!d.pnl.length)chart.append(E('p','실현손익 자료가 들어오면 거래일별 막대가 표시됩니다.','muted'));
 const lg=panel('국내 운영 로그'),ll=E('div',null,'scroll');for(const l of krLogs)ll.append(add(E('article',null,'item'),E('small',l.at+' · '+l.job),E('p',l.message)));lg.append(ll);
 if(!krLogs.length)lg.append(E('p','표시할 국내 로그 없음'));if(krMore)lg.append(button('이전 로그 더 보기',()=>krLoadLogs(true)));
 const staff=data?.agents?committee()[3]:null;
 decisions.append(button('최근 12회 표결 기록',()=>pastBallots('KR')));
 const entries=d.board.filter(r=>r.side==='BUY'),passed=entries.filter(r=>r.decision==='APPROVED_FOR_ENTRY').length;
 decisions.insertBefore(stats([['후보',entries.length],['가결',passed],['부결',entries.length-passed],['보유 심의',d.board.length-entries.length]]),decisions.children[1]||null);
 const macro=krTab===0&&data?positions()[1]:null;if(macro)macro.querySelector('h2').textContent='글로벌 공통 · CUBE-M8 선행지표';
 const layouts=[[holdings,scan,fills,macro],[decisions,staff],[reports,krTab===2&&data?feed()[1]:null],[chart,profits],[lg],[krTab===5?office(data?.agents||[],d):null]];
 body.append(...layouts[krTab].filter(Boolean));domesticView.replaceChildren(summary,trades,nav,body);
}
async function krLoadLogs(older){
 const seq=++krSeq;
 try{const result=await api('/domestic/logs'+(older&&krLogs.length?'?before='+krLogs.at(-1).id:''));
 if(seq!==krSeq||market!=='KR'||!token)return;
 if(older)krLogs.push(...result.events);else krLogs=result.events;
 krMore=result.more;if(krTab===4&&krSnapshot)showDomestic(krSnapshot);
 }catch{if(token&&market==='KR')$('message').textContent='국내 로그 조회 지연'}
}
function office(agents,domestic=null){
 const panelNode=panel('운용 사무실');panelNode.classList.add('office-panel');
 const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Seoul',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
 const night=hour<7||hour>=18;
 const shell=E('div',null,'office-scroll'),stage=E('div',null,'office-stage');
 const canvas=E('canvas');canvas.width=1080;canvas.height=585;canvas.setAttribute('aria-hidden','true');
 stage.append(canvas);shell.append(stage);panelNode.append(shell,E('small',(night?'야간':'주간')+' · 서울 시간 기준 · 직원을 선택하면 담당 업무와 실제 최근 기록을 볼 수 있습니다.','stamp'));
 const seats=agents.slice(0,10).map((a,i)=>({a,x:1.8+(i%5)*2.48,y:i<5?2:6.1}));
 const project=(x,y,z=0)=>[405+42*(x-y),137+17*(x+y)-37*z];
 function paint(c,frame){
  const g=c.getContext('2d');
  function poly(pts,color,line){
   g.beginPath();pts.forEach(([x,y,z],i)=>{const [u,v]=project(x,y,z);if(i)g.lineTo(u,v);else g.moveTo(u,v)});g.closePath();g.fillStyle=color;g.fill();if(line){g.strokeStyle=line;g.lineWidth=.7;g.stroke()}
  }
  function box(x,y,z,w,d,h,top,left,right){
   poly([[x,y+d,z],[x+w,y+d,z],[x+w,y+d,z+h],[x,y+d,z+h]],left);
   poly([[x+w,y,z],[x+w,y+d,z],[x+w,y+d,z+h],[x+w,y,z+h]],right);
   poly([[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]],top);
  }
  function dot(x,y,z,rx,ry,color){const [u,v]=project(x,y,z);g.beginPath();g.ellipse(u,v,rx,ry,0,0,Math.PI*2);g.fillStyle=color;g.fill()}
  function stem(x,y,z,X,Y,Z,w,color){const a=project(x,y,z),b=project(X,Y,Z);g.beginPath();g.moveTo(...a);g.lineTo(...b);g.lineWidth=w;g.lineCap='round';g.strokeStyle=color;g.stroke()}
  function plant(x,y){
   box(x-.22,y-.22,0,.44,.44,.46,'#edd3a2','#ba8060','#986549');
   for(let i=0;i<8;i++){const a=i*2.4,dx=Math.cos(a)*.3,dy=Math.sin(a)*.28;stem(x,y,.39,x+dx,y+dy,.8+(i%3)*.19,3,'#496e58');dot(x+dx,y+dy,.87+(i%3)*.19,8,4,['#6da472','#a1be6d','#48866f'][i%3])}
  }
  const sky=g.createLinearGradient(0,0,0,585);sky.addColorStop(0,night?'#182b45':'#dcebe7');sky.addColorStop(1,night?'#35445a':'#f4eadd');g.fillStyle=sky;g.fillRect(0,0,1080,585);
  dot(7,4,-.32,448,118,night?'#203144':'#cbd5cb');
  box(0,0,-.25,14,8,.25,'#ccbc98','#967c67','#796755');
  for(let y=0;y<8;y+=.5)for(let x=-1.4+(Math.round(y*2)%2)*1.4;x<14;x+=2.8){const a=Math.max(0,x),b=Math.min(14,x+2.8);if(b>a)poly([[a,y,0],[b,y,0],[b,y+.5,0],[a,y+.5,0]],['#e4c7a2','#dfbd95','#eacfb0'][Math.abs(Math.round(x*5+y*2))%3],'#c8a888')}
  box(0,0,0,14,.12,2.85,night?'#607483':'#e5e9df',night?'#486277':'#b7c8c0','#81998f');
  box(0,0,0,.12,8,2.85,'#b4c5bd','#aabcb4',night?'#526979':'#cbd9cf');
  const glass=night?'#244359':'#91c7d3';
  for(let i=0;i<6;i++){
   const x=.6+i*2.18;box(x,.14,1.12,1.85,.09,1.42,'#ddd8c4','#607a80','#536572');
   box(x+.07,.245,1.2,1.7,.015,1.24,glass,glass,glass);
   for(let k=0;k<5;k++){const h=.19+((i*7+k*5)%9)*.066;
    box(x+.1+k*.29,.268,1.2,.23,.01,h,'#637f88',night?'#324f65':'#75a8b6','#718f96');
    if(night)box(x+.16+k*.29,.28,1.28,.04,.01,.05,'#edc672','#edc672','#edc672')}
   box(x+.86,.29,1.16,.045,.04,1.3,'#758c92','#69818a','#607981');
  }
  for(let i=0;i<3;i++){box(.18,1+i*2.15,.7,.24,1.6,.09,'#b59475','#95775e','#ad9070');for(let j=0;j<6;j++)box(.19,1.05+i*2.15+j*.2,.8,.18,.13,.33+(j%3)*.05,'#d9cab6','#b3a38f',['#67868a','#ad7462','#d9ba70'][j%3])}
  plant(13.15,.75);plant(.75,7.1);plant(.8,4.1);
  const sorted=[...seats].sort((a,b)=>(a.x+a.y)-(b.x+b.y));
  for(const seat of sorted){
   const {a,x,y}=seat,i=agents.indexOf(a),fresh=Date.now()-Date.parse(String(a.last_run||'').replace(' ','T')+'+09:00');
   const active=fresh>=0&&fresh<20*60*1000;
   const shade=['#527e86','#bb7557','#717ca1','#658d76','#ad8957'][i%5];
   dot(x,y,.01,48,12,'#c8aa89');
   for(const dx of [-.62,.63])for(const dy of [-.26,.26])box(x+dx,y+dy,0,.09,.09,.77,'#707875','#5c6769','#48535b');
   box(x-.82,y-.46,.76,1.66,.84,.11,'#f2d8ae','#c9aa82','#af9072');
   box(x-.08,y-.23,.87,.14,.14,.13,'#68757c','#465b64','#384955');
   box(x-.45,y-.32,.99,.95,.09,.54,'#536773','#243b49','#20333f');
   box(x-.4,y-.217,1.04,.84,.008,.44,'#497586','#325567','#365d68');
   for(let j=0;j<5;j++)box(x-.34+j*.15,y-.2,1.1,.065,.008,.07+((i+j*3)%5)*.043,'#8fc3b0','#81b6a1','#70b49a');
   box(x-.36,y+.12,.877,.65,.17,.025,'#76878a','#587177','#587177');
   dot(x+.6,y+.08,.94,4,5,'#a9c5c8');dot(x+.6,y+.08,1.05,4,2,'#594a42');
   const cy=y+.67;box(x-.26,cy-.2,.41,.55,.48,.1,'#576b77','#364c5c','#415666');
   stem(x,cy,.4,x,cy,.1,4,'#56616b');stem(x-.26,cy,.1,x+.26,cy,.1,4,'#56616b');
   const phase=active?((frame+i)%4):0,bob=active&&phase===2?.035:0;
   box(x-.18,cy-.12,.5,.42,.28,.54,shade,shade,shade);
   const skin=['#e5b68f','#c68e72','#edc5a2'][i%3],hair=['#4a3b35','#353b43','#64473c'][i%3];
   dot(x+.02,cy-.02,1.29+bob,10,12,skin);dot(x+.04,cy,1.40+bob,10.6,7.7,hair);
   if(i%3===0)dot(x-.1,cy+.13,1.25+bob,5,5,hair);
   stem(x+.18,cy-.04,.95,x+.25,y+.18,.94+(phase===1?.08:0),5,shade);
   dot(x+.25,y+.18,.94+(phase===1?.08:0),3,2.6,skin);
   stem(x-.13,cy,.93,x-.18,y+.21,.93+(phase===3?.07:0),4,shade);
   box(x-.23,cy+.19,.56,.53,.09,.36,'#627782','#3f5665','#304650');
  }
  if(night){g.fillStyle='rgba(26,43,71,.18)';g.fillRect(0,0,1080,585)}
 }
 const frames=[0,1,2,3].map(i=>{const img=document.createElement('canvas');img.width=1080;img.height=585;paint(img,i);return img});
 const ctx=canvas.getContext('2d');let current=0;ctx.drawImage(frames[0],0,0);
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   const timer=setInterval(()=>{if(!stage.isConnected||!token){clearInterval(timer);return}if(!document.hidden)ctx.drawImage(frames[++current%4],0,0)},800);
 }
 for(const {a,x,y} of seats){
   const [u,v]=project(x,y+.66,1.82);
   const badge=button(a.person,()=>{
    staffChat(a);
   },'seat-label');
   badge.style.left=u/1080*100+'%';badge.style.top=v/585*100+'%';stage.append(badge);
 }
 return panelNode;
}


function voteCount(r){
 const vs=r.votes||[],n=vs.filter(v=>['YES','EXIT'].includes(v.vote)).length;
 return vs.length?(r.side==='SELL'?'청산 ':'찬성 ')+n+' · '+(r.side==='SELL'?'보유 ':'반대 ')+(vs.length-n):'심의 대기';
}
function showBallot(title,r){
 const list=E('div');
 for(const v of r.votes||[]){
  const first=r.round1?.find(x=>x.agent_id===v.agent_id);
  list.append(add(E('article',null,'item'),row(v.person,[first?.vote||v.vote_initial||'—',v.vote].join(' → ')),E('p',first?.reason||v.reason),E('small',v.response_to_dissent||'','muted')));
 }
 dialog(title,E('p',r.reason||r.status||''),E('p',r.dissent?.reason||''),list);
}
function showGold(g){
 const summary=panel('금현물 운용'),signals=panel('교차시장 판단'),book=panel('종목별 심의');
 if(!g){summary.append(E('p','금현물 계좌 조회 대기'));domesticView.replaceChildren(summary);return}
 summary.append(stats([['가용 원화',num(g.cash)+'원'],['보유 한도 계산용 노출액',num(g.exposure)+'원'],['자료 기준',g.at]],'kpis'));
 signals.append(table(['시장 지표','변동·비율','자료 기준','출처'],(g.factors||[]).map(f=>[f.name,f.value==null?'미확인':pct(f.value),f.date||'—',f.source])),E('p',g.macro_ok?'교차시장 신규 진입 조건 통과':'교차시장 신규 진입 조건 대기','stamp'));
 for(const r of g.rows||[])book.append(textButton(r.code==='M04020000'?'금 99.99K':'미니금',num(r.price)+'원 · '+num(r.qty)+'g · '+r.status,voteCount(r),()=>showBallot(r.code,r)));
 const staff=panel('금현물 업무 보고'),list=E('div',null,'scroll');
 for(const r of g.staff||[])list.append(textButton(r.person,r.summary,r.at.slice(11,16),()=>dialog(r.role,E('p',r.summary),fields([['출처',r.source],['자료 기준',r.source_at],['업무 요청',r.assignment||'없음'],['검토 결과',r.finding||'—']]))));
 staff.append(list,button('금현물 직원 사무실',()=>domesticView.replaceChildren(button('금현물 현황으로',()=>showGold(g)),office(data.agents))));
 domesticView.replaceChildren(summary,signals,book,staff);
}
function staffChat(a){
 const m=market,chat=E('div',null,'staff-chat'),input=E('textarea'),out=E('div',null,'chat-history');
 input.maxLength=500;input.placeholder='담당 업무나 최근 보고에 대해 질문하세요';input.setAttribute('aria-label','직원에게 보낼 내용');
 const ask=button('질문 보내기',()=>send('chat')),assign=button('업무 요청 등록',()=>send('assign'));
 async function send(mode){
  const text=input.value.trim();if(!text)return;
  ask.disabled=assign.disabled=true;
  const reply=E('p','확인 중…');out.append(E('strong',text),reply);
  try{
   const r=await fetch(base+'/api/v1/staff',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({market:m,agent:a.agent_id,mode,text}),signal:AbortSignal.timeout(90000),redirect:'error'});
   if(!r.ok)throw Error();const x=await r.json();reply.textContent=x.answer;if(x.sources?.length){const refs=E('details');refs.append(E('summary','참고한 업무 자료'),...x.sources.map(source=>E('p',source)));out.append(refs)}input.value='';
  }catch{reply.textContent='직원 응답을 가져오지 못했습니다.'}finally{ask.disabled=assign.disabled=false}
 }
 chat.append(out,input,add(E('div',null,'chat-actions'),ask,assign));
 dialog(a.person+' · '+a.title,E('p',a.duty||a.specialty),chat);
}

async function pastBallots(which){
 const box=E('div'),id=dialog('최근 12회 표결 기록',box);box.textContent='기록 조회 중…';
 try{
  const history=await api('/ballots/'+which);if(id!==dialogId)return;box.replaceChildren();
  for(const cycle of history){
   const details=E('details');details.append(E('summary',cycle.at+' · '+cycle.rows.length+'건'));
   for(const r of cycle.rows)details.append(textButton(r.name,r.decision,voteCount(r),()=>showBallot(r.name,r)));
   box.append(details);
  }
  if(!history.length)box.textContent='기록 보관 시작 후 첫 회차를 기다리고 있습니다.';
 }catch{box.textContent='표결 기록 조회가 지연되고 있습니다.'}
}
