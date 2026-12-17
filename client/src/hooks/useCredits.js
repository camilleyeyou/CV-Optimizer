import { useEffect, useState } from 'react';
import { getCredits } from '../services/api';

// One shared read of the credit balance. The header menu and the sidebar both
// show it, and both refresh on navigation; without a shared cache every route
// change cost two identical requests.
let cache = null;
let cachedAt = 0;
let inflight = null;
const TTL = 15000;

const load = () => {
  if (cache && Date.now() - cachedAt < TTL) return Promise.resolve(cache);
  if (!inflight) {
    inflight = getCredits()
      .then((c) => {
        cache = c;
        cachedAt = Date.now();
        return c;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
};

export default function useCredits(enabled, refreshKey) {
  const [credits, setCredits] = useState(cache);
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    load().then((c) => live && setCredits(c)).catch(() => {});
    return () => {
      live = false;
    };
  }, [enabled, refreshKey]);
  return credits;
}
