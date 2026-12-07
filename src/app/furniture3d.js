// Furniture as simple solids, built to the piece's true width × depth × height (metres).
// Origin is the centre of the footprint on the floor; the back of a piece faces -z.
import * as THREE from 'three';

const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const shade = (color, k) => new THREE.Color(color).multiplyScalar(k);

function add(g, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
}
/** A box resting on height y. */
const box = (g, m, w, h, d, x = 0, y = 0, z = 0) => add(g, new THREE.BoxGeometry(w, h, d), m, x, y + h / 2, z);
const cyl = (g, m, rTop, rBottom, h, y = 0) => add(g, new THREE.CylinderGeometry(rTop, rBottom, h, 24), m, 0, y + h / 2, 0);

function legs(g, m, w, d, h, t = 0.05) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, m, t, h, t, sx * (w / 2 - t), 0, sz * (d / 2 - t));
}

const BUILD = {
  box(g, w, d, h, c) {
    box(g, mat(shade(c, 0.6)), w - 0.04, 0.05, d - 0.04);
    box(g, mat(c), w, h - 0.05, d, 0, 0.05);
    if (h > 1 && w > 0.6) box(g, mat(shade(c, 0.7)), 0.012, h * 0.8, 0.012, 0, h * 0.1, d / 2); // door split
  },
  sofa(g, w, d, h, c) {
    const m = mat(c), dark = mat(shade(c, 0.82));
    const arm = Math.min(0.2, w * 0.13), back = d * 0.25, seat = h * 0.5;
    box(g, dark, w, seat * 0.55, d, 0, 0.05);
    box(g, m, w - arm * 2, seat * 0.45, d - back, 0, 0.05 + seat * 0.55, back / 2);
    box(g, m, w, h - 0.05, back, 0, 0.05, -d / 2 + back / 2);
    for (const s of [-1, 1]) box(g, dark, arm, h * 0.72, d, s * (w / 2 - arm / 2), 0.05);
  },
  bed(g, w, d, h, c) {
    const white = mat('#f3f0ea');
    box(g, mat(shade(c, 0.6)), w, 0.3, d);
    box(g, white, w - 0.06, 0.22, d - 0.12, 0, 0.3, 0.03);
    box(g, mat(c), w - 0.04, 0.05, d * 0.6, 0, 0.52, d * 0.2 - 0.02); // duvet
    box(g, mat(shade(c, 0.7)), w, h, 0.08, 0, 0, -d / 2 + 0.04); // headboard
    const pillows = w > 1.3 ? [-0.24, 0.24] : [0];
    for (const p of pillows) box(g, white, Math.min(0.7, w * 0.4), 0.1, 0.4, p * w, 0.52, -d / 2 + 0.36);
  },
  table(g, w, d, h, c) {
    box(g, mat(c), w, 0.04, d, 0, h - 0.04);
    legs(g, mat(shade(c, 0.75)), w, d, h - 0.04);
  },
  chair(g, w, d, h, c) {
    const seat = Math.min(h * 0.55, 0.75);
    box(g, mat(c), w, 0.06, d * 0.9, 0, seat - 0.06, d * 0.05);
    legs(g, mat(shade(c, 0.7)), w, d, seat - 0.06, 0.035);
    box(g, mat(c), w, Math.min(h - seat, 0.5), 0.04, 0, h - Math.min(h - seat, 0.5), -d / 2 + 0.02);
  },
  rug(g, w, d, h, c) {
    box(g, mat(shade(c, 0.85), { roughness: 1 }), w, h, d);
    box(g, mat(c, { roughness: 1 }), w - 0.24, h + 0.002, d - 0.24);
  },
  lamp(g, w, d, h, c) {
    const metal = mat('#3a3a3a', { roughness: 0.4 });
    cyl(g, metal, w * 0.32, w * 0.35, 0.03);
    cyl(g, metal, 0.015, 0.015, h * 0.8);
    cyl(g, mat(c, { emissive: c, emissiveIntensity: 0.35 }), w * 0.3, w * 0.5, h * 0.2, h * 0.8);
  },
  plant(g, w, d, h, c) {
    cyl(g, mat('#b5704f'), w * 0.3, w * 0.22, h * 0.25);
    const leaf = mat(c);
    for (const [r, y, x] of [[0.42, 0.5, 0], [0.34, 0.72, 0.08], [0.26, 0.9, -0.05]]) {
      add(g, new THREE.IcosahedronGeometry(w * r, 1), leaf, w * x, h * y, 0);
    }
  },
  tv(g, w, d, h, c) {
    const unit = Math.min(0.5, h * 0.4);
    box(g, mat(c), w, unit, d);
    box(g, mat('#141414', { roughness: 0.3 }), w * 0.8, h - unit - 0.08, 0.04, 0, unit + 0.08, 0);
    box(g, mat('#141414'), w * 0.25, 0.08, d * 0.5, 0, unit, 0);
  },
};

export const SHAPES = { box: 'Cabinet / box', sofa: 'Sofa or armchair', bed: 'Bed', table: 'Table or desk', chair: 'Chair', rug: 'Rug', lamp: 'Lamp', plant: 'Plant', tv: 'TV unit' };

/** @param {{shape: string, w: number, d: number, h: number}} def sizes in mm */
export function buildFurniture(def, color) {
  const g = new THREE.Group();
  (BUILD[def.shape] || BUILD.box)(g, def.w / 1000, def.d / 1000, def.h / 1000, color);
  return g;
}
