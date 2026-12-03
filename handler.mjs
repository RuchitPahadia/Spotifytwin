import {randomBytes,createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const norm=s=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const key=(c,side)=>hash(JSON.stringify(['city','age','sign'].map(k=>norm(c[side+'_'+k]))));
const signs='aries taurus gemini cancer leo virgo libra scorpio sagittarius capricorn aquarius pisces'.split(' ');
function valid(input){
 const c={};
 for(const field of ['alias',...['you','twin'].flatMap(s=>['city','age','sign','time','year'].map(k=>s+'_'+k))]){
  const v=input?.[field];if(typeof v!=='string'||v.length>(field==='alias'?40:80)||/[\u0000-\u001f]/.test(v))return;
  c[field]=v.trim();
  if(!c[field]&&!/_(time|year)$/.test(field))return;
  if(field.endsWith('_age')&&(!/^\d{2,3}$/.test(v)||+v<18||+v>120))return;
  if(field.endsWith('_sign')&&!signs.includes(norm(v)))return;
  if(field.endsWith('_year')&&v&&(!/^\d{4}$/.test(v)||+v<2006||+v>2026))return;
 }
 return c;
}
async function matches(db,owner){
 const found=new Map();
 const card=await db.prepare('SELECT * FROM cards WHERE owner=?').get(owner);
 const taste=await db.prepare('SELECT * FROM taste WHERE owner=?').get(owner);
 function add(peer,alias,extra){
  const prev=found.get(peer)||{alias};
  found.set(peer,Object.assign(prev,extra));
 }
 if(card){
  const mine=JSON.parse(card.details);
  for(const p of await db.prepare('SELECT * FROM cards WHERE mine=? AND twin=? AND owner<>?').all(card.twin,card.mine,owner)){
   const other=JSON.parse(p.details);
   if(['year','time'].every(k=>[['you','twin'],['twin','you']].every(([a,b])=>!mine[a+'_'+k]||!other[b+'_'+k]||norm(mine[a+'_'+k])===norm(other[b+'_'+k]))))add(p.owner,other.alias,{wrapped:true});
  }
 }
 if(taste){
  const own=new Set(JSON.parse(taste.artists).map(norm));
  for(const peer of await db.prepare('SELECT * FROM taste WHERE owner<>?').all(owner)){
   const artists=JSON.parse(peer.artists), shared=artists.filter(x=>own.has(norm(x)));
   if(shared.length)add(peer.owner,peer.alias,{shared,score:Math.round(100*shared.length/(own.size+artists.length-shared.length))});
  }
 }
 return found;
}
async function state(db,owner){
 const peers=await matches(db,owner);
 const audience=db.prepare(`SELECT m.id,m.social,
 EXISTS(SELECT 1 FROM shares WHERE sender=? AND recipient=m.owner) AS outgoing,
 EXISTS(SELECT 1 FROM shares WHERE recipient=? AND sender=m.owner) AS incoming FROM members m WHERE m.owner=?`);
 const results=(await Promise.all(Array.from(peers,async ([peer,match])=>{
  const m=await audience.get(owner,owner,peer);
  return {...match,id:m.id,sharing:!!m.outgoing,social:m.incoming?m.social:''};
 }))).sort((a,b)=>(b.score||0)-(a.score||0));
 const card=await db.prepare('SELECT details FROM cards WHERE owner=?').get(owner);
 const taste=await db.prepare('SELECT alias,minutes FROM taste WHERE owner=?').get(owner);
 const member=await db.prepare('SELECT social FROM members WHERE owner=?').get(owner);
 const board=await db.prepare('SELECT alias,minutes,rank() OVER(ORDER BY minutes DESC) AS rank FROM taste ORDER BY minutes DESC, alias LIMIT 100').all();
 return {joined:!!card,card:card&&JSON.parse(card.details),taste,social:member?.social||'',results,board,matches:results.filter(x=>x.wrapped).map(x=>x.alias)};
}

const limits=new Map();
setInterval(()=>limits.clear(),60000).unref();
const secure=process.env.VERCEL==='1'||process.env.PUBLIC_ORIGIN?.startsWith('https://');
const cookie=v=>'twcard='+v+'; HttpOnly; SameSite=Strict; Path=/; '+(secure?'Secure; ':'');
export async function handle(req,res,db,origin,path = new URL(req.url, origin).pathname.replace(/\/$/, '')){
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
 try{
 if(req.headers.host!==new URL(origin).host)return send(403,{error:'Unknown host.'});
 const routes=['/api/card','/api/taste','/api/social','/api/share'];
 if(!routes.includes(path))return send(404,{error:'Unknown path.'});
 const token=/(?:^|; )twcard=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
 let owner=token?hash(token):'';
 if(req.method==='GET')return send(200,await state(db,owner));
 if(req.headers.origin!==origin)return send(403,{error:'Open Twinwave to change your profile.'});
 const ip=req.socket.remoteAddress,count=limits.get(ip)||0;
 if(count>=30)return send(429,{error:'Please try again in a minute.'});
 limits.set(ip,count+1);
 if(req.method==='DELETE'&&['/api/taste','/api/card'].includes(path)){
  await db.prepare(path==='/api/card'?'DELETE FROM cards WHERE owner=?':'DELETE FROM taste WHERE owner=?').run(owner);
  await db.prepare('DELETE FROM shares WHERE sender=? OR recipient=?').run(owner,owner);
  if(!await db.prepare('SELECT owner FROM taste WHERE owner=? UNION SELECT owner FROM cards WHERE owner=?').get(owner,owner))await db.prepare('DELETE FROM members WHERE owner=?').run(owner);
  return send(200,await state(db,owner));
 }
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')return send(415,{error:'Expected JSON.'});
 let size=0,chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>16384)return send(413,{error:'Submission is too large.'});chunks.push(chunk)}
 let data;try{data=JSON.parse(Buffer.concat(chunks).toString())}catch{}
 if(!data||typeof data!=='object')return send(400,{error:'Invalid submission.'});
 const enroll=async()=>{
  if(!owner){const fresh=randomBytes(32).toString('hex');owner=hash(fresh);res.setHeader('Set-Cookie',cookie(fresh)+'Max-Age=31536000')}
  await db.prepare('INSERT OR IGNORE INTO members(owner,id) VALUES(?,?)').run(owner,randomBytes(16).toString('hex'));
 };
 if(path==='/api/card'){
  const card=valid(data);if(!card)return send(400,{error:'Check the city, age, sign and optional clues.'});
  await enroll();await db.prepare('INSERT OR REPLACE INTO cards VALUES(?,?,?,?)').run(owner,key(card,'you'),key(card,'twin'),JSON.stringify(card));
 }else if(path==='/api/taste'){
  const {alias,minutes,artists}=data;
  if(typeof alias!=='string'||!alias.trim()||alias.length>40||!Number.isSafeInteger(minutes)||minutes<0||minutes>20000000||!Array.isArray(artists)||!artists.length||artists.length>50||artists.some(x=>typeof x!=='string'||!x.trim()||x.length>160)||new Set(artists.map(norm)).size!==artists.length)return send(400,{error:'Invalid listening summary.'});
  await enroll();await db.prepare('INSERT OR REPLACE INTO taste VALUES(?,?,?,?)').run(owner,alias.trim(),JSON.stringify(artists),minutes);
 }else{
  if(!await db.prepare('SELECT id FROM members WHERE owner=?').get(owner))return send(403,{error:'Join with a card or listening history first.'});
  if(path==='/api/social'){
   if(typeof data.social!=='string'||data.social.length>150)return send(400,{error:'Enter up to 150 characters.'});
   await db.batch([
    ['UPDATE members SET social=? WHERE owner=?',[data.social.trim(),owner]],
    ['DELETE FROM shares WHERE sender=?',[owner]]
   ]);
  }else{
   const peer=typeof data.id==='string'&&await db.prepare('SELECT owner FROM members WHERE id=?').get(data.id);
   if(!peer||typeof data.allow!=='boolean'||!(await matches(db,owner)).has(peer.owner))return send(403,{error:'Choose a current match.'});
   if(data.allow&&!(await db.prepare('SELECT social FROM members WHERE owner=?').get(owner))?.social)return send(400,{error:'Add your socials first.'});
   await db.prepare(data.allow?'INSERT OR IGNORE INTO shares VALUES(?,?)':'DELETE FROM shares WHERE sender=? AND recipient=?').run(owner,peer.owner);
  }
 }
 send(200,await state(db,owner));
 }catch{if(!res.headersSent)send(500,{error:'The radar is temporarily unavailable.'});else res.end()}
}


