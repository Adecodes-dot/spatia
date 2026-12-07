/* ==========================================================================
   SPATIA — geometry core tests
   --------------------------------------------------------------------------
   The negative cases here matter as much as the positive ones. A measurement
   tool that returns a plausible wrong number is far more dangerous than one
   that refuses to answer, so several of these assert that bad input produces
   an explicit error rather than a result.
   ========================================================================== */

import { suite, assert, assertEqual, assertClose } from './tiny-test.js';
import { projectRectangle } from './camera.js';

import {
  mmToInches, inchesToMm, formatImperial, formatDual, parseLength, MM_PER_INCH,
} from '../src/core/units.js';
import {
  homographyFromPoints, applyHomography, homographyResidual,
} from '../src/core/homography.js';
import { intrinsicsFromExif } from '../src/core/intrinsics.js';
import { rectify, rectangleAspect, measureMm } from '../src/core/rectify.js';
import {
  traceOutline, area, areaSqM, perimeter, pointInPolygon, distributeClosureError,
} from '../src/core/polygon.js';
import {
  footprintsOverlap, validateLayout, validateOpening,
} from '../src/core/layout.js';

/* -------------------------------------------------------------------------
   A realistic hotel-room wall, photographed obliquely from across the room.
   ------------------------------------------------------------------------- */
const WALL = { widthMm: 3000, heightMm: 2400 };
const CAMERA = {
  ...WALL,
  focalPx: 2800,
  cx: 2000,
  cy: 1500,
  distanceMm: 5000,
  yawDeg: 25,
  pitchDeg: -12,
};
const IMAGE_SIZE = { width: 4000, height: 3000 };
const TRUE_INTRINSICS = {
  focalPx: 2800,
  principalPt: { x: 2000, y: 1500 },
  source: 'exif-35mm',
};

/* ========================================================================= */
suite('units', (t) => {
  t('inch conversion is exact', () => {
    assertEqual(MM_PER_INCH, 25.4, 'inch definition');
    assertEqual(inchesToMm(80), 2032, '80 inches');
    assertClose(mmToInches(2032), 80, 1e-12, '2032 mm back to inches');
  });

  t('formats a standard door height', () => {
    assertEqual(formatImperial(2032), "6' 8\"", 'US door leaf');
  });

  t('drops the inch part at a whole foot', () => {
    assertEqual(formatImperial(1828.8), "6'", 'exactly six feet');
  });

  t('formats sub-foot lengths without feet', () => {
    assertEqual(formatImperial(19.05), "3/4\"", 'three quarter inch');
  });

  t('dual format carries both systems', () => {
    assertEqual(formatDual(2032), "2032 mm (6' 8\")", 'dual dimension string');
  });

  t('parses the dimension strings people actually type', () => {
    assertEqual(parseLength('2032'), 2032, 'bare number is millimetres');
    assertEqual(parseLength('2032mm'), 2032, 'explicit mm');
    assertEqual(parseLength('203.2 cm'), 2032, 'centimetres');
    assertEqual(parseLength('2.032m'), 2032, 'metres');
    assertEqual(parseLength("6' 8\""), 2032, 'feet and inches');
    assertEqual(parseLength('80in'), 2032, 'inches');
    assertEqual(parseLength("5' 4 1/2\""), 1638, 'feet, inches and a fraction');
    assertEqual(parseLength("3/4\""), 19, 'bare fraction');
  });

  t('rejects nonsense instead of guessing', () => {
    assertEqual(parseLength('about six feet'), null, 'prose');
    assertEqual(parseLength(''), null, 'empty');
    assertEqual(parseLength('abc'), null, 'letters');
  });

  t('millimetre round-trip through imperial is lossless at integer mm', () => {
    for (const mm of [1, 19, 100, 914, 1981, 2032, 2400, 3000, 5486]) {
      const back = inchesToMm(mmToInches(mm));
      assertEqual(back, mm, `round-trip ${mm} mm`);
    }
  });
});

