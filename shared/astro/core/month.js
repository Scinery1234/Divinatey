// ═════════════════════════════════════════════════════════════════════════════
// Forecast helpers: exact sky events between two moments, and the theme score sheet.
// Used by each system's `month` module (the /forecast pages, and one person's year).
// No interpretation. Not part of the standalone chart pages.
// ═════════════════════════════════════════════════════════════════════════════

// The themes every system is read into. Each system maps its own symbols to
// these in its own file, by fixed rules, so an overlap is counted, not claimed.
const MONTH_THEMES=['beginnings','completion','relationships','expression','foundations','change','reflection','growth','power','care'];

const monthStart=(y,m)=>new Date(Date.UTC(y,m-1,1));
const monthEnd=(y,m)=>new Date(Date.UTC(y,m,1));
const monthMid=(y,m)=>new Date((+monthStart(y,m)+ +monthEnd(y,m))/2);
const within=(list,a,b)=>list.filter(x=>+x.at>=+a&&+x.at<+b);

// The moment f changes sign between times a and b (ms).
function crossing(f,a,b){
  const neg=f(a)<0;
  while(b-a>1000){const m=(a+b)/2;if((f(m)<0)===neg)a=m;else b=m;}
  return new Date((a+b)/2);
}
const SCAN_STEP=DAY_MS/2;

// When a body moves into a new segment of the circle (signs, gates, solar terms).
// Returns [{at, body, index, forward}], index being the segment entered.
function segmentChanges(body,lonFn,width,offset,start,end,step=SCAN_STEP){
  const seg=t=>Math.floor(norm(lonFn(body,new Date(t))-offset)/width+1e-9),out=[];
  let prev=seg(+start);
  for(let t=+start;t<+end;t+=step){
    const b=Math.min(t+step,+end),now=seg(b);
    if(now!==prev){
      const forward=sdiff(lonFn(body,new Date(b)),lonFn(body,new Date(t)))>0;
      const edge=norm(offset+(forward?now:prev)*width);
      out.push({at:crossing(x=>sdiff(lonFn(body,new Date(x)),edge),t,b),body,index:now,forward});
      prev=now;
    }
  }
  return out;
}

// Stations with their exact time: [{at, body, type:'retrograde'|'direct', lon}].
function stationTimes(bodies,start,end){
  const out=[];
  for(const body of bodies){
    const v=t=>dailyMotion(body,new Date(t));
    let prev=v(+start);
    for(let t=+start;t<+end;t+=DAY_MS){
      const b=Math.min(t+DAY_MS,+end),now=v(b);
      if((now<0)!==(prev<0)){const at=crossing(v,t,b);out.push({at,body,type:now<0?'retrograde':'direct',lon:tropLon(body,at)});}
      prev=now;
    }
  }
  return out.sort((a,b)=>a.at-b.at);
}

// Exact aspects between the given (slow) bodies: [{at, a, b, asp}].
function exactAspects(bodies,start,end){
  const out=[],times=[];
  for(let t=+start;t<+end;t+=DAY_MS)times.push(t);
  times.push(+end);
  const pos=bodies.map(b=>times.map(t=>tropLon(b,new Date(t))));    // each position worked out once
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++)for(const asp of ASPECTS)
    for(const ang of asp.ang%180?[asp.ang,-asp.ang]:[asp.ang])for(let k=1;k<times.length;k++){
      const was=sdiff(pos[i][k-1],pos[j][k-1]+ang),now=sdiff(pos[i][k],pos[j][k]+ang);
      if((now<0)!==(was<0)&&Math.abs(now)<10&&Math.abs(was)<10)
        out.push({at:crossing(t=>sdiff(tropLon(bodies[i],new Date(t)),tropLon(bodies[j],new Date(t))+ang),times[k-1],times[k]),a:bodies[i],b:bodies[j],asp});
    }
  return out.sort((a,b)=>a.at-b.at);
}

// The eclipse at a New or Full Moon, or null. The Moon has to be close to the
// ecliptic for one, which rules most of them out without a search.
function eclipseAt(at,full){
  if(Math.abs(Astronomy.EclipticGeoMoon(at).lat)>2)return null;
  const from=new Date(+at-DAY_MS),e=full?Astronomy.SearchLunarEclipse(from):Astronomy.SearchGlobalSolarEclipse(from);
  return Math.abs(+e.peak.date-+at)<DAY_MS?e.kind:null;
}

// New and Full Moons with their longitude and any eclipse: [{at, phase, title, lon, eclipse}].
function lunationTimes(start,end){
  const out=[];
  let q=Astronomy.SearchMoonQuarter(new Date(+start-1000));
  while(+q.time.date<+end){
    if(q.quarter%2===0&&+q.time.date>=+start){
      const at=q.time.date,full=q.quarter===2,phase=full?'Full Moon':'New Moon',eclipse=eclipseAt(at,full);
      out.push({at,phase,eclipse,lon:tropLon('Moon',at),
        title:eclipse?`${phase} and ${eclipse} ${full?'lunar':'solar'} eclipse`:phase});
    }
    q=Astronomy.NextMoonQuarter(q);
  }
  return out;
}

