// Pestañas nuevas: Objetivos, Mis tareas y Go (solo Javier, Sheet privado) y Datos (compartida).
import { almacen, privado, ajustes } from './datos.js';
import { vivos, hoyISO, sumarDias, verdadero } from './logica.js';
import { MOTOR } from './go-motor.js';

const SHEET_PRIVADO = 'https://docs.google.com/spreadsheets/d/1BFZLUb_YG-zn9fQbVPL5Lo9OHdgvuRotEtQPF1wxJyM/edit';

/* ================= utilidades ================= */
const difDias = (a, b) => {
  const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((new Date(y2, m2 - 1, d2) - new Date(y1, m1 - 1, d1)) / 864e5);
};
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fechaCorta = (f) => { const [, m, d] = String(f).split('-').map(Number); return `${d} ${MESES[m - 1]}`; };
const R = [194, 65, 45], G = [154, 148, 140], A = [47, 111, 219];
const mezcla = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
/** 0 = rojo, 50 = gris, 100 = azul. */
export const color = (p) => {
  if (p == null) return 'var(--linea)';
  const t = Math.max(0, Math.min(100, p)) / 100;
  return `rgb(${t < 0.5 ? mezcla(R, G, t * 2) : mezcla(G, A, (t - 0.5) * 2)})`;
};
const lista = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v.startsWith('[') ? (() => { try { return JSON.parse(v); } catch { return []; } })() : []);
const coma = (n) => String(n).replace('.', ',');
function leerLocal(k) { try { return JSON.parse(localStorage.getItem('jyc.' + k) || 'null'); } catch { return null; } }
function escribirLocal(k, v) { try { localStorage.setItem('jyc.' + k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }

export function crearPersonal({ render, toast, esc }) {
  const pv = () => privado.estado;

  /* ---------- Aviso de sincronización privada ---------- */
  function avisoPrivado() {
    if (privado.codigoError.includes('dispositivo_pendiente')) {
      return `<div class="tarjeta p-aviso"><b>Falta aprobar este dispositivo.</b> Lo que anotes queda guardado acá, pero no se sube hasta que lo apruebes.
        Abre tu <a href="${SHEET_PRIVADO}" target="_blank" rel="noopener">Sheet privado</a>, pestaña <i>dispositivos</i>, y marca la casilla de este equipo.
        <div class="botones" style="margin-top:8px"><button class="btn chico" data-pa="sync-privado">Ya lo aprobé</button></div></div>`;
    }
    if (privado.error) return `<p class="sub alerta">⚠ ${esc(privado.error)}</p>`;
    return '';
  }
  const candado = '<span class="p-candado">🔒 Solo tú</span>';

  /* ================= OBJETIVOS ================= */
  const EJERCICIOS = ['Gimnasio', 'Correr', 'Bici', 'Caminar', 'Fútbol', 'Natación'];
  const META_PANT = 1, TOPE_PANT = 3;
  const COMIDA = [['bien', 'Bien', 25], ['regular', 'Regular', 12], ['mal', 'Mal', 0]];
  let diaSel = hoyISO();

  const dia = (f) => { const d = pv().obj_dias.get(f); return d && !verdadero(d.borrado) ? d : null; };
  const sesiones = (f) => { let n = 0; for (let i = 0; i < 7; i++) n += lista(dia(sumarDias(f, -i))?.ejercicio).length ? 1 : 0; return n; };
  function puntos(f) {
    const d = dia(f); if (!d) return null;
    const com = COMIDA.find((c) => c[0] === d.comida)?.[2] ?? 0;
    const p = d.pantalla === '' || d.pantalla == null ? null : Number(d.pantalla);
    const pan = p == null ? 0 : p <= META_PANT ? 15 : p >= TOPE_PANT ? 0 : Math.round(15 * (TOPE_PANT - p) / (TOPE_PANT - META_PANT));
    const add = pan + (verdadero(d.limpio) ? 10 : 0);
    const ej = Math.round(25 * Math.min(1, sesiones(f) / 3));
    const lee = verdadero(d.leer) ? 25 : 0;
    return { com, add, ej, lee, total: com + add + ej + lee };
  }
  function promedio(f, n) {
    const v = []; for (let i = 0; i < n; i++) { const p = puntos(sumarDias(f, -i)); if (p) v.push(p.total); }
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }
  function nombreDia(f) {
    const hoy = hoyISO();
    if (f === hoy) return 'Hoy'; if (f === sumarDias(hoy, -1)) return 'Ayer';
    const [y, m, d] = f.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'short' }).replace(/^./, (c) => c.toUpperCase());
  }
  function fraseDe(p) {
    if (p == null) return 'Marca tu primer día y parte el color.';
    return p >= 80 ? 'Muy sano. Sigue así.' : p >= 60 ? 'Vas bien, casi azul.' : p >= 40 ? 'Ni bien ni mal.' : p >= 20 ? 'Semana floja.' : 'Zona roja. Un objetivo hoy ya suma.';
  }

  function vistaObjetivos() {
    const hoy = hoyISO();
    const p7 = promedio(hoy, 7), ant = promedio(sumarDias(hoy, -7), 7);
    const c = p7 == null ? '#9A948C' : color(p7);
    const d = dia(diaSel) || { comida: null, pantalla: null, limpio: false, ejercicio: [], leer: false };
    const p = puntos(diaSel) || { com: 0, add: 0, ej: 0, lee: 0, total: 0 };
    const n = sesiones(diaSel), ej = lista(d.ejercicio), pant = d.pantalla === '' || d.pantalla == null ? null : Number(d.pantalla);
    const op = (campo, v, t, on, col) => `<button class="p-op ${on ? 'on' : ''}" data-pa="obj" data-campo="${campo}" data-v="${esc(v)}" style="--c2:${col || 'var(--azul-p)'}">${t}</button>`;
    const tj = (t, pts, sub, cuerpo) => `<div class="tarjeta p-obj"><div><div class="caja-titulo">${t}</div><div class="sub">${sub}</div></div><span class="p-pts" style="color:${color(pts * 4)}">${pts}/25</span>${cuerpo}</div>`;

    const fin = new Date(); fin.setDate(fin.getDate() + (6 - (fin.getDay() + 6) % 7));
    const ini = sumarDias(hoyISO(fin), -83);
    const cal = Array.from({ length: 84 }, (_, i) => {
      const f = sumarDias(ini, i), q = puntos(f), fut = f > hoy;
      return `<button data-pa="obj-dia" data-f="${f}" class="${f === diaSel ? 'sel' : ''}" ${fut ? 'disabled' : ''} style="background:${fut ? 'transparent' : color(q?.total)}" aria-label="${f}: ${q ? q.total + ' pts' : 'sin datos'}"></button>`;
    }).join('');
    const barras = Array.from({ length: 30 }, (_, i) => { const q = puntos(sumarDias(hoy, i - 29)); return `<div style="height:${q ? Math.max(3, q.total) : 2}%;background:${q ? color(q.total) : 'var(--linea)'}" title="${q ? q.total + ' pts' : 'sin datos'}"></div>`; }).join('');
    const k = [['Comer bien', 'com'], ['Adicciones', 'add'], ['Ejercicio', 'ej'], ['Leer', 'lee']], sum = { com: 0, add: 0, ej: 0, lee: 0 }; let cnt = 0;
    for (let i = 0; i < 30; i++) { const q = puntos(sumarDias(hoy, -i)); if (q) { cnt++; for (const [, cc] of k) sum[cc] += q[cc]; } }
    const avance = k.map(([t, cc]) => { const v = cnt ? Math.round(sum[cc] / cnt / 25 * 100) : null;
      return `<div class="p-av"><span>${t}</span><div class="p-riel"><i style="width:${v ?? 0}%;background:${color(v)}"></i></div><b>${v == null ? '—' : v + '%'}</b></div>`; }).join('');

    return `
      <div class="fila-titulo"><h2>Mis objetivos</h2>${candado}</div>
      ${avisoPrivado()}
      <div class="p-hero" style="--c:${c}">
        <div class="p-anillo"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="12"/><circle cx="60" cy="60" r="52" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-dasharray="327" stroke-dashoffset="${327 * (1 - (p7 ?? 0) / 100)}"/></svg><b>${p7 ?? '–'}</b></div>
        <div><p class="p-grande">${fraseDe(p7)}</p>
          <p class="p-chico">${p7 != null && ant != null ? `${p7 - ant >= 0 ? '+' : ''}${p7 - ant} pts frente a la semana anterior · ` : ''}${sesiones(hoy)} de 3 sesiones de ejercicio</p>
          <div class="p-escala"><i style="left:${p7 ?? 50}%"></i></div></div>
      </div>
      <p class="sub" style="margin:6px 2px 0">Promedio de los últimos 7 días, de 0 a 100. Azul es sano, rojo es mal.</p>

      <div class="p-dia-sel"><h3>${nombreDia(diaSel)} · ${p.total} pts</h3>
        <div class="botones"><button class="btn chico" data-pa="obj-mover" data-v="-1" aria-label="Día anterior">‹</button><button class="btn chico" data-pa="obj-mover" data-v="1" aria-label="Día siguiente" ${diaSel >= hoy ? 'disabled' : ''}>›</button></div></div>
      ${tj('Comer bien', p.com, '¿Cómo comiste?', `<div class="p-fila">${COMIDA.map(([v, t, pt]) => op('comida', v, t, d.comida === v, color(pt * 4))).join('')}</div>`)}
      ${tj('Superar adicciones', p.add, `Pantalla: meta ${META_PANT} h o menos`, `<div class="p-fila"><div class="p-paso"><button data-pa="obj-pant" data-v="-0.5" aria-label="Menos pantalla">−</button><b>${pant == null ? '— h' : coma(pant) + ' h'}</b><button data-pa="obj-pant" data-v="0.5" aria-label="Más pantalla">+</button></div>${op('limpio', 1, verdadero(d.limpio) ? 'Día limpio ✓' : 'Día limpio', verdadero(d.limpio))}</div>`)}
      ${tj('Hacer ejercicio', p.ej, `${n} de 3 esta semana (últimos 7 días)`, `<div class="p-fila">${EJERCICIOS.map((e) => op('ejercicio', e, e, ej.includes(e))).join('')}</div><div class="p-semana">${[0, 1, 2].map((i) => `<span class="${i < n ? 'on' : ''}"></span>`).join('')}</div>`)}
      ${tj('Leer', p.lee, '¿Leíste?', `<div class="p-fila">${op('leer', 1, verdadero(d.leer) ? 'Leí ✓' : 'Leí', verdadero(d.leer))}</div>`)}

      <h3>Últimas 12 semanas · toca un día para editarlo</h3>
      <div class="tarjeta"><div class="p-cal">${cal}</div><div class="p-ley"><span>Rojo: mal día</span><span>Gris: sin datos</span><span>Azul: día sano</span></div></div>
      <h3>Tendencia 30 días</h3>
      <div class="tarjeta"><div class="p-meta-linea"><div class="p-barras">${barras}</div></div><div class="p-ley"><span>hace 30 días</span><span>línea: 70 pts</span><span>hoy</span></div></div>
      <h3>Cómo vas en cada objetivo · 30 días</h3>
      <div class="tarjeta">${avance}</div>
      <details class="tarjeta"><summary>Cómo se suman los puntos</summary><ul class="sub p-reglas">
        <li>Cada objetivo vale 25, máximo 100 al día.</li>
        <li>Comer bien: 25 bien, 12 regular, 0 mal.</li>
        <li>Adicciones: hasta 15 por pantalla (${META_PANT} h o menos suma todo, ${TOPE_PANT} h o más suma 0) y 10 por día limpio.</li>
        <li>Ejercicio: 25 si llevas 3 sesiones en los últimos 7 días. Descansar no resta.</li>
        <li>Leer: 25 si leíste.</li></ul></details>`;
  }

  async function cambiarDia(campo, v) {
    const d = dia(diaSel) || {};
    let valor;
    if (campo === 'comida') valor = d.comida === v ? '' : v;
    else if (campo === 'limpio' || campo === 'leer') valor = !verdadero(d[campo]);
    else if (campo === 'ejercicio') { const l = lista(d.ejercicio); valor = l.includes(v) ? l.filter((x) => x !== v) : [...l, v]; }
    else if (campo === 'pantalla') { const actual = d.pantalla === '' || d.pantalla == null ? META_PANT : Number(d.pantalla); valor = Math.max(0, Math.min(16, actual + Number(v))); }
    await privado.cambiar('obj_dias', diaSel, { [campo]: valor, borrado: false });
  }

  /* ================= MIS TAREAS ================= */
  const CATS = [
    { id: 'pronto', nombre: 'Revisar pronto', cuando: 'esta semana', color: '#E07A1F', xp: 10 },
    { id: 'pendiente', nombre: 'Pendiente', cuando: 'cuando haya un rato', color: '#4F74B3', xp: 6 },
    { id: 'largo', nombre: 'Proyecto a largo plazo', cuando: 'avanzar de a poco', color: '#1F8A84', xp: 25 },
  ];
  const cat = (id) => CATS.find((c) => c.id === id) || CATS[1];
  let nuevaCat = 'pronto', abierta = null;
  const tareas = () => vivos(pv(), 'mis_tareas');
  const ptsHecha = (t) => cat(t.cat).xp + (t.fecha && t.hecha && t.hecha <= t.fecha ? 5 : 0);
  function xpTotal() { let xp = 0; for (const t of tareas()) { if (t.hecha) xp += ptsHecha(t); xp += lista(t.avances).length * CATS[2].xp; } return xp; }
  function diasConAccion() { const s = new Set(); for (const t of tareas()) { if (t.hecha) s.add(t.hecha); lista(t.avances).forEach((a) => s.add(a)); } return s; }
  function chipFecha(f) {
    if (!f) return ''; const d = difDias(hoyISO(), f);
    if (d < 0) return `<span class="p-chip mal">Vencida hace ${-d} d</span>`;
    if (d === 0) return '<span class="p-chip ojo">Vence hoy</span>';
    if (d === 1) return '<span class="p-chip ojo">Vence mañana</span>';
    if (d <= 7) return `<span class="p-chip">Vence en ${d} días</span>`;
    return `<span class="p-chip">${fechaCorta(f)}</span>`;
  }
  function ahoraToca() {
    const hoy = hoyISO(); let mejor = null, mv = -1e9, por = '';
    for (const t of tareas()) {
      if (t.hecha) continue; let v = 0, r = '';
      if (t.fecha) { const d = difDias(hoy, t.fecha); v = d < 0 ? 1000 - d : 500 - d * 15; r = d < 0 ? 'Está vencida' : d === 0 ? 'Vence hoy' : `Vence en ${d} ${d === 1 ? 'día' : 'días'}`; }
      if (t.cat === 'pronto') { v += 200; r ||= 'Está en Revisar pronto'; }
      if (t.cat === 'pendiente') { v += 40; r ||= 'Lleva tiempo esperando'; }
      if (t.cat === 'largo') {
        const u = lista(t.avances).at(-1), sin = u ? difDias(u, hoy) : 30;
        if (u === hoy) v -= 300; else { v += Math.min(150, sin * 6); r ||= u ? `Llevas ${sin} ${sin === 1 ? 'día' : 'días'} sin avanzar` : 'Todavía no le das el primer empujón'; }
      }
      if (v > mv) { mv = v; mejor = t; por = r || 'Siguiente en la lista'; }
    }
    return mejor && { t: mejor, por };
  }
  function filaTarea(t) {
    const c = cat(t.cat), hoy = hoyISO(), av = lista(t.avances);
    let meta = chipFecha(t.fecha);
    if (t.cat === 'largo' && !t.hecha) {
      const u = av.at(-1), yaHoy = u === hoy;
      const semanas = Array.from({ length: 8 }, (_, i) => { const a = sumarDias(hoy, -7 * (7 - i) - 6), b = sumarDias(hoy, -7 * (7 - i)); return av.some((x) => x >= a && x <= b); });
      meta += `<button class="p-mini" data-pa="t-avance" data-id="${esc(t.id)}" ${yaHoy ? 'disabled' : ''}>${yaHoy ? 'Avanzaste hoy ✓' : 'Avancé hoy +' + c.xp}</button>
        <span>${u ? (yaHoy ? `${av.length} ${av.length === 1 ? 'avance' : 'avances'}` : `último avance hace ${difDias(u, hoy)} d`) : 'sin avances aún'}</span>
        <span class="p-puntos" title="Últimas 8 semanas">${semanas.map((x) => `<i class="${x ? 'on' : ''}"></i>`).join('')}</span>`;
    }
    if (t.hecha) meta += `<span>Hecha el ${fechaCorta(t.hecha)}</span>`;
    if (t.notas && abierta !== t.id) meta += `<span class="p-nota">${esc(t.notas)}</span>`;
    const editor = abierta === t.id ? `<div class="p-editor">
        <input id="pe-titulo" value="${esc(t.titulo)}" aria-label="Título">
        <div class="segmentos">${CATS.map((k) => `<button class="${k.id === t.cat ? 'activo' : ''}" data-pa="t-cat" data-id="${esc(t.id)}" data-v="${k.id}">${k.nombre}</button>`).join('')}</div>
        <label>Fecha límite<input type="date" id="pe-fecha" value="${esc(t.fecha || '')}"></label>
        <label>Notas<textarea id="pe-notas" rows="2">${esc(t.notas || '')}</textarea></label>
        <div class="botones" style="justify-content:space-between"><button class="btn" data-pa="t-borrar" data-id="${esc(t.id)}" style="color:var(--peligro)">Borrar</button><button class="btn primario" data-pa="t-guardar" data-id="${esc(t.id)}">Guardar</button></div></div>` : '';
    return `<div class="p-t ${t.hecha ? 'hecha' : ''}" style="--cat:${c.color}">
      <button class="p-ck" data-pa="t-hecha" data-id="${esc(t.id)}" aria-label="${t.hecha ? 'Marcar pendiente' : 'Marcar hecha'}">${t.hecha ? '✓' : ''}</button>
      <button class="p-tt" data-pa="t-abrir" data-id="${esc(t.id)}">${esc(t.titulo)}</button>
      ${meta ? `<div class="p-meta">${meta}</div>` : ''}${editor}</div>`;
  }
  function vistaMisTareas() {
    const xp = xpTotal(), nivel = 1 + Math.floor(xp / 100), resto = xp % 100, hoy = hoyISO(), acc = diasConAccion();
    let racha = 0; for (let i = acc.has(hoy) ? 0 : 1; acc.has(sumarDias(hoy, -i)); i++) racha++;
    const tc = ahoraToca();
    const orden = (a, b) => ((a.fecha || '9999') < (b.fecha || '9999') ? -1 : (a.fecha || '9999') > (b.fecha || '9999') ? 1 : 0);
    const hechas = tareas().filter((t) => t.hecha).sort((a, b) => (a.hecha < b.hecha ? 1 : -1));
    return `
      <div class="fila-titulo"><h2>Mis tareas</h2>${candado}</div>
      ${avisoPrivado()}
      <div class="p-nivel"><div class="p-fila-n"><div><div class="p-chico">Nivel</div><b>${nivel}</b></div>
        <div style="text-align:right"><div style="font-weight:700">${xp} XP · faltan ${100 - resto} para nivel ${nivel + 1}</div><div class="p-chico">${racha ? `Racha de ${racha} ${racha === 1 ? 'día' : 'días'}` : 'Haz algo hoy y parte una racha'}</div></div></div>
        <div class="p-xp"><i style="width:${resto}%"></i></div>
        <div class="p-racha" title="Últimos 14 días">${Array.from({ length: 14 }, (_, i) => `<span class="${acc.has(sumarDias(hoy, i - 13)) ? 'on' : ''}"></span>`).join('')}</div></div>
      ${tc ? `<div class="p-toca" style="--cat:${cat(tc.t.cat).color}"><div class="p-eti">Ahora toca · ${esc(tc.por)}</div><div class="p-toca-t">${esc(tc.t.titulo)}</div><div class="sub">${cat(tc.t.cat).nombre}</div>
          <div class="botones" style="margin-top:10px">${tc.t.cat === 'largo' ? `<button class="btn p-btn-cat" data-pa="t-avance" data-id="${esc(tc.t.id)}">Avancé hoy</button>` : `<button class="btn p-btn-cat" data-pa="t-hecha" data-id="${esc(tc.t.id)}">Listo, la hice</button>`}</div></div>`
        : '<div class="p-toca" style="--cat:#1F8A84"><div class="p-eti">Todo al día</div><div class="p-toca-t">No tienes nada pendiente.</div></div>'}
      <form class="tarjeta p-nueva" data-pform="nueva-tarea">
        <div class="agregar-rapido" style="margin:0"><input name="titulo" placeholder="Nueva tarea…" autocomplete="off" aria-label="Nueva tarea"><button class="btn primario">Agregar</button></div>
        <div class="segmentos">${CATS.map((k) => `<button type="button" class="${k.id === nuevaCat ? 'activo' : ''}" data-pa="t-nueva-cat" data-v="${k.id}">${k.nombre}</button>`).join('')}</div>
        <label>Fecha límite (opcional)<input type="date" name="fecha"></label>
      </form>
      ${CATS.map((k) => { const l = tareas().filter((t) => !t.hecha && t.cat === k.id).sort(orden);
        return `<div class="p-cat-h" style="--cat:${k.color}"><h3>${k.nombre}</h3><span class="sub">${k.cuando} · +${k.xp} XP</span></div>
          <div class="p-lista">${l.length ? l.map(filaTarea).join('') : '<div class="vacio">Nada por aquí.</div>'}</div>`; }).join('')}
      ${hechas.length ? `<details style="margin-top:16px"><summary>Hechas (${hechas.length})</summary><div class="p-lista">${hechas.map(filaTarea).join('')}</div></details>` : ''}`;
  }
  function flotarXP(n) {
    const el = document.createElement('div'); el.className = 'p-xp-flota'; el.textContent = `+${n} XP`;
    document.body.append(el); setTimeout(() => el.remove(), 1200);
  }

  /* ================= GO ================= */
  const NIVELES = { facil: { nombre: 'Fácil', juegos: 600, ms: 1200 }, medio: { nombre: 'Medio', juegos: 4000, ms: 3500 }, dificil: { nombre: 'Difícil', juegos: 30000, ms: 9000 } };
  const M = MOTOR();
  let cfg = leerLocal('go.cfg') || { N: 9, nivel: 'medio', color: 1 };
  let partida = leerLocal('go.partida');
  let pensando = false, worker = null;
  function motorRemoto(msg) {
    if (!worker) {
      try {
        const url = URL.createObjectURL(new Blob([`const MOTOR=${MOTOR.toString()};const M=MOTOR();onmessage=(e)=>postMessage(M.atender(e.data));`], { type: 'text/javascript' }));
        worker = new Worker(url); worker.onmessage = (e) => recibir(e.data); worker.onerror = () => { worker = false; };
      } catch { worker = false; }
    }
    if (worker) worker.postMessage(msg); else setTimeout(() => recibir(MOTOR().atender(msg)), 30);
  }
  const guardarPartida = () => escribirLocal('go.partida', partida);
  function nuevaPartida() {
    M.config(cfg.N);
    partida = { id: 'go-' + Date.now().toString(36), N: cfg.N, nivel: cfg.nivel, color: cfg.color, b: Array.from(M.vacio()), ko: 0, turno: 1, jugadas: [], capt: { 1: 0, 2: 0 }, pases: 0, wr: 0.5, fin: null, previos: [] };
    guardarPartida(); render();
    if (cfg.color === 2) turnoIA();
  }
  function aplicar(p) {
    const g = partida; M.config(g.N);
    const s = { b: Int8Array.from(g.b), ko: g.ko, turno: g.turno }, quien = g.turno;
    const cap = M.jugar(s, p); if (cap < 0) return false;
    g.previos.push({ b: g.b, ko: g.ko, turno: g.turno, capt: { ...g.capt }, pases: g.pases, n: g.jugadas.length });
    if (g.previos.length > 40) g.previos.shift();
    g.b = Array.from(s.b); g.ko = s.ko; g.turno = s.turno; g.capt[quien] += cap; g.jugadas.push(p); g.pases = p === 0 ? g.pases + 1 : 0;
    return true;
  }
  function turnoIA(rivalPaso = false) {
    const g = partida; pensando = true; render();
    motorRemoto({ tipo: 'jugar', N: g.N, b: g.b, ko: g.ko, turno: g.turno, juegos: NIVELES[g.nivel].juegos, ms: NIVELES[g.nivel].ms, rivalPaso, nJug: g.jugadas.length });
  }
  function terminar(motivo, ganador) {
    const g = partida;
    if (motivo === 'abandono') return cerrar({ motivo, ganador, dif: null, muertos: [], terr: null });
    pensando = true; render();
    motorRemoto({ tipo: 'puntuar', N: g.N, b: g.b, ko: g.ko, turno: g.turno });
  }
  function sgf(g, re) {
    const W = g.N + 2, l = (v) => String.fromCharCode(96 + v), ia = 'IA ' + NIVELES[g.nivel].nombre;
    return `(;GM[1]FF[4]SZ[${g.N}]KM[7.5]RU[Chinese]PB[${g.color === 1 ? 'Javier' : ia}]PW[${g.color === 2 ? 'Javier' : ia}]DT[${hoyISO()}]RE[${re}]`
      + g.jugadas.map((p, i) => { const c = i % 2 === 0 ? 'B' : 'W'; return p ? `;${c}[${l(p % W)}${l(Math.floor(p / W))}]` : `;${c}[]`; }).join('') + ')';
  }
  async function cerrar(r) {
    const g = partida; pensando = false;
    const gan = r.ganador ?? (r.dif > 0 ? 1 : 2), gane = gan === g.color;
    const re = `${gan === 1 ? 'B' : 'W'}+${r.dif == null ? 'R' : Math.abs(r.dif)}`;
    g.fin = { ...r, ganador: gan, gane };
    guardarPartida();
    await privado.cambiar('go_partidas', g.id, { fecha: hoyISO(), N: g.N, nivel: g.nivel, color: g.color, gane, margen: r.dif == null ? '' : Math.abs(r.dif), motivo: r.motivo, jugadas: g.jugadas.length, sgf: sgf(g, re), borrado: false });
    toast(gane ? '¡Ganaste!' : 'Perdiste esta vez');
    render();
  }
  function recibir(r) {
    const g = partida; if (!g || g.fin) { pensando = false; return; }
    if (r.tipo === 'puntuar') return cerrar({ motivo: 'puntos', dif: r.dif, muertos: r.muertos, terr: r.terr, negro: r.negro, blanco: r.blanco });
    pensando = false;
    if (r.wr != null) g.wr = g.turno === 1 ? r.wr : 1 - r.wr;
    if (r.accion === 'rendirse') { toast('La IA se rindió'); return terminar('abandono', g.color); }
    if (r.accion === 'pasar') { aplicar(0); toast('La IA pasó'); if (g.pases >= 2) return terminar('puntos'); }
    else aplicar(r.p);
    guardarPartida(); render();
  }
  function tablero() {
    const g = partida, N = g ? g.N : cfg.N, W = N + 2, c = 10, m = 8, L = (N - 1) * c + 2 * m, pos = (v) => m + (v - 1) * c;
    let h = '';
    for (let i = 1; i <= N; i++) h += `<line x1="${pos(1)}" y1="${pos(i)}" x2="${pos(N)}" y2="${pos(i)}"/><line x1="${pos(i)}" y1="${pos(1)}" x2="${pos(i)}" y2="${pos(N)}"/>`;
    const estrellas = N === 9 ? [[3, 3], [3, 7], [7, 3], [7, 7], [5, 5]] : [[4, 4], [4, 10], [10, 4], [10, 10], [7, 7], [4, 7], [10, 7], [7, 4], [7, 10]];
    h = `<g stroke="#4a3714" stroke-width=".35">${h}</g>` + estrellas.map(([x, y]) => `<circle cx="${pos(x)}" cy="${pos(y)}" r=".9" fill="#4a3714"/>`).join('');
    if (g) {
      const muertos = new Set(g.fin?.muertos || []), ult = g.jugadas.at(-1), activo = !g.fin && !pensando && g.turno === g.color;
      for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) {
        const p = y * W + x, v = g.b[p], cx = pos(x), cy = pos(y);
        if (v) {
          h += `<circle cx="${cx}" cy="${cy}" r="4.7" fill="${v === 1 ? '#1b1b1b' : '#f7f6f2'}" stroke="${v === 1 ? '#000' : '#9a948c'}" stroke-width=".3" opacity="${muertos.has(p) ? 0.45 : 1}"/>`;
          if (p === ult && !g.fin) h += `<circle cx="${cx}" cy="${cy}" r="1.7" fill="none" stroke="${v === 1 ? '#fff' : '#1b1b1b'}" stroke-width=".6"/>`;
        }
        if (g.fin?.terr && g.fin.terr[p] && (!v || muertos.has(p))) h += `<rect x="${cx - 1.6}" y="${cy - 1.6}" width="3.2" height="3.2" fill="${g.fin.terr[p] === 1 ? '#1b1b1b' : '#f7f6f2'}" stroke="#6b655e" stroke-width=".2"/>`;
        if (!v && activo) h += `<circle cx="${cx}" cy="${cy}" r="5" fill="transparent" data-pa="go-p" data-p="${p}"/>`;
      }
    }
    return `<svg class="p-tablero" viewBox="0 0 ${L} ${L}" aria-label="Tablero de Go">${h}</svg>`;
  }
  function vistaGo() {
    const g = partida;
    const seg = (k, ops, val) => `<div class="segmentos">${ops.map(([v, t]) => `<button class="${v === val ? 'activo' : ''}" data-pa="go-cfg" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div>`;
    let estado = 'Elige y toca Nueva partida', capt = '';
    if (g) {
      const margen = (d) => (d == null ? 'por abandono' : 'por ' + coma(Math.abs(d)));
      if (g.fin) estado = g.fin.gane ? `<b class="p-gana">Ganaste</b> ${margen(g.fin.dif)}` : `<b class="p-pierde">Perdiste</b> ${margen(g.fin.dif)}`;
      else if (pensando) estado = '<b>La IA está pensando…</b>';
      else estado = g.turno === g.color ? `<b>Te toca</b> (${g.color === 1 ? 'negras' : 'blancas'})` : '<b>Turno de la IA</b>';
      capt = g.fin?.negro != null ? `Negras ${g.fin.negro} · Blancas ${g.fin.blanco} + 7,5` : `Capturas: tú ${g.capt[g.color]} · IA ${g.capt[3 - g.color]}`;
    }
    const activo = g && !g.fin && !pensando && g.turno === g.color;
    const hist = vivos(pv(), 'go_partidas').sort((a, b) => (a.creado_en < b.creado_en ? 1 : -1));
    const gan = hist.filter((x) => verdadero(x.gane)).length;
    const porNivel = Object.entries(NIVELES).map(([k, v]) => { const l = hist.filter((x) => x.nivel === k); return l.length ? `${v.nombre}: ${l.filter((x) => verdadero(x.gane)).length} de ${l.length}` : ''; }).filter(Boolean).join(' · ');
    return `
      <div class="fila-titulo"><h2>Go</h2>${candado}</div>
      ${avisoPrivado()}
      <div class="tarjeta p-go-cfg">
        <label>Tablero ${seg('N', [[9, '9 × 9'], [13, '13 × 13']], cfg.N)}</label>
        <label>Nivel de la IA ${seg('nivel', Object.entries(NIVELES).map(([k, v]) => [k, v.nombre]), cfg.nivel)}</label>
        <label>Juegas con ${seg('color', [[1, 'Negras (parto yo)'], [2, 'Blancas']], cfg.color)}</label>
        <button class="btn primario" data-pa="go-nueva">Nueva partida</button>
      </div>
      <div class="p-go-estado"><span>${estado}</span><span class="sub">${capt}</span></div>
      <div class="p-prob" title="Quién va ganando según la IA (negro a la izquierda)"><i style="width:${Math.round((g?.wr ?? 0.5) * 100)}%"></i></div>
      ${tablero()}
      <div class="botones p-go-bots"><button class="btn" data-pa="go-pasar" ${activo ? '' : 'disabled'}>Pasar</button><button class="btn" data-pa="go-deshacer" ${activo && g.previos.length ? '' : 'disabled'}>Deshacer</button><button class="btn" data-pa="go-rendir" ${activo ? '' : 'disabled'}>Rendirme</button></div>
      <h3>Historial</h3>
      <div class="tarjeta">
        <div class="p-resumen-go"><div><b>${hist.length}</b><span class="sub">partidas</span></div><div><b class="p-gana">${gan}</b><span class="sub">ganadas</span></div><div><b class="p-pierde">${hist.length - gan}</b><span class="sub">perdidas</span></div></div>
        ${porNivel ? `<p class="sub">${porNivel}</p>` : ''}
        ${hist.length ? hist.slice(0, 40).map((x) => `<div class="p-hist"><div><span class="${verdadero(x.gane) ? 'p-gana' : 'p-pierde'}">${verdadero(x.gane) ? 'Ganaste' : 'Perdiste'}${x.margen === '' || x.margen == null ? ' por abandono' : ' por ' + coma(x.margen)}</span>
          <div class="sub">${fechaCorta(x.fecha)} · ${x.N}×${x.N} · ${NIVELES[x.nivel]?.nombre || x.nivel} · con ${Number(x.color) === 1 ? 'negras' : 'blancas'} · ${x.jugadas} jugadas</div></div>
          <button class="p-mini" data-pa="go-sgf" data-id="${esc(x.id)}">Copiar SGF</button></div>`).join('') : '<p class="sub">Todavía no hay partidas.</p>'}
      </div>
      <p class="sub">Reglas chinas, komi 7,5. Al final la IA marca las piedras muertas y cuenta el área. El SGF sirve para revisar la partida en otra app.</p>`;
  }

  /* ================= DATOS (compartida) ================= */
  const BASE = ['Nombre completo', 'RUT', 'Correo', 'Teléfono', 'Dirección'];
  let editando = null; // { persona, etiqueta, id }
  const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function formatoRut(v) {
    const c = v.replace(/[^0-9kK]/g, '').toUpperCase(); if (c.length < 2) return v.trim();
    return `${c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${c.slice(-1)}`;
  }
  function rutValido(v) {
    const c = String(v).replace(/[^0-9kK]/g, '').toUpperCase(); if (c.length < 2) return false;
    let s = 0, m = 2; for (let i = c.length - 2; i >= 0; i--) { s += Number(c[i]) * m; m = m === 7 ? 2 : m + 1; }
    const dv = 11 - (s % 11); return (dv === 11 ? '0' : dv === 10 ? 'K' : String(dv)) === c.slice(-1);
  }
  const esPersona = (id) => !!almacen.estado.personas?.get(id);
  function campos(titular) {
    const fichas = vivos(almacen.estado, 'fichas').filter((f) => f.persona_id === titular);
    if (!esPersona(titular)) return fichas.sort((a, b) => Number(a.orden) - Number(b.orden));
    const base = BASE.map((l, i) => fichas.find((f) => f.etiqueta === l) || { id: `ficha-${titular}-${slug(l)}`, persona_id: titular, etiqueta: l, valor: '', orden: i + 1, nuevo: true });
    const extra = fichas.filter((f) => !BASE.includes(f.etiqueta)).sort((a, b) => Number(a.orden) - Number(b.orden));
    return [...base, ...extra];
  }
  /** Fichas: primero tú y tu pareja, después empresas, socios y familia en el orden en que se crearon. */
  function titulares() {
    const personas = [...(almacen.estado.personas?.values() || [])].filter((p) => !verdadero(p.borrado))
      .sort((a) => (a.id === ajustes.yo ? -1 : 1)).map((p) => ({ id: p.id, nombre: p.nombre, persona: true }));
    const otros = new Map();
    for (const f of vivos(almacen.estado, 'fichas')) {
      if (esPersona(f.persona_id)) continue;
      const t = otros.get(f.persona_id) || { id: f.persona_id, nombre: '', grupo: '', creado: f.creado_en || '' };
      if (f.titular) t.nombre = f.titular;
      if (f.grupo) t.grupo = f.grupo;
      if ((f.creado_en || '') < t.creado) t.creado = f.creado_en;
      otros.set(f.persona_id, t);
    }
    const resto = [...otros.values()].sort((a, b) => (a.grupo || '~').localeCompare(b.grupo || '~') || (a.creado < b.creado ? -1 : 1));
    return [...personas, ...resto];
  }
  function vistaDatos() {
    const ts = titulares();
    let grupoPrevio = null;
    return `
      <div class="fila-titulo"><h2>Datos</h2><span class="p-candado">Compartido</span></div>
      <p class="sub" style="margin-top:-6px">Toca un dato para copiarlo. Complétalos con el lápiz.</p>
      <div class="p-indice">${ts.map((t) => `<a href="#/datos" data-pa="d-ir" data-id="${esc(t.id)}">${esc(t.nombre || 'Sin nombre')}</a>`).join('')}</div>
      ${ts.map((t) => {
        const cab = !t.persona && t.grupo && t.grupo !== grupoPrevio ? `<h3>${esc(t.grupo)}</h3>` : '';
        if (!t.persona) grupoPrevio = t.grupo;
        return `${cab}<div class="tarjeta p-persona" id="ficha-${esc(t.id)}"><div class="fila-titulo"><div class="caja-titulo" style="font-size:19px">${esc(t.nombre || 'Sin nombre')}</div>
          <div class="botones" style="flex-wrap:nowrap"><button class="p-mini" data-pa="d-todo" data-persona="${esc(t.id)}">Copiar todo</button>${t.persona ? '' : `<button class="p-icon" data-pa="d-borrar-ficha" data-persona="${esc(t.id)}" aria-label="Borrar ficha de ${esc(t.nombre)}">🗑</button>`}</div></div>
        ${campos(t.id).map((f) => {
          const ed = editando && editando.id === f.id, rut = /^rut$/i.test(f.etiqueta), propio = !t.persona || !BASE.includes(f.etiqueta);
          return `<div class="p-dato"><div style="min-width:0"><div class="etiqueta">${esc(f.etiqueta)}</div>${ed
            ? `${propio ? `<input id="pd-etiqueta" value="${esc(f.etiqueta)}" aria-label="Nombre del dato" style="margin:4px 0">` : ''}<input id="pd-valor" value="${esc(f.valor || '')}" autocomplete="off" ${rut ? 'placeholder="12.345.678-9"' : ''}>`
            : `<button class="p-valor ${f.valor ? '' : 'falta'}" data-pa="d-copiar" data-id="${esc(f.id)}" data-persona="${esc(t.id)}">${f.valor ? esc(f.valor) : 'Falta completar'}</button>`}
            ${rut && f.valor && !rutValido(f.valor) ? '<div class="sub alerta">Revisa el dígito verificador</div>' : ''}</div>
            <div class="botones" style="flex-wrap:nowrap">${ed ? `${propio ? `<button class="p-icon" data-pa="d-borrar" data-id="${esc(f.id)}" aria-label="Borrar dato">🗑</button>` : ''}<button class="p-icon" data-pa="d-ok" data-id="${esc(f.id)}" data-persona="${esc(t.id)}" aria-label="Guardar">✓</button>`
              : `<button class="p-icon" data-pa="d-editar" data-id="${esc(f.id)}" data-persona="${esc(t.id)}" aria-label="Editar ${esc(f.etiqueta)}">✎</button>`}</div></div>`;
        }).join('')}
        <button class="p-mini" style="margin-top:8px" data-pa="d-nuevo" data-persona="${esc(t.id)}">＋ Agregar dato</button></div>`;
      }).join('')}
      <div class="botones" style="margin-top:8px"><button class="btn" data-pa="d-nueva-ficha" data-grupo="Familia">＋ Familiar</button><button class="btn" data-pa="d-nueva-ficha" data-grupo="Trabajo">＋ Empresa o socio</button><button class="btn" data-pa="d-nueva-ficha" data-grupo="Otros">＋ Otra ficha</button></div>`;
  }
  function copiar(texto, msg = 'Copiado') {
    const plan = () => {
      const ta = document.createElement('textarea'); ta.value = texto; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.append(ta); ta.select(); ta.setSelectionRange(0, texto.length);
      try { document.execCommand('copy'); toast(msg); } catch { toast('No se pudo copiar'); }
      ta.remove();
    };
    try { navigator.clipboard.writeText(texto).then(() => toast(msg), plan); } catch { plan(); }
  }
  async function guardarDato(persona, id) {
    const f = campos(persona).find((x) => x.id === id); if (!f) return;
    const etiqueta = document.getElementById('pd-etiqueta')?.value.trim() || f.etiqueta;
    let valor = document.getElementById('pd-valor')?.value.trim() ?? '';
    if (/^rut$/i.test(etiqueta)) valor = formatoRut(valor);
    editando = null;
    await almacen.cambiar('fichas', id, { persona_id: persona, etiqueta, valor, orden: f.orden, borrado: false });
    toast('Guardado');
  }

  /* ================= Eventos ================= */
  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-pa]'); if (!el) return;
    const { pa, id, v } = el.dataset;
    switch (pa) {
      case 'sync-privado': privado.sincronizar(); break;
      // Objetivos
      case 'obj': await cambiarDia(el.dataset.campo, v); break;
      case 'obj-pant': await cambiarDia('pantalla', v); break;
      case 'obj-dia': diaSel = el.dataset.f; render(); break;
      case 'obj-mover': { const n = sumarDias(diaSel, Number(v)); if (n <= hoyISO()) { diaSel = n; render(); } break; }
      // Mis tareas
      case 't-nueva-cat': nuevaCat = v; render(); break;
      case 't-abrir': abierta = abierta === id ? null : id; render(); break;
      case 't-cat': await privado.cambiar('mis_tareas', id, { cat: v }); break;
      case 't-guardar': {
        const t = pv().mis_tareas.get(id);
        const titulo = document.getElementById('pe-titulo').value.trim() || t.titulo;
        abierta = null;
        await privado.cambiar('mis_tareas', id, { titulo, fecha: document.getElementById('pe-fecha').value || '', notas: document.getElementById('pe-notas').value.trim() });
        toast('Guardado'); break;
      }
      case 't-borrar': if (confirm('¿Borrar esta tarea?')) { abierta = null; await privado.cambiar('mis_tareas', id, {}, 'delete'); toast('Tarea borrada'); } break;
      case 't-hecha': {
        const t = pv().mis_tareas.get(id);
        if (t.hecha) await privado.cambiar('mis_tareas', id, { hecha: '' });
        else { const hoy = hoyISO(); await privado.cambiar('mis_tareas', id, { hecha: hoy }); flotarXP(ptsHecha({ ...t, hecha: hoy })); }
        break;
      }
      case 't-avance': {
        const t = pv().mis_tareas.get(id), av = lista(t.avances), hoy = hoyISO();
        if (av.at(-1) !== hoy) { await privado.cambiar('mis_tareas', id, { avances: [...av, hoy] }); flotarXP(CATS[2].xp); }
        break;
      }
      // Go
      case 'go-cfg': cfg = { ...cfg, [el.dataset.k]: el.dataset.k === 'nivel' ? v : Number(v) }; escribirLocal('go.cfg', cfg); render(); break;
      case 'go-nueva':
        if (partida && !partida.fin && partida.jugadas.length > 2 && !confirm('Hay una partida a medias. ¿Empezar otra?')) break;
        nuevaPartida(); break;
      case 'go-p': {
        const g = partida; if (!g || g.fin || pensando || g.turno !== g.color) break;
        if (!aplicar(Number(el.dataset.p))) { toast('Ahí no se puede jugar'); break; }
        guardarPartida(); turnoIA(); break;
      }
      case 'go-pasar': { const g = partida; aplicar(0); guardarPartida(); if (g.pases >= 2) terminar('puntos'); else turnoIA(true); break; }
      case 'go-rendir': if (confirm('¿Te rindes?')) terminar('abandono', 3 - partida.color); break;
      case 'go-deshacer': {
        const g = partida; let prev;
        do { prev = g.previos.pop(); } while (prev && prev.turno !== g.color && g.previos.length);
        if (prev && prev.turno === g.color) { Object.assign(g, { b: prev.b, ko: prev.ko, turno: prev.turno, capt: prev.capt, pases: prev.pases }); g.jugadas.length = prev.n; toast('Jugada deshecha'); }
        guardarPartida(); render(); break;
      }
      case 'go-sgf': { const x = pv().go_partidas.get(id); if (x) copiar(x.sgf, 'SGF copiado'); break; }
      // Datos
      case 'd-copiar': {
        const f = campos(el.dataset.persona).find((x) => x.id === id);
        if (f?.valor) copiar(f.valor, `${f.etiqueta} copiado`); else { editando = { id }; render(); document.getElementById('pd-valor')?.focus(); }
        break;
      }
      case 'd-ir': e.preventDefault(); document.getElementById('ficha-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); break;
      case 'd-borrar-ficha': {
        const t = titulares().find((x) => x.id === el.dataset.persona);
        if (!t || !confirm(`¿Borrar la ficha de ${t.nombre}?`)) break;
        await almacen.cambiarVarios(campos(t.id).map((f) => ({ entidad: 'fichas', entidadId: f.id, datos: {}, accion: 'delete' })));
        toast('Ficha borrada'); break;
      }
      case 'd-nueva-ficha': {
        const grupo = el.dataset.grupo;
        const nombre = (prompt(grupo === 'Familia' ? 'Nombre del familiar' : grupo === 'Trabajo' ? 'Nombre de la empresa o persona' : 'Nombre de la ficha') || '').trim();
        if (!nombre) break;
        const tid = 't-' + slug(nombre) + '-' + Date.now().toString(36);
        const etiquetas = ['Nombre completo', 'RUT', 'Correo', 'Teléfono'];
        await almacen.cambiarVarios(etiquetas.map((l, i) => ({ entidad: 'fichas', entidadId: `${tid}-${slug(l)}`, datos: { persona_id: tid, titular: nombre, grupo, etiqueta: l, valor: i === 0 ? nombre : '', orden: i + 1, borrado: false } })));
        setTimeout(() => document.getElementById('ficha-' + tid)?.scrollIntoView({ block: 'start' }), 50);
        break;
      }
      case 'd-todo': {
        const nombre = titulares().find((x) => x.id === el.dataset.persona)?.nombre || '';
        copiar(campos(el.dataset.persona).filter((f) => f.valor).map((f) => `${f.etiqueta}: ${f.valor}`).join('\n'), `Datos de ${nombre} copiados`); break;
      }
      case 'd-editar': editando = { id }; render(); document.getElementById('pd-valor')?.focus(); break;
      case 'd-ok': await guardarDato(el.dataset.persona, id); render(); break;
      case 'd-borrar': editando = null; await almacen.cambiar('fichas', id, {}, 'delete'); break;
      case 'd-nuevo': {
        const p = el.dataset.persona, n = campos(p).length + 1, nid = `ficha-${p}-${Date.now().toString(36)}`;
        const t = titulares().find((x) => x.id === p);
        await almacen.cambiar('fichas', nid, { persona_id: p, etiqueta: 'Dato nuevo', valor: '', orden: n, borrado: false, ...(t && !t.persona ? { titular: t.nombre, grupo: t.grupo } : {}) });
        editando = { id: nid }; render(); document.getElementById('pd-etiqueta')?.select(); break;
      }
      default: break;
    }
  });
  document.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' || !e.target.matches('#pd-valor, #pd-etiqueta')) return;
    e.preventDefault();
    const btn = document.querySelector('[data-pa="d-ok"]'); if (btn) btn.click();
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-pform="nueva-tarea"]'); if (!f) return;
    e.preventDefault();
    const titulo = f.titulo.value.trim(); if (!titulo) { f.titulo.focus(); return; }
    await privado.cambiar('mis_tareas', 'mt-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), { titulo, cat: nuevaCat, fecha: f.fecha.value || '', hecha: '', avances: [], notas: '', borrado: false });
    toast('Tarea agregada');
  });

  // Primera vez: deja cargado el proyecto de la memoria del abuelo.
  async function sembrar() {
    if (ajustes.yo !== 'javier' || leerLocal('personal.sembrado')) return;
    if (!pv().mis_tareas.has('mt-memoria-abuelo')) {
      await privado.cambiar('mis_tareas', 'mt-memoria-abuelo', { titulo: 'Continuar con la memoria de mi abuelo', cat: 'largo', fecha: '', hecha: '', avances: [], notas: '', borrado: false });
    }
    escribirLocal('personal.sembrado', true);
  }

  /** Tarjeta para Inicio (solo en los dispositivos de Javier). */
  function tarjetaInicio() {
    if (ajustes.yo !== 'javier') return '';
    const p7 = promedio(hoyISO(), 7), hoyP = puntos(hoyISO()), tc = ahoraToca();
    return `<div class="tarjeta p-inicio" data-ir="objetivos" style="--c:${p7 == null ? '#9A948C' : color(p7)}">
      <div><div class="etiqueta" style="color:inherit;opacity:.85">Mis objetivos · solo tú</div><div class="caja-num">${p7 ?? '–'}<span style="font-size:14px;font-weight:500;opacity:.85"> pts esta semana</span></div>
      <div style="font-size:14px;opacity:.9">${hoyP ? `Hoy llevas ${hoyP.total} pts` : 'Hoy todavía no marcas nada'}${tc ? ` · Ahora toca: ${esc(tc.t.titulo)}` : ''}</div></div></div>`;
  }

  return {
    secciones: [
      { id: 'objetivos', nombre: 'Mis objetivos', icono: '◎', movil: false, privado: true },
      { id: 'mis-tareas', nombre: 'Mis tareas', icono: '☆', movil: false, privado: true },
      { id: 'go', nombre: 'Go', icono: '●', movil: false, privado: true },
      { id: 'datos', nombre: 'Datos', icono: '⧉', movil: false },
    ],
    vistas: { objetivos: vistaObjetivos, 'mis-tareas': vistaMisTareas, go: vistaGo, datos: vistaDatos },
    tarjetaInicio,
    sembrar,
    reanudarGo() { if (partida && !partida.fin && partida.turno !== partida.color) turnoIA(); },
  };
}
