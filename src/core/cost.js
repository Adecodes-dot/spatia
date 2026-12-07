/* ==========================================================================
   SPATIA — costing
   --------------------------------------------------------------------------
   Every price carries its own currency. Rates are "units per 1 USD" and are
   supplied by the user — nothing here fetches or assumes a live rate.
   ========================================================================== */

import { areaSqM } from './polygon.js';
import { outlineFromShape, wallAreaSqM, usableOpenings } from './room.js';

/**
 * @param {number} amount
 * @param {string} from currency code
 * @param {string} to currency code
 * @param {Record<string, number>} rates units of each currency per 1 USD
 * @returns {number|null} null when a rate is missing — never a guess
 */
export function convert(amount, from, to, rates) {
  if (from === to) return amount;
  if (!(rates[from] > 0) || !(rates[to] > 0)) return null;
  return (amount / rates[from]) * rates[to];
}

/**
 * @typedef {Object} BomLine
 * @property {string} key catalog id, or `floor`/`paint`
 * @property {string} name
 * @property {string} detail dimensions or coverage
 * @property {number} qty
 * @property {string} unit 'pc' or 'm²'
 * @property {number|null} unitPrice in the project currency; null = no rate
 * @property {number|null} total
 * @property {boolean} estimate true until the user confirms a real price
 * @property {string} [url]
 */

/**
 * Bill of materials for a whole project.
 *
 * @param {Object} project
 * @param {(id: string) => Object|undefined} itemDef catalog lookup
 * @param {{floors: Object[], paints: Object[]}} finishes
 * @returns {{rooms: Array<{id: string, name: string, lines: BomLine[], total: number}>, total: number, missingRate: boolean}}
 */
export function billOfMaterials(project, itemDef, finishes) {
  const { currency, rates, prices = {} } = project;
  let missingRate = false;

  const priced = (key, def) => {
    const override = prices[key];
    const src = override || { price: def.price, currency: def.currency || 'USD' };
    const unitPrice = convert(src.price, src.currency, currency, rates);
    if (unitPrice == null) missingRate = true;
    return { unitPrice, estimate: !override && !def.confirmed };
  };

  const rooms = project.rooms.map((room) => {
    /** @type {Map<string, BomLine>} */
    const byKey = new Map();
    for (const it of room.items) {
      const def = itemDef(it.cat);
      if (!def) continue;
      const line = byKey.get(def.id);
      if (line) { line.qty++; continue; }
      byKey.set(def.id, {
        key: def.id, name: def.name, detail: `${def.w} × ${def.d} × ${def.h} mm`,
        qty: 1, unit: 'pc', url: def.url, ...priced(def.id, def), total: 0,
      });
    }
    const lines = [...byKey.values()];

    const outline = outlineFromShape(room.shape);
    const floor = finishes.floors.find((f) => f.id === room.floor);
    if (floor) {
      lines.push({
        key: floor.id, name: `Flooring — ${floor.name}`, detail: 'floor area',
        qty: round1(areaSqM(outline)), unit: 'm²', ...priced(floor.id, floor), total: 0,
      });
    }
    const paint = finishes.paints.find((p) => p.id === room.paint);
    if (paint) {
      lines.push({
        key: paint.id, name: `Wall paint — ${paint.name}`, detail: 'walls less openings',
        qty: round1(wallAreaSqM(outline, room.heightMm, usableOpenings(room))), unit: 'm²',
        ...priced(paint.id, paint), total: 0,
      });
    }

    for (const l of lines) l.total = l.unitPrice == null ? null : l.unitPrice * l.qty;
    return { id: room.id, name: room.name, lines, total: lines.reduce((s, l) => s + (l.total || 0), 0) };
  });

  return { rooms, total: rooms.reduce((s, r) => s + r.total, 0), missingRate };
}

const round1 = (n) => Math.round(n * 10) / 10;
