// Every link and address on the site lives here. Swap the placeholders when the pages exist.

export const SITE = {
  name: 'Giovanna',
  hello: "hello, i'm",
  tagline: 'computer engineering student exploring where robots, data and software meet creativity',
  email: 'hello@example.com', // placeholder: your real email
};

export type CatLink = {
  id: string;
  label: string;
  href: string;
  external?: boolean;
};

// one link per cat, in the order the cats are created (see src/pond/cats.ts)
export const LINKS: Record<string, CatLink> = {
  resume: { id: 'resume', label: 'résumé', href: '/resume/' },
  socials: { id: 'socials', label: 'socials', href: '/socials/' },
  projects: { id: 'projects', label: 'projects', href: '/projects/' },
  path: { id: 'path', label: 'walk my path', href: '/path/' },
};

export const HOME_HREF = '/';
