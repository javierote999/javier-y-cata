import {
  vivos, verdadero, clp, hoyISO, mesDe, mesAnterior, nombreMes, montoCLP, calcularCierre, movimientosAbiertos, calcularAjustes, balanceMes,
  resumenMes, compensacionPendiente, posicionCuenta, recurrentesPorGenerar, siguienteVencimiento, generarSQL, nuevoId,
} from './logica.js';
import { almacen, privado, ajustes, programarSync, llamar } from './datos.js';
import { crearPersonal } from './personal.js';

/* ================= Utilidades de interfaz ================= */

const $ = (sel, raiz = document) => raiz.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const est = () => almacen.estado;
const persona = (id) => est().personas.get(id) || (id === 'ambos' ? { id, nombre: 'Ambos', color: '#8A6FD1' } : { id, nombre: id ? id[0].toUpperCase() + id.slice(1) : '—', color: '#888' });
const tipo = (id) => est().tipos.get(id) || { id, nombre: 'Otros', icono: '•' };
const otra = (id) => (id === 'javier' ? 'cata' : 'javier');
const nombreDe = (id) => (id === 'cuenta' ? 'la cuenta compartida' : persona(id).nombre);
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const personasOrdenadas = () => vivos(est(), 'personas').sort((a, b) => (a.id === 'javier' ? -1 : b.id === 'javier' ? 1 : 0));
const ESCRITORIO = () => window.matchMedia('(min-width: 900px)').matches;

function chipPersona(id) {
  const p = persona(id);
  return `<span class="chip-persona" style="--c:${esc(p.color)}">${esc(p.nombre)}</span>`;
}
const DIRECCION = { debo: 'Debo', me_debe: 'Me debe', compartido: 'Compartido' };

function haceCuanto(iso) {
  if (!iso) return 'nunca';
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return 'recién';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `hace ${Math.round(s / 86400)} d`;
}
function fechaCorta(f) {
  if (!f) return '';
  const [y, m, d] = f.split('-').map(Number);
  const dias = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const dt = new Date(y, m - 1, d);
  return `${dias[dt.getDay()]} ${d} ${meses[m - 1]}`;
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('visible');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('visible'), 2200);
}

/* ================= Navegación ================= */

const SECCIONES = [
  { id: 'inicio', nombre: 'Inicio', icono: '⌂', movil: true },
  { id: 'cuentas', nombre: 'Cuentas', icono: '$', movil: true },
  { id: 'tareas', nombre: 'Tareas', icono: '✓', movil: true },
  { id: 'compras', nombre: 'Compras', icono: '🛒', movil: true },
  { id: 'calendario', nombre: 'Calendario', icono: '▦', movil: false },
  { id: 'cierre', nombre: 'Cierre de mes', icono: '⇄', movil: false },
  { id: 'resumen', nombre: 'Resumen', icono: '▤', movil: false },
  { id: 'recurrentes', nombre: 'Recurrentes', icono: '↻', movil: false },
  { id: 'saldos', nombre: 'Cuenta y tarjeta', icono: '◫', movil: false },
  { id: 'aportes', nombre: 'Aportes', icono: '½', movil: false },
  { id: 'ajustes', nombre: 'Ajustes', icono: '⚙', movil: false },
];
const personal = crearPersonal({ render: () => render(), toast, esc });
// Las pestañas privadas solo aparecen en los dispositivos de Javier.
const secciones = () => {
  const todas = [...SECCIONES.slice(0, -1), ...personal.secciones, SECCIONES.at(-1)];
  return todas.filter((x) => !x.privado || ajustes.yo === 'javier');
};

