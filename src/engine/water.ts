import { Filter, GlProgram } from 'pixi.js';

const vertex = `in vec2 aPosition;
out vec2 vTextureCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
vec4 filterVertexPosition(void){
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0*uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}
vec2 filterTextureCoord(void){ return aPosition * (uOutputFrame.zw * uInputSize.zw); }
void main(void){ gl_Position = filterVertexPosition(); vTextureCoord = filterTextureCoord(); }`;

export const MAX_RIPPLES = 16; // 0-7 taps, 8-15 the soft trail behind the cursor

// Refraction of everything under the surface: slow wobble plus tap ripples, plus soft sun glints.
const refractFrag = `precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform vec4 uInputClamp;
uniform float uTime;
uniform float uStrength;
uniform float uGlint;
uniform vec3 uGlintColor;
uniform vec2 uOffset;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform vec4 uPointer; // x, y, radius, strength
uniform vec2 uPointerDir; // direction the cursor is moving

vec2 wave(vec2 p, float t){
  float a = sin(p.x*0.011 + t*0.9) + sin(p.y*0.016 - t*0.7) + sin((p.x+p.y)*0.007 + t*0.45);
  float b = cos(p.y*0.012 + t*0.8) + cos(p.x*0.018 + t*0.55) + sin((p.x-p.y)*0.008 - t*0.38);
  return vec2(a, b) / 3.0;
}

float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}

void main(void){
  vec2 px = vTextureCoord * uInputSize.xy + uOffset;
  vec2 off = wave(px, uTime) * uStrength;
  for (int i = 0; i < ${MAX_RIPPLES}; i++){
    vec4 r = uRipples[i];
    if (r.w <= 0.0) continue;
    vec2 d = px - r.xy;
    float dist = length(d);
    float R = r.z * 150.0;
    float x = dist - R;
    float env = exp(-x*x / 1400.0);
    float fade = exp(-r.z * 1.15);
    off += (d / (dist + 1.0)) * sin(x * 0.085) * env * fade * r.w;
  }
  vec2 dp = px - uPointer.xy;
  float dd = length(dp);
  float fall = exp(-dd * dd / max(uPointer.z * uPointer.z, 1.0));
  // the water is pushed along with the cursor, with a soft bulge and a gentle ring around it
  off += (-uPointerDir * 1.6 + (dp / (dd + 1.0)) * sin(dd * 0.09 - uTime * 4.0) * 0.45) * fall * uPointer.w;
  vec2 uv = clamp(vTextureCoord + off * uInputSize.zw, uInputClamp.xy, uInputClamp.zw);
  vec4 c = texture(uTexture, uv);
  // painterly sun glints: soft blobs where two slow noise fields peak together
  float n1 = vnoise(px * 0.05 + vec2(uTime * 0.5, -uTime * 0.3));
  float n2 = vnoise(px * 0.083 - vec2(uTime * 0.35, uTime * 0.42));
  float n3 = vnoise(px * 0.006 + vec2(uTime * 0.05));
  float g = smoothstep(0.84, 0.98, n1 * n2 * 1.5) * smoothstep(0.45, 0.8, n3);
  c.rgb = mix(c.rgb, uGlintColor, g * uGlint * c.a);
  finalColor = c;
}`;

// Moving caustic light. Applied to the floor and, softer, to the shallow fish.
const causticFrag = `precision highp float;
in vec2 vTextureCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform float uTime;
uniform float uStrength;
uniform float uScale;
uniform vec3 uColor;
uniform vec2 uOffset;
#define TAU 6.28318530718
float caustic(vec2 uv, float time){
  vec2 p = mod(uv * TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = .005;
  for (int n = 0; n < 4; n++){
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 7.0);
}
void main(void){
  vec4 c = texture(uTexture, vTextureCoord);
  vec2 px = vTextureCoord * uInputSize.xy + uOffset;
  float k = caustic(px * uScale, uTime * 0.32);
  k = smoothstep(0.0, 0.75, k);
  c.rgb += uColor * k * uStrength * c.a;
  finalColor = c;
}`;

export class RefractionFilter extends Filter {
  ripples = new Float32Array(MAX_RIPPLES * 4);
  private next = 0;
  constructor() {
    super({
      glProgram: new GlProgram({ vertex, fragment: refractFrag, name: 'pond-refract' }),
      resources: {
        waterUniforms: {
          uTime: { value: 0, type: 'f32' },
          uStrength: { value: 2.2, type: 'f32' },
          uGlint: { value: 0.5, type: 'f32' },
          uGlintColor: { value: new Float32Array([1, 0.98, 0.9]), type: 'vec3<f32>' },
          uOffset: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
          uPointer: { value: new Float32Array([-999, -999, 1, 0]), type: 'vec4<f32>' },
          uPointerDir: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
          uRipples: { value: new Float32Array(MAX_RIPPLES * 4), type: 'vec4<f32>', size: MAX_RIPPLES },
        },
      },
      padding: 0,
    });
  }
  get u() {
    return this.resources.waterUniforms.uniforms;
  }
  private nextTrail = 8;
  addRipple(x: number, y: number, amp = 7, trail = false) {
    let i: number;
    if (trail) {
      i = this.nextTrail;
      this.nextTrail = 8 + ((this.nextTrail - 7) % 8);
    } else {
      i = this.next;
      this.next = (this.next + 1) % 8;
    }
    this.ripples[i * 4] = x;
    this.ripples[i * 4 + 1] = y;
    this.ripples[i * 4 + 2] = 0;
    this.ripples[i * 4 + 3] = amp;
  }
  update(dt: number, time: number) {
    for (let i = 0; i < MAX_RIPPLES; i++) {
      if (this.ripples[i * 4 + 3] > 0) {
        this.ripples[i * 4 + 2] += dt;
        if (this.ripples[i * 4 + 2] > 4.5) this.ripples[i * 4 + 3] = 0;
      }
    }
    const u = this.u;
    u.uTime = time;
    (u.uRipples as Float32Array).set(this.ripples);
  }
}

export class CausticFilter extends Filter {
  constructor(strength = 0.22, scale = 1 / 520) {
    super({
      glProgram: new GlProgram({ vertex, fragment: causticFrag, name: 'pond-caustic' }),
      resources: {
        causticUniforms: {
          uTime: { value: 0, type: 'f32' },
          uStrength: { value: strength, type: 'f32' },
          uScale: { value: scale, type: 'f32' },
          uColor: { value: new Float32Array([1, 0.97, 0.86]), type: 'vec3<f32>' },
          uOffset: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
        },
      },
      padding: 0,
    });
  }
  get u() {
    return this.resources.causticUniforms.uniforms;
  }
}

export function hexToRgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

export function lerpColor(a: number, b: number, t: number) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}
