// The full desktop: your picture brought to life, and the widgets that live in it.
(()=>{
const el=h=>{const t=document.createElement('template');t.innerHTML=h.trim();document.body.append(...t.content.children);return document.body.lastElementChild};
const shell=b=>post('/shell',b).catch(()=>{}),listen=window.EventSource?new EventSource('/events'):null,on=(n,f)=>listen?.addEventListener(n,e=>f(JSON.parse(e.data)));
addEventListener('contextmenu',e=>{if(!e.target.closest('input,textarea'))e.preventDefault()});
// Shortcuts that would close this window or bring its title bar back do nothing here
addEventListener('keydown',e=>{if((e.altKey&&e.key==='F4')||e.key==='F11'||(e.ctrlKey&&/^[wnt]$/i.test(e.key))){e.preventDefault();e.stopPropagation()}},true);
const force=new URLSearchParams(location.search).get('hour');
const hour=()=>{if(force!==null)return +force;const d=new Date();return d.getHours()+d.getMinutes()/60};

// ---- the picture
const pic=document.createElement('canvas');pic.id='pic';document.body.prepend(pic);
const gl=pic.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'});
const VS='attribute vec2 p;varying vec2 u;void main(){u=p*.5+.5;gl_Position=vec4(p,0,1);}';
const FS=`precision highp float;varying vec2 u;uniform sampler2D img,msk;uniform float t,night,dusk,bass,dim,aspect,power;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){
  vec2 q=vec2(u.x,(1.-u.y)*aspect);vec3 m=texture2D(msk,q).rgb;float w=1.+bass*2.6;
  // flowers lean with the wind, more toward the front. leaves flutter in patches.
  float gust=sin(t*.9-q.x*7.)*.6+sin(t*1.7+q.x*19.+q.y*9.)*.4;
  vec2 d=vec2(gust*.0021*w*(.35+q.y),sin(t*2.1+q.x*40.)*.0007*w)*m.r;
  d+=(vec2(n(q*26.+vec2(t*.8,0.)),n(q*26.+vec2(9.,t*.7)))-.5)*.0042*w*m.g+vec2(sin(t*.6+q.y*5.)*.0012*w,0.)*m.g;
  vec2 c=q+vec2(sin(t*.035)*.012,0.)*m.b;                         // clouds drift, but never drag the tree with them
  vec2 s=(m.b>.6&&texture2D(msk,c).b>.9)?c:q+d;
  vec3 k=texture2D(img,s).rgb;
  // evening, then night
  vec3 g=mix(k,pow(k,vec3(.95,1.15,1.35))*vec3(1.16,.86,.70)+vec3(.05,.01,0.),dusk);
  float l=dot(k,vec3(.3,.59,.11));vec3 dark=mix(vec3(l),k,.55)*vec3(.21,.31,.54);
  dark=mix(dark,vec3(.02,.045,.12)+vec3(.05,.08,.15)*smoothstep(.62,1.,l)+vec3(.02,.05,.10)*q.y*2.,m.b);
  vec2 cell=floor(q*vec2(210.,118.));float star=step(.986,h(cell));vec2 f=fract(q*vec2(210.,118.))-.5;
  dark+=star*smoothstep(.22,.0,length(f))*(.55+.45*sin(t*1.3+h(cell+3.)*40.))*m.b*vec3(.9,.95,1.);
  float beat=.75+.25*sin(t*.7)+bass*.9;                          // at night the tree lights up
  dark+=m.g*pow(l,.8)*vec3(.35,.85,1.15)*beat*1.15;
  float halo=exp(-pow(distance(q*vec2(1.78,1.),vec2(.40,.20)),2.)*9.);dark+=halo*vec3(.05,.15,.22)*beat;
  dark+=m.r*pow(l,1.6)*vec3(.10,.16,.42);
  g=mix(g,dark,night);
  gl_FragColor=vec4(g*(1.-dim*.55),1.);
}`;
let U={},ready=0;
function program(){
  const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,FS]]){const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o)||'lost');gl.attachShader(p,o)}
  gl.linkProgram(p);gl.useProgram(p);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.bindAttribLocation(p,0,'p');gl.vertexAttribPointer(gl.getAttribLocation(p,'p'),2,gl.FLOAT,false,0,0);
  for(const n of['img','msk','t','night','dusk','bass','dim','aspect','power'])U[n]=gl.getUniformLocation(p,n);
  ['/picture.webp','/mask.webp'].forEach((src,i)=>{const im=new Image();im.onload=()=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());for(const[a,b]of[[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_MIN_FILTER,gl.LINEAR]])gl.texParameteri(gl.TEXTURE_2D,a,b);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,im);ready++;paint()};im.src=src});
  gl.uniform1i(U.img,0);gl.uniform1i(U.msk,1);
}
const size=()=>{pic.width=Math.round(innerWidth*devicePixelRatio);pic.height=Math.round(innerHeight*devicePixelRatio);paint()};
const ease=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)};
let bass=0,goal=0,dim=0,clockT=0,playing=0,hiddenBy=false;
const nightAt=h=>h<12?1-ease(5.5,7,h):ease(18,19.5,h),duskAt=h=>Math.max(ease(16.3,17.6,h)*(1-ease(18.3,19.5,h)),ease(5.6,6.3,h)*(1-ease(6.8,8,h)))*.85;
function paint(){if(ready<2)return;const h=hour();gl.viewport(0,0,pic.width,pic.height);gl.uniform1f(U.t,clockT);gl.uniform1f(U.night,nightAt(h));gl.uniform1f(U.dusk,duskAt(h));gl.uniform1f(U.bass,bass);gl.uniform1f(U.dim,dim);
  gl.uniform1f(U.aspect,Math.min(1,(pic.height/pic.width)/(1080/1920)));gl.drawArrays(gl.TRIANGLES,0,3);if(pic.style.visibility)pic.style.visibility=''}
const still=()=>{ready=0;pic.style.visibility='hidden'};still();
const start=()=>{try{if(gl)program();else console.warn('No graphics access, so the picture stays still')}catch(e){still();console.warn('The picture stays still:',e.message)}};
pic.addEventListener('webglcontextlost',e=>{e.preventDefault();still()});pic.addEventListener('webglcontextrestored',start);
start();size();addEventListener('resize',size);
// Slow when quiet, smoother with music, and stopped when a window covers the desktop
let last=performance.now(),dragging=null;
(function loop(){const t=performance.now(),dt=Math.min(.2,(t-last)/1000);last=t;bass+=(goal-bass)*Math.min(1,dt*9);goal*=.9;
  if(!hiddenBy&&!document.hidden&&!calm&&!dragging){clockT+=dt*(dim?.4:1)*(1+bass*.8);paint()}
  setTimeout(loop,hiddenBy?700:playing>t-1500?50:125)})();
// Loose petals by day, sparks at night
let lastPetal=0;
function petal(strong){if(calm||hiddenBy||performance.now()-lastPetal<(strong?260:0))return;lastPetal=performance.now();const n=nightAt(hour())>.5,p=document.createElement('i'),x=Math.random()*innerWidth*.9,y=innerHeight*(strong?.62+Math.random()*.25:.15+Math.random()*.2);
  p.style.cssText=`position:absolute;z-index:2;pointer-events:none;left:${strong?x:60+Math.random()*520}px;top:${y}px;width:${n?4:9}px;height:${n?4:6}px;background:${n?'#bfeaff':strong?['#7f86e0','#f3d34a','#c86fb0'][Math.random()*3|0]:'#7fae55'};border-radius:${n?'50%':'80% 0 80% 0'}`;document.body.append(p);
  const dx=120+Math.random()*260,dy=strong?-60-Math.random()*160:innerHeight*.5;p.animate([{transform:'none',opacity:0},{opacity:.95,offset:.12},{transform:`translate(${dx*.5}px,${dy*.6}px) rotate(200deg)`,offset:.55},{transform:`translate(${dx}px,${dy}px) rotate(470deg)`,opacity:0}],{duration:strong?3600:9000,easing:'ease-out'}).onfinish=()=>p.remove()}
setInterval(()=>petal(false),24000);

