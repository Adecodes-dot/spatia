/* ==========================================================================
   SPATIA — 2D floor plan as SVG
   --------------------------------------------------------------------------
   Drawn in millimetres: the viewBox IS the room, so the plan is to scale at
   any screen size, and prints at an exact drafting scale (see printScale).
   Dimension lines follow drawing-office convention: extension lines, 45°
   ticks, figures in bare millimetres.
   ========================================================================== */

import { areaSqM, bounds } from '../core/polygon.js';
import { outlineFromShape, usableOpenings, wallsOf } from '../core/room.js';
import { FLOORS } from '../data/catalog.js';
import { itemDef, state } from './store.js';
import { areaText, dim, esc } from './ui.js';

export const WALL_T = 150;
const PAD = 1300;

/** Largest standard scale that fits the plan on an A4 page. */
export function printScaleFor(room) {
  const b = bounds(outlineFromShape(room.shape));
  return [20, 25, 50, 75, 100, 200].find(
    (s) => (b.widthMm + PAD * 2) / s <= 180 && (b.depthMm + PAD * 2) / s <= 200) || 500;
}

/**
 * @param {Object} room
 * @param {Object} [o]
 * @param {boolean} [o.labels] letter each wall (for the doors & windows form)
 * @param {string|null} [o.selectedId]
 * @param {string[]} [o.badIds] items to flag
 * @param {number} [o.printScale] e.g. 50 sizes the SVG so 1 mm on paper = 50 mm
 * @returns {string} SVG markup
 */
