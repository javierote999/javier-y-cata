// Lógica pura de la app (sin DOM ni red). Se prueba con Node.

export const TABLAS = {
  personas:    ['id', 'nombre', 'color'],
  tipos:       ['id', 'nombre', 'icono', 'orden', 'activo'],
  movimientos: ['id', 'fecha', 'mes', 'persona_id', 'direccion', 'monto', 'moneda', 'tipo_cambio', 'monto_clp', 'tipo_id', 'descripcion', 'origen', 'cierre_id'],
  recurrentes: ['id', 'nombre', 'monto', 'moneda', 'frecuencia', 'dia', 'tipo_id', 'paga', 'automatizable', 'notas', 'activo'],
  aportes:     ['id', 'mes', 'persona_id', 'monto', 'excepcion', 'motivo'],
  cierres:     ['id', 'mes', 'resumen', 'transferencias', 'confirmado_javier', 'confirmado_cata', 'cerrado_en'],
  saldos:      ['id', 'fecha', 'cuenta', 'saldo', 'facturado', 'no_facturado', 'proximo_pago', 'notas'],
  tareas:      ['id', 'titulo', 'notas', 'responsable_id', 'vence', 'estado', 'repeticion', 'completada_en'],
  lugares:     ['id', 'nombre', 'icono', 'orden'],
  compras:     ['id', 'lugar_id', 'nombre', 'detalle', 'cantidad', 'link', 'pedido_por', 'comprado', 'comprado_por', 'comprado_en'],
  calendario:  ['id', 'titulo', 'fecha', 'hora', 'todo_el_dia', 'tipo', 'notas'],
  fichas:      ['id', 'persona_id', 'etiqueta', 'valor', 'orden', 'titular', 'grupo'],
};
// Solo de Javier: se guardan en su Sheet privado, nunca en el compartido.
export const TABLAS_PRIVADAS = {
  obj_dias:    ['id', 'comida', 'pantalla', 'limpio', 'ejercicio', 'leer', 'adicciones'],
  mis_tareas:  ['id', 'titulo', 'cat', 'fecha', 'hecha', 'avances', 'notas'],
  go_partidas: ['id', 'fecha', 'N', 'nivel', 'color', 'gane', 'margen', 'motivo', 'jugadas', 'sgf'],
};
export const COMUNES = ['creado_por', 'creado_en', 'actualizado_en', 'borrado'];

export const verdadero = (v) => v === true || v === 'TRUE' || v === 'true';

