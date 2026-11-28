// Ordenar listados por columna: comparador (fecha/número/texto) y el reordenado
// del DOM manteniendo las filas de detalle pegadas a su fila principal.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos } from './harness.js';

let ctx, app, doc;
beforeEach(() => { ctx = loadApp(); app = ctx.app; resetDatos(app); doc = ctx.window.document; });

describe('Comparador de orden', () => {
  it('fechas ISO y dd/mm en orden cronológico', () => {
    expect(app._cmpOrden('2026-03-01', '2026-03-10')).toBeLessThan(0);
    expect(app._cmpOrden('10/03/2026', '01/03/2026')).toBeGreaterThan(0);
    expect(app._ordenFecha('2026-11')).toBeLessThan(app._ordenFecha('2026-12'));
  });
  it('dinero/números en orden numérico (no alfabético)', () => {
    expect(app._cmpOrden('$ 2.000', '$ 15.000')).toBeLessThan(0);     // 2000 < 15000
    expect(app._ordenNumero('$ 10.000 (50%)')).toBe(10000);
    expect(app._ordenNumero('IOMA')).toBeNull();
  });
  it('texto en orden alfabético es-AR; vacíos al final', () => {
    expect(app._cmpOrden('Álvarez', 'Zabala')).toBeLessThan(0);
    expect(app._cmpOrden('Pérez', '—')).toBeLessThan(0);
  });
});

describe('Ordenar el DOM de una tabla', () => {
  function tabla(html) { const d = doc.createElement('div'); d.innerHTML = html; return d.querySelector('table'); }

  it('ordena las filas por la columna pedida y alterna asc/desc', () => {
    const t = tabla(`<table class="tabla"><thead><tr><th>Nombre</th><th class="num">Monto</th></tr></thead>
      <tbody>
        <tr><td>Beta</td><td>$ 3.000</td></tr>
        <tr><td>Alfa</td><td>$ 1.000</td></tr>
        <tr><td>Gama</td><td>$ 2.000</td></tr>
      </tbody></table>`);
    app.ordenarTablaPorColumna(t, 0);  // por nombre asc
    expect([...t.tBodies[0].rows].map(r => r.cells[0].textContent)).toEqual(['Alfa', 'Beta', 'Gama']);
    app.ordenarTablaPorColumna(t, 1);  // por monto asc
    expect([...t.tBodies[0].rows].map(r => r.cells[1].textContent)).toEqual(['$ 1.000', '$ 2.000', '$ 3.000']);
    app.ordenarTablaPorColumna(t, 1);  // mismo → desc
    expect([...t.tBodies[0].rows].map(r => r.cells[1].textContent)).toEqual(['$ 3.000', '$ 2.000', '$ 1.000']);
  });

  it('mantiene la fila de detalle pegada a su fila principal', () => {
    const t = tabla(`<table class="tabla"><thead><tr><th>Médico</th></tr></thead>
      <tbody>
        <tr><td>Zeta</td></tr>
        <tr class="liqdet-row"><td>detalle Zeta</td></tr>
        <tr><td>Alfa</td></tr>
        <tr class="liqdet-row"><td>detalle Alfa</td></tr>
      </tbody></table>`);
    app.ordenarTablaPorColumna(t, 0);
    expect([...t.tBodies[0].rows].map(r => r.cells[0].textContent))
      .toEqual(['Alfa', 'detalle Alfa', 'Zeta', 'detalle Zeta']);
  });

  it('no ordena tablas con filas de sección (colspan) ni con data-nosort', () => {
    const sec = tabla(`<table class="tabla"><thead><tr><th>X</th><th>Y</th></tr></thead>
      <tbody><tr><td colspan="2">Sección</td></tr><tr><td>B</td><td>2</td></tr><tr><td>A</td><td>1</td></tr></tbody></table>`);
    app.ordenarTablaPorColumna(sec, 0);
    expect([...sec.tBodies[0].rows].map(r => r.cells[0].textContent)).toEqual(['Sección', 'B', 'A']); // intacto
  });
});
