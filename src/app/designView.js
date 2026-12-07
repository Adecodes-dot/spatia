// Step 2 — furnish the room in 2D or 3D from the catalog.
import { footprintInsideRoom, footprintsOverlap, validateLayout } from '../core/layout.js';
import { bounds } from '../core/polygon.js';
import { outlineFromShape } from '../core/room.js';
import { CATALOG, CATEGORIES, FLOORS, PAINTS, SWATCHES } from '../data/catalog.js';
import { SHAPES } from './furniture3d.js';
import { planSvg } from './plan.js';
import { commit, itemDef, room, state, uid } from './store.js';
import { $, esc, money, safeHref } from './ui.js';
import { convert } from '../core/cost.js';

const SNAP_MM = 50;
let mode = '3d';
let selectedId = null;
let filter = 'All';
let view3d = null; // created on first use; null again if WebGL is unavailable
let no3d = false;

/** Overlaps and pieces poking through walls. Rugs are exempt: things stand on them. */
const footprint = (it, def) => ({ id: it.id, centreMm: { x: it.x, y: it.y }, widthMm: def.w, depthMm: def.d, rotationDeg: it.rot });
const solidFootprints = (r) => r.items
  .filter((it) => itemDef(it.cat) && itemDef(it.cat).shape !== 'rug')
  .map((it) => footprint(it, itemDef(it.cat)));

function layoutIssues(r) {
  const name = (id) => itemDef(r.items.find((it) => it.id === id).cat).name;
  return validateLayout(solidFootprints(r), outlineFromShape(r.shape))
    .filter((i) => i.kind !== 'clearance') // walkway advice is noise next to a bedside table
    .map((i) => ({
      ids: i.footprintIds,
      text: i.kind === 'overlap' ? `${name(i.footprintIds[0])} and ${name(i.footprintIds[1])} overlap.`
        : `${name(i.footprintIds[0])} does not fit inside the walls.`,
    }));
}

export function renderDesign() {
  const r = room();
  if (!r.items.some((it) => it.id === selectedId)) selectedId = null;
  const issues = layoutIssues(r);
  const badIds = issues.flatMap((i) => i.ids);
  const sel = r.items.find((it) => it.id === selectedId);
  const refocus = document.activeElement?.closest?.('#stage-2d .item');

  $('#stage-bar').innerHTML = `
    <div class="seg" role="group" aria-label="View">
      <button type="button" data-mode="2d" aria-pressed="${mode === '2d'}">2D plan</button>
      <button type="button" data-mode="3d" aria-pressed="${mode === '3d'}">3D</button>
    </div>
    ${sel ? `<div class="sel-tools" role="group" aria-label="${esc(itemDef(sel.cat).name)}">
      <b>${esc(itemDef(sel.cat).name)}</b>
      <button type="button" data-act="rotate">Rotate</button>
      <button type="button" data-act="copy">Duplicate</button>
      <button type="button" data-act="remove" class="danger">Remove</button>
      <span class="swatches">${SWATCHES.map((c) =>
        `<button type="button" class="swatch" data-color="${c}" style="background:${c}" aria-label="Colour ${c}" aria-pressed="${(sel.color || itemDef(sel.cat).color) === c}"></button>`).join('')}</span>
    </div>` : `<span class="hint">${r.items.length ? 'Tap a piece to move, rotate or recolour it.' : 'Pick furniture from the list to place it in the room.'}</span>`}`;

  const use3d = mode === '3d' && !no3d;
  $('#stage-2d').hidden = use3d;
  $('#stage-3d').hidden = !use3d;
  if (use3d) {
    try {
      view3d ||= create3D();
      view3d.setRoom(r, selectedId, badIds);
    } catch (err) {
      console.error(err);
      no3d = true; // no WebGL on this device: the 2D plan still does everything
      return renderDesign();
    }
  } else {
    $('#stage-2d').innerHTML = (no3d && mode === '3d' ? '<p class="error" role="alert">3D is not available on this device, so here is the plan view.</p>' : '') +
      planSvg(r, { selectedId, badIds });
    if (refocus) $(`#stage-2d .item[data-id="${refocus.dataset.id}"]`)?.focus();
  }

  $('#issues').innerHTML = issues.map((i) => `<p class="warn" role="status">⚠ ${esc(i.text)}</p>`).join('');
  renderList();
}

let create3D = () => { throw new Error('3D not loaded'); };

/** Where a new piece lands: the free spot nearest the middle of the room, so pieces never arrive stacked. */
function freeSpot(r, def) {
  const s = r.shape;
  // Centre of the room's main body, clear of an L-shape's cut-out.
  const centre = { x: (s.w - (s.type === 'L' ? s.nw : 0)) / 2, y: (s.l - (s.type === 'L' ? s.nl : 0)) / 2 };
  if (def.shape === 'rug') return centre;
  const outline = outlineFromShape(s);
  const b = bounds(outline);
  const taken = solidFootprints(r);
  const spots = [];
  for (let y = b.minY; y <= b.maxY; y += 250) for (let x = b.minX; x <= b.maxX; x += 250) spots.push({ x, y });
  spots.sort((p, q) => Math.hypot(p.x - centre.x, p.y - centre.y) - Math.hypot(q.x - centre.x, q.y - centre.y));
  return spots.find((p) => {
    const f = footprint({ id: '', x: p.x, y: p.y, rot: 0 }, def);
    return footprintInsideRoom(f, outline) && !taken.some((t) => footprintsOverlap(f, t, 50));
  }) || centre; // room is full: drop it in the middle and let the warning speak
}

