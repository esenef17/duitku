/* ═══════════════════════════════════════════════════════════════
   icons.js — inline SVG icon set (stroke, 1.6, 24×24 grid)
   ═══════════════════════════════════════════════════════════════ */

const P = {
  home: '<path d="M3.5 10.6 12 3.5l8.5 7.1V20a1 1 0 0 1-1 1h-5v-6.5h-5V21h-5a1 1 0 0 1-1-1z"/>',
  list: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>',
  receipt: '<path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9.5 8.5h5M9.5 12.5h5"/>',
  more: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  left: '<path d="m14.5 18-6-6 6-6"/>',
  right: '<path d="m9.5 18 6-6-6-6"/>',
  down: '<path d="m6 9.5 6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m20 6.5-11 11-5-5"/>',
  upRight: '<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>',
  downLeft: '<path d="M17 7 7 17"/><path d="M15.5 17H7V8.5"/>',
  wallet: '<path d="M3.5 8.5A2 2 0 0 1 5.5 6.5H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z"/><path d="M3.5 9.5h17"/><circle cx="16" cy="13.5" r="1.2" fill="currentColor" stroke="none"/>',
  calendar: '<rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M8 3.5v4M16 3.5v4M3.5 10.5h17"/>',
  download: '<path d="M12 3.5v12"/><path d="m8 11.5 4 4 4-4"/><path d="M4.5 20.5h15"/>',
  upload: '<path d="M12 20.5v-12"/><path d="m8 12.5 4-4 4 4"/><path d="M4.5 3.5h15"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="17" r="2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/>',
  moon: '<path d="M20.5 13.3A8.6 8.6 0 1 1 10.7 3.5a6.7 6.7 0 0 0 9.8 9.8z"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.8h5V7"/><path d="M6.5 7 7.6 20.5h8.8L17.5 7"/>',
  pencil: '<path d="M4 20h4.2L20 8.2 15.8 4 4 15.8z"/><path d="m14.2 5.6 4.2 4.2"/>',
  tag: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7z"/><circle cx="8" cy="8" r="1.5"/>',
  filter: '<path d="M4 6.5h16M7 12h10M10 17.5h4"/>',
  external: '<path d="M14 4.5h5.5V10"/><path d="M19.5 4.5 11 13"/><path d="M9.5 5.5H5.5a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4"/>',
  alert: '<path d="M12 3.8 2.8 20.2h18.4z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="8" r=".9" fill="currentColor" stroke="none"/>',
  link: '<path d="M10 13.5a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 1 0-5.7-5.7l-1.4 1.4"/><path d="M14 10.5a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 1 0 5.7 5.7l1.4-1.4"/>',
  utensils: '<path d="M6.5 3.5v6a2 2 0 0 0 4 0v-6"/><path d="M8.5 9.5v11"/><path d="M17 3.5c-1.6 1.6-2.2 3.2-2.2 5.2 0 1.8.7 2.8 2.2 3.2v8.6"/>',
  car: '<path d="M4 16.5v-3l1.8-4.6a2 2 0 0 1 1.9-1.3h8.6a2 2 0 0 1 1.9 1.3L20 13.5v3"/><path d="M3.5 16.5h17"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/>',
  bag: '<path d="M5.5 8h13l1 12.5h-15z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  heart: '<path d="M12 20.2s-7.5-4.6-7.5-9.4A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.8c0 4.8-7.5 9.4-7.5 9.4z"/>',
  film: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="M8 5.5v13M16 5.5v13M3.5 12h17"/>',
  video: '<rect x="3.5" y="6.5" width="11" height="11" rx="2"/><path d="m14.5 11 6-3.2v8.4l-6-3.2z"/>',
  box: '<path d="M12 3.5 20.5 8v8L12 20.5 3.5 16V8z"/><path d="M3.5 8 12 12.5 20.5 8M12 12.5v8"/>',
  briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2"/><path d="M3.5 12.5h17"/>',
  handshake: '<path d="m8 12 3-3 3 3"/><path d="M3.5 10.5 7 7h4l1 1 1-1h4l3.5 3.5-4 4-1.5-1.5-3 3-3-3L7.5 14.5z"/>',
  coffee: '<path d="M5 8h11v6.5a4.5 4.5 0 0 1-4.5 4.5H9.5A4.5 4.5 0 0 1 5 14.5z"/><path d="M16 10h1.8a2.7 2.7 0 0 1 0 5.4H16"/><path d="M4 21h14"/>',
  book: '<path d="M4.5 4.5h6.5v15H4.5z"/><path d="M13 4.5h6.5v15H13z"/>',
  plane: '<path d="m3.5 12 17-7-4.5 7 4.5 7z"/><path d="M3.5 12h9"/>',
  gift: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8"/><path d="M12 8.5v12"/><path d="M12 8.5S9.5 3.5 7.5 5.5 12 8.5 12 8.5zM12 8.5s2.5-5 4.5-3-4.5 3-4.5 3z"/>',
  dumbbell: '<path d="M6.5 8v8M4 10v4M17.5 8v8M20 10v4M6.5 12h11"/>',
  wifi: '<path d="M4 9.5a12 12 0 0 1 16 0"/><path d="M7 13a8 8 0 0 1 10 0"/><path d="M10 16.4a4 4 0 0 1 4 0"/><circle cx="12" cy="19.5" r=".9" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M13.5 2.5 4.5 13.5h6l-1 8 9-11h-6z"/>',
  shield: '<path d="M12 3.5 19.5 6v6c0 4.4-3 7.6-7.5 9-4.5-1.4-7.5-4.6-7.5-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  chevronTiny: '<path d="m9 6 6 6-6 6"/>',
  chart: '<path d="M4 20V9M10 20V4M16 20v-7M22 20H2"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  undo: '<path d="M4 9h9a5.5 5.5 0 0 1 0 11H8"/><path d="m7.5 5.5-3.5 3.5 3.5 3.5"/>',
  eye: '<path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 6.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v8.5A1.5 1.5 0 0 0 5 15h1.5"/>',
  landmark: '<path d="M3.5 9.5 12 4l8.5 5.5"/><path d="M5.5 20.5h13"/><path d="M7 12v6M12 12v6M17 12v6"/><path d="M3.5 20.5h17"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>',
  card: '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5"/><path d="M2.5 10h19"/><path d="M6 14.5h3"/>',
  transfer: '<path d="M4 8.5h13"/><path d="m13.5 5 3.5 3.5-3.5 3.5"/><path d="M20 15.5H7"/><path d="m10.5 12-3.5 3.5 3.5 3.5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><path d="M16 5.4a3.2 3.2 0 0 1 0 6.2"/><path d="M17.5 15.4c2 .6 3.4 2.3 3.4 4.6"/>',
  repeat: '<path d="M4 9.5a4.5 4.5 0 0 1 4.5-4.5H19"/><path d="m16 2.5 3 3-3 3"/><path d="M20 14.5a4.5 4.5 0 0 1-4.5 4.5H5"/><path d="m8 21.5-3-3 3-3"/>',
  coins: '<ellipse cx="9" cy="7" rx="5.5" ry="2.6"/><path d="M3.5 7v4c0 1.4 2.5 2.6 5.5 2.6s5.5-1.2 5.5-2.6V7"/><path d="M3.5 11v4c0 1.4 2.5 2.6 5.5 2.6 1 0 2-.15 2.8-.4"/><path d="M14.5 12.5c3 0 5.5 1.1 5.5 2.5s-2.5 2.5-5.5 2.5-5.5-1.1-5.5-2.5"/><path d="M20 15v3.5c0 1.4-2.5 2.5-5.5 2.5"/>',
  arrowUp: '<path d="M12 19V5"/><path d="m6.5 10.5 5.5-5.5 5.5 5.5"/>',
  arrowDown: '<path d="M12 5v14"/><path d="m6.5 13.5 5.5 5.5 5.5-5.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1h.2a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
};

