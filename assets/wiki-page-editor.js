/* Shared wiki pages.
   - EVERYONE loads the saved version of a page from the database, so edits are visible to all visitors.
   - Only OlahimOla (enforced again by the database) gets the editing controls.
   Uses the ml_wiki_page_data / ml_wiki_page_save RPCs from supabase_patch.sql. */
(() => {
  'use strict';
  const cfg = window.MANSION_CONFIG || {};
  const main = document.querySelector('main');
  const heading = main && main.querySelector('h1');
  if (!main || !heading || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return;

  /* ---- Which page is this? Must match the key used when saving (Lore/....html). ---- */
  /* The page's own data-root ("../", "../../" ...) says how many folders deep it sits, so the key is the
     last (depth + 1) parts of the URL. This works wherever the site is hosted (domain root, a subfolder,
     a folder with a space in its name such as "Mansion Lore", or opened locally) — comparing against the
     host's base path did not, because one side was URL-encoded and the other was not. */
  const root = document.body.dataset.root || '';
  const depth = (root.match(/\.\.\//g) || []).length;
  let rawPath = location.pathname;
  try { rawPath = decodeURIComponent(rawPath); } catch { /* keep the encoded path */ }
  const parts = rawPath.split('/').filter(Boolean);
  if (rawPath.endsWith('/') || !parts.length) parts.push('index.html');       // /Lore/Characters/  -> index.html
  else if (!/\.html?$/i.test(parts[parts.length - 1])) parts[parts.length - 1] += '.html';   // pretty URL /Lore/Maya -> Maya.html
  const pagePath = parts.slice(-(depth + 1)).join('/');
  // The database only stores Lore pages; do nothing on the home page and Story pages.
  if (!/^Lore\/[A-Za-z0-9_./-]+\.html$/.test(pagePath)) return;

  const session = () => { try { return JSON.parse(localStorage.getItem('mansion-sb-session') || 'null'); } catch { return null; } };
  const isOwner = () => String(session()?.user?.username || '').toLowerCase() === 'olahimola' && !!session()?.token;

  const rpc = async (name, args) => {
    const headers = { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY };
    if (cfg.SUPABASE_ANON_KEY.startsWith('eyJ')) headers.Authorization = 'Bearer ' + cfg.SUPABASE_ANON_KEY;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(cfg.SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, {
        method: 'POST', headers, body: JSON.stringify(args), signal: controller.signal, cache: 'no-store'
      });
      const raw = await response.text(); let data = null;
      try { data = raw ? JSON.parse(raw) : null; } catch {}
      if (!response.ok) throw new Error(data?.message || data?.details || `Request failed (${response.status}).`);
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('The wiki service timed out. Please try again.');
      throw error;
    } finally { clearTimeout(timer); }
  };

  /* Allow-list sanitiser: used for everything that is saved AND everything shown to visitors. */
  const clean = html => {
    const doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    const allowed = new Set('A ABBR B BLOCKQUOTE BR CAPTION CODE DD DEL DIV DL DT EM FIGCAPTION FIGURE H1 H2 H3 H4 HR I IMG LI OL P PRE S SMALL SPAN STRONG SUB SUP TABLE TBODY TD TH THEAD TR U UL'.split(' '));
    const drop = new Set('SCRIPT STYLE IFRAME OBJECT EMBED LINK META NOSCRIPT TEMPLATE FORM INPUT BUTTON TEXTAREA SELECT SVG MATH'.split(' '));
    const walk = node => [...node.childNodes].forEach(child => {
      if (child.nodeType === 1) {
        if (drop.has(child.tagName.toUpperCase())) { child.remove(); return; }
        walk(child);                                           // sanitise descendants first...
        if (!allowed.has(child.tagName)) { child.replaceWith(...child.childNodes); return; }   // ...then unwrap unknown tags
        [...child.attributes].forEach(attr => {
          const n = attr.name.toLowerCase(), v = attr.value;
          if (n === 'style') { if (/url\s*\(|expression|javascript/i.test(v)) child.removeAttribute(attr.name); }
          else if (['href', 'src'].includes(n)) {
            if (/^\s*(javascript:|vbscript:|data:text\/html)/i.test(v)) child.removeAttribute(attr.name);
            else if (n === 'src' && /^\s*data:/i.test(v) && !/^\s*data:image\/(png|jpe?g|webp|gif);base64,/i.test(v)) child.removeAttribute(attr.name);   // only real pictures
          }
          else if (!['alt', 'title', 'class', 'colspan', 'rowspan', 'width', 'height', 'data-dyn'].includes(n)) child.removeAttribute(attr.name);
        });
        // Classes added at runtime by other scripts must never be stored.
        if (child.tagName === 'IMG' && !child.getAttribute('src')) { child.remove(); return; }
        child.classList.remove('qol-zoomable', 'wiki-editing');
        if (child.getAttribute('class') === '') child.removeAttribute('class');
      } else if (child.nodeType !== 3) child.remove();
    });
    const wrapper = doc.body.firstElementChild; walk(wrapper); return wrapper.innerHTML;
  };

  /* ---- The editable region = everything after the <h1> (minus blocks other scripts add). ---- */
  let area = main.querySelector('.wiki-editable');
  if (!area) {
    area = document.createElement('div'); area.className = 'wiki-editable';
    const nodes = []; for (let n = heading.nextSibling; n; n = n.nextSibling) nodes.push(n);
    heading.after(area);
    nodes.forEach(n => { if (!(n.nodeType === 1 && n.matches('.qol-related, script'))) area.append(n); });
  }

  /* Blocks that JavaScript builds on the page (never stored, always shown live). */
  const DYNAMIC = ['char-cards'];

  const applySaved = html => {
    const live = {}; DYNAMIC.forEach(id => { const el = area.querySelector('#' + id); if (el) live[id] = el; });
    const tmp = document.createElement('div'); tmp.innerHTML = clean(html);
    DYNAMIC.forEach(id => {
      if (!live[id]) return;
      const placeholder = tmp.querySelector('[data-dyn="' + id + '"]');
      if (placeholder) placeholder.replaceWith(live[id]);
      else { tmp.querySelectorAll('.cc-nation, .char-grid').forEach(e => e.remove()); tmp.append(live[id]); } // pages saved before placeholders existed
    });
    area.replaceChildren(...tmp.childNodes);
    if (typeof window.mansionRefreshArticle === 'function') window.mansionRefreshArticle();
  };

  /* ---- Everyone: fetch and show the shared version. ---- */
  let editing = false;
  /* If the shared version can't be loaded, say so to the owner (visitors just see the built-in page). */
  const warn = message => {
    if (!isOwner()) return;
    let note = main.querySelector('.wiki-load-warning');
    if (!note) { note = document.createElement('p'); note.className = 'wiki-load-warning'; note.setAttribute('role', 'alert'); heading.after(note); }
    note.textContent = message;
  };
  console.info('[wiki] page key: ' + pagePath + ' | ' + (isOwner() ? 'logged in as OlahimOla (edit button on)' : 'not logged in as OlahimOla (edit button off)'));
  rpc('ml_wiki_page_data', { p_path: pagePath }).then(saved => {
    if (saved && saved.content_html && !editing) applySaved(saved.content_html);
  }).catch(error => {
    console.warn('Wiki page content could not be loaded:', error.message);
    warn('⚠ The saved version of this page could not be loaded from the shared database (' + error.message + '). You are seeing the built-in version, so edits saved elsewhere will not appear until this is fixed.');
  });

  /* Image tool (assets/image-tools.js) is only fetched when the owner starts editing. */
  const loadImageTools = () => window.MansionImages ? Promise.resolve() : new Promise(done => {
    const s = document.createElement('script'); s.src = root + 'assets/image-tools.js'; s.onload = s.onerror = () => done(); document.body.append(s);
  });

  /* ---- Owner only: editing controls. ---- */
  let editButton = null, toolbar = null, original = '';
  const removeEditor = () => { editButton?.remove(); toolbar?.remove(); editButton = toolbar = null; editing = false; area.contentEditable = 'false'; area.classList.remove('wiki-editing'); };
  const addEditor = () => {
    if (!isOwner()) { if (editButton) removeEditor(); return; }
    if (editButton) return;
    editButton = document.createElement('button');
    editButton.type = 'button'; editButton.className = 'wiki-edit-launch'; editButton.textContent = 'Edit wiki page';
    heading.insertAdjacentElement('afterend', editButton);
    toolbar = document.createElement('div'); toolbar.className = 'wiki-edit-bar'; toolbar.hidden = true;
    toolbar.innerHTML = '<strong>Wiki page editor</strong><div class="wiki-format-tools"><button type="button" data-cmd="bold"><b>B</b></button><button type="button" data-cmd="italic"><i>I</i></button><button type="button" data-cmd="underline"><u>U</u></button><button type="button" data-block="h2">Heading</button><button type="button" data-block="p">Paragraph</button><button type="button" data-cmd="insertUnorderedList">• List</button><button type="button" data-image title="Insert a picture (you can also paste or drop one into the page)">🖼 Image</button></div><span class="wiki-edit-hint">Changes are shared with everyone.</span><button type="button" data-save>Save page</button><button type="button" data-cancel>Cancel</button><span class="wiki-edit-status" role="status"></span>';
    editButton.after(toolbar);
    const status = toolbar.querySelector('.wiki-edit-status');
    toolbar.querySelectorAll('[data-cmd]').forEach(button => {
      button.addEventListener('mousedown', e => e.preventDefault());
      button.addEventListener('click', () => { document.execCommand(button.dataset.cmd, false, null); area.focus(); });
    });
    toolbar.querySelectorAll('[data-block]').forEach(button => {
      button.addEventListener('mousedown', e => e.preventDefault());
      button.addEventListener('click', () => { document.execCommand('formatBlock', false, button.dataset.block); area.focus(); });
    });
    const imageButton = toolbar.querySelector('[data-image]');
    imageButton.addEventListener('mousedown', e => e.preventDefault());
    imageButton.addEventListener('click', () => {
      if (!window.MansionImages) { status.textContent = 'Image tool is still loading — try again in a second.'; return; }
      status.textContent = ''; window.MansionImages.open(area);
    });
    const finish = () => { editing = false; area.contentEditable = 'false'; area.classList.remove('wiki-editing'); toolbar.hidden = true; editButton.hidden = false; };
    editButton.addEventListener('click', () => {
      original = area.innerHTML; editing = true; status.textContent = '';
      area.contentEditable = 'true'; area.classList.add('wiki-editing');
      DYNAMIC.forEach(id => { const el = area.querySelector('#' + id); if (el) el.contentEditable = 'false'; });
      toolbar.hidden = false; editButton.hidden = true; area.focus();
      loadImageTools().then(() => window.MansionImages && window.MansionImages.attach(area));
    });
    toolbar.querySelector('[data-cancel]').addEventListener('click', () => {
      area.innerHTML = original; finish();
      if (typeof window.mansionRefreshArticle === 'function') window.mansionRefreshArticle();
    });
    toolbar.querySelector('[data-save]').addEventListener('click', async () => {
      const button = toolbar.querySelector('[data-save]');
      button.disabled = true; status.textContent = 'Saving…';
      try {
        const copy = area.cloneNode(true);
        DYNAMIC.forEach(id => {
          const el = copy.querySelector('#' + id); if (!el) return;
          const ph = document.createElement('div'); ph.setAttribute('data-dyn', id); el.replaceWith(ph);
        });
        copy.querySelector('#scenes')?.remove();
        const html = clean(copy.innerHTML);
        if (html.length > 490000) throw new Error('This page is too big to save (' + Math.round(html.length / 1000) + ' KB of 500 KB allowed). Remove or shrink some pictures, or insert them from a link instead of uploading.');
        await rpc('ml_wiki_page_save', { p_token: session()?.token || '', p_path: pagePath, p_content_html: html });
        // Read it back so we know it really reached the shared database.
        const back = await rpc('ml_wiki_page_data', { p_path: pagePath });
        if (!back || back.content_html !== html) throw new Error('The page was sent but could not be confirmed in the shared database. Please try again.');
        finish(); applySaved(back.content_html);
        status.textContent = '';
        const note = document.createElement('span'); note.className = 'wiki-edit-status'; note.textContent = ' Saved — visible to everyone.';
        editButton.after(note); setTimeout(() => note.remove(), 4000);
      } catch (error) { status.textContent = error.message; }
      finally { button.disabled = false; }
    });
  };
  addEditor();
  window.addEventListener('mansion:account-changed', addEditor);
})();