/* ========================================================================= */
suite('homography', (t) => {
  t('maps the corners it was built from', () => {
    const src = [{ x: 10, y: 20 }, { x: 300, y: 40 }, { x: 320, y: 260 }, { x: 5, y: 240 }];
    const dst = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }];
    const H = homographyFromPoints(src, dst);
    assert(H !== null, 'homography should solve');
    assert(homographyResidual(H, src, dst) < 1e-9, 'corners must map exactly');
  });

  t('refuses a degenerate quad', () => {
    const collinear = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }];
    const dst = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
    assertEqual(homographyFromPoints(collinear, dst), null, 'collinear points');
  });

  t('round-trips a point through apply', () => {
    const src = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 3 }, { x: 0, y: 3 }];
    const dst = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 30 }, { x: 0, y: 30 }];
    const H = homographyFromPoints(src, dst);
    const mapped = applyHomography(H, { x: 2, y: 1.5 });
    assertClose(mapped.x, 20, 1e-9, 'x midpoint');
    assertClose(mapped.y, 15, 1e-9, 'y midpoint');
  });
});

/* ========================================================================= */
suite('intrinsics', (t) => {
  t('derives focal pixels from a 35mm equivalent', () => {
    const k = intrinsicsFromExif({ focalLengthIn35mm: 26 }, 4032, 3024);
    assert(k !== null, 'should resolve');
    assertClose(k.focalPx, (26 * 4032) / 36, 1e-9, 'focal in pixels');
    assertEqual(k.principalPt.x, 2016, 'principal x at image centre');
  });

  t('returns null rather than inventing a focal length', () => {
    assertEqual(intrinsicsFromExif({}, 4032, 3024), null, 'empty exif');
    assertEqual(intrinsicsFromExif({ focalLengthMm: 5.1 }, 4032, 3024), null, 'no sensor size');
  });
});

