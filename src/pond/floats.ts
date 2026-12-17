import { BlurFilter, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { CatLink } from '../config';
import { clamp, easeOut, rand } from '../engine/util';

export type Rect = { x: number; y: number; w: number; h: number };

// Anything that floats on the surface: pads, lotus, petals, ducks, boat, bottle, lanterns, cats.
export class Float {
  root = new Container();
  sprite: Sprite;
  shadow: Sprite;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  rot: number;
  rotV = 0;
  r: number; // collision radius
  size: number; // display diameter (longest side)
  seed = Math.random() * 1000;
  bobAmp = 0.012;
  bobFreq = 1.2;
  rockAmp = 0.03;
  drift = 4; // px/s of random wander
  rotDrift = 0.25; // how much it turns on its own
  collide = true;
  rings = 1; // ripple rings drawn around it
  heightAboveFloor = 1.25;
  alphaMul = 1;
  kind: string;
  extraScale = 1; // reactions
  dead = false;
  ignore: Float | null = null; // never collide with this one (a bubble and the cat holding it)

  constructor(tex: Texture, size: number, x: number, y: number, kind: string) {
    this.kind = kind;
    this.sprite = new Sprite(tex);
    this.sprite.anchor.set(0.5);
    this.shadow = new Sprite(tex);
    this.shadow.anchor.set(0.5);
    this.shadow.tint = 0x173734;
    this.shadow.alpha = 0.22;
    this.root.addChild(this.sprite);
    this.x = x;
    this.y = y;
    this.rot = rand(-0.4, 0.4);
    this.size = size;
    this.r = size * 0.42;
    this.setSize(size);
  }

  setSize(size: number) {
    this.size = size;
    const tex = this.sprite.texture;
    const s = size / Math.max(tex.width, tex.height);
    this.sprite.scale.set(s);
    this.shadow.scale.set(s);
    this.r = size * (this.kind === 'cat' ? 0.5 : 0.4);
  }

  push(ix: number, iy: number) {
    this.vx += ix;
    this.vy += iy;
    this.rotV += (Math.random() - 0.5) * Math.hypot(ix, iy) * 0.006;
  }

  update(dt: number, t: number, b: Rect, reduced: boolean) {
    const k = reduced ? 0.25 : 1;
    // gentle current
    const wx = Math.sin(t * 0.13 + this.seed) * this.drift + Math.sin(t * 0.31 + this.seed * 2) * this.drift * 0.5;
    const wy = Math.cos(t * 0.11 + this.seed * 1.3) * this.drift + Math.cos(t * 0.27 + this.seed) * this.drift * 0.5;
    this.vx += (wx * k - this.vx) * dt * 0.25;
    this.vy += (wy * k - this.vy) * dt * 0.25;
    this.vx *= 1 - dt * 0.35;
    this.vy *= 1 - dt * 0.35;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotV += Math.sin(t * 0.2 + this.seed) * 0.002 * k * this.rotDrift;
    this.rotV *= 1 - dt * 0.8;
    this.rot += this.rotV * dt * 10;
    // soft edges: bounce back in
    const m = this.kind === 'cat' ? this.r * 1.02 : this.kind === 'bubble' ? this.size * 0.56 : this.r * 0.75;
    if (this.x < b.x + m) { this.x = b.x + m; this.vx = Math.abs(this.vx) * 0.6 + 2; }
    if (this.x > b.x + b.w - m) { this.x = b.x + b.w - m; this.vx = -Math.abs(this.vx) * 0.6 - 2; }
    if (this.y < b.y + m) { this.y = b.y + m; this.vy = Math.abs(this.vy) * 0.6 + 2; }
    if (this.y > b.y + b.h - m) { this.y = b.y + b.h - m; this.vy = -Math.abs(this.vy) * 0.6 - 2; }
    this.render(t, reduced);
  }

  render(t: number, reduced: boolean) {
    const bob = 1 + Math.sin(t * this.bobFreq + this.seed) * this.bobAmp * (reduced ? 0.4 : 1);
    this.root.position.set(this.x, this.y);
    this.root.rotation = this.rot + Math.sin(t * 0.7 + this.seed) * this.rockAmp * (reduced ? 0.3 : 1);
    this.root.scale.set(bob * this.extraScale);
    this.root.alpha = this.alphaMul;
    const off = this.size * 0.11 * this.heightAboveFloor;
    this.shadow.position.set(this.x + off, this.y + off * 1.25);
    this.shadow.rotation = this.root.rotation;
    this.shadow.alpha = 0.2 * this.alphaMul;
  }
}

export function collideFloats(fs: Float[]) {
  for (let i = 0; i < fs.length; i++) {
    const a = fs[i];
    if (!a.collide) continue;
    for (let j = i + 1; j < fs.length; j++) {
      const b = fs[j];
      if (!b.collide || a.ignore === b || b.ignore === a) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.01;
      const min = a.r + b.r;
      if (d < min) {
        const nx = dx / d, ny = dy / d;
        const mass = (f: Float) => (f.kind === 'pad' ? 60 : f.kind === 'cat' ? 3 : 1); // lily pads hardly budge
        const ma = mass(a), mb = mass(b);
        const push = (min - d) / (ma + mb);
        a.x -= nx * push * mb;
        a.y -= ny * push * mb;
        b.x += nx * push * ma;
        b.y += ny * push * ma;
        // soft bounce
        const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv < 0) {
          const imp = (-1.5 * rv) / (1 / ma + 1 / mb);
          a.vx -= (imp / ma) * nx;
          a.vy -= (imp / ma) * ny;
          b.vx += (imp / mb) * nx;
          b.vy += (imp / mb) * ny;
          a.rotV -= 0.01;
          b.rotV += 0.01;
        }
      }
    }
  }
}

