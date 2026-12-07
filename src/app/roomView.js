// Step 1 — the room's size, shape, doors and windows.
import { areaSqM } from '../core/polygon.js';
import { validateOpening } from '../core/layout.js';
import { MIN_ROOM_MM, outlineFromShape, usableOpenings, wallsOf } from '../core/room.js';
import { planSvg } from './plan.js';
import { commit, room, state, uid } from './store.js';
import { $, areaText, esc, fmt, parseIn } from './ui.js';

const DEFAULTS = {
  door: { type: 'door', offsetMm: 500, widthMm: 900, heightMm: 2100, sillMm: 0 },
  window: { type: 'window', offsetMm: 800, widthMm: 1200, heightMm: 1200, sillMm: 900 },
};

export function renderRoom() {
  const r = room();
  const outline = outlineFromShape(r.shape);
  const walls = wallsOf(outline);
  const usable = usableOpenings(r);
  const len = (label, path, mm) =>
    `<label>${label}<input data-len="${path}" value="${esc(fmt(mm))}" inputmode="text" autocomplete="off"></label>`;

  $('#room-form').innerHTML = `
    <div class="card">
      <h2>Room size</h2>
      <label>Room name<input data-name value="${esc(r.name)}" autocomplete="off"></label>
      <div class="seg" role="group" aria-label="Room shape">
        <button type="button" data-shape="rect" aria-pressed="${r.shape.type === 'rect'}">Rectangle</button>
        <button type="button" data-shape="L" aria-pressed="${r.shape.type === 'L'}">L-shape</button>
      </div>
      <div class="grid2">
        ${len('Width', 'shape.w', r.shape.w)}
        ${len('Length', 'shape.l', r.shape.l)}
        ${r.shape.type === 'L' ? len('Cut-out width', 'shape.nw', r.shape.nw) + len('Cut-out length', 'shape.nl', r.shape.nl) : ''}
        ${len('Ceiling height', 'heightMm', r.heightMm)}
      </div>
      <p class="hint">Type <b>4.2</b>, <b>420cm</b> or <b>13' 9"</b>. Floor area: <b>${areaText(areaSqM(outline))}</b>.</p>
    </div>

    <div class="card">
      <h2>Doors &amp; windows</h2>
      ${r.openings.length ? '' : '<p class="hint">None yet. Walls are lettered on the plan.</p>'}
      ${r.openings.map((o) => {
        const wall = walls[o.wall];
        const problems = !wall ? ['That wall no longer exists — pick another.']
          : validateOpening(o, wall.lengthMm, r.heightMm);
        if (!problems.length && !usable.includes(o)) problems.push('Overlaps another opening on this wall.');
        const f = (label, key) =>
          `<label>${label}<input data-o="${o.id}" data-k="${key}" value="${esc(fmt(o[key]))}" autocomplete="off"></label>`;
        return `<fieldset class="opening">
          <legend>${o.type === 'door' ? 'Door' : 'Window'}</legend>
          <label>On wall<select data-o="${o.id}" data-k="wall">
            ${walls.map((w, i) => `<option value="${i}" ${i === o.wall ? 'selected' : ''}>${w.label} — ${esc(fmt(w.lengthMm))}</option>`).join('')}
          </select></label>
          ${f('From corner', 'offsetMm')}${f('Width', 'widthMm')}${f('Height', 'heightMm')}
          ${o.type === 'window' ? f('Sill height', 'sillMm') : ''}
          <button type="button" class="ghost" data-del="${o.id}" aria-label="Remove this ${o.type}">Remove</button>
          ${problems.map((p) => `<p class="error" role="alert">${esc(p)}</p>`).join('')}
        </fieldset>`;
      }).join('')}
      <div class="row">
        <button type="button" data-add="door">+ Door</button>
        <button type="button" data-add="window">+ Window</button>
      </div>
    </div>`;

  $('#room-actions').innerHTML = `
    <button type="button" class="primary" data-view="design">Next: furnish this room →</button>
    ${state.rooms.length > 1 ? '<button type="button" class="ghost danger" data-delroom>Delete this room</button>' : ''}`;

  $('#room-plan').innerHTML = planSvg(r, { labels: true });
}

export function mountRoom() {
  const view = $('#v-room');

  view.addEventListener('change', (e) => {
    const t = e.target;
    const r = room();
    if (t.matches('[data-name]')) {
      r.name = t.value.trim() || r.name;
    } else if (t.dataset.len) {
      const mm = parseIn(t.value);
      if (mm == null || mm < MIN_ROOM_MM) return invalid(t, `Enter a length of at least ${fmt(MIN_ROOM_MM)}.`);
      const [a, b] = t.dataset.len.split('.');
      if (b) r[a][b] = mm; else r[a] = mm;
    } else if (t.dataset.o) {
      const o = r.openings.find((x) => x.id === t.dataset.o);
      if (t.dataset.k === 'wall') {
        o.wall = Number(t.value);
      } else {
        const mm = parseIn(t.value);
        if (mm == null || mm < 0) return invalid(t, 'Enter a length, like 0.9 or 90cm.');
        o[t.dataset.k] = mm;
      }
    } else return;
    commit();
  });

  view.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const r = room();
    if (t.dataset.shape) r.shape.type = t.dataset.shape;
    else if (t.dataset.add) r.openings.push({ id: uid(), wall: 0, ...DEFAULTS[t.dataset.add] });
    else if (t.dataset.del) r.openings = r.openings.filter((o) => o.id !== t.dataset.del);
    else if ('delroom' in t.dataset) {
      if (!confirm(`Delete "${r.name}" and everything in it?`)) return;
      state.rooms = state.rooms.filter((x) => x !== r);
      state.roomId = state.rooms[0].id;
    } else return;
    commit();
  });
}

/** Keep what they typed, say what is wrong, and do not save it. */
function invalid(input, message) {
  input.setAttribute('aria-invalid', 'true');
  input.setCustomValidity(message);
  input.reportValidity();
  input.addEventListener('input', () => { input.setCustomValidity(''); input.removeAttribute('aria-invalid'); }, { once: true });
}
