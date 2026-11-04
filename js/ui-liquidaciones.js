// ═══════════════════════════════════════════════════════════════════════════
//  SAM — UI de LIQUIDACIONES A MÉDICOS (Etapa 6) · zona restringida
// ───────────────────────────────────────────────────────────────────────────
//  Elegís mes + cotización, generás la liquidación de cada médico (borrador),
//  la cerrás (bloquea el período y carga el egreso en caja), y sacás comprobante
//  (PDF por impresión) o mensaje de WhatsApp. Panel aparte para la comisión SAM.
// ═══════════════════════════════════════════════════════════════════════════

function _liqGV(id) { const el = document.getElementById(id); return el ? el.value : ''; }

function renderLiquidaciones() {
  const cont = document.getElementById('liquidacionesTabla');
  if (!cont) return;
  const mes = _liqGV('liqMes');
  if (!mes) { cont.innerHTML = '<p class="muted">Elegí un mes.</p>'; return; }

  // Unión de médicos con honorarios del mes + los que ya tienen liquidación.
  const calc = honorariosDelMes(mes);
  const ids = new Set(calc.map(h => h.medicoId));
  listarLiquidaciones(mes).forEach(l => ids.add(l.medicoId));

  if (ids.size === 0) { cont.innerHTML = '<p class="vacio">No hay honorarios ni liquidaciones para este mes.</p>'; return; }

  const rows = [...ids].map(mid => {
    const hc = calc.find(h => h.medicoId === mid);
    const totalCalc = hc ? hc.total : 0;
    const liq = liquidacionDe(mid, mes);
    const nombre = medicoNombre(mid);
    let estado, acciones;
    if (!liq) {
      const flags = (hc && hc.faltaValor.length) ? '<span class="badge-inactivo">falta valor fijo</span>' : '';
      estado = '<span class="muted">sin generar</span> ' + flags;
      acciones = `<button onclick="generarLiquidacionUI(${mid})">Generar</button>`;
    } else if (liq.estado === 'borrador') {
      const drift = liq.total !== totalCalc ? ` <span class="badge-inactivo" title="El cálculo actual difiere del guardado">cambió (${fmtMoneda(totalCalc, 'ARS')})</span>` : '';
      const faltaP = (liq.faltaValor && liq.faltaValor.length) ? ' <span class="badge-inactivo">falta valor fijo</span>' : '';
      estado = 'Borrador' + drift + faltaP;
      acciones = `
        <button title="Vuelve a calcular el borrador con las prestaciones y valores actuales del mes (por si cambiaron)." onclick="generarLiquidacionUI(${mid})">Regenerar</button>
        <button onclick="cerrarLiquidacionUI(${liq.id})">Cerrar y pagar</button>
        <button onclick="verComprobante(${liq.id})">Comprobante</button>
        <button onclick="copiarWhatsApp(${liq.id})">WhatsApp</button>
        <button class="danger" onclick="eliminarLiquidacionUI(${liq.id})">Eliminar</button>`;
    } else {
      const driftC = liq.total !== totalCalc;
      estado = '<span class="pos">Cerrada</span> <span class="muted">' + escHtml(liq.fechaCierre || '') + '</span>'
        + (driftC ? ` <span class="badge-inactivo" title="Los valores cambiaron después del cierre">⚠ cambió a ${fmtMoneda(totalCalc, 'ARS')}</span>` : '');
      acciones = `
        <button onclick="verComprobante(${liq.id})">Comprobante</button>
        <button onclick="copiarWhatsApp(${liq.id})">WhatsApp</button>
        ${driftC
          ? `<button class="danger" title="Reabre y recalcula con los valores actuales (queda en borrador para revisar y cerrar de nuevo)." onclick="recalcularLiquidacionUI(${liq.id})">Reabrir y regenerar</button>`
          : `<button onclick="reabrirLiquidacionUI(${liq.id})">Reabrir</button>`}`;
    }
    const montoMostrado = liq ? liq.total : totalCalc;
    const detBtn = `<button title="Ver prestación por prestación (fecha, paciente, honorario)" onclick="toggleLiqDetalle(${mid})">Detalle</button>`;
    return `<tr>
      <td>${escHtml(nombre)}</td>
      <td class="num">${fmtMoneda(montoMostrado, 'ARS')}</td>
      <td>${estado}</td>
      <td class="acc">${detBtn} ${acciones}</td>
    </tr>
    <tr class="liqdet-row" id="liqdet_${mid}" hidden><td colspan="4" style="background:#f8fafc;padding:4px 10px">${_detalleLiquidacionHTML(mid, mes)}</td></tr>`;
  }).join('');

  // Resumen del mes (estilo OIP): total a pagar + estados.
  // "A pagar este mes" = lo que efectivamente tocaría pagar: el total de la liquidación
  // si ya está generada, o el cálculo en vivo si todavía no (así no muestra $0 cuando
  // aún no generaste nada pero la tabla ya dice cuánto va cada médico).
  const liqs = listarLiquidaciones(mes);
  const totalMes = [...ids].reduce((s, mid) => {
    const l = liquidacionDe(mid, mes);
    const hc = calc.find(h => h.medicoId === mid);
    return s + (l ? l.total : (hc ? hc.total : 0));
  }, 0);
  const nCerradas = liqs.filter(l => l.estado === 'cerrada').length;
  const nBorr = liqs.filter(l => l.estado === 'borrador').length;
  const nSinGen = [...ids].filter(mid => !liquidacionDe(mid, mes)).length;
  const tile = (t, v, cls) => `<div class="saldo-card ${cls || ''}"><div class="saldo-titulo">${t}</div><div class="saldo-monto">${v}</div></div>`;
  const resumen = `<div class="saldos" style="margin-bottom:18px">
    ${tile('A pagar este mes', fmtMoneda(totalMes, 'ARS'), 'total')}
    ${tile('Médicos', ids.size)}
    ${tile('Cerradas (pagadas)', nCerradas)}
    ${tile('Borradores', nBorr + (nSinGen ? ' · ' + nSinGen + ' s/generar' : ''))}
  </div>`;

  cont.innerHTML = resumen + `
    <table class="tabla">
      <thead><tr><th>Médico</th><th class="num">A depositar</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

// Etiquetas por categoría para el detalle: emoji, singular, plural y si lleva desglose
// por tipo (consultas no; estudios/cirugías/prácticas/derivaciones sí: "cuáles").
const _CAT_DET = {
  consulta: ['🩺', 'consulta', 'consultas', false],
  realizacion_estudio: ['🔬', 'estudio', 'estudios', true],
  practica: ['🧪', 'práctica', 'prácticas', true],
  cirugia: ['🔪', 'cirugía', 'cirugías', true],
  derivacion: ['↪️', 'derivación', 'derivaciones', true],
  otros: ['•', 'prestación', 'prestaciones', true],
};
const _ORDEN_DET = ['consulta', 'realizacion_estudio', 'practica', 'cirugia', 'derivacion', 'otros'];

// ── Detalle expandible por médico: DÍA POR DÍA ──
// Para cada día: cuántas atenciones hubo y CUÁLES (consultas: cuántas; estudios/
// cirugías/prácticas: cuántas y de qué tipo, con el nombre). Si ya hay liquidación
// generada usa su detalle "congelado"; si no, calcula en vivo con los datos del mes.
function _detalleLiquidacionHTML(medicoId, mes) {
  const mid = Number(medicoId);
  const liq = liquidacionDe(mid, mes);
  const fuente = (liq && liq.detalle && liq.detalle.length) ? liq.detalle : honorariosDeMedico(mid, mes).detalle;
  // Normalizamos a entradas con fecha, categoría, descripción, cantidad, rol y monto.
  const entradas = fuente.map(d => {
    const reg = DB.prestacionesRealizadas.find(r => r.id === d.prestacionId);
    const categoria = reg ? reg.categoria : (d.rol === 'derivador' ? 'derivacion' : 'otros');
    const cantidad = (d.cantidad != null) ? Math.max(1, Math.floor(Number(d.cantidad) || 1))
      : (reg ? Math.max(1, Math.floor(Number(reg.cantidad) || 1)) : 1);
    return { fecha: d.fecha || '', categoria, descripcion: d.descripcion || '', cantidad, rol: d.rol, monto: d.monto };
  });
  if (!entradas.length) return '<p class="muted" style="margin:8px 0">Sin prestaciones para este médico en el mes.</p>';

  // Agrupar por día → por categoría (con desglose por tipo).
  const dias = {};
  entradas.forEach(e => {
    const dd = (dias[e.fecha] = dias[e.fecha] || { atenciones: 0, monto: 0, cats: {} });
    dd.monto += e.monto;
    const catKey = e.rol === 'derivador' ? 'derivacion' : (_CAT_DET[e.categoria] ? e.categoria : 'otros');
    const c = (dd.cats[catKey] = dd.cats[catKey] || { n: 0, tipos: {} });
    c.n += e.cantidad;
    c.tipos[e.descripcion] = (c.tipos[e.descripcion] || 0) + e.cantidad;
    if (e.rol !== 'derivador') dd.atenciones += e.cantidad;   // "atenciones" = lo que atendió (no las derivaciones)
  });

  const tiposTxt = (tipos, conNombres) => {
    if (!conNombres) return '';
    const parts = Object.entries(tipos).sort((a, b) => b[1] - a[1]).map(([desc, n]) => escHtml(desc) + (n > 1 ? ' ×' + n : ''));
    return parts.length ? ' <span class="muted">(' + parts.join(', ') + ')</span>' : '';
  };

  const fechas = Object.keys(dias).sort();
  const filas = fechas.map(f => {
    const dd = dias[f];
    const p = f.split('-');
    const fechaLbl = p.length === 3 ? `${p[2]}/${p[1]}` : escHtml(f);
    const quePaso = _ORDEN_DET.filter(c => dd.cats[c]).map(c => {
      const [emoji, sing, plur, conNombres] = _CAT_DET[c];
      const n = dd.cats[c].n;
      return `${emoji} ${n} ${n === 1 ? sing : plur}${tiposTxt(dd.cats[c].tipos, conNombres)}`;
    }).join(' · ');
    return `<tr>
      <td style="white-space:nowrap">${fechaLbl}</td>
      <td class="num">${dd.atenciones || '—'}</td>
      <td>${quePaso}</td>
      <td class="num">${fmtMoneda(dd.monto, 'ARS')}</td>
    </tr>`;
  }).join('');

  const totAt = fechas.reduce((s, f) => s + dias[f].atenciones, 0);
  const totMonto = entradas.reduce((s, e) => s + e.monto, 0);
  return `<table class="tabla" style="margin:8px 0">
      <thead><tr><th>Día</th><th class="num">Atenciones</th><th>Qué se hizo</th><th class="num">Honorario</th></tr></thead>
      <tbody>${filas}</tbody>
      <tfoot><tr><th>${fechas.length} día${fechas.length !== 1 ? 's' : ''}</th><th class="num">${totAt}</th><th style="text-align:right">Total a depositar</th><th class="num">${fmtMoneda(totMonto, 'ARS')}</th></tr></tfoot>
    </table>`;
}

function toggleLiqDetalle(medicoId) {
  const el = document.getElementById('liqdet_' + Number(medicoId));
  if (el) el.hidden = !el.hidden;
}

function generarLiquidacionUI(medicoId) {
  const mes = _liqGV('liqMes');
  const yaExistia = !!liquidacionDe(Number(medicoId), mes);
  let liq;
  try { liq = generarLiquidacion(medicoId, mes); }
  catch (e) { avisoUI(e.message); return; }
  renderLiquidaciones();
  // Regenerar (borrador que ya existía) no cambia de fila, así que sin aviso
  // parecía que "no hacía nada". Confirmamos con el total recalculado.
  if (yaExistia && liq) {
    const falta = (liq.faltaValor && liq.faltaValor.length)
      ? ' Faltan valores fijos de: ' + liq.faltaValor.map(f => (typeof f === 'string' ? f : f.descripcion || '')).join(', ') + '.'
      : '';
    avisoUI('Liquidación de ' + medicoNombre(Number(medicoId)) + ' regenerada con los datos actuales del mes.\n\nTotal a depositar: ' + fmtMoneda(liq.total, 'ARS') + '.' + falta, 'Liquidación regenerada');
  }
}

function cerrarLiquidacionUI(id) {
  confirmarUI('¿Cerrar la liquidación? Se carga el egreso en caja y se bloquea el período (podés reabrirla después).').then(ok => {
    if (!ok) return;
    try { cerrarLiquidacion(id); }
    catch (e) { avisoUI(e.message); return; }
    if (typeof sincronizarUI === 'function') sincronizarUI(); else { renderLiquidaciones(); if (typeof renderCaja === 'function') renderCaja(); }
  });
}

function reabrirLiquidacionUI(id) {
  confirmarUI('¿Reabrir? Se quita el egreso de caja y se desbloquea el período.').then(ok => {
    if (!ok) return;
    reabrirLiquidacion(id);
    if (typeof sincronizarUI === 'function') sincronizarUI(); else { renderLiquidaciones(); if (typeof renderCaja === 'function') renderCaja(); }
  });
}

function eliminarLiquidacionUI(id) {
  confirmarUI('¿Eliminar esta liquidación? Queda en auditoría.').then(ok => {
    if (!ok) return;
    eliminarLiquidacion(id);
    if (typeof sincronizarUI === 'function') sincronizarUI(); else { renderLiquidaciones(); if (typeof renderCaja === 'function') renderCaja(); }
  });
}

// ═══════════════════════════════════════════════════════════════════════════
//  RECÁLCULO RETROACTIVO: valores que llegan tarde (ej. en octubre, los de sept.)
// ───────────────────────────────────────────────────────────────────────────
//  Si se corrige un valor a médico, las liquidaciones ya generadas de meses
//  pasados quedan "desactualizadas" (su total guardado difiere del recalculado).
//  Se ofrece reabrir (si están cerradas) y regenerar con los valores nuevos.
// ═══════════════════════════════════════════════════════════════════════════

// Liquidaciones cuyo total guardado ya no coincide con el cálculo actual.
function liquidacionesDesactualizadas() {
  return (DB.pagosMedicos || [])
    .map(liq => ({ liq, totalNuevo: honorariosDeMedico(liq.medicoId, liq.mes).total }))
    .filter(x => x.totalNuevo !== x.liq.total);
}

// Reabre (si está cerrada) y regenera una liquidación con los valores actuales.
// Queda en BORRADOR para que el usuario la revise y la cierre de nuevo.
function recalcularLiquidacion(id) {
  const liq = DB.pagosMedicos.find(p => p.id === Number(id));
  if (!liq) return false;
  if (liq.estado === 'cerrada') reabrirLiquidacion(liq.id);
  return generarLiquidacion(liq.medicoId, liq.mes);
}

function recalcularLiquidacionUI(id) {
  const liq = DB.pagosMedicos.find(p => p.id === Number(id));
  if (!liq) return;
  const nombre = medicoNombre(liq.medicoId);
  const msg = liq.estado === 'cerrada'
    ? `¿Reabrir y regenerar la liquidación de ${nombre} (${liq.mes})? Se quita el egreso de la caja y queda en borrador con los valores nuevos, para que la revises y la cierres de nuevo.`
    : `¿Regenerar la liquidación de ${nombre} (${liq.mes}) con los valores actuales?`;
  confirmarUI(msg).then(ok => {
    if (!ok) return;
    recalcularLiquidacion(id);
    if (typeof sincronizarUI === 'function') sincronizarUI(); else { renderLiquidaciones(); if (typeof renderCaja === 'function') renderCaja(); }
  });
}

// Tras cambiar un valor a médico: si hay liquidaciones afectadas, ofrecer
// recalcularlas en 1 paso (lo que el usuario eligió: "automático").
function ofrecerRecalcularAfectadas() {
  const afec = liquidacionesDesactualizadas();
  if (!afec.length) return;
  const lista = afec.map(a => '• ' + medicoNombre(a.liq.medicoId) + ' — ' + a.liq.mes
    + (a.liq.estado === 'cerrada' ? ' (cerrada)' : ' (borrador)')
    + ': ' + fmtMoneda(a.liq.total, 'ARS') + ' → ' + fmtMoneda(a.totalNuevo, 'ARS')).join('\n');
  confirmarUI('El cambio de valores afecta liquidaciones ya generadas:\n\n' + lista
    + '\n\n¿Reabrir las cerradas y regenerarlas con los valores nuevos? Quedan en borrador para revisar y cerrar de nuevo.').then(ok => {
    if (!ok) return;
    afec.forEach(a => recalcularLiquidacion(a.liq.id));
    if (typeof sincronizarUI === 'function') sincronizarUI();
    avisoUI('Se regeneraron ' + afec.length + ' liquidación(es) con los valores nuevos. Revisalas y cerralas en Pagos ▸ Liquidaciones del mes.', 'Recalculado');
  });
}

// ── Historial de pagos: todas las liquidaciones CERRADAS, de todos los meses ──
function renderHistorialPagos() {
  const cont = document.getElementById('histPagosTabla');
  if (!cont) return;
  const cerradas = (DB.pagosMedicos || [])
    .filter(p => p.estado === 'cerrada')
    .sort((a, b) => (a.mes < b.mes ? 1 : a.mes > b.mes ? -1 : (medicoNombre(a.medicoId) < medicoNombre(b.medicoId) ? -1 : 1)));
  if (!cerradas.length) { cont.innerHTML = '<p class="vacio">Todavía no hay pagos cerrados. Cerrá una liquidación en «Liquidaciones del mes».</p>'; return; }
  const total = cerradas.reduce((s, l) => s + l.total, 0);
  const rows = cerradas.map(l => `<tr>
      <td>${escHtml(l.mes)}</td>
      <td>${escHtml(medicoNombre(l.medicoId))}</td>
      <td>${escHtml(l.fechaCierre || '')}</td>
      <td class="num">${fmtMoneda(l.total, 'ARS')}</td>
      <td class="acc">
        <button onclick="verComprobante(${l.id})">Comprobante</button>
        <button onclick="copiarWhatsApp(${l.id})">WhatsApp</button>
      </td>
    </tr>`).join('');
  cont.innerHTML = `
    <table class="tabla">
      <thead><tr><th>Mes</th><th>Médico</th><th>Pagado el</th><th class="num">Monto</th><th>Comprobante</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><th colspan="3" style="text-align:right">Total pagado</th><th class="num">${fmtMoneda(total, 'ARS')}</th><th></th></tr></tfoot>
    </table>`;
}

// ── WhatsApp: muestra el mensaje en un modal para copiar ──
function copiarWhatsApp(id) {
  const l = DB.pagosMedicos.find(p => p.id === Number(id));
  if (!l) return;
  copiarTextoUI('WhatsApp — ' + medicoNombre(l.medicoId) + ' · ' + l.mes, mensajeLiquidacionWhatsApp(l));
}

// ── Comprobante en PDF (ventana de impresión) ──
function verComprobante(id) {
  const l = DB.pagosMedicos.find(p => p.id === Number(id));
  if (!l) return;
  const med = DB.medicos.find(m => m.id === l.medicoId);
  const filas = l.detalle.map(d => `
    <tr>
      <td>${escHtml(d.fecha)}</td>
      <td>${escHtml(d.descripcion)}</td>
      <td>${escHtml(d.paciente || '')}</td>
      <td>${d.rol === 'derivador' ? 'Derivador' : 'Realizador'}</td>
      <td style="text-align:right">${fmtMoneda(d.monto, 'ARS')}</td>
    </tr>`).join('');
  const html = `
    <h1>OFTA — Oftalmología</h1>
    <h2>Comprobante de liquidación — ${escHtml(l.mes)}</h2>
    <p><strong>Médico:</strong> ${escHtml(med ? med.nombre : '')}<br>
       <strong>Estado:</strong> ${l.estado === 'cerrada' ? 'Cerrada (' + escHtml(l.fechaCierre || '') + ')' : 'Borrador'}
    </p>
    <table>
      <thead><tr><th>Fecha</th><th>Prestación</th><th>Paciente</th><th>Rol</th><th style="text-align:right">Honorario</th></tr></thead>
      <tbody>${filas}</tbody>
      <tfoot><tr><th colspan="4" style="text-align:right">TOTAL A DEPOSITAR</th><th style="text-align:right">${fmtMoneda(l.total, 'ARS')}</th></tr></tfoot>
    </table>
    <p style="margin-top:24px;color:#666">Pago por transferencia bancaria. Comprobante generado el ${hoyISO()}.</p>`;
  mostrarDocModal('Liquidación ' + l.mes + ' — ' + (med ? med.nombre : ''), html);
}
