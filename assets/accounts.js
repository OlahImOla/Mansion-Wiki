/* =====================================================================
   ACCOUNTS, COMMENTS & PROFILES
   Loaded on every page by assets/qol.js. It adds:
     - a Log in / profile button in the header
     - a sign-up / log-in window (username + password)
     - a comment section at the bottom of every scene page
     - the profile page (Profile.html): click your name or picture to edit
       them, and see every comment you've made

   WHERE THE DATA LIVES
   - If assets/config.js has a Supabase URL + key, everything is stored in
     your free Supabase database, so all visitors share accounts/comments.
     (Database setup: supabase_setup.sql. Walkthrough: SETUP.md.)
   - If config.js is empty, it falls back to "this device only" mode using
     the browser's localStorage, so the site never breaks.
   Both modes implement the same small interface (see remoteBackend /
   localBackend below), and the page code only talks to that interface.
   ===================================================================== */
(() => {
  'use strict';
  if (window.__mansionAccounts) return;
  window.__mansionAccounts = true;

  const CFG = window.MANSION_CONFIG || {};
  const REMOTE = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const root = document.body.dataset.root || '';
  const MAX_COMMENT = 1000, MAX_NAME = 30;

  /* ------------------------------------------------------------------
     Small helpers
     ------------------------------------------------------------------ */
  // h('div', {class:'x', onclick:fn}, child, 'text', ...) builds DOM safely (no innerHTML,
  // so nothing a visitor types can ever run as code).
  const h = (tag, attrs, ...kids) => {
    const e = document.createElement(tag);
    for (const k in (attrs || {})) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); });
    return e;
  };
  const fmtDate = ts => new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const fmtFull = ts => new Date(ts).toLocaleString();
  const ago = ts => {
    const s = (Date.now() - ts) / 1000;
    if (s < 60) return 'just now';
    const m = s / 60; if (m < 60) return Math.floor(m) + ' min ago';
    const hr = m / 60; if (hr < 24) return Math.floor(hr) + ' hr ago';
    const d = hr / 24; if (d < 7) { const n = Math.floor(d); return n + (n === 1 ? ' day ago' : ' days ago'); }
    return fmtDate(ts);
  };
  const read = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? fallback : v; } catch { return fallback; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const drop = k => { try { localStorage.removeItem(k); } catch {} };

  const checkUsername = u => { if (!/^[A-Za-z0-9_]{3,20}$/.test(u)) throw new Error('Username must be 3–20 letters, numbers or underscores.'); };
  const checkPassword = p => {
    if (p.length < 6) throw new Error('Password must be at least 6 characters.');
    if (p.length > 72) throw new Error('That password is too long (72 characters max).');
  };

  /* Shapes used by the page code (both backends return these):
       user    { id, username, display, avatar, created }
       comment { id, scene, uid, parent, text, ts, edited }          */

  /* ------------------------------------------------------------------
     REMOTE backend: Supabase (database + functions from supabase_setup.sql)
     ------------------------------------------------------------------ */
  function remoteBackend() {
    const base = CFG.SUPABASE_URL.replace(/\/+$/, '');
    const key = CFG.SUPABASE_ANON_KEY;
    const S = 'mansion-sb-session';                      // { token, user }
    const sess = () => read(S, null);
    const U = r => r && { id: r.id, username: r.username, display: r.display_name, avatar: r.avatar || '', created: Date.parse(r.created_at) };
    const C = r => ({ id: r.id, scene: r.scene, uid: r.account_id, parent: r.parent_id || null, text: r.body, ts: Date.parse(r.created_at), edited: r.edited_at ? Date.parse(r.edited_at) : 0 });

    async function call(path, opts) {
      const headers = { apikey: key, 'Content-Type': 'application/json' };
      if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;   // legacy JWT-style keys
      let res, txt;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        res = await fetch(base + path, Object.assign({ headers, signal: controller.signal }, opts));
        txt = await res.text();
      } catch (ex) {
        if (ex && ex.name === 'AbortError') throw new Error('The database took too long to respond. Please try again.');
        throw new Error("Couldn't reach the server. Check your connection and try again.");
      } finally { clearTimeout(timeout); }
      let data = null;
      if (txt) { try { data = JSON.parse(txt); } catch { /* not json */ } }
      if (!res.ok) throw new Error((data && data.message) || 'Something went wrong (' + res.status + ').');
      return data;
    }
    const rpc = (fn, args) => call('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });
    const get = path => call('/rest/v1/' + path);
    const token = () => { const s = sess(); if (!s) throw new Error('Please log in first.'); return s.token; };
    const PROFILE_COLS = 'id,username,display_name,avatar,created_at';
    const keepUser = r => { const s = sess(); const user = U(r); if (s && user) write(S, { token: s.token, user }); return user; };
    const begin = r => { const user = U(r.user); write(S, { token: r.token, user }); return user; };

    return {
      mode: 'remote',
      keys: [S],
      cached: () => { const s = sess(); return s ? s.user : null; },
      async verify() {                                  // is the saved login still valid?
        const s = sess(); if (!s) return null;
        try {
          const r = await rpc('ml_me', { p_token: s.token });
          if (!r) { drop(S); return null; }
          return keepUser(r);
        } catch { return s.user; }                      // offline: keep what we have
      },
      async signUp(username, password) { checkUsername(username); checkPassword(password); return begin(await rpc('ml_signup', { p_username: username, p_password: password })); },
      async logIn(username, password) { return begin(await rpc('ml_login', { p_username: username, p_password: password })); },
      logOut() { const s = sess(); drop(S); if (s) rpc('ml_logout', { p_token: s.token }).catch(() => {}); },

      async profileByName(name) {
        const rows = await get('profiles?username_lc=eq.' + encodeURIComponent(String(name).toLowerCase()) + '&select=' + PROFILE_COLS + '&limit=1');
        return U(rows[0]) || null;
      },
      async sceneThread(scene) {
        const rows = await get('comments?scene=eq.' + encodeURIComponent(scene) + '&select=*&order=created_at.asc&limit=500');
        const comments = rows.map(C), users = {};
        const ids = [...new Set(comments.map(c => c.uid))];
        if (ids.length) (await get('profiles?id=in.(' + ids.join(',') + ')&select=' + PROFILE_COLS)).forEach(r => { users[r.id] = U(r); });
        return { comments, users };
      },
      async sceneStats(scene) { return await rpc('ml_scene_stats', { p_scene: scene, p_token: sess() ? sess().token : '' }); },
      async recordView(scene, viewer) { return await rpc('ml_record_scene_view', { p_scene: scene, p_viewer: viewer }); },
      async toggleSceneLike(scene) { return await rpc('ml_toggle_scene_like', { p_token: token(), p_scene: scene }); },
      async addReply(scene, parent, text) { return C(await rpc('ml_add_reply', { p_token: token(), p_scene: scene, p_parent: parent, p_body: text })); },
      async commentsByUser(id) { return (await get('comments?account_id=eq.' + encodeURIComponent(id) + '&select=*&order=created_at.desc&limit=300')).map(C); },

      async addComment(scene, text) { return C(await rpc('ml_add_comment', { p_token: token(), p_scene: scene, p_body: text })); },
      async editComment(id, text) { return C(await rpc('ml_edit_comment', { p_token: token(), p_id: id, p_body: text })); },
      async deleteComment(id) { await rpc('ml_delete_comment', { p_token: token(), p_id: id }); },

      async setDisplay(name) { return keepUser(await rpc('ml_set_display_name', { p_token: token(), p_name: name })); },
      async setAvatar(dataUrl) { return keepUser(await rpc('ml_set_avatar', { p_token: token(), p_avatar: dataUrl })); },
      async changePassword(oldPw, newPw) { checkPassword(newPw); await rpc('ml_change_password', { p_token: token(), p_old: oldPw, p_new: newPw }); }
    };
  }

  /* ------------------------------------------------------------------
     LOCAL backend: this device only (used until config.js is filled in)
     ------------------------------------------------------------------ */
  function localBackend() {
    const K_USERS = 'mansion-users', K_COMMENTS = 'mansion-comments', K_SESSION = 'mansion-session', K_SCENE_VIEWS = 'mansion-scene-views', K_SCENE_LIKES = 'mansion-scene-likes', K_VIEWER = 'mansion-scene-seen';
    const users = () => read(K_USERS, {});
    const rawUser = name => users()[String(name || '').toLowerCase()] || null;
    const saveUser = u => { const all = users(); all[u.key] = u; return write(K_USERS, all); };
    const U = r => r && { id: r.key, username: r.username, display: r.display, avatar: r.avatar || '', created: r.created };
    const C = r => ({ id: r.id, scene: r.scene, uid: r.user, parent: r.parent || null, text: r.text, ts: r.ts, edited: r.edited || 0 });
    const comments = () => read(K_COMMENTS, []);
    const sessionKey = () => { try { return localStorage.getItem(K_SESSION); } catch { return null; } };
    const setSession = k => { try { k ? localStorage.setItem(K_SESSION, k) : localStorage.removeItem(K_SESSION); } catch {} };
    const meRaw = () => { const k = sessionKey(); return k ? rawUser(k) : null; };
    const needMe = () => { const u = meRaw(); if (!u) throw new Error('Please log in first.'); return u; };
    const newId = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    const toHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
    const makeSalt = () => {
      const a = new Uint8Array(16);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a); else for (let i = 0; i < 16; i++) a[i] = Math.floor(Math.random() * 256);
      return toHex(a);
    };
    async function hashPassword(pw, salt) {
      if (window.crypto && crypto.subtle) {
        try {
          const enc = new TextEncoder();
          const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
          const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, k, 256);
          return 'pbkdf2:' + toHex(bits);
        } catch { /* fall through */ }
      }
      let a = 0xdeadbeef, b = 0x41c6ce57;
      const str = salt + pw;
      for (let round = 0; round < 2000; round++) {
        for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
        a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
        b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
      }
      return 'basic:' + (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
    }

    return {
      mode: 'local',
      keys: [K_USERS, K_COMMENTS, K_SESSION],
      cached: () => U(meRaw()),
      verify: async () => U(meRaw()),
      async signUp(username, password) {
        checkUsername(username); checkPassword(password);
        if (rawUser(username)) throw new Error('That username is already taken.');
        const salt = makeSalt();
        const u = { key: username.toLowerCase(), username, display: username, salt, hash: await hashPassword(password, salt), avatar: '', created: Date.now() };
        if (!saveUser(u)) throw new Error("Couldn't save your account. Browser storage may be full or disabled.");
        setSession(u.key); return U(u);
      },
      async logIn(username, password) {
        const u = rawUser(username);
        if (!u || (await hashPassword(password, u.salt)) !== u.hash) throw new Error('Wrong username or password.');
        setSession(u.key); return U(u);
      },
      logOut: () => setSession(null),
      profileByName: async name => U(rawUser(name)),
      async sceneThread(scene) {
        const list = comments().filter(c => c.scene === scene).sort((a, b) => a.ts - b.ts).map(C), map = {};
        list.forEach(c => { if (!map[c.uid]) map[c.uid] = U(rawUser(c.uid)); });
        return { comments: list, users: map };
      },
      async sceneStats(scene) { const likes = read(K_SCENE_LIKES, {}), views = read(K_SCENE_VIEWS, {}), meKey = meRaw() && meRaw().key; const voters = likes[scene] || []; return { views: views[scene] || 0, likes: voters.length, liked: !!meKey && voters.includes(meKey) }; },
      async recordView(scene) { const v = read(K_SCENE_VIEWS, {}), seen = read(K_VIEWER, {}); if (!seen[scene]) { v[scene] = (v[scene] || 0) + 1; seen[scene] = true; write(K_SCENE_VIEWS, v); write(K_VIEWER, seen); } return { views: v[scene] || 0 }; },
      async toggleSceneLike(scene) { const me = needMe(), all = read(K_SCENE_LIKES, {}), voters = all[scene] || [], i = voters.indexOf(me.key); if (i >= 0) voters.splice(i, 1); else voters.push(me.key); all[scene] = voters; write(K_SCENE_LIKES, all); return { likes: voters.length, liked: i < 0 }; },
      async addReply(scene, parent, text) { const me = needMe(), all = comments(), root = all.find(x => x.id === parent && x.scene === scene && !x.parent); if (!root) throw new Error('That comment cannot be replied to.'); const c = { id: newId(), scene, user: me.key, parent, text: text.trim().slice(0, MAX_COMMENT), ts: Date.now() }; all.push(c); if (!write(K_COMMENTS, all)) throw new Error("Couldn't save your reply. Browser storage may be full."); return C(c); },
      commentsByUser: async id => comments().filter(c => c.user === id).sort((a, b) => b.ts - a.ts).map(C),
      async addComment(scene, text) {
        const me = needMe(), all = comments();
        const c = { id: newId(), scene, user: me.key, text: text.trim().slice(0, MAX_COMMENT), ts: Date.now() };
        all.push(c);
        if (!write(K_COMMENTS, all)) throw new Error("Couldn't save your comment. Browser storage may be full.");
        return C(c);
      },
      async editComment(id, text) {
        const me = needMe(), all = comments(), c = all.find(x => x.id === id && x.user === me.key);
        if (!c) throw new Error('Comment not found.');
        c.text = text.trim().slice(0, MAX_COMMENT); c.edited = Date.now(); write(K_COMMENTS, all); return C(c);
      },
      async deleteComment(id) { const me = needMe(); write(K_COMMENTS, comments().filter(x => !(x.id === id && x.user === me.key) && x.parent !== id)); },
      async setDisplay(name) {
        const me = needMe(), v = name.trim().replace(/\s+/g, ' ');
        if (!v) throw new Error("Your name can't be empty.");
        me.display = v.slice(0, MAX_NAME);
        if (!saveUser(me)) throw new Error("Couldn't save your name."); return U(me);
      },
      async setAvatar(dataUrl) {
        const me = needMe(); me.avatar = dataUrl;
        if (!saveUser(me)) throw new Error("Couldn't save the picture. Browser storage may be full."); return U(me);
      },
      async changePassword(oldPw, newPw) {
        const me = needMe(); checkPassword(newPw);
        if ((await hashPassword(oldPw, me.salt)) !== me.hash) throw new Error('Current password is wrong.');
        me.salt = makeSalt(); me.hash = await hashPassword(newPw, me.salt); saveUser(me);
      }
    };
  }

  const backend = REMOTE ? remoteBackend() : localBackend();
  let me = backend.cached();            // the logged-in user (or null), kept up to date below

  /* ------------------------------------------------------------------
     Redraw registry: every widget registers a function; refresh() re-runs
     them all (after log in/out, or a change made in another tab).
     ------------------------------------------------------------------ */
  const redraws = [];
  const refresh = () => { redraws.forEach(fn => fn()); window.dispatchEvent(new Event('mansion:account-changed')); };
  addEventListener('storage', e => {
    if (!e.key || backend.keys.includes(e.key)) { me = backend.cached(); refresh(); }
  });

  /* ------------------------------------------------------------------
     Avatars
     ------------------------------------------------------------------ */
  const hueOf = s => { let n = 0; for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n % 360; };
  function avatar(u, size) {
    const el = h('span', { class: 'av', style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px` });
    if (u && u.avatar) el.append(h('img', { src: u.avatar, alt: '', draggable: 'false' }));
    else {
      el.style.background = `hsl(${hueOf(u ? u.id : '?')} 45% 42%)`;
      el.textContent = (u ? u.display : '?').trim().charAt(0).toUpperCase() || '?';
    }
    return el;
  }
  // Centre-crops to a square and shrinks it so it's small enough to store.
  function processImage(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error('Please choose an image file.'));
      if (file.size > 15e6) return reject(new Error('That image is too large (15 MB max).'));
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
        c.width = c.height = 192;
        const g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, 192, 192);
        g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 192, 192);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that image.")); };
      img.src = url;
    });
  }

  /* A scene id is e.g. "Story/Scenes/Flawless.html" (same as "path" in scenes.js) */
  const prettify = file => decodeURIComponent(file.replace(/\.html?$/i, '').replace(/_/g, ' '));
  const sceneTitle = id => { const hit = (window.SCENES || []).find(s => s.path === id); return hit ? hit.title : prettify(id.split('/').pop()); };
  const profileHref = u => root + 'Profile.html?u=' + encodeURIComponent(u.username);

  /* ------------------------------------------------------------------
     Log in / sign up window
     ------------------------------------------------------------------ */
  let dlg, setMode;
  function buildAuthDialog() {
    let mode = 'login';
    const tabLogin = h('button', { type: 'button', role: 'tab' }, 'Log in');
    const tabSignup = h('button', { type: 'button', role: 'tab' }, 'Sign up');
    const title = h('h3', { id: 'auth-title', class: 'auth-title' });
    const fUser = h('input', { type: 'text', name: 'username', required: true, maxlength: 20, autocapitalize: 'none', spellcheck: 'false' });
    const fPass = h('input', { type: 'password', name: 'password', required: true, maxlength: 72 });
    const fPass2 = h('input', { type: 'password', name: 'confirm', maxlength: 72, autocomplete: 'new-password' });
    const confirmRow = h('label', null, 'Confirm password', fPass2);
    const hint = h('p', { class: 'auth-hint' });
    const err = h('p', { class: 'auth-err', role: 'alert' });
    const submit = h('button', { type: 'submit', class: 'btn primary' });
    const cancel = h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, 'Cancel');
    const offline = REMOTE ? null : h('p', { class: 'auth-hint' }, 'Offline mode: accounts and comments are saved only on this device.');

    setMode = m => {
      mode = m; err.textContent = '';
      const login = m === 'login';
      tabLogin.setAttribute('aria-selected', login); tabSignup.setAttribute('aria-selected', !login);
      title.textContent = login ? 'Welcome back' : 'Create an account';
      confirmRow.hidden = login; fPass2.required = !login;
      fUser.autocomplete = 'username'; fPass.autocomplete = login ? 'current-password' : 'new-password';
      hint.textContent = login ? '' : 'Usernames are 3–20 letters, numbers or underscores. Passwords need 6+ characters.';
      submit.textContent = login ? 'Log in' : 'Create account';
    };
    tabLogin.addEventListener('click', () => setMode('login'));
    tabSignup.addEventListener('click', () => setMode('signup'));

    const form = h('form', { class: 'auth-form' },
      h('div', { class: 'auth-tabs', role: 'tablist' }, tabLogin, tabSignup),
      title,
      h('label', null, 'Username', fUser),
      h('label', null, 'Password', fPass),
      confirmRow, hint, err, offline,
      h('div', { class: 'auth-actions' }, cancel, submit));
    form.addEventListener('submit', async e => {
      e.preventDefault(); err.textContent = ''; submit.disabled = true;
      const label = submit.textContent; submit.textContent = 'Please wait…';
      try {
        const name = fUser.value.trim(), pw = fPass.value;
        if (mode === 'login') me = await backend.logIn(name, pw);
        else { if (pw !== fPass2.value) throw new Error("Those passwords don't match."); me = await backend.signUp(name, pw); }
        fPass.value = fPass2.value = '';
        dlg.close(); refresh();
      } catch (ex) { err.textContent = ex.message; }
      finally { submit.disabled = false; submit.textContent = label; }
    });

    dlg = h('dialog', { class: 'auth-dlg', 'aria-labelledby': 'auth-title' }, form);
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    document.body.append(dlg);
  }
  function openAuth(mode) {
    if (!dlg) buildAuthDialog();
    setMode(mode || 'login');
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    dlg.querySelector('input').focus();
  }

  /* ------------------------------------------------------------------
     Header button
     ------------------------------------------------------------------ */
  let redrawHeader = () => {};
  function mountHeader() {
    const top = document.querySelector('.top');
    if (!top) return;
    const slot = h('div', { class: 'acct-slot' });
    slot.setAttribute('data-header-account', '');
    top.append(slot);
    redrawHeader = () => {
      slot.replaceChildren();
      if (!me) slot.append(h('button', { type: 'button', class: 'acct-login', onclick: () => openAuth('login') }, 'Log in'));
      else slot.append(h('a', { class: 'acct-chip', href: root + 'Profile.html', title: 'Your profile' }, avatar(me, 30), h('span', { class: 'acct-name' }, me.display)));
    };
    redraws.push(redrawHeader);
  }

  /* ------------------------------------------------------------------
     Comment section (scene pages only)
     ------------------------------------------------------------------ */
  function mountComments() {
    const main = document.querySelector('main');
    if (!main) return;
    // Dynamic Scene.html pages identify their scene from the URL. Mount the
    // discussion immediately; it must not depend on the separate scene reader
    // finishing its Supabase request first.
    const explicitSceneId = document.body.dataset.sceneId || '';
    const m = location.pathname.match(/Story\/Scenes\/([^\/]+?)(?:\.html?)?$/i);
    const dynamicSlug = new URLSearchParams(location.search).get('slug');
    const isDynamicScene = /(?:^|\/)Scene\.html$/i.test(location.pathname) && !!dynamicSlug;
    const name = explicitSceneId ? explicitSceneId.replace(/^.*\//, '').replace(/\.html?$/i, '') : (m ? decodeURIComponent(m[1]) : (isDynamicScene ? dynamicSlug : null));
    if (!name || /^(index|_TEMPLATE)$/i.test(name)) return;
    // The scene URL is authoritative. Do not hide the discussion because a theme or
    // dynamically-rendered article uses a different story-content wrapper.
    if (main.__mansionCommentsMounted) return;
    main.__mansionCommentsMounted = true;
    const sceneId = explicitSceneId || ('Story/Scenes/' + name + '.html');

    const engagement = h('section', { class: 'scene-engagement', 'aria-label': 'Scene engagement' });
    const statsState = { views: 0, likes: 0, liked: false };
    const statsLine = h('div', { class: 'scene-stats' });
    const likeButton = h('button', { type: 'button', class: 'btn scene-like' }, '♡ Like');
    const viewLabel = h('span', { class: 'scene-view-count' }, 'Loading views…');
    const likeLabel = h('span', { class: 'scene-like-count' }, '0 likes');
    statsLine.append(viewLabel, likeLabel, likeButton);
    engagement.append(statsLine);
    async function updateStats() {
      try { const s = await backend.sceneStats(sceneId); statsState.views = Number(s.views || 0); statsState.likes = Number(s.likes || 0); statsState.liked = !!s.liked; }
      catch (_) { /* counts remain available when the service is configured */ }
      viewLabel.textContent = statsState.views.toLocaleString() + (statsState.views === 1 ? ' view' : ' views');
      likeLabel.textContent = statsState.likes.toLocaleString() + (statsState.likes === 1 ? ' like' : ' likes');
      likeButton.textContent = (statsState.liked ? '♥ Liked' : '♡ Like');
      likeButton.classList.toggle('is-liked', statsState.liked);
      likeButton.disabled = false;
      likeButton.title = me ? (statsState.liked ? 'Unlike this scene' : 'Like this scene') : 'Log in to like this scene';
    }
    likeButton.addEventListener('click', async () => {
      if (!me) { openAuth('login'); return; }
      likeButton.disabled = true;
      try { const s = await backend.toggleSceneLike(sceneId); statsState.likes = Number(s.likes || 0); statsState.liked = !!s.liked; await updateStats(); }
      catch (ex) { likeButton.title = ex.message; }
      finally { likeButton.disabled = false; }
    });
    const viewerKey = (() => { try { let v = localStorage.getItem('mansion-viewer-id'); if (!v) { v = (crypto.randomUUID ? crypto.randomUUID() : 'v' + Math.random().toString(36).slice(2) + Date.now()); localStorage.setItem('mansion-viewer-id', v); } return v; } catch (_) { return 'v' + Math.random().toString(36).slice(2); } })();
    backend.recordView(sceneId, viewerKey).then(updateStats).catch(updateStats);
    updateStats();

    const count = h('span', { class: 'c-count' });
    const composeBox = h('div', { class: 'c-compose' });
    const list = h('ul', { class: 'c-list' });
    const section = h('section', { class: 'comments', id: 'comments' }, h('h2', null, 'Comments ', count), composeBox, list);
    const related = main.querySelector('.qol-related');          // keep comments right after the story
    if (related) related.before(engagement, section); else main.append(engagement, section);

    let thread = { comments: [], users: {} }, status = 'loading', loadError = '';
    let draft = '', editingId = null, confirmId = null, replyToId = null, flashed = false, ticket = 0;

    async function load() {
      const t = ++ticket;
      try { const r = await Promise.race([backend.sceneThread(sceneId), new Promise((_, reject) => setTimeout(() => reject(new Error('Comments took too long to load. Please try again.')), 13000))]); if (t !== ticket) return; thread = r; status = 'ok'; }
      catch (ex) { if (t !== ticket) return; status = 'error'; loadError = ex.message; }
      drawList();
    }

    function drawCompose() {
      composeBox.replaceChildren();
      if (!me) {
        composeBox.append(h('p', { class: 'c-login' }, 'Join the conversation: ',
          h('button', { class: 'linkbtn', type: 'button', onclick: () => openAuth('login') }, 'log in'), ' or ',
          h('button', { class: 'linkbtn', type: 'button', onclick: () => openAuth('signup') }, 'create an account'), ' to comment.'));
        return;
      }
      const ta = h('textarea', { class: 'c-input', rows: 3, maxlength: MAX_COMMENT, placeholder: 'Share your thoughts on this scene…', 'aria-label': 'Write a comment' });
      ta.value = draft;
      const counter = h('span', { class: 'c-counter' });
      const msg = h('span', { class: 'c-err', role: 'alert' });
      const post = h('button', { type: 'button', class: 'btn primary' }, 'Post comment');
      const upd = () => { counter.textContent = ta.value.length + ' / ' + MAX_COMMENT; post.disabled = !ta.value.trim(); };
      ta.addEventListener('input', () => { draft = ta.value; upd(); });
      ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') post.click(); });
      post.addEventListener('click', async () => {
        const text = ta.value.trim();
        if (!text) return;
        post.disabled = true; post.textContent = 'Posting…'; msg.textContent = '';
        try {
          const c = await backend.addComment(sceneId, text);
          thread.comments.push(c); thread.users[c.uid] = me; status = 'ok';
          draft = ''; drawCompose(); drawList();
        } catch (ex) { msg.textContent = ex.message; post.textContent = 'Post comment'; upd(); }
      });
      composeBox.append(
        h('div', { class: 'c-row' }, avatar(me, 40), ta),
        h('div', { class: 'c-foot' }, h('span', null, msg, counter), post));
      upd();
    }

    function drawItem(c, isReply) {
      const author = me && me.id === c.uid ? me : thread.users[c.uid], mine = !!me && me.id === c.uid;
      const li = h('li', { class: 'c-item' + (isReply ? ' c-reply' : ''), id: 'comment-' + c.id });
      const head = h('div', { class: 'c-head' },
        author ? h('a', { class: 'c-author', href: profileHref(author) }, author.display) : h('span', { class: 'c-author' }, '[deleted user]'),
        h('time', { class: 'c-time', title: fmtFull(c.ts) }, ago(c.ts)),
        c.edited ? h('span', { class: 'c-edited', title: fmtFull(c.edited) }, '(edited)') : null);
      const body = h('div', { class: 'c-body' }, head);
      const err = h('p', { class: 'c-err', role: 'alert' });
      if (editingId === c.id) {
        const ta = h('textarea', { class: 'c-input', rows: 3, maxlength: MAX_COMMENT, 'aria-label': 'Edit your comment' }); ta.value = c.text;
        const save = h('button', { type: 'button', class: 'btn primary small' }, 'Save');
        save.addEventListener('click', async () => { const text = ta.value.trim(); if (!text) return; save.disabled = true; try { if (text !== c.text) { const u = await backend.editComment(c.id, text); c.text = u.text; c.edited = u.edited; } editingId = null; drawList(); } catch (ex) { err.textContent = ex.message; save.disabled = false; } });
        body.append(ta, err, h('div', { class: 'c-actions' }, save, h('button', { type: 'button', class: 'btn small', onclick: () => { editingId = null; drawList(); } }, 'Cancel')));
      } else {
        body.append(h('p', { class: 'c-text' }, c.text));
        const actions = h('div', { class: 'c-actions' });
        if (!isReply) actions.append(h('button', { type: 'button', class: 'linkbtn', onclick: () => { if (!me) { openAuth('login'); return; } replyToId = replyToId === c.id ? null : c.id; drawList(); } }, 'Reply'));
        if (mine) {
          const del = h('button', { type: 'button', class: 'btn danger small' }, 'Yes, delete');
          del.addEventListener('click', async () => { del.disabled = true; try { await backend.deleteComment(c.id); thread.comments = thread.comments.filter(x => x.id !== c.id && x.parent !== c.id); confirmId = null; drawList(); } catch (ex) { err.textContent = ex.message; del.disabled = false; } });
          if (confirmId === c.id) {
            actions.append(h('span', { class: 'c-sure' }, 'Delete this comment?'), del,
              h('button', { type: 'button', class: 'linkbtn', onclick: () => { confirmId = null; drawList(); } }, 'Cancel'));
          } else {
            actions.append(
              h('button', { type: 'button', class: 'linkbtn', onclick: () => { editingId = c.id; confirmId = null; drawList(); } }, 'Edit'),
              h('button', { type: 'button', class: 'linkbtn', onclick: () => { confirmId = c.id; editingId = null; drawList(); } }, 'Delete'));
          }
        }
        body.append(err, actions);
        if (replyToId === c.id && !isReply) {
          const ta = h('textarea', { class: 'c-input c-reply-input', rows: 2, maxlength: MAX_COMMENT, placeholder: 'Write a reply…', 'aria-label': 'Write a reply' });
          const send = h('button', { type: 'button', class: 'btn primary small' }, 'Reply'); const replyErr = h('span', { class: 'c-err', role: 'alert' });
          send.addEventListener('click', async () => { const value = ta.value.trim(); if (!value) return; send.disabled = true; try { const r = await backend.addReply(sceneId, c.id, value); thread.comments.push(r); thread.users[r.uid] = me; replyToId = null; drawList(); } catch (ex) { replyErr.textContent = ex.message; send.disabled = false; } });
          body.append(h('div', { class: 'c-reply-compose' }, ta, h('div', { class: 'c-actions' }, replyErr, send, h('button', { type: 'button', class: 'linkbtn', onclick: () => { replyToId = null; drawList(); } }, 'Cancel'))));
        }
      }
      li.append(author ? h('a', { href: profileHref(author), 'aria-hidden': 'true', tabindex: '-1' }, avatar(author, 40)) : avatar(null, 40), body);
      return li;
    }

    function drawList() {
      list.replaceChildren();
      if (status === 'loading') { count.textContent = ''; list.append(h('li', { class: 'c-empty' }, 'Loading comments…')); return; }
      if (status === 'error') {
        count.textContent = '';
        list.append(h('li', { class: 'c-empty' }, 'Couldn’t load comments. ' + loadError + ' ',
          h('button', { type: 'button', class: 'linkbtn', onclick: () => { status = 'loading'; drawList(); load(); } }, 'Try again')));
        return;
      }
      const items = thread.comments;
      const roots = items.filter(c => !c.parent);
      count.textContent = '(' + items.length + ')';
      if (!roots.length) list.append(h('li', { class: 'c-empty' }, 'No comments yet. Be the first to share a thought.'));
      roots.slice().reverse().forEach(c => {
        const rootItem = drawItem(c, false);
        const replies = items.filter(r => r.parent === c.id).sort((a, b) => a.ts - b.ts);
        if (replies.length) {
          const group = h('ul', { class: 'c-replies', 'aria-label': 'Replies to this comment' });
          replies.forEach(r => group.append(drawItem(r, true)));
          // Keep the reply thread inside the comment body, directly beneath its actions.
          const body = rootItem.querySelector('.c-body');
          if (body) body.append(group);
        }
        list.append(rootItem);
      });
      if (!flashed) {
        flashed = true;
        const hit = location.hash.startsWith('#comment-') && document.getElementById(location.hash.slice(1));
        if (hit) { hit.classList.add('c-flash'); setTimeout(() => hit.scrollIntoView({ block: 'center' }), 50); }
      }
    }

    drawList();
    // Start the initial request. Previously the list was rendered in its
    // loading state but load() was only called after a later account refresh,
    // leaving visitors stuck on “Loading comments…” indefinitely.
    load();
    redraws.push(() => { editingId = confirmId = replyToId = null; drawCompose(); updateStats(); load(); });
  }

  /* ------------------------------------------------------------------
     Profile page (Profile.html)
     ------------------------------------------------------------------ */
  function mountProfile() {
    const el = document.getElementById('profile-root');
    if (!el) return;
    let view = null, confirmId = null, showPw = false, flash = '', ticket = 0;

    async function load() {
      const t = ++ticket;
      el.replaceChildren(h('p', { class: 'stub' }, 'Loading…'));
      const asked = new URLSearchParams(location.search).get('u');
      try {
        let target = me;
        if (asked) target = me && me.username.toLowerCase() === asked.toLowerCase() ? me : await backend.profileByName(asked);
        if (t !== ticket) return;
        if (!target) { view = { asked }; render(); return; }
        const comments = await backend.commentsByUser(target.id);
        if (t !== ticket) return;
        view = { target, comments };
      } catch (ex) { if (t !== ticket) return; view = { error: ex.message }; }
      render();
    }

    function render() {
      el.replaceChildren();
      if (flash) { const ok = h('p', { class: 'p-ok', role: 'status' }, flash); el.append(ok); flash = ''; setTimeout(() => ok.remove(), 3500); }
      if (view.error) { el.append(h('p', { class: 'stub' }, 'Couldn’t load this profile. ' + view.error + ' ', h('button', { type: 'button', class: 'linkbtn', onclick: load }, 'Try again'))); return; }
      if (!view.target) {
        el.append(view.asked
          ? h('p', { class: 'stub' }, 'No account called “' + view.asked + '” was found.')
          : h('div', { class: 'p-gate' },
              h('p', null, 'Log in to see your profile and the comments you’ve made.'),
              h('button', { type: 'button', class: 'btn primary', onclick: () => openAuth('login') }, 'Log in'),
              ' ', h('button', { type: 'button', class: 'btn', onclick: () => openAuth('signup') }, 'Sign up')));
        return;
      }
      const target = view.target, mine = view.comments;
      const own = !!me && me.id === target.id;
      const msg = h('p', { class: 'p-msg', role: 'alert' });

      /* After a successful edit: update everything that shows the user, without refetching. */
      const applyUser = u => { me = u; view.target = u; redrawHeader(); render(); };

      /* picture: click to change */
      let pic;
      if (own) {
        const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
        file.addEventListener('change', async () => {
          const f = file.files[0]; if (!f) return;
          msg.textContent = 'Uploading…';
          try { applyUser(await backend.setAvatar(await processImage(f))); }
          catch (ex) { msg.textContent = ex.message; }
          file.value = '';
        });
        pic = h('span', { class: 'p-picwrap' },
          h('button', { type: 'button', class: 'p-avbtn', title: 'Click to change your profile picture', 'aria-label': 'Change profile picture', onclick: () => file.click() },
            avatar(target, 128), h('span', { class: 'p-avover', 'aria-hidden': 'true' }, '✎ Change')),
          file);
      } else pic = avatar(target, 128);

      /* name: click to edit */
      const nameBox = h('div', { class: 'p-namebox' });
      const showName = () => {
        nameBox.replaceChildren(own
          ? h('button', { type: 'button', class: 'p-name editable', title: 'Click to change your name', onclick: editName }, target.display, h('span', { class: 'p-pencil', 'aria-hidden': 'true' }, '✎'))
          : h('div', { class: 'p-name' }, target.display));
      };
      function editName() {
        const input = h('input', { class: 'p-nameinput', type: 'text', maxlength: MAX_NAME, 'aria-label': 'Display name' });
        input.value = target.display;
        nameBox.replaceChildren(input, h('span', { class: 'p-hint' }, 'Enter to save · Esc to cancel'));
        input.focus(); input.select();
        let done = false;
        const save = async () => {
          if (done) return; done = true;
          const v = input.value.trim().replace(/\s+/g, ' ');
          if (!v || v === target.display) return showName();
          input.disabled = true;
          try { applyUser(await backend.setDisplay(v)); }
          catch (ex) { msg.textContent = ex.message; showName(); }
        };
        input.addEventListener('keydown', e => {
          if (e.key === 'Enter') { e.preventDefault(); save(); }
          else if (e.key === 'Escape') { done = true; showName(); }
        });
        input.addEventListener('blur', save);
      }
      showName();

      el.append(h('section', { class: 'p-head' }, pic,
        h('div', { class: 'p-info' }, nameBox,
          h('div', { class: 'p-sub' }, '@' + target.username + ' · Joined ' + fmtDate(target.created) + ' · ' + mine.length + (mine.length === 1 ? ' comment' : ' comments')),
          own && target.avatar ? h('button', { type: 'button', class: 'linkbtn small', onclick: async () => { try { applyUser(await backend.setAvatar('')); } catch (ex) { msg.textContent = ex.message; } } }, 'Remove picture') : null,
          own ? h('p', { class: 'p-tip' }, 'Tip: click your picture or your name to change them.') : null,
          msg)));

      /* account actions */
      if (own) {
        const pwBox = h('div', { class: 'p-pw' });
        if (showPw) {
          const cur = h('input', { type: 'password', autocomplete: 'current-password', required: true, maxlength: 72 });
          const nw = h('input', { type: 'password', autocomplete: 'new-password', required: true, maxlength: 72 });
          const nw2 = h('input', { type: 'password', autocomplete: 'new-password', required: true, maxlength: 72 });
          const err = h('p', { class: 'auth-err', role: 'alert' });
          const form = h('form', { class: 'p-pwform' },
            h('label', null, 'Current password', cur), h('label', null, 'New password', nw), h('label', null, 'Confirm new password', nw2), err,
            h('div', { class: 'auth-actions' },
              h('button', { type: 'button', class: 'btn', onclick: () => { showPw = false; render(); } }, 'Cancel'),
              h('button', { type: 'submit', class: 'btn primary' }, 'Save password')));
          form.addEventListener('submit', async e => {
            e.preventDefault(); err.textContent = '';
            try {
              if (nw.value !== nw2.value) throw new Error("The new passwords don't match.");
              await backend.changePassword(cur.value, nw.value);
              showPw = false; flash = '✓ Password updated.'; render();
            } catch (ex) { err.textContent = ex.message; }
          });
          pwBox.append(form);
        }
        el.append(h('div', { class: 'p-actions' },
          h('button', { type: 'button', class: 'btn', onclick: () => { showPw = !showPw; render(); } }, 'Change password'),
          h('button', { type: 'button', class: 'btn', onclick: () => { backend.logOut(); me = null; showPw = false; refresh(); } }, 'Log out')), pwBox);
      }

      /* their comments */
      el.append(h('h2', null, own ? 'Your comments' : 'Comments by ' + target.display));
      if (!mine.length) {
        el.append(h('p', { class: 'stub' }, own ? 'You haven’t commented on anything yet. Open a scene and share your thoughts!' : 'No comments yet.'),
          own ? h('p', null, h('a', { href: root + 'Story/Scenes/index.html' }, 'Browse scenes →')) : null);
        return;
      }
      const ul = h('ul', { class: 'c-list p-comments' });
      mine.forEach(c => {
        const link = root + c.scene + '#comment-' + c.id;
        const del = h('button', { type: 'button', class: 'btn danger small' }, 'Yes, delete');
        del.addEventListener('click', async () => {
          del.disabled = true;
          try { await backend.deleteComment(c.id); view.comments = view.comments.filter(x => x.id !== c.id); confirmId = null; render(); }
          catch (ex) { del.disabled = false; del.parentNode.append(h('span', { class: 'c-err' }, ex.message)); }
        });
        ul.append(h('li', { class: 'c-item p-comment' },
          h('div', { class: 'c-body' },
            h('div', { class: 'c-head' },
              h('a', { class: 'c-author', href: link }, 'on ' + sceneTitle(c.scene)),
              h('time', { class: 'c-time', title: fmtFull(c.ts) }, ago(c.ts)),
              c.edited ? h('span', { class: 'c-edited' }, '(edited)') : null),
            h('p', { class: 'c-text' }, c.text),
            h('div', { class: 'c-actions' },
              h('a', { href: link }, 'View in scene'),
              own ? (confirmId === c.id
                ? [h('span', { class: 'c-sure' }, 'Delete?'), del, h('button', { type: 'button', class: 'btn small', onclick: () => { confirmId = null; render(); } }, 'Cancel')]
                : h('button', { type: 'button', class: 'linkbtn', onclick: () => { confirmId = c.id; render(); } }, 'Delete')) : null))));
      });
      el.append(ul);
    }
    redraws.push(() => { confirmId = null; load(); });
  }

  /* ------------------------------------------------------------------ */
  mountHeader();
  mountComments();
  mountProfile();
  refresh();
  // Check in the background that a saved login is still valid, and pick up
  // any profile changes made on another device.
  backend.verify().then(u => {
    if (JSON.stringify(u) !== JSON.stringify(me)) { me = u; refresh(); }
  });
})();
