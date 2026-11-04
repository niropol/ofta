// Usabilidad de pagos a médicos:
//  1) Editar un valor con el campo «rige desde» de la fila (nuevo arancel desde un mes).
//  2) Historial de cambios por valor + filas de ítem sin prellenar (herencia explícita).
//  3) La preliquidación vive en «Pagos a médicos»: lista cada médico y expande el
//     detalle DÍA POR DÍA (cuántas atenciones y cuáles).
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos, setInput } from './harness.js';

let ctx, app, window;
beforeEach(() => {
  ctx = loadApp(); app = ctx.app; window = ctx.window; resetDatos(app);
});

describe('Valores a médicos — «rige desde» por fila', () => {
  it('editar un valor y elegir «rige desde» lo hace regir desde ese mes (y no antes)', () => {
    app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2025-01-01' });
    app.setValorMedico('consulta', null, 5000, '2025-01-01');   // valor viejo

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

describe('Valores a médicos — historial y herencia', () => {
  it('cada cambio queda en el historial (apilado, sin pisar lo anterior)', () => {
    app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setValorMedico('consulta', null, 5000, '2026-01-01');
    app.setValorMedicoDeMes('consulta', null, 8000, '2026-06', null, 'fijo');   // sube a 8000 desde junio
    const hist = app._historialValorHTML('consulta', null, null);
    expect(hist).toContain('5.000');
    expect(hist).toContain('8.000');
    expect(hist).toContain('2026-06');
    expect(hist).toContain('vigente');   // la versión actual queda marcada
  });

  it('la fila de un ítem NO viene prellenada: muestra "usa el general"', () => {
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setValorMedico('consulta', null, 5000, '2026-01-01');
    setInput(window, 'valMes', '2026-03');
    app.renderValoresMedico();
    const doc = window.document;
    expect(doc.getElementById('vm_consulta_g_gen').value).toBe('5000');       // el general sí trae su valor
    const itemInp = doc.getElementById('vm_consulta_' + cons.grupo + '_gen'); // la fila del ítem va vacía
    expect(itemInp).toBeTruthy();
    expect(itemInp.value).toBe('');
    expect(itemInp.placeholder.toLowerCase()).toContain('usa');
  });

  it('cargar un valor propio en la fila de ítem lo independiza del general', () => {
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta Especial', vigenciaDesde: '2026-01-01' });
    app.setValorMedico('consulta', null, 5000, '2026-01-01');
    setInput(window, 'valMes', '2026-03');
    app.renderValoresMedico();
    const doc = window.document;
    const id = 'vm_consulta_' + cons.grupo + '_gen';
    doc.getElementById(id).value = '7000';
    doc.getElementById(id + '_desde').value = '2026-03';
    app.guardarValorInlineUI('consulta', cons.grupo, null, id);
    expect(app.valorMedicoVigente('consulta', null, '2026-03-10', cons.grupo).valor).toBe(7000); // el ítem cobra 7000
    expect(app.valorMedicoVigente('consulta', null, '2026-03-10', null).valor).toBe(5000);       // el general sigue 5000
  });
});

describe('Pagos a médicos — preliquidación con detalle día por día', () => {
  function setupMes() {
    app.DB.medicos.push({ id: 501, nombre: 'Dr. Realizador', estado: 'Activo', sedeId: 1 });
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    const oct  = app.crearPrestacion({ categoria: 'realizacion_estudio', descripcion: 'OCT', vigenciaDesde: '2026-01-01' });
    const faco = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Facoemulsificación', vigenciaDesde: '2026-01-01' });
    app.setValorMedico('consulta', null, 5000, '2026-01-01');
    app.setValorMedico('realizacion_estudio', null, 3000, '2026-01-01');
    app.setValorMedico('cirugia', null, 120000, '2026-01-01');
    // Día 10: 2 consultas. Día 18: 1 consulta + 1 OCT + 1 cirugía.
    app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, paciente: { apellido: 'Pérez' } });
    app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, paciente: { apellido: 'Gómez' } });
    app.registrarPrestacion({ fecha: '2026-03-18', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, paciente: { apellido: 'Díaz' } });
    app.registrarPrestacion({ fecha: '2026-03-18', categoria: 'realizacion_estudio', grupoNomenclador: oct.grupo, medicoRealizadorId: 501, paciente: { apellido: 'Díaz' } });
    app.registrarPrestacion({ fecha: '2026-03-18', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, paciente: { apellido: 'Ruiz' } });
    setInput(window, 'liqMes', '2026-03');
    app.renderLiquidaciones();
  }
  // Total mes: día10 = 2×5000 = 10.000 ; día18 = 5000+3000+120000 = 128.000 ⇒ 138.000.

  it('lista a cada médico con su total y un botón Detalle', () => {
    setupMes();
    const html = window.document.getElementById('liquidacionesTabla').innerHTML;
    expect(html).toContain('Dr. Realizador');
    expect(html).toContain('138.000');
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

  it('el detalle agrupa por día: cuántas atenciones y cuáles (con nombres de cirugías/estudios)', () => {
    setupMes();
    const detHtml = app._detalleLiquidacionHTML(501, '2026-03');
    expect(detHtml).toContain('10/03');
    expect(detHtml).toContain('18/03');
    expect(detHtml).toContain('2 consultas');            // día 10
    expect(detHtml).toContain('OCT');                    // estudio nombrado
    expect(detHtml).toContain('Facoemulsificación');     // cirugía nombrada
    expect(detHtml).toContain('Total a depositar');
    expect(detHtml).toContain('138.000');
  });

  it('tras generar, el detalle usa la foto congelada de la liquidación', () => {
    setupMes();
    app.generarLiquidacion(501, '2026-03');
    const detHtml = app._detalleLiquidacionHTML(501, '2026-03');
    expect(detHtml).toContain('Facoemulsificación');
    expect(detHtml).toContain('138.000');
  });
});
