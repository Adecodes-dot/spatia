// Step 3 — what the design costs, room by room, and getting it out of the app.
import { billOfMaterials } from '../core/cost.js';
import { FLOORS, PAINTS, STORES } from '../data/catalog.js';
import { planSvg, printScaleFor } from './plan.js';
import { commit, itemDef, state } from './store.js';
import { $, esc, money, safeHref } from './ui.js';

const bom = () => billOfMaterials(state, itemDef, { floors: FLOORS, paints: PAINTS });

/** Every currency a price in this project is quoted in. */
function currenciesInUse() {
  const used = new Set([state.currency, 'USD']);
  for (const c of state.custom) used.add(c.currency);
  for (const p of Object.values(state.prices)) used.add(p.currency);
  return [...used];
}

function linesTable(lines, editable) {
  return `<div class="table-wrap"><table>
    <thead><tr><th scope="col">Item</th><th scope="col">Size</th><th scope="col" class="num">Qty</th>
      <th scope="col" class="num">Unit price</th><th scope="col" class="num">Total</th></tr></thead>
    <tbody>${lines.map((l) => {
      const def = itemDef(l.key);
      const link = safeHref(l.url);
      const find = link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">View at ${esc(def?.store || 'store')}</a>`
        : l.unit === 'pc' ? 'Find it: ' + STORES.map((s) =>
          `<a href="${esc(s.url(l.name))}" target="_blank" rel="noopener noreferrer">${s.name}</a>`).join(' · ') : '';
      return `<tr>
        <th scope="row">${esc(l.name)}${l.estimate ? ' <span class="est">est.</span>' : ''}${editable && find ? `<small>${find}</small>` : ''}</th>
        <td>${esc(l.detail)}</td>
        <td class="num">${l.qty} ${l.unit}</td>
        <td class="num">${editable
          ? `<input class="price" type="number" min="0" step="any" data-price="${esc(l.key)}" value="${l.unitPrice == null ? '' : Math.round(l.unitPrice * 100) / 100}" aria-label="Unit price of ${esc(l.name)} in ${state.currency}">`
          : money(l.unitPrice)}</td>
        <td class="num">${money(l.total)}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
}

export function renderBudget() {
  const b = bom();
  const missing = currenciesInUse().filter((c) => !(state.rates[c] > 0));
  const rateInputs = currenciesInUse().filter((c) => c !== 'USD').map((c) =>
    `<label>1 USD in ${esc(c)}<input type="number" min="0" step="any" data-rate="${esc(c)}" value="${state.rates[c] || ''}"></label>`).join('');

  $('#v-budget').innerHTML = `
    <div class="card">
      <h2>Budget</h2>
      <div class="grid3">
        <label>Project name<input data-project value="${esc(state.name)}" autocomplete="off"></label>
        <label>Show prices in<select data-currency>${[...new Set([...Object.keys(state.rates), state.currency])].map((c) =>
          `<option ${c === state.currency ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        ${rateInputs}
      </div>
      ${missing.length ? `<p class="error" role="alert">Set an exchange rate for ${missing.map(esc).join(', ')} — lines priced in it are left out of the total until you do.</p>` : ''}
      ${rateInputs ? '<p class="hint">Exchange rates are starting points, not live. Set today\'s rate before trusting a converted total.</p>' : ''}
    </div>
    ${b.rooms.map((r) => `<div class="card">
      <h2>${esc(r.name)} <span class="sum">${money(r.total)}</span></h2>
      ${linesTable(r.lines, true)}
    </div>`).join('')}
    <div class="card total">
      <span>Estimated total</span><b>${money(b.total)}</b>
      <div class="row">
        <button type="button" class="primary" data-print>Print / save as PDF</button>
        <button type="button" data-csv>Export spreadsheet (CSV)</button>
      </div>
      <p class="hint">Prices marked <span class="est">est.</span> are rough guides, not quotes from any store. Type the price you were actually quoted into the box and the estimate is replaced.</p>
    </div>`;
}

function exportCsv() {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Room', 'Item', 'Size', 'Qty', 'Unit', `Unit price (${state.currency})`, `Total (${state.currency})`, 'Estimate?', 'Link']];
  const b = bom();
  for (const r of b.rooms) {
    for (const l of r.lines) {
      rows.push([r.name, l.name, l.detail, l.qty, l.unit, l.unitPrice?.toFixed(2), l.total?.toFixed(2), l.estimate ? 'yes' : 'no', l.url]);
    }
  }
  rows.push(['', 'TOTAL', '', '', '', '', b.total.toFixed(2), '', '']);
  // BOM so Excel reads the × and m² correctly
  const blob = new Blob(['﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${state.name.replace(/[^\w-]+/g, '-') || 'spatia'}-budget.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function printPack() {
  const b = bom();
  $('#print').innerHTML = `<h1>${esc(state.name)}</h1>
    <p>Estimated total: <b>${money(b.total)}</b> · dimensions in ${state.units === 'ft' ? 'feet and inches' : 'millimetres'}</p>` +
    state.rooms.map((room, i) => {
      const scale = printScaleFor(room);
      return `<section><h2>${esc(room.name)} — ${money(b.rooms[i].total)}</h2>
        ${planSvg(room, { printScale: scale })}
        ${linesTable(b.rooms[i].lines, false)}</section>`;
    }).join('') +
    '<p class="hint">Prices marked est. are rough guides, not quotes. Print at 100% ("actual size") for the plans to be true to their stated scale.</p>';
  window.print();
}

export function mountBudget() {
  const view = $('#v-budget');
  view.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-project]')) state.name = t.value.trim() || state.name;
    else if (t.matches('[data-currency]')) state.currency = t.value;
    else if (t.dataset.rate) { const v = Number(t.value); if (!(v > 0)) return; state.rates[t.dataset.rate] = v; }
    else if (t.dataset.price) {
      if (t.value === '') delete state.prices[t.dataset.price]; // cleared: back to the estimate
      else if (Number(t.value) >= 0) state.prices[t.dataset.price] = { price: Number(t.value), currency: state.currency };
      else return;
    } else return;
    commit();
  });
  view.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if ('csv' in t.dataset) exportCsv();
    else if ('print' in t.dataset) printPack();
  });
}
