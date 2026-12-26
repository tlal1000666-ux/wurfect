// Build the store-specific source layer for a Sites Vinext checkout.
// This command deliberately writes only to an ignored build folder.
import {mkdirSync,writeFileSync,readFileSync,cpSync,readdirSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const output=resolve(root,'hosted-build');
function write(path,text){
  const dest=join(output,path);
  mkdirSync(resolve(dest,'..'),{recursive:true});writeFileSync(dest,text);
}
for(const file of readdirSync(join(root,'public'))){
  const relative=file.endsWith('.html')?'web/'+file:file==='catalog.json'?'service/catalog.json':'public/'+file;
  cpSync(join(root,'public',file),join(output,relative),{recursive:true});
}
cpSync(join(root,'public/core.js'),join(output,'service/core.js'));
write('service/store.mjs',readFileSync(join(root,'service/store.mjs'),'utf8').replace("'../public/core.js'","'./core.js'"));
write("app/layout.tsx",`export const metadata={title:"Worfect Store | وورفيكت",description:"متجر وورفيكت بالزقازيق، التسوق ومتابعة الطلبات."};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="ar" dir="rtl"><body>{children}</body></html>}`);
write("app/route.ts",`import page from "../web/index.html?raw";
import {htmlHeaders} from "../service/store.mjs";
export const dynamic="force-dynamic";
export function GET(){return new Response(page,{headers:htmlHeaders})}
`);
write("app/admin/route.ts",`import page from "../../web/admin.html?raw";
import {htmlHeaders} from "../../service/store.mjs";
import {chatGPTSignInPath,chatGPTSignOutPath} from "../chatgpt-auth";
export const dynamic="force-dynamic";
export function GET(){
 const content=page.replace("SIGNIN_TARGET",chatGPTSignInPath("/admin")).replace("SIGNOUT_TARGET",chatGPTSignOutPath("/admin"));
 return new Response(content,{headers:{...htmlHeaders,'X-Robots-Tag':'noindex, nofollow'}});
}
`);
write("app/api/[...path]/route.ts",`import {env} from "cloudflare:workers";
import {getChatGPTUser} from "../../chatgpt-auth";
import {storeAPI} from "../../../service/store.mjs";
import seed from "../../../service/catalog.json";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const path=new URL(request.url).pathname;
 const identity=path==="/api/access"||path.startsWith("/api/admin/")?await getChatGPTUser():null;
 return storeAPI(request,{
  db:env.DB,bucket:env.BUCKET,seed,identity,adminEmail:env.ADMIN_EMAIL,adminLogin:env.ADMIN_LOGIN,
  origin:env.SHOP_ORIGIN,client:request.headers.get("cf-connecting-ip")||"shared"
 });
}
export const POST=GET;
`);
write("cloudflare-env.d.ts",`declare namespace Cloudflare {
  interface Env {
    ADMIN_EMAIL?: string; ADMIN_LOGIN?: string; SHOP_ORIGIN?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
  }
}
`);
write("db/schema.ts",`import {sqliteTable,text,integer,blob} from "drizzle-orm/sqlite-core";
export const goods=sqliteTable('goods',{
 id:text('id').primaryKey(), value:text('value').notNull()
});
export const orders=sqliteTable('orders',{
 id:integer('id').primaryKey({autoIncrement:true}),digest:blob('digest',{mode:'buffer'}).notNull().unique(), value:text('value').notNull()
});
export const profile=sqliteTable('profile',{
 name:text('name').primaryKey(), value:text('value').notNull()
});
`);
