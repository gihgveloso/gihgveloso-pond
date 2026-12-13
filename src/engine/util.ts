import { Texture } from 'pixi.js';

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isSmall = () => Math.min(innerWidth, innerHeight) < 560 || innerWidth < 700;

// soft radial dot, used for glows, fireflies, lantern halos and the vignette
export function radialTexture(size = 128, stops: [number, string][] = [[0, 'rgba(255,255,255,1)'], [1, 'rgba(255,255,255,0)']]) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return Texture.from(c);
}

export function vignetteTexture() {
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(w / 2, h / 2, w * 0.28, w / 2, h / 2, w * 0.72);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.65, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  return Texture.from(c);
}

// a mirrored 2x2 copy of an image, so it tiles without seams
export function mirroredTexture(src: Texture, crop = 0) {
  const img = src.source.resource as CanvasImageSource & { width: number; height: number };
  const cx = src.width * crop, cy = src.height * crop;
  const w = src.width - cx * 2, h = src.height - cy * 2;
  const c = document.createElement('canvas');
  c.width = w * 2;
  c.height = h * 2;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 2; i++)
    for (let j = 0; j < 2; j++) {
      g.save();
      g.translate(i ? w * 2 : 0, j ? h * 2 : 0);
      g.scale(i ? -1 : 1, j ? -1 : 1);
      g.drawImage(img, cx, cy, w, h, 0, 0, w, h);
      g.restore();
    }
  return Texture.from(c);
}