function rutaActual() {
  const [ruta, qs] = location.hash.replace(/^#\/?/, '').split('?');
  return { seccion: ruta || 'inicio', params: new URLSearchParams(qs || '') };
}
const ir = (seccion, params = '') => { location.hash = `#/${seccion}${params ? '?' + params : ''}`; };

/* ================= Render principal ================= */

const vista = { mesCuentas: mesDe(hoyISO()), filtroTareas: 'todos', lugar: '', grupoAbierto: '' };

function render() {
  if (!ajustes.listo) return renderConfiguracion();
  const { seccion, params } = rutaActual();
  if (seccion === 'nuevo') {
    history.replaceState(null, '', '#/inicio');
    abrirGasto(null, {
      monto: params.get('monto'), descripcion: params.get('desc'), origen: params.get('origen') || 'atajo',
      direccion: params.get('dir'),
    });
    return render();
  }
  const s = secciones().find((x) => x.id === seccion) ? seccion : 'inicio';
  if (s === 'compras' && params.get('lugar')) vista.lugar = params.get('lugar');
  document.body.classList.toggle('tema-cata', ajustes.yo === 'cata');
  const grupos = gruposVisibles();
  const grupoActual = grupos.find((g) => g.items.some((x) => x.id === s));
  if (vista.grupoAbierto && !grupos.find((g) => g.id === vista.grupoAbierto)) vista.grupoAbierto = '';
  const abierto = grupos.find((g) => g.id === vista.grupoAbierto);
  $('#app').innerHTML = `
    <aside class="lateral">
      <a class="marca" href="#/inicio">Javier <span>&</span> Cata</a>
      <nav>${grupos.map((g) => `<div class="nav-grupo">${esc(g.nombre)}</div>${g.items.map((x) => `<a href="#/${x.id}" class="${x.id === s ? 'activo' : ''}"><i>${x.icono}</i>${x.nombre}</a>`).join('')}`).join('')}
        <a href="#/ajustes" class="${s === 'ajustes' ? 'activo' : ''}" style="margin-top:10px"><i>⚙</i>Ajustes</a></nav>
      ${estadoSync()}
    </aside>
    <main class="contenido">
      <header class="cabecera">
        <a class="saludo-link ${s === 'inicio' ? 'en-inicio' : ''}" href="#/inicio" aria-label="Ir al inicio">
          <div class="saludo">Hola ${esc(persona(ajustes.yo).nombre)}${s === 'inicio' ? '' : ' <span class="volver">⌂</span>'}</div>
          <div class="sub">${estadoSyncTexto()}</div>
        </a>
        <div class="botones-cabecera">
          <a class="btn-sync ${s === 'ajustes' ? 'activo' : ''}" href="#/ajustes" aria-label="Ajustes">⚙</a>
          <button class="btn-sync ${almacen.sincronizando ? 'girando' : ''}" data-accion="sync" aria-label="Sincronizar">⟳</button>
        </div>
      </header>
      <section class="vista">${s === 'inicio' ? personal.tarjetaInicio() : ''}${(VISTAS[s] || personal.vistas[s])()}</section>
    </main>
    ${abierto ? `<div class="grupo-fondo" data-accion="cerrar-grupo"></div>
      <nav class="grupo-menu" aria-label="${esc(abierto.nombre)}"><div class="grupo-menu-titulo">${esc(abierto.nombre)}</div>
        ${abierto.items.map((x) => `<a href="#/${x.id}" class="${x.id === s ? 'activo' : ''}"><i>${x.icono}</i>${x.nombre}</a>`).join('')}</nav>` : ''}
    <nav class="barra-movil">
      ${grupos.map((g) => `<button class="${g === grupoActual ? 'activo' : ''} ${g === abierto ? 'abierto' : ''}" data-accion="grupo" data-grupo="${g.id}"><i>${g.icono}</i><span>${esc(g.nombre)}</span>${g.items.length > 1 ? '<b class="flecha">▴</b>' : ''}</button>`).join('')}
    </nav>
    ${s === 'inicio' || s === 'cuentas' ? '<button class="fab" data-accion="nuevo-gasto" aria-label="Anotar gasto">＋</button>' : ''}
  `;
}

/** Barra de abajo: macro-categorías. Un grupo con una sola vista lleva directo a ella. */
const GRUPOS = [
  { id: 'finanzas', nombre: 'Finanzas', icono: '$', secciones: ['cuentas', 'cierre', 'resumen', 'recurrentes', 'saldos', 'aportes'] },
  { id: 'juntos', nombre: () => `Con ${persona(otra(ajustes.yo)).nombre}`, icono: '♡', secciones: ['tareas', 'compras', 'calendario', 'datos'] },
  { id: 'personal', nombre: 'Personal', icono: '◎', secciones: ['objetivos', 'mis-tareas', 'go'] },
];
function gruposVisibles() {
  const todas = secciones();
  return GRUPOS.map((g) => ({
    id: g.id, icono: g.icono,
    nombre: typeof g.nombre === 'function' ? g.nombre() : g.nombre,
    items: g.secciones.map((id) => todas.find((x) => x.id === id)).filter(Boolean),
  })).filter((g) => g.items.length);
}

function estadoSyncTexto() {
  if (almacen.sincronizando) return 'Sincronizando…';
  if (almacen.error) return `⚠ ${esc(almacen.error)}`;
  const p = almacen.pendientes ? ` · ${almacen.pendientes} por subir` : '';
  return `Sincronizado ${haceCuanto(almacen.ultimaSync)}${p}`;
}
function estadoSync() {
  return `<div class="estado-sync">${estadoSyncTexto()}</div>`;
}

/* ================= Vistas ================= */

const VISTAS = {
  inicio() {
    const movs = vivos(est(), 'movimientos');
    const mes = mesDe(hoyISO());
    const abiertos = movimientosAbiertos(movs, mes);
    const res = resumenMes(movs, mes);
    const tareas = vivos(est(), 'tareas').filter((t) => t.estado !== 'hecha');
    const hoy = hoyISO();
    const vencidas = tareas.filter((t) => t.vence && t.vence <= hoy);
    const eventos = vivos(est(), 'calendario').filter((e) => e.fecha >= hoy).sort((a, b) => (a.fecha + (a.hora || '') < b.fecha + (b.hora || '') ? -1 : 1)).slice(0, 3);
    const compras = vivos(est(), 'compras').filter((c) => !verdadero(c.comprado));
    return `
      ${tarjetaBalance(movs, mes)}
      <div class="cajas">
        <div class="caja" data-ir="cuentas">
          <div class="caja-titulo">Cuentas</div>
          <div class="caja-num">${clp(res.total)}</div>
          <div class="sub">${movs.filter((m) => (m.mes || mesDe(m.fecha)) === mes).length} este mes</div>
        </div>
        <div class="caja" data-ir="tareas">
          <div class="caja-titulo">Tareas</div>
          <div class="caja-num">${tareas.length}</div>
          <div class="sub">${vencidas.length ? `<span class="alerta">${vencidas.length} para hoy o atrasadas</span>` : 'al día'}</div>
        </div>
        <div class="caja" data-ir="calendario">
          <div class="caja-titulo">Calendario</div>
          <div class="caja-lista">${eventos.length ? eventos.map((e) => `<div>${fechaCorta(e.fecha)} · ${esc(e.titulo)}</div>`).join('') : '<div class="sub">Nada próximo</div>'}</div>
        </div>
      </div>
      <div class="tarjeta enlace" data-ir="compras">
        <div class="caja-titulo">Por comprar</div>
        <div class="sub">${compras.length ? `${plural(compras.length, 'cosa pendiente', 'cosas pendientes')} en ${plural(new Set(compras.map((c) => c.lugar_id)).size, 'lugar', 'lugares')}` : 'Nada pendiente'}</div>
      </div>
      <h3>Últimos movimientos</h3>
      ${listaMovimientos(movs.sort(ordenMov).slice(0, 5))}
    `;
  },

  cuentas() {
    const movs = vivos(est(), 'movimientos');
    const mes = vista.mesCuentas;
    const delMes = movs.filter((m) => (m.mes || mesDe(m.fecha)) === mes).sort(ordenMov);
    const res = resumenMes(movs, mes);
    const meses = [...new Set(movs.map((m) => m.mes || mesDe(m.fecha)).concat(mesDe(hoyISO())))].sort().reverse();
    return `
      <div class="fila-titulo">
        <h2>Cuentas</h2>
        <select data-cambiar="mes-cuentas">${meses.map((m) => `<option value="${m}" ${m === mes ? 'selected' : ''}>${nombreMes(m)}</option>`).join('')}</select>
      </div>
      ${tarjetaBalance(movs, mes)}
      ${delMes.length ? listaMovimientos(delMes, true) : '<p class="vacio">Sin movimientos este mes. Toca ＋ para anotar el primero.</p>'}
    `;
  },

  cierre() {
    const movs = vivos(est(), 'movimientos');
    const personas = personasOrdenadas();
    const mesHoy = mesDe(hoyISO());
    const abiertosMesAnterior = movimientosAbiertos(movs, mesAnterior(mesHoy));
    const mes = abiertosMesAnterior.length ? mesAnterior(mesHoy) : mesHoy;
    const abiertos = movimientosAbiertos(movs, mes);
    const aj = calcularAjustes(abiertos, personas);
    const idCierre = `cierre-${mes}`;
    const reg = est().cierres.get(idCierre) || {};
    const total = Number(reg.total_deposito) || 0;
    const confirmado = (p) => !!reg[`confirmado_${p}`];
    const historial = vivos(est(), 'cierres').filter((x) => x.cerrado_en).sort((a, b) => (a.mes < b.mes ? 1 : -1));
    const pos = posicionCuenta(vivos(est(), 'saldos'));
    const [p1, p2] = personas;
    const a1 = aj.porPersona[p1.id];
    const titular = aj.vacio || a1.ajuste === 0
      ? 'Van mitad y mitad'
      : `${esc(p1.nombre)} pone <b>${clp(Math.abs(a1.ajuste))} ${a1.ajuste < 0 ? 'menos' : 'más'}</b> que la mitad y ${esc(p2.nombre)} <b>${clp(Math.abs(a1.ajuste))} ${a1.ajuste < 0 ? 'más' : 'menos'}</b>`;
    const deposita = (id) => Math.round(total / personas.length + aj.porPersona[id].ajuste);
    const lineaMov = (m) => `<li><span>${fechaCorta(m.fecha)} · ${esc(m.descripcion || tipo(m.tipo_id).nombre)}</span><b class="${m.direccion === 'me_debe' ? 'menos' : 'mas'}">${m.direccion === 'me_debe' ? '−' : '+'}${clp(montoCLP(m))}</b></li>`;
    return `
      <h2>Cierre de ${nombreMes(mes)}</h2>
      <p class="sub">Ajustes para el depósito de fin de mes. Nadie le transfiere a nadie: se suma o se resta en lo que cada uno deposita.</p>
      <div class="tarjeta balance cierre-hero">
        <div class="etiqueta">Depósito de fin de mes</div>
        <div class="balance-texto">${titular}</div>
        <label class="cierre-total">Total a depositar en la cuenta (opcional)
          <input type="text" inputmode="numeric" data-cambiar="total-deposito" data-id="${idCierre}" data-mes="${mes}" value="${total ? clp(total) : ''}" placeholder="Ej. arriendo + tarjeta + otros">
        </label>
        ${pos.tc ? `<div class="sub">Último facturado de la tarjeta: ${clp(Number(pos.tc.facturado) || 0)} · no facturado: ${clp(Number(pos.tc.no_facturado) || 0)}</div>` : ''}
        ${total ? `<div class="cierre-depositos">${personas.map((p) => { const d = deposita(p.id); return `<div>${chipPersona(p.id)}<div class="caja-num">${clp(Math.max(0, d))}</div>${d < 0 ? `<div class="sub">No deposita; le quedan ${clp(-d)} a favor</div>` : '<div class="sub">deposita</div>'}</div>`; }).join('')}</div>` : ''}
      </div>
      ${aj.vacio ? '<div class="tarjeta"><b>No hay ajustes este mes.</b> Nadie puso plata propia ni usó la cuenta para algo suyo.</div>' : `
      <div class="grilla-2">
        ${personas.map((p) => {
          const x = aj.porPersona[p.id];
          return `<div class="tarjeta">
            <div class="fila-titulo">${chipPersona(p.id)}<span class="cierre-ajuste ${x.ajuste < 0 ? 'menos' : x.ajuste > 0 ? 'mas' : ''}">${x.ajuste === 0 ? 'Sin ajuste' : `${x.ajuste < 0 ? '−' : '+'}${clp(Math.abs(x.ajuste))}`}</span></div>
            <dl class="numeros">
              <dt>Puso de su plata para los dos</dt><dd class="menos">−${clp(x.me_debe)}</dd>
              <dt>Usó la cuenta para algo suyo</dt><dd class="mas">+${clp(x.debo)}</dd>
              <dt>Su mitad de lo que pusieron o usaron los dos</dt><dd>${x.mitadDif >= 0 ? '+' : '−'}${clp(Math.abs(x.mitadDif))}</dd>
            </dl>
            ${x.lista.length ? `<details><summary>Ver ${plural(x.lista.length, 'movimiento', 'movimientos')}</summary><ul class="cierre-lista">${x.lista.sort(ordenMov).map(lineaMov).join('')}</ul></details>` : ''}
          </div>`;
        }).join('')}
      </div>
      <p class="sub">"−" es lo que pone de menos en el depósito; "+" lo que pone de más.</p>`}
      <div class="tarjeta">
        <div class="caja-titulo">Cerrar el mes</div>
        <p class="sub">Cuando los dos confirmen, estos movimientos quedan cerrados y ya no se pueden editar.</p>
        <div class="confirmaciones">
          ${personas.map((p) => `<div>${chipPersona(p.id)} ${confirmado(p.id) ? '✓ confirmó' : 'pendiente'}</div>`).join('')}
        </div>
        ${confirmado(ajustes.yo) ? '' : `<button class="btn primario" data-accion="confirmar-cierre" data-mes="${mes}">Confirmo el cierre</button>`}
      </div>
      <h3>Cierres anteriores</h3>
      ${historial.length ? `<table class="tabla"><thead><tr><th>Mes</th><th>Ajustes</th><th>Cerrado</th></tr></thead><tbody>
        ${historial.map((h) => `<tr><td>${nombreMes(h.mes)}</td><td>${esc(resumenCierre(h))}</td><td>${fechaCorta(String(h.cerrado_en).slice(0, 10))}</td></tr>`).join('')}
      </tbody></table>` : '<p class="vacio">Todavía no hay cierres.</p>'}
    `;
  },

  tareas() {
    const hoy = hoyISO();
    const f = vista.filtroTareas;
    const todas = vivos(est(), 'tareas').filter((t) => f === 'todos' || t.responsable_id === f || (t.responsable_id === 'ambos' && f !== 'sin') || (f === 'sin' && !t.responsable_id));
    const pendientes = todas.filter((t) => t.estado !== 'hecha');
    const grupos = [
      ['Para hoy o atrasadas', pendientes.filter((t) => t.vence && t.vence <= hoy)],
      ['Próximas', pendientes.filter((t) => t.vence && t.vence > hoy).sort((a, b) => (a.vence < b.vence ? -1 : 1))],
      ['Sin fecha', pendientes.filter((t) => !t.vence)],
      ['Hechas', todas.filter((t) => t.estado === 'hecha').slice(0, 15)],
    ];
    return `
      <div class="fila-titulo"><h2>Tareas</h2><button class="btn" data-accion="nueva-tarea">＋ Nueva</button></div>
      <div class="segmentos">${[['todos', 'Todas'], ['javier', 'Javier'], ['cata', 'Cata'], ['sin', 'Sin asignar']].map(([id, n]) => `<button class="${f === id ? 'activo' : ''}" data-filtro-tareas="${id}">${n}</button>`).join('')}</div>
      ${grupos.map(([titulo, lista]) => lista.length ? `<h3>${titulo}</h3><ul class="lista">${lista.map((t) => `
        <li class="item ${t.estado === 'hecha' ? 'hecho' : ''}">
          <button class="check" data-accion="completar-tarea" data-id="${esc(t.id)}" aria-label="Completar">${t.estado === 'hecha' ? '✓' : ''}</button>
          <div class="item-cuerpo" data-accion="editar-tarea" data-id="${esc(t.id)}">
            <div class="item-titulo">${esc(t.titulo)}</div>
            <div class="sub">${[t.vence ? fechaCorta(t.vence) : '', t.repeticion && t.repeticion !== 'no' ? '↻ ' + t.repeticion : '', t.completada_en && t.estado !== 'hecha' ? 'última vez ' + fechaCorta(String(t.completada_en).slice(0, 10)) : ''].filter(Boolean).join(' · ')}</div>
            ${t.notas ? `<div class="notas">${esc(t.notas)}</div>` : ''}
          </div>
          ${t.responsable_id ? chipPersona(t.responsable_id) : ''}
        </li>`).join('')}</ul>` : '').join('')}
    `;
  },

  compras() {
    const lugares = vivos(est(), 'lugares').sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0));
    if (!vista.lugar || !lugares.find((l) => l.id === vista.lugar)) vista.lugar = lugares[0]?.id || '';
    const items = vivos(est(), 'compras').filter((c) => c.lugar_id === vista.lugar);
    const pend = items.filter((c) => !verdadero(c.comprado));
    const listos = items.filter((c) => verdadero(c.comprado)).sort((a, b) => (a.comprado_en < b.comprado_en ? 1 : -1)).slice(0, 10);
    const cuenta = (id) => vivos(est(), 'compras').filter((c) => c.lugar_id === id && !verdadero(c.comprado)).length;
    return `
      <div class="fila-titulo"><h2>Compras</h2><button class="btn" data-accion="nuevo-lugar">＋ Lugar</button></div>
      <div class="lugares">${lugares.map((l) => `<button class="lugar ${l.id === vista.lugar ? 'activo' : ''}" data-lugar="${esc(l.id)}">${esc(l.icono || '')} ${esc(l.nombre)}${cuenta(l.id) ? `<span class="badge">${cuenta(l.id)}</span>` : ''}</button>`).join('')}</div>
      <form class="agregar-rapido" data-form="compra-rapida">
        <input name="nombre" placeholder="Agregar a ${esc(lugares.find((l) => l.id === vista.lugar)?.nombre || '')}…" autocomplete="off" required>
        <button class="btn primario">Agregar</button>
      </form>
      ${pend.length ? `<ul class="lista">${pend.map((c) => `
        <li class="item">
          <button class="check" data-accion="comprar" data-id="${esc(c.id)}" aria-label="Comprado"></button>
          <div class="item-cuerpo" data-accion="editar-compra" data-id="${esc(c.id)}">
            <div class="item-titulo">${esc(c.nombre)}${c.cantidad ? ` <span class="sub">× ${esc(c.cantidad)}</span>` : ''}</div>
            ${c.detalle ? `<div class="notas">${esc(c.detalle)}</div>` : '<div class="sub">Toca para agregar detalle (marca, medida, para qué…)</div>'}
            ${c.link ? `<a class="sub" href="${esc(c.link)}" target="_blank" rel="noopener">Ver link</a>` : ''}
          </div>
          ${c.pedido_por ? chipPersona(c.pedido_por) : ''}
        </li>`).join('')}</ul>` : '<p class="vacio">Nada pendiente acá.</p>'}
      ${listos.length ? `<details class="comprados"><summary>Comprado hace poco (${listos.length})</summary><ul class="lista">${listos.map((c) => `
        <li class="item hecho"><button class="check" data-accion="descomprar" data-id="${esc(c.id)}">✓</button><div class="item-cuerpo"><div class="item-titulo">${esc(c.nombre)}</div><div class="sub">${c.comprado_por ? 'por ' + esc(persona(c.comprado_por).nombre) : ''}</div></div></li>`).join('')}</ul></details>` : ''}
    `;
  },

  calendario() {
    const hoy = hoyISO();
    const evs = vivos(est(), 'calendario').sort((a, b) => (a.fecha + (a.hora || '') < b.fecha + (b.hora || '') ? -1 : 1));
    const proximos = evs.filter((e) => e.fecha >= hoy);
    const pasados = evs.filter((e) => e.fecha < hoy).reverse().slice(0, 10);
    const porMes = {};
    proximos.forEach((e) => { (porMes[mesDe(e.fecha)] = porMes[mesDe(e.fecha)] || []).push(e); });
    const TIPOS = { cumpleanos: '🎂', visita: '🏠', revisar: '🔎', otro: '•' };
    const fila = (e) => `<li class="item" data-accion="editar-evento" data-id="${esc(e.id)}">
      <div class="fecha-bloque"><b>${Number(e.fecha.slice(8, 10))}</b><span>${fechaCorta(e.fecha).split(' ')[0]}</span></div>
      <div class="item-cuerpo"><div class="item-titulo">${TIPOS[e.tipo] || '•'} ${esc(e.titulo)}</div><div class="sub">${e.hora ? esc(e.hora) : 'Todo el día'}${e.notas ? ' · ' + esc(e.notas) : ''}</div></div></li>`;
    return `
      <div class="fila-titulo"><h2>Calendario</h2><button class="btn" data-accion="nuevo-evento">＋ Nuevo</button></div>
      <p class="sub">Se copia al Google Calendar compartido cuando el Sheet lo tiene configurado.</p>
      ${Object.keys(porMes).length ? Object.entries(porMes).map(([m, l]) => `<h3>${nombreMes(m)}</h3><ul class="lista">${l.map(fila).join('')}</ul>`).join('') : '<p class="vacio">No hay fechas próximas.</p>'}
      ${pasados.length ? `<details><summary>Pasados</summary><ul class="lista">${pasados.map(fila).join('')}</ul></details>` : ''}
    `;
  },

  resumen() {
    const movs = vivos(est(), 'movimientos');
    const mes = mesDe(hoyISO());
    const res = resumenMes(movs, mes);
    const meses = [];
    let m = mes;
    for (let i = 0; i < 6; i++) { meses.unshift(m); m = mesAnterior(m); }
    const totales = meses.map((x) => resumenMes(movs, x).total);
    const max = Math.max(1, ...totales);
    const tipos = Object.entries(res.porTipo).sort((a, b) => b[1] - a[1]);
    const maxT = Math.max(1, ...tipos.map((t) => t[1]));
    const pos = posicionCuenta(vivos(est(), 'saldos'));
    const comp = compensacionPendiente(vivos(est(), 'aportes'));
    return `
      <h2>Resumen</h2>
      <div class="grilla-3">
        <div class="tarjeta"><div class="etiqueta">Gastado en ${nombreMes(mes)}</div><div class="caja-num">${clp(res.total)}</div></div>
        <div class="tarjeta" data-ir="saldos"><div class="etiqueta">Cuenta compartida (CC − tarjeta)</div><div class="caja-num ${pos.neto < 0 ? 'negativo' : ''}">${clp(pos.neto)}</div><div class="sub">${!pos.cc && !pos.tc ? 'Registra los saldos para verlo' : pos.neto < 0 ? 'Quedan debiendo' : 'Con plata de sobra'}</div></div>
        <div class="tarjeta" data-ir="aportes"><div class="etiqueta">Compensación de aportes</div><div class="caja-num">${clp(Math.abs(comp))}</div><div class="sub">${comp === 0 ? 'Están a mano' : comp > 0 ? 'Cata le debe a Javier' : 'Javier le debe a Cata'}</div></div>
      </div>
      <div class="tarjeta">
        <div class="caja-titulo">Últimos 6 meses</div>
        <div class="barras">${meses.map((x, i) => `<div class="barra"><div class="relleno" style="height:${Math.round((totales[i] / max) * 100)}%"></div><span>${nombreMes(x).slice(0, 3)}</span><small>${clp(totales[i])}</small></div>`).join('')}</div>
      </div>
      <div class="tarjeta">
        <div class="caja-titulo">Por tipo · ${nombreMes(mes)}</div>
        ${tipos.length ? tipos.map(([t, v]) => `<div class="fila-barra"><span>${esc(tipo(t).icono)} ${esc(tipo(t).nombre)}</span><div class="pista"><div style="width:${Math.round((v / maxT) * 100)}%"></div></div><b>${clp(v)}</b></div>`).join('') : '<p class="vacio">Sin gastos este mes.</p>'}
      </div>
    `;
  },

  recurrentes() {
    const lista = vivos(est(), 'recurrentes');
    const total = lista.filter((r) => r.activo !== false).reduce((s, r) => s + (r.frecuencia === 'anual' ? (Number(r.monto) || 0) / 12 : Number(r.monto) || 0), 0);
    const PAGA = { cuenta: 'Cuenta compartida', javier: 'Javier', cata: 'Cata' };
    return `
      <div class="fila-titulo"><h2>Gastos recurrentes</h2><button class="btn" data-accion="nuevo-recurrente">＋ Nuevo</button></div>
      <p class="sub">Se anotan solos cada mes en Cuentas. Total mensual aproximado: <b>${clp(total)}</b></p>
      ${lista.length ? `<table class="tabla"><thead><tr><th>Nombre</th><th>Monto</th><th>Cuándo</th><th>Paga</th><th>Automatizar</th></tr></thead><tbody>
      ${lista.map((r) => `<tr data-accion="editar-recurrente" data-id="${esc(r.id)}">
        <td>${esc(r.nombre)}</td><td>${clp(r.monto)}</td>
        <td>${r.frecuencia === 'anual' ? 'Anual, ' + esc(r.dia) : 'Día ' + esc(r.dia) + ' de cada mes'}</td>
        <td>${esc(PAGA[r.paga] || r.paga)}</td>
        <td>${sugerenciaAutomatizacion(r)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="vacio">Agrega arriendo, gastos comunes, servicios, cuota del auto, Apple One…</p>'}
    `;
  },

  saldos() {
    const lista = vivos(est(), 'saldos').sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    const pos = posicionCuenta(lista);
    return `
      <div class="fila-titulo"><h2>Cuenta y tarjeta compartidas</h2><button class="btn" data-accion="nuevo-saldo">＋ Registrar saldo</button></div>
      <div class="grilla-3">
        <div class="tarjeta"><div class="etiqueta">Saldo cuenta corriente</div><div class="caja-num">${clp(pos.saldoCC)}</div><div class="sub">${pos.cc ? fechaCorta(pos.cc.fecha) : 'Sin registro'}</div></div>
        <div class="tarjeta"><div class="etiqueta">Deuda tarjeta</div><div class="caja-num">${clp(pos.deudaTC)}</div><div class="sub">${pos.tc ? `Facturado ${clp(pos.tc.facturado)} · No facturado ${clp(pos.tc.no_facturado)}${pos.tc.proximo_pago ? ' · paga ' + fechaCorta(pos.tc.proximo_pago) : ''}` : 'Sin registro'}</div></div>
        <div class="tarjeta"><div class="etiqueta">Posición neta</div><div class="caja-num ${pos.neto < 0 ? 'negativo' : ''}">${clp(pos.neto)}</div><div class="sub">${pos.neto < 0 ? 'Quedan debiendo' : 'Con plata de sobra'}</div></div>
      </div>
      <h3>Historial</h3>
      ${lista.length ? `<table class="tabla"><thead><tr><th>Fecha</th><th>Cuenta</th><th>Saldo</th><th>Facturado</th><th>No facturado</th><th>Notas</th></tr></thead><tbody>
      ${lista.map((s) => `<tr data-accion="editar-saldo" data-id="${esc(s.id)}"><td>${fechaCorta(s.fecha)}</td><td>${s.cuenta === 'cc' ? 'Cuenta corriente' : 'Tarjeta'}</td><td>${s.cuenta === 'cc' ? clp(s.saldo) : ''}</td><td>${s.cuenta === 'tc' ? clp(s.facturado) : ''}</td><td>${s.cuenta === 'tc' ? clp(s.no_facturado) : ''}</td><td>${esc(s.notas)}</td></tr>`).join('')}
      </tbody></table>` : '<p class="vacio">Registra el saldo de la cuenta y la deuda de la tarjeta para ver si quedan debiendo o con plata de sobra.</p>'}
    `;
  },

  aportes() {
    const lista = vivos(est(), 'aportes').sort((a, b) => (a.mes < b.mes ? 1 : -1));
    const comp = compensacionPendiente(lista);
    return `
      <div class="fila-titulo"><h2>Aportes fuera del 50/50</h2><button class="btn" data-accion="nuevo-aporte">＋ Registrar</button></div>
      <div class="tarjeta"><div class="etiqueta">Compensación pendiente</div><div class="caja-num">${clp(Math.abs(comp))}</div>
        <div class="sub">${comp === 0 ? 'Están a mano.' : comp > 0 ? 'Cata le debe esto a Javier.' : 'Javier le debe esto a Cata.'}</div></div>
      <p class="sub">Anota acá cuando uno pone plata extra (ej. una deuda grande que pagó uno este mes y el otro el siguiente). Cada aporte cuenta como pagado mitad por cada uno.</p>
      ${lista.length ? `<table class="tabla"><thead><tr><th>Mes</th><th>Quién</th><th>Monto</th><th>Motivo</th></tr></thead><tbody>
      ${lista.map((a) => `<tr data-accion="editar-aporte" data-id="${esc(a.id)}"><td>${nombreMes(a.mes)}</td><td>${chipPersona(a.persona_id)}</td><td>${clp(a.monto)}</td><td>${esc(a.motivo)}</td></tr>`).join('')}
      </tbody></table>` : ''}
    `;
  },

  ajustes() {
    return `
      <h2>Ajustes</h2>
      <div class="tarjeta">
        <div class="caja-titulo">Este dispositivo</div>
        <p>Estás usando la app como ${chipPersona(ajustes.yo)} <button class="btn chico" data-accion="cambiar-yo">Cambiar a ${esc(persona(otra(ajustes.yo)).nombre)}</button></p>
        <p class="sub">${almacen.eventos.length} cambios guardados · ${almacen.pendientes} por subir · ${estadoSyncTexto()}</p>
        <div class="botones"><button class="btn" data-accion="sync">Sincronizar ahora</button><button class="btn" data-accion="reconfigurar">Cambiar conexión</button></div>
      </div>
      <div class="tarjeta">
        <div class="caja-titulo">Respaldo</div>
        <p class="sub">Todo queda en el Google Sheet. Además puedes bajar una copia completa.</p>
        <div class="botones"><button class="btn" data-accion="exportar-sql">Descargar .sql</button><button class="btn" data-accion="exportar-json">Descargar .json</button></div>
      </div>
      <div class="tarjeta">
        <div class="caja-titulo">Categorías de gasto</div>
        <div class="lugares">${vivos(est(), 'tipos').sort((a, b) => a.orden - b.orden).map((t) => `<span class="lugar">${esc(t.icono)} ${esc(t.nombre)}</span>`).join('')}</div>
        <button class="btn chico" data-accion="nuevo-tipo">＋ Categoría</button>
      </div>
      <div class="tarjeta">
        <div class="caja-titulo">Atajos de iPhone</div>
        <p class="sub">Para anotar al pagar con Apple Pay y ver la lista al llegar a una tienda. La guía está en el Notion del proyecto.</p>
        <button class="btn chico" data-accion="ver-datos-atajo">Ver datos para el Atajo</button>
        <pre id="datos-atajo" hidden></pre>
      </div>
      <div class="tarjeta peligro">
        <div class="caja-titulo">Volver a bajar todo</div>
        <p class="sub">Borra la copia de este dispositivo y la baja de nuevo desde el Sheet. Lo que no se haya subido se pierde.</p>
        <button class="btn" data-accion="reiniciar-local">Volver a bajar</button>
      </div>
    `;
  },
};

function ordenMov(a, b) {
  const ka = (a.fecha || '') + (a.creado_en || '');
  const kb = (b.fecha || '') + (b.creado_en || '');
  return ka < kb ? 1 : -1;
}

/** Balance del mes en Inicio: cuánto gastó cada uno y cómo. Sin "quién le debe a quién". */
function tarjetaBalance(movs, mes) {
  const ps = personasOrdenadas();
  const b = balanceMes(movs, ps, mes);
  const aj = calcularAjustes(movimientosAbiertos(movs, mes), ps);
  const filas = [
    ['compartido', 'Con la tarjeta o cuenta'],
    ['me_debe', 'De su bolsillo, para los dos'],
    ['debo', 'Con la cuenta, para sí'],
  ];
  const max = Math.max(1, ...ps.map((p) => b.porPersona[p.id].total));
  const yo = aj.porPersona[ajustes.yo];
  return `
    <div class="tarjeta balance-mes" data-ir="cierre">
      <div class="etiqueta">Balance de ${nombreMes(mes)}</div>
      <div class="caja-num">${clp(b.deLosDos)} <span class="sub">en cosas de los dos</span></div>
      <div class="bm-grilla" style="--n:${ps.length}">
        <span></span>${ps.map((p) => `<span class="bm-cab">${chipPersona(p.id)}</span>`).join('')}
        ${filas.map(([k, t]) => `<span class="bm-eti">${t}</span>${ps.map((p) => `<span class="bm-num">${clp(b.porPersona[p.id][k])}</span>`).join('')}`).join('')}
        <span class="bm-eti"><b>Total gastado</b></span>${ps.map((p) => `<span class="bm-num"><b>${clp(b.porPersona[p.id].total)}</b><i class="bm-barra"><i style="width:${Math.round(b.porPersona[p.id].total / max * 100)}%;background:${esc(persona(p.id).color)}"></i></i></span>`).join('')}
      </div>
      ${aj.vacio || !yo ? '' : `<div class="sub" style="margin-top:8px">Para el depósito de fin de mes: ${yo.ajuste === 0 ? 'van mitad y mitad' : `pones <b>${clp(Math.abs(yo.ajuste))} ${yo.ajuste < 0 ? 'menos' : 'más'}</b> que la mitad`}.</div>`}
    </div>`;
}

function textoBalance(c) {
  if (c.vacio) return 'Están a mano';
  const partes = c.atajo.map((t) => (t.a === 'cuenta'
    ? `${esc(nombreDe(t.de))} le debe <b>${clp(t.monto)}</b> a la cuenta`
    : `${esc(nombreDe(t.de))} le debe <b>${clp(t.monto)}</b> a ${esc(nombreDe(t.a))}`));
  return partes.join('<br>') || 'Están a mano';
}

function resumenCierre(c) {
  try {
    const r = JSON.parse(c.resumen || '{}');
    if (r.ajustes) return Object.entries(r.ajustes).map(([k, v]) => `${nombreDe(k)} ${v < 0 ? '−' : v > 0 ? '+' : ''}${clp(Math.abs(v))}`).join(' · ');
  } catch { /* formato viejo */ }
  return resumenTransferencias(c.transferencias);
}

function resumenTransferencias(t) {
  try {
    const l = typeof t === 'string' ? JSON.parse(t) : t;
    return (l || []).map((x) => `${nombreDe(x.de)} → ${nombreDe(x.a)} ${clp(x.monto)}`).join(' · ');
  } catch { return ''; }
}

function listaMovimientos(lista, agrupar = false) {
  if (!lista.length) return '<p class="vacio">Sin movimientos.</p>';
  let ultimaFecha = '';
  return `<ul class="lista movimientos">${lista.map((m) => {
    const t = tipo(m.tipo_id);
    const encabezado = agrupar && m.fecha !== ultimaFecha ? `<li class="separador">${fechaCorta(m.fecha)}</li>` : '';
    ultimaFecha = m.fecha;
    return `${encabezado}<li class="item mov ${m.cierre_id ? 'cerrado' : ''}" data-accion="editar-gasto" data-id="${esc(m.id)}">
      <div class="icono-tipo">${esc(t.icono)}</div>
      <div class="item-cuerpo">
        <div class="item-titulo">${esc(m.descripcion || t.nombre)}</div>
        <div class="sub">${chipPersona(m.persona_id)} ${DIRECCION[m.direccion] || ''}${agrupar ? '' : ' · ' + fechaCorta(m.fecha)}${m.origen === 'recurrente' ? ' · ↻' : ''}${m.cierre_id ? ' · cerrado' : ''}</div>
      </div>
      <div class="monto dir-${esc(m.direccion)}">${clp(montoCLP(m))}</div>
    </li>`;
  }).join('')}</ul>`;
}

function sugerenciaAutomatizacion(r) {
  if (!verdadero(r.automatizable)) return '<span class="sub">—</span>';
  if (r.paga === 'cuenta') return 'Dejar con cargo automático (PAT) a la tarjeta compartida';
  return `Programar transferencia automática desde la cuenta de ${esc(persona(r.paga).nombre)}`;
}

/* ================= Formularios (hojas modales) ================= */

function abrirHoja(titulo, cuerpo, alGuardar, opciones = {}) {
  const fondo = document.createElement('div');
  fondo.className = 'hoja-fondo';
  fondo.innerHTML = `<form class="hoja" novalidate>
    <div class="hoja-cabecera"><button type="button" class="btn-texto" data-cerrar>Cancelar</button><b>${esc(titulo)}</b><button class="btn-texto fuerte">Guardar</button></div>
    <div class="hoja-cuerpo">${cuerpo}</div>
    ${opciones.borrar ? '<button type="button" class="btn peligro-texto" data-borrar>Eliminar</button>' : ''}
  </form>`;
  document.body.appendChild(fondo);
  const form = $('form', fondo);
  const cerrar = () => { fondo.remove(); render(); };
  fondo.addEventListener('click', (e) => { if (e.target === fondo || e.target.closest('[data-cerrar]')) cerrar(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(form).entries());
    form.querySelectorAll('input[type=checkbox]').forEach((c) => { datos[c.name] = c.checked; });
    const error = await alGuardar(datos, form);
    if (error) { const p = $('.error', form) || Object.assign(document.createElement('p'), { className: 'error' }); p.textContent = error; $('.hoja-cuerpo', form).prepend(p); return; }
    cerrar();
  });
  if (opciones.borrar) $('[data-borrar]', fondo).addEventListener('click', async () => {
    if (!confirm('¿Eliminar?')) return;
    await opciones.borrar();
    cerrar();
  });
  if (opciones.alAbrir) opciones.alAbrir(form);
  setTimeout(() => { const f = form.querySelector('[autofocus]'); if (f) f.focus(); }, 50);
}

const opcionesPersonas = (sel) => vivos(est(), 'personas').map((p) => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.nombre)}</option>`).join('');
const limpiarMonto = (v) => Math.round(Number(String(v || '').replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.')) || 0);

function abrirGasto(id, prellenado = {}) {
  const m = id ? est().movimientos.get(id) : null;
  if (m && m.cierre_id) { toast('Este movimiento ya está cerrado'); return; }
  const v = m || {
    fecha: hoyISO(), persona_id: ajustes.yo, direccion: prellenado.direccion || 'me_debe', tipo_id: '',
    monto: prellenado.monto ? limpiarMonto(prellenado.monto) : '', descripcion: prellenado.descripcion || '',
  };
  const tipos = vivos(est(), 'tipos').filter((t) => t.activo !== false).sort((a, b) => a.orden - b.orden);
  abrirHoja(m ? 'Editar movimiento' : 'Anotar', `
    <label class="monto-grande">$<input name="monto" inputmode="numeric" value="${v.monto ? Number(v.monto).toLocaleString('es-CL') : ''}" placeholder="0" autofocus required></label>
    <div class="segmentos" data-grupo="direccion">
      ${['me_debe', 'debo', 'compartido'].map((d) => `<label><input type="radio" name="direccion" value="${d}" ${v.direccion === d ? 'checked' : ''}><span>${DIRECCION[d]}</span></label>`).join('')}
    </div>
    <p class="ayuda" data-ayuda-dir></p>
    <div class="chips-tipo">${tipos.map((t) => `<label><input type="radio" name="tipo_id" value="${esc(t.id)}" ${v.tipo_id === t.id ? 'checked' : ''}><span>${esc(t.icono)} ${esc(t.nombre)}</span></label>`).join('')}</div>
    <input name="descripcion" placeholder="Descripción (opcional)" value="${esc(v.descripcion)}">
    <div class="fila-campos">
      <label>Quién<select name="persona_id">${opcionesPersonas(v.persona_id)}</select></label>
      <label>Fecha<input type="date" name="fecha" value="${esc(v.fecha)}"></label>
    </div>
  `, async (d) => {
    const monto = limpiarMonto(d.monto);
    if (!monto) return 'Escribe un monto';
    const nuevo = {
      fecha: d.fecha || hoyISO(), mes: mesDe(d.fecha || hoyISO()), persona_id: d.persona_id, direccion: d.direccion || 'me_debe',
      monto, moneda: 'CLP', tipo_cambio: 1, monto_clp: monto, tipo_id: d.tipo_id || 'otros', descripcion: d.descripcion.trim(),
    };
    if (!m) Object.assign(nuevo, { origen: prellenado.origen || 'manual', cierre_id: '', borrado: false });
    await almacen.cambiar('movimientos', m ? m.id : nuevoId('mov'), nuevo);
    toast(m ? 'Guardado' : `Anotado ${clp(monto)}`);
  }, {
    borrar: m ? () => almacen.cambiar('movimientos', m.id, {}, 'delete') : null,
    alAbrir(form) {
      const ayuda = $('[data-ayuda-dir]', form);
      const montoInput = form.monto;
      const actualizar = () => {
        const d = form.direccion.value;
        const quien = persona(form.persona_id.value).nombre;
        ayuda.textContent = d === 'me_debe' ? `${quien} pagó con plata suya algo de los dos. Se le descuenta en el depósito de fin de mes.`
          : d === 'debo' ? `${quien} usó plata de la cuenta compartida en algo suyo. Lo pone de más en el depósito de fin de mes.`
            : 'Se pagó con la cuenta compartida. Solo queda registrado, no entra al cierre.';
      };
      form.addEventListener('change', actualizar);
      montoInput.addEventListener('input', () => {
        const n = limpiarMonto(montoInput.value);
        montoInput.value = n ? n.toLocaleString('es-CL') : '';
      });
      actualizar();
    },
  });
}

function abrirTarea(id) {
  const t = id ? est().tareas.get(id) : null;
  const v = t || { titulo: '', notas: '', responsable_id: '', vence: '', repeticion: 'no' };
  abrirHoja(t ? 'Editar tarea' : 'Nueva tarea', `
    <input name="titulo" placeholder="¿Qué hay que hacer?" value="${esc(v.titulo)}" autofocus required>
    <textarea name="notas" rows="4" placeholder="Notas (todo el detalle que quieran)">${esc(v.notas)}</textarea>
    <div class="fila-campos">
      <label>Responsable<select name="responsable_id"><option value="">Cualquiera</option>${opcionesPersonas(v.responsable_id)}<option value="ambos" ${v.responsable_id === 'ambos' ? 'selected' : ''}>Ambos</option></select></label>
      <label>Fecha<input type="date" name="vence" value="${esc(v.vence)}"></label>
    </div>
    <label>Se repite<select name="repeticion">${[['no', 'No'], ['semanal', 'Cada semana'], ['quincenal', 'Cada 2 semanas'], ['mensual', 'Cada mes']].map(([k, n]) => `<option value="${k}" ${v.repeticion === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
  `, async (d) => {
    if (!d.titulo.trim()) return 'Escribe la tarea';
    const datos = { titulo: d.titulo.trim(), notas: d.notas, responsable_id: d.responsable_id, vence: d.vence, repeticion: d.repeticion };
    if (!t) Object.assign(datos, { estado: 'pendiente', completada_en: '', borrado: false });
    await almacen.cambiar('tareas', t ? t.id : nuevoId('tarea'), datos);
  }, { borrar: t ? () => almacen.cambiar('tareas', t.id, {}, 'delete') : null });
}