/* ========================================================================= */
suite('rectify — the load-bearing maths', (t) => {
  t('recovers true wall dimensions from an oblique photo', () => {
    const corners = projectRectangle(CAMERA);
    const result = rectify({
      corners,
      intrinsics: TRUE_INTRINSICS,
      imageSize: IMAGE_SIZE,
      // The designer knows the ceiling height; that alone sets the scale.
      scaleRefs: [{ a: corners[0], b: corners[3], knownMm: WALL.heightMm }],
    });

    assert(result.H !== null, `rectify failed: ${result.message || ''}`);
    assertClose(result.widthMm, WALL.widthMm, 0.01, 'recovered wall width');
    assertClose(result.heightMm, WALL.heightMm, 0.01, 'recovered wall height');
    assert(result.residualPx < 1e-6, `residual too high: ${result.residualPx}`);
  });

  t('recovers the aspect ratio independently of scale', () => {
    const corners = projectRectangle(CAMERA);
    const aspect = rectangleAspect(corners, TRUE_INTRINSICS, IMAGE_SIZE);
    assert(aspect !== null, 'aspect should resolve');
    assertClose(aspect.aspect, WALL.widthMm / WALL.heightMm, 0.01, 'width/height ratio');
  });

  t('estimates focal length from the quad when EXIF is missing', () => {
    const corners = projectRectangle(CAMERA);
    const aspect = rectangleAspect(corners, null, IMAGE_SIZE);
    assert(aspect !== null, 'should self-estimate');
    assert(aspect.focalEstimated === true, 'should be flagged as estimated');
    assertClose(aspect.focalPx, CAMERA.focalPx, 0.02, 'estimated focal length');
  });

  t('measures a feature on the plane in real millimetres', () => {
    const corners = projectRectangle(CAMERA);
    const result = rectify({
      corners,
      intrinsics: TRUE_INTRINSICS,
      imageSize: IMAGE_SIZE,
      scaleRefs: [{ a: corners[0], b: corners[3], knownMm: WALL.heightMm }],
    });
    // The top edge of the wall should measure as the wall width.
    const measured = measureMm(result.H, corners[0], corners[1]);
    assertClose(measured, WALL.widthMm, 0.01, 'top edge measured');
  });

  t('falls back to two references for a head-on shot with no EXIF', () => {
    // Head-on: both vanishing points run to infinity, so focal length cannot
    // be recovered from the quad and the aspect ratio is genuinely unknowable.
    const corners = projectRectangle({ ...CAMERA, yawDeg: 0, pitchDeg: 0 });
    const result = rectify({
      corners,
      intrinsics: null,
      imageSize: IMAGE_SIZE,
      scaleRefs: [
        { a: corners[0], b: corners[1], knownMm: WALL.widthMm },
        { a: corners[0], b: corners[3], knownMm: WALL.heightMm },
      ],
    });

    assert(result.H !== null, `rectify failed: ${result.message || ''}`);
    assertEqual(result.method, 'two-refs', 'should take the fallback path');
    assertClose(result.widthMm, WALL.widthMm, 0.01, 'width from reference');
    assertClose(result.heightMm, WALL.heightMm, 0.01, 'height from reference');
  });

  t('REFUSES a head-on shot with no EXIF and only one reference', () => {
    // This is the dangerous case. With no focal length and one reference the
    // aspect ratio is unconstrained: any answer would be a guess stretched by
    // an unknown factor in one axis. It must error, not improvise.
    const corners = projectRectangle({ ...CAMERA, yawDeg: 0, pitchDeg: 0 });
    const result = rectify({
      corners,
      intrinsics: null,
      imageSize: IMAGE_SIZE,
      scaleRefs: [{ a: corners[0], b: corners[3], knownMm: WALL.heightMm }],
    });

    assertEqual(result.H, null, 'must not return a homography');
    assertEqual(result.error, 'insufficient-references', 'must say why');
  });

  t('refuses when given no scale reference at all', () => {
    const corners = projectRectangle(CAMERA);
    const result = rectify({ corners, intrinsics: TRUE_INTRINSICS, scaleRefs: [] });
    assertEqual(result.H, null, 'no result without scale');
    assertEqual(result.error, 'no-scale-reference', 'must say why');
  });

  t('refuses a malformed corner set', () => {
    const result = rectify({
      corners: [{ x: 0, y: 0 }, { x: 1, y: 0 }],
      scaleRefs: [{ a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, knownMm: 100 }],
    });
    assertEqual(result.error, 'bad-corners', 'three corners is not a plane');
  });

  t('stays accurate across a range of viewing angles', () => {
    for (const yawDeg of [10, 20, 35, 45, -30]) {
      for (const pitchDeg of [0, -15, 10]) {
        const corners = projectRectangle({ ...CAMERA, yawDeg, pitchDeg });
        const result = rectify({
          corners,
          intrinsics: TRUE_INTRINSICS,
          imageSize: IMAGE_SIZE,
          scaleRefs: [{ a: corners[0], b: corners[3], knownMm: WALL.heightMm }],
        });
        assert(result.H !== null, `failed at yaw ${yawDeg} pitch ${pitchDeg}`);
        assertClose(
          result.widthMm, WALL.widthMm, 0.01,
          `width at yaw ${yawDeg} pitch ${pitchDeg}`
        );
      }
    }
  });
});

/* ========================================================================= */
suite('polygon', (t) => {
  const rectangleWalls = [
    { lengthMm: 4000, turnDeg: 0 },
    { lengthMm: 3000, turnDeg: 90 },
    { lengthMm: 4000, turnDeg: 90 },
    { lengthMm: 3000, turnDeg: 90 },
  ];

  t('traces a closed rectangular room', () => {
    const outline = traceOutline(rectangleWalls);
    assert(outline.closed, `room should close, gap was ${outline.closureGapMm}`);
    assertEqual(outline.points.length, 4, 'four corners');
    assertClose(area(outline.points), 4000 * 3000, 1e-6, 'floor area in sq mm');
    assertClose(areaSqM(outline.points), 12, 1e-6, 'floor area in sq m');
    assertClose(perimeter(outline.points), 14000, 1e-6, 'perimeter');
  });

  t('snaps near-square corners', () => {
    const wonky = rectangleWalls.map((w, i) => (i === 0 ? w : { ...w, turnDeg: 87.5 }));
    const outline = traceOutline(wonky, { snapSquare: true });
    assertEqual(outline.snapped, 3, 'three corners pulled square');
    assert(outline.closed, 'snapping should close the room');
  });

  t('reports a room that does not close instead of hiding it', () => {
    const broken = [...rectangleWalls];
    broken[2] = { lengthMm: 3600, turnDeg: 90 }; // 400 mm short
    const outline = traceOutline(broken);
    assert(!outline.closed, 'must be flagged as open');
    assertClose(outline.closureGapMm, 400, 0.01, 'gap size is diagnostic');
  });

  t('refuses to smear away a large closure error', () => {
    const result = distributeClosureError([{ x: 0, y: 0 }, { x: 100, y: 0 }], 400);
    assertEqual(result.applied, false, 'should not adjust');
    assertEqual(result.reason, 'gap-too-large', 'and should say why');
  });

  t('locates points inside and outside the room', () => {
    const outline = traceOutline(rectangleWalls).points;
    assert(pointInPolygon({ x: 2000, y: 1500 }, outline), 'centre is inside');
    assert(!pointInPolygon({ x: 9000, y: 1500 }, outline), 'far point is outside');
  });
});

