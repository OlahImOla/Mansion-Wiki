/* Menu ("...") button + side drawer with three buttons: Characters, World, Story.
   Also defines the character list used for the character cards.
   TO ADD A CHARACTER CARD: add one line to CHARACTERS below, and put the image
   at assets/images/cards/<character-name>-card.webp (until then a coloured placeholder shows). */
(() => {
  const NATIONS = {
    Khet:     { label: 'Khet',     color: '#d62828' },
    Fontaine: { label: 'Fontaine', color: '#2f6fff' },
    Celeste:  { label: 'Celeste',  color: '#c9972b' }
  };
  window.CHARACTER_NATIONS = NATIONS;
  window.CHARACTERS = [
    { name: 'Nova',    nation: 'Khet',     page: 'Nova.html' },
    { name: 'Makari',  nation: 'Khet',     page: 'Leader_of_the_Caves.html' },
    { name: 'Sora',    nation: 'Fontaine', page: 'Sea_Ruler.html' },
    { name: 'Neuva',   nation: 'Fontaine', page: 'Neuva.html' },
    { name: 'Virtue',  nation: 'Celeste',  page: 'Virtue.html' },
    { name: 'Shag',    nation: 'Celeste',  page: 'Leader_of_the_Sun.html' },
    { name: 'Holly',   nation: 'Celeste',  page: 'Leader_of_the_Clouds.html' }
  ];

  const root = document.body.getAttribute('data-root') || '';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* One card: image (assets/images/cards/<character-name>-card.webp) + name, linking to the character's page. */
  window.characterCardHTML = c => {
    const color = (NATIONS[c.nation] || {}).color || '#888';
    return '<a class="char-card" style="--c:' + color + '" href="' + root + 'Lore/Characters/' + c.page + '">' +
      '<span class="cc-img"><span class="cc-initial" aria-hidden="true">' + esc(c.name.charAt(0)) + '</span>' +
      '<img src="' + root + 'assets/images/cards/' + encodeURIComponent(c.name.toLowerCase()) + '-card.webp" alt="' + esc(c.name) + '" loading="lazy" onerror="this.style.display=\'none\'">' +
      '</span><span class="cc-name">' + esc(c.name) + '</span></a>';
  };
  window.renderCharacterCards = (el, grouped) => {
    if (!el) return;
    if (!grouped) { el.innerHTML = window.CHARACTERS.map(window.characterCardHTML).join(''); return; }
    el.innerHTML = Object.keys(NATIONS).map(n =>
      '<h2 class="cc-nation" style="--c:' + NATIONS[n].color + '">' + NATIONS[n].label + '</h2><div class="char-grid">' +
      window.CHARACTERS.filter(c => c.nation === n).map(window.characterCardHTML).join('') + '</div>').join('');
  };

  const header = document.querySelector('.top');
  if (!header || document.getElementById('menubtn')) return;

  const button = document.createElement('button');
  button.id = 'menubtn';
  button.type = 'button';
  button.setAttribute('aria-label', 'Open menu');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'drawer');
  button.innerHTML = '<span></span><span></span><span></span>';
  const brand = header.querySelector('.brand');
  header.insertBefore(button, brand || header.firstChild);

  const scrim = document.createElement('div');
  scrim.id = 'scrim';
  scrim.setAttribute('aria-hidden', 'true');
  const drawer = document.createElement('nav');
  drawer.id = 'drawer';
  drawer.setAttribute('aria-label', 'Menu');
  drawer.innerHTML =
    '<div class="dhead"><strong>Mansion Lore</strong><button type="button" id="closemenu" aria-label="Close menu">×</button></div>' +
    '<div class="dbtns">' +
      '<button type="button" class="dbtn" id="charbtn" aria-expanded="false" aria-controls="charpanel"><span class="t">Characters</span><span class="s">The people of the three nations</span><span class="chev" aria-hidden="true">▾</span></button>' +
      '<div id="charpanel" hidden><div class="char-grid small" id="drawer-cards"></div><a class="allchars" href="' + root + 'Lore/Characters/index.html">All characters →</a></div>' +
      '<a class="dbtn" href="' + root + 'Lore/World.html"><span class="t">World</span><span class="s">The three nations, Maya and the world they share</span></a>' +
      '<a class="dbtn" href="' + root + 'Story/Scenes/index.html"><span class="t">Story</span><span class="s">Scenes from before, during and after the war</span></a>' +
    '</div>';
  document.body.append(scrim, drawer);
  window.renderCharacterCards(drawer.querySelector('#drawer-cards'), false);

  const charBtn = drawer.querySelector('#charbtn');
  const charPanel = drawer.querySelector('#charpanel');
  charBtn.addEventListener('click', () => {
    const open = charPanel.hidden;
    charPanel.hidden = !open;
    charBtn.setAttribute('aria-expanded', String(open));
    charBtn.classList.toggle('open', open);
  });

  const close = () => {
    document.body.classList.remove('menu-open');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-label', 'Open menu');
  };
  const open = () => {
    document.body.classList.add('menu-open');
    button.setAttribute('aria-expanded', 'true');
    button.setAttribute('aria-label', 'Close menu');
    drawer.querySelector('#closemenu').focus();
  };
  button.addEventListener('click', () => document.body.classList.contains('menu-open') ? close() : open());
  scrim.addEventListener('click', close);
  drawer.querySelector('#closemenu').addEventListener('click', close);
  drawer.addEventListener('click', event => { if (event.target.closest('a')) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { close(); button.focus(); } });
})();
