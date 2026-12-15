'use client';

import { useCallback, useEffect, useState } from 'react';

const storageKey = 'wydarzenia-kielce:zapisane';
const changeEvent = 'wydarzenia-kielce:zapisane-zmiana';

function read(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value.filter((item: unknown) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

export function useSaved() {
  const [ids, setIds] = useState<string[]>([]);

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

  const toggle = useCallback((id: string) => {
    const current = read();
    const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id];
    window.localStorage.setItem(storageKey, JSON.stringify(next));
    setIds(next);
    window.dispatchEvent(new Event(changeEvent));
  }, []);

  return { ids, isSaved: (id: string) => ids.includes(id), toggle };
}