// Worn, chipped edges for carved letters
document.body.insertAdjacentHTML('beforeend','<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="worn" x="-2%" y="-5%" width="104%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".07 .11" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="2.4" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".22 .4" numOctaves="2" seed="3"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -9 6.6"/><feComposite in="d" operator="in"/></filter></svg>');
const place={};
// ---- words in the sky
const quote=el('<div id="quote" data-w="quote"></div>');const listBox=el('<section id="list" class="glass" data-w="list"><h2 tabindex="0" role="button" title="See the week">Today</h2><div></div><input type="text" autocomplete="off"></section>');
const QUOTES=[['We suffer more often in imagination than in reality.','Seneca'],['The unexamined life is not worth living.','Socrates'],['First say to yourself what you would be; then do what you have to do.','Epictetus'],['While we are postponing, life speeds by.','Seneca'],['Nothing great was ever achieved without enthusiasm.','Emerson'],['The journey of a thousand miles starts with a single step.','Laozi'],['No one steps in the same river twice.','Heraclitus']];
let timer=null,today='';
function tick(){const d=new Date(),h=hour();document.body.classList.toggle('night',nightAt(h)>.5);document.body.classList.toggle('dusk',duskAt(h)>.5);
  if(timer){const s=Math.max(0,Math.round((timer.end-Date.now())/1000)),c=document.getElementById('count');if(c){c.textContent=`${s/60|0}:${String(s%60).padStart(2,'0')}`;c.nextSibling.textContent=timer.rest?'Back inside the Wall. Rest.':'Beyond the Wall. Keep moving.'}if(!s){if(timer.rest)stopFocus();else timer={rest:true,end:Date.now()+(timer.mins>30?10:5)*6e4}}}
  if(today===iso(d))return;today=iso(d);drawCal();
  const q=QUOTES[Math.floor((d-d.getTimezoneOffset()*6e4)/864e5)%QUOTES.length];quote.textContent=q[0];const b=document.createElement('b');b.textContent=q[1];quote.append(b)}
setInterval(tick,1000);
// The calendar picks a day, and the list shows that day
let day=null,month=null;
const cal=el('<section id="cal" class="glass" data-w="cal" aria-label="Calendar"><header><h2></h2><button aria-label="Previous month"><svg width="18" height="18" viewBox="0 0 18 18"><path d="M11 4 6 9l5 5"/></svg></button><button aria-label="Next month"><svg width="18" height="18" viewBox="0 0 18 18"><path d="m7 4 5 5-5 5"/></svg></button></header><div class="grid"></div></section>');
[...cal.querySelectorAll('header button')].forEach((b,i)=>b.onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+(i?1:-1),1,12);drawCal()});
function drawCal(){const t=iso(at(0)),m=month||=new Date(at(0).getFullYear(),at(0).getMonth(),1,12),g=cal.querySelector('.grid'),n=new Date(m.getFullYear(),m.getMonth()+1,0).getDate();
  cal.querySelector('h2').textContent=m.toLocaleDateString('en',{month:'long',...(m.getFullYear()===at(0).getFullYear()?{}:{year:'numeric'})});
  g.replaceChildren(...['Su','Mo','Tu','We','Th','Fr','Sa'].map(x=>{const i=document.createElement('i');i.textContent=x;return i}),...Array.from({length:n},(_,i)=>{const d=new Date(m.getFullYear(),m.getMonth(),i+1,12),k=iso(d),b=document.createElement('button'),left=(days[k]||[]).filter(e=>!e.done).length;
    b.textContent=i+1;if(!i)b.style.gridColumn=d.getDay()+1;b.className=(k===t?'today ':'')+(k===(day||t)?'pick ':'')+(left?'has':'');b.setAttribute('aria-label',d.toLocaleDateString('en',{weekday:'long',month:'long',day:'numeric'})+(left?`, ${left} to do`:''));b.onclick=()=>{day=k===t?null:k;window.deskDraw()};return b}))}
window.deskDraw=()=>{const k=day||iso(at(0)),l=days[k]||[],box=listBox.querySelector(':scope>div:not(.tabs,.ctl)'),name=day?new Date(k+'T12:00').toLocaleDateString('en',{weekday:'long',month:'short',day:'numeric'}):'Today';
  listBox.querySelector('h2').textContent=name;listBox.querySelector('input[type=text]').placeholder=day?'Add something for this day':'Add something, like gym 5pm';listBox.querySelector('input[type=text]').setAttribute('aria-label','New reminder for '+name);
  box.replaceChildren(...l.slice(0,5).map(e=>{const r=document.createElement('label');r.className=e.done?'done':'';r.innerHTML='<input type="checkbox"><span></span><time></time>';r.children[0].checked=e.done;r.children[1].textContent=e.s;r.children[2].textContent=e.t===null?'':clock(e.t);r.children[0].onchange=()=>{e.done=!e.done;save();draw()};return r}));drawCal();put2()};
listBox.querySelector('input[type=text]').onkeydown=e=>{let t=e.target.value.trim();if(e.key!=='Enter'||!t)return;const m=t.match(/\b(?:at )?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i);let time='';
  if(m&&+m[1]>0&&+m[1]<13){time=String(+m[1]%12+(/pm/i.test(m[3])?12:0)).padStart(2,'0')+':'+(m[2]||'00');t=t.replace(m[0],' ').replace(/\s+/g,' ').trim()||'Reminder'}e.target.value='';addItem({text:t,day:day||iso(at(0)),time})};
listBox.querySelector('h2').onkeydown=e=>{if(e.key==='Enter')e.target.click()};
listBox.querySelector('h2').onclick=()=>{if(day){day=null;window.deskDraw()}else $('week').hidden=!$('week').hidden};

// ---- moving things. Drag anything anywhere: it lines up with its neighbours and never lands on top of one.
// Until you move a widget, it sits in one of four columns, below the Wall and clear of the two under the tree.
const GAP=12,EDGE=34,HOME={a:['tools','actions','pc'],b:['mail'],mid:['claude','google','work','prompts','chats','ports'],right:['song','cal','list','pad']},SIDES=['a','b','right'];
const NAMES={quote:'Quote',tools:'Apps',actions:'Shortcuts',pc:'Memory and processor',mail:'Gmail',pad:'Notes',ports:'Running servers',chats:'Recent chats',prompts:'Saved prompts',claude:'Ask Claude',google:'Search Google',work:'Claude Code',cal:'Calendar',song:'Music',list:'To do'};
const DOCK=58;   // nothing sits behind the dock
const W=id=>document.querySelector(`[data-w=${id}]`),ids=()=>Object.keys(place),floor=()=>innerHeight-66;
const HALF=['claude','google'],half=id=>HALF.includes(id);
// Groups: several widgets share one panel, with a tab for each. Drop one widget on another to group them.
const TABS={work:'Code',prompts:'Prompts',chats:'Chats',ports:'Servers',cal:'Calendar',list:'To do',pad:'Notes',tools:'Apps',actions:'Shortcuts',pc:'PC',song:'Music',mail:'Gmail'},TALL={g1:262,g2:304,g3:170};
const GROUPS=[{id:'g1',ids:['work','prompts','chats','ports'],on:'work'},{id:'g2',ids:['cal','list','pad'],on:'cal'},{id:'g3',ids:['tools','actions','pc'],on:'tools'}];
const groups=()=>spots.groups||GROUPS,grp=id=>groups().find(g=>g.ids.includes(id)),key=id=>grp(id)?.id||id,spot=id=>spots[key(id)],can=id=>!!TABS[id];
const alive=g=>g.ids.filter(i=>place[i]&&!off(i)),active=g=>{const l=alive(g);return l.includes(g.on)?g.on:l[0]},shown=id=>{const g=grp(id);return!off(id)&&(!g||active(g)===id)};
// The widget that stands for a place in a column: a group takes the place of its first member
const face=id=>{const g=grp(id);return g?(g.ids[0]===id?active(g):null):id},tallAt=id=>{const f=face(id);return f&&W(f)?tall(f):0};
const edit=f=>{const l=JSON.parse(JSON.stringify(groups()));f(l);spots.groups=l},SETS=['size','tall','tiny'];
const pass=(from,to)=>{if(spots[from]){spots[to]={...spots[from]};delete spots[from]}for(const k of SETS){const v=spots[k]?.[from];set(k,to,v);set(k,from,0)}};
const openTab=id=>{if(grp(id))edit(l=>{l.find(g=>g.ids.includes(id)).on=id})},reveal=id=>{set('off',id,0);set('tiny',key(id),0);openTab(id);glide();put2();store()};
// Takes one widget out of its group. A group of one stops being a group.
function leave(id){const g=grp(id);if(!g)return;const gid=g.id,rest=g.ids.filter(i=>i!==id);if(rest.length===1){const at=spots[gid];edit(l=>l.splice(l.findIndex(x=>x.id===gid),1));if(at)pass(gid,rest[0]);else for(const k of SETS)set(k,gid,0)}
  else edit(l=>{const x=l.find(x=>x.id===gid);x.ids=rest;if(x.on===id)x.on=rest[0]})}