// Days in the year (sampled at 12:00 UTC).
function yearDays(y){
  const out=[];
  for(let t=Date.UTC(y,0,1,12);t<Date.UTC(y+1,0,1);t+=DAY_MS)out.push(new Date(t));
  return out;
}
const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
// "early March", "the end of June": close enough to be true in every time zone.
function roughly(at){
  const d=new Date(at),day=d.getUTCDate(),last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate(),m=MONTH_NAMES[d.getUTCMonth()];
  return(day===1?'the start of ':day===last?'the end of ':day<=10?'early ':day<=20?'mid-':'late ')+m;
}
const inRoughly=at=>{const r=roughly(at);return(r.startsWith('the ')?'at ':'in ')+r;};
// Where a slow body spends the year: [{index, at (null for where it starts), days}].
function yearPath(body,lonFn,width,offset,y){
  const a=new Date(Date.UTC(y,0,1)),b=new Date(Date.UTC(y+1,0,1));
  const out=[{index:Math.floor(norm(lonFn(body,a)-offset)/width+1e-9),at:null}];
  segmentChanges(body,lonFn,width,offset,a,b,DAY_MS).forEach(e=>out.push({index:e.index,at:e.at}));
  out.forEach((s,i)=>s.days=((i+1<out.length?+out[i+1].at:+b)-(s.at?+s.at:+a))/DAY_MS);
  return out;
}
// "Cancer, then Leo from the end of June, then back in Cancer from …"
function pathText(path,name){
  const seen=new Set();
  return path.map(s=>{const back=seen.has(s.index);seen.add(s.index);return s.at?`then ${back?'back in ':''}${name(s.index)} from ${roughly(s.at)}`:name(s.index);}).join(', ')+(path.length===1?' all year':'');
}

// Days in the month (sampled at 12:00 UTC).
function monthDays(y,m){
  const out=[];
  for(let t=+monthStart(y,m)+DAY_MS/2;t<+monthEnd(y,m);t+=DAY_MS)out.push(new Date(t));
  return out;
}

// The strongest two themes from weighted reasons [{theme, score, why}]:
// [{theme, score, why:[…]}]. A theme needs a score of 2 to count at all.
function topThemes(rows){
  const sheet={};
  rows.forEach(({theme,score,why})=>{const t=sheet[theme]||(sheet[theme]={theme,score:0,why:[]});t.score+=score;t.why.push({why,score});});
  return Object.values(sheet).filter(t=>t.score>=2)
    .sort((a,b)=>b.score-a.score||MONTH_THEMES.indexOf(a.theme)-MONTH_THEMES.indexOf(b.theme)).slice(0,2)
    .map(t=>({theme:t.theme,score:+t.score.toFixed(2),
      why:[...new Set(t.why.sort((a,b)=>b.score-a.score).map(w=>w.why))].slice(0,3)}));
}
// Collects weighted reasons per theme.
function themeSheet(){
  const rows=[];
  return{
    rows,
    add(theme,score,why){
      if(!MONTH_THEMES.includes(theme))throw new Error('unknown theme '+theme);
      rows.push({theme,score,why});
    },
    top:()=>topThemes(rows)
  };
}

// ─── One person's year ───────────────────────────────────────────────────────
const NTH=[,'first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth','eleventh','twelfth'];

const mod12=n=>((n%12)+12)%12;
// A birth date as {y,m,d}, and its birthday in a given year (29 February falls on the 28th).
const birthdayIn=(y,b)=>`${y}-${String(b.m).padStart(2,'0')}-${String(Math.min(b.d,new Date(Date.UTC(y,b.m,0)).getUTCDate())).padStart(2,'0')}`;
const dayOfYear=(y,b)=>(Date.parse(birthdayIn(y,b))-Date.UTC(y,0,1))/DAY_MS;

