import {
  type BusinessPack,
  buildGlobals,
  buildSitePage,
  packById,
  planSite,
} from '@siteos/business-packs';
import type { PreviewRenderPayload } from '@siteos/schemas';

/** "A website for {who}, {ending}" and the name on the sample site. Every business is made up. */
export const doorSites: Record<
  string,
  { label: string; who: string; ending: string; name: string; city: string }
> = {
  cafe: {
    label: 'Café',
    who: 'a café',
    ending: 'before the coffee is cold.',
    name: 'Kopi Sudut',
    city: 'Bogor',
  },
  barbershop: {
    label: 'Barbershop',
    who: 'a barbershop',
    ending: 'before the next customer sits down.',
    name: 'Blok M Barbers',
    city: 'Jakarta',
  },
  photographer: {
    label: 'Photographer',
    who: 'a photographer',
    ending: 'before the light goes.',
    name: 'Karin Wijaya',
    city: 'Bandung',
  },
  saas: {
    label: 'Software',
    who: 'a software product',
    ending: 'before the build is done.',
    name: 'Vanboard',
    city: 'Jakarta',
  },
  hotel: {
    label: 'Hotel',
    who: 'a hotel',
    ending: 'before check-out.',
    name: 'Puncak House',
    city: 'Puncak',
  },
  gym: {
    label: 'Gym',
    who: 'a gym',
    ending: 'before your second set.',
    name: 'Gudang Gym',
    city: 'Surabaya',
  },
  restaurant: {
    label: 'Restaurant',
    who: 'a restaurant',
    ending: 'before the rice is done.',
    name: 'Dapur Nona',
    city: 'Jakarta',
  },
  wedding: {
    label: 'Weddings',
    who: 'a wedding planner',
    ending: 'before an uncle finds the microphone.',
    name: 'Janji Events',
    city: 'Denpasar',
  },
  construction: {
    label: 'Builder',
    who: 'a builder',
    ending: 'before the concrete sets.',
    name: 'Batu Bata',
    city: 'Bogor',
  },
  agency: {
    label: 'Agency',
    who: 'an agency',
    ending: 'before the client changes their mind.',
    name: 'Studio Lintas',
    city: 'Bandung',
  },
  'law-firm': {
    label: 'Law firm',
    who: 'a law firm',
    ending: 'before the other side replies.',
    name: 'Hartono & Co',
    city: 'Jakarta',
  },
  clinic: {
    label: 'Clinic',
    who: 'a clinic',
    ending: 'before the waiting room fills up.',
    name: 'Klinik Teduh',
    city: 'Depok',
  },
  'real-estate': {
    label: 'Real estate',
    who: 'an estate agent',
    ending: 'before the paint is dry.',
    name: 'Rumah Selatan',
    city: 'Jakarta',
  },
  automotive: {
    label: 'Garage',
    who: 'a garage',
    ending: 'before the engine cools.',
    name: 'Bengkel Timur',
    city: 'Malang',
  },
  freelancer: {
    label: 'Freelancer',
    who: 'a freelancer',
    ending: 'before the last invoice is paid.',
    name: 'Dewi Pratama',
    city: 'Yogyakarta',
  },
  generic: {
    label: 'Something else',
    who: 'whatever you do',
    ending: 'before lunch.',
    name: 'Toko Baru',
    city: 'Semarang',
  },
};

/** The six the door shows by itself, once. */
export const round = ['cafe', 'barbershop', 'photographer', 'saas', 'gym', 'hotel'];

export function sampleDetails(packId: string) {
  const { name, city } = doorSites[packId] ?? (doorSites.generic as (typeof doorSites)[string]);
  return {
    name,
    city,
    tagline: '',
    phone: '+62 21 555 0100',
    email: 'hello@example.com',
    street: 'Jl. Melati No. 8',
  };
}

const built = new Map<string, Omit<PreviewRenderPayload, 'theme'>>();

/**
 * One page of a sample site, from the same pure functions the wizard uses. Nothing is stored. The page is built
 * once, so the same business and style is always the same payload and the preview can answer from its cache.
 */
export function samplePage(packId: string, presetId: string, slug = '/'): PreviewRenderPayload {
  const pack = packById(packId) as BusinessPack;
  const details = sampleDetails(packId);
  const plan = planSite(pack, details, { presetId });
  const home = plan.pages.find((p) => p.slug === slug) ?? plan.pages[0];
  if (!home) throw new Error(`${packId} has no pages`);
  const key = `${packId}${home.slug}`;
  let page = built.get(key);
  if (!page) {
    const pageIds = Object.fromEntries(plan.pages.map((p) => [p.key, `${packId}_${p.key}`]));
    const pages = plan.pages.map((p) => ({ ...p, id: pageIds[p.key] as string }));
    const g = buildGlobals(pack, details, pages);
    const previous = [...built.entries()].find(([k]) => k.startsWith(`${packId}/`))?.[1];
    const forms = plan.forms.map((f) => ({ ...f, id: crypto.randomUUID() }));
    const id = (at: 0 | -1) => previous?.page.sections.at(at)?.globalId ?? crypto.randomUUID();
    page = {
      page: buildSitePage(
        pack,
        details,
        { ...home, id: pageIds[home.key] as string },
        {
          pageIds,
          formIds: Object.fromEntries(forms.map((f) => [f.template, f.id])),
          globals: {
            navbar: { id: id(0), section: g.navbar.section },
            footer: { id: id(-1), section: g.footer.section },
          },
        },
      ),
      pages: pages.map(({ id, slug, title }) => ({ id, slug, title })),
      selectedSectionId: null,
    };
    for (const s of page.page.sections) {
      const form = forms.find((f) => f.id === s.props.formId);
      if (form) s.props.form = { id: form.id, ...form.definition };
    }
    built.set(key, page);
  }
  return { ...page, theme: plan.theme };
}
