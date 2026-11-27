// ═══════════════════════════════════════════════════════════════════════════
//  SAM — UI de PAGOS A MÉDICOS (valores fijos)
// ───────────────────────────────────────────────────────────────────────────
//  Vive en Admin ▸ Pagos a médicos. Dos bloques:
//   1) Valores fijos por tipo (consulta/estudio/cirugía/práctica/derivación):
//      general + override por médico, con vigencia.
//   2) Vista previa: cuánto le toca a cada médico en el mes.
// ═══════════════════════════════════════════════════════════════════════════

function _catValLabel(id) { return (CATEGORIAS_VALOR_MEDICO.find(c => c.id === id) || {}).label || id; }

// ── Historial de cambios de UN valor (categoría + médico-o-general + ítem opcional) ──
// Lista todas las versiones guardadas, de la más nueva a la más vieja, mostrando
// desde/hasta y el valor. Así se ve que cada cambio NO pisa lo anterior: queda apilado.
function _historialValorHTML(categoria, medicoId, grupo) {
  const mid = (medicoId != null && medicoId !== '') ? Number(medicoId) : null;
  const g = (grupo != null && grupo !== '') ? Number(grupo) : null;
  const vers = (DB.valoresMedico || [])
    .filter(v => v.categoria === categoria
      && (v.medicoId != null ? Number(v.medicoId) : null) === mid
      && (v.grupo != null ? Number(v.grupo) : null) === g)
    .sort((a, b) => (a.vigenciaDesde < b.vigenciaDesde ? 1 : -1));   // más nuevo primero
  if (!vers.length) return '<p class="muted" style="margin:6px 0;font-size:12px">Sin cambios guardados todavía para este valor.</p>';
  const items = vers.map((v, i) => {
    const etiqueta = v.modo === 'pct' ? (v.valor + '%') : fmtMoneda(v.valor, 'ARS');
    const hasta = v.vigenciaHasta ? ('hasta ' + v.vigenciaHasta.slice(0, 7)) : '<strong>vigente</strong>';
    const actual = i === 0 && !v.vigenciaHasta ? ' ← actual' : '';
    return `<li style="padding:2px 0">rige desde <strong>${escHtml(v.vigenciaDesde.slice(0, 7))}</strong> ${hasta} → <strong>${etiqueta}</strong>${actual}</li>`;
  }).join('');
  return `<div style="padding:8px 4px">
    <div class="muted" style="font-size:11px;margin-bottom:4px">Historial de cambios (se graban uno sobre otro, sin pisar lo anterior):</div>
    <ul style="margin:0;padding-left:18px;font-size:12px">${items}</ul>
  </div>`;
}

function toggleValorHistorial(id) {
  const el = document.getElementById(id + '_hist');
  if (el) el.hidden = !el.hidden;
}