function addItem(catId) {
  const r = room();
  const item = { id: uid(), cat: catId, rot: 0, ...freeSpot(r, itemDef(catId)) };
  r.items.push(item);
  selectedId = item.id;
  commit();
}

/* ---------------------------------------------------------------- catalog */

function renderCatalogShell() {
  $('#catalog').innerHTML = `
    <div class="chips" role="group" aria-label="Category"></div>
    <input type="search" id="cat-search" placeholder="Search furniture" aria-label="Search furniture">
    <div id="cat-list"></div>
    <details class="card import">
      <summary>+ Add a piece from a store</summary>
      <form id="import-form">
        <label>Product link (optional)
          <span class="row"><input name="url" type="url" placeholder="https://…" autocomplete="off">
          <button type="button" data-fetch>Fetch</button></span>
        </label>
        <p class="hint" id="import-msg" role="status">Paste a product page link and press Fetch to pull its name and price. Always confirm the size.</p>
        <label>Name<input name="name" required autocomplete="off"></label>
        <div class="grid3">
          <label>Width cm<input name="w" type="number" min="1" step="any" required></label>
          <label>Depth cm<input name="d" type="number" min="1" step="any" required></label>
          <label>Height cm<input name="h" type="number" min="1" step="any" required></label>
        </div>
        <div class="grid2">
          <label>Price<input name="price" type="number" min="0" step="any" required></label>
          <label>Currency<select name="currency"></select></label>
        </div>
        <label>Looks like<select name="shape">${Object.entries(SHAPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
        <input type="hidden" name="image"><input type="hidden" name="store">
        <button class="primary">Add to my pieces</button>
      </form>
    </details>`;
}