export function planSvg(room, { labels = false, selectedId = null, badIds = [], printScale = 0 } = {}) {
  const outline = outlineFromShape(room.shape);
  const b = bounds(outline);
  const W = b.widthMm + PAD * 2;
  const H = b.depthMm + PAD * 2;
  const fs = Math.max(130, Math.min(230, Math.max(b.widthMm, b.depthMm) / 30));
  const pts = outline.map((p) => `${p.x},${p.y}`).join(' ');
  const floor = FLOORS.find((f) => f.id === room.floor) || FLOORS[0];
  const openings = usableOpenings(room);

  let tags = ''; // wall letters, drawn last so furniture never hides them
  let s = `<svg class="plan" xmlns="http://www.w3.org/2000/svg" viewBox="${b.minX - PAD} ${b.minY - PAD} ${W} ${H}"` +
    (printScale ? ` style="width:${W / printScale}mm;height:${H / printScale}mm"` : '') +
    ` role="img" aria-label="Floor plan of ${esc(room.name)}" font-size="${fs}">` +
    `<defs><pattern id="grid" width="500" height="500" patternUnits="userSpaceOnUse">` +
    `<path d="M500 0H0V500" fill="none" stroke="#000" stroke-opacity=".09" stroke-width="8"/></pattern></defs>` +
    // The wall is the outer half of a fat stroke; the floor polygons hide the inner half.
    `<polygon points="${pts}" fill="none" stroke="#2b3336" stroke-width="${WALL_T * 2}"/>` +
    `<polygon points="${pts}" fill="#fff"/>` +
    `<polygon points="${pts}" fill="${floor.color}" fill-opacity=".3"/>` +
    `<polygon points="${pts}" fill="url(#grid)"/>`;

  wallsOf(outline).forEach((w, i) => {
    const dx = (w.b.x - w.a.x) / w.lengthMm;
    const dy = (w.b.y - w.a.y) / w.lengthMm;
    // (along the wall, outward from the room) -> plan coordinates
    const at = (along, out) => `${w.a.x + dx * along + dy * out},${w.a.y + dy * along - dx * out}`;

    for (const o of openings.filter((op) => op.wall === i)) {
      const a0 = o.offsetMm;
      const a1 = o.offsetMm + o.widthMm;
      s += `<polygon points="${at(a0, -8)} ${at(a1, -8)} ${at(a1, WALL_T + 8)} ${at(a0, WALL_T + 8)}" fill="#fff"/>`;
      if (o.sillMm <= 0) {
        // door leaf, open 90° into the room, and its swing
        s += `<path class="ln" d="M${at(a0, 0)} L${at(a0, -o.widthMm)} A${o.widthMm} ${o.widthMm} 0 0 0 ${at(a1, 0)}"/>`;
      } else {
        s += `<polygon class="ln" points="${at(a0, 0)} ${at(a1, 0)} ${at(a1, WALL_T)} ${at(a0, WALL_T)}" style="fill:#d6e8f0"/>` +
          `<path class="ln" d="M${at(a0, WALL_T / 2)} L${at(a1, WALL_T / 2)}"/>`;
      }
    }

    // Dimension line, outside the wall.
    // An L's two notch walls face each other; stagger one so their figures do not collide.
    const D = WALL_T + 430 + (room.shape.type === 'L' && i === 3 ? 650 : 0);
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle > 90 || angle <= -90) angle += 180; // keep figures upright
    const [tx, ty] = at(w.lengthMm / 2, D + fs * 0.7).split(',');
    s += `<path class="ln" d="M${at(0, WALL_T + 60)} L${at(0, D + 90)} M${at(w.lengthMm, WALL_T + 60)} L${at(w.lengthMm, D + 90)}` +
      ` M${at(0, D)} L${at(w.lengthMm, D)}"/>` +
      `<path class="tick" d="M${at(-70, D - 70)} L${at(70, D + 70)} M${at(w.lengthMm - 70, D - 70)} L${at(w.lengthMm + 70, D + 70)}"/>` +
      `<text class="dimtext" x="${tx}" y="${ty}" transform="rotate(${angle} ${tx} ${ty})">${esc(dim(w.lengthMm))}</text>`;

    if (labels) {
      const [lx, ly] = at(w.lengthMm / 2, -fs * 1.3).split(',');
      tags += `<circle cx="${lx}" cy="${ly}" r="${fs * 0.8}" fill="#0f6b5c"/>` +
        `<text class="walltag" x="${lx}" y="${ly}">${w.label}</text>`;
    }
  });

  // Rugs first so furniture sits on top of them.
  const items = [...room.items].sort((p, q) => rugFirst(p) - rugFirst(q));
  for (const it of items) {
    const def = itemDef(it.cat);
    if (!def) continue;
    const cls = ['item', it.id === selectedId && 'sel', badIds.includes(it.id) && 'bad'].filter(Boolean).join(' ');
    const ifs = Math.max(80, Math.min(150, Math.min(def.w, def.d) / 3.2));
    s += `<g class="${cls}" data-id="${esc(it.id)}" transform="translate(${it.x} ${it.y}) rotate(${it.rot})" tabindex="0" role="button" aria-label="${esc(def.name)}">` +
      `<rect x="${-def.w / 2}" y="${-def.d / 2}" width="${def.w}" height="${def.d}" rx="40" fill="${esc(it.color || def.color)}"/>` +
      // the front edge, so orientation reads at a glance
      `<path class="front" d="M${-def.w / 2 + 60} ${def.d / 2 - 45} H${def.w / 2 - 60}"/>` +
      `<text class="itemtext" font-size="${ifs}" transform="rotate(${-it.rot})">${esc(def.name)}</text></g>`;
  }

  s += tags;

  // Scale bar and title block along the bottom.
  const baseY = b.maxY + PAD - 170;
  const barMm = state.units === 'ft' ? 914.4 : 1000;
  s += `<path class="tick" d="M${b.minX} ${baseY} h${barMm} M${b.minX} ${baseY - 60} v120 M${b.minX + barMm} ${baseY - 60} v120"/>` +
    `<text class="dimtext" style="text-anchor:start" x="${b.minX + barMm + 90}" y="${baseY}">${state.units === 'ft' ? '3 ft' : '1 m'}</text>` +
    `<text class="dimtext" style="text-anchor:end" x="${b.maxX}" y="${baseY}">${esc(room.name)} · ${areaText(areaSqM(outline))}` +
    (printScale ? ` · Scale 1:${printScale}` : '') + `</text>`;

  return s + '</svg>';
}

const rugFirst = (it) => (itemDef(it.cat)?.shape === 'rug' ? 0 : 1);
