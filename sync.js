'use strict';
// Optional private Firestore project. Nothing external is loaded in local mode.
window.createCardSync=function({read,replace,blocked,open,button,backup,notice}){
 const key='toitore:sync:'+new URL('.',location.href).pathname;
 const D=window.Toitore;
 let cfg,link,auth,A,F,fire,stop,loading,conflict,remote,busy=false,again=false,timer;
 let status='端末保存のみ';
 try{({cfg,link}=JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
 const persist=()=>localStorage.setItem(key,JSON.stringify({cfg,link}));
 const uid=()=>auth?.currentUser?.uid;
 // The authenticated user and the owner of the shared data are distinct.
 const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{20,128}$/.test(id);
 const guest=()=>!!cfg?.familyOwner&&cfg.familyOwner!==uid();
 const target=()=>cfg?.familyOwner||uid();
 let owner,actor;
 const wrongDevice=()=>cfg?.deviceUid&&uid()&&cfg.deviceUid!==uid();
 function bind(){
   if(wrongDevice())throw Error('元の端末と同じ Google アカウントを選んでください。');
   if(!validId(uid())||!validId(target())||link&&(link.uid!==uid()||(link.owner||link.uid)!==target()))throw Error('連携したアカウントを確認してください。');
   actor=uid();owner=target();
 }
 function access(){
   if(!uid()||guest()||!link||link.uid!==uid())throw Error('オーナーのみ設定できます。');
   return F.doc(fire,'stampOwners',uid(),'access','family');
 }
 const doc=id=>{
   if(!owner||owner!==target()||actor!==uid()||! /^(head|p_[a-f0-9-]{36})$/.test(id))throw Error('接続先を確認してください。');
   return F.doc(fire,'stampOwners',owner,'parts',id);
 };
 const rules=()=>`rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function googleUser() {
      return request.auth != null
        && request.auth.token.firebase.sign_in_provider == 'google.com';
    }
    match /stampOwners/{owner} {
      function isOwner() {
        return googleUser() && owner == '${uid()}' && request.auth.uid == owner;
      }
      function inFamily(data) {
        return ('members' in data && request.auth.uid in data.members)
          || ('member' in data && data.member == request.auth.uid);
      }
      match /access/family {
        allow get: if isOwner();
        allow create, update: if isOwner()
          && request.resource.data.keys().hasOnly(['members'])
          && request.resource.data.members is map
          && !(owner in request.resource.data.members);
      }
      match /access/invitation {
        allow get, delete: if isOwner();
        allow create, update: if isOwner()
          && request.resource.data.keys().hasOnly(['code','created'])
          && request.resource.data.created == request.time
          && request.resource.data.code.matches('^[a-f0-9-]{36}$');
        allow update: if googleUser() && owner == '${uid()}'
          && request.auth.uid != owner && request.auth.token.email_verified == true
          && resource.data.keys().hasOnly(['code','created'])
          && request.time < resource.data.created + duration.value(24, 'h')
          && request.resource.data.keys().hasOnly(['proof','applicant','email'])
          && request.resource.data.proof == resource.data.code
          && request.resource.data.applicant == request.auth.uid
          && request.resource.data.email == request.auth.token.email;
      }
      match /parts/{part} {
        allow get, create, update, delete: if isOwner() ||
          (googleUser() && owner == '${uid()}'
           && exists(/databases/$(database)/documents/stampOwners/$(owner)/access/family)
           && inFamily(get(/databases/$(database)/documents/stampOwners/$(owner)/access/family).data));
      }
    }
  }
}`;
 function report(msg){
   status=msg;
   for(const el of document.querySelectorAll('.sync-status')){
     el.textContent=msg;
     el.scrollTop=0;
     el.classList.toggle('sync-warning',/未完了|一時停止|エラー|失敗|確認してください|タイムアウト|できません|無効/.test(msg));
   }
 }
 function failed(e){
   const why=e.code==='permission-denied'?guest()?'オーナーに家族IDの登録とルールの公開を確認してください。':'Firestore のルールと UID を確認してください。':
     '通信・設定を確認して再試行してください。'+(e.code||e.message||'');
   report('同期未完了。端末の記録は残っています。'+why);
 }
 function config(raw){
   const result={};
   for(const k of ['apiKey','projectId','appId','authDomain']){
     const match=raw.match(new RegExp('["\x27]?'+k+'["\x27]?\\s*:\\s*["\x27]([a-zA-Z0-9_.:-]+)["\x27]'));
     if(!match)throw Error('firebaseConfig を確認してください。');
     result[k]=match[1];
   }
   if(!/^[a-z][a-z0-9-]{4,29}$/.test(result.projectId)||result.authDomain!==result.projectId+'.firebaseapp.com')throw Error('標準の authDomain を指定してください。');
   if(raw.includes('familyOwner')){
     const invitation=JSON.parse(raw);
     if(!validId(invitation.familyOwner)||Object.keys(result).some(k=>invitation[k]!==result[k]))throw Error('家族用設定をコピーし直してください。');
     result.familyOwner=invitation.familyOwner;
   }
   if(raw.includes('"deviceUid"')){
     const id=JSON.parse(raw).deviceUid;
     if(!validId(id)||!result.familyOwner)throw Error('自分用設定をコピーし直してください。');
     result.deviceUid=id;
   }
   return result;
 }
 function membersOf(data){
   if(!data)return {};
   if(validId(data.member)&&!data.members)return {[data.member]:'家族'};
   if(!data.members||typeof data.members!=='object'||Array.isArray(data.members)||
      Object.entries(data.members).some(([id,name])=>!validId(id)||typeof name!=='string'))throw Error('家族の登録内容を確認してください。');
   return {...data.members};
 }
 function showMembers(list,members){
   list.replaceChildren();
   if(!Object.keys(members).length)list.textContent='家族は未登録です。';
   for(const [id,name] of Object.entries(members)){
     const row=document.createElement('div');
     const title=document.createElement('p');
     title.textContent=name+' ／ '+id;
     row.append(title);
     for(const [key,text] of [['rename','名前を変更'],['revoke','この人の共有を解除']]){
       const btn=document.createElement('button');
       btn.type='button';btn.className='button secondary full';
       btn.dataset.act='sync-'+key+':'+id;btn.textContent=text;row.append(btn);
     }
     list.append(row);
   }
 }
 const inviteRef=()=>F.doc(fire,'stampOwners',target(),'access','invitation');
 const tokenOK=t=>typeof t==='string'&&/^[a-f0-9-]{36}$/.test(t);
 const inLine=/\bLine\/\d/i.test(navigator.userAgent||'');
 let offer;
 function parseLink(raw){
   const url=new URL(raw,location.href);
   if(url.origin!==location.origin||!url.hash.startsWith('#join=')||url.hash.length>2000)throw Error('招待リンクを確認してください。');
   const data=JSON.parse(atob(url.hash.slice(6).replaceAll('-','+').replaceAll('_','/')));
   const settings=config(JSON.stringify(data));
   if(!settings.familyOwner||!tokenOK(data.code))throw Error('招待リンクが無効です。');
   return {...settings,code:data.code};
 }
 // LINE reads the query string before navigation. Keep the invitation itself
 // in the fragment so it is never sent to the web server.
 function joinURL(invitation){
   const url=new URL('.',location.href);
   url.searchParams.set('openExternalBrowser','1');
   url.hash='join='+btoa(JSON.stringify(invitation)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
   return url.href;
 }
 function browserGuide(next){
   offer=next;
   open('sync','家族からの招待','<div class="sync-box"><p>LINE内では Google ログインが途中で止まることがあります。</p>'+
     button('sync-copy-join','招待リンクをコピー','button primary full')+'<p id="join-feedback" role="status"></p>'+
     '<p>① Safari か Chrome のアドレス欄に貼り付けて開きます。</p>'+
     '<p>② 「招待を受け取る」を押し、自分の Google アカウントでログインします。</p>'+
     '<p>③ 「参加を申請する」を押します。</p>'+
     '<details><summary>ホーム画面のアプリで使う場合</summary><p>コピーしたリンクをアプリの「複数端末で同期」に貼り、「設定を読み込む」を押します。ログイン後に参加を申請してください。</p></details></div>');
 }
 function receive(){
   if(!location.hash.startsWith('#join='))return;
   try{
     const next=parseLink(location.href);
     if(link||cfg&&(target()!==next.familyOwner||cfg.projectId!==next.projectId)){
       notice('設定済みの端末です。連携先は変更していません。');return;
     }
     if(cfg?.code===next.code&&cfg.sent){panel();return;}
     if(inLine){browserGuide(next);return;}
     offer=next;
     open('sync','家族からの招待','<div class="sync-box"><p>接続先　'+next.projectId+'</p><p>家族から直接届いた招待だけを開いてください。参加申請すると Google のメールアドレスと家族IDが相手に届きます。記録の同期は承認後に開始します。</p>'+button('sync-accept','招待を受け取る','button primary full')+'</div>');
   }catch{notice('招待リンクが不完全です。もう一度開いてください。');}
   finally{window.history.replaceState(null,'',location.pathname+location.search);}
 }
 function inviteURL(code){
   return joinURL({...config(JSON.stringify(cfg)),familyOwner:uid(),code});
 }
 function showInvite(data){
   const box=document.querySelector('#invitation');
   if(!box)return;
   box.replaceChildren();
   const note=document.createElement('p');box.append(note);
   function add(key,title){
     const b=document.createElement('button');b.type='button';b.dataset.act='sync-'+key;b.className='button secondary full';b.textContent=title;box.append(b);
   }
   if(!data){note.textContent='現在の招待・申請はありません。';return;}
   if(data.applicant){
     note.textContent='参加申請　'+data.email+'（本人のアドレスか確認してください）';
     add('approve','この人を承認');
   }else if(Date.now()-data.created.toMillis()<86400000){
     note.textContent='招待中です。リンクを本人にだけ送ってください。';
     const field=document.createElement('textarea');field.readOnly=true;field.value=inviteURL(data.code);box.append(field);
     add('copy-link','招待リンクをコピー');
     if(navigator.share)add('share-link','招待リンクを送る');
   }else note.textContent='期限切れです。新しいリンクを作ってください。';
   add('cancel-link',data.applicant?'申請を断る':'招待を取り消す');
 }
 async function manageInvitation(a){
   const acl=access(),ref=inviteRef();
   const current=(await F.getDocFromServer(ref)).data();
   if(a==='inbox'){showInvite(current);report(current?.applicant?'参加申請が届いています。':current?'招待の状況を表示しました。':'現在の招待・申請はありません。');return;}
   if(a==='issue'&&current&&!confirm('前のリンクや未承認の申請を無効にして、新しく招待しますか？'))return;
   if(a!=='issue'&&!current){showInvite(null);return;}
   if(a==='approve'&&(!validId(current.applicant)||!confirm(current.email+' に全員の記録・画像・ごほうび券の閲覧、変更、削除を許可しますか？')))return;
   if(a==='cancel-link'&&!confirm('この招待・申請を取り消しますか？'))return;
   await F.runTransaction(fire,async tx=>{
     const now=(await tx.get(ref)).data();
     if(now?.code!==current?.code||now?.proof!==current?.proof||now?.applicant!==current?.applicant)throw Error('申請を再確認してください。');
     if(a==='issue'){tx.set(ref,{code:crypto.randomUUID(),created:F.serverTimestamp()});return;}
     if(a==='approve'){
       const members=membersOf((await tx.get(acl)).data());
       members[now.applicant]??=now.email;
       tx.set(acl,{members});
     }
     tx.delete(ref);
   });
   showInvite((await F.getDocFromServer(ref)).data());
   if(a==='issue')report('招待リンクを作りました。');
   if(a==='cancel-link')report('招待・申請を取り消しました。');
   if(a==='approve'){
     const list=document.querySelector('#family-list');
     if(list)showMembers(list,membersOf((await F.getDocFromServer(acl)).data()));
     report('承認しました。相手の端末で同期を開始してください。');
   }
 }
 function panel(){
   if(inLine&&!link&&cfg?.code&&!cfg.sent){browserGuide(offer||cfg);return;}
   const btn=(a,t)=>button('sync-'+a,t,'button secondary full');
   const logged=!wrongDevice()&&uid()&&(!link||link.uid===uid());
   const help=!cfg||cfg.code?'': '<p>本人の別端末、または許可した複数の家族と共有できます。同期すると記録・設定・画像をそのプロジェクトに送信します。端末の保護者チェック設定は共有しません。</p>';
   const devices=link?'<details><summary>自分の別端末を追加</summary><p>同じ Google アカウントで使うスマホやタブレット用です。家族の招待・承認やルールの再設定は不要です。</p><ol><li>この端末で「今すぐ同期」を押し、同期済みを確認します。</li><li>下の設定をコピーして、自分の別端末に送ります。</li><li>別端末で「複数端末で同期」を開き、設定を貼って「設定を読み込む」を押します。</li><li>上に表示されたアカウントでログインし、同期を開始します。</li></ol>'+btn('device','自分用設定をコピー')+'</details>':'';
   const setup='<details><summary>自分の2台目以降の設定方法</summary><p>元の端末の「複数端末で同期」→「自分の別端末を追加」→「自分用設定をコピー」で取得した設定を下に貼ります。</p><p>「設定を読み込む」→ 同じ Google アカウントでログイン →「このアカウントで同期を開始」の順です。空の端末には記録が届きます。カードの新規作成や家族の承認は不要です。</p><p>両方に記録がある場合は先にバックアップしてください。記録は自動で合体しません。</p></details><label for="fb-config">自分用設定・招待リンク・firebaseConfig・家族用設定</label><textarea id="fb-config" autocorrect="off" autocapitalize="none" spellcheck="false" placeholder="設定をここに貼り付けてください。秘密鍵は入力しないでください。"></textarea>'+btn('prepare','設定を読み込む')+'<p id="setup-feedback" role="alert"></p><details><summary>設定の入手方法</summary><p>家族は届いた招待リンクを貼ってください。本人の別端末には「自分用設定」を使います。初めてのオーナーは Firebase でウェブアプリを登録し、Google ログインを有効化。承認済みドメインに redapnyanyas.github.io を追加し、Firestore（既定・本番）を作成してください。</p></details>';
   const family=cfg?.deviceUid&&!link?'<p>自分の別端末として接続します。アカウントを確認して同期を開始してください。両方に記録がある場合は先にバックアップしてください。</p>':guest()&&cfg.code&&!link?'<h3>家族として参加</h3>'+(cfg.sent===uid()?'<p>申請済みです。家族の承認後に下の同期開始を押してください。</p>':'<p>表示中のメールアドレスと家族IDをオーナーに送ります。</p>'+btn('apply','参加を申請する')):guest()?'<h3>家族として参加</h3><p>この家族IDをオーナーに送り、登録後に同期してください。家族の記録をこの端末にも保存します。</p><p id="member-id"></p>'+btn('id','家族IDをコピー'):
     link?'<details><summary>家族共有の管理（複数人）</summary><p>招待を使う前に、下の「Firestore のルール」を一度更新してください。リンクは24時間・1人用です。1人ずつ承認してから次の人を招待してください。</p>'+btn('issue','招待リンクを作る')+btn('inbox','参加申請を確認')+'<div id="invitation"></div><details><summary>手動で家族IDを登録</summary>'+btn('invite','家族用設定をコピー')+'<label>呼び名（任意）<input id="member-name" maxlength="32" placeholder="例　パパ" style="width:100%;font-size:16px"></label>'+
     '<label>相手の家族ID<input id="member-input" autocomplete="off" autocapitalize="none" spellcheck="false" style="width:100%;font-size:16px"></label>'+btn('grant','家族を追加・名前を更新')+'</details>'+btn('check','登録中の家族を表示')+'<div id="family-list"></div><p>共有を解除しても相手の端末に保存された記録は残ります。</p></details>':'';
   const controls=logged?'<p id="fb-account"></p>'+devices+family+(guest()||cfg.deviceUid&&!link?'':'<details '+(!link?'open':'')+'><summary>Firestore のルール</summary><p>専用プロジェクトの Firestore → ルールを下記で置き換え、公開してください。ほかの用途と共用しないでください。</p><textarea readonly id="fb-rules"></textarea>'+btn('copy','ルールをコピー')+'</details>')+
    (conflict?'<p>両方の記録が変わりました。別々に押したスタンプを確認できます。</p>'+btn('review','記録を見比べてまとめる')+btn('start','今すぐ同期・最新の状態を確認')+'<p>置き換えるときは先にバックアップしてください。「クラウドの内容」でこの端末の記録が、「端末の内容」で共有中の記録が上書きされます。</p>'+btn('backup','端末のバックアップを保存')+btn('pull','クラウドの内容で端末を置き換える')+(guest()?'':btn('push','端末の内容でクラウドを置き換える')):
    guest()&&cfg.code&&!link&&cfg.sent!==uid()?'':btn('start',link?'今すぐ同期':'このアカウントで同期を開始')):(wrongDevice()?'<p>アカウントが違います。元の端末と同じ Google アカウントを選んでください。</p>':cfg?.deviceUid?'<p>元の端末と同じ Google アカウントでログインしてください。</p>':'')+btn('login',wrongDevice()?'Google アカウントを選び直す':'Google でログイン');
   open('sync','複数端末で同期','<div class="sync-box"><p class="sync-status" role="status"></p>'+help+(cfg?(connected?controls:btn('retry','接続を再試行'))+btn('off','連携設定を解除') :setup)+'<p>スタンプ帳は利用中に自動同期。カスタムスタンプも追加後すぐに自動同期します。解除後も両方のデータは残ります。</p></div>');
   const banner=document.querySelector('dialog[open] .sync-box .sync-status');
   const header=banner?.closest('dialog')?.querySelector('.dialog-head');
   if(header){
     header.classList.add('sync-head');
     banner.setAttribute('aria-atomic','true');
     header.append(banner);
   }
   if(logged&&connected){
     document.querySelector('#fb-account').textContent=cfg.projectId+' / '+auth.currentUser.email;
     if(guest()){const id=document.querySelector('#member-id');if(id)id.textContent=uid();}
     else if(document.querySelector('#fb-rules'))document.querySelector('#fb-rules').value=rules();
   }
   report(status);
 }
 let connected=false,preparing=false;
 async function bounded(task){
   let timeout;
   try{return await Promise.race([task,new Promise((_,reject)=>{
     timeout=setTimeout(()=>reject(Error('接続がタイムアウトしました。通信を確認して再試行してください。')),15000);
   })]);}finally{clearTimeout(timeout);}
 }
 async function init(){
   if(loading)return loading;
   loading=(async()=>{
     report('Firebase に接続中…');
     const base='https://www.gstatic.com/firebasejs/12.6.0/firebase-';
     const [app,a,f]=await bounded(Promise.all(['app','auth','firestore'].map(n=>import(base+n+'.js'))));
     A=a;F=f;
     const instance=app.initializeApp(config(JSON.stringify(cfg)),'toitore-'+cfg.projectId);
     fire=f.getFirestore(instance);
     auth=a.getAuth(instance);
     await bounded(auth.authStateReady());connected=true;
     report(wrongDevice()?'アカウントを選び直してください。':uid()&&cfg.deviceUid?'ログイン済みです。':uid()?(guest()?'ログイン済みです。':'ログイン済み。同期開始前にルールを確認してください。'):'Google でログインしてください。');
     if(link&&uid()===link.uid){bind();listen();}
   })();
   try{await loading;}catch(e){loading=null;connected=false;throw e;}
 }
 function listen(){
   stop?.();
   stop=F.onSnapshot(doc('head'),{includeMetadataChanges:true},snap=>{
     if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
     remote=snap.data()||{version:'',parts:{}};
     queue();
   },failed);
 }
 async function digest(text){
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
   return btoa(String.fromCharCode(...new Uint8Array(bytes)));
 }
 // Use bounded chunks for the log and one independent JSON document per image.
 async function pack(data){
   const {events,coupons,stamps,...rest}=data;
   // Keep the selected child local, even when both devices are in use.
   rest.active=rest.profiles[0]?.id||null;
   const body={info:JSON.stringify({...rest,ids:stamps.map(t=>t.id)})};
   for(const t of stamps)body['art_'+t.id]=JSON.stringify(t);
   for(const [type,list] of Object.entries({events,coupons})){
     let part=[],size=0,num=0;
     for(const item of list){
       const row=JSON.stringify(item);
       if(size+row.length>210000){body[type+num++]='['+part.join(',')+']';part=[];size=0;}
       part.push(row);size+=row.length+1;
     }
     if(part.length)body[type+num]='['+part.join(',')+']';
   }
   const hashes={};
   await Promise.all(Object.keys(body).map(async k=>{hashes[k]=await digest(body[k]);}));
   return {body,hashes};
 }
 const same=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
 async function download(head,local){
   const keys=Object.keys(head.parts);
   if(keys.length>1200||keys.some(k=>! /^(info|art_[\w-]{12,64}|(?:events|coupons)\d+)$/.test(k)))throw Error('同期形式を確認してください。');
   // Validate the document list before requesting any chunks.
   if(!keys.includes('info')||!head.refs||keys.some(k=>typeof head.parts[k]!=='string'||
      !/^[A-Za-z0-9+/]{43}=$/.test(head.parts[k])||typeof head.refs[k]!=='string'||!/^p_[a-f0-9-]{36}$/.test(head.refs[k])))
     throw Error('同期の一覧を確認してください。');
   let total=0;
   const rows=Object.create(null);
   for(let i=0;i<keys.length;i+=8)await Promise.all(keys.slice(i,i+8).map(async k=>{
     let text=local.body[k];
     if(local.hashes[k]!==head.parts[k])text=(await F.getDocFromServer(doc(head.refs[k]))).data()?.json;
     if(typeof text!=='string'||!text||text.length>1048576||(total+=text.length)>D.max.backupFile)
       throw Error('同期データの大きさを確認してください。');
     if(await digest(text)!==head.parts[k])throw Error('同期中に変更されました。再試行してください。');
     rows[k]=JSON.parse(text);
   }));
   const {ids,...data}=rows.info;
   if(!Array.isArray(ids)||ids.length!==keys.filter(k=>k.startsWith('art_')).length||
      ids.some(id=>typeof id!=='string'||rows['art_'+id]?.id!==id))throw Error('同期の画像一覧が一致しません。');
   data.stamps=ids.map(id=>rows['art_'+id]);
   for(const type of ['events','coupons']){
     data[type]=[];
     const count=keys.filter(k=>k.startsWith(type)).length;
     for(let i=0;i<count;i++){
       const part=rows[type+i];
       if(!Array.isArray(part)||data[type].length+part.length>D.max[type])throw Error('同期の記録がそろっていません。');
       for(const item of part)data[type].push(item);
     }
   }
   return D.sanitizeState(data);
 }
 async function upload(head,local,guard=()=>{}){
   const keys=Object.keys(local.body).filter(k=>local.hashes[k]!==head.parts[k]);
   const remove=Object.keys(head.parts).filter(k=>!(k in local.body));
   const next={version:crypto.randomUUID(),parts:local.hashes};
   if(remove.some(k=>! /^(info|art_[\w-]{12,64}|(?:events|coupons)\d+)$/.test(k)))throw Error('同期形式エラー');
   const refs={...head.refs};
   for(const k of remove)delete refs[k];
   const groups=[[]],encoder=new TextEncoder();
   let bytes=0;
   for(const k of keys){
     const size=encoder.encode(local.body[k]).length;
     if(groups.at(-1).length>=8||bytes+size>4*1024*1024){
       groups.push([]);
       bytes=0;
     }
     const id='p_'+crypto.randomUUID();
     refs[k]=id;
     groups.at(-1).push({k,id});
     bytes+=size;
   }
   next.refs=refs;
   // Ordinary saves write the parts and their index together. Only large
   // transfers stage earlier groups. Never remove data on an ambiguous commit.
   const staged=[];
   let finalAttempted=false;
   try{
     for(const group of groups){
       const last=group===groups.at(-1);
       await F.runTransaction(fire,async tx=>{
         const current=(await tx.get(doc('head'))).data();
         if((current?.version||'')!==head.version)throw Error('別端末の変更があります。');
         guard();
         for(const {k,id} of group)tx.set(doc(id),{json:local.body[k]});
         if(last){
           tx.set(doc('head'),next);
           finalAttempted=true;
         }
       });
       if(!last)staged.push(group);
     }
   }catch(error){
     // Only this attempt's acknowledged UUIDs are candidates. Read the index
     // in the same transaction as the deletes to protect concurrent updates.
     for(const group of staged){
       try{
         await F.runTransaction(fire,async tx=>{
           const live=(await tx.get(doc('head'))).data();
           if(finalAttempted&&(!live||live.version===head.version))return;
           if(live&&(!live.refs||!live.version||live.version===next.version))return;
           const used=new Set(Object.values(live?.refs||{}));
           for(const {id} of group)if(!used.has(id))tx.delete(doc(id));
         });
       }catch{break;}
     }
     throw error;
   }
   const used=new Set(Object.values(refs));
   const old=[...keys,...remove].map(k=>head.refs?.[k]).filter(id=>/^p_[a-f0-9-]{36}$/.test(id)&&!used.has(id));
   for(let i=0;i<old.length;i+=8){
     const batch=F.writeBatch(fire);
     old.slice(i,i+8).forEach(id=>batch.delete(doc(id)));
     batch.commit().catch(()=>{});
   }
   return next;
 }
 function queue(){
   if(!link||!remote||conflict)return;
   clearTimeout(timer);
   timer=setTimeout(()=>sync().catch(failed),450);
 }
 async function sync(choice=''){
   if(busy){again=true;return;}
   if(!uid()||link&&link.uid!==uid())throw Error('同じアカウントでログインしてください。');
   if(blocked()&&!choice&&remote?.version!==link?.version){queue();return;}
   busy=true;
   try{
     report('同期中…');
     const head=choice?(await F.getDocFromServer(doc('head'))).data()||{version:'',parts:{}}:remote;
     if(!head)return;
     if(!head.version&&link?.version)throw Error('クラウドの記録が見つかりません。連携解除後に再設定してください。');
     if(conflict&&choice&&conflict.version!==head.version){conflict=head;throw Error('別端末で更新されました。選び直してください。');}
     if((choice==='pull'||guest())&&!head.version)throw Error('クラウドにデータがありません。');
     if(!head.parts||typeof head.parts!=='object')throw Error('同期データを確認してください。');
     const source=read();
     const data=D.decode(D.encode(source)).data;
     const local=await pack(data);
     let next=head;
     const incoming=link?head.version!==link.version:!!head.version;
     const dirty=link?!same(local.hashes,link.parts):!!(source.profiles.length||source.stamps.length);
     if(!same(head.parts,local.hashes)){
       if(incoming&&dirty&&!['pull','push'].includes(choice)){
         conflict=head;report('同期を一時停止。両方に変更があります。');
         if(document.querySelector('dialog[open] .sync-box'))panel();else notice(status);
         return;
       }
       if(choice==='pull'||(incoming&&choice!=='push')){
         const cloud=await download(head,local);
         if(read()!==source||blocked()){again=true;return;}
         if(cloud.profiles.some(p=>p.id===source.active))cloud.active=source.active;
         await replace(D.decode(D.encode(cloud)).data,source);
       }else next=await upload(head,local);
     }
     if(owner!==target()||actor!==uid())throw Error("アカウントが変わりました。");
     link={uid:actor,owner,version:next.version,parts:next.parts};
     delete cfg.code;delete cfg.sent;delete cfg.deviceUid;persist();conflict=null;
     if(!remote||remote.version===head.version)remote=next;
     report('同期済み '+new Date().toLocaleString('ja-JP'));
     if(choice){remote=next;listen();if(document.querySelector('dialog[open] .sync-box'))panel();}
   }finally{busy=false;if(again){again=false;queue();}}
 }
 async function review(){
   if(busy||!conflict)return;
   bind();
   const head=conflict,source=read(),user=actor,home=owner;
   const current=()=>conflict===head&&source===read()&&uid()===user&&target()===home&&!blocked();
   busy=true;
   try{
     report('両方の記録を確認中…');
     const data=D.decode(D.encode(source)).data;
     const cloud=await download(head,await pack(data));
     const plan=window.CardReview.compare(data,cloud);
     // A removed or edited record from the last sync must not reappear as a new entry.
     if(link){
       const history=parts=>Object.fromEntries(Object.entries(parts).filter(([key])=>/^events\d+$/.test(key)));
       if(!same(history((await pack(plan.base)).hashes),history(link.parts)))throw Error('以前の履歴にも変更があります。バックアップを確認してください。');
     }
     if(!current()||!document.querySelector('dialog[open] .sync-box'))return;
     report('同期を一時停止。両方に変更があります。');
     open('sync','記録を見比べる','<div id="card-review"></div>');
     const root=document.querySelector('#card-review');
     const guard=()=>{
       if(!current()||!root.closest('dialog[open]'))throw Error('画面や記録が変わりました。もう一度確認してください。');
     };
     window.CardReview.present(root,plan,async combined=>{
       if(busy)return;
       busy=true;
       try{
         guard();
         const packed=await pack(combined);
         guard();
         const next=await upload(head,packed,guard);
         await replace(combined,source);
         if(owner!==target()||actor!==uid())throw Error('アカウントが変わりました。');
         link={uid:actor,owner,version:next.version,parts:next.parts};
         delete cfg.code;delete cfg.sent;delete cfg.deviceUid;persist();conflict=null;
         remote=next;listen();report('記録をまとめました。同期済み '+new Date().toLocaleString('ja-JP'));
         if(root.closest('dialog[open]'))panel();
       }catch(e){
         report('同期を一時停止。もう一度確認してください。');
         throw Error('記録が更新されたか、通信が中断されました。同期画面で最新の状態を確認してください。');
       }finally{busy=false;if(again){again=false;queue()}}
     },panel);
   }catch(e){
     report('同期を一時停止。'+(e.code?'接続を確認して、今すぐ同期を押してください。':e.message));
   }finally{busy=false}
 }
 async function action(a){
   try{
     if(a==='open'){panel();return;}
     if(a==='review'){await review();return;}
     if(a==='copy-join'&&inLine&&offer&&!link){
       const feedback=document.querySelector('#join-feedback');
       if(!feedback)return;
       try{
         const next={...config(JSON.stringify(offer)),code:offer.code};
         if(!validId(next.familyOwner)||!tokenOK(next.code))throw Error();
         await navigator.clipboard.writeText(joinURL(next));
         feedback.textContent='コピーしました。';
       }catch{
         feedback.textContent='コピーできませんでした。LINEのトークで元の招待リンクを長押ししてコピーしてください。';
       }
       return;
     }
     if(a==='accept'&&offer&&!link&&!inLine){
       cfg=offer;offer=null;persist();panel();await init();if(document.querySelector('dialog[open] .sync-box'))panel();return;
     }
     if(['issue','inbox','approve','cancel-link'].includes(a)){
       try{await manageInvitation(a);}catch(e){if(e.code!=='permission-denied')throw e;report('招待用の新しい Firestore ルールを公開してください。');}
       return;
     }
     if(a==='copy-link'||a==='share-link'){
       const url=document.querySelector('#invitation textarea')?.value;
       if(!url)return;
       if(a==='share-link'){await navigator.share({url});return;}
       await navigator.clipboard.writeText(url);report('招待リンクをコピーしました。');return;
     }
     if(a==='apply'&&guest()&&uid()&&cfg.code&&!link){
       try{await F.setDoc(inviteRef(),{proof:cfg.code,applicant:uid(),email:auth.currentUser.email});}
       catch(e){if(e.code!=='permission-denied')throw e;report('招待が期限切れ、使用済み、または無効です。家族に確認してください。');return;}
       cfg.sent=uid();persist();report('参加を申請しました。');if(document.querySelector('dialog[open] .sync-box'))panel();return;
     }
     if(a==='backup'){backup();return;}
     if(a==='id'&&guest()&&uid()){await navigator.clipboard.writeText(uid());report('家族IDをコピーしました。');return;}
     if(a==='device'&&link&&link.uid===uid()){
       bind();
       const {apiKey,appId,projectId,authDomain}=cfg;
       await navigator.clipboard.writeText(JSON.stringify({apiKey,appId,projectId,authDomain,familyOwner:target(),deviceUid:uid()}));
       report('自分用設定をコピーしました。別端末の同期画面に貼り付けてください。');return;
     }
     if(a==='invite'){
       access();
       await navigator.clipboard.writeText(JSON.stringify({apiKey:cfg.apiKey,appId:cfg.appId,projectId:cfg.projectId,authDomain:cfg.authDomain,familyOwner:uid()}));
       report('家族用設定をコピーしました。共有する相手にだけ送ってください。');return;
     }
     if(a==='grant'||a==='check'||a.startsWith('revoke:')||a.startsWith('rename:')){
       const ref=access();
       const list=document.querySelector('#family-list');
       const input=document.querySelector('#member-input'),label=document.querySelector('#member-name');
       if(!list)return;
       const id=a==='grant'?input.value.trim():a.split(':')[1];
       const name=label.value.trim().slice(0,32)||'家族';
       const previous=membersOf((await F.getDocFromServer(ref)).data());
       if(!list.isConnected)return;
       if(a==='check'){showMembers(list,previous);report('登録中の家族は'+Object.keys(previous).length+'人です。');return;}
       if(!validId(id)||id===uid()){report('相手の家族IDを貼り付けてください。');return;}
       const exists=Object.hasOwn(previous,id);
       if(a!=='grant'&&!exists){showMembers(list,previous);return;}
       if(a.startsWith('rename:')){
         input.closest('details').open=true;input.value=id;label.value=previous[id];label.focus();return;
       }
       const prompt=a==='grant'?(exists?previous[id]+' の呼び名を「'+name+'」に変更しますか？':name+' に全員の記録・画像・ごほうび券の閲覧、変更、削除を許可しますか？'):previous[id]+' の共有を解除しますか？ 保存済みの記録は相手の端末に残ります。';
       if(!confirm(prompt+'\n家族ID '+id))return;
       const updated=await F.runTransaction(fire,async tx=>{
         const members=membersOf((await tx.get(ref)).data());
         if(members[id]!==previous[id])throw Error('登録状況が変わりました。再確認してください。');
         if(a==='grant')members[id]=name;else delete members[id];
         tx.set(ref,{members});
         return members;
       });
       input.value='';label.value='';showMembers(list,updated);
       report(a==='grant'?(exists?'呼び名を更新しました。':'家族を登録しました。相手の端末で同期を開始してください。'):'この家族の共有を解除しました。');return;
     }
     if(a==='copy'&&!guest()&&validId(uid())){await navigator.clipboard.writeText(rules());report('コピーしました。');return;}
     if(a==='off'){
       if(preparing){report('読み込み中です。少しお待ちください。');return;}
       if(busy){report('同期処理の終了後に解除してください。');return;}
       if(!confirm('端末にデータを残して連携を解除しますか？'))return;
       stop?.();localStorage.removeItem(key);link=null;remote=null;
       if(auth)await A.signOut(auth).catch(()=>{});
       location.reload();return;
     }
     if(busy)return;
     if(a==='retry'){
       report('再接続しています…');await init();if(document.querySelector('dialog[open] .sync-box'))panel();return;
     }
     if(a==='prepare'&&!cfg&&!preparing){
       const field=document.querySelector('#fb-config');
       const btn=document.querySelector('[data-act="sync-prepare"]');
       const feedback=document.querySelector('#setup-feedback');
       const raw=field.value.trim().replace(/[“”]/g,'"').replace(/[‘’]/g,"'");
       field.blur();preparing=true;
       if(btn){btn.disabled=true;btn.textContent='読み込み中…';}
       feedback.textContent='Firebase に接続しています…';
       try{
         if(!raw)throw Error('入力欄に設定または招待リンクを貼り付けてください。');
         const next=raw.includes('#join=')?parseLink(raw):config(raw);
         if(inLine&&next.code){browserGuide(next);return;}
         cfg=next;
         await init();
         try{persist();}catch(err){cfg=null;connected=false;loading=null;auth=null;throw err;}
         if(document.querySelector('dialog[open] .sync-box'))panel();
       }catch(e){
         if(!connected)cfg=null;
         const msg=e.name==='SyntaxError'||e.name==='InvalidCharacterError'?'設定が途中で切れていないか確認してください。':
           e.name==='TypeError'?'読み込めませんでした。通信環境と招待リンクを確認してください。':
           e.name==='QuotaExceededError'?'端末に設定を保存できません。空き容量を確認してください。':e.message;
         report(msg);feedback.textContent=msg;
         if(btn){btn.disabled=false;btn.textContent='設定を読み込む';}
         if(feedback.isConnected)feedback.scrollIntoView?.({block:'nearest'});
         else if(document.querySelector('dialog[open] .sync-box'))panel();
       }finally{preparing=false;}
       return;
     }
     if(a==='prepare')return;
     if(!auth){await init();panel();return;}
     if(a==='login'){
       if(inLine){
         report('LINE内ではログインできない場合があります。Safari か Chrome で開いてください。');return;
       }
       const provider=new A.GoogleAuthProvider();
       if(cfg.deviceUid)provider.setCustomParameters({prompt:'select_account'});
       try{await A.signInWithPopup(auth,provider);}
       catch(e){
         if(['auth/popup-blocked','auth/popup-closed-by-user','auth/web-storage-unsupported','auth/operation-not-supported-in-this-environment'].includes(e.code)||/missing initial state/i.test(e.message||'')){
           report('Google ログイン未完了。'+(cfg.code&&!cfg.sent?'元の招待リンク':'アプリ')+'を Safari か Chrome の通常タブで開き、ログインをやり直してください。');
           return;
         }
         throw e;
       }
       if(link&&link.uid!==uid())throw Error('元のアカウントでログインしてください。');
       report(cfg.deviceUid?(wrongDevice()?'アカウントを選び直してください。':'自分用設定を読み込みました。'):guest()?(cfg.code?'家族の参加画面を確認してください。':'家族IDをオーナーに送ってください。'):'ログインしました。ルールを公開してください。');if(document.querySelector('dialog[open] .sync-box'))panel();return;
     }
     if(['push','pull'].includes(a)&&!confirm('選択した側のデータで置き換えます。よろしいですか？'))return;
     if(!['start','push','pull'].includes(a)||guest()&&a==='push')return;
     bind();await sync(a);
   }catch(e){failed(e);}
 }
 window.addEventListener('hashchange',receive);
 function start(){
   receive();
   if(cfg)init().then(()=>{if(document.querySelector('dialog[open] .sync-status'))panel();}).catch(failed);
 }
 window.addEventListener('online',()=>{if(cfg&&!loading)start();else if(link&&uid()===link.uid){bind();listen();}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue();});
 return {start,action,queue,active:()=>!!link,status:()=>status};
};