function join(id,to){const all=grp(id)?[...grp(id).ids]:[id],from=key(id),o=box(W(to)),s=sizeOf(to),w=spot(to)?.w||Math.round(o.w/s);let gid=grp(to)?.id;
  if(grp(id))edit(l=>l.splice(l.findIndex(x=>x.id===from),1));
  if(gid)edit(l=>{const x=l.find(x=>x.id===gid);x.ids.push(...all);x.on=id});
  else{gid='g'+Date.now();edit(l=>l.push({id:gid,ids:[to,...all],on:id}));pass(to,gid);if(!spots.tall?.[gid])set('tall',gid,Math.max(190,Math.round(o.h/s)+34))}
  delete spots[from];for(const k of SETS)set(k,from,0);spots[gid]={x:o.l,b:innerHeight-o.t-o.h,w}}
const sizeOf=id=>spots.size?.[key(id)]||1,tiny=id=>!!spots.tiny?.[key(id)],off=id=>spots.off?!!spots.off[id]:id==='mail';
const column=c=>({a:{x:EDGE,w:251,top:458},b:{x:EDGE+263,w:251,top:478},mid:{x:innerWidth/2-232,w:520,top:400},right:{x:innerWidth-EDGE-300,w:300,top:214}})[c];
const flow=()=>{const c=spots.cols;return c&&Object.keys(HOME).every(k=>Array.isArray(c[k]))&&Object.values(HOME).flat().every(i=>Object.values(c).flat().includes(i))?c:HOME};
const homeW=id=>{id=grp(id)?.ids[0]||id;const c=Object.entries(flow()).find(([,l])=>l.includes(id))?.[0];return half(id)?254:c?column(c).w:0};
const tall=id=>{const w=W(id);return w&&w.offsetHeight||0};
const set=(k,id,v)=>{if(k==='off'&&!spots.off)spots.off={mail:1};const o={...spots[k]};if(v)o[id]=v;else delete o[id];spots[k]=o};
function glass(id,w){place[id]=1;dragger(w,id);if(id==='quote')return;
  const bar=document.createElement('div');bar.className='ctl';for(const[n,d,f]of[['Take out of the group','M9 3h4v4M13 3 7 9M11 10v3H3V5h3',()=>apart(id)],['Minimize','M3 8h10',()=>set('tiny',key(id),1)],['Hide','M4 4l8 8M12 4l-8 8',()=>set('off',id,1)]]){const b=document.createElement('span');b.role='button';b.tabIndex=0;b.title=n;b.setAttribute('aria-label',n+': '+NAMES[id]);b.innerHTML=`<svg width="16" height="16" viewBox="0 0 16 16"><path d="${d}"/></svg>`;b.onclick=e=>{e.preventDefault();e.stopPropagation();before=null;f();glide();put2();store();showList()};b.onkeydown=e=>{if(e.key==='Enter')b.click()};bar.append(b)}
  const tab=document.createElement('span');tab.className='tab';tab.role='button';tab.tabIndex=0;tab.onclick=e=>{e.preventDefault();e.stopPropagation();set('tiny',key(id),0);glide();put2();store()};tab.onkeydown=e=>{if(e.key==='Enter')tab.click()};
  const tabs=document.createElement('div');tabs.className='tabs';tabs.setAttribute('role','tablist');w.prepend(tabs);w.append(bar,tab);
  // Right edge: wider. Bottom edge: taller. Corner: everything bigger or smaller.
  for(const[mode,hint]of[['wide','Drag to make it wider or narrower'],['high','Drag to make it taller or shorter'],['grip','Drag to make everything bigger or smaller']]){if(mode==='high'&&!can(id))continue;
    const grip=document.createElement('span');grip.className='pull '+mode;grip.title=hint;let g=null;
    grip.onpointerdown=e=>{e.stopPropagation();const o=box(w),k=key(id);g={x:e.clientX,y:e.clientY,w:o.w,h:o.h,s:sizeOf(id)};if(!spots[k])spots[k]={x:o.l,b:innerHeight-o.t-o.h,w:o.w/g.s};spots[k].t=o.t;grip.setPointerCapture(e.pointerId);before=null};
    grip.onpointermove=e=>{if(!g)return;const k=key(id),p=spots[k],dx=e.clientX-g.x,dy=e.clientY-g.y;
      if(mode==='wide')p.w=Math.round(Math.max(190,Math.min(820,(g.w+dx)/g.s)));else if(mode==='high')set('tall',k,Math.round(Math.max(110,Math.min(innerHeight-p.t-60,g.h+dy)/g.s)));
      else set('size',k,Math.round(Math.max(.7,Math.min(1.8,g.s*(g.w+(dx+dy)/1.6)/g.w))*100)/100);
      dress(id,w);p.b=innerHeight-p.t-w.offsetHeight;dragging=id;put2()};
    grip.onpointerup=grip.onpointercancel=()=>{if(!g)return;g=null;dragging=null;const k=key(id),p=spots[k],o=box(w),[x,y]=clear(p.x,p.t,o.w,o.h,others(id));spots[k]={x,b:innerHeight-y-o.h,w:p.w};glide();put2();store()};
    grip.onclick=e=>{e.preventDefault();e.stopPropagation()};w.append(grip)}}
// Out of the group, next to where it was
function apart(id,at){const o=box(W(id)),w=spot(id)?.w||homeW(id);leave(id);spots[id]={x:at?at.x:fitIn(o.l+24,innerWidth-o.w),b:at?at.b:innerHeight-o.t-o.h-24,w:Math.min(w,id==='work'?520:300)}}
function tabsFor(id,w){const t=w.querySelector(':scope>.tabs'),g=grp(id),l=g?alive(g):[],on=l.length>1&&!tiny(id),sig=on?l.join()+id:'';w.classList.toggle('tabbed',on);w.querySelector(':scope>.tab').textContent=l.length>1?l.map(i=>TABS[i]).join(', '):NAMES[id];
  if(t.dataset.sig===sig)return;t.dataset.sig=sig;t.replaceChildren(...(on?l:[]).map(i=>{const b=document.createElement('button');b.type='button';b.textContent=TABS[i];b.title='Drag out to separate';b.setAttribute('role','tab');b.setAttribute('aria-selected',i===id);let from=null;
    b.onclick=()=>{openTab(i);put2();store();look1(i);W(i).querySelector('.tabs [aria-selected=true]')?.focus({preventScroll:true})};
    b.onpointerdown=e=>{e.stopPropagation();if(e.button)return;from=[e.clientX,e.clientY];const move=e=>{if(!(e.buttons&1))return stop();if(Math.hypot(e.clientX-from[0],e.clientY-from[1])<16)return;stop();before=null;apart(i,{x:e.clientX-70,b:innerHeight-e.clientY-240});put2();const n=W(i);n.style.left=fitIn(e.clientX-70,innerWidth-n.offsetWidth)+'px';n.style.top=fitIn(e.clientY-14,innerHeight-n.offsetHeight)+'px';n.grab(e)},stop=()=>{removeEventListener('pointermove',move);removeEventListener('pointerup',stop)};addEventListener('pointermove',move);addEventListener('pointerup',stop)};return b}))}
