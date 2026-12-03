import http from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {localDatabase} from './database.mjs';
import {handle} from './handler.mjs';
const base=new URL('./',import.meta.url);
mkdirSync(new URL('./data/',base),{recursive:true});
const db=localDatabase(new DatabaseSync(process.env.TWIN_DB||fileURLToPath(new URL('./data/radar.sqlite',base))));
const assets=new Map([['/',['index.html','text/html']],['/style.css',['style.css','text/css']],['/app.js',['app.js','text/javascript']],['/music.js',['music.js','text/javascript']]].map(([path,[file,type]])=>[path,[readFileSync(new URL('dist/'+file,base)),type]]));

const server=http.createServer((req,res)=>{
 const asset=assets.get(req.url);
 if(req.method==='GET'&&asset){
  res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  return res.end(asset[0]);
 }
 return handle(req,res,db,process.env.PUBLIC_ORIGIN||'http://127.0.0.1:'+server.address().port);
});
server.listen(Number(process.env.PORT||8128),process.env.BIND_HOST||'127.0.0.1');

