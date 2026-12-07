/* ==========================================================================
   SPATIA — 3D room
   --------------------------------------------------------------------------
   1 unit = 1 metre. Plan (x, y) maps to world (x, 0, y), so the 3D view seen
   from above matches the 2D plan exactly. Walls are single-sided and face
   inward, which gives the dolls-house effect for free: the walls nearest the
   camera are simply not drawn.
   ========================================================================== */

import * as THREE from 'three';
import { OrbitControls } from '../../vendor/OrbitControls.js';
import { bounds } from '../core/polygon.js';
import { outlineFromShape, usableOpenings, wallsOf } from '../core/room.js';
import { FLOORS, PAINTS } from '../data/catalog.js';
import { buildFurniture } from './furniture3d.js';
import { itemDef } from './store.js';

const SNAP = 0.05; // metres

/**
 * @param {HTMLElement} host
 * @param {{onSelect: (id: string|null) => void, onMove: (id: string, xMm: number, yMm: number) => void}} handlers
 */
export function create3D(host, { onSelect, onMove }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const el = renderer.domElement;
  el.setAttribute('aria-label', '3D view of the room. Drag to orbit, pinch or scroll to zoom, drag a piece to move it.');
  host.appendChild(el);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e9ece9');
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 300);
  const controls = new OrbitControls(camera, el);
  controls.maxPolarAngle = Math.PI / 2 - 0.04; // never under the floor

  scene.add(new THREE.HemisphereLight('#ffffff', '#b9b2a4', 1.25));
  const sun = new THREE.DirectionalLight('#fff7e8', 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const roomGroup = new THREE.Group();
  const itemGroup = new THREE.Group();
  const helpers = new THREE.Group();
  scene.add(roomGroup, itemGroup, helpers);

  let frame = 0;
  const draw = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; renderer.render(scene, camera); });
  };
  controls.addEventListener('change', draw);

  new ResizeObserver(() => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }).observe(host);

  const clear = (group) => {
    group.traverse((o) => { o.geometry?.dispose(); if (o.material && !o.material.map) o.material.dispose(); });
    group.clear();
  };

  let viewKey = '';

  function setRoom(room, selectedId, badIds) {
    clear(roomGroup); clear(itemGroup); clear(helpers);
    const outlineMm = outlineFromShape(room.shape);
    const H = room.heightMm / 1000;

    const floorDef = FLOORS.find((f) => f.id === room.floor) || FLOORS[0];
    const floor = new THREE.Mesh(
      new THREE.ShapeGeometry(new THREE.Shape(outlineMm.map((p) => new THREE.Vector2(p.x / 1000, p.y / 1000)))),
      floorMaterial(floorDef));
    floor.rotation.x = Math.PI / 2; // shape (x, y) -> world (x, 0, y)
    floor.receiveShadow = true;
    roomGroup.add(floor);

    const paint = PAINTS.find((p) => p.id === room.paint) || PAINTS[0];
    const wallMat = new THREE.MeshStandardMaterial({ color: paint.color, roughness: 0.95 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#bfe0ee', transparent: true, opacity: 0.35, roughness: 0.1 });
    const openings = usableOpenings(room);

    wallsOf(outlineMm).forEach((w, i) => {
      const L = w.lengthMm / 1000;
      const mine = openings.filter((o) => o.wall === i);
      // Wall face in its own plane: x along the wall, y up. Doors notch the
      // bottom edge (a hole touching the edge would not triangulate); windows are holes.
      const face = new THREE.Shape();
      face.moveTo(0, 0);
      for (const o of mine.filter((d) => d.sillMm <= 0)) {
        const x0 = o.offsetMm / 1000, x1 = (o.offsetMm + o.widthMm) / 1000, top = o.heightMm / 1000;
        face.lineTo(x0, 0); face.lineTo(x0, top); face.lineTo(x1, top); face.lineTo(x1, 0);
      }
      face.lineTo(L, 0); face.lineTo(L, H); face.lineTo(0, H); face.closePath();

      const wall = new THREE.Mesh(undefined, wallMat);
      for (const o of mine.filter((d) => d.sillMm > 0)) {
        const x0 = o.offsetMm / 1000, y0 = o.sillMm / 1000, ww = o.widthMm / 1000, hh = o.heightMm / 1000;
        const hole = new THREE.Path();
        hole.moveTo(x0, y0); hole.lineTo(x0 + ww, y0); hole.lineTo(x0 + ww, y0 + hh); hole.lineTo(x0, y0 + hh); hole.closePath();
        face.holes.push(hole);
        const glass = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), glassMat);
        glass.position.set(x0 + ww / 2, y0 + hh / 2, 0);
        wall.add(glass);
      }
      wall.geometry = new THREE.ShapeGeometry(face);
      wall.position.set(w.a.x / 1000, 0, w.a.y / 1000);
      // Turns local +x onto the wall direction; local +z then points into the room.
      wall.rotation.y = -Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
      wall.receiveShadow = true;
      roomGroup.add(wall);
    });

    for (const it of room.items) {
      const def = itemDef(it.cat);
      if (!def) continue;
      const g = buildFurniture(def, it.color || def.color);
      g.position.set(it.x / 1000, 0, it.y / 1000);
      g.rotation.y = (-it.rot * Math.PI) / 180;
      g.userData.id = it.id;
      itemGroup.add(g);
      const bad = badIds.includes(it.id);
      if (bad || it.id === selectedId) helpers.add(new THREE.BoxHelper(g, bad ? 0xc8553d : 0x0f6b5c));
    }

    const b = bounds(outlineMm);
    const cx = (b.minX + b.maxX) / 2000, cz = (b.minY + b.maxY) / 2000;
    const r = Math.max(b.widthMm, b.depthMm, room.heightMm) / 1000;
    sun.position.set(cx + r * 0.8, r * 2.2, cz + r * 0.5);
    sun.target.position.set(cx, 0, cz);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.1, far: r * 6 });
    sun.shadow.camera.updateProjectionMatrix();

    // Re-frame only when the room itself changed, not on every furniture move.
    const key = room.id + JSON.stringify(room.shape) + room.heightMm;
    if (key !== viewKey) {
      viewKey = key;
      controls.target.set(cx, H * 0.25, cz);
      // A portrait phone sees a narrower slice, so stand further back to keep the whole room in view.
      const back = Math.min(2, Math.max(1, host.clientHeight / (host.clientWidth || 1)));
      camera.position.set(cx + r * 0.62 * back, H * 0.25 + r * 0.95 * back, cz + r * 1.12 * back);
      controls.minDistance = 0.8;
      controls.maxDistance = r * 6;
      controls.update();
    }
    draw();
  }

  /* ---- picking and dragging furniture across the floor ---- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();
  let drag = null;
  let downAt = null;

  const aim = (e) => {
    const box = el.getBoundingClientRect();
    ndc.set(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  };

  // Capture phase: runs before OrbitControls, so grabbing a piece does not also spin the room.
  el.addEventListener('pointerdown', (e) => {
    downAt = { x: e.clientX, y: e.clientY };
    aim(e);
    const first = ray.intersectObjects(itemGroup.children, true)[0];
    if (!first || !ray.ray.intersectPlane(floorPlane, hit)) return;
    let g = first.object;
    while (g.parent !== itemGroup) g = g.parent;
    drag = { g, ox: g.position.x - hit.x, oz: g.position.z - hit.z, moved: false, helper: new THREE.BoxHelper(g, 0x0f6b5c) };
    clear(helpers);
    helpers.add(drag.helper);
    controls.enabled = false;
    el.setPointerCapture(e.pointerId);
    draw();
  }, { capture: true });

  el.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4 && !drag.moved) return;
    aim(e);
    if (!ray.ray.intersectPlane(floorPlane, hit)) return;
    drag.moved = true;
    drag.g.position.x = Math.round((hit.x + drag.ox) / SNAP) * SNAP;
    drag.g.position.z = Math.round((hit.z + drag.oz) / SNAP) * SNAP;
    drag.helper.update();
    draw();
  });

  const release = (e) => {
    if (drag) {
      const { g, moved } = drag;
      drag = null;
      controls.enabled = true;
      if (moved) onMove(g.userData.id, Math.round(g.position.x * 1000), Math.round(g.position.z * 1000));
      else onSelect(g.userData.id);
    } else if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4) {
      onSelect(null); // a tap on empty space deselects; a drag was an orbit
    }
    downAt = null;
  };
  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);

  return { setRoom };
}

const textures = new Map();

/** Floor finish as a 1 m × 1 m repeating texture (shape UVs are already in metres). */
function floorMaterial(def) {
  if (!textures.has(def.id)) {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = def.color;
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(0,0,0,.22)';
    g.lineWidth = 3;
    g.beginPath();
    if (def.pattern === 'plank') {
      for (let row = 0; row < 4; row++) {
        const y = row * 128;
        g.moveTo(0, y); g.lineTo(512, y);
        const joint = row % 2 ? 140 : 396; // stagger the board ends
        g.moveTo(joint, y); g.lineTo(joint, y + 128);
      }
    } else if (def.pattern === 'tile') {
      for (const p of [0, 256]) { g.moveTo(0, p); g.lineTo(512, p); g.moveTo(p, 0); g.lineTo(p, 512); }
    }
    g.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    textures.set(def.id, tex);
  }
  return new THREE.MeshStandardMaterial({ map: textures.get(def.id), side: THREE.DoubleSide, roughness: 0.8 });
}
