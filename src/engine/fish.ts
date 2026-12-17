import { BlurFilter, Container, MeshRope, Point, Texture } from 'pixi.js';
import { lerpColor } from './water';

export type Species = 'koi' | 'gold' | 'betta';

export type FishLayers = {
  deep: Container;
  mid: Container;
  shallow: Container;
  shadowFloor: Container; // shadows of deep/mid fish, on the pond floor
  shadowText: Container; // shadows of shallow fish, falling onto the title
  glow: Container; // night glow
};

export type Bounds = { x: number; y: number; w: number; h: number };

const DEEP_TINT = 0x7d9db6;
const N = 14;

// depth z: 0 = on the floor, 1 = just under the surface
export const Z = { deep: 0.14, mid: 0.5, shallow: 0.88 };

function layerOf(z: number) {
  return z < 0.32 ? 'deep' : z < 0.72 ? 'mid' : 'shallow';
}

export class Fish {
  rope: MeshRope;
  shadow: MeshRope;
  glow: MeshRope;
  pts: Point[] = [];
  x: number;
  y: number;
  heading: number;
  speed: number;
  baseSpeed: number;
  phase = Math.random() * 10;
  z: number;
  targetZ: number;
  canChangeDepth: boolean;
  length: number; // on-screen length at the surface (px)
  texLen: number;
  species: Species;
  layer = '';
  private seed = Math.random() * 1000;
  private turnVel = 0;
  private fleeT = 0;
  private fleeHeading = 0;
  private nextDepthChange = 8 + Math.random() * 14;
  private flare = 0;
  private nextFlare = 4 + Math.random() * 8;
  hover = 0; // goldfish hover pause
  small = false; // small koi may rise to the shallow layer, big ones stay deep or mid
  slow = 0; // 0..1, a link fish slows down while you hover it
  bounds?: Bounds; // own swimming area (link fish stay away from the edges)

  constructor(
    tex: Texture,
    species: Species,
    length: number,
    z: number,
    x: number,
    y: number,
    canChangeDepth = false,
  ) {
    this.species = species;
    this.length = length;
    this.texLen = tex.width;
    this.z = this.targetZ = z;
    this.canChangeDepth = canChangeDepth;
    this.x = x;
    this.y = y;
    this.heading = Math.random() * Math.PI * 2;
    this.baseSpeed = species === 'koi' ? 0.5 : species === 'gold' ? 0.32 : 0.2; // in body lengths per second
    this.speed = this.baseSpeed;
    const L = tex.width;
    for (let i = 0; i < N; i++) this.pts.push(new Point(L / 2 - (i / (N - 1)) * L, 0));
    this.rope = new MeshRope({ texture: tex, points: this.pts, textureScale: 0 });
    this.shadow = new MeshRope({ texture: tex, points: this.pts, textureScale: 0 });
    this.shadow.tint = 0x1d3a3c;
    this.shadow.alpha = 0.2;
    this.glow = new MeshRope({ texture: tex, points: this.pts, textureScale: 0 });
    this.glow.tint = 0xc8f1ff;
    this.glow.blendMode = 'add';
    this.glow.alpha = 0;
  }

  attach(layers: FishLayers) {
    const l = layerOf(this.z);
    if (l === this.layer) return;
    this.layer = l;
    (layers as any)[l].addChild(this.rope);
    (l === 'shallow' ? layers.shadowText : layers.shadowFloor).addChild(this.shadow);
    if (!this.glow.parent) layers.glow.addChild(this.glow);
  }

  scare(px: number, py: number, radius: number, reducedMotion: boolean) {
    const dx = this.x - px, dy = this.y - py;
    const d = Math.hypot(dx, dy);
    const react = this.layer === 'shallow' ? 1 : this.layer === 'mid' ? 0.6 : 0.15;
    if (d > radius * (0.5 + react)) return;
    const k = react * (1 - d / (radius * (0.5 + react)));
    if (reducedMotion) {
      this.fleeT = Math.max(this.fleeT, 0.6 * k);
    } else {
      this.fleeT = Math.max(this.fleeT, 0.4 + 1.2 * k);
    }
    this.fleeHeading = Math.atan2(dy, dx);
    this.hover = 0;
  }

