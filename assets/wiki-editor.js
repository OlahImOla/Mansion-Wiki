(() => {
  const cfg=window.MANSION_CONFIG||{}, root=document.body.dataset.root||'';
  const main=document.querySelector('main');
  if(!main || !/\/Lore\//i.test(location.pathname) || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return;
  const session=()=>{try{return JSON.parse(localStorage.getItem('mansion-sb-session')||'null')}catch{return null}};
  const isOwner=()=>String(session()?.user?.username||'').toLowerCase()==='olahimola' && !!session()?.token;
  const path=decodeURIComponent(location.pathname.replace(/^\//,''));
  const rpc=async(name,args)=>{
    const res=await fetch(cfg.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/'+name,{
      method:'POST',headers:{'Content-Type':'application/json','apikey':cfg.SUPABASE_ANON_KEY},
      body:JSON.stringify(args)
    });
    const raw=await res.text();let data=null;try{data=raw?JSON.parse(raw):null}catch{}
    if(!res.ok)throw new Error(data?.message||'Could not save this wiki page ('+res.status+').');
    return data;
  };
  const h1=main.querySelector('h1'); if(!h1) return;
  const area=document.createElement('div');area.className='wiki-editable';
  const start=h1.nextSibling;
  let node=start;
  while(node){const next=node.nextSibling;area.append(node);node=next;}
  main.append(area);
  let original='',editing=false;
  const controls=document.createElement('div');controls.className='wiki-edit-controls';
  const edit=document.createElement('button');edit.type='button';edit.textContent='Edit wiki page';
  const save=document.createElement('button');save.type='button';save.textContent='Save changes';save.hidden=true;
  const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.hidden=true;
  const status=document.createElement('span');status.setAttribute('role','status');
  controls.append(edit,save,cancel,status);
  if(isOwner()) h1.after(controls);
  function setEditing(on){
    editing=on;area.contentEditable=on?'true':'false';area.classList.toggle('wiki-editing',on);
    edit.hidden=on;save.hidden=!on;cancel.hidden=!on;
    status.textContent=on?'Editing mode — select and edit the page content.':'';
  }
  edit.addEventListener('click',()=>{original=area.innerHTML;setEditing(true);});
  cancel.addEventListener('click',()=>{area.innerHTML=original;setEditing(false);status.textContent='Changes discarded.';});
  save.addEventListener('click',async()=>{
    save.disabled=true;status.textContent='Saving…';
    try{await rpc('ml_wiki_page_save',{p_token:session().token,p_path:path,p_content_html:area.innerHTML});original=area.innerHTML;setEditing(false);status.textContent='Wiki page saved.';}
    catch(e){status.textContent=e.message;}
    finally{save.disabled=false;}
  });
  (async()=>{
    try{
      const row=await rpc('ml_wiki_page_data',{p_path:path});
      if(row?.content_html){area.innerHTML=row.content_html;}
    }catch(e){if(isOwner())status.textContent='Wiki editor is not set up yet. Run the wiki editor SQL setup.';}
  })();
})();