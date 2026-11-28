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

  if (!/^-?\d+(?:[.,]\d+)*$/.test(s)) return 0;

  const hasDot = s.includes('.'), hasComma = s.includes(',');
  if (hasDot && hasComma) {
    // 1.234.567,89 → dots are thousands, comma is decimal
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      if (!/^-?\d{1,3}(?:\.\d{3})*,\d+$/.test(s)) return 0;
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      if (!/^-?\d{1,3}(?:,\d{3})*\.\d+$/.test(s)) return 0;
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    // 1,5 or 1,500
    if (s.split(',').length > 2 && !/^-?\d{1,3}(?:,\d{3})+$/.test(s)) return 0;
    const after = s.split(',').pop();
    s = after.length === 3 ? s.replace(/,/g, '') : s.replace(',', '.');
  } else if (hasDot) {
    // 1.500.000 (thousands) or 1.5 (decimal)
    const parts = s.split('.');
    if (parts.length > 2 && !/^-?\d{1,3}(?:\.\d{3})+$/.test(s)) return 0;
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
let previousFocus = null;

export function closeSheet({ restoreFocus = true } = {}) {
  if (!openSheetEl) return;
  const bg = openSheetEl;
  openSheetEl = null;
  bg.cleanup?.();
  bg.remove();
  document.body.style.overflow = '';
  const shell = $('.shell');
  if (shell) shell.inert = false;
  if (restoreFocus && previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  bg.dismiss?.();
}

export function openSheet({ title, body = '', footer = '', onMount, onDismiss }) {
  const opener = openSheetEl ? previousFocus : document.activeElement;
  closeSheet({ restoreFocus: false });
  previousFocus = opener;
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
      <div class="sheet-h">
        <h2 id="sheetTitle">${esc(title)}</h2>
        <button class="sheet-x" type="button" aria-label="Tutup"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button>
      </div>
      <div class="sheet-b">${body}</div>
      ${footer ? `<div class="sheet-f">${footer}</div>` : ''}
    </div>`;
  $('#modalRoot').appendChild(bg);
  openSheetEl = bg;
  bg.dismiss = onDismiss;
  document.body.style.overflow = 'hidden';
  const shell = $('.shell');
  if (shell) shell.inert = true;
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
    if (e.key !== 'Tab') return;
    const focusable = [...bg.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter(el => el.offsetParent);
    const first = focusable[0], last = focusable.at(-1);
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  };
  document.addEventListener('keydown', onKey);
  bg.cleanup = () => document.removeEventListener('keydown', onKey);
  bg.addEventListener('click', e => { if (e.target === bg) closeSheet(); });
  bg.querySelector('.sheet-x').onclick = () => closeSheet();
  const sheet = bg.querySelector('.sheet');
  if (onMount) onMount(sheet, bg);
  (bg.querySelector('input, select, textarea') || bg.querySelector('.sheet-x')).focus({ preventScroll: true });
  return sheet;
}

export function confirmSheet({ title, message, confirmText = 'Hapus', danger = true }) {
  return new Promise(resolve => {
    openSheet({
      title,
      body: `<p class="hint">${message}</p>`,
      footer: `<button class="btn outline" data-act="no">Batal</button>
               <button class="btn ${danger ? 'danger' : ''}" data-act="yes">${esc(confirmText)}</button>`,
      onDismiss: () => resolve(false),
      onMount(sh) {
        sh.querySelector('[data-act="no"]').onclick = () => closeSheet();
        sh.querySelector('[data-act="yes"]').onclick = () => { resolve(true); closeSheet(); };
      },
    });
  });
}
