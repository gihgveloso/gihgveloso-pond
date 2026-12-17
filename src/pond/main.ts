import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/caveat/400.css';
import '../styles.css';
import { Application, Assets, BlurFilter, Container, Graphics, Rectangle, Sprite, Text, Texture } from 'pixi.js';
import { LINKS, SITE } from '../config';
import { Fish, makeFishLayers, School, Z } from '../engine/fish';
import { CausticFilter, hexToRgb, lerpColor, RefractionFilter } from '../engine/water';
import { clamp, easeOut, isSmall, lerp, radialTexture, rand, reducedMotion, vignetteTexture } from '../engine/util';
import { hookLinks, wipeArrive, wipeTo } from '../shared/transition';
import { mountSoundToggle, sound } from '../shared/sound';
import { Bubble, Cat, collideFloats, Float, type CatData, type Rect } from './floats';
import { CARRIED, CATS } from './catdata';

const A = (n: string) => `/pond/${n}.webp`;

type Palette = {
  fog: number; fogA: number; floor: number; caustic: number; causticS: number; glint: number; glintC: number;
  vig: number; vigA: number; cat: number; foliage: number; pool: number; poolA: number; bg: number;
};
const DAY: Palette = { fog: 0x86c7b2, fogA: 0.52, floor: 0xeef7f0, caustic: 0xfff4d6, causticS: 0.2, glint: 0.42, glintC: 0xfffbea, vig: 0x2d5e57, vigA: 0.34, cat: 0xffffff, foliage: 0xffffff, pool: 0x285f55, poolA: 0.34, bg: 0x9cc9b8 };
const ROSE: Palette = { fog: 0xeab3c0, fogA: 0.52, floor: 0xffe4e8, caustic: 0xffe9ee, causticS: 0.18, glint: 0.4, glintC: 0xfff2f4, vig: 0x8c4a5c, vigA: 0.3, cat: 0xfff6f6, foliage: 0xfff0f3, pool: 0x7d3a4e, poolA: 0.32, bg: 0xeec3cb };
const NIGHT: Palette = { fog: 0x0f3b48, fogA: 0.68, floor: 0x7fa2aa, caustic: 0x9fd2ff, causticS: 0.08, glint: 0.2, glintC: 0xd5e8ff, vig: 0x03141c, vigA: 0.66, cat: 0xa4b3cd, foliage: 0x6a8592, pool: 0x021219, poolA: 0.3, bg: 0x10333e };

function mix(a: Palette, b: Palette, t: number): Palette {
  const o: any = {};
  for (const k of Object.keys(a) as (keyof Palette)[]) {
    o[k] = k.endsWith('A') || k === 'causticS' || k === 'glint' ? lerp(a[k], b[k], t) : lerpColor(a[k], b[k], t);
  }
  return o;
}

