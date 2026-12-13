# the pond

Giovanna's homepage: a painted pond where cats take turns floating by, the links float on the water as soap bubbles, plus a "walk my path" page with stepping stones.

## run it

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in dist/, ready for Vercel, Netlify or Cloudflare Pages
npm run preview  # serve the built site
```

## where to edit things

| what | file |
| --- | --- |
| every link, the email, the title and the welcome line | `src/config.ts` |
| milestones on the path (year, title, line, icon) | `src/data/path.json` |
| the cats, their poses, eyes and tails, and which links ride with a cat (`CARRIED`) | `src/pond/catdata.ts` |
| placeholder pages | `resume/`, `socials/`, `projects/` |
| painted art (compressed .webp) | `public/pond/` |

Icons available for milestones: `cap`, `robot`, `bolt`, `board`, `chip`, `sprout`.

## how it's built

Vite + TypeScript + PixiJS (WebGL). The pond is drawn in depth layers, back to front:

1. floor (sand, pebbles, plants) with moving caustics
2. deep koi: darker, bluer, blurred, slower
3. mid koi and goldfish, under the title
4. the title, just under the surface
5. shallow betta and small koi, over the letters, with caustic light and shadows on the text
6. surface: cats, link bubbles, pads, lotus, petals, ducks, boat, bottle, each with ripple rings and a floor shadow
7. foliage frame, slightly out of focus

Everything below the surface goes through one refraction filter, so floating things never distort.

## the cats take turns

At most 3 cats are on the pond at once (2 on phones). The three most important links (walk my path, projects, resume) always travel with a cat; the others float on their own as bubbles.

- ring cats (black, white, orange, calico, gray, siamese) drift in from the nearest edge on their pool floats, stay a while, then drift away
- water cats (paddling, diving, floating on its back, lily pad hat, peeking) rise up from under the water, hang around, then sink back
- when a cat leaves, its bubble floats free until the next cat comes to pick it up
- at night only the ring cats come out (the swimmers are asleep)

## secrets

- tap the moon's reflection (top right) for night, tap it again for day
- tap a lotus 5 times for the rose quartz pond
- tap 6 different cats in one visit and all the ring cats gather in a circle
- type `meow`
- the message in a bottle has a "say hi" card

Clicking a cat makes it react and opens its bubble; tapping the bubble (or the same cat again) follows the link. Cats can be dragged around, and their bubble comes along.

## accessibility and speed

- the bubbles are real links, always on screen and reachable with Tab; a hidden nav lists every link for screen readers
- `prefers-reduced-motion` gives very slow drift, no darting fish and no falling petals
- pixel ratio is capped (1.5 desktop, 1.25 phones), fewer fish on small screens, rendering pauses when the tab is hidden
- art loads in two waves: floor and cats first, everything else after
- fonts are self-hosted (Instrument Serif, Caveat via Fontsource)
