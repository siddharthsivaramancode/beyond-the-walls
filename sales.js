// The sales board: leads, calls and pitches. Opened from Sasha, Jean or Erwin.
(()=>{
const CREW={Sasha:'Leads',Jean:'Calls',Erwin:'Pitches'},h=(tag,cls,...kids)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.append(...kids.filter(k=>k!==null&&k!==''));return e};
const box=h('section');box.id='sales';box.hidden=true;box.setAttribute('role','dialog');box.setAttribute('aria-label','Sales board');document.body.append(box);
let current=0,tab='Leads',trade='salons',data=null,said='',waiting=false;
const btn=(t,f,cls)=>{const b=h('button',cls,t);b.type='button';b.onclick=f;return b};
const ask=async b=>{waiting=true;said='';draw();let j;try{j=await post('/sales',b)}catch{j={ok:false,why:"That didn't work. Try again"}}waiting=false;if(!j.ok)said=j.why;await load();return j};
const load=async()=>{try{data=await(await fetch('/board')).json();draw()}catch{}};
const field=(label,key,hint,type='input')=>{const i=document.createElement(type);i.value=data.settings[key];i.placeholder=hint;i.onchange=()=>ask({do:'change',settings:{[key]:i.value}});return h('label','',h('span','',label),i)};
const head=l=>h('div','who',h('strong','',l.name),h('small','',[l.kind,l.street||l.town].filter(Boolean).join(', ')));
const contact=l=>h('p','reach',[l.phone,l.email,l.instagram&&'Instagram: '+l.instagram].filter(Boolean).join('   ')||'No contact details found yet');
const live=l=>{const i=document.createElement('input');i.type='url';i.value=l.live;i.placeholder='Link to the site you made, if it is online';i.setAttribute('aria-label','Live link for '+l.name);i.onchange=()=>ask({do:'change',id:l.id,live:i.value});return i};
const day=d=>d===data.today?'today':new Date(d+'T12:00').toLocaleDateString('en',{weekday:'long',month:'short',day:'numeric'}),hour=t=>t?' at '+new Date('2000-01-01T'+t).toLocaleTimeString('en',{hour:'numeric',minute:'2-digit'}):'';
const typed=(l,key,hint,type='text')=>{const i=document.createElement('input');i.type=type;i.value=l[key];i.placeholder=hint;i.setAttribute('aria-label',hint+' for '+l.name);i.onchange=()=>ask({do:'change',id:l.id,[key]:i.value});return i};
// One business to call. Only the one you are on is opened up, so the words are easy to read while you talk
function card(l){
  const when=[l.due&&(l.called?'Call back ':'Call ')+day(l.due)+hour(l.duetime),l.called&&`Called ${l.called} ${l.called===1?'time':'times'}`].filter(Boolean).join('. ');
  if(l.id!==current)return h('article','small',head(l),h('div','row',h('span','reach',l.phone),when?h('small','',when):'',btn('Open',()=>{current=l.id;said='';draw()})));
  const log=async(how,more,done)=>{const id=l.id,j=await ask({do:'call',id,how,...more});if(!j.ok)return draw();current=how==='yes'?id:0;if(how==='back'){addItem({text:j.text,day:j.due,time:j.time})}said=done(j);draw()};
  const d=document.createElement('input'),t=document.createElement('input');d.type='date';d.min=data.today;t.type='time';d.setAttribute('aria-label','Day to call back');t.setAttribute('aria-label','Time to call back');
  const back=h('div','row',d,t,btn('Save callback',()=>log('back',{day:d.value,time:t.value},j=>`On your calendar for ${day(j.due)}${hour(j.time)}.`),'main'));back.hidden=true;
  const s=l.script,say=h('div','say',h('p','',s.open),h('p','',s.then)),ans=h('dl','');s.answers.forEach(([q,a])=>ans.append(h('dt','',q),h('dd','',a)));
  return h('article','open',head(l),h('div','row',h('strong','phone',l.phone),btn('Copy number',async()=>{try{await navigator.clipboard.writeText(l.phone);said='Number copied.'}catch{said="I couldn't copy it."}draw()}),l.live?btn('Open the site you made',()=>window.open(l.live,'_blank','noopener')):'',when?h('small','',when):''),
    l.show?h('p','',h('strong','','Show them: '),l.show):'',l.tip?h('p','tip',l.tip):'',h('p','',l.why),h('h4','','Say this'),say,l.live?h('div','row',btn('Copy the text to send',async()=>{try{await navigator.clipboard.writeText(s.text);said='Copied. Paste it in a text to them.'}catch{said="I couldn't copy it."}draw()})):'',h('h4','','If they say'),ans,h('h4','','How did it go?'),
    h('div','row',btn('Interested',()=>log('yes',{},()=>'Nice. Get their email below, then write the pitch.'),'main'),btn('Call back',()=>{back.hidden=!back.hidden;if(!back.hidden)d.focus()}),btn('No answer',()=>log('none',{},j=>`Moved to ${day(j.due)}.`)),btn('Not interested',()=>log('no',{},()=>`${l.name} is off the list.`))),back,
    h('div','more',typed(l,'email','Their email','email'),typed(l,'note','Notes'),live(l)),
    l.keen?h('div','row',btn('Write pitch',async()=>{if((await ask({do:'pitch',id:l.id})).ok){tab='Pitches';draw()}}),btn('They became a client',()=>ask({do:'change',id:l.id,state:'won'}))):'');
}
const STATE={opened:'Opened in Gmail. Did you send it?',sent:'Sent',won:'Client'};
const views={
  Leads(p){
    const town=document.createElement('input');town.value=data.settings.town||'Collierville, TN';town.setAttribute('aria-label','Town');town.placeholder='Town, state';
    const daily=document.createElement('input');daily.type='checkbox';daily.checked=data.settings.daily==='on';daily.onchange=()=>ask({do:'change',settings:{daily:daily.checked?'on':''}});
    p.append(h('div','row',town,btn('Find businesses',async()=>{const t=town.value;const j=await ask({do:'find',town:t});if(j.ok){said=j.added?`${j.added} new to look up.`:'Nothing new there.';draw()}}),btn(`Look up 5 of ${data.unchecked}`,async()=>{const j=await ask({do:'check',n:5});if(j.ok){said=`Looked up ${j.checked}. ${j.leads} need a website.`;draw()}},'main'),h('label','tick',daily,'Do this daily')));
    const kind=h('select','',...Object.entries({salons:'Salons and barbers',contractors:'Contractors',outdoors:'Lawn, trees and pools',fitness:'Gyms and studios',cars:'Car shops',homes:'Cleaning, pets and food'}).map(([v,t])=>{const o=h('option','',t);o.value=v;return o}));kind.value=trade;kind.setAttribute('aria-label','Kind of business');kind.onchange=()=>{trade=kind.value};
    p.append(h('div','row',kind,btn('Search the web',async()=>{const j=await ask({do:'hunt',trade,town:town.value});if(j.ok){said=j.added?`${j.added} new to look up.`:'Nothing new there. Try another kind.';draw()}})));
    const l=data.leads.filter(l=>l.state!=='won').sort((a,b)=>(a.spot||999)-(b.spot||999));
    if(data.fromStudio)p.append(h('p','credit',`${data.fromStudio} already have a site from your studio, so they are first. New studio sites show up here by themselves.`));
    if(!l.length)p.append(h('p','empty',data.unchecked?`${data.unchecked} businesses are waiting. Look up a few to see who really needs a website.`:'Type a town and press Find businesses.'));
    l.forEach(l=>p.append(h('article','',head(l),h('p','',l.why),contact(l),h('div','row',l.phone?btn('Call',()=>{current=l.id;tab='Calls';said='';draw()},'main'):'',btn('Write pitch',async()=>{if((await ask({do:'pitch',id:l.id})).ok){tab='Pitches';draw()}}),l.live?btn('Open the site you made',()=>window.open(l.live,'_blank','noopener')):'',l.website?btn('See their site',()=>window.open(l.website,'_blank','noopener')):'',btn('Not a fit',()=>ask({do:'change',id:l.id,state:'stop'}))))));
    p.append(h('p','credit',`${data.skipped} skipped because they have a site, closed, or said no. Map data © OpenStreetMap contributors.${data.own.length?' Your own projects are not listed: '+data.own.join(', ')+'.':''}`));
  },
  Calls(p){
    const now=data.today,l=data.leads.filter(l=>l.phone&&l.state!=='won'),due=l.filter(l=>l.due&&l.due<=now).sort((a,b)=>(a.due+a.duetime).localeCompare(b.due+b.duetime)),fresh=l.filter(l=>!l.due&&!l.keen),later=l.filter(l=>l.due>now).sort((a,b)=>(a.due+a.duetime).localeCompare(b.due+b.duetime)),keen=l.filter(l=>l.keen&&!l.due);
    if(!l.length)return p.append(h('p','empty','Nobody to call yet. Find some businesses under Leads.'));
    const todo=[...due,...fresh.sort((a,b)=>(a.spot||999)-(b.spot||999))];if(!l.some(x=>x.id===current))current=(todo[0]||keen[0]||later[0]).id;
    const group=(name,list,hint)=>{if(list.length)p.append(h('h3','',`${name} (${list.length})`),hint?h('p','credit',hint):'',...list.map(card))};
    p.append(h('p','credit',`${fresh.length} not called yet, ${due.length+later.length} to call back, ${keen.length} interested, ${data.leads.filter(l=>l.state==='won').length} clients.`));
    group('Call back now',due);const area=l=>l.area||l.town.split(',')[0]||'Other',places=[...new Set(fresh.sort((a,b)=>(a.spot||999)-(b.spot||999)).map(area))];
    places.forEach(a=>{const g=fresh.filter(l=>area(l)===a),best=g.find(l=>l.best)?.best;group(a,g,best?'Best time to call: '+best:'')});group('Interested',keen);group('Call later',later);
    if(data.undo)p.append(h('p','credit',`Last one logged: ${data.undo}. `,btn('Undo',async()=>{await ask({do:'call',how:'undo'})})));
  },
  Pitches(p){
    const l=data.leads.filter(l=>l.body);if(!l.length)p.append(h('p','empty','No pitches yet. Pick a lead and press Write pitch.'));
    l.forEach(l=>{const a=h('article','',head(l),contact(l));
      if(['ready','opened'].includes(l.state)){const s=document.createElement('input'),t=document.createElement('textarea');s.value=l.subject;t.value=l.body;t.rows=7;s.setAttribute('aria-label','Subject');t.setAttribute('aria-label','Message');const save=()=>post('/sales',{do:'change',id:l.id,subject:s.value,body:t.value});s.onchange=t.onchange=save;a.append(s,t);
        const go=how=>async()=>{await save();const j=await ask({do:'approve',id:l.id,how});if(j.ok){said=how==='copy'?'Copied. Paste it where you want to send it.':'It is open in Gmail. Read it, then press Send there.';draw()}};
        a.append(h('div','row',l.email?btn('Approve and open in Gmail',go('mail'),'main'):'',btn('Copy message',go('copy')),btn('I sent it',()=>ask({do:'change',id:l.id,state:'sent'})),btn('They said no',()=>ask({do:'change',id:l.id,state:'stop'}))))}
      else a.append(h('p','',STATE[l.state]+(l.sent?' on '+l.sent:'')),h('div','row',l.state==='sent'?btn('They said yes',()=>ask({do:'change',id:l.id,state:'won'}),'main'):'',btn('They said no',()=>ask({do:'change',id:l.id,state:'stop'}))));
      p.append(a)});
    if(l.length)p.append(h('p','credit',`${data.sentToday} of ${data.cap} sent today. Your mailing address and a way to say no are added to every email.`));
  },
  Settings(p){p.append(field('Your name','me','Used in calls and pitches'),field('Business name','business','Leave empty if you use your own name'),field('Your price, for calls','price','Like: Websites start at $300'),field('Mailing address','address','Required on sales emails. A PO box works'),field('Send from this Gmail','gmail','Your studio Gmail. Sign in to it in Chrome first'))}
};
function draw(){
  if(box.hidden||!data)return;const a=document.activeElement;if(box.contains(a)&&/TEXTAREA|INPUT|SELECT/.test(a.tagName)&&a.type!=='checkbox'&&!waiting&&!said)return news();
  const p=h('div','list'),old=box.querySelector('.list')?.scrollTop||0,bar=h('nav');Object.keys(views).forEach(t=>{const b=btn(t,()=>{tab=t;said='';document.activeElement?.blur();draw()});b.setAttribute('aria-pressed',t===tab);bar.append(b)});
  views[tab](p);box.replaceChildren(h('header','',h('h2','','Sales board'),bar,btn('Close',shut)),h('p','news'),p);p.scrollTop=old;news();
  if(waiting||data.busy)box.querySelectorAll('.list .row button').forEach(b=>b.disabled=true);
}
function news(){const n=box.querySelector('.news');if(n)n.textContent=data.busy?data.busy+'...':waiting?'Working...':said}
function open(t){tab=t||tab;hush();box.hidden=false;if(data)draw();load()}
function shut(){box.hidden=true;said=''}
window.salesNews=s=>{if(!data||box.hidden)return;data.busy=s.busy;load()};
addEventListener('keydown',e=>{if(e.key==='Escape'&&!box.hidden)shut()});
// A button under Sasha's, Jean's and Erwin's chat
const way=btn('Open sales board',()=>open(CREW[way.dataset.who]));way.id='tosales';way.hidden=true;$('hint').after(way);
const look=()=>{const n=who?.name;way.hidden=!CREW[n];way.dataset.who=n||''};new MutationObserver(look).observe($('say'),{attributes:true,attributeFilter:['hidden']});new MutationObserver(look).observe($('line'),{childList:true});
})();
