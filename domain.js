(function (root, factory) {
  const domain = factory();
  if (typeof module === 'object' && module.exports) module.exports = domain;
  else root.Toitore = domain;
})(typeof globalThis === 'object' ? globalThis : this, () => {
  'use strict';
  const schema = 'toitore-stamp-backup';
  const version = 1;
  const kinds = ['sit', 'pee', 'poo', 'other', 'both'];
  const labels = { other:'そのた', sit: 'すわれた', pee: 'おしっこ', poo: 'うんち', both: 'おしっことうんち' };
  const rewardTypes = {
    snack: { art: 'candy.webp', name: 'おかし' }, fruit: { art: 'strawberry.webp', name: 'フルーツ' },
    meal: { art: 'onigiri.webp', name: 'ごはん' }, outing: { art: 'travel.webp', name: 'おでかけ' },
    toy: { art: 'teddy.webp', name: 'おもちゃ' }
  };
  // Keep legacy IDs stable for saved marks, avatars and backups.
  const presets = {
    star: { art: 'asobi-stamps/shape-star.svg', ink: true, name: 'ほし' },
    heart: { art: 'asobi-stamps/shape-heart.svg', ink: true, name: 'ハート' },
    flower: { art: 'picture-icons/tulip.webp', name: 'チューリップ' }, train: { art: 'picture-icons/train.webp', name: 'でんしゃ' },
    car: { art: 'picture-icons/car.webp', name: 'くるま' }, dinosaur: { art: 'picture-icons/dinosaur.webp', name: 'きょうりゅう' },
    apple: { art: 'picture-icons/apple.webp', name: 'りんご' }, rabbit: { art: 'picture-icons/rabbit.webp', name: 'うさぎ' },
    rainbow: { art: 'asobi-stamps/art-rainbow.png', name: 'にじ' }
  };
  Object.assign(presets, {"asobi_shape_heart":{"name":"ハート","group":"shape","art":"asobi-stamps/shape-heart.svg"},"asobi_shape_star":{"name":"ほし","group":"shape","art":"asobi-stamps/shape-star.svg"},"asobi_shape_flower":{"name":"はな","group":"shape","art":"asobi-stamps/shape-flower.svg"},"asobi_shape_moon":{"name":"みかづき","group":"shape","art":"asobi-stamps/shape-moon.svg"},"asobi_shape_leaf":{"name":"はっぱ","group":"shape","art":"asobi-stamps/shape-leaf.svg"},"asobi_shape_snow":{"name":"ゆき","group":"shape","art":"asobi-stamps/shape-snow.svg"},"asobi_shape_cloud":{"name":"くも","group":"shape","art":"asobi-stamps/shape-cloud.svg"},"asobi_shape_sun":{"name":"たいよう","group":"shape","art":"asobi-stamps/shape-sun.svg"},"asobi_shape_sparkle":{"name":"キラキラ","group":"shape","art":"asobi-stamps/shape-sparkle.svg"},"asobi_shape_fire":{"name":"ほのお","group":"shape","art":"asobi-stamps/shape-fire.svg"},"asobi_shape_house":{"name":"おうち","group":"shape","art":"asobi-stamps/shape-house.svg"},"asobi_shape_cat":{"name":"ねこ","group":"shape","art":"asobi-stamps/shape-cat.png","mask":true},"asobi_shape_rabbit":{"name":"うさぎ","group":"shape","art":"asobi-stamps/shape-rabbit.png","mask":true},"asobi_shape_bow":{"name":"りぼん","group":"shape","art":"asobi-stamps/shape-bow.png","mask":true},"asobi_shape_plane":{"name":"ひこうき","group":"shape","art":"asobi-stamps/shape-plane.png","mask":true},"asobi_shape_triceratops":{"name":"トリケラトプス","group":"shape","art":"asobi-stamps/shape-triceratops.png","mask":true},"asobi_shape_longneck":{"name":"ブラキオサウルス","group":"shape","art":"asobi-stamps/shape-longneck.png","mask":true},"asobi_shape_trex":{"name":"ティラノサウルス","group":"shape","art":"asobi-stamps/shape-trex.png","mask":true},"asobi_art_police":{"name":"パトカー","group":"illustration","art":"asobi-stamps/art-police.png"},"asobi_art_ambulance":{"name":"きゅうきゅうしゃ","group":"illustration","art":"asobi-stamps/art-ambulance.png"},"asobi_art_firetruck":{"name":"しょうぼうしゃ","group":"illustration","art":"asobi-stamps/art-firetruck.png"},"asobi_art_rainbow":{"name":"にじ","group":"illustration","art":"asobi-stamps/art-rainbow.png"},"asobi_art_rocket":{"name":"ロケット","group":"illustration","art":"asobi-stamps/art-rocket.png"},"asobi_art_cake":{"name":"ケーキ","group":"illustration","art":"asobi-stamps/art-cake.png"},"asobi_art_penguin":{"name":"ペンギン","group":"illustration","art":"asobi-stamps/art-penguin.png"},"asobi_art_cherry":{"name":"さくらんぼ","group":"illustration","art":"asobi-stamps/art-cherry.png"},"asobi_art_strawberry":{"name":"いちご","group":"illustration","art":"asobi-stamps/art-strawberry.png"}});
  // Keep the older single hearts, stars and sun available to saved cards.
  for(const [id,name] of Object.entries({hearts:'ハート',stars:'ほし',car:'くるま',crown:'おうかん'})){
    presets['asobi_shape_'+id]={name,group:'shape',art:'asobi-stamps/shape-'+id+'.webp'};
  }
  for(const [id,name] of Object.entries({cupcake:'チョコとベリーのカップケーキ',shinkansen:'しんかんせん',excavator:'ショベルカー',ice:'にだんアイス',shooting:'ながれぼし',pancakes:'ホットケーキ'})){
    presets['asobi_art_'+id]={name,group:'illustration',art:'asobi-stamps/art-'+id+'.webp'};
  }
  for(const [id,name] of Object.entries({smile:'にこにこ',hanamaru:'はなまる',butterfly:'ちょうちょ'})){
    presets['asobi_shape_'+id]={name,group:'shape',art:'asobi-stamps/shape-'+id+'.svg'};
  }
  const max = { profiles: 12, events: 50000, coupons: 10000, stamps: 120, cardFile: 64 * 1024 * 1024, backupFile: 64 * 1024 * 1024 };
  const has = (o, a) => Object.prototype.hasOwnProperty.call(o, a);
  const uid = () => {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
    const v = globalThis.crypto.getRandomValues(new Uint32Array(4));
    return Array.from(v, n => ('00000000'+n.toString(16)).slice(-8)).join('');
  };
  const validate = (ok, message = 'このデータは読み込めません。') => { if (!ok) throw Error(message); };
  const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const str = (v, n) => typeof v === 'string' && v.length > 0 && v.length <= n && !/[\x00-\x1f\x7f]/u.test(v);
  const num = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const idOK = v => typeof v === 'string' && /^[A-Za-z0-9_-]{12,64}$/.test(v);
  const dateOK = v => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && !Number.isNaN(Date.parse(v));
  const rewardOK = v => obj(v) && has(rewardTypes, v.type) && str(v.name, 36);

function rasterData(v,limit,pixels){
 if(typeof v!=='string'||v.length>limit||!/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v))return false;
 const start=v.indexOf(',')+1;
 if((v.length-start)%4!==0)return false;
 try{
  const h=atob(v.slice(start,start+44));
  if(v.startsWith('data:image/jpeg;'))return h.startsWith('\xff\xd8\xff');
  if(v.startsWith('data:image/webp;'))return h.startsWith('RIFF')&&h.slice(8,12)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(h.slice(12,16));
  if(!h.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR')||h.length<24)return false;
  const d=new DataView(Uint8Array.from(h,c=>c.charCodeAt(0)).buffer);
  const w=d.getUint32(16),height=d.getUint32(20);
  return w>0&&height>0&&w*height<=pixels;
 }catch{return false}
}
  const artOK=v=>rasterData(v,600000,36000000);
  const cardColors = Object.freeze({red:'赤', blue:'青', yellow:'黄', green:'緑', pink:'桃', purple:'紫', orange:'橙'});
  const legacyCardColors = Object.freeze({lavender:'purple', sky:'blue', mint:'green', peach:'pink'});
  const defaultColor = 'purple';
  const goalChoices = Object.freeze([5,10,15,20,25,30]);
  const colorOK = v => typeof v==='string' && has(cardColors,v);
  function fillLegacyCardColors(state, legacyTheme) {
    const color=has(legacyCardColors,legacyTheme)?legacyCardColors[legacyTheme]:defaultColor;
    let changed=false;
    for (const p of state.profiles) if (!colorOK(p.color)) { p.color=color; changed=true; }
    return changed;
  }
  const stateData = () => ({ v: version, active: null, profiles: [], events: [], coupons: [], stamps: [] });
  const defaults = () => ({
    name: '', sit: true, poo: 'bonus', goal: 10, goldGoal: 10, stamp: 'asobi_shape_star', color: defaultColor,
    rewardEnabled: true, goldRewardEnabled: true,
    reward: { type: 'snack', name: 'おかしを ひとつ' }, goldReward: { type: 'outing', name: 'すきなところに おでかけ' }
  });
  const card = goal => ({ goal, marks: [], completed: 0 });
  const copyCard = v => ({ goal: v.goal, marks: v.marks.slice(), completed: v.completed });
  const snapshot = profile => ({ normal: copyCard(profile.cards.normal), gold: copyCard(profile.cards.gold) });
  function fetchProfile(state, id) {
    const p = state.profiles.find(x => x.id === id);
    validate(p, 'おなまえが見つかりません。');
    return p;
  }
  function configOK(c, state) {
    return obj(c) && typeof c.name==='string' && c.name.length<=24 && (!c.name.trim() || str(c.name,24)) && typeof c.sit === 'boolean' && ['regular', 'bonus','gold'].includes(c.poo)
      && num(c.goal, 5, 30) && ([1,3].includes(c.goldGoal)||num(c.goldGoal, 5, 30)) && stampOK(c.stamp, state)
      && (c.color===undefined || colorOK(c.color))
      && (c.rewardEnabled===undefined || typeof c.rewardEnabled==='boolean')
      && (c.goldRewardEnabled===undefined || typeof c.goldRewardEnabled==='boolean')
      && rewardOK(c.reward) && rewardOK(c.goldReward);
  }
  function profileName(state,p) {
    if (p.name.trim()) return p.name;
    return 'カード'+(Math.max(0,state.profiles.findIndex(x=>x.id===p.id))+1);
  }
  const stampOK = (s, state) => typeof s==='string' && (has(presets, s) || state.stamps.some(x => x.id === s));
  const rewardFor = (p, pile) => pile==='gold' ? (p.goldRewardEnabled===false ? null : p.goldReward) : (p.rewardEnabled===false ? null : p.reward);
  function setStamp(state, profileId, stamp) {
    const p=fetchProfile(state,profileId);
    validate(stampOK(stamp,state),'選んだスタンプが見つかりません。');
    p.stamp=stamp;
  }
  const designs=['animals','cars','sweets','flowers'];
  const patterns=['check','dots','stripes','stars'];
  const cleanConfig = c => ({ pattern:patterns.includes(c.pattern)?c.pattern:'dots', design:designs.includes(c.design)?c.design:'animals', praise:c.praise!==false, name: c.name.trim()?c.name:'', sit: c.sit, poo: c.poo, goal: c.goal, goldGoal: c.goldGoal, stamp: c.stamp, ...(c.color===undefined?{}:{color:c.color}), rewardEnabled: c.rewardEnabled!==false, goldRewardEnabled: c.goldRewardEnabled!==false, reward: { type: c.reward.type, name: c.reward.name }, goldReward: { type: c.goldReward.type, name: c.goldReward.name } });
  function saveProfile(state, id, data, newId = uid()) {
    validate(configOK(data,state), 'お名前やカードの設定をご確認ください。');
    const previous = id?fetchProfile(state,id):null;
    // Preserve an old non-step goal if left unchanged. New or changed goals use the current choices.
    validate((goalChoices.includes(data.goal) || data.goal===previous?.goal)
      && ([1,3,...goalChoices].includes(data.goldGoal) || data.goldGoal===previous?.goldGoal),'ゴールは5個きざみで選んでください。');
    const c = cleanConfig(data);
    if(!designs.includes(data.design)){
      c.design=previous ? previous.design||'animals' : designs[Math.floor(Math.random()*designs.length)];
    }
    if(!patterns.includes(data.pattern)){
      c.pattern=previous ? previous.pattern||'dots' : patterns[Math.floor(Math.random()*patterns.length)];
    }
    if (!id) {
      validate(state.profiles.length < max.profiles && idOK(newId) && !state.profiles.some(x => x.id===newId), 'この端末に追加できる人数の上限に達しました。');
      state.profiles.push({ id: newId, color: defaultColor, ...c, cards: { normal: card(c.goal), gold: card(c.goldGoal) } });
      state.active = newId;
    } else {
      const p = previous;
      Object.assign(p,c);
      if (!p.cards.normal.marks.length) p.cards.normal.goal = p.goal;
      if (!p.cards.gold.marks.length) p.cards.gold.goal = p.goldGoal;
    }
    return state.active;
  }
  function points(profile, kind) {
    const pee = profile.sit ? 2 : 1;
    if(kind==='other')return {normal:1,gold:0};
    if (kind === 'sit') return { normal: profile.sit ? 1 : 0, gold: 0 };
    if (kind === 'pee') return { normal: pee, gold: 0 };
    if (kind === 'poo' || kind === 'both') {
      return profile.poo === 'gold' ? { normal: 0, gold: 1 } : { normal: pee + 1, gold: 0 };
    }
    throw Error('トイレのきろくをえらんでね。');
  }
  const lastEvent = (state, profileId) => {
    for (let i=state.events.length-1;i>=0;i--) if (state.events[i].profile === profileId) return state.events[i];
    return null;
  };
  // The selection preview, every mark and later redraws use the same print parameters.
  function printFields(print){
    if(print===undefined)return {};
    validate(obj(print)&&num(print.seed,0,4294967295)&&(print.ink===undefined||colorOK(print.ink)));
    validate(print.phrase===undefined||num(print.phrase,0,29));
    return {print:{seed:print.seed,...(print.phrase===undefined?{}:{phrase:print.phrase}),...(print.ink?{ink:print.ink}:{})}};
  }
  function record(state, profileId, kind, diaper, { id=uid(), at=new Date().toISOString(), couponId=uid, stamp, print, priorPoints }={}) {
    const p = fetchProfile(state, profileId);
    const markArt=stamp===undefined?p.stamp:stamp;
    validate(kinds.includes(kind) && typeof diaper === 'boolean' && idOK(id) && dateOK(at) && stampOK(markArt,state));
    validate(state.events.length < max.events && !state.events.some(e=>e.id === id), '記録できませんでした。');
    const awarded = priorPoints || points(p,kind);
    validate(awarded.normal > 0 || awarded.gold > 0, '「すわれた」の記録は、せっていでオンにしてください。');
    const made = [], finished = [];
    const event = { id, profile: profileId, at, kind, diaper: kind !== 'sit' && kind !== 'other' && diaper, ...awarded, stamp:markArt,...printFields(print), before:snapshot(p), issued: [] };
    for (const pile of ['normal','gold']) {
      const c = p.cards[pile];
      const nextGoal = pile === 'gold' ? p.goldGoal : p.goal;
      const reward = rewardFor(p,pile);
      for (let i=0;i<awarded[pile];i++) {
        c.marks.push(markArt);
        if (c.marks.length >= c.goal) {
          if (reward) {
            const ticket = { id: couponId(), profile: profileId, source: id, pile, name:reward.name, type:reward.type, issuedAt:at, usedAt:null };
            validate(state.coupons.length < max.coupons && idOK(ticket.id) && !state.coupons.some(t=>t.id===ticket.id), '券を発行できませんでした。');
            state.coupons.push(ticket);
            event.issued.push(ticket.id);
            made.push(ticket);
          }
          event.paper={color:p.color||defaultColor,design:p.design||'animals',pattern:p.pattern||'dots',praise:p.praise!==false,reward:reward?{...reward}:null};
          finished.push(pile);
          c.completed++;
          c.marks = [];
          c.goal = nextGoal;
        }
      }
    }
    state.events.push(event);
    return { event, made, finished };
  }
  function undo(state, profileId, eventId) {
    const p = fetchProfile(state, profileId);
    const e = lastEvent(state, profileId);
    validate(e && e.id === eventId, '別の記録が追加されました。画面を開き直してください。');
    validate(!state.coupons.some(x => e.issued.includes(x.id) && x.usedAt), 'この記録で発行した券が使用済みのため、取り消せません。');
    p.cards = { normal:copyCard(e.before.normal), gold:copyCard(e.before.gold) };
    if (!p.cards.normal.marks.length) p.cards.normal.goal = p.goal;
    if (!p.cards.gold.marks.length) p.cards.gold.goal = p.goldGoal;
    state.events.splice(state.events.indexOf(e),1);
    state.coupons = state.coupons.filter(x=>!e.issued.includes(x.id));
    return e;
  }
  // Index overrides by the offset within an award, even across a card boundary.
  function markSlots(state,profileId,pile,finish=null){
    const card=finish?finish.before[pile]:fetchProfile(state,profileId).cards[pile];
    const marks=card.marks.slice();
    if(finish)while(marks.length<card.goal)marks.push(finish.stamp);
    const slots=marks.map(stamp=>({stamp}));
    let end=marks.length;
    for(let i=finish?state.events.indexOf(finish):state.events.length-1;i>=0&&end;i--){
      const e=state.events[i];
      if(e.profile!==profileId)continue;
      const count=e===finish?card.goal-card.marks.length:e[pile];
      for(let offset=count-1;offset>=0&&end;offset--){
        const index=--end,override=e.decor?.[offset];
        slots[index]={id:e.id,offset,stamp:override?.stamp??marks[index],print:override?.print??e.print};
      }
    }
    return slots;
  }
  function editMark(state,selection,change){
    const {profile,pile,index,completed,slots}=selection;
    const current=markSlots(state,profile,pile);
    validate(state.active===profile&&fetchProfile(state,profile).cards[pile].completed===completed&&
      JSON.stringify(current)===JSON.stringify(slots),'カードが変わりました。もう一度選んでください。');
    function save(at,art){
      const slot=current[at],event=state.events.find(e=>e.id===slot?.id&&e.profile===profile);
      validate(event&&stampOK(art.stamp,state));
      let print=art.print;
      if(!print){
        let seed=art.index+1;
        for(const ch of art.id)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
        print={seed};
      }
      event.decor??={};
      event.decor[slot.offset]={stamp:art.stamp,...printFields(print)};
    }
    if(Number.isInteger(change)){
      validate(change!==index&&current[change]?.id&&current[index]?.id);
      save(index,{...current[change],index:change});
      save(change,{...current[index],index});
    }else{
      validate(change.print&&stampOK(change.stamp,state)&&!state.stamps.some(t=>t.id===change.stamp&&t.archived));
      save(index,change);
    }
  }
  function stampEvents(state, profileId, pile) {
    const p=fetchProfile(state,profileId);
    const ids=new Array(p.cards[pile].marks.length);
    let cursor=ids.length;
    for(let i=state.events.length-1;i>=0 && cursor>0;i--){
      const e=state.events[i];
      if(e.profile!==profileId)continue;
      for(let n=0;n<e[pile]&&cursor>0;n++)ids[--cursor]=e.id;
    }
    return ids;
  }
  function correct(state, profileId, eventId, kind, diaper, stamp) {
    const p=fetchProfile(state,profileId);
    const events=state.events.filter(e=>e.profile===profileId);
    const at=events.findIndex(e=>e.id===eventId);
    validate(at>=0 && kinds.includes(kind) && typeof diaper==='boolean' && (stamp===undefined||stampOK(stamp,state)),'この記録は見つかりません。');
    const old=events[at];
    if(old.kind===kind && stamp===undefined){old.diaper=kind!=='sit'&&kind!=='other'&&diaper;return {event:old,made:[],finished:[]};}
    const pointsNow=points(p,kind);
    validate(pointsNow.normal+pointsNow.gold>0,'この種類は現在の設定では記録できません。');
    if(at===events.length-1){
      undo(state,profileId,eventId);
      const result=record(state,profileId,kind,diaper,{id:old.id,at:old.at,stamp:stamp??old.stamp,print:old.print,priorPoints:old.kind===kind?{normal:old.normal,gold:old.gold}:undefined});
      if(old.decor&&stamp===undefined)result.event.decor=old.decor;
      return result;
    }
    validate(!state.coupons.some(c=>c.source===eventId&&c.usedAt),'この記録で発行した券は使用済みのため、種類は変更できません。');
    const message='過去のカードの達成や券に影響するため、種類は変更できません。';
    const cards={normal:copyCard(old.before.normal),gold:copyCard(old.before.gold)}, revised=[];
    for(let i=at;i<events.length;i++){
      const e=events[i], target=i===at, after=events[i+1]?.before||p.cards;
      const before={};
      for(const pile of ['normal','gold']){
        const c=cards[pile];
        if(!c.marks.length)c.goal=e.before[pile].goal;
        before[pile]=copyCard(c);
        const previous=e.before[pile], next=after[pile];
        const crossed=next.completed-previous.completed;
        const n=target?pointsNow[pile]:e[pile];
        validate(Number(c.marks.length+n>=c.goal)===crossed,message);
        const art=(target?stamp:undefined)||e.stamp||['normal','gold'].map(k=>e[k]>0?after[k].marks.at(-1):null).find(Boolean);
        const remaining=crossed?c.marks.length+n-c.goal:n;
        validate(!remaining||art,'以前の絵柄を確認できないため、種類は変更できません。');
        if(crossed){c.completed++;c.marks=[];c.goal=next.goal;}
        for(let j=0;j<remaining;j++)c.marks.push(art);
      }
      revised.push({...e,before,...(target?{...pointsNow,kind,diaper:kind!=='sit'&&kind!=='other'&&diaper,...(stamp===undefined?{}:{stamp})}:{} )});
    }
    p.cards=cards;
    for(const pile of ['normal','gold']) if(!p.cards[pile].marks.length)p.cards[pile].goal=pile==='normal'?p.goal:p.goldGoal;
    const replacements=new Map(revised.map(e=>[e.id,e]));
    state.events=state.events.map(e=>replacements.get(e.id)||e);
    return {event:revised[0],made:[],finished:[]};
  }
  // The final event can also start the following card. Only take its fitting marks.
  function completedCards(state,profileId){
    const cards=[];
    for(const e of state.events){
      if(e.profile!==profileId)continue;
      for(const pile of ['normal','gold']){
        const c=e.before[pile];
        if(e[pile] && c.marks.length+e[pile]>=c.goal)cards.push({e,pile,c});
      }
    }
    return cards.reverse();
  }
  function couponsForProfile(state, profileId) {
    if (typeof profileId!=='string' || state.profiles.filter(p=>p.id===profileId).length!==1) return [];
    const sources=new Map(), ids=new Set(), duplicates=new Set();
    for (const e of state.events) if(typeof e.id==='string') {
      sources.set(e.id, sources.has(e.id) && sources.get(e.id)!==e.profile ? null : e.profile);
    }
    for (const t of state.coupons) {
      if(ids.has(t.id))duplicates.add(t.id);
      ids.add(t.id);
    }
    // A legacy coupon with a known owner but missing source is still theirs.
    // Never infer ownership for unassigned coupons or show conflicting records.
    return state.coupons.filter(c=>c.source!=='preview' && typeof c.id==='string' && c.id && c.profile===profileId
      && !duplicates.has(c.id) && (!sources.has(c.source) || sources.get(c.source)===profileId));
  }
  function redeem(state, profileId, couponId, at=new Date().toISOString()) {
    const ticket = couponsForProfile(state,profileId).find(c=>c.id===couponId);
    validate(ticket && !ticket.usedAt && dateOK(at), 'この券はすでに使ったか、見つかりません。');
    ticket.usedAt = at;
    return ticket;
  }
  function math(rng=Math.random) {
    const n=(a,b)=>a+Math.floor(rng()*(b-a+1));
    const op=n(0,3);
    const a=n(2,9), b=n(2,9);
    if (op===0) return { text:a+' ＋ '+b, answer:a+b };
    if (op===1) return { text:(a+b)+' − '+b, answer:a };
    if (op===2) return { text:a+' × '+b, answer:a*b };
    return { text:(a*b)+' ÷ '+b, answer:a };
  }
  function normalizeName(s) {
    validate(typeof s==='string');
    const out=s.trim().normalize('NFKC');
    validate(out.length <= 60 && (/^[ぁ-ゖァ-ヺー・ ゝゞヽヾ]+$/u.test(out) || /^[a-z][a-z0-9 '\-.,]*$/i.test(out)), 'スタンプ名は、かな または 英字で60文字までにしてください。');
    return out;
  }
  const nameKey = s=>s.toLowerCase().replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-96));
  const declaredArtOK=v=>rasterData(v,8*1024*1024,36000000);
  function parseCardSource(input) {
    validate(typeof input==='string' && input.length<=max.cardFile);
    const a = JSON.parse(input);
    validate(Array.isArray(a) && a.length > 0 && a.length <= max.stamps, 'スタンプのJSON配列をえらんでください（1〜120枚）。');
    const names=new Set();
    return a.map(c=>{
      validate(obj(c) && declaredArtOK(c.value), '画像は PNG・JPEG・WebP の Base64 だけ読み込めます。');
      const name = normalizeName(c.name), key = nameKey(name);
      validate(!names.has(key),'ファイルに同じスタンプ名が含まれています。');
      names.add(key); return { name, value:c.value };
    });
  }
  function removeStamp(state,id){
    const stamp=state.stamps.find(t=>t.id===id&&!t.archived);
    validate(stamp,'このスタンプは登録されていません。');
    for(const p of state.profiles)if(p.stamp===id)p.stamp=defaults().stamp;
    const marked=cards=>cards.normal.marks.includes(id)||cards.gold.marks.includes(id);
    if(state.profiles.some(p=>marked(p.cards))||state.events.some(e=>e.stamp===id||Object.values(e.decor||{}).some(a=>a.stamp===id)||marked(e.before)))stamp.archived=true;
    else state.stamps=state.stamps.filter(t=>t.id!==id);
  }
  function addStamps(state, list) {
    validate(Array.isArray(list) && list.length && state.stamps.filter(t=>!t.archived).length + list.length <= max.stamps, 'カスタムスタンプは120枚までです。');
    const existing=new Set(state.stamps.filter(t=>!t.archived).map(x=>nameKey(x.name)));
    list.forEach(({name,value})=>{
      validate(artOK(value),'画像を保存できませんでした。');
      validate(!existing.has(nameKey(name)), '同じ名前のカスタムスタンプがすでにあります。');
      existing.add(nameKey(name));
      state.stamps.push({ id:uid(), name:normalizeName(name), value });
    });
  }
  function sanitizeState(s) {
    validate(obj(s) && s.v===version);
    for (const k of ['profiles','events','coupons','stamps']) validate(Array.isArray(s[k]) && s[k].length <= (k==='stamps'?max.events+max.stamps:max[k]));
    const out=stateData(), stampIds=new Set(), profileIds=new Set(), eventIds=new Set(), couponIds=new Set(), stampNames=new Set();
    for (const t of s.stamps) {
      validate(obj(t) && idOK(t.id) && !stampIds.has(t.id) && !has(presets, t.id) && artOK(t.value));
      const name=normalizeName(t.name);
      if(t.archived!==true){
        validate(!stampNames.has(nameKey(name))&&stampNames.size<max.stamps);
        stampNames.add(nameKey(name));
      }
      stampIds.add(t.id); out.stamps.push({ id:t.id, name, value:t.value,...(t.archived===true?{archived:true}:{}) });
    }
    const cleanCard=(c,gold=false)=>{
      validate(obj(c) && (num(c.goal,5,30)||(gold&&[1,3].includes(c.goal))) && num(c.completed,0,max.events) && Array.isArray(c.marks) && c.marks.length<c.goal && c.marks.every(m=>stampOK(m,out)));
      return copyCard(c);
    };
    const cleanCards=c=>{ validate(obj(c)); return { normal:cleanCard(c.normal), gold:cleanCard(c.gold,true) }; };
    for (const p of s.profiles) {
      validate(obj(p) && idOK(p.id) && !profileIds.has(p.id) && configOK(p,out));
      profileIds.add(p.id); out.profiles.push({id:p.id, ...cleanConfig(p), previewIssued:p.previewIssued===true, cards:cleanCards(p.cards)});
    }
    for (const e of s.events) {
      validate(obj(e) && idOK(e.id) && !eventIds.has(e.id) && profileIds.has(e.profile) && dateOK(e.at) && kinds.includes(e.kind) && typeof e.diaper==='boolean' && !(e.diaper && e.kind==='sit'));
      validate(num(e.normal,0,3) && num(e.gold,0,1) && e.normal+e.gold>0 && Array.isArray(e.issued) && e.issued.length <= 2 && e.issued.every(idOK) && new Set(e.issued).size===e.issued.length);
      validate(e.stamp===undefined || stampOK(e.stamp,out));
      if(e.paper!==undefined)validate(obj(e.paper)&&colorOK(e.paper.color)&&designs.includes(e.paper.design)&&patterns.includes(e.paper.pattern)&&typeof e.paper.praise==='boolean'&&(e.paper.reward===null||rewardOK(e.paper.reward)));
      const decor={};
      if(e.decor!==undefined){
        validate(obj(e.decor));
        for(const [key,a] of Object.entries(e.decor)){
          validate(/^[012]$/.test(key)&&obj(a)&&stampOK(a.stamp,out)&&a.print!==undefined);
          decor[key]={stamp:a.stamp,...printFields(a.print)};
        }
      }
      eventIds.add(e.id); out.events.push({id:e.id,profile:e.profile,at:e.at,kind:e.kind,diaper:e.diaper,normal:e.normal,gold:e.gold,...(e.stamp===undefined?{}:{stamp:e.stamp}),...printFields(e.print),...(e.decor?{decor}:{}),...(e.paper?{paper:{color:e.paper.color,design:e.paper.design,pattern:e.paper.pattern,praise:e.paper.praise,reward:e.paper.reward && {type:e.paper.reward.type,name:e.paper.reward.name}}}:{}),before:cleanCards(e.before),issued:e.issued.slice()});
    }
    const byEvent=new Map(out.events.map(e=>[e.id,e]));
    for (const t of s.coupons) {
      validate(obj(t) && idOK(t.id) && !couponIds.has(t.id) && ['normal','gold'].includes(t.pile) && rewardOK(t) && dateOK(t.issuedAt) && (t.usedAt===null || (dateOK(t.usedAt) && Date.parse(t.usedAt)>=Date.parse(t.issuedAt))));
      const e=byEvent.get(t.source);
      if(t.source==='preview')validate(profileIds.has(t.profile)&&t.pile==='normal');
      else validate(e && e.profile===t.profile && e.issued.includes(t.id));
      couponIds.add(t.id); out.coupons.push({id:t.id,profile:t.profile,source:t.source,pile:t.pile,name:t.name,type:t.type,issuedAt:t.issuedAt,usedAt:t.usedAt});
    }
    validate(out.events.every(e=>e.issued.every(t=>couponIds.has(t))));
    validate(s.active===null ? !out.profiles.length : profileIds.has(s.active));
    out.active=s.active;
    return out;
  }
  function encode(state, at=new Date().toISOString()) { return JSON.stringify({type:schema,version,exportedAt:at,data:state}); }
  function decode(input) {
    const b=JSON.parse(input);
    validate(obj(b) && b.type===schema && b.version===version && dateOK(b.exportedAt),'このアプリのバックアップJSONをえらんでください。');
    return {at:b.exportedAt,data:sanitizeState(b.data)};
  }
  return { sanitizeState,markSlots,editMark,completedCards,stateData,defaults,cardColors,defaultColor,goalChoices,colorOK,fillLegacyCardColors,kinds,labels,rewardTypes,presets,max,fetchProfile,profileName,saveProfile,setStamp,rewardFor,points,record,undo,correct,lastEvent,stampEvents,couponsForProfile,redeem,math,removeStamp,addStamps,parseCardSource,encode,decode };
});
