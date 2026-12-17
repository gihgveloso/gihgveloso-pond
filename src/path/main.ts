import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/caveat/400.css';
import '../styles.css';
import './path.css';
import { Application, Assets, BlurFilter, Container, Graphics, Rectangle, Sprite, Texture, TilingSprite } from 'pixi.js';
import data from '../data/path.json';
import { Fish, makeFishLayers, School, Z } from '../engine/fish';
import { CausticFilter, RefractionFilter } from '../engine/water';
import { clamp, easeInOut, isSmall, lerp, mirroredTexture, rand, reducedMotion, vignetteTexture } from '../engine/util';
import { hookLinks, wipeArrive } from '../shared/transition';
import { mountSoundToggle, sound } from '../shared/sound';

const A = (n: string) => `/pond/${n}.webp`;
const ICONS = ['cap', 'robot', 'bolt', 'board', 'chip', 'sprout'];
type Milestone = { year: string; title: string; line: string; icon: string };

async function boot() {
  wipeArrive();
  const reduced = reducedMotion();
  const small = isSmall();
  const ms: Milestone[] = (data as any).milestones;
  const N = ms.length;

  // cards in the DOM: readable, selectable and in reading order for screen readers
  const list = document.getElementById('milestones')!;
  const cards = ms.map((m) => {
    const li = document.createElement('li');
    li.className = 'card';
    const iconIdx = Math.max(0, ICONS.indexOf(m.icon));
    li.innerHTML = `<img src="${A('icon' + iconIdx)}" alt="" loading="lazy" /><span class="year">${m.year}</span><h2>${m.title}</h2><p>${m.line}</p>`;
    list.appendChild(li);
    return li;
  });

  const app = new Application();
  await app.init({
    resizeTo: window,
    background: 0x9cc9b8,
    antialias: true,
    resolution: Math.min(devicePixelRatio || 1, small ? 1.25 : 1.5),
    autoDensity: true,
    preference: 'webgl',
  });
  document.getElementById('pond')!.appendChild(app.canvas);
  app.canvas.setAttribute('aria-hidden', 'true');

  const names = ['floor', 'kitten_hop', 'cat_black', 'ring_empty', ...Array.from({ length: 7 }, (_, i) => 'stone' + i),
    'koi_kohaku', 'koi_showa', 'koi_tancho', 'koi_gold', 'koi_platinum', 'koi_sanke', 'gold_ryukin', 'gold_oranda'];
  const res = await Assets.load(names.map((n) => ({ alias: n, src: A(n) })));
  const tex = (n: string) => res[n] as Texture;

  const W = () => app.screen.width, H = () => app.screen.height;
  const horizontal = () => W() > H() && W() >= 700;

  // ---------- layers
  const under = new Container();
  const floor = new TilingSprite({ texture: mirroredTexture(tex('floor'), 0.24), width: 100, height: 100 });
  floor.tileScale.set(0.9);
  const floorG = new Container();
  floorG.addChild(floor);
  floor.tint = 0xeef7f0;
  const fishL = makeFishLayers(reduced);
  const school = new School(fishL);
  const fog = new Sprite(Texture.WHITE);
  fog.tint = 0x86c7b2;
  fog.alpha = 0.52;
  const worldUnder = new Container(); // fish move with the camera
  worldUnder.addChild(fishL.shadowFloor);
  const worldUnder2 = new Container();
  worldUnder2.addChild(fishL.deep, fishL.mid);
  under.addChild(floorG, worldUnder, fog, worldUnder2);
  const surface = new Container(); // stones, ring, kitten
  const ringG = new Graphics();
  const stonesL = new Container();
  const kitL = new Container();
  surface.addChild(ringG, stonesL, kitL);
  const vignette = new Sprite(vignetteTexture());
  vignette.tint = 0x2d5e57;
  vignette.alpha = 0.34;
  app.stage.addChild(under, surface, vignette);
  vignette.eventMode = 'none';

  const refract = new RefractionFilter();
  refract.u.uGlint = 0.4;
  under.filters = [refract];
  const caustic = new CausticFilter(0.2, 1 / 400);
  floorG.filters = [caustic];
  const screenRect = new Rectangle(0, 0, 100, 100);
  under.filterArea = screenRect;
  floorG.filterArea = screenRect;
  for (const f of [refract, caustic]) f.resolution = Math.min(app.renderer.resolution, 1.25);

  // ---------- stones, the final ring and the kitten
  type Stone = { s: Sprite; sh: Sprite; x: number; y: number; r: number; seed: number };
  const stones: Stone[] = [];
  for (let i = 0; i < N; i++) {
    const t = tex('stone' + (i % 7));
    const s = new Sprite(t);
    s.anchor.set(0.5);
    s.rotation = rand(-0.5, 0.5);
    const sh = new Sprite(t);
    sh.anchor.set(0.5);
    sh.tint = 0x173734;
    sh.alpha = 0.25;
    sh.rotation = s.rotation;
    stonesL.addChild(s);
    fishL.shadowFloor.addChild(sh);
    stones.push({ s, sh, x: 0, y: 0, r: 0, seed: rand(0, 10) });
  }
  const ring = new Sprite(tex('ring_empty'));
  ring.anchor.set(0.5);
  const ringShadow = new Sprite(tex('ring_empty'));
  ringShadow.anchor.set(0.5);
  ringShadow.tint = 0x173734;
  ringShadow.alpha = 0.22;
  stonesL.addChild(ring);
  fishL.shadowFloor.addChild(ringShadow);
  const kitten = new Sprite(tex('kitten_hop'));
  kitten.anchor.set(0.5, 0.45);
  const kitShadow = new Sprite(tex('kitten_hop'));
  kitShadow.anchor.set(0.5, 0.45);
  kitShadow.tint = 0x173734;
  kitShadow.alpha = 0.25;
  kitShadow.filters = [new BlurFilter({ strength: 4 })];
  kitL.addChild(kitShadow, kitten);
  const onRing = new Sprite(tex('cat_black'));
  onRing.anchor.set(0.5);
  onRing.alpha = 0;
  kitL.addChild(onRing);

  let spacing = 300, stoneSize = 150, ringPos = { x: 0, y: 0 };
  const layout = () => {
    const w = W(), h = H();
    screenRect.width = w;
    screenRect.height = h;
    floor.width = w;
    floor.height = h;
    fog.width = w;
    fog.height = h;
    vignette.width = w;
    vignette.height = h;
    const hz = horizontal();
    stoneSize = clamp(Math.min(w, h) * (hz ? 0.2 : 0.3), 96, 190);
    spacing = hz ? clamp(w * 0.34, 300, 480) : clamp(h * 0.38, 240, 380);
    stones.forEach((st, i) => {
      if (hz) {
        st.x = i * spacing;
        st.y = h * 0.6 + Math.sin(i * 1.4) * h * 0.08;
      } else {
        st.x = w * 0.5 + Math.sin(i * 1.4) * w * 0.17;
        st.y = i * spacing;
      }
      const k = stoneSize / Math.max(st.s.texture.width, st.s.texture.height);
      st.s.scale.set(k * (0.92 + (i % 3) * 0.06));
      st.sh.scale.copyFrom(st.s.scale);
      st.r = stoneSize * 0.45;
    });
    const last = stones[N - 1];
    ringPos = hz ? { x: last.x + spacing * 0.9, y: h * 0.56 } : { x: w * 0.5, y: last.y + spacing * 0.9 };
    const rs = stoneSize * 1.25;
    ring.scale.set(rs / ring.texture.width);
    ringShadow.scale.copyFrom(ring.scale);
    onRing.scale.set(rs / onRing.texture.width);
    const ks = stoneSize * 0.72;
    kitten.scale.set(ks / kitten.texture.height);
    kitShadow.scale.copyFrom(kitten.scale);
    // tall page so scrolling drives the walk
    for (const f of school.fish) f.length = stoneSize * ((f as any).__ratio ?? 0.7) * 1.1;
  };
  layout();

  // ---------- fish under the stones, at different depths
  const koi = ['koi_kohaku', 'koi_showa', 'koi_tancho', 'koi_gold', 'koi_platinum', 'koi_sanke'];
  const fishCount = small ? 6 : 9;
  for (let i = 0; i < fishCount; i++) {
    const isGold = i % 4 === 3;
    const name = isGold ? (i % 8 === 3 ? 'gold_ryukin' : 'gold_oranda') : koi[i % koi.length];
    const ratio = isGold ? 0.35 : i % 3 === 0 ? 0.7 : 0.55;
    const z = isGold ? Z.mid : i % 2 ? Z.deep : Z.mid;
    const f = new Fish(tex(name), isGold ? 'gold' : 'koi', stoneSize * ratio * 1.1, z, rand(0, W()), rand(0, H()), !isGold);
    (f as any).__ratio = ratio;
    school.add(f);
  }

  // ---------- wheel, touchpad, touch and keys drive the kitten (no page scrolling needed)
  let progress = 0, shown = 0;
  const stepPx = () => (horizontal() ? 260 : 220); // how much scrolling moves one stone
  const nudge = (px: number) => {
    progress = clamp(progress + px / (stepPx() * N), 0, 1);
  };
  addEventListener('wheel', (e) => {
    if ((e.target as HTMLElement)?.closest?.('a, button')) return;
    e.preventDefault();
    const k = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1;
    // vertical scroll and sideways touchpad swipes both walk the path
    nudge((Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * k);
  }, { passive: false });
  let touchY = 0, touchX = 0;
  addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; touchX = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchmove', (e) => {
    if ((e.target as HTMLElement)?.closest?.('a, button')) return;
    const t0 = e.touches[0];
    const dy = touchY - t0.clientY, dx = touchX - t0.clientX;
    touchY = t0.clientY;
    touchX = t0.clientX;
    e.preventDefault();
    nudge((Math.abs(dy) >= Math.abs(dx) ? dy : dx) * 1.6);
  }, { passive: false });
  addEventListener('keydown', (e) => {
    const fwd = ['ArrowDown', 'ArrowRight', 'PageDown', ' '].includes(e.key);
    const back = ['ArrowUp', 'ArrowLeft', 'PageUp'].includes(e.key);
    if (!fwd && !back && e.key !== 'Home' && e.key !== 'End') return;
    if ((e.target as HTMLElement)?.closest?.('a, button') && e.key === ' ') return;
    e.preventDefault();
    if (e.key === 'Home') progress = 0;
    else if (e.key === 'End') progress = 1;
    else {
      const stone = Math.round(progress * N) + (fwd ? 1 : -1);
      progress = clamp(stone / N, 0, 1);
    }
  });

  const cam = { x: 0, y: 0 };
  const back = document.getElementById('back')!;
  const hint = document.querySelector('.hint') as HTMLElement;
  let landed = false;
  let lastStone = -1;
  let time = 0;
  type RingFx = { x: number; y: number; t: number; s: number };
  const fx: RingFx[] = [];

  // taps on the water ripple and scare fish, like on the pond
  app.stage.eventMode = 'static';
  app.stage.hitArea = screenRect;
  app.stage.on('pointerdown', (e) => {
    const wx = e.global.x + cam.x, wy = e.global.y + cam.y;
    fx.push({ x: wx, y: wy, t: 0, s: 1 });
    refract.addRipple(e.global.x, e.global.y, 6);
    school.scare(wx, wy, stoneSize * 1.8, reduced);
    sound.plop(0.7);
  });

  app.ticker.add((tk) => {
    const dt = Math.min(tk.deltaMS / 1000, 1 / 20);
    time += dt;
    const t = time;
    const w = W(), h = H();
    const hz = horizontal();
    shown += (progress - shown) * Math.min(1, dt * 16);

    // where is the kitten: sits on a stone, then hops to the next one
    const sAll = shown * N; // 0..N (N = the ring)
    const i = Math.min(Math.floor(sAll), N - 1);
    const f = sAll - i;
    const hopF = clamp((f - 0.3) / 0.6, 0, 1);
    const e = easeInOut(hopF);
    const from = stones[i];
    const to = i + 1 < N ? stones[i + 1] : { x: ringPos.x, y: ringPos.y };
    const kx = lerp(from.x, to.x, e), ky = lerp(from.y, to.y, e);
    const height = reduced ? 0 : Math.sin(hopF * Math.PI);
    const atRing = shown > 0.985;

    // camera follows the kitten
    const tx = hz ? kx - w * 0.42 : kx - w * 0.5;
    const ty = hz ? 0 : ky - h * 0.5;
    cam.x += (tx - cam.x) * Math.min(1, dt * 12);
    cam.y += (ty - cam.y) * Math.min(1, dt * 12);
    surface.position.set(-cam.x, -cam.y);
    worldUnder.position.set(-cam.x, -cam.y);
    worldUnder2.position.set(-cam.x, -cam.y);
    floor.tilePosition.set(-cam.x * 0.85, -cam.y * 0.85); // the floor is deeper, it moves a little slower
    caustic.u.uTime = t;
    caustic.u.uOffset = new Float32Array([cam.x * 0.85, cam.y * 0.85]);
    refract.update(dt, t);

    // stones bob gently, each with its rings
    ringG.clear();
    for (const st of stones) {
      const bob = Math.sin(t * 0.9 + st.seed) * (reduced ? 0.5 : 2);
      st.s.position.set(st.x, st.y + bob * 0.3);
      st.sh.position.set(st.x + stoneSize * 0.1, st.y + stoneSize * 0.13);
      for (let k = 0; k < 2; k++) {
        const ph = (t * 0.25 + st.seed + k / 2) % 1;
        const rr = st.r * (1.05 + ph * 0.4);
        ringG.ellipse(st.x, st.y, rr, rr * 0.95).stroke({ width: 1.6, color: 0xfffaf0, alpha: (1 - ph) * 0.22 });
      }
    }
    const rb = Math.sin(t * 1.2) * 0.02;
    ring.position.set(ringPos.x, ringPos.y);
    ring.rotation = rb;
    ringShadow.position.set(ringPos.x + stoneSize * 0.14, ringPos.y + stoneSize * 0.18);
    for (let k = 0; k < 2; k++) {
      const ph = (t * 0.3 + k / 2) % 1;
      const rr = stoneSize * 0.62 * (1.02 + ph * 0.4);
      ringG.circle(ringPos.x, ringPos.y, rr).stroke({ width: 1.6, color: 0xfffaf0, alpha: (1 - ph) * 0.22 });
    }
    // tap ripples
    for (let k = fx.length - 1; k >= 0; k--) {
      const r = fx[k];
      r.t += dt;
      if (r.t > 2.2) { fx.splice(k, 1); continue; }
      for (let j = 0; j < 3; j++) {
        const rad = 30 + r.t * 95 - j * 16;
        if (rad > 2) ringG.circle(r.x, r.y, rad).stroke({ width: 2, color: 0xfffaf0, alpha: (1 - r.t / 2.2) * 0.5 * (1 - j * 0.25) });
      }
    }

    // the kitten: hops, then at the very end jumps into the ring and floats
    if (atRing && !landed) {
      landed = true;
      fx.push({ x: ringPos.x, y: ringPos.y, t: 0, s: 1 });
      refract.addRipple(ringPos.x - cam.x, ringPos.y - cam.y, 7);
      sound.plop(1);
      back.classList.add('show');
    } else if (!atRing && landed && shown < 0.95) {
      landed = false;
      back.classList.remove('show');
    }
    ring.alpha += ((landed ? 0 : 1) - ring.alpha) * Math.min(1, dt * 8);
    onRing.alpha += ((landed ? 1 : 0) - onRing.alpha) * Math.min(1, dt * 8);
    onRing.position.set(ringPos.x, ringPos.y + Math.sin(t * 1.3) * 2);
    onRing.rotation = rb;
    const dir = Math.atan2(to.y - from.y, to.x - from.x);
    kitten.alpha = 1 - onRing.alpha;
    kitShadow.alpha = 0.25 * kitten.alpha;
    kitten.position.set(kx, ky - height * stoneSize * 0.18);
    const base = stoneSize * 0.72 / kitten.texture.height;
    kitten.scale.set(base * (1 + height * 0.22));
    kitten.rotation = dir + Math.PI / 2;
    kitShadow.rotation = kitten.rotation;
    kitShadow.scale.set(base * (1 - height * 0.1));
    kitShadow.position.set(kx + stoneSize * (0.06 + height * 0.22), ky + stoneSize * (0.08 + height * 0.28));

    // the stone she just landed on gets a little splash
    const nearest = hopF > 0.95 ? i + 1 : i;
    if (nearest !== lastStone && nearest < N && lastStone !== -1) {
      const st = stones[nearest];
      fx.push({ x: st.x, y: st.y, t: 0, s: 0.6 });
      if (!reduced) refract.addRipple(st.x - cam.x, st.y - cam.y, 3);
    }
    lastStone = nearest;
    hint.style.opacity = shown > 0.04 ? '0' : '1';

    // fish swim around wherever the camera is
    school.update(dt, t, { x: cam.x - stoneSize, y: cam.y - stoneSize * 0.6, w: w + stoneSize * 2, h: h + stoneSize * 1.2 }, { reduced, night: 0 });

    // cards float next to their stones
    cards.forEach((c, k) => {
      const st = stones[k];
      const sx = st.x - cam.x, sy = st.y - cam.y;
      const cw = c.offsetWidth, ch = c.offsetHeight;
      let x: number, y: number;
      if (hz) {
        x = sx - cw / 2;
        y = k % 2 ? sy + stoneSize * 0.62 : sy - stoneSize * 0.62 - ch;
        y = clamp(y, 120, h - ch - 12);
      } else {
        const right = st.x < w * 0.5;
        x = right ? sx + stoneSize * 0.15 : sx - stoneSize * 0.15 - cw;
        x = clamp(x, 10, w - cw - 10);
        y = sy - ch - stoneSize * 0.55;
      }
      const float = Math.sin(t * 1.1 + k) * (reduced ? 0 : 4);
      c.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + float).toFixed(1)}px, 0) rotate(${((k % 2 ? 1 : -1) * 1.2).toFixed(1)}deg)`;
      c.classList.toggle('active', k === Math.min(nearest, N - 1) && !landed);
    });
  });

  addEventListener('resize', () => requestAnimationFrame(layout));
  document.addEventListener('visibilitychange', () => (document.hidden ? app.ticker.stop() : app.ticker.start()));
  mountSoundToggle();
  hookLinks(document);
  requestAnimationFrame(() => requestAnimationFrame(() => dispatchEvent(new Event('pond:ready'))));
  if (import.meta.env.DEV || location.search.includes('debug')) (window as any).__path = {
    go: (p: number) => {
      progress = p;
      shown = p;
    },
    progress: () => progress,
  };
}

boot();
