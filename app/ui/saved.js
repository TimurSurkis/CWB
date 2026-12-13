'use client';

import { useCallback, useEffect, useState } from 'react';

const storageKey = 'wydarzenia-kielce:zapisane';
const changeEvent = 'wydarzenia-kielce:zapisane-zmiana';

function read() {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function useSaved() {
  const [ids, setIds] = useState([]);

  useEffect(() => {
    const update = () => setIds(read());
    update();
    window.addEventListener('storage', update);
    window.addEventListener(changeEvent, update);
    return () => {
      window.removeEventListener('storage', update);
      window.removeEventListener(changeEvent, update);
    };
  }, []);

  const toggle = useCallback(id => {
    const current = read();
    const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    setIds(next);
    window.dispatchEvent(new Event(changeEvent));
  }, []);

  return { ids, isSaved: id => ids.includes(id), toggle };
}
