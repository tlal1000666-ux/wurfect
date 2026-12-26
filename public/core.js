export const categories=['الكل','المكياج','العطور','العناية','الشعر','الأظافر','الأكواب'];
export const labels={
  new:'بانتظار مراجعة المتجر',quote:'السعر جاهز لموافقتك',confirmed:'تم تأكيد الطلب',
  preparing:'قيد التجهيز',ready:'جاهز للاستلام',sent:'خرج للتوصيل',done:'تم الاستلام',cancelled:'ملغي'
};
export const forward=(status,delivery)=>({confirmed:'preparing',preparing:delivery==='pickup'?'ready':'sent',ready:'done',sent:'done'})[status];
export const digits=x=>String(x??'').replace(/[٠-٩۰-۹]/g,d=>'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d)%10);
export const norm=x=>digits(x).toLowerCase().normalize('NFKC').replace(/[\u064b-\u065f\u0670ـ]/g,'').replace(/[آأإ]/g,'ا').replace(/ة/g,'ه').replace(/ى/g,'ي').replace(/[^\p{Letter}\d]+/gu,' ').trim();
export const code=id=>'W'+String(id).padStart(3,'0').toUpperCase();
export const egp=piastres=>new Intl.NumberFormat('en-EG',{maximumFractionDigits:2}).format(piastres/100)+' ج.م';
export function piastres(n){
  const v=digits(n).trim().replace(/[٫,]/g,'.');
  if(!/^\d{1,6}(\.\d{1,2})?$/.test(v))return null;
  return Math.round(Number(v)*100);
}
export function egyptPhone(n){
  const p=digits(n).replace(/[\s-]/g,'').replace(/^(?:\+20|0020|20)(1)/,'0$1');
  return /^01[0125]\d{8}$/.test(p)?p:'';
}
export const escapeHTML=v=>String(v??'').replace(/[<>&"']/g,k=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[k]));
export const matchProduct=(p,q)=>{const s=norm([p.name,p.desc,code(p.id),categories[p.cat]].join(' '));return norm(q).split(' ').every(word=>s.includes(word))};
export const photo=p=>p.photo?('api/media/'+p.id+'?v='+p.photo):'p/'+p.id+'.webp';
export const productPrice=p=>p.price??(p.old==null?null:p.old*100);
export function ranked(list,sort){
  if(sort==='name')return list.slice().sort((a,b)=>a.name.localeCompare(b.name,'ar'));
  if(!['up','down'].includes(sort))return list;
  const dir=sort==='up'?1:-1;
  return list.slice().sort((a,b)=>{const x=productPrice(a),y=productPrice(b);return x==null?Number(y!=null):y==null?-1:dir*(x-y)});
}
export function readToken(input){
  const v=String(input||'').trim().split('#order=').at(-1);
  return /^[a-f0-9]{48}$/.test(v)?v:'';
}
export const orderNumber=id=>'W-'+String(id).padStart(5,'0');
export const total=order=>order.items.reduce((t,i)=>t+i.qty*i.unit,order.shipping);

export const provinces=['القاهرة','الجيزة','الإسكندرية','الشرقية','القليوبية','الدقهلية','الغربية','المنوفية','البحيرة','كفر الشيخ','دمياط','بورسعيد','الإسماعيلية','السويس','شمال سيناء','جنوب سيناء','البحر الأحمر','مطروح','الفيوم','بني سويف','المنيا','أسيوط','سوهاج','قنا','الأقصر','أسوان','الوادي الجديد'];
export const defaults={
 rev:0,enabled:true,pickup:true,delivery:true,showOld:true,
 phone:'01013537875',email:'worfectstore@gmail.com',address:'شارع مجمع المصالح، الزقازيق، الشرقية',
 facebook:'https://www.facebook.com/profile.php?id=61567124150233',
 headline:'جمالك على ذوقك',subtitle:'من ألوان مكياجك لعطرك المفضّل، اختاري اللي يشبهك.',
 policy:'للاستبدال أو الاسترجاع تواصلي مع المتجر برقم الطلب وتفاصيل المنتج.',
 groups:[...categories],rates:provinces.map(()=>null)
};
export const limitFor=p=>Math.min(99,p?.stock??99);
export const calcSubtotal=lines=>lines.every(({p})=>p.price!=null)?lines.reduce((s,{p,qty})=>s+qty*p.price,0):null;
