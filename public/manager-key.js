// Use the platform Web Crypto API. The credential is kept only in the open admin tab.
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
export const freshSalt=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
export function checkNewPassword(value,repeat){
  if(Array.from(value.normalize('NFC').trim()).length<15)throw Error('استخدم ١٥ حرف على الأقل. ممكن تختار جملة طويلة وسهلة تفتكرها.');
  if(value!==repeat)throw Error('كلمتا السر مش متطابقتين.');
}
export async function storeKey(password,salt){
  if(!globalThis.crypto?.subtle)throw Error('افتح رابط الإدارة الآمن من المتصفح.');
  if(!/^[a-f0-9]{32}$/.test(salt))throw Error('حدّث الصفحة وحاول من جديد.');
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password.normalize('NFC')),'PBKDF2',false,['deriveBits']);
  const bytes=Uint8Array.from(salt.match(/../g),part=>parseInt(part,16));
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes,iterations:600000,hash:'SHA-256'},material,256));
}
