// Usabilidad de pagos a médicos:
//  1) Editar un valor con el campo «rige desde» de la fila (nuevo arancel desde un mes).
//  2) La preliquidación vive en «Pagos a médicos»: lista cada médico y expande el detalle.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos, setInput } from './harness.js';

let ctx, app, window;
beforeEach(() => {
  ctx = loadApp(); app = ctx.app; window = ctx.window; resetDatos(app);
});

describe('Valores a médicos — «rige desde» por fila', () => {
  it('editar un valor y elegir «rige desde» lo hace regir desde ese mes (y no antes)', () => {
    app.DB.medicos.push({ id: 501, nombre: 'Dr. X', estado: 'Activo', sedeId: 1 });
    app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2025-01-01' });
    app.setValorMedico('consulta', null, 5000, '2025-01-01');   // valor viejo

    // Veo septiembre/2026 y pongo el nuevo arancel general = 8000 rigiendo desde 2026-09.
    setInput(window, 'valMes', '2026-09');
    app.renderValoresMedico();
    const doc = window.document;
    expect(doc.getElementById('vm_consulta_g_gen')).toBeTruthy();
    expect(doc.getElementById('vm_consulta_g_gen_desde').value).toBe('2026-09');  // default = mes que miro
    doc.getElementById('vm_consulta_g_gen').value = '8000';
    doc.getElementById('vm_consulta_g_gen_desde').value = '2026-09';
    app.guardarValorInlineUI('consulta', null, null, 'vm_consulta_g_gen');

    expect(app.valorMedicoVigente('consulta', null, '2026-09-15').valor).toBe(8000);
    expect(app.valorMedicoVigente('consulta', null, '2026-12-01').valor).toBe(8000);
    expect(app.valorMedicoVigente('consulta', null, '2026-08-31').valor).toBe(5000); // el pasado no cambia
  });

  it('retroactivo: «rige desde» un mes anterior parte el período sin pisar lo previo', () => {
    app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2025-01-01' });
    app.setValorMedico('consulta', null, 5000, '2025-01-01');

    // En octubre me entero del arancel de marzo: lo cargo "rige desde" 2026-03.
    setInput(window, 'valMes', '2026-10');
    app.renderValoresMedico();
    const doc = window.document;
    doc.getElementById('vm_consulta_g_gen').value = '6000';
    doc.getElementById('vm_consulta_g_gen_desde').value = '2026-03';
    app.guardarValorInlineUI('consulta', null, null, 'vm_consulta_g_gen');

    expect(app.valorMedicoVigente('consulta', null, '2026-02-15').valor).toBe(5000);
    expect(app.valorMedicoVigente('consulta', null, '2026-03-01').valor).toBe(6000);
    expect(app.valorMedicoVigente('consulta', null, '2026-10-10').valor).toBe(6000);
  });
});

describe('Pagos a médicos — preliquidación con detalle expandible', () => {
  function setupMes() {
    app.DB.medicos.push({ id: 501, nombre: 'Dr. Realizador', estado: 'Activo', sedeId: 1 });
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setValorMedico('consulta', null, 5000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, paciente: { apellido: 'Pérez' } });
    setInput(window, 'liqMes', '2026-03');
    app.renderLiquidaciones();
  }

  it('lista a cada médico con su total y un botón Detalle', () => {
    setupMes();
    const html = window.document.getElementById('liquidacionesTabla').innerHTML;
    expect(html).toContain('Dr. Realizador');
    expect(html).toContain('5.000');       // total del mes del médico
    expect(html).toContain('Detalle');
    expect(html).toContain('liqdet_501');
  });

  it('el detalle arranca oculto y se puede expandir', () => {
    setupMes();
    const det = window.document.getElementById('liqdet_501');
    expect(det.hidden).toBe(true);
    app.toggleLiqDetalle(501);
    expect(det.hidden).toBe(false);
  });

  it('el detalle muestra paciente, prestación y total a depositar', () => {
    setupMes();
    const detHtml = app._detalleLiquidacionHTML(501, '2026-03');
    expect(detHtml).toContain('Pérez');
    expect(detHtml).toContain('Consulta');
    expect(detHtml).toContain('Total a depositar');
    expect(detHtml).toContain('5.000');
  });

  it('tras generar, el detalle usa la foto congelada de la liquidación', () => {
    setupMes();
    app.generarLiquidacion(501, '2026-03');
    const detHtml = app._detalleLiquidacionHTML(501, '2026-03');
    expect(detHtml).toContain('Pérez');
    expect(detHtml).toContain('5.000');
  });
});
