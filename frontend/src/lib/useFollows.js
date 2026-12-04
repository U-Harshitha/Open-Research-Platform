import { useEffect, useState } from 'react';
import { loadFollows, readFollows, setFollow } from './collab.js';

export default function useFollows(user) {
  const [ids, setIds] = useState(() => readFollows(user));
  useEffect(() => {
    let alive = true;
    loadFollows(user).then((list) => alive && setIds(list));
    const on = () => setIds(readFollows(user));
    window.addEventListener('orn:follows', on);
    return () => {
      alive = false;
      window.removeEventListener('orn:follows', on);
    };
  }, [user]);
  const toggle = async (id) => setIds(await setFollow(user, id, !ids.includes(id)));
  return { ids, isFollowing: (id) => ids.includes(id), toggle };
}