export type CatData = {
  id: string;
  tex: string;
  kind: 'ring' | 'water' | 'drift'; // ring cats float in, water cats pop up and sink, drift cats pass by from the side
  scale?: number; // display size, fraction of the ring size
  tail?: string;
  tailAt?: [number, number]; // tail base, fraction of sprite (0..1)
  tailAngle?: number; // degrees, 0 = pointing right
  tailLen?: number; // fraction of ring diameter
  eyes?: [number, number][]; // eye centres, fraction of sprite
  eyeR?: number; // fraction of sprite width
  fur?: number;
  asleep?: boolean; // eyes always closed
  shades?: boolean; // sunglasses, no eyelids needed
};

type React = 'spin' | 'splash' | 'flick';

export type CatState = 'entering' | 'rising' | 'present' | 'leaving' | 'sinking' | 'gone';

export class Cat extends Float {
  data: CatData;
  tail?: Sprite;
  lids = new Graphics();
  bubble: Bubble | null = null; // the link this cat is holding
  state: CatState = 'gone';
  appear = 1; // 0 = under water, 1 = at the surface
  life = 30;
  extra = false; // joined only for the gathering
  blur = new BlurFilter({ strength: 0, quality: 2 });
  hover = 0;
  hoverTarget = 0;
  lookAngle = 0;
  wobble = 0;
  dragging = false;
  blinkT = rand(2, 6);
  blinking = 0;
  stretchT = rand(10, 25);
  stretching = 0;
  react: { kind: React; t: number } | null = null;
  target: { x: number; y: number } | null = null; // gather / drag
  sleepy = 0;
  tailSpeed = rand(1.6, 2.6);
  maxSpeed = 0; // when > 0, a lazy paddle toward the target instead of a dash

  constructor(tex: Texture, tailTex: Texture | undefined, size: number, x: number, y: number, data: CatData) {
    super(tex, size, x, y, 'cat');
    this.data = data;
    this.bobAmp = 0.012;
    this.rockAmp = 0.012;
    this.drift = 2.5;
    this.rotDrift = 0.08;
    this.rings = 2;
    this.heightAboveFloor = 1.35;
    this.rot = rand(-0.3, 0.3);
    if (tailTex) {
      this.tail = new Sprite(tailTex);
      this.tail.anchor.set(0.03, 0.5);
      this.tail.eventMode = 'none';
      this.root.addChildAt(this.tail, 1);
    }
    this.root.addChild(this.lids);
    this.lids.eventMode = 'none';
    this.sprite.eventMode = 'static';
    this.sprite.cursor = 'pointer';
    this.setSize(size);
  }

