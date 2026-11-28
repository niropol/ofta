// El total que SAM paga es consistente por las distintas vías, y las prestaciones
// SIN contrato cargado cuentan $0 (causa habitual de "el total no da") y se listan.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos } from './harness.js';

let ctx, app;
beforeEach(() => {
  ctx = loadApp(); app = ctx.app; resetDatos(app);
  app.DB.medicos.push({ id: 501, nombre: 'Dr X', estado: 'Activo', sedeId: 1 });
  app.DB.obrasSociales.push({ id: 1, nombre: 'IOMA', estado: 'Activo' });
});

describe('Total que SAM paga', () => {
  it('coincide entre dashboard, por-OS y cobros (consulta 50% + estudio 40% + cirugía 40%)', () => {
    const c = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    const e = app.crearPrestacion({ categoria: 'realizacion_estudio', descripcion: 'OCT', ivaExento: false, vigenciaDesde: '2026-01-01' });
    const q = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Faco', vigenciaDesde: '2026-01-01' });
    app.setContrato('IOMA', c.grupo, 23461, '2026-01-01');
    app.setContrato('IOMA', e.grupo, 40000, '2026-01-01');
    app.setContrato('IOMA', q.grupo, 300000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-10-02', categoria: 'consulta', grupoNomenclador: c.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA', cantidad: 3 });
    app.registrarPrestacion({ fecha: '2026-10-03', categoria: 'realizacion_estudio', grupoNomenclador: e.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' });
    app.registrarPrestacion({ fecha: '2026-10-04', categoria: 'cirugia', grupoNomenclador: q.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' });

    const ivaOCT = Math.round(40000 * 10.5 / 100);
    const manual = 3 * Math.floor(23461 * 0.5) + Math.floor((40000 + ivaOCT) * 0.4) + Math.floor(300000 * 0.4);
    const dash = app.ingresoSAMDelMes('2026-10').ingreso;
    const porOS = app.ingresoSAMPorOS('2026-10').reduce((s, g) => s + g.ingreso, 0);
    const cobros = app.comparacionCobrosMes('2026-10').esperado;
    expect(dash).toBe(manual);
    expect(porOS).toBe(manual);
    expect(cobros).toBe(manual);
  });

  it('una prestación sin contrato cuenta $0 y aparece listada', () => {
    const c = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    const sin = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta sin contrato', vigenciaDesde: '2026-01-01' });
    app.setContrato('IOMA', c.grupo, 20000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-10-02', categoria: 'consulta', grupoNomenclador: c.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' });
    app.registrarPrestacion({ fecha: '2026-10-03', categoria: 'consulta', grupoNomenclador: sin.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA', paciente: { apellido: 'Pérez' } });

    expect(app.ingresoSAMDelMes('2026-10').ingreso).toBe(10000); // solo la que tiene contrato (50% de 20000)
    const faltan = app.prestacionesSinContratoMes('2026-10');
    expect(faltan.length).toBe(1);
    expect(faltan[0].descripcion).toBe('Consulta sin contrato');
    expect(faltan[0].paciente).toBe('Pérez');
  });
});
