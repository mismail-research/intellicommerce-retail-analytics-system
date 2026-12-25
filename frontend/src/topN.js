import { useState } from 'react';

/** How many products to list (Top 3 / 6 / 9): one choice shared by the Hybrid, Selective and Dashboard pages. */
export const TOP_OPTIONS = [3, 6, 9];
const KEY = 'topN';

function read() {
  const n = Number(localStorage.getItem(KEY));
  return TOP_OPTIONS.includes(n) ? n : 3;
}

export function useTopN() {
  const [n, set] = useState(read);
  const choose = v => { set(v); localStorage.setItem(KEY, String(v)); };
  return [n, choose];
}