function renderList() {
  const cats = ['All', ...CATEGORIES, ...(state.custom.length ? ['My pieces'] : []), 'Finishes'];
  if (!cats.includes(filter)) filter = 'All';
  $('#catalog .chips').innerHTML = cats.map((c) =>
    `<button type="button" class="chip" data-cat="${c}" aria-pressed="${c === filter}">${c}</button>`).join('');
  $('#cat-search').hidden = filter === 'Finishes';

  const currency = $('#import-form [name=currency]');
  if (!currency.options.length || document.activeElement !== currency) {
    const keep = currency.value || state.currency;
    const codes = [...new Set([state.currency, ...Object.keys(state.rates), keep])];
    currency.innerHTML = codes.map((c) => `<option ${c === keep ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  const r = room();
  if (filter === 'Finishes') {
    const group = (title, list, key) => `<h3>${title}</h3><div class="finishes">${list.map((f) => `
      <button type="button" class="finish" data-finish="${key}" data-id="${f.id}" aria-pressed="${r[key] === f.id}">
        <span class="swatch" style="background:${f.color}"></span>
        <span>${f.name}<small>${money(convert(f.price, f.currency, state.currency, state.rates))}/m² est.</small></span>
      </button>`).join('')}</div>`;
    $('#cat-list').innerHTML = group('Floor', FLOORS, 'floor') + group('Wall paint', PAINTS, 'paint');
    return;
  }

  const q = $('#cat-search').value.trim().toLowerCase();
  const all = [...state.custom, ...CATALOG];
  const shown = all.filter((d) => (filter === 'All' || d.cat === filter) && (!q || d.name.toLowerCase().includes(q)));
  $('#cat-list').innerHTML = shown.length ? shown.map((d) => {
    const price = state.prices[d.id]
      ? convert(state.prices[d.id].price, state.prices[d.id].currency, state.currency, state.rates)
      : convert(d.price, d.currency, state.currency, state.rates);
    const img = safeHref(d.image);
    return `<button type="button" class="cat-card" data-add="${esc(d.id)}" aria-label="Add ${esc(d.name)}">
      <span class="thumb" style="background:${esc(d.color)}">${img ? `<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>
      <span class="cat-info"><b>${esc(d.name)}</b>
        <small>${d.w / 10} × ${d.d / 10} × ${d.h / 10} cm${d.store ? ` · ${esc(d.store)}` : ''}</small>
        <small>${money(price)}${d.confirmed || state.prices[d.id] ? '' : ' est.'}</small></span>
      <span class="plus" aria-hidden="true">+</span>
    </button>`;
  }).join('') : '<p class="hint">Nothing matches. Try another word, or add your own piece below.</p>';
}

async function fetchProduct(form) {
  const msg = $('#import-msg');
  const url = form.url.value.trim();
  if (!safeHref(url)) { msg.textContent = 'Paste the full link, starting with https://'; return; }
  msg.textContent = 'Reading the store page…';
  try {
    const res = await fetch(`/api/product?url=${encodeURIComponent(url)}`);
    const p = await res.json();
    if (!res.ok) throw new Error(p.error);
    form.name.value = p.name || '';
    if (p.price != null) form.price.value = p.price;
    if (p.currency) {
      if (![...form.currency.options].some((o) => o.value === p.currency)) form.currency.add(new Option(p.currency));
      form.currency.value = p.currency;
    }
    for (const k of ['w', 'd', 'h']) if (p[k]) form[k].value = p[k] / 10;
    form.image.value = p.image || '';
    form.store.value = p.store || '';
    msg.textContent = `Found “${p.name}”${p.price != null ? ` at ${money(p.price, p.currency || state.currency)}` : ''}. ` +
      (p.w && p.d && p.h ? 'Check the size below.' : 'Fill in any size the page did not state.');
  } catch (err) {
    msg.textContent = (err && err.message && !/fetch|JSON/i.test(err.message) ? err.message : 'Could not read that page.') + ' You can still type the details in.';
  }
}

export async function mountDesign() {
  renderCatalogShell();

  $('#stage-bar').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const r = room();
    const sel = r.items.find((it) => it.id === selectedId);
    if (t.dataset.mode) { mode = t.dataset.mode; return renderDesign(); }
    if (!sel) return;
    if (t.dataset.act === 'rotate') sel.rot = (sel.rot + 45) % 360;
    else if (t.dataset.act === 'copy') { const c = { ...sel, id: uid(), x: sel.x + 300, y: sel.y + 300 }; r.items.push(c); selectedId = c.id; }
    else if (t.dataset.act === 'remove') r.items = r.items.filter((it) => it !== sel);
    else if (t.dataset.color) sel.color = t.dataset.color;
    commit();
  });

  // 2D: drag pieces; arrow keys nudge, R rotates, Delete removes.
  const stage = $('#stage-2d');
  stage.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.item');
    if (!g) { if (selectedId) { selectedId = null; renderDesign(); } return; }
    const it = room().items.find((x) => x.id === g.dataset.id);
    const svg = g.ownerSVGElement;
    const toMm = (ev) => new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const start = toMm(e);
    const ox = it.x - start.x, oy = it.y - start.y;
    g.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const p = toMm(ev);
      it.x = Math.round((p.x + ox) / SNAP_MM) * SNAP_MM;
      it.y = Math.round((p.y + oy) / SNAP_MM) * SNAP_MM;
      g.setAttribute('transform', `translate(${it.x} ${it.y}) rotate(${it.rot})`);
    };
    const up = () => {
      g.removeEventListener('pointermove', move);
      selectedId = it.id;
      commit();
    };
    g.addEventListener('pointermove', move);
    g.addEventListener('pointerup', up, { once: true });
    g.addEventListener('pointercancel', up, { once: true });
  });
  stage.addEventListener('keydown', (e) => {
    const g = e.target.closest('.item');
    if (!g) return;
    const r = room();
    const it = r.items.find((x) => x.id === g.dataset.id);
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) { it.x += step[0] * SNAP_MM; it.y += step[1] * SNAP_MM; }
    else if (e.key === 'r' || e.key === 'R') it.rot = (it.rot + 45) % 360;
    else if (e.key === 'Delete' || e.key === 'Backspace') r.items = r.items.filter((x) => x !== it);
    else if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    selectedId = it.id;
    commit();
  });

  const catalog = $('#catalog');
  catalog.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.cat) { filter = t.dataset.cat; renderList(); }
    else if (t.dataset.add) addItem(t.dataset.add);
    else if (t.dataset.finish) { room()[t.dataset.finish] = t.dataset.id; commit(); }
    else if ('fetch' in t.dataset) fetchProduct($('#import-form'));
  });
  $('#cat-search').addEventListener('input', renderList);
  $('#import-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    const def = {
      id: `my-${uid()}`, cat: 'My pieces', name: f.name.value.trim(), shape: f.shape.value,
      w: Math.round(f.w.value * 10), d: Math.round(f.d.value * 10), h: Math.round(f.h.value * 10),
      price: Number(f.price.value), currency: f.currency.value, color: '#b08968', confirmed: true,
      url: safeHref(f.url.value.trim()) || undefined, image: safeHref(f.image.value) || undefined,
      store: f.store.value || undefined,
    };
    if (!def.name || !(def.w > 0 && def.d > 0 && def.h > 0) || !(def.price >= 0)) return;
    state.custom.unshift(def);
    f.reset();
    f.closest('details').open = false;
    filter = 'My pieces';
    addItem(def.id);
  });

  // three.js is the heavy part of the app; a failed load must not take the 2D plan down with it.
  try {
    const { create3D: make } = await import('./view3d.js');
    create3D = () => make($('#stage-3d'), {
      onSelect: (id) => { selectedId = id; renderDesign(); },
      onMove: (id, x, y) => {
        const it = room().items.find((i) => i.id === id);
        it.x = x; it.y = y;
        selectedId = id;
        commit();
      },
    });
  } catch (err) { console.error(err); no3d = true; }
}
