import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, timingSafeEqual,createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve, extname,join,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { egyptPhone, forward } from './public/core.js';

const here=dirname(fileURLToPath(import.meta.url));
const root=join(here,'public');
const seed=JSON.parse(readFileSync(join(root,'catalog.json'),'utf8'));
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.woff':'font/woff','.webp':'image/webp','.txt':'text/plain; charset=utf-8'};
const hash=s=>createHash('sha256').update(s).digest();
const need=(pass,message='راجعي البيانات المطلوبة.',status=400)=>{
  if(!pass)throw Object.assign(new Error(message),{status});
};
function clean(value,max,required=true){
  const s=typeof value==='string'?value.trim():'';
  need((!required||s.length>0)&&s.length<=max&&!/[\0-\x08\x0b-\x1f]/.test(s));
  return s;
}
function price(v,zero=false){
  need(Number.isSafeInteger(v)&&v>=(zero?0:1)&&v<100000000,'السعر أو مصاريف التوصيل غير صحيحة.');
  return v;
}
async function jsonBody(req,limit){
  need((req.headers['content-type']||'').split(';')[0]==='application/json','تنسيق غير صالح.',415);
  let bytes=0;const chunks=[];
  for await(const chunk of req){bytes+=chunk.length;need(bytes<=limit,'حجم البيانات كبير.',413);chunks.push(chunk)}
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{}
  need(data&&typeof data==='object'&&!Array.isArray(data));
  return data;
}
function readPhoto(value){
  const m=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  need(m,'اختاري صورة WebP أو PNG أو JPG.');
  const b=Buffer.from(m[2],'base64');
  need(b.length>12&&b.length<=1500000,'الحد الأقصى للصورة ١٫٥ ميجابايت.');
  const kind=b.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':b.subarray(0,3).toString('hex')==='ffd8ff'?'jpeg':
    b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'webp':'';
  need(kind===m[1],'ملف الصورة غير صالح.');return {mime:'image/'+kind,bytes:b};
}
export function buildStore({dbPath,adminKey='',publicOrigin=''}={}){
  const file=dbPath||join(here,'store-data','worfect.sqlite');
  if(file!==':memory:')mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const db=new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS goods (id TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, mime TEXT, data BLOB); CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, digest BLOB NOT NULL UNIQUE, value TEXT NOT NULL);');
  const stmt=sql=>db.prepare(sql);
  const hasAdmin=adminKey.length>=24;
  const upsert=stmt('INSERT OR REPLACE INTO goods (id,value) VALUES (?,?)');
  const orderByTicket=stmt('SELECT id,value FROM orders WHERE digest=?');
  const orderById=stmt('SELECT id,value FROM orders WHERE id=?');
  const writeOrder=stmt('UPDATE orders SET value=? WHERE id=?');
  const traffic=new Map();
  // One process per database. Transactions serialize inventory and order changes.
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const value=fn();db.exec('COMMIT');return value}
    catch(err){db.exec('ROLLBACK');throw err}
  }
  function products(admin=false){
    const map=new Map(seed.map(p=>[p.id,p]));
    for(const row of stmt('SELECT id,value FROM goods ORDER BY rowid').all())map.set(row.id,JSON.parse(row.value));
    return [...map.values()].filter(p=>admin||!p.hidden);
  }
  function editProduct(input){
    const id=input.id||('x'+randomBytes(5).toString('hex'));
    const prior=products(true).find(p=>p.id===id);
    need(!input.id||prior,'المنتج مش موجود.',404);
    need((prior?.rev||0)===input.rev,'فيه تحديث أحدث للمنتج. اعمل تحديث للصفحة.',409);
    need(Number.isInteger(input.cat)&&input.cat>=1&&input.cat<=6);
    const p={...prior,id,name:clean(input.name,100),desc:clean(input.desc,800,false),cat:input.cat,price:input.price===null?null:price(input.price),hidden:input.hidden===true,sold:input.sold===true,rev:input.rev+1};
    need(prior||input.image,'ضيفي صورة للمنتج الجديد.');
    if(input.image){
      const img=readPhoto(input.image);
      stmt('INSERT OR REPLACE INTO photos VALUES (?,?,?)').run(id,img.mime,img.bytes);p.photo=p.rev;
    }
    upsert.run(id,JSON.stringify(p));return p;
  }
  function fromRow(row){
    need(row,'مش لاقيين طلب بالرابط ده.',404);
    return {...JSON.parse(row.value),id:row.id};
  }
  // A visitor's private link never returns a phone number, recipient, address or note.
  function receipt(order){
    const {id,items,delivery,status,shipping,created,updated,rev}=order;
    return {id,items,delivery,status,shipping,created,updated,rev};
  }
  function ticket(body){
    need(typeof body.ticket==='string'&&/^[a-f0-9]{48}$/.test(body.ticket),'رابط المتابعة غير صحيح.');
    return hash(body.ticket);
  }
  function createOrder(data){
    need(hasAdmin,'المتجر في وضع المعاينة. استقبال الطلبات لسه مش مفعّل.',503);
    const key=ticket(data), existing=orderByTicket.get(key);
    if(existing)return receipt(fromRow(existing));
    const person=clean(data.name,90),phone=egyptPhone(data.phone),delivery=data.delivery;
    need(person.length>=2&&phone,'راجعي الاسم ورقم الموبايل المصري.');
    need(['pickup','delivery'].includes(delivery));
    const address=delivery==='delivery'?clean(data.address,360):'';
    need(!address||address.length>=6,'اكتبي عنوان التوصيل بالتفصيل.');
    need(Array.isArray(data.items)&&data.items.length&&data.items.length<=150,'راجعي السلة.');
    const map=new Map(products().map(p=>[p.id,p])),seen=new Set();
    const items=data.items.map(line=>{
      const p=map.get(line?.id);
      need(p&&!p.sold&&!seen.has(p.id),'منتج في السلة اتغير أو مش متاح. راجعي السلة.',409);
      need(Number.isInteger(line.qty)&&line.qty>=1&&line.qty<=99);
      seen.add(p.id);
      return {id:p.id,name:p.name,qty:line.qty,unit:null,suggested:p.price??null};
    });
    const now=new Date().toISOString();
    const order={name:person,phone,address,note:clean(data.note,350,false),delivery,items,status:'new',shipping:null,created:now,updated:now,rev:1};
    const id=Number(stmt('INSERT INTO orders (digest,value) VALUES (?,?)').run(key,JSON.stringify(order)).lastInsertRowid);
    return receipt({...order,id});
  }
  function updateOrder(input,owner){
    const order=fromRow(owner?orderById.get(input.id):orderByTicket.get(ticket(input)));
    need(input.rev===order.rev,'الطلب اتحدّث. افتحيه تاني لمراجعة آخر تفاصيله.',409);
    const op=input.action;
    if(owner&&op==='quote'&&['new','quote'].includes(order.status)){
      need(Array.isArray(input.units)&&input.units.length===order.items.length);
      order.items.forEach((p,i)=>{p.unit=price(input.units[i])});
      order.shipping=order.delivery==='pickup'?0:price(input.shipping,true);
      order.status='quote';
    }else if(!owner&&op==='confirm'&&order.status==='quote'){
      order.status='confirmed';
    }else if(op==='cancel'&&['new','quote'].includes(order.status)){
      order.status='cancelled';
    }else if(owner&&op==='advance'&&forward(order.status,order.delivery)){
      order.status=forward(order.status,order.delivery);
    }else need(false,'مش ممكن تنفيذ الخطوة دي في حالة الطلب الحالية.',409);
    order.updated=new Date().toISOString();order.rev++;
    writeOrder.run(JSON.stringify(order),order.id);
    return owner?order:receipt(order);
  }
  function limit(req,group,maximum){
    const now=Date.now(),key=group+'/'+req.socket.remoteAddress;
    if(traffic.size>1000)for(const [k,r] of traffic)if(r.until<now)traffic.delete(k);
    let r=traffic.get(key);
    if(!r||r.until<now){r={until:now+60000,count:0};traffic.set(key,r)}
    need(++r.count<=maximum,'محاولات كتير. جرّبي كمان دقيقة.',429);
  }
  const server=createServer(async (req,res)=>{
    const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
    res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'self'; form-action 'self'; base-uri 'none'");
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','no-store');
    try{
      const path=new URL(req.url,'http://localhost').pathname;
      const get=req.method==='GET'||req.method==='HEAD';
      if(path.startsWith('/api/')){
        if(req.headers.origin&&publicOrigin)need(req.headers.origin===publicOrigin,'مصدر طلب غير متاح.',403);
        need(req.headers['sec-fetch-site']!=='cross-site','مصدر طلب غير متاح.',403);
        if(get&&path==='/api/catalog')return json(200,{items:products(),ordering:hasAdmin});
        const owner=path.startsWith('/api/admin/');
        if(owner){
          const key=(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1];
          if(!hasAdmin||!key||!timingSafeEqual(hash(key),hash(adminKey))){
            limit(req,'admin',12);need(false,'راجعي مفتاح الإدارة أو تفعيل لوحة الإدارة على السيرفر.',401)
          }
          if(get&&path==='/api/admin/items')return json(200,products(true));
          if(get&&path==='/api/admin/orders'){
            const before=Number(new URL(req.url,'http://localhost').searchParams.get('before'))||Number.MAX_SAFE_INTEGER;
            return json(200,stmt('SELECT id,value FROM orders WHERE id<? ORDER BY id DESC LIMIT 50').all(before).map(fromRow));
          }
        }
        need(req.method==='POST','طريقة غير مدعومة.',405);
        if(!owner)limit(req,path==='/api/orders'?'create':'tracking',path==='/api/orders'?20:150);
        const data=await jsonBody(req,owner&&path==='/api/admin/items'?2200000:32000);
        if(owner&&path==='/api/admin/items')return json(200,transaction(()=>editProduct(data)));
        if(owner&&path==='/api/admin/orders')return json(200,transaction(()=>updateOrder(data,true)));
        if(path==='/api/orders')return json(201,transaction(()=>createOrder(data)));
        if(path==='/api/track')return json(200,receipt(fromRow(orderByTicket.get(ticket(data)))));
        if(path==='/api/decision')return json(200,transaction(()=>updateOrder(data,false)));
        need(false,'الصفحة غير موجودة.',404);
      }
      need(get,'طريقة غير مدعومة.',405);
      if(/^\/media\/[a-z0-9]+$/.test(path)){
        const image=stmt('SELECT mime,data FROM photos WHERE id=?').get(path.slice(7));
        need(image,'الصورة مش موجودة.',404);res.setHeader('Content-Type',image.mime);res.end(image.data);return
      }
      const name=path==='/'?'index.html':path==='/admin'?'admin.html':path.slice(1);
      const type=mime[extname(name)];
      need(type&&/^(?:p\/|fonts\/)?[\w-]+\.[a-z0-9]+$/i.test(name),'غير موجود.',404);
      const bytes=await readFile(join(root,name));
      if(/\.(webp|woff|svg)$/.test(name))res.setHeader('Cache-Control','public, max-age=86400');
      res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch(error){
      const status=error.status||(error.code==='ENOENT'?404:500);
      json(status,{error:error.status?error.message:status===404?'غير موجود.':'حصل خطأ أثناء تنفيذ الطلب.'});
    }
  });
  server.on('close',()=>db.close());return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
  const server=buildStore({dbPath:process.env.DB_PATH,adminKey:process.env.ADMIN_KEY,publicOrigin:process.env.PUBLIC_ORIGIN});
  server.listen(port,host,()=>console.log('Worfect Store listening on '+host+':'+port+' ('+((process.env.ADMIN_KEY||'').length>=24?'orders enabled':'preview mode')+')'));
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>server.close());
}