function abrirCompra(id) {
  const c = est().compras.get(id);
  if (!c) return;
  const lugares = vivos(est(), 'lugares');
  abrirHoja('Detalle', `
    <input name="nombre" value="${esc(c.nombre)}" required>
    <textarea name="detalle" rows="6" placeholder="Marca, medida, color, para qué es, foto en el link…">${esc(c.detalle)}</textarea>
    <div class="fila-campos">
      <label>Cantidad<input name="cantidad" value="${esc(c.cantidad)}"></label>
      <label>Lugar<select name="lugar_id">${lugares.map((l) => `<option value="${esc(l.id)}" ${l.id === c.lugar_id ? 'selected' : ''}>${esc(l.nombre)}</option>`).join('')}</select></label>
    </div>
    <input name="link" type="url" placeholder="Link (opcional)" value="${esc(c.link)}">
  `, async (d) => {
    await almacen.cambiar('compras', c.id, { nombre: d.nombre.trim(), detalle: d.detalle, cantidad: d.cantidad, lugar_id: d.lugar_id, link: d.link.trim() });
  }, { borrar: () => almacen.cambiar('compras', c.id, {}, 'delete') });
}

function abrirEvento(id) {
  const e = id ? est().calendario.get(id) : null;
  const v = e || { titulo: '', fecha: hoyISO(), hora: '', tipo: 'otro', notas: '' };
  abrirHoja(e ? 'Editar fecha' : 'Nueva fecha', `
    <input name="titulo" placeholder="Ej. Cumpleaños de la mamá de Cata en la casa" value="${esc(v.titulo)}" autofocus required>
    <div class="fila-campos">
      <label>Fecha<input type="date" name="fecha" value="${esc(v.fecha)}" required></label>
      <label>Hora (opcional)<input type="time" name="hora" value="${esc(v.hora)}"></label>
    </div>
    <label>Tipo<select name="tipo">${[['cumpleanos', 'Cumpleaños'], ['visita', 'Visita / en la casa'], ['revisar', 'Fecha para revisar algo'], ['otro', 'Otro']].map(([k, n]) => `<option value="${k}" ${v.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <textarea name="notas" rows="3" placeholder="Notas">${esc(v.notas)}</textarea>
  `, async (d) => {
    if (!d.titulo.trim() || !d.fecha) return 'Falta el título o la fecha';
    const datos = { titulo: d.titulo.trim(), fecha: d.fecha, hora: d.hora, todo_el_dia: !d.hora, tipo: d.tipo, notas: d.notas };
    if (!e) datos.borrado = false;
    await almacen.cambiar('calendario', e ? e.id : nuevoId('cal'), datos);
  }, { borrar: e ? () => almacen.cambiar('calendario', e.id, {}, 'delete') : null });
}

function abrirRecurrente(id) {
  const r = id ? est().recurrentes.get(id) : null;
  const v = r || { nombre: '', monto: '', frecuencia: 'mensual', dia: 1, tipo_id: 'casa', paga: 'cuenta', automatizable: false, notas: '', activo: true };
  const tipos = vivos(est(), 'tipos');
  abrirHoja(r ? 'Editar recurrente' : 'Nuevo recurrente', `
    <input name="nombre" placeholder="Ej. Arriendo, gastos comunes, Apple One" value="${esc(v.nombre)}" autofocus required>
    <div class="fila-campos">
      <label>Monto<input name="monto" inputmode="numeric" value="${esc(v.monto)}" required></label>
      <label>Frecuencia<select name="frecuencia"><option value="mensual" ${v.frecuencia === 'mensual' ? 'selected' : ''}>Mensual</option><option value="anual" ${v.frecuencia === 'anual' ? 'selected' : ''}>Anual</option></select></label>
    </div>
    <div class="fila-campos">
      <label>Día (mensual: 1–28 · anual: MM-DD)<input name="dia" value="${esc(v.dia)}"></label>
      <label>Tipo<select name="tipo_id">${tipos.map((t) => `<option value="${esc(t.id)}" ${t.id === v.tipo_id ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select></label>
    </div>
    <label>¿Quién lo paga?<select name="paga">
      <option value="cuenta" ${v.paga === 'cuenta' ? 'selected' : ''}>La cuenta compartida (solo se registra)</option>
      <option value="javier" ${v.paga === 'javier' ? 'selected' : ''}>Javier con plata suya (se le descuenta al cierre)</option>
      <option value="cata" ${v.paga === 'cata' ? 'selected' : ''}>Cata con plata suya (se le descuenta al cierre)</option>
    </select></label>
    <label class="check-linea"><input type="checkbox" name="automatizable" ${verdadero(v.automatizable) ? 'checked' : ''}> Se puede automatizar (PAT, cargo automático)</label>
    <label class="check-linea"><input type="checkbox" name="activo" ${v.activo !== false ? 'checked' : ''}> Activo</label>
    <textarea name="notas" rows="2" placeholder="Notas">${esc(v.notas)}</textarea>
  `, async (d) => {
    const monto = limpiarMonto(d.monto);
    if (!d.nombre.trim() || !monto) return 'Falta nombre o monto';
    const datos = { nombre: d.nombre.trim(), monto, moneda: 'CLP', frecuencia: d.frecuencia, dia: d.dia, tipo_id: d.tipo_id, paga: d.paga, automatizable: d.automatizable, activo: d.activo, notas: d.notas };
    if (!r) datos.borrado = false;
    await almacen.cambiar('recurrentes', r ? r.id : nuevoId('rec'), datos);
    generarRecurrentes();
  }, { borrar: r ? () => almacen.cambiar('recurrentes', r.id, {}, 'delete') : null });
}

function abrirSaldo(id) {
  const s = id ? est().saldos.get(id) : null;
  const v = s || { fecha: hoyISO(), cuenta: 'cc', saldo: '', facturado: '', no_facturado: '', proximo_pago: '', notas: '' };
  abrirHoja('Saldo', `
    <div class="segmentos">
      <label><input type="radio" name="cuenta" value="cc" ${v.cuenta === 'cc' ? 'checked' : ''}><span>Cuenta corriente</span></label>
      <label><input type="radio" name="cuenta" value="tc" ${v.cuenta === 'tc' ? 'checked' : ''}><span>Tarjeta de crédito</span></label>
    </div>
    <label>Fecha<input type="date" name="fecha" value="${esc(v.fecha)}"></label>
    <label data-solo="cc">Saldo disponible<input name="saldo" inputmode="numeric" value="${esc(v.saldo)}"></label>
    <div class="fila-campos" data-solo="tc">
      <label>Facturado<input name="facturado" inputmode="numeric" value="${esc(v.facturado)}"></label>
      <label>No facturado<input name="no_facturado" inputmode="numeric" value="${esc(v.no_facturado)}"></label>
    </div>
    <label data-solo="tc">Próximo pago<input type="date" name="proximo_pago" value="${esc(v.proximo_pago)}"></label>
    <input name="notas" placeholder="Notas" value="${esc(v.notas)}">
  `, async (d) => {
    const datos = {
      fecha: d.fecha, cuenta: d.cuenta, notas: d.notas,
      saldo: d.cuenta === 'cc' ? limpiarMonto(d.saldo) : '', facturado: d.cuenta === 'tc' ? limpiarMonto(d.facturado) : '',
      no_facturado: d.cuenta === 'tc' ? limpiarMonto(d.no_facturado) : '', proximo_pago: d.cuenta === 'tc' ? d.proximo_pago : '',
    };
    if (!s) datos.borrado = false;
    await almacen.cambiar('saldos', s ? s.id : nuevoId('saldo'), datos);
  }, {
    borrar: s ? () => almacen.cambiar('saldos', s.id, {}, 'delete') : null,
    alAbrir(form) {
      const act = () => form.querySelectorAll('[data-solo]').forEach((el) => { el.hidden = el.dataset.solo !== form.cuenta.value; });
      form.addEventListener('change', act);
      act();
    },
  });
}

function abrirAporte(id) {
  const a = id ? est().aportes.get(id) : null;
  const v = a || { mes: mesDe(hoyISO()), persona_id: ajustes.yo, monto: '', motivo: '' };
  abrirHoja('Aporte fuera del 50/50', `
    <div class="fila-campos">
      <label>Mes<input type="month" name="mes" value="${esc(v.mes)}"></label>
      <label>Quién puso la plata<select name="persona_id">${opcionesPersonas(v.persona_id)}</select></label>
    </div>
    <label>Monto<input name="monto" inputmode="numeric" value="${esc(v.monto)}" required></label>
    <input name="motivo" placeholder="Motivo (ej. primera mitad de la deuda de la tarjeta)" value="${esc(v.motivo)}">
  `, async (d) => {
    const monto = limpiarMonto(d.monto);
    if (!monto) return 'Escribe un monto';
    const datos = { mes: d.mes, persona_id: d.persona_id, monto, excepcion: true, motivo: d.motivo };
    if (!a) datos.borrado = false;
    await almacen.cambiar('aportes', a ? a.id : nuevoId('aporte'), datos);
  }, { borrar: a ? () => almacen.cambiar('aportes', a.id, {}, 'delete') : null });
}

/* ================= Acciones ================= */

async function confirmarCierre(mes) {
  const movs = vivos(est(), 'movimientos');
  const abiertos = movimientosAbiertos(movs, mes);
  const c = calcularCierre(abiertos, vivos(est(), 'personas'));
  const id = `cierre-${mes}`;
  const actual = est().cierres.get(id);
  const datos = {
    mes, [`confirmado_${ajustes.yo}`]: new Date().toISOString(),
    resumen: JSON.stringify({ porPersona: c.porPersona, totalMeDebe: c.totalMeDebe, totalDebo: c.totalDebo, movimientos: abiertos.map((m) => m.id),
      ajustes: Object.fromEntries(Object.entries(calcularAjustes(abiertos, vivos(est(), 'personas')).porPersona).map(([k, v]) => [k, v.ajuste])) }),
    transferencias: JSON.stringify(c.transferencias),
  };
  if (!actual) datos.borrado = false;
  await almacen.cambiar('cierres', id, datos);
  await finalizarCierres();
  toast('Confirmado');
}

/** Si los dos confirmaron un cierre, marca sus movimientos como cerrados. */
async function finalizarCierres() {
  const pendientes = vivos(est(), 'cierres').filter((c) => c.confirmado_javier && c.confirmado_cata && !c.cerrado_en);
  for (const c of pendientes) {
    let ids = [];
    try { ids = JSON.parse(c.resumen).movimientos || []; } catch { ids = []; }
    const cambios = ids.filter((id) => est().movimientos.get(id) && !est().movimientos.get(id).cierre_id)
      .map((id) => ({ entidad: 'movimientos', entidadId: id, datos: { cierre_id: c.id } }));
    cambios.push({ entidad: 'cierres', entidadId: c.id, datos: { cerrado_en: new Date().toISOString() } });
    await almacen.cambiarVarios(cambios);
  }
}

async function generarRecurrentes() {
  const nuevos = recurrentesPorGenerar(vivos(est(), 'recurrentes'), est().movimientos);
  if (nuevos.length) await almacen.cambiarVarios(nuevos.map(({ id, ...d }) => ({ entidad: 'movimientos', entidadId: id, datos: d })));
}

function descargar(nombre, contenido, tipoMime) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipoMime }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function menuMas() {
  abrirHoja('Más', `<nav class="menu-mas">${secciones().filter((x) => !x.movil).map((x) => `<a href="#/${x.id}" data-cerrar><i>${x.icono}</i>${x.nombre}</a>`).join('')}</nav>`, async () => {});
  $('.hoja .fuerte')?.remove();
}

document.addEventListener('click', async (e) => {
  if (e.target.closest('.grupo-menu a') && vista.grupoAbierto) { vista.grupoAbierto = ''; setTimeout(render, 0); }
  const irA = e.target.closest('[data-ir]');
  const el = e.target.closest('[data-accion]');
  if (el) {
    const { accion, id } = el.dataset;
    switch (accion) {
      case 'sync': almacen.sincronizar(); if (ajustes.yo === 'javier') privado.sincronizar(); break;
      case 'menu-mas': e.preventDefault(); menuMas(); break;
      case 'grupo': {
        const g = gruposVisibles().find((x) => x.id === el.dataset.grupo);
        if (!g) break;
        if (g.items.length === 1) { vista.grupoAbierto = ''; ir(g.items[0].id); break; }
        vista.grupoAbierto = vista.grupoAbierto === g.id ? '' : g.id;
        render(); break;
      }
      case 'cerrar-grupo': vista.grupoAbierto = ''; render(); break;
      case 'nuevo-gasto': abrirGasto(null); break;
      case 'editar-gasto': abrirGasto(id); break;
      case 'nueva-tarea': abrirTarea(null); break;
      case 'editar-tarea': abrirTarea(id); break;
      case 'completar-tarea': {
        const t = est().tareas.get(id);
        if (t.estado === 'hecha') { await almacen.cambiar('tareas', id, { estado: 'pendiente' }); break; }
        const ahora = new Date().toISOString();
        if (t.repeticion && t.repeticion !== 'no') {
          await almacen.cambiar('tareas', id, { completada_en: ahora, vence: siguienteVencimiento(t) });
          toast('Hecha. Vuelve ' + fechaCorta(siguienteVencimiento(t)));
        } else {
          await almacen.cambiar('tareas', id, { estado: 'hecha', completada_en: ahora });
        }
        break;
      }
      case 'editar-compra': abrirCompra(id); break;
      case 'comprar': await almacen.cambiar('compras', id, { comprado: true, comprado_por: ajustes.yo, comprado_en: new Date().toISOString() }); break;
      case 'descomprar': await almacen.cambiar('compras', id, { comprado: false, comprado_por: '', comprado_en: '' }); break;
      case 'nuevo-lugar': {
        const nombre = prompt('Nombre del lugar (ej. Easy, Jumbo, Paris)');
        if (nombre && nombre.trim()) {
          const lid = nombre.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
          await almacen.cambiar('lugares', lid, { nombre: nombre.trim(), icono: '📍', orden: vivos(est(), 'lugares').length + 1, borrado: false });
          vista.lugar = lid;
        }
        break;
      }
      case 'nuevo-evento': abrirEvento(null); break;
      case 'editar-evento': abrirEvento(id); break;
      case 'nuevo-recurrente': abrirRecurrente(null); break;
      case 'editar-recurrente': abrirRecurrente(id); break;
      case 'nuevo-saldo': abrirSaldo(null); break;
      case 'editar-saldo': abrirSaldo(id); break;
      case 'nuevo-aporte': abrirAporte(null); break;
      case 'editar-aporte': abrirAporte(id); break;
      case 'confirmar-cierre': await confirmarCierre(el.dataset.mes); break;
      case 'cambiar-yo': ajustes.guardar({ yo: otra(ajustes.yo) }); render(); break;
      case 'reconfigurar': ajustes.guardar({ api: '' }); render(); break;
      case 'reiniciar-local': if (confirm('¿Borrar la copia local y volver a bajar todo?')) await almacen.reiniciarLocal(); break;
      case 'exportar-sql': descargar(`javier-y-cata-${hoyISO()}.sql`, generarSQL(est(), almacen.eventos), 'application/sql'); break;
      case 'exportar-json': descargar(`javier-y-cata-${hoyISO()}.json`, JSON.stringify(almacen.eventos.map(({ enviado, ...x }) => x), null, 1), 'application/json'); break;
      case 'nuevo-tipo': {
        const nombre = prompt('Nombre de la categoría');
        if (nombre && nombre.trim()) {
          const tid = nombre.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
          await almacen.cambiar('tipos', tid, { nombre: nombre.trim(), icono: '•', orden: vivos(est(), 'tipos').length + 1, activo: true, borrado: false });
        }
        break;
      }
      case 'ver-datos-atajo': {
        const pre = $('#datos-atajo');
        pre.hidden = !pre.hidden;
        pre.textContent = `URL: ${ajustes.api}\n\nCuerpo para anotar un gasto (JSON):\n${JSON.stringify({ k: ajustes.clave, accion: 'gasto_rapido', autor: ajustes.yo, monto: '<Importe>', descripcion: '<Comercio>', direccion: 'me_debe' }, null, 2)}\n\nCuerpo para la lista de una tienda:\n${JSON.stringify({ k: ajustes.clave, accion: 'compras_pendientes', lugar: 'ikea' }, null, 2)}`;
        break;
      }
      default: break;
    }
    return;
  }
  if (irA) ir(irA.dataset.ir);
  const filtro = e.target.closest('[data-filtro-tareas]');
  if (filtro) { vista.filtroTareas = filtro.dataset.filtroTareas; render(); }
  const lugar = e.target.closest('[data-lugar]');
  if (lugar) { vista.lugar = lugar.dataset.lugar; render(); }
});

document.addEventListener('change', async (e) => {
  if (e.target.matches('[data-cambiar="mes-cuentas"]')) { vista.mesCuentas = e.target.value; render(); }
  if (e.target.matches('[data-cambiar="total-deposito"]')) {
    const v = Math.round(Number(String(e.target.value).replace(/[^0-9]/g, '')) || 0);
    const { id, mes } = e.target.dataset;
    e.target.blur();
    await almacen.cambiar('cierres', id, { mes, total_deposito: v, ...(est().cierres.get(id) ? {} : { borrado: false }) });
    render();
  }
});

document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-form="compra-rapida"]');
  if (!f) return;
  e.preventDefault();
  const nombre = f.nombre.value.trim();
  if (!nombre) return;
  await almacen.cambiar('compras', nuevoId('compra'), { lugar_id: vista.lugar, nombre, detalle: '', cantidad: '', link: '', pedido_por: ajustes.yo, comprado: false, borrado: false });
  render();
  $('[data-form="compra-rapida"] input')?.focus();
});