// Size and state of one widget
function dress(id,w){w.classList.toggle('off',!shown(id));if(id==='quote')return;const t=tiny(id),s=t?1:sizeOf(id),p=spot(id),g=grp(id),h=t?0:spots.tall?.[key(id)]||(g&&alive(g).length>1?TALL[g.id]||260:0);
  w.classList.toggle('tiny',t);w.classList.toggle('fixed',!!h);w.style.height=h?Math.round(h*s)+'px':'';w.style.setProperty('--s',s);w.style.width=Math.round(t&&p?168:(p?.w||homeW(id))*s)+'px';tabsFor(id,w)}
function put2(){
  for(const id of ids())dress(id,W(id));
  const pos={quote:[Math.round(innerWidth*.47),250]},cols=flow();
  for(const c in cols){const {x,w}=column(c);let y=floor();const list=cols[c].filter(i=>!(spot(i)&&GROUPS.some(g=>g.ids.indexOf(i)>0))).map(face).filter(i=>i&&W(i)&&tall(i));
    for(let i=list.length-1;i>=0;i--){const id=list[i],pair=half(id)&&i&&half(list[i-1])&&HALF.indexOf(id)>>1===HALF.indexOf(list[i-1])>>1,h=Math.max(tall(id),pair?tall(list[i-1]):0);y-=h;
      pos[id]=[pair?x+w-W(id).offsetWidth:x,y+h-W(id).offsetHeight];if(pair){i--;pos[list[i]]=[x,y+h-W(list[i]).offsetHeight]}y-=GAP}}
  // Widgets you placed yourself go last, and step aside if something else has grown into them
  const done=[];
  for(const id of ids().sort((a,b)=>!!spot(a)-!!spot(b))){const e=W(id);if(!e||!e.offsetHeight||dragging===id)continue;const p=spot(id),w=e.offsetWidth,h=e.offsetHeight;let d=p?[p.x,innerHeight-p.b-h]:pos[id];if(!d)continue;
    d=p?clear(d[0],d[1],w,h,done,2):[fitIn(d[0],innerWidth-w),fitIn(d[1],innerHeight-DOCK-h)];done.push({l:d[0],t:d[1],w,h});
    e.style.bottom='auto';e.style.left=d[0]+'px';e.style.top=d[1]+'px'}
}
const box=e=>({l:e.offsetLeft,t:e.offsetTop,w:e.offsetWidth,h:e.offsetHeight});
const others=id=>ids().filter(i=>i!==id&&W(i)?.offsetHeight).map(i=>box(W(i)));
const guideX=el('<div class="guide x" hidden></div>'),guideY=el('<div class="guide y" hidden></div>');
function pull(v,size,lines){let best=null;for(const[at,off]of lines){const d=Math.abs(v+off-at);if(d<=9&&(!best||d<best.d))best={d,v:at-off,at}}return best}
function snapLines(list,size,a,b,full){const L=[[EDGE,0],[full-EDGE,size],[full/2,size/2]];for(const o of list)L.push([o[a],0],[o[a]+o[b],size],[o[a]+o[b]/2,size/2],[o[a]+o[b]+GAP,0],[o[a]-GAP,size]);return L}
// The closest place to where you let go that isn't on top of something
function clear(x,y,w,h,list,near=GAP){const X=innerWidth-w,Y=innerHeight-DOCK-h,hit=(x,y)=>list.some(o=>x<o.l+o.w+near&&x+w+near>o.l&&y<o.t+o.h+near&&y+h+near>o.t);x=fitIn(x,X);y=fitIn(y,Y);if(!hit(x,y))return[x,y];
  const xs=new Set([x]),ys=new Set([y]);for(const o of list){xs.add(o.l-w-GAP).add(o.l+o.w+GAP).add(o.l);ys.add(o.t-h-GAP).add(o.t+o.h+GAP).add(o.t)}
  let best=null;for(const a of xs)for(const b of ys){if(a<0||b<0||a>X||b>Y||hit(a,b))continue;const d=Math.hypot(a-x,b-y);if(!best||d<best[2])best=[a,b,d]}return best||[x,y]}
const store=()=>{try{localStorage.setItem('crew-spots',JSON.stringify(spots))}catch{}keep('spots',spots)};
const glide=()=>{document.body.classList.add('glide');clearTimeout(glide.t);glide.t=setTimeout(()=>document.body.classList.remove('glide'),500)};
function dragger(w,id){let from=null,moved=false,onto=null,list=[],at=null,near=null,due=0,size=[0,0];const aim=t=>{if(t===onto)return;if(onto)W(onto)?.classList.remove('join');onto=t;if(t)W(t).classList.add('join')};w.grab=e=>{from={x:e.clientX,y:e.clientY,l:w.offsetLeft,t:w.offsetTop}};
  w.addEventListener('pointerdown',e=>{moved=false;if(e.button||e.target.closest('textarea,input,label,.ctl,.pull,.scroll'))return;from={x:e.clientX,y:e.clientY,l:w.offsetLeft,t:w.offsetTop}});
  addEventListener('pointermove',e=>{if(!from)return;if(!(e.buttons&1))return end();at=[e.clientX,e.clientY];
    if(!moved){if(Math.hypot(at[0]-from.x,at[1]-from.y)<4)return;moved=true;dragging=id;document.body.classList.remove('glide');w.classList.add('moving');put2();list=others(id).map(o=>o);near=ids().filter(i=>i!==id&&can(id)&&can(i)&&!tiny(i)&&key(i)!==key(id)&&document.querySelector(`[data-w=${i}]`)?.offsetHeight).map(i=>[i,box(document.querySelector(`[data-w=${i}]`))]);size=[w.offsetWidth,w.offsetHeight];try{w.setPointerCapture(e.pointerId)}catch{}}
    if(!due)due=requestAnimationFrame(step)});
  // Once per screen refresh the widget slides to the mouse. It lines up with its neighbours when you let go.
  let spotNow=null;const step=()=>{due=0;if(!from||!at)return;const[W,H]=size,x=fitIn(from.l+at[0]-from.x,innerWidth-W),y=fitIn(from.t+at[1]-from.y,innerHeight-DOCK-H);
    const a=pull(x,W,snapLines(list,W,'l','w',innerWidth)),b=pull(y,H,snapLines(list,H,'t','h',innerHeight));guideX.hidden=!a;guideY.hidden=!b;if(a)guideX.style.left=a.at+'px';if(b)guideY.style.top=b.at+'px';
    spotNow=[a?a.v:x,b?b.v:y];w.style.transform=`translate3d(${x-w.offsetLeft}px,${y-w.offsetTop}px,0)${id==='quote'?" skewY(-5deg)":""}`;
    aim(near.find(([,o])=>at[0]>o.l+8&&at[0]<o.l+o.w-8&&at[1]>o.t+8&&at[1]<o.t+o.h-8)?.[0]||null)};
  const end=()=>{if(!from)return;from=null;w.classList.remove('moving');guideX.hidden=guideY.hidden=true;if(!moved)return;cancelAnimationFrame(due);due=0;
    {const m=new DOMMatrix(getComputedStyle(w).transform);w.style.bottom='auto';w.style.left=w.offsetLeft+m.e+'px';w.style.top=w.offsetTop+m.f+'px';w.style.transform='';void w.offsetWidth}
    if(onto){const t=onto;aim(null);dragging=null;before=null;join(id,t);glide();put2();store();return}
    const o=box(w),[x,y]=clear(spotNow?spotNow[0]:o.l,spotNow?spotNow[1]:o.t,o.w,o.h,others(id));spotNow=null;spots[key(id)]={x,b:innerHeight-y-o.h,w:spot(id)?.w||homeW(id)||undefined};dragging=null;before=null;glide();put2();store()};
  addEventListener('pointerup',end);addEventListener('pointercancel',end);
  w.addEventListener('click',e=>{if(moved){e.preventDefault();e.stopPropagation();moved=false}},true)}
