// Every link and address on the site lives here. Swap the placeholders when the pages exist.

export const SITE = {
  name: 'Giovanna',
  hello: "hello, i'm",
  tagline:
    'computer engineering student building robots, embedded things and little corners of the internet',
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
  resume: { id: 'resume', label: 'resume', href: '/resume/' },
  socials: { id: 'socials', label: 'socials', href: '/socials/' },
  robotArm: {
    id: 'robotArm',
    label: 'robot arm',
    href: 'https://github.com/gihgveloso/vision_guided_robot_arm', // placeholder
    external: true,
  },
  morse: {
    id: 'morse',
    label: 'morse transceiver',
    href: 'https://github.com/gihgveloso/stm32-morse-transceiver', // placeholder
    external: true,
  },
  projects: { id: 'projects', label: 'projects', href: '/projects/' },
  path: { id: 'path', label: 'walk my path', href: '/path/' },
};

export const HOME_HREF = '/';
