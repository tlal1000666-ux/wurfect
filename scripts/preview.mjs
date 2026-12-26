// Produce a non-transactional interface demonstration for the project page.
import { readFileSync, writeFileSync, cpSync, mkdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../public/',import.meta.url));
const dest=resolve('preview-build');
mkdirSync(dest,{recursive:true});
for(const name of ['core.js','shop.js','icons.js','store.css','cover.webp','catalog.json','p','fonts','LUCIDE-LICENSE.txt','favicon.svg']){
  cpSync(join(root,name),join(dest,name),{recursive:true});
}
const repo='https://github.com/tlal1000666-ux/wurfect';
const demo=readFileSync(join(root,'index.html'),'utf8')
  .replace('<html ','<html data-demo="true" ')
  .replace(/<title>.*?<\/title>/,'<title>معاينة واجهة Worfect Store · GitHub</title>')
  .replace(/<meta name="description".*?>/,'<meta name="robots" content="noindex">')
  .replace(/<div class="announcement">.*?<\/div>/,'<div class="announcement">معاينة مشروع Worfect Store · الطلبات غير مفعّلة</div>')
  .replace(/<nav>[\s\S]*?<\/nav>/,'<nav><button data-action="shop">عرض الكتالوج</button><button data-action="about">عن المشروع</button><a href="'+repo+'">GitHub</a></nav>')
  .replace(/تسوّقي الآن/g,'استكشفي الواجهة').replace(/تسوّقي المنتجات/g,'معاينة الكتالوج')
  .replace(/<div class="footnote">.*?<\/div>/,'<div class="footnote">معاينة لتصميم الواجهة وخصائص البحث والفرز. لا تُستقبل طلبات أو بيانات تواصل هنا.</div>')
  .replace(/<footer>[\s\S]*?<\/footer>/,'<footer><div class="shell bottom"><span>Worfect Store · UI demo</span><a class="link" href="'+repo+'">كود المشروع على GitHub</a></div></footer>')
  .replace(/<noscript>.*?<\/noscript>/,'<noscript>فعّل جافاسكريبت للمعاينة.</noscript>');
if(/tel:|mailto:|data-action="checkout"|data-action="track"/.test(demo))throw Error('Unexpected commerce action in demo');
writeFileSync(join(dest,'index.html'),demo);
writeFileSync(join(dest,'.nojekyll'),'\n');
