// ═════════════════════════════════════════════════════════════════════════════
// System module: Chinese astrology — the Four Pillars calendar (stems, branches,
// solar terms) and the lunar calendar's festivals.
// Forecast pages only for now: it has no birth chart, so it isn't a chart system.
// Pillar years start at Li Chun (Sun at 315°) and pillar months at each jie term,
// the usual Four Pillars rule. Lunar New Year starts the lunar calendar's year.
// ═════════════════════════════════════════════════════════════════════════════
(function(){
const STEMS=[['Jia','Yang','Wood'],['Yi','Yin','Wood'],['Bing','Yang','Fire'],['Ding','Yin','Fire'],['Wu','Yang','Earth'],
  ['Ji','Yin','Earth'],['Geng','Yang','Metal'],['Xin','Yin','Metal'],['Ren','Yang','Water'],['Gui','Yin','Water']];
const BRANCHES=[['Zi','Rat','Water'],['Chou','Ox','Earth'],['Yin','Tiger','Wood'],['Mao','Rabbit','Wood'],['Chen','Dragon','Earth'],['Si','Snake','Fire'],
  ['Wu','Horse','Fire'],['Wei','Goat','Earth'],['Shen','Monkey','Metal'],['You','Rooster','Metal'],['Xu','Dog','Earth'],['Hai','Pig','Water']];
// The 24 solar terms by the Sun's longitude ÷ 15, from 0° Aries.
const TERMS=[['Chun Fen','Spring Equinox'],['Qing Ming','Clear and Bright'],['Gu Yu','Grain Rain'],['Li Xia','Start of Summer'],['Xiao Man','Grain Buds'],['Mang Zhong','Grain in Ear'],
  ['Xia Zhi','Summer Solstice'],['Xiao Shu','Minor Heat'],['Da Shu','Major Heat'],['Li Qiu','Start of Autumn'],['Chu Shu','End of Heat'],['Bai Lu','White Dew'],
  ['Qiu Fen','Autumn Equinox'],['Han Lu','Cold Dew'],['Shuang Jiang','Frost Descends'],['Li Dong','Start of Winter'],['Xiao Xue','Minor Snow'],['Da Xue','Major Snow'],
  ['Dong Zhi','Winter Solstice'],['Xiao Han','Minor Cold'],['Da Han','Major Cold'],['Li Chun','Start of Spring'],['Yu Shui','Rain Water'],['Jing Zhe','Awakening of Insects']];
const FEEDS={Wood:'Fire',Fire:'Earth',Earth:'Metal',Metal:'Water',Water:'Wood'};
const CONTROLS={Wood:'Earth',Earth:'Water',Water:'Fire',Fire:'Metal',Metal:'Wood'};
const ELEMENT_ROLE={Wood:'growth, planning and new shoots',Fire:'visibility, warmth and expression',Earth:'stability, trust and steady work',
  Metal:'clarity, cutting back and completion',Water:'rest, depth and reflection'};
const ELEMENT_THEME={Wood:'growth',Fire:'expression',Earth:'foundations',Metal:'completion',Water:'reflection'};
const mod=(a,n)=>((a%n)+n)%n;
const animal=b=>BRANCHES[b][1];
const pillar=(s,b)=>({stem:s,branch:b,name:`${STEMS[s][2]} ${animal(b)}`,pinyin:`${STEMS[s][0]} ${BRANCHES[b][0]}`,polarity:STEMS[s][1],element:STEMS[s][2],animal:animal(b),branchElement:BRANCHES[b][2]});

const sunLon=t=>tropLon('Sun',new Date(t));
// The pillar year: the Gregorian year, or the one before until the Sun reaches 315°.
function pillarYear(d){
  const y=d.getUTCFullYear(),lon=sunLon(+d);
  return d.getUTCMonth()<2&&lon>=270&&lon<315?y-1:y;
}
const yearPillar=d=>{const y=pillarYear(d);return{year:y,...pillar(mod(y-4,10),mod(y-4,12))};};
function monthPillar(d){
  const n=Math.floor(norm(sunLon(+d)-315)/30+1e-9);          // 0 = Tiger month, from Li Chun
  const ys=yearPillar(d).stem;
  return pillar(mod((ys%5)*2+2+n,10),mod(2+n,12));
}

// ─── How the month's animal meets the year's ─────────────────────────────────
const HARMONY=[[0,1],[2,11],[3,10],[4,9],[5,8],[6,7]],HARM=[[0,7],[1,6],[2,5],[3,4],[8,11],[9,10]];
const pairIn=(list,a,b)=>list.some(p=>p.includes(a)&&p.includes(b)&&a!==b);
function relation(a,b){
  if(a===b)return{kind:'same',text:'the same animal as the year, which doubles its energy'};
  if(mod(a-b,12)===6)return{kind:'clash',text:'the direct opposite of the year animal: a clash, which stirs things up'};
  if(pairIn(HARMONY,a,b))return{kind:'harmony',text:'the year animal’s closest partner: a harmony, which smooths cooperation'};
  if(mod(a-b,4)===0)return{kind:'trine',text:'in the year animal’s group of three allies, which brings support'};
  if(pairIn(HARM,a,b))return{kind:'harm',text:'an awkward match for the year animal (a harm), so small frictions need care'};
  return{kind:'neutral',text:'neither allied with nor opposed to the year animal'};
}
function elementTie(m,y){
  if(m===y)return`${m} meets ${y}: more of the same`;
  if(FEEDS[m]===y)return`${m} feeds the year’s ${y}`;
  if(FEEDS[y]===m)return`the year’s ${y} feeds ${m}`;
  if(CONTROLS[m]===y)return`${m} holds the year’s ${y} in check`;
  return`the year’s ${y} holds ${m} in check`;
}

// ─── Lunar calendar (days in China Standard Time) ────────────────────────────
const CST=8*3600e3;
const cstDay=t=>Math.floor((+t+CST)/DAY_MS);
const dayStr=n=>new Date(n*DAY_MS).toISOString().slice(0,10);
const termsCache={};
function solarTerms(start,end){
  const k=+start+'|'+ +end;
  return termsCache[k]||(termsCache[k]=segmentChanges('Sun',tropLon,15,0,start,end));
}
const solsticeOf=y=>solarTerms(new Date(Date.UTC(y,11,15)),new Date(Date.UTC(y,11,28))).find(t=>t.index===18).at;
// Lunar months from the one holding the winter solstice of year y−1 up to the next:
// [{first (day number), month, leap}].
const suiCache={};
function sui(y){
  if(suiCache[y])return suiCache[y];
  const from=cstDay(solsticeOf(y-1)),to=cstDay(solsticeOf(y));
  const moons=[];
  let t=new Date(Date.UTC(y-1,10,15));
  const stop=Date.UTC(y+1,0,15);
  while(+t<stop){const n=Astronomy.SearchMoonPhase(0,t,40).date;moons.push(cstDay(n));t=new Date(+n+20*DAY_MS);}
  const a=moons.filter(d=>d<=from).length-1,b=moons.filter(d=>d<=to).length-1;
  const mid=solarTerms(new Date(Date.UTC(y-1,10,15)),new Date(Date.UTC(y+1,0,15))).filter(x=>x.index%2===0).map(x=>cstDay(x.at));
  const hasLeap=b-a===13,out=[];
  let month=11,leapDone=false;
  for(let i=a;i<b;i++){
    const bare=!mid.some(d=>d>=moons[i]&&d<moons[i+1]);
    const leap=hasLeap&&!leapDone&&i>a&&bare;
    if(i>a&&!leap)month=month%12+1;
    if(leap)leapDone=true;
    out.push({first:moons[i],month,leap,next:moons[i+1]});
  }
  return suiCache[y]=out;
}
const lunarMonths=y=>[...sui(y),...sui(y+1)];
// Festivals whose day falls in the Gregorian year y.
const FESTIVALS=[[1,1,'Lunar New Year'],[1,15,'Lantern Festival'],[5,5,'Dragon Boat Festival'],[7,7,'Qixi (Double Seventh)'],
  [7,15,'Zhongyuan (Ghost Festival)'],[8,15,'Mid-Autumn Festival'],[9,9,'Double Ninth Festival']];
function festivals(y){
  const out=[];
  for(const lm of lunarMonths(y)){
    if(lm.leap)continue;
    for(const[m,d,name]of FESTIVALS)if(lm.month===m){
      const day=dayStr(lm.first+d-1);
      if(+day.slice(0,4)===y&&!out.some(f=>f.day===day&&f.name===name))out.push({day,name});
    }
  }
  return out;
}
const lunarYearName=y=>{const p=pillar(mod(y-4,10),mod(y-4,12));return p.name;};
// The lunar date of a China-time day (YYYY-MM-DD): {month, day, leap}.
function lunarDate(iso){
  const n=Date.parse(iso+'T00:00:00Z')/DAY_MS,m=lunarMonths(+iso.slice(0,4)).find(x=>n>=x.first&&n<x.next);
  return m&&{month:m.month,day:n-m.first+1,leap:m.leap};
}

// ─── Month module ────────────────────────────────────────────────────────────
function events(start,end){
  const out=solarTerms(start,end).map(t=>{
    const[py,en]=TERMS[t.index],after=new Date(+t.at+3600e3);
    if(t.index%2===1){                                        // jie: a new pillar month
      const m=monthPillar(after),y=yearPillar(after);
      return t.index===21
        ?{at:t.at,key:'pillar-year',title:`${y.name} year begins in the Four Pillars calendar`,note:`${py} (${en}); ${m.name} month`}
        :{at:t.at,key:'pillar-month',title:`${m.name} month begins`,note:`${py} (${en})`};
    }
    return t.index%6===0?{at:t.at,key:'season-'+t.index/6,title:['March equinox','June solstice','September equinox','December solstice'][t.index/6],note:py}:null;
  }).filter(Boolean);
  for(let y=start.getUTCFullYear();y<=end.getUTCFullYear();y++)festivals(y).forEach(f=>{
    const at=Date.parse(f.day+'T12:00:00Z');
    if(at>=+start&&at<+end)out.push({day:f.day,key:f.name,title:f.name,note:f.name==='Lunar New Year'?`the ${lunarYearName(y)} year begins`:'by the lunar calendar'});
  });
  return out;
}
function read(y,m){
  const mid=monthMid(y,m),mp=monthPillar(mid),yp=yearPillar(mid),before=monthPillar(monthStart(y,m)),rel=relation(mp.branch,yp.branch);
  const ev=events(monthStart(y,m),monthEnd(y,m)),S=themeSheet();
  const facts=[
    `${yp.name} year (${yp.polarity} ${yp.element}, ${yp.pinyin})`,
    `${mp.name} month (${mp.polarity} ${mp.element}, ${mp.pinyin}) for most of the month, after the ${before.name} month ends`,
    `${mp.element}: ${ELEMENT_ROLE[mp.element]}; ${elementTie(mp.element,yp.element)}`,
    `The ${mp.animal} is ${rel.text}`,
    ...ev.filter(e=>e.key!=='pillar-month'&&!e.key.startsWith('season')).map(e=>e.title+(e.key==='Lunar New Year'?`: ${e.note}`:'')),
  ];
  S.add(ELEMENT_THEME[mp.element],2.2,`${mp.element} month`);
  S.add(ELEMENT_THEME[mp.branchElement],1.5,`${mp.animal} (${mp.branchElement})`);
  if(rel.kind==='clash')S.add('change',3,`${mp.animal} clashes with the ${yp.animal} year`);
  if(rel.kind==='harmony')S.add('relationships',3,`${mp.animal} partners the ${yp.animal} year`);
  if(rel.kind==='trine')S.add('relationships',2,`${mp.animal} allied with the ${yp.animal} year`);
  if(rel.kind==='same')S.add('power',2,`${mp.animal} month in a ${yp.animal} year`);
  if(ev.some(e=>e.key==='pillar-year'))S.add('beginnings',1,'a new pillar year');
  if(ev.some(e=>e.key==='Lunar New Year'))S.add('beginnings',2,'Lunar New Year');
  return{facts,themes:S.top()};
}

// The year: its pillar, the animal's character, and how the months sit with it.
const ANIMAL=[['power','resourcefulness and quick thinking'],['foundations','patience and hard work'],['change','courage and bold moves'],['relationships','tact, kindness and peace'],
  ['power','ambition and big plans'],['reflection','insight and strategy'],['change','movement, independence and speed'],['care','kindness, art and home comforts'],
  ['expression','wit and invention'],['foundations','precision and pride in good work'],['relationships','loyalty and fairness'],['care','generosity and ease']];
function year(y){
  const yp=pillar(mod(y-4,10),mod(y-4,12)),was=pillar(mod(y-5,10),mod(y-5,12)),S=themeSheet();
  const start=solarTerms(new Date(Date.UTC(y,0,25)),new Date(Date.UTC(y,1,12))).find(t=>t.index===21).at;
  const lny=festivals(y).find(f=>f.name==='Lunar New Year').day,leap=lunarMonths(y).find(m=>m.leap&&dayStr(m.first).startsWith(y));
  const months=[...Array(11).keys()].map(i=>{const m=i+2;return{m,p:monthPillar(monthMid(y,m))};});
  const of=kind=>months.filter(x=>relation(x.p.branch,yp.branch).kind===kind).map(x=>`${x.p.name} month (${MONTH_NAMES[x.m-1]})`).join(', ')||null;
  const facts=[
    `${yp.name} year (${yp.polarity} ${yp.element}, ${yp.pinyin}) from early February; until then it is still the ${was.name} year`,
    `${yp.element}: ${ELEMENT_ROLE[yp.element]}`,
    yp.branchElement===yp.element?`The ${yp.animal}’s own element is also ${yp.element}, so the year is ${yp.element} twice over`:`The ${yp.animal}’s own element is ${yp.branchElement}: ${elementTie(yp.element,yp.branchElement).replace('the year’s ','its ')}`,
    `The ${yp.animal} stands for ${ANIMAL[yp.branch][1]}`,
    ...[['harmony','Smoothest month, the closest partner'],['trine','Supportive months, the allies'],['harm','Awkward month, where small frictions need care'],['clash','Clash month, which stirs things up']].map(([k,t])=>of(k)&&`${t}: ${of(k)}`).filter(Boolean),
    ...(leap?[`The lunar calendar has an extra month this year`]:[]),
  ];
  S.add(ELEMENT_THEME[yp.element],3,`${yp.element} year`);
  S.add(ELEMENT_THEME[yp.branchElement],1.5,`${yp.animal} (${yp.branchElement})`);
  S.add(ANIMAL[yp.branch][0],3,`${yp.animal} year`);
  return{starts:[{at:start,note:'Li Chun, in the Four Pillars calendar'},{day:lny,note:'Lunar New Year'}],facts,themes:S.top()};
}

window.SYSTEM={id:'chinese',title:'Chinese astrology',month:{events,read,year},
  calendar:{yearPillar,monthPillar,lunarDate,festivals,relation}};
})();