export function icon(name, size = 20, cls = '') {
  const d = P[name];
  if (!d) return '';
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.6"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

/* category → icon key, matched on the category name */
const MAP = [
  [/makan|minum|kopi|food|resto|kafe/i, 'utensils'],
  [/transport|bensin|ojek|parkir|tol|bengkel/i, 'car'],
  [/belanja|shopping|grocer|beli/i, 'bag'],
  [/tagihan|listrik|air|internet|pulsa|langganan/i, 'receipt'],
  [/rumah|kos|sewa|home|kamar/i, 'home'],
  [/sehat|obat|dokter|klinik|gym|olahraga/i, 'heart'],
  [/hiburan|nonton|film|game|musik|liburan|jalan/i, 'film'],
  [/produksi|kamera|alat|gear|studio|shoot/i, 'video'],
  [/gaji|salary|payroll|upah/i, 'briefcase'],
  [/klien|client|proyek|project|fee|jasa/i, 'handshake'],
  [/jual|sales|penjualan|dagang/i, 'tag'],
  [/hadiah|gift|bonus|thr/i, 'gift'],
  [/listrik|token|pln/i, 'bolt'],
  [/air|pdam/i, 'wifi'],
  [/buku|kursus|pendidikan|sekolah/i, 'book'],
  [/pesawat|tiket|travel/i, 'plane'],
  [/pajak|asuransi|admin|biaya/i, 'shield'],
  [/lain|other|misc/i, 'box'],
];

export function categoryIcon(cat, size = 20) {
  if (cat && cat.icon && P[cat.icon]) return icon(cat.icon, size);
  const name = (cat && cat.name) || '';
  for (const [re, key] of MAP) if (re.test(name)) return icon(key, size);
  return icon('box', size);
}

export function guessIcon(name) {
  for (const [re, key] of MAP) if (re.test(name || '')) return key;
  return 'box';
}

export const ICON_KEYS = ['utensils','car','bag','receipt','home','heart','film','video','box','briefcase','handshake','tag','coffee','book','plane','gift','dumbbell','wifi','bolt','shield','wallet','card','landmark','phone','users','coins','chart','clock'];

export const has = name => !!P[name];
