'use strict';
// Only additions to a shared history can be replayed without guessing user intent.
window.CardReview=(()=>{
 const D=window.Toitore;
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const copy=s=>D.decode(D.encode(s)).data;
 function check(ok){
  if(!ok)throw Error('設定、画像、以前の記録などにも違いがあります。自動でまとめられません。両方のバックアップを残してください。');
 }
 function replay(s,e){
  const result=D.record(s,e.profile,e.kind,e.diaper,{id:e.id,at:e.at,stamp:e.stamp,print:e.print,priorPoints:{normal:e.normal,gold:e.gold}});
  if(e.decor)result.event.decor=structuredClone(e.decor);
  return result;
 }
 function compare(a,b){
  const settings=({profiles})=>profiles.map(({cards,...rest})=>rest);
  check(equal(settings(a),settings(b))&&equal(a.stamps,b.stamps));
  let n=0;
  while(n<a.events.length&&equal(a.events[n],b.events[n]))n++;
  const left=a.events.slice(n),right=b.events.slice(n);
  check(left.length+right.length>0&&left.length+right.length<=500);
  const sameIds=new Set(left.map(e=>e.id));check(!right.some(e=>sameIds.has(e.id)));
  const base=copy(a);base.events.length=n;
  const tailIds=new Set([...left,...right].map(e=>e.id));
  const kept=s=>s.coupons.filter(t=>!tailIds.has(t.source));
  const other=new Map(kept(b).map(t=>[t.id,t]));
  base.coupons=kept(base);check(base.coupons.length===other.size);
  for(const t of base.coupons){
   const v=other.get(t.id);
   check(v&&equal({...t,usedAt:null},{...v,usedAt:null}));
   if(v.usedAt&&(!t.usedAt||v.usedAt<t.usedAt))t.usedAt=v.usedAt;
  }
  const sets=[];
  for(const p of base.profiles){
   const history=(list)=>list.filter(e=>e.profile===p.id);
   const l=history(left),r=history(right);
   const start=(list,s)=>list[0]?.before||D.fetchProfile(s,p.id).cards;
   check(equal(start(l,a),start(r,b)));
   p.cards=structuredClone(start(l,a));
   if(l.length||r.length)sets.push({p,l,r});
  }
  const tickets=new Map([...a.coupons,...b.coupons].map(t=>[t.id,t]));
  for(const [data,events] of [[a,left],[b,right]]){
   const s=copy(base);
   for(const e of events){
    check(equal(e.before,D.fetchProfile(s,e.profile).cards));
    const {made}=replay(s,e);
    check(equal(made.map(t=>t.pile),e.issued.map(id=>tickets.get(id).pile)));
   }
   check(equal(s.profiles,data.profiles));
  }
  return {base,sets,tickets};
 }
 function merge(plan,rows){
  const out=copy(plan.base),retained=new Set(),discarded=[];
  for(const row of rows){
   const {event,made}=replay(out,row.e);
   for(const t of made){
    const chosen=row.tickets.find(v=>v.pile===t.pile);
    if(!chosen)continue;
    event.issued[event.issued.indexOf(t.id)]=chosen.id;
    Object.assign(t,chosen,{source:event.id});retained.add(t.id);
    if(event.paper)event.paper.reward={name:t.name,type:t.type};
   }
   for(const old of row.tickets)if(!retained.has(old.id))discarded.push(old);
  }
  if(discarded.some(t=>t.usedAt))throw Error('記録をまとめると使用済みの券がなくなります。選び直してください。');
  return {data:copy(out),discarded};
 }
 const el=(tag,text,cls)=>{
  const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
 };
 const when=t=>new Date(t).toLocaleString('ja-JP');
 function present(root,plan,commit,exit){
  const {sets,tickets}=plan;
  const ticketText=t=>(t.pile==='gold'?'とくべつ':'通常')+'「'+t.name+'」'+(t.usedAt?' 使用済み '+when(t.usedAt):' 未使用');
  const list=e=>e.issued.map(id=>tickets.get(id));
  let rows=[],omitted=[],index=0,i=0,j=0;
  const button=(text,fn,main=false)=>{
   const b=el('button',text,'button '+(main?'primary':'secondary')+' full');b.type='button';b.onclick=fn;return b;
  };
  function show(...children){
   root.replaceChildren(...children,button('やめて同期画面に戻る',exit));
   const dialog=root.closest('dialog');if(dialog)dialog.scrollTop=0;
  }
  function side(label,e){
   const box=el('div','','compare-side');
   const name=D.presets[e.stamp]?.name||plan.base.stamps.find(s=>s.id===e.stamp)?.name;
   box.append(el('b',label),el('p',when(e.at)),el('strong',D.labels[e.kind]+(e.diaper?'・おむつ':'')),el('p',(name||'スタンプ')+' × '+(e.normal+e.gold)));
   for(const t of list(e))box.append(el('p',ticketText(t)));
   return box;
  }
  function step(){
   while(index<sets.length){
    const {p,l,r}=sets[index],a=l[i],b=r[j];
    if(!a||!b){
     for(const e of [...l.slice(i),...r.slice(j)])rows.push({e,tickets:list(e)});
     index++;i=j=0;continue;
    }
    const pair=el('div','','compare-pair');pair.append(side('この端末',a),side('クラウド',b));
    const choose=(e,other)=>{
     function finish(keep){
      rows.push({e,tickets:keep});omitted.push(other);
      i++;j++;step();
     }
     const keep=list(e),choices=keep.map((t,k)=>({k,t,alt:list(other).find(v=>v.pile===t.pile)})).filter(v=>v.alt);
     function pick(){
      if(!choices.length){finish(keep);return}
      const {k,t,alt}=choices.shift(),local=e===a?t:alt,cloud=e===a?alt:t;
      show(el('h3','どちらの券を残しますか？'),pair,el('p','選ばなかった券は残りません。使用状況も確認してください。'),
       button('この端末の券を残す　'+ticketText(local),()=>{keep[k]=local;pick()}),
       button('クラウドの券を残す　'+ticketText(cloud),()=>{keep[k]=cloud;pick()}),button('記録を選び直す',step));
     }
     pick();
    };
    function separate(){
     if(Date.parse(a.at)<=Date.parse(b.at)){rows.push({e:a,tickets:list(a)});i++}
     else{rows.push({e:b,tickets:list(b)});j++}
     step();
    }
    show(el('h3',D.profileName(plan.base,p)+'の記録'),pair,el('p','同じ回なら、残す記録をひとつ選んでください。'),
     button('同じ回・この端末を残す',()=>choose(a,b)),button('同じ回・クラウドを残す',()=>choose(b,a)),
     button('別々の回・両方を残す',separate,true),el('small','複数の記録があるときは古い順に確認します。'));
    return;
   }
   const restart=button('最初から選び直す',()=>{rows=[];omitted=[];index=i=j=0;step()});
   let result;
   try{result=merge(plan,rows)}catch(e){show(el('p',e.message),restart);return}
   const {data,discarded}=result,summary=el('div','','review-summary');
   for(const e of data.events.slice(plan.base.events.length)){
    const p=D.fetchProfile(data,e.profile);
    summary.append(el('p',D.profileName(data,p)+'　'+when(e.at)+'　'+D.labels[e.kind]));
    for(const id of e.issued)summary.append(el('small',ticketText(data.coupons.find(t=>t.id===id))));
   }
   const kept=new Set(data.coupons.map(t=>t.id));
   const dropped=new Set([...omitted,...rows.map(r=>r.e)].flatMap(list).filter(t=>!kept.has(t.id)));
   for(const t of dropped)summary.append(el('p','残らない券　'+ticketText(t),'review-warning'));
   const save=button('この内容で両方に反映',async()=>{
    if(!window.confirm('確認した内容をこの端末とクラウドに保存しますか？'))return;
    for(const b of root.querySelectorAll('button'))b.disabled=true;
    try{await commit(data)}catch(e){show(el('p',e.message,'review-warning'))}
   },true);
   show(el('h3','残す記録 '+rows.length+'件'),el('p','重複として外す記録 '+omitted.length+'件。ゴールと券を計算し直しました。'),summary,save,restart);
  }
  step();
 }
 return {compare,merge,present};
})();
