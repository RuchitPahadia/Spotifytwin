import {handle} from './handler.mjs';
import {cloudDatabase} from './database.mjs';
let database;
export function endpoint(path){
 return async function route(req,res){
 try{
  database??=cloudDatabase().catch(err=>{database=undefined;throw err});
  const db=await database;
  await handle(req,res,db,'https://'+req.headers.host,path);
 }catch{res.writeHead(503,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:'Database unavailable.'}))}
}

}
