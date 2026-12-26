import {categories, norm, code, labels, orderNumber, escapeHTML as esc, egp, piastres, forward, total, photo,matchProduct} from './core.js';
import {icon} from './icons.js';
const $=q=>document.querySelector(q), dialog=$('dialog');
let key='',tab='orders',rows=[],hasMore=false,sequence=0,editing=null;
$('.lock').innerHTML=icon('LockKeyhole',26);
$('#close').innerHTML=icon('X');
$('#close').onclick=()=>dialog.close();
function notice(message,error=false){
  const e=$('#notice');e.hidden=!message;e.className=error?'error':'note';e.textContent=message;
}
async function api(route,params){
  const res=await fetch('api/admin/'+route,{headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},cache:'no-store',method:params?'POST':'GET',body:params?JSON.stringify(params):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Error(data?.error||'تعذّر الاتصال بالمتجر.');return data;
}
function leave(){
  key='';sequence++;rows=[];editing=null;$('#rows').replaceChildren();dialog.close();$('#edit').replaceChildren();$('#query').value='';
  $('#panel').hidden=$('#logout').hidden=true;$('#login').hidden=false;$('#login').reset();$('#loginError').hidden=true;notice('');
}
$('#logout').onclick=leave;window.addEventListener('pagehide',leave);
$('#login').onsubmit=async e=>{
  e.preventDefault();key=e.target.elements.secret.value.trim();$('#loginError').hidden=true;
  try{await reload('orders');$('#login').reset();$('#login').hidden=true;$('#panel').hidden=$('#logout').hidden=false}
  catch(ex){key='';$('#loginError').hidden=false;$('#loginError').textContent=ex.message}
};
async function reload(t=tab,more=false){
  const seq=++sequence;
  const data=await api(t+(more?'?before='+rows.at(-1).id:''));
  if(seq!==sequence)return;
  if(t!==tab)$('#query').value='';
  tab=t;rows=more?[...rows,...data]:data;
  hasMore=tab==='orders'&&data.length===50;
  $('#query').placeholder=tab==='items'?'اسم المنتج أو الكود':'رقم طلب محمّل أو موبايل أو اسم';
  $('#new').hidden=tab!=='items';
  for(const t of ['orders','items']){
    $('#'+t).classList.toggle('active',t===tab);$('#'+t).setAttribute('aria-pressed',String(t===tab));
  }
  notice('');draw();
}
const moneyField=(name,label,value='',required=true)=>'<label class="short">'+label+'<input type="text" inputmode="decimal" dir="ltr" name="'+name+'" autocomplete="off" value="'+esc(value)+'" '+(required?'required':'')+'></label>';
const shopItem=p=>'<div class="stock"><img loading="lazy" alt="" src="'+esc(photo(p))+'"><div class="flex1"><small>'+code(p.id)+' · '+categories[p.cat]+'</small><b>'+esc(p.name)+'</b><div><span>'+(p.hidden?'مخفي · ':'')+(p.sold?'غير متاح':p.price!=null?egp(p.price):p.old!=null?'سابقًا '+egp(p.old*100):'عند التأكيد')+'</span></div></div><button class="secondary sm" data-edit="'+p.id+'">تعديل</button></div>';
function orderCard(o){
  const editable=['new','quote'].includes(o.status),next=forward(o.status,o.delivery);
  const contact='<b>'+esc(o.name)+'</b> · <a class="link" href="tel:'+o.phone+'"><bdi>'+o.phone+'</bdi></a>';
  const items=o.items.map((p,i)=>'<div class="pair"><span>'+esc(p.name)+' × '+p.qty+'<small>'+code(p.id)+'</small></span>'+
    (editable?moneyField('unit'+i,'سعر الوحدة',(p.unit??p.suggested)!=null?(p.unit??p.suggested)/100:''):p.unit===null?'—':egp(p.unit*p.qty))+'</div>').join('');
  const ship=o.delivery==='pickup'?'<span>استلام من المحل · بلا شحن</span>':editable?moneyField('shipping','تكلفة الشحن',o.shipping===null?'':o.shipping/100):'التوصيل '+(o.shipping===null?'—':egp(o.shipping));
  const actions=editable?'<button class="primary sm" value="quote">'+(o.status==='new'?'إرسال السعر للمتابعة':'تحديث السعر للموافقة')+'</button><button class="link" value="cancel" formnovalidate>إلغاء الطلب</button>':next?'<button class="primary sm" value="advance">تغيير الحالة إلى «'+labels[next]+'»</button>':'';
  return '<form class="orderBox stack" data-id="'+o.id+'"><div class="row wrap"><bdi>'+orderNumber(o.id)+'</bdi><b class="statusText">'+labels[o.status]+'</b></div><small>'+new Date(o.created).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'})+'</small><p>'+contact+'</p>'+
    (o.address?'<p>العنوان · '+esc(o.address)+'</p>':'')+(o.note?'<p>ملاحظة · '+esc(o.note)+'</p>':'')+
    items+ship+'<div class="row total">الإجمالي<strong data-total>'+(o.shipping===null?'بانتظار التسعير':egp(total(o)))+'</strong></div><div class="row wrap">'+actions+'</div><div role="alert" class="error" hidden></div></form>';
}
function draw(){
  const q=norm($('#query').value),goods=tab==='items';
  const view=rows.filter(r=>!q||(goods?matchProduct(r,q):norm([orderNumber(r.id),r.id,r.name,r.phone,labels[r.status]].join(' ')).includes(q)));
  $('#rows').innerHTML=view.length?view.map(goods?shopItem:orderCard).join(''):'<div class="empty">'+icon(goods?'Search':'Package')+'<p>'+(q?'مفيش نتائج مطابقة.':goods?'لسه مفيش منتجات.':'لسه مفيش طلبات.')+'</p></div>';
  $('#older').hidden=!hasMore;
}
for(const id of ['reload','orders','items','older'])$('#'+id).onclick=()=>reload(['items','orders'].includes(id)?id:tab,id==='older').catch(e=>notice(e.message,true));
$('#query').oninput=draw;
function amounts(form,o){
  const units=o.items.map((p,i)=>piastres(form.elements['unit'+i].value));
  const shipping=o.delivery==='pickup'?0:piastres(form.elements.shipping.value);
  const ok=units.every(n=>n>0)&&shipping!==null;
  return {units,shipping,ok,amount:ok?o.items.reduce((sum,row,i)=>sum+units[i]*row.qty,shipping):null};
}
$('#rows').oninput=e=>{
  const f=e.target.form;if(!f)return;
  const o=rows.find(r=>r.id===Number(f.dataset.id));const a=amounts(f,o);
  f.querySelector('[data-total]').textContent=a.ok?egp(a.amount):'كمّل الأسعار';
};
$('#rows').onsubmit=async e=>{
  e.preventDefault();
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
    if(tab==='orders'&&form.isConnected){Object.assign(o,updated);form.outerHTML=orderCard(o)}
  }catch(ex){error.hidden=false;error.textContent=ex.message}
  finally{delete form.dataset.busy}
};
function edit(p){
  editing=p;
  $('#editorTitle').textContent=p?'تعديل المنتج':'منتج جديد';
  const image=p?'<img alt="" class="sample" src="'+esc(photo(p))+'">':'';
  $('#edit').innerHTML=image+'<label>اسم المنتج<input name="name" value="'+esc(p?.name)+'" maxlength="100" required></label>'+
    '<label class="field">القسم<div class="select"><select name="cat">'+categories.map((s,i)=>i?'<option value="'+i+'" '+(i===p?.cat?'selected':'')+'>'+s+'</option>':'').join('')+'</select>'+icon('ChevronDown',15)+'</div></label>'+
    '<label>الوصف<textarea name="desc" maxlength="800">'+esc(p?.desc)+'</textarea></label>'+
    '<label>السعر الحالي بالجنيه (اختياري)<input name="price" inputmode="decimal" value="'+(p?.price!=null?p.price/100:'')+'"></label>'+
    '<small>ترك السعر فاضي بيعرض السعر السابق لو موجود، أو «السعر عند التأكيد».</small>'+
    '<label>صورة المنتج<input type="file" accept="image/png,image/jpeg,image/webp" name="image" '+(p?'':'required')+'></label>'+
    '<small>صورة JPG أو PNG أو WebP بحد أقصى ١٫٥ ميجابايت.</small>'+
    '<label class="check"><input type="checkbox" name="sold" '+(p?.sold?'checked':'')+'>غير متاح حاليًا</label>'+
    '<label class="check"><input type="checkbox" name="hidden" '+(p?.hidden?'checked':'')+'>إخفاء من الكتالوج</label>'+
    '<div id="editError" class="error" hidden role="alert"></div><button class="primary" type="submit">حفظ المنتج</button>';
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
    if(price&&!(data.price>0))throw Error('اكتبي سعر صحيح أكبر من صفر.');
    if(image?.size>1500000)throw Error('حجم الصورة كبير.');
    if(image?.size)data.image=await new Promise((resolve,reject)=>{const file=new FileReader();file.onload=()=>resolve(file.result);file.onerror=()=>reject(Error('تعذّر قراءة الصورة.'));file.readAsDataURL(image)});
    await api('items',data);await reload('items');dialog.close();notice('اتحفظ المنتج.');
  }catch(ex){msg.textContent=ex.message;msg.hidden=false}finally{submit.disabled=false}
};