// ── Pagos a médicos: tabla EDITABLE en el lugar ──
// Un selector arriba elige el alcance: General (todos) o un médico puntual.
// Cada fila muestra el valor actual, editable; "Guardar" corrige en el lugar.
function renderValoresMedico() {
  const cont = document.getElementById('valoresTabla');
  if (!cont) return;

  const sel = document.getElementById('valScope');
  if (sel) {
    const cur = sel.value;
    sel.innerHTML = '<option value="">General (todos los médicos)</option>' +
      getMedicosActivos().sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'))
        .map(m => `<option value="${m.id}">${escHtml(m.nombre)}</option>`).join('');
    if (cur) sel.value = cur;
  }
  const mid = (sel && sel.value) ? Number(sel.value) : null;
  const catFiltro = (document.getElementById('valCat') || {}).value || '';
  const q = (((document.getElementById('valBuscar') || {}).value) || '').trim().toLowerCase();
  const coincide = txt => !q || (txt || '').toLowerCase().includes(q);
  // Mes elegido: la tabla muestra los valores vigentes EN ese mes; al guardar, el
  // valor rige desde ese mes. Sin selector → mes actual.
  const mesSel = (document.getElementById('valMes') || {}).value || hoyISO().slice(0, 7);
  const fecha = mesSel + '-01';

  // Sugerencia: menor y promedio de los contratos (entre OS) de cada prestación,
  // y el % que SAM nos paga (consultas 50%, resto 40%) de cada uno.
  const pctDe = cat => (typeof porcentajeSAMDe === 'function') ? porcentajeSAMDe(cat) : 40;
  const compMap = {};
  (typeof comparativaContratos === 'function' ? comparativaContratos(fecha) : []).forEach(r => { compMap[r.grupo] = r; });
  const p40 = (v, cat) => Math.floor(v * pctDe(cat) / 100);
  const celdaSug = (grupo, categoria) => {
    const r = grupo != null ? compMap[grupo] : null;
    if (!r) return '<td class="muted">—</td><td class="muted">—</td>';
    const pc = pctDe(categoria);
    return `<td class="muted" title="Contrato más barato entre obras sociales">${fmtMoneda(r.menorValor, 'ARS')} <span style="font-size:11px">(${escHtml(r.menorOS)})</span><br><span style="font-size:11px">${pc}%: <strong>${fmtMoneda(p40(r.menorValor, categoria), 'ARS')}</strong></span></td>`
      + `<td class="muted" title="Promedio de los contratos${r.cantidadOS > 1 ? ' de ' + r.cantidadOS + ' OS' : ''}">${fmtMoneda(r.promedio, 'ARS')}<br><span style="font-size:11px">${pc}%: <strong>${fmtMoneda(p40(r.promedio, categoria), 'ARS')}</strong></span></td>`;
  };

  // Etiqueta de un valor según su modo: "$12.000" (fijo) o "20%" (porcentaje).
  const valLabel = v => v == null ? '—' : (v.modo === 'pct' ? (v.valor + '%') : fmtMoneda(v.valor, 'ARS'));

  // Fila editable de un valor por categoría (+ grupo opcional = tipo puntual).
  const fila = (label, categoria, grupo) => {
    const esItem = grupo != null;
    const id = 'vm_' + categoria + '_' + (grupo || 'g') + '_' + (mid || 'gen');
    // Valor EFECTIVO que rige hoy en esta fila (puede venir HEREDADO del general).
    const efectivoRec = valorMedicoVigente(categoria, mid, fecha, grupo);
    // Origen que tendría un valor PROPIO de esta fila (no heredado):
    //   general (sin médico): fila general → 'general', fila de ítem → 'item'
    //   con médico elegido   : fila general → 'medico',  fila de ítem → 'medico_item'
    const origenPropio = (mid != null) ? (esItem ? 'medico_item' : 'medico') : (esItem ? 'item' : 'general');
    const esPropio = !!(efectivoRec && efectivoRec.origen === origenPropio);
    // CLAVE: solo pre-cargamos el input si el valor es PROPIO de esta fila. Si lo
    // hereda (del general), la fila va VACÍA con un placeholder "usa el general $X",
    // así editar una fila de ítem/médico es una decisión explícita y no se pisa sin querer.
    const shown = esPropio ? efectivoRec : null;
    const valorInput = esPropio ? shown.valor : '';
    const modo = shown ? (shown.modo || 'fijo') : 'fijo';
    const ph = esPropio ? 'sin definir'
      : (efectivoRec ? 'usa ' + valLabel(efectivoRec) : (mid != null ? '(usa el general)' : 'sin definir'));

    // "rige desde" del valor que rige hoy acá + si es heredado + botón Historial.
    const vigDesde = vigenciaValorMedico(categoria, mid, fecha, grupo) || vigenciaValorMedico(categoria, null, fecha, grupo);
    const rigeTxt = vigDesde ? `rige desde ${escHtml(vigDesde.slice(0, 7))}` : 'sin valor';
    const heredaTxt = (!esPropio && efectivoRec) ? ' · <span title="Esta fila usa el valor general. Cargá un número solo si querés un valor propio para esta prestación o médico.">heredado</span>' : '';
    const histBtn = `<button onclick="toggleValorHistorial('${id}')" style="font-size:11px;padding:2px 6px;margin-top:3px" title="Ver todos los cambios guardados de este valor (uno sobre otro)">Historial</button>`;
    const hint = `<div style="font-size:11px">${rigeTxt}${heredaTxt}</div>${histBtn}`;

    // Rojo si el pago supera lo que SAM te deja: en $ = % del contrato más barato; en % = el propio %.
    // Consultas usan 50%, el resto 40%.
    const pctCat = pctDe(categoria);
    const r = grupo != null ? compMap[grupo] : null;
    const techo = r ? p40(r.menorValor, categoria) : null;
    const efectivo = Number((valorInput !== '' && valorInput != null) ? valorInput : (efectivoRec ? efectivoRec.valor : 0)) || 0;
    const excede = modo === 'pct' ? (efectivo > pctCat) : (techo != null && efectivo > techo);
    const avisoTit = modo === 'pct'
      ? 'Pagás más del ' + pctCat + '% (lo que SAM te deja por la prestación)'
      : (techo != null ? 'Pagás más que el ' + pctCat + '% del contrato más barato (' + fmtMoneda(techo, 'ARS') + ')' : '');
    const inpStyle = excede ? 'width:88px;border:2px solid var(--danger);background:#fdecec' : 'width:88px';
    return `<tr>
      <td>${escHtml(label)}${excede ? ' <span title="' + avisoTit + '" style="color:var(--danger)">⚠</span>' : ''}</td>
      <td><div style="display:flex;gap:4px;align-items:center">
        <input type="text" inputmode="decimal" id="${id}" value="${valorInput}" style="${inpStyle}" placeholder="${escHtml(ph)}">
        <select id="${id}_modo" style="width:48px" title="Monto fijo ($) o porcentaje (%) del valor de la prestación">
          <option value="fijo"${modo === 'fijo' ? ' selected' : ''}>$</option>
          <option value="pct"${modo === 'pct' ? ' selected' : ''}>%</option>
        </select>
      </div>
      <div style="display:flex;gap:4px;align-items:center;margin-top:4px">
        <span style="font-size:11px;color:var(--text2)" title="Desde qué mes rige este valor (en adelante, hasta el próximo cambio). Cambialo para corregir un mes pasado; el valor anterior queda guardado en el Historial.">rige desde</span>
        <input type="month" id="${id}_desde" value="${escHtml(mesSel)}" style="font-size:12px;width:120px">
      </div></td>
      ${celdaSug(grupo, categoria)}
      <td class="muted">${hint}</td>
      <td class="acc"><button onclick="guardarValorInlineUI('${categoria}',${grupo || 'null'},${mid || 'null'},'${id}')">Guardar</button></td>
    </tr>
    <tr class="vm-hist" id="${id}_hist" hidden><td colspan="6" style="background:#f8fafc;padding:0 10px">${_historialValorHTML(categoria, mid, grupo)}</td></tr>`;
  };

  const encabezado = titulo => `<tr><td colspan="6" style="background:#f8fafc;font-weight:600">${escHtml(titulo)}</td></tr>`;

  // Bloque de una categoría: fila «general» (respaldo) + una fila por tipo del nomenclador.
  const bloque = (categoria, titulo, items, etiquetaGeneral) => {
    const rows = [];
    if (coincide('general ' + titulo)) rows.push(fila(etiquetaGeneral || ('General — toda la categoría'), categoria, null));
    items.filter(it => coincide(it.descripcion)).forEach(it => rows.push(fila(it.descripcion, categoria, it.grupo)));
    return rows.length ? encabezado(titulo) + rows.join('') : '';
  };

  const consultas = listarPrestaciones({ categoria: 'consulta', incluirInactivos: false });
  const estudios = listarPrestaciones({ categoria: 'realizacion_estudio', incluirInactivos: false });
  const practicas = listarPrestaciones({ categoria: 'practica', incluirInactivos: false });
  const cirugias = listarPrestaciones({ categoria: 'cirugia', incluirInactivos: false });

  const mostrar = c => !catFiltro || catFiltro === c;
  let cuerpo = '';
  if (mostrar('consulta')) cuerpo += bloque('consulta', 'Consultas', consultas, 'Consulta (valor general)');
  if (mostrar('realizacion_estudio')) cuerpo += bloque('realizacion_estudio', 'Estudios', estudios, 'Estudio (valor general)');
  if (mostrar('practica')) cuerpo += bloque('practica', 'Prácticas', practicas, 'Práctica (valor general)');
  if (mostrar('cirugia')) cuerpo += bloque('cirugia', 'Cirugías', cirugias, 'Cirugía (valor general)');

  // Derivación: valor al derivador. General siempre; por tipo al filtrar «Derivaciones».
  if (mostrar('derivacion')) {
    const rows = [];
    if (coincide('general derivacion derivación')) rows.push(fila('Derivación (valor general)', 'derivacion', null));
    if (catFiltro === 'derivacion') {
      [...cirugias, ...estudios, ...practicas]
        .filter(it => coincide(it.descripcion))
        .forEach(it => rows.push(fila('↪ ' + it.descripcion, 'derivacion', it.grupo)));
    }
    if (rows.length) cuerpo += encabezado('Derivaciones (al médico que deriva)') + rows.join('');
  }

  // Insumos: pago fijo por colocarlos (siempre general, no por médico).
  if (mid == null && mostrar('insumo')) {
    const insumos = listarPrestaciones({ categoria: 'insumo', incluirInactivos: false })
      .filter(v => coincide(v.descripcion));
    if (insumos.length) {
      cuerpo += encabezado('Insumos (pago por colocarlos)') + insumos.map(v => `
        <tr>
          <td>${escHtml(v.descripcion)}</td>
          <td><input type="text" inputmode="decimal" id="vmi_${v.grupo}" value="${v.honorarioMedico != null ? v.honorarioMedico : ''}" style="width:120px" placeholder="0"></td>
          <td class="muted">—</td>
          <td class="muted">—</td>
          <td class="muted">por colocarlo</td>
          <td class="acc"><button onclick="guardarHonInsumoInlineUI(${v.grupo})">Guardar</button></td>
        </tr>`).join('');
    }
  }

  if (!cuerpo) cuerpo = '<tr><td colspan="6" class="muted">Sin prestaciones para ese filtro. Cargá el nomenclador/contratos primero.</td></tr>';

  cont.innerHTML = `
    <table class="tabla">
      <thead><tr><th>Prestación</th><th>Pago al médico</th><th>Menor contrato</th><th>Promedio contratos</th><th></th><th></th></tr></thead>
      <tbody>${cuerpo}</tbody>
    </table>
    <p class="muted" style="margin-top:6px"><span style="color:var(--danger)">⚠ En rojo</span>: el pago supera lo que SAM te deja por esa prestación (${pctDe('consulta')}% en consultas, ${porcentajeSAM()}% en el resto, del contrato más barato). ${mid == null
      ? 'Valores generales (todos los médicos). La fila «valor general» de cada bloque se usa cuando un tipo puntual no tiene valor propio. Elegí un médico arriba para ponerle un valor especial. En «Derivaciones» elegí esa categoría para fijar el pago por tipo derivado.'
      : 'Valor especial para <strong>' + escHtml(medicoNombre(mid)) + '</strong>. Vacío = usa el general. Los insumos son siempre generales.'}</p>`;
}

