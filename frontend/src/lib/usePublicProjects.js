import { useEffect, useState } from 'react';
import { subscribePublicProjects } from './collab.js';
import { toViewModel } from './viewModel.js';

// Real public projects for the current mode (Explore, Collaborate, landing shelf).
let cache = null;
const subs = new Set();
let unsub = null;

export default function usePublicProjects(mode) {
  const [all, setAll] = useState(cache || []);
  useEffect(() => {
    subs.add(setAll);
    if (!unsub) {
      unsub = subscribePublicProjects((docs) => {
        cache = docs.map(toViewModel);
        subs.forEach((fn) => fn(cache));
      });
    }
    return () => {
      subs.delete(setAll);
      if (!subs.size && unsub) {
        unsub();
        unsub = null;
      }
    };
  }, []);
  return mode ? all.filter((p) => p.mode === mode) : all;
}
