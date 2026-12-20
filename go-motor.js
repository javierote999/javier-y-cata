// Motor de Go para jugar contra la IA: reglas, búsqueda Monte Carlo (UCT + RAVE) y conteo de área.
// Se copia tal cual dentro de un Worker (MOTOR.toString()), así que no usa nada de afuera.
export const MOTOR = function () {
  let N = 9, W = 11, SZ = 121, D4 = [-11, 1, 11, -1], DG = [-12, -10, 10, 12], PTS, mk, ml, st, cand, amaf, stamp = 0, it = 0, KOMI = 7.5;
  let rs = (Date.now() ^ 0x9e3779b9) | 0 || 1;
  const rnd = (n) => { rs ^= rs << 13; rs ^= rs >>> 17; rs ^= rs << 5; return (rs >>> 0) % n; };
  function config(n) {
    if (n === N && PTS) return;
    N = n; W = n + 2; SZ = W * W; D4 = [-W, 1, W, -1]; DG = [-W - 1, -W + 1, W - 1, W + 1];
    PTS = []; for (let y = 1; y <= N; y++) for (let x = 1; x <= N; x++) PTS.push(y * W + x);
    mk = new Int32Array(SZ); ml = new Int32Array(SZ); st = new Int32Array(SZ); cand = new Int32Array(SZ); amaf = new Int32Array(SZ * 4); stamp = 0;
  }
  config(9);
  const vacio = () => { const b = new Int8Array(SZ).fill(3); for (const p of PTS) b[p] = 0; return b; };
  let gs = 0;
  function libs(b, p, lim) {
    const c = b[p]; stamp++; let sp = 0, n = 0, i = 0; st[sp++] = p; mk[p] = stamp;
    while (i < sp) { const q = st[i++]; for (let k = 0; k < 4; k++) { const r = q + D4[k], v = b[r];
      if (v === 0) { if (ml[r] !== stamp) { ml[r] = stamp; if (++n >= lim) { gs = sp; return n; } } }
      else if (v === c && mk[r] !== stamp) { mk[r] = stamp; st[sp++] = r; } } }
    gs = sp; return n;
  }
  function jugar(s, p) {
    const c = s.turno, o = 3 - c;
    if (p === 0) { s.ko = 0; s.turno = o; return 0; }
    const b = s.b; if (b[p] !== 0 || p === s.ko) return -1;
    b[p] = c; let cap = 0, cp = 0;
    for (let k = 0; k < 4; k++) { const r = p + D4[k]; if (b[r] === o && libs(b, r, 1) === 0) { cap += gs; cp = r; for (let i = 0; i < gs; i++) b[st[i]] = 0; } }
    const l = libs(b, p, 2);
    if (l === 0) { b[p] = 0; return -1; }
    s.ko = (cap === 1 && gs === 1 && l === 1) ? cp : 0; s.turno = o; return cap;
  }
  function legal(b, p, c, ko) {
    if (b[p] !== 0 || p === ko) return false;
    for (let k = 0; k < 4; k++) { const r = p + D4[k], v = b[r];
      if (v === 0) return true;
      if (v === c && libs(b, r, 2) >= 2) return true;
      if (v === 3 - c && libs(b, r, 2) === 1) return true; }
    return false;
  }
  function ojo(b, p, c) {
    for (let k = 0; k < 4; k++) { const v = b[p + D4[k]]; if (v !== c && v !== 3) return false; }
    let op = 0, borde = 0; for (let k = 0; k < 4; k++) { const v = b[p + DG[k]]; if (v === 3) borde = 1; else if (v === 3 - c) op++; }
    return borde ? op === 0 : op < 2;
  }
  function candidatos(s) {
    const out = []; for (const p of PTS) if (s.b[p] === 0 && p !== s.ko && !ojo(s.b, p, s.turno) && legal(s.b, p, s.turno, s.ko)) out.push(p);
    for (let i = out.length - 1; i > 0; i--) { const j = rnd(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
  function dueño(b, p) { let n = 0, w = 0; for (let k = 0; k < 4; k++) { const v = b[p + D4[k]]; if (v === 1) n = 1; else if (v === 2) w = 1; } return n && !w ? 1 : w && !n ? 2 : 0; }
  function partidaAzar(s, seq) {
    const b = s.b; let pases = 0, m = 0; const max = N * N * 3;
    while (pases < 2 && m++ < max) {
      const c = s.turno; let n = 0, hecho = 0;
      for (const p of PTS) if (b[p] === 0) cand[n++] = p;
      while (n > 0) { const i = rnd(n), p = cand[i];
        if (p !== s.ko && !ojo(b, p, c) && legal(b, p, c, s.ko)) { jugar(s, p); hecho = p; break; }
        cand[i] = cand[--n]; }
      if (hecho) { pases = 0; if (seq) seq.push(hecho * 4 + c); } else { jugar(s, 0); pases++; }
    }
    let d = -KOMI; for (const p of PTS) { const v = b[p] || dueño(b, p); if (v === 1) d++; else if (v === 2) d--; }
    return d;
  }
  const copia = (s) => ({ b: s.b.slice(), ko: s.ko, turno: s.turno });
  function mejor(nd) {
    let mj = null, mv = -1; const lg = Math.log(nd.n + 1);
    for (const h of nd.h) {
      const q = h.n ? h.w / h.n : .5, aq = h.an ? h.aw / h.an : .5, beta = h.an / (h.an + h.n + h.an * h.n / 2500 + 1e-9);
      const v = (1 - beta) * q + beta * aq + .25 * Math.sqrt(lg / (h.n + 1));
      if (v > mv) { mv = v; mj = h; } }
    return mj;
  }
  function pensar(est, juegos, ms) {
    const raiz = { p: 0, c: 3 - est.turno, h: [], sp: candidatos(est), n: 0, w: 0, an: 0, aw: 0 };
    if (!raiz.sp.length) return null;
    const t0 = Date.now();
    for (let i = 0; i < juegos; i++) {
      if ((i & 63) === 0 && Date.now() - t0 > ms) break;
      const s = copia(est); let nd = raiz; const camino = [raiz], seq = [];
      while (nd.sp.length === 0 && nd.h.length) { nd = mejor(nd); jugar(s, nd.p); camino.push(nd); seq.push(nd.p * 4 + nd.c); }
      if (nd.sp.length) { const p = nd.sp.pop(), c = s.turno; jugar(s, p);
        const h = { p, c, h: [], sp: null, n: 0, w: 0, an: 0, aw: 0 }; nd.h.push(h); nd = h; camino.push(h); seq.push(p * 4 + c); h.sp = candidatos(s); }
      const lt = seq.length, gan = partidaAzar(s, seq) > 0 ? 1 : 2;
      it++; for (let j = seq.length - 1; j >= lt; j--) amaf[seq[j]] = it;
      for (let d = camino.length - 1; d >= 0; d--) { const x = camino[d]; x.n++; if (x.c === gan) x.w++;
        for (const h of x.h) if (amaf[h.p * 4 + h.c] === it) { h.an++; if (h.c === gan) h.aw++; }
        if (d > 0) amaf[seq[d - 1]] = it; }
    }
    let mj = null; for (const h of raiz.h) if (!mj || h.n > mj.n) mj = h;
    return mj && { p: mj.p, wr: mj.w / mj.n };
  }
  function evaluar(est, k) {
    const own = new Float32Array(SZ);
    for (let i = 0; i < k; i++) { const s = copia(est); partidaAzar(s, null); for (const p of PTS) { const v = s.b[p] || dueño(s.b, p); own[p] += v === 1 ? 1 : v === 2 ? -1 : 0; } }
    const b = est.b.slice(), muertos = [];
    for (const p of PTS) { const o = own[p] / k; if ((b[p] === 1 && o < -.2) || (b[p] === 2 && o > .2)) { muertos.push(p); b[p] = 0; } }
    const terr = new Int8Array(SZ), vis = new Uint8Array(SZ); let negro = 0, blanco = 0;
    for (const p of PTS) {
      if (b[p] === 1) { negro++; continue; } if (b[p] === 2) { blanco++; continue; } if (vis[p]) continue;
      const reg = [p]; vis[p] = 1; let tn = 0, tb = 0;
      for (let i = 0; i < reg.length; i++) for (let k = 0; k < 4; k++) { const r = reg[i] + D4[k], v = b[r];
        if (v === 0 && !vis[r]) { vis[r] = 1; reg.push(r); } else if (v === 1) tn = 1; else if (v === 2) tb = 1; }
      const d = tn && !tb ? 1 : tb && !tn ? 2 : 0;
      for (const r of reg) { terr[r] = d; if (d === 1) negro++; else if (d === 2) blanco++; }
    }
    return { muertos, terr: Array.from(terr), negro, blanco, dif: negro - blanco - KOMI };
  }
  function atender(m) {
    config(m.N);
    const s = { b: Int8Array.from(m.b), ko: m.ko, turno: m.turno };
    if (m.tipo === 'puntuar') return { tipo: 'puntuar', ...evaluar(s, 500) };
    if (m.rivalPaso) { const e = evaluar(s, 300); if ((e.dif > 0) === (s.turno === 1)) return { tipo: 'jugada', accion: 'pasar' }; }
    const r = pensar(s, m.juegos, m.ms);
    if (!r) return { tipo: 'jugada', accion: 'pasar' };
    if (r.wr < .04 && m.nJug > 30) return { tipo: 'jugada', accion: 'rendirse', wr: r.wr };
    return { tipo: 'jugada', accion: 'jugar', p: r.p, wr: r.wr };
  }
  return { config, vacio, jugar, legal, atender, get W() { return W; }, get PTS() { return PTS; } };
};
