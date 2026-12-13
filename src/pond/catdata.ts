import type { CatData } from './floats';

// The cats take turns: at most 3 on the pond at once (2 on phones).
// Ring cats drift in on their pool floats and drift away again.
// Water cats rise up from under the water, hang around, then sink back down.
// Eye positions and tail anchors are fractions of the processed sprite. tailAngle: degrees, 0 = right.
export const CATS: CatData[] = [
  { id: 'black', tex: 'cat_black', kind: 'ring', tail: 'tail0', tailAt: [0.62, 0.6], tailAngle: 18, tailLen: 0.4, eyes: [[0.438, 0.454], [0.613, 0.421]], eyeR: 0.017, fur: 0x886c6a },
  { id: 'white', tex: 'cat_white', kind: 'ring', tail: 'tail1', tailAt: [0.7, 0.5], tailAngle: -12, tailLen: 0.4, eyes: [[0.436, 0.487], [0.596, 0.448]], eyeR: 0.017, fur: 0xf6e6d2 },
  { id: 'orange', tex: 'cat_orange', kind: 'ring', tail: 'tail2', tailAt: [0.68, 0.42], tailAngle: -22, tailLen: 0.38, asleep: true },
  { id: 'calico', tex: 'cat_calico', kind: 'ring', tail: 'tail3', tailAt: [0.63, 0.62], tailAngle: 22, tailLen: 0.38, shades: true },
  { id: 'gray', tex: 'cat_gray', kind: 'ring', tail: 'tail4', tailAt: [0.33, 0.66], tailAngle: 160, tailLen: 0.38, eyes: [[0.39, 0.385], [0.574, 0.343]], eyeR: 0.017, fur: 0xd9d2d4 },
  { id: 'siamese', tex: 'cat_siamese', kind: 'ring', tail: 'tail5', tailAt: [0.66, 0.62], tailAngle: 28, tailLen: 0.38, eyes: [[0.423, 0.433], [0.59, 0.433]], eyeR: 0.017, fur: 0x8f6a55 },
  { id: 'paddle', tex: 'cat_paddle', kind: 'water', scale: 0.5 },
  { id: 'diver', tex: 'cat_diver', kind: 'water', scale: 0.6 },
  { id: 'backfloat', tex: 'cat_backfloat', kind: 'water', scale: 0.82, asleep: true },
  { id: 'padhat', tex: 'cat_padhat', kind: 'water', scale: 0.56 },
  { id: 'peek', tex: 'cat_peek', kind: 'water', scale: 0.46 },
];

// links that always travel with a cat; the others float on their own
export const CARRIED = ['path', 'projects', 'resume'];
