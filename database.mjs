export const schema=["CREATE TABLE IF NOT EXISTS cards(owner TEXT PRIMARY KEY, mine TEXT NOT NULL, twin TEXT NOT NULL, details TEXT NOT NULL)","CREATE INDEX IF NOT EXISTS lookup ON cards(mine,twin)","CREATE TABLE IF NOT EXISTS members(owner TEXT PRIMARY KEY, id TEXT UNIQUE NOT NULL, social TEXT NOT NULL DEFAULT '')","CREATE TABLE IF NOT EXISTS taste(owner TEXT PRIMARY KEY REFERENCES members(owner), alias TEXT NOT NULL, artists TEXT NOT NULL, minutes INTEGER NOT NULL)","CREATE TABLE IF NOT EXISTS shares(sender TEXT REFERENCES members(owner), recipient TEXT REFERENCES members(owner), PRIMARY KEY(sender,recipient))","INSERT OR IGNORE INTO members(owner,id) SELECT owner,lower(hex(randomblob(16))) FROM cards"];
export function localDatabase(db){
 db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;'+schema.join(';'));
 return {prepare:sql=>db.prepare(sql),batch(statements){
  db.exec('BEGIN');try{for(const [sql,args] of statements)db.prepare(sql).run(...args);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }};
}
export async function cloudDatabase(){
 const {createClient}=await import('@libsql/client/web');
 const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
 if(!url||!authToken)throw Error('Turso database configuration required');
 const client=createClient({url,authToken});
 await client.batch(schema,'write');
 return {prepare(sql){
  const execute=(...args)=>client.execute({sql,args});
  return {run:execute,get:async(...args)=>(await execute(...args)).rows[0],all:async(...args)=>(await execute(...args)).rows};
 },batch:statements=>client.batch(statements.map(([sql,args])=>({sql,args})),'write')};
}
