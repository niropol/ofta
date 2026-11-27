// Contratos (ingreso): valor por OS + prestación, 40% de SAM, cobro en caja.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadApp, resetDatos } from './harness.js';

let ctx, app;
beforeEach(() => {
  ctx = loadApp(); app = ctx.app; resetDatos(app);
  app.DB.medicos.push({ id: 501, nombre: 'Dr. X', estado: 'Activo', sedeId: 1 });
});
function nomFaco() { return app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Faco', precio: 0, vigenciaDesde: '2026-01-01' }); }

describe('IVA (exento / gravado)', () => {
  function regDe(os, grupo) { return { obraSocial: os, grupoNomenclador: grupo, fecha: '2026-03-10', cantidad: 1 }; }
  it('prestación gravada suma IVA 10,5% al facturar y al 40%', () => {
    const p = app.crearPrestacion({ categoria: 'practica', descripcion: 'Práctica gravada', ivaExento: false, vigenciaDesde: '2026-01-01' });
    app.DB.obrasSociales.push({ id: 1, nombre: 'OSDE', estado: 'Activo', modalidadIVA: 'ambas' });
    app.setContrato('OSDE', p.grupo, 100000, '2026-01-01');
    const d = app.ingresoSAMDePrestacion(regDe('OSDE', p.grupo));
    expect(d.gravada).toBe(true);
    expect(d.iva).toBe(10500);
    expect(d.facturado).toBe(110500);
    expect(d.ingreso).toBe(Math.floor(110500 * 0.4)); // 44200
  });
  it('prestación exenta (default) no suma IVA', () => {
    const p = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.DB.obrasSociales.push({ id: 2, nombre: 'IOMA', estado: 'Activo', modalidadIVA: 'ambas' });
    app.setContrato('IOMA', p.grupo, 22000, '2026-01-01');
    const d = app.ingresoSAMDePrestacion(regDe('IOMA', p.grupo));
    expect(d.iva).toBe(0);
    expect(d.facturado).toBe(22000);
  });
  it('OS "exenta" fuerza sin IVA aunque la prestación sea gravada', () => {
    const p = app.crearPrestacion({ categoria: 'practica', descripcion: 'Práctica X', ivaExento: false, vigenciaDesde: '2026-01-01' });
    app.DB.obrasSociales.push({ id: 3, nombre: 'PAMI', estado: 'Activo', modalidadIVA: 'exenta' });
    app.setContrato('PAMI', p.grupo, 100000, '2026-01-01');
    expect(app.ingresoSAMDePrestacion(regDe('PAMI', p.grupo)).iva).toBe(0);
  });
  it('OS "gravada" fuerza IVA aunque la prestación sea exenta', () => {
    const p = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta Y', vigenciaDesde: '2026-01-01' });
    app.DB.obrasSociales.push({ id: 4, nombre: 'SWISS', estado: 'Activo', modalidadIVA: 'gravada' });
    app.setContrato('SWISS', p.grupo, 20000, '2026-01-01');
    const d = app.ingresoSAMDePrestacion(regDe('SWISS', p.grupo));
    expect(d.iva).toBe(Math.round(20000 * 10.5 / 100)); // 2100
    expect(d.facturado).toBe(22100);
  });
});

describe('IVA de insumos (21%)', () => {
  function regDe(os, grupo, insumos) { return { obraSocial: os, grupoNomenclador: grupo, fecha: '2026-03-10', cantidad: 1, insumos }; }
  beforeEach(() => {
    app.DB.obrasSociales.push({ id: 1, nombre: 'OSDE', estado: 'Activo', modalidadIVA: 'ambas' });
  });
  it('insumo gravado por defecto suma IVA 21% a lo facturado y al 40% (Mec 1)', () => {
    app.DB.config.insumoModo = 'total';
    const cir = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Cir', vigenciaDesde: '2026-01-01' }); // exenta
    const lente = app.crearPrestacion({ categoria: 'insumo', descripcion: 'Lente', precio: 100000, costo: 50000, vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', cir.grupo, 200000, '2026-01-01');
    const d = app.ingresoSAMDePrestacion(regDe('OSDE', cir.grupo, [{ grupo: lente.grupo, ingreso: 100000, costo: 50000, ivaExento: false }]));
    // insumo gravado: IVA 21% de 100000 = 21000. facturado = 200000 (cirugía exenta) + 100000 + 21000
    expect(d.ivaInsumos).toBe(21000);
    expect(d.facturado).toBe(200000 + 121000);
    expect(d.ingreso).toBe(Math.floor((200000 + 121000) * 0.4));
  });
  it('insumo por defecto es gravado (crearPrestacion categoria insumo)', () => {
    const lente = app.crearPrestacion({ categoria: 'insumo', descripcion: 'L2', precio: 50000, vigenciaDesde: '2026-01-01' });
    expect(app.versionActual(lente.grupo).ivaExento).toBe(false);
  });
  it('OS exenta suprime el IVA del insumo', () => {
    app.DB.obrasSociales.push({ id: 2, nombre: 'PAMI', estado: 'Activo', modalidadIVA: 'exenta' });
    const cir = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Cir2', vigenciaDesde: '2026-01-01' });
    const lente = app.crearPrestacion({ categoria: 'insumo', descripcion: 'L3', precio: 100000, vigenciaDesde: '2026-01-01' });
    app.setContrato('PAMI', cir.grupo, 100000, '2026-01-01');
    const d = app.ingresoSAMDePrestacion(regDe('PAMI', cir.grupo, [{ grupo: lente.grupo, ingreso: 100000, ivaExento: false }]));
    expect(d.ivaInsumos).toBe(0);
  });
  it('Mec 2 (margen): IVA del insumo entra al reparto sobre el margen', () => {
    app.DB.config.insumoModo = 'margen';
    const cir = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Cir3', vigenciaDesde: '2026-01-01' });
    const lente = app.crearPrestacion({ categoria: 'insumo', descripcion: 'L4', precio: 100000, costo: 60000, vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', cir.grupo, 100000, '2026-01-01');
    const d = app.ingresoSAMDePrestacion(regDe('OSDE', cir.grupo, [{ grupo: lente.grupo, ingreso: 100000, costo: 60000, ivaExento: false }]));
    // base 40% = cirugía 100000 + (100000-60000 margen) + 21000 IVA = 161000
    expect(d.ingreso).toBe(Math.floor(161000 * 0.4));
    app.DB.config.insumoModo = 'total';
  });
});

describe('Comparativa de contratos (prestación de menor valor)', () => {
  it('marca la OS de menor valor por prestación y la diferencia con la más cara', () => {
    const faco = nomFaco();
    const campo = app.crearPrestacion({ categoria: 'realizacion_estudio', descripcion: 'Campo visual', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', faco.grupo, 150000, '2026-01-01');
    app.setContrato('IOMA', faco.grupo, 120000, '2026-01-01');
    app.setContrato('IOMA', campo.grupo, 40000, '2026-01-01');   // única OS
    const comp = app.comparativaContratos('2026-03-01');
    const rFaco = comp.find(r => r.grupo === faco.grupo);
    expect(rFaco.menorOS).toBe('IOMA');
    expect(rFaco.menorValor).toBe(120000);
    expect(rFaco.mayorOS).toBe('OSDE');
    expect(rFaco.diferencia).toBe(30000);
    expect(rFaco.cantidadOS).toBe(2);
    const rCampo = comp.find(r => r.grupo === campo.grupo);
    expect(rCampo.menorOS).toBe('IOMA');
    expect(rCampo.cantidadOS).toBe(1);
  });

  it('al cargar un contrato nuevo más barato, cambia la OS de menor valor', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 150000, '2026-01-01');
    expect(app.comparativaContratos('2026-03-01').find(r => r.grupo === faco.grupo).menorOS).toBe('OSDE');
    app.setContrato('IOMA', faco.grupo, 100000, '2026-01-01');
    const r = app.comparativaContratos('2026-03-01').find(r => r.grupo === faco.grupo);
    expect(r.menorOS).toBe('IOMA');
    expect(r.menorValor).toBe(100000);
  });
});

describe('Contratos e ingreso de SAM', () => {
  it('setContrato guarda el valor por OS + prestación y lo devuelve vigente', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    expect(app.valorContrato('OSDE', faco.grupo, '2026-03-10')).toBe(1000000);
    expect(app.valorContrato('IOMA', faco.grupo, '2026-03-10')).toBe(null); // otra OS, sin contrato
  });

  it('versiona el valor sin recalcular el pasado', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.setContrato('OSDE', faco.grupo, 1200000, '2026-06-01');
    expect(app.valorContrato('OSDE', faco.grupo, '2026-03-10')).toBe(1000000);
    expect(app.valorContrato('OSDE', faco.grupo, '2026-07-10')).toBe(1200000);
  });

  it('ingreso de SAM = 40% del valor de contrato (redondeo abajo)', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000001, '2026-01-01'); // 40% = 400000.4 → 400000
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    const i = app.ingresoSAMDePrestacion(reg);
    expect(i.valorContrato).toBe(1000001);
    expect(i.ingreso).toBe(400000);
    expect(i.faltaContrato).toBe(false);
  });

  it('marca faltaContrato cuando la OS no tiene contrato cargado (no Particular)', () => {
    const faco = nomFaco();
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' });
    const i = app.ingresoSAMDePrestacion(reg);
    expect(i.ingreso).toBe(0);
    expect(i.faltaContrato).toBe(true);
  });

  it('ingresoSAMDelMes suma facturado e ingreso y cuenta faltantes', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-03-01', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    app.registrarPrestacion({ fecha: '2026-03-02', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    app.registrarPrestacion({ fecha: '2026-03-03', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' }); // sin contrato
    const r = app.ingresoSAMDelMes('2026-03');
    expect(r.facturado).toBe(2000000);
    expect(r.ingreso).toBe(800000); // 40%
    expect(r.sinContrato).toBe(1);
  });

  it('SAM también factura los insumos: el 40% incluye el ingreso de los insumos', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    const ins = app.crearPrestacion({ categoria: 'insumo', ivaExento: true, descripcion: 'Lente', precio: 500000, moneda: 'ARS', costo: 200000, costoMoneda: 'ARS', vigenciaDesde: '2026-01-01' });
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE', insumos: [ins.grupo] });
    const i = app.ingresoSAMDePrestacion(reg);
    expect(i.facturado).toBe(1500000);          // contrato 1.000.000 + insumo 500.000
    expect(i.ingreso).toBe(600000);             // 40%
  });

  it('Mecanismo 1 (reparto del total): el 40% incluye el insumo completo; NO pagamos el costo', () => {
    app.setInsumoModo('total');
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    const ins = app.crearPrestacion({ categoria: 'insumo', ivaExento: true, descripcion: 'Lente', precio: 500000, moneda: 'ARS', costo: 250000, costoMoneda: 'ARS', vigenciaDesde: '2026-01-01' });
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE', insumos: [ins.grupo] });
    const i = app.ingresoSAMDePrestacion(reg);
    expect(i.facturado).toBe(1500000);    // 1.000.000 + 500.000 (lo que factura SAM)
    expect(i.base).toBe(1500000);         // se reparte todo
    expect(i.ingreso).toBe(600000);       // 40%
  });

  it('Mecanismo 2 (descontar costo): el 40% se calcula sobre (facturado − costo)', () => {
    app.setInsumoModo('margen');
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    const ins = app.crearPrestacion({ categoria: 'insumo', ivaExento: true, descripcion: 'Lente', precio: 500000, moneda: 'ARS', costo: 250000, costoMoneda: 'ARS', vigenciaDesde: '2026-01-01' });
    const reg = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE', insumos: [ins.grupo] });
    const i = app.ingresoSAMDePrestacion(reg);
    expect(i.facturado).toBe(1500000);    // SAM factura igual el total
    expect(i.base).toBe(1250000);         // 1.000.000 + (500.000 − 250.000)
    expect(i.ingreso).toBe(500000);       // 40% del margen
    app.setInsumoModo('total');           // restaurar default
  });

  it('registrarCobroSAM (por OS) carga el ingreso en caja y no duplica; quitarCobroSAM lo deshace', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-03-01', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    const mov = app.registrarCobroSAM('2026-03', 'OSDE', '2026-03-31');
    expect(mov.tipo).toBe('ingreso');
    expect(mov.monto).toBe(400000);
    expect(app.saldosCaja().ARS.transferencia).toBe(400000);
    expect(() => app.registrarCobroSAM('2026-03', 'OSDE')).toThrow(); // no duplica esa OS
    expect(app.quitarCobroSAM('2026-03', 'OSDE')).toBe(1);
    expect(app.saldosCaja().ARS.transferencia).toBe(0);
  });

  it('cada OS cierra su cobro por separado (pagan en momentos distintos)', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.setContrato('IOMA', faco.grupo, 500000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-03-01', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    app.registrarPrestacion({ fecha: '2026-03-02', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' });
    // Solo paga OSDE, y con una diferencia.
    app.registrarCobroSAM('2026-03', 'OSDE', '2026-03-31', 390000);
    const resumen = app.comparacionCobrosMes('2026-03');
    const osde = resumen.filas.find(f => f.obraSocial === 'OSDE');
    const ioma = resumen.filas.find(f => f.obraSocial === 'IOMA');
    expect(osde.registrado).toBe(true);
    expect(osde.esperado).toBe(400000);
    expect(osde.recibido).toBe(390000);
    expect(osde.diferencia).toBe(-10000);
    expect(ioma.registrado).toBe(false);   // IOMA todavía no pagó
    expect(ioma.esperado).toBe(200000);
    expect(resumen.registradas).toBe(1);
    expect(resumen.pendientes).toBe(1);
    expect(app.saldosCaja().ARS.transferencia).toBe(390000); // solo entró OSDE
  });

  // ── Cada OS su valor: TODAS las prestaciones facturan por contrato de OS ──
  it('la consulta factura por contrato de OS (cada OS su valor)', () => {
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', cons.grupo, 20000, '2026-01-01');
    app.setContrato('IOMA', cons.grupo, 15000, '2026-01-01');
    const rA = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    const rB = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, obraSocial: 'IOMA' });
    expect(app.ingresoSAMDePrestacion(rA).ingreso).toBe(10000);  // consulta: 50% de 20.000
    expect(app.ingresoSAMDePrestacion(rB).ingreso).toBe(7500);   // consulta: 50% de 15.000 (otra OS, otro valor)
  });

  it('la consulta/estudio sin contrato para su OS marca faltaContrato', () => {
    const cons = app.crearPrestacion({ categoria: 'consulta', descripcion: 'Consulta', vigenciaDesde: '2026-01-01' });
    const r = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'consulta', grupoNomenclador: cons.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    const i = app.ingresoSAMDePrestacion(r);
    expect(i.ingreso).toBe(0);
    expect(i.faltaContrato).toBe(true);
  });

  it('el insumo suma a lo facturado también en una práctica con contrato', () => {
    const prac = app.crearPrestacion({ categoria: 'practica', descripcion: 'Práctica', vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', prac.grupo, 30000, '2026-01-01');
    const ins = app.crearPrestacion({ categoria: 'insumo', ivaExento: true, descripcion: 'Descartable', precio: 10000, moneda: 'ARS', costo: 4000, costoMoneda: 'ARS', vigenciaDesde: '2026-01-01' });
    const r = app.registrarPrestacion({ fecha: '2026-03-10', categoria: 'practica', grupoNomenclador: prac.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE', insumos: [ins.grupo] });
    const i = app.ingresoSAMDePrestacion(r);
    expect(i.facturado).toBe(40000);        // contrato 30.000 + insumo 10.000
    expect(i.ingreso).toBe(16000);          // 40%
  });

  // ── Aumento por OS e importación de contratos ──
  it('aumentarContratosOS sube todos los contratos de una OS (redondeo abajo) y versiona', () => {
    const faco = nomFaco();
    const otra = app.crearPrestacion({ categoria: 'cirugia', descripcion: 'Pterigión', precio: 0, vigenciaDesde: '2026-01-01' });
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.setContrato('OSDE', otra.grupo, 500001, '2026-01-01');
    app.setContrato('IOMA', faco.grupo, 800000, '2026-01-01');
    const r = app.aumentarContratosOS('OSDE', 15, '2026-06-01');
    expect(r.actualizados).toBe(2);
    expect(app.valorContrato('OSDE', faco.grupo, '2026-07-01')).toBe(1150000);   // +15%
    expect(app.valorContrato('OSDE', otra.grupo, '2026-07-01')).toBe(575001);    // 575001.15 → 575001
    expect(app.valorContrato('OSDE', faco.grupo, '2026-03-01')).toBe(1000000);   // el pasado no cambia
    expect(app.valorContrato('IOMA', faco.grupo, '2026-07-01')).toBe(800000);    // otra OS intacta
  });

  it('agregarContratoManual crea la prestación (categoría+código+descripción) y le pone el valor de la OS', () => {
    const r = app.agregarContratoManual('OSDE', 'consulta', 'C01', 'Consulta oftalmológica', 20000, '2026-01-01');
    expect(r.creada).toBe(true);
    const item = app.listarPrestaciones({ categoria: 'consulta' }).find(c => c.codigo === 'C01');
    expect(item).toBeTruthy();
    expect(item.descripcion).toBe('Consulta oftalmológica');
    expect(app.valorContrato('OSDE', item.grupo, '2026-03-01')).toBe(20000);
    // Reusar la misma (por código) para otra OS: no la duplica
    const r2 = app.agregarContratoManual('IOMA', 'consulta', 'C01', 'Consulta oftalmológica', 15000, '2026-01-01');
    expect(r2.creada).toBe(false);
    expect(r2.grupo).toBe(item.grupo);
    expect(app.valorContrato('IOMA', item.grupo, '2026-03-01')).toBe(15000);
  });

  it('importarContratos matchea por descripción o código y reporta errores', () => {
    const faco = nomFaco(); // descripción "Faco"
    const r = app.importarContratos([
      { obraSocial: 'OSDE', ref: 'Faco', valor: 900000 },
      { obraSocial: 'OSDE', ref: 'Inexistente', valor: 100000 },
      { obraSocial: 'IOMA', ref: 'faco', valor: 'abc' },
    ], '2026-01-01');
    expect(r.ok).toBe(1);
    expect(r.errores.length).toBe(2);
    expect(app.valorContrato('OSDE', faco.grupo, '2026-03-01')).toBe(900000);
  });

  // ── Control: comparar el 40% esperado contra lo que SAM efectivamente transfirió ──
  it('registrarCobroSAM acepta el monto recibido y calcula la diferencia; comparacionCobroSAM la reporta', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.registrarPrestacion({ fecha: '2026-03-01', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    // Esperado 400.000, pero SAM transfirió 380.000.
    const mov = app.registrarCobroSAM('2026-03', 'OSDE', '2026-03-31', 380000);
    expect(mov.monto).toBe(380000);         // en caja entra lo que realmente cobramos
    expect(mov.esperado).toBe(400000);
    expect(mov.diferencia).toBe(-20000);    // nos pagaron de menos
    const c = app.comparacionCobroSAM('2026-03', 'OSDE');
    expect(c.esperado).toBe(400000);
    expect(c.recibido).toBe(380000);
    expect(c.diferencia).toBe(-20000);
    expect(c.registrado).toBe(true);
  });
});

describe('Contrato por mes (setContratoDeMes) y recálculo', () => {
  it('editar el valor de un mes no cambia los meses anteriores', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');       // rige desde enero
    app.setContratoDeMes('OSDE', faco.grupo, 1200000, '2026-09');     // valor nuevo desde septiembre
    expect(app.valorContrato('OSDE', faco.grupo, '2026-08-15')).toBe(1000000);
    expect(app.valorContrato('OSDE', faco.grupo, '2026-09-15')).toBe(1200000);
    expect(app.vigenciaContrato('OSDE', faco.grupo, '2026-09-15')).toBe('2026-09-01');
  });

  it('el facturado/ingreso de SAM usa el valor del contrato a la fecha de la prestación', () => {
    const faco = nomFaco();
    app.setContrato('OSDE', faco.grupo, 1000000, '2026-01-01');
    app.setContratoDeMes('OSDE', faco.grupo, 1200000, '2026-09');
    // una cirugía en agosto y otra en septiembre
    const pAgo = app.registrarPrestacion({ fecha: '2026-08-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    const pSep = app.registrarPrestacion({ fecha: '2026-09-10', categoria: 'cirugia', grupoNomenclador: faco.grupo, medicoRealizadorId: 501, obraSocial: 'OSDE' });
    expect(app.ingresoSAMDePrestacion(pAgo).facturado).toBe(1000000);   // agosto, valor viejo
    expect(app.ingresoSAMDePrestacion(pSep).facturado).toBe(1200000);   // septiembre, valor nuevo
    expect(app.ingresoSAMDelMes('2026-08').facturado).toBe(1000000);
    expect(app.ingresoSAMDelMes('2026-09').facturado).toBe(1200000);
  });
});
