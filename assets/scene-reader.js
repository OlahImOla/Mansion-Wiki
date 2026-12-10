(() => {
  const cfg=window.MANSION_CONFIG||{}, root=document.body.dataset.root||'';
  const host=document.getElementById('scene-reader');
  if(!host||!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY)return;
  const params=new URLSearchParams(location.search), slug=params.get('slug')||'';
  const session=()=>{try{return JSON.parse(localStorage.getItem('mansion-sb-session')||'null')}catch{return null}};
  const token=()=>session()?.token||'';
  const owner=()=>String(session()?.user?.username||'').toLowerCase()==='olahimola'&&!!token();
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const slugify=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90);
  const rpc=async(name,args={})=>{
    const r=await fetch(cfg.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/'+name,{method:'POST',headers:(()=>{const h={'Content-Type':'application/json','apikey':cfg.SUPABASE_ANON_KEY};if(cfg.SUPABASE_ANON_KEY.startsWith('eyJ'))h.Authorization='Bearer '+cfg.SUPABASE_ANON_KEY;return h;})(),body:JSON.stringify(args)});
    const raw=await r.text();let d=null;try{d=raw?JSON.parse(raw):null}catch{}
    if(!r.ok)throw new Error(d?.message||'Request failed ('+r.status+').');return d;
  };
  const clean=html=>{
    const doc=new DOMParser().parseFromString('<div>'+html+'</div>','text/html'),allowed=new Set(['DIV','P','H1','H2','H3','STRONG','B','EM','I','U','BR','SPAN','UL','OL','LI','BLOCKQUOTE','FIGURE','FIGCAPTION','IMG']),SAFE_SRC=/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i,OK_CLASS=/^wiki-img(-(s|m|l|full|left|right|center))?$/;
    const walk=n=>[...n.childNodes].forEach(ch=>{if(ch.nodeType===1){if(!allowed.has(ch.tagName)){ch.replaceWith(...ch.childNodes);return;}if(ch.tagName==='IMG'&&!SAFE_SRC.test(ch.getAttribute('src')||'')){ch.remove();return;}[...ch.attributes].forEach(a=>{if(ch.tagName==='IMG'&&(a.name==='src'||a.name==='alt'))return;if((ch.tagName==='IMG'||ch.tagName==='FIGURE')&&a.name==='class'){const keep=a.value.split(/\s+/).filter(c=>OK_CLASS.test(c));if(keep.length)ch.setAttribute('class',keep.join(' '));else ch.removeAttribute('class');return;}if(a.name!=='style')ch.removeAttribute(a.name);});walk(ch);}else if(ch.nodeType!==3)ch.remove();});
    const w=doc.body.firstElementChild;walk(w);return w.innerHTML;
  };
  function renderEditor(scene,sections,isNew){
    const sectionOptions=sections.map(s=>`<option value="${esc(s.id)}" ${scene?.section_id===s.id?'selected':''}>${esc(s.title)}</option>`).join('');
    host.innerHTML=`<a href="${root}Story/Scenes/index.html">← All scenes</a>
      <h1>${isNew?'Create a scene': 'Edit scene'}</h1>
      <p class="from">Edit this scene directly on its wiki page.</p>
      <div class="scene-inline-editor">
        <label>Title<input id="scene-title" maxlength="140" value="${esc(scene?.title||'')}" placeholder="Scene title"></label>
        <label>Short description<input id="scene-summary" maxlength="500" value="${esc(scene?.summary||'')}" placeholder="A short description"></label>
        <label>Section<select id="scene-section">${sectionOptions}</select></label>
        <label>Characters<input id="scene-characters" value="${esc((scene?.characters||[]).join(', '))}" placeholder="Separate names with commas"></label>
        <div class="scene-inline-toolbar">
          <button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button>
          <button type="button" data-block="h2">Heading</button><button type="button" data-block="p">Normal text</button><button type="button" data-image title="Insert a picture (you can also paste or drop one into the page)">🖼 Image</button>
        </div>
        <div id="scene-content-editor" class="scene-text scene-content-editable" contenteditable="true">${clean(scene?.content_html||'<p><br></p>')}</div>
        <div class="scene-inline-actions"><button type="button" id="scene-save" class="btn primary">Save scene</button><a href="${root}Story/Scenes/index.html">Cancel</a><span id="scene-edit-status" role="status"></span></div>
      </div>`;
    host.querySelectorAll('[data-cmd]').forEach(b=>b.addEventListener('mousedown',e=>e.preventDefault()));
    host.querySelectorAll('[data-cmd]').forEach(b=>b.addEventListener('click',()=>{document.execCommand(b.dataset.cmd,false,null);}));
    host.querySelectorAll('[data-block]').forEach(b=>b.addEventListener('click',()=>{document.execCommand('formatBlock',false,b.dataset.block);}));
    const sceneEditor=host.querySelector('#scene-content-editor'),imageBtn=host.querySelector('[data-image]');
    imageBtn.addEventListener('mousedown',e=>e.preventDefault());
    imageBtn.addEventListener('click',()=>{if(!window.MansionImages){host.querySelector('#scene-edit-status').textContent='Image tool failed to load — refresh the page.';return;}window.MansionImages.open(sceneEditor);});
    if(window.MansionImages)window.MansionImages.attach(sceneEditor);
    host.querySelector('#scene-save').addEventListener('click',async()=>{
      const title=host.querySelector('#scene-title').value.trim(), section=host.querySelector('#scene-section').value, slugValue=slugify(title), status=host.querySelector('#scene-edit-status'), btn=host.querySelector('#scene-save');
      if(!title||!section||slugValue.length<2){status.textContent='Enter a title and choose a section.';return;}
      btn.disabled=true;status.textContent='Saving…';
      try{
        const row=await rpc('ml_scene_writer_save_scene',{p_token:token(),p_id:scene?.id||null,p_section_id:section,p_title:title,p_slug:slugValue,p_summary:host.querySelector('#scene-summary').value.trim(),p_content_html:clean(host.querySelector('#scene-content-editor').innerHTML),p_characters:host.querySelector('#scene-characters').value.split(',').map(x=>x.trim()).filter(Boolean)});
        location.href=root+'Scene.html?slug='+encodeURIComponent(row.slug);
      }catch(e){status.textContent=e.message;btn.disabled=false;}
    });
  }
  function renderScene(s){
    document.title=s.title+' – Mansion Lore';
    const meta=[s.section_title,(s.characters||[]).join(' · ')].filter(Boolean).join(' · ');
    host.innerHTML=`<div class="crumbs"><a href="${root}index.html">Mansion Lore</a> › <a href="${root}Story/Scenes/index.html">Scenes</a></div>
      <a class="scene-back" href="${root}Story/Scenes/index.html">← All scenes</a>
      <h1>${esc(s.title)}</h1><div class="from">${esc(meta)}</div>
      <div class="scene-text">${clean(s.content_html||'')}</div>`;
    if(owner()){
      const edit=document.createElement('button');edit.className='btn scene-edit-button';edit.textContent='Edit scene';
      edit.addEventListener('click',()=>renderEditor(s,window.__sceneSections||[],false));
      host.insertBefore(edit,host.querySelector('.scene-text'));
    }
  }
  async function start(){
    if(!owner()&&params.has('new')){host.innerHTML='<h1>Log in required</h1><p>Only OlahimOla can create scenes.</p><a href="'+root+'Profile.html">Log in</a>';return;}
    const data=await rpc('ml_scene_writer_data',{p_token:token()});window.__sceneSections=data.sections||[];
    if(params.has('new')){
      if(!owner()){host.innerHTML='<h1>Access restricted</h1>';return;}
      renderEditor(null,data.sections,true);return;
    }
    const scene=(data.scenes||[]).find(s=>s.slug===slug);
    if(!scene){host.innerHTML='<a href="'+root+'Story/Scenes/index.html">← All scenes</a><h1>Scene not found</h1>';return;}
    if(params.has('edit')){
      if(!owner()){renderScene(scene);return;}
      renderEditor(scene,data.sections||[],false);return;
    }
    renderScene(scene);
  }
  start().catch(e=>host.innerHTML='<h1>Could not load scene</h1><p>'+esc(e.message)+'</p>');
})();