// Almacenamiento local (IndexedDB) + sincronización con el Google Sheet vía Apps Script.
import { reducir, nuevoId, TABLAS, TABLAS_PRIVADAS } from './logica.js';

const DB_NOMBRE = 'javier-y-cata';
const DB_VERSION = 1;

/* ---------- Ajustes del dispositivo ---------- */

export const ajustes = {
  get api() { return leer('api'); },
  get clave() { return leer('clave'); },
  get yo() { return leer('yo'); },
  get dispositivo() {
    let d = leer('dispositivo');
    if (!d) { d = nuevoId('disp'); escribir('dispositivo', d); }
    return d;
  },
  guardar(obj) { for (const [k, v] of Object.entries(obj)) escribir(k, v); },
  get listo() { return !!(this.api && this.clave && this.yo); },
};
function leer(k) { try { return localStorage.getItem('jyc.' + k) || ''; } catch { return ''; } }
function escribir(k, v) { try { localStorage.setItem('jyc.' + k, v); } catch { /* sin almacenamiento */ } }

/* ---------- IndexedDB ---------- */

function crearBD(nombre) {
  let promesa = null;
  function abrir() {
    if (promesa) return promesa;
    promesa = new Promise((resolve, reject) => {
      const req = indexedDB.open(nombre, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('eventos')) db.createObjectStore('eventos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return promesa;
  }
  async function tx(store, modo, fn) {
    const db = await abrir();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, modo);
      const s = t.objectStore(store);
      const r = fn(s);
      t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
      t.onerror = () => reject(t.error);
    });
  }
  return {
    abrir,
    todos: () => tx('eventos', 'readonly', (s) => s.getAll()),
    guardar: (evs) => tx('eventos', 'readwrite', (s) => { evs.forEach((e) => s.put(e)); }),
    async meta(k, v) {
      if (v === undefined) {
        const r = await tx('meta', 'readonly', (s) => s.get(k));
        return r ? r.v : undefined;
      }
      return tx('meta', 'readwrite', (s) => s.put({ k, v }));
    },
  };
}

/* ---------- Almacén en memoria ---------- */

/**
 * Un almacén = eventos locales + sincronización con una acción del servidor.
 * El compartido usa 'sync'; el privado de Javier usa 'sync_privado' y otro Sheet.
 */
