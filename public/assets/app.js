const API='/api/gateway';
let token=sessionStorage.getItem('cg_token')||'';
let businessId=sessionStorage.getItem('cg_business')||'';
let mode='login';
const $=id=>document.getElementById(id);
async function call(action,data={}){
  const r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json','Authorization':token?`Bearer ${token}`:''},body:JSON.stringify({action,token,businessId,...data})});
  const out=await r.json().catch(()=>({ok:false,error:'Invalid server response'}));
  if(!r.ok||out.ok===false)throw new Error(out.error||'Request failed');return out;
}
function notify(message,error=false){$('notice').textContent=message;$('notice').classList.remove('hidden','error');if(error)$('notice').classList.add('error');}
function setMode(next){mode=next;$('login-tab').classList.toggle('active',mode==='login');$('register-tab').classList.toggle('active',mode==='register');$('business').classList.toggle('hidden',mode==='login');$('business').required=mode==='register';$('auth-submit').textContent=mode==='login'?'Sign in securely':'Create workspace';$('auth-message').textContent=mode==='login'?'Your workspace is protected by server-side API controls.':'Use a strong password of at least 10 characters.';}
$('login-tab').onclick=()=>setMode('login');$('register-tab').onclick=()=>setMode('register');setMode('login');
function showApp(){ $('auth-panel').classList.add('hidden');$('app-panel').classList.remove('hidden');$('logout').classList.remove('hidden');$('account-label').textContent='Workspace';$('widget-code').textContent=`<script src="${location.origin}/widget.js" data-business="${businessId}" data-api="${location.origin}/api/gateway"><\\/script>`;loadOverview(); }
function showAuth(){ $('auth-panel').classList.remove('hidden');$('app-panel').classList.add('hidden');$('logout').classList.add('hidden');$('account-label').textContent='Not signed in'; }
$('auth-form').onsubmit=async e=>{e.preventDefault();$('auth-submit').disabled=true;$('auth-submit').textContent='Please wait…';try{const result=await call(mode==='login'?'auth.login':'auth.register',{email:$('email').value,password:$('password').value,businessName:$('business').value});token=result.token;businessId=result.businessId;sessionStorage.setItem('cg_token',token);sessionStorage.setItem('cg_business',businessId);showApp();}catch(err){$('auth-message').textContent=err.message;}finally{$('auth-submit').disabled=false;$('auth-submit').textContent=mode==='login'?'Sign in securely':'Create workspace';}};
$('logout').onclick=()=>{token='';businessId='';sessionStorage.clear();showAuth();};
function page(name){document.querySelectorAll('.page').forEach(x=>x.classList.add('hidden'));$('page-'+name).classList.remove('hidden');document.querySelectorAll('.nav').forEach(x=>x.classList.toggle('active',x.dataset.page===name));$('page-title').textContent=({overview:'Overview',assistant:'AI Assistant',knowledge:'Knowledge Base',tickets:'Support Tickets',widget:'Website Widget',billing:'Subscription'})[name];if(name==='knowledge')loadKnowledge();if(name==='tickets')loadTickets();}
document.querySelectorAll('.nav').forEach(b=>b.onclick=()=>page(b.dataset.page));
async function loadOverview(){try{const d=await call('dashboard.get');$('stat-knowledge').textContent=d.knowledgeCount??0;$('stat-tickets').textContent=d.openTickets??0;}catch(e){notify(e.message,true);}}
async function loadKnowledge(){try{const d=await call('knowledge.list');$('knowledge-list').innerHTML='';(d.items||[]).forEach(item=>{const el=document.createElement('div');el.className='item';const h=document.createElement('strong');h.textContent=item.title;const p=document.createElement('p');p.textContent=item.content;el.append(h,p);$('knowledge-list').append(el);});}catch(e){notify(e.message,true);}}
$('knowledge-form').onsubmit=async e=>{e.preventDefault();try{await call('knowledge.add',{title:$('kb-title').value,content:$('kb-content').value});$('knowledge-form').reset();notify('Knowledge article saved.');loadKnowledge();loadOverview();}catch(err){notify(err.message,true);}};
async function loadTickets(){try{const d=await call('tickets.list');$('ticket-list').innerHTML='';(d.items||[]).forEach(t=>{const el=document.createElement('div');el.className='item';const h=document.createElement('strong');h.textContent=`${t.subject} · ${t.status}`;const p=document.createElement('p');p.textContent=`${t.email||'Visitor'} — ${t.message}`;el.append(h,p);$('ticket-list').append(el);});if(!(d.items||[]).length)$('ticket-list').textContent='No tickets yet.';}catch(e){notify(e.message,true);}}
$('chat-form').onsubmit=async e=>{e.preventDefault();const text=$('chat-input').value.trim();if(!text)return;appendBubble(text,'user');$('chat-input').value='';try{const d=await call('assistant.chat',{message:text});appendBubble(d.reply||'I could not generate a response.','bot');}catch(err){appendBubble(err.message,'bot');}};
function appendBubble(text,cls){const el=document.createElement('div');el.className='bubble '+cls;el.textContent=text;$('chat-log').append(el);$('chat-log').scrollTop=$('chat-log').scrollHeight;}
$('copy-widget').onclick=async()=>{try{await navigator.clipboard.writeText($('widget-code').textContent);notify('Widget code copied.');}catch(e){notify('Copy is unavailable in this browser.',true);}};
if(token&&businessId)showApp();else showAuth();
