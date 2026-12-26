import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sqliteStorage} from '../server.mjs';
import {storeAPI} from '../service/store.mjs';
import {randomBytes,createHmac,pbkdf2Sync} from 'node:crypto';
import {defaults,provinces} from '../public/core.js';
import {storeKey,freshSalt,checkNewPassword} from '../public/manager-key.js';
const alias='owner-fixture',origin='https://store.example.test',ticket=()=>randomBytes(24).toString('hex');
const sample=()=>({ticket:ticket(),name:'عميلة اختبار',address:'عنوان تجريبي غير حقيقي',phone:'٠١٠٠٠٠٠٠٠٠٠',delivery:'delivery',province:'الشرقية',items:[{id:'0',qty:1}]});
function fixture(t,expires=Date.now()+60000){
  const storage=sqliteStorage();t.after(storage.close);
  const client=ticket(),pepper=ticket(),code=ticket();
  const proof=createHmac('sha256',pepper).update('setup:'+code).digest('hex');
  const activation=JSON.stringify({until:expires,proof});
  const context={...storage,adminLogin:alias,origin,client,pepper,activation};
  const initial=randomBytes(32).toString('hex'),salt=freshSalt();
  const api=async(path,data,status=200,credential=initial,login=alias,headers={})=>{
    const response=await storeAPI(new Request(origin+'/api/'+path,{
      method:data?'POST':'GET',headers:{origin,'Content-Type':'application/json','x-store-login':login,
        ...(credential?{Authorization:'Bearer '+credential}:{}),...headers},
      body:data?JSON.stringify(data):undefined
    }),context);
    const result=await response.json();
    assert.equal(response.status,status,path+' '+(result.error||''));return result;
  };
  return {storage,api,initial,salt,code,activation,context};
}
async function init(t){
  const {api,code,salt}=fixture(t);await api('admin/activate',{code,salt});return api;
}
test('Only private one-use activation can provision the manager. Browser identity gives no access',async t=>{
  const {api,code,salt,initial,storage,context}=fixture(t);
  const access=await api('access',null,200,null);
  assert.equal(access.kind,'manager');assert.equal(access.setup,true);assert.equal(access.expired,false);
  assert(![code,initial,alias].some(s=>JSON.stringify(access).includes(s)));
  await api('admin/enter',{},401,null);
  await api('admin/activate',{code:'unrelated',salt},401);
  await api('admin/activate',{code,salt},401,initial,'someone-else');
  await api('admin/activate',{code,salt},403,initial,alias,{origin:'https://other.example.test'});
  await api('admin/orders',null,401);
  await api('admin/activate',{code,salt});
  await api('admin/activate',{code,salt},409);
  const prompt=await api('access',null,200,null);
  assert.equal(prompt.setup,false);assert.equal(prompt.salt,salt);
  const dbData=JSON.stringify(storage.db.prepare('SELECT * FROM profile').all());
  assert(![code,initial,alias].some(x=>dbData.includes(x)));
  await api('admin/enter',{},401,initial,'wrong');
  await api('admin/enter',{});
  await api('admin/enter',{},403,initial,alias,{origin:'https://other.example.test'});
  context.client=ticket(); // Independent anonymous visitor for access checks.
  for(const route of ['orders','items','summary','settings','password']){
    await api('admin/'+route,null,401,null);
    await api('admin/'+route,{},401,null);
  }
  assert.equal((await api('admin/summary')).listed,102);
  assert.equal((await api('admin/orders')).length,0);
});
test('Password chosen on device, verified against standard PBKDF2, changed and previous key rejected',async t=>{
  const {api,code,salt}=fixture(t);
  const password=ticket(),next=ticket();
  checkNewPassword(password,password);
  assert.throws(()=>checkNewPassword('short','short'));assert.throws(()=>checkNewPassword(password,next));
  const key=await storeKey(password,salt);
  assert.equal(key,pbkdf2Sync(password,Buffer.from(salt,'hex'),600000,32,'sha256').toString('hex'));
  await api('admin/activate',{code,salt},200,key);
  const reloaded=await api('access',null,200,null);
  const signIn=await storeKey(password,reloaded.salt);
  await api('admin/enter',{},200,signIn);
  await api('admin/enter',{},401,await storeKey(next,salt));
  const newSalt=freshSalt(),newKey=await storeKey(next,newSalt);
  await api('admin/password',{salt:newSalt,credential:newKey},401,null);
  await api('admin/password',{salt:newSalt,credential:newKey},200,signIn);
  await api('admin/summary',null,401,signIn);
  await api('admin/enter',{},401,key);
  await api('admin/activate',{code,salt},409,key);
  await api('admin/enter',{},200,newKey);
  assert.equal((await api('access',null,200,null)).salt,newSalt);
});
test('Activation cannot be claimed twice or after expiry, visitor checkout stays independent',async t=>{
  const expired=fixture(t,Date.now()-1);
  await expired.api('admin/activate',{code:expired.code,salt:expired.salt},401);
  assert.equal((await expired.api('access')).expired,true);
  const {api,code,salt}=fixture(t);
  const result=await Promise.allSettled([api('admin/activate',{code,salt}),api('admin/activate',{code,salt:freshSalt()})]);
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
  assert.match(result.find(x=>x.status==='rejected').reason.message,/409 !== 200/);
  const order=await expired.api('orders',sample(),201,null);
  assert.equal(order.status,'new');
});
test('Malformed and incorrect login attempts have a per-client limit',async t=>{
  const {api}=fixture(t);
  for(let i=0;i<10;i++)await api('admin/enter',{},401,null);
  await api('admin/enter',{},429,null);
  assert.equal((await api('catalog',null,200,null)).items.length,102);
});
test('Editable store settings and all governorates, shipping, pause and quote review',async t=>{
  const api=await init(t);await api('admin/enter',{});
  const rates=defaults.rates.slice();assert.equal(rates.length,27);rates[provinces.indexOf('الشرقية')]=3550;
  const s=await api('admin/settings',{...defaults,rates,showOld:false,groups:[...defaults.groups,'هدايا']});
  await api('admin/settings',defaults,409);
  await api('admin/settings',{...s,facebook:'javascript:alert(1)'},400);
  await api('admin/settings',{...s,delivery:false,pickup:false},400);
  const catalog=await api('catalog',null,200,null);
  assert.equal(catalog.settings.groups.at(-1),'هدايا');assert.equal(catalog.items[0].old,null);
  const sampleOrder=sample(),order=await api('orders',sampleOrder,201,null);
  const records=await api('admin/orders');assert.equal(records[0].suggestedShipping,3550);
  assert(!('phone' in order||'address' in order||'name' in order||'province' in order));
  await api('admin/settings',{...s,enabled:false});
  await api('orders',sample(),503,null);
  assert.equal((await api('track',{ticket:sampleOrder.ticket},200,null)).id,order.id);
});
test('Two customers, one remaining item, atomic confirmation and stock return after cancellation',async t=>{
  const api=await init(t);await api('admin/enter',{});
  const p=(await api('admin/items'))[0];
  await api('admin/items',{...p,rev:0,price:8500,stock:1});
  const reserve=async()=>{
    const entry=sample(),o=await api('orders',entry,201,null);
    await api('admin/orders',{id:o.id,action:'quote',units:[8500],shipping:1000,rev:1});
    return {ticket:entry.ticket,id:o.id,action:'confirm',rev:2};
  };
  const a=await reserve(),b=await reserve();
  const result=await Promise.allSettled([api('decision',a,200,null),api('decision',b,200,null)]);
  assert.equal(result.filter(x=>x.status==='fulfilled').length,1);
  assert.match(result.find(x=>x.status==='rejected').reason.message,/409 !== 200/);
  const winner=result[0].status==='fulfilled'?a:b;
  assert((await api('catalog')).items[0].sold);
  await api('admin/orders',{id:winner.id,rev:3,action:'cancel'});
  assert.equal((await api('catalog')).items[0].stock,1);
  await api('admin/orders',{id:winner.id,rev:3,action:'cancel'},409);
  assert.equal((await api('catalog')).items[0].stock,1);
});
