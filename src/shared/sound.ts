// Tiny synthesized sounds. Off by default; the toggle remembers the choice.

let ctx: AudioContext | null = null;
let enabled = false;
try {
  enabled = localStorage.getItem('pond-sound') === 'on';
} catch {}

function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

export const sound = {
  get on() {
    return enabled;
  },
  toggle() {
    enabled = !enabled;
    try {
      localStorage.setItem('pond-sound', enabled ? 'on' : 'off');
    } catch {}
    if (enabled) this.plop(0.5);
    return enabled;
  },
  plop(vol = 1) {
    if (!enabled) return;
    const a = ac();
    const t = a.currentTime;
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(520 + Math.random() * 160, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + 0.3);
  },
  meow() {
    if (!enabled) return;
    const a = ac();
    const t = a.currentTime;
    const o = a.createOscillator();
    const o2 = a.createOscillator();
    const f = a.createBiquadFilter();
    const g = a.createGain();
    o.type = 'sawtooth';
    o2.type = 'triangle';
    const base = 620 + Math.random() * 120;
    for (const osc of [o, o2]) {
      osc.frequency.setValueAtTime(base * 0.8, t);
      osc.frequency.linearRampToValueAtTime(base * 1.35, t + 0.18);
      osc.frequency.linearRampToValueAtTime(base * 0.7, t + 0.55);
    }
    o2.detune.value = 7;
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(900, t);
    f.frequency.linearRampToValueAtTime(1700, t + 0.2);
    f.frequency.linearRampToValueAtTime(800, t + 0.55);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22, t + 0.06);
    g.gain.setValueAtTime(0.22, t + 0.35);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    o.connect(f);
    o2.connect(f);
    f.connect(g).connect(a.destination);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.65);
    o2.stop(t + 0.65);
  },
  chime() {
    if (!enabled) return;
    const a = ac();
    const t = a.currentTime;
    [880, 1320, 1760].forEach((fr, i) => {
      const o = a.createOscillator();
      const g = a.createGain();
      o.frequency.value = fr;
      g.gain.setValueAtTime(0.0001, t + i * 0.09);
      g.gain.exponentialRampToValueAtTime(0.08, t + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.9);
      o.connect(g).connect(a.destination);
      o.start(t + i * 0.09);
      o.stop(t + i * 0.09 + 1);
    });
  },
};

export function mountSoundToggle() {
  const b = document.createElement('button');
  b.className = 'sound-toggle';
  const render = () => {
    b.setAttribute('aria-pressed', String(sound.on));
    b.setAttribute('aria-label', sound.on ? 'sound on, tap to mute' : 'sound off, tap to turn on');
    b.innerHTML = sound.on
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4z"/><path d="M15.2 9.2c1.3 1.5 1.3 4.1 0 5.6M17.8 7c2.6 2.8 2.6 7.2 0 10" fill="none"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none"/></svg>';
  };
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.toggle();
    render();
  });
  render();
  document.body.appendChild(b);
  return b;
}
