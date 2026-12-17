(() => {
  'use strict';
  const D=window.Toitore;
  const content=document.querySelector('#content'), dialog=document.querySelector('#dialog'), dialogContent=document.querySelector('#dialog-content');
  const toastEl=document.querySelector('#toast'), parentMenu=document.querySelector('#parent-menu');
  let stampCheck=true;
  let db, state=D.stateData(), view='card', mode=null, working=false, gate=null, focusBefore=null, toastTimer, ready=false;
  const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const act=(a,label,cls='button',id='')=>'<button type="button" class="'+cls+'" data-act="'+a+'"'+(id?' data-id="'+esc(id)+'"':'')+'>'+label+'</button>';
  const profile=()=>state.profiles.find(p=>p.id===state.active);
  const date=new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const shortDate=v=>date.format(new Date(v));
  const icons={sit:'🪑',pee:'💧',poo:'💩',both:'💧 ＋ 💩'};
  const stampIcon=(id)=>{
    if (Object.hasOwn(D.presets,id)){
      const a=D.presets[id];
      if(a.art) return '<img class="stamp-art'+(a.mask?' stamp-mask':'')+'" alt="" src="./'+esc(a.art)+'" width="40" height="40" draggable="false">';
      return '<span class="art-emoji" aria-hidden="true">'+a.icon+'</span>';
    }
    const s=state.stamps.find(x=>x.id===id);
    if (!s) return '<span class="art-emoji" aria-hidden="true">⭐</span>';
    return '<img class="stamp-art" alt="" src="'+esc(s.value)+'" width="40" height="40" draggable="false">';
  };
  function showToast(text,error=false) {
    const message=dialog.open && dialogContent.querySelector('.dialog-message');
    if (message && error) {message.textContent=text;message.hidden=false;dialog.scrollTop=0;return;}
    clearTimeout(toastTimer);
    toastEl.textContent=text;
    toastEl.classList.toggle('error',error);
    toastEl.hidden=false;
    toastTimer=setTimeout(()=>{toastEl.hidden=true;},error?6500:3000);
  }
  function openDB() {
    return new Promise((resolve,reject)=>{
      if (!window.indexedDB) { reject(Error('このブラウザでは端末に保存できません。'));return; }
      const r=indexedDB.open('toitore-stamp-local-v1',1);
      r.onupgradeneeded=()=>{r.result.createObjectStore('state');};
      r.onsuccess=()=>resolve(r.result);
      r.onerror=()=>reject(r.error);
      r.onblocked=()=>reject(Error('別のタブを閉じて開き直してください。'));
    });
  }
  function readDB() {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readonly');
      const r=tx.objectStore('state').get('family');
      tx.oncomplete=()=>resolve(r.result ?? D.stateData());
      tx.onabort=tx.onerror=()=>reject(tx.error || Error('記録を読み込めません。'));
    });
  }
  function loadStampCheck() {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readonly'), req=tx.objectStore('state').get('deviceSettings');
      tx.oncomplete=()=>resolve(req.result?.stampCheck!==false);
      tx.onabort=tx.onerror=()=>reject(tx.error || Error('端末の設定を開けません。'));
    });
  }
  function saveStampCheck(value) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readwrite');
      tx.objectStore('state').put({stampCheck:value},'deviceSettings');
      tx.oncomplete=()=>resolve();
      tx.onabort=tx.onerror=()=>reject(tx.error || Error('端末の設定を保存できませんでした。'));
    });
  }
  function writeDB(edit) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readwrite'), store=tx.objectStore('state');
      const req=store.get('family');
      let result,newState,failed;
      req.onsuccess=()=>{
        try { newState=req.result ?? D.stateData(); result=edit(newState); if (result?.replacement) newState=result.replacement; store.put(newState,'family'); }
        catch(e){failed=e;tx.abort();}
      };
      tx.oncomplete=()=>{state=newState;resolve(result);};
      tx.onabort=tx.onerror=()=>reject(failed || tx.error || Error('記録を保存できませんでした。'));
    });
  }
  async function changed(edit,next) {
    if (working || !ready) return;
    working=true;
    const controls=Array.from(dialogContent.querySelectorAll('button, input, select')).filter(x=>!x.disabled);
    controls.forEach(e=>{e.disabled=true;});
    try { const result=await writeDB(edit); render(); if (next) next(result); }
    catch(e) { showToast(e.message || '保存できませんでした。',true); }
    finally { working=false; controls.forEach(e=>{e.disabled=false;}); }
  }
  function stampGrid(p,pile) {
    const c=p.cards[pile], isGold=pile==='gold', empty=c.goal-c.marks.length;
    const marks=Array.from({length:c.goal},(_,i)=>i<c.marks.length
      ? '<li class="mark filled" aria-hidden="true">'+stampIcon(c.marks[i])+'</li>'
      : '<li class="mark empty'+(i===c.marks.length?' next':'')+'" aria-hidden="true"><span>'+(i+1)+'</span></li>').join('');
    return '<section class="stamp-card'+(isGold?' gold-card':'')+'"><div class="card-heading"><div class="eyebrow">'+(isGold?'✦ とくべつ':'✦ スタンプカード')+'</div><span class="board-count">'+c.marks.length+' / '+c.goal+'</span><h2>'+(isGold?'うんちの ゴールドカード':'できた！を あつめよう')+'</h2><p>あと <strong>'+empty+'</strong> こで ごほうびけん</p></div><ol class="stamp-grid" aria-label="'+c.goal+'こちゅう '+c.marks.length+'こ">'+marks+'</ol><div class="card-bottom"><span aria-hidden="true">'+D.rewardTypes[(isGold?p.goldReward:p.reward).type].icon+'</span><span><small>ごほうび</small> '+esc((isGold?p.goldReward:p.reward).name)+'</span></div></section>';
  }
  function tab(name,label,icon) {
    return '<button type="button" data-act="view" data-id="'+name+'" aria-current="'+(view===name?'page':'false')+'"><span aria-hidden="true">'+icon+'</span> '+label+'</button>';
  }
  function render() {
    content.setAttribute('aria-busy','false');
    const p=profile();
    parentMenu.hidden=!p;
    if (!p) {
      content.innerHTML='<section class="onboarding"><div class="start-art" aria-hidden="true"><span>✦</span><img src="./icons/icon-192.png" alt="" width="150" height="150"><span>✧</span></div><p class="eyebrow">おとなのかたと はじめよう</p><h1>トイレで「できた！」<br>スタンプを あつめよう</h1><p>おなまえと ごほうびを えらんで、<br>じぶんだけの カードを つくろう。</p>'+act('first','カードを つくる','button primary large')+act('install','ホーム画面への 追加方法','text-button')+act('restore-start','バックアップを よみこむ','text-button')+'<p class="start-note">ログインはいりません。記録はこの端末でだけ見られます。</p></section>';
      return;
    }
    const pills=state.profiles.map((s,i)=>'<button class="profile-pill" type="button" data-act="pick-profile" data-id="'+esc(s.id)+'" aria-pressed="'+(p.id===s.id)+'"><span class="profile-dot tone-'+(i%4)+'" aria-hidden="true"></span><span>'+esc(s.name)+'</span></button>').join('');
    const profileArea='<section class="profile-area" aria-label="おなまえをえらぶ"><div class="profile-pills">'+pills+'<button type="button" data-act="add" class="profile-pill add-profile" aria-label="きょうだいのカードをつくる">＋</button>'+'</div></section>';
    const tabs='<nav class="view-tabs" aria-label="カードとごほうび">'+tab('card','カード','✦')+tab('wallet','ごほうびけん','🎟️')+tab('history','きろく','📖')+'</nav>';
    const heading='<h1 class="profile-title" tabindex="-1">'+esc(p.name)+'の カード</h1>';
    if (view==='wallet') {
      const list=state.coupons.filter(x=>x.profile===p.id).reverse();
      const current=list.filter(x=>!x.usedAt), used=list.filter(x=>x.usedAt);
      content.innerHTML=profileArea+heading+tabs+'<section class="panel"><p class="eyebrow">✦ つかえる けん</p><h2>ごほうびけん <span class="count-chip">'+current.length+'まい</span></h2><div class="tickets">'+(current.length?current.map(ticketHTML).join(''):'<p class="muted">カードがいっぱいになると、ここに ごほうびけんが くるよ。</p>')+'</div>'+(used.length?'<details class="used"><summary>つかった けん（'+used.length+'まい）</summary>'+used.map(ticketHTML).join('')+'</details>':'')+'</section>';
    } else if (view==='history') {
      const events=state.events.filter(x=>x.profile===p.id).reverse();
      const diapers=events.filter(x=>x.diaper).length, success=events.filter(x=>x.kind!=='sit').length;
      content.innerHTML=profileArea+heading+tabs+'<section class="stats" aria-label="いままでの きろく"><div><span>🚽 トイレで でた</span><strong>'+success+'</strong> かい</div><div><span>🧺 せつやくした おむつ</span><strong>'+diapers+'</strong> まい</div></section><section class="panel"><h2>トイレの きろく</h2><p class="muted">おむつは「１まい節約」を選んだときだけ数えます。</p>'+(events.length?'<ul class="event-list">'+events.slice(0,40).map((e,i)=>'<li><span class="event-icon" aria-hidden="true">'+icons[e.kind]+'</span><span><strong>'+D.labels[e.kind]+'</strong><small>'+shortDate(e.at)+'　'+e.normal+'こ'+(e.gold?' ＋ ゴールド'+e.gold+'こ':'')+(e.diaper?'　おむつ1まい':'')+'</small></span>'+(i===0?act('fix','なおす','mini-button',e.id):'')+'</li>').join('')+'</ul>'+(events.length>40?'<p class="muted">直近40件を表示しています。全記録はバックアップに含まれます。</p>':''):'<p class="muted">まだ きろくは ありません。</p>')+'</section>';
    } else {
      content.innerHTML=profileArea+heading+tabs+stampGrid(p,'normal')+'<div class="main-action">'+act('stamp','<span aria-hidden="true">✦</span> スタンプを おす','button primary large')+'<small>おとなの ひとと いっしょに</small></div>'+((p.poo==='gold' || p.cards.gold.marks.length || p.cards.gold.completed)?stampGrid(p,'gold'):'');
    }
  }
  function ticketHTML(t) {
    const status=t.usedAt?'つかった：'+shortDate(t.usedAt):'もらった：'+shortDate(t.issuedAt);
    return '<article class="ticket'+(t.pile==='gold'?' special':'')+(t.usedAt?' spent':'')+'"><div class="ticket-art" aria-hidden="true">'+D.rewardTypes[t.type].icon+'</div><div class="reward-info"><small>'+(t.pile==='gold'?'ゴールド ごほうびけん':'ごほうびけん')+'</small><h3>'+esc(t.name)+'</h3><small>'+status+'</small></div>'+(t.usedAt?'<span class="used-stamp">つかった</span>':act('use','つかう','mini-button',t.id))+'</article>';
  }
  function modal(which,title,body) {
    mode=which;
    dialogContent.innerHTML='<div class="dialog-head"><h2 id="dialog-title" tabindex="-1">'+title+'</h2><button type="button" class="icon-button" aria-label="とじる" data-act="close">×</button></div><div class="dialog-body"><p class="dialog-message" role="alert" hidden></p>'+body+'</div>';
    if (!dialog.open){focusBefore=document.activeElement;dialog.showModal();}
    dialog.scrollTop=0;
    dialogContent.querySelector('#dialog-title').focus({preventScroll:true});
  }
  function close() { if (!dialog.open) return; dialog.close(); }
  dialog.addEventListener('close',()=>{
    mode=null;gate=null;
    if (focusBefore?.isConnected) focusBefore.focus({preventScroll:true});
    else content.querySelector('h1')?.focus({preventScroll:true});
    focusBefore=null;
  });
  function ask(next) {
    const m=D.math();
    gate={next,m,digits:'',wrong:false};
    modal('gate','おとなの チェック','<p class="muted">こたえを すうじで いれてください。</p><div class="math"><div class="math-equation" aria-label="'+esc(m.text)+' は？">'+esc(m.text)+' ＝</div><output class="math-output" id="math-output" aria-live="polite">?</output></div><div id="math-message" class="form-note" role="status"></div><div class="keypad" aria-label="すうじのボタン">'+[7,8,9,4,5,6,1,2,3,'⌫',0,'OK'].map(x=>act('key',String(x),'key'+(x==='OK'?' key-confirm':''),String(x))).join('')+'</div>');
  }
  function keypad(key) {
    if (mode!=='gate' || !gate) return;
    if (key==='OK') {
      if (gate.digits!=='' && Number(gate.digits)===gate.m.answer) { const allow=gate.next; gate=null; allow();return; }
      gate.digits='';
      dialogContent.querySelector('#math-message').textContent='こたえが ちがいます。もういちど。';
    } else {
      if (key==='⌫') gate.digits=gate.digits.slice(0,-1);
      else if (/^[0-9]$/.test(key) && gate.digits.length<3) gate.digits+=key;
      dialogContent.querySelector('#math-message').textContent='';
    }
    dialogContent.querySelector('#math-output').textContent=gate.digits || '?';
  }
  function parentPanel(){
    const p=profile();
    modal('parent','おとなのかたへ','<div class="parent-list">'+(p?act('edit-open','⚙ '+esc(p.name)+'の せってい','button secondary'):act('first','＋ カードを つくる','button secondary'))+act('add-open','＋ きょうだいのカードを つくる','button secondary')+act('device-open','▦ スタンプの計算チェック：'+(stampCheck?'あり':'なし'),'button secondary')+act('import-stamps','✦ 絵カードJSONで スタンプを 追加','button secondary')+(state.stamps.length?act('export-art','↓ スタンプの絵柄だけ 保存','button secondary'):'')+act('backup','↓ バックアップを 保存','button secondary')+act('restore','↑ バックアップを 復元','button secondary')+act('install','＋ ホーム画面へ 追加するには','button secondary')+'</div><p class="muted small">この試作版は端末保存のみ。バックアップには記録とカスタムスタンプが含まれます。</p>');
  }
  function options(labels,value){
    return Object.keys(labels).map(k=>'<option value="'+esc(k)+'"'+(String(k)===String(value)?' selected':'')+'>'+esc(labels[k])+'</option>').join('');
  }
  function refreshGold(show) {
    const f=dialogContent.querySelector('#gold-settings');
    f.hidden=!show;
    f.querySelector('[name=goldRewardName]').required=show;
  }
  function devicePanel(){
    modal('device','この端末の せってい','<form id="device-form" class="card-form"><label class="check"><input type="checkbox" name="stampCheck"'+(stampCheck?' checked':'')+'><span>スタンプを押す前に計算する</span></label><p class="muted">この端末の全カードに共通。オフにすると、スタンプを記録するときだけ計算を省きます。設定・ごほうび券の使用・記録の修正では、引き続き計算が必要です。</p><button type="submit" class="button primary full">ほぞんする</button></form>');
  }
  function compose(id) {
    const p=id?D.fetchProfile(state,id):D.defaults();
    const goals=Object.fromEntries(Array.from({length:21},(_,i)=>[i+10,(i+10)+'こ']));
    const stampName=key=>D.presets[key]?.name || state.stamps.find(t=>t.id===key)?.name || 'ほし';
    const groups=[
      {id:'shape',label:'かたち',stamps:Object.entries(D.presets).filter(([,t])=>t.group==='shape')},
      {id:'illustration',label:'イラスト',stamps:Object.entries(D.presets).filter(([,t])=>t.group==='illustration')},
      {id:'classic',label:'これまで',stamps:Object.entries(D.presets).filter(([,t])=>!t.group)},
      {id:'custom',label:'カスタム',stamps:state.stamps.map(t=>[t.id,t])}
    ].filter(g=>g.stamps.length);
    const selectedGroup=groups.find(g=>g.stamps.some(([k])=>k===p.stamp))?.id||'shape';
    const stampTabs='<div class="stamp-groups" aria-label="スタンプの しゅるい">'+groups.map(g=>'<button type="button" data-act="stamp-group" data-id="'+g.id+'" aria-pressed="'+(g.id===selectedGroup)+'">'+g.label+'</button>').join('')+'</div>';
    const stampOptions=groups.map(g=>'<div class="stamp-choices" data-stamp-group="'+g.id+'"'+(g.id===selectedGroup?'':' hidden')+'>'+g.stamps.map(([k,t])=>'<label class="choice-tile"><input type="radio" required name="stamp" value="'+esc(k)+'"'+(k===p.stamp?' checked':'')+'><span class="choice-tile-face"><span class="tile-icon">'+stampIcon(k)+'</span><span class="tile-name">'+esc(t.name)+'</span></span></label>').join('')+'</div>').join('');
    function rewardRow(key,reward) {
      const names=Object.fromEntries(Object.entries(D.rewardTypes).map(([k,t])=>[k,t.icon+' '+t.name]));
      return '<div class="form-pair"><label><span>けんの えがら</span><select name="'+key+'Type">'+options(names,reward.type)+'</select></label><label><span>ごほうびの なまえ</span><input name="'+key+'Name" value="'+esc(reward.name)+'" required maxlength="36" autocomplete="off"></label></div>';
    }
    const name='<label><span>おなまえ <small>（ニックネームでOK）</small></span><input name="name" required maxlength="24" value="'+esc(p.name)+'" placeholder="おなまえ" autocomplete="off"></label>';
    const goal='<label><span>ゴールの かず</span><select name="goal">'+options(goals,p.goal)+'</select></label>';
    const score='<details class="form-detail"'+(p.poo==='gold'?' open':'')+'><summary>トイレの かぞえかた</summary><div class="detail-body"><label><span>うんちの ごほうび</span><select name="poo">'+options({regular:'おしっこと おなじ',bonus:'スタンプ ＋1こ',gold:'ゴールド ＋1こ'},p.poo)+'</select></label><label class="check"><input type="checkbox" name="sit"'+(p.sit?' checked':'')+'><span>「すわれた」も かぞえる<small>オン：すわれた1こ、おしっこ2こ。オフ：おしっこ1こ。</small></span></label><fieldset id="gold-settings" class="settings-part gold-settings"'+(p.poo==='gold'?'':' hidden')+'><legend>ゴールドの ごほうび</legend><label><span>ゴールドの ゴール</span><select name="goldGoal">'+options(goals,p.goldGoal)+'</select></label>'+rewardRow('goldReward',p.goldReward)+'</fieldset></div></details>';
    const art='<details class="form-detail"><summary><span>スタンプの えがら</span><span class="chosen-art" id="chosen-art">'+stampIcon(p.stamp)+'<span>'+esc(stampName(p.stamp))+'</span></span></summary><fieldset class="detail-body"><legend class="visually-hidden">スタンプの えがら</legend>'+stampTabs+stampOptions+'</fieldset></details>';
    modal('profile',id?'カードの せってい':'カードを つくる','<form id="profile-form" class="card-form" data-id="'+esc(id||'')+'"><div class="form-pair form-first">'+name+goal+'</div><fieldset class="settings-part base-reward"><legend>ごほうび</legend>'+rewardRow('reward',p.reward)+'</fieldset>'+score+art+(id && p.cards.normal.marks.length?'<p class="muted small">ゴールの変更は、次のカードから有効です。</p>':'')+'<div class="form-submit"><button type="submit" class="button primary full">'+(id?'ほぞんする':'このカードで はじめる')+'</button></div></form>');
    refreshGold(p.poo==='gold');
  }
  function recordPanel(profileId, old=null) {
    const p=D.fetchProfile(state,profileId), allowed=D.kinds.filter(x=>x!=='sit'||p.sit);
    const selected=old && allowed.includes(old.kind)?old.kind:null;
    const buttons=allowed.map(k=>{
      const count=D.points(p,k);
      return '<label class="record-choice"><input type="radio" name="kind" value="'+k+'" required'+(selected===k?' checked':'')+'><span><span class="event-icon" aria-hidden="true">'+icons[k]+'</span><strong>'+D.labels[k]+'</strong><small>'+count.normal+'こ'+(count.gold?' ＋ ゴールド1こ':'')+'</small></span></label>';
    }).join('');
    modal('record',old?'さいごの きろくを なおす':'どれが できた？','<p class="form-kid">'+esc(p.name)+'の きろく</p><form id="record-form" data-profile="'+esc(profileId)+'" data-event="'+esc(old?.id||'')+'"><fieldset><legend class="visually-hidden">トイレでできたこと</legend><div class="record-choices">'+buttons+'</div></fieldset><label class="check" id="diaper-check"'+(!selected||selected==='sit'?' hidden':'')+'><input type="checkbox" name="diaper"'+(old?.diaper&&selected&&selected!=='sit'?' checked':'')+'><span>おむつを 1まい せつやくできた<small>あてはまるときだけ チェック</small></span></label><button type="submit" class="button primary full">'+(old?'きろくを なおす':'スタンプを おす')+'</button></form>'+(old?act('undo-ask','このきろくを 取り消す','text-button danger',old.id):'')+(!old&&D.lastEvent(state,profileId)?act('fix-inside','同じ回の、さいごのきろくを なおす','text-button'):'') );
  }
  function complete(result) {
    const e=result.event;
    view=result.made.length?'wallet':'card';
    render();
    if (result.made.length) {
      const tickets=result.made.map(t=>'<span>'+D.rewardTypes[t.type].icon+' '+esc(t.name)+'</span>').join('');
      modal('party','おめでとう！','<div class="party" aria-hidden="true">✨ 🎉 ✨</div><p class="party-copy">ごほうびけんを もらったよ！</p><div class="party-rewards">'+tickets+'</div>'+act('close','ごほうびけんを みる','button primary full'));
    } else { close(); showToast('できた！ '+e.normal+'こ'+(e.gold?' ＋ ゴールド'+e.gold+'こ':'')+' おしたよ'); }
  }
  function saveJSON(json, name) {
    const b=new Blob([json],{type:'application/json'});
    const u=URL.createObjectURL(b);
    const a=document.createElement('a');
    a.href=u;a.download=name;a.hidden=true;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
  }
  function saveBackup() {
    saveJSON(D.encode(state),'toitore-backup-'+new Date().toLocaleDateString('sv-SE')+'.json');
    showToast('保存するバックアップを作成しました。');
  }
  async function normalizeArt({name,value}) {
    const comma=value.indexOf(',');
    const bytes=Uint8Array.from(atob(value.slice(comma+1)), c=>c.charCodeAt(0));
    const blob=new Blob([bytes],{type:value.slice(5,value.indexOf(';'))});
    let img;
    if (typeof createImageBitmap==='function') {
      try { img=await createImageBitmap(blob); } catch {}
    }
    if (!img) {
      const url=URL.createObjectURL(blob);
      try { img=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('画像を読み込めませんでした。'));i.src=url;}); }
      finally { URL.revokeObjectURL(url); }
    }
    const w=img.width,h=img.height;
    if (!w || !h || w*h>36000000) { img.close?.();throw Error('スタンプ画像が大きすぎるか壊れています。'); }
    const scale=Math.min(1,256/Math.max(w,h)), cv=document.createElement('canvas');
    cv.width=Math.max(1,Math.round(w*scale));cv.height=Math.max(1,Math.round(h*scale));
    cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);img.close?.();
    return {name,value:cv.toDataURL('image/png')};
  }
  async function importArt(file) {
    if (!file) return;
    let list;
    try {
      if (file.size>D.max.cardFile) throw Error('絵カードJSONは64 MiBまでです。');
      const raw=await file.text();
      const source=D.parseCardSource(raw);
      modal('read-stamps','画像を たしかめています','<p class="muted" role="status">'+source.length+'枚をよみこみます。</p>');
      list=[];
      for (const image of source) list.push(await normalizeArt(image));
      if (mode!=='read-stamps') return;
      await changed(s=>D.addStamps(s,list),()=>{
        parentPanel();showToast(list.length+'枚のスタンプを追加しました。カードのせっていで選べます。');
      });
    } catch(e) { if (mode==='read-stamps') parentPanel();showToast(e.message || '絵カードJSONを読み込めませんでした。',true); }
  }
  let restoreData=null;
  async function inspectBackup(file) {
    if (!file) return;
    try {
      if (file.size>D.max.backupFile) throw Error('バックアップが大きすぎます。');
      restoreData=D.decode(await file.text());
      const data=restoreData.data;
      const counters=data.profiles.length+'人、きろく '+data.events.length+'件、けん '+data.coupons.length+'枚';
      modal('restore-verify','バックアップを 復元する？','<p>保存した日：'+shortDate(restoreData.at)+'</p><p>'+counters+'</p><p><strong>いまのカードや記録は、すべてこのデータに置き換わります。</strong> 残したい場合は先にバックアップを保存してください。</p>'+act('restore-backup-first','いまのデータを 先に保存','button secondary full')+act('restore-confirm','置きかえて 復元する','button primary full'));
    } catch(e){restoreData=null;showToast(e.message || 'バックアップを読めませんでした。',true);}
  }
  function action(a,id) {
    if (working || !ready) return;
    const p=profile();
    switch(a){
      case 'close': close(); break;
      case 'key': keypad(id); break;
      case 'stamp-group':
        if(mode==='profile'){
          dialogContent.querySelectorAll('[data-stamp-group]').forEach(el=>{el.hidden=el.dataset.stampGroup!==id;});
          dialogContent.querySelectorAll('[data-act=stamp-group]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.id===id)));
        }
        break;
      case 'parent': ask(parentPanel);break;
      case 'first': compose(null);break;
      case 'add': ask(()=>compose(null));break;
      case 'add-open': compose(null);break;
      case 'edit-open': if (p) compose(p.id);break;
      case 'device-open': if(mode==='parent')devicePanel();break;
      case 'view': if (['card','wallet','history'].includes(id)){view=id;render();content.querySelector('[aria-current="page"]')?.focus({preventScroll:true});}break;
      case 'pick-profile': if (p && p.id!==id) changed(s=>{D.fetchProfile(s,id);s.active=id;},()=>{ view='card';render();content.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});});break;
      case 'stamp': if(p){ if(stampCheck)ask(()=>recordPanel(p.id)); else recordPanel(p.id); }break;
      case 'fix': if(p) ask(()=>{const e=D.lastEvent(state,p.id);if(e?.id===id)recordPanel(p.id,e);else{close();showToast('さいごの記録が変わりました。',true);}});break;
      case 'fix-inside': if(p&&mode==='record'){const e=D.lastEvent(state,p.id);if(e){if(stampCheck)recordPanel(p.id,e);else ask(()=>recordPanel(p.id,e));}}break;
      case 'undo-ask': if(p&&mode==='record')modal('undo','このきろくを 取り消す？','<p>さいごのスタンプも 取り消します。</p>'+act('undo-confirm','取り消す','button primary full',id));break;
      case 'undo-confirm': if(p&&mode==='undo')changed(s=>D.undo(s,p.id,id),()=>{close();showToast('さいごの きろくを 取り消しました。');});break;
      case 'use': if(p)ask(()=>{
        const t=state.coupons.find(x=>x.id===id&&x.profile===p.id&&!x.usedAt);
        if(!t){close();showToast('この券は使えません。',true);return;}
        modal('use','このけんを つかう？','<p class="use-title"><span aria-hidden="true">'+D.rewardTypes[t.type].icon+'</span> '+esc(t.name)+'</p><p class="muted">使ったごほうびけんは、もう一度使えません。</p>'+act('use-confirm','ごほうびを つかう','button primary full',t.id));
      });break;
      case 'use-confirm': if(p&&mode==='use')changed(s=>D.redeem(s,p.id,id),()=>{close();showToast('ごほうびけんを つかいました。');});break;
      case 'backup': case 'restore-backup-first': saveBackup();break;
      case 'export-art': if (state.stamps.length) {saveJSON(JSON.stringify(state.stamps.map(({name,value})=>({name,value}))),'toitore-stamp-art.json');showToast('絵柄だけのJSONを作成しました。');}break;
      case 'restore-start': ask(()=>modal('restore-choose','バックアップを よみこむ','<p>先に保存しておいたバックアップJSONをえらんでください。</p>'+act('restore','ファイルを えらぶ','button primary full')));break;
      case 'restore': document.querySelector('#backup-input').click();break;
      case 'restore-confirm': if(mode==='restore-verify'&&restoreData) changed(()=>({replacement:restoreData.data}),()=>{restoreData=null;view='card';render();close();showToast('バックアップを 復元しました。');});break;
      case 'import-stamps': document.querySelector('#stamp-input').click();break;
      case 'install': modal('install','ホーム画面へ 追加','<ol class="install-steps"><li>iPhone・iPadの Safari で、このページを開く。</li><li>共有ボタンから「ホーム画面に追加」を選ぶ。</li><li>「追加」を押して、できたアイコンから開く。</li></ol><p class="muted">Safariでつけた記録を移す場合は、先にバックアップを保存し、ホーム画面版で復元してください。</p>');break;
    }
  }
  document.addEventListener('click',e=>{
    const node=e.target.closest('[data-act]');
    if (!node || node.disabled) return;
    action(node.dataset.act,node.dataset.id);
  });
  document.addEventListener('keydown',e=>{
    if (mode!=='gate' || !gate || working) return;
    const key=e.key==='Backspace'?'⌫':e.key==='Enter'?'OK':e.key;
    if (/^[0-9]$/.test(key)||key==='⌫'||(key==='OK'&&e.target.tagName!=='BUTTON')) {e.preventDefault();keypad(key);}
  });
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault();});
  document.addEventListener('submit',async e=>{
    const form=e.target;
    if (!['profile-form','record-form','device-form'].includes(form.id)) return;
    e.preventDefault();
    if(working)return;
    const f=new FormData(form);
    if (form.id==='device-form' && mode==='device') {
      working=true;
      const submit=form.querySelector('button[type=submit]');
      submit.disabled=true;
      try {const option=f.has('stampCheck');await saveStampCheck(option);stampCheck=option;parentPanel();showToast('端末のせっていを 保存しました。');}
      catch(err){showToast(err.message||'設定を保存できませんでした。',true);}
      finally {working=false;submit.disabled=false;}
      return;
    }
    if (form.id==='profile-form' && mode==='profile') {
      const data={name:String(f.get('name')).trim(),sit:f.has('sit'),poo:String(f.get('poo')),goal:Number(f.get('goal')),goldGoal:Number(f.get('goldGoal')),stamp:String(f.get('stamp')),
        reward:{type:String(f.get('rewardType')),name:String(f.get('rewardName')).trim()}, goldReward:{type:String(f.get('goldRewardType')),name:String(f.get('goldRewardName')).trim()||D.defaults().goldReward.name}};
      changed(s=>D.saveProfile(s,form.dataset.id||null,data),()=>{view='card';render();close();showToast('カードを ほぞんしました。');});
    } else if (form.id==='record-form' && mode==='record') {
      const kind=String(f.get('kind')), diaper=f.has('diaper'), id=form.dataset.profile, previous=form.dataset.event;
      changed(s=>previous?D.correct(s,id,previous,kind,diaper):D.record(s,id,kind,diaper),complete);
    }
  });
  document.addEventListener('change',e=>{
    const input=e.target;
    if(input.id==='stamp-input'){const file=input.files?.[0];input.value='';importArt(file);return;}
    if(input.id==='backup-input'){const file=input.files?.[0];input.value='';inspectBackup(file);return;}
    if(input.name==='poo' && mode==='profile') refreshGold(input.value==='gold');
    if(input.name==='stamp' && mode==='profile'){
      const name=D.presets[input.value]?.name || state.stamps.find(t=>t.id===input.value)?.name || 'ほし';
      const chosen=dialogContent.querySelector('#chosen-art');
      if(chosen)chosen.innerHTML=stampIcon(input.value)+'<span>'+esc(name)+'</span>';
    }
    if(input.name==='kind' && mode==='record'){
      const l=dialogContent.querySelector('#diaper-check');
      l.hidden=input.value==='sit';
      if(l.hidden) l.querySelector('input').checked=false;
    }
  });
  (async()=>{
    try {db=await openDB();[state,stampCheck]=await Promise.all([readDB(),loadStampCheck()]);ready=true;render();}
    catch(e){
      content.setAttribute('aria-busy','false');
      content.innerHTML='<section class="panel"><h1>端末の記録を開けません</h1><p>通常のSafariで開き直してください。保存できるようになるまで新しい記録は受けつけません。</p></section>';
    }
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  })();
})();
