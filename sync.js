'use strict';
// Optional private Firestore project. Nothing external is loaded in local mode.
window.createCardSync=function({read,replace,blocked,open,button,backup,notice}){
 const key='toitore:sync:'+new URL('.',location.href).pathname;
 const D=window.Toitore;
 let cfg,link,auth,A,F,fire,stop,loading,conflict,remote,busy=false,again=false,timer;
 let status='端末保存のみ';
 try{({cfg,link}=JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
 const persist=()=>localStorage.setItem(key,JSON.stringify({cfg,link}));
 const day=()=>new Date().toLocaleDateString('sv-SE');
 const uid=()=>auth?.currentUser?.uid;
 // The authenticated user and the owner of the shared data are distinct.
 const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{20,128}$/.test(id);
 const guest=()=>!!cfg?.familyOwner&&cfg.familyOwner!==uid();
 const target=()=>cfg?.familyOwner||uid();
 let owner,actor;
 function bind(){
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
   for(const el of document.querySelectorAll('.sync-status'))el.textContent=msg;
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
 function panel(){
   const btn=(a,t)=>button('sync-'+a,t,'button secondary full');
   const logged=uid()&&(!link||link.uid===uid());
   const help='<p>本人の別端末、または許可した複数の家族と共有できます。同期すると記録・設定・画像をそのプロジェクトに送信します。端末の保護者チェック設定は共有しません。</p>';
   const setup='<p>家族は「家族用設定」を下に貼り、自分の Google アカウントでログインしてください。オーナーは専用プロジェクトでウェブアプリを登録し、Google ログインを有効化。承認済みドメインに redapnyanyas.github.io を追加し、Firestore（既定・本番）を作成してください。</p><label>firebaseConfig または家族用設定<textarea id="fb-config" placeholder="設定オブジェクトのみ。秘密鍵は入力しないでください"></textarea></label>'+btn('prepare','設定を読み込む');
   const family=guest()?'<h3>家族として参加</h3><p>この家族IDをオーナーに送り、登録後に同期してください。家族の記録をこの端末にも保存します。</p><p id="member-id"></p>'+btn('id','家族IDをコピー'):
     link?'<details><summary>家族共有の管理（複数人）</summary><p>初回と旧版からの更新時は下の新しいルールを公開してください。家族用設定を相手に送り、ログイン後に表示される家族IDを受け取ります。</p>'+btn('invite','家族用設定をコピー')+btn('check','登録中の家族を表示')+'<div id="family-list"></div><label>呼び名（任意）<input id="member-name" maxlength="32" placeholder="例　パパ" style="width:100%;font-size:16px"></label>'+
     '<label>相手の家族ID<input id="member-input" autocomplete="off" autocapitalize="none" spellcheck="false" style="width:100%;font-size:16px"></label>'+btn('grant','家族を追加・名前を更新')+'<p>共有を解除しても相手の端末に保存された記録は残ります。</p></details>':'';
   const controls=logged?'<p id="fb-account"></p>'+family+(guest()?'':'<details '+(!link?'open':'')+'><summary>Firestore のルール</summary><p>専用プロジェクトの Firestore → ルールを下記で置き換え、公開してください。ほかの用途と共用しないでください。</p><textarea readonly id="fb-rules"></textarea>'+btn('copy','ルールをコピー')+'</details>')+
    (conflict?'<p>両方に記録があります。自動統合はしません。先にバックアップを保存してください。</p>'+btn('backup','端末のバックアップを保存')+btn('pull','クラウドの内容で端末を置き換える')+(guest()?'':btn('push','端末の内容でクラウドを置き換える')):
    btn('start',link?'今すぐ同期':'このアカウントで同期を開始')):btn('login','Google でログイン');
   open('sync','複数端末で同期（上級者向け）','<div class="sync-box"><p class="sync-status" role="status"></p>'+help+(cfg?controls+btn('off','連携設定を解除') :setup)+'<p>スタンプ帳は利用中に自動同期。未使用の新しい画像は翌日以降の起動時、使用時、手動同期時に送ります。解除後も両方のデータは残ります。</p></div>');
   if(logged){
     document.querySelector('#fb-account').textContent=cfg.projectId+' / '+auth.currentUser.email;
     if(guest())document.querySelector('#member-id').textContent=uid();
     else document.querySelector('#fb-rules').value=rules();
   }
   report(status);
 }
 async function init(){
   if(loading)return loading;
   loading=(async()=>{
     report('Firebase に接続中…');
     const base='https://www.gstatic.com/firebasejs/12.6.0/firebase-';
     const [app,a,f]=await Promise.all(['app','auth','firestore'].map(n=>import(base+n+'.js')));
     A=a;F=f;
     const instance=app.initializeApp(config(JSON.stringify(cfg)),'toitore-'+cfg.projectId);
     fire=f.getFirestore(instance);
     auth=a.getAuth(instance);
     await auth.authStateReady();
     report(uid()?'ログイン済み。同期開始前にルールを確認してください。':'Google でログインしてください。');
     if(link&&uid()===link.uid){bind();listen();}
   })();
   try{await loading;}catch(e){loading=null;throw e;}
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
   const rows={};
   for(let i=0;i<keys.length;i+=8)await Promise.all(keys.slice(i,i+8).map(async k=>{
     let text=local.body[k];
     if(local.hashes[k]!==head.parts[k])text=(await F.getDocFromServer(doc(head.refs[k]))).data()?.json;
     if(!text||await digest(text)!==head.parts[k])throw Error('同期中に変更されました。再試行してください。');
     rows[k]=JSON.parse(text);
   }));
   const {ids,...data}=rows.info;
   data.stamps=ids.map(id=>rows['art_'+id]);
   for(const type of ['events','coupons']){
     data[type]=[];
     for(let i=0;rows[type+i];i++)data[type].push(...rows[type+i]);
   }
   return D.decode(D.encode(data)).data;
 }
 async function upload(head,local){
   const keys=Object.keys(local.body).filter(k=>local.hashes[k]!==head.parts[k]);
   const remove=Object.keys(head.parts).filter(k=>!(k in local.body));
   const next={version:crypto.randomUUID(),parts:local.hashes};
   if(remove.some(k=>! /^(info|art_[\w-]{12,64}|(?:events|coupons)\d+)$/.test(k)))throw Error('同期形式エラー');
   // Large first transfers use staging documents with unique names.
   const refs={...head.refs};
   for(const k of remove)delete refs[k];
   const changed=keys.map(k=>({k,id:'p_'+crypto.randomUUID()}));
   for(let i=0;i<changed.length;i+=8){
     const batch=F.writeBatch(fire);
     for(const {k,id} of changed.slice(i,i+8)){
       refs[k]=id;
       batch.set(doc(id),{json:local.body[k]});
     }
     await batch.commit();
   }
   next.refs=refs;
   await F.runTransaction(fire,async tx=>{
     const current=(await tx.get(doc('head'))).data();
     if((current?.version||'')!==head.version)throw Error('別端末の変更があります。');
     tx.set(doc('head'),next);
   });
   const old=[...keys,...remove].map(k=>head.refs?.[k]).filter(id=>/^p_[a-f0-9-]{36}$/.test(id));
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
     const full=!!choice||link?.day!==day();
     const used=new Set(data.events.map(e=>e.stamp));
     for(const profile of data.profiles){
       used.add(profile.stamp);
       for(const card of Object.values(profile.cards))card.marks.forEach(id=>used.add(id));
     }
     const deferred=[];
     if(!full&&link)data.stamps=data.stamps.filter(t=>{
       if(link.parts['art_'+t.id]||used.has(t.id)||t.archived)return true;
       deferred.push(t);return false;
     });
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
         cloud.stamps.push(...deferred.filter(t=>!cloud.stamps.some(x=>x.id===t.id)));
         await replace(D.decode(D.encode(cloud)).data,source);
       }else next=await upload(head,local);
     }
     if(owner!==target()||actor!==uid())throw Error("アカウントが変わりました。");
     link={uid:actor,owner,version:next.version,parts:next.parts,day:day()};
     persist();conflict=null;
     if(!remote||remote.version===head.version)remote=next;
     report('同期済み '+new Date().toLocaleString('ja-JP')+(deferred.length?'（新しい画像は送信待ち）':''));
     if(choice){remote=next;listen();if(document.querySelector('dialog[open] .sync-box'))panel();}
   }finally{busy=false;if(again){again=false;queue();}}
 }
 async function action(a){
   try{
     if(a==='open'){panel();return;}
     if(a==='backup'){backup();return;}
     if(a==='id'&&guest()&&uid()){await navigator.clipboard.writeText(uid());report('家族IDをコピーしました。');return;}
     if(a==='invite'){
       access();
       await navigator.clipboard.writeText(JSON.stringify({...cfg,familyOwner:uid()}));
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
       if(a==='check'){showMembers(list,previous);return;}
       if(!validId(id)||id===uid()){report('相手の家族IDを貼り付けてください。');return;}
       const exists=Object.hasOwn(previous,id);
       if(a!=='grant'&&!exists){showMembers(list,previous);return;}
       if(a.startsWith('rename:')){
         input.value=id;label.value=previous[id];label.focus();return;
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
       if(busy){report('同期処理の終了後に解除してください。');return;}
       if(!confirm('端末にデータを残して連携を解除しますか？'))return;
       stop?.();localStorage.removeItem(key);link=null;remote=null;
       if(auth)await A.signOut(auth).catch(()=>{});
       location.reload();return;
     }
     if(busy)return;
     if(a==='prepare'&&!cfg){
       cfg=config(document.querySelector('#fb-config').value);persist();await init();if(document.querySelector('dialog[open] .sync-box'))panel();return;
     }
     if(!auth){await init();panel();return;}
     if(a==='login'){
       await A.signInWithPopup(auth,new A.GoogleAuthProvider());
       if(link&&link.uid!==uid())throw Error('元のアカウントでログインしてください。');
       report(guest()?'家族IDをオーナーに送ってください。':'ログインしました。ルールを公開してください。');if(document.querySelector('dialog[open] .sync-box'))panel();return;
     }
     if(['push','pull'].includes(a)&&!confirm('選択した側のデータで置き換えます。よろしいですか？'))return;
     if(!['start','push','pull'].includes(a)||guest()&&a==='push')return;
     bind();await sync(a);
   }catch(e){failed(e);}
 }
 function start(){
   if(cfg)init().catch(failed);
 }
 window.addEventListener('online',()=>{if(cfg&&!loading)start();else if(link&&uid()===link.uid){bind();listen();}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)queue();});
 return {start,action,queue,active:()=>!!link,status:()=>status};
};
