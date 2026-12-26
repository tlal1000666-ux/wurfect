import { provinces,defaults,limitFor,calcSubtotal,code, ranked, matchProduct, photo, labels, categories, egyptPhone, total, readToken, orderNumber, escapeHTML as esc, egp } from './core.js';
import { icon } from './icons.js';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const dialog=$('dialog'), search=$('header input'), select=$('#catalog select');
const demo=document.documentElement.dataset.demo==='true';
let settings=structuredClone(defaults);
const key=demo?'worfect.demo.v1.':'worfect.store.v1.';
function read(name,fallback){try{return JSON.parse(localStorage.getItem(key+name))??fallback}catch{return fallback}}
function write(name,value){try{localStorage.setItem(key+name,JSON.stringify(value));return true}catch{return false}}
let cart=read('cart',{}), likes=new Set(read('likes',[])), tickets=read('tickets',[]);
let list=[],byId=new Map(),ordering=false,category=0,limit=16,favorites=false,detailQty=1;
let cachedFocus,toastTimer,activeTicket='',pendingTicket='',lastOrder,activeProduct='',mode='delivery';
const action=(a,t,c='',extra='')=>'<button type="button" data-action="'+a+'" class="'+c+'" '+extra+'>'+t+'</button>';
const labelled=(a,i,label,c='icon',s=20)=>action(a,icon(i,s),c,'aria-label="'+esc(label)+'"');
const privateLink=t=>location.href.split('#')[0]+'#order='+t;
const sourceCode=id=>location.href.split('#')[0]+'#item='+id;
const selected=()=>Object.entries(cart).map(([id,qty])=>({p:byId.get(id),qty})).filter(x=>x.p&&!x.p.sold&&Number.isInteger(x.qty)&&x.qty>0&&x.qty<=limitFor(x.p));
const count=()=>selected().reduce((s,x)=>s+x.qty,0);
const picture=(p,lazy=true)=>'<img '+(lazy?'loading="lazy"':'')+' alt="'+esc(p.name)+'" src="'+esc(photo(p))+'" width="480" height="480">';
const itemName=(p)=>'<b>'+esc(p.name)+'</b>';
function price(p){
  const detail=p.sold?'<span>غير متاح حاليًا</span>':p.price!=null?'<strong>'+egp(p.price)+'</strong>':p.old!=null?'<strong>'+egp(p.old*100)+'</strong><small>سعر سابق</small>':'<span>السعر عند التأكيد</span>';
  return '<div class="price">'+detail+'</div>';
}
function favBtn(p){
  const liked=likes.has(p.id);
  return action('like/'+p.id,icon('Heart',19,liked),'heart icon'+(liked?' liked':''),'aria-pressed="'+liked+'" aria-label="'+(liked?'إزالة من المفضلة ':'إضافة للمفضلة ')+esc(p.name)+'"');
}
function flash(text,cta=''){
  const el=$('#toast');el.className='toast';el.hidden=false;el.innerHTML=esc(text)+cta;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,3500);
}
function resetHash(){if(location.hash)history.replaceState(null,'',location.pathname+location.search)}
function setHash(value){history.replaceState(null,'',location.pathname+location.search+'#'+value)}
function closeDialog(){
  if(dialog.open)dialog.close();
  activeProduct='';activeTicket='';resetHash();
}
function show(title,html,wide=false){
  if(!dialog.open)cachedFocus=document.activeElement;
  dialog.className=wide?'wide':'';
  dialog.innerHTML='<div class="popup"><div class="modalhead"><h2 id="dialog-title">'+esc(title)+'</h2>'+labelled('close','X','إغلاق')+'</div><div class="scroll">'+html+'<div id="error" class="error" role="alert" hidden></div></div></div>';
  if(!dialog.open)dialog.showModal();
  $('.scroll').scrollTop=0;
}
function fail(text){
  const el=$('#error');if(!el||!dialog.open)return flash(text);
  el.textContent=text;el.hidden=false;el.scrollIntoView({block:'nearest'});
}
dialog.addEventListener('close',()=>{if(!dialog.open&&cachedFocus?.isConnected)cachedFocus.focus({preventScroll:true})});
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
dialog.addEventListener('click',e=>{if(e.target===dialog)closeDialog()});
function card(p){
  return '<article><div class="visual">'+action('item/'+p.id,picture(p),'','aria-label="عرض '+esc(p.name)+'"')+favBtn(p)+'</div><div class="productInfo"><div class="flex1">'+action('item/'+p.id,esc(p.name),'name')+price(p)+'</div>'+
    (p.sold?'':action('add/'+p.id,cart[p.id]?icon('Check',17)+' '+cart[p.id]:icon('Plus',20),'add'+(cart[p.id]?' added':''),'aria-label="أضيفي للسلة '+esc(p.name)+'"'))+'</div></article>';
}
function render(){
  const q=search.value.trim();
  const choices=ranked(list.filter(p=>(!category||p.cat===category)&&(!favorites||likes.has(p.id))&&matchProduct(p,q)),select.value);
  const basket=$('header [data-action=cart]');basket.querySelector('b').textContent=count();basket.setAttribute('aria-label','سلة التسوق '+count());
  $('header [data-action=favorites]').classList.toggle('liked',favorites);
  $('header [data-action=favorites]').innerHTML=icon('Heart',23,favorites);
  $('.catalogTitle h2').textContent=favorites?'المفضلة':q?'نتائج البحث':demo?'معاينة الكتالوج':'تسوّقي المنتجات';
  $('.number').textContent=choices.length+' منتج';
  $$('.filters button').forEach((b,i)=>{b.classList.toggle('active',i===category);b.setAttribute('aria-pressed',i===category?'true':'false')});
  $('#searchTags').innerHTML=favorites||q?action('reset',icon('X',15)+'عرض كل المنتجات','link reset'):'';
  $('.products').innerHTML=choices.slice(0,limit).map(card).join('');
  $('#empty').hidden=choices.length>0;
  $('#empty').innerHTML=icon(favorites?'Heart':'Search')+'<h3>'+(favorites&&!likes.size?'لسه مفيش حاجة في المفضلة':'مفيش منتجات مطابقة')+'</h3>'+action('reset','كل المنتجات','secondary');
  $('#pagination').innerHTML=choices.length>limit?'<div class="center">'+action('more','عرض المزيد'+icon('ChevronDown',17),'secondary')+'</div>':'';
}
function catalog(reset=false){
  closeDialog();limit=16;
  if(reset){category=0;favorites=false;search.value='';select.value='featured';$('.filters').scrollLeft=0}
  render();$('#catalog').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
}
function counter(id,qty){
  const max=limitFor(byId.get(id==='detail'?activeProduct:id));
  return '<div class="counter">'+action('plus/'+id,icon('Plus',16),'','aria-label="زيادة الكمية" '+(qty>=max?'disabled':''))+'<span>'+qty+'</span>'+action('minus/'+id,icon('Minus',16),'','aria-label="تقليل الكمية" '+(qty<=1?'disabled':''))+'</div>';
}
function product(id,qty=1){
  const p=byId.get(id);
  if(!p){resetHash();return flash('المنتج مش متاح دلوقتي.')}
  detailQty=qty;activeProduct=id;setHash('item='+id);
  const note=(p.stock!=null&&!p.sold?'المتاح '+p.stock+' قطعة. ':'')+(p.price==null&&p.old!=null?'السعر السابق من ٢٠٢٥ وممكن يتغيّر. ':'')+'هنراجع التوفر والسعر قبل موافقتك. لون العبوة أو تفاصيلها ممكن تختلف عن الصورة.';
  show('تفاصيل المنتج','<div class="detail"><div class="visual">'+picture(p,false)+favBtn(p)+'</div><div class="stack"><small>'+categories[p.cat]+' · <bdi>'+code(id)+'</bdi></small><h2>'+esc(p.name)+'</h2>'+price(p)+'<p dir="auto">'+esc(p.desc)+'</p><p class="note">'+note+'</p>'+
    (p.sold?'':'<div class="row">الكمية'+counter('detail',detailQty)+'</div>'+action('detailAdd',icon('ShoppingBag')+'أضيفي للسلة','primary'))+
    '<div class="row wrap">'+action('share/'+p.id,icon('Share2',17)+'مشاركة المنتج','link')+
    (p.fb&&!demo?'<a href="https://www.facebook.com/photo/?fbid='+esc(p.fb)+'" target="_blank" rel="noreferrer" class="link">الصورة الأصلية</a>':'')+'</div></div></div>',true);
}
function saveBasket(){cart=Object.fromEntries(selected().map(({p,qty})=>[p.id,qty]));write('cart',cart);pendingTicket='';render()}
function addToCart(id,n){
  const p=byId.get(id);if(!p||p.sold)return;
  if((cart[id]||0)+n>limitFor(p)){fail('المتاح حاليًا '+limitFor(p)+' قطعة فقط.');return}
  cart[id]=Math.min(limitFor(p),(cart[id]||0)+n);saveBasket();closeDialog();
  flash('تمت الإضافة للسلة',action('cart','عرض السلة'));
}
function basket(){
  resetHash();activeProduct='';$('#toast').hidden=true;
  if(!count())return show('سلة التسوّق','<div class="empty">'+icon('ShoppingBag')+'<h3>السلة فاضية</h3>'+action('shop','تسوّقي المنتجات','primary')+'</div>');
  const lines=selected().map(({p,qty})=>'<div class="line">'+action('item/'+p.id,picture(p,false),'thumbOpen')+'<div class="flex1">'+itemName(p)+price(p)+counter(p.id,qty)+'</div>'+labelled('remove/'+p.id,'Trash2','حذف '+p.name,'icon remove',19)+'</div>').join('');
  const subtotal=calcSubtotal(selected());
  const text=ordering?'هنراجع التوفر والأسعار وتكلفة التوصيل. هتعرفي المبلغ النهائي قبل ما تأكدي.':(demo?'المعاينة بتعرض تجربة السلة بس. استقبال الطلبات مش مفعّل هنا.':'استقبال الطلبات متوقف مؤقتًا. احتفظي بالسلة لوقت لاحق.');
  show('سلة التسوّق','<div class="stack"><div class="lines">'+lines+'</div><div class="row total"><span>المنتجات ('+count()+')</span><strong>'+(subtotal==null?'بانتظار التسعير':egp(subtotal))+'</strong></div><p class="note">'+text+'</p>'+
    (ordering?action('checkout','إتمام الطلب','primary'):'')+action('close','كمّلي التسوق','secondary')+'</div>');
}
const field=(name,label,attrs='')=>'<label>'+label+'<input name="'+name+'" '+attrs+'></label>';
function checkout(){
  if(!ordering||!count())return basket();
  mode=settings.delivery?'delivery':'pickup';
  const choices=(settings.delivery?action('delivery','توصيل للبيت'+icon('Truck'),'','aria-pressed="true"'):'')+
    (settings.pickup?action('pickup','استلام من المتجر'+icon('Store'),'','aria-pressed="'+(mode==='pickup')+'"'):'');
  show('إتمام الطلب','<form id="checkout" class="stack shopForm"><div class="choice">'+choices+'</div>'+
    field('name','الاسم بالكامل','required autocomplete="name" minlength="2" maxlength="90"')+
    field('phone','رقم الموبايل','dir="ltr" type="tel" autocomplete="tel" required maxlength="20" placeholder="01xxxxxxxxx"')+
    '<div id="address" class="stack"><label class="field">المحافظة<div class="select"><select required name="province" autocomplete="address-level1"><option value="">اختاري المحافظة</option>'+
    provinces.map(n=>'<option>'+n+'</option>').join('')+'</select>'+icon('ChevronDown',16)+'</div></label>'+
    '<label>عنوان التوصيل بالتفصيل<textarea name="address" autocomplete="street-address" placeholder="المدينة، الشارع، رقم البيت والدور" required minlength="6" maxlength="360"></textarea></label></div>'+
    '<p class="note" id="pickup">الاستلام من '+esc(settings.address)+'. اتصلي قبل ما تتحركي.</p>'+
    '<label>ملاحظات <span class="opt-label">(اختياري)</span><textarea name="note" maxlength="350" placeholder="اللون أو أي تفاصيل إضافية"></textarea></label>'+
    '<div class="summary">'+selected().map(({p,qty})=>'<div class="row"><span>'+esc(p.name)+' × '+qty+'</span><bdi>'+(p.price==null?'عند التأكيد':egp(p.price*qty))+'</bdi></div>').join('')+
    '<div class="row"><span>الشحن</span><bdi id="shippingAmount"></bdi></div><div class="row total" aria-live="polite"><span>الإجمالي المبدئي</span><bdi id="estimate"></bdi></div></div>'+
    '<small>الدفع نقدًا عند الاستلام. هنستخدم بياناتك للتواصل والتجهيز. هتراجعي السعر النهائي من رابط المتابعة الخاص قبل موافقتك.</small>'+
    '<button class="primary" type="submit">إرسال الطلب للمراجعة</button>'+action('cart','الرجوع للسلة','link mid')+'</form>');
  $('#address select').onchange=estimate;
  adjustDelivery();
}
function adjustDelivery(){
  $('#pickup').hidden=mode!=='pickup';$('#address').hidden=mode==='pickup';
  $$('#address textarea,#address select').forEach(el=>el.disabled=mode==='pickup');
  $$('.choice button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.action===mode)));
  estimate();
}
function estimate(){
  const i=provinces.indexOf($('#address select').value),fee=mode==='pickup'?0:settings.rates[i],subtotal=calcSubtotal(selected());
  $('#shippingAmount').textContent=fee==null?(i<0?'اختاري المحافظة':'بعد المراجعة'):fee===0?'مجانًا':egp(fee);
  $('#estimate').textContent=fee==null||subtotal==null?'بعد المراجعة':egp(fee+subtotal);
}
async function request(path,body){
  const res=await fetch(path,{method:body?'POST':'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Error(data?.error||'الاتصال بالمتجر غير متاح دلوقتي. جربي مرة تانية.');
  return data;
}
async function sendOrder(form){
  if(!ordering||!count()||form.dataset.busy)return;
  const data=Object.fromEntries(new FormData(form));data.phone=egyptPhone(data.phone);
  if(!data.phone)return fail('اكتبي رقم موبايل مصري صحيح.');
  form.dataset.busy='yes';form.querySelector('button[type=submit]').disabled=true;
  try{
    if(!pendingTicket)pendingTicket=Array.from(crypto.getRandomValues(new Uint8Array(24)),n=>n.toString(16).padStart(2,'0')).join('');
    const ticket=pendingTicket;
    const order=await request('api/orders',{...data,ticket,delivery:mode,items:selected().map(({p,qty})=>({id:p.id,qty}))});
    cart={};saveBasket();receipt(order,ticket,true);
  }finally{delete form.dataset.busy;form.querySelector('button[type=submit]').disabled=false}
}
function tracking(){
  resetHash();activeTicket='';
  const saved=tickets.filter(t=>readToken(t.key)).map(t=>action('receipt/'+t.key,'<bdi>'+orderNumber(t.id)+'</bdi>'+icon('Package'),'secondary sm')).join('');
  show('تتبّع طلبك','<div class="stack">'+(saved?'<p>طلباتك على الجهاز ده</p><div class="stack tickets">'+saved+'</div>':'<p>مفيش طلبات محفوظة هنا. افتحي رابط المتابعة اللي أخدتيه بعد إرسال الطلب.</p>')+
    '<form id="track" class="stack">'+field('ticket','رابط المتابعة الخاص','dir="ltr" required autocomplete="off" maxlength="500"')+'<button class="primary" type="submit">عرض الطلب</button></form>'+
    '<a class="link mid" href="tel:'+esc(settings.phone)+'">فقدتي الرابط؟ اتصلي بالمتجر</a></div>');
}
async function loadOrder(key){
  const ticket=readToken(key);
  if(!ticket)return fail('راجعي رابط المتابعة الخاص بالطلب.');
  const order=await request('api/track',{ticket});receipt(order,ticket);
}
function receipt(order,ticket,fresh=false){
  activeTicket=ticket;lastOrder=order;setHash('order='+ticket);
  tickets=[{id:order.id,key:ticket},...tickets.filter(t=>t.key!==ticket)].slice(0,30);
  const saved=write('tickets',tickets),quoted=order.shipping!=null;
  const lines=order.items.map(i=>'<div class="row"><span>'+esc(i.name)+' × '+i.qty+'</span><bdi>'+(quoted?egp(i.qty*i.unit):'—')+'</bdi></div>').join('');
  const delivery=order.delivery==='delivery'?'توصيل للبيت':'استلام من المتجر';
  const summary=quoted?'<div class="row"><span>التوصيل</span><bdi>'+egp(order.shipping)+'</bdi></div><div class="row total"><b>الإجمالي</b><strong>'+egp(total(order))+'</strong></div>':'';
  const canApprove=order.status==='quote',canCancel=canApprove||order.status==='new';
  const msg=order.status==='new'?'هنراجع طلبك ونضيف السعر النهائي هنا. ارجعي للرابط ده لمراجعة السعر والموافقة أو الإلغاء.':canApprove?'راجعي الإجمالي قبل التأكيد. الدفع نقدًا عند الاستلام.':order.status==='cancelled'?'الطلب اتلغى.':'لو محتاجة تعديل، اتصلي بالمتجر برقم الطلب.';
  show('متابعة الطلب '+orderNumber(order.id),'<div class="stack"><div class="receiptTitle">'+icon('Package')+'<b>'+(fresh?'استلمنا طلبك · ':'')+labels[order.status]+'</b></div><p>'+delivery+'</p><div class="summary">'+lines+summary+'</div><p class="note">'+msg+'</p>'+
    (canApprove?action('decision/confirm','تأكيد الطلب بـ '+egp(total(order)),'primary'):'')+
    (canCancel?action('decision/cancel','إلغاء الطلب','secondary'):'')+
    '<label>رابط خاص بيكي<input class="receiptLink" dir="ltr" readonly value="'+esc(privateLink(ticket))+'"></label><small>'+(saved?'':'تعذّر الحفظ على الجهاز. ')+'احتفظي بالرابط لنفسك، أي حد معاه الرابط يقدر يراجع الطلب ويتصرف فيه.</small><div class="row wrap">'+action('copy',icon('Copy',17)+'نسخ الرابط','link')+action('receipt/'+ticket,icon('RefreshCw',17)+'تحديث الحالة','link')+'</div><div id="copyMsg" role="status"></div></div>');
}
function askDecision(op){
  if(!activeTicket||!lastOrder)return;
  const approve=op==='confirm';
  show(approve?'تأكيد الطلب':'إلغاء الطلب','<div class="stack"><p>'+(approve?'تأكدي إنك موافقة على الإجمالي '+egp(total(lastOrder))+' والدفع نقدًا عند الاستلام.':'عايزة تلغي الطلب؟ مش هتقدري ترجعي الإلغاء.')+'</p>'+action('complete/'+op,approve?'تأكيد الطلب':'أيوه، إلغاء الطلب','primary')+action('receipt/'+activeTicket,'رجوع للتفاصيل','secondary')+'</div>');
}
function information(){
  const faqs=[
    ['إزاي أعرف السعر النهائي؟','أي رقم جنبه «سعر سابق» من منشورات ٢٠٢٥. لما توصلك التسعيرة على رابط الطلب راجعي كل بند والشحن، واختاري التأكيد أو الإلغاء.'],
    ['إيه طرق الاستلام؟',[settings.delivery?'توصيل للعنوان حسب المحافظة والتكلفة النهائية بعد المراجعة.':'',settings.pickup?'استلام من '+settings.address+'. اتصلي قبل ما تتحركي.':''].join(' ')],
    ['هدفع إمتى؟','الدفع نقدًا وقت الاستلام بعد موافقتك على السعر، من غير بيانات بطاقة.'],
    ['إزاي أراجع طلب أو ألغيه؟','من «تتبّع طلبك» أو الرابط الخاص قبل الموافقة على السعر. بعد التأكيد كلمي المحل لو محتاجة تعديل أو استبدال أو استرجاع.'],
    ['الاستبدال والاسترجاع',settings.policy],
    ['إيه بياناتي اللي بتتحفظ؟','الاسم والتليفون والطلب وعنوان التوصيل لو اخترتيه بيتحفظوا عند المتجر للتجهيز والتواصل. روابط طلباتك والسلة والمفضلة بتتحفظ على جهازك. ما تشاركيش الرابط مع حد.']
  ];
  show('الشحن والدفع',faqs.map(([q,a],i)=>'<details '+(i===0?'open':'')+'><summary>'+esc(q)+'</summary><p>'+esc(a)+'</p></details>').join('')+'<div class="center"><a class="secondary" href="tel:'+esc(settings.phone)+'">اتصلي بالمتجر</a></div>');
}
async function handle(btn){
  const [name,id]=btn.dataset.action.split('/');
  const p=byId.get(id);
  switch(name){
    case 'shop':case 'reset':catalog(true);break;
    case 'close':closeDialog();break;
    case 'track':tracking();break;
    case 'info':information();break;
    case 'about':show('عن المشروع','<p>دي معاينة لتجربة التصفّح والبحث والمفضلة والسلة بواجهة عربية. معالجة الطلبات وتأكيد الأسعار على السيرفر متاحة في الكود، ومعطّلة في المعاينة.</p>');break;
    case 'contact':show('تواصلي معنا',$('footer .contact').outerHTML);break;
    case 'menu':show('القائمة','<div class="stack menu">'+$('nav').innerHTML+'</div>');break;
    case 'search':
      show('بحث','<form id="mobileSearch" class="stack">'+field('q','بتدوري على إيه؟','type="search" value="'+esc(search.value)+'" autocomplete="off"')+'<button class="primary">'+icon('Search')+'بحث</button></form>');
      $('#mobileSearch input').focus();break;
    case 'favorites':favorites=!favorites;category=0;search.value='';catalog();break;
    case 'like':
      if(!p)return;
      if(likes.has(id))likes.delete(id);else likes.add(id);
      write('likes',[...likes]);render();
      if(dialog.open&&activeProduct===id)btn.outerHTML=favBtn(p);
      break;
    case 'more':limit+=16;render();break;
    case 'item':product(id);break;
    case 'add':addToCart(id,1);break;
    case 'detailAdd':addToCart(activeProduct,detailQty);break;
    case 'cart':basket();break;
    case 'remove':delete cart[id];saveBasket();basket();break;
    case 'plus':case 'minus':{
      const delta=name==='plus'?1:-1;
      if(id==='detail'){
        detailQty=Math.min(limitFor(byId.get(activeProduct)),Math.max(1,detailQty+delta));
        btn.closest('.counter').outerHTML=counter('detail',detailQty);
      }else if(p){
        const scroll=$('.scroll').scrollTop;
        cart[id]=Math.min(limitFor(p),Math.max(1,cart[id]+delta));saveBasket();basket();$('.scroll').scrollTop=scroll;
      }
      break;
    }
    case 'share':{
      const url=sourceCode(id);
      if(navigator.share){try{await navigator.share({title:p.name,url});break}catch(e){if(e.name==='AbortError')break}}
      try{await navigator.clipboard.writeText(url);btn.textContent='اتنسخ الرابط'}catch{show('رابط المنتج','<input class="receiptLink" aria-label="رابط المنتج" readonly value="'+esc(url)+'">');$('.receiptLink').select()}
      break;
    }
    case 'checkout':checkout();break;
    case 'pickup':case 'delivery':
      mode=name;adjustDelivery();break;
    case 'receipt':await loadOrder(id);break;
    case 'decision':askDecision(id);break;
    case 'complete':{
      const ticket=activeTicket;
      btn.disabled=true;
      try{const order=await request('api/decision',{action:id,rev:lastOrder.rev,ticket});receipt(order,ticket)}finally{btn.disabled=false}
      break;
    }
    case 'copy':
      try{await navigator.clipboard.writeText(privateLink(activeTicket));$('#copyMsg').textContent='تم نسخ الرابط'}
      catch{$('.receiptLink').select();$('#copyMsg').textContent='انسخي الرابط المحدد واحتفظي بيه.'}
      break;
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-action]');if(b&&!b.disabled)handle(b).catch(err=>fail(err.message));
});
document.addEventListener('submit',async e=>{
  e.preventDefault();const form=e.target;
  try{
    if(form.id==='checkout')await sendOrder(form);
    else if(form.id==='track')await loadOrder(form.elements.ticket.value);
    else{
      if(form.id==='mobileSearch')search.value=form.elements.q.value;
      category=0;favorites=false;catalog();
    }
  }catch(err){fail(err.message)}
});
$('.filters').onclick=e=>{
  const b=e.target.closest('.chip');if(!b)return;
  category=$$('.filters .chip').indexOf(b);limit=16;render();
  b.scrollIntoView({block:'nearest',inline:'nearest'});
};
select.onchange=()=>{limit=16;render()};
search.oninput=()=>{limit=16;category=0;favorites=false;render()};
function deepLink(){
  if(location.hash.startsWith('#item='))product(location.hash.slice(6));
  else if(location.hash.startsWith('#order=')&&!demo)loadOrder(location.hash).catch(e=>{tracking();fail(e.message)});
  else if(dialog.open)closeDialog();
}
function configure(s){
  settings={...defaults,...s};
  categories.splice(0,categories.length,...settings.groups);
  const tabs=$$('.filters .chip');
  categories.forEach((name,i)=>{
    let button=tabs[i];
    if(!button){button=document.createElement('button');button.className='chip';$('.filters').append(button)}
    const svg=button.querySelector('svg')?.outerHTML||icon('ShoppingBag',18);
    button.innerHTML=svg+esc(name);
  });
  if(demo)return;
  $('.copy h1').textContent=settings.headline;$('.copy p').textContent=settings.subtitle;
  const info=$('.contact');
  const put=(el,value)=>{const symbol=el.querySelector('svg');el.replaceChildren();if(symbol)el.append(symbol);el.append(document.createTextNode(value))};
  put(info.querySelector('p'),settings.address);
  const [tel,email,fb]=info.querySelectorAll('a');
  tel.href='tel:'+settings.phone;tel.querySelector('bdi').textContent=settings.phone;
  if(settings.email){put(email,settings.email);email.href='mailto:'+settings.email}else email.remove();
  if(settings.facebook)fb.href=settings.facebook;else fb.remove();
  if(!ordering)$('.announcement').textContent='استقبال الطلبات متوقف مؤقتًا · تقدري تتصفحي المنتجات';
  else if(!settings.delivery||!settings.pickup)$('.announcement').textContent=(settings.delivery?'توصيل للبيت':'الاستلام من المتجر')+' · الدفع عند الاستلام';
  if(!settings.showOld||!list.some(p=>p.old!=null&&p.price==null))$('.footnote').textContent='هنراجع السعر والشحن معاكي قبل تأكيد الطلب. الدفع عند الاستلام.';
}
async function start(){
  const data=demo?{items:await request('catalog.json'),ordering:false}:await request('api/catalog');
  list=data.items;byId=new Map(list.map(p=>[p.id,p]));ordering=data.ordering===true&&!demo;
  configure(data.settings);
  let adjusted=false;
  for(const [id,qty] of Object.entries(cart)){
    const p=byId.get(id);
    if(!p||p.sold||!Number.isInteger(qty)||qty<1){delete cart[id];adjusted=true}
    else if(qty>limitFor(p)){cart[id]=limitFor(p);adjusted=true}
  }
  if(adjusted){saveBasket();flash('عدّلنا السلة حسب المخزون الحالي. راجعي الكميات.')}
  render();deepLink();window.addEventListener('hashchange',deepLink);
}
start().catch(()=>{$('#empty').textContent='حصلت مشكلة في تحميل المنتجات. حدّثي الصفحة وحاولي تاني.'});
