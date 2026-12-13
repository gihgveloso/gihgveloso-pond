// Ripple wipe between pages: a jade disc grows from the tap point with a few rings,
// then the next page opens and the disc drains away from the same spot.

const KEY = 'pond-wipe';

function overlay() {
  let el = document.getElementById('wipe') as HTMLDivElement | null;
  if (!el) {
    el = document.createElement('div');
    el.id = 'wipe';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<i></i><i></i><i></i>';
    document.body.appendChild(el);
  }
  return el;
}

function reduced() {
  return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function wipeTo(href: string, x = innerWidth / 2, y = innerHeight / 2) {
  const el = overlay();
  const px = (x / innerWidth) * 100, py = (y / innerHeight) * 100;
  el.style.setProperty('--x', px + '%');
  el.style.setProperty('--y', py + '%');
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ x: px, y: py }));
  } catch {}
  if (reduced()) {
    location.href = href;
    return;
  }
  el.className = 'in';
  setTimeout(() => (location.href = href), 620);
}

export function wipeArrive() {
  let data: { x: number; y: number } | null = null;
  try {
    data = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    sessionStorage.removeItem(KEY);
  } catch {}
  const root = document.documentElement;
  if (!data || reduced()) {
    root.classList.remove('wiping');
    return;
  }
  const el = overlay();
  el.style.setProperty('--x', data.x + '%');
  el.style.setProperty('--y', data.y + '%');
  el.className = 'full';
  root.classList.remove('wiping'); // the head cover hands over to the real overlay
  // reveal only once the new page has drawn, so it never flashes half-built
  let done = false;
  const reveal = () => {
    if (done) return;
    done = true;
    el.className = 'out';
    setTimeout(() => (el.className = ''), 900);
  };
  addEventListener('pond:ready', reveal, { once: true });
  setTimeout(reveal, 2500);
}

// make every same-site link on the page use the wipe
export function hookLinks(root: ParentNode = document) {
  root.querySelectorAll<HTMLAnchorElement>('a[data-wipe]').forEach((a) => {
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      e.preventDefault();
      const r = a.getBoundingClientRect();
      wipeTo(a.href, r.left + r.width / 2, r.top + r.height / 2);
    });
  });
}

// back/forward cache: never leave the overlay up
addEventListener('pageshow', (e) => {
  if ((e as PageTransitionEvent).persisted) {
    const el = document.getElementById('wipe');
    if (el) el.className = '';
    document.documentElement.classList.remove('wiping');
  }
});