async function boot() {
  wipeArrive();
  const reduced = reducedMotion();
  const small = isSmall();
  // at most 2 ring cats and 1 water cat at a time (1 and 1 on phones)
  const MAX_RING = small ? 1 : 2;
  const MAX_WATER = 1;
  const MAX_CATS = MAX_RING + MAX_WATER;
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: DAY.bg,
    antialias: true,
    resolution: Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5),
    autoDensity: true,
    preference: 'webgl',
    powerPreference: 'high-performance',
  });
  const host = document.getElementById('pond')!;
  host.appendChild(app.canvas);
  app.canvas.setAttribute('aria-hidden', 'true');

  // ---------- fonts and first textures (the essentials, so the pond appears fast)
  const fontLoad = Promise.all([
    document.fonts.load('400 120px "Instrument Serif"'),
    document.fonts.load('italic 400 40px "Instrument Serif"'),
    document.fonts.load('400 40px "Caveat"'),
  ]).catch(() => {});
  const ringCatTex = CATS.filter((c) => c.kind === 'ring').flatMap((c) => [c.tex, c.tail!]).filter(Boolean);
  const waterCatTex = CATS.filter((c) => c.kind === 'water').map((c) => c.tex);
  const essentials = ['floor', ...ringCatTex, 'moon'];
  const tex: Record<string, Texture> = {};
  // one missing painting never blocks the rest
  const loadInto = async (names: string[]) => {
    const res = await Promise.allSettled(names.map((n) => Assets.load({ alias: n, src: A(n) })));
    res.forEach((r, i) => {
      if (r.status === 'fulfilled') tex[names[i]] = r.value as Texture;
      else console.warn('missing art', names[i]);
    });
  };
  await Promise.all([loadInto(essentials), fontLoad]);

  // ---------- scene graph (back to front)
  const W = () => app.screen.width, H = () => app.screen.height;
  const under = new Container(); // everything below the surface gets refracted
  const floorG = new Container();
  const floor = new Sprite(tex.floor);
  floor.anchor.set(0.5);
  floorG.addChild(floor);
  const plants = new Container();
  floorG.addChild(plants);
  const fishL = makeFishLayers(reduced);
  const school = new School(fishL);
  const foliage: Sprite[] = [];
  const fog = new Sprite(Texture.WHITE);
  const textL = new Container();
  const moonL = new Container();
  const fishLabels = new Container();
  fishLabels.eventMode = 'none';
  type LinkFish = { key: string; f: Fish; label: Text; shadow: Text; hot: number; x: number; y: number };
  const linkFish: LinkFish[] = [];
  under.addChild(floorG, fishL.shadowFloor, fog, fishL.deep, fishL.mid, fishL.glow, textL, fishL.shadowText, fishL.shallow, moonL);

  const surface = new Container();
  const ringG = new Graphics();
  const floatL = new Container();
  floatL.sortableChildren = true;
  surface.addChild(ringG, floatL);
  const airL = new Container();
  const foliageL = new Container();
  foliageL.filters = [new BlurFilter({ strength: small ? 1 : 1.6, quality: 2 })];
  const vignette = new Sprite(vignetteTexture());
  app.stage.addChild(under, surface, fishLabels, airL, foliageL, vignette);
  // decorative layers never catch the pointer (the stage is interactive, so children inherit that)
  for (const o of [vignette, foliageL, airL, ringG, fishL.shallow, fishL.shadowText, textL, fishL.mid, fishL.deep, fishL.glow, fog, fishL.shadowFloor, floorG]) o.eventMode = 'none';

  const refract = new RefractionFilter();
  under.filters = [refract];
  const causticFloor = new CausticFilter(0.2, 1 / 400);
  floorG.filters = [causticFloor];
  const causticFish = small ? null : new CausticFilter(0.35, 1 / 300);
  if (causticFish) fishL.shallow.filters = [causticFish];
  const screenRect = new Rectangle(0, 0, 100, 100);
  under.filterArea = screenRect;
  floorG.filterArea = screenRect;
  if (causticFish) fishL.shallow.filterArea = screenRect;
  for (const f of [refract, causticFloor, causticFish]) if (f) f.resolution = Math.min(app.renderer.resolution, 1.25);

  // ---------- title, printed just under the surface
  const pool = new Sprite(radialTexture(256, [[0, 'rgba(255,255,255,0.9)'], [0.55, 'rgba(255,255,255,0.45)'], [1, 'rgba(255,255,255,0)']]));
  pool.anchor.set(0.5);
  const nameShadow = new Text({ text: SITE.name, style: { fontFamily: 'Instrument Serif', fontSize: 200, fill: 0x214a43 }, resolution: 2 });
  const name = new Text({ text: SITE.name, style: { fontFamily: 'Instrument Serif', fontSize: 200, fill: 0xfff8ec }, resolution: 2 });
  const hello = new Text({ text: SITE.hello, style: { fontFamily: 'Caveat', fontSize: 48, fill: 0xfff3df }, resolution: 2 });
  const helloShadow = new Text({ text: SITE.hello, style: { fontFamily: 'Caveat', fontSize: 48, fill: 0x214a43 }, resolution: 2 });
  const tagShadow = new Text({ text: SITE.tagline, style: { fontFamily: 'Instrument Serif', fontStyle: 'italic', fontSize: 26, fill: 0x214a43, align: 'center', wordWrap: true, wordWrapWidth: 600, lineHeight: 32 }, resolution: 2 });
  const tag = new Text({ text: SITE.tagline, style: { fontFamily: 'Instrument Serif', fontStyle: 'italic', fontSize: 26, fill: 0xfff6e8, align: 'center', wordWrap: true, wordWrapWidth: 600, lineHeight: 32 }, resolution: 2 });
  for (const t of [name, nameShadow, tag, tagShadow, hello, helloShadow]) t.anchor.set(0.5);
  const shadowWrap = new Container();
  shadowWrap.addChild(nameShadow, helloShadow, tagShadow);
  shadowWrap.filters = [new BlurFilter({ strength: 6, quality: 3 })];
  shadowWrap.alpha = 0.5;
  textL.addChild(pool, shadowWrap, name, hello, tag);
  let titleRect: Rect = { x: 0, y: 0, w: 0, h: 0 };

  // ---------- moon reflection (the night switch)
  const moon = new Sprite(tex.moon);
  moon.anchor.set(0.5);
  moon.eventMode = 'static';
  moon.cursor = 'pointer';
  const moonGlow = new Sprite(radialTexture(128, [[0, 'rgba(255,250,230,0.7)'], [1, 'rgba(255,250,230,0)']]));
  moonGlow.anchor.set(0.5);
  moonGlow.blendMode = 'add';
  moonL.addChild(moonGlow, moon);

  // ---------- sizes
  let ring = 160;
  let linksReady = false;
  let marginLinksReady = false;
  let linkSpots: { x: number; y: number }[] = [];
  const measure = () => {
    const a = Math.sqrt(W() * H());
    ring = clamp(a * 0.155, small ? 84 : 96, 210);
  };
  const bubbleSize = (label: string) => clamp(52 + label.length * 9.5, 84, 176) * (small ? 0.9 : 1);

  // ---------- floats, cats and bubbles
  const floats: Float[] = [];
  const pool_: Map<string, Cat> = new Map(); // one Cat per character, reused when it comes back
  const active: Cat[] = []; // cats on the pond right now (entering, present or leaving)
  const bubbles: Bubble[] = [];
  const sizeOf: Record<string, number> = { pad: 0.78, lotus: 0.46, petal: 0.13, duck: 0.34, boat: 0.46, bottle: 0.42, lantern: 0.34 };
  const bounds = (): Rect => ({ x: 0, y: 0, w: W(), h: H() });

  // ---------- layout
  const layout = () => {
    measure();
    const w = W(), h = H();
    screenRect.width = w;
    screenRect.height = h;
    floor.scale.set(Math.max(w / tex.floor.width, h / tex.floor.height) * 1.04);
    floor.position.set(w / 2, h / 2);
    fog.width = w;
    fog.height = h;
    vignette.width = w;
    vignette.height = h;
    // title: "hello, i'm" centred above the name
    const size = clamp(Math.min(w * 0.18, h * 0.27), 64, 270);
    for (const t of [name, nameShadow]) {
      t.style.fontSize = size;
      t.style.letterSpacing = -size * 0.025;
    }
    const cy = h * 0.47;
    name.position.set(w / 2, cy);
    nameShadow.position.set(w / 2 + size * 0.02, cy + size * 0.035);
    const hs = clamp(size * 0.24, 24, 58);
    for (const t of [hello, helloShadow]) t.style.fontSize = hs;
    hello.position.set(w / 2, cy - size * 0.46);
    hello.rotation = -0.03;
    helloShadow.position.set(hello.x + 2, hello.y + 4);
    helloShadow.rotation = hello.rotation;
    const ts = clamp(size * 0.13, 16, 27);
    for (const t of [tag, tagShadow]) {
      t.style.fontSize = ts;
      t.style.lineHeight = ts * 1.28;
      t.style.wordWrapWidth = Math.min(w * 0.84, size * 3.2, 640);
    }
    tag.position.set(w / 2, cy + size * 0.55 + tag.height / 2);
    tagShadow.position.set(tag.x + 1, tag.y + 3);
    pool.position.set(w / 2, cy + size * 0.1);
    pool.width = Math.min(w * 1.05, name.width * 1.7);
    pool.height = size * 2.6;
    titleRect = {
      x: w / 2 - name.width / 2 - ring * 0.1,
      y: hello.y - hs * 0.6,
      w: name.width + ring * 0.2,
      h: tag.y + tag.height / 2 - (hello.y - hs * 0.6),
    };
    // moon reflection
    const ms = clamp(Math.min(w, h) * 0.11, 54, 120);
    moon.width = moon.height = ms;
    moon.position.set(w * (small ? 0.8 : 0.84), h * (small ? 0.1 : 0.16));
    moon.hitArea = new Rectangle(-moon.texture.width * 0.6, -moon.texture.height * 0.6, moon.texture.width * 1.2, moon.texture.height * 1.2);
    moonGlow.position.copyFrom(moon.position);
    moonGlow.width = moonGlow.height = ms * 2.6;
    // everything sized from the ring
    for (const c of pool_.values()) c.setSize(ring * (c.data.scale ?? 1));
    for (const b of bubbles) b.setSize(bubbleSize(b.link.label));
    for (const f of floats) if (f.kind !== 'cat' && f.kind !== 'bubble') f.setSize(ring * (sizeOf[f.kind] ?? 0.4) * (f as any).__s);
    for (const f of school.fish) f.length = ring * ((f as any).__ratio ?? 0.7);
    layoutFoliage();
    layoutPlants();
    if (linksReady) layoutLinks();
  };

  const corners = () => [[0, 0], [W(), 0], [0, H()], [W(), H()]];
  const randomSpot = (r: number, avoidTitle = true) => {
    for (let i = 0; i < 60; i++) {
      const x = rand(r, W() - r), y = rand(r, H() - r);
      if (avoidTitle && x > titleRect.x - r && x < titleRect.x + titleRect.w + r && y > titleRect.y - r && y < titleRect.y + titleRect.h + r) continue;
      if (floats.some((f) => f.alphaMul > 0.3 && Math.hypot(f.x - x, f.y - y) < f.r + r)) continue;
      const cr = foliageSize() * 0.68 + r * 0.6;
      if (i < 40 && corners().some(([qx, qy]) => Math.hypot(x - qx, y - qy) < cr)) continue;
      return { x, y };
    }
    return { x: rand(r, W() - r), y: rand(r, H() - r) };
  };
  const addFloat = (f: Float, z: number) => {
    floats.push(f);
    f.root.zIndex = z;
    floatL.addChild(f.root);
    fishL.shadowFloor.addChild(f.shadow);
    return f;
  };
  // keep things off the title and out from under the corner foliage
  function keepClear(f: Float, dt: number, title = true) {
    if (title) {
      const r = titleRect;
      const cx = clamp(f.x, r.x, r.x + r.w), cy = clamp(f.y, r.y, r.y + r.h);
      const dx = f.x - cx, dy = f.y - cy;
      const d = Math.hypot(dx, dy);
      const reach = f.r * 1.1;
      if (d < reach) {
        const k = (1 - d / reach) * 60;
        if (d < 0.5) f.vy += (f.y < r.y + r.h / 2 ? -k : k) * dt;
        else {
          f.vx += (dx / d) * k * dt;
          f.vy += (dy / d) * k * dt;
        }
      }
    }
    // and away from the handwritten links in the margins
    for (const p of linkSpots) {
      const dx = f.x - p.x, dy = f.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const rr = f.r + 70;
      if (d < rr) {
        f.vx += (dx / d) * (1 - d / rr) * 120 * dt;
        f.vy += (dy / d) * (1 - d / rr) * 120 * dt;
      }
    }
    const reach = foliageSize() * 0.68 + f.r * 0.6;
    for (const [qx, qy] of corners()) {
      const dx = f.x - qx, dy = f.y - qy;
      const d = Math.hypot(dx, dy) || 1;
      if (d < reach) {
        f.vx += (dx / d) * (1 - d / reach) * 160 * dt;
        f.vy += (dy / d) * (1 - d / reach) * 160 * dt;
      }
    }
  }

  measure();
  layout();

  // ---------- the links: written on the pond floor under the title, refracted by the water.
  // Each word has a real (invisible) link laid over it, so it can be clicked, tabbed to and read aloud.
  const linkHost = document.getElementById('pills')!;
  type WaterLink = { key: string; t: Text; sh: Text; a: HTMLAnchorElement; hot: number; hotT: number; lastRipple: number };
  const waterLinks: WaterLink[] = []; // replaced by the link fish

  hookLinks(linkHost);
  function layoutLinks() {
    const w = W();
    const size = clamp(name.style.fontSize as number * 0.15, 19, 32);
    for (const l of waterLinks) for (const t of [l.t, l.sh]) t.style.fontSize = size;
    const gap = size * 1.5;
    const widths = waterLinks.map((l) => l.t.width);
    const total = widths.reduce((x, y) => x + y, 0) + gap * (waterLinks.length - 1);
    const rows = total > w * 0.88 ? [waterLinks.slice(0, 2), waterLinks.slice(2)] : [waterLinks];
    let y = tag.y + tag.height / 2 + size * 1.5;
    for (const row of rows) {
      const rw = row.reduce((x, l) => x + l.t.width, 0) + gap * (row.length - 1);
      let x = w / 2 - rw / 2;
      for (const l of row) {
        const cx = x + l.t.width / 2;
        l.t.position.set(cx, y);
        l.sh.position.set(cx + 1, y + 3);
        const pad = 10;
        Object.assign(l.a.style, {
          left: `${cx - l.t.width / 2 - pad}px`, top: `${y - l.t.height / 2 - pad / 2}px`,
          width: `${l.t.width + pad * 2}px`, height: `${l.t.height + pad}px`,
        });
        x += l.t.width + gap;
      }
      y += size * 1.6;
    }
  }
  layoutLinks();
  linksReady = true;

  // ---------- the cats take turns
  const clickedCats = new Set<string>();
  const lastSeen: Record<string, number> = {};
  let finaleUntil = 0;
  const slots = [0, 1, 2].map((i) => ({ bubble: null as Bubble | null, cat: null as Cat | null, wait: 0.4 + i * 2.5 }));

  function getCat(d: CatData) {
    let c = pool_.get(d.id);
    if (!c) {
      c = new Cat(tex[d.tex], undefined, ring * (d.scale ?? 1), -999, -999, d); // no separate tails: they looked odd
      addFloat(c, 20 + pool_.size);
      pool_.set(d.id, c);
      wireCat(c);
      if (d.kind === 'water') {
        c.bobAmp = 0.02;
        c.bobFreq = 2.4;
        c.drift = 3;
        c.heightAboveFloor = 0.8;
      }
    }
    c.root.visible = true;
    c.alphaMul = 1;
    c.react = null;
    c.vx = c.vy = 0;
    return c;
  }
  function nextCat(): CatData | null {
    const live = active.filter((c) => c.state !== 'gone' && !c.extra);
    const rings = live.filter((c) => c.data.kind === 'ring').length;
    const swimmers = live.filter((c) => c.data.kind !== 'ring').length;
    const avail = CATS.filter((d) => !active.some((c) => c.data.id === d.id) && tex[d.tex] &&
      (d.kind === 'ring' ? rings < MAX_RING : swimmers < MAX_WATER && night < 0.5));
    if (!avail.length) return null;
    avail.sort((a, b) => (lastSeen[a.id] ?? -1e9) - (lastSeen[b.id] ?? -1e9));
    return avail[Math.floor(Math.random() * Math.min(3, avail.length))];
  }
  function edgePoint(x: number, y: number, m: number) {
    const opts = [
      { x: -m, y, d: x },
      { x: W() + m, y, d: W() - x },
      { x, y: -m, d: y },
      { x, y: H() + m, d: H() - y },
    ];
    opts.sort((a, b) => a.d - b.d);
    return opts[0];
  }
  function beside(b: Bubble, c: Cat) {
    const side = b.x > W() / 2 ? -1 : 1; // the cat sits on the side of the bubble closer to the middle
    let x = clamp(b.x + side * (c.size * 0.45 + b.size * 0.5), c.r, W() - c.r);
    let y = clamp(b.y + c.size * 0.1, c.r, H() - c.r);
    // never park on the title
    const r = titleRect, m = c.r;
    if (x > r.x - m && x < r.x + r.w + m && y > r.y - m && y < r.y + r.h + m) {
      y = y < r.y + r.h / 2 ? r.y - m : r.y + r.h + m;
      y = clamp(y, c.r, H() - c.r);
    }
    return { x, y };
  }
  function spawn(bubble: Bubble | null, d?: CatData | null, at?: { x: number; y: number }) {
    d = d ?? nextCat();
    if (!d) return null;
    const c = getCat(d);
    lastSeen[d.id] = time;
    // swimmers pop up for a moment and sink; the sleepy one floats by briefly; ring cats stay longer
    c.life = d.kind === 'water' ? rand(2.5, 4.5) : d.kind === 'drift' ? rand(5, 8) : rand(25, 40);
    c.extra = false;
    c.bubble = bubble;
    active.push(c);
    if (d.kind === 'drift' && !at) {
      // floats in from a side edge on its back, stays near that side, then drifts out again
      const left = Math.random() < 0.5;
      const y = rand(H() * 0.2, H() * 0.8);
      c.x = left ? -c.size : W() + c.size;
      c.y = y;
      c.state = 'entering';
      c.appear = 1;
      c.target = { x: left ? W() * 0.16 : W() * 0.84, y };
    } else if (d.kind === 'ring' && !at) {
      // drifts in from the nearest edge on its float
      const target = bubble ? beside(bubble, c) : randomSpot(c.r);
      const e = edgePoint(target.x, target.y, c.size);
      c.x = e.x;
      c.y = e.y;
      c.state = 'entering';
      c.appear = 1;
      c.target = target;
    } else {
      // rises up from under the water
      const p = at ?? (bubble ? beside(bubble, c) : randomSpot(c.r));
      c.x = clamp(p.x, c.r, W() - c.r);
      c.y = clamp(p.y, c.r, H() - c.r);
      c.state = 'rising';
      c.appear = 0;
      c.target = null;
      ripple(c.x, c.y, 0.35, true);
    }
    return c;
  }
  function leave(c: Cat) {
    if (c.bubble) {
      c.bubble.carrier = null;
      c.bubble.push(rand(-12, 12), rand(-12, 12));
      c.bubble = null;
    }
    c.target = null;
    c.hoverTarget = 0;
    if (c.data.kind !== 'water' && !c.extra) {
      c.state = 'leaving';
      const e = edgePoint(c.x, c.y, c.size * 1.3);
      c.target = { x: e.x, y: e.y };
    } else {
      c.state = 'sinking';
      ripple(c.x, c.y, 0.5);
      sound.plop(0.4);
    }
  }
  function gone(c: Cat) {
    c.state = 'gone';
    c.root.visible = false;
    c.alphaMul = 0;
    c.x = c.y = -999;
    const i = active.indexOf(c);
    if (i >= 0) active.splice(i, 1);
  }

  // the gathering: tap 6 different cats and every ring cat floats in a circle for a moment
  function gather() {
    finaleUntil = time + 8;
    sound.chime();
    announce('the cats gather in a circle');
    for (const d of CATS.filter((x) => x.kind === 'ring')) {
      if (active.some((c) => c.data.id === d.id)) continue;
      const c = spawn(null, d, randomSpot(ring * 0.5, false));
      if (c) c.extra = true;
    }
  }

  // ---------- pointer handling
  let pointer: { x: number; y: number } | null = null;
  let lastPointer = { x: 0, y: 0 };
  let lensK = 0;
  const pVel = { x: 0, y: 0 };
  let drag: { cat: Cat; id: number; sx: number; sy: number; moved: boolean; lastWake: number } | null = null;
  app.stage.eventMode = 'static';
  app.stage.hitArea = screenRect;
  let lastTrail = { x: -999, y: -999, t: 0 };
  const trail: { x: number; y: number; t: number }[] = [];
  app.stage.on('globalpointermove', (e) => {
    pointer = { x: e.global.x, y: e.global.y };
    // the water follows the cursor (or a dragging finger): a soft refraction trail with faint rings
    const moved = Math.hypot(e.global.x - lastTrail.x, e.global.y - lastTrail.y);
    if (moved > (small ? 16 : 12) && time - lastTrail.t > 0.03) {
      lastTrail = { x: e.global.x, y: e.global.y, t: time };
      if (Math.random() < 0.35) refract.addRipple(e.global.x, e.global.y, reduced ? 0.5 : 0.9, true);
      school.scare(e.global.x, e.global.y, ring * 0.5, true); // fish just drift aside, no dart
    }
    if (drag && e.pointerId === drag.id) {
      if (Math.hypot(e.global.x - drag.sx, e.global.y - drag.sy) > 7) drag.moved = true;
      if (drag.moved) {
        drag.cat.dragging = true;
        drag.cat.target = { x: e.global.x, y: e.global.y };
      }
    }
  });
  const endDrag = (e: any) => {
    if (!drag || e.pointerId !== drag.id) return;
    const c = drag.cat;
    if (!drag.moved) clickCat(c);
    c.dragging = false;
    if (c.state === 'present') c.target = null;
    drag = null;
  };
  app.stage.on('pointerup', endDrag);
  app.stage.on('pointerupoutside', endDrag);
  const fishAt = (x: number, y: number) => {
    let best: LinkFish | null = null, bd = 1e9;
    for (const l of linkFish) {
      const d = Math.min(Math.hypot(l.f.x - x, l.f.y - y), Math.hypot(l.label.x - x, l.label.y - y) * 1.2);
      if (d < Math.max(l.f.length * 0.5, 36) && d < bd) { bd = d; best = l; }
    }
    return best;
  };
  app.stage.on('pointerdown', (e) => {
    const l = null as LinkFish | null;
    if (l) {
      splash(l.f.x, l.f.y, 0.9);
      sound.plop(0.9);
      const link = LINKS[l.key];
      if (link.external) window.open(link.href, '_blank', 'noopener');
      else wipeTo(link.href, e.global.x, e.global.y);
      return;
    }
    tapWater(e.global.x, e.global.y);
  });

  function wireCat(c: Cat) {
    c.sprite.on('pointerover', () => (c.hoverTarget = 1));
    c.sprite.on('pointerout', () => { if (!c.bubble?.el.matches(':focus')) c.hoverTarget = 0; });
    c.sprite.on('pointerdown', (e) => {
      e.stopPropagation();
      if (c.state === 'gone' || c.appear < 0.5) return;
      drag = { cat: c, id: e.pointerId, sx: e.global.x, sy: e.global.y, moved: false, lastWake: 0 };
      c.wobble = 1;
    });
  }

  function clickCat(c: Cat) {
    const kind = c.startReact();
    c.wobble = 1;
    if (kind === 'splash') splash(c.x, c.y, 1.2);
    else ripple(c.x, c.y, 0.6);
    sound.plop(0.7);
    clickedCats.add(c.data.id);
    if (clickedCats.size >= 6 && time > finaleUntil) {
      clickedCats.clear();
      gather();
    }
    const b = c.bubble;
    if (!b) return;
    // the bubble wobbles open; a second tap on the cat (or the bubble) follows the link
    if (b.el.classList.contains('open')) {
      b.el.click();
      return;
    }
    for (const o of bubbles) if (o !== b) o.el.classList.remove('open');
    b.el.classList.add('open');
    c.life = Math.max(c.life, 8);
  }

  // ---------- ripples on the surface
  type Ring = { x: number; y: number; t: number; s: number; wake?: boolean };
  const rings: Ring[] = [];
  const impulses: { f: Float; at: number; ix: number; iy: number }[] = [];
  function ripple(x: number, y: number, strength = 1, wake = false) {
    rings.push({ x, y, t: 0, s: strength, wake });
    if (!wake) refract.addRipple(x, y, 6 * strength);
  }
  const dropTex = radialTexture(32, [[0, 'rgba(255,255,255,0.95)'], [0.6, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]);
  const drops: { s: Sprite; x: number; y: number; vx: number; vy: number; t: number; life: number }[] = [];
  function splash(x: number, y: number, s = 1) {
    ripple(x, y, s);
    const n = reduced ? 0 : 9;
    for (let i = 0; i < n; i++) {
      const g = new Sprite(dropTex);
      g.anchor.set(0.5);
      g.tint = 0xf2fffb;
      const a = rand(0, Math.PI * 2), sp = rand(40, 120) * s;
      drops.push({ s: g, x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: rand(0.35, 0.7) });
      g.width = g.height = rand(3, 7);
      airL.addChild(g);
    }
  }
  function tapWater(x: number, y: number) {
    ripple(x, y, 1);
    sound.plop(0.8);
    school.scare(x, y, ring * 1.7, reduced);
    for (const f of floats) {
      if (f.alphaMul < 0.3) continue;
      const dx = f.x - x, dy = f.y - y;
      const d = Math.hypot(dx, dy) || 1;
      const reach = ring * 3.2;
      if (d > reach) continue;
      const k = (1 - d / reach) * (f.kind === 'cat' ? 26 : f.kind === 'bubble' ? 40 : 55);
      impulses.push({ f, at: time + d / 150, ix: (dx / d) * k, iy: (dy / d) * k });
    }
    for (const b of bubbles) b.el.classList.remove('open');
  }

  // ---------- fish (second wave of loading)
  const koiNames = ['koi_kohaku', 'koi_sanke', 'koi_showa', 'koi_tancho', 'koi_gold', 'koi_platinum'];
  const goldNames = ['gold_ryukin', 'gold_oranda'];
  const bettaNames = ['betta_lilac', 'betta_blue'];

  // ---------- modes
  let night = 0, nightT = 0, rose = 0, roseT = 0;
  const lotusTaps = new Map<Float, number[]>();
  moon.on('pointerdown', (e) => {
    e.stopPropagation();
    nightT = nightT ? 0 : 1;
    ripple(moon.x, moon.y, 0.8);
    sound.chime();
    announce(nightT ? 'night mode' : 'day mode');
  });

  // ---------- foliage frame
  function foliageSize() {
    return small ? Math.min(W(), H()) * 0.6 : Math.max(W(), H()) * 0.27;
  }
  // ---------- links: handwritten in the margins of the pond, beside the foliage
  // a quiet menu across the top of the page, out of the water
  const topMenu = document.createElement('nav');
  topMenu.className = 'top-menu';
  topMenu.setAttribute('aria-label', 'main');
  document.body.appendChild(topMenu);
  const marginLinks = Object.keys(LINKS).map((key, i) => {
    const link = LINKS[key];
    const a = document.createElement('a');
    a.className = 'top-link';
    a.href = link.href;
    a.innerHTML = `<span>${link.label}</span>`;
    if (link.external) {
      a.target = '_blank';
      a.rel = 'noopener';
    } else a.dataset.wipe = '';
    a.style.setProperty('--tilt', `${[-4, 3, 4, -3][i % 4]}deg`);
    topMenu.appendChild(a);
    let lastRipple = 0;
    const rippleHere = () => {
      if (time - lastRipple < 0.35) return;
      lastRipple = time;
      const r = a.getBoundingClientRect();
      refract.addRipple(r.left + r.width / 2, r.top + r.height / 2, 3.5, true);
      rings.push({ x: r.left + r.width / 2, y: r.top + r.height / 2, t: 0, s: 0.45, wake: true });
    };
    a.addEventListener('mouseenter', rippleHere);
    a.addEventListener('mousemove', rippleHere);
    a.addEventListener('focus', rippleHere);
    a.addEventListener('click', () => sound.plop(0.8));
    return a;
  });
  hookLinks(topMenu);
  function layoutMarginLinks() {
    return; // the menu lays itself out with CSS
    const fs = foliageSize();
    const w = W(), h = H();
    // just inside each corner's leaves, on the water side
    const spots = small
      ? [[0.5 * fs, 0.58 * fs], [w - 0.5 * fs, 0.5 * fs], [0.42 * fs, h - 0.52 * fs], [w - 0.5 * fs, h - 0.6 * fs]]
      : [[0.72 * fs, 0.5 * fs], [w - 0.58 * fs, 0.42 * fs], [0.5 * fs, h - 0.46 * fs], [w - 0.78 * fs, h - 0.56 * fs]];
    linkSpots = spots.map(([x, y]) => ({ x, y }));
    marginLinks.forEach((a, i) => {
      a.style.left = `${spots[i][0]}px`;
      a.style.top = `${spots[i][1]}px`;
    });
  }
  function layoutFoliage() {
    if (typeof layoutMarginLinks === 'function' && marginLinksReady) layoutMarginLinks();
    const s = foliageSize();
    const spots = [
      { x: 0, y: 0, sx: 1 }, // hydrangeas, top-left
      { x: W(), y: H(), sx: 1 }, // leaves, bottom-right
      { x: W(), y: 0, sx: -1 }, // hydrangeas mirrored, top-right
      { x: 0, y: H(), sx: -1 }, // leaves mirrored, bottom-left
    ];
    foliage.forEach((f, i) => {
      const c = spots[i];
      const k = s / Math.max(f.texture.width, f.texture.height);
      const shrink = i >= 2 ? 0.72 : 1; // the mirrored pair a little smaller, so it doesn't feel copied
      f.scale.set(k * c.sx * shrink, k * shrink);
      f.position.set(c.x, c.y);
    });
  }
  function layoutPlants() {
    const w = W(), h = H();
    const spots = [[0.12, 0.62], [0.88, 0.4], [0.3, 0.86], [0.7, 0.88], [0.62, 0.12], [0.18, 0.2]];
    plants.children.forEach((p, i) => {
      const [x, y] = spots[i % spots.length];
      p.position.set(x * w, y * h);
      const sp = p as Sprite;
      sp.scale.set((ring * 0.9) / Math.max(sp.texture.width, sp.texture.height));
    });
  }

  // ---------- night extras
  const glowTex = radialTexture(64, [[0, 'rgba(255,250,200,1)'], [0.35, 'rgba(230,255,170,0.55)'], [1, 'rgba(200,255,150,0)']]);
  const fireflies: { s: Sprite; x: number; y: number; seed: number }[] = [];
  for (let i = 0; i < (small ? 6 : 14); i++) {
    const s = new Sprite(glowTex);
    s.anchor.set(0.5);
    s.blendMode = 'add';
    s.alpha = 0;
    airL.addChild(s);
    fireflies.push({ s, x: rand(0, 1), y: rand(0, 1), seed: rand(0, 100) });
  }
  const lanternHalo = radialTexture(128, [[0, 'rgba(255,214,150,0.75)'], [0.5, 'rgba(255,190,120,0.25)'], [1, 'rgba(255,180,110,0)']]);

  // ---------- falling petals
  type Falling = { s: Sprite; x: number; y: number; t: number; dur: number; rot: number; spin: number; tex: Texture; sakura: boolean };
  const falling: Falling[] = [];
  let nextPetal = rand(5, 9), nextSakura = 0;
  const petalNames = [0, 1, 2, 3, 4, 5].map((i) => 'petal' + i);
  const sakuraNames = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => 'sakura' + i);
  function dropPetal(sakura: boolean) {
    const names = sakura ? sakuraNames : petalNames;
    const t = tex[names[Math.floor(Math.random() * names.length)]];
    if (!t) return;
    const s = new Sprite(t);
    s.anchor.set(0.5);
    airL.addChild(s);
    const x = rand(W() * 0.05, W() * 0.95), y = rand(H() * 0.05, H() * 0.9);
    falling.push({ s, x, y, t: 0, dur: rand(2.4, 3.6), rot: rand(0, 6), spin: rand(-2, 2), tex: t, sakura });
  }

  // ---------- the "meow" cat
  type Pop = { s: Sprite; bubble: Text; x: number; y: number; t: number };
  let pop: Pop | null = null;
  function meow() {
    const t = tex['cat_paddle'];
    if (!t || pop) return;
    const spot = randomSpot(ring * 0.4, false);
    const s = new Sprite(t);
    s.anchor.set(0.5, 0.6);
    const bubble = new Text({ text: 'meow!', style: { fontFamily: 'Caveat', fontSize: 34, fill: 0x2f4a44 }, resolution: 2 });
    bubble.anchor.set(0.5);
    const bg = new Graphics();
    bubble.addChildAt(bg, 0);
    surface.addChild(s);
    surface.addChild(bubble);
    pop = { s, bubble, x: spot.x, y: spot.y, t: 0 };
    splash(spot.x, spot.y, 0.9);
    sound.meow();
    announce('meow!');
  }
  let typed = '';
  addEventListener('keydown', (e) => {
    if ((e.target as HTMLElement)?.closest('input, textarea')) return;
    if (e.key.length !== 1) return;
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === 'meow') {
      typed = '';
      meow();
    }
  });

  // ---------- say hi card (message in a bottle)
  const card = document.getElementById('hi-card') as HTMLDialogElement;
  const openCard = () => {
    if (!card.open) card.showModal();
  };
  (document.getElementById('hi-mail') as HTMLAnchorElement).href = 'mailto:' + SITE.email;
  (document.getElementById('hi-mail') as HTMLAnchorElement).textContent = SITE.email;
  document.getElementById('hi-copy')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(SITE.email);
      document.getElementById('hi-copy')!.textContent = 'copied ♡';
    } catch {}
  });
  document.getElementById('hi-close')!.addEventListener('click', () => card.close());
  card.addEventListener('click', (e) => { if (e.target === card) card.close(); });
  document.getElementById('sr-hi')!.addEventListener('click', openCard);

  // ---------- live region for screen readers
  const live = document.getElementById('live')!;
  function announce(msg: string) {
    live.textContent = msg;
  }

  // ---------- second wave: fish, decor, foliage, plants, water cats, night and rose things
  const second = [
    ...koiNames, ...goldNames, ...bettaNames,
    'pad0', 'pad1', 'pad2', 'lotus0', 'lotus1', ...petalNames, 'duck0', 'duck1', 'boat', 'bottle',
    'foliage_a', 'foliage_b', 'plant0', 'plant1', 'plant2', 'plant3', ...waterCatTex,
    'lantern0', 'lantern1', 'lantern2', ...sakuraNames,
  ];
  loadInto(second).then(() => {
    // fish
    const koiN = small ? 4 : 8, goldN = small ? 1 : 3, bettaN = small ? 1 : 2;
    for (let i = 0; i < koiN; i++) {
      const smallKoi = i >= koiN - (small ? 2 : 3);
      const ratio = smallKoi ? 0.5 : 0.7;
      const z = smallKoi ? (i >= koiN - 2 ? Z.shallow : Z.mid) : i < 3 ? Z.deep : Z.mid;
      const f = new Fish(tex[koiNames[i % koiNames.length]], 'koi', ring * ratio, z, rand(0, W()), rand(0, H()), true);
      (f as any).__ratio = ratio;
      f.small = smallKoi;
      school.add(f);
    }
    for (let i = 0; i < goldN; i++) {
      const f = new Fish(tex[goldNames[i % 2]], 'gold', ring * 0.35, rand(0.42, 0.62), rand(0, W()), rand(0, H()));
      (f as any).__ratio = 0.35;
      school.add(f);
    }
    for (let i = 0; i < bettaN; i++) {
      const f = new Fish(tex[bettaNames[i % 2]], 'betta', ring * 0.22, Z.shallow + 0.04, rand(W() * 0.3, W() * 0.7), rand(H() * 0.3, H() * 0.7));
      (f as any).__ratio = 0.22;
      school.add(f);
    }
    // decor
    const mk = (n: string, kind: string, z: number, s = 1) => {
      const sp = randomSpot(ring * (sizeOf[kind] ?? 0.4) * 0.5);
      const f = new Float(tex[n], ring * (sizeOf[kind] ?? 0.4) * s, sp.x, sp.y, kind);
      (f as any).__s = s;
      return addFloat(f, z);
    };
    for (let i = 0; i < (small ? 2 : 3); i++) {
      const f = mk('pad' + i, 'pad', 1, rand(0.85, 1.15));
      f.drift = 0.3;
      f.rockAmp = 0.005;
      f.rotDrift = 0.03;
      f.collide = true; // a physical edge: cats bump into the pads instead of floating over them
      (f as any).__pad = i;
      const hm = small ? [[0.14, 0.64], [0.84, 0.36]] : [[0.17, 0.44], [0.86, 0.6], [0.62, 0.87]];
      f.x = hm[i % hm.length][0] * W();
      f.y = hm[i % hm.length][1] * H();
      f.heightAboveFloor = 1.2;
    }
    for (let i = 0; i < 2; i++) {
      const f = mk('lotus' + i, 'lotus', 3);
      f.drift = 0.8;
      f.rockAmp = 0.01;
      f.rotDrift = 0.05;
      f.sprite.eventMode = 'static';
      f.sprite.cursor = 'pointer';
      f.sprite.on('pointerdown', (e) => {
        e.stopPropagation();
        f.extraScale = 1.12;
        ripple(f.x, f.y, 0.5);
        sound.plop(0.5);
        const arr = (lotusTaps.get(f) ?? []).filter((x) => time - x < 4);
        arr.push(time);
        lotusTaps.set(f, arr);
        if (arr.length >= 5) {
          lotusTaps.set(f, []);
          roseT = roseT ? 0 : 1;
          sound.chime();
          announce(roseT ? 'rose quartz pond' : 'back to jade');
        }
      });
    }
    for (let i = 0; i < (small ? 2 : 4); i++) {
      const f = mk(petalNames[i], 'petal', 2, rand(0.8, 1.2));
      f.collide = false;
      f.rings = 0;
      f.drift = 1.2;
      f.rotDrift = 0.1;
      f.heightAboveFloor = 1.1;
    }
    for (let i = 0; i < (small ? 1 : 2); i++) {
      const f = mk('duck' + i, 'duck', 6);
      f.bobAmp = 0.015;
      f.bobFreq = 1.2;
      f.rockAmp = 0.03;
      f.drift = 1.2;
      f.rotDrift = 0.1;
    }
    const boat = mk('boat', 'boat', 5);
    boat.rockAmp = 0.02;
    boat.drift = 1.2;
    boat.rotDrift = 0.1;
    const bottle = mk('bottle', 'bottle', 7);
    bottle.bobAmp = 0.012;
    bottle.rockAmp = 0.03;
    bottle.drift = 1.2;
    bottle.rotDrift = 0.1;
    bottle.sprite.eventMode = 'static';
    bottle.sprite.cursor = 'pointer';
    bottle.sprite.on('pointerdown', (e) => {
      e.stopPropagation();
      ripple(bottle.x, bottle.y, 0.6);
      bottle.extraScale = 1.15;
      sound.plop(0.6);
      openCard();
    });
    // lanterns: float only at night
    for (let i = 0; i < (small ? 2 : 3); i++) {
      const f = mk('lantern' + i, 'lantern', 8);
      f.drift = 0.8;
      f.rockAmp = 0.02;
      f.rotDrift = 0.05;
      f.alphaMul = 0;
      f.collide = false;
      const halo = new Sprite(lanternHalo);
      halo.anchor.set(0.5);
      halo.blendMode = 'add';
      halo.scale.set((ring * 1.2) / 128);
      f.root.addChildAt(halo, 0);
    }
    // foliage corners: two paintings, mirrored for the other two corners
    for (const [n, ax, ay] of [['foliage_a', 0, 0], ['foliage_b', 1, 1], ['foliage_a', 0, 0], ['foliage_b', 1, 1]] as const) {
      const s = new Sprite(tex[n]);
      s.anchor.set(ax, ay);
      foliageL.addChild(s);
      foliage.push(s);
    }
    // plants on the floor
    for (let i = 0; i < (small ? 3 : 6); i++) {
      const p = new Sprite(tex['plant' + (i % 4)]);
      p.anchor.set(0.5);
      p.rotation = rand(-0.6, 0.6);
      (p as any).__seed = rand(0, 10);
      plants.addChild(p);
    }
    layout();
    document.body.classList.add('ready');
    dispatchEvent(new Event('pond:ready'));
  }).catch((e) => console.error('second wave failed', e?.message));

  // ---------- frame loop
  let time = 0;
  let palette = DAY;
  let nightClass = false;
  const waterTint = 0x6fae9c;
  app.ticker.maxFPS = 60;
  app.ticker.add((tk) => {
    const dt = Math.min(tk.deltaMS / 1000, 1 / 20);
    time += dt;
    const t = time;
    const b = bounds();

    // modes ease in and out
    night += (nightT - night) * Math.min(1, dt * 0.9);
    rose += (roseT - rose) * Math.min(1, dt * 0.9);
    palette = mix(mix(DAY, ROSE, rose), NIGHT, night);
    app.renderer.background.color = palette.bg;
    fog.tint = palette.fog;
    fog.alpha = palette.fogA;
    floor.tint = palette.floor;
    plants.children.forEach((p) => ((p as Sprite).tint = palette.floor));
    vignette.tint = palette.vig;
    vignette.alpha = palette.vigA;
    pool.tint = palette.pool;
    pool.alpha = palette.poolA;
    for (const f of foliage) f.tint = palette.foliage;
    if ((night > 0.5) !== nightClass) {
      nightClass = night > 0.5;
      document.body.classList.toggle('night', nightClass);
    }
    const cc = hexToRgb(palette.caustic);
    (causticFloor.u.uColor as Float32Array).set(cc);
    causticFloor.u.uStrength = palette.causticS;
    causticFloor.u.uTime = t;
    if (causticFish) {
      (causticFish.u.uColor as Float32Array).set(cc);
      causticFish.u.uStrength = palette.causticS * 1.3;
      causticFish.u.uTime = t;
    }
    refract.u.uGlint = palette.glint;
    (refract.u.uGlintColor as Float32Array).set(hexToRgb(palette.glintC));
    refract.u.uStrength = reduced ? 1.2 : 2.2;
    refract.update(dt, reduced ? t * 0.4 : t);
    // the water under the cursor swirls a little, more when the cursor moves fast
    if (pointer) {
      const vx = (pointer.x - lastPointer.x) / Math.max(dt, 1e-3), vy = (pointer.y - lastPointer.y) / Math.max(dt, 1e-3);
      lastPointer = { ...pointer };
      pVel.x += (vx - pVel.x) * Math.min(1, dt * 5);
      pVel.y += (vy - pVel.y) * Math.min(1, dt * 5);
      const sp = Math.hypot(pVel.x, pVel.y);
      lensK += (clamp(sp / 450, 0, 1) * (reduced ? 1 : 2.4) - lensK) * Math.min(1, dt * 4);
      (refract.u.uPointer as Float32Array).set([pointer.x, pointer.y, ring * 0.32, lensK]);
      (refract.u.uPointerDir as Float32Array).set(sp > 1 ? [pVel.x / sp, pVel.y / sp] : [0, 0]);
    }
    const hoverFish = null as LinkFish | null;
    void fishAt;
    linkFish.forEach((l, i) => {
      const f = l.f;
      // two swim above the title and two below it, never across it
      const above = i % 2 === 0;
      const top = above ? H() * 0.1 : titleRect.y + titleRect.h + 20;
      const bottom = above ? titleRect.y - 30 : H() * 0.9;
      const leftHalf = i < 2; // each link fish keeps to its own quarter, so the names never pile up
      f.bounds = { x: leftHalf ? W() * 0.12 : W() * 0.52, y: top, w: W() * 0.36, h: Math.max(60, bottom - top) };
      l.hot += ((hoverFish === l ? 1 : 0) - l.hot) * Math.min(1, dt * 6);
      f.slow = l.hot;
      // the name trails softly just below the fish, always upright so it stays readable
      const tx = f.x - Math.cos(f.heading) * f.length * 0.15, ty = f.y + f.length * 0.32 + 6;
      l.x += (tx - l.x) * Math.min(1, dt * 3);
      l.y += (ty - l.y) * Math.min(1, dt * 3);
      l.label.position.set(l.x, l.y);
      l.shadow.position.set(l.x + 1, l.y + 2.5);
      const a = 0.85 + 0.15 * l.hot;
      l.label.alpha = a;
      l.label.scale.set(1 + 0.12 * l.hot);
      l.shadow.scale.copyFrom(l.label.scale);
      l.label.tint = lerpColor(0xffffff, 0xfff0b0, l.hot);
      if (l.hot > 0.6 && Math.random() < dt * 2.5) refract.addRipple(f.x, f.y, 2, true);
      void i;
    });
    for (const l of waterLinks) {
      l.hot += (l.hotT - l.hot) * Math.min(1, dt * 6);
      l.t.scale.set(1 + 0.08 * l.hot);
      l.t.tint = lerpColor(0xffffff, 0xfff1b8, l.hot);
      if (l.hotT > 0.5 && time - l.lastRipple > (reduced ? 1.2 : 0.45)) {
        l.lastRipple = time;
        refract.addRipple(l.t.x + rand(-l.t.width / 3, l.t.width / 3), l.t.y, 3, true);
        rings.push({ x: l.t.x, y: l.t.y, t: 0, s: 0.3, wake: true });
      }
    }
    moon.alpha = 0.35 + 0.6 * night;
    moonGlow.alpha = 0.15 + 0.7 * night;
    moon.tint = lerpColor(0xfff9ea, 0xf4f8ff, night);

    plants.children.forEach((p) => {
      p.skew.x = Math.sin(t * 0.6 + (p as any).__seed) * 0.06 * (reduced ? 0.3 : 1);
    });

    // fish
    school.update(dt, t, { x: -ring * 0.2, y: -ring * 0.2, w: W() + ring * 0.4, h: H() + ring * 0.4 }, { reduced, night }, {
      x: titleRect.x - ring * 0.3, y: titleRect.y - ring * 0.4, w: titleRect.w + ring * 0.6, h: titleRect.h + ring * 0.8,
    });

    // pending ripple pushes
    for (let i = impulses.length - 1; i >= 0; i--) {
      const p = impulses[i];
      if (time >= p.at) {
        p.f.push(p.ix, p.iy);
        impulses.splice(i, 1);
      }
    }

    // ---- the cats take turns: each important bubble waits for a cat
    const finale = time < finaleUntil;
    for (const s of slots) {
      if (s.cat && (s.cat.state === 'gone' || s.cat.bubble !== s.bubble)) s.cat = null;
      if (s.cat || finale) continue;
      s.wait -= dt;
      const busy = active.filter((c) => c.state !== 'gone').length;
      if (s.wait <= 0 && busy < MAX_CATS) {
        s.cat = spawn(s.bubble);
        s.wait = s.cat ? 0 : 1;
      }
    }
    const members = active.filter((c) => c.state !== 'leaving' && c.state !== 'sinking' && c.state !== 'gone');
    if (!finale) {
      for (let i = 0; i < members.length; i++)
        for (let j = i + 1; j < members.length; j++) {
          const a = members[i], o = members[j];
          const dx = o.x - a.x, dy = o.y - a.y;
          const d = Math.hypot(dx, dy) || 1;
          const R = (a.size + o.size) * 1.25;
          if (d < R) {
            const k = (1 - d / R) * 40 * dt;
            a.vx -= (dx / d) * k; a.vy -= (dy / d) * k;
            o.vx += (dx / d) * k; o.vy += (dy / d) * k;
          }
        }
    }
    for (const c of [...active]) {
      const isMember = finale && members.includes(c);
      // finale: everyone floats in a slowly turning circle
      if (isMember && !c.dragging) {
        const i = members.indexOf(c);
        const a = (i / members.length) * Math.PI * 2 + t * 0.15;
        const R = Math.min(W(), H()) * 0.3;
        c.target = { x: W() / 2 + Math.cos(a) * R, y: H() / 2 + Math.sin(a) * R };
      } else if (!finale && c.extra && c.state !== 'sinking' && c.state !== 'gone') {
        leave(c); // the guests go home
      } else if (c.state === 'present' && !c.dragging) c.target = null;

      if (c.state === 'entering') {
        if (c.bubble) c.target = beside(c.bubble, c);
        if (c.target && Math.hypot(c.x - c.target.x, c.y - c.target.y) < c.size * 0.35) {
          c.state = 'present';
          c.target = null;
          if (c.bubble) c.bubble.carrier = c;
        }
      } else if (c.state === 'rising') {
        c.appear = Math.min(1, c.appear + dt / (reduced ? 1.2 : 0.55)); // pops up fast
        if (c.appear >= 1) {
          c.state = 'present';
          splash(c.x, c.y, 0.8);
          sound.plop(0.5);
          if (c.bubble) c.bubble.carrier = c;
        }
      } else if (c.state === 'present') {
        const held = c.hover > 0.5 || c.dragging || (c.bubble && (c.bubble.el.classList.contains('open') || document.activeElement === c.bubble.el));
        if (!held && !isMember) c.life -= dt;
        if (night > 0.5 && c.data.kind !== 'ring') c.life = Math.min(c.life, 1.5); // swimmers go to bed at night
        if (c.life <= 0) {
          leave(c);
          const s = slots.find((x) => x.cat === c);
          if (s) {
            s.cat = null;
            s.wait = rand(4, 8);
          }
        }
      } else if (c.state === 'leaving') {
        if (c.x < -c.size || c.x > W() + c.size || c.y < -c.size || c.y > H() + c.size) gone(c);
      } else if (c.state === 'sinking') {
        c.appear = Math.max(0, c.appear - dt / (reduced ? 1.2 : 0.6)); // and ducks back down fast
        if (c.appear <= 0) gone(c);
      }
      if (c.state === 'gone') continue;

      c.maxSpeed = c.state === 'entering' || c.state === 'leaving' ? (reduced ? 25 : 70) : isMember ? 110 : 0;
      c.sprite.tint = c.appear < 1 ? lerpColor(waterTint, palette.cat, c.appear * c.appear) : palette.cat;
      if (c.tail) c.tail.tint = palette.cat;
      const offscreen = c.state === 'entering' || c.state === 'leaving';
      const cb = offscreen ? { x: -c.size * 3, y: -c.size * 3, w: W() + c.size * 6, h: H() + c.size * 6 } : b;
      const onScreen = c.x > 0 && c.x < W() && c.y > 0 && c.y < H();
      if (onScreen && !isMember && c.state !== 'leaving') keepClear(c, dt, true);
      c.updateCat(dt, t, cb, null, pointer, reduced, night);
      if (isMember) c.root.rotation = Math.atan2(H() / 2 - c.y, W() / 2 - c.x) - Math.PI / 2 + Math.PI;
      // under the water: dim, blurred and a little smaller, until it breaks the surface
      const ap = c.appear;
      if (ap < 1) {
        c.root.alpha *= 0.25 + 0.75 * ap;
        c.root.scale.set(c.root.scale.x * (0.82 + 0.18 * ap));
        c.blur.strength = (1 - ap) * 7;
        if (!c.root.filters) c.root.filters = [c.blur];
        c.shadow.alpha *= ap;
        c.sprite.eventMode = ap > 0.5 ? 'static' : 'none';
      } else if (c.root.filters) {
        c.root.filters = null;
        c.sprite.eventMode = 'static';
      }
      // water cats paddle about, leaving a little wake
      if (c.data.kind === 'water' && c.state === 'present' && !reduced && Math.hypot(c.vx, c.vy) > 3 && Math.random() < dt * 1.5) {
        ripple(c.x, c.y + c.size * 0.2, 0.22, true);
      }
    }

    // ---- bubbles: ride with their cat, or drift on their own
    for (const bub of bubbles) {
      const c = bub.carrier;
      if (c && c.state === 'present') {
        // the bubble rides on the outer side of its cat, away from the title, if there's room
        const outer = c.x < W() / 2 ? -1 : 1;
        const need = c.size * 0.45 + bub.size;
        const side = (outer < 0 ? c.x - need > 0 : c.x + need < W()) ? outer : -outer;
        const tx = c.x + side * (c.size * 0.45 + bub.size * 0.5);
        const ty = c.y - c.size * 0.1 + Math.sin(t * 1.4 + bub.seed) * 3;
        bub.vx += ((tx - bub.x) * 5 - bub.vx) * Math.min(1, dt * 6);
        bub.vy += ((ty - bub.y) * 5 - bub.vy) * Math.min(1, dt * 6);
        bub.ignore = c;
      } else {
        if (c) bub.carrier = null;
        bub.ignore = null;
        keepClear(bub, dt, true);
      }
      bub.update(dt, t, b, reduced);
      bub.el.classList.toggle('hot', !!(bub.carrier && bub.carrier.hover > 0.5));
      bub.el.classList.toggle('held', !!bub.carrier);
    }

    // everything else that floats
    for (const f of floats) {
      if (f.kind === 'cat' || f.kind === 'bubble') continue;
      if (f.kind === 'lantern') {
        f.alphaMul = night;
        f.collide = night > 0.5;
      }
      if (f.kind !== 'petal') f.sprite.tint = f.kind === 'lantern' ? 0xffffff : palette.cat;
      f.extraScale += (1 - f.extraScale) * Math.min(1, dt * 5);
      const padI = (f as any).__pad;
      if (padI !== undefined) {
        const homes = small ? [[0.14, 0.64], [0.84, 0.36]] : [[0.17, 0.44], [0.86, 0.6], [0.62, 0.87]];
        const [hx, hy] = homes[padI % homes.length];
        f.vx += ((hx * W() - f.x) * 0.8 - f.vx) * Math.min(1, dt * 1.5);
        f.vy += ((hy * H() - f.y) * 0.8 - f.vy) * Math.min(1, dt * 1.5);
      } else if (f.kind !== 'petal') keepClear(f, dt, true);
      f.update(dt, t, b, reduced);
    }
    const inView = (f: Float) => f.x > 0 && f.x < W() && f.y > 0 && f.y < H();
    collideFloats(floats.filter((f) => f.alphaMul > 0.3 && !(f instanceof Cat && (f.appear < 0.9 || !inView(f)))));

    // dragging leaves a wake
    if (drag && drag.cat.dragging) {
      const c = drag.cat;
      const sp = Math.hypot(c.vx, c.vy);
      if (sp > 40 && time - drag.lastWake > 0.07) {
        drag.lastWake = time;
        ripple(c.x - (c.vx / sp) * c.r * 0.8, c.y - (c.vy / sp) * c.r * 0.8, 0.35, true);
        if (Math.random() < 0.3) refract.addRipple(c.x, c.y, 2.5);
      }
    }

    // ripple rings: around floating things and from taps
    ringG.clear();
    // the wake path left by the cursor: a centre line plus two edges that spread apart as it ages
    {
      const LIFE = 2.4;
      for (const p of trail) p.t += dt;
      while (trail.length && trail[0].t > LIFE) trail.shift();
      const col = lerpColor(0xfffaf0, 0xcfe6ff, night);
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1], b2 = trail[i];
        const age = b2.t / LIFE;
        const dx = b2.x - a.x, dy = b2.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const spread = 3 + age * 22;
        const al = (1 - age) * (1 - age);
        ringG.moveTo(a.x, a.y).lineTo(b2.x, b2.y).stroke({ width: 4 + age * 6, color: col, alpha: al * 0.3, cap: 'round' });
        for (const sgn of [-1, 1]) {
          ringG.moveTo(a.x + nx * spread * sgn, a.y + ny * spread * sgn).lineTo(b2.x + nx * spread * sgn, b2.y + ny * spread * sgn)
            .stroke({ width: 1.8, color: col, alpha: al * 0.55, cap: 'round' });
        }
      }
    }
    const ringCol = lerpColor(0xfffaf0, 0xcfe6ff, night);
    for (const f of floats) {
      if (!f.rings || f.alphaMul < 0.05) continue;
      if (f instanceof Cat && (f.state === 'gone' || f.appear < 0.9)) continue;
      for (let k = 0; k < f.rings; k++) {
        const ph = (t * 0.3 + f.seed + k / f.rings) % 1;
        const rr = f.r * (1.0 + ph * 0.45);
        ringG.ellipse(f.x, f.y, rr, rr * 0.97).stroke({ width: 1.6, color: ringCol, alpha: (1 - ph) * (f.kind === 'bubble' ? 0.14 : 0.22) * f.alphaMul });
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.t += dt;
      const life = r.wake ? 1.2 : 2.4;
      if (r.t > life) {
        rings.splice(i, 1);
        continue;
      }
      const p = r.t / life;
      const base = (r.wake ? 18 : 30) * r.s + r.t * (r.wake ? 40 : 95);
      for (let k = 0; k < (r.wake ? 1 : 3); k++) {
        const rad = base - k * 16;
        if (rad <= 2) continue;
        ringG.circle(r.x, r.y, rad).stroke({ width: r.wake ? 1.4 : 2, color: ringCol, alpha: (1 - p) * (r.wake ? 0.35 : 0.5) * (1 - k * 0.25) });
      }
    }

    // splash drops
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const p = d.t / d.life;
      d.s.position.set(d.x, d.y - Math.sin(p * Math.PI) * 22);
      d.s.alpha = 1 - p;
      if (p >= 1) {
        d.s.destroy();
        drops.splice(i, 1);
      }
    }

    // falling petals (not with reduced motion)
    if (!reduced) {
      if (!small) nextPetal -= dt;
      if (nextPetal < 0) {
        nextPetal = rand(16, 28);
        dropPetal(false);
      }
      if (rose > 0.5) {
        nextSakura -= dt;
        if (nextSakura < 0) {
          nextSakura = rand(0.5, 1.1);
          dropPetal(true);
        }
      }
    }
    for (let i = falling.length - 1; i >= 0; i--) {
      const p = falling[i];
      p.t += dt;
      const q = Math.min(1, p.t / p.dur);
      const e = easeOut(q);
      const size = ring * (p.sakura ? 0.11 : 0.13);
      const k = (size / Math.max(p.tex.width, p.tex.height)) * lerp(3.2, 1, e);
      p.s.scale.set(k * (0.75 + 0.25 * Math.cos(t * 3 + p.rot)), k);
      p.s.position.set(p.x + Math.sin(p.t * 1.7 + p.rot) * 30 * (1 - e), p.y - (1 - e) * 60);
      p.s.rotation = p.rot + p.t * p.spin;
      p.s.alpha = Math.min(1, q * 3) * lerp(0.6, 1, e);
      if (q >= 1) {
        p.s.destroy();
        falling.splice(i, 1);
        ripple(p.x, p.y, 0.3, true);
        const f = new Float(p.tex, size, p.x, p.y, 'petal');
        f.collide = false;
        f.rings = 0;
        f.drift = 1.2;
        f.rotDrift = 0.1;
        f.rot = p.rot;
        (f as any).__s = 1;
        (f as any).__life = 40;
        addFloat(f, 2);
      }
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i] as any;
      if (f.__life === undefined) continue;
      f.__life -= dt;
      f.alphaMul = clamp(f.__life / 4, 0, 1);
      if (f.__life <= 0) {
        f.root.destroy({ children: true });
        f.shadow.destroy();
        floats.splice(i, 1);
      }
    }

    // fireflies
    for (const ff of fireflies) {
      const x = (ff.x + Math.sin(t * 0.07 + ff.seed) * 0.08 + Math.sin(t * 0.21 + ff.seed * 2) * 0.03) * W();
      const y = (ff.y + Math.cos(t * 0.06 + ff.seed) * 0.08 + Math.cos(t * 0.19 + ff.seed) * 0.03) * H();
      ff.s.position.set(x, y);
      const flick = 0.5 + 0.5 * Math.sin(t * (1.3 + (ff.seed % 1)) + ff.seed);
      ff.s.alpha = night * (0.25 + 0.75 * flick * flick);
      ff.s.width = ff.s.height = 10 + 12 * flick;
    }

    // the "meow" cat pops up, says hi and sinks back
    if (pop) {
      pop.t += dt;
      const q = pop.t;
      const k = (ring * 0.34) / pop.s.texture.width;
      const up = q < 0.35 ? easeOut(q / 0.35) : q > 2.4 ? Math.max(0, 1 - (q - 2.4) / 0.4) : 1;
      pop.s.scale.set(k * (0.6 + 0.4 * up), k * up);
      pop.s.position.set(pop.x, pop.y);
      pop.s.alpha = up;
      pop.bubble.position.set(pop.x + ring * 0.28, pop.y - ring * 0.32);
      pop.bubble.alpha = q > 0.35 && q < 2.3 ? 1 : 0;
      pop.bubble.style.fontSize = clamp(ring * 0.2, 22, 36);
      const bg = pop.bubble.children[0] as Graphics;
      bg.clear();
      bg.roundRect(-pop.bubble.width / 2 - 10, -pop.bubble.height / 2 - 4, pop.bubble.width + 20, pop.bubble.height + 8, 14).fill({ color: 0xfffaf0, alpha: 0.92 });
      if (q > 2.4 && q - dt <= 2.4) ripple(pop.x, pop.y, 0.5);
      if (q > 2.9) {
        pop.s.destroy();
        pop.bubble.destroy({ children: true });
        pop = null;
      }
    }
  });

  addEventListener('resize', () => requestAnimationFrame(layout));
  layout();
  document.addEventListener('visibilitychange', () => (document.hidden ? app.ticker.stop() : app.ticker.start()));

  marginLinksReady = true;
  layoutMarginLinks();
  mountSoundToggle();
  // an obvious day / night switch (the moon's reflection still works too)
  const nb = document.createElement('button');
  nb.className = 'night-toggle';
  const paintNb = () => {
    const isNight = nightT > 0;
    nb.setAttribute('aria-pressed', String(isNight));
    nb.innerHTML = isNight
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" fill="none"/></svg><span>day</span>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.8A8 8 0 0 1 9.2 4.5a8 8 0 1 0 10.3 10.3z"/></svg><span>night</span>';
    nb.setAttribute('aria-label', isNight ? 'switch to day' : 'switch to night');
  };
  nb.addEventListener('click', (e) => {
    e.stopPropagation();
    nightT = nightT ? 0 : 1;
    ripple(moon.x, moon.y, 0.8);
    sound.chime();
    announce(nightT ? 'night mode' : 'day mode');
    paintNb();
  });
  moon.on('pointerdown', () => setTimeout(paintNb, 0));
  paintNb();
  document.body.appendChild(nb);
  // hidden nav for screen readers and keyboard users, built from the same config
  const list = document.getElementById('sr-list')!;
  for (const l of Object.values(LINKS)) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = l.href;
    a.textContent = l.label;
    if (l.external) {
      a.target = '_blank';
      a.rel = 'noopener';
    } else a.dataset.wipe = '';
    li.appendChild(a);
    list.insertBefore(li, list.lastElementChild);
  }
  hookLinks(document.getElementById('sr-nav')!);

  // test hooks, only in dev or with ?debug
  if (import.meta.env.DEV || location.search.includes('debug')) (window as any).__pond = {
    setNight: (v: boolean) => { nightT = v ? 1 : 0; night = nightT; },
    setRose: (v: boolean) => { roseT = v ? 1 : 0; rose = roseT; },
    meow,
    gather,
    fish: () => school.fish.map((f) => ({ x: f.x, y: f.y, layer: f.layer, species: f.species })),
    cats: () => active.map((c) => ({ id: c.data.id, kind: c.data.kind, state: c.state, x: c.x, y: c.y, appear: c.appear, bubble: c.bubble?.link.label ?? null })),
    bubbles: () => bubbles.map((b) => ({ label: b.link.label, x: b.x, y: b.y, held: !!b.carrier, open: b.el.classList.contains('open') })),
    title: () => titleRect,
    placeFish: (i: number, x: number, y: number, z: number, heading = 0) => {
      const f = school.fish[i];
      f.x = x; f.y = y; f.z = f.targetZ = z; f.heading = heading;
    },
    expire: () => { for (const c of active) c.life = 0; },
    spawnCat: (id: string, x: number, y: number) => { const d = CATS.find((c) => c.id === id); return d ? !!spawn(null, d, { x, y }) : false; },
    skip: (sec: number) => { for (let i = 0; i < sec * 30; i++) app.ticker.update(performance.now() + i * 33); },
    freeze: () => app.ticker.stop(),
    step: (n = 1) => { for (let i = 0; i < n; i++) app.ticker.update(performance.now() + i * 16); },
    tap: (x: number, y: number) => tapWater(x, y),
    hit: (x: number, y: number) => { const h = app.renderer.events.rootBoundary.hitTest(x, y) as any; return h ? h.constructor.name : 'none'; },
    wipeTo,
  };
}

boot();
