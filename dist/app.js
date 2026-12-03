'use strict';
const $=id=>document.getElementById(id);
const form=$('entry').querySelector('form');
const signs='Aries Taurus Gemini Cancer Leo Virgo Libra Scorpio Sagittarius Capricorn Aquarius Pisces'.split(' ');
for(const side of ['you','twin']){
  const box=document.createElement('fieldset'), legend=document.createElement('legend');
  legend.textContent=side==='you'?'Your details':'Your twin’s Wrapped clues';
  box.append(legend);
  for(const [key,title] of Object.entries({city:'City',age:'Age',sign:'Star sign',year:'Year joined Spotify (optional)',time:'Usual listening time (optional)'})){
    const label=document.createElement('label');
    label.textContent=title;
    const input=document.createElement(key==='sign'?'select':'input');
    input.name=side+'_'+key;
    input.required=['city','age','sign'].includes(key);
    if(key==='sign')for(const item of ['',...signs])input.add(new Option(item||'Select sign',item));
    else if(key==='age'||key==='year'){input.type='number';input.min=key==='age'?18:2006;input.max=key==='age'?120:2026;input.placeholder=key==='age'?'18–120':'2006–2026'}
    else {input.maxLength=80;input.placeholder=key==='city'?'City name':'e.g. Evening'}
    label.append(input);box.append(label);
  }
  $('clues').append(box);
}
const call=async(method,body)=>{
 const response=await fetch('/api/card',{method,headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body)});
 const result=await response.json();if(!response.ok)throw Error(result.error||'Please try again.');return result;
};
let savedCard;
function show(data){
 savedCard=data.card;
 $('radarAction').hidden=data.joined;
 $('refresh').hidden=$('remove').hidden=!data.joined;
 $('start').textContent=data.joined?'Edit my card':'Enter Wrapped clues';
 $('cards').replaceChildren();
 $('context').textContent=!data.joined?'Enter your card to join the search.':data.matches.length?'Possible twins with reciprocal clues.':'Your card is in the pool. Check back as more listeners join.';

 renderCommunity(data);
}
async function refresh(){try{show(await call('GET'))}catch(e){$('context').textContent='Could not load the shared radar. Reload to try again.'}}
$('refresh').onclick=refresh;
$('start').onclick=$('radarAction').onclick=()=>{
 form.reset();
 if(savedCard)for(const [key,value] of Object.entries(savedCard))if(form.elements[key])form.elements[key].value=value;
 $('error').textContent=''; $('entry').showModal();
};
$('about').onclick=()=>$('info').showModal();
for(const button of document.querySelectorAll('.close'))button.onclick=()=>button.closest('dialog').close();
form.onsubmit=async e=>{e.preventDefault();const btn=e.submitter;btn.disabled=true;btn.textContent='Saving…';try{show(await call('POST',Object.fromEntries(new FormData(form))));$('entry').close();$('error').textContent=''}catch(err){$('error').textContent=err.message}finally{btn.disabled=false;btn.textContent='Save and find my twin'}};
$('remove').onclick=async()=>{if(confirm('Remove your card from the shared radar?'))try{show(await call('DELETE'));form.reset()}catch(e){$('context').textContent=e.message}};
refresh();

