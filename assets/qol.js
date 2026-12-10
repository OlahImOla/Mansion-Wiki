/* Accounts, comments and profiles live in accounts.js (settings in config.js).
   They are loaded from here because this file is already on every page. */
(() => {
  const root = document.body.dataset.root || '';
  const load = (src, done) => { const s = document.createElement('script'); s.src = root + src; s.onload = s.onerror = done; document.body.append(s); };
  load('assets/config.js', () => load('assets/accounts.js'));
})();

/* Mansion Lore — reading and navigation tools */
(() => {
  const body = document.body;
  const main = document.querySelector('main');
  if (!main) return;
  const isHome = body.classList.contains('home');
  const root = body.dataset.root || '';
  const pageTitle = (main.querySelector('h1')?.textContent || document.title.split('|')[0] || 'Page').trim();

  // Breadcrumbs: preserve authored trail, adding a current-page label when needed.
  let crumbs = main.querySelector('.crumbs');
  if (!isHome && !crumbs) {
    crumbs = document.createElement('nav');
    crumbs.className = 'crumbs';
    crumbs.setAttribute('aria-label', 'Breadcrumb');
    const parts = location.pathname.split('/').filter(Boolean);
    const labels = parts.slice(0, -1).map(x => decodeURIComponent(x.replace(/\.html?$/i, '').replace(/_/g, ' ')));
    const links = [{ label: 'Mansion Lore', href: root + 'index.html' }];
    let path = root;
    labels.forEach(label => { path += label.replace(/ /g, '_') + '/'; links.push({ label, href: path + 'index.html' }); });
    links.forEach((item, i) => {
      if (i) crumbs.append(' › ');
      const a = document.createElement('a'); a.href = item.href; a.textContent = item.label; crumbs.append(a);
    });
    crumbs.append(' › ' + pageTitle);
    main.insertBefore(crumbs, main.firstChild);
  } else if (!isHome && crumbs && !crumbs.textContent.includes(pageTitle)) {
    crumbs.append(' › ' + pageTitle);
  }

  // Reading toolbar.
  const toolbar = document.createElement('div');
  toolbar.className = 'qol-toolbar';
  toolbar.setAttribute('aria-label', 'Reading tools');
  toolbar.innerHTML = '<button type="button" data-action="theme" aria-label="Toggle dark mode">◐ Theme</button><span class="qol-font"><button type="button" data-action="smaller" aria-label="Decrease text size">A−</button><button type="button" data-action="larger" aria-label="Increase text size">A+</button></span><button type="button" data-action="copy">↗ Copy page link</button>';
  if (isHome) document.querySelector('.top')?.append(toolbar);
  else crumbs.insertAdjacentElement('afterend', toolbar);

  let fontSize = Number(localStorage.getItem('mansion-font-size') || 100);
  const applyFont = () => { document.documentElement.style.setProperty('--reading-scale', `${fontSize}%`); };
  applyFont();
  const savedTheme = localStorage.getItem('mansion-theme');
  if (savedTheme === 'dark') body.classList.add('qol-dark');
  const themeButton = toolbar.querySelector('[data-action="theme"]');
  const updateThemeLabel = () => { themeButton.textContent = body.classList.contains('qol-dark') ? '☼ Light mode' : '◐ Dark mode'; };
  updateThemeLabel();
  toolbar.addEventListener('click', async e => {
    const btn = e.target.closest('button[data-action]'); if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'theme') { body.classList.toggle('qol-dark'); localStorage.setItem('mansion-theme', body.classList.contains('qol-dark') ? 'dark' : 'light'); updateThemeLabel(); }
    if (action === 'smaller' || action === 'larger') { fontSize = Math.max(80, Math.min(140, fontSize + (action === 'larger' ? 10 : -10))); localStorage.setItem('mansion-font-size', fontSize); applyFont(); }
    if (action === 'copy') {
      try { await navigator.clipboard.writeText(location.href); btn.textContent = '✓ Link copied'; }
      catch { const field = document.createElement('input'); field.value = location.href; document.body.append(field); field.select(); document.execCommand('copy'); field.remove(); btn.textContent = '✓ Link copied'; }
      setTimeout(() => { btn.textContent = '↗ Copy page link'; }, 1800);
    }
  });

  // Auto-generated table of contents + related pages. Re-runnable: the shared wiki loader calls
  // window.mansionRefreshArticle() after it swaps in the saved page, so these always match what is shown.
  const enhanceArticle = () => {
    main.querySelectorAll('.qol-toc, .qol-related').forEach(n => n.remove());
    const headings = isHome ? [] : [...main.querySelectorAll('h2, h3')].filter(h => !h.closest('.qol-related'));
    if (headings.length >= 2) {
      const toc = document.createElement('nav'); toc.className = 'qol-toc'; toc.setAttribute('aria-label', 'Table of contents');
      const title = document.createElement('strong'); title.textContent = 'Contents'; toc.append(title);
      const list = document.createElement('ul');
      headings.forEach((heading, index) => {
        if (!heading.id) heading.id = 'section-' + (index + 1);
        const li = document.createElement('li'); if (heading.tagName === 'H3') li.className = 'qol-toc-sub';
        const a = document.createElement('a'); a.href = '#' + heading.id; a.textContent = heading.textContent.trim(); li.append(a); list.append(li);
      });
      toc.append(list); toolbar.insertAdjacentElement('afterend', toc);
    }
    const relatedCandidates = isHome ? [] : [...main.querySelectorAll('a[href]')].filter(a => {
      const href = a.getAttribute('href');
      return href && !href.startsWith('#') && !/^(https?:|mailto:|javascript:)/i.test(href) && /\.html?(?:$|#)/i.test(href) && !a.closest('.crumbs,.qol-toc,.qol-related');
    });
    const seen = new Set(); const related = [];
    relatedCandidates.forEach(a => {
      const url = new URL(a.href, location.href);
      if (url.pathname === location.pathname || seen.has(url.pathname)) return;
      seen.add(url.pathname); related.push({ href: url.href, label: a.textContent.trim() || decodeURIComponent(url.pathname.split('/').pop().replace(/\.html?$/i, '').replace(/_/g, ' ')) });
    });
    if (related.length) {
      const section = document.createElement('section'); section.className = 'qol-related';
      const h = document.createElement('h2'); h.textContent = 'Related pages'; section.append(h);
      const ul = document.createElement('ul'); related.slice(0, 12).forEach(item => { const li = document.createElement('li'); const a = document.createElement('a'); a.href = item.href; a.textContent = item.label; li.append(a); ul.append(li); });
      section.append(ul); main.append(section);
    }
    main.querySelectorAll('img').forEach(img => { img.classList.add('qol-zoomable'); img.tabIndex = 0; });
  };
  enhanceArticle();
  window.mansionRefreshArticle = enhanceArticle;

  // Reading progress and back-to-top.
  const progress = document.createElement('div'); progress.className = 'qol-progress'; progress.innerHTML = '<span></span>'; document.body.append(progress);
  const topButton = document.createElement('button'); topButton.className = 'qol-top'; topButton.type = 'button'; topButton.textContent = '↑'; topButton.setAttribute('aria-label', 'Back to top'); document.body.append(topButton);
  const updateProgress = () => { const max = document.documentElement.scrollHeight - innerHeight; progress.firstElementChild.style.width = (max > 0 ? Math.min(100, scrollY / max * 100) : 0) + '%'; topButton.classList.toggle('visible', scrollY > 450); };
  addEventListener('scroll', updateProgress, { passive: true }); addEventListener('resize', updateProgress); updateProgress();
  topButton.addEventListener('click', () => scrollTo({ top: 0, behavior: 'smooth' }));

  // Click-to-enlarge image viewer.
  const viewer = document.createElement('div'); viewer.className = 'qol-viewer'; viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true'); viewer.setAttribute('aria-label', 'Image viewer'); viewer.innerHTML = '<button type="button" aria-label="Close image">×</button><img alt="">'; document.body.append(viewer);
  const viewerImage = viewer.querySelector('img');
  const zoom = img => { if (img.closest('.wiki-editing, [contenteditable="true"]')) return; viewerImage.src = img.currentSrc || img.src; viewerImage.alt = img.alt || ''; viewer.classList.add('open'); };
  main.addEventListener('click', e => { const img = e.target.closest('img'); if (img && main.contains(img)) zoom(img); });
  main.addEventListener('keydown', e => { const img = e.target.closest && e.target.closest('img'); if (img && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); zoom(img); } });
  const closeViewer = () => { viewer.classList.remove('open'); viewerImage.src = ''; };
  viewer.addEventListener('click', e => { if (e.target === viewer || e.target.closest('button')) closeViewer(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') closeViewer(); });
})();
