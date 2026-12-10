/* Google-Docs-style scene writer. The database RPCs enforce OlahimOla permissions. */
(() => {
  'use strict';
  const cfg = window.MANSION_CONFIG || {};
  const root = document.body.dataset.root || '';
  const app = document.getElementById('writer-app');
  if (!app) return;
  const $ = (s, p=document) => p.querySelector(s);
  const session = () => { try { return JSON.parse(localStorage.getItem('mansion-sb-session') || 'null'); } catch { return null; } };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const slugify = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90);
  let data = {sections:[], scenes:[]}, current = null, dirty = false;
  const rpc = async (fn,args={}) => {
    const ss = session();
    const headers = {'Content-Type':'application/json','apikey':cfg.SUPABASE_ANON_KEY};
    if (cfg.SUPABASE_ANON_KEY && cfg.SUPABASE_ANON_KEY.startsWith('eyJ')) headers.Authorization='Bearer '+cfg.SUPABASE_ANON_KEY;
    const res = await fetch(cfg.SUPABASE_URL.replace(/\/+$/,'')+'/rest/v1/rpc/'+fn,{method:'POST',headers,body:JSON.stringify(args)});
    const raw=await res.text(); let out=null; try{out=raw?JSON.parse(raw):null;}catch{}
    if(!res.ok) throw new Error(out?.message || 'Save failed ('+res.status+').');
    return out;
  };
  const token = () => session()?.token || '';
  const isOwner = () => (session()?.user?.username || '').toLowerCase()==='olahimola';
  const notice = (msg, bad=false) => { const n=$('#writer-status'); if(n){n.textContent=msg;n.classList.toggle('error',bad);} };
  const cleanHTML = html => {
    const doc = new DOMParser().parseFromString('<div>'+html+'</div>','text/html');
    const allowed = new Set(['DIV','P','H1','H2','H3','STRONG','B','EM','I','U','BR','SPAN','UL','OL','LI','BLOCKQUOTE','FIGURE','FIGCAPTION','IMG']);
    const SAFE_SRC = /^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i, OK_CLASS = /^wiki-img(-(s|m|l|full|left|right|center))?$/;
    const walk = node => {
      [...node.childNodes].forEach(ch => {
        if(ch.nodeType===1){
          if(!allowed.has(ch.tagName)){ ch.replaceWith(...ch.childNodes); return; }
          if(ch.tagName==='IMG' && !SAFE_SRC.test(ch.getAttribute('src')||'')){ ch.remove(); return; }
          [...ch.attributes].forEach(a=>{
            if(ch.tagName==='IMG' && (a.name==='src' || a.name==='alt')) return;
            if((ch.tagName==='IMG' || ch.tagName==='FIGURE') && a.name==='class'){ const keep=a.value.split(/\s+/).filter(c=>OK_CLASS.test(c)); if(keep.length) ch.setAttribute('class',keep.join(' ')); else ch.removeAttribute('class'); return; }
            if(a.name!=='style') ch.removeAttribute(a.name);
            else {
              const size=(ch.style.fontSize||'').match(/^(8|9|10|11|12|14|16|18|20|24|28|32|36|48|60|72)px$/);
              const family=ch.style.fontFamily;
              ch.removeAttribute('style');
              if(size) ch.style.fontSize=size[0];
              if(family && /Times New Roman/i.test(family)) ch.style.fontFamily='Times New Roman,serif';
            }
          });
          walk(ch);
        } else if(ch.nodeType!==3) ch.remove();
      });
    };
    const wrap=doc.body.firstElementChild; walk(wrap); return wrap.innerHTML;
  };
  function shell() {
    app.innerHTML = `
      <div class="sw-top"><div class="sw-brand"><span class="sw-mark">M</span><div><b>Mansion Lore</b><small>Scene writer</small></div></div>
        <input id="doc-title" class="sw-title-input" placeholder="Untitled scene" aria-label="Scene title">
        <span id="writer-status" role="status">All changes saved</span><button id="save-doc" class="sw-save">Save</button>
      </div>
      <div class="sw-layout"><aside class="sw-sidebar"><div class="sw-side-head">DOCUMENTS <button id="new-doc" title="New scene">＋</button></div><button id="new-section" class="sw-new-section">＋ New section</button><div id="sw-doc-list"></div></aside>
        <section class="sw-main"><div class="sw-meta"><input id="doc-summary" placeholder="Add a short scene description…"><select id="doc-section" aria-label="Scene section"></select><input id="doc-characters" placeholder="Characters, separated by commas"></div>
          <div class="sw-toolbar" role="toolbar" aria-label="Text formatting">
            <select id="block-style" title="Text style"><option value="p">Normal text</option><option value="h1">Title</option><option value="h2">Heading 1</option><option value="h3">Heading 2</option></select>
            <select id="font-size" title="Font size"><option>8</option><option>9</option><option>10</option><option selected>12</option><option>14</option><option>16</option><option>18</option><option>20</option><option>24</option><option>28</option><option>32</option><option>36</option><option>48</option><option>60</option><option>72</option></select>
            <span class="sw-tool-sep"></span>
            <button data-cmd="bold" title="Bold"><b>B</b></button><button data-cmd="italic" title="Italic"><i>I</i></button><button id="bold-italic" title="Bold and italic"><b><i>B I</i></b></button>
            <button data-cmd="underline" title="Underline"><u>U</u></button><span class="sw-tool-sep"></span>
            <button data-cmd="insertUnorderedList" title="Bulleted list">• List</button><button data-cmd="insertOrderedList" title="Numbered list">1. List</button><span class="sw-tool-sep"></span>
            <button id="insert-image" title="Insert a picture (you can also paste or drop one into the page)">🖼 Image</button>
          </div>
          <div class="sw-canvas-wrap"><article id="doc-editor" class="sw-paper" contenteditable="true" spellcheck="true"><p><br></p></article></div>
        </section>
      </div>`;
    $('#doc-editor').addEventListener('input',()=>{dirty=true;notice('Unsaved changes');});
    $('#doc-title').addEventListener('input',()=>{dirty=true;notice('Unsaved changes');});
    $('#doc-summary').addEventListener('input',()=>{dirty=true;notice('Unsaved changes');});
    $('#doc-section').addEventListener('change',()=>{dirty=true;notice('Unsaved changes');});
    $('#doc-characters').addEventListener('input',()=>{dirty=true;notice('Unsaved changes');});
    $('#insert-image').addEventListener('mousedown',e=>e.preventDefault());
    $('#insert-image').addEventListener('click',()=>{ if(!window.MansionImages){notice('Image tool failed to load — refresh the page.',true);return;} window.MansionImages.open($('#doc-editor')); });
    if(window.MansionImages) window.MansionImages.attach($('#doc-editor'));
    $('#save-doc').addEventListener('click',saveScene);
    $('#new-doc').addEventListener('click',()=>newScene());
    $('#new-section').addEventListener('click',newSection);
    $('#block-style').addEventListener('change',e=>{ $('#doc-editor').focus(); document.execCommand('formatBlock',false,e.target.value); dirty=true; });
    $('#font-size').addEventListener('change',e=>applyFontSize(e.target.value));
    app.querySelectorAll('[data-cmd]').forEach(b=>{b.addEventListener('mousedown',e=>e.preventDefault());b.addEventListener('click',()=>{ $('#doc-editor').focus();document.execCommand(b.dataset.cmd,false,null);dirty=true; });});
    $('#bold-italic').addEventListener('mousedown',e=>e.preventDefault());
    $('#bold-italic').addEventListener('click',()=>{ $('#doc-editor').focus();document.execCommand('bold',false,null);document.execCommand('italic',false,null);dirty=true; });
    window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
  }
  function applyFontSize(px){
    const sel=window.getSelection(); if(!sel||!sel.rangeCount)return;
    const range=sel.getRangeAt(0); if(range.collapsed)return;
    const span=document.createElement('span'); span.style.fontSize=px+'px';
    try{range.surroundContents(span);}catch{span.append(range.extractContents());range.insertNode(span);}
    sel.removeAllRanges();const r=document.createRange();r.selectNodeContents(span);sel.addRange(r);
    $('#doc-editor').focus();dirty=true;
  }
  function renderList(){
    const host=$('#sw-doc-list');host.replaceChildren();
    data.sections.forEach(sec=>{
      const heading=document.createElement('div');heading.className='sw-section-label';heading.textContent=sec.title;host.append(heading);
      data.scenes.filter(s=>s.section_id===sec.id).forEach((scene,index)=>{
        const row=document.createElement('div');row.className='sw-doc-row';
        const number=document.createElement('span');number.className='sw-doc-number';number.textContent=String(index+1).padStart(2,'0');
        const b=document.createElement('button');b.className='sw-doc-item'+(current?.id===scene.id?' active':'');b.textContent=scene.title;b.addEventListener('click',()=>loadScene(scene));
        const move=document.createElement('span');move.className='sw-doc-move';
        [['↑','up'],['↓','down']].forEach(([label,dir])=>{const m=document.createElement('button');m.type='button';m.textContent=label;m.title=dir==='up'?'Move up':'Move down';m.disabled=(dir==='up'&&index===0)||(dir==='down'&&index===data.scenes.filter(x=>x.section_id===sec.id).length-1);m.addEventListener('click',async()=>{m.disabled=true;try{await rpc('ml_scene_writer_move_scene',{p_token:token(),p_id:scene.id,p_direction:dir});await refresh();}catch(e){notice(e.message,true);m.disabled=false;}});move.append(m);});
        row.append(number,b,move);host.append(row);
      });
    });
    if(!data.sections.length)host.textContent='Create a section to get started.';
  }
  function fillSections(selected){
    const sel=$('#doc-section');sel.innerHTML='';
    data.sections.forEach(s=>{const o=document.createElement('option');o.value=s.id;o.textContent=s.title;sel.append(o);});
    if(selected)sel.value=selected;
  }
  function clearEditor(){
    current=null;$('#doc-title').value='';$('#doc-summary').value='';$('#doc-characters').value='';
    $('#doc-editor').innerHTML='<p><br></p>';fillSections(data.sections[0]?.id);renderList();dirty=false;notice('New scene');
  }
  function loadScene(s){
    if(dirty&&!confirm('Discard unsaved changes?'))return;
    current=s;$('#doc-title').value=s.title;$('#doc-summary').value=s.summary||'';
    $('#doc-characters').value=(s.characters||[]).join(', ');$('#doc-editor').innerHTML=cleanHTML(s.content_html||'');
    fillSections(s.section_id);dirty=false;notice('All changes saved');renderList();
  }
  async function refresh(){
    data=await rpc('ml_scene_writer_data',{p_token:token()})||{sections:[],scenes:[]};
    renderList();fillSections(current?.section_id);
  }
  async function newScene(){
    if(dirty&&!confirm('Discard unsaved changes?'))return;
    if(!data.sections.length){notice('Create a section first.',true);return;}
    clearEditor();$('#doc-section').value=data.sections[0].id;$('#doc-title').focus();
  }
  async function newSection(){
    const title=prompt('Name this scene section (for example, The Great War):');if(!title)return;
    const slug=slugify(title);if(slug.length<2){notice('Please choose a longer section name.',true);return;}
    try{
      notice('Creating section…');
      const row=await rpc('ml_scene_writer_save_section',{p_token:token(),p_id:null,p_title:title,p_slug:slug});
      await refresh();fillSections(row.id);dirty=false;notice('Section created');
    }catch(e){notice(e.message,true);}
  }
  async function saveScene(){
    const title=$('#doc-title').value.trim(), section=$('#doc-section').value;
    if(!title){notice('Give your scene a title first.',true);$('#doc-title').focus();return;}
    if(!section){notice('Create or select a section first.',true);return;}
    const slug=slugify(title);if(slug.length<2){notice('Scene title needs at least two letters or numbers.',true);return;}
    const btn=$('#save-doc');btn.disabled=true;notice('Saving…');
    try{
      const row=await rpc('ml_scene_writer_save_scene',{
        p_token:token(),p_id:current?.id||null,p_section_id:section,p_title:title,p_slug:slug,
        p_summary:$('#doc-summary').value.trim(),p_content_html:cleanHTML($('#doc-editor').innerHTML),
        p_characters:$('#doc-characters').value.split(',').map(x=>x.trim()).filter(Boolean).slice(0,30)
      });
      dirty=false;await refresh();const saved=data.scenes.find(x=>x.id===row.id)||row;loadScene(saved);notice('Saved successfully');
    }catch(e){notice(e.message,true);}
    finally{btn.disabled=false;}
  }
  async function start(){
    if(!cfg.SUPABASE_URL||!cfg.SUPABASE_ANON_KEY){app.textContent='The shared database is not configured.';return;}
    if(!token()){app.innerHTML='<div class="sw-gate"><h2>Log in to Mansion Lore</h2><p>Log in with the OlahimOla account to open the scene writer.</p><a href="'+root+'Profile.html">Go to login / profile</a></div>';return;}
    if(!isOwner()){app.innerHTML='<div class="sw-gate"><h2>Access restricted</h2><p>The scene writer is available only to the OlahimOla account.</p><a href="'+root+'Profile.html">Switch account</a></div>';return;}
    shell();
    try{await refresh();if(data.scenes.length)loadScene(data.scenes[0]);else if(data.sections.length)clearEditor();else notice('Create your first section to begin.');}
    catch(e){app.innerHTML='<div class="sw-gate"><h2>Could not load the writer</h2><p>'+esc(e.message)+'</p><p>Make sure scene_writer_setup.sql has been run in Supabase.</p></div>';}
  }
  start();
})();