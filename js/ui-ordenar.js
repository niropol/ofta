// ═══════════════════════════════════════════════════════════════════════════
//  SAM — ORDENAR LISTADOS POR COLUMNA (click en el encabezado)
// ───────────────────────────────────────────────────────────────────────────
//  Hace ordenable CUALQUIER tabla «.tabla» sin tocar su render: un click en el
//  encabezado ordena por esa columna (asc ↔ desc). Funciona con delegación de
//  eventos, así sigue andando aunque las tablas se redibujen (innerHTML).
//  - Detecta el tipo por el contenido: fecha (2026-03-10 / 10/03/2026), número /
//    dinero ($ 10.000, 15.000,50) o texto (orden alfabético es-AR).
//  - Mantiene las filas de DETALLE (liqdet-row/ctr-hist/vm-hist) pegadas a su fila.
//  - NO ordena tablas con filas de SECCIÓN (encabezados colspan que no son detalle),
//    como «Valores a médicos», ni tablas marcadas con data-nosort.
// ═══════════════════════════════════════════════════════════════════════════

const _SAT_ORDEN = /(^|\s)(liqdet-row|ctr-hist|vm-hist)(\s|$)/;
function _esFilaSatelite(tr) { return _SAT_ORDEN.test(tr.className || ''); }

// ¿Hay filas de sección (una sola celda con colspan) que NO sean de detalle?
function _tablaConSecciones(table) {
  const tb = table.tBodies && table.tBodies[0];
  if (!tb) return false;
  return [...tb.rows].some(tr => !_esFilaSatelite(tr) && tr.cells.length === 1 && (tr.cells[0].colSpan || 1) > 1);
}

// Número / dinero del texto de una celda (null si no es claramente numérico).
function _ordenNumero(txt) {
  if (txt == null) return null;
  let t = String(txt).replace(/[▲▼]/g, '').replace(/\([^)]*\)/g, '').trim();  // saca anotaciones "(50%)"
  if (!t || t === '—' || t === '-') return null;
  const limpio = t.replace(/US\$?/i, '').replace(/[$%]/g, '').replace(/\s/g, '');
  if (!/\d/.test(limpio) || !/^-?[\d.,]+$/.test(limpio)) return null;
  const n = (typeof parseMontoAR === 'function') ? parseMontoAR(limpio) : Number(limpio.replace(/\./g, '').replace(',', '.'));
  return isNaN(n) ? null : n;
}

// Fecha ordenable (yyyy-mm[-dd] o dd/mm[/yyyy]) → número comparable, o null.
function _ordenFecha(txt) {
  if (!txt) return null;
  const t = String(txt).trim();
  let m;
  if ((m = t.match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/))) return (+m[1]) * 10000 + (+m[2]) * 100 + (+(m[3] || 1));
  if ((m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : 0;
    return y * 10000 + (+m[2]) * 100 + (+m[1]);
  }
  return null;
}

function _cmpOrden(a, b) {
  const fa = _ordenFecha(a), fb = _ordenFecha(b);
  if (fa != null && fb != null) return fa - fb;
  const na = _ordenNumero(a), nb = _ordenNumero(b);
  if (na != null && nb != null) return na - nb;
  const ea = (a == null || a.trim() === '' || a.trim() === '—');
  const eb = (b == null || b.trim() === '' || b.trim() === '—');
  if (ea && !eb) return 1;      // vacíos al final
  if (!ea && eb) return -1;
  if (ea && eb) return 0;
  return String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });
}

function _celdaTexto(tr, idx) { const c = tr.cells[idx]; return c ? c.textContent.replace(/[▲▼]/g, '').trim() : ''; }

// Ordena la tabla por la columna colIdx; alterna asc/desc si ya estaba por esa columna.
function ordenarTablaPorColumna(table, colIdx) {
  if (!table || !table.tBodies || !table.tBodies[0]) return;
  if (table.hasAttribute('data-nosort')) return;
  if (_tablaConSecciones(table)) return;
  const tbody = table.tBodies[0];
  // Unidades: fila principal + sus filas de detalle que la siguen.
  const units = [];
  [...tbody.rows].forEach(tr => {
    if (_esFilaSatelite(tr) && units.length) units[units.length - 1].push(tr);
    else units.push([tr]);
  });
  if (units.length < 2) return;
  const prevCol = table.dataset.sortCol != null ? Number(table.dataset.sortCol) : -1;
  const dir = (prevCol === colIdx && table.dataset.sortDir === 'asc') ? 'desc' : 'asc';
  const signo = dir === 'asc' ? 1 : -1;
  units.sort((u1, u2) => {
    const c = _cmpOrden(_celdaTexto(u1[0], colIdx), _celdaTexto(u2[0], colIdx));
    return c !== 0 ? c * signo : 0;
  });
  units.forEach(u => u.forEach(tr => tbody.appendChild(tr)));
  table.dataset.sortCol = colIdx;
  table.dataset.sortDir = dir;
  _marcarEncabezado(table, colIdx, dir);
}

function _marcarEncabezado(table, colIdx, dir) {
  const thead = table.tHead;
  if (!thead) return;
  thead.querySelectorAll('.sort-ind').forEach(s => s.remove());
  thead.querySelectorAll('th[aria-sort]').forEach(th => th.removeAttribute('aria-sort'));
  const filaTh = thead.rows[thead.rows.length - 1];
  const th = filaTh && filaTh.cells[colIdx];
  if (!th) return;
  const ind = document.createElement('span');
  ind.className = 'sort-ind';
  ind.textContent = dir === 'asc' ? ' ▲' : ' ▼';
  th.appendChild(ind);
  th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
}

// Delegación: un click en un <th> con texto, dentro del <thead> de una «.tabla».
function _initOrdenTablas() {
  if (typeof document === 'undefined' || document._ordenTablasInit) return;
  document._ordenTablasInit = true;
  document.addEventListener('click', ev => {
    const th = ev.target && ev.target.closest ? ev.target.closest('th') : null;
    if (!th || !th.closest('thead')) return;
    const table = th.closest('table');
    if (!table || !table.classList.contains('tabla') || table.hasAttribute('data-nosort')) return;
    if (th.textContent.replace(/[▲▼]/g, '').trim() === '') return;   // columna sin título (acciones)
    ordenarTablaPorColumna(table, th.cellIndex);
  });
}
_initOrdenTablas();
