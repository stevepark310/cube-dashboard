'use strict';
const $=id=>document.getElementById(id), tabs=['현황','위원회','피드','일별 손익','로그'];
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
 const body=E('div');body.append(E('p',r.summary_ko));for(const x of r.votes)body.append(add(E('article'),row(x.person,({YES:'찬성',NO:'반대',EXIT:'매도',HOLD:'보유'})[x.vote]||x.vote),E('p',x.reason),E('small',x.response||'','muted')));dialog(r.ticker+' · 위원별 의결',body)})}
 const held=panel('보유 종목 의결'),entry=panel('매수 후보 의결');held.append(...h.map(r=>ballot(r,true)));entry.append(add(E('div',null,'scroll'),...e.map(r=>ballot(r,false))),E('p',data.committee_at+' KST','stamp'));
 const staff=panel('직원별 담당 업무');staff.append(add(E('div',null,'people'),...data.agents.map(a=>add(button(null,()=>dialog(a.person+' · '+a.title,E('p',a.specialty),E('p',a.duty),E('p',a.description),E('p',a.summary),E('small',a.last_run,'muted')),'tile'),E('strong',a.person+' · '+a.title),E('p',a.specialty,'muted')))));
 return [head,held,entry,staff];
}
function feed(){
 const s=panel('10분 업무 보고'),list=E('div',null,'scroll');list.dataset.scroll='feed';
 function drawPost(p){const line=p.summary||(p.content||'').split('\n')[0];return textButton(p.agent_person,line,p.timestamp,()=>{
 const body=E('div');body.append(E('p',p.content),E('h3','다음 업무'),E('p',p.action_required||'기록 없음'));
 for(const m of p.metrics||[])body.append(row(m.label,m.value));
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
 const trades=d.wins+d.losses+d.flat;
 dialog(d.date+' · 미국 거래일',fields([['실현손익',money(d.profit)],['승률',pct(rate(d.wins,d.losses,d.flat))],['결과',trades+'전 '+d.wins+'승 '+d.losses+'패 '+d.flat+'무'],['손익 미확정',d.unknown+'건'],['매수 / 매도',money(d.buy)+' / '+money(d.sell)]]),table(['종목','구분','수량','체결가'],d.fills.map(f=>[f.ticker,f.side==='BUY'?'매수':'매도',f.qty,money(f.price)])));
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
 $('view').replaceChildren(...[positions,committee,feed,pnl,logs][tab]());
 const fresh=$('view').querySelector('[data-scroll]');if(fresh&&fresh.dataset.scroll===key)fresh.scrollTop=top;
}
function lock(){market='US';domesticView.replaceChildren();selectMarket();++cycle;token='';data=null;tab=0;logRows=[];more=false;selected='';$('detail').close();for(const id of ['view','overview','timeline','tabs','sessionDay','detailBody'])$(id).replaceChildren();$('live').hidden=true;$('logout').hidden=true;$('lock').hidden=false;$('pin').value='';$('message').textContent=''}
async function endpoint(){const r=await fetch('./endpoint.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('휴대폰 연결 주소가 아직 등록되지 않았습니다.');const u=new URL((await r.json()).endpoint);if(u.protocol!=='https:'||u.pathname!=='/'||u.username||u.password)throw Error('연결 설정을 확인해 주세요.');return u.origin}
async function api(path){const session=token;const r=await fetch(base+'/api/v1'+path,{headers:{Authorization:'Bearer '+session},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});if(r.status===401&&session===token){lock();$('message').textContent='세션이 만료되었습니다. 다시 로그인해 주세요.'}if(!r.ok)throw Error('조회 실패');return r.json()}
async function refresh(){if(!token)return;const seq=++cycle;try{if(market==='KR'){const domestic=await api('/domestic');if(seq!==cycle)return;showDomestic(domestic);$('message').textContent='최근 조회 '+new Date().toLocaleTimeString('ko-KR');return}const fresh=await api('/status');if(seq!==cycle)return;data=fresh;overview();render();$('message').textContent='최근 조회 '+new Date().toLocaleTimeString('ko-KR');if(tab===4)fetchLogs()}catch{if(seq===cycle)$('message').textContent='PC 응답 지연 · 표시된 자료의 기준 시각을 확인해 주세요.'}}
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
let market='US';
const marketBar=panel('시장 선택'), domesticView=E('section');
const overseasNodes=Array.from($('live').children);
const marketButtons=['US','KR'].map((value,i)=>button(['해외주식','국내주식'][i],()=>{
 market=value;
 $('detail').close();
 selectMarket();
 refresh();
}));
marketBar.append(...marketButtons);
$('live').prepend(marketBar);
$('live').append(domesticView);
function selectMarket(){
 const domestic=market==='KR';
 for(const node of overseasNodes)node.hidden=domestic;
 domesticView.hidden=!domestic;
 marketButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(domestic===Boolean(i))));
 if(domestic)domesticView.replaceChildren(E('p','국내 계좌 조회 중…'));
}
selectMarket();
function showDomestic(d){
 const won=n=>Number.isFinite(n)?num(n)+'원':'—';
 const summary=panel('국내주식 · KRX'), holdings=panel('보유 포지션'), decisions=panel('10인 위원회'),fills=panel('오늘 주문 및 체결'),profits=panel('일별 실현손익');
 summary.append(stats([['예수금',won(d.deposit)],['가용 원화',won(d.cash)],['보유 종목',String(new Set(d.positions.map(p=>p.iem_cd)).size)],['운영',d.live?'실주문 설정':'점검 모드']],'kpis'),
 E('p',d.session+' · 기준 '+new Date(d.at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' KST','stamp'));
 holdings.append(d.positions.length?table(['종목','수량','평단가','현재가','평가손익'],d.positions.map(p=>[p.iem_nm,num(p.itg_bnc_qty),won(p.phs_pr),won(p.now_pr),won(p.eal_pls_amt)])):E('p','국내 보유 종목 없음'));
 for(const r of d.board){
  const title=r.name+' · '+r.code;
  const label={APPROVED_FOR_ENTRY:'매수 가결',REJECTED:'매수 부결',EXIT:'매도 가결',HOLD:'보유 유지'}[r.decision]||r.decision;
  decisions.append(textButton(title,label+' · '+(r.eligible?'지정가 감시 중':d.session==='장외'?'장외 참고':'주문 조건 대기'),won(r.price),()=>dialog(title,E('p',r.reason||label),...(r.votes||[]).map(v=>add(E('article',null,'item'),E('strong',v.person+' · '+v.vote),E('p',v.reason))))));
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
 domesticView.replaceChildren(summary,holdings,scan,decisions,fills,profits);
}
