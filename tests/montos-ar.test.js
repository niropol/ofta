// Montos en formato argentino: el input type=number descartaba la coma y leía
// "15.000" como 15, por eso los valores "no se guardaban" bien. parseMontoAR lo arregla
// y los guardados inline (valores a médicos y contratos de OS) lo usan.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos, setInput } from './harness.js';

let ctx, app, window;
beforeEach(() => {
  ctx = loadApp(); app = ctx.app; window = ctx.window; resetDatos(app);
});

describe('parseMontoAR — tolera el formato argentino (y el inglés)', () => {
  const casos = [
    ['15000', 15000],
    ['15.000', 15000],          // punto de miles
    ['1.500.000', 1500000],
    ['15000,50', 15000.5],      // coma decimal
    ['15.000,50', 15000.5],
    ['$ 15.000', 15000],
    ['15.5', 15.5],             // un punto con 1 decimal = decimal
    ['15000.50', 15000.5],      // punto decimal (inglés)
    ['20%', 20],
  ];
  casos.forEach(([entrada, esperado]) => {
    it(`"${entrada}" → ${esperado}`, () => {
      expect(app.parseMontoAR(entrada)).toBe(esperado);
    });
  });
  it('vacío o texto → NaN', () => {
    expect(app.parseMontoAR('')).toBeNaN();
    expect(app.parseMontoAR('abc')).toBeNaN();
    expect(app.parseMontoAR(null)).toBeNaN();
  });
});

describe('Guardado inline acepta el formato argentino', () => {
  it('valor a médico: "15.000" se guarda como 15000 (no 15)', () => {
    app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    setInput(window, 'valMes', '2026-03');
    app.renderValoresMedico();
    const doc = window.document;
    doc.getElementById('vm_consulta_g_gen').value = '15.000';
    doc.getElementById('vm_consulta_g_gen_desde').value = '2026-03';
    app.guardarValorInlineUI('consulta', null, null, 'vm_consulta_g_gen');
    expect(app.valorMedicoVigente('consulta', null, '2026-03-10').valor).toBe(15000);
  });

  it('contrato de OS (IOMA): "15000,50" se guarda como 15000.5', () => {
    app.DB.obrasSociales.push({ id: 1, nombre: 'IOMA', estado: 'Activo' });
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.renderContratos();
    const doc = window.document;
    doc.getElementById('ctrOS').value = 'IOMA';
    setInput(window, 'ctrMes', '2026-03');
    app.renderContratos();
    doc.getElementById('ctr_' + cons.grupo).value = '15000,50';
    app.guardarValorContratoUI(cons.grupo);
    expect(app.valorContrato('IOMA', cons.grupo, '2026-03-10')).toBe(15000.5);
  });

  it('contrato de OS: cambiar el valor NO pisa el anterior y queda en el historial', () => {
    app.DB.obrasSociales.push({ id: 1, nombre: 'IOMA', estado: 'Activo' });
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setContratoDeMes('IOMA', cons.grupo, 15000, '2026-01');
    app.setContratoDeMes('IOMA', cons.grupo, 16000, '2026-06');     // sube en junio
    expect(app.valorContrato('IOMA', cons.grupo, '2026-05-15')).toBe(15000); // mayo no cambia
    expect(app.valorContrato('IOMA', cons.grupo, '2026-06-15')).toBe(16000);
    const hist = app._historialContratoHTML('IOMA', cons.grupo);
    expect(hist).toContain('15.000');
    expect(hist).toContain('16.000');
    expect(hist).toContain('2026-06');
    expect(hist).toContain('vigente');
  });
});
