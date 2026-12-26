import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual,createHash } from 'node:crypto';
import { readFileSync, mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve,extname,join,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { storeAPI,htmlHeaders } from './service/store.mjs';

const here=dirname(fileURLToPath(import.meta.url)),root=join(here,'public');
const seed=JSON.parse(readFileSync(join(root,'catalog.json'),'utf8'));
const schema=readFileSync(join(here,'service/schema.sql'),'utf8');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.woff':'font/woff','.webp':'image/webp','.txt':'text/plain; charset=utf-8'};
const hash=s=>createHash('sha256').update(s).digest();

export function sqliteStorage(file=':memory:'){
  if(file!==':memory:')mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const con=new DatabaseSync(file);
  con.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;'+schema+'CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, mime TEXT, data BLOB);');
  const prepare=(query,params=[])=>{
    const stmt=con.prepare(query);
    return {
      bind:(...values)=>prepare(query,values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v)),
      first:()=>stmt.get(...params)??null,all:()=>({results:stmt.all(...params)}),
      run:()=>({meta:stmt.run(...params)})
    };
  };
  const db={prepare,batch(statements){
    con.exec('BEGIN IMMEDIATE');
    try{const results=statements.map(s=>s.run());con.exec('COMMIT');return results}
    catch(err){con.exec('ROLLBACK');throw err}
  }};
  const bucket={
    async get(id){
      const r=con.prepare('SELECT mime,data FROM photos WHERE id=?').get(id);
      return r?{body:r.data,httpMetadata:{contentType:r.mime}}:null;
    },
    async put(id,data,options){con.prepare('INSERT OR REPLACE INTO photos VALUES(?,?,?)').run(id,options.httpMetadata.contentType,data)},
    async delete(id){con.prepare('DELETE FROM photos WHERE id=?').run(id)}
  };
  return {db,bucket,seed,close:()=>con.close()};
}

export function buildStore({dbPath,adminKey='',adminLogin='',publicOrigin=''}={}){
  const storage=sqliteStorage(dbPath||join(here,'store-data','worfect.sqlite'));
  const enabled=adminKey.length>=24;
  const localAuth=req=>{
    const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    const name=req.headers.get('x-store-login')||'';
    return enabled&&!!token&&timingSafeEqual(hash(token),hash(adminKey))&&(!adminLogin||timingSafeEqual(hash(name.toLowerCase()),hash(adminLogin.toLowerCase())));
  };
  const server=createServer(async (req,res)=>{
    res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Cache-Control','no-store');
    try{
      const url=new URL(req.url,'http://'+req.headers.host),path=url.pathname;
      if(path.startsWith('/api/')||path.startsWith('/media/')){
        if(path.startsWith('/media/'))url.pathname='/api'+path;
        const request=new Request(url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:req,duplex:'half'}:{})});
        const response=await storeAPI(request,{...storage,enabled,localAuth,origin:publicOrigin,client:req.socket.remoteAddress});
        res.writeHead(response.status,Object.fromEntries(response.headers));res.end(new Uint8Array(await response.arrayBuffer()));return;
      }
      if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return}
      if(path==='/admin/'){res.writeHead(308,{Location:'/admin'});res.end();return}
      const name=path==='/'?'index.html':path==='/admin'?'admin.html':path.slice(1);
      const type=mime[extname(name)];
      if(!type||!/^(?:p\/|fonts\/)?[\w-]+\.[a-z0-9]+$/i.test(name)){res.writeHead(404);res.end();return}
      const bytes=await readFile(join(root,name));
      if(/\.(webp|woff|svg)$/.test(name))res.setHeader('Cache-Control','public, max-age=86400');
      res.writeHead(200,{...(name.endsWith('.html')?htmlHeaders:{}),'Content-Type':type,'Content-Length':bytes.length});
      res.end(req.method==='HEAD'?undefined:bytes);
    }catch(e){res.writeHead(e.code==='ENOENT'?404:500);res.end()}
  });
  server.on('close',storage.close);return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
  const server=buildStore({dbPath:process.env.DB_PATH,adminKey:process.env.ADMIN_KEY,adminLogin:process.env.ADMIN_LOGIN,publicOrigin:process.env.PUBLIC_ORIGIN});
  server.listen(port,host,()=>console.log('Worfect Store listening on '+host+':'+port));
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>server.close());
}
