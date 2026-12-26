// Owner-only store actions use a separate application credential, even for signed-in visitors.
// Only a peppered verifier is persisted. No password, activation code or bearer is stored by this module.
const utf8=new TextEncoder();
const encode=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const decode=hex=>Uint8Array.from(hex.match(/../g)??[],v=>parseInt(v,16));
const looksLikeKey=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const looksLikeSalt=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const recordName='manager-login-v1';
const normal=s=>String(s??'').trim().toLowerCase();
const wrong='راجع اسم الدخول وكلمة السر أو كود التفعيل.';
const firstTime='تم تفعيل الإدارة قبل كده. حدّث الصفحة وسجّل الدخول بكلمة السر.';
function check(ok,message=wrong,status=401){
  if(!ok)throw Object.assign(new Error(message),{storeStatus:status});
}
const signer=pepper=>crypto.subtle.importKey('raw',utf8.encode(pepper),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const matches=(key,tag,text)=>looksLikeKey(tag)&&crypto.subtle.verify('HMAC',key,decode(tag),utf8.encode(text));
const tagFor=async(key,text)=>encode(await crypto.subtle.sign('HMAC',key,utf8.encode(text)));
const binding=(user,salt,key)=>JSON.stringify(['worfect-admin-v1',user,salt,key]);
function setupValue(config){
  try{
    const value=JSON.parse(config||'{}');
    if(Number.isSafeInteger(value?.until)&&looksLikeKey(value.proof))return value;
  }catch{}
  return null;
}
export function configured(c){
  return !!normal(c.adminLogin)&&typeof c.pepper==='string'&&c.pepper.length>=32;
}

export async function managerGate(req,c,helpers){
  const {first,sql,body,throttle}=helpers;
  const path=new URL(req.url).pathname,post=req.method==='POST';
  const active=configured(c);
  const existing=await first('SELECT value FROM profile WHERE name=?',recordName);
  const record=existing?JSON.parse(existing.value):null;
  const setup=setupValue(c.activation);
  if(path==='/api/access'&&req.method==='GET'){
    return {kind:'manager',configured:active,setup:!existing,
      expired:!existing&&!(setup&&setup.until>Date.now()),salt:record?.salt||null};
  }
  const user=normal(req.headers.get('x-store-login'));
  const secret=(req.headers.get('authorization')||'').match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  const deny=()=>{throttle(c.client,'admin-failed',10);check(false)};
  if(!active||!looksLikeKey(secret)||user!==normal(c.adminLogin))deny();
  const signerKey=await signer(c.pepper);
  if(path==='/api/admin/activate'&&post){
    check(!existing,firstTime,409);
    const input=await body(req,2048);
    const code=typeof input.code==='string'?input.code.trim():'';
    if(!setup||setup.until<=Date.now()||!looksLikeSalt(input.salt)||!code||
      !await matches(signerKey,setup.proof,'setup:'+code))deny();
    const verifier=await tagFor(signerKey,binding(user,input.salt,secret));
    const winner=await sql('INSERT INTO profile(name,value) VALUES (?,?) ON CONFLICT(name) DO NOTHING',
      recordName,JSON.stringify({salt:input.salt,verifier})).run();
    check(winner.meta.changes===1,firstTime,409);
    return {ok:true};
  }
  if(!record||!looksLikeSalt(record.salt)||!await matches(signerKey,record.verifier,binding(user,record.salt,secret)))deny();
  if(path==='/api/admin/password'&&post){
    const next=await body(req,2048);
    check(looksLikeSalt(next.salt)&&looksLikeKey(next.credential)&&next.salt!==record.salt&&next.credential!==secret,'اختار كلمة سر جديدة.',400);
    const verifier=await tagFor(signerKey,binding(user,next.salt,next.credential));
    const result=await sql('UPDATE profile SET value=? WHERE name=? AND value=?',
      JSON.stringify({salt:next.salt,verifier}),recordName,existing.value).run();
    check(result.meta.changes===1,'بيانات الدخول اتغيّرت. افتح الصفحة تاني.',409);
    return {ok:true};
  }
  return null;
}
