import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {buildStore} from '../server.mjs';
import {code, norm, total,matchProduct,piastres,egyptPhone,ranked} from '../public/core.js';

const key=randomBytes(32).toString('hex');
const newTicket=()=>randomBytes(24).toString('hex');
const person={name:'عميل اختبار',phone:'٠١٠٠٠٠٠٠٠٠٠',delivery:'delivery',address:'عنوان محلي للتجربة فقط',note:'تجربة',items:[{id:'0',qty:2},{id:'10',qty:1}]};
async function open(dbPath=':memory:',adminKey=key){
  const server=buildStore({dbPath,adminKey});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const host='http://127.0.0.1:'+server.address().port;
  const api=async(route,body,admin=false,status=200)=>{
    const res=await fetch(host+'/api/'+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer '+key}:{})},body:body?JSON.stringify(body):undefined});
    const data=await res.json();
    assert.equal(res.status,status,route+': '+res.status+' '+(data.error||''));return data;
  };
  return {api,host,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})};
}
test('all product images, prices, filters and Arabic matching',async t=>{
  const {api,host,close}=await open();t.after(close);
  const data=await api('catalog');
  assert.equal(data.ordering,true);assert.equal(data.items.length,102);
  assert.equal(new Set(data.items.map(p=>p.id)).size,102);
  assert.equal(data.items.filter(p=>p.old!=null).length,66);
  assert.deepEqual([1,2,3,4,5,6].map(c=>data.items.filter(p=>p.cat===c).length),[21,36,11,5,10,19]);
  for(const p of data.items){
    const bytes=readFileSync(new URL('../public/p/'+p.id+'.webp',import.meta.url));
    assert.equal(bytes.toString('ascii',8,12),'WEBP');
  }
  for(const url of ['/','/admin','/shop.js','/core.js','/icons.js','/admin.js','/p/0.webp','/cover.webp','/fonts/KufiArabic-Bold.woff','/store.css']){
    const res=await fetch(host+url);assert.equal(res.status,200);assert.ok((await res.arrayBuffer()).byteLength>0);
  }
  for(const bad of ['/.env','/store-data/worfect.sqlite','/server.mjs','/missing.js'])assert.equal((await fetch(host+bad)).status,404);
  assert.equal(norm('أَيَّام ١٢٣'),'ايام 123');assert.equal(code('0'),'W000');
  assert.ok(matchProduct(data.items[1],'انا وياك'));
  assert.equal(ranked(data.items,'down').at(-1).old,null);
  assert.equal(piastres('٣٥٫٥٠'),3550);assert.equal(piastres('35.123'),null);
  assert.equal(egyptPhone('+20 1000000000'),'01000000000');
});
test('review, superseded quote, explicit approval, shipping, durable database, no personal data in receipt',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'worfect-')),file=join(dir,'orders.sqlite');
  const ticket=newTicket();
  let instance=await open(file);t.after(async()=>{await instance.close();rmSync(dir,{recursive:true,force:true})});
  const a=instance.api;
  const initial=await a('orders',{...person,ticket,shipping:2},false,201);
  assert.equal(initial.status,'new');assert.equal(initial.shipping,null);
  assert.equal(initial.items[0].unit,null);
  for(const f of ['phone','address','name','note','ticket','digest'])assert.ok(!(f in initial));
  assert.equal((await a('orders',{...person,ticket},false,201)).id,initial.id);
  await a('admin/orders',null,false,401);await a('track',{ticket:newTicket()},false,404);
  const admin=await a('admin/orders',null,true);
  assert.equal(admin.length,1);assert.equal(admin[0].phone,'01000000000');
  await a('decision',{ticket,rev:1,action:'confirm'},false,409);
  const quote={id:initial.id,action:'quote',units:[25000,8510],shipping:3500,rev:1};
  await a('admin/orders',{...quote,shipping:-100},true,400);
  const sent=await a('admin/orders',quote,true);assert.equal(total(sent),62010);
  await a('admin/orders',{...quote,rev:2,shipping:2000},true);
  await a('decision',{ticket,rev:2,action:'confirm'},false,409);
  const reviewed=await a('track',{ticket});assert.equal(total(reviewed),60510);
  assert.equal((await a('decision',{ticket,rev:3,action:'confirm'})).status,'confirmed');
  await a('decision',{ticket,rev:4,action:'cancel'},false,409);
  let rev=4;
  for(const stage of ['preparing','sent','done']){
    const r=await a('admin/orders',{id:initial.id,rev:rev++,action:'advance'},true);
    assert.equal(r.status,stage);
  }
  await instance.close();instance=await open(file);
  assert.equal((await instance.api('track',{ticket})).status,'done');
});
test('pickup is free, cancellation, stock edits and invalid quantities',async t=>{
  const {api,close}=await open();t.after(close);const ticket=newTicket();
  await api('orders',{...person,ticket,phone:'none'},false,400);
  await api('orders',{...person,ticket,items:[{id:'0',qty:-2}]},false,400);
  await api('orders',{...person,ticket,items:[{id:'nonexistent',qty:1}]},false,409);
  const x=await api('orders',{...person,ticket,delivery:'pickup'},false,201);
  const quoted=await api('admin/orders',{id:x.id,rev:1,action:'quote',units:[20000,3010],shipping:9900},true);
  assert.equal(quoted.shipping,0);
  assert.equal((await api('decision',{ticket,rev:2,action:'cancel'})).status,'cancelled');
  const data=await api('admin/items',null,true);
  const item={...data[0],rev:0,price:15000,sold:true};
  await api('admin/items',item,true);await api('admin/items',item,true,409);
  await api('orders',{...person,ticket:newTicket()},false,409);
  const hidden=await api('admin/items',{...item,rev:1,hidden:true},true);assert.ok(hidden.hidden);
  assert.equal((await api('catalog')).items.length,101);
  const image=readFileSync(new URL('../public/p/3.webp',import.meta.url)).toString('base64');
  const newItem=await api('admin/items',{name:'تجربة',image:'data:image/webp;base64,'+image,rev:0,cat:1,price:null},true);
  assert.ok(newItem.photo);assert.equal((await api('catalog')).items.length,102);
});
test('catalogue-only mode has no order writes or unlocked administration',async t=>{
  const {api,close}=await open(':memory:','');t.after(close);
  assert.equal((await api('catalog')).ordering,false);
  await api('orders',{...person,ticket:newTicket()},false,503);
  await api('admin/orders',null,true,401);
});
