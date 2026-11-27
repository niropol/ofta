// SAM paga las CONSULTAS al 50% del valor de contrato; todo el resto al 40%.
// Además: poder corregir la CANTIDAD de una prestación ya cargada (la carga masiva
// a veces se equivoca) para que no queden errores en liquidaciones ni cobros.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos } from './harness.js';

let ctx, app, window;
beforeEach(() => {
  ctx = loadApp(); app = ctx.app; window = ctx.window; resetDatos(app);
  app.DB.medicos.push({ id: 501, nombre: 'Dr. X', estado: 'Activo', sedeId: 1 });
  app.DB.obrasSociales.push({ id: 1, nombre: 'OSDE', estado: 'Activo' });
});

describe('SAM paga consultas 50% / resto 40%', () => {
  it('porcentajeSAMDe: consulta 50, resto 40', () => {
    expect(app.porcentajeSAMDe('consulta')).toBe(50);
    expect(app.porcentajeSAMDe('cirugia')).toBe(40);
    expect(app.porcentajeSAMDe('realizacion_estudio')).toBe(40);
    expect(app.porcentajeSAMDe('practica')).toBe(40);
  });

  it('el ingreso de una consulta es el 50% del contrato', () => {
    const c = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', c.grupo, 20000, '2026-01-01');
    const reg = { categoria: 'consulta', obraSocial: 'OSDE', grupoNomenclador: c.grupo, fecha: '2026-03-10', cantidad: 1 };
    expect(app.ingresoSAMDePrestacion(reg).ingreso).toBe(10000);  // 50%
  });

  it('el ingreso de una cirugía sigue en 40%', () => {
    const q = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Faco', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', q.grupo, 100000, '2026-01-01');
    const reg = { categoria: 'cirugia', obraSocial: 'OSDE', grupoNomenclador: q.grupo, fecha: '2026-03-10', cantidad: 1 };
    expect(app.ingresoSAMDePrestacion(reg).ingreso).toBe(40000);  // 40%
  });

  it('el ingreso del mes mezcla 50% (consulta) + 40% (estudio)', () => {
    const c = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    const e = app.crearPrestacion({ categoria: 'realizacion_estudio', descripcion: 'OCT', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', c.grupo, 20000, '2026-01-01');
    app.setContrato('OSDE', e.grupo, 30000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: c.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    app.registrarPrestacion({ fecha: '2026-03-11', categoria: 'realizacion_estudio', grupoNomenclador: e.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    expect(app.ingresoSAMDelMes('2026-03', 'OSDE').ingreso).toBe(10000 + 12000); // 50% + 40%
  });
});

describe('Corregir la cantidad de una prestación cargada', () => {
  it('editar la cantidad recalcula honorarios e ingreso de SAM', () => {
    const c = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', c.grupo, 20000, '2026-01-01');
    app.setValorMedico('consulta', null, 5000, '2026-01-01');
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: c.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE', cantidad: 3 });
    expect(app.honorariosDeMedico(501, '2026-03').total).toBe(15000);          // 5000 × 3
    expect(app.ingresoSAMDelMes('2026-03', 'OSDE').ingreso).toBe(10000 * 3);    // 50% de 20000 × 3

    app.editarPrestacionRealizada(reg.id, { cantidad: 2 });                     // se cargaron de más: corrijo
    expect(app.honorariosDeMedico(501, '2026-03').total).toBe(10000);          // 5000 × 2
    expect(app.ingresoSAMDelMes('2026-03', 'OSDE').ingreso).toBe(10000 * 2);
  });

  it('el modal de edición muestra y guarda la cantidad', () => {
    const c = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: c.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE', cantidad: 3 });
    app.editarPrestacionRealizadaUI(reg.id);
    const doc = window.document;
    expect(doc.getElementById('reg_cantidad').value).toBe('3');
    doc.getElementById('reg_cantidad').value = '1';
    app.guardarPrestacionReg();
    expect(app.DB.prestacionesRealizadas.find(r => r.id === reg.id).cantidad).toBe(1);
  });
});
