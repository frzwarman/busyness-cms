/** The open demo lives under /demo: the same Studio on the same origin, with a backend inside the browser. */
export const isDemo = /^\/demo(\/|$)/.test(location.pathname);

/** Where the demo keeps itself. Here, so that the door can look without loading the demo's backend. */
export const DEMO_KEY = 'siteos:demo:v1';
/** The name of the site this browser already has in the demo, if any. */
export function savedDemoSite(): string | undefined {
  try {
    return JSON.parse(localStorage.getItem(DEMO_KEY) ?? '{}').sites?.at(-1)?.name;
  } catch {
    return undefined;
  }
}

/**
 * The one switch between the two builds. With database values the Studio has accounts; without them it is the
 * front door and the demo only, and nothing on the page mentions signing in.
 */
export const hasAccounts = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
);

/** A stored Supabase session, or one arriving in the address from a sign-in link. Checked without loading Supabase. */
function maySignIn(): boolean {
  if (/access_token=|error_description=/.test(location.hash) || /[?&]code=/.test(location.search))
    return true;
  try {
    return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k));
  } catch {
    return false;
  }
}

/** Visitors get the front door at / and /login. Without accounts there is nothing else outside the demo. */
export const atDoor =
  !isDemo && (!hasAccounts || (/^\/(login)?$/.test(location.pathname) && !maySignIn()));
