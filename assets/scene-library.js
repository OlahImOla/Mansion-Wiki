(() => {
 const cfg=window.MANSION_CONFIG||{},root=document.body.dataset.root||'',host=document.getElementById('scene-list');
 if(!host)return;
 const sess=()=>{try{return JSON.parse(localStorage.getItem('mansion-sb-session')||'null')}catch{return null}};
 const owner=()=>String(sess()?.user?.username||'').toLowerCase()==='olahimola'&&!!sess()?.token;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rpc=async(name,args={})=>{const headers={'Content-Type':'application/json','apikey':cfg.SUPABASE_ANON_KEY};if(cfg.SUPABASE_ANON_KEY.startsWith('eyJ'))headers.Authorization='Bearer '+cfg.SUPABASE_ANON_KEY;let r;try{r=await fetch(cfg.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/'+name,{method:'POST',headers,body:JSON.stringify(args)});}catch{throw new Error('Could not reach Supabase. Check the connection and try again.');}const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch{}if(!r.ok){const detail=[d?.code,d?.message,d?.hint].filter(Boolean).join(' — ')||('HTTP '+r.status);throw new Error('Scene database request failed: '+detail);}return d;};
 async function load(){
   if(!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY){host.innerHTML='<p class="scene-empty">Connect the shared database to load scenes.</p>';return;}
   const d=await rpc('ml_scene_writer_data',{p_token:sess()?.token||''});host.replaceChildren();
   const isOwner=owner();
   let addTile=null;
   // The homepage is a showcase only; scene creation stays on the dedicated Scenes page.
   if(isOwner && !document.body.classList.contains('home')){
     addTile=document.createElement('a');
     addTile.className='scene-card scene-add-card';
     addTile.href=root+'Scene.html?new=1';
     addTile.setAttribute('aria-label','Add a scene');
     addTile.title='Add a scene';
     addTile.textContent='+';
   }
   let addTilePlaced=false;
   const visibleSections=(d.sections||[]).filter(sec=>(d.scenes||[]).some(s=>s.section_id===sec.id));
   (d.sections||[]).forEach(sec=>{
     const docs=(d.scenes||[]).filter(s=>s.section_id===sec.id);
     if(!docs.length)return;
     const h=document.createElement('h3');h.className='scene-era';h.textContent=sec.title;host.append(h);
     const grid=document.createElement('div');grid.className='scene-grid';
     docs.forEach((s,i)=>{
       const card=document.createElement('article');card.className='scene-card scene-card-ordered';
       const number=document.createElement('span');number.className='scene-number';number.textContent=String(i+1).padStart(2,'0');
       const link=document.createElement('a');link.className='scene-card-link';link.href=root+'Scene.html?slug='+encodeURIComponent(s.slug);
       const t=document.createElement('span');t.className='scene-title';t.textContent=s.title;
       const sum=document.createElement('span');sum.className='scene-sum';sum.textContent=s.summary||'';
       const chars=document.createElement('span');chars.className='scene-chars';chars.textContent=(s.characters||[]).join(' · ');
       link.append(t,sum,chars);card.append(number,link);
       if(isOwner){const controls=document.createElement('span');controls.className='scene-order-controls';
         [['↑','up','Move scene up'],['↓','down','Move scene down']].forEach(([label,dir,title])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.setAttribute('aria-label',title);b.disabled=(dir==='up'&&i===0)||(dir==='down'&&i===docs.length-1);b.addEventListener('click',async()=>{b.disabled=true;try{await rpc('ml_scene_writer_move_scene',{p_token:sess()?.token||'',p_id:s.id,p_direction:dir});await load();}catch(e){alert(e.message);b.disabled=false;}});controls.append(b);});
         const edit=document.createElement('a');edit.href=root+'Scene.html?slug='+encodeURIComponent(s.slug)+'&edit=1';edit.className='scene-order-edit';edit.textContent='Edit';controls.append(edit);card.append(controls);}
       grid.append(card);
     });
     if(addTile&&!addTilePlaced&&sec.id===visibleSections[visibleSections.length-1]?.id){grid.append(addTile);addTilePlaced=true;}
     host.append(grid);
   });
   if(addTile&&!addTilePlaced){const grid=document.createElement('div');grid.className='scene-grid';grid.append(addTile);host.append(grid);addTilePlaced=true;}
   if(!(d.scenes||[]).length){const p=document.createElement('p');p.className='scene-empty';p.textContent='No scenes have been written yet.';host.append(p);}
   const chips=document.getElementById('scene-chips');if(chips){chips.replaceChildren();(d.sections||[]).filter(sec=>(d.scenes||[]).some(s=>s.section_id===sec.id)).forEach(sec=>{const a=document.createElement('a');a.href='#';a.textContent=sec.title;a.addEventListener('click',e=>{e.preventDefault();const h=[...host.querySelectorAll('.scene-era')].find(x=>x.textContent===sec.title);h?.scrollIntoView({behavior:'smooth'});});chips.append(a);});}
 }
 load().catch(e=>{host.replaceChildren();const p=document.createElement('p');p.className='scene-empty scene-load-error';p.textContent='Scenes could not be loaded: '+e.message;host.append(p);const retry=document.createElement('button');retry.type='button';retry.className='scene-retry-button';retry.textContent='Try again';retry.addEventListener('click',()=>{retry.disabled=true;load().catch(err=>{p.textContent='Scenes could not be loaded: '+err.message;retry.disabled=false;});});host.append(retry);});
})();