function crearAlmacen({ bd, accion, tablas, extra = () => ({}), puedeSincronizar = () => ajustes.listo }) {
  const oyentes = new Set();
  const programado = { t: null };
  const a = {
    eventos: [],
    estado: reducir([], tablas),
    ultimaSync: null,
    sincronizando: false,
    error: '',
    codigoError: '',
    pendientes: 0,

    async cargar() {
      this.eventos = await bd.todos();
      this.ultimaSync = (await bd.meta('ultimaSync')) || null;
      this.recalcular();
    },

    recalcular() {
      this.estado = reducir(this.eventos, tablas);
      this.pendientes = this.eventos.filter((e) => !e.enviado).length;
      oyentes.forEach((f) => f());
    },

    alCambiar(f) { oyentes.add(f); return () => oyentes.delete(f); },

    /** Registra un cambio. `datos` lleva solo los campos que cambian (más el id). */
    async cambiar(entidad, entidadId, datos, accionCambio = 'upsert') {
      return this.cambiarVarios([{ entidad, entidadId, datos, accion: accionCambio }]);
    },

    async cambiarVarios(cambios) {
      const ts = new Date().toISOString();
      const evs = cambios.map((c, i) => ({
        id: nuevoId('ev'),
        // milisegundo extra por cambio para que el orden dentro de un lote sea estable
        ts: i ? new Date(Date.parse(ts) + i).toISOString() : ts,
        autor: ajustes.yo,
        dispositivo: ajustes.dispositivo,
        entidad: c.entidad,
        entidad_id: c.entidadId,
        accion: c.accion || 'upsert',
        datos: c.accion === 'delete' ? {} : { id: c.entidadId, ...c.datos },
        enviado: false,
      }));
      await bd.guardar(evs);
      this.eventos.push(...evs);
      this.recalcular();
      this.programar(800);
      return evs;
    },

    programar(ms = 0) {
      clearTimeout(programado.t);
      programado.t = setTimeout(() => this.sincronizar(), ms);
    },

    async sincronizar() {
      if (this.sincronizando || !puedeSincronizar()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) { this.error = 'Sin conexión'; this.recalcular(); return; }
      this.sincronizando = true;
      this.error = '';
      this.codigoError = '';
      oyentes.forEach((f) => f());
      try {
        let desde = (await bd.meta('cursor')) || 0;
        let pendientes = this.eventos.filter((e) => !e.enviado);
        let vueltas = 0;
        while (vueltas++ < 20) {
          const lote = pendientes.slice(0, 200);
          const resp = await llamar({
            accion, desde, dispositivo: ajustes.dispositivo, ...extra(),
            eventos: lote.map(({ enviado, ...e }) => e),
          });
          const aceptados = new Set(resp.aceptados || []);
          const porId = new Map(this.eventos.map((e) => [e.id, e]));
          const actualizar = [];
          for (const e of lote) {
            if (aceptados.has(e.id)) { e.enviado = true; actualizar.push(e); }
          }
          for (const r of resp.eventos || []) {
            const local = porId.get(r.id);
            if (local) {
              if (!local.enviado || local.seq !== r.seq) { local.enviado = true; local.seq = r.seq; actualizar.push(local); }
            } else {
              const nuevo = { ...r, enviado: true };
              this.eventos.push(nuevo);
              porId.set(r.id, nuevo);
              actualizar.push(nuevo);
            }
            desde = Math.max(desde, r.seq);
          }
          if (actualizar.length) await bd.guardar(actualizar);
          await bd.meta('cursor', desde);
          pendientes = pendientes.slice(lote.length);
          if (!resp.hayMas && !pendientes.length) break;
        }
        this.ultimaSync = new Date().toISOString();
        await bd.meta('ultimaSync', this.ultimaSync);
      } catch (err) {
        this.codigoError = String(err && err.message || err);
        this.error = mensajeError(err);
      } finally {
        this.sincronizando = false;
        this.recalcular();
      }
    },

    /** Borra todo lo local y vuelve a bajar desde el Sheet. */
    async reiniciarLocal() {
      const db = await bd.abrir();
      await new Promise((res) => { const t = db.transaction(['eventos', 'meta'], 'readwrite'); t.objectStore('eventos').clear(); t.objectStore('meta').clear(); t.oncomplete = res; });
      this.eventos = [];
      this.recalcular();
      await this.sincronizar();
    },
  };
  return a;
}

export const almacen = crearAlmacen({ bd: crearBD(DB_NOMBRE), accion: 'sync', tablas: TABLAS });

/** Solo existe en los dispositivos de Javier. Vive en su Sheet privado. */
export const privado = crearAlmacen({
  bd: crearBD(DB_NOMBRE + '-privado'),
  accion: 'sync_privado',
  tablas: TABLAS_PRIVADAS,
  extra: () => ({ yo: ajustes.yo, nombre_dispositivo: nombreDispositivo() }),
  puedeSincronizar: () => ajustes.listo && ajustes.yo === 'javier',
});

function nombreDispositivo() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const tipo = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Macintosh/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : 'Otro';
  return `${tipo} · ${new Date().toLocaleDateString('es-CL')}`;
}

function mensajeError(err) {
  const m = String(err && err.message || err);
  if (m.includes('clave_invalida')) return 'La clave no coincide con la del Sheet';
  if (m.includes('dispositivo_pendiente')) return 'Falta aprobar este dispositivo en tu Sheet privado';
  if (m.includes('solo_javier')) return 'Solo para Javier';
  if (m.includes('Failed to fetch') || m.includes('NetworkError') || m.includes('Load failed')) return 'No se pudo conectar con el Sheet';
  return m;
}

export async function llamar(cuerpo, api = ajustes.api, clave = ajustes.clave) {
  // text/plain evita la verificación previa de CORS que Apps Script no responde.
  const r = await fetch(api, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ k: clave, ...cuerpo }),
    redirect: 'follow',
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'error');
  return j;
}

export function programarSync(ms = 0) {
  almacen.programar(ms);
  if (ajustes.yo === 'javier') privado.programar(ms + 400);
}