/* ========================================================================= */
suite('layout', (t) => {
  const bed = {
    id: 'bed', centreMm: { x: 1500, y: 1000 },
    widthMm: 1600, depthMm: 2000, rotationDeg: 0,
  };

  t('detects two pieces occupying the same floor', () => {
    const nightstand = {
      id: 'nightstand', centreMm: { x: 1600, y: 1100 },
      widthMm: 450, depthMm: 400, rotationDeg: 0,
    };
    assert(footprintsOverlap(bed, nightstand), 'these clearly collide');
    const issues = validateLayout([bed, nightstand], null);
    assert(issues.some((i) => i.kind === 'overlap' && i.severity === 'error'), 'overlap reported');
  });

  t('leaves well-separated pieces alone', () => {
    const desk = {
      id: 'desk', centreMm: { x: 5000, y: 5000 },
      widthMm: 1200, depthMm: 600, rotationDeg: 0,
    };
    assert(!footprintsOverlap(bed, desk), 'these do not collide');
    const issues = validateLayout([bed, desk], null);
    assertEqual(issues.length, 0, 'nothing to report');
  });

  t('accounts for rotation when checking collisions', () => {
    const rotated = {
      id: 'rotated', centreMm: { x: 2600, y: 1000 },
      widthMm: 2000, depthMm: 400, rotationDeg: 90,
    };
    // Rotated 90 degrees its long axis runs vertically, clearing the bed edge.
    assert(!footprintsOverlap(bed, rotated), 'rotation must be respected');
  });

  t('warns about a walkway too narrow to use', () => {
    const wardrobe = {
      id: 'wardrobe', centreMm: { x: 1500, y: 2400 },
      widthMm: 1200, depthMm: 600, rotationDeg: 0,
    };
    const issues = validateLayout([bed, wardrobe], null);
    assert(
      issues.some((i) => i.kind === 'clearance' && i.severity === 'warning'),
      'tight gap should warn, not error'
    );
  });

  t('flags a piece pushed outside the room', () => {
    const outline = traceOutline([
      { lengthMm: 4000, turnDeg: 0 }, { lengthMm: 3000, turnDeg: 90 },
      { lengthMm: 4000, turnDeg: 90 }, { lengthMm: 3000, turnDeg: 90 },
    ]).points;
    const stray = {
      id: 'stray', centreMm: { x: 3900, y: 1500 },
      widthMm: 1200, depthMm: 600, rotationDeg: 0,
    };
    const issues = validateLayout([stray], outline);
    assert(issues.some((i) => i.kind === 'outside-room'), 'must be caught');
  });

  t('validates openings against their wall', () => {
    assertEqual(validateOpening(
      { offsetMm: 500, widthMm: 900, heightMm: 2032, sillMm: 0 }, 4000, 2400
    ).length, 0, 'a normal door is fine');

    assert(validateOpening(
      { offsetMm: 3500, widthMm: 900, heightMm: 2032, sillMm: 0 }, 4000, 2400
    ).length > 0, 'door running off the wall end is caught');

    assert(validateOpening(
      { offsetMm: 500, widthMm: 900, heightMm: 2200, sillMm: 400 }, 4000, 2400
    ).length > 0, 'opening taller than the ceiling is caught');
  });
});

/* -------------------------------------------------------------------------
   App-level core: room shapes, costing, EXIF focal, store-page parsing.
   ------------------------------------------------------------------------- */
