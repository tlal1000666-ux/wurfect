import {checkNewPassword,storeKey,freshSalt} from './manager-key.js';
import {categories, provinces, digits, norm, code, labels, orderNumber, escapeHTML as esc, egp, piastres, forward, total, photo,matchProduct} from './core.js';
import {icon} from './icons.js';
const $=q=>document.querySelector(q), dialog=$('dialog'), tabs=['orders','items','shipping','settings'];
let key='',login='',access=null,tab='orders',rows=[],hasMore=false,sequence=0,editing=null,summary=null;
let unlocked=false,loaded=false,selectedRows=[];
$('.lock').innerHTML=icon('LockKeyhole',25);
$('#close').innerHTML=icon('X');
$('#close').onclick=()=>dialog.close();
$('#reload').insertAdjacentHTML('afterbegin',icon('RefreshCw',17));
$('#new').insertAdjacentHTML('afterbegin',icon('Plus',17));
$('#toolbar .select').insertAdjacentHTML('beforeend',icon('ChevronDown',16));
$('#toolbar .search').insertAdjacentHTML('afterbegin',icon('Search',19));
tabs.forEach((id,i)=>$('#'+id).insertAdjacentHTML('afterbegin',icon(['ShoppingBag','Package','Truck','Store'][i],18)));
function notice(message,error=false){
  const e=$('#notice');e.hidden=!message;e.className=error?'error':'note';e.textContent=message;
}
function warn(message){
  $('#loginError').hidden=!message;$('#loginError').textContent=message;
}
async function api(route,params){
  const headers={'Content-Type':'application/json','X-Store-Login':login};
  if(key)headers.Authorization='Bearer '+key;
  const res=await fetch('/api/admin/'+route,{headers,credentials:'omit',cache:'no-store',method:params?'POST':'GET',body:params?JSON.stringify(params):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data){
    if((res.status===403||res.status===401)&&unlocked){leave();inspect()}
    throw Object.assign(Error(data?.error||'تعذّر الاتصال بالمتجر.'),{status:res.status});
  }
  return data;
}
let timer,lastUse=0;
const lockDelay=20*60*1000;
function resetClock(){
  if(!unlocked)return;
  const now=Date.now();
  if(lastUse&&now-lastUse>=lockDelay){lock();return}
  lastUse=now;
  clearTimeout(timer);timer=setTimeout(lock,lockDelay);
}
function lock(){
  leave();inspect('تم قفل الإدارة بعد فترة من عدم الاستخدام. سجّل الدخول تاني.');
}
for(const event of ['keydown','pointerdown','scroll'])window.addEventListener(event,resetClock,{passive:true,capture:true});
document.addEventListener('visibilitychange',()=>{
  if(unlocked&&!document.hidden&&Date.now()-lastUse>=lockDelay)lock();
});
async function inspect(message=''){
  warn('');$('#retry').hidden=true;$('#login').hidden=true;
  const intro=$('#intro'),form=$('#login'),fields=form.elements;
  try{
    const r=await fetch('/api/access',{cache:'no-store',credentials:'omit'});
    if(!r.ok)throw Error();
    access=await r.json();
    if(!access.configured){intro.textContent='الإدارة لسه محتاجة إعداد على الخادم.';return}
    const local=access.kind==='local',setup=access.setup===true;
    if(!local&&access.kind!=='manager')throw Error();
    if(setup&&access.expired){
      intro.textContent='انتهت صلاحية كود التفعيل. اطلب كود جديد من مالك الاستضافة.';
      $('#retry').hidden=false;return;
    }
    $('#activation').hidden=$('#repeat').hidden=$('#rule').hidden=!setup;
    fields.code.disabled=fields.repeat.disabled=!setup;
    fields.code.required=fields.repeat.required=setup;
    fields.username.required=!local;
    fields.secret.autocomplete=setup?'new-password':'current-password';
    $('#passwordTitle').textContent=local?'مفتاح الإدارة المحلي':setup?'كلمة السر الجديدة':'كلمة السر';
    form.querySelector('button').textContent=setup?'تفعيل الإدارة والدخول':'دخول';
    intro.textContent=message||(setup?'أول مرة بس، استخدم كود التفعيل الخاص بالمتجر واختار كلمة السر.':
      local?'أدخل مفتاح الإدارة المحلي واسم الدخول لو مفعّل.':'ادخل باسم الإدارة وكلمة السر الخاصة بالمتجر.');
    $('#login').hidden=false;
  }catch{intro.textContent='تعذّر الاتصال بالمتجر. جرّب تاني.';$('#retry').hidden=false}
}
function leave(){
  clearTimeout(timer);lastUse=0;unlocked=false;key='';login='';sequence++;rows=[];selectedRows=[];summary=null;editing=null;loaded=false;
  for(const s of ['#rows','#metrics','#state','#edit'])$(s).replaceChildren();
  dialog.close();$('#security').close();$('#newPassword').reset();
  $('#query').value='';$('#panel').hidden=$('#logout').hidden=$('#changeKey').hidden=true;
  $('#entry').hidden=false;$('#login').reset();warn('');notice('');
}
$('#logout').onclick=()=>{leave();inspect('سجّلت الخروج من الإدارة.')};
window.addEventListener('pagehide',leave);
window.addEventListener('pageshow',e=>{if(e.persisted)inspect()});
$('#retry').onclick=()=>inspect();
$('#login').onsubmit=async e=>{
  e.preventDefault();warn('');
  const form=e.target,fields=form.elements,button=form.querySelector('button');
  if(button.disabled)return;
  button.disabled=true;
  const setup=access.setup===true,local=access.kind==='local';
  let activated=false;
  login=fields.username.value.trim().toLowerCase();
  try{
    if(!/^[\x21-\x7e]*$/.test(login)||(!local&&!login))throw Error('اكتب اسم الدخول بالحروف الإنجليزية.');
    if(setup)checkNewPassword(fields.secret.value,fields.repeat.value);
    const salt=setup?freshSalt():access.salt;
    key=local?fields.secret.value.trim():await storeKey(fields.secret.value,salt);
    if(setup){
      await api('activate',{salt,code:fields.code.value.trim()});
      activated=true;access={...access,setup:false,salt};
    }else await api('enter',{});
    await reload('orders');
    if(!summary)return;
    unlocked=true;form.reset();$('#entry').hidden=true;$('#panel').hidden=$('#logout').hidden=false;
    $('#changeKey').hidden=local;resetClock();
    if(activated)notice('تم التفعيل. استخدم اسم الدخول وكلمة السر بس من المرة الجاية.');
  }catch(ex){
    key='';login='';
    if(activated){form.reset();await inspect('اتحفظت كلمة السر. ادخل بيها دلوقتي.')}
    else if(ex.status===409){form.reset();await inspect()}
    else warn(ex.message);
  }finally{button.disabled=false}
};
const security=$('#security');
$('#changeKey').onclick=()=>{
  $('#passwordError').hidden=true;$('#newPassword').reset();security.showModal();
};
$('#closeSecurity').onclick=()=>security.close();
security.addEventListener('close',()=>$('#newPassword').reset());
$('#newPassword').onsubmit=async e=>{
  e.preventDefault();
  const f=e.target,fields=f.elements,button=f.querySelector('button'),problem=$('#passwordError');
  if(!unlocked||button.disabled)return;
  problem.hidden=true;button.disabled=true;
  try{
    checkNewPassword(fields.next.value,fields.repeat.value);
    const current=await storeKey(fields.current.value,access.salt);
    if(current!==key)throw Error('كلمة السر الحالية غير صحيحة.');
    if(fields.next.value.normalize('NFC')===fields.current.value.normalize('NFC'))throw Error('اختار كلمة سر مختلفة.');
    const salt=freshSalt(),credential=await storeKey(fields.next.value,salt);
    if(!security.open||!unlocked||current!==key)return;
    await api('password',{salt,credential});
    leave();await inspect('تم تغيير كلمة السر. سجّل الدخول بالكلمة الجديدة.');
  }catch(err){problem.textContent=err.message;problem.hidden=false}
  finally{button.disabled=false}
};
function metrics(data){
  const s=data.states,open=['confirmed','preparing','ready','sent'].reduce((n,k)=>n+(s[k]||0),0);
  const metric=(title,num,detail,kind,view)=>'<button class="metric" data-tab="'+kind+'" data-view="'+view+'"><span>'+title+'</span><b>'+num+'</b><small>'+detail+'</small></button>';
  $('#metrics').innerHTML=metric('بانتظار التسعير',s.new||0,(s.quote||0)+' بانتظار موافقة العميل','orders','new')+
    metric('طلبات قيد التنفيذ',open,(s.done||0)+' تم تسليمها','orders','active')+
    metric('إجمالي المُسلّم',egp(data.revenue),'شامل رسوم الشحن','orders','done')+
    metric('منتجات ظاهرة',data.listed,data.unpriced+' بدون سعر حالي','items','unpriced');
  $('#state').textContent=(data.settings.enabled?'الطلبات مفتوحة':'الطلبات متوقفة')+' · '+data.low+' بمخزون منخفض أو غير متاح';
}
function applySummary(data){
  summary=data;categories.splice(0,categories.length,...data.settings.groups);metrics(data);
}
async function refreshMetrics(){
  const value=await api('summary');if(unlocked)applySummary(value);
}
const itemFilters={all:'كل المنتجات',listed:'ظاهرة',hidden:'مخفية',unpriced:'بدون سعر حالي',low:'مخزون منخفض',sold:'غير متاحة'};
const orderFilters={all:'كل الطلبات',active:'قيد التنفيذ',...labels};
const views={all:()=>true,listed:p=>!p.hidden,hidden:p=>p.hidden,unpriced:p=>!p.hidden&&p.price==null,low:p=>!p.hidden&&(p.sold||p.stock!=null&&p.stock<=3),sold:p=>p.sold||p.stock===0};
async function reload(t=tab,more=false,view=''){
  const seq=++sequence,listing=['orders','items'].includes(t);
  const [data,list]=await Promise.all([api('summary'),listing?api(t+(more?'?before='+rows.at(-1).id:'')):[]]);
  if(seq!==sequence)return;
  const switched=t!==tab||!loaded,filter=switched?'all':$('#filter').value;
  if(switched||view)$('#query').value='';
  loaded=true;applySummary(data);
  tab=t;rows=more?[...rows,...list]:list;hasMore=t==='orders'&&list.length===50;
  $('#query').placeholder=tab==='items'?'اسم المنتج أو الكود':'رقم الطلب أو الاسم أو الموبايل';
  $('#new').hidden=tab!=='items';$('#export').hidden=tab!=='orders';
  $('#toolbar').hidden=!listing;$('#older').hidden=!hasMore;
  for(const name of tabs){
    $('#'+name).classList.toggle('active',name===tab);$('#'+name).setAttribute('aria-pressed',String(name===tab));
  }
  notice('');
  if(!listing)return preferences(data.settings);
  const options=t==='orders'?orderFilters:itemFilters;
  $('#filter').innerHTML=Object.entries(options).map(([value,text])=>'<option value="'+value+'">'+esc(text)+'</option>').join('');
  $('#filter').value=view||filter||'all';draw();
}
const moneyField=(name,label,value='',required=true)=>'<label class="short">'+label+'<input type="text" inputmode="decimal" dir="ltr" name="'+name+'" autocomplete="off" value="'+esc(value)+'" '+(required?'required':'')+'></label>';
const shopItem=p=>'<div class="stock"><img loading="lazy" alt="" src="'+esc(photo(p))+'"><div class="flex1"><small>'+code(p.id)+' · '+categories[p.cat]+'</small><b>'+esc(p.name)+'</b><div><span>'+(p.hidden?'مخفي · ':'')+(p.sold||p.stock===0?'غير متاح':p.price!=null?egp(p.price):p.old!=null?'سابقًا '+egp(p.old*100):'عند التأكيد')+(p.stock!=null?' · '+p.stock+' قطعة':'')+'</span></div></div><button class="secondary sm" data-edit="'+p.id+'">تعديل</button></div>';
function orderCard(o){
  const editable=['new','quote'].includes(o.status),next=forward(o.status,o.delivery);
  const contact='<b>'+esc(o.name)+'</b> · <a class="link" href="tel:'+o.phone+'"><bdi>'+o.phone+'</bdi></a>';
  const items=o.items.map((p,i)=>'<div class="pair"><span>'+esc(p.name)+' × '+p.qty+'<small>'+code(p.id)+'</small></span>'+
    (editable?moneyField('unit'+i,'سعر الوحدة',(p.unit??p.suggested)!=null?(p.unit??p.suggested)/100:''):p.unit===null?'—':egp(p.unit*p.qty))+'</div>').join('');
  const ship=o.delivery==='pickup'?'<span>استلام من المحل · بلا شحن</span>':editable?moneyField('shipping','تكلفة الشحن',(o.shipping??o.suggestedShipping)==null?'':(o.shipping??o.suggestedShipping)/100):'التوصيل '+(o.shipping===null?'—':egp(o.shipping));
  const actions=editable?'<button class="primary sm" value="quote">'+(o.status==='new'?'إرسال السعر للمتابعة':'تحديث السعر للموافقة')+'</button><button class="link" value="cancel" formnovalidate>إلغاء الطلب</button>':next?'<button class="primary sm" value="advance">تغيير الحالة إلى «'+labels[next]+'»</button><button class="link" value="cancel" formnovalidate>إلغاء الطلب</button>':'';
  return '<form class="orderBox stack" data-id="'+o.id+'"><div class="row wrap orderTitle"><bdi>'+orderNumber(o.id)+'</bdi><b class="statusText '+o.status+'">'+labels[o.status]+'</b></div><small>'+new Date(o.created).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small><p>'+contact+'</p>'+
    (o.address?'<p>العنوان · '+(o.province?esc(o.province)+'، ':'')+esc(o.address)+'</p>':'')+(o.note?'<p>ملاحظة · '+esc(o.note)+'</p>':'')+
    items+ship+'<div class="row total">الإجمالي<strong data-total>'+(o.shipping===null?'بانتظار التسعير':egp(total(o)))+'</strong></div><div class="row wrap">'+actions+'</div><div role="alert" class="error" hidden></div></form>';
}

function draw(){
  const q=norm($('#query').value),goods=tab==='items',view=$('#filter').value;
  const visible=rows.filter(r=>{
    if(goods&&!views[view]?.(r))return false;
    if(!goods&&view!=='all'&&!(view==='active'?['confirmed','preparing','sent','ready'].includes(r.status):r.status===view))return false;
    return !q||(goods?matchProduct(r,q):norm([orderNumber(r.id),r.id,r.name,r.province,r.phone,labels[r.status]].join(' ')).includes(q));
  });
  selectedRows=visible;
  $('#rows').innerHTML=(hasMore?'<small>البحث والتصدير بيشملوا الطلبات المحمّلة فقط. حمّل طلبات أقدم لعرض المزيد.</small>':'')+
    (visible.length?visible.map(goods?shopItem:orderCard).join(''):'<div class="empty">'+icon(goods?'Search':'Package')+'<p>'+(q||view!=='all'?'مفيش نتائج مطابقة.':goods?'لسه مفيش منتجات.':'لسه مفيش طلبات. الطلبات الجديدة هتظهر هنا.')+'</p></div>');
  $('#older').hidden=!hasMore;$('#export').disabled=!visible.length;
}
for(const id of ['reload',...tabs,'older'])$('#'+id).onclick=()=>reload(tabs.includes(id)?id:tab,id==='older').catch(e=>notice(e.message,true));
$('#metrics').onclick=e=>{
  const b=e.target.closest('[data-tab]');if(b)reload(b.dataset.tab,false,b.dataset.view).catch(e=>notice(e.message,true));
};
$('#query').oninput=draw;$('#filter').onchange=draw;
$('#export').onclick=()=>{
  if(!selectedRows.length||tab!=='orders')return;
  if(!confirm('تصدير '+selectedRows.length+' طلب بالاسم والتليفون والعنوان؟ احتفظ بالملف في مكان خاص.'))return;
  const safe=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};
  const csv=[['الطلب','التاريخ','العميل','الهاتف','المحافظة','العنوان','المنتجات','الحالة','الشحن بالجنيه','الإجمالي بالجنيه','ملاحظات'],...selectedRows.map(o=>[
    orderNumber(o.id),o.created,o.name,o.phone,o.province,o.address,o.items.map(p=>p.name+' × '+p.qty).join('، '),labels[o.status],o.shipping==null?'':o.shipping/100,o.shipping==null?'':total(o)/100,o.note
  ])].map(r=>r.map(safe).join(',')).join('\r\n');
  const a=document.createElement('a');a.download='Worfect-orders-'+new Date().toISOString().slice(0,10)+'.csv';
  a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
function amounts(form,o){
  const units=o.items.map((p,i)=>piastres(form.elements['unit'+i].value));
  const shipping=o.delivery==='pickup'?0:piastres(form.elements.shipping.value);
  const ok=units.every(n=>n>0)&&shipping!==null;
  return {units,shipping,ok,amount:ok?o.items.reduce((sum,row,i)=>sum+units[i]*row.qty,shipping):null};
}
$('#rows').oninput=e=>{
  const f=e.target.form;if(!f?.dataset.id)return;
  const o=rows.find(r=>r.id===Number(f.dataset.id));const a=amounts(f,o);
  f.querySelector('[data-total]').textContent=a.ok?egp(a.amount):'كمّل الأسعار';
};
$('#rows').onsubmit=async e=>{
  e.preventDefault();
  if(e.target.id==='preferences')return savePreferences(e.target);
  const form=e.target,o=rows.find(r=>r.id===Number(form.dataset.id)),action=e.submitter?.value;
  const error=form.querySelector('.error');error.hidden=true;
  if(!action||form.dataset.busy)return;
  if(action==='cancel'&&!confirm('إلغاء الطلب '+orderNumber(o.id)+'؟'))return;
  if(action==='advance'&&!confirm('تأكيد تغيير الحالة إلى «'+labels[forward(o.status,o.delivery)]+'»؟'))return;
  try{
    form.dataset.busy='yes';
    const payload={id:o.id,rev:o.rev,action};
    if(action==='quote'){
      const a=amounts(form,o);if(!a.ok)throw Error('راجع الأسعار والشحن. اكتب ٠ لو الشحن مجاني.');
      if(!confirm('إرسال تسعيرة نهائية بقيمة '+egp(a.amount)+'؟'))return;
      Object.assign(payload,{units:a.units,shipping:a.shipping});
    }
    const updated=await api('orders',payload);
    if(tab==='orders'&&form.isConnected){Object.assign(o,updated);draw();refreshMetrics().catch(e=>notice(e.message,true))}
  }catch(ex){error.hidden=false;error.textContent=ex.message}
  finally{delete form.dataset.busy}
};
function edit(p){
  editing=p;
  $('#editorTitle').textContent=p?'تعديل المنتج':'منتج جديد';
  const image='<img alt="" class="sample" '+(p?'src="'+esc(photo(p))+'"':'hidden')+'>';
  $('#edit').innerHTML=image+'<label>اسم المنتج<input name="name" value="'+esc(p?.name)+'" maxlength="100" required></label>'+
    '<label class="field">القسم<div class="select"><select name="cat">'+categories.map((s,i)=>i?'<option value="'+i+'" '+(i===p?.cat?'selected':'')+'>'+s+'</option>':'').join('')+'</select>'+icon('ChevronDown',15)+'</div></label>'+
    '<label>الوصف<textarea name="desc" maxlength="800">'+esc(p?.desc)+'</textarea></label>'+
    '<label>السعر الحالي بالجنيه (اختياري)<input name="price" inputmode="decimal" value="'+(p?.price!=null?p.price/100:'')+'"></label>'+
    '<small>ترك السعر فاضي بيعرض السعر السابق لو موجود، أو «السعر عند التأكيد».</small>'+
    '<label>صورة المنتج<input type="file" accept="image/png,image/jpeg,image/webp" name="image" '+(p?'':'required')+'></label>'+
    '<small>صورة JPG أو PNG أو WebP بحد أقصى ١٫٥ ميجابايت.</small>'+
    '<label>عدد القطع المتاحة<input type="text" inputmode="numeric" name="stock" dir="ltr" maxlength="6" value="'+(p?.stock??'')+'"></label><small>سيبه فاضي لإدارة التوفّر يدويًا. المخزون بيتخصم عند تأكيد العميل، وصفر بيوقف البيع.</small>'+
    '<label class="check"><input type="checkbox" name="sold" '+(p?.sold?'checked':'')+'>غير متاح حاليًا</label>'+
    '<label class="check"><input type="checkbox" name="hidden" '+(p?.hidden?'checked':'')+'>إخفاء من الكتالوج</label>'+
    '<div id="editError" class="error" hidden role="alert"></div><button class="primary" type="submit">حفظ المنتج</button>';
  const file=$('#edit').elements.image;
  file.onchange=()=>{const img=file.files[0];if(img&&img.size<=1500000){const pic=$('#edit .sample');const reader=new FileReader();reader.onload=()=>{pic.src=reader.result;pic.hidden=false};reader.readAsDataURL(img)}};
  dialog.showModal();
}
$('#new').onclick=()=>edit(null);
$('#rows').onclick=e=>{const id=e.target.closest('[data-edit]')?.dataset.edit;if(id)edit(rows.find(p=>p.id===id))};
$('#edit').onsubmit=async e=>{
  e.preventDefault();
  const f=e.target,fields=new FormData(f),price=fields.get('price').trim(),image=fields.get('image');
  const msg=$('#editError');msg.hidden=true;
  const submit=f.querySelector('[type=submit]');submit.disabled=true;
  try{
    const data={id:editing?.id,rev:editing?.rev||0,name:fields.get('name'),desc:fields.get('desc'),cat:Number(fields.get('cat')),price:price?piastres(price):null,hidden:fields.has('hidden'),sold:fields.has('sold')};
    const stock=digits(fields.get('stock')).trim();
    if(stock&&!/^\d{1,6}$/.test(stock))throw Error('اكتب عدد القطع بالأرقام.');
    data.stock=stock?Number(stock):null;
    if(price&&!(data.price>0))throw Error('اكتبي سعر صحيح أكبر من صفر.');
    if(image?.size>1500000)throw Error('حجم الصورة كبير.');
    if(image?.size)data.image=await new Promise((resolve,reject)=>{const file=new FileReader();file.onload=()=>resolve(file.result);file.onerror=()=>reject(Error('تعذّر قراءة الصورة.'));file.readAsDataURL(image)});
    await api('items',data);if(!unlocked)return;$('#query').value='';await reload('items',false,'all');dialog.close();notice('اتحفظ المنتج.');
  }catch(ex){msg.textContent=ex.message;msg.hidden=false}finally{submit.disabled=false}
};

const checkbox=(s,name,label)=>'<label class="check"><input type="checkbox" name="'+name+'" '+(s[name]?'checked':'')+'>'+label+'</label>';
const textField=(name,label,value,max,extra='required')=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" maxlength="'+max+'" '+extra+'></label>';
function preferences(s){
  const shipping=tab==='shipping';
  const block=shipping?
    '<h2>طرق الاستلام</h2><div class="fields">'+checkbox(s,'delivery','توصيل للعنوان')+checkbox(s,'pickup','استلام من المتجر بدون رسوم')+'</div>'+
    '<h3 class="rule">تكلفة التوصيل بالجنيه</h3><p class="note">السعر بيظهر للعميل حسب المحافظة. سيب الخانة فاضية لو هتحدد التكلفة بعد مراجعة الطلب. اكتب صفر للتوصيل المجاني.</p>'+
    '<div class="fields rates">'+provinces.map((p,i)=>moneyField('rate'+i,p,s.rates[i]==null?'':s.rates[i]/100,false)).join('')+'</div>':
    '<h2>واجهة المتجر</h2><div class="fields">'+checkbox(s,'enabled','استقبال طلبات جديدة')+checkbox(s,'showOld','عرض الأسعار القديمة مع التنبيه')+'</div>'+
    textField('headline','عنوان الغلاف',s.headline,45)+textField('subtitle','النص تحت العنوان',s.subtitle,120)+
    '<h3 class="rule">بيانات التواصل الظاهرة للعملاء</h3><div class="fields">'+
    textField('phone','موبايل المتجر',s.phone,20,'dir="ltr" type="tel" required')+
    textField('email','البريد العام للمتجر',s.email,160,'dir="ltr" type="email"')+'</div>'+
    textField('address','عنوان الاستلام',s.address,260)+textField('facebook','صفحة فيسبوك',s.facebook,350,'dir="ltr" type="url"')+
    '<label>الاستبدال والاسترجاع<textarea name="policy" maxlength="700" required>'+esc(s.policy)+'</textarea></label>'+
    '<h3 class="rule">أقسام المنتجات</h3><small>تغيير اسم القسم بيشمل كل منتجاته. ممكن تضيف لحد ٢٠ قسم.</small>'+
    '<div id="groups" class="fields">'+s.groups.slice(1).map((g,i)=>textField('group','القسم '+(i+1),g,32)).join('')+'</div>'+
    '<button class="secondary sm" type="button" id="moreGroup" '+(s.groups.length>=21?'hidden':'')+'>'+icon('Plus',16)+'إضافة قسم</button>';
  $('#rows').innerHTML='<form id="preferences" class="prefs stack">'+block+
    '<div class="saveRow"><button type="submit" class="primary">حفظ '+(shipping?'الشحن':'الإعدادات')+'</button><p role="status" id="saved"></p></div></form>';
  if(!shipping)$('#moreGroup').onclick=()=>{
    const n=$('#groups').children.length+1;if(n>20)return;
    $('#groups').insertAdjacentHTML('beforeend',textField('group','قسم جديد '+n,'',32,'placeholder="اختياري"'));
    $('#groups').lastElementChild.querySelector('input').focus();$('#moreGroup').hidden=n>=20;
  };
  $('#preferences').addEventListener('input',()=>{$('#saved').textContent='فيه تغييرات لسه ما اتحفظتش.'});
}
async function savePreferences(f){
  const s=structuredClone(summary.settings),values=new FormData(f),status=$('#saved'),save=f.querySelector('[type=submit]');
  save.disabled=true;status.className='';status.textContent='جاري الحفظ…';
  try{
    if(tab==='shipping'){
      s.delivery=values.has('delivery');s.pickup=values.has('pickup');
      s.rates=provinces.map((p,i)=>{
        const v=values.get('rate'+i).trim();if(v==='')return null;
        const n=piastres(v);if(n===null)throw Error('راجع رسوم '+p);return n;
      });
    }else{
      for(const k of ['phone','email','facebook','address','policy','headline','subtitle'])s[k]=values.get(k);
      s.enabled=values.has('enabled');s.showOld=values.has('showOld');
      s.groups=['الكل',...values.getAll('group').map(v=>v.trim()).filter(Boolean)];
    }
    const next=await api('settings',s);if(!f.isConnected||!unlocked)return;
    applySummary({...summary,settings:next});preferences(next);$('#saved').textContent='اتحفظت التغييرات على المتجر.';
  }catch(e){status.textContent=e.message;status.className='error'}
  finally{save.disabled=false}
}
inspect();