  setSize(size: number) {
    super.setSize(size);
    if (this.tail && this.data && this.data.tailAt) {
      const tw = this.tail.texture.width;
      this.tail.scale.set((size * (this.data.tailLen ?? 0.38)) / tw);
      const sw = this.sprite.texture.width * this.sprite.scale.x;
      const sh = this.sprite.texture.height * this.sprite.scale.y;
      this.tail.position.set((this.data.tailAt[0] - 0.5) * sw, (this.data.tailAt[1] - 0.5) * sh);
    }
  }

  startReact() {
    const kinds: React[] = ['splash', 'flick'];
    this.react = { kind: kinds[Math.floor(Math.random() * kinds.length)], t: 0 };
    return this.react.kind;
  }

  drawLids(closed: number) {
    const g = this.lids;
    g.clear();
    const d = this.data;
    if (!d.eyes || d.shades || d.asleep || closed <= 0.02) return;
    const tw = this.sprite.texture.width, th = this.sprite.texture.height;
    const r = (d.eyeR ?? 0.012) * tw;
    for (const [ex, ey] of d.eyes) {
      const x = (ex - 0.5) * tw, y = (ey - 0.5) * th;
      // fur-coloured lid painted over the eye, then a little closed-eye curve
      g.ellipse(x, y - r * 0.2 * (1 - closed), r * 1.9, r * (1.15 + 0.6 * closed)).fill({ color: d.fur ?? 0x777777, alpha: Math.min(1, closed * 1.4) });
      if (closed > 0.45) {
        g.moveTo(x - r * 1.35, y - r * 0.1)
          .quadraticCurveTo(x, y + r * 1.0, x + r * 1.35, y - r * 0.1)
          .stroke({ width: Math.max(2, r * 0.38), color: 0x3b2a22, alpha: (closed - 0.45) * 1.8, cap: 'round' });
      }
    }
  }