  update(dt: number, t: number, b: Bounds, shallowCount: () => number, opts: { reduced: boolean; night: number }) {
    const s = this.seed;
    const reduced = opts.reduced;
    // --- depth wandering (koi only)
    if (this.canChangeDepth) {
      this.nextDepthChange -= dt;
      if (this.nextDepthChange <= 0) {
        this.nextDepthChange = 14 + Math.random() * 18;
        const r = Math.random();
        let tz: number;
        if (this.small) tz = r < 0.45 ? Z.mid : Z.shallow;
        else tz = r < 0.5 ? Z.deep : Z.mid;
        if (tz === Z.shallow && this.targetZ !== Z.shallow && shallowCount() >= 3) tz = Z.mid;
        this.targetZ = tz;
      }
      const dz = this.targetZ - this.z;
      this.z += Math.sign(dz) * Math.min(Math.abs(dz), dt * 0.05);
    }

    // --- steering
    const wander =
      Math.sin(t * 0.21 + s) * 0.6 + Math.sin(t * 0.53 + s * 1.7) * 0.3 + Math.sin(t * 1.1 + s * 3.1) * 0.15;
    let desiredTurn = wander * 0.55;
    // stay inside bounds with a soft margin
    const m = this.length * 0.8;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    if (this.x < b.x + m || this.x > b.x + b.w - m || this.y < b.y + m || this.y > b.y + b.h - m) {
      const toC = Math.atan2(cy - this.y, cx - this.x);
      let da = toC - this.heading;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      desiredTurn = da * 1.6;
    }
    let speedMul = 1;
    if (this.fleeT > 0) {
      this.fleeT -= dt;
      let da = this.fleeHeading - this.heading;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      desiredTurn = da * 4;
      speedMul = reduced ? 1.3 : 1 + Math.min(this.fleeT, 1.2) * 3.2;
    }
    // goldfish: wobble and hover in place now and then
    if (this.species === 'gold') {
      if (this.hover > 0) {
        this.hover -= dt;
        speedMul *= 0.12;
      } else if (Math.random() < dt * 0.08) this.hover = 1.5 + Math.random() * 2.5;
    }
    // betta: slow drift, fins flare now and then
    if (this.species === 'betta') {
      this.nextFlare -= dt;
      if (this.nextFlare <= 0) {
        this.flare = 1;
        this.nextFlare = 6 + Math.random() * 9;
      }
      this.flare = Math.max(0, this.flare - dt * 0.6);
    }
    if (reduced) speedMul *= 0.35;
    speedMul *= 1 - 0.85 * this.slow;

    this.turnVel += (desiredTurn - this.turnVel) * Math.min(1, dt * 2.2);
    this.heading += this.turnVel * dt;
    const depthScale = 0.8 + 0.2 * this.z;
    const len = this.length * depthScale;
    const target = this.baseSpeed * speedMul * len;
    this.speed += (target - this.speed) * Math.min(1, dt * 1.6);
    this.x += Math.cos(this.heading) * this.speed * dt;
    this.y += Math.sin(this.heading) * this.speed * dt;

    // --- body: travelling wave, bend into turns
    const L = this.texLen;
    const swim = this.speed / Math.max(len, 1);
    const freq = this.species === 'koi' ? 2.4 : this.species === 'gold' ? 5.5 : 1.6;
    this.phase += dt * (freq + swim * 9);
    const amp = (this.species === 'koi' ? 0.045 : this.species === 'gold' ? 0.03 : 0.035) * L * (reduced ? 0.6 : 1);
    const bend = -this.turnVel * 0.35;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1);
      const p = this.pts[i];
      p.x = L / 2 - u * L;
      let y = amp * Math.pow(u, 1.5) * Math.sin(this.phase - u * 5.2);
      if (this.species === 'gold') y += amp * 0.6 * Math.pow(u, 3) * Math.sin(this.phase * 1.9 - u * 9); // fluttering tail
      y += bend * u * u * L * 0.5;
      p.y = y;
    }

    // --- placement and depth look
    const sc = len / L;
    const flare = this.species === 'betta' ? 1 + this.flare * 0.18 * Math.sin(Math.min(1, this.flare) * Math.PI) : 1;
    for (const r of [this.rope, this.shadow, this.glow]) {
      r.rotation = this.heading;
      r.scale.set(sc, sc * flare);
    }
    this.rope.position.set(this.x, this.y);
    const depthT = Math.min(1, Math.max(0, (this.z - 0.1) / 0.8));
    this.rope.tint = lerpColor(DEEP_TINT, 0xffffff, Math.pow(depthT, 0.8));
    this.rope.alpha = 0.82 + 0.18 * depthT;
    // shadow offset grows with distance from the floor (light from the top-left)
    const h = 0.12 + this.z * 0.9;
    const off = h * len * 0.22;
    this.shadow.position.set(this.x + off, this.y + off * 1.25);
    this.shadow.alpha = this.layer === 'shallow' ? 0.32 : 0.22 - 0.06 * this.z;
    this.glow.position.set(this.x, this.y);
    this.glow.scale.set(sc * 1.05, sc * 1.1 * flare);
    this.glow.alpha = opts.night * (0.25 + 0.2 * depthT);
  }
}

export function makeFishLayers(reduced = false) {
  const layers: FishLayers = {
    deep: new Container(),
    mid: new Container(),
    shallow: new Container(),
    shadowFloor: new Container(),
    shadowText: new Container(),
    glow: new Container(),
  };
  layers.deep.filters = [new BlurFilter({ strength: 2.4, quality: 2 })];
  const sf = new BlurFilter({ strength: 5, quality: 2 });
  layers.shadowFloor.filters = [sf];
  layers.shadowText.filters = [new BlurFilter({ strength: 3, quality: 2 })];
  layers.glow.filters = [new BlurFilter({ strength: 7, quality: 2 })];
  void reduced;
  return layers;
}

export class School {
  fish: Fish[] = [];
  constructor(public layers: FishLayers) {}
  add(f: Fish) {
    this.fish.push(f);
    f.attach(this.layers);
    return f;
  }
  shallowCount = () => this.fish.filter((f) => f.species === 'koi' && f.targetZ > 0.72).length;
  scare(x: number, y: number, radius: number, reduced: boolean) {
    for (const f of this.fish) f.scare(x, y, radius, reduced);
  }
  // shallowBounds: where the surface swimmers like to be (over the title on the pond)
  update(dt: number, t: number, bounds: Bounds, opts: { reduced: boolean; night: number }, shallowBounds?: Bounds) {
    for (const f of this.fish) {
      f.update(dt, t, f.bounds ?? (shallowBounds && f.z > 0.72 ? shallowBounds : bounds), this.shallowCount, opts);
      f.attach(this.layers);
    }
  }
}