// Tidy up: keeps the side and order you chose, and lines everything up. Pressing it again undoes it.
let before=null;
const crew=window.BroadcastChannel?new BroadcastChannel('crew'):null,said=()=>crew?.postMessage({tidied:!!before});
function tidy(){
  if(before){spots=before;before=null}
  else{before=JSON.parse(JSON.stringify(spots));const side=SIDES.flatMap(c=>HOME[c]).map(id=>{const f=face(id);return{id,o:f&&W(f).offsetHeight?box(W(f)):null}}),cols={a:[],b:[],mid:[...HOME.mid],right:[]};
    const now=flow(),at=id=>SIDES.find(c=>now[c].includes(id))||'a',near=o=>SIDES.map(c=>[Math.abs(column(c).x+column(c).w/2-o.l-o.w/2),c]).sort((p,q)=>p[0]-q[0])[0][1];
    for(const{id,o}of side.sort((p,q)=>(p.o?.t??0)-(q.o?.t??0)))cols[o?near(o):at(id)].push(id);
    for(const id of[...ids(),...groups().map(g=>g.id)])delete spots[id];spots.cols=cols;delete spots.size;delete spots.tall;ids().forEach(i=>dress(i,W(i)));
    const room=c=>floor()-column(c).top-cols[c].reduce((n,i)=>n+(tallAt(i)?tallAt(i)+GAP:0),-GAP);
    for(let n=0;n<12;n++){const from=SIDES.filter(c=>room(c)<0).sort((p,q)=>room(p)-room(q))[0];if(!from)break;const go=cols[from].filter(tallAt).sort((p,q)=>tallAt(q)-tallAt(p)).map(i=>[i,SIDES.filter(c=>c!==from&&room(c)>=tallAt(i)+GAP).sort((p,q)=>room(q)-room(p))[0]]).find(x=>x[1]);if(!go)break;cols[from].splice(cols[from].indexOf(go[0]),1);cols[go[1]].unshift(go[0])}
    // If it still can't all fit, go back to the arrangement that does
    if(SIDES.some(c=>room(c)<0))spots.cols=JSON.parse(JSON.stringify(HOME))}
  glide();put2();store();said()}
const showList=()=>crew?.postMessage({widgets:ids().map(id=>({id,name:NAMES[id],on:!off(id)}))});
if(crew)crew.onmessage=e=>{const d=e.data;if(d==='tidy')tidy();else if(d==='list')showList();else if(d.show&&NAMES[d.show]){if(d.on)reveal(d.show);else{set('off',d.show,1);glide();put2();store()}}};
glass('quote',quote);glass('cal',cal);glass('list',listBox);
const base=layout;layout=function(){base();put2()};addEventListener('resize',put2);
const go='<button aria-label="Search"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 8h11M9 4l4 4-4 4"/></svg></button>';
[['claude','Claude','Ask Claude'],['google','Google Chrome','Search Google']].forEach(([id,app,hint],i)=>{
  const w=el(`<form class="glass ask" data-w="${id}"><img alt=""><input aria-label="${hint}" placeholder="${hint}" autocomplete="off">${go}</form>`),f=w.querySelector('input');w.dataset.app=app;glass(id,w);
  w.onsubmit=async e=>{e.preventDefault();const t=f.value.trim();try{
    if(t)await post('/search',{to:id,text:t});else return;
    f.value=''}catch{f.placeholder="That didn't open"}setTimeout(()=>f.placeholder=hint,6000)}});
