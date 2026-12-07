// Project state: one object, saved to this device's localStorage on every commit.
import { CATALOG } from '../data/catalog.js';

const KEY = 'spatia.project.v1';

/** Units per 1 USD. Starting points only — the Budget screen asks the user to set today's rate. */
export const DEFAULT_RATES = { USD: 1, NGN: 1600, GBP: 0.78, EUR: 0.92, CNY: 7.2 };

export const uid = () => Math.random().toString(36).slice(2, 9);

export const newRoom = (name) => ({
  id: uid(), name,
  shape: { type: 'rect', w: 4200, l: 3600, nw: 1500, nl: 1200 },
  heightMm: 2700, openings: [], floor: 'floor-oak', paint: 'paint-white', items: [],
});

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.rooms) && saved.rooms.length) return saved;
  } catch { /* corrupt or blocked storage: start fresh */ }
  return {
    name: 'My home', units: 'm', currency: 'USD', rates: { ...DEFAULT_RATES },
    prices: {}, custom: [], rooms: [newRoom('Living room')], roomId: null,
  };
}

export const state = load();
export const room = () => state.rooms.find((r) => r.id === state.roomId) || state.rooms[0];
export const itemDef = (id) => CATALOG.find((c) => c.id === id) || state.custom.find((c) => c.id === id);

const listeners = [];
export const onChange = (fn) => listeners.push(fn);

/** Save and redraw. Call after any change to `state`. */
export function commit() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode: keep working unsaved */ }
  listeners.forEach((fn) => fn());
}
