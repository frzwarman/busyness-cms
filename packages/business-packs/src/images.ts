import type { ImageRef } from '@siteos/schemas';

/**
 * Sample pictures for new sites. Sources and licences: apps/renderer/public/demo/LICENSES.md.
 * Photographs and drawings are served by the renderer; `pantry` stays on Unsplash's own image host.
 */
const base = { decorative: false, focalX: 0.5, focalY: 0.5 };

const photo = (
  name: string,
  alt: string,
  height: number,
  more: Partial<ImageRef> = {},
): ImageRef => ({
  ...base,
  src: `/demo/photos/${name}-1280.webp`,
  alt,
  width: 1280,
  height,
  sources: [640, 1280].map((width) => ({ width, src: `/demo/photos/${name}-${width}.webp` })),
  ...more,
});

const drawing = (name: string, alt: string, height = 1200): ImageRef => ({
  ...base,
  src: `/demo/${name}.svg`,
  alt,
  width: 1600,
  height,
});

const unsplash = (id: string, alt: string, more: Partial<ImageRef> = {}): ImageRef => {
  const at = (w: number) =>
    `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&h=${w * 0.75}&q=70`;
  const sources = [640, 1280, 1920].map((width) => ({ width, src: at(width) }));
  return { ...base, src: at(1280), alt, width: 1280, height: 960, sources, ...more };
};

export const photos = {
  mountains: photo('hero-mountains', 'Sunrise behind a mountain ridge above a green valley', 853, {
    sources: [640, 1280, 1920].map((width) => ({
      width,
      src: `/demo/photos/hero-mountains-${width}.webp`,
    })),
  }),
  sunset: photo('sunset', 'The sun touching the sea in an orange sky', 916, { focalY: 0.8 }),
  forest: photo('forest', 'Looking up into a bamboo forest', 916),
  indonesia: photo('indonesia', 'A green cliff above a white beach and turquoise sea', 853),
  italy: photo('italy', 'Houses stacked up a hillside above the sea', 916),
  ocean: photo('ocean', 'Palm shadows on clear blue water', 916),
  gates: photo('gates', 'A path curving through orange gates', 916),
  tulips: photo('tulips', 'Bunches of tulips wrapped in brown paper', 854),
  painter: photo('painter', 'A painter at her easel, drawing a man in a hat', 854),
  traffic: photo('traffic', 'Traffic lights and headlights blurred at dusk', 851),
  nightRiver: photo('night-river', 'A lit bridge over a river at night', 854),
  tower: photo('tower', 'A round tower against the sun, in black and white', 1920, { focalY: 0.3 }),
  lake: photo('lake', 'A violet sunset mirrored in a still bay', 853),
};

export const drawings = {
  barberPole: drawing('barber-pole', 'Close-up of a turning barber pole'),
  barberTools: drawing('barber-tools', 'A comb, scissors and a razor on dark leather'),
  clock: drawing('clock', 'A wall clock at nine exactly'),
  barbell: drawing('barbell', 'A loaded barbell seen from the end'),
  blueprintFront: drawing('blueprint-front', 'Blueprint of a house front with measurements'),
  blueprintPlan: drawing('blueprint-plan', 'Blueprint of a floor plan with a kitchen'),
  schedule: drawing('schedule', 'A dispatcher board with the day’s jobs for five vans', 900),
  reminder: drawing('reminder', 'A phone with an appointment reminder and the answer'),
};

export const pantry = {
  grill: unsplash('1605908580297-f3e1c02e64ff', 'Chicken over charcoal, dark at the edges'),
  pan: unsplash('1694579740719-0e601c5d2437', 'Chicken in a dark sauce, straight from the pan'),
  shallots: unsplash('1639176267141-2ff48087e1be', 'Shallots, whole and in their skins'),
  noodles: unsplash('1612929633738-8fe44f7ec841', 'Fried noodles with chilli on a black plate'),
  chicken: unsplash('1689997065743-7585a0a9e2fa', 'Crisp chicken with sambal on a white plate'),
  soup: unsplash('1737588462384-7bdfb17ddcd2', 'A bowl of soto with rice on the side'),
  terrace: unsplash('1707280619402-7ec87ead9841', 'Breakfast on a ledge above the rice fields'),
  tea: unsplash('1766232574096-4c4380105cc7', 'Glass teapots in the sun'),
  americano: unsplash('1514432324607-a09d9b4aefdd', 'Black coffee in a white cup, from above'),
  icedCoffee: unsplash('1531835207745-506a1bc035d8', 'Iced coffee in a glass on a dark table'),
  latte: unsplash('1582785513054-8d1bf9d69c1a', 'A matcha latte with a leaf poured on top'),
  portafilters: unsplash('1511920170033-f8396924c348', 'Beans, ground coffee and a finished latte'),
  coldBrew: unsplash('1630248904474-a7927610a5db', 'A paper cup and its long shadow'),
};
