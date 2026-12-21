import { useEffect, useState } from 'react';

// Menunda perubahan nilai (mis. input pencarian) beberapa saat agar tidak
// memicu permintaan ke server pada setiap penekanan tombol.
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
