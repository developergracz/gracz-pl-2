// Search R3 normalization reused from gracz-pl-2@7bdaad28e128be02729cd9e06e24702a077a1a01.
// Shared R3 public-text inventory: all published sitemap pages plus the public About page.
// Never crawl account, administration, private replies or the access-gated search shell.
export const PUBLIC_PATHS = Object.freeze([
  "/",
  "/gry/",
  "/gry/warcaby/",
  "/gry/gomoku/",
  "/gry/warcaby/zasady/",
  "/gry/gomoku/zasady/",
  "/gry/poker-treningowy/",
  "/gry/poker-treningowy/zasady/",
  "/gry/tysiac/",
  "/gry/tysiac/zasady/",
  "/gry-karciane/",
  "/poradniki/",
  "/wyszukiwarka/",
  "/regulamin/",
  "/polityka-prywatnosci/",
  "/newsletter/",
  "/o-gracz-pl/"
]);
export function normalize(value) {
  return String(value || '')
    .toLocaleLowerCase('pl-PL')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9@\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export function search(items, query, game = '', category = '') {
  const words = normalize(query).slice(0, 160).split(' ').filter(Boolean);
  return items
    .filter(
      (item) => (!game || item.games.includes(game)) && (!category || item.category === category),
    )
    .map((item) => {
      const title = normalize(item.title),
        body = normalize(item.text);
      const matches = words.every((word) => (title + ' ' + body).includes(word));
      return {
        ...item,
        score: matches ? 1 + words.reduce((n, w) => n + (title.includes(w) ? 10 : 1), 0) : 0,
      };
    })
    .filter((item) => item.score)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'pl'))
    .slice(0, 60);
}
// Preserve word boundaries between block elements, including server-rendered HTML.
function readableText(root) {
  const block =
    /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|DD|DIV|DL|DT|FIGCAPTION|FIGURE|H[1-6]|HR|LI|MAIN|OL|P|SECTION|TABLE|TD|TH|TR|UL)$/;
  const chunks = [];
  function walk(node) {
    if (node.nodeType === 3) {
      chunks.push(node.nodeValue || '');
      return;
    }
    if (node.nodeType !== 1) return;
    if (block.test(node.tagName)) chunks.push(' ');
    node.childNodes.forEach(walk);
    if (block.test(node.tagName)) chunks.push(' ');
  }
  walk(root);
  return chunks
    .join('')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
async function readPage(path) {
  const response = await fetch(path, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: { Accept: 'text/html' },
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html'))
    throw new Error('PUBLIC_PAGE_UNAVAILABLE');
  const reader = response.body.getReader(),
    chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024 * 1024) throw new Error('PUBLIC_PAGE_TOO_LARGE');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
    reader.releaseLock();
  }
  const html = await new Blob(chunks).text();
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const main = doc.querySelector('main#tresc') || doc.querySelector('main');
  if (!main) throw new Error('PUBLIC_CONTENT_MISSING');
  main
    .querySelectorAll(
      'script,style,template,nav,form,button,select,textarea,input,svg,[hidden],[aria-hidden="true"],[role="status"],[role="log"]',
    )
    .forEach((node) => node.remove());
  const text = readableText(main);
  const title = main.querySelector('h1')?.textContent.trim() || doc.title;
  const gamePath = /^\/gry\/(szachy|warcaby|gomoku|tysiac|poker-treningowy)\//.exec(path)?.[1];
  const gameKey = gamePath === 'poker-treningowy' ? 'poker' : gamePath;
  const gamesFor = (value) => gameKey ? [gameKey] : ['szachy', 'warcaby', 'gomoku', 'tysiac', 'poker'].filter((game) => normalize(value).includes(game));
  const games = gamesFor(title + ' ' + text);
  const category = path.includes('/zasady/')
    ? 'zasady'
    : path === '/poradniki/'
      ? 'poradniki'
      : gameKey ? 'academy' : path === '/gry/' || path === '/gry-karciane/' ? 'gry' : 'informacje';
  const items = [{ url: path, title, text, games, category }];
  for (const section of main.querySelectorAll('section[id],article[id]')) {
    const heading = section.querySelector('h2,h3');
    if (!heading || !/^[\w-]+$/.test(section.id)) continue;
    items.push({
      url: path + '#' + section.id,
      title: title + ' — ' + heading.textContent.trim(),
      text: readableText(section),
      games: gamesFor(heading.textContent + ' ' + readableText(section)),
      category,
    });
  }
  return items;
}
let corpus;
export function loadCorpus() {
  // One bounded, credential-free load per document; no account or query persistence.
  return (corpus ??= (async () => {
    const batches = [],
      unavailable = [];
    let cursor = 0;
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (cursor < PUBLIC_PATHS.length) {
          const index = cursor++;
          const path = PUBLIC_PATHS[index];
          try {
            batches[index] = await readPage(path);
          } catch {
            unavailable.push(path);
          }
        }
      }),
    );
    return { items: batches.flat(), unavailable: unavailable.sort() };
  })());
}
let filterSequence = 0;
// Use ordinary accessible buttons, not a platform-native select popup.
// Keep the original selects as the single source of form/filter values.
function mountFilterMenus(form) {
  const grid = form.querySelector('.search-filters');
  const doc = form.ownerDocument;
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const id = 'search-filter-options-' + ++filterSequence;
  const panel = doc.createElement('div');
  panel.className = 'search-filter-options';
  panel.id = id;
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  let active = null;
  function close(restoreFocus = false) {
    if (!active) return;
    const previous = active;
    active = null;
    previous.trigger.setAttribute('aria-expanded', 'false');
    panel.hidden = true;
    panel.replaceChildren();
    if (restoreFocus) previous.trigger.focus();
  }
  function refresh(control) {
    const label = control.select.selectedOptions[0]?.textContent || '';
    control.value.textContent = label;
    control.trigger.setAttribute('aria-label', control.name + ': ' + label);
  }
  function open(control) {
    if (active === control) {
      close(true);
      return;
    }
    close();
    active = control;
    control.trigger.setAttribute('aria-expanded', 'true');
    panel.setAttribute('aria-label', control.name);
    const heading = doc.createElement('strong');
    heading.className = 'search-filter-heading';
    heading.textContent = 'Wybierz: ' + control.name.toLocaleLowerCase('pl-PL');
    panel.append(heading);
    let selected;
    for (const option of control.select.options) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'search-filter-option';
      button.textContent = option.textContent;
      button.setAttribute('aria-label', option.textContent);
      const chosen = option.value === control.select.value;
      button.setAttribute('aria-pressed', String(chosen));
      if (chosen) selected = button;
      button.addEventListener('click', () => {
        control.select.value = option.value;
        control.select.dispatchEvent(new Event('change', { bubbles: true }));
        close(true);
      });
      panel.append(button);
    }
    panel.hidden = false;
    selected?.focus();
  }
  for (const select of grid.querySelectorAll('select')) {
    const label = select.parentElement;
    const name = label.firstChild.textContent.trim();
    const wrapper = doc.createElement('div');
    wrapper.className = 'search-filter-control';
    const caption = doc.createElement('span');
    caption.className = 'search-filter-caption';
    caption.textContent = name;
    const trigger = doc.createElement('button');
    trigger.type = 'button';
    trigger.className = 'search-filter-trigger';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', id);
    const value = doc.createElement('span');
    trigger.append(value);
    const control = { select, name, trigger, value };
    label.replaceWith(wrapper);
    select.hidden = true;
    select.setAttribute('aria-label', name);
    wrapper.append(caption, select, trigger);
    refresh(control);
    trigger.addEventListener('click', () => open(control), options);
    select.addEventListener('change', () => refresh(control), options);
  }
  grid.append(panel);
  doc.addEventListener(
    'click',
    (event) => {
      if (active && !event.composedPath().includes(grid)) close();
    },
    options,
  );
  grid.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && active) {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    },
    options,
  );
  grid.addEventListener(
    'focusout',
    (event) => {
      if (active && event.relatedTarget && !grid.contains(event.relatedTarget)) close();
    },
    options,
  );
  const disclosure = form.closest('details');
  disclosure?.addEventListener(
    'toggle',
    () => {
      if (!disclosure.open) close();
    },
    options,
  );
  return () => {
    close();
    controller.abort();
  };
}

