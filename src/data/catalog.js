/* ==========================================================================
   SPATIA — starter catalog
   --------------------------------------------------------------------------
   Generic pieces at typical real-world sizes (mm). Prices are ROUGH USD
   ESTIMATES for budgeting, not quotes from any store — the budget marks them
   "est." until the user types in the price they were actually quoted.
   ========================================================================== */

export const CATEGORIES = ['Living', 'Bedroom', 'Dining', 'Kitchen', 'Office', 'Decor'];

const item = (id, cat, name, shape, w, d, h, price, color) => ({ id, cat, name, shape, w, d, h, price, currency: 'USD', color });

export const CATALOG = [
  item('sofa-3', 'Living', '3-seat sofa', 'sofa', 2200, 950, 850, 650, '#7c8a86'),
  item('sofa-2', 'Living', '2-seat sofa', 'sofa', 1600, 900, 850, 480, '#7c8a86'),
  item('armchair', 'Living', 'Armchair', 'sofa', 850, 850, 850, 280, '#b08968'),
  item('coffee-table', 'Living', 'Coffee table', 'table', 1100, 600, 420, 150, '#8a6240'),
  item('side-table', 'Living', 'Side table', 'table', 500, 500, 550, 70, '#8a6240'),
  item('tv-unit', 'Living', 'TV unit with TV', 'tv', 1600, 400, 1250, 520, '#5b4636'),
  item('bookshelf', 'Living', 'Bookshelf', 'box', 800, 300, 2000, 130, '#c9b79c'),

  item('bed-king', 'Bedroom', 'King bed', 'bed', 2000, 2150, 1100, 700, '#9aa5b1'),
  item('bed-queen', 'Bedroom', 'Queen bed', 'bed', 1600, 2100, 1100, 520, '#9aa5b1'),
  item('bed-single', 'Bedroom', 'Single bed', 'bed', 1000, 2000, 1000, 300, '#9aa5b1'),
  item('bedside', 'Bedroom', 'Bedside table', 'box', 450, 400, 550, 80, '#8a6240'),
  item('wardrobe-2', 'Bedroom', 'Wardrobe, 2-door', 'box', 1000, 600, 2000, 350, '#e8e2d6'),
  item('wardrobe-3', 'Bedroom', 'Wardrobe, 3-door', 'box', 1500, 600, 2000, 520, '#e8e2d6'),
  item('dresser', 'Bedroom', 'Dresser', 'box', 1200, 480, 800, 260, '#c9b79c'),

  item('dining-6', 'Dining', 'Dining table, 6-seat', 'table', 1800, 900, 750, 420, '#8a6240'),
  item('dining-4', 'Dining', 'Dining table, 4-seat', 'table', 1200, 800, 750, 280, '#8a6240'),
  item('dining-chair', 'Dining', 'Dining chair', 'chair', 450, 520, 900, 75, '#3f4a4d'),
  item('sideboard', 'Dining', 'Sideboard', 'box', 1600, 450, 800, 380, '#5b4636'),

  item('fridge', 'Kitchen', 'Fridge-freezer', 'box', 700, 700, 1800, 800, '#cfd4d6'),
  item('island', 'Kitchen', 'Kitchen island', 'box', 1500, 900, 900, 600, '#e8e2d6'),
  item('bar-stool', 'Kitchen', 'Bar stool', 'chair', 400, 400, 950, 60, '#3f4a4d'),

  item('desk', 'Office', 'Desk', 'table', 1400, 700, 740, 220, '#c9b79c'),
  item('office-chair', 'Office', 'Office chair', 'chair', 600, 600, 1100, 160, '#2f3a3d'),
  item('filing', 'Office', 'Filing cabinet', 'box', 450, 600, 700, 120, '#cfd4d6'),

  item('rug-l', 'Decor', 'Rug, large', 'rug', 2400, 1700, 12, 180, '#c8b8a0'),
  item('rug-s', 'Decor', 'Rug, small', 'rug', 1600, 1100, 12, 90, '#a3b1a8'),
  item('floor-lamp', 'Decor', 'Floor lamp', 'lamp', 400, 400, 1600, 85, '#e9dcc3'),
  item('plant-l', 'Decor', 'Plant, large', 'plant', 500, 500, 1400, 60, '#4f7a4a'),
  item('plant-s', 'Decor', 'Plant, small', 'plant', 350, 350, 700, 30, '#4f7a4a'),
];

/** Colours offered for any placed piece. */
export const SWATCHES = ['#7c8a86', '#b08968', '#8a6240', '#5b4636', '#e8e2d6', '#9aa5b1', '#3f4a4d', '#a34a3a', '#2f5d62', '#d9b44a'];

/** price = rough USD per m², supply only. */
export const FLOORS = [
  { id: 'floor-oak', name: 'Oak plank', color: '#c9a878', pattern: 'plank', price: 45, currency: 'USD' },
  { id: 'floor-walnut', name: 'Walnut plank', color: '#7a5639', pattern: 'plank', price: 60, currency: 'USD' },
  { id: 'floor-tile', name: 'Porcelain tile', color: '#d9d6cf', pattern: 'tile', price: 30, currency: 'USD' },
  { id: 'floor-slate', name: 'Slate tile', color: '#6b7275', pattern: 'tile', price: 55, currency: 'USD' },
  { id: 'floor-carpet', name: 'Carpet', color: '#b3aa9c', pattern: 'plain', price: 25, currency: 'USD' },
];

export const PAINTS = [
  { id: 'paint-white', name: 'Warm white', color: '#f4f0e8', price: 4, currency: 'USD' },
  { id: 'paint-sand', name: 'Sand', color: '#e3d5bd', price: 4, currency: 'USD' },
  { id: 'paint-sage', name: 'Sage', color: '#b9c4b0', price: 4, currency: 'USD' },
  { id: 'paint-sky', name: 'Pale blue', color: '#c5d5df', price: 4, currency: 'USD' },
  { id: 'paint-clay', name: 'Clay', color: '#d2a58c', price: 4, currency: 'USD' },
  { id: 'paint-ink', name: 'Deep ink', color: '#3a4a52', price: 5, currency: 'USD' },
];

/** Search links only — opens the store's own search for the piece. */
export const STORES = [
  { name: 'IKEA', url: (q) => `https://www.ikea.com/us/en/search/?q=${encodeURIComponent(q)}` },
  { name: 'Wayfair', url: (q) => `https://www.wayfair.com/keyword.php?keyword=${encodeURIComponent(q)}` },
  { name: 'Amazon', url: (q) => `https://www.amazon.com/s?k=${encodeURIComponent(q)}` },
  { name: 'Jumia', url: (q) => `https://www.jumia.com.ng/catalog/?q=${encodeURIComponent(q)}` },
];
