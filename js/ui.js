/* ═══════════════════════════════════════════════════════════════
   ui.js — formatting, DOM helpers, modal/sheet, toast
   ═══════════════════════════════════════════════════════════════ */

export const $  = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ───────── numbers ───────── */

const nf = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

export function rp(n) {
  const v = Math.round(Number(n) || 0);
  const sign = v < 0 ? '-' : '';
  return sign + 'Rp ' + nf.format(Math.abs(v));
}

export function rpShort(n) {
  const v = Math.abs(Math.round(Number(n) || 0));
  if (v >= 1e9) return (v / 1e9).toFixed(v >= 1e10 ? 0 : 1).replace('.', ',') + ' M';
  if (v >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace('.', ',') + ' jt';
  if (v >= 1e3) return (v / 1e3).toFixed(0) + ' rb';
  return nf.format(v);
}

/** Parse "1.500.000", "1500000", "1,5jt", "25rb" → number */
export function parseAmount(raw) {
  if (typeof raw === 'number') return Math.round(raw);
  let s = String(raw || '').trim().toLowerCase();
  if (!s) return 0;
  s = s.replace(/rp\.?\s*/g, '').replace(/\s/g, '');

  let mult = 1;
  if (/(jt|juta)$/.test(s)) { mult = 1e6; s = s.replace(/(jt|juta)$/, ''); }
  else if (/(rb|ribu|k)$/.test(s)) { mult = 1e3; s = s.replace(/(rb|ribu|k)$/, ''); }
  else if (/(m|miliar)$/.test(s)) { mult = 1e9; s = s.replace(/(m|miliar)$/, ''); }

  s = s.replace(/[^0-9,.\-]/g, '');
  if (!s) return 0;

  const hasDot = s.includes('.'), hasComma = s.includes(',');
  if (hasDot && hasComma) {
    // 1.234.567,89 → dots are thousands, comma is decimal
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (hasComma) {
    // 1,5 or 1,500
    const after = s.split(',').pop();
    s = after.length === 3 ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (hasDot) {
    // 1.500.000 (thousands) or 1.5 (decimal)
    const parts = s.split('.');
    if (parts.length > 2 || parts[parts.length - 1].length === 3) s = s.replace(/\./g, '');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? Math.round(n * mult) : 0;
}

export function pct(part, whole) {
  if (!whole) return 0;
  return Math.max(0, Math.round((part / whole) * 100));
}

/* ───────── dates ───────── */

const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const MONTHS_S = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const DAYS = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

export const todayISO = () => isoOf(new Date());

export function isoOf(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function parseISO(s) {
  const [y, m, d] = String(s || '').split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function monthKeyOf(iso) { return String(iso || '').slice(0, 7); }
export const thisMonth = () => todayISO().slice(0, 7);

export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function monthLabelShort(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_S[m - 1]} ${String(y).slice(2)}`;
}

export function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return isoOf(d).slice(0, 7);
}

export function daysInMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function fmtDate(iso) {
  const d = parseISO(iso);
  return `${d.getDate()} ${MONTHS_S[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtDateHuman(iso) {
  const d = parseISO(iso);
  const t = todayISO();
  if (iso === t) return 'Hari ini';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (iso === isoOf(y)) return 'Kemarin';
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  if (iso === isoOf(tm)) return 'Besok';
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_S[d.getMonth()]}`;
}

export function daysBetween(aISO, bISO) {
  const a = parseISO(aISO), b = parseISO(bISO);
  return Math.round((b - a) / 86400000);
}

/* ───────── misc ───────── */

export function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function debounce(fn, ms = 220) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function haptic() {
  if (navigator.vibrate) { try { navigator.vibrate(8); } catch {} }
}

/* ───────── toast ───────── */

let toastTimer;
export function toast(msg, isErr = false) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('err', !!isErr);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), isErr ? 4200 : 2400);
}

/* ───────── modal sheet ───────── */

let openSheetEl = null;

export function closeSheet() {
  if (!openSheetEl) return;
  const bg = openSheetEl;
  openSheetEl = null;
  bg.style.animation = 'fadeIn .16s reverse';
  const sh = bg.querySelector('.sheet');
  if (sh) sh.style.animation = 'slideUp .2s reverse';
  setTimeout(() => bg.remove(), 170);
  document.body.style.overflow = '';
}

/**
 * openSheet({ title, body, footer, onMount })
 * body/footer: HTML strings. Returns the .sheet element.
 */
export function openSheet({ title, body = '', footer = '', onMount, big = false }) {
  closeSheet();
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="sheet-h">
        <h3>${esc(title)}</h3>
        <button class="sheet-x" aria-label="Tutup">&times;</button>
      </div>
      <div class="sheet-b">${body}</div>
      ${footer ? `<div class="sheet-f">${footer}</div>` : ''}
    </div>`;
  $('#modalRoot').appendChild(bg);
  openSheetEl = bg;
  document.body.style.overflow = 'hidden';

  bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
  bg.querySelector('.sheet-x').addEventListener('click', closeSheet);

  if (onMount) onMount(bg.querySelector('.sheet'), bg);
  return bg.querySelector('.sheet');
}

export function confirmSheet({ title, message, confirmText = 'Hapus', danger = true }) {
  return new Promise(resolve => {
    const sheet = openSheet({
      title,
      body: `<p style="font-size:13.5px;color:var(--txt-dim);line-height:1.6">${message}</p>`,
      footer: `<button class="btn btn-ghost" data-act="no">Batal</button>
               <button class="btn ${danger ? 'btn-danger' : ''}" data-act="yes">${esc(confirmText)}</button>`,
      onMount(sh) {
        sh.querySelector('[data-act="no"]').onclick = () => { closeSheet(); resolve(false); };
        sh.querySelector('[data-act="yes"]').onclick = () => { closeSheet(); resolve(true); };
      }
    });
    void sheet;
  });
}
