/* Shared image tool for the wiki page editor and both scene editors.

   MansionImages.open(editor)    opens the "Insert image" window and drops the picture in at the cursor.
   MansionImages.attach(editor)  lets you paste or drag-and-drop pictures straight into the editor.

   Uploaded pictures are shrunk in the browser (max ~1100px, WebP/JPEG) and stored inside the page itself,
   so no extra storage setup is needed. You can also insert a picture from a link instead. */
(() => {
  'use strict';
  if (window.MansionImages) return;

  const MAX_CHARS = 180000;                                   // target size of one encoded picture (~135 KB)
  const STEPS = [[1100, .82], [1000, .72], [860, .64], [720, .56], [600, .5]];   // [longest side, quality]
  const SIZES = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large'], ['full', 'Full width']];
  const ALIGNS = [['center', 'Centre'], ['left', 'Left, text wraps'], ['right', 'Right, text wraps']];
  const SAFE_SRC = /^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i;
  const TYPES = /^image\/(png|jpe?g|webp|gif|bmp|avif)$/i;

  const kb = chars => Math.max(1, Math.round(chars * 0.75 / 1024)) + ' KB';

  /* ---------- picture -> small data URL ---------- */
  const readImage = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('That file could not be read.'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve({ img, dataUrl: reader.result });
      img.onerror = () => reject(new Error('That file could not be opened as a picture.'));
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  async function fileToSrc(file) {
    if (!TYPES.test(file.type)) throw new Error('Please choose a PNG, JPG, WebP or GIF picture.');
    const { img, dataUrl } = await readImage(file);
    if (/gif$/i.test(file.type) && dataUrl.length <= MAX_CHARS) return dataUrl;       // small GIFs keep their animation
    const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
    let out = '';
    for (const [maxSide, quality] of STEPS) {
      const scale = Math.min(1, maxSide / Math.max(w0, h0));                           // never enlarge
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w0 * scale)); canvas.height = Math.max(1, Math.round(h0 * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      out = canvas.toDataURL('image/webp', quality);
      if (!/^data:image\/webp/.test(out)) {                                            // browser can't write WebP: use JPEG on white
        ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        out = canvas.toDataURL('image/jpeg', quality);
      }
      if (out.length <= MAX_CHARS) return out;
    }
    return out;                                                                        // smallest we could make
  }

  /* ---------- toast (used by paste / drop) ---------- */
  let toastTimer = 0;
  const toast = (message, bad) => {
    let t = document.querySelector('.mi-toast');
    if (!t) { t = document.createElement('div'); t.className = 'mi-toast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = message; t.classList.toggle('bad', !!bad); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 3000);
  };

  /* ---------- put a picture into the editor ---------- */
  const insertFigure = (editor, range, data) => {
    const fig = document.createElement('figure');
    fig.className = `wiki-img wiki-img-${data.size || 'l'} wiki-img-${data.align || 'center'}`;
    const img = document.createElement('img');
    img.src = data.src; img.alt = data.alt || '';
    fig.append(img);
    if (data.caption) { const cap = document.createElement('figcaption'); cap.textContent = data.caption; fig.append(cap); }

    // Always go between blocks (a figure can't live inside a paragraph).
    let anchor = null;
    if (range && editor.contains(range.startContainer)) {
      anchor = range.startContainer;
      while (anchor && anchor.parentNode !== editor) anchor = anchor.parentNode;
    }
    if (anchor === null || anchor === editor) editor.append(fig);
    else if (anchor.nodeType === 1 && anchor.matches('p, div') && !anchor.textContent.trim() && !anchor.querySelector('img, figure')) anchor.before(fig);
    else anchor.after(fig);
    if (!fig.nextElementSibling) { const p = document.createElement('p'); p.append(document.createElement('br')); fig.after(p); }

    editor.focus();
    const next = fig.nextElementSibling, sel = window.getSelection();
    if (next && sel) { const r = document.createRange(); r.selectNodeContents(next); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); }
    editor.dispatchEvent(new Event('input', { bubbles: true }));                      // lets editors mark "unsaved changes"
    return fig;
  };

  const currentRange = editor => {
    const sel = window.getSelection();
    return sel && sel.rangeCount && editor.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0).cloneRange() : null;
  };

  /* ---------- the "Insert image" window ---------- */
  const option = list => list.map(([v, label]) => `<option value="${v}">${label}</option>`).join('');

  function open(editor) {
    if (!editor) return Promise.resolve(null);
    const range = currentRange(editor);
    return new Promise(resolve => {
      const overlay = document.createElement('div');
      overlay.className = 'mi-overlay';
      overlay.innerHTML = `
        <div class="mi-box" role="dialog" aria-modal="true" aria-labelledby="mi-title">
          <h3 id="mi-title">Insert image</h3>
          <label class="mi-field">Upload from your device
            <input type="file" class="mi-file" accept="image/png,image/jpeg,image/webp,image/gif"></label>
          <div class="mi-or">or</div>
          <label class="mi-field">Paste an image link
            <input type="url" class="mi-url" placeholder="https://example.com/picture.png" autocomplete="off"></label>
          <img class="mi-preview" alt="" hidden>
          <label class="mi-field">Description for screen readers (alt text)
            <input type="text" class="mi-alt" maxlength="200" placeholder="e.g. Nova standing on the cliff"></label>
          <label class="mi-field">Caption (optional)
            <input type="text" class="mi-caption" maxlength="300"></label>
          <div class="mi-row">
            <label class="mi-field">Size<select class="mi-size">${option(SIZES)}</select></label>
            <label class="mi-field">Position<select class="mi-align">${option(ALIGNS)}</select></label>
          </div>
          <p class="mi-status" role="status"></p>
          <div class="mi-actions"><button type="button" class="mi-insert" disabled>Insert</button><button type="button" class="mi-cancel">Cancel</button></div>
        </div>`;
      document.body.append(overlay);
      const $ = s => overlay.querySelector(s);
      const file = $('.mi-file'), url = $('.mi-url'), preview = $('.mi-preview'), status = $('.mi-status'), insert = $('.mi-insert');
      $('.mi-size').value = 'l';
      let encoded = '', busy = false;

      const say = (m, bad) => { status.textContent = m; status.classList.toggle('bad', !!bad); };
      const source = () => encoded || (/^https?:\/\//i.test(url.value.trim()) ? url.value.trim() : '');
      const refresh = () => {
        const src = source();
        insert.disabled = busy || !src;
        if (src) { preview.src = src; preview.hidden = false; } else preview.hidden = true;
      };
      const close = value => { document.removeEventListener('keydown', onKey, true); overlay.remove(); resolve(value); };
      const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
      document.addEventListener('keydown', onKey, true);

      file.addEventListener('change', async () => {
        encoded = ''; const f = file.files && file.files[0]; if (!f) { refresh(); return; }
        busy = true; say('Preparing picture…'); refresh();
        try {
          encoded = await fileToSrc(f);
          if (!$('.mi-alt').value) $('.mi-alt').value = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
          say(`Ready (${kb(encoded.length)} after shrinking).` + (encoded.length > MAX_CHARS * 1.3 ? ' This one is large, so the page may get heavy.' : ''));
        } catch (e) { say(e.message, true); }
        busy = false; refresh();
      });
      url.addEventListener('input', () => {
        if (url.value.trim()) { file.value = ''; encoded = ''; }
        const v = url.value.trim();
        say(v && !/^https?:\/\//i.test(v) ? 'The link must start with https://' : '', !!v && !/^https?:\/\//i.test(v));
        refresh();
      });
      insert.addEventListener('click', () => {
        const src = source(); if (!src) return;
        const data = { src, alt: $('.mi-alt').value.trim(), caption: $('.mi-caption').value.trim(), size: $('.mi-size').value, align: $('.mi-align').value };
        close(insertFigure(editor, range, data));
      });
      $('.mi-cancel').addEventListener('click', () => close(null));
      overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(null); });
      file.focus();
    });
  }

  /* ---------- paste / drag-and-drop straight into the editor ---------- */
  const wired = new WeakSet();
  const imageFiles = list => [...(list || [])].filter(f => f && /^image\//i.test(f.type));

  async function addFiles(editor, files, range) {
    for (const f of files) {
      try {
        toast('Preparing picture…');
        const src = await fileToSrc(f);
        insertFigure(editor, range, { src, alt: '', caption: '', size: 'l', align: 'center' });
        range = currentRange(editor);
        toast(`Picture added (${kb(src.length)}). Click it and press Delete to remove it.`);
      } catch (e) { toast(e.message, true); }
    }
  }

  function attach(editor) {
    if (!editor || wired.has(editor)) return;
    wired.add(editor);
    editor.addEventListener('paste', e => {
      if (!editor.isContentEditable) return;
      const files = imageFiles(e.clipboardData && e.clipboardData.files);
      if (!files.length) return;
      e.preventDefault(); addFiles(editor, files, currentRange(editor));
    });
    editor.addEventListener('dragover', e => {
      if (editor.isContentEditable && e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files')) e.preventDefault();
    });
    editor.addEventListener('drop', e => {
      if (!editor.isContentEditable) return;
      const files = imageFiles(e.dataTransfer && e.dataTransfer.files);
      if (!files.length) return;
      e.preventDefault();
      let range = null;
      if (document.caretRangeFromPoint) range = document.caretRangeFromPoint(e.clientX, e.clientY);
      else if (document.caretPositionFromPoint) {
        const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
        if (pos) { range = document.createRange(); range.setStart(pos.offsetNode, pos.offset); range.collapse(true); }
      }
      addFiles(editor, files, range);
    });
  }

  window.MansionImages = { open, attach, SAFE_SRC, _fileToSrc: fileToSrc, _insertFigure: insertFigure };
})();
