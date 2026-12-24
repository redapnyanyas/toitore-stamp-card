(() => {
  'use strict';
  const D=window.Toitore;
  const content=document.querySelector('#content'), dialog=document.querySelector('#dialog'), dialogContent=document.querySelector('#dialog-content');
  const toastEl=document.querySelector('#toast'), parentMenu=document.querySelector('#parent-menu');
  let stampCheck=false, legacyTheme, historyLimit=40, pendingStamp=null;
  const cardColor=c=>D.colorOK(c)?c:D.defaultColor;
  let db, state=D.stateData(), view='card', mode=null, pendingCoupon=null, working=false, gate=null, focusBefore=null, toastTimer, ready=false;
  const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const act=(a,label,cls='button',id='')=>'<button type="button" class="'+cls+'" data-act="'+a+'"'+(id?' data-id="'+esc(id)+'"':'')+'>'+label+'</button>';
  const profile=()=>state.profiles.find(p=>p.id===state.active);
  function profileLabel(p) {
    const name=D.profileName(state,p);
    const collides=state.profiles.some(other=>other.id!==p.id && D.profileName(state,other)===name);
    return collides?name+'（カード'+(state.profiles.indexOf(p)+1)+'）':name;
  }
  const date=new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
  const shortDate=v=>date.format(new Date(v));
  const fullDate=date;
  const picture=(name,extra='')=>'<img class="picture-icon'+(extra?' '+extra:'')+'" src="./picture-icons/'+esc(name)+'" alt="" aria-hidden="true" width="28" height="28" draggable="false">';
  const rewardIcon=(type)=>picture(D.rewardTypes[type].art);
  const eventIcon=kind=>kind==='both'
    ? '<span class="event-icon combined" aria-hidden="true">'+picture('water.webp')+'<span>＋</span>'+picture('poop.webp')+'</span>'
    : '<span class="event-icon" aria-hidden="true">'+picture({other:'candy.webp',sit:'chair.webp',pee:'water.webp',poo:'poop.webp'}[kind])+'</span>';
  const stampIcon=(id)=>{
    if (Object.hasOwn(D.presets,id)){
      const a=D.presets[id];
      if((a.group==='shape'||a.ink) && a.art) return '<span class="stamp-art stamp-ink" data-ink-art="'+esc(a.art.split('/').at(-1))+'" aria-hidden="true"></span>';
      if(a.art) return '<img class="stamp-art stamp-framed" alt="" src="./'+esc(a.art)+'" width="40" height="40" draggable="false">';
      return stampIcon('asobi_shape_star');
    }
    const s=state.stamps.find(x=>x.id===id);
    if (!s) return stampIcon('asobi_shape_star');
    return '<img class="stamp-art stamp-framed" alt="" src="'+esc(s.value)+'" width="40" height="40" draggable="false">';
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
      const tx=db.transaction('state','readwrite'), store=tx.objectStore('state');
      const saved=store.get('family'), settings=store.get('deviceSettings');
      let data, options, failed;
      settings.onsuccess=()=>{
        try {
          options=settings.result||{};
          data=saved.result??D.stateData();
          const migrated=D.fillLegacyCardColors(data,options.theme);
          data=D.sanitizeState(data);
          if (migrated) store.put(data,'family');
        } catch(e){failed=e;tx.abort();}
      };
      tx.oncomplete=()=>resolve({data,options});
      tx.onabort=tx.onerror=()=>reject(failed || tx.error || Error('記録を読み込めません。'));
    });
  }
  function saveStampCheck(value) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('state','readwrite'), store=tx.objectStore('state');
      const req=store.get('deviceSettings');
      // Keep the legacy theme only as a fallback for older backups, not as a setting.
      req.onsuccess=()=>store.put({...req.result,stampCheck:value},'deviceSettings');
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
        try {
          newState=req.result ?? D.stateData();
          D.fillLegacyCardColors(newState,legacyTheme);
          newState=D.sanitizeState(newState);
          result=edit(newState);
          if (result?.replacement) {
            newState=D.sanitizeState(result.replacement);
            D.fillLegacyCardColors(newState,legacyTheme);
          }
          if(result?.resetDevice)store.delete('deviceSettings');
          store.put(newState,'family');
        }
        catch(e){failed=e;tx.abort();}
      };
      tx.oncomplete=()=>{state=newState;resolve(result);};
      tx.onabort=tx.onerror=()=>reject(failed || tx.error || Error('記録を保存できませんでした。'));
    });
  }
  async function changed(edit,next,onError) {
    if (working || !ready) return;
    working=true;
    const controls=Array.from(dialogContent.querySelectorAll('button, input, select')).filter(x=>!x.disabled);
    controls.forEach(e=>{e.disabled=true;});
    try { const result=await writeDB(edit); cloud.queue(); if(pendingStamp && pendingStamp.profile!==state.active)pendingStamp=null; if(next!==pressSequence)render(); if(next)await next(result); }
    catch(e) { if(onError)onError();showToast(e.message || '保存できませんでした。',true); }
    finally { working=false; controls.forEach(e=>{e.disabled=false;}); }
  }
  const paperArt={animals:['rabbit','penguin','lion','panda'],cars:['train','car','firetruck','plane'],sweets:['parfait','cake','donut','pudding'],flowers:['rose','pansy','tulip','sunflower']};
  function paperPicker(p,editing){
    function row(name,title,labels,selected){
      const choices=editing?labels:{random:'おまかせ',...labels};
      const tiles=Object.entries(choices).map(([key,label])=>{
        const thumb=key==='random'?'<b>？</b>':name==='design'
          ?paperArt[key].map(file=>picture(file+'.webp')).join(''):'';
        const pattern=name==='pattern'&&key!=='random'?' data-pattern="'+key+'"':'';
        return '<label><input type="radio" name="'+name+'" value="'+key+'"'+(selected===key?' checked':'')+'><span><span class="paper-thumb" aria-hidden="true"'+pattern+'>'+thumb+'</span>'+label+'</span></label>';
      }).join('');
      return '<fieldset class="paper-row"><legend>'+title+'</legend><div>'+tiles+'</div></fieldset>';
    }
    return '<details class="form-detail paper-picker" data-theme="'+cardColor(p.color)+'"><summary>絵柄とデザインを選ぶ</summary>'+
      row('design','絵柄',{animals:'どうぶつ',cars:'のりもの',sweets:'おかし',flowers:'おはな'},editing?p.design||'animals':'random')+
      row('pattern','背景',{check:'チェック',dots:'みずたま',stripes:'しましま',stars:'ほし'},editing?p.pattern||'dots':'random')+'</details>';
  }
  function stampGrid(p,pile) {
    const c=p.cards[pile], isGold=pile==='gold';
    const paused=isGold && p.poo!=='gold', reward=paused?null:D.rewardFor(p,pile);
    const art=paperArt[p.design]||paperArt.animals;
    const icon=i=>picture(art[i]+'.webp');
    const left=isGold?picture('poop.webp'):icon(0)+(reward?'':icon(1));
    const right=isGold?'<i class="gold-crown"></i>':(reward?'':icon(2))+icon(3);
    const title=(isGold?'うんちの とくべつカード':'スタンプカード')+' <small>'+(c.completed+1)+'まいめ</small>';
    const heading='<div class="compact-title"><span>'+left+'</span><h2>'+title+'</h2><span>'+right+'</span></div>';
    const rewardHTML=reward?'<div class="compact-reward">'+(isGold?'✦':icon(1))+'<strong>'+esc(reward.name)+'</strong>'+(isGold?'✦':icon(2))+'</div>':paused?'<center>おやすみちゅう</center>':'';
    const links=D.markSlots(state,p.id,pile);
    const pending=pendingStamp?.profile===p.id && pendingStamp.pile===pile && pendingStamp.position===c.marks.length?pendingStamp:null;
    const prompt=pending?'<div class="stamp-ready"><span class="visually-hidden" id="stamp-instruction">ここを おしてね！</span>'+act('cancel-stamp','やめる','mini-button')+'</div>':'';
    const emptyMark=i=>i===c.marks.length && pending
      ? '<li class="mark next stamp-target"><button type="button" data-act="place-stamp" data-id="'+pile+'" aria-label="'+(i+1)+'ばんに スタンプを おす" aria-describedby="stamp-instruction"><span class="stamp-place-label" aria-hidden="true">ここ</span></button></li>'
      : '<li class="mark empty'+(i===c.marks.length?' next':'')+'">'+(pendingStamp||paused?'<span>'+(i+1)+'</span>':'<button type="button" data-act="stamp" data-id="'+pile+'" aria-label="'+(i+1)+(isGold?'ばんに うんちの スタンプを えらぶ':'ばんから きろくを えらぶ')+'">'+(i===c.marks.length?'<span class="stamp-place-label">おす</span>':i+1)+'</button>')+'</li>';
    const marks=Array.from({length:c.goal},(_,i)=>i<c.marks.length
      ? '<li class="mark filled">'+(links[i].id?'<button type="button" class="stamp-detail" data-act="stamp-detail" data-pile="'+pile+'" data-index="'+i+'" data-id="'+esc(links[i].id)+'" aria-label="'+(i+1)+'ばんの スタンプの きろく"'+(pendingStamp?' disabled':'')+'>'+stampIcon(links[i].stamp)+'</button>':stampIcon(links[i].stamp))+'</li>'
      : emptyMark(i)).join('');
    return '<section class="stamp-card'+(isGold?' gold-card':'')+'" '+(isGold?'':'data-pattern="'+esc(p.pattern||'dots')+'"')+'>'+heading+prompt+'<ol class="stamp-grid" aria-label="'+c.goal+'こちゅう '+c.marks.length+'こ">'+marks+'</ol>'+rewardHTML+'</section>';
  }
  function tab(name,label,icon) {
    return '<button type="button" data-act="view" data-id="'+name+'" aria-current="'+(view===name?'page':'false')+'">'+icon+'<span>'+label+'</span></button>';
  }
  function render() {
    content.setAttribute('aria-busy','false');
    const p=profile();
    document.documentElement.dataset.theme=cardColor(p?.color);
    parentMenu.hidden=!p;
    const storage=act('storage','データの保存について','text-button storage-info')+(cloud.active()?'<p class="small sync-status">'+esc(cloud.status())+'</p>':'');
    if (!p) {
      content.innerHTML='<section class="onboarding"><div class="start-art" aria-hidden="true"><span>✦</span><img src="./icons/stamp-card-192.png" alt="" width="150" height="150"><span>✧</span></div><p class="eyebrow">保護者の方へ</p><h1>トイレで「できた！」<br>スタンプを あつめよう</h1><p>お子さんのスタンプカードを作りましょう。<br>名前やごほうびは、あとからでも決められます。</p>'+act('first','カードを作る','button primary large')+act('install','ホーム画面への追加方法','text-button')+act('restore-start','バックアップを読み込む','text-button')+'<p class="start-note">同期を設定しなければ、この端末だけに保存します。</p>'+act('sync-open','複数端末で同期（上級者向け）','text-button')+storage+guideButton+'</section>';
      return;
    }
    const pills=state.profiles.map(s=>'<button class="profile-pill" type="button" data-act="pick-profile" data-id="'+esc(s.id)+'" aria-pressed="'+(p.id===s.id)+'"><span class="profile-dot" data-palette="'+cardColor(s.color)+'" aria-hidden="true"></span><span>'+esc(profileLabel(s))+'</span></button>').join('');
    const profileArea='<section class="profile-area" aria-label="おなまえをえらぶ"><div class="profile-pills">'+pills+'<button type="button" data-act="add" class="profile-pill add-profile" aria-label="きょうだいのカードをつくる">＋</button>'+'</div></section>';
    const walletVisible=D.rewardFor(p,'normal')||(p.poo==='gold'&&D.rewardFor(p,'gold'))||D.couponsForProfile(state,p.id).some(t=>!t.usedAt&&t.source!=='preview');
    if(!walletVisible&&view==='wallet')view='card';
    const tabs='<nav class="view-tabs" aria-label="カードとごほうび">'+tab('card','カード','<img class="picture-icon" src="./icons/stamp-card-192.png" alt="" aria-hidden="true" width="28" height="28">')+(walletVisible?tab('wallet','ごほうびけん',picture('ticket.svg')):'')+tab('history','きろく',picture('book.webp'))+'</nav>';
    const name=esc(profileLabel(p));
    const heading='<div class="title-line"><h1 class="profile-title" tabindex="-1">'+name+(view==='wallet'?'の ごほうびけん':p.name.trim()?'の カード':'')+'</h1>'+guideButton+'</div>';
    if (view==='wallet') {
      const list=D.couponsForProfile(state,p.id).reverse();
      const current=list.filter(x=>!x.usedAt), used=list.filter(x=>x.usedAt);
      const futureReward=D.rewardFor(p,'normal') || (p.poo==='gold' && D.rewardFor(p,'gold'));
      content.innerHTML=profileArea+heading+tabs+'<section class="panel wallet-panel" aria-label="'+name+'の ごほうびけん"><h2>つかえる けん <span class="count-chip">'+current.length+'まい</span></h2><div class="tickets">'+(current.length?current.map(t=>ticketHTML(t)).join(''):'<p class="muted">'+(futureReward?'カードが いっぱいになると、ここに ごほうびけんが くるよ。':'まだ ごほうびけんは ないよ。')+'</p>')+'</div>'+(used.length?'<details class="used"><summary>つかった けん（'+used.length+'まい）</summary>'+used.map(t=>ticketHTML(t)).join('')+'</details>':'')+'</section>';
    } else if (view==='history') {
      const events=state.events.filter(x=>x.profile===p.id).reverse();
      const success=events.filter(x=>x.kind!=='sit'&&x.kind!=='other').length;
      content.innerHTML=profileArea+heading+tabs+(D.completedCards(state,p.id).length?act('album','できた カードを みる','button secondary full album-open','0'):'')+'<section class="stats"  aria-label="いままでの きろく"><div><span>'+picture('toilet.svg')+' トイレで でた</span><strong>'+success+'</strong> かい</div></section><section class="panel"><h2>できたことの きろく</h2>'+(events.length?'<ul class="event-list">'+events.slice(0,historyLimit).map((e)=>'<li>'+eventIcon(e.kind)+'<span class="event-copy"><strong>'+D.labels[e.kind]+'</strong><small>'+shortDate(e.at)+'　'+(e.normal?e.normal+'こ':'')+(e.gold?(e.normal?' ＋ ':'')+'うんちカード '+e.gold+'こ':'')+'</small></span>'+act('fix','なおす','mini-button',e.id)+'</li>').join('')+'</ul>'+(events.length>historyLimit?act('more-history','もっと みる','button secondary full'):''):'<p class="muted">まだ きろくは ありません。</p>')+'</section>';
    } else {
      content.innerHTML=profileArea+heading+tabs+stampGrid(p,'normal')+((p.poo==='gold' || p.cards.gold.marks.length || p.cards.gold.completed)?stampGrid(p,'gold'):'');
      content.querySelectorAll('.stamp-grid').forEach(grid=>{
        const gold=!!grid.closest('.gold-card');
        const slots=D.markSlots(state,p.id,gold?'gold':'normal');
        grid.querySelectorAll('.filled .stamp-art').forEach((art,i)=>inkPrint(art,i,slots[i].print,{gold}));
      });
    }
    content.insertAdjacentHTML('beforeend',storage);
    fitNames();
  }
  function fitNames(){
    content.querySelectorAll('.compact-reward strong,.compact-title h2').forEach(el=>{
      el.style.fontSize='';el.style.whiteSpace='nowrap';
      for(let n=parseInt(getComputedStyle(el).fontSize);n>10&&el.scrollWidth>el.clientWidth;)el.style.fontSize=(--n)+'px';
      if(el.scrollWidth>el.clientWidth)el.style.whiteSpace='normal';
    });
  }
  window.addEventListener('resize',fitNames);
  // Illustrations are isolated examples: no stamp, reward or account actions are dispatched.
  function guide(pane,step=0){
    const stampDemo='<span class="guide-row"><span>1</span><span class="guide-focus">おす</span><span>3</span></span>';
    const row=entries=>'<span class="guide-row">'+entries.map((v,i)=>'<span'+(i===1?' class="guide-focus"':'')+'>'+v+'</span>').join('')+'</span>';
    const badge=(file,label)=>'<span class="guide-badge">'+picture(file)+'<strong>'+label+'</strong></span>';
    const topics={
      card:['スタンプ',[
        ['おす ところを タッチ','カードの「おす」を おしてね。',stampDemo],
        profile()?.poo==='gold'
          ?['カードを えらぶ','うんちは したの カード、ほかは うえだよ。',row([picture('water.webp'),picture('candy.webp'),picture('poop.webp')])]
          :['できたことを えらぶ','おとなと いっしょに えらぼう。',row([picture('chair.webp'),picture('water.webp'),picture('poop.webp')])],
        ['えを えらぶ','こんどは どれに する？',row([stampIcon('asobi_art_firetruck'),stampIcon('asobi_art_penguin'),stampIcon('asobi_art_ice')])],
        ['ここに ぺったん！','「ここ」を おしたら、スタンプが つくよ。',row([stampIcon('asobi_art_firetruck'),'ここ','3'])]]],
      wallet:['ごほうび',[
        ['カードが いっぱい！','ごほうびが あるときは、けんが もらえるよ。',row([stampIcon('asobi_art_cake'),stampIcon('asobi_art_penguin'),stampIcon('asobi_art_ice')])],
        ['けんを えらぶ','「ごほうびけん」を ひらこう。',badge('ticket.svg','ごほうびけん')],
        ['おとなと いっしょに','「つかう」を もういちど おすと、けんが きれるよ。',badge('candy.webp','つかう')]]],
      history:['アルバム',[
        ['きろくを ひらく','ゴールしたら「できた カードを みる」を おそう。',badge('book.webp','きろく')],
        ['カードを えらぶ','「つうじょう」と「とくべつ」で さがせるよ。',row([picture('rabbit.webp'),picture('poop.webp'),picture('train.webp')])],
        ['えに して のこそう','おなまえと ひづけが はいるよ。ほぞんは おとなと いっしょに。',badge('gift.webp','がぞうを ほぞん')]]],
      sync:['保護者向け',[
        ['最初のカード','「カードを作る」でゴール数とごほうびを選びます。「うんち専用」を選ぶと金色のカードにも記録できます。',badge('settings.svg','カードの設定')],
        ['この端末だけで使う','ログインは不要です。機種変更前には保護者メニューでバックアップを保存してください。',badge('book.webp','端末に保存')],
        ['複数の端末で使う','初めて同期する方は「複数端末で同期」の「設定の入手方法」を開き、専用の Firebase を準備してください。',badge('settings.svg','複数端末で同期')],
        ['自分の別端末を追加','元の端末で自分用設定をコピー。別端末に貼り付け、同じ Google アカウントで同期を開始します。',badge('settings.svg','自分用設定をコピー')],
        ['家族を招待','「家族共有の管理」で作った招待リンクを家族に送ります。参加申請が来たら本人のアドレスを確認して承認します。',badge('settings.svg','参加申請を確認')],
        ['両方で押したとき','同期が止まったら「記録を見比べてまとめる」を開きます。同じ回なら残す方を選び、別々の回なら両方を残します。券の使用状況も確認してください。',badge('settings.svg','記録を見比べる')]]]
    };
    if(!Object.hasOwn(topics,pane))return;
    const [,pages]=topics[pane],entry=pages[step];
    if(!entry)return;
    const tabs=Object.entries(topics).map(([id,[label]])=>'<button type="button" data-act="guide-topic" data-id="'+id+'" aria-pressed="'+(pane===id)+'">'+label+'</button>').join('');
    const nav=act('guide-prev','もどる','mini-button',pane)+'<span>'+(step+1)+' / '+pages.length+'</span>'+
      (step+1<pages.length?act('guide-next','つぎへ','button primary',pane):act('close','とじる','button primary'));
    modal('guide','つかいかた','<div class="guide-tabs">'+tabs+'</div><section class="guide-page" data-step="'+step+'"><div class="guide-picture" aria-hidden="true">'+entry[2]+'</div><h3>'+entry[0]+'</h3><p>'+entry[1]+'</p></section><div class="album-nav">'+nav+'</div>');
    dialogContent.querySelector('[data-act=guide-prev]').disabled=step===0;
  }
  const guideButton='<button class="guide-open" type="button" data-act="help" aria-label="つかいかた"><span aria-hidden="true">？</span></button>';
  function imageRequestUI(){
    return '<details class="form-detail"><summary>AIでスタンプの画像を作る</summary><div class="detail-body stamp-request"><label>作りたいもの<input id="art-subject" type="text" maxlength="100" placeholder="例　あかい くるま"></label><label>画風<select id="art-look"><option value="auto">おまかせ（スタンプ向け）</option><option value="storybook">絵本風</option><option value="nature">図鑑風</option><option value="photo">写真風</option><option value="ink">単色のはんこ風</option></select></label><textarea readonly id="art-request" aria-label="画像生成の依頼文"></textarea>'+act('copy-art-prompt','画像の依頼文をコピー','button secondary full')+'<p id="art-copy-status" role="status">ChatGPTなどに貼り付け、できた画像を保存します。「写真・画像から追加」で取り込めます。</p></div></details>';
  }
  function fillArtRequest(){
    const field=dialogContent.querySelector('#art-subject');
    if(!field)return;
    const look=dialogContent.querySelector('#art-look').value;
    const styles={auto:'温かい濃茶の輪郭と鮮やかな色の、幼児向けの小さなごほうびスタンプ。陰影は控えめに。',storybook:'温かみのある絵本風。太めの輪郭と明るい色を使う。',nature:'幼児図鑑のように、実物の特徴を分かりやすく描く。',photo:'実物の色と立体感が伝わる、明るい商品写真風。',ink:'赤一色のはんこ風。太い線で、白い部分は透明に。'};
    dialogContent.querySelector('#art-request').value='「'+(field.value.trim()||'ここに題材を入力')+'」のスタンプ用画像を1枚作ってください。'+styles[look]+' 正方形の透明背景PNG。中央に主役を1つだけ大きく配置し、四辺に約6％の余白。小さく表示しても区別できる形。文字、枠、台紙、背景の模様、影は入れないでください。';
  }
  // Album filters are presentation state, never part of the saved family record.
  let albumKind='all', albumPage=0, previewURL;
  const albumSize=10;
  const dateLabel=at=>new Date(at).toLocaleDateString('ja-JP',{year:'numeric',month:'numeric',day:'numeric'});
  const albumCards=p=>D.completedCards(state,p.id).filter(x=>albumKind==='all'||x.pile===albumKind).sort((a,b)=>b.e.at.localeCompare(a.e.at));
  function showCovers(p,page=0){
    const cards=albumCards(p);
    albumPage=Math.max(0,Math.min(Math.ceil(cards.length/albumSize)-1,page));
    const choices=[['all','すべて'],['normal','つうじょう'],['gold','とくべつ']];
    const filters=choices.map(([k,text])=>'<button type="button" data-act="album-filter" data-id="'+k+'" aria-pressed="'+(albumKind===k)+'">'+text+'</button>').join('');
    const start=albumPage*albumSize;
    const covers=cards.slice(start,start+albumSize).map(({e,pile,c},i)=>{
      const gold=pile==='gold',paper=e.paper||p;
      const label=(gold?'とくべつ':'つうじょう')+'　'+(c.completed+1)+'まいめ';
      return act('album-detail','<span class="cover-paper archive'+(gold?' cover-gold':'')+'" data-pattern="'+esc(paper.pattern||'dots')+'" data-theme="'+cardColor(paper.color)+'"><strong>'+label+'</strong><span class="cover-seal">'+stampIcon(e.decor?.[c.goal-c.marks.length-1]?.stamp||e.stamp)+'</span><small>'+c.goal+'こ　かんせい</small></span><time>'+dateLabel(e.at)+'</time>','album-thumb',String(start+i));
    }).join('');
    const nav=cards.length<=albumSize?'':'<div class="album-nav">'+(albumPage?act('album-page','← まえ','mini-button',String(albumPage-1)):'<span></span>')+'<span>'+(albumPage+1)+' / '+Math.ceil(cards.length/albumSize)+'</span>'+(start+albumSize<cards.length?act('album-page','つぎ →','mini-button',String(albumPage+1)):'<span></span>')+'</div>';
    modal('covers','できた カード','<p class="album-owner">'+esc(profileLabel(p))+'　'+cards.length+'まい</p><div class="album-filter" role="group" aria-label="しゅるい">'+filters+'</div>'+(covers?'<div class="album-covers">'+covers+'</div>':'<p class="muted">この カードは まだ ないよ。</p>')+nav+act('close','とじる','button secondary full'));
    dialogContent.querySelectorAll('.cover-gold .cover-seal').forEach(seal=>{
      const {e,c}=cards[Number(seal.closest('button').dataset.id)];
      seal.dataset.id=e.id;
      inkPrint(seal.firstElementChild,c.goal-1,e.decor?.[c.goal-c.marks.length-1]?.print??e.print,
        {gold:true,praise:(e.paper||p).praise});
    });
  }
  function clearPreview(){
    if(previewURL)URL.revokeObjectURL(previewURL);
    previewURL=null;
  }
  // Render locally from the archived print choices. No screenshots, remote files or metadata.
  async function saveCard(p,index){
    const item=albumCards(p)[index],card=dialogContent.querySelector('.archive.stamp-card');
    if(!item||!card)return;
    const {c,pile,e}=item,gold=pile==='gold';
    const button=dialogContent.querySelector('[data-act=album-save]');
    button.disabled=true;button.textContent='がぞうを つくっています…';
    const paper=e.paper||p;
    const cards=[...card.querySelectorAll('.mark')];
    const marks=D.markSlots(state,p.id,pile,e).map(a=>a.stamp);
    const theme=getComputedStyle(card);
    const dark=gold?'#724100':theme.getPropertyValue('--purple').trim();
    const ink=gold?'#c2871d':theme.getPropertyValue('--stamp-ink').trim();
    const edge=gold?'#e6ad3c':theme.getPropertyValue('--line').trim();
    const scale=gold && (c.goal===1||c.goal===3)?1.2:1;
    const width=1200,rows=Math.ceil(c.goal/5),height=375+Math.round(rows*218*scale);
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    const images=new Map();
    const image=src=>{
      if(!images.has(src))images.set(src,new Promise((resolve,reject)=>{
        const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=src;
      }));
      return images.get(src);
    };
    function box(x,y,w,h,r,fill,line='',size=2){
      ctx.beginPath();
      if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
      ctx.fillStyle=fill;ctx.fill();
      if(line){ctx.strokeStyle=line;ctx.lineWidth=size;ctx.stroke();}
    }
    function text(t,x,y,size,max,color=dark,font='sans-serif'){
      ctx.font='900 '+size+'px '+font;ctx.fillStyle=color;
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.fillText(t,x,y,max);
    }
    function drawMark(img,x,y,side,color,target=ctx,maxHeight=side){
      const k=Math.min(side/img.width,maxHeight/img.height),w=img.width*k,h=img.height*k;
      if(!color){target.drawImage(img,x-w/2,y-h/2,w,h);return;}
      const layer=document.createElement('canvas');
      layer.width=layer.height=200;
      const g=layer.getContext('2d');
      g.drawImage(img,(200-w)/2,(200-h)/2,w,h);
      g.globalCompositeOperation='source-in';g.fillStyle=color;g.fillRect(0,0,200,200);
      target.drawImage(layer,x-100,y-100);
    }
    // Compose at the same relative positions as the picker before masking the whole stamp.
    function drawGold(cell,pic,scroll,color){
      const wrap=cell.querySelector('.imprint'),words=wrap.querySelector('.words');
      const {frame,art}=goldLayout(!!words);
      const layer=document.createElement('canvas');
      layer.width=layer.height=200;
      const g=layer.getContext('2d');
      g.drawImage(scroll.mask,...frame.map(n=>2*n));
      g.globalCompositeOperation='source-in';
      g.fillStyle=getComputedStyle(wrap.querySelector('.stamp-scroll')).backgroundColor;
      g.fillRect(0,0,200,200);
      g.globalCompositeOperation='source-over';
      g.drawImage(scroll.relief,...frame.map(n=>2*n));
      const [left,top,w,h]=art.map(n=>2*n);
      drawMark(pic,left+w/2,top+h/2,w,color,g,h);
      g.globalAlpha=1;
      if(words){
        const size=2*parseFloat(words.style.fontSize),letters=[...words.textContent];
        g.font='900 '+size+'px Stamp,sans-serif';
        g.textAlign='center';g.textBaseline='middle';
        g.fillStyle=g.strokeStyle=getComputedStyle(words).color;
        g.lineWidth=size*.045;
        letters.forEach((ch,j)=>{
          const {drop,turn}=letterPose(j,letters.length);
          g.save();
          g.translate(100+(j-(letters.length-1)/2)*size,5+size*(.5+drop/100));
          g.rotate(turn*Math.PI/180);
          g.fillText(ch,0,0);g.strokeText(ch,0,0);
          g.restore();
        });
      }
      g.globalCompositeOperation='source-atop';
      const foil=shimmer(Number(wrap.dataset.grain),wrap.dataset.tint).canvas;
      g.save();
      if(!color){
        g.globalAlpha=.3;g.drawImage(foil,0,0,200,200);
        g.beginPath();g.rect(0,0,200,200);g.rect(left,top,w,h);g.clip('evenodd');
        g.globalAlpha=.93;
      }
      g.drawImage(foil,0,0,200,200);
      g.restore();
      const grain=grains.get(Number(wrap.dataset.grain));
      if(grain){
        g.globalCompositeOperation='destination-in';
        g.drawImage(grain.canvas,0,0,200,200);
      }
      ctx.drawImage(layer,-100,-100);
    }
    try{
      const scroll=gold?seal():null;
      if(gold&&document.fonts)await document.fonts.ready;
      const art=gold?['poop','gift','gift','poop']:paperArt[paper.design]||paperArt.animals;
      const icons=await Promise.all(art.map(k=>image('./picture-icons/'+k+'.webp')));
      const pics=await Promise.all(marks.map(async(id,i)=>{
        const el=cards[i].querySelector('.stamp-art');
        if(!el)throw Error();
        const src=el.tagName==='IMG'?el.src:'./'+D.presets[id].art;
        if(!D.presets[id]&&!/^data:image\/(png|jpeg|webp);base64,/i.test(src))throw Error();
        return image(src);
      }));
      if(!card.isConnected)return;
      ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
      if(gold){
        const foil=ctx.createLinearGradient(0,0,width,height);
        ['#ffef9f','#ffd06a','#fff7dc','#ffde79','#fffaeb','#f7c246'].forEach((c,i)=>foil.addColorStop(i/5,c));
        ctx.fillStyle=foil;ctx.fillRect(0,0,width,height);
      }
      ctx.save();ctx.globalAlpha=gold?.23:.14;ctx.fillStyle=ink;
      if(!gold&&paper.pattern==='stripes'){
        for(let x=-height;x<width;x+=78){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+30,0);ctx.lineTo(x+30+height,height);ctx.lineTo(x+height,height);ctx.fill();}
      }else if(!gold&&paper.pattern==='check'){
        for(let i=0;i<Math.max(width,height);i+=72){ctx.fillRect(i,0,35,height);ctx.fillRect(0,i,width,35);}
      }else{
        for(let y=0;y<height;y+=45)for(let x=0;x<width;x+=90){
          const left=x+(y%90?45:0);
          if(gold||paper.pattern==='stars')text('★',left,y,29,36,ink);
          else{ctx.beginPath();ctx.arc(left,y,8,0,Math.PI*2);ctx.fill();}
        }
      }
      ctx.restore();ctx.strokeStyle=ink;ctx.lineWidth=9;ctx.strokeRect(13,13,width-26,height-26);
      ctx.setLineDash([12,11]);ctx.lineWidth=3;ctx.strokeRect(28,28,width-56,height-56);ctx.setLineDash([]);
      box(187,57,826,164,72,'#fff',edge,5);
      text((gold?'うんちの とくべつカード':'スタンプカード')+'　'+(c.completed+1)+'まいめ',600,111,45,760);
      text([p.name.trim(),dateLabel(e.at)+' かんせい！'].filter(Boolean).join('　'),600,172,35,740);
      drawMark(icons[0],109,139,115);drawMark(icons[3],1091,139,115);
      for(const [i,cell] of cards.entries()){
        const x=600+(i%5-(Math.min(c.goal,5)-1)/2)*218*scale,y=242+(Math.floor(i/5)+.5)*218*scale;
        const finish=i===c.goal-1;
        if(gold){
          box(x-102*scale,y-102*scale,204*scale,204*scale,36*scale,'#fff',finish?ink:'',4);
          if(finish)text('★',x+94*scale,y-101*scale,36,39,ink);
        }else{
          ctx.setLineDash(finish?[]:[12,10]);
          box(x-98,y-98,196,196,42,'#fff',finish?ink:edge,finish?7:4);ctx.setLineDash([]);
          if(finish)text('★',x+80,y-90,50,54,ink);
        }
        const words=cell.querySelector('.words'),el=cell.querySelector('.stamp-art');
        const color=getComputedStyle(el).getPropertyValue('--stamp-ink').trim()||ink;
        const angle=parseFloat(cell.querySelector('.imprint').style.transform.slice(7))||0;
        ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);ctx.rotate(angle*Math.PI/180);
        const tint=el.tagName==='IMG'?null:color;
        if(gold)drawGold(cell,pics[i],scroll,tint);
        else{
          if(words)text(words.textContent,0,-59,31,161,getComputedStyle(words).color,'Stamp, sans-serif');
          drawMark(pics[i],0,words?18:0,words?130:152,tint);
        }
        ctx.restore();
      }
      const y=height-86;
      box(188,y-43,824,86,43,'#fff',edge,4);
      text(e.paper?.reward?.name||'よく できました！',600,y,39,754);
      drawMark(icons[1],115,y,84);drawMark(icons[2],1085,y,84);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob)throw Error();
      if(!card.isConnected)return;
      const filename='stamp-'+pile+'-'+(c.completed+1)+'.png';
      modal('album-preview','がぞうを ほぞん','<img id="album-result" alt="かんせいした カード"><a class="button primary full album-download" download="'+filename+'">がぞうを ほぞん</a><p class="muted">しゃしんに いれるときは、えを ながおし してね。</p>'+act('album-detail','もどる','button secondary full',String(index)));
      previewURL=URL.createObjectURL(blob);
      dialogContent.querySelector('#album-result').src=previewURL;
      dialogContent.querySelector('.album-download').href=previewURL;
    }catch{
      if(!card.isConnected)return;
      button.disabled=false;button.textContent='がぞうを ほぞん';
      showToast('がぞうを つくれませんでした。もういちど ためしてね。',true);
    }finally{canvas.width=canvas.height=1;}
  }
  function showAlbum(p,index){
    const cards=albumCards(p);
    if(!cards[index])return;
    const {e,pile,c}=cards[index];
    const marks=D.markSlots(state,p.id,pile,e).map(a=>a.stamp);
    const links=D.markSlots(state,p.id,pile,e);
    const grid=marks.map(m=>'<li class="mark filled">'+(m?stampIcon(m):'？')+'</li>').join('');
    const paper=e.paper||p;
    const gold=pile==='gold';
    const nav=(index+1<cards.length?act('album-detail','← まえ','mini-button',String(index+1)):'<span></span>')+
      '<span>'+(cards.length-index)+' / '+cards.length+'</span>'+
      (index?act('album-detail','つぎ →','mini-button',String(index-1)):'<span></span>');
    modal('album','できた カード','<div class="album-nav">'+nav+'</div><section data-theme="'+cardColor(paper.color)+'" class="stamp-card archive'+(gold?' gold-card':'')+'" '+
      (gold?'':'data-pattern="'+esc(paper.pattern||'dots')+'"')+'><h3>'+(gold?'うんちの とくべつカード':'スタンプカード')+' <span class="archive-number">'+(c.completed+1)+'まいめ</span></h3><p>'+
      esc([p.name.trim(),dateLabel(e.at)].filter(Boolean).join('　'))+'　かんせい！</p><ol class="stamp-grid">'+grid+'</ol>'+(gold?'':(paperArt[paper.design]||paperArt.animals).map(k=>picture(k+'.webp')).join(''))+(e.paper?.reward?'<p>'+esc(e.paper.reward.name)+'</p>':'')+'</section>'+act('album-save','がぞうを ほぞん','button primary full',String(index))+act('album-back','アルバムに もどる','button secondary full',String(index))+act('close','とじる','text-button'));
    dialogContent.querySelectorAll('.archive .mark').forEach((cell,i)=>{
      if(!marks[i])return;
      cell.dataset.id=links[i]?.id||'';
      inkPrint(cell.firstElementChild,i,links[i]?.print,{gold,praise:paper.praise});
    });
  }
  function ticketHTML(t,preview=false) {
    const status=t.usedAt?'つかった：'+shortDate(t.usedAt):'もらった：'+shortDate(t.issuedAt);
    const color=cardColor(state.profiles.find(p=>p.id===t.profile)?.color);
    const stubIcon=picture('ticket.svg');
    const stub=t.usedAt?'':preview==='redeem'
      ?act('use-confirm',stubIcon,'ticket-counterfoil',t.id)
      :preview?'<span class="ticket-counterfoil" aria-hidden="true">'+stubIcon+'</span>'
      :act('use',stubIcon,'ticket-counterfoil',t.id);
    return '<div class="ticket-shell'+(t.pile==='gold'?' special':'')+'" data-ticket-color="'+color+'" data-reward-type="'+t.type+'"><article class="ticket'+(t.usedAt?' spent':' intact')+'"><div class="ticket-picture"><img loading="eager" src="./reward-art/'+t.type+'.webp" alt="'+D.rewardTypes[t.type].name+'の え" width="720" height="368" draggable="false"></div><div class="ticket-details"><small class="ticket-kind">'+(t.pile==='gold'?'とくべつ ごほうびけん':'ごほうびけん')+'</small><h3>'+esc(t.name)+'</h3><div class="ticket-actions"><small>'+status+'</small>'+(t.usedAt||preview==='redeem'?'<span class="used-stamp">つかった</span>':preview?'':act('use','つかう','mini-button ticket-use',t.id))+'</div></div></article>'+stub+'</div>';
  }
  function modal(which,title,body) {
    clearPreview();
    if(which!=='use')pendingCoupon=null;
    delete dialog.dataset.theme;
    mode=which;
    dialogContent.innerHTML='<div class="dialog-head"><h2 id="dialog-title" tabindex="-1">'+title+'</h2><button type="button" class="icon-button" aria-label="とじる" data-act="close">×</button></div><div class="dialog-body"><p class="dialog-message" role="alert" hidden></p>'+body+'</div>';
    if (!dialog.open){focusBefore=document.activeElement;dialog.showModal();}
    dialog.scrollTop=0;
    dialogContent.querySelector('#dialog-title').focus({preventScroll:true});
  }
  function close() { if (!dialog.open) return; dialog.close(); }
  dialog.addEventListener('close',()=>{
    clearPreview();
    mode=null;gate=null;pendingCoupon=null;
    if (focusBefore?.isConnected) focusBefore.focus({preventScroll:true});
    else content.querySelector('h1')?.focus({preventScroll:true});
    focusBefore=null;
  });
  function ask(next) {
    const m=D.math();
    gate={next,m,digits:'',wrong:false};
    modal('gate','保護者チェック','<p class="muted">答えを数字で入力してください。</p><div class="math"><div class="math-equation" aria-label="'+esc(m.text)+' は？">'+esc(m.text)+' ＝</div><output class="math-output" id="math-output" aria-live="polite">?</output></div><div id="math-message" class="form-note" role="status"></div><div class="keypad" aria-label="数字キーボード">'+[7,8,9,4,5,6,1,2,3,'⌫',0,'OK'].map(x=>act('key',String(x),'key'+(x==='OK'?' key-confirm':''),String(x))).join('')+'</div>');
  }
  function keypad(key) {
    if (mode!=='gate' || !gate) return;
    if (key==='OK') {
      if (gate.digits!=='' && Number(gate.digits)===gate.m.answer) { const allow=gate.next; gate=null; allow();return; }
      gate.digits='';
      dialogContent.querySelector('#math-message').textContent='答えが違います。もう一度入力してください。';
    } else {
      if (key==='⌫') gate.digits=gate.digits.slice(0,-1);
      else if (/^[0-9]$/.test(key) && gate.digits.length<3) gate.digits+=key;
      dialogContent.querySelector('#math-message').textContent='';
    }
    dialogContent.querySelector('#math-output').textContent=gate.digits || '?';
  }
  function parentPanel(){
    const p=profile();
    modal('parent','保護者メニュー','<div class="parent-list">'+(p?act('edit-open',picture('settings.svg')+' '+esc(D.profileName(state,p))+'の設定','button secondary'):act('first','＋ カードを作る','button secondary'))+act('add-open','＋ きょうだいのカードを作る','button secondary')+act('spent-list','つかったごほうび券の履歴','button secondary')+act('sync-open','複数端末で同期（上級者向け）','button secondary')+act('device-open',picture('settings.svg')+' この端末の設定','button secondary')+act('custom','カスタムスタンプ','button secondary')+act('backup','↓ バックアップを保存','button secondary')+act('restore','↑ バックアップを復元','button secondary')+act('install','＋ ホーム画面への追加方法','button secondary')+act('help','？　使い方と同期の案内','button secondary')+'</div><p class="muted small">同期は任意です。バックアップには記録とカスタムスタンプが含まれます。</p>');
  }
  function options(labels,value){
    return Object.keys(labels).map(k=>'<option value="'+esc(k)+'"'+(String(k)===String(value)?' selected':'')+'>'+esc(labels[k])+'</option>').join('');
  }
  function goalOptions(current,gold=false){
    const choices=Object.fromEntries((gold?[1,3,...D.goalChoices]:D.goalChoices).map(n=>[n,n+'こ']));
    if(!D.goalChoices.includes(current)&&![1,3].includes(current))choices[current]=current+'こ（いまの設定）';
    return options(choices,current);
  }
  function stampName(key) {
    return D.presets[key]?.name || state.stamps.find(t=>t.id===key)?.name || 'ほし';
  }
  const activeArt=()=>state.stamps.filter(t=>!t.archived);
  const shapes=['hearts','stars','crown','car','snow','cat','rabbit','bow','plane','trex','triceratops','longneck','smile','hanamaru','butterfly'].map(k=>'asobi_shape_'+k);
  const colors=Object.keys(D.presets).filter(k=>D.presets[k].group==='illustration');
  const inkPalette={red:'#ff243e',blue:'#0089f5',yellow:'#ed9b00',green:'#00ac57',pink:'#ff308b',purple:'#913cff',orange:'#ff6500'};
  const phrases=["できたね", "やったね", "すごい！", "じょうず", "はなまる", "えらいね", "すばらしい", "すてき！", "がんばったね", "だいすき", "よくできました", "ばっちり", "さいこう！", "おみごと！", "さすが！", "いいね！", "やったー！", "すごいね！", "よくがんばった", "えらかったね", "うれしいな", "にじゅうまる", "おおはなまる", "すてきだね", "かっこいい", "すごいぞ！", "だいせいこう", "ばっちぐー", "キラキラ！", "グッジョブ！"];
  const previews=new Map();
  function setInk(panel,ink){
    panel.dataset.ink=ink;
    panel.querySelectorAll('.shape-choices .gold-imprint').forEach(wrap=>metal(wrap,inkPalette[ink]));
    panel.querySelector('.shape-choices').style.setProperty('--stamp-ink',inkPalette[ink]);
    panel.querySelectorAll('[data-act=ink]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.id===ink)));
  }
  function chooseStamp(profileId,kind){
    const gold=kind==='restyle'?selectedMark.pile==='gold':D.points(profile(),kind).gold>0;
    const ink=cardColor(profile().color);
    const groups=[['カスタム',activeArt().reverse().map(t=>t.id)],['カラー',colors],['かたち',shapes]];
    const swatches=Object.keys(inkPalette).map(k=>'<button type="button" data-act="ink" data-id="'+k+'" aria-label="'+esc(D.cardColors[k])+'"></button>').join('');
    const sections=groups.filter(([,ids])=>ids.length).map(([name,ids])=>
      '<section class="'+(ids===shapes?'shape-choices':'picture-choices')+'"><div class="picker-head"><h3>'+name+'</h3>'+
      (ids===shapes?'<div class="ink-picker" role="group" aria-label="いろ">'+swatches+'</div>':'')+
      '</div><div class="art-grid">'+ids.map(id=>
        '<button type="button" data-act="choose-art" data-id="'+esc(id)+'" aria-label="'+esc(stampName(id))+'">'+stampIcon(id)+'</button>').join('')+'</div></section>').join('');
    modal('choose',gold&&kind==='poo'?'うんちの スタンプを えらぼう':'スタンプを えらぼう','<div id="pick-once" data-profile="'+esc(profileId)+'" data-kind="'+esc(kind)+'">'+sections+'</div>'+act('change-kind','もどる','button secondary full'));
    const panel=dialogContent.querySelector('#pick-once');
    panel.querySelectorAll('[data-act=ink]').forEach(btn=>btn.style.setProperty('--ink',inkPalette[btn.dataset.id]));
    setInk(panel,ink);
    previews.clear();
    const last=D.lastEvent(state,profileId)?.print;
    const previous=last&&(last.phrase??last.seed%6);
    let bag=[];
    function nextPhrase(){
      if(!bag.length){
        bag=phrases.map((_,i)=>i).filter(i=>i!==previous);
        for(let i=bag.length-1;i>0;i--){
          const j=Math.floor(Math.random()*(i+1));
          [bag[i],bag[j]]=[bag[j],bag[i]];
        }
        if(previous!==undefined)bag.unshift(previous);
      }
      return bag.pop();
    }
    panel.querySelectorAll('[data-act=choose-art]').forEach(btn=>{
      const seed=crypto.getRandomValues(new Uint32Array(1))[0];
      const phrase=nextPhrase();
      previews.set(btn.dataset.id,{seed,phrase});
      inkPrint(btn.firstElementChild,0,{seed,phrase},{gold});
      if(profile().praise!==false)btn.setAttribute('aria-label',stampName(btn.dataset.id)+' '+phrases[phrase]);
    });
  }
  function customPanel(){
    const list=activeArt();
    const tiles=list.map(t=>'<li>'+stampIcon(t.id)+'<strong>'+esc(t.name)+'</strong>'+act('remove-art','削除','mini-button danger',t.id)+'</li>').join('');
    modal('custom','カスタムスタンプ','<p>登録数 '+list.length+' / 120枚</p>'+
      act('photos','写真・画像から追加','button primary full')+'<p class="muted small">複数枚選べます。名前は自動で付きます。</p>'+act('import-stamps','JSONから追加','button secondary full')+
      (tiles?act('export-art','絵柄をJSONで保存','button secondary full'):'')+
      imageRequestUI()+'<details class="form-detail"><summary>JSONの作り方・AIへの依頼文</summary><div class="detail-body">画像から直接登録する場合は変換不要です。JSONを作る場合は、画像と下の依頼文をChatGPTなどのAIに渡し、受け取ったファイルを「JSONから追加」で選んでください。<textarea id="stamp-prompt" readonly aria-label="AIへの依頼文">添付画像を1枚ずつ、長辺256px以内の透過PNGに変換し、次の形式のJSONファイルを作ってください。例 [{"name":"りんご","value":"data:image/png;base64,……"}]。nameは画像に合う重複しないひらがな60文字以内。valueには省略せず実際の画像データをBase64で入れてください。外部URLは使わず、ダウンロードできるファイルで渡してください。</textarea>'+act('copy-prompt','依頼文をコピー','button secondary full')+'<span id="copy-status" role="status"></span><p>PNG・JPEG・WebPの画像データURLに対応。JSONは約67MBまでです。同じ名前は登録できません。</p></div></details>'+
      (tiles?'<ul class="custom-list">'+tiles+'</ul>':'<p>まだ登録されていません。</p>')+act('custom-back','保護者メニューに戻る','button secondary full'));
    fillArtRequest();
    dialogContent.querySelector('#art-subject').addEventListener('input',fillArtRequest);
    dialogContent.querySelector('#art-look').addEventListener('change',fillArtRequest);
    dialogContent.querySelectorAll('.custom-list img').forEach(img=>matchInk(img,null));
  }
  // Choose an actual ink sample from the dominant readable color cluster.
function trimmedStamp(image){
  const w=image.naturalWidth,h=image.naturalHeight;
  if(!w||!h)return image;
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d');
  ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,w,h).data;
  let l=w,r=-1,t=h,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(data[(y*w+x)*4+3]<18)continue;
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  if(r<l)return image;
  const pad=Math.ceil(Math.max(r-l,b-t)*.02)+1;
  c.width=r-l+1+2*pad;c.height=b-t+1+2*pad;
  ctx.drawImage(image,pad-l,pad-t);
  return c;
}
  const inkColors=new Map(),views=new Map();
  function matchInk(img,words,ornament){
    function setColor(color){
      if(words)words.style.color=color;
      if(ornament){ornament.style.setProperty('--stamp-ink',color);metal(ornament,color);}
    }
    function apply(){
      const key=img.src;
      try{
        let source=img;
        if(key.startsWith('data:')){
          if(!views.has(key)){
            if(views.size>=120)views.clear();
            views.set(key,trimmedStamp(img));
          }
          source=views.get(key);
          if(source.toDataURL){
            source.url??=source.toDataURL();
            img.src=source.url;
          }
        }
        // Follow the cropped custom image as well as built-in transparent artwork.
        if(ornament && typeof img.src==='string'){
          img.parentElement.style.setProperty('--art-mask','url('+JSON.stringify(img.src)+')');
        }
        if(!words&&!ornament)return;
        if(!inkColors.has(key)){
          const canvas=document.createElement('canvas');
          canvas.width=canvas.height=56;
          const ctx=canvas.getContext('2d');
          ctx.drawImage(source,0,0,56,56);
          const pixels=ctx.getImageData(0,0,56,56).data, bins=new Map();
          for(let i=0;i<pixels.length;i+=4){
            if(pixels[i+3]<180)continue;
            const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
            const light=.213*r+.715*g+.072*b;
            if(Math.min(r,g,b)>238)continue;
            const bin=(r>>5)*64+(g>>5)*8+(b>>5);
            const item=bins.get(bin)||{score:0,color:'rgb('+r+','+g+','+b+')'};
            item.score+=(1+(Math.max(r,g,b)-Math.min(r,g,b))/42)*(light>212 ? .55 : 1);
            bins.set(bin,item);
          }
          if(inkColors.size>=150)inkColors.clear();
          inkColors.set(key,[...bins.values()].sort((a,b)=>b.score-a.score)[0]?.color||'#36313f');
        }
        setColor(inkColors.get(key));
      }catch{setColor('#36313f');}
    }
    if(img.complete&&img.naturalWidth)apply();else img.addEventListener('load',apply,{once:true});
  }
  function refreshProfileOptions() {
    const form=dialogContent.querySelector('#profile-form');
    if (!form) return;
    const poo=form.elements.poo.value, count=form.elements.sit.checked?2:1;
    const gold=poo==='gold', goldPart=form.querySelector('#gold-settings');
    goldPart.hidden=!gold;
    const explanation=form.querySelector('#poo-bonus-note');
    explanation.textContent=gold?'上のカードはおしっこ（'+count+'個）とその他（1個）、下はうんち（1個）です。座れたをオンにすると上のカードから押せます。':'通常カードに、おしっこは'+count+'個、うんちは'+(count+1)+'個押します。';
    for (const part of ['reward','goldReward']) {
      const fields=form.querySelector('[data-reward-inputs="'+part+'"]');
      const on=form.elements[part+'Enabled'].value==='yes';
      fields.hidden=!on;
      fields.querySelector('input').required=on && (part==='reward'||gold);
    }
  }
  function colorPicker(color){
    return '<fieldset class="theme-picker"><legend>カードの色</legend><div class="theme-options">'+Object.entries(D.cardColors).map(([value,name])=>'<label class="theme-option"><input type="radio" name="color" value="'+value+'"'+(value===color?' checked':'')+' required><span class="theme-label"><span class="theme-swatch" data-palette="'+value+'" aria-hidden="true"></span>'+name+'</span></label>').join('')+'</div></fieldset>';
  }
  function devicePanel(){
    modal('device','この端末の設定','<form id="device-form" class="card-form"><label class="check"><input type="checkbox" name="stampCheck"'+(stampCheck?' checked':'')+'><span>スタンプを押すときに保護者確認をする</span></label><p class="muted">お子さんだけでスタンプを押せないように、かんたんな計算問題を表示します。この端末の全カードに共通です。</p><button type="submit" class="button primary full">保存する</button></form><div class="reset-tools">'+act('backup','バックアップを保存','button secondary full')+act('clear-start','この端末のデータを全クリア','text-button danger')+'</div>');
  }
  function compose(id,nextPile='',celebration='') {
    const p=id?D.fetchProfile(state,id):D.defaults();
    function rewardRow(key,legend) {
      const reward=p[key], on=p[key+'Enabled']!==false;
      const names=Object.fromEntries(Object.entries(D.rewardTypes).map(([k,t])=>[k,t.name]));
      const opts=[['yes','あり'],['no','なし']].map(([v,label])=>'<label><input type="radio" name="'+key+'Enabled" value="'+v+'"'+((v==='yes')===on?' checked':'')+'><span>'+label+'</span></label>').join('');
      return '<fieldset class="settings-part reward-settings"><legend>'+legend+'</legend><div class="reward-choice">'+opts+'</div><div class="form-pair reward-inputs" data-reward-inputs="'+key+'"'+(on?'':' hidden')+'><label><span>券の絵柄</span><span class="reward-preview">'+rewardIcon(reward.type)+'<select name="'+key+'Type">'+options(names,reward.type)+'</select></span></label><label><span>ごほうびの内容</span><input name="'+key+'Name" value="'+esc(reward.name)+'" maxlength="36" autocomplete="off"></label></div></fieldset>';
    }
    const name='<label><span>お子さんの名前 <small>（任意）</small></span><input name="name" maxlength="24" value="'+esc(p.name)+'" placeholder="ニックネームでも可" autocomplete="off"></label>';
    const goal='<label><span>ゴールまでのスタンプの数</span><select name="goal">'+goalOptions(p.goal)+'</select></label>';
    const score='<details class="form-detail"'+(p.poo==='gold'?' open':'')+'><summary>記録の付け方</summary><div class="detail-body"><label><span>うんちのボーナス</span><select name="poo" aria-describedby="poo-bonus-note">'+options({bonus:'通常カードで、うんちは1個多く',gold:'うんちは専用カードだけ'},p.poo==='gold'?'gold':'bonus')+'</select></label><p id="poo-bonus-note" class="muted small"></p><label class="check"><input type="checkbox" name="sit"'+(p.sit?' checked':'')+'><span>「座れた」も数える<small>オン：座れた1個、おしっこ2個。オフ：おしっこ1個。</small></span></label><fieldset id="gold-settings" class="settings-part gold-settings"'+(p.poo==='gold'?'':' hidden')+'><legend>うんち専用カード</legend><label><span>専用カードのゴールまでの数</span><select name="goldGoal">'+goalOptions(p.goldGoal,true)+'</select></label>'+rewardRow('goldReward','専用カードのごほうび')+'</fieldset></div></details>';
    const goalNote=id && (p.cards.normal.marks.length || p.cards.gold.marks.length)?'<p class="muted small">集め始めたカードのゴール変更は、次のカードから有効です。</p>':'';
    const rewardNote=id?'<p class="muted small">ごほうびの変更は、次にゴールしたときから有効です。発行済みの券は変わりません。</p>':'';
    modal('profile',id?'カードの設定':'カードを作る','<form id="profile-form" class="card-form" data-id="'+esc(id||'')+'"><div class="form-pair form-first">'+name+goal+'</div>'+colorPicker(cardColor(p.color))+paperPicker(p,!!id)+'<label class="check"><input type="checkbox" name="praise"'+(p.praise!==false?' checked':'')+'><span>スタンプにほめ言葉をつける</span></label>'+rewardRow('reward','ごほうび')+score+goalNote+rewardNote+'<div class="form-submit"><button type="submit" class="button primary full">'+(id?'保存する':'このカードで始める')+'</button></div></form>');
    if(nextPile){
      const form=dialogContent.querySelector('#profile-form'),gold=nextPile==='gold';
      form.dataset.next=nextPile;
      form.dataset.last=D.lastEvent(state,id)?.id||'';
      const fields=form.querySelector('[data-reward-inputs="'+(gold?'goldReward':'reward')+'"]').closest('fieldset');
      const goalField=form.elements[gold?'goldGoal':'goal'].closest('label');
      const design=form.querySelector('.paper-picker');
      if(!gold)design.querySelector('summary').after(form.querySelector('.theme-picker'));
      const other=document.createElement('details');
      other.className='form-detail';other.innerHTML='<summary>その他の設定</summary>';
      const submit=form.querySelector('.form-submit');
      submit.querySelector('button').textContent='このまま はじめる';
      form.querySelectorAll('details').forEach(el=>el.open=false);
      fields.remove();goalField.remove();submit.remove();
      if(!gold)design.remove();
      for(const node of [...form.children])other.append(node);
      form.append(fields,goalField,...(gold?[]:[design]),other,submit);
      form.insertAdjacentHTML('beforebegin',celebration+'<h3 class="next-title">つぎの'+(gold?' とくべつ':'')+'カード</h3>');
      dialogContent.querySelector('#dialog-title').textContent='おめでとう！';
    }
    dialog.dataset.theme=cardColor(p.color);
    refreshProfileOptions();
  }
  function startPicker(profileId,kind){
    const prepare=()=>chooseStamp(profileId,kind);
    if(stampCheck)ask(prepare);else prepare();
  }
  function recordPanel(profileId, old=null) {
    const p=D.fetchProfile(state,profileId);
    // Corrections must still allow a record to move between cards.
    const allowed=!old&&p.poo==='gold'?(p.sit?['sit','pee','other']:['pee','other']):D.kinds.filter(x=>(x!=='sit'||p.sit||old?.kind==='sit')&&(x!=='both'||old?.kind==='both'));
    const selected=old && allowed.includes(old.kind)?old.kind:null;
    const buttons=allowed.map(k=>{
      const count=old?.kind===k?old:D.points(p,k);
      return '<label class="record-choice"><input type="radio" name="kind" value="'+k+'" required'+(selected===k?' checked':'')+'><span>'+eventIcon(k)+'<strong>'+(k==='sit'&&!old?'すわれた':D.labels[k])+'</strong><small>'+(count.normal?count.normal+'こ':'')+(count.gold?(count.normal?' ＋ ':'')+'とくべつカード 1こ':'')+'</small></span></label>';
    }).join('');
    modal('record',old?'きろくを なおす':'なにが できたかな？','<p class="form-kid">'+esc(D.profileName(state,p))+'の きろく'+(old?'　'+esc(fullDate.format(new Date(old.at))):'')+'</p><form id="record-form" data-profile="'+esc(profileId)+'" data-event="'+esc(old?.id||'')+'"><fieldset><legend class="visually-hidden">記録の種類</legend><div class="record-choices">'+buttons+'</div></fieldset>'+(old?'<button type="submit" class="button primary full">きろくを なおす</button>':'')+'</form>'+(old&&D.lastEvent(state,profileId)?.id===old.id?act('undo-ask','この きろくを とりけす','text-button danger',old.id):'')+(!old&&D.lastEvent(state,profileId)?act('fix-inside','さいごの きろくを なおす','text-button'):'') );
  }
  function prepareStamp(id,kind,stamp,print) {
    const p=profile();
    if (!p || p.id!==id) return;
    const points=D.points(p,kind), pile=points.normal?'normal':points.gold?'gold':null;
    if (!pile) {showToast('この種類は現在の設定では記録できません。',true);return;}
    pendingStamp={profile:id,kind,stamp,print,pile,position:p.cards[pile].marks.length,completed:p.cards[pile].completed};
    clearTimeout(toastTimer);
    toastEl.hidden=true;
    view='card';
    render();
    const target=content.querySelector('[data-act="place-stamp"]');
    if (!target) {pendingStamp=null;render();return;}
    focusBefore=target;
    close();
    target.focus({preventScroll:true});
    revealCell(target);
  }
  function revealCell(cell){
    const r=cell.getBoundingClientRect();
    if(r.top<0||r.bottom>innerHeight)cell.scrollIntoView({block:'nearest',behavior:'instant'});
  }
  // Keep the same grain when reopening a card, without storing image data.
  const grains=new Map();
  // One symmetric crest shared by the live ink masks and exported cards.
  let crest;
  function seal(){
    if(crest)return crest;
    const mask=document.createElement('canvas'),relief=document.createElement('canvas');
    mask.width=mask.height=relief.width=relief.height=400;
    const g=mask.getContext('2d');
    g.scale(2,2);
    for(let side=0;side<2;side++){
      g.fill(new Path2D('M82 182 C31 173 13 124 18 66 Q23 46 12 43 C-1 40 0 67 11 61 C16 58 9 52 9 55 Q10 49 14 53 C9 122 29 182 82 190 Z'));
      for(const [x,y,a,s] of [[18,42,14,1],[15,89,-22,.86],[20,128,-32,1],[36,160,-55,1],[61,181,-70,.82],[18,110,23,.84],[30,146,15,.94],[54,170,0,.83]]){
        g.save();g.translate(x,y);g.rotate(a*Math.PI/180);g.scale(s,s);
        g.fill(new Path2D('M0 0 Q-15 -21 0 -35 Q15 -21 0 0Z'));g.restore();
      }
      g.translate(200,0);g.scale(-1,1);
    }
    g.fill(new Path2D('M79 169 L91 177 L100 161 L109 177 L121 169 L116 190 H84 Z M84 193 H116 V198 H84Z'));
    for(const [x,y] of [[79,168],[100,161],[121,168]]){
      g.beginPath();g.arc(x,y,3.6,0,Math.PI*2);g.fill();
    }
    // Bevel the inside edge only. No shadow on the paper.
    let light;const ctx=relief.getContext('2d');
    for(const [delta,color] of [[4,'#ffffffa0'],[-4,'#35083583']]){
      ctx.globalCompositeOperation='source-over';
      ctx.fillStyle=color;ctx.fillRect(0,0,400,400);
      ctx.globalCompositeOperation='destination-out';
      ctx.drawImage(mask,delta,delta);
      if(delta>0){
        light=document.createElement('canvas');light.width=light.height=400;
        light.getContext('2d').drawImage(relief,0,0);ctx.clearRect(0,0,400,400);
      }
    }
    ctx.globalCompositeOperation='source-over';ctx.drawImage(light,0,0);
    ctx.globalCompositeOperation='destination-in';ctx.drawImage(mask,0,0);
    crest={mask,relief,outline:'url('+mask.toDataURL()+')',bevel:'url('+relief.toDataURL()+')'};
    return crest;
  }
  function reflection(color){
    const [r,g,b]=color.startsWith('#')?color.slice(1).match(/../g).map(n=>parseInt(n,16)):color.match(/\d+/g).map(Number);
    if(Math.max(r,g,b)-Math.min(r,g,b)<28)return '#c5efff';
    if(r>=Math.max(g,b))return g>100?'#ffef57':b>96?'#ffabf6':'#ff939c';
    if(g>=b)return '#62ceff';
    return r>g?'#55c5ff':'#41ffd1';
  }
  const foils=new Map();
  function shimmer(key,tint='#c5efff'){
    key%=2;
    const id=key+tint;
    if(foils.has(id))return foils.get(id);
    const size=96,canvas=document.createElement('canvas');
    canvas.width=canvas.height=size;
    const g=canvas.getContext('2d');
    let n=key+91;
    const random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
    const phase=random()*Math.PI*2;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=(x+.63*y)/size;
      const sheen=.5+.32*Math.sin(11*u+phase)+.18*Math.sin(24*u+phase);
      const facet=random();
      g.fillStyle=facet<.36?'#000':facet>.89?'#fff':tint;
      g.globalAlpha=facet<.36?.27*random():facet>.89?.4+.58*random():.04+sheen*.90*(.25+.75*random());
      g.fillRect(x,y,random()<.26?2:1,1);
    }
    const foil={canvas,texture:'url('+canvas.toDataURL()+')'};
    foils.set(id,foil);
    return foil;
  }
  function metal(wrap,color){
    const tint=reflection(color);
    wrap.dataset.tint=tint;
    wrap.style.setProperty('--mica',shimmer(Number(wrap.dataset.grain),tint).texture);
  }
  // [left, top, width, height] as percentages of one impression.
  const goldLayout=praise=>praise
    ? {frame:[1,17,98,82],art:[20,24,60,56]}
    : {frame:[1,2,98,96],art:[20,9,60,68]};
  function positionGold(el,[left,top,width,height]){
    Object.assign(el.style,{left:left+'%',top:top+'%',width:width+'%',height:height+'%'});
  }
  function letterPose(index,length){
    const u=length>1?2*index/(length-1)-1:0;
    return {drop:u*u*24,turn:u*14};
  }
  function inkPrint(art,i,print,{gold=false,praise=profile().praise}={}) {
    let seed=i+1;
    for(const ch of art.parentElement.dataset.id||'')seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
    if(print)seed=print.seed;
    const wrap=document.createElement('span');
    wrap.className='imprint';
    if(print?.ink&&D.colorOK(print.ink))wrap.style.setProperty('--stamp-ink',inkPalette[print.ink]);
    art.replaceWith(wrap);
    const edge=document.createElement('span');
    edge.className='ink-edge';
    // The ornament shares the art's rotation, fibres and ink gaps.
    if(gold){
      wrap.classList.add('gold-imprint');
      const layout=goldLayout(praise!==false);
      const scroll=document.createElement('span');
      scroll.className='stamp-scroll';
      scroll.setAttribute('aria-hidden','true');
      positionGold(scroll,layout.frame);
      positionGold(edge,layout.art);
      wrap.append(scroll);
    }
    edge.append(art);
    wrap.append(edge);
    if(praise!==false){
      const phrase=phrases[print?.phrase??seed%6];
      wrap.classList.add('praised');
      const words=document.createElement('span');
      words.className='words';
      words.style.fontSize=(gold?Math.min(18,77/phrase.length):Math.min(20,84/phrase.length))+'cqw';
      for(const ch of phrase){
        const letter=document.createElement('span');
        const {drop,turn}=letterPose(words.childElementCount,phrase.length);
        letter.style.transform='translateY('+drop+'%) rotate('+turn+'deg)';
        letter.textContent=ch;
        words.append(letter);
      }
      wrap.append(words);
    }

    wrap.style.transform='rotate('+(seed%11-5)+'deg)';
    const key=seed%16;
    if(!grains.has(key)){
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=128;
      const ctx=canvas.getContext('2d');
      if(!ctx)return;
      ctx.fillRect(0,0,128,128);
      let n=key+1;
      const random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
      // Full-strength ink with sparse, completely unprinted flecks.
      for(let j=0;j<360;j++){
        const size=random()<.13?2:1;
        ctx.clearRect(Math.floor(random()*128),Math.floor(random()*128),size,size);
      }
      grains.set(key,{canvas,mask:'url('+canvas.toDataURL()+')'});
    }
    wrap.dataset.grain=key;
    if(gold){
      wrap.style.setProperty('--crest',seal().outline);
      wrap.style.setProperty('--bevel',seal().bevel);
      metal(wrap,inkPalette[print?.ink]||inkPalette[cardColor(profile().color)]);
    }
    if(art.tagName==='IMG')matchInk(art,wrap.querySelector('.words'),gold?wrap:null);
    wrap.style.setProperty('--grain',grains.get(key).mask);
  }
  let audio;
  function prepareSound(){
    try{
      audio??=new AudioContext();
      if(audio.state==='suspended')audio.resume().catch(()=>{});
    }catch{}
  }
  function tearSound(){
    if(audio?.state!=='running')return;
    const b=audio.createBuffer(1,Math.floor(audio.sampleRate*2),audio.sampleRate);
    const samples=b.getChannelData(0);
    for(let i=0;i<samples.length;i++){
      const t=i/audio.sampleRate;
      samples[i]=(Math.random()-.5)*.14*(1-.45*t/2)*(.2+.8*Math.pow(Math.cos(75*t),6));
    }
    const source=audio.createBufferSource(), filter=audio.createBiquadFilter();
    filter.type='bandpass';filter.frequency.value=2600;
    source.buffer=b;source.connect(filter).connect(audio.destination);source.start();
  }
  async function tearTicket(t){
    const shell=dialogContent.querySelector('.redeem-preview .ticket-shell');
    const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
    try{
      if(!shell||reduce)return;
      const stub=shell.querySelector('.ticket-counterfoil');
      const ticket=shell.querySelector('.ticket');
      const flap=stub.cloneNode(true);
      flap.className='ticket-stub';flap.removeAttribute('data-act');
      shell.append(flap);

      const width=stub.offsetWidth;
      ticket.classList.add('cutting');
      dialogContent.querySelector('.button[data-act=use-confirm]').textContent='きりとりちゅう…';
      tearSound();
      const start=performance.now();
      await new Promise(done=>{
        function draw(now){
          const f=Math.min(1,Math.max(0,(now-start)/2000));
          const y=100*f;
          ticket.style.clipPath='polygon(0 0,calc(100% - '+width+'px) 0,calc(100% - '+width+'px) '+y+'%,100% '+y+'%,100% 100%,0 100%)';
          stub.style.clipPath='inset('+y+'% 0 0 0)';
          flap.style.clipPath='inset(0 0 '+(100-y)+'% 0)';
          flap.style.transformOrigin='0 '+y+'%';
          flap.style.transform='rotate('+(8+Math.sin(f*30))+'deg)';
          if(f<1)requestAnimationFrame(draw);else done();
        }
        requestAnimationFrame(draw);
      });
      await flap.animate([{transform:'rotate(8deg)',opacity:1},{transform:'translate(12px,30px) rotate(15deg)',opacity:1},{transform:'translate(-24px,120px) rotate(36deg)',opacity:0}],{duration:470,easing:'ease-in',fill:'forwards'}).finished;
    }catch(err){console.warn('Ticket animation skipped',err);}
    finally{
      mode='torn';pendingCoupon=null;
      if(shell){
        shell.querySelectorAll('.ticket-stub,.ticket-counterfoil').forEach(el=>el.remove());
        shell.querySelector('.ticket').style.clipPath='inset(0 var(--stub-width) 0 0)';
        shell.querySelector('.ticket-actions small').textContent='つかった：'+shortDate(t.usedAt);
        shell.querySelector('.used-stamp').style.visibility='visible';
      }
      const button=dialogContent.querySelector('.button[data-act=use-confirm]');
      button.dataset.act='close';button.textContent='とじる';
      dialogContent.querySelector('#dialog-title').textContent='つかったよ！';
      dialogContent.querySelector('.redeem-preview + p').style.visibility='hidden';
    }
  }
  function pop(){
    if(audio?.state!=='running')return;
    const t=audio.currentTime;
    const note=audio.createOscillator(), volume=audio.createGain();
    note.frequency.setValueAtTime(510,t);
    note.frequency.exponentialRampToValueAtTime(145,t+.085);
    volume.gain.setValueAtTime(0,t);
    volume.gain.linearRampToValueAtTime(.15,t+.005);
    volume.gain.exponentialRampToValueAtTime(.001,t+.13);
    note.connect(volume).connect(audio.destination);
    note.start(t);note.stop(t+.14);
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function pressSequence(result){
    const e=result.event;
    // The transaction is complete. Animate on the previous board before showing rewards.
    const tool=document.createElement('div');
    tool.className='pressing';
    tool.setAttribute('aria-hidden','true');
    try{
      const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
      if(!reduced)document.body.append(tool);
      let last;
      for(const pile of ['normal','gold']){
        if(!e[pile])continue;
        const grid=content.querySelector(pile==='gold'?'.gold-card .stamp-grid':'.stamp-card:not(.gold-card) .stamp-grid');
        const card=grid.closest('.stamp-card');

        const prompt=card.querySelector('.stamp-ready');
        if(prompt)prompt.style.visibility='hidden';
        let pos=e.before[pile].marks.length;
        for(let n=0;n<e[pile];n++,pos++){
          if(pos===grid.children.length)break;
          const cell=grid.children[pos];
          revealCell(cell);
          const r=cell.getBoundingClientRect();
          tool.style.width=tool.style.height=r.width+'px';
          const at='translate('+r.left+'px,'+r.top+'px)';
          const from=last||at+' translate(38%,-76px) rotate(18deg)';
          if(!reduced){
            await tool.animate([{transform:from,opacity:last?1:0},{transform:at+' translateY(-32px)',opacity:1,offset:.6},{transform:at+' scale(1.06,.88)',opacity:1}],{duration:last?295:480,fill:'forwards',easing:'ease-in'}).finished;
          }
          pop();
          cell.classList.remove('next','stamp-target','empty');
          cell.classList.add('filled');
          cell.dataset.id=e.id;
          cell.innerHTML=stampIcon(e.stamp);
          inkPrint(cell.firstElementChild,pos,e.print,{gold:pile==='gold'});

          const left=grid.children.length-pos-1;

          await pause(reduced?270:120);
          if(!reduced){
            last=at+' translateY(-55px)';
            await tool.animate([{transform:at+' scale(1.06,.88)'},{transform:last}],{duration:200,fill:'forwards'}).finished;
          }
          if(!left){
            tool.style.visibility='hidden';
            card.classList.add('full-card');
            await pause(1000);
            card.classList.remove('full-card');
            last=null;
            tool.getAnimations().forEach(a=>a.cancel());tool.style.visibility='';
          }
        }
      }
      if(last)await tool.animate([{transform:last,opacity:1},{transform:last+' translate(-20%,-40px) rotate(-14deg)',opacity:0}],{duration:185,fill:'forwards'}).finished;
    }catch(err){console.warn('Stamp animation skipped',err);}
    finally{tool.remove();complete(result);}
  }
  function complete(result) {
    const e=result.event;
    view='card';
    render();
    if (result.finished.length) {
      const tickets=result.made.map(t=>ticketHTML(t,true)).join('');
      if(audio?.state==='running'){
        [523,659,784,1047].forEach((hz,i)=>{
          const note=audio.createOscillator(),gain=audio.createGain(),time=audio.currentTime+i*.12;
          note.frequency.value=hz;gain.gain.setValueAtTime(.08,time);
          gain.gain.exponentialRampToValueAtTime(.001,time+.45);
          note.connect(gain).connect(audio.destination);note.start(time);note.stop(time+.46);
        });
      }
      const partyProfile=profile();
      const cardName=result.finished.length===2?'ふたつの カード':result.finished[0]==='gold'?'うんちの とくべつカード':'カード';
      const rewards=tickets?'<p class="party-copy">ごほうびけんを もらったよ！</p><div class="arrival">'+tickets+'</div>':'';
      compose(partyProfile.id,result.finished[0],'<div class="confetti'+(result.finished.includes('gold')?' golden':'')+'" aria-hidden="true">'+'<i></i>'.repeat(12)+'</div><div class="party"  aria-hidden="true"><span class="party-confetti">'+picture('balloons.webp')+picture('gift.webp')+'</span></div><p class="party-copy">'+cardName+'が いっぱいに なったよ！</p>'+rewards+(tickets?act('see-wallet','ごほうびけんを みる','text-button'):''));
      dialog.querySelectorAll('.confetti i').forEach((bit,i)=>{
        bit.style.left=(i*8+4)+'%';bit.style.animationDelay=(i%5)*.13+'s';
      });
    } else {
      close();
      showToast('できた！ '+(e.normal?e.normal+'こ':'')+(e.gold?(e.normal?' ＋ ':'')+'うんちカード '+e.gold+'こ':'')+' おしたよ');
    }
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
  async function normalizeArt({name,value,file}) {
    let blob=file;
    if(!file){
    const comma=value.indexOf(',');
    const bytes=Uint8Array.from(atob(value.slice(comma+1)), c=>c.charCodeAt(0));
    blob=new Blob([bytes],{type:value.slice(5,value.indexOf(';'))});
    }else{
      if(!file.size||file.size>32*1024*1024)throw Error('画像は1枚約33MBまでです。');
      const head=new Uint8Array(await file.slice(0,32).arrayBuffer());
      const sig=(i,s)=>[...s].every((ch,j)=>head[i+j]===ch.charCodeAt(0));
      if(!(sig(0,'\x89PNG\r\n\x1a\n')||sig(0,'\xff\xd8\xff')||sig(0,'RIFF')&&sig(8,'WEBP')||sig(0,'GIF87a')||sig(0,'GIF89a')||sig(4,'ftyp')&&['heic','heix','mif1','avif'].some(t=>sig(8,t))))throw Error('画像形式を確認してください。PNG・JPEG・WebPがおすすめです。');
    }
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
  async function importArt(file,photos=null) {
    if (!file||mode!=='custom') return;
    let list;
    try {
      let source;
      if(photos){
        const names=new Set(activeArt().map(t=>t.name.toLowerCase()));
        let n=0;
        source=photos.map(file=>{
          let name;
          do{name='Photo '+String(++n).padStart(3,'0');}while(names.has(name.toLowerCase()));
          return {file,name};
        });
      }else{
        if(file.size>D.max.cardFile)throw Error('JSONの上限は約67MBです。');
        source=D.parseCardSource(await file.text());
      }
      if(source.length+activeArt().length>D.max.stamps)throw Error('登録できるのは合計120枚までです。');
      if(mode!=='custom')return;
      modal('read-stamps','画像を確認しています','<p class="muted" role="status">'+source.length+'枚を読み込みます。</p>');
      list=[];
      for (const image of source) list.push(await normalizeArt(image));
      if (mode!=='read-stamps') return;
      await changed(s=>D.addStamps(s,list),()=>{
        customPanel();showToast(list.length+'枚のスタンプを追加しました。');
      });
    } catch(e) { if (mode==='read-stamps') customPanel();showToast(e instanceof SyntaxError?'JSONの形式を確認してください。':e.message||'画像を読み込めませんでした。',true); }
  }
  let restoreData=null;
  async function inspectBackup(file) {
    if (!file) return;
    try {
      if (file.size>D.max.backupFile) throw Error('バックアップが大きすぎます。');
      restoreData=D.decode(await file.text());
      const data=restoreData.data;
      const counters=data.profiles.length+'人、記録 '+data.events.length+'件、券 '+data.coupons.length+'枚';
      modal('restore-verify','バックアップを復元する？','<p>保存日時：'+shortDate(restoreData.at)+'</p><p>'+counters+'</p><p><strong>いまのカードや記録は、すべてこのデータに置き換わります。</strong> 残したい場合は先にバックアップを保存してください。</p>'+act('restore-backup-first','現在のデータを先に保存','button secondary full')+act('restore-confirm','データを置き換えて復元','button primary full'));
    } catch(e){restoreData=null;showToast(e.message || 'バックアップを読めませんでした。',true);}
  }
  const cloud=window.createCardSync({
    read:()=>state,blocked:()=>working||!!pendingStamp||(dialog.open&&mode!=='sync'),
    replace:async(data,source)=>{
      working=true;
      try{
        await writeDB(current=>{
          if(JSON.stringify(current)!==JSON.stringify(D.sanitizeState(source)))throw Error('別の画面で変更されました。開き直してください。');
          return {replacement:data};
        });
        view='card';render();
      }finally{working=false;}
    },
    open:modal,button:act,backup:saveBackup,notice:showToast
  });
  let selectedMark;
  function markMenu(){
    const {slots,index}=selectedMark;
    const e=state.events.find(x=>x.id===slots[index].id);
    if(!e)return;
    modal('stamp-detail','スタンプの きろく','<p class="use-title">'+eventIcon(e.kind)+esc(D.labels[e.kind])+'</p><p>'+esc(fullDate.format(new Date(e.at)))+'</p>'+
      act('edit-mark','スタンプを かえる','button primary full')+
      (slots.filter(x=>x.id).length>1?act('swap-mark','ばしょを いれかえる','button secondary full'):'')+
      act('close','とじる','text-button'));
  }
  function swapMenu(){
    const {slots,index}=selectedMark;
    modal('swap-mark','どれと いれかえる？','<div class="art-grid swap-grid">'+slots.map((x,i)=>
      '<button type="button" data-act="swap-to" data-id="'+i+'" aria-label="'+(i+1)+'ばん"'+(i===index||!x.id?' disabled':'')+'>'+stampIcon(x.stamp)+'</button>').join('')+'</div>'+act('mark-back','もどる','button secondary full'));
    dialogContent.querySelectorAll('.swap-grid button').forEach((b,i)=>inkPrint(b.firstElementChild,i,slots[i].print,{gold:selectedMark.pile==='gold'}));
  }
  function updateMark(change){
    changed(s=>D.editMark(s,selectedMark,change),()=>{
      close();showToast(typeof change==='number'?'いれかえたよ！':'かえたよ！');
    });
  }
  function action(a,id,node) {
    if (working || !ready) return;
    const p=profile();
    if(a.startsWith('sync-')){
      if(mode==='sync'||a==='sync-open'&&(!p||mode==='parent'))cloud.action(a.slice(5));
      return;
    }
    switch(a){
      case 'storage':
        modal('storage','データの保存について','<p>通常はこのブラウザ内だけに保存します。同期を設定した場合のみ、記録と画像を指定の Firebase に送り、本人の別端末や許可した家族と共有します。</p><p>ホーム画面から使う場合は先に追加して、そこから記録を始めてください。別のブラウザでは元の記録は表示されません。</p><p>サイトデータを消すと記録が失われることがあります。定期的に、また機種変更の前に保護者メニューでバックアップを保存してください。</p>'+act('close','とじる','button primary full'));break;
      case 'spent-list':
        if(p&&mode==='parent')modal('spent-list','つかったごほうび券',D.couponsForProfile(state,p.id).filter(t=>t.usedAt).reverse().map(t=>ticketHTML(t)).join('')||'<p>まだありません。</p>');break;
      case 'see-wallet': close();view='wallet';render();break;
      case 'close': close(); break;
      case 'key': keypad(id); break;
      case 'ink': {
        const panel=dialogContent.querySelector('#pick-once');
        if(mode==='choose'&&panel&&D.colorOK(id))setInk(panel,id);
        break;
      }
      case 'choose-art': {
        const panel=dialogContent.querySelector('#pick-once');
        if(mode!=='choose'||!p||p.id!==panel?.dataset.profile)break;
        if(!shapes.includes(id)&&!colors.includes(id)&&!activeArt().some(t=>t.id===id))break;
        if(!previews.has(id))break;
        const print={...previews.get(id)};
        if(shapes.includes(id))print.ink=panel.dataset.ink;
        if(panel.dataset.kind==='restyle')updateMark({stamp:id,print});
        else prepareStamp(p.id,panel.dataset.kind,id,print);
        break;
      }
      case 'change-kind':
        if(mode==='choose'&&p){
          const kind=dialogContent.querySelector('#pick-once').dataset.kind;
          if(kind==='restyle')markMenu();
          else if(p.poo==='gold'&&kind==='poo')close();
          else recordPanel(p.id);
        }
        break;
      case 'custom': if(mode==='parent'||mode==='remove-art')customPanel();break;
      case 'custom-back': if(mode==='custom')parentPanel();break;
      case 'remove-art': {
        const t=activeArt().find(t=>t.id===id);
        if(mode==='custom'&&t)modal('remove-art','スタンプを削除しますか？','<p>'+esc(t.name)+'を全員の選択一覧から外します。押した記録に必要な画像は端末とバックアップに残ります。</p>'+act('delete-art','削除する','button primary full',id)+act('custom','戻る','button secondary full'));
        break;
      }
      case 'delete-art': if(mode==='remove-art')changed(s=>D.removeStamp(s,id),customPanel);break;
      case 'parent': if(pendingStamp){pendingStamp=null;render();}ask(parentPanel);break;
      case 'first': compose(null);break;
      case 'add': if(pendingStamp){pendingStamp=null;render();}ask(()=>compose(null));break;
      case 'add-open': compose(null);break;
      case 'edit-open': if (p) compose(p.id);break;
      case 'device-open': if(mode==='parent')devicePanel();break;
      case 'view': if (['card','wallet','history'].includes(id)){pendingStamp=null;view=id;render();content.querySelector('[aria-current="page"]')?.focus({preventScroll:true});}break;
      case 'pick-profile':
        if (p && p.id!==id) {
          const wallet=view==='wallet'?content.querySelector('.wallet-panel'):null;
          if(wallet){wallet.hidden=true;content.setAttribute('aria-busy','true');}
          else view='card';
          pendingStamp=null;
          changed(s=>{D.fetchProfile(s,id);s.active=id;},
            ()=>content.querySelector('[data-act="pick-profile"][aria-pressed="true"]')?.focus({preventScroll:true}),
            ()=>{if(wallet)wallet.hidden=false;content.setAttribute('aria-busy','false');});
        }
        break;
      case 'stamp':
        if(!p||pendingStamp||view!=='card'||dialog.open)break;
        if(id==='gold'&&p.poo==='gold')startPicker(p.id,'poo');
        else if(id==='normal')recordPanel(p.id);
        break;
      case 'cancel-stamp':
        if(pendingStamp){
          const pile=pendingStamp.pile;
          pendingStamp=null;render();
          const main=content.querySelector('[data-act="stamp"][data-id="'+pile+'"]');
          main?.focus({preventScroll:true});

        }
        break;
      case 'place-stamp': {
        const q=pendingStamp;
        if(!q || !p || q.profile!==p.id || q.pile!==id)break;
        pendingStamp=null;
        const target=content.querySelector('[data-act="place-stamp"]');
        if(target)target.disabled=true;
        prepareSound();
        changed(s=>{
          const latest=s.profiles.find(x=>x.id===q.profile);
          const c=latest?.cards[q.pile];
          if(s.active!==q.profile || !c || c.marks.length!==q.position || c.completed!==q.completed || !D.points(latest,q.kind)[q.pile])
            throw Error('カードが変わりました。開き直してから、もう一度おしてください。');
          if(!Object.hasOwn(D.presets,q.stamp)&&!s.stamps.some(t=>t.id===q.stamp&&!t.archived))throw Error('絵柄を選び直してください。');
          return D.record(s,q.profile,q.kind,false,{stamp:q.stamp,print:q.print});
        },pressSequence,render);
        break;
      }
      case 'help': guide(mode==='parent'?'sync':view);break;
      case 'guide-topic': if(mode==='guide')guide(id);break;
      case 'guide-next': case 'guide-prev':
        if(mode==='guide')guide(id,Number(dialogContent.querySelector('.guide-page').dataset.step)+(a==='guide-next'?1:-1));
        break;
      case 'album': if(p&&view==='history'){albumKind='all';showCovers(p);}break;
      case 'album-filter': if(p&&mode==='covers'&&['all','normal','gold'].includes(id)){albumKind=id;showCovers(p);}break;
      case 'album-page': if(p&&mode==='covers')showCovers(p,Number(id));break;
      case 'album-back': if(p&&mode==='album')showCovers(p,Math.floor(Number(id)/albumSize));break;
      case 'album-detail': if(p&&view==='history')showAlbum(p,Number(id));break;
      case 'album-save': if(p&&mode==='album')saveCard(p,Number(id));break;
      case 'more-history': if(view==='history'){historyLimit+=40;render();}break;
      case 'stamp-detail': {
        if(!p||pendingStamp||!node)break;
        const pile=node.dataset.pile,index=Number(node.dataset.index);
        const slots=D.markSlots(state,p.id,pile);
        if(slots[index]?.id!==id)break;
        selectedMark={profile:p.id,pile,index,completed:p.cards[pile].completed,slots};
        markMenu();break;
      }
      case 'edit-mark': if(mode==='stamp-detail')chooseStamp(p.id,'restyle');break;
      case 'swap-mark': if(mode==='stamp-detail')swapMenu();break;
      case 'swap-to': if(mode==='swap-mark')updateMark(Number(id));break;
      case 'mark-back': if(mode==='swap-mark')markMenu();break;
      case 'fix': if(p) ask(()=>{const e=state.events.find(x=>x.profile===p.id&&x.id===id);if(e)recordPanel(p.id,e);else{close();showToast('記録が見つかりません。',true);}});break;
      case 'clear-start': if(cloud.active()){showToast('先に同期設定を解除してください。',true);break;}if(mode==='device')modal('clear-device','この端末のデータを消しますか？','<p>すべてのお子さんのカード、記録、ごほうび券、追加した絵柄、端末設定を削除します。プリセットやアプリは残ります。</p><p><strong>元に戻せません。</strong> 残す場合は、先にバックアップを保存してください。</p>'+act('backup','バックアップを保存','button secondary full')+act('clear-cancel','キャンセル','button secondary full')+act('clear-confirm','削除する（元に戻せません）','button primary full'));break;
      case 'clear-cancel': if(mode==='clear-device')devicePanel();break;
      case 'clear-confirm': if(mode==='clear-device')changed(()=>({replacement:D.stateData(),resetDevice:true}),()=>{stampCheck=false;legacyTheme=undefined;historyLimit=40;restoreData=null;view='card';render();close();showToast('この端末のデータを削除しました。');});break;
      case 'fix-inside': if(p&&mode==='record'){const e=D.lastEvent(state,p.id);if(e)ask(()=>recordPanel(p.id,e));}break;
      case 'undo-ask': if(p&&mode==='record')modal('undo','きろくを とりけす？','<p>さいごに おした スタンプも きえるよ。</p>'+act('undo-confirm','とりけす','button primary full',id));break;
      case 'undo-confirm': if(p&&mode==='undo')changed(s=>D.undo(s,p.id,id),()=>{close();showToast('さいごの きろくを とりけしたよ。');});break;
      case 'use': if(p&&view==='wallet'){
        const t=D.couponsForProfile(state,p.id).find(x=>x.id===id&&!x.usedAt);
        if(!t||p.id!==state.active){close();showToast('この券は使えません。',true);return;}
        pendingCoupon={profile:p.id,id:t.id};
        modal('use','ほんとうに つかう？','<div class="redeem-preview">'+ticketHTML(t,'redeem')+'</div><p class="muted">'+esc(profileLabel(p))+'の ごほうびけん。いちど つかうと なくなるよ。</p>'+act('use-confirm','つかう','button primary full',t.id));
      }break;
      case 'use-confirm': {
        prepareSound();
        const request=pendingCoupon;
        if(p&&mode==='use'&&request?.profile===p.id&&request.id===id)
          changed(s=>{
            if(s.active!==request.profile)throw Error('別のカードに切り替わりました。開き直してから、もう一度ためしてください。');
            return D.redeem(s,request.profile,id);
          },tearTicket);
        break;
      }
      case 'backup': case 'restore-backup-first': saveBackup();break;
      case 'export-art': if (mode==='custom'&&activeArt().length) {saveJSON(JSON.stringify(activeArt().map(({name,value})=>({name,value}))),'toitore-stamp-art.json');showToast('絵柄だけのJSONを作成しました。');}break;
      case 'restore-start': ask(()=>modal('restore-choose','バックアップを読み込む','<p>先に保存しておいたバックアップJSONをえらんでください。</p>'+act('restore','ファイルを選ぶ','button primary full')));break;
      case 'restore': document.querySelector('#backup-input').click();break;
      case 'restore-confirm': if(mode==='restore-verify'&&restoreData) changed(()=>({replacement:restoreData.data}),()=>{restoreData=null;view='card';render();close();showToast('バックアップを復元しました。');});break;
      case 'copy-art-prompt': case 'copy-prompt': {
        const image=a==='copy-art-prompt';
        const box=document.querySelector(image?'#art-request':'#stamp-prompt'),status=document.querySelector(image?'#art-copy-status':'#copy-status');
        if(image&&!dialogContent.querySelector('#art-subject')?.value.trim()){status.textContent='作りたいものを入力してください。';return;}
        if(!box)break;
        const fallback=()=>{box.focus();box.select();status.textContent='依頼文を選択しました。長押ししてコピーしてください。';};
        if(navigator.clipboard)navigator.clipboard.writeText(box.value).then(()=>status.textContent='コピーしました',fallback);
        else fallback();
        break;
      }
      case 'photos': if(mode==='custom')document.querySelector('#photo-input').click();break;
      case 'import-stamps': document.querySelector('#stamp-input').click();break;
      case 'install': modal('install','ホーム画面へ追加','<ol class="install-steps"><li>iPhone・iPadの Safari で、このページを開く。</li><li>共有ボタンから「ホーム画面に追加」を選ぶ。</li><li>「追加」を押して、できたアイコンから開く。</li></ol><p class="muted">Safariでつけた記録を移す場合は、先にバックアップを保存し、ホーム画面版で復元してください。</p>');break;
    }
  }
  document.addEventListener('click',e=>{
    const node=e.target.closest('[data-act]');
    if (!node || node.disabled) return;
    action(node.dataset.act,node.dataset.id,node);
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
      try {const option=f.has('stampCheck');await saveStampCheck(option);stampCheck=option;parentPanel();showToast('端末の設定を保存しました。');}
      catch(err){showToast(err.message||'設定を保存できませんでした。',true);}
      finally {working=false;submit.disabled=false;}
      return;
    }
    if (form.id==='profile-form' && mode==='profile') {
      const poo=String(f.get('poo')), rewardEnabled=f.get('rewardEnabled')==='yes', goldRewardEnabled=f.get('goldRewardEnabled')==='yes';
      const last=state.profiles.find(p=>p.id===form.dataset.id)||D.defaults();
      const reward=(part,required)=>{
        const name=String(f.get(part+'Name')).trim();
        return {type:String(f.get(part+'Type')),name:required?name:(name||last[part].name)};
      };
      const data={pattern:f.get('pattern'),design:f.get('design'),praise:f.has('praise'),name:String(f.get('name')).trim(),sit:f.has('sit'),poo,goal:Number(f.get('goal')),goldGoal:Number(f.get('goldGoal')),color:String(f.get('color')),
        rewardEnabled,goldRewardEnabled,reward:reward('reward',rewardEnabled),goldReward:reward('goldReward',poo==='gold'&&goldRewardEnabled)};
      const id=form.dataset.id||null;
      const pile=form.dataset.next;
      changed(s=>{
        if(pile&&D.lastEvent(s,id)?.id!==form.dataset.last)throw Error('カードが更新されました。設定を開き直してください。');
        D.saveProfile(s,id,{...data,stamp:id?D.fetchProfile(s,id).stamp:D.defaults().stamp});
        if(pile){
          const card=D.fetchProfile(s,id).cards[pile];
          card.goal=pile==='normal'?data.goal:data.goldGoal;
        }
      },async()=>{
        view='card';render();close();
        const count=pile&&profile().cards[pile].marks.length;
        if(count){
          const last=D.lastEvent(state,id);
          const cells=content.querySelectorAll((pile==='gold'?'.gold-card':'.stamp-card:not(.gold-card)')+' .filled');
          cells.forEach(cell=>cell.firstChild.style.visibility='hidden');
          await pressSequence({event:{...last,normal:0,gold:0,[pile]:count,before:{[pile]:{marks:[]}}},finished:[],made:[]});
        }else showToast('カードを保存しました。');
      });
    } else if (form.id==='record-form' && mode==='record') {
      const kind=String(f.get('kind')), id=form.dataset.profile, previous=form.dataset.event;
      if(previous){
        changed(s=>D.correct(s,id,previous,kind,s.events.find(x=>x.id===previous&&x.profile===id)?.diaper===true),
          r=>{if(r.finished.length)complete(r);else{close();showToast('きろくを なおしたよ。');}});
      }else{
        startPicker(id,kind);
      }
    }
  });
  document.addEventListener('change',e=>{
    const input=e.target;
    if(input.id==='photo-input'){const files=Array.from(input.files);input.value='';if(files.length)importArt(files[0],files);return;}
    if(input.id==='stamp-input'){const file=input.files?.[0];input.value='';importArt(file);return;}
    if(input.id==='backup-input'){const file=input.files?.[0];input.value='';inspectBackup(file);return;}
    if(mode==='profile' && input.name==='color')dialog.dataset.theme=dialogContent.querySelector('.paper-picker').dataset.theme=cardColor(input.value);
    if(mode==='profile' && ['poo','sit','rewardEnabled','goldRewardEnabled'].includes(input.name)) refreshProfileOptions();
    if(mode==='profile' && ['rewardType','goldRewardType'].includes(input.name)){
      const icon=input.closest('.reward-preview')?.querySelector('img');
      if(icon && Object.hasOwn(D.rewardTypes,input.value))icon.src='./picture-icons/'+D.rewardTypes[input.value].art;
    }
    if(input.name==='kind'&&mode==='record'&&!input.form.dataset.event&&input.checked)input.form.requestSubmit();
  });
  (async()=>{
    try {db=await openDB();const {data,options}=await readDB();state=data;stampCheck=options.stampCheck===true;legacyTheme=options.theme;ready=true;render();cloud.start();}
    catch(e){
      content.setAttribute('aria-busy','false');
      content.innerHTML='<section class="panel"><h1>端末の記録を開けません</h1><p>通常のSafariで開き直してください。保存できるようになるまで新しい記録は受けつけません。</p></section>';
    }
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(()=>{});
  })();
})();