  updateCat(dt: number, t: number, b: Rect, avoid: Rect | null, pointer: { x: number; y: number } | null, reduced: boolean, night: number) {
    // keep the title readable: cats drift away from it
    if (avoid && !this.target) {
      const cx = clamp(this.x, avoid.x, avoid.x + avoid.w);
      const cy = clamp(this.y, avoid.y, avoid.y + avoid.h);
      const dx = this.x - cx, dy = this.y - cy;
      const d = Math.hypot(dx, dy);
      const reach = this.r * 1.1;
      if (d < reach) {
        const f = (1 - d / reach) * 60;
        if (d < 0.5) this.vy += (this.y < avoid.y + avoid.h / 2 ? -f : f) * dt;
        else {
          this.vx += (dx / d) * f * dt;
          this.vy += (dy / d) * f * dt;
        }
      }
    }
    if (this.target) {
      const k = this.dragging ? 14 : 2.2;
      this.vx += ((this.target.x - this.x) * k - this.vx) * Math.min(1, dt * (this.dragging ? 10 : 2.5));
      this.vy += ((this.target.y - this.y) * k - this.vy) * Math.min(1, dt * (this.dragging ? 10 : 2.5));
      const sp = Math.hypot(this.vx, this.vy);
      if (!this.dragging && this.maxSpeed > 0 && sp > this.maxSpeed) {
        this.vx *= this.maxSpeed / sp;
        this.vy *= this.maxSpeed / sp;
      }
    }
    super.update(dt, t, b, reduced);

    // look toward the cursor when hovered (the face points down the sprite's +y)
    this.hover += (this.hoverTarget - this.hover) * Math.min(1, dt * 6);
    let look = 0;
    if (pointer && this.hover > 0.01) {
      const a = Math.atan2(pointer.y - this.y, pointer.x - this.x) - Math.PI / 2 - this.rot;
      look = clamp(Math.atan2(Math.sin(a), Math.cos(a)), -0.55, 0.55) * this.hover;
    }
    this.lookAngle += (look - this.lookAngle) * Math.min(1, dt * 5);
    this.wobble = Math.max(0, this.wobble - dt * 1.4);

    let spin = 0, sx = 1, sy = 1;
    if (this.react) {
      this.react.t += dt;
      const rt = this.react.t;
      if (this.react.kind === 'spin') {
        spin = reduced ? Math.sin(rt * 12) * 0.08 * (1 - rt) : easeOut(Math.min(1, rt / 0.9)) * Math.PI * 2;
        if (rt > 0.9) this.react = null;
      } else if (this.react.kind === 'splash') {
        const q = Math.sin(Math.min(1, rt / 0.5) * Math.PI);
        sx = 1 + q * 0.08;
        sy = 1 - q * 0.08;
        if (rt > 0.5) this.react = null;
      } else {
        spin = Math.sin(rt * 40) * 0.06 * Math.max(0, 1 - rt / 0.45);
        sy = 1 - Math.sin(Math.min(1, rt / 0.2) * Math.PI) * 0.05;
        if (rt > 0.45) this.react = null;
      }
    }
    // occasional stretch (or a big yawn of a stretch)
    if (!reduced) {
      this.stretchT -= dt;
      if (this.stretchT < 0) {
        this.stretching = 1.6;
        this.stretchT = rand(14, 30);
      }
    }
    if (this.stretching > 0) {
      this.stretching -= dt;
      const q = Math.sin((1 - this.stretching / 1.6) * Math.PI);
      sx *= 1 - q * 0.035;
      sy *= 1 + q * 0.06;
    }
    const wob = Math.sin(t * 22) * this.wobble * 0.05;
    this.root.rotation += spin; // no turning toward the cursor
    this.sprite.scale.set(this.sprite.scale.y / sy * sx * (1 + wob), this.sprite.scale.y);
    this.sprite.scale.set((this.size / Math.max(this.sprite.texture.width, this.sprite.texture.height)) * sx * (1 + wob),
      (this.size / Math.max(this.sprite.texture.width, this.sprite.texture.height)) * sy * (1 - wob));

    this.lids.scale.copyFrom(this.sprite.scale);
    // tail wag
    if (this.tail) {
      const base = ((this.data.tailAngle ?? 0) * Math.PI) / 180;
      const amp = reduced ? 0.12 : 0.32 * (1 - this.sleepy * 0.7);
      const sp = this.tailSpeed * (1 + this.hover * 1.5) * (1 - this.sleepy * 0.6);
      this.tail.rotation = base + Math.sin(t * sp + this.seed) * amp + Math.sin(t * sp * 2.3) * amp * 0.25;
    }

    // blinking and night sleep
    this.sleepy += ((night > 0.5 ? 1 : 0) - this.sleepy) * Math.min(1, dt * 1.5);
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blinking = 0.16;
      this.blinkT = rand(2.5, 6.5);
    }
    let closed = this.sleepy;
    if (this.blinking > 0) {
      this.blinking -= dt;
      closed = Math.max(closed, Math.sin((1 - this.blinking / 0.16) * Math.PI));
    }
    if (this.hover > 0.5 && this.sleepy > 0.5) closed = Math.min(closed, 0.6); // half wakes up when you come close
    this.drawLids(closed);
  }
}


// A link floating on the water as a soap-film bubble. It drifts freely, or rides along with a cat.
export class Bubble extends Float {
  el: HTMLAnchorElement;
  link: CatLink;
  important: boolean;
  carrier: Cat | null = null;

  constructor(link: CatLink, d: number, x: number, y: number, important: boolean, el: HTMLAnchorElement) {
    super(Texture.EMPTY, d, x, y, 'bubble');
    this.link = link;
    this.important = important;
    this.el = el;
    this.sprite.visible = false;
    this.shadow.visible = false;
    this.drift = 1.2;
    this.rings = 1;
    this.bobAmp = 0;
    this.rockAmp = 0;
    this.rot = 0;
  }

  setSize(size: number) {
    this.size = size;
    this.r = size * 0.42;
  }

  render(t: number, reduced: boolean) {
    super.render(t, reduced);
    this.root.rotation = 0;
    const d = this.size;
    this.el.style.setProperty('--d', d.toFixed(0) + 'px');
    const tilt = Math.sin(this.seed) * 4 + Math.sin(t * 0.8 + this.seed) * (reduced ? 0 : 1.5);
    this.el.style.transform = `translate3d(${(this.x - d / 2).toFixed(1)}px, ${(this.y - 22).toFixed(1)}px, 0) rotate(${tilt.toFixed(2)}deg)`;
  }
}
