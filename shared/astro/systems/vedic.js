// ═════════════════════════════════════════════════════════════════════════════
// System module: Vedic Astrology (Jyotish) — sidereal, Lahiri ayanamsa,
// whole-sign houses, mean nodes, Vimshottari dasha.
// Self-contained: this file is the only system module in vedic-astrology.html.
// ═════════════════════════════════════════════════════════════════════════════
(function(){
const GRAHAS=['Sun','Moon','Mars','Mercury','Jupiter','Venus','Saturn','Rahu','Ketu'];
const SRC={Rahu:'MeanNode',Ketu:'MeanSouthNode'};
const sidLon=(g,d)=>norm(tropLon(SRC[g]||g,d)-ayanamsaLahiri(d));
const SKT={Sun:'Surya',Moon:'Chandra',Mars:'Mangala',Mercury:'Budha',Jupiter:'Guru',Venus:'Shukra',Saturn:'Shani',Rahu:'Rahu',Ketu:'Ketu'};
const ABBR={Sun:'Su',Moon:'Mo',Mars:'Ma',Mercury:'Me',Jupiter:'Ju',Venus:'Ve',Saturn:'Sa',Rahu:'Ra',Ketu:'Ke',Lagna:'As'};
const RASHI=['Mesha','Vrishabha','Mithuna','Karka','Simha','Kanya','Tula','Vrishchika','Dhanu','Makara','Kumbha','Meena'];
const RASHI_ABBR=['Mesh','Vrsh','Mith','Kark','Simh','Kany','Tula','Vrsc','Dhan','Makr','Kumb','Meen'];
const RASHI_LORD=['Mars','Venus','Mercury','Moon','Sun','Mercury','Venus','Mars','Jupiter','Saturn','Saturn','Jupiter'];
const rashi=i=>`${RASHI[i]} (${SIGNS[i]})`;
const NAK=[ // name, lord, deity, symbol, power (shakti)
  ['Ashwini','Ketu','the Ashvini Kumaras','horse’s head','quick healing'],['Bharani','Venus','Yama','yoni','carrying away, bearing burdens'],
  ['Krittika','Sun','Agni','razor / flame','burning and purifying'],['Rohini','Moon','Prajapati (Brahma)','ox cart / chariot','growth and fertility'],
  ['Mrigashira','Mars','Soma','deer’s head','fulfilment through seeking'],['Ardra','Rahu','Rudra','teardrop','effort that breaks through'],
  ['Punarvasu','Jupiter','Aditi','quiver of arrows','return and renewal of substance'],['Pushya','Saturn','Brihaspati','cow’s udder / flower','spiritual nourishment'],
  ['Ashlesha','Mercury','the Nagas','coiled serpent','embrace and penetrating insight'],['Magha','Ketu','the Pitris (ancestors)','royal throne','leaving the body, ancestral power'],
  ['Purva Phalguni','Venus','Bhaga','front legs of a bed','creation and enjoyment'],['Uttara Phalguni','Sun','Aryaman','back legs of a bed','prosperity through union'],
  ['Hasta','Moon','Savitar','hand','placing what we seek in our hands'],['Chitra','Mars','Tvashtar (the cosmic craftsman)','bright jewel','accumulating merit, craft'],
  ['Swati','Rahu','Vayu','young shoot blown by the wind','scattering like the wind, independence'],['Vishakha','Jupiter','Indra-Agni','triumphal arch','achieving many fruits'],
  ['Anuradha','Saturn','Mitra','lotus','worship and devotion'],['Jyeshtha','Mercury','Indra','circular amulet','rising and conquering'],
  ['Mula','Ketu','Nirriti','bunch of roots','uprooting, getting to the root'],['Purva Ashadha','Venus','Apas (the waters)','winnowing fan','invigoration'],
  ['Uttara Ashadha','Sun','the Vishvadevas','elephant tusk','unchallengeable victory'],['Shravana','Moon','Vishnu','ear / three footprints','connection through listening'],
  ['Dhanishta','Mars','the eight Vasus','drum','abundance and fame'],['Shatabhisha','Rahu','Varuna','empty circle','healing'],
  ['Purva Bhadrapada','Jupiter','Aja Ekapada','front of a funeral cot','raising the spiritual level'],['Uttara Bhadrapada','Saturn','Ahir Budhnya','back of a funeral cot','bringing the rain, depth'],
  ['Revati','Mercury','Pushan','fish / drum','nourishment and safe passage']];
const NAK_SPAN=360/27,PADA_SPAN=NAK_SPAN/4;
const nakOf=lon=>{const i=Math.floor(norm(lon)/NAK_SPAN)%27;return{i,name:NAK[i][0],pada:Math.floor((norm(lon)%NAK_SPAN)/PADA_SPAN)+1,lord:NAK[i][1],deity:NAK[i][2],symbol:NAK[i][3],power:NAK[i][4]};};
const navamsaSign=lon=>Math.floor(norm(lon)/PADA_SPAN)%12;
const degIn=lon=>dms(lon);
const sidPos=lon=>`${dms(lon)} ${RASHI[signIdx(lon)]}`;

const EXALT={Sun:0,Moon:1,Mars:9,Mercury:5,Jupiter:3,Venus:11,Saturn:6};
const OWN={Sun:[4],Moon:[3],Mars:[0,7],Mercury:[2,5],Jupiter:[8,11],Venus:[1,6],Saturn:[9,10]};
function dignity(g,s){
  if(!(g in EXALT))return'';
  if(EXALT[g]===s)return'Exalted';
  if((EXALT[g]+6)%12===s)return'Debilitated';
  if(OWN[g].includes(s))return'Own sign';
  return'';
}
const GRAHA_ROLE={Sun:'soul, father, authority and vitality',Moon:'mind, mother, emotions and nourishment',Mars:'energy, courage, siblings and land',
  Mercury:'intellect, speech, trade and learning',Jupiter:'wisdom, teachers, children, dharma and grace',Venus:'love, beauty, comforts, arts and partnership',
  Saturn:'discipline, time, karma, endurance and service',Rahu:'worldly desire, obsession, the foreign and the new',Ketu:'detachment, past mastery, insight and liberation',
  Lagna:'the self, body and the lens through which the whole chart is lived'};
const BHAVA=['Tanu — self, body, temperament','Dhana — wealth, speech, family, food','Sahaja — courage, effort, siblings, skills',
  'Sukha — home, mother, heart, inner contentment','Putra — intelligence, children, creativity, mantra','Ripu — obstacles, health, enemies, service',
  'Kalatra — marriage, partnership, the public','Ayu — longevity, transformation, the hidden, inheritance','Dharma — fortune, teachers, father, higher learning',
  'Karma — career, action, status in the world','Labha — gains, networks, fulfilment of desires','Vyaya — loss, expenditure, retreat, liberation'];
const ORD=n=>n+(['th','st','nd','rd'][(n%100>10&&n%100<14)?0:n%10]||'th');

// ─── Vimshottari dasha ──────────────────────────────────────────────────────
const DASHA_ORDER=['Ketu','Venus','Sun','Moon','Mars','Rahu','Jupiter','Saturn','Mercury'];
const DASHA_YEARS={Ketu:7,Venus:20,Sun:6,Moon:10,Mars:7,Rahu:18,Jupiter:16,Saturn:19,Mercury:17};
const YEAR_MS=365.25*DAY_MS;
function vimshottari(moonLon,birth){
  const n=nakOf(moonLon),frac=(norm(moonLon)%NAK_SPAN)/NAK_SPAN;
  const first=DASHA_ORDER.indexOf(n.lord);
  let t=+birth-frac*DASHA_YEARS[n.lord]*YEAR_MS;
  const mds=[];
  for(let k=0;k<10;k++){
    const lord=DASHA_ORDER[(first+k)%9],len=DASHA_YEARS[lord]*YEAR_MS,start=t;
    const ads=[];let a=start;
    for(let j=0;j<9;j++){const al=DASHA_ORDER[(first+k+j)%9],alen=DASHA_YEARS[lord]*DASHA_YEARS[al]/120*YEAR_MS;ads.push({lord:al,start:new Date(a),end:new Date(a+alen)});a+=alen;}
    mds.push({lord,start:new Date(start),end:new Date(start+len),ads});t+=len;
  }
  return{balance:(1-frac)*DASHA_YEARS[n.lord],mds};
}
function dashaAt(v,d){
  const md=v.mds.find(m=>+d>=+m.start&&+d<+m.end);if(!md)return null;
  const ad=md.ads.find(a=>+d>=+a.start&&+d<+a.end);
  return{md,ad,nextAd:md.ads[md.ads.indexOf(ad)+1]||(v.mds[v.mds.indexOf(md)+1]||{ads:[]}).ads[0],nextMd:v.mds[v.mds.indexOf(md)+1]};
}
const ymd=d=>d.toISOString().slice(0,10);

// ─── Chart calculation ──────────────────────────────────────────────────────
function compute(inp){
  const d=inp.utc;
  const ayan=ayanamsaLahiri(d);
  const lagna=norm(ascLon(d,inp.lat,inp.lon)-ayan),ls=signIdx(lagna);
  const G={};
  GRAHAS.forEach(g=>{
    const lon=sidLon(g,d),s=signIdx(lon);
    G[g]={key:g,lon,sign:s,house:(s-ls+12)%12+1,nak:nakOf(lon),nav:navamsaSign(lon),dig:dignity(g,s),
      retro:g==='Rahu'||g==='Ketu'?true:isRetro(g,d,sidLon)};
  });
  const L={key:'Lagna',lon:lagna,sign:ls,house:1,nak:nakOf(lagna),nav:navamsaSign(lagna)};
  const v=vimshottari(G.Moon.lon,d);
  return{d,ayan,lagna,ls,G,L,v,yogas:findYogas(G,ls),moonSign:G.Moon.sign};
}
function findYogas(G,ls){
  const out=[],kendra=h=>[1,4,7,10].includes(h);
  const fromMoon=g=>(G[g].sign-G.Moon.sign+12)%12+1;
  if(kendra(fromMoon('Jupiter')))out.push({name:'Gaja Kesari Yoga',why:'Jupiter in a kendra (1st/4th/7th/10th) from the Moon',desc:'wisdom, reputation and the ability to overcome difficulty'});
  if(G.Sun.sign===G.Mercury.sign)out.push({name:'Budha-Aditya Yoga',why:'Sun and Mercury in the same sign',desc:'intelligence, articulation and skill'});
  if(G.Moon.sign===G.Mars.sign)out.push({name:'Chandra-Mangala Yoga',why:'Moon and Mars in the same sign',desc:'enterprise, drive and earning power'});
  const MP={Mars:['Ruchaka','courage, leadership and physical vigour'],Mercury:['Bhadra','intellect, eloquence and learning'],
    Jupiter:['Hamsa','righteousness, wisdom and grace'],Venus:['Malavya','beauty, refinement and enjoyment'],Saturn:['Sasa','authority, discipline and endurance']};
  Object.entries(MP).forEach(([g,[n,desc]])=>{
    const dg=G[g].dig;
    if(kendra(G[g].house)&&(dg==='Exalted'||dg==='Own sign'))out.push({name:n+' Yoga (Pancha Mahapurusha)',why:`${g} ${dg.toLowerCase()} in the ${ORD(G[g].house)} house`,desc});
  });
  const flank=['Mars','Mercury','Jupiter','Venus','Saturn'].filter(g=>[2,12].includes(fromMoon(g))||G[g].sign===G.Moon.sign);
  if(!flank.length)out.push({name:'Kemadruma Yoga',why:'no planet (other than Sun and nodes) with or on either side of the Moon',desc:'emotional self-reliance learned through periods of solitude'});
  return out;
}

// ─── Chart drawings ─────────────────────────────────────────────────────────
// signOf(key) → sign index for each body; asc = lagna sign
function northSVG(asc,place,title){
  const S=320,m=S/2,q=S/4;
  const C={1:[m,q],2:[q,q/2.4],3:[q/2.4,q],4:[q,m],5:[q/2.4,3*q],6:[q,S-q/2.4],7:[m,3*q],8:[3*q,S-q/2.4],9:[S-q/2.4,3*q],10:[3*q,m],11:[S-q/2.4,q],12:[3*q,q/2.4]};
  let s=`<rect x="1" y="1" width="${S-2}" height="${S-2}" fill="#fffdf8" stroke="#8a7a60" stroke-width="1.5"/>
    <line x1="0" y1="0" x2="${S}" y2="${S}" stroke="#8a7a60"/><line x1="${S}" y1="0" x2="0" y2="${S}" stroke="#8a7a60"/>
    <path d="M${m},0 L${S},${m} L${m},${S} L0,${m} Z" fill="none" stroke="#8a7a60"/>`;
  for(let h=1;h<=12;h++){
    const sign=(asc+h-1)%12,[x,y]=C[h],items=place[sign]||[];
    const big=[1,4,7,10].includes(h);
    s+=`<text x="${x}" y="${y-(big?22:12)}" text-anchor="middle" font-size="10" fill="#b07010" font-family="Georgia,serif">${sign+1}</text>`;
    items.forEach((t,i)=>{const per=big?3:2,row=Math.floor(i/per),col=i%per,n=Math.min(per,items.length-row*per);
      s+=`<text x="${x+(col-(n-1)/2)*24}" y="${y+(big?-4:2)+row*13}" text-anchor="middle" font-size="11" fill="${t.c||'#2a1a0a'}" font-family="Georgia,serif">${t.t}</text>`;});
  }
  return`<figure style="margin:0;text-align:center;width:min(320px,100%)"><svg viewBox="0 0 ${S} ${S}" style="width:100%">${s}</svg><figcaption class="note">${title}</figcaption></figure>`;
}
function southSVG(asc,place,title){
  const S=320,c=S/4,POS=[[1,0],[2,0],[3,0],[3,1],[3,2],[3,3],[2,3],[1,3],[0,3],[0,2],[0,1],[0,0]];
  let s=`<rect x="1" y="1" width="${S-2}" height="${S-2}" fill="#fffdf8" stroke="#8a7a60" stroke-width="1.5"/><rect x="${c}" y="${c}" width="${2*c}" height="${2*c}" fill="#faf7f0" stroke="#8a7a60"/>`;
  POS.forEach(([cx,cy],sign)=>{
    const x=cx*c,y=cy*c,items=place[sign]||[];
    s+=`<rect x="${x}" y="${y}" width="${c}" height="${c}" fill="none" stroke="#8a7a60"/>
      <text x="${x+4}" y="${y+11}" font-size="8.5" fill="#b07010" font-family="Georgia,serif">${RASHI_ABBR[sign]}</text>`;
    if(sign===asc)s+=`<line x1="${x}" y1="${y+16}" x2="${x+16}" y2="${y}" stroke="#b07010" stroke-width="1.5"/>`;
    items.forEach((t,i)=>s+=`<text x="${x+16+(i%2)*28}" y="${y+28+Math.floor(i/2)*13}" font-size="11" fill="${t.c||'#2a1a0a'}" font-family="Georgia,serif">${t.t}</text>`);
  });
  s+=`<text x="${S/2}" y="${S/2+4}" text-anchor="middle" font-size="12" fill="#8a7a60" font-family="Georgia,serif">${title}</text>`;
  return`<figure style="margin:0;text-align:center;width:min(320px,100%)"><svg viewBox="0 0 ${S} ${S}" style="width:100%">${s}</svg><figcaption class="note">${title}</figcaption></figure>`;
}
function placements(c,useNav){
  const place={},add=(s,t)=>(place[s]=place[s]||[]).push(t);
  if(useNav)add(c.L.nav,{t:'As',c:'#b07010'});
  GRAHAS.forEach(g=>{const x=c.G[g];add(useNav?x.nav:x.sign,{t:ABBR[g]+(x.retro&&g!=='Rahu'&&g!=='Ketu'?'ᴿ':''),c:x.dig==='Exalted'?'#1a6b48':x.dig==='Debilitated'?'#8b2050':null});});
  return place;
}
function chartsHTML(c,style){
  const f=style==='south'?southSVG:northSVG;
  return f(c.ls,placements(c,false),'Rashi (D1)')+f(c.L.nav,placements(c,true),'Navamsa (D9)');
}
// Both styles are rendered; the buttons only switch which one shows.
const VSTYLE_JS="const w=this.closest('.vedic-wrap');w.querySelectorAll('.vstyle').forEach(b=>b.classList.toggle('on',b===this));w.querySelectorAll('.vcharts').forEach(d=>d.hidden=d.dataset.s!==this.dataset.s)";
function chartHTML(c){
  const rows=[c.L,...GRAHAS.map(g=>c.G[g])].map(x=>[x.key==='Lagna'?'<b>Lagna</b>':`${x.key} <span class="dim">${SKT[x.key]}</span>${x.retro&&x.key!=='Rahu'&&x.key!=='Ketu'?' <span class="rx">℞</span>':''}`,
    sidPos(x.lon),{cls:'mono',html:ORD(x.house)},`${x.nak.name} ${x.nak.pada}`,{cls:'dim',html:x.nak.lord},RASHI[x.nav],x.dig?`<span class="${x.dig==='Debilitated'?'c-hard':'c-soft'}">${x.dig}</span>`:'']);
  return`<div class="vedic-wrap"><style>.vstyle{width:auto;padding:4px 12px;font-size:.78rem;background:#fff;color:var(--deep);border:1px solid var(--rule);border-radius:4px;cursor:pointer;font-family:var(--serif)}.vstyle.on{background:var(--deep);color:#fff}.vcharts:not([hidden]){display:flex!important}</style>
  <div style="text-align:center;margin-bottom:10px"><button class="vstyle on" data-s="north" onclick="${VSTYLE_JS}">North Indian</button>
    <button class="vstyle" data-s="south" onclick="${VSTYLE_JS}">South Indian</button></div>
  <div class="vcharts" data-s="north" style="display:flex;flex-wrap:wrap;gap:20px;justify-content:center;margin-bottom:18px">${chartsHTML(c,'north')}</div>
  <div class="vcharts" data-s="south" hidden style="flex-wrap:wrap;gap:20px;justify-content:center;margin-bottom:18px">${chartsHTML(c,'south')}</div></div>
  <div style="overflow-x:auto">${tableHTML(['Graha','Sidereal position','House','Nakshatra · pada','Nak. lord','Navamsa','Dignity'],rows)}</div>
  <p class="note">Ayanamsa (Lahiri) at birth: ${dms(c.ayan)} · whole-sign houses from Lagna · mean nodes · ᴿ retrograde · green exalted · red debilitated</p>
  ${c.yogas.length?'<p class="note"><b>Yogas:</b> '+c.yogas.map(y=>y.name).join(' · ')+'</p>':''}`;
}
function positionsHTML(c){
  const rows=c.v.mds.slice(0,9).map(m=>[`<b>${m.lord}</b>`,ymd(m.start),ymd(m.end),{cls:'dim',html:m.ads.map(a=>`${ABBR[a.lord]} ${ymd(a.start).slice(0,7)}`).join(' · ')}]);
  return toggleNext('Show Vimshottari dasha timeline')+`<div class="eph-table">${tableHTML(['Mahadasha','Start','End','Antardashas (start month)'],rows)}
    <p class="note">Balance at birth: ${c.v.balance.toFixed(2)} years of ${c.v.mds[0].lord} (Moon in ${c.G.Moon.nak.name}). Years of 365.25 days.</p></div>`;
}

// ─── Panchang, gochara and the forecast ─────────────────────────────────────
const TITHI=['Pratipada','Dwitiya','Tritiya','Chaturthi','Panchami','Shashthi','Saptami','Ashtami','Navami','Dashami','Ekadashi','Dwadashi','Trayodashi','Chaturdashi'];
const YOGA27=['Vishkambha','Priti','Ayushman','Saubhagya','Shobhana','Atiganda','Sukarma','Dhriti','Shula','Ganda','Vriddhi','Dhruva','Vyaghata','Harshana','Vajra','Siddhi','Vyatipata','Variyana','Parigha','Shiva','Siddha','Sadhya','Shubha','Shukla','Brahma','Indra','Vaidhriti'];
const KARANA7=['Bava','Balava','Kaulava','Taitila','Gara','Vanija','Vishti'];
const VARA=['Ravivara (Sun)','Somavara (Moon)','Mangalavara (Mars)','Budhavara (Mercury)','Guruvara (Jupiter)','Shukravara (Venus)','Shanivara (Saturn)'];
const TARA=['Janma','Sampat','Vipat','Kshema','Pratyari','Sadhaka','Vadha','Mitra','Parama Mitra'];
const TARA_Q=['mixed — the birth star','wealth, good','danger, caution','well-being, good','obstacles, caution','accomplishment, good','destruction, avoid new starts','friendship, good','great friendship, very good'];
function panchang(d){
  const su=sidLon('Sun',d),mo=sidLon('Moon',d),el=norm(mo-su);
  const ti=Math.floor(el/12);           // 0..29
  const paksha=ti<15?'Shukla':'Krishna';
  const tname=ti===14?'Purnima':ti===29?'Amavasya':TITHI[ti%15];
  const k=Math.floor(el/6);
  const karana=k===0?'Kimstughna':k>=57?['Shakuni','Chatushpada','Naga'][k-57]:KARANA7[(k-1)%7];
  return{tithi:`${paksha} ${tname}`,tithiNum:ti+1,nak:nakOf(mo),yoga:YOGA27[Math.floor(norm(su+mo)/NAK_SPAN)%27],karana,vara:VARA[new Date(d).getDay()],moonSign:signIdx(mo)};
}
function sadeSati(c,d){
  const s=signIdx(sidLon('Saturn',d)),rel=(s-c.moonSign+12)%12;
  if(rel===11)return'Sade Sati — rising phase (Saturn in the 12th from the Moon)';
  if(rel===0)return'Sade Sati — peak phase (Saturn over the natal Moon sign)';
  if(rel===1)return'Sade Sati — setting phase (Saturn in the 2nd from the Moon)';
  if(rel===3)return'Kantaka Shani — Saturn in the 4th from the Moon';
  if(rel===7)return'Ashtama Shani — Saturn in the 8th from the Moon';
  return'Not in Sade Sati';
}
const tara=(c,moonLon)=>{const n=(nakOf(moonLon).i-c.G.Moon.nak.i+27)%27;return{name:TARA[n%9],q:TARA_Q[n%9]};};
function gochara(c,d){
  return GRAHAS.map(g=>{const lon=sidLon(g,d),s=signIdx(lon);
    return{g,lon,s,nak:nakOf(lon),fromLagna:(s-c.ls+12)%12+1,fromMoon:(s-c.moonSign+12)%12+1,retro:g==='Rahu'||g==='Ketu'?false:isRetro(g,d,sidLon)};});
}
function vedicForecast(c,start,days){
  const out=[],slow=GRAHAS.filter(g=>g!=='Moon');
  let prev=gochara(c,start),prevP=panchang(start);
  const st=findStations(['Mars','Mercury','Jupiter','Venus','Saturn'],start,days,sidLon);
  for(let i=1;i<=days;i++){
    const base=new Date(+start+i*DAY_MS);base.setUTCHours(0,30,0,0);   // ≈ sunrise in India
    const g=gochara(c,base),p=panchang(base),rows=[];
    st.filter(x=>x.day===i).forEach(x=>rows.push(stationRow(x)));
    slow.forEach((k,j)=>{const a=prev[GRAHAS.indexOf(k)],b=g[GRAHAS.indexOf(k)];
      if(a.s!==b.s)rows.push(`<div class="fc-row"><span>➜</span><span class="who">${k}</span><span class="what">enters <b>${rashi(b.s)}</b></span><span class="dim">your ${ORD(b.fromLagna)} from Lagna · ${ORD(b.fromMoon)} from Moon</span>${pill(false)}</div>`);});
    const t=tara(c,g[1].lon);
    const moonRel=g[1].fromMoon;
    rows.push(`<div class="fc-row"><span>☽</span><span class="who">Moon</span><span class="what">${p.nak.name} · ${RASHI[g[1].s]}</span><span class="dim">Tara: <b>${t.name}</b> (${t.q})${moonRel===8?' · <b class="c-hard">Chandrashtama</b> (8th from your Moon)':''}</span></div>`);
    if(/Ekadashi|Purnima|Amavasya/.test(p.tithi)&&p.tithi!==prevP.tithi)rows.push(`<div class="fc-row"><span>✺</span><span class="what"><b>${p.tithi}</b></span><span class="dim">observance day</span></div>`);
    out.push({label:dayLabel(base),rows});prev=g;prevP=p;
  }
  return out;
}
function transitsHTML(c){
  const now=new Date(),p=panchang(now),g=gochara(c,now),da=dashaAt(c.v,now),t=tara(c,g[1].lon);
  const rows=g.map(x=>[`${x.g}${x.retro?' <span class="rx">℞</span>':''}`,sidPos(x.lon),`${x.nak.name} ${x.nak.pada}`,{cls:'mono',html:ORD(x.fromLagna)},{cls:'mono',html:ORD(x.fromMoon)}]);
  return`<div class="section">
    ${secH('Panchang & Dasha Now',longDate(now))}
    <div class="grid2">
      <div class="box" style="margin:0"><dl class="kv">
        <dt>Vara</dt><dd>${p.vara}</dd><dt>Tithi</dt><dd>${p.tithi}</dd><dt>Nakshatra</dt><dd>${p.nak.name} (pada ${p.nak.pada})</dd>
        <dt>Yoga</dt><dd>${p.yoga}</dd><dt>Karana</dt><dd>${p.karana}</dd><dt>Tara bala</dt><dd>${t.name} — ${t.q}</dd></dl>
        <p class="note">Instantaneous values for this moment (not sunrise-based).</p></div>
      <div class="box" style="margin:0"><dl class="kv">
        <dt>Mahadasha</dt><dd><b>${da?da.md.lord:'—'}</b> ${da?`until ${ymd(da.md.end)}`:''}</dd>
        <dt>Antardasha</dt><dd><b>${da&&da.ad?da.ad.lord:'—'}</b> ${da&&da.ad?`until ${ymd(da.ad.end)}`:''}</dd>
        <dt>Next</dt><dd>${da&&da.nextAd?`${da.nextAd.lord} antardasha from ${ymd(da.nextAd.start)}`:'—'}</dd>
        <dt>Saturn</dt><dd>${sadeSati(c,now)}</dd></dl></div>
    </div>
    ${secH('🪐 Gochara (Transits)')}
    <div style="overflow-x:auto;margin-bottom:22px">${tableHTML(['Graha','Sidereal position','Nakshatra','From Lagna','From Moon'],rows)}</div>
    ${secH('14-Day Forecast')}
    <p class="tagline">Sign ingresses, stations, the Moon’s daily nakshatra with your Tara bala, Chandrashtama and observance days. Sampled daily at 00:30 UTC (about sunrise in India).</p>
    <div class="box">${forecastHTML(vedicForecast(c,now,14))}</div>
  </div>`;
}

// ─── Reading (Jyotish language only; computed data only) ────────────────────
function readingData(c){
  const now=new Date(),p=panchang(now),g=gochara(c,now),da=dashaAt(c.v,now),t=tara(c,g[1].lon);
  const sky=g.map(x=>`${x.g} in ${rashi(x.s)}, ${x.nak.name} nakshatra${x.retro?' (retrograde)':''}`).join('\n');
  const pan=`Vara ${p.vara}; Tithi ${p.tithi}; Nakshatra ${p.nak.name} (deity ${p.nak.deity}); Yoga ${p.yoga}; Karana ${p.karana}`;
  const personal=[
    da?`Mahadasha: ${da.md.lord} (until ${ymd(da.md.end)}); Antardasha: ${da.ad.lord} (until ${ymd(da.ad.end)})`:'',
    `Natal: ${rashi(c.ls)} Lagna; Moon in ${rashi(c.moonSign)}, ${c.G.Moon.nak.name} nakshatra`,
    sadeSati(c,now),`Today's Tara bala from the birth star: ${t.name} (${t.q})`,
    ...g.filter(x=>x.g!=='Moon').map(x=>`${x.g} transiting the ${ORD(x.fromLagna)} house from Lagna and ${ORD(x.fromMoon)} from the Moon`)].filter(Boolean).join('\n');
  const week=vedicForecast(c,now,7).map(d=>d.label+': '+d.rows.map(r=>r.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).join('; ')).join('\n');
  return{name:c.input.name||'',sky,pan,personal,week,dasha:da?`${da.md.lord}–${da.ad.lord}`:'—'};
}
const VOICE='You are a traditional Jyotish (Vedic astrology) guide working in the sidereal zodiac with the Lahiri ayanamsa. Use only Jyotish concepts.';
const SECTIONS=[
  {id:1,icon:'🌅',title:'The Present Signature',desc:'Today’s Panchang and the grahas in the sky',
   prompt:d=>VOICE+' Here is today’s sky (internal — do not list it):\n\nPanchang: '+d.pan+'\n\nGrahas:\n'+d.sky+'\n\n'+
     'Write a 200–250 word reading on the quality of this day and season — what the Panchang favours, and the mood the grahas set. Warm, plain language; use Sanskrit terms sparingly and explain them.',
   astroPrompt:d=>'Give a 120–150 word technical Jyotish note on this Panchang and the graha positions (signs, nakshatras, retrogrades):\n\n'+d.pan+'\n'+d.sky},
  {id:2,icon:'🪔',title:'Your Grahas Now',desc:'Dasha, gochara and Sade Sati for you',
   prompt:d=>VOICE+' Data about one person (internal — do not list it):\n\n'+(d.name?'Person: '+d.name+'\n':'')+d.personal+'\n\n'+
     'Write a 200–250 word reading in second person on the current chapter of their life: the dasha period as the main story, with transits from Lagna and Moon colouring it, and Saturn’s position. Grounded and encouraging; no fatalism.',
   astroPrompt:d=>'Give a 120–150 word technical Jyotish summary of this dasha and gochara picture:\n\n'+d.personal},
  {id:3,icon:'🔭',title:'The Week Ahead',desc:'The Moon’s path and ingresses over 7 days',
   prompt:d=>VOICE+' Here are the next 7 days for one person (internal — do not quote dates or list items):\n\n'+d.week+'\n\nCurrent dasha: '+d.dasha+'\n\n'+
     'Write a 200–250 word reading on the arc of the coming week — which days support beginnings, which call for care, and the overall rhythm. Second person; no dates.',
   astroPrompt:d=>'Give a 120–150 word technical Jyotish summary of these upcoming days (tara bala, ingresses, stations, tithis):\n\n'+d.week},
  {id:4,icon:'✦',title:'Sadhana',desc:'A simple practice for this period',
   prompt:d=>VOICE+' For a person in '+d.dasha+' dasha, with this picture:\n'+d.personal+'\n\n'+
     'Suggest one simple, gentle sadhana (70–90 words) suited to this period — such as a mantra, a day of observance, an act of seva or a reflection. Practical, respectful, no fear-based remedies or purchases.'}
];

// ─── Guide (each item prompt holds only that item's data) ──────────────────
function grahaItems(c){
  return[c.L,...GRAHAS.map(g=>c.G[g])].map(x=>{
    const isL=x.key==='Lagna',lord=RASHI_LORD[x.sign];
    return{title:isL?'Lagna (Ascendant)':`${x.key} · ${SKT[x.key]}`,code:sidPos(x.lon),
      sub:isL?`Lagna lord: ${lord}`:`${ORD(x.house)} house${x.dig?' · '+x.dig:''}${x.retro&&x.key!=='Rahu'&&x.key!=='Ketu'?' · retrograde':''}`,role:GRAHA_ROLE[x.key],
      prompt:VOICE+' Explain one placement in a person’s Rashi chart.\n\n'+(isL?`Lagna in ${rashi(x.sign)}, ruled by ${lord}.`:
        `${x.key} (${SKT[x.key]}) — karaka of ${GRAHA_ROLE[x.key]} — in ${rashi(x.sign)}, the ${ORD(x.house)} house (${BHAVA[x.house-1]}). Sign lord: ${lord}.${x.dig?' Dignity: '+x.dig+'.':''}${x.retro&&x.key!=='Rahu'&&x.key!=='Ketu'?' Retrograde.':''}`)+'\n\n'+
        'Write 150–190 words, second person: what this placement shows about '+(isL?'their nature, body and approach to life':'this area of their life')+', its strengths and its lessons. Warm, no headings.'};
  });
}
function nakItems(c){
  return[c.L,...GRAHAS.map(g=>c.G[g])].map(x=>{
    const n=x.nak,who=x.key==='Lagna'?'Lagna':x.key;
    return{title:`${who} in ${n.name}`,code:`pada ${n.pada}`,sub:`Lord ${n.lord} · deity ${n.deity} · symbol ${n.symbol}`,role:`power: ${n.power}`,
      prompt:VOICE+' Explain one nakshatra placement in a person’s chart.\n\n'+who+' in '+n.name+' nakshatra, pada '+n.pada+'. Nakshatra lord: '+n.lord+'. Deity: '+n.deity+'. Symbol: '+n.symbol+'. Shakti (power): '+n.power+'.'+
        (who==='Moon'?' This is the janma nakshatra (birth star).':'')+'\n\n'+
        'Write 140–180 words, second person: the nature of this nakshatra through its deity, symbol and shakti, and how it colours '+(who==='Lagna'?'their whole presence':who+'’s significations')+'. No headings.'};
  });
}
function dashaItems(c){
  const now=new Date(),da=dashaAt(c.v,now);if(!da)return[];
  const md=da.md,future=c.v.mds.filter(m=>+m.start>+now).slice(0,3);
  const one=(label,lord,start,end,extra)=>({title:label,code:lord,sub:`${ymd(start)} → ${ymd(end)}`,role:GRAHA_ROLE[lord],
    prompt:VOICE+' Explain one dasha period for a person.\n\n'+label+': '+lord+' ('+SKT[lord]+'), '+ymd(start)+' to '+ymd(end)+'.\nIn their birth chart '+lord+' is in '+rashi(c.G[lord].sign)+', the '+ORD(c.G[lord].house)+' house'+(c.G[lord].dig?', '+c.G[lord].dig:'')+'.'+(extra||'')+'\n\n'+
      'Write 150–190 words, second person: the themes this period brings given that natal placement, what it asks of them and how to use it well. No headings.'});
  return[one('Current Mahadasha',md.lord,md.start,md.end),
    one('Current Antardasha',da.ad.lord,da.ad.start,da.ad.end,` This runs within the ${md.lord} mahadasha.`),
    ...(da.nextAd?[one('Next Antardasha',da.nextAd.lord,da.nextAd.start,da.nextAd.end)]:[]),
    ...future.map(m=>one('Upcoming Mahadasha',m.lord,m.start,m.end))];
}
function yogaItems(c){
  return c.yogas.map(y=>({title:y.name,code:'',sub:y.why,role:y.desc,
    prompt:VOICE+' Explain one yoga in a person’s chart.\n\n'+y.name+': formed by '+y.why+'. Traditionally associated with '+y.desc+'.\n\n'+
      'Write 120–160 words, second person: how this yoga tends to show itself, and how to bring out its best. Balanced, no exaggerated promises. No headings.'}));
}
const ov=(label,list)=>VOICE+' Write a 200–260 word overview of the '+label+' in one person’s chart, as one connected picture. Second person, warm, no headings or lists.\n\n'+list;

// ─── Partner readings (paid) ────────────────────────────────────────────────
// Your chart beside another: a person (Ashtakoota / Guna Milan), a business
// (its founding chart), or a moment (the next new or full Moon, or a year's
// Varshaphala). Every fact is calculated here; the AI only writes from them.
// Scoring tables: the common North Indian forms. Where a classical rule depends
// on bride/groom roles and none is given, the two directions are averaged.
const NAISARGIKA={ // natural friendships: [friends, enemies]; the rest are neutral
  Sun:[['Moon','Mars','Jupiter'],['Venus','Saturn']],Moon:[['Sun','Mercury'],[]],
  Mars:[['Sun','Moon','Jupiter'],['Mercury']],Mercury:[['Sun','Venus'],['Moon']],
  Jupiter:[['Sun','Moon','Mars'],['Mercury','Venus']],Venus:[['Mercury','Saturn'],['Sun','Moon']],
  Saturn:[['Mercury','Venus'],['Sun','Moon','Mars']]};
const relation=(a,b)=>a===b?'friend':NAISARGIKA[a][0].includes(b)?'friend':NAISARGIKA[a][1].includes(b)?'enemy':'neutral';
const MAITRI={'friend|friend':5,'friend|neutral':4,'neutral|neutral':3,'enemy|friend':1,'enemy|neutral':0.5,'enemy|enemy':0};
const VARNA_OF=[1,2,0,3,1,2,0,3,1,2,0,3]; // by Moon sign: 0 Shudra, 1 Kshatriya, 2 Vaishya, 3 Brahmin
const VARNA=['Shudra','Vaishya','Kshatriya','Brahmin'];
const VARNA_RANK=[0,2,1,3]; // index into VARNA by VARNA_OF value
const VASHYA=['Chatushpada (four-footed)','Manava (human)','Jalachara (water)','Vanachara (wild)','Keeta (insect)'];
function vashyaOf(lon){const s=signIdx(lon),half=(norm(lon)%30)<15;
  return [0,0,1,2,3,1,1,4,half?1:0,half?0:2,1,2][s];}
const VASHYA_PTS=[[2,1,1,0.5,1],[1,2,0.5,0,1],[1,0.5,2,1,1],[0.5,0,1,2,0],[1,1,1,0,2]]; // rows groom, columns bride
const YONI=['Horse','Elephant','Sheep','Serpent','Dog','Cat','Rat','Cow','Buffalo','Tiger','Deer','Monkey','Mongoose','Lion'];
const YONI_OF=[0,1,2,3,3,4,5,2,5,6,6,7,8,9,8,9,10,10,4,11,12,11,13,0,13,7,1]; // by nakshatra
const YONI_PTS=[
  [4,2,2,3,2,2,2,1,0,1,3,3,2,1],[2,4,3,3,2,2,2,2,3,1,2,3,2,0],[2,3,4,2,1,2,1,3,3,1,2,0,3,1],[3,3,2,4,2,1,1,1,1,2,2,2,0,2],
  [2,2,1,2,4,2,1,2,2,1,0,2,1,1],[2,2,2,1,2,4,0,2,2,1,3,3,2,1],[2,2,1,1,1,0,4,2,2,2,2,2,1,2],[1,2,3,1,2,2,2,4,3,0,3,2,2,1],
  [0,3,3,1,2,2,2,3,4,1,2,2,2,1],[1,1,1,2,1,1,2,0,1,4,1,1,2,1],[3,2,2,2,0,3,2,3,2,1,4,2,2,1],[3,3,0,2,2,3,2,2,2,1,2,4,3,2],
  [2,2,3,0,1,2,1,2,2,2,2,3,4,2],[1,0,1,2,1,1,2,1,1,1,1,2,2,4]];
const GANA=['Deva','Manushya','Rakshasa'];
const GANA_OF=[0,1,2,1,0,1,0,0,2,2,1,1,0,2,0,2,0,2,2,1,1,0,2,2,1,1,0]; // by nakshatra
const GANA_PTS=[[6,6,0],[5,6,0],[1,0,6]]; // rows groom, columns bride
const NADI=['Adi','Madhya','Antya'];
const nadiOf=i=>[0,1,2,2,1,0][i%6];
const BAD_TARA=new Set([2,4,6]); // Vipat, Pratyari, Vadha
const taraIdx=(from,to)=>(to-from+27)%27%9;
const signDist=(a,b)=>(b-a+12)%12+1;
// role: 'bride' | 'groom' | '' (you are … ); directional scores averaged when ''.
function directional(fn,you,other,role){
  if(role==='groom')return fn(you,other);
  if(role==='bride')return fn(other,you);
  return (fn(you,other)+fn(other,you))/2;
}
function ashtakoota(A,B,role){
  const mA=A.G.Moon,mB=B.G.Moon,nA=mA.nak.i,nB=mB.nak.i;
  const out=[];
  const varna=(g,b)=>VARNA_RANK[VARNA_OF[g.moonSign]]>=VARNA_RANK[VARNA_OF[b.moonSign]]?1:0;
  out.push({key:'varna',name:'Varna',max:1,score:directional(varna,A,B,role),
    detail:`${VARNA[VARNA_RANK[VARNA_OF[A.moonSign]]]} and ${VARNA[VARNA_RANK[VARNA_OF[B.moonSign]]]}`,about:'temperament and spiritual outlook'});
  const vash=(g,b)=>VASHYA_PTS[vashyaOf(g.G.Moon.lon)][vashyaOf(b.G.Moon.lon)];
  out.push({key:'vashya',name:'Vashya',max:2,score:directional(vash,A,B,role),
    detail:`${VASHYA[vashyaOf(mA.lon)]} and ${VASHYA[vashyaOf(mB.lon)]}`,about:'mutual pull and influence'});
  const t1=taraIdx(nA,nB),t2=taraIdx(nB,nA);
  out.push({key:'tara',name:'Tara',max:3,score:(BAD_TARA.has(t1)?0:1.5)+(BAD_TARA.has(t2)?0:1.5),
    detail:`${TARA[t1]} one way, ${TARA[t2]} the other`,about:'how your birth stars support each other'});
  out.push({key:'yoni',name:'Yoni',max:4,score:YONI_PTS[YONI_OF[nA]][YONI_OF[nB]],
    detail:`${YONI[YONI_OF[nA]]} and ${YONI[YONI_OF[nB]]}`,about:'instinct, intimacy and physical ease'});
  const lA=RASHI_LORD[A.moonSign],lB=RASHI_LORD[B.moonSign];
  const pair=[relation(lA,lB),relation(lB,lA)].sort().join('|');
  out.push({key:'maitri',name:'Graha Maitri',max:5,score:lA===lB?5:MAITRI[pair],
    detail:`${lA} and ${lB} (Moon-sign lords)`,about:'friendship of minds'});
  const gana=(g,b)=>GANA_PTS[GANA_OF[g.G.Moon.nak.i]][GANA_OF[b.G.Moon.nak.i]];
  out.push({key:'gana',name:'Gana',max:6,score:directional(gana,A,B,role),
    detail:`${GANA[GANA_OF[nA]]} and ${GANA[GANA_OF[nB]]}`,about:'nature and temperament'});
  const d=signDist(A.moonSign,B.moonSign),bad=[2,12,5,9,6,8].includes(d);
  out.push({key:'bhakoot',name:'Bhakoot',max:7,score:bad?0:7,
    detail:`Moons ${d}/${signDist(B.moonSign,A.moonSign)} from each other`,about:'emotional rhythm, family and prosperity'});
  const same=nadiOf(nA)===nadiOf(nB);
  out.push({key:'nadi',name:'Nadi',max:8,score:same?0:8,
    detail:`${NADI[nadiOf(nA)]} and ${NADI[nadiOf(nB)]}`,about:'constitution and long-term wellbeing'});
  return out;
}
const MANGLIK_HOUSES=[1,2,4,7,8,12];
function manglik(c){
  const fromLagna=c.G.Mars.house,fromMoon=(c.G.Mars.sign-c.moonSign+12)%12+1;
  return{lagna:MANGLIK_HOUSES.includes(fromLagna),moon:MANGLIK_HOUSES.includes(fromMoon),fromLagna,fromMoon};
}
const houseIn=(c,lon)=>(signIdx(lon)-c.ls+12)%12+1;
const houseFromMoon=(c,lon)=>(signIdx(lon)-c.moonSign+12)%12+1;
const GOOD_HOUSES=new Set([1,2,4,5,7,9,10,11]);
const toneOfHouse=h=>[6,8,12].includes(h)?'hard':GOOD_HOUSES.has(h)?'good':'mixed';
function place(c,lon){return `${RASHI[signIdx(lon)]}, your ${ORD(houseIn(c,lon))} house (${BHAVA[houseIn(c,lon)-1].split(' — ')[1]})`;}
const fmtWhen=(d,tz)=>{try{return new Intl.DateTimeFormat('en-AU',{timeZone:tz,dateStyle:'medium',timeStyle:'short'}).format(d);}catch(e){return d.toISOString().slice(0,16).replace('T',' ')+' UTC';}};

function partnerPerson(A,B,role){
  const k=ashtakoota(A,B,role),total=k.reduce((a,x)=>a+x.score,0);
  const band=total>=28?'excellent':total>=18?'workable to good':'challenging';
  const mA=manglik(A),mB=manglik(B),isM=m=>m.lagna||m.moon;
  const manglikNote=isM(mA)&&isM(mB)?'Both charts carry Mangal Dosha, which tradition treats as cancelling out.'
    :isM(mA)||isM(mB)?'One chart carries Mangal Dosha and the other doesn’t; tradition asks for care here.':'Neither chart carries Mangal Dosha.';
  const sections=[
    {title:'Ashtakoota (Guna Milan)',rows:k.map(x=>({label:x.name,value:`${x.score} / ${x.max}`,note:x.detail+' · '+x.about,tone:x.score>=x.max*0.75?'good':x.score===0?'hard':'mixed'}))},
    {title:'Mangal Dosha',rows:[
      {label:'You',value:isM(mA)?'present':'absent',note:`Mars in the ${ORD(mA.fromLagna)} from Lagna, ${ORD(mA.fromMoon)} from the Moon`,tone:isM(mA)?'mixed':'good'},
      {label:'Them',value:isM(mB)?'present':'absent',note:`Mars in the ${ORD(mB.fromLagna)} from Lagna, ${ORD(mB.fromMoon)} from the Moon`,tone:isM(mB)?'mixed':'good'},
      {label:'Together',value:'',note:manglikNote,tone:isM(mA)!==isM(mB)?'mixed':'good'}]},
    {title:'Where you land in each other’s charts',rows:[
      {label:'Their Moon',value:'',note:place(A,B.G.Moon.lon),tone:toneOfHouse(houseIn(A,B.G.Moon.lon))},
      {label:'Their Lagna',value:'',note:place(A,B.lagna),tone:toneOfHouse(houseIn(A,B.lagna))},
      {label:'Their Venus',value:'',note:place(A,B.G.Venus.lon),tone:toneOfHouse(houseIn(A,B.G.Venus.lon))},
      {label:'Your Moon',value:'',note:`${RASHI[A.moonSign]}, their ${ORD(houseIn(B,A.G.Moon.lon))} house`,tone:toneOfHouse(houseIn(B,A.G.Moon.lon))},
      {label:'Your Lagna',value:'',note:`${RASHI[A.ls]}, their ${ORD(houseIn(B,A.lagna))} house`,tone:toneOfHouse(houseIn(B,A.lagna))}]}];
  const facts=['Ashtakoota total: '+total+' / 36 ('+band+').',...k.map(x=>`${x.name} ${x.score}/${x.max}: ${x.detail}`),
    'Mangal Dosha: '+manglikNote,
    `Your Moon: ${RASHI[A.moonSign]}, ${A.G.Moon.nak.name}. Their Moon: ${RASHI[B.moonSign]}, ${B.G.Moon.nak.name}.`,
    `Your Lagna: ${RASHI[A.ls]}. Their Lagna: ${RASHI[B.ls]}.`,
    ...sections[2].rows.map(r=>r.label+': '+r.note)].join('\n');
  return{kind:'person',title:'You and them',score:{total,max:36,band},sections,facts,
    prompt:VOICE+' Read the compatibility of two people from the facts below (Ashtakoota and chart overlays). The person asking is "you"; the other is "them". '+
      'Write 260–340 words in second person, warm and honest: where the bond is naturally easy, where it asks for care, and one or two practical ways to honour both. '+
      'Treat the score as one traditional lens, not a verdict. No headings or lists. Never predict break-ups, illness or death.\n\n'+facts};
}

function partnerBusiness(A,B){
  const t1=taraIdx(A.G.Moon.nak.i,B.G.Moon.nak.i),t2=taraIdx(B.G.Moon.nak.i,A.G.Moon.nak.i);
  const lA=RASHI_LORD[A.moonSign],lB=RASHI_LORD[B.ls];
  const pair=[relation(lA,lB),relation(lB,lA)].sort().join('|'),maitri=lA===lB?5:MAITRI[pair];
  const d=signDist(A.moonSign,B.moonSign);
  const rows=[
    {label:'Tara (star harmony)',value:TARA[t1],note:`From your birth star to its Moon’s star: ${TARA_Q[t1]}. The other way: ${TARA[t2]} (${TARA_Q[t2]}).`,tone:BAD_TARA.has(t1)?'hard':'good'},
    {label:'Lords in friendship',value:`${maitri} / 5`,note:`Your Moon-sign lord ${lA} and its Lagna lord ${lB}`,tone:maitri>=4?'good':maitri<=1?'hard':'mixed'},
    {label:'Moon to Moon',value:`${d}/${signDist(B.moonSign,A.moonSign)}`,note:[2,12,5,9,6,8].includes(d)?'A Bhakoot pairing tradition treats with caution':'An easy Bhakoot pairing',tone:[2,12,5,9,6,8].includes(d)?'hard':'good'}];
  const lands=['Lagna','Sun','Moon','Jupiter','Saturn'].map(g=>{const lon=g==='Lagna'?B.lagna:B.G[g].lon;
    return{label:'Its '+g,value:'',note:place(A,lon),tone:toneOfHouse(houseIn(A,lon))};});
  const sections=[{title:'Harmony with your chart',rows},{title:'Where it lands in your chart',rows:lands},
    {title:'Its own chart',rows:[{label:'Lagna',value:RASHI[B.ls],note:`Lagna lord ${RASHI_LORD[B.ls]}`,tone:'mixed'},
      {label:'Moon',value:RASHI[B.moonSign],note:`${B.G.Moon.nak.name} nakshatra`,tone:'mixed'},
      ...(B.yogas.length?[{label:'Yogas',value:'',note:B.yogas.map(y=>y.name).join(', '),tone:'mixed'}]:[])]}];
  const facts=[...rows,...lands,...sections[2].rows].map(r=>r.label+': '+(r.value?r.value+' — ':'')+r.note).join('\n')+
    `\nYour Lagna: ${RASHI[A.ls]}. Your Moon: ${RASHI[A.moonSign]}, ${A.G.Moon.nak.name}.`;
  return{kind:'business',title:'You and the business',sections,facts,
    prompt:VOICE+' Read how a person’s chart sits with a business’s founding chart (its "birth"), from the facts below. '+
      'Write 240–320 words in second person: where the business naturally supports you, where it may strain you, and how to work with it well. '+
      'Practical and balanced; no financial promises or predictions of failure. No headings or lists.\n\n'+facts};
}

function partnerMoment(A,kind,opts){
  const now=opts.now||new Date();
  let when,label;
  if(kind==='year'){
    const Y=opts.year,birthY=A.d.getUTCFullYear(),sun0=A.G.Sun.lon;
    let d=new Date(Date.UTC(Y,0,1));
    for(let i=0;i<2;i++){const t=Astronomy.SearchSunLongitude(norm(sun0+ayanamsaLahiri(d)),new Date(+d-(i?3*DAY_MS:0)),i?10:370);if(!t)break;d=t.date;}
    when=d;label=`Your ${Y} solar year (Varshaphala)`;
    const V=compute({utc:when,lat:opts.lat,lon:opts.lon});
    const age=Y-birthY,muntha=(A.ls+age)%12,munthaHouse=(muntha-V.ls+12)%12+1;
    const da=dashaAt(A.v,when);
    const rows=[
      {label:'Year begins',value:fmtWhen(when,opts.tz),note:'when the Sun returns to its birth position (sidereal)',tone:'mixed'},
      {label:'Year Lagna',value:RASHI[V.ls],note:`your natal ${ORD((V.ls-A.ls+12)%12+1)} house rising for the year`,tone:toneOfHouse((V.ls-A.ls+12)%12+1)},
      {label:'Muntha',value:RASHI[muntha],note:`in the year chart’s ${ORD(munthaHouse)} house (${BHAVA[munthaHouse-1].split(' — ')[1]})`,tone:toneOfHouse(munthaHouse)},
      {label:'Year Moon',value:`${RASHI[V.moonSign]} · ${V.G.Moon.nak.name}`,note:`your ${ORD(houseFromMoon(A,V.G.Moon.lon))} from the natal Moon`,tone:toneOfHouse(houseFromMoon(A,V.G.Moon.lon))},
      {label:'Year Sun',value:'',note:`in the year chart’s ${ORD(V.G.Sun.house)} house`,tone:toneOfHouse(V.G.Sun.house)},
      ...(da?[{label:'Dasha at the start',value:`${da.md.lord} / ${da.ad.lord}`,note:'your Vimshottari period as the year opens',tone:'mixed'}]:[])];
    const facts=label+'.\n'+rows.map(r=>r.label+': '+(r.value?r.value+' — ':'')+r.note).join('\n')+`\nNatal Lagna ${RASHI[A.ls]}, natal Moon ${RASHI[A.moonSign]}.`;
    return{kind,title:label,when:when.toISOString(),sections:[{title:'The year chart',rows}],facts,
      prompt:VOICE+' Read a person’s Varshaphala (Vedic solar-return year) from the facts below. Write 240–320 words in second person: the year’s main theme, '+
        'where effort pays, what to handle gently, and one practical intention for the year. No headings or lists; no predictions of illness, death or disaster.\n\n'+facts};
  }
  if(kind==='date')return partnerDay(A,opts);
  // The first New or Full Moon on or after opts.from (default: now).
  const from=opts.from||now,upcoming=!opts.from;
  const target=kind==='full_moon'?180:0;
  const t=Astronomy.SearchMoonPhase(target,from,40);when=t.date;
  label=(kind==='full_moon'?'Full Moon':'New Moon')+(upcoming?' (the next one)':' of '+fmtWhen(when,opts.tz).replace(/,.*$/,''));
  const mo=sidLon('Moon',when),su=sidLon('Sun',when);
  const hL=houseIn(A,mo),hM=houseFromMoon(A,mo),tr=tara(A,mo),chandrashtama=hM===8;
  const da=dashaAt(A.v,when);
  const rows=[
    {label:'When',value:fmtWhen(when,opts.tz),note:'',tone:'mixed'},
    {label:'Moon',value:`${RASHI[signIdx(mo)]} · ${nakOf(mo).name} ${nakOf(mo).pada}`,note:`${dms(mo)} sidereal`,tone:'mixed'},
    {label:'In your chart',value:`${ORD(hL)} house`,note:BHAVA[hL-1].split(' — ')[1],tone:toneOfHouse(hL)},
    {label:'From your Moon',value:`${ORD(hM)}`,note:chandrashtama?'Chandrashtama: the 8th from your Moon, a time to go gently':'',tone:chandrashtama?'hard':toneOfHouse(hM)},
    {label:'Tara',value:tr.name,note:tr.q,tone:/good/.test(tr.q)?'good':/avoid|caution/.test(tr.q)?'hard':'mixed'},
    ...(kind==='full_moon'?[{label:'Sun opposite',value:RASHI[signIdx(su)],note:`your ${ORD(houseIn(A,su))} house: the axis lit up is ${ORD(houseIn(A,su))}–${ORD(hL)}`,tone:'mixed'}]:[]),
    ...(da?[{label:'Your dasha then',value:`${da.md.lord} / ${da.ad.lord}`,note:'',tone:'mixed'}]:[])];
  const facts=label+'.\n'+rows.map(r=>r.label+': '+(r.value?r.value+' — ':'')+r.note).join('\n')+`\nNatal Lagna ${RASHI[A.ls]}, natal Moon ${RASHI[A.moonSign]} in ${A.G.Moon.nak.name}.`;
  return{kind,title:label,when:when.toISOString(),sections:[{title:label+' in your chart',rows}],facts,
    prompt:VOICE+' Read how '+(kind==='full_moon'?'this Full Moon':'this New Moon')+' meets a person’s chart, from the facts below. '+
      'Write 200–280 words in second person: what it lights up, what to '+(kind==='full_moon'?'release or bring to completion':'begin or set as an intention')+', and one simple practice for the day. '+
      'No headings or lists.\n\n'+facts};
}

// Any day: the sky at a chosen date and time (opts.at) against your chart.
function partnerDay(A,opts){
  const when=opts.at,V=GRAHAS.map(g=>({g,lon:sidLon(g,when)}));
  const mo=V[1].lon,hM=houseFromMoon(A,mo),tr=tara(A,mo),p=panchang(when),da=dashaAt(A.v,when);
  const rows=[
    {label:'When',value:fmtWhen(when,opts.tz),note:'',tone:'mixed'},
    {label:'Moon',value:`${RASHI[signIdx(mo)]} · ${nakOf(mo).name} ${nakOf(mo).pada}`,note:`your ${ORD(houseIn(A,mo))} house (${BHAVA[houseIn(A,mo)-1].split(' — ')[1]})`,tone:toneOfHouse(houseIn(A,mo))},
    {label:'From your Moon',value:ORD(hM),note:hM===8?'Chandrashtama: the 8th from your Moon, a day to go gently':'',tone:hM===8?'hard':toneOfHouse(hM)},
    {label:'Tara',value:tr.name,note:tr.q,tone:/good/.test(tr.q)?'good':/avoid|caution/.test(tr.q)?'hard':'mixed'},
    {label:'Tithi',value:p.tithi,note:`${p.vara} · yoga ${p.yoga}`,tone:'mixed'},
    ...['Sun','Jupiter','Saturn'].map(g=>{const lon=V.find(x=>x.g===g).lon;return{label:g,value:RASHI[signIdx(lon)],note:`your ${ORD(houseIn(A,lon))} house`,tone:toneOfHouse(houseIn(A,lon))};}),
    ...(da?[{label:'Your dasha then',value:`${da.md.lord} / ${da.ad.lord}`,note:'',tone:'mixed'}]:[])];
  const label='The sky on '+fmtWhen(when,opts.tz).replace(/,.*$/,'');
  const facts=label+'.\n'+rows.map(r=>r.label+': '+(r.value?r.value+' — ':'')+r.note).join('\n')+`\nNatal Lagna ${RASHI[A.ls]}, natal Moon ${RASHI[A.moonSign]} in ${A.G.Moon.nak.name}.`;
  return{kind:'date',title:label,when:when.toISOString(),sections:[{title:'That day in your chart',rows}],facts,
    prompt:VOICE+' Read how one chosen day meets a person’s chart, from the facts below (the Moon, Tara and Panchang matter most for a single day). '+
      'Write 180–260 words in second person: the day’s tone for them, what it favours, what to handle gently, and one simple suggestion. No headings or lists.\n\n'+facts};
}

// ─── Good days for a couple (a simplified muhurta) ──────────────────────────
// Each day is read at midday in the asker's timezone: Tara Bala and Chandra Bala
// for both people (Chandrashtama for either rules a day out), the tithi (Rikta
// tithis and Amavasya avoided), the weekday, and per purpose the classical
// marriage nakshatras, Venus/Jupiter combustion and Mercury retrograde.
// Not a full muhurta: no Lagna shuddhi or hora.
const CHANDRA_GOOD=new Set([1,3,6,7,10,11]);
const RIKTA=new Set([4,9,14]);
const VIVAHA_NAK=new Set([3,4,9,11,12,14,16,18,20,25,26]); // Rohini, Mrigashira, Magha, U.Phalguni, Hasta, Swati, Anuradha, Mula, U.Ashadha, U.Bhadrapada, Revati
const DAY_PURPOSES={
  together:{label:'Time together',goodDays:[5,1,3,4],hardDays:[2,6],about:'dates, closeness and simply enjoying each other'},
  talk:{label:'Important conversations',goodDays:[3,4,1],hardDays:[2,6],about:'honest talks, plans and clearing the air'},
  begin:{label:'Starting something together',goodDays:[1,3,4,5],hardDays:[2,6,0],about:'moving in, travel, a commitment or ceremony'},
};
const WEEKDAY=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const weekdayIn=(d,tz)=>{try{return WEEKDAY.indexOf(new Intl.DateTimeFormat('en-US',{timeZone:tz,weekday:'long'}).format(d));}catch(e){return d.getUTCDay();}};
const combust=(g,d,orb)=>{const x=Math.abs(norm(sidLon(g,d)-sidLon('Sun',d)));return Math.min(x,360-x)<orb;};
function coupleDay(A,B,date,tz,purpose){
  const P=DAY_PURPOSES[purpose],d=toUTC(date,'12:00',tz);
  const mo=sidLon('Moon',d),su=sidLon('Sun',d),ti=Math.floor(norm(mo-su)/12),nk=nakOf(mo);
  const reasons=[];let score=0,blocked=false;
  const add=(pts,text,tone)=>{score+=pts;reasons.push({text,tone});};
  [[A,'you'],[B,'them']].forEach(([c,who])=>{
    const t=taraIdx(c.G.Moon.nak.i,nk.i),h=houseFromMoon(c,mo);
    if(h===8){blocked=true;add(-10,`Chandrashtama for ${who} (the Moon 8th from ${who==='you'?'your':'their'} Moon)`,'hard');}
    else if(CHANDRA_GOOD.has(h))add(1,`Moon well placed for ${who} (${ORD(h)} from ${who==='you'?'your':'their'} Moon)`,'good');
    if(BAD_TARA.has(t))add(-3,`${TARA[t]} tara for ${who}`,'hard');
    else if(t!==0)add(2,`${TARA[t]} tara for ${who}`,'good');
  });
  const paksha=ti<15?'Shukla':'Krishna',tnum=ti%15+1,tname=ti===14?'Purnima':ti===29?'Amavasya':TITHI[ti%15];
  if(ti===29){add(-4,'Amavasya (New Moon day)','hard');}
  else if(RIKTA.has(tnum))add(-2,`${tname}, a Rikta (empty) tithi`,'hard');
  if(paksha==='Shukla'&&ti!==29)add(1,'waxing Moon (Shukla paksha)','good');
  if(ti===14&&purpose==='together')add(1,'Purnima, the Full Moon','good');
  const wd=weekdayIn(d,tz);
  if(P.goodDays.includes(wd))add(1,`${WEEKDAY[wd]} suits ${P.label.toLowerCase()}`,'good');
  else if(P.hardDays.includes(wd))add(-1,`${WEEKDAY[wd]} is traditionally less favoured for this`,'hard');
  if(purpose==='begin'){
    if(VIVAHA_NAK.has(nk.i))add(2,`${nk.name}, a classical nakshatra for unions`,'good');
    if(combust('Venus',d,10))add(-3,'Venus combust (too close to the Sun)','hard');
    if(combust('Jupiter',d,11))add(-3,'Jupiter combust (too close to the Sun)','hard');
  }
  if((purpose==='talk'||purpose==='begin')&&isRetro('Mercury',d,sidLon))add(-1,'Mercury retrograde','hard');
  const band=blocked||score<=-4?'avoid':score<0?'not ideal':score>=6?'excellent':score>=3?'good':'fair';
  return{date,weekday:WEEKDAY[wd],score,band,moon:`${RASHI[signIdx(mo)]} · ${nk.name}`,tithi:`${paksha} ${tname}`,reasons};
}
function coupleDays(A,B,opts){
  const purpose=DAY_PURPOSES[opts.purpose]?opts.purpose:'together',tz=opts.tz,out=[];
  const start=new Date(opts.from+'T12:00:00Z');
  for(let i=0;i<opts.days;i++){const day=new Date(+start+i*DAY_MS).toISOString().slice(0,10);out.push(coupleDay(A,B,day,tz,purpose));}
  const best=out.filter(x=>x.band==='excellent'||x.band==='good').sort((a,b)=>b.score-a.score||a.date.localeCompare(b.date)).slice(0,8).map(x=>x.date);
  return{purpose,label:DAY_PURPOSES[purpose].label,about:DAY_PURPOSES[purpose].about,from:opts.from,days:out,best};
}

const partner={
  kinds:['person','business','new_moon','full_moon','date','year'],
  // you, other: computed charts (other only for person/business). opts: {role, year, lat, lon, tz, now}
  read(you,other,kind,opts={}){
    if(kind==='person')return partnerPerson(you,other,opts.role||'');
    if(kind==='business')return partnerBusiness(you,other);
    return partnerMoment(you,kind,opts);
  },
  // Good days for two people: opts {from 'YYYY-MM-DD', days, purpose, tz}.
  days:coupleDays,
  purposes:Object.fromEntries(Object.entries(DAY_PURPOSES).map(([k,v])=>[k,v.label])),
  tables:{YONI_PTS,VASHYA_PTS,GANA_PTS,YONI_OF,GANA_OF,ashtakoota},
};

// ─── Month module: gochara and lunations of a calendar month (no birth chart) ─
const NAK_THEME=['beginnings','completion','change','growth','growth','change','beginnings','care','reflection','power','expression','relationships','foundations','expression',
  'change','power','relationships','power','completion','growth','power','reflection','power','care','reflection','reflection','completion'];
const RASHI_THEME=['beginnings','power','expression','care','power','foundations','relationships','change','growth','foundations','change','completion'];
// The 60 named years, from Prabhava (1987–88), as used in South India.
const SAMVATSARA=['Prabhava','Vibhava','Shukla','Pramoda','Prajapati','Angirasa','Shrimukha','Bhava','Yuva','Dhatu','Ishvara','Bahudhanya','Pramathi','Vikrama','Vrisha',
  'Chitrabhanu','Svabhanu','Tarana','Parthiva','Vyaya','Sarvajit','Sarvadhari','Virodhi','Vikriti','Khara','Nandana','Vijaya','Jaya','Manmatha','Durmukhi',
  'Hevilambi','Vilambi','Vikari','Sharvari','Plava','Shubhakrit','Shobhakrit','Krodhi','Vishvavasu','Parabhava','Plavanga','Kilaka','Saumya','Sadharana','Virodhikrit',
  'Paridhavi','Pramadi','Ananda','Rakshasa','Nala','Pingala','Kalayukti','Siddharthi','Raudra','Durmati','Dundubhi','Rudhirodgari','Raktakshi','Krodhana','Akshaya'];
const LUNAR_MONTH=['Vaishakha','Jyeshtha','Ashadha','Shravana','Bhadrapada','Ashwin','Kartika','Margashirsha','Pausha','Magha','Phalguna','Chaitra'];
const GOCHARA_THEME={Jupiter:'growth',Saturn:'foundations',Rahu:'change'};
const DIGNITY_THEME={Sun:'power',Mars:'power',Mercury:'expression',Jupiter:'growth',Venus:'relationships'};
const sidSign=(g,t)=>signIdx(sidLon(g,new Date(t)));
// An extra lunar month (adhika masa): two New Moons with the Sun in one sidereal sign.
function adhikaMonths(a,b){
  const moons=lunationTimes(new Date(+a-40*DAY_MS),new Date(+b+40*DAY_MS)).filter(e=>e.phase==='New Moon'),out=[];
  for(let i=1;i<moons.length;i++){
    const s=sidSign('Sun',moons[i-1].at);
    if(s===sidSign('Sun',moons[i].at))out.push({start:moons[i-1].at,end:moons[i].at,name:LUNAR_MONTH[s]});
  }
  return out;
}
const signMoves=(gs,a,b)=>gs.flatMap(g=>segmentChanges(SRC[g]||g,(k,d)=>sidLon(g,d),30,0,a,b).map(e=>({...e,g}))).sort((x,y)=>x.at-y.at);
const enters=e=>(e.g==='Rahu'?'Rahu enters '+RASHI[e.index]+', Ketu '+RASHI[(e.index+6)%12]:e.g+(e.forward?' enters ':' moves back into ')+RASHI[e.index]+' ('+SIGNS[e.index]+')');
const month={
  events(a,b){
    const adhika=adhikaMonths(a,b);
    return[
      ...lunationTimes(a,b).map(e=>{
        const l=sidLon('Moon',e.at),x=adhika.find(k=>+k.start===+e.at),z=adhika.find(k=>+k.end===+e.at);
        return{at:e.at,key:'moon',title:e.title,note:nakOf(l).name+' nakshatra, '+RASHI[signIdx(l)]+(x?'; the extra month of '+x.name+' begins':z?'; the extra month of '+z.name+' ends':'')};
      }),
      ...signMoves(['Sun'],a,b).map(e=>({at:e.at,key:'sankranti',title:RASHI[e.index]+' Sankranti',note:'Sun enters sidereal '+SIGNS[e.index]})),
      ...signMoves(['Jupiter','Saturn','Rahu'],a,b).map(e=>({at:e.at,key:'gochara-'+e.g,title:enters(e),note:'',big:true})),
    ];
  },
  read(y,m){
    const a=monthStart(y,m),b=monthEnd(y,m),mid=monthMid(y,m),S=themeSheet(),facts=[];
    lunationTimes(a,b).forEach(e=>{
      const l=sidLon('Moon',e.at),n=nakOf(l);
      facts.push((e.phase==='New Moon'?'New Moon (Amavasya)':'Full Moon (Purnima)')+' in '+n.name+', '+RASHI[signIdx(l)]+': '+n.power+(e.eclipse?'; '+e.eclipse+' eclipse':''));
      S.add(NAK_THEME[n.i],2,(e.phase==='New Moon'?'New Moon':'Full Moon')+' in '+n.name);
      if(e.eclipse)S.add('change',1,'eclipse (grahana)');
    });
    signMoves(['Jupiter','Saturn','Rahu'],a,b).forEach(e=>{facts.push(enters(e));S.add(GOCHARA_THEME[e.g],3,enters(e));});
    const extra=adhikaMonths(a,b).map(k=>({...k,share:(Math.min(+k.end,+b)-Math.max(+k.start,+a))/DAY_MS})).find(k=>k.share>=10);
    if(extra){facts.push('Adhika '+extra.name+': an extra lunar month, kept for reflection and devotion rather than new ventures');S.add('reflection',3,'extra month (Adhika '+extra.name+')');}
    Object.keys(DIGNITY_THEME).forEach(g=>{
      const s=sidSign(g,mid),d=dignity(g,s);
      if(d==='Exalted'||d==='Own sign'){facts.push(g+' '+(d==='Exalted'?'exalted':'in its own sign')+' in '+RASHI[s]+' mid-month');S.add(DIGNITY_THEME[g],d==='Exalted'?1.5:1,g+' '+(d==='Exalted'?'exalted':'in its own sign'));}
      if(d==='Debilitated')facts.push(g+' debilitated in '+RASHI[s]+' mid-month');
    });
    const sat=sidSign('Saturn',mid);
    if(dignity('Saturn',sat))facts.push('Saturn '+dignity('Saturn',sat).toLowerCase()+' in '+RASHI[sat]);
    facts.push('Mid-month: '+['Sun','Jupiter','Saturn','Rahu','Ketu'].map(g=>g+' in '+RASHI[sidSign(g,mid)]).join(', '));
    return{facts,themes:S.top()};
  },
  // The year: gochara of the slow grahas, eclipses, any extra month, and the lunar year's name.
  year(y){
    const a=new Date(Date.UTC(y,0,1)),b=new Date(Date.UTC(y+1,0,1)),S=themeSheet(),facts=[];
    const sid=(k,d)=>sidLon(k,d),weight={Jupiter:3,Saturn:2,Rahu:2};
    ['Jupiter','Saturn','Rahu'].forEach(g=>{
      const path=yearPath(SRC[g]||g,sid,30,0,y),byS={};
      facts.push(g==='Rahu'?'Rahu and Ketu: '+pathText(path,i=>RASHI[i]+' and '+RASHI[(i+6)%12]):g+': '+pathText(path,i=>RASHI[i]+' ('+SIGNS[i]+')'));
      path.forEach(s=>byS[s.index]=(byS[s.index]||0)+s.days);
      Object.entries(byS).forEach(([i,days])=>{
        if(days<45)return;
        const fresh=+i!==path[0].index,d=g==='Rahu'?null:dignity(g,+i);
        S.add(RASHI_THEME[i],weight[g]*days/365,g+' in '+RASHI[i]);
        if(fresh)S.add(GOCHARA_THEME[g],1.5,g+' enters '+RASHI[i]);
        if(d==='Exalted'||d==='Debilitated'){
          facts.push(g+' is '+d.toLowerCase()+' in '+RASHI[i]+', for about '+Math.round(days/30.4)+' months of the year');
          S.add(GOCHARA_THEME[g],1.5,g+' '+d.toLowerCase());
        }
      });
    });
    lunationTimes(a,b).filter(e=>e.eclipse).forEach(e=>{
      const n=nakOf(sidLon('Moon',e.at));
      facts.push(e.eclipse[0].toUpperCase()+e.eclipse.slice(1)+' '+(e.phase==='New Moon'?'solar':'lunar')+' eclipse in '+n.name+', '+roughly(e.at)+': '+n.power);
      if(e.eclipse!=='penumbral')S.add(NAK_THEME[n.i],1,'eclipse in '+n.name);
    });
    adhikaMonths(a,b).filter(k=>+k.start>=+a&&+k.end<+b).forEach(k=>{facts.push('Adhika '+k.name+': an extra lunar month from '+roughly(k.start)+' to '+roughly(k.end)+', kept for reflection and devotion');S.add('reflection',1.5,'an extra month (Adhika '+k.name+')');});
    // The lunar year begins with the New Moon while the Sun is in sidereal Pisces (Chaitra).
    const first=lunationTimes(new Date(Date.UTC(y,2,1)),new Date(Date.UTC(y,4,1))).filter(e=>e.phase==='New Moon'&&sidSign('Sun',e.at)===11).pop();
    const name=SAMVATSARA[(((y-1987)%60)+60)%60];
    facts.push('The '+name+' year of the 60-year cycle begins with the New Moon '+inRoughly(first.at));
    return{starts:[{at:first.at,note:'the New Moon that opens the lunar month of Chaitra, starting the '+name+' year'}],facts,themes:S.top()};
  }
};

// ─── One person's year ──────────────────────────────────────────────────────
// The Vimshottari periods running through the year, and Jupiter, Saturn and Rahu
// counted from the birth Moon. The Muntha is left out on purpose: it moves one
// house each birthday, exactly like the Western profected house, so counting
// both would make two systems agree by arithmetic.
const LORD_THEME={Sun:'power',Moon:'care',Mars:'power',Mercury:'expression',Jupiter:'growth',Venus:'relationships',Saturn:'foundations',Rahu:'change',Ketu:'completion'};
const MOON_THEME=[,'beginnings','power','expression','care','expression','foundations','relationships','change','growth','power','relationships','reflection'];
const MOON_AREA=[,'yourself and your state of mind','money, speech and family','effort, courage and siblings','home and inner peace','creativity, children and learning','work, health and obstacles',
  'partnership','change and what is hidden','fortune, teachers and belief','career and standing','gains, friends and networks','rest, spending and letting go'];
const EASY={Jupiter:[2,5,7,9,11],Saturn:[3,6,11],Rahu:[3,6,10,11]};
function person(c,{sky}){
  const y=sky.year,S=themeSheet(),months=Array.from({length:12},themeSheet),facts=[],events=[];
  const monthOf=t=>months[new Date(t).getUTCMonth()],start=new Date(sky.start),end=new Date(skyDay(sky,sky.days));
  const n=c.G.Moon.nak;
  facts.push({k:'moon',text:`Your birth Moon is in ${RASHI[c.moonSign]} (${SIGNS[c.moonSign]}), in the nakshatra ${n.name}`});

  // Dashas: the long period (mahadasha) and the shorter ones inside it (antardasha).
  const run=[];
  for(let t=+start;t<+end;){const da=dashaAt(c.v,new Date(t));if(!da||!da.ad)break;run.push({md:da.md,ad:da.ad,from:t,to:Math.min(+da.ad.end,+end)});t=+da.ad.end+1000;}
  run.forEach((r,i)=>{
    const share=(r.to-r.from)/(+end- +start),fresh=i>0,newMd=fresh&&run[i-1].md!==r.md;
    if(!fresh)facts.push({k:'maha',text:`Your long period (mahadasha) is ${r.md.lord}'s, until ${r.md.end.getUTCFullYear()}: ${GRAHA_ROLE[r.md.lord]}`},
      {k:'antar-0',text:`The year opens in ${r.ad.lord}'s shorter period (antardasha) within it: ${GRAHA_ROLE[r.ad.lord]}`});
    else{
      facts.push(newMd?{k:'maha-new',text:`A new long period begins, ${r.md.lord}'s mahadasha, which lasts ${DASHA_YEARS[r.md.lord]} years: ${GRAHA_ROLE[r.md.lord]}`,at:[r.from],pre:'starting'}
        :{k:'antar-'+i,text:`The shorter period changes to ${r.ad.lord}'s antardasha: ${GRAHA_ROLE[r.ad.lord]}`,at:[r.from],pre:'starting'});
      events.push({k:(newMd?'maha-':'antar-')+r.ad.lord,at:r.from,title:newMd?`Your ${r.md.lord} mahadasha begins`:`Your ${r.ad.lord} antardasha begins`,w:newMd?7:3.4,theme:LORD_THEME[newMd?r.md.lord:r.ad.lord]});
      monthOf(r.from).add(LORD_THEME[r.ad.lord],2.4,`${r.ad.lord} period begins`);
    }
    S.add(LORD_THEME[r.md.lord],1.8*share+(newMd?3:0),`${r.md.lord} mahadasha`);
    S.add(LORD_THEME[r.ad.lord],2.6*share+(fresh?1:0),`${r.ad.lord} antardasha`);
  });
  months.forEach((M,m)=>{const da=dashaAt(c.v,new Date(skyDay(sky,midIndex(sky,m))));if(da&&da.ad)M.add(LORD_THEME[da.ad.lord],.9,`${da.ad.lord} antardasha`);});

  // Gochara: the slow grahas by house from the birth Moon.
  const ayan=ayanamsaLahiri(new Date(skyDay(sky,sky.days/2)));
  const lonOf=(g,i)=>g==='Rahu'?sidLon('Rahu',new Date(skyDay(sky,i))):norm(sky.lon[g][i]-ayan);
  const house=lon=>mod12(signIdx(lon)-c.moonSign)+1;
  ['Jupiter','Saturn','Rahu'].forEach(g=>{
    const path=[];
    for(let i=0;i<sky.days;i++){const h=house(lonOf(g,i)),last=path[path.length-1];if(last&&last.h===h)last.days++;else path.push({h,v:h,from:i,days:1});}
    const long=path.filter(s=>s.days>=20);
    facts.push({k:'gochara-'+g,text:`${g} travels through ${pathWords(long,h=>`the ${NTH[h]} from your Moon`,h=>MOON_AREA[h]+(EASY[g].includes(h)?'; counted as one of its easier places':'; counted as one of its more demanding places'),s=>skyDay(sky,s.from))}`});
    path.forEach((s,i)=>{
      const why=`${g} ${NTH[s.h]} from your Moon`;
      S.add(MOON_THEME[s.h],{Jupiter:2.6,Saturn:2.4,Rahu:1.4}[g]*s.days/365+(i&&s.days>=45?.7:0),why);
      if(i&&s.days>=20){monthOf(skyDay(sky,s.from)).add(MOON_THEME[s.h],2.2,why);
        events.push({k:'gochara-'+g+s.h+'-'+i,at:skyDay(sky,s.from),title:`${g} moves to the ${NTH[s.h]} from your Moon`,w:g==='Saturn'?3.2:2.4,theme:MOON_THEME[s.h]});}
    });
    if(g==='Saturn'){
      const phase={12:'first',1:'middle',2:'last'},sade=long.filter(s=>phase[s.h]);
      if(sade.length){facts.push({k:'sade',text:`Sade Sati, Saturn's seven-and-a-half-year passage around your Moon, is in its ${[...new Set(sade.map(s=>phase[s.h]))].join(' and ')} phase${new Set(sade.map(s=>s.h)).size>1?'s':''}: traditionally a time of growing up through effort, not of bad luck`});S.add('foundations',1.6,'Sade Sati');}
      if(long.some(s=>s.h===8)){facts.push({k:'ashtama',text:'Saturn is eighth from your Moon (Ashtama Shani): traditionally a slower stretch that rewards patience'});S.add('reflection',1.4,'Ashtama Shani');}
    }
  });

  // Eclipses in the birth star.
  sky.moons.filter(e=>e.eclipse&&e.eclipse!=='penumbral').forEach(e=>{
    if(nakOf(norm(e.lon-ayan)).i!==n.i)return;
    facts.push({k:'eclipse-'+e.at,text:`The ${e.full?'lunar':'solar'} eclipse falls in your birth star, ${n.name}`,at:[e.at]});
    S.add('change',2,'an eclipse in your birth star');monthOf(e.at).add('change',2.4,'an eclipse in your birth star');
    events.push({k:'eclipse-nak-'+e.at,at:e.at,title:`${e.full?'Lunar':'Solar'} eclipse in your birth star, ${n.name}`,w:3.6,theme:'change'});
  });

  // Month by month: the Sun's place from the birth Moon.
  months.forEach((M,m)=>{const h=house(lonOf('Sun',midIndex(sky,m)));M.add(MOON_THEME[h],2,`the Sun ${NTH[h]} from your Moon`);});
  return{facts,sheet:S,months,events};
}
month.personal=(charts,ctx)=>personalYear(person,charts,ctx);

window.SYSTEM={
  id:'vedic',pageTitle:'Vedic Astrology Chart',title:'Vedic Chart',noun:'Chart',
  formTitle:'Vedic Astrology (Jyotish)',formSub:'Sidereal zodiac · Lahiri ayanamsa · whole-sign houses · Vimshottari dasha.',
  needsLocation:true,locationUse:'Lagna',
  accent:{accent:'#b4561a','accent-dk':'#8f4210',deep:'#5a2a10'},
  compute,partner,month,
  header:c=>`Lahiri ayanamsa ${dms(c.ayan)}`,
  badges:c=>{const da=dashaAt(c.v,new Date());return[
    {n:RASHI[c.ls].slice(0,3),h:'Lagna',p:sidPos(c.lagna)},{n:'☽︎',h:'Moon · Rashi',p:`${RASHI[c.moonSign]} · ${c.G.Moon.nak.name} ${c.G.Moon.nak.pada}`},
    {n:da?ABBR[da.md.lord]+'–'+ABBR[da.ad.lord]:'—',h:'Dasha now',p:da?`${da.md.lord} / ${da.ad.lord}`:'—'}];},
  chartHTML,positionsHTML,transitsHTML,
  reading:{title:'Jyotish Reading',sections:SECTIONS,data:readingData},
  guide:{title:'Jyotish Guide',fab:'Jyotish Guide',tabs:[
    {key:'grahas',name:'Lagna & Grahas',icon:'🌅',col:'#b4561a',blurb:'Lagna and the nine grahas by sign and house',items:grahaItems,
     overview:c=>ov('Rashi chart',grahaItems(c).map(i=>i.title+': '+i.code+(i.sub?', '+i.sub:'')).join('\n'))},
    {key:'nak',name:'Nakshatras',icon:'✨',col:'#3a4a8a',blurb:'The lunar mansions of the Lagna and each graha',items:nakItems,
     overview:c=>ov('nakshatras',nakItems(c).map(i=>i.title+' '+i.code+' ('+i.role+')').join('\n'))},
    {key:'dasha',name:'Dashas',icon:'⏳',col:'#1a6b48',blurb:'Vimshottari periods — the timeline of your chart',items:dashaItems,
     overview:c=>ov('Vimshottari dasha timeline',dashaItems(c).map(i=>i.title+': '+i.code+' '+i.sub).join('\n'))},
    {key:'yogas',name:'Yogas',icon:'🔱',col:'#8b2050',blurb:'Notable planetary combinations found in your chart',items:yogaItems}
  ]}
};
})();