// The slow sky of a year, worked out once and shared by everyone's personal year:
// each body's longitude at 0h UTC every day (one extra day at the end), and the
// New and Full Moons. Positions only, nothing from any system.
const SKY_BODIES=['Sun','Mercury','Venus','Mars','Jupiter','Saturn','Uranus','Neptune','Pluto','NorthNode'];
function yearSky(y){
  const a=Date.UTC(y,0,1),n=Math.round((Date.UTC(y+1,0,1)-a)/DAY_MS)+1;
  const lon=Object.fromEntries(SKY_BODIES.map(b=>[b,Array.from({length:n},(_,i)=>tropLon(b,new Date(a+i*DAY_MS)))]));
  return{year:y,start:a,days:n-1,lon,
    moons:lunationTimes(new Date(a),new Date(Date.UTC(y+1,0,1))).map(e=>({at:+e.at,full:e.phase==='Full Moon',lon:e.lon,eclipse:e.eclipse}))};
}
const skyDay=(sky,i)=>sky.start+i*DAY_MS;
// The middle of month m (0–11) as an index into the sky's days.
const midIndex=(sky,m)=>Math.round((+monthMid(sky.year,m+1)-sky.start)/DAY_MS);
const monthOfDay=(sky,i)=>new Date(skyDay(sky,i)).getUTCMonth();
// Where a body spends the year, from the daily sky: [{v, from, to, days}] for any
// fn(longitude) → value. Stays shorter than `min` days are folded into the one before.
function stays(sky,body,fn,min=0){
  const out=[];
  for(let i=0;i<sky.days;i++){
    const v=fn(sky.lon[body][i],i),last=out[out.length-1];
    if(last&&last.v===v){last.to=i;last.days++;}else out.push({v,from:i,to:i,days:1});
  }
  return out.reduce((kept,s)=>{
    const last=kept[kept.length-1];
    if(last&&(s.days<min||last.v===s.v)){last.to=s.to;last.days+=s.days;}else kept.push({...s});
    return kept;
  },[]);
}
// Names a path of places, describing each one only the first time:
// "your ninth house (travel, study and beliefs), then your tenth house (…) from early May, then back to your ninth house from late October".
function pathWords(path,name,about,when){
  const seen=new Set();
  return path.map((s,i)=>{
    const again=seen.has(s.v);seen.add(s.v);
    return(i?'then ':'')+(again?'back to ':'')+name(s.v)+(again?'':` (${about(s.v)})`)+(i?' from '+roughly(when(s)):'');
  }).join(', ');
}
// Month numbers (0–11) as "January to May" or "March, June and July".
function monthSpans(ms){
  const runs=[];
  ms.forEach(m=>{const r=runs[runs.length-1];if(r&&r[1]===m-1)r[1]=m;else runs.push([m,m]);});
  const parts=runs.map(([a,b])=>a===b?MONTH_NAMES[a]:MONTH_NAMES[a]+(b-a>1?' to ':' and ')+MONTH_NAMES[b]);
  return parts.length<2?parts.join(''):parts.slice(0,-1).join(', ')+(parts.length>2||parts[0].includes(' and ')?',':'')+' and '+parts[parts.length-1];
}
// "early March and late June", each stretch of the month named once.
const whenList=(at,fuzzy)=>[...new Set(at.map(t=>fuzzy?'around '+MONTH_NAMES[new Date(t).getUTCMonth()]:inRoughly(t)))].join(' and ');

// One person's year in one system. read(chart, ctx) returns the raw material:
//   facts:  [{k, text, at:[times], pre}]      what the text is written from
//   sheet, months: a themeSheet for the year and for each month
//   events: [{k, at|day, title, w, theme}]    candidates for turning points
// Several charts means the birth time isn't known: the same day read at several
// times, keeping only what comes out the same each time.
const SPREAD=20*DAY_MS;
function personalYear(read,charts,ctx){
  const runs=charts.map(c=>read(c,ctx)),mid=runs[Math.floor(runs.length/2)],rest=runs.filter(r=>r!==mid);
  const spread=ats=>Math.max(...ats)-Math.min(...ats);
  const facts=mid.facts.map(f=>{
    const at=(f.at||[]).map(Number),mates=rest.map(o=>o.facts.find(x=>x.k===f.k&&x.text===f.text));
    if(mates.some(x=>!x))return null;
    if(!at.length)return f.text;
    const all=[at,...mates.map(x=>(x.at||[]).map(Number))];
    const steady=all.every(l=>l.length===at.length)&&at.every((_,i)=>spread(all.map(l=>l[i]))<=SPREAD);
    return f.text+(steady?(f.join||', ')+(f.pre?f.pre+' ':'')+whenList(at,rest.length&&at.some((_,i)=>spread(all.map(l=>l[i]))>DAY_MS)):'');
  }).filter(Boolean);
  const events=mid.events.map(e=>{
    const mates=rest.map(o=>o.events.find(x=>x.k===e.k&&x.title===e.title));
    if(mates.some(x=>!x))return null;
    const theme=e.theme?{theme:e.theme}:{};
    if(e.day)return{day:e.day,title:e.title,w:e.w,k:e.k,...theme};
    const gap=spread([+e.at,...mates.map(x=>+x.at)]);
    return gap>SPREAD?null:{at:new Date(+e.at).toISOString().slice(0,16)+'Z',title:e.title,w:e.w,k:e.k,...theme,...(gap>DAY_MS?{about:true}:{})};
  }).filter(Boolean);
  // A reason counts at its lowest weight across the day.
  const agree=pick=>topThemes(pick(mid).rows.map(r=>{
    const mates=rest.map(o=>pick(o).rows.find(x=>x.theme===r.theme&&x.why===r.why));
    return mates.some(x=>!x)?null:{...r,score:Math.min(r.score,...mates.map(x=>x.score))};
  }).filter(Boolean));
  return{facts,themes:agree(r=>r.sheet),months:mid.months.map((_,m)=>agree(r=>r.months[m])),events};
}
