import { formatImperial, parseLength } from '../core/units.js';
import { state } from './store.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** A length for people: metres or feet-and-inches. */
export const fmt = (mm) => (state.units === 'ft' ? formatImperial(mm) : `${(mm / 1000).toFixed(2)} m`);

/** A length for a drawing: bare millimetres (the drafting convention) or feet-and-inches. */
export const dim = (mm) => (state.units === 'ft' ? formatImperial(mm, 2) : String(Math.round(mm)));

/**
 * Parse what someone typed into a length box. A bare number takes the unit the
 * box is showing (metres or feet); anything with a unit is read as written.
 * @returns {number|null} millimetres
 */
export function parseIn(text) {
  const s = String(text).trim();
  return parseLength(/^-?[\d.]+$/.test(s) ? s + (state.units === 'ft' ? "'" : 'm') : s);
}

export const money = (v, currency = state.currency) => {
  if (v == null) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 0 }).format(v);
  } catch { return `${currency} ${Math.round(v)}`; } // a store's currency code Intl does not know
};

export const areaText = (sqm) => (state.units === 'ft' ? `${(sqm * 10.7639).toFixed(0)} sq ft` : `${sqm.toFixed(1)} m²`);

/** Only real web links become clickable. */
export const safeHref = (u) => (/^https?:\/\//i.test(u || '') ? u : null);
