import { useCallback, useEffect, useState } from 'react';
import { isDemo } from '@/lib/mode';

// index.html reads the same keys before the first paint.
const KEY = isDemo ? 'siteos:demo:theme' : 'siteos:studio-theme';

/** Studio dark mode. Independent from the public site theme by design. */
export function useStudioTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(KEY, dark ? 'dark' : 'light');
    } catch {}
  }, [dark]);
  return { dark, toggle: useCallback(() => setDark((d) => !d), []) };
}
