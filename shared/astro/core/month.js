// ═════════════════════════════════════════════════════════════════════════════
// Forecast helpers: exact sky events between two moments, and the theme score sheet.
// Used by each system's `month` module (the /forecast pages). Collective only: no
// birth details, no interpretation. Not part of the standalone chart pages.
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

// Adds up weighted reasons per theme and returns the strongest two:
// [{theme, score, why:[…]}]. A theme needs a score of 2 to count at all.
function themeSheet(){
  const sheet={};
  return{
    add(theme,score,why){
      if(!MONTH_THEMES.includes(theme))throw new Error('unknown theme '+theme);
      const t=sheet[theme]||(sheet[theme]={theme,score:0,why:[]});
      t.score+=score;t.why.push({why,score});
    },
    top(){
      return Object.values(sheet).filter(t=>t.score>=2)
        .sort((a,b)=>b.score-a.score||MONTH_THEMES.indexOf(a.theme)-MONTH_THEMES.indexOf(b.theme)).slice(0,2)
        .map(t=>({theme:t.theme,score:+t.score.toFixed(2),
          why:[...new Set(t.why.sort((a,b)=>b.score-a.score).map(w=>w.why))].slice(0,3)}));
    }
  };
}
