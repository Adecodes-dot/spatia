/* ==========================================================================
   SPATIA — measure a wall from a photo or a video frame
   --------------------------------------------------------------------------
   UI over src/core/rectify.js: mark a rectangle on the wall, mark one thing of
   known size, then tap any two points for a real distance. When the maths
   cannot pin the answer (no focal length, head-on shot, one reference), the
   core refuses and this screen asks for a second reference — it never guesses.
   ========================================================================== */

import { focal35FromJpeg } from '../core/exif.js';
import { intrinsicsFromExif } from '../core/intrinsics.js';
import { SCALE_PRESETS, measureMm, rectify } from '../core/rectify.js';
import { commit, room } from './store.js';
import { $, esc, fmt, parseIn } from './ui.js';

const MAX_SIDE = 2000; // working resolution; plenty for tapping corners

export function mountMeasure(host) {
  host.innerHTML = `
    <h2>Measure from a photo or video</h2>
    <p class="hint">Stand back and photograph one wall with something of known size on it — a door, or an A4 sheet taped up. A video works too: pause on a clear frame.</p>
    <label class="btn file">Choose photo or video
      <input type="file" accept="image/*,video/*" class="sr">
    </label>
    <div class="m-video" hidden>
      <video controls playsinline muted></video>
      <button type="button" class="primary" data-a="frame">Measure this frame</button>
    </div>
    <div class="m-work" hidden>
      <p class="m-step" aria-live="polite"></p>
      <canvas tabindex="0" aria-label="Photo. Tap to mark points."></canvas>
      <div class="m-ref" hidden>
        <label>How long is it really?
          <select class="m-preset">
            <option value="">Type a length…</option>
            ${SCALE_PRESETS.map((p) => `<option value="${p.mm}">${esc(p.label)}</option>`).join('')}
          </select>
        </label>
        <label class="m-custom">Length<input class="m-len" placeholder="e.g. 2.1 or 210cm" autocomplete="off"></label>
        <button type="button" class="primary" data-a="scale">Set scale</button>
      </div>
      <div class="row">
        <button type="button" data-a="undo">Undo</button>
        <button type="button" data-a="reset">Start over</button>
      </div>
      <p class="error m-error" role="alert"></p>
      <div class="m-results"></div>
    </div>`;

  const canvas = $('canvas', host);
  const ctx = canvas.getContext('2d');
  const video = $('video', host);
  const base = document.createElement('canvas'); // the untouched photo
  let intrinsics = null;
  let corners = [], refs = [], pending = [], measures = [], rect = null;

  const phase = () => (corners.length < 4 ? 'corners' : !rect ? 'ref' : 'measure');

  function setImage(source, sw, sh, focal35) {
    const k = Math.min(1, MAX_SIDE / Math.max(sw, sh));
    canvas.width = base.width = Math.round(sw * k);
    canvas.height = base.height = Math.round(sh * k);
    base.getContext('2d').drawImage(source, 0, 0, base.width, base.height);
    // Points and focal length both live in this canvas's pixels, so the downscale cancels out.
    intrinsics = focal35 ? intrinsicsFromExif({ focalLengthIn35mm: focal35 }, canvas.width, canvas.height) : null;
    corners = []; refs = []; pending = []; measures = []; rect = null;
    $('.m-work', host).hidden = false;
    $('.m-error', host).textContent = '';
    draw();
  }

  $('input[type=file]', host).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    $('.m-video', host).hidden = !isVideo;
    if (isVideo) {
      $('.m-work', host).hidden = true;
      video.src = URL.createObjectURL(file);
      return;
    }
    try {
      const focal = file.type === 'image/jpeg' ? focal35FromJpeg(await file.slice(0, 262144).arrayBuffer()) : null;
      const img = new Image();
      await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = URL.createObjectURL(file); });
      setImage(img, img.naturalWidth, img.naturalHeight, focal);
      URL.revokeObjectURL(img.src);
    } catch {
      $('.m-work', host).hidden = false;
      $('.m-error', host).textContent = 'That file could not be opened as a photo. Try a JPEG or PNG.';
    }
  });

  canvas.addEventListener('click', (e) => {
    const box = canvas.getBoundingClientRect();
    const p = { x: ((e.clientX - box.left) / box.width) * canvas.width, y: ((e.clientY - box.top) / box.height) * canvas.height };
    if (phase() === 'corners') {
      corners.push(p);
      if (corners.length === 4) corners = clockwiseFromTopLeft(corners);
    } else if (pending.length < 2) {
      pending.push(p);
      if (phase() === 'measure' && pending.length === 2) {
        measures.push({ a: pending[0], b: pending[1], mm: measureMm(rect.H, pending[0], pending[1]) });
        pending = [];
      }
    }
    draw();
  });

  host.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a;
    if (a === 'frame') {
      if (!video.videoWidth) return;
      video.pause();
      setImage(video, video.videoWidth, video.videoHeight, null);
      canvas.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else if (a === 'undo') {
      if (pending.length) pending.pop();
      else if (measures.length) measures.pop();
      else if (refs.length) { refs.pop(); rect = null; }
      else corners.pop();
      draw();
    } else if (a === 'reset') {
      corners = []; refs = []; pending = []; measures = []; rect = null;
      $('.m-error', host).textContent = '';
      draw();
    } else if (a === 'scale') setScale();
  });

  $('.m-preset', host).addEventListener('change', (e) => { $('.m-custom', host).hidden = !!e.target.value; });

  function setScale() {
    const preset = Number($('.m-preset', host).value);
    const knownMm = preset || parseIn($('.m-len', host).value);
    const err = $('.m-error', host);
    if (!knownMm || knownMm <= 0) { err.textContent = 'Enter the real length, like 2.1 or 210cm.'; return; }
    refs.push({ a: pending[0], b: pending[1], knownMm });
    pending = [];
    const res = rectify({ corners, intrinsics, scaleRefs: refs, imageSize: { width: canvas.width, height: canvas.height } });
    if (res.H) { rect = res; err.textContent = ''; }
    else if (res.error === 'insufficient-references') {
      err.textContent = 'This photo is too square-on to work out its proportions from one length. Mark a second known length running the other way (one across, one up-and-down).';
    } else { refs.pop(); err.textContent = res.message; }
    draw();
  }

  host.addEventListener('change', (e) => {
    const sel = e.target.closest('.m-use');
    if (!sel || !sel.value) return;
    const r = room();
    const mm = Math.round(Number(sel.dataset.mm));
    if (sel.value === 'h') r.heightMm = mm; else r.shape[sel.value] = mm;
    commit();
    sel.value = '';
    sel.nextElementSibling.textContent = 'Applied ✓';
  });

  function draw() {
    const ph = phase();
    ctx.drawImage(base, 0, 0);
    const u = canvas.width / 400; // one "unit" of overlay size
    ctx.lineWidth = Math.max(2, u);
    ctx.font = `600 ${u * 9}px system-ui, sans-serif`;
    ctx.textBaseline = 'middle';

    const dot = (p, color, label) => {
      ctx.fillStyle = color; ctx.strokeStyle = '#fff';
      ctx.beginPath(); ctx.arc(p.x, p.y, u * 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (label) tag(label, p.x + u * 5, p.y - u * 5, color);
    };
    const tag = (text, x, y, color) => {
      const w = ctx.measureText(text).width + u * 5;
      ctx.fillStyle = color; ctx.fillRect(x, y - u * 7, w, u * 14);
      ctx.fillStyle = '#fff'; ctx.fillText(text, x + u * 2.5, y);
    };
    const line = (a, b, color, dash = []) => {
      ctx.strokeStyle = color; ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
    };
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

    if (corners.length === 4) corners.forEach((c, i) => line(c, corners[(i + 1) % 4], '#0f6b5c'));
    corners.forEach((c, i) => dot(c, '#0f6b5c', String(i + 1)));
    for (const r of refs) { line(r.a, r.b, '#c8553d', [u * 4, u * 3]); dot(r.a, '#c8553d'); dot(r.b, '#c8553d'); const m = mid(r.a, r.b); tag(fmt(r.knownMm), m.x, m.y, '#c8553d'); }
    for (const m of measures) { line(m.a, m.b, '#1d4ed8'); dot(m.a, '#1d4ed8'); dot(m.b, '#1d4ed8'); const c = mid(m.a, m.b); tag(fmt(m.mm), c.x, c.y, '#1d4ed8'); }
    if (pending.length === 2) line(pending[0], pending[1], ph === 'ref' ? '#c8553d' : '#1d4ed8', [u * 4, u * 3]);
    pending.forEach((p) => dot(p, ph === 'ref' ? '#c8553d' : '#1d4ed8'));

    $('.m-step', host).innerHTML = {
      corners: `<b>Step 1 of 3.</b> Tap the 4 corners of the wall — or of any rectangle on it, like a door. <b>${corners.length}/4</b>`,
      ref: pending.length < 2
        ? `<b>Step 2 of 3.</b> Tap both ends of something whose real size you know${refs.length ? ' — this time running the other way' : ''}. <b>${pending.length}/2</b>`
        : '<b>Step 2 of 3.</b> Now enter its real length below.',
      measure: '<b>Step 3.</b> Tap any two points on this wall to measure between them.',
    }[ph];
    $('.m-ref', host).hidden = !(ph === 'ref' && pending.length === 2);
    results();
  }

  function results() {
    const box = $('.m-results', host);
    if (!rect) { box.innerHTML = ''; return; }
    const row = (label, mm) => `<div class="m-row"><span>${esc(label)}</span><b>${esc(fmt(mm))}</b>
      <select class="m-use" data-mm="${mm}" aria-label="Use ${esc(label)} as">
        <option value="">Use as…</option><option value="w">Room width</option>
        <option value="l">Room length</option><option value="h">Ceiling height</option>
      </select><span class="ok" aria-live="polite"></span></div>`;
    const focal = rect.method === 'two-refs' ? 'two known lengths (no camera data needed)'
      : rect.focalEstimated ? 'perspective in the photo' : "the photo's camera data";
    box.innerHTML = row('Marked rectangle, width', rect.widthMm) + row('Marked rectangle, height', rect.heightMm) +
      measures.map((m, i) => row(`Measurement ${i + 1}`, m.mm)).join('') +
      `<p class="hint">Proportions worked out from ${focal}. Everything measured must lie flat on this wall. Check one length with a tape before ordering anything.</p>`;
  }
}

/** Order four taps the way rectify() wants them, whatever order they came in. */
function clockwiseFromTopLeft(pts) {
  const cx = pts.reduce((s, p) => s + p.x, 0) / 4;
  const cy = pts.reduce((s, p) => s + p.y, 0) / 4;
  // y grows downward on screen, so ascending angle is clockwise
  const ring = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const start = ring.reduce((best, p, i) => (p.x + p.y < ring[best].x + ring[best].y ? i : best), 0);
  return ring.map((_, i) => ring[(start + i) % 4]);
}