let apps=[];fetch('/apps').then(r=>r.ok?r.json():[]).then(a=>{apps=a;document.querySelectorAll('[data-app]').forEach(w=>{const x=a.find(y=>y.name===w.dataset.app);if(x)w.querySelector('img').src='/icon?i='+x.i})}).catch(()=>{});
let track='',wins=[];
const song=el(`<section id="song" class="glass" data-w="song" aria-label="Music"><div class="players" role="radiogroup" aria-label="Music app"></div><div class="now"><div class="cover"><img alt=""></div><div class="what"><strong></strong><span></span></div></div><canvas id="blades" aria-hidden="true"></canvas><div class="keys"></div><div class="mine"></div></section>`);glass('song',song);
const [tune,by]=song.querySelector('.what').children,cover=song.querySelector('.cover'),art=cover.firstChild,keys=song.querySelector('.keys');
const ICON={prev:'M6 5v14M19 5 9 12l10 7z',play:'M8 5l11 7-11 7z',pause:'M8 5v14M16 5v14',next:'M18 5v14M5 5l10 7-10 7z'},icon=k=>`<svg width="24" height="24" viewBox="0 0 24 24" fill="${k==='pause'?'none':'currentColor'}" stroke="currentColor" stroke-width="${k==='pause'?3.4:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
for(const[k,n]of[['prev','Previous song'],['play','Play or pause'],['next','Next song']]){const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',n);b.innerHTML=icon(k);b.onclick=()=>{if(k==='play'&&!canPlay)return openPlayer();shell({do:'music',cmd:k})};keys.append(b)}
// Liner or Spotify. Switching while music plays hands it over: one pauses, the other carries on.
const PLAYERS={liner:'Liner',spotify:'Spotify'};let player='liner',canPlay=false,lists={},loaded={};
const openPlayer=()=>{const a=apps.find(a=>a.name===PLAYERS[player]);if(a)shell({do:'open',i:a.i,name:a.name})};
const tabsP=song.querySelector('.players'),drawPlayers=()=>tabsP.replaceChildren(...Object.entries(PLAYERS).map(([k,n])=>{const b=document.createElement('button');b.type='button';b.textContent=n;b.setAttribute('role','radio');b.setAttribute('aria-checked',k===player);b.onclick=()=>{player=k;drawPlayers();drawMine();shell({do:'music',cmd:'pick '+k})};return b}));
cover.style.cursor='pointer';cover.title='Open the app';cover.onclick=openPlayer;
// Your main playlist in that app, from its link
const mine=song.querySelector('.mine'),HELP={badlink:'That isn\'t a playlist link I can read.',private:"I can't read that playlist. Make it public, then try again."};
const ask2=(why)=>{const p=document.createElement('p'),i=document.createElement('input');p.textContent=why||(player==='spotify'?'Paste your Spotify playlist link to see it here.':'Paste a YouTube or YouTube Music playlist link. Its songs play in Liner.');i.type='text';i.placeholder='Playlist link';i.setAttribute('aria-label','Playlist link');
  i.onkeydown=async e=>{if(e.key==='Escape')return drawMine();if(e.key!=='Enter'||!i.value.trim())return;const link=i.value.trim();p.textContent='Reading your playlist';try{const d=await post('/playlist',{link});lists={...lists,[d.player]:link};keep('lists',lists);loaded[d.player]=d;if(d.player!==player){player=d.player;drawPlayers();shell({do:'music',cmd:'pick '+player})}drawMine()}catch(x){p.textContent=HELP[x.message]||"That didn't load. Check your internet and try again."}};mine.replaceChildren(p,i);return i};
async function drawMine(){const who=player,d=loaded[who];if(!lists[who])return void ask2();
  if(!d){const p=document.createElement('p');p.textContent='Loading your playlist';mine.replaceChildren(p);try{loaded[who]=await post('/playlist',{link:lists[who]})}catch(x){if(who===player)ask2(HELP[x.message]||"Your playlist didn't load. Paste the link again to retry.");return}return who===player&&drawMine()}
  const h=document.createElement('header'),n=document.createElement('strong'),c=document.createElement('button'),l=document.createElement('div');n.textContent=d.name;n.title='Open in '+PLAYERS[who];n.onclick=()=>post('/song',{player:who,id:d.id}).catch(()=>{});c.type='button';c.textContent='Change';c.onclick=()=>ask2('Paste another playlist link, or press Esc to go back.').focus();h.append(n,c);l.className='scroll';
  l.append(...d.tracks.map(t=>{const b=document.createElement('button'),a=document.createElement('span'),y=document.createElement('small');b.type='button';b.title=t.title;a.textContent=t.title;y.textContent=t.by;b.append(a,y);b.onclick=()=>post('/song',{player:who,id:d.id,track:t.id}).catch(()=>{});return b}));mine.replaceChildren(h,l);mark()}
const mark=()=>{const t=(track||'').toLowerCase();mine.querySelectorAll('.scroll button').forEach(b=>b.classList.toggle('on',!!t&&b.title.toLowerCase()===t))};
function showSong(m){track=m&&m.title&&m.playing?m.title:'';canPlay=!!(m&&m.ready);if(m&&PLAYERS[m.player]&&m.player!==player){player=m.player;drawPlayers();drawMine()}mark();tune.textContent=m&&m.title||'Nothing playing';by.textContent=m&&m.title?m.artist:(canPlay?'Pick a song to start':'Press play to open '+PLAYERS[player]);keys.children[1].innerHTML=icon(m&&m.playing?'pause':'play');cover.classList.toggle('has',!!(m&&m.art));if(m&&m.art)art.src='/art?'+m.art;put2()}
// Every bar is a blade, scored into segments. Loud notes heat it from steel to brass to ember, and a chip of steel hangs at the peak.
const bc=song.querySelector('#blades'),bx=bc.getContext('2d'),N=32,now=Array(N).fill(0),peak=Array(N).fill(0);let bands=[],resting=false;
function blades(){const k=devicePixelRatio,w=bc.clientWidth,h=bc.clientHeight;if(!w||!h)return 300;const live=performance.now()-playing<500;if(!live&&resting&&bc.width===Math.round(w*k))return 200;
  if(bc.width!==Math.round(w*k)||bc.height!==Math.round(h*k)){bc.width=Math.round(w*k);bc.height=Math.round(h*k)}bx.setTransform(k,0,0,k,0,0);bx.clearRect(0,0,w,h);let sum=0;
  const step=w/N,bw=step-2.5,lean=3,rows=Math.max(4,Math.floor(h/5)),rh=h/rows,slab=(x,y,hh,c)=>{bx.fillStyle=c;bx.beginPath();bx.moveTo(x,y+lean);bx.lineTo(x+bw,y);bx.lineTo(x+bw,y+hh-lean+1);bx.lineTo(x,y+hh+1);bx.fill()};
  for(let i=0;i<N;i++){const v=live?Math.min(1,(bands[i]||0)/99):0;now[i]+=(v-now[i])*(v>now[i]?.6:.2);peak[i]=Math.max(now[i],peak[i]-.018);sum+=now[i]+peak[i];const x=i*step+1,lit=Math.round(now[i]*(rows-1))+1;
    for(let j=0;j<lit;j++){const r=j/(rows-1);slab(x,h-(j+1)*rh,rh-2,r>.74?'#e0743a':r>.42?'#d3ab5e':j?'#cfd6d2':'#7f8d85')}
    const p=Math.round(peak[i]*(rows-1));if(p>=lit)slab(x,h-(p+1)*rh,rh-2,'rgba(240,236,220,.8)')}
  resting=!live&&sum<.05;return 33}
(function spin(){let t=250;if(!hiddenBy&&!document.hidden)t=blades();setTimeout(spin,t)})();
wins=[];
on('windows',m=>{wins=m.list;hiddenBy=wins.some(w=>w.big&&!w.min&&(w.active||w.h===window.topBig));const a=wins.find(w=>w.active);if(a)window.topBig=a.big?a.h:0;
});
on('job',j=>window.crewJob?.(j));on('sales',s=>window.salesNews?.(s));{const s=document.createElement('script');s.src='sales.js';document.body.append(s)}
// Jobs that were running or finished before the page reloaded get their cards back
setTimeout(()=>fetch('/jobs').then(r=>r.json()).then(l=>l.slice(-2).forEach(j=>{const m=mates.find(m=>m.name===j.name);if(m)sit(m,j)})).catch(()=>{}),2500);
on('media',showSong);showSong(null);drawPlayers();fetch('/state').then(r=>r.json()).then(j=>{lists=j.lists||{};drawMine()}).catch(()=>drawMine());
on('music',window.deskMusic=m=>{bands=m.v;const low=m.v.slice(0,6).reduce((a,b)=>a+b,0)/594,all=m.v.reduce((a,b)=>a+b,0)/3168;if(all>.01)playing=performance.now();const hit=low-bass;goal=Math.max(goal,low*.75+all*.25);if(hit>.28)petal(true);});
const meter=(id,n)=>`<div class="meter" id="${id}"><span>${n}</span><strong>...</strong><i><b></b></i></div>`;
const pc=el(`<section class="glass" id="pc" data-w="pc" aria-label="This PC">${meter('ram','Memory')}${meter('cpu','Processor')}<p></p></section>`);glass('pc',pc);
const gauge=(id,used,words)=>{const t=document.getElementById(id);t.querySelector('b').style.transform=`scaleX(${used})`;t.classList.toggle('full',used>.88);t.querySelector('strong').textContent=words};
on('status',s=>{gauge('ram',s.ram/100,s.ramFree+' GB free');gauge('cpu',s.cpu/100,s.cpu+'% busy')});
const mail=el('<button class="glass" id="mail" data-w="mail"><img alt=""><span><strong>Gmail</strong>Open your inbox</span></button>');glass('mail',mail);mail.dataset.app='Gmail';
mail.onclick=()=>{const a=apps.find(a=>a.name==='Gmail');if(a)shell({do:'open',i:a.i,name:a.name})};

// ---- projects, ideas and focus
const work=el('<section id="work" class="glass" data-w="work"><div id="pane"></div><nav role="tablist"></nav></section>');work.prepend($('cc'));glass('work',work);
$('task').placeholder='What are we building?';
// Which coding tool the box and your projects open in
const AGENTS={claude:'Claude Code',freebuff:'Freebuff',opencode:'OpenCode'};let agent='claude';
const pickBar=document.createElement('div');pickBar.className='agents';pickBar.setAttribute('role','radiogroup');pickBar.setAttribute('aria-label','Open with');$('cchint').after(pickBar);$('folder').onclick=()=>{adding=false;pickFolder()};
const drawAgents=()=>pickBar.replaceChildren(...Object.entries(AGENTS).map(([k,n])=>{const b=document.createElement('button');b.type='button';b.textContent=n;b.setAttribute('role','radio');b.setAttribute('aria-checked',k===agent);b.onclick=()=>{agent=k;keep('agent',k);drawAgents();show();tell(k==='freebuff'?'Enter opens Freebuff and copies your task':`Enter opens ${n} with your task`)};return b}));
// ---- dropping files and folders on the Code box
// A folder becomes where the tools work. Files are added to your next task.
let files=[],adding=false;const chips=document.createElement('div');chips.className='chips';$('cc').append(chips);
const drawFiles=()=>chips.replaceChildren(...files.map(f=>{const b=document.createElement('button');b.type='button';b.title=f;b.textContent=f.split('\\').pop()+'  \u00d7';b.setAttribute('aria-label','Remove '+f);b.onclick=()=>{files=files.filter(x=>x!==f);drawFiles()};return b}));
const withFiles=t=>files.length?t+'\n\nUse these files:\n'+files.map(f=>'- '+f).join('\n'):t,hasFiles=e=>e.dataTransfer?.types.includes('Files');
// Anywhere else on the desktop a dropped file does nothing, instead of replacing the page
addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();const on=!!e.target.closest?.('#work');e.dataTransfer.dropEffect=on?'link':'none';work.classList.toggle('drop',on)});
addEventListener('dragleave',e=>{if(!e.relatedTarget)work.classList.remove('drop')});
addEventListener('drop',async e=>{if(!hasFiles(e))return;e.preventDefault();work.classList.remove('drop');if(!e.target.closest?.('#work'))return;
  const items=[...e.dataTransfer.items].filter(i=>i.kind==='file').map(i=>{const f=i.getAsFile(),d=i.webkitGetAsEntry?.();return{name:d?.name||f?.name||'',size:f?.size||0,dir:!!d?.isDirectory}});
  tell('Looking it up');
  try{const got=(await post('/dropped',{items})).items,dir=got.find(g=>g.dir),add=got.filter(g=>!g.dir).map(g=>g.path),name=p=>p.split('\\').pop()||p;
    if(!got.length)return tell("I couldn't find that one. Drag it from a File Explorer window");
    if(dir&&adding){adding=false;if(!projects.includes(dir.path)){projects=[dir.path,...projects].slice(0,12);keep('projects',projects)}tab='Projects';show();tell(name(dir.path)+' is in your projects')}
    else if(dir){setFolder(dir.path);tell('Working in '+name(dir.path))}
    if(add.length){files=[...new Set([...files,...add])].slice(0,10);drawFiles();tell(add.length>1?add.length+' files added to your task':name(add[0])+' is added to your task');$('task').focus()}
  }catch{tell("That didn't work. Try dropping it again")}});
let sending=false;$('cc').onsubmit=async e=>{e.preventDefault();const t=$('task').value.trim();if(!t||sending)return;sending=true;try{if(folder||await pickFolder()){const copied=agent==='freebuff';
    tell('Opening '+AGENTS[agent]);await post('/open',{folder,text:withFiles(t),with:agent});note(AGENTS[agent],'opened in '+folder+' to: '+t);if(agent!=='freebuff'||copied){$('task').value='';fit();files=[];drawFiles()}
    tell(agent!=='freebuff'?AGENTS[agent]+' opened in a new terminal':copied?'Freebuff opened. Your task is copied: press Ctrl+V there':"Freebuff opened. Copy your task over, I couldn't copy it")}}
  catch(x){tell(x.message==='nofolder'?"That folder isn't there anymore. Choose another one.":AGENTS[agent]+" didn't open")}sending=false};
let repos={},commands=['npm run dev','git status','git pull'],projects=[],ideas=[],focus={hide:true,dim:true,music:false,mins:25},tab='Projects',picks=null;
const row=(t,bs)=>{const d=document.createElement('div');d.className='line';const s=document.createElement('span');s.textContent=t;s.title=t;d.append(s);for(const[n,f]of bs){const b=document.createElement('button');b.textContent=n;b.onclick=f;d.append(b)}return d};
const button=(n,f)=>{const b=document.createElement('button');b.className='add';b.textContent=n;b.onclick=f;return b},words=t=>{const p=document.createElement('p');p.textContent=t;return p};
const views={
  Projects(p){projects.forEach(f=>{const g=repos[f],name=(f.split(/[\\/]/).pop()||f)+(g?`  ${g.branch}, ${g.changed?g.changed+' changed':'no changes'}${g.ahead?', '+g.ahead+' to push':''}${g.behind?', '+g.behind+' to pull':''}`:''),run=w=>async()=>{try{await post('/project',{folder:f,with:w})}catch(e){p.prepend(words(e.message==='nofolder'?"That folder isn't there anymore.":"That didn't open."))}};
      p.append(row(name,[[AGENTS[agent],run([agent])],['Cursor',run(['cursor'])],['Desktop',run(['desktop'])],['Remove',()=>{projects=projects.filter(x=>x!==f);keep('projects',projects);show()}]]))});
    if(!projects.length)p.append(words('Add a folder to open it in any of these tools.'));
    p.append(button('Add a project',()=>{adding=true;pickFolder()}))},
  Run(p){const i=document.createElement('input');i.type='text';i.placeholder='Type a command and press Enter';i.setAttribute('aria-label','Command to run');const go=async t=>{try{if(folder||await pickFolder()){await post('/run',{folder,text:t});tell('Running in a new terminal: '+t)}}catch(e){tell(e.message==='nofolder'?"That folder isn't there anymore. Choose another one.":"That didn't run")}};
    i.onkeydown=e=>{const t=i.value.trim();if(e.key!=='Enter'||!t)return;i.value='';commands=[t,...commands.filter(x=>x!==t)].slice(0,12);keep('commands',commands);go(t);show()};p.append(i);
    commands.forEach((t,n)=>p.append(row(t,[['Run',()=>go(t)],['Remove',()=>{commands.splice(n,1);keep('commands',commands);show()}]])))},
  Ideas(p){const i=document.createElement('input');i.type='text';i.placeholder='Write an idea and press Enter';i.setAttribute('aria-label','New idea');i.onkeydown=e=>{if(e.key==='Enter'&&i.value.trim()){ideas=[i.value.trim().slice(0,500),...ideas].slice(0,50);keep('ideas',ideas);show();$('pane').querySelector('input').focus()}};p.append(i);
    ideas.forEach((t,n)=>p.append(row(t,[['Build it',()=>{$('task').value=t;fit();$('task').focus()}],['Remove',()=>{ideas.splice(n,1);keep('ideas',ideas);show()}]])))},
  Focus(p){if(window.focusing){const c=document.createElement('strong');c.id='count';const t=words('Stay with it'),b=document.createElement('div');b.className='timer';b.append(c,t,button('End focus',stopFocus));p.append(b);return}
    for(const[k,n]of[['hide','Hide Discord, Gmail and widgets'],['dim','Dim the picture'],['music','Play my music']]){const l=document.createElement('label');l.innerHTML='<input type="checkbox">';l.append(n);l.firstChild.checked=focus[k];l.firstChild.onchange=e=>{focus[k]=e.target.checked;keep('focus',focus)};p.append(l)}
    p.append(button('25 minutes beyond the Wall',()=>startFocus(25)),' ',button('50 minutes beyond the Wall',()=>startFocus(50)))}};
function show(){const n=work.querySelector('nav'),p=$('pane');n.replaceChildren(...Object.keys(views).map(k=>{const b=document.createElement('button');b.textContent=k;b.setAttribute('role','tab');b.setAttribute('aria-selected',k===tab);b.onclick=()=>{tab=k;show()};return b}));p.replaceChildren();views[tab](p);put2()}
function startFocus(m){window.focusing=true;timer={mins:m,end:Date.now()+m*6e4};tab='Focus';dim=focus.dim?1:0;openTab('work');
  if(focus.hide)for(const e of[...document.querySelectorAll('.ask,#list,#cal,#quote,#mail,#pc,#chats,#ports')])e.classList.add('away');put2();
  if(focus.music&&!track)shell({do:'key',key:'play'});shell({do:'quiet',on:true,hide:focus.hide});show();tick()}
function stopFocus(){window.focusing=false;timer=null;dim=0;document.querySelectorAll('.away').forEach(e=>e.classList.remove('away'));put2();shell({do:'quiet',on:false});tick();show()}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
window.deskState=j=>{let c=false;if(j.projects&&!same(projects,j.projects)){projects=j.projects;c=true}if(j.ideas&&!same(ideas,j.ideas)){ideas=j.ideas;c=true}if(AGENTS[j.agent]&&j.agent!==agent){agent=j.agent;drawAgents();c=true}if(j.focus)focus={...focus,...j.focus};if(j.commands&&!same(commands,j.commands)){commands=j.commands;c=true}window.moreState(j);if(c&&!work.contains(document.activeElement))show()};
on('week',()=>$('week').hidden=!$('week').hidden);on('changed',sync);
// ---- everything else you reach for while building
const get=u=>fetch(u).then(r=>{if(!r.ok)throw 0;return r.json()}),panel=(id,title,extra='')=>{const w=el(`<section id="${id}" class="glass" data-w="${id}" aria-label="${NAMES[id]}">${title?`<h2>${title}</h2>`:''}${extra}</section>`);glass(id,w);return w};
const openApp=n=>{const a=apps.find(a=>a.name===n);if(a)shell({do:'open',i:a.i,name:a.name})};
const tools=panel('tools','');const grid=document.createElement('div');grid.className='tiles';tools.prepend(grid);
const TOOLS=['Cursor','Visual Studio Code','Freebuff','OpenCode','Terminal','Git Bash','Ollama','Blender 5.3','Roblox Studio','Notion','Obsidian','ChatGPT'];
for(const n of TOOLS){const b=document.createElement('button');b.title=n;b.setAttribute('aria-label','Open '+n);b.dataset.app=n;b.innerHTML='<img alt="">';b.onclick=()=>openApp(n);if(n==='OpenCode'){b.innerHTML='<svg width="27" height="27" viewBox="0 0 27 27" aria-hidden="true"><rect width="27" height="27" rx="5" fill="#15130f"/><path d="M8 6h11v15H8zM11.500 10v7.500h4V10z" fill="#f0ecdc" fill-rule="evenodd"/></svg>';delete b.dataset.app;b.onclick=async()=>{try{if(folder||await pickFolder())await post('/project',{folder,with:['opencode']})}catch{}}}grid.append(b)}
const dress2=()=>{if(!apps.length)return setTimeout(dress2,500);grid.querySelectorAll('[data-app]').forEach(b=>{const a=apps.find(a=>a.name===b.dataset.app);if(a)b.firstChild.src='/icon?i='+a.i;else b.remove()});put2()};dress2();
// Shortcuts
const acts=panel('actions','','<div class="acts"></div>').querySelector('.acts'),I={shot:'M3 6V3h3M14 3h3v3M17 14v3h-3M6 17H3v-3M7 7h6v6H7z',clips:'M7 4H5v13h10V4h-2M7 2h6v4H7zM8 10h4M8 13h4',voice:'M10 2.5a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0V5A2.5 2.5 0 0 1 10 2.5zM5 9a5 5 0 0 0 10 0M10 14v3.5',color:'M12 4l4 4M13.5 2.5a2.1 2.1 0 0 1 4 4L15 9l-4-4zM11.500 5.500 4 13v3h3l7.500-7.500',quieter:'M3 8v4h3l4 3V5L6 8zM13 10h4',louder:'M3 8v4h3l4 3V5L6 8zM13 10h4M15 8v4'};
let colors=[];const sw=document.createElement('div');sw.className='swatches';
const said2=t=>{sw.dataset.note=t;clearTimeout(said2.t);said2.t=setTimeout(()=>delete sw.dataset.note,1800)},copy=async t=>{try{await navigator.clipboard.writeText(t);return true}catch{return false}};
const drawColors=()=>{sw.replaceChildren(...colors.slice(0,6).map(c=>{const b=document.createElement('button');b.style.background=c;b.title='Copy '+c;b.setAttribute('aria-label','Copy '+c);b.onclick=async()=>said2(await copy(c)?'Copied '+c:"Couldn't copy");return b}));put2()};
for(const[k,n]of[['shot','Screenshot'],['clips','Clipboard'],['voice','Dictate'],['color','Pick a color'],['quieter','Quieter'],['louder','Louder']]){if(k==='color'&&!window.EyeDropper)continue;const b=document.createElement('button');b.title=n;b.setAttribute('aria-label',n);b.innerHTML=`<svg width="20" height="20" viewBox="0 0 20 20"><path d="${I[k]}"/></svg>`;
  b.onclick=k!=='color'?()=>shell({do:'key',key:k}):async()=>{try{const c=(await new EyeDropper().open()).sRGBHex;colors=[c,...colors.filter(x=>x!==c)].slice(0,6);keep('colors',colors);drawColors();said2(await copy(c)?'Copied '+c:c)}catch{}};acts.append(b)}
acts.after(sw);
// Notes
const pad=panel('pad','Notes','<textarea aria-label="Notes" placeholder="Anything you want to keep in sight"></textarea>').querySelector('textarea');let padWait;pad.oninput=()=>{clearTimeout(padWait);padWait=setTimeout(()=>keep('pad',pad.value.slice(0,20000)),600)};
// Saved prompts go straight into the Claude Code box
let prompts=['Find the bug, explain it simply, then fix it.','Make this look better and show me before you finish.','Review my changes before I commit.','Write tests for this and run them.'];
const pr=panel('prompts','Saved prompts','<div class="scroll"></div><input type="text" aria-label="New prompt" placeholder="Save a prompt" autocomplete="off">'),line=(text,more,f,x)=>{const d=document.createElement('div');d.className='entry';const b=document.createElement('button');b.className='main';b.title=text;b.textContent=text;b.onclick=f;d.append(b);if(more){const s=document.createElement('small');s.textContent=more;b.append(s)}if(x){const c=document.createElement('button');c.className='x';c.textContent=x[0];c.setAttribute('aria-label',x[0]+' '+text);c.onclick=()=>x[1](c);d.append(c)}return d};
const drawPrompts=()=>pr.querySelector('.scroll').replaceChildren(...prompts.map((t,i)=>line(t,'',()=>{reveal('work');$('task').value=t;fit();$('task').focus()},['Remove',()=>{prompts.splice(i,1);keep('prompts',prompts);drawPrompts()}])));drawPrompts();
pr.querySelector('input').onkeydown=e=>{const t=e.target.value.trim();if(e.key!=='Enter'||!t)return;prompts=[t.slice(0,1500),...prompts].slice(0,40);e.target.value='';keep('prompts',prompts);drawPrompts()};
// Recent Claude Code chats
const ago=t=>{const m=(Date.now()-t)/6e4;return m<60?Math.max(1,m|0)+' min ago':m<1440?(m/60|0)+' h ago':(m/1440|0)+' d ago'},ch=panel('chats','Recent chats','<div class="scroll"></div>').querySelector('.scroll');
const drawChats=async()=>{try{const l=await get('/chats');ch.replaceChildren(...l.map(c=>line(c.title,ago(c.at),async e=>{const b=e.currentTarget;try{await post('/resume',{id:c.id});b.lastChild.textContent='Opened'}catch{b.lastChild.textContent="Didn't open"}})));if(!l.length)ch.append(words('Your Claude Code chats show up here. Click one to carry on.'))}catch{ch.replaceChildren(words("Couldn't read your chats."))}};
// Servers running on this PC
const po=panel('ports','Running servers','<div class="scroll"></div>').querySelector('.scroll');
const drawPorts=async()=>{if(po.querySelector('.sure'))return;try{const l=await get('/servers');po.replaceChildren(...l.map(s=>line(String(s.port),s.name,()=>post('/server',{port:s.port,do:'open'}).catch(()=>{}),['Stop',async b=>{if(!b.classList.contains('sure')){b.classList.add('sure');b.textContent='Really stop?';setTimeout(()=>{b.classList.remove('sure');b.textContent='Stop'},4000);return}b.classList.remove('sure');try{await post('/server',{port:s.port,do:'stop'});b.textContent='Stopped'}catch{b.textContent="Didn't stop"}setTimeout(drawPorts,1500)}])));if(!l.length)po.append(words('Nothing is running. Start one from the Run tab.'))}catch{po.replaceChildren(words("Couldn't check."))}};
const look1=i=>{if(i==='chats')drawChats();if(i==='ports')drawPorts()};
const look=async()=>{if(hiddenBy)return;if(shown('chats')&&!tiny('chats'))await drawChats();if(shown('ports')&&!tiny('ports'))await drawPorts();
  if(shown('pc')&&!tiny('pc'))try{pc.querySelector('p').textContent='Most memory: '+(await get('/hogs')).slice(0,2).map(h=>`${h.name} ${h.gb} GB`).join(', ')}catch{}
  if(projects.length&&tab==='Projects')try{const g=await get('/git');if(!same(g,repos)){repos=g;if(!work.contains(document.activeElement))show()}}catch{}put2()};
setTimeout(look,300);setInterval(look,30000);
window.moreState=j=>{if(j.pad!==undefined&&document.activeElement!==pad)pad.value=j.pad;if(j.prompts&&!same(j.prompts,prompts)){prompts=j.prompts;drawPrompts()}if(j.colors&&!same(j.colors,colors)){colors=j.colors;drawColors()}};

// Tells the window helper when the title bar is really gone
const frame=()=>shell({do:'frame',page:'desk',side:(outerWidth-innerWidth)/2,top:outerHeight-innerHeight-(outerWidth-innerWidth)/2});frame();setInterval(frame,1500);addEventListener('resize',frame);
tick();drawAgents();show();layout();sync();
})();
// ---- the sun: click it to fly down into the task world, Esc to come back
(()=>{if(!document.documentElement.classList.contains('shell'))return;
const sun=document.createElement('button');sun.id='sun';sun.type='button';sun.title='Your tasks from the last 2 days';sun.setAttribute('aria-label','Open the task world');sun.innerHTML='<i></i>';document.body.append(sun);
let frame=null;const done=()=>{if(!frame)return;frame.classList.add('out');const f=frame;frame=null;setTimeout(()=>f.remove(),700);sun.focus({preventScroll:true})};
sun.onclick=()=>{if(frame)return;fetch('/shell',{method:'POST',headers:{'content-type':'application/json'},body:'{"do":"desktop"}'}).catch(()=>{});
  frame=document.createElement('iframe');frame.id='world';frame.src='/world.html';frame.setAttribute('aria-label','Task world');frame.allow='autoplay';document.body.append(frame);frame.onload=()=>frame?.focus()};
addEventListener('message',e=>{if(e.origin===location.origin&&e.data==='world-close')done()});
addEventListener('keydown',e=>{if(e.key==='Escape'&&frame)frame.contentWindow.postMessage('world-leave',location.origin)})})();