export function mountSearch(root, initialQuery = '') {
  let disposed = false,
    items = [],
    unavailable = [],
    ready = false;
  root.classList.add('public-search');
  root.innerHTML = `<form role="search"><label>Szukaj w publicznych materiałach<input name="q" type="search" maxlength="160" placeholder="np. obowiązkowe bicie" autocomplete="off"></label><div class="search-filters"><label>Gra<select name="game"><option value="">Wszystkie gry</option><option value="szachy">Szachy</option><option value="warcaby">Warcaby</option><option value="gomoku">Gomoku</option><option value="tysiac">Tysiąc</option><option value="poker">Poker</option></select></label><label>Rodzaj<select name="category"><option value="">Wszystkie materiały</option><option value="zasady">Zasady</option><option value="poradniki">Poradniki i strategie</option><option value="informacje">Gry i informacje</option></select></label></div></form><p role="status" aria-live="polite"></p><nav aria-label="Wyniki wyszukiwania"></nav>`;
  const form = root.querySelector('form'),
    input = form.elements.q,
    status = root.querySelector('[role=status]'),
    results = root.querySelector('nav');
  const disposeFilters = mountFilterMenus(form);
  input.value = initialQuery.slice(0, 160);
  function update() {
    results.replaceChildren();
    if (!ready) {
      status.textContent = 'Wczytywanie publicznych materiałów…';
      return;
    }
    const found = search(
      items,
      input.value,
      form.elements.game.value,
      form.elements.category.value,
    );
    status.textContent =
      (found.length
        ? 'Wyniki: ' + found.length
        : 'Brak wyników. Spróbuj innych słów lub zmień filtry.') +
      (unavailable.length ? ' Część materiałów jest chwilowo niedostępna.' : '');
    for (const item of found) {
      const link = document.createElement('a'),
        title = document.createElement('strong'),
        snippet = document.createElement('span');
      link.href = item.url;
      title.textContent = item.title;
      const term = normalize(input.value).split(' ')[0],
        position = term ? normalize(item.text).indexOf(term) : 0;
      const start = Math.max(0, position - 65);
      const truncated = item.text.length > start + 210;
      let excerpt = item.text.slice(start, start + 210);
      if (start > 0 && !/\s/.test(item.text[start - 1])) excerpt = excerpt.replace(/^\S+\s+/, '');
      if (truncated && !/\s/.test(item.text[start + 210])) excerpt = excerpt.replace(/\s+\S*$/, '');
      snippet.textContent = (start ? '…' : '') + excerpt.trim() + (truncated ? '…' : '');
      link.append(title, snippet);
      results.append(link);
    }
  }
  const submit = (event) => {
    event.preventDefault();
    update();
  };
  form.addEventListener('submit', submit);
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  update();
  void loadCorpus().then((result) => {
    if (!disposed) {
      ({ items, unavailable } = result);
      ready = true;
      update();
    }
  });
  return () => {
    disposed = true;
    disposeFilters();
    form.removeEventListener('submit', submit);
    form.removeEventListener('input', update);
    form.removeEventListener('change', update);
    root.replaceChildren();
  };
}
