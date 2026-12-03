'use strict';
const byId=id=>document.getElementById(id);
function element(tag,text,cls){const node=document.createElement(tag);node.textContent=text;if(cls)node.className=cls;return node}
async function mutate(path,body){
 const resp=await fetch('/api/'+path,body===null?{method:'DELETE'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await resp.json();if(!resp.ok)throw Error(data.error||'Please try again.');
 show(data);
}
function announce(msg){byId('notice').textContent=msg}
function peerCard(p,music,hasSocial){
 const card=element('article','','card');
 card.append(element('strong',p.alias),element('p',music?p.score+'% artist overlap':'Reciprocal clues match','score'));
 if(music)card.append(element('p',p.shared.join(' · '),'artists'));
 if(p.social)card.append(element('p','Shared with you: '+p.social));
 const button=element('button',p.sharing?'Stop sharing':hasSocial?'Share my socials':'Add socials to share','secondary');
 const feedback=element('p','','sub');feedback.setAttribute('role','status');
 button.onclick=async()=>{
  if(!hasSocial){byId('handles').focus();return}
  const allow=!p.sharing;
  if(allow&&!confirm('Reveal your saved socials to '+p.alias+'?'))return;
  button.disabled=true;
  try{await mutate('share',{id:p.id,allow})}catch(e){feedback.textContent=e.message}finally{button.disabled=false}
 };
 card.append(button,feedback);return card;
}
let savedHandles='';
function renderCommunity(data){
 byId('cards').replaceChildren(...data.results.filter(p=>p.wrapped).map(p=>peerCard(p,false,!!data.social)));
 const taste=data.results.filter(p=>p.shared);
 byId('tasteCards').replaceChildren(...taste.map(p=>peerCard(p,true,!!data.social)));
 byId('tasteHint').textContent=!data.taste?'Import your history to discover listeners who play the same artists.':taste.length?'Ranked by the share of distinct top artists you have in common.':'Listening profile saved. Check back as more people join.';
 byId('privacy').hidden=!data.joined&&!data.taste;
 if(byId('handles').value===savedHandles||!data.social&&!data.taste&&!data.joined)byId('handles').value=data.social;
 savedHandles=data.social;
 byId('reload').hidden=!data.taste;
 byId('tasteAction').textContent=data.taste?'Update listening history':'Import history';
 byId('boardAction').textContent=data.taste?'Update minutes':'Import minutes';
 byId('ownMinutes').hidden=!data.taste;
 byId('ownMinutes').textContent=data.taste?'Your total · '+data.taste.minutes.toLocaleString()+' minutes':'';
 byId('dropTaste').hidden=!data.taste;byId('musicAlias').value=data.taste?.alias||data.card?.alias||'';
 byId('ranks').replaceChildren(...data.board.map(p=>{const li=element('li','');li.append(element('span','#'+p.rank,'position'),element('strong',p.alias),element('span',p.minutes.toLocaleString()+' min','total'));return li}));
 if(!data.board.length)byId('ranks').append(element('li','Be the first listener on the chart.'));
}
async function summarize(files){
 if(!files.length||files.length>64||files.some(f=>f.size>64*1024*1024)||files.reduce((s,f)=>s+f.size,0)>256*1024*1024)throw Error('Choose up to 64 files, each under 64 MB and up to 256 MB combined.');
 let total=0;const artists=new Map(),seen=new Set();
 for(const file of files){
  let rows;try{rows=JSON.parse(await file.text())}catch{throw Error('Could not read '+file.name+' as JSON.')}
  if(!Array.isArray(rows))throw Error('Expected a Spotify history array in '+file.name);
  const occurrences=new Map();
  for(const row of rows){
   const name=row?.master_metadata_album_artist_name??row?.artistName;
   const ms=row?.ms_played??row?.msPlayed;
   if(typeof name!=='string'||!name.trim()||name.length>160||!Number.isSafeInteger(ms)||ms<=0)continue;
   const artist=name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
   const event=JSON.stringify([row.ts??row.endTime??'',artist,row.spotify_track_uri??row.trackName??row.master_metadata_track_name??'',ms]);
   const count=(occurrences.get(event)||0)+1;occurrences.set(event,count);
   const key=event+'#'+count;if(seen.has(key))continue;seen.add(key);
   total+=ms;const entry=artists.get(artist)||{name:name.trim(),ms:0};entry.ms+=ms;artists.set(artist,entry);
  }
 }
 if(!artists.size)throw Error('No music plays found. Choose a Spotify music streaming-history JSON file.');
 return {minutes:Math.floor(total/60000),artists:[...artists.values()].sort((a,b)=>b.ms-a.ms).slice(0,50).map(a=>a.name)};
}
let selectedSummary;
let selection=0;
byId('files').onchange=async()=>{
 const version=++selection,files=[...byId('files').files];
 selectedSummary=undefined;
 byId('history').querySelector('.primary').disabled=true;
 byId('importError').textContent='';
 byId('fileSummary').textContent=files.length?'Reading your history…':'';
 if(!files.length)return;
 try{
  const summary=await summarize(files);
  if(version!==selection)return;
  selectedSummary=summary;
  byId('fileSummary').textContent=summary.minutes.toLocaleString()+' minutes · '+summary.artists.length+' top artists';
  byId('history').querySelector('.primary').disabled=false;
 }catch(e){if(version===selection){byId('fileSummary').textContent='';byId('importError').textContent=e.message}}
};
byId('upload').onclick=byId('tasteAction').onclick=byId('boardAction').onclick=()=>{
 byId('history').querySelector('.primary').disabled=!selectedSummary;
 byId('import').showModal();
};
byId('reload').onclick=()=>refresh();
byId('history').onsubmit=async e=>{
 e.preventDefault();const button=e.submitter;button.disabled=true;
 try{const summary=selectedSummary;if(!summary)throw Error('Choose your music history files first.');await mutate('taste',{...summary,alias:byId('musicAlias').value});byId('import').close();byId('files').value='';selectedSummary=undefined;byId('fileSummary').textContent='';byId('history').querySelector('[type=checkbox]').checked=false;byId('importError').textContent='';byId('board').scrollIntoView()}catch(err){byId('importError').textContent=err.message}finally{button.disabled=false}
};
byId('dropTaste').onclick=async()=>{if(confirm('Withdraw your music profile and reset social sharing?'))try{await mutate('taste',null)}catch(e){announce(e.message)}};
byId('socialForm').onsubmit=async e=>{e.preventDefault();try{await mutate('social',{social:byId('handles').value});announce(savedHandles?'Socials saved. Choose a match to share with.':'Social handles removed.')}catch(err){announce(err.message)}};
