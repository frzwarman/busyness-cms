import { packOrGeneric } from '@siteos/business-packs';
import {
  getDraft,
  listEntries,
  listForms,
  listGlobals,
  listPages,
  listSites,
  publishPage,
} from '@siteos/db';
import { getPreset } from '@siteos/design-system';
import { registry, resolveDocument } from '@siteos/sections';
import { createSiteFromPack } from '@/lib/create-site';
import { supabase } from '@/lib/supabase';
import { sampleDetails } from '@/pages/door-sites';
import { demoEdited, demoOrigin, resetDemo, setDemoOrigin } from './backend';

/** A finished site from a pack, through the wizard's own code path, with every page published once. */
export async function seedDemo(packId: string, presetId?: string | null): Promise<string> {
  const pack = packOrGeneric(packId);
  const { siteId } = await createSiteFromPack(supabase, {
    pack,
    details: sampleDetails(pack.id),
    presetId: getPreset(presetId ?? '')?.id ?? pack.suggestedPreset,
    pageKeys: pack.suggestedPages.filter((p) => p.recommended).map((p) => p.key),
  });
  const [entries, globals, forms] = await Promise.all([
    listEntries(supabase, siteId),
    listGlobals(supabase, siteId),
    listForms(supabase, siteId),
  ]);
  for (const p of await listPages(supabase, siteId)) {
    const d = await getDraft(supabase, p.id);
    if (!d) continue;
    const page = resolveDocument(d.document, { entries, globals, forms }, registry);
    await publishPage(supabase, p.id, 'First version', page);
  }
  return siteId;
}

/** The site to open at /demo: the one asked for, or the one this browser already has. */
export async function openDemo(q: URLSearchParams): Promise<string> {
  const asked = q.get('pack') ? `${q.get('pack')}:${q.get('preset') ?? ''}` : null;
  const existing = (await listSites(supabase)).at(-1);
  // Coming back through the door with the same choice continues the work; another choice starts a new site,
  // and asks first when that would throw the visitor's changes away.
  if (existing && (!asked || asked === demoOrigin())) return existing.id;
  if (
    existing &&
    demoEdited() &&
    !window.confirm(
      `You already changed a site here: ${existing.name}. Replace it with a new one?\n\nCancel opens ${existing.name}.`,
    )
  )
    return existing.id;
  resetDemo();
  const siteId = await seedDemo(q.get('pack') ?? 'cafe', q.get('preset'));
  setDemoOrigin(asked ?? 'cafe:');
  return siteId;
}