/** Orden total de eventos: por tiempo y, si empatan, por id. */
export function compararEventos(a, b) {
  if (a.ts !== b.ts) return a.ts < b.ts ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Convierte la lista de eventos en el estado actual.
 * Cada evento trae los campos que cambió; se mezclan en orden de tiempo.
 * Devuelve { tabla: Map(id -> registro) } incluyendo borrados (marcados borrado=true).
 */
export function reducir(eventos, tablas = TABLAS) {
  const estado = {};
  for (const t of Object.keys(tablas)) estado[t] = new Map();
  const orden = [...eventos].sort(compararEventos);
  for (const e of orden) {
    const tabla = estado[e.entidad];
    if (!tabla) continue;
    const actual = tabla.get(e.entidad_id) || { id: e.entidad_id };
    if (e.accion === 'delete') {
      actual.borrado = true;
    } else {
      Object.assign(actual, e.datos || {});
      if (!actual.creado_en) actual.creado_en = e.ts;
      if (!actual.creado_por) actual.creado_por = e.autor;
    }
    actual.actualizado_en = e.ts;
    tabla.set(e.entidad_id, actual);
  }
  return estado;
}

/** Registros vivos (no borrados) de una tabla, como arreglo. */
export function vivos(estado, tabla) {
  return [...(estado[tabla]?.values() || [])].filter((r) => !verdadero(r.borrado));
}

/* ---------- Fechas ---------- */

export function hoyISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export const mesDe = (fecha) => String(fecha || '').slice(0, 7);
export function mesAnterior(mes) {
  let [y, m] = mes.split('-').map(Number);
  m -= 1;
  if (m === 0) { m = 12; y -= 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
}
export function nombreMes(mes) {
  const nombres = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const [y, m] = mes.split('-').map(Number);
  return `${nombres[m - 1]} ${y}`;
}
export function sumarDias(fechaISO, dias) {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const f = new Date(y, m - 1, d + dias);
  return hoyISO(f);
}
export function sumarMeses(fechaISO, meses) {
  const [y, m, d] = fechaISO.split('-').map(Number);
  const f = new Date(y, m - 1 + meses, 1);
  const ultimoDia = new Date(f.getFullYear(), f.getMonth() + 1, 0).getDate();
  f.setDate(Math.min(d, ultimoDia));
  return hoyISO(f);
}

/* ---------- Dinero ---------- */

export function clp(n) {
  const v = Math.round(Number(n) || 0);
  const s = Math.abs(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (v < 0 ? '-$' : '$') + s;
}

/** Monto en CLP de un movimiento (preparado para UF/USD: monto × tipo de cambio). */
export function montoCLP(m) {
  if (m.monto_clp !== undefined && m.monto_clp !== '' && m.monto_clp !== null) return Number(m.monto_clp) || 0;
  const tc = Number(m.tipo_cambio) || 1;
  return Math.round((Number(m.monto) || 0) * tc);
}

/* ---------- Cuentas y cierre ---------- */

/**
 * Cierre de mes. Reglas (validadas con Javier):
 * - "me debe": pagué con plata mía algo de los dos → la cuenta compartida me debe el total.
 * - "debo": usé plata de la cuenta compartida en algo mío → le debo el total a la cuenta.
 * - "compartido": se pagó desde la cuenta compartida; solo informativo, no entra al cierre.
 * Al cerrar, la cuenta queda sin deudas:
 *   1) cada uno deposita la mitad de todo lo que la cuenta debe ("me debe") + lo que él debe ("debo");
 *   2) la cuenta le transfiere a cada uno lo que le debía.
 */
export function calcularCierre(movimientos, personas) {
  const ids = personas.map((p) => p.id);
  const porPersona = {};
  for (const id of ids) porPersona[id] = { me_debe: 0, debo: 0, deposita: 0, recibe: 0, neto: 0, movimientos: 0 };
  let totalMeDebe = 0;
  let totalDebo = 0;
  for (const m of movimientos) {
    if (verdadero(m.borrado) || m.cierre_id) continue;
    const p = porPersona[m.persona_id];
    if (!p) continue;
    const v = montoCLP(m);
    if (m.direccion === 'me_debe') { p.me_debe += v; totalMeDebe += v; p.movimientos++; }
    else if (m.direccion === 'debo') { p.debo += v; totalDebo += v; p.movimientos++; }
  }
  const n = ids.length || 1;
  const transferencias = [];
  for (const id of ids) {
    const p = porPersona[id];
    p.deposita = Math.round(totalMeDebe / n + p.debo);
    p.recibe = p.me_debe;
    p.neto = p.recibe - p.deposita;
    if (p.deposita > 0) transferencias.push({ de: id, a: 'cuenta', monto: p.deposita });
  }
  for (const id of ids) {
    const p = porPersona[id];
    if (p.recibe > 0) transferencias.push({ de: 'cuenta', a: id, monto: p.recibe });
  }
  // Atajo neto: quien queda negativo le paga a quien queda positivo; lo que sobra va a la cuenta.
  const atajo = [];
  const deudores = ids.filter((id) => porPersona[id].neto < 0).map((id) => ({ id, v: -porPersona[id].neto }));
  const acreedores = ids.filter((id) => porPersona[id].neto > 0).map((id) => ({ id, v: porPersona[id].neto }));
  for (const d of deudores) {
    for (const a of acreedores) {
      if (d.v <= 0) break;
      const x = Math.min(d.v, a.v);
      if (x > 0) { atajo.push({ de: d.id, a: a.id, monto: x }); d.v -= x; a.v -= x; }
    }
    if (d.v > 0) atajo.push({ de: d.id, a: 'cuenta', monto: d.v });
  }
  return { porPersona, totalMeDebe, totalDebo, transferencias, atajo, vacio: totalMeDebe === 0 && totalDebo === 0 };
}

/**
 * Ajustes para el depósito de fin de mes (nadie le transfiere a nadie: se suma o resta en lo que cada uno deposita).
 * Cada uno debe terminar pagando la mitad de lo compartido + lo suyo propio que salió de la cuenta.
 *   ajuste = lo que usó de la cuenta para sí ("debo") − lo que puso de su plata para los dos ("me debe")
 *            + (total "me debe" − total "debo") / n
 * Los ajustes suman 0: si Javier pone $X menos, Cata pone $X más. Deposita = total / n + ajuste.
 */
export function calcularAjustes(movimientos, personas) {
  const ids = personas.map((p) => p.id);
  const porPersona = {};
  for (const id of ids) porPersona[id] = { me_debe: 0, debo: 0, ajuste: 0, lista: [] };
  let totalMeDebe = 0;
  let totalDebo = 0;
  for (const m of movimientos) {
    if (verdadero(m.borrado) || m.cierre_id) continue;
    const p = porPersona[m.persona_id];
    if (!p || (m.direccion !== 'me_debe' && m.direccion !== 'debo')) continue;
    const v = montoCLP(m);
    if (m.direccion === 'me_debe') { p.me_debe += v; totalMeDebe += v; } else { p.debo += v; totalDebo += v; }
    p.lista.push(m);
  }
  const n = ids.length || 1;
  const mitadDif = (totalMeDebe - totalDebo) / n;
  for (const id of ids) {
    const p = porPersona[id];
    p.mitadDif = Math.round(mitadDif);
    p.ajuste = Math.round(p.debo - p.me_debe + mitadDif);
  }
  return { porPersona, totalMeDebe, totalDebo, vacio: totalMeDebe === 0 && totalDebo === 0 };
}

/** Balance del mes por persona: lo que cada uno gastó y cómo (tarjeta/cuenta, su bolsillo, para sí). */
export function balanceMes(movimientos, personas, mes) {
  const porPersona = {};
  for (const p of personas) porPersona[p.id] = { compartido: 0, me_debe: 0, debo: 0, total: 0, deLosDos: 0 };
  let deLosDos = 0;
  for (const m of movimientos) {
    if (verdadero(m.borrado) || (m.mes || mesDe(m.fecha)) !== mes) continue;
    const p = porPersona[m.persona_id];
    const v = montoCLP(m);
    if (m.direccion !== 'debo') deLosDos += v;
    if (!p) continue;
    p[m.direccion] = (p[m.direccion] || 0) + v;
    p.total += v;
    if (m.direccion !== 'debo') p.deLosDos += v;
  }
  return { porPersona, deLosDos };
}

/** Movimientos abiertos (sin cierre) hasta el mes indicado, inclusive. */
export function movimientosAbiertos(movimientos, hastaMes) {
  return movimientos.filter((m) => !verdadero(m.borrado) && !m.cierre_id && (m.mes || mesDe(m.fecha)) <= hastaMes);
}

/** Resumen del mes: gasto total, por tipo y por persona (incluye compartidos). */
export function resumenMes(movimientos, mes) {
  const delMes = movimientos.filter((m) => !verdadero(m.borrado) && (m.mes || mesDe(m.fecha)) === mes);
  const porTipo = {};
  const porDireccion = { debo: 0, me_debe: 0, compartido: 0 };
  let total = 0;
  for (const m of delMes) {
    const v = montoCLP(m);
    // Lo que alguien "debe" es un gasto personal pagado con plata común: no es gasto de la pareja.
    if (m.direccion !== 'debo') {
      total += v;
      porTipo[m.tipo_id || 'otros'] = (porTipo[m.tipo_id || 'otros'] || 0) + v;
    }
    porDireccion[m.direccion] = (porDireccion[m.direccion] || 0) + v;
  }
  return { total, porTipo, porDireccion, cantidad: delMes.length };
}

/** Saldo por aportes fuera del 50/50. Positivo: Cata le debe a Javier; negativo: al revés. */
export function compensacionPendiente(aportes) {
  let saldo = 0;
  for (const a of aportes) {
    if (verdadero(a.borrado)) continue;
    const v = Number(a.monto) || 0;
    if (a.persona_id === 'javier') saldo += v / 2;
    else if (a.persona_id === 'cata') saldo -= v / 2;
  }
  return Math.round(saldo);
}

/** Posición de la cuenta compartida: saldo de la cuenta corriente menos deuda de la tarjeta. */
export function posicionCuenta(saldos) {
  const vivos_ = saldos.filter((s) => !verdadero(s.borrado));
  const ultimo = (cuenta) => vivos_.filter((s) => s.cuenta === cuenta)
    .sort((a, b) => (a.fecha + a.actualizado_en < b.fecha + b.actualizado_en ? 1 : -1))[0];
  const cc = ultimo('cc');
  const tc = ultimo('tc');
  const saldoCC = cc ? Number(cc.saldo) || 0 : 0;
  const deudaTC = tc ? (Number(tc.facturado) || 0) + (Number(tc.no_facturado) || 0) : 0;
  return { cc, tc, saldoCC, deudaTC, neto: saldoCC - deudaTC };
}

/* ---------- Recurrentes ---------- */

/**
 * Movimientos que corresponde crear este mes a partir de los gastos recurrentes.
 * El id es fijo por recurrente y mes, así dos dispositivos nunca lo duplican.
 * paga = 'cuenta' → movimiento "compartido"; paga = javier|cata → "me_debe" de esa persona.
 */
export function recurrentesPorGenerar(recurrentes, movimientosPorId, hoy = hoyISO()) {
  const mes = mesDe(hoy);
  const dia = Number(hoy.slice(8, 10));
  const nuevos = [];
  for (const r of recurrentes) {
    if (verdadero(r.borrado) || r.activo === false || r.activo === 'FALSE') continue;
    let toca = false;
    let fecha = '';
    if (r.frecuencia === 'mensual') {
      const d = Math.min(Number(r.dia) || 1, 28);
      toca = dia >= d;
      fecha = `${mes}-${String(d).padStart(2, '0')}`;
    } else if (r.frecuencia === 'anual') {
      const [mm, dd] = String(r.dia || '01-01').split('-').map(Number);
      toca = Number(mes.slice(5, 7)) === mm && dia >= dd;
      fecha = `${mes}-${String(dd).padStart(2, '0')}`;
    }
    if (!toca) continue;
    const id = `rec-${r.id}-${mes}`;
    if (movimientosPorId.has(id)) continue;
    const monto = Number(r.monto) || 0;
    const persona = r.paga === 'cata' ? 'cata' : r.paga === 'javier' ? 'javier' : 'javier';
    nuevos.push({
      id, fecha, mes, persona_id: persona,
      direccion: r.paga === 'cuenta' ? 'compartido' : 'me_debe',
      monto, moneda: r.moneda || 'CLP', tipo_cambio: 1, monto_clp: monto,
      tipo_id: r.tipo_id || 'casa', descripcion: r.nombre, origen: 'recurrente', cierre_id: '', borrado: false,
    });
  }
  return nuevos;
}

/* ---------- Tareas ---------- */

export function siguienteVencimiento(tarea, hoy = hoyISO()) {
  const base = tarea.vence && tarea.vence > hoy ? tarea.vence : hoy;
  switch (tarea.repeticion) {
    case 'semanal': return sumarDias(base, 7);
    case 'quincenal': return sumarDias(base, 14);
    case 'mensual': return sumarMeses(base, 1);
    default: return '';
  }
}

/* ---------- Exportar a SQL ---------- */

function sqlValor(v) {
  if (v === undefined || v === null || v === '') return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'object') v = JSON.stringify(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

/** Archivo .sql (SQLite) con todas las tablas y los eventos. */
export function generarSQL(estado, eventos) {
  const lineas = ['-- Javier y Cata · exportación', `-- ${new Date().toISOString()}`, 'BEGIN TRANSACTION;'];
  for (const [tabla, cols] of Object.entries(TABLAS)) {
    const todas = cols.concat(COMUNES);
    lineas.push(`DROP TABLE IF EXISTS ${tabla};`);
    lineas.push(`CREATE TABLE ${tabla} (${todas.map((c) => (c === 'id' ? 'id TEXT PRIMARY KEY' : `${c}`)).join(', ')});`);
    for (const r of estado[tabla].values()) {
      lineas.push(`INSERT INTO ${tabla} (${todas.join(', ')}) VALUES (${todas.map((c) => sqlValor(r[c])).join(', ')});`);
    }
  }
  lineas.push('DROP TABLE IF EXISTS eventos;');
  lineas.push('CREATE TABLE eventos (id TEXT PRIMARY KEY, seq INTEGER, ts TEXT, autor TEXT, dispositivo TEXT, entidad TEXT, entidad_id TEXT, accion TEXT, datos TEXT);');
  for (const e of [...eventos].sort(compararEventos)) {
    lineas.push(`INSERT INTO eventos VALUES (${[e.id, e.seq ?? null, e.ts, e.autor, e.dispositivo, e.entidad, e.entidad_id, e.accion, e.datos].map(sqlValor).join(', ')});`);
  }
  lineas.push('COMMIT;');
  return lineas.join('\n');
}

/* ---------- Identificadores ---------- */

export function nuevoId(prefijo) {
  const r = (globalThis.crypto && globalThis.crypto.randomUUID) ? globalThis.crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefijo}-${r}`;
}
