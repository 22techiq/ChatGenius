/** ChatGenius by McOwino — Apps Script backend.
 * Deploy as Web App (execute as owner). Only the Vercel gateway should call this endpoint.
 * Required Script Properties: SPREADSHEET_ID, GATEWAY_SHARED_SECRET, OPENAI_API_KEY, OPENAI_MODEL.
 */
const CG = { VERSION:'1.0.0', SHEETS:['Businesses','Users','Knowledge','Tickets','Conversations','Messages','AuditLogs'] };
function doGet(){return json_({ok:true,service:'ChatGenius Apps Script backend',version:CG.VERSION});}
function doPost(e){
  try {
    const raw=(e&&e.postData&&e.postData.contents)||'';
    const p=JSON.parse(raw||'{}');
    if(!verifyGateway_(raw,e))return json_({ok:false,error:'Unauthorized gateway request'});
    const result=route_(p);
    return json_(Object.assign({ok:true},result||{}));
  } catch(err){return json_({ok:false,error:safeError_(err)});}
}
function json_(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}
function props_(){return PropertiesService.getScriptProperties();}
function verifyGateway_(raw,e){
  const secret=props_().getProperty('GATEWAY_SHARED_SECRET');if(!secret)return false;
  // Apps Script Web Apps do not reliably expose arbitrary request headers in doPost(e).
  // Therefore the signed timestamp/signature are carried in a dedicated envelope by Vercel.
  // The gateway adds these fields to the JSON body in production deployment.
  const p=JSON.parse(raw||'{}');const ts=String(p._gatewayTimestamp||'');const sig=String(p._gatewaySignature||'');
  if(!/^\d{13}$/.test(ts)||Math.abs(Date.now()-Number(ts))>5*60*1000||!sig)return false;
  delete p._gatewayTimestamp;delete p._gatewaySignature;
  const canonical=ts+'.'+JSON.stringify(p);
  const expected=Utilities.base64Encode(Utilities.computeHmacSha256Signature(canonical,secret));
  return constantTimeEqual_(expected,sig);
}
function constantTimeEqual_(a,b){if(a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0;}
function route_(p){
  const a=String(p.action||'');
  switch(a){
    case 'auth.register': return register_(p);
    case 'auth.login': return login_(p);
    case 'dashboard.get': requireSession_(p);return dashboard_(p.businessId);
    case 'knowledge.list': requireSession_(p);return {items:rows_('Knowledge').filter(r=>r.businessId===p.businessId&&r.active==='TRUE').map(r=>({id:r.id,title:r.title,content:r.content}))};
    case 'knowledge.add': requireSession_(p);return addKnowledge_(p);
    case 'tickets.list': requireSession_(p);return {items:rows_('Tickets').filter(r=>r.businessId===p.businessId).reverse().slice(0,100)};
    case 'tickets.create': return createTicket_(p);
    case 'assistant.chat': requireSession_(p);return assistant_(p);
    case 'widget.chat': return widgetChat_(p);
    default: throw new Error('Unknown action');
  }
}
function setup(){
  let id=props_().getProperty('SPREADSHEET_ID');let ss;
  if(id){ss=SpreadsheetApp.openById(id);}else{ss=SpreadsheetApp.create('ChatGenius by McOwino Database');props_().setProperty('SPREADSHEET_ID',ss.getId());}
  const headers={Businesses:['id','name','createdAt','plan','status'],Users:['id','businessId','email','passwordHash','salt','role','createdAt'],Knowledge:['id','businessId','title','content','active','createdAt'],Tickets:['id','businessId','email','subject','message','status','createdAt'],Conversations:['id','businessId','visitorId','status','createdAt'],Messages:['id','conversationId','sender','message','createdAt'],AuditLogs:['id','businessId','event','createdAt']};
  Object.keys(headers).forEach(name=>{let sh=ss.getSheetByName(name)||ss.insertSheet(name);if(sh.getLastRow()===0)sh.appendRow(headers[name]);});
  return {spreadsheetId:ss.getId(),message:'Database initialized. Store this spreadsheet ID in Script Properties.'};
}
function db_(){const id=props_().getProperty('SPREADSHEET_ID');if(!id)throw new Error('Run setup() first');return SpreadsheetApp.openById(id);}
function sheet_(name){const sh=db_().getSheetByName(name);if(!sh)throw new Error('Missing sheet: '+name);return sh;}
function rows_(name){const sh=sheet_(name),v=sh.getDataRange().getValues();if(v.length<2)return [];const h=v[0];return v.slice(1).filter(r=>r.some(x=>x!==''&&x!==null)).map(r=>{const o={};h.forEach((k,i)=>o[k]=String(r[i]===undefined?'':r[i]));return o;});}
function append_(name,obj){const sh=sheet_(name),h=sh.getRange(1,1,1,sh.getLastColumn()).getValues()[0];sh.appendRow(h.map(k=>obj[k]===undefined?'':obj[k]));}
function id_(){return Utilities.getUuid();}function now_(){return new Date().toISOString();}
function hash_(password,salt){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,salt+password,Utilities.Charset.UTF_8));}
function register_(p){const email=clean_(p.email,180).toLowerCase(),name=clean_(p.businessName,120),password=String(p.password||'');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||password.length<10||!name)throw new Error('Enter a valid business name, email and password of at least 10 characters.');if(rows_('Users').some(u=>u.email.toLowerCase()===email))throw new Error('An account with this email already exists.');const bid=id_(),uid=id_(),salt=id_();append_('Businesses',{id:bid,name,createdAt:now_(),plan:'free',status:'active'});append_('Users',{id:uid,businessId:bid,email,passwordHash:hash_(password,salt),salt,role:'owner',createdAt:now_()});audit_(bid,'account.register');return sessionResult_(uid,bid);}
function login_(p){const email=clean_(p.email,180).toLowerCase(),password=String(p.password||'');const u=rows_('Users').find(x=>x.email.toLowerCase()===email);if(!u||hash_(password,u.salt)!==u.passwordHash)throw new Error('Invalid email or password.');return sessionResult_(u.id,u.businessId);}
function sessionResult_(uid,bid){const token=Utilities.getUuid().replace(/-/g,'')+Utilities.getUuid().replace(/-/g,'');CacheService.getScriptCache().put('sess_'+token,JSON.stringify({uid,bid}),21600);return {token,businessId:bid};}
function requireSession_(p){const token=String(p.token||'');const s=CacheService.getScriptCache().get('sess_'+token);if(!s)throw new Error('Session expired. Please sign in again.');const v=JSON.parse(s);if(v.bid!==String(p.businessId||''))throw new Error('Unauthorized workspace access.');return v;}
function dashboard_(bid){return {knowledgeCount:rows_('Knowledge').filter(r=>r.businessId===bid&&r.active==='TRUE').length,openTickets:rows_('Tickets').filter(r=>r.businessId===bid&&r.status!=='closed').length};}
function addKnowledge_(p){const title=clean_(p.title,160),content=clean_(p.content,12000);if(!title||!content)throw new Error('Title and content are required.');append_('Knowledge',{id:id_(),businessId:p.businessId,title,content,active:'TRUE',createdAt:now_()});audit_(p.businessId,'knowledge.add');return {message:'Saved'};}
function createTicket_(p){const bid=clean_(p.businessId,80),email=clean_(p.email,180),subject=clean_(p.subject,180),message=clean_(p.message,5000);if(!bid||!subject||!message)throw new Error('Ticket details are incomplete.');const ticket={id:id_(),businessId:bid,email,subject,message,status:'open',createdAt:now_()};append_('Tickets',ticket);return {ticketId:ticket.id};}
function widgetChat_(p){const bid=clean_(p.businessId,80),visitor=clean_(p.visitorId,120),message=clean_(p.message,3000);if(!bid||!visitor||!message)throw new Error('Message is incomplete.');let conv=clean_(p.conversationId,80);if(!conv||!rows_('Conversations').some(c=>c.id===conv&&c.businessId===bid&&c.visitorId===visitor)){conv=id_();append_('Conversations',{id:conv,businessId:bid,visitorId:visitor,status:'ai',createdAt:now_()});}append_('Messages',{id:id_(),conversationId:conv,sender:'visitor',message,createdAt:now_()});const reply=generateReply_(bid,message);append_('Messages',{id:id_(),conversationId:conv,sender:'assistant',message:reply,createdAt:now_()});return {conversationId:conv,reply};}
function assistant_(p){const message=clean_(p.message,3000);if(!message)throw new Error('Enter a message.');return {reply:generateReply_(p.businessId,message)};}
function generateReply_(bid,message){const key=props_().getProperty('OPENAI_API_KEY');if(!key)return 'Your AI service is not configured yet. Add OPENAI_API_KEY in Apps Script Script Properties.';const model=props_().getProperty('OPENAI_MODEL')||'gpt-4.1-mini';const kb=rows_('Knowledge').filter(r=>r.businessId===bid&&r.active==='TRUE').slice(0,30).map(r=>r.title+'\n'+r.content).join('\n\n').slice(0,18000);const payload={model,input:[{role:'system',content:[{type:'input_text',text:'You are a helpful customer support assistant. Answer using the business knowledge below. If the answer is not in the knowledge, say you will connect the customer with the team.\n\nBUSINESS KNOWLEDGE:\n'+kb}]},{role:'user',content:[{type:'input_text',text:message}]}]};const resp=UrlFetchApp.fetch('https://api.openai.com/v1/responses',{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+key},payload:JSON.stringify(payload),muteHttpExceptions:true});const data=JSON.parse(resp.getContentText()||'{}');if(resp.getResponseCode()<200||resp.getResponseCode()>=300)throw new Error('AI service request failed.');let out='';(data.output||[]).forEach(item=>(item.content||[]).forEach(c=>{if(c.type==='output_text')out+=c.text;}));return out||'I could not prepare a response. Please contact our support team.';}
function audit_(bid,event){append_('AuditLogs',{id:id_(),businessId:bid,event,createdAt:now_()});}
function clean_(v,max){return String(v||'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').trim().slice(0,max);}
function safeError_(e){const m=String(e&&e.message||e||'Request failed');return m.length>220?m.slice(0,220):m;}