import { outlineFromShape, wallsOf, wallAreaSqM } from '../src/core/room.js';
import { convert, billOfMaterials } from '../src/core/cost.js';
import { focal35FromJpeg } from '../src/core/exif.js';
import { parseProduct, safeUrl } from '../api/product.js';

suite('room', (t) => {
  t('rectangle and L outlines have the right area and walls', () => {
    const rect = outlineFromShape({ type: 'rect', w: 4000, l: 3000 });
    assertClose(areaSqM(rect), 12, 1e-9, 'rectangle area');
    assertEqual(wallsOf(rect).map((w) => w.lengthMm).join(), '4000,3000,4000,3000', 'wall lengths in order');

    const L = outlineFromShape({ type: 'L', w: 4000, l: 3000, nw: 1000, nl: 1000 });
    assertClose(areaSqM(L), 11, 1e-9, 'L area is the rectangle less the notch');
    assertEqual(wallsOf(L).length, 6, 'an L has six walls');
    assertEqual(wallsOf(L)[5].label, 'F', 'walls are lettered');
  });

  t('wall area subtracts openings', () => {
    const rect = outlineFromShape({ type: 'rect', w: 4000, l: 3000 });
    assertClose(wallAreaSqM(rect, 2500, [{ widthMm: 900, heightMm: 2000 }]), 35 - 1.8, 1e-9);
  });
});

suite('cost', (t) => {
  const rates = { USD: 1, NGN: 1500 };

  t('converts through USD and refuses a missing rate', () => {
    assertEqual(convert(10, 'USD', 'NGN', rates), 15000);
    assertEqual(convert(15000, 'NGN', 'USD', rates), 10);
    assertEqual(convert(10, 'USD', 'XXX', rates), null, 'no rate, no number');
  });

  t('bill of materials merges quantities, prices finishes, honours overrides', () => {
    const defs = { sofa: { id: 'sofa', name: 'Sofa', w: 2000, d: 900, h: 800, price: 100, currency: 'USD' } };
    const finishes = {
      floors: [{ id: 'f', name: 'Oak', price: 10, currency: 'USD' }],
      paints: [{ id: 'p', name: 'White', price: 2, currency: 'USD' }],
    };
    const project = {
      currency: 'NGN', rates, prices: {},
      rooms: [{
        id: 'r', name: 'Room', shape: { type: 'rect', w: 4000, l: 3000 }, heightMm: 2500,
        openings: [
          { wall: 0, offsetMm: 500, widthMm: 900, heightMm: 2000, sillMm: 0 },
          { wall: 0, offsetMm: 3800, widthMm: 900, heightMm: 2000, sillMm: 0 }, // runs off the wall: ignored
        ],
        floor: 'f', paint: 'p',
        items: [{ cat: 'sofa' }, { cat: 'sofa' }, { cat: 'gone' }],
      }],
    };
    const bom = billOfMaterials(project, (id) => defs[id], finishes);
    const [sofa, floor, paint] = bom.rooms[0].lines;
    assertEqual(sofa.qty, 2, 'two sofas, one line');
    assertEqual(sofa.total, 2 * 100 * 1500);
    assert(sofa.estimate, 'catalog price is flagged as an estimate');
    assertEqual(floor.total, 12 * 10 * 1500, 'flooring priced on floor area');
    assertEqual(paint.total, 33.2 * 2 * 1500, 'paint priced on wall area less openings');
    assertEqual(bom.total, sofa.total + floor.total + paint.total);

    project.prices.sofa = { price: 200000, currency: 'NGN' };
    const again = billOfMaterials(project, (id) => defs[id], finishes).rooms[0].lines[0];
    assertEqual(again.total, 400000, 'a typed-in price replaces the estimate');
    assert(!again.estimate, 'and is no longer an estimate');
  });
});

