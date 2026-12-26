import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sqliteStorage} from '../server.mjs';
import {storeAPI} from '../service/store.mjs';
import {randomBytes} from 'node:crypto';
import {defaults,provinces} from '../public/core.js';
const admin={userId:'owner-test-only',email:'owner@example.test'};
const alias='owner-fixture',origin='https://store.example.test',ticket=()=>randomBytes(24).toString('hex');
const sample=()=>({ticket:ticket(),name:'عميلة اختبار',address:'عنوان تجريبي غير حقيقي',phone:'٠١٠٠٠٠٠٠٠٠٠',delivery:'delivery',province:'الشرقية',items:[{id:'0',qty:1}]});
function init(t){
  const storage=sqliteStorage();t.after(storage.close);
  const client=ticket();
  const api=async (path,data,status=200,identity=admin,login=alias,headers={})=>{
    const context={...storage,identity,adminEmail:admin.email,adminLogin:alias,origin,client};
    const response=await storeAPI(new Request(origin+'/api/'+path,{
      method:data?'POST':'GET',headers:{origin,'Content-Type':'application/json','x-store-login':login,...headers},
      body:data?JSON.stringify(data):undefined
    }),context);
    const result=await response.json();
    assert.equal(response.status,status,path+' '+(result.error||''));return result;
  };
  return api;
}
test('Hosted owner identity, private alias, account pinning and cross-site rejection',async t=>{
  const api=init(t);
  const stranger={email:'outsider@example.test',userId:'fake'};
  const access=await api('access',null,200,null);
  assert.equal(access.eligible,false);assert.equal(JSON.stringify(access).includes(admin.email),false);
  await api('admin/enter',{},401,null);
  await api('admin/enter',{},401,stranger);
  await api('admin/enter',{},401,admin,'incorrect');
  await api('admin/orders',null,403);
  await api('admin/enter',{},403,admin,alias,{origin:'https://other.example.test'});
  await api('admin/enter',{});
  for(const route of ['orders','items','summary','settings']){
    await api('admin/'+route,null,401,null);await api('admin/'+route,{},401,stranger);
    await api('admin/'+route,{},401,admin,'');
  }
  await api('admin/enter',{},403,{...admin,userId:'other-id'});
  assert.equal((await api('admin/summary')).listed,102);
  assert.equal((await api('admin/orders')).length,0);
});
test('Editable store settings and all governorates, shipping, pause and quote review',async t=>{
  const api=init(t);await api('admin/enter',{});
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
  const api=init(t);await api('admin/enter',{});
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
