import { mountBudget, renderBudget } from './budgetView.js';
import { mountDesign, renderDesign } from './designView.js';
import { mountMeasure } from './measure.js';
import { mountRoom, renderRoom } from './roomView.js';
import { commit, newRoom, onChange, room, state } from './store.js';
import { $, esc } from './ui.js';

const VIEWS = { room: renderRoom, design: renderDesign, budget: renderBudget };
let view = 'room';

function render() {
  $('#room-select').innerHTML = state.rooms.map((r) =>
    `<option value="${r.id}" ${r === room() ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
  $('#units').textContent = state.units === 'ft' ? 'ft / in' : 'metres';
  for (const name of Object.keys(VIEWS)) {
    $(`#v-${name}`).hidden = name !== view;
    const tab = $(`.steps [data-view="${name}"]`);
    if (name === view) tab.setAttribute('aria-current', 'step'); else tab.removeAttribute('aria-current');
  }
  VIEWS[view]();
}

// Any [data-view] button navigates — the step tabs and the "Next" buttons alike.
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-view]');
  if (!t) return;
  view = t.dataset.view;
  render();
  window.scrollTo(0, 0);
});

$('#room-select').addEventListener('change', (e) => { state.roomId = e.target.value; commit(); });
$('#room-add').addEventListener('click', () => {
  const r = newRoom(`Room ${state.rooms.length + 1}`);
  state.rooms.push(r);
  state.roomId = r.id;
  view = 'room';
  commit();
});
$('#units').addEventListener('click', () => { state.units = state.units === 'ft' ? 'm' : 'ft'; commit(); });

mountRoom();
mountMeasure($('#measure'));
mountBudget();
onChange(render);
await mountDesign();
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is a bonus */ });