suite('exif', (t) => {
  /** Smallest JPEG that carries FocalLengthIn35mmFilm. */
  const jpegWithFocal = (focal, le) => {
    const v = new DataView(new ArrayBuffer(60));
    v.setUint16(0, 0xffd8); v.setUint16(2, 0xffe1); v.setUint16(4, 54);
    v.setUint32(6, 0x45786966); // "Exif", then two zero bytes
    const T = 12;
    v.setUint16(T, le ? 0x4949 : 0x4d4d); v.setUint16(T + 2, 42, le); v.setUint32(T + 4, 8, le);
    v.setUint16(T + 8, 1, le); // IFD0: one entry -> Exif IFD at 26
    v.setUint16(T + 10, 0x8769, le); v.setUint16(T + 12, 4, le); v.setUint32(T + 14, 1, le); v.setUint32(T + 18, 26, le);
    v.setUint16(T + 26, 1, le); // Exif IFD: one entry
    v.setUint16(T + 28, 0xa405, le); v.setUint16(T + 30, 3, le); v.setUint32(T + 32, 1, le); v.setUint16(T + 36, focal, le);
    return v.buffer;
  };

  t('reads 35mm focal length in either byte order', () => {
    assertEqual(focal35FromJpeg(jpegWithFocal(26, true)), 26);
    assertEqual(focal35FromJpeg(jpegWithFocal(24, false)), 24);
  });

  t('returns null rather than a default', () => {
    assertEqual(focal35FromJpeg(new ArrayBuffer(8)), null, 'not a JPEG');
    assertEqual(focal35FromJpeg(jpegWithFocal(0, true)), null, 'zero means unknown');
  });

  t('portrait photos scale focal by the long side', () => {
    assertEqual(intrinsicsFromExif({ focalLengthIn35mm: 27 }, 3000, 4000).focalPx, 3000);
  });
});

suite('store page parsing', (t) => {
  const page = `<html><head><meta property="og:image" content="/img/fallback.jpg">
    <script type="application/ld+json">{"@graph":[{"@type":"BreadcrumbList"},
    {"@type":"Product","name":"OAK &amp; LINEN Sofa","image":["https://cdn.example.com/a.jpg"],
     "brand":{"name":"Acme"},"width":{"value":220,"unitCode":"CMT"},
     "offers":{"@type":"Offer","price":"649.00","priceCurrency":"USD"}}]}</script></head></html>`;

  t('reads name, price, image and size from schema.org data', () => {
    const p = parseProduct(page, 'https://www.example.com/p/sofa');
    assertEqual(p.name, 'OAK & LINEN Sofa');
    assertEqual(p.price, 649);
    assertEqual(p.currency, 'USD');
    assertEqual(p.image, 'https://cdn.example.com/a.jpg');
    assertEqual(p.w, 2200, 'centimetres become millimetres');
    assertEqual(p.d, null, 'a size the page does not state stays unknown');
    assertEqual(p.store, 'example.com');
  });

  t('a page with no product data yields no name', () => {
    assertEqual(parseProduct('<html></html>', 'https://example.com/').name, null);
    const category = '<meta property="og:title" content="Sofas"><meta property="og:image" content="undefined">';
    assertEqual(parseProduct(category, 'https://example.com/sofas').name, null, 'a title without a price is not a product');
  });

  t('reads sizes written as text, and refuses a size with no unit', () => {
    const ld = (extra) => `<script type="application/ld+json">{"@type":"Product","name":"S",${extra}}</script>`;
    const p = parseProduct(ld('"width":"81 1/2 \\"","depth":"95 cm","height":"85","image":[{"@type":"ImageObject","contentUrl":"https://cdn.example.com/s.jpg"}]'), 'https://example.com/p');
    assertEqual(p.w, 2070, 'inches with a fraction');
    assertEqual(p.d, 950);
    assertEqual(p.h, null, 'a bare number has no unit, so it is not used');
    assertEqual(p.image, 'https://cdn.example.com/s.jpg', 'ImageObject contentUrl');
    assertEqual(parseProduct(ld('"image":[{}]'), 'https://example.com/p').image, null, 'no image is null, not a made-up link');
  });

  t('refuses non-public addresses', () => {
    for (const bad of ['http://localhost/x', 'http://192.168.1.1/', 'http://10.0.0.5/', 'file:///etc/passwd', 'http://[::1]/', 'nonsense']) {
      let threw = false;
      try { safeUrl(bad); } catch { threw = true; }
      assert(threw, `${bad} must be refused`);
    }
    assertEqual(safeUrl('https://www.ikea.com/p/x'), 'https://www.ikea.com/p/x');
  });
});
