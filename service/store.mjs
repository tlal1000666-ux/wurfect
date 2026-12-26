import { defaults, provinces, egyptPhone, forward, total, readToken, norm } from '../public/core.js';

const lower=v=>String(v??'').trim().toLowerCase();
const uuid=()=>crypto.randomUUID().replaceAll('-','');
const isID=s=>typeof s==='string'&&/^[a-z0-9]{1,40}$/.test(s);
const validContact=s=>/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
function requireThat(ok,message='راجعي البيانات المطلوبة.',status=400){
  if(!ok)throw Object.assign(new Error(message),{storeStatus:status});
}
function clean(v,max,required=true){
  const s=typeof v==='string'?v.trim():'';
  requireThat((!required||s.length>0)&&s.length<=max&&!/[\x00-\x08\x0b-\x1f]/.test(s));
  return s;
}
function price(v,zero=false){
  requireThat(Number.isSafeInteger(v)&&v>=(zero?0:1)&&v<100000000,'السعر أو الشحن غير صحيح.');
  return v;
}
const stale='التفاصيل اتغيّرت. حدّث الصفحة وراجعها قبل الحفظ.';
function settings(input,previous){
  requireThat(previous.rev===input.rev,stale,409);
  const s={rev:previous.rev+1};
  for(const name of ['enabled','pickup','delivery','showOld']){
    requireThat(typeof input[name]==='boolean');s[name]=input[name];
  }
  requireThat(s.pickup||s.delivery,'اختار وسيلة استلام واحدة على الأقل.');
  s.headline=clean(input.headline,45);s.subtitle=clean(input.subtitle,120);s.policy=clean(input.policy,700);
  s.phone=egyptPhone(input.phone);s.address=clean(input.address,260);s.email=lower(clean(input.email,160,false));
  requireThat(s.phone&&(!s.email||validContact(s.email)),'راجع رقم الموبايل والبريد.');
  s.facebook=clean(input.facebook,350,false);
  requireThat(!s.facebook||/^https:\/\/(?:(?:www|m)\.)?facebook\.com\/[^\s<>"]+$/i.test(s.facebook),'اكتب رابط فيسبوك كامل أو سيبه فاضي.');
  requireThat(Array.isArray(input.groups)&&input.groups.length>=previous.groups.length&&input.groups.length<=21);
  s.groups=input.groups.map((g,i)=>i?clean(g,32):'الكل');
  requireThat(new Set(s.groups.map(norm)).size===s.groups.length,'راجع أسماء الأقسام المكررة.');
  requireThat(Array.isArray(input.rates)&&input.rates.length===provinces.length);
  s.rates=input.rates.map(v=>v===null?null:price(v,true));
  return s;
}
function photoBytes(value){
  const m=typeof value==='string'&&/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  requireThat(m,'اختاري صورة WebP أو PNG أو JPG.');
  let b;
  try{b=Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0))}catch{requireThat(false,'تعذّرت قراءة الصورة.')}
  requireThat(b.length>12&&b.length<=1500000,'الحد الأقصى ١٫٥ ميجابايت للصورة.');
  const head=Array.from(b.slice(0,12),n=>n.toString(16).padStart(2,'0')).join('');
  const kind=head.startsWith('89504e470d0a1a0a')?'png':head.startsWith('ffd8ff')?'jpeg':
    head.startsWith('52494646')&&head.endsWith('57454250')?'webp':'';
  requireThat(kind===m[1],'ملف الصورة غير صالح.');
  return {mime:'image/'+kind,bytes:b};
}
async function jsonBody(request,max=32000){
  requireThat(request.headers.get('content-type')?.split(';')[0]==='application/json','تنسيق غير صالح.',415);
  requireThat(Number(request.headers.get('content-length')||0)<=max,'حجم البيانات كبير.',413);
  const reader=request.body?.getReader();requireThat(reader);
  const decoder=new TextDecoder();let size=0,text='';
  for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;requireThat(size<=max,'حجم البيانات كبير.',413);
    text+=decoder.decode(value,{stream:true});
  }
  let data;try{data=JSON.parse(text+decoder.decode())}catch{}
  requireThat(data&&typeof data==='object'&&!Array.isArray(data));return data;
}
const limits=new Map();
function throttle(who,group,limit){
  const now=Date.now(),key=group+'/'+who;
  if(limits.size>2000)for(const [k,v] of limits)if(v.until<now||limits.size>4000)limits.delete(k);
  let rec=limits.get(key);
  if(!rec||rec.until<now){rec={until:now+60000,count:0};limits.set(key,rec)}
  requireThat(++rec.count<=limit,'محاولات كتير. جرّبي كمان دقيقة.',429);
}
async function digest(input){
  requireThat(typeof input.ticket==='string'&&input.ticket&&readToken(input.ticket)===input.ticket,'رابط المتابعة غير صحيح.');
  return crypto.subtle.digest('SHA-256',new TextEncoder().encode(input.ticket));
}
function fromRow(row){
  requireThat(row,'الطلب مش موجود.',404);
  return {...JSON.parse(row.value),id:row.id};
}
function receipt(o){
  const {id,delivery,status,shipping,created,updated,rev}=o;
  const items=o.items.map(({id,name,qty,unit})=>({id,name,qty,unit}));
  return {id,items,delivery,status,shipping,created,updated,rev};
}
function adminOrder(o){
  const {change,tracked,...visible}=o;return visible;
}
const safeHeaders={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'};
const json=(data,status=200)=>Response.json(data,{status,headers:safeHeaders});
export const htmlHeaders={
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
};

// The hosted adapter supplies identity from the platform. Never accept an email from a request body.
export async function storeAPI(req,context){
  try{
    const {db,bucket,seed,identity,adminEmail,adminLogin,localAuth,origin,client}=context;
    const url=new URL(req.url), path=url.pathname, get=req.method==='GET', post=req.method==='POST';
    const sql=(query,...params)=>params.length?db.prepare(query).bind(...params):db.prepare(query);
    const first=(...a)=>sql(...a).first();
    const all=async(...a)=>(await sql(...a).all()).results;
    const local=typeof localAuth==='function';
    const active=local?context.enabled===true:validContact(lower(adminEmail))&&!!lower(adminLogin);
    const owner=active&&!local&&!!identity?.userId&&lower(identity.email)===lower(adminEmail);
    const securePath=path.startsWith('/api/admin/');
    const reqOrigin=req.headers.get('origin');
    requireThat(!reqOrigin||reqOrigin===(origin||url.origin),'الطلب من مصدر غير متاح.',403);
    requireThat(!['cross-site','same-site'].includes(req.headers.get('sec-fetch-site'))||(!post&&!securePath),'الطلب من مصدر غير متاح.',403);
    requireThat(get||post,'طريقة غير مدعومة.',405);
    if(path==='/api/access'&&get){
      if(local)return json({kind:'local',configured:active});
      return json({kind:'hosted',configured:active,signedIn:!!identity?.userId,eligible:!!owner});
    }
    if(securePath){
      const alias=req.headers.get('x-store-login');
      const approved=active&&(local?localAuth(req):owner&&lower(alias)===lower(adminLogin));
      if(!approved){throttle(client,'admin',15);requireThat(false,'الدخول متاح لحساب الإدارة المخصّص فقط. راجع الحساب واسم الدخول.',401)}
      if(!local){
        // Bind the authenticated principal only after both the owner email and internal login match.
        const pinned=await first('SELECT value FROM profile WHERE name=?','operator');
        const uid=identity.userId;
        if(!pinned&&post&&path==='/api/admin/enter'){
          await sql('INSERT INTO profile (name,value) VALUES (?,?) ON CONFLICT(name) DO NOTHING','operator',uid).run();
        }
        const record=pinned||await first('SELECT value FROM profile WHERE name=?','operator');
        requireThat(record?.value===uid,'سجّل الدخول بحساب الإدارة المرتبط بالمتجر.',403);
      }
      if(path==='/api/admin/enter'&&post){await jsonBody(req);return json({ok:true})}
    }
    async function readSettings(){
      const row=await first('SELECT value FROM profile WHERE name=?','shop');
      return row?{...defaults,...JSON.parse(row.value)}:defaults;
    }
    async function products(){
      const map=new Map(seed.map(p=>[p.id,p]));
      for(const row of await all('SELECT value FROM goods ORDER BY rowid')){
        const p=JSON.parse(row.value);map.set(p.id,p);
      }
      return [...map.values()];
    }
    async function product(id){
      const row=await first('SELECT value FROM goods WHERE id=?',id);
      return row?JSON.parse(row.value):seed.find(p=>p.id===id);
    }
    if(get&&path==='/api/catalog'){
      const [s,goods]=await Promise.all([readSettings(),products()]);
      const items=goods.filter(p=>!p.hidden).map(({objectKey,rev,hidden,...p})=>({...p,sold:!!p.sold||p.stock===0,old:s.showOld?p.old:null}));
      return json({items,settings:s,ordering:active&&s.enabled});
    }
    if(get&&path.startsWith('/api/media/')){
      const id=path.slice('/api/media/'.length);requireThat(isID(id),'الصورة مش موجودة.',404);
      const p=await product(id);
      requireThat(p?.photo,'الصورة مش موجودة.',404);
      const photo=await bucket.get(p.objectKey||id);
      requireThat(photo&&['image/jpeg','image/webp','image/png'].includes(photo.httpMetadata.contentType),'الصورة مش موجودة.',404);
      return new Response(photo.body,{headers:{...safeHeaders,'Content-Type':photo.httpMetadata.contentType,'Cache-Control':'private, max-age=1800'}});
    }
    if(get&&path==='/api/admin/items'){
      return json((await products()).map(({objectKey,...p})=>p));
    }
    if(get&&path==='/api/admin/orders'){
      const before=Number(url.searchParams.get('before'))||Number.MAX_SAFE_INTEGER;
      requireThat(Number.isSafeInteger(before)&&before>0);
      const rows=await all('SELECT id,value FROM orders WHERE id<? ORDER BY id DESC LIMIT 50',before);
      return json(rows.map(r=>adminOrder(fromRow(r))));
    }
    if(get&&path==='/api/admin/summary'){
      const [s,counts,goods]=await Promise.all([readSettings(),all("SELECT json_extract(value,'$.status') AS stage,count(*) AS n, sum(ifnull(json_extract(value,'$.amount'),0)) AS amount FROM orders GROUP BY stage"),products()]);
      const states=Object.fromEntries(counts.map(r=>[r.stage,r.n]));
      return json({settings:s,states,revenue:counts.find(r=>r.stage==='done')?.amount||0,
        listed:goods.filter(p=>!p.hidden).length,unpriced:goods.filter(p=>!p.hidden&&p.price==null).length,
        low:goods.filter(p=>!p.hidden&&(p.sold||p.stock!=null&&p.stock<=3)).length});
    }
    requireThat(post,'الصفحة غير موجودة.',404);
    if(!securePath)throttle(client,path==='/api/orders'?'order':'track',path==='/api/orders'?14:150);
    const data=await jsonBody(req,path==='/api/admin/items'?2200000:32000);
    if(path==='/api/admin/settings'){
      const current=await readSettings(),next=settings(data,current);
      const r=current.rev?await sql("UPDATE profile SET value=? WHERE name='shop' AND json_extract(value,'$.rev')=?",JSON.stringify(next),current.rev).run():
        await sql("INSERT INTO profile(name,value) VALUES('shop',?) ON CONFLICT(name) DO NOTHING",JSON.stringify(next)).run();
      requireThat(r.meta.changes===1,stale,409);return json(next);
    }
    if(path==='/api/admin/items'){
      const id=data.id??('x'+uuid().slice(0,12));
      requireThat(isID(id));
      const prior=await product(id);
      requireThat(!data.id||prior,'المنتج مش موجود.',404);
      requireThat((prior?.rev||0)===data.rev,stale,409);
      const s=await readSettings();
      requireThat(Number.isInteger(data.cat)&&data.cat>0&&data.cat<s.groups.length);
      const stock=data.stock===undefined?prior?.stock??null:data.stock;
      requireThat(stock===null||Number.isSafeInteger(stock)&&stock>=0&&stock<=999999,'اكتب عدد قطع صحيح.');
      const p={...prior,id,name:clean(data.name,100),desc:clean(data.desc,800,false),cat:data.cat,price:data.price===null?null:price(data.price),stock,hidden:data.hidden===true,sold:data.sold===true,rev:data.rev+1};
      requireThat(prior||data.image,'اختار صورة للمنتج الجديد.');
      if(data.image){
        const img=photoBytes(data.image);p.objectKey='items/'+id+'/'+uuid();p.photo=p.rev;
        await bucket.put(p.objectKey,img.bytes,{httpMetadata:{contentType:img.mime}});
      }
      const saved=data.rev?await sql("UPDATE goods SET value=? WHERE id=? AND json_extract(value,'$.rev')=?",JSON.stringify(p),id,data.rev).run():
        await sql('INSERT INTO goods(id,value) VALUES(?,?) ON CONFLICT(id) DO NOTHING',id,JSON.stringify(p)).run();
      if(saved.meta.changes!==1){
        if(data.image)await bucket.delete(p.objectKey).catch(()=>{});
        requireThat(false,stale,409);
      }
      if(data.image&&prior?.objectKey)await bucket.delete(prior.objectKey).catch(()=>{});
      const {objectKey,...visible}=p;
      return json(visible);
    }
    if(path==='/api/orders'){
      const key=await digest(data);
      const existing=await first('SELECT id,value FROM orders WHERE digest=?',key);
      if(existing)return json(receipt(fromRow(existing)),201);
      const s=await readSettings();
      requireThat(active&&s.enabled,'استقبال الطلبات متوقف مؤقتًا.',503);
      const name=clean(data.name,90),phone=egyptPhone(data.phone),delivery=data.delivery;
      requireThat(name.length>=2&&phone,'راجعي الاسم ورقم الموبايل المصري.');
      requireThat(['pickup','delivery'].includes(delivery)&&s[delivery],'الطريقة دي غير متاحة حاليًا.');
      const address=delivery==='delivery'?clean(data.address,360):'';
      requireThat(!address||address.length>=6,'اكتبي عنوان التوصيل بالتفصيل.');
      const province=delivery==='delivery'?clean(data.province,36,false):'';
      requireThat(!province||provinces.includes(province),'اختاري محافظة من القائمة.');
      requireThat(Array.isArray(data.items)&&data.items.length&&data.items.length<=150,'راجعي السلة.');
      const map=new Map((await products()).map(p=>[p.id,p])),seen=new Set();
      const items=data.items.map(line=>{
        const p=map.get(line?.id);
        requireThat(p&&!p.hidden&&!p.sold&&!seen.has(p.id),'منتج في السلة اتغير أو مش متاح. راجعي السلة.',409);
        requireThat(Number.isInteger(line.qty)&&line.qty>=1&&line.qty<=99);
        requireThat(p.stock==null||line.qty<=p.stock,'الكمية المطلوبة مش متاحة حاليًا.',409);
        seen.add(p.id);
        return {id:p.id,name:p.name,qty:line.qty,unit:null,suggested:p.price??null};
      });
      const now=new Date().toISOString();
      const order={name,phone,province,address,note:clean(data.note,350,false),delivery,items,status:'new',shipping:null,
        suggestedShipping:delivery==='pickup'?0:s.rates[provinces.indexOf(province)]??null,created:now,updated:now,rev:1};
      await sql('INSERT INTO orders (digest,value) VALUES (?,?) ON CONFLICT(digest) DO NOTHING',key,JSON.stringify(order)).run();
      return json(receipt(fromRow(await first('SELECT id,value FROM orders WHERE digest=?',key))),201);
    }
    if(path==='/api/track')return json(receipt(fromRow(await first('SELECT id,value FROM orders WHERE digest=?',await digest(data)))));
    if(path==='/api/admin/orders'||path==='/api/decision'){
      if(securePath)requireThat(Number.isSafeInteger(data.id)&&data.id>0);
      const o=fromRow(securePath?await first('SELECT id,value FROM orders WHERE id=?',data.id):
        await first('SELECT id,value FROM orders WHERE digest=?',await digest(data)));
      requireThat(o.rev===data.rev,stale,409);
      const op=data.action,pending=['new','quote'].includes(o.status);
      const changes=[];
      if(securePath&&op==='quote'&&pending){
        requireThat(Array.isArray(data.units)&&data.units.length===o.items.length);
        o.items.forEach((p,i)=>{p.unit=price(data.units[i])});
        o.shipping=o.delivery==='pickup'?0:price(data.shipping,true);
        o.status='quote';o.amount=total(o);
      }else if(!securePath&&op==='confirm'&&o.status==='quote'){
        const map=new Map((await products()).map(p=>[p.id,p]));
        o.tracked=[];
        for(const item of o.items){
          const p=map.get(item.id);
          requireThat(p&&!p.sold&&!p.hidden&&(p.stock==null||p.stock>=item.qty),'الكمية اتغيّرت. تواصلي مع المتجر قبل التأكيد.',409);
          if(p.stock!=null)o.tracked.push(p.id);
          changes.push({id:p.id,rev:p.rev||0,qty:p.stock==null?null:p.stock-item.qty});
        }
        o.status='confirmed';
      }else if(op==='cancel'&&(pending||securePath&&['confirmed','preparing','ready','sent'].includes(o.status))){
        if(!pending){
          const map=new Map((await products()).map(p=>[p.id,p]));
          for(const item of o.items){
            const p=map.get(item.id);
            if(p?.stock!=null&&o.tracked?.includes(item.id))changes.push({id:p.id,rev:p.rev,qty:p.stock+item.qty});
          }
        }
        o.status='cancelled';
      }else if(securePath&&op==='advance'&&forward(o.status,o.delivery)){
        o.status=forward(o.status,o.delivery);
      }else requireThat(false,'الخطوة دي مش متاحة في حالة الطلب الحالية.',409);
      o.updated=new Date().toISOString();o.rev++;o.change=uuid();
      const rows=JSON.stringify(changes);
      // Only the winning revision may move inventory. Both statements commit in one transaction.
      const saving=sql("UPDATE orders SET value=? WHERE id=? AND json_extract(value,'$.rev')=? AND NOT EXISTS (SELECT 1 FROM json_each(?) j LEFT JOIN goods g ON g.id=json_extract(j.value,'$.id') WHERE ifnull(json_extract(g.value,'$.rev'),0)<>json_extract(j.value,'$.rev'))",
        JSON.stringify(o),o.id,data.rev,rows);
      const batch=[saving];
      if(changes.length)batch.push(sql("UPDATE goods AS g SET value=json_set(g.value,'$.stock',json_extract(j.value,'$.qty'),'$.rev',json_extract(g.value,'$.rev')+1) FROM json_each(?) AS j WHERE g.id=json_extract(j.value,'$.id') AND json_extract(j.value,'$.qty') IS NOT NULL AND EXISTS(SELECT 1 FROM orders WHERE id=? AND json_extract(value,'$.change')=?)",rows,o.id,o.change));
      const results=await db.batch(batch);
      requireThat(results[0].meta.changes===1,stale,409);
      return json(securePath?adminOrder(o):receipt(o));
    }
    requireThat(false,'الصفحة غير موجودة.',404);
  }catch(e){
    return json({error:e.storeStatus?e.message:'تعذّر تنفيذ الطلب. حاولي مرة تانية.'},e.storeStatus||500);
  }
}