function guardarValorInlineUI(categoria, grupo, medicoId, inputId) {
  const el = document.getElementById(inputId);
  const v = el ? el.value.trim() : '';
  if (v === '') return;  // vacío = sin cambio (para el override vacío usá "quitar" — próxima)
  // Acepta el formato argentino ("15.000", "15000,50"): type=number descartaba la coma
  // y leía "15.000" como 15, por eso "no se guardaba" bien.
  const monto = parseMontoAR(v);
  if (isNaN(monto) || monto < 0) { avisoUI('El valor debe ser un número válido. Ej: 15000 · 15.000 · 15.000,50'); return; }
  const modoEl = document.getElementById(inputId + '_modo');
  const modo = modoEl ? modoEl.value : 'fijo';
  // "rige desde" propio de la fila (más directo que depender del selector de arriba).
  // Si queda vacío, cae al mes que se está viendo (#valMes) o al mes actual.
  const desdeEl = document.getElementById(inputId + '_desde');
  const mes = (desdeEl && desdeEl.value)
    ? desdeEl.value
    : ((document.getElementById('valMes') || {}).value || hoyISO().slice(0, 7));
  try { setValorMedicoDeMes(categoria, medicoId || null, monto, mes, grupo || null, modo); }
  catch (e) { avisoUI(e.message); return; }
  if (typeof sincronizarUI === 'function') sincronizarUI(); else renderValoresMedico();
  if (typeof ofrecerRecalcularAfectadas === "function") ofrecerRecalcularAfectadas();
}

function guardarHonInsumoInlineUI(grupo) {
  const el = document.getElementById('vmi_' + grupo);
  const v = el ? el.value.trim() : '';
  const monto = v === '' ? 0 : parseMontoAR(v);
  if (isNaN(monto) || monto < 0) { avisoUI('El valor debe ser un número válido. Ej: 15000 · 15.000 · 15.000,50'); return; }
  try { setHonorarioMedicoInsumo(grupo, monto); }
  catch (e) { avisoUI(e.message); return; }
  if (typeof sincronizarUI === 'function') sincronizarUI(); else renderValoresMedico();
  if (typeof ofrecerRecalcularAfectadas === "function") ofrecerRecalcularAfectadas();
}

// La vista previa de pagos del mes se unificó con «Pagos a médicos» (renderLiquidaciones):
// ese panel ya lista a cada médico con su total y permite expandir el detalle, generar,
// enviar y cerrar. Así hay UN solo lugar para la preliquidación y el pago.