/* ================= Configuración inicial ================= */

function renderConfiguracion() {
  const p = new URLSearchParams(location.hash.split('?')[1] || location.search.slice(1));
  $('#app').innerHTML = `
    <div class="config">
      <div class="marca grande">Javier <span>&</span> Cata</div>
      <p class="sub">Conecta este dispositivo con el Google Sheet. Solo se hace una vez.</p>
      <form id="form-config" class="tarjeta">
        <label>¿Quién eres?
          <div class="segmentos">
            <label><input type="radio" name="yo" value="javier" ${(p.get('yo') || ajustes.yo) === 'javier' ? 'checked' : ''} required><span>Javier</span></label>
            <label><input type="radio" name="yo" value="cata" ${(p.get('yo') || ajustes.yo) === 'cata' ? 'checked' : ''}><span>Cata</span></label>
          </div>
        </label>
        <label>Dirección del Apps Script (termina en /exec)<input name="api" type="url" value="${esc(p.get('api') || ajustes.api)}" required></label>
        <label>Clave secreta<input name="clave" value="${esc(p.get('k') || ajustes.clave)}" required autocomplete="off"></label>
        <p class="error" hidden></p>
        <button class="btn primario">Conectar</button>
      </form>
    </div>`;
  $('#form-config').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const err = $('.error', f);
    const btn = $('button.primario', f);
    btn.disabled = true;
    btn.textContent = 'Probando conexión…';
    try {
      await llamar({ accion: 'ping' }, f.api.value.trim(), f.clave.value.trim());
      ajustes.guardar({ api: f.api.value.trim(), clave: f.clave.value.trim(), yo: f.yo.value });
      history.replaceState(null, '', location.pathname + '#/inicio');
      render();
      await almacen.sincronizar();
    } catch (ex) {
      err.hidden = false;
      err.textContent = String(ex.message).includes('clave') ? 'La clave no coincide.' : 'No se pudo conectar. Revisa la dirección.';
      btn.disabled = false;
      btn.textContent = 'Conectar';
    }
  });
}

/* ================= Arranque ================= */

async function iniciar() {
  await almacen.cargar();
  await privado.cargar();
  const redibujar = () => {
    // No re-dibujar si hay una hoja abierta o se está escribiendo.
    if (document.querySelector('.hoja-fondo')) return;
    const activo = document.activeElement;
    if (activo && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activo.tagName) && activo.closest('.vista')) return;
    render();
  };
  almacen.alCambiar(redibujar);
  privado.alCambiar(redibujar);
  window.addEventListener('hashchange', () => { vista.grupoAbierto = ''; render(); });
  render();
  if (ajustes.listo) {
    await personal.sembrar();
    personal.reanudarGo();
    if (ajustes.yo === 'javier') privado.sincronizar();
    await almacen.sincronizar();
    await generarRecurrentes();
    await finalizarCierres();
  }
  setInterval(() => { if (document.visibilityState === 'visible') programarSync(0); }, 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') programarSync(300); });
  window.addEventListener('online', () => programarSync(300));
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
}

iniciar();
