'use strict';
/* Supervivencia: cada día un reto de comida y un requisito para poder comer, iguales para todo el mundo.
   Cada uno se puede cambiar dos veces al día, sin volver atrás.
   Los datos se guardan en este móvil (localStorage, claves «superv.*») y, si está conectada, en la hoja de Google
   de Entreno (pestañas sv_*). */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const leer = (k, d) => { try { const v = localStorage.getItem('superv.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const SINCRONIZABLES = new Set(['dias', 'tareas', 'misRetos', 'misRequisitos', 'misSorpresas', 'inicio', 'perfil']);
var SYNC_LISTA = false;   // var: guardar() se usa antes de que se cargue la parte de sincronizar
const guardar = (k, v) => {
  try { localStorage.setItem('superv.' + k, JSON.stringify(v)); } catch { toast('No se pudo guardar en este móvil'); }
  if (SINCRONIZABLES.has(k)) cambioLocal();
};

const TIPOS = { ayuno: 'Ayuno', mono: 'Monodieta', prueba: 'Prueba' };
const HORA_REVELAR = 21;   // a esta hora se ve lo de mañana, para poder prepararse
const CAMBIOS = 2;         // cambios por día del reto y del requisito

/* ---------- Fechas ---------- */
const dos = n => String(n).padStart(2, '0');
const claveDe = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const fechaDe = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const sumarDias = (k, n) => { const d = fechaDe(k); d.setDate(d.getDate() + n); return claveDe(d); };
const hoy = () => claveDe(new Date());
const numDia = k => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5); };
const fechaLarga = k => fechaDe(k).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const fechaCorta = k => fechaDe(k).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
const horaTxt = h => h >= 24 ? 'medianoche' : `${dos(Math.floor(h))}:${dos(Math.round((h % 1) * 60))}`;
const horaAhora = () => { const a = new Date(); return `${dos(a.getHours())}:${dos(a.getMinutes())}`; };
function durTxt(min) {
  min = Math.max(1, Math.ceil(min));
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

/* ---------- Sorteo: misma semilla para todo el mundo ---------- */
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function hash(s) { let h = 2166136261; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function barajar(n, semilla) {
  const r = mulberry32(hash(semilla)), o = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
const ordenes = new Map();
/** Cada «ciclo» de N días reparte los N elementos de la lista barajados: no se repite ninguno hasta agotarlos */
function sorteo(lista, sal, k) {
  const n = numDia(k), N = lista.length, ciclo = Math.floor(n / N), clave = sal + '/' + ciclo;
  if (!ordenes.has(clave)) {
    const o = barajar(N, clave), anterior = barajar(N, sal + '/' + (ciclo - 1));
    if (o[0] === anterior[N - 1]) [o[0], o[1]] = [o[1], o[0]];   // que no se repita al cambiar de ciclo
    ordenes.set(clave, o);
  }
  return lista[ordenes.get(clave)[((n % N) + N) % N]];
}
/** Lo que toca el día y sus dos recambios (también iguales para todo el mundo) */
function opciones(lista, base, sal, k) {
  const out = [base], r = mulberry32(hash(sal + '/' + k));
  while (out.length < Math.min(CAMBIOS + 1, lista.length)) { const c = lista[Math.floor(r() * lista.length)]; if (!out.includes(c)) out.push(c); }
  return out;
}
/* Las listas: las de fábrica (retos.js) o las que el usuario ha editado en este móvil */
let LR = leer('misRetos', null) || RETOS, LQ = leer('misRequisitos', null) || REQUISITOS;
// v8: los ejercicios de fuerza pasan a la multiestación. En las listas editadas, se actualizan los que no se habían tocado.
if (!leer('migr8', false) && Array.isArray(leer('misRequisitos', null))) {
  const viejos = {
    sentadillas: 'Antes de cada comida, 20 sentadillas.',
    flexiones: 'Antes de cada comida, 15 flexiones (o 25 con las rodillas apoyadas).',
    zancadas: 'Antes de cada comida, 20 zancadas (10 con cada pierna).',
    circuito: 'Antes de cada comida: 10 sentadillas, 10 flexiones y 20 saltos de tijera.',
    recluta: 'Antes de la primera comida, 100 sentadillas en total (en las series que necesites).',
    'flexiones-50': 'Antes de la primera comida, 50 flexiones en total (en las series que necesites).',
    gimnasio: 'No comes nada hasta haber hecho tu entreno de gimnasio completo.',
  };
  const nueva = LQ.map(q => viejos[q.id] && q.texto === viejos[q.id] ? { ...REQUISITOS.find(x => x.id === q.id) } : q);
  for (const id of ['jalon', 'remo']) if (!nueva.some(q => q.id === id)) nueva.push({ ...REQUISITOS.find(x => x.id === id) });
  LQ = nueva; guardar('misRequisitos', nueva);
}
guardar('migr8', true);
// v23: requisitos de hombros, core y brazos (para que cuadren con los días de Entreno). Se añaden una vez a las listas editadas.
if (!leer('migr23', false) && Array.isArray(leer('misRequisitos', null))) {
  const nueva = [...LQ];
  for (const id of ['laterales', 'abdominales', 'curl-biceps', 'triceps-polea', 'plancha']) if (!nueva.some(q => q.id === id)) nueva.push({ ...REQUISITOS.find(x => x.id === id) });
  LQ = nueva; guardar('misRequisitos', nueva);
}
guardar('migr23', true);
const editadas = () => !!(leer('misRetos', null) || leer('misRequisitos', null) || leer('misSorpresas', null));
function guardarListas(retos, reqs) {
  if (retos) { LR = retos; guardar('misRetos', retos); }
  if (reqs) { LQ = reqs; guardar('misRequisitos', reqs); }
  ordenes.clear();
}
// Lo que tocó un día queda guardado (dias[k].or / .oq) para que editar las listas no cambie ni el día ni el historial
const retosDia = k => dia(k).or || opciones(LR, sorteo(LR, 'supervivencia', k), 'cambio-reto', k);
function reqsDia(k) {
  let o = dia(k).oq;
  if (!o) {
    // Hoy y lo que viene: solo los que cuadran con Entreno ese día (si no cuadra ninguno, todos)
    const lista = k >= hoy() ? listaQEntreno(k) : LQ, base0 = sorteo(LQ, 'requisito', k);
    const base = lista.includes(base0) ? base0 : lista[Math.floor(mulberry32(hash('entreno/' + k))() * lista.length)];
    o = opciones(lista, base, 'cambio-requisito', k);
    if (k >= hoy() && pendientes().length && diaTareas(k)) o = [{ id: 'tareas' }, ...o.slice(0, CAMBIOS)];
  }
  return o.map(vivo(k));
}
/* ---------- Coordinado con Entreno (v23) ----------
 * Supervivencia lee los datos de Entreno de este móvil (es la misma web): qué grupos has hecho o te tocan cada día.
 * Un requisito de fuerza solo sale si trabaja grupos que tocan ese día en Entreno: así no repites el de ayer ni
 * cansas el de mañana, y el día de descanso es descanso. Los que no son de fuerza (andar, escaleras, tareas…) valen siempre. */
const sinAcentos = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function gruposDe(texto) {
  const t = sinAcentos(texto).replace(/jalon(es)? al pecho/g, 'jalon'), g = new Set();
  if (/pecho|flexion|aperturas/.test(t)) g.add('pecho');
  if (/espalda|jalon|\bremos?\b|remero|dominad/.test(t)) g.add('espalda');
  if (/pierna|cuadriceps|femoral|sentadilla|zancada|gemelo/.test(t)) g.add('piernas');
  if (/hombro|elevaciones laterales|press militar/.test(t)) g.add('hombros');
  if (/biceps|brazos/.test(t)) g.add('biceps');
  if (/triceps|brazos|fondos/.test(t)) g.add('triceps');
  if (/abdominal|\bcore\b|plancha|crunch/.test(t)) g.add('core');
  return g;
}
const gruposReq = q => (q && q.id !== 'tareas' ? gruposDe(`${q.t} ${q.texto}`) : new Set());
let ENTRENO = null;   // { S: el estado de Entreno, dl: lo apuntado en sus días }
let PESOS = [];       // tu peso corporal: [{ fecha, kg }] de más antiguo a más reciente (Entreno + lo apuntado aquí)
let PESOS_ENTRENO = [];
/* El peso apuntado aquí va a un buzón que Entreno recoge al abrirse (y lo guarda y sincroniza como suyo) */
const leerBuzon = () => { try { const b = JSON.parse(localStorage.getItem('entreno.pesosBuzon')); return Array.isArray(b) ? b : []; } catch { return []; } };
function unirPesos() {
  const m = new Map(PESOS_ENTRENO.map(x => [x.fecha, x]));
  for (const x of leerBuzon()) if (x.fecha && x.kg > 0) m.set(x.fecha, { fecha: x.fecha, kg: x.kg });
  PESOS = [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}
function apuntarPeso(fecha, kg) {
  const b = leerBuzon().filter(x => x.fecha !== fecha);
  b.push({ fecha, kg, en: new Date().toISOString() });
  try { localStorage.setItem('entreno.pesosBuzon', JSON.stringify(b)); } catch { return toast('No se pudo guardar'); }
  unirPesos();
}
const gruposCache = new Map();
function leerEntreno() {
  return new Promise(res => {
    let r, hecho = false;
    const fin = v => { if (!hecho) { hecho = true; res(v); } };
    setTimeout(() => fin(null), 1500);
    try { r = indexedDB.open('entreno', 1); } catch { return fin(null); }
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => fin(null);
    r.onsuccess = () => {
      try {
        const db = r.result, q = db.transaction('kv', 'readonly').objectStore('kv').get('estado');
        q.onsuccess = () => { db.close(); fin(q.result || null); };
        q.onerror = () => { db.close(); fin(null); };
      } catch { fin(null); }
    };
  });
}
async function cargarEntreno() {
  const S = await leerEntreno();
  let dl = {};
  try { dl = JSON.parse(localStorage.getItem('entreno.dias')) || {}; } catch { }
  const usa = S && S.ejercicios && (Object.keys(S.entrenos || {}).length || S.rutinas?.['plan-semanal']);
  ENTRENO = usa ? { S, dl } : null;
  PESOS_ENTRENO = Object.values(S?.pesos || {}).filter(x => !x.borrado && x.fecha && Number(x.kg) > 0)
    .map(x => ({ fecha: x.fecha, kg: Number(x.kg) }));
  unirPesos();
  gruposCache.clear();
}
/** Lo de Entreno un día: los grupos (pecho, espalda…) y los nombres de sus categorías. Días pasados: lo que hiciste.
 *  Hoy y lo que viene: lo hecho y lo que queda en ese día (con tus cambios en el día, si quitaste o añadiste). */
function entrenoDia(k) {
  if (!ENTRENO) return null;
  if (gruposCache.has(k)) return gruposCache.get(k);
  const { S, dl } = ENTRENO, vale = id => S.ejercicios[id] && !S.ejercicios[id].borrado;
  const ids = Object.values(S.entrenos || {}).filter(e => !e.borrado && e.fecha === k && vale(e.ejercicioId)).map(e => e.ejercicioId);
  if (k >= hoy()) {
    const D0 = dl[k] || {}, quitados = D0.quitados || [], items = D0.items || [];
    for (const it of items) if (vale(it.ejercicioId) && (it.series || []).some(x => !x.hecha)) ids.push(it.ejercicioId);
    const plan = S.rutinas?.['plan-semanal'], rid = plan && !plan.borrado ? (plan.ejercicios || [])[idxSem(k)] : '';
    const rut = rid && S.rutinas[rid] && !S.rutinas[rid].borrado ? S.rutinas[rid] : null;
    if (rut) for (const id of rut.ejercicios || []) if (vale(id) && !quitados.includes(id) && !items.some(it => it.ejercicioId === id)) ids.push(id);
  }
  const g = new Set(), nombres = [];
  for (const id of ids) {
    const e = S.ejercicios[id], c = S.categorias?.[e.categoriaId], cat = c && !c.borrado ? c.nombre : '';
    let gs = gruposDe(cat);
    if (!gs.size) gs = gruposDe(e.nombre);
    gs.forEach(x => g.add(x));
    const n = cat || e.nombre;
    if (!nombres.includes(n)) nombres.push(n);
  }
  const res = { g, nombres };
  gruposCache.set(k, res);
  return res;
}
/** ¿Cuadra este requisito con lo de Entreno ese día? */
function cuadra(q, k) {
  const G = gruposReq(q);
  if (!G.size) return true;
  const E = entrenoDia(k);
  return !E || [...G].every(x => E.g.has(x));
}
function listaQEntreno(k) { const l = LQ.filter(q => cuadra(q, k)); return l.length ? l : LQ; }
/** Si el requisito de hoy ya no cuadra con Entreno (has cambiado el plan o el día) y aún no lo has empezado,
 *  se cambia por otro que cuadre. No gasta cambios. */
function ajustarHoyEntreno() {
  const k = hoy(), d = dia(k), ops = d.oq, i = d.iq || 0;
  if (!ENTRENO || !ops || d.res || (d.comidas || []).length || !ops[i] || ops[i].id === 'tareas') return;
  const actual = LQ.find(x => x.id === ops[i].id) || ops[i];
  if (cuadra(actual, k)) return;
  const r = mulberry32(hash(`entreno-ajuste/${k}/${actual.id}`)), nuevas = [...ops];
  for (let j = i; j < nuevas.length; j++) {
    const q = LQ.find(x => x.id === nuevas[j].id) || nuevas[j];
    if (q.id === 'tareas' || cuadra(q, k)) continue;
    const libres = LQ.filter(x => cuadra(x, k) && !nuevas.some(o => o.id === x.id));
    if (libres.length) nuevas[j] = libres[Math.floor(r() * libres.length)];
  }
  if (nuevas[i].id === actual.id) return;
  cambiarDia(k, x => { x.oq = nuevas; x.ajusteEntreno = actual.t; });
}
/* ---------- Tus tareas: un requisito con tu propia lista ----------
 * tareas = [{ id, t, hecha: 'YYYY-MM-DD' }]. Dos días al azar de cada semana, nunca seguidos, el requisito es hacer UNA tarea antes
 * de comer, a elegir entre 3 (las primeras pendientes de tu lista). Si ese día lo cambias, vuelve un par de días después. */
const TAREAS_POR_DIA = 3;   // entre cuántas eliges (haces una)
let TAREAS = leer('tareas', []);
const guardarTareas = () => guardar('tareas', TAREAS);
const pendientes = () => TAREAS.filter(x => !x.hecha);
const idxSem = k => (fechaDe(k).getDay() + 6) % 7;   // lunes = 0
// v18: los dos días de la semana nunca van seguidos (ni dentro de la semana ni domingo + lunes de la siguiente).
// Hasta esta semana se queda el sorteo de antes, para no cambiar días que ya viste.
const ANCLA_TAREAS = '2026-12-14';
const semTareas = new Map();
function diasSemTareas(lunes) {
  if (semTareas.has(lunes)) return semTareas.get(lunes);
  const r = mulberry32(hash('tareas2/' + lunes));
  let res;
  if (lunes <= ANCLA_TAREAS) {
    const a = Math.floor(r() * 7), b = (a + 1 + Math.floor(r() * 6)) % 7;
    res = [a, b];
  } else {
    const sinLunes = diasSemTareas(sumarDias(lunes, -7)).includes(6);   // la semana anterior acabó con tareas en domingo
    const pares = [];
    for (let a = sinLunes ? 1 : 0; a < 7; a++) for (let b = a + 2; b < 7; b++) pares.push([a, b]);
    res = pares[Math.floor(r() * pares.length)];
  }
  semTareas.set(lunes, res);
  return res;
}
const huecoTareas = k => diasSemTareas(sumarDias(k, -idxSem(k))).includes(idxSem(k));
const cambioTareas = k => { const d = dia(k); return d.oq?.[0]?.id === 'tareas' && (d.iq || 0) > 0; };
/** Si cambias las tareas el día p, a qué día vuelven: el primero desde pasado mañana que no quede pegado a otro día
 *  de tareas; si antes llega uno de sus días normales, ese (no se suma otro) */
function vueltaTareas(p) {
  for (let i = 2; ; i++) {
    const k = sumarDias(p, i);
    if (huecoTareas(k) || (!huecoTareas(sumarDias(k, -1)) && !huecoTareas(sumarDias(k, 1)))) return k;
  }
}
/** ¿Toca el requisito de tareas? En su hueco de la semana, o el día al que vuelven después de haberlo cambiado */
function diaTareas(k) {
  if (huecoTareas(k)) return true;
  for (let i = 2; i < 15; i++) {
    const p = sumarDias(k, -i);
    if (cambioTareas(p) && vueltaTareas(p) === k) return true;
  }
  return false;
}
const fechaCortaTareas = k => k === sumarDias(hoy(), 2) ? 'pasado mañana' : 'el ' + ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'][idxSem(k)];
/** Las tareas del día. Hoy y después: si ya hiciste una ese día, solo esa; si no, las opciones para elegir
 *  (las que se fijaron ese día y sigan pendientes, completadas hasta 3 con las primeras pendientes de tu lista).
 *  Días pasados: las que se fijaron ese día, con su nombre de entonces. */
function tareasDe(k) {
  const conDatos = x => ({ ...x, ...(TAREAS.find(y => y.id === x.id) || {}) });
  let ts = (dia(k).tareas || []).map(conDatos);
  if (k < hoy()) return ts.length ? ts : [];
  const hechas = ts.filter(x => x.hecha === k);
  const deHoy = TAREAS.filter(x => x.hecha === k && !hechas.some(y => y.id === x.id));
  if (hechas.length || deHoy.length) return [...hechas, ...deHoy.map(conDatos)];
  ts = ts.filter(x => !x.hecha && TAREAS.some(y => y.id === x.id));
  for (const x of pendientes()) {
    if (ts.length >= TAREAS_POR_DIA) break;
    if (!ts.some(y => y.id === x.id)) ts.push(conDatos({ id: x.id, t: x.t }));
  }
  return ts;
}
const listaY = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' y ' + a[a.length - 1] : a[0] || '';
const listaO = a => a.length > 1 ? a.slice(0, -1).join(', ') + ' o ' + a[a.length - 1] : a[0] || '';
function reqTareas(k) {
  const ts = tareasDe(k);
  return {
    id: 'tareas', e: '📝', t: 'Una tarea de tu lista', cuando: 'primera',
    texto: ts.length > 1 ? `Antes de comer, haz una de estas tareas de tu lista: ${listaO(ts.map(x => `«${x.t}»`))}. Con una hecha, ya puedes comer el resto del día (según tu reto).`
      : `Antes de comer, haz esta tarea de tu lista${ts.length ? `: «${ts[0].t}»` : ''}. Hecha, ya puedes comer el resto del día (según tu reto).`,
  };
}
const vivo = k => q => q.id === 'tareas' ? reqTareas(k) : q;
/* ---------- Sagas: la historia de cada día es un capítulo ---------- */
const minuscula = t => t.charAt(0).toLowerCase() + t.slice(1);
// perfil = { saga: 'isla', inicios: { isla: 'YYYY-MM-DD', … } } (el capítulo 1 es el día en que empezaste esa saga)
const perfil = () => leer('perfil', {});
const sagaActual = () => SAGAS[perfil().saga] ? perfil().saga : Object.keys(SAGAS)[0];
const sagaDe = k => SAGAS[dia(k).saga] ? dia(k).saga : sagaActual();
function inicioSaga(id) { return perfil().inicios?.[id] || (id === Object.keys(SAGAS)[0] ? inicio() : hoy()); }
function elegirSaga(id) {
  const p = perfil();
  p.saga = id;
  p.inicios = { ...(p.inicios || {}) };
  if (!p.inicios[id]) p.inicios[id] = inicioSaga(id);
  guardar('perfil', p);
}
const capituloDe = k => Math.max(1, Math.round((fechaDe(k) - fechaDe(inicioSaga(sagaDe(k)))) / 864e5) + 1);
/** Capítulo del día: comienzo (en orden) + la comida (según el reto) + el requisito + cierre (iguales todo el día) */
function historia(k) {
  const id = sagaDe(k), S = SAGAS[id], r = retoDe(k), q = reqDe(k), n = capituloDe(k);
  const rnd = mulberry32(hash(`historia/${id}/${k}`)), elige = a => a[Math.floor(rnd() * a.length)];
  if (dia(k).planes) return [S.capitulos[(n - 1) % S.capitulos.length], 'Hoy no estás en la isla: tienes planes y el día queda en pausa.', elige(S.final)].join(' ');
  return [
    S.capitulos[(n - 1) % S.capitulos.length],
    dia(k).planes ? 'Hoy no estás en la isla: tienes planes y el día queda en pausa.' : dia(k).libre ? 'Hoy el mar está en calma y la isla te da de todo: día libre.' : conAzar(r.historias?.[id] || S.retos[r.id] || S.generico.replace('{r}', r.t), r, k),
    conAzar(q.historias?.[id] || S.requisitos[q.id] || S.requisitoGenerico[q.cuando === 'primera' ? 'primera' : 'cada'], q, k),
    'Tu equivalente de hoy: ' + minuscula(conAzar(q.texto, q, k)),
    elige(S.final),
  ].join(' ');
}
const bloqueHistoria = (k, titulo = true) => {
  const S = SAGAS[sagaDe(k)];
  // Tu nota del diario de ese día, debajo de la historia (como su continuación, en su propio apartado)
  const nota = (dia(k).nota || '').trim();
  return `<section class="historia"><p class="sub">${S.e} ${esc(S.nombre)} · Capítulo ${capituloDe(k)}</p><p>${esc(historia(k))}</p>
    ${nota ? `<div class="diario-historia"><span class="sub">📓 Tu diario</span><div class="txt">${esc(nota)}</div></div>` : ''}</section>`;
};
/** Cambia {azar} por una de las opciones (la misma todo el día) */
function conAzar(txt, o, k) {
  if (!o.azar?.length || !txt.includes('{azar}')) return txt;
  return txt.replaceAll('{azar}', o.azar[Math.floor(mulberry32(hash(`azar/${k}/${o.id}`))() * o.azar.length)])
    .replace(/\bde el\b/g, 'del').replace(/\ba el\b/g, 'al');
}

/* ---------- Datos ---------- */
// dias = { 'YYYY-MM-DD': { ir, iq (cambios usados), res: 'ok'|'ko', piezas, bocado (ms), comidas: ['12:30'], nota } }
let DIAS = leer('dias', {});
const dia = k => DIAS[k] || {};
const retoDe = k => retosDia(k)[dia(k).ir || 0];
const reqDe = k => reqsDia(k)[dia(k).iq || 0];
const vacio = v => v === undefined || v === null || v === '' || v === 0 || (Array.isArray(v) && !v.length);
function cambiarDia(k, f) {
  const d = { ...dia(k) };
  f(d);
  for (const x in d) if (vacio(d[x])) delete d[x];
  if (Object.keys(d).length) DIAS[k] = d; else delete DIAS[k];
  guardar('dias', DIAS);
}
if (!leer('inicio')) guardar('inicio', hoy());
const inicio = () => leer('inicio', hoy());
const tieneAlgo = d => d.res || d.nota || (d.comidas || []).length || d.piezas || d.prot || d.planes;

function rachas() {
  let actual = 0, mejor = 0, run = 0;
  const h = hoy();
  let k = dia(h).res ? h : sumarDias(h, -1);
  if (dia(k).planes && !dia(k).res) k = sumarDias(k, -1);
  while (dia(k).res === 'ok' || dia(k).planes) { if (dia(k).res === 'ok') actual++; k = sumarDias(k, -1); }
  const claves = Object.keys(DIAS).filter(x => x <= h).sort();
  let prev = null;
  for (const c of claves) {
    if (DIAS[c].planes) { if (prev && sumarDias(prev, 1) === c) prev = c; }
    else if (DIAS[c].res === 'ok') { run = prev && sumarDias(prev, 1) === c ? run + 1 : 1; prev = c; }
    else if (DIAS[c].res === 'ko') { run = 0; prev = null; }
    mejor = Math.max(mejor, run);
  }
  const vals = claves.filter(c => !DIAS[c].planes).map(c => DIAS[c].res).filter(Boolean);
  return { actual, mejor, ok: vals.filter(v => v === 'ok').length, ko: vals.filter(v => v === 'ko').length };
}

/* ---------- Sorpresas y día libre ----------
 * Sorpresas: 2 por semana en días al azar si no caíste ningún día de la semana anterior (la primera semana, 1 desde ANCLA_SORPRESAS).
 * Solo valen el día que tocan y no se ven antes. Si caen en tu día libre, pasan al siguiente día que haya hueco.
 * Día libre: uno por semana (de lunes a domingo); ese día no hay reto de comida, pero el requisito sigue. */
const SORPRESAS = [
  { id: 'yogures', e: '🥛', cosa: 'una nevera de playa', t: 'Hoy puedes comer yogures.' },
  { id: 'almuerzo', e: '🧺', cosa: 'una cesta de pícnic', t: 'Hoy el almuerzo es libre, pero sano.' },
  { id: 'frutos-secos', e: '🥜', cosa: 'un saquito de frutos secos', t: 'Hoy puedes comer un puñado de frutos secos entre horas.' },
  { id: 'fruta', e: '🍎', cosa: 'una caja de fruta', t: 'Hoy la fruta es libre entre horas.' },
  { id: 'pan', e: '🍞', cosa: 'una hogaza de pan', t: 'Hoy puedes comer pan con la comida o una tostada con aceite.' },
  { id: 'doble', e: '🍲', cosa: 'una olla bien cerrada', t: 'Hoy puedes repetir plato en una comida.' },
  { id: 'palomitas', e: '🍿', cosa: 'una bolsa de maíz', t: 'Hoy puedes hacerte palomitas caseras por la noche.' },
  { id: 'encurtidos', e: '🥒', cosa: 'un tarro de encurtidos', t: 'Hoy los pepinillos y las aceitunas son libres para picar.' },
];
let LS = leer('misSorpresas', null) || SORPRESAS;
const ANCLA_SORPRESAS = '2026-12-17';
const lunesDe = k => sumarDias(k, -idxSem(k));
const diasSemana = lunes => [0, 1, 2, 3, 4, 5, 6].map(i => sumarDias(lunes, i));
const libreDeSemana = k => diasSemana(lunesDe(k)).find(x => dia(x).libre) || null;
// Cumplida = no has caído ningún día (los días aún sin marcar no cuentan en contra)
const semanaCumplida = lunes => !diasSemana(lunes).some(x => x >= ANCLA_SORPRESAS && dia(x).res === 'ko');
/** { dias: { 'YYYY-MM-DD': sorpresa }, sobran: las que no cupieron (pasan a la semana siguiente) } */
function sorpresasSemana(lunes) {
  if (sumarDias(lunes, 6) < ANCLA_SORPRESAS) return { dias: {}, sobran: [] };
  const primera = lunes <= ANCLA_SORPRESAS, rnd = mulberry32(hash('sorpresas/' + lunes));
  const mezclar = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const posibles = mezclar(diasSemana(lunes).filter(x => x >= ANCLA_SORPRESAS));
  const cosas = mezclar([...LS]);
  if (!cosas.length) return { dias: {}, sobran: [] };
  const n = primera ? 1 : semanaCumplida(sumarDias(lunes, -7)) ? 2 : 0;
  const pendientes = primera ? [] : sorpresasSemana(sumarDias(lunes, -7)).sobran;
  const nuevas = posibles.slice(0, n).sort().map((x, i) => ({ desde: x, s: cosas[i % cosas.length] }));
  const usadas = new Set(nuevas.map(x => x.s.id));
  const arrastre = pendientes.map(s => ({ desde: lunes, s: usadas.has(s.id) ? cosas.find(c => !usadas.has(c.id)) || s : s }));
  const dias = {}, sobran = [], libre = libreDeSemana(lunes), fin = sumarDias(lunes, 6);
  // Las que llegan del domingo pasado o caían en el día libre pasan al siguiente día con hueco
  for (const { desde, s } of [...arrastre, ...nuevas].sort((a, b) => a.desde.localeCompare(b.desde))) {
    let k = desde;
    while (k <= fin && (k === libre || dia(k).planes || dias[k])) k = sumarDias(k, 1);
    if (k <= fin) dias[k] = s; else sobran.push(s);
  }
  return { dias, sobran };
}
/** La sorpresa de un día (solo se sabe al llegar ese día) */
function sorpresaDe(k) {
  if (k > hoy()) return null;
  const s = sorpresasSemana(lunesDe(k)).dias[k];
  return s ? dia(k).sorpresa || s : null;
}
const bloqueSorpresa = k => {
  const s = sorpresaDe(k);
  return s ? `<section class="card sorpresa"><span class="emoji" aria-hidden="true">${s.e}</span>
    <div><span class="tipo">🎁 Sorpresa</span><p>Encuentras flotando en la orilla ${esc(s.cosa)}.</p><h3>${esc(s.t)}</h3></div></section>` : '';
};
const tarjetaPlanes = quitar => `<article class="reto grande libre planes">
    <div class="reto-cab"><span class="emoji" aria-hidden="true">🎉</span>
      <div><span class="tipo">Hoy tienes planes</span><h2>Día anulado</h2></div></div>
    <p class="nota">Sin reto ni requisito. No cuenta ni rompe tu racha.</p>
    ${quitar ? '<button type="button" class="enlace" data-planes="">Quitar los planes</button>' : ''}
  </article>`;
const tarjetaLibre = quitar => `<article class="reto grande libre">
    <div class="reto-cab"><span class="emoji" aria-hidden="true">🏖️</span>
      <div><span class="tipo">Día libre</span><h2>Hoy comes lo que quieras</h2></div></div>
    ${quitar ? '<button type="button" class="enlace" data-libre="">Quitar el día libre</button>' : ''}
  </article>`;

/* ---------- Cada día: 120 g de proteína, lo más pura posible (va siempre, sea cual sea el reto) ----------
 * Comida libre: una por semana (de lunes a domingo); esa comida se salta el reto. */
const PROTEINA = 120;
function bloqueProteina(k) {
  const g = dia(k).prot || 0, ok = g >= PROTEINA;
  return `<section class="card piezas proteina">
    <div class="kcal-cab"><h3>🥩 Proteína: ${g} de ${PROTEINA} g</h3><span>${ok ? '✅' : `faltan ${PROTEINA - g} g`}</span></div>
    <div class="barra-prot"><i style="width:${Math.min(100, g / PROTEINA * 100)}%"></i></div>
    <div class="fila-btns"><button type="button" class="btn" data-prot="-10" ${g ? '' : 'disabled'}>−10</button>
      <button type="button" class="btn" data-prot="10">+10</button><button type="button" class="btn" data-prot="20">+20</button><button type="button" class="btn primario" data-prot="30">+30</button></div>
    <p class="nota">Lo más pura posible: pechuga, claras, atún, pescado blanco, proteína en polvo… Va siempre, sea cual sea el reto.</p>
  </section>`;
}
const comidaLibreDeSemana = k => diasSemana(lunesDe(k)).find(x => dia(x).comidaLibre) || null;
function bloqueComidaLibre(k) {
  const d = dia(k);
  if (d.comidaLibre) return `<p class="ganado comida-libre">🍔 Comida libre a las ${esc(d.comidaLibre)}: esa comida se salta el reto. ${d.res ? '' : '<button type="button" class="enlace" data-comida-libre="">deshacer</button>'}</p>`;
  return comidaLibreDeSemana(k) || d.res ? '' : '<button type="button" class="btn ancho libre-btn" data-comida-libre="1">🍔 Usar la comida libre</button>';
}

/* ---------- Logros: rachas y retos duros ----------
 * Se calculan con lo que has marcado (nada se guarda aparte): si cambias un día, los logros se recalculan. */
const LOGROS = [
  { id: 'r3', e: '🔥', t: 'Tres días en pie', d: 'Racha de 3 días superados', ok: s => s.racha >= 3 },
  { id: 'r7', e: '🔥', t: 'Una semana entera', d: 'Racha de 7 días superados', ok: s => s.racha >= 7 },
  { id: 'r14', e: '🔥', t: 'Dos semanas de hierro', d: 'Racha de 14 días superados', ok: s => s.racha >= 14 },
  { id: 'r30', e: '🌋', t: 'Un mes sin caer', d: 'Racha de 30 días superados', ok: s => s.racha >= 30 },
  { id: 'r60', e: '🌋', t: 'Dos meses sin caer', d: 'Racha de 60 días superados', ok: s => s.racha >= 60 },
  { id: 'r100', e: '👑', t: 'Cien días', d: 'Racha de 100 días superados', ok: s => s.racha >= 100 },
  { id: 'd4', e: '💀', t: 'Piel dura', d: 'Supera un reto de 4 calaveras', ok: s => s.d4 >= 1 },
  { id: 'd5', e: '☠️', t: 'Hueso duro de roer', d: 'Supera un reto de 5 calaveras', ok: s => s.d5 >= 1 },
  { id: 'd5x5', e: '☠️', t: 'Leyenda del hambre', d: 'Supera 5 retos de 5 calaveras', ok: s => s.d5 >= 5 },
  { id: 'd4x10', e: '🪨', t: 'Curtido', d: 'Supera 10 retos de 4 calaveras o más', ok: s => s.d4 >= 10 },
  { id: 't10', e: '🏅', t: 'Superviviente', d: 'Supera 10 retos', ok: s => s.ok >= 10 },
  { id: 't50', e: '🏅', t: 'Veterano', d: 'Supera 50 retos', ok: s => s.ok >= 50 },
  { id: 't100', e: '🏆', t: 'Centenario', d: 'Supera 100 retos', ok: s => s.ok >= 100 },
];
/** id → fecha en que lo conseguiste (el primer día que se cumplió) */
function logros() {
  const h = hoy(), ganados = {}, st = { racha: 0, ok: 0, d4: 0, d5: 0 };
  let prev = null;
  for (const k of Object.keys(DIAS).filter(x => x <= h).sort()) {
    const res = DIAS[k].res;
    if (DIAS[k].planes) { if (prev && sumarDias(prev, 1) === k) prev = k; continue; }
    if (res === 'ok') {
      st.racha = prev && sumarDias(prev, 1) === k ? st.racha + 1 : 1; prev = k;
      st.ok++;
      const d = DIAS[k].libre ? 0 : retoDe(k)?.d || 0;
      if (d >= 4) st.d4++;
      if (d >= 5) st.d5++;
    } else if (res === 'ko') { st.racha = 0; prev = null; }
    else continue;
    for (const l of LOGROS) if (!ganados[l.id] && l.ok(st)) ganados[l.id] = k;
  }
  return ganados;
}
/** Tras marcar un día: si hay logros nuevos, los celebra */
function avisarLogros(antes) {
  const ahora = logros(), nuevos = LOGROS.filter(l => ahora[l.id] && !antes[l.id]);
  if (!nuevos.length) return;
  setTimeout(() => {
    const c = document.createElement('div');
    c.className = 'celebra logro-nuevo';
    c.innerHTML = `<span>${nuevos[0].e}</span><b>¡Logro: ${esc(nuevos[0].t)}!</b>${nuevos.length > 1 ? `<small>y ${nuevos.length - 1} más</small>` : ''}`;
    document.body.append(c);
    setTimeout(() => c.remove(), 2600);
  }, 1900);
}
function bloqueLogros(suelto = false) {
  const g = logros(), n = LOGROS.filter(l => g[l.id]).length;
  return `<${suelto ? 'div' : 'details'} class="card logros" ${n || suelto ? '' : 'open'}>
    ${suelto ? '' : `<summary><b>🏅 Logros</b><span>${n} de ${LOGROS.length}</span></summary>`}
    <div class="logros-rejilla">${LOGROS.map(l => `<div class="logro ${g[l.id] ? 'si' : ''}" title="${esc(l.d)}">
      <span class="e" aria-hidden="true">${g[l.id] ? l.e : '🔒'}</span><b>${esc(l.t)}</b>
      <small>${g[l.id] ? `Conseguido el ${fechaCorta(g[l.id])}` : esc(l.d)}</small></div>`).join('')}</div>
  </${suelto ? 'div' : 'details'}>`;
}

/* ---------- Piezas ---------- */
const calaveras = d => `<span class="dif" aria-label="Dificultad ${d} de 5" title="Dificultad ${d} de 5">${'💀'.repeat(d)}<span class="dif-off">${'💀'.repeat(5 - d)}</span></span>`;
const ESTADO = { ok: '✅ Superado', ko: '💀 Caído' };

/** Estado de la ventana para comer y del bocado (solo hoy) */
function reloj(r, k) {
  const ahora = new Date(), h = ahora.getHours() + ahora.getMinutes() / 60 + ahora.getSeconds() / 3600;
  const finDia = (24 - h) * 60, partes = [];
  if (r.ventana) {
    const [a, b] = r.ventana;
    if (h < a) partes.push(`<div class="reloj cerrado"><b>🔒 Cocina cerrada</b><span>Abre a las ${horaTxt(a)} · faltan ${durTxt((a - h) * 60)}</span></div>`);
    else if (h < b) partes.push(`<div class="reloj abierto"><b>🍽️ Puedes comer</b><span>${b >= 24 ? 'Hasta el final del día' : `Cierra a las ${horaTxt(b)} · quedan ${durTxt((b - h) * 60)}`}</span></div>`);
    else partes.push(`<div class="reloj cerrado"><b>🔒 Cocina cerrada hasta mañana</b><span>Aguanta: quedan ${durTxt(finDia)} para el siguiente reto</span></div>`);
  }
  if (r.bocado) {
    const falta = (dia(k).bocado || 0) + r.bocado * 60000 - Date.now();
    partes.push(falta > 0
      ? `<div class="reloj cerrado bocado"><b>⏳ Próximo bocado en ${Math.floor(falta / 60000)}:${dos(Math.floor(falta / 1000) % 60)}</b><span>Mastica despacio y espera.</span></div>`
      : `<button type="button" class="btn primario ancho grande-btn" data-bocado>🍴 Doy un bocado</button>`);
  }
  partes.push(`<p class="fin-dia">⏱️ Este reto termina en ${durTxt(finDia)}</p>`);
  return partes.join('');
}

function tarjetaReto(r, { grande = false, k = hoy() } = {}) {
  return `<article class="reto ${grande ? 'grande' : ''}">
    <div class="reto-cab"><span class="emoji" aria-hidden="true">${r.e}</span>
      <div><span class="tipo">${TIPOS[r.tipo]}</span><h2>${esc(r.t)}</h2>${calaveras(r.d)}</div></div>
    <ul class="reglas">${r.reglas.map(x => `<li>${esc(conAzar(x, r, k))}</li>`).join('')}</ul>
    <p class="nota">Agua, café solo, té e infusiones sin azúcar están siempre permitidos, y tus ${PROTEINA} g de proteína también.</p>
    ${r.tip ? `<p class="tip">💡 ${esc(conAzar(r.tip, r, k))}</p>` : ''}
  </article>`;
}
const tarjetaReq = (q, k = hoy()) => `<article class="req"><span class="emoji" aria-hidden="true">${q.e}</span>
  <div><span class="tipo">Para poder comer${q.cuando === 'primera' ? ' · una vez' : ''}</span><h3>${esc(q.t)}</h3><p>${esc(conAzar(q.texto, q, k))}</p>
  ${q.pasos ? `<ol class="pasos">${q.pasos.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</div></article>`;

/** Botón de cambiar (reto o requisito) */
function botonCambio(k, campo) {
  const usados = dia(k)[campo] || 0, quedan = CAMBIOS - usados;
  return quedan > 0
    ? `<button type="button" class="btn cambio" data-cambiar="${campo}">🎲 Cambiar <small>(${quedan === 1 ? 'último cambio' : `quedan ${quedan}`})</small></button>`
    : `<p class="sin-cambios">🔒 Sin cambios: este toca cumplirlo sí o sí.</p>`;
}

function bloquePiezas(r, k) {
  if (!r.piezas) return '';
  const n = dia(k).piezas || 0, quedan = r.piezas - n;
  return `<section class="card piezas">
    <div class="kcal-cab"><h3>Llevas ${n} de ${r.piezas}</h3><span class="${quedan < 0 ? 'pasado' : ''}">${quedan >= 0 ? `quedan ${quedan}` : `te has pasado ${-quedan}`}</span></div>
    <div class="fichas">${Array.from({ length: Math.max(r.piezas, n) }, (_, i) => `<i class="${i < n ? (i < r.piezas ? 'on' : 'pasado') : ''}"></i>`).join('')}</div>
    <div class="fila-btns"><button type="button" class="btn" data-pieza="-1" ${n ? '' : 'disabled'}>− Quitar</button>
      <button type="button" class="btn primario" data-pieza="1">+ Me he comido una</button></div>
  </section>`;
}

function bloqueTareas(k) {
  const q = reqDe(k), ts = tareasDe(k), hechas = ts.filter(x => x.hecha).length;
  const resto = k === hoy() ? pendientes().filter(x => !ts.some(y => y.id === x.id)) : [];   // el resto de tu lista, por si prefieres otra
  return `<section class="card requisito">
    ${tarjetaReq({ ...q, texto: hechas ? 'Antes de comer, una tarea de tu lista.' : ts.length > 1 ? `Elige una de estas ${ts.length} tareas y hazla antes de comer. Cuando la taches, ya puedes comer el resto del día (según tu reto).` : 'Antes de comer, haz esta tarea de tu lista. Cuando la tengas hecha, táchala y ya puedes comer el resto del día (según tu reto).' }, k)}
    <div class="tareas-hoy">${ts.map(x => `<button type="button" class="tarea ${x.hecha ? 'on' : ''}" data-tarea="${esc(x.id)}" aria-pressed="${!!x.hecha}">
      <span class="caja" aria-hidden="true">${x.hecha ? '✓' : ''}</span><span>${esc(x.t)}</span></button>`).join('')}</div>
    ${!hechas && resto.length ? `<details class="mano lugar"><summary>📋 Ver todas las tareas (${resto.length} más)</summary>
      <div class="tareas-hoy">${resto.map(x => `<button type="button" class="tarea" data-tarea="${esc(x.id)}" aria-pressed="false"><span class="caja" aria-hidden="true"></span><span>${esc(x.t)}</span></button>`).join('')}</div></details>` : ''}
    ${hechas ? '<p class="ganado">✅ Tarea hecha. Ya puedes comer el resto del día (según tu reto).</p>'
      : `<p class="nota">${ts.length > 1 ? 'Toca la que hayas hecho.' : 'Tócala cuando la hayas hecho.'} <a class="enlace" href="#/editar" data-ir-tareas>Editar tu lista</a></p>`}
    ${botonCambio(k, 'iq')}
    ${(dia(k).iq || 0) < CAMBIOS && !hechas ? `<p class="nota">Si lo cambias, ${ts.length > 1 ? 'estas tareas vuelven' : 'esta tarea vuelve'} ${fechaCortaTareas(vueltaTareas(k))}.</p>` : ''}
  </section>`;
}

function bloqueRequisito(k) {
  if (reqDe(k).id === 'tareas') return bloqueTareas(k);
  const q = reqDe(k), comidas = dia(k).comidas || [];
  // Siempre se puede hacer una tarea de la lista en vez del requisito: cuenta para todo el día
  const lugar = dia(k).tareaLugar;
  if (lugar) return `<section class="card requisito">${tarjetaReq(q, k)}
    <p class="ganado">✅ Hiciste una tarea en su lugar: <b>${esc(lugar.t)}</b>. Ya puedes comer el resto del día (según tu reto).
      <button type="button" class="enlace" data-tarea="${esc(lugar.id)}" data-lugar>deshacer</button></p></section>`;
  const libre = q.cuando === 'primera' && comidas.length, agotado = q.pasos && comidas.length >= q.pasos.length;
  const pend = k === hoy() && !libre && !agotado ? pendientes() : [];
  return `<section class="card requisito">
    ${tarjetaReq(q, k)}
    ${libre ? `<p class="ganado">✅ Cumplido a las ${comidas[0]}. Ya puedes comer el resto del día (según tu reto).</p>`
      : agotado ? `<p class="ganado">✅ Todas las tareas hechas. Hoy ya no hay más comidas.</p>`
      : `<button type="button" class="btn primario ancho" data-comida>${q.pasos ? `✅ Hecho: ${esc(q.pasos[comidas.length].toLowerCase())}` : q.cuando === 'primera' ? '✅ Hecho: ya puedo comer' : '✅ Hecho: me he ganado una comida'}</button>`}
    ${q.cuando === 'cada' && comidas.length ? `<p class="nota">Comidas ganadas hoy: ${comidas.map(c => `<b>${c}</b>`).join(' · ')} <button type="button" class="enlace" data-quitar-comida>deshacer la última</button></p>` : ''}
    ${botonCambio(k, 'iq')}
    ${k === hoy() ? botonBorrarHoy('iq', q) : ''}
    ${pend.length ? `<details class="mano lugar"><summary>📋 Hacer una tarea en su lugar</summary>
      <div class="tareas-hoy">${pend.map(x => `<button type="button" class="tarea" data-tarea="${esc(x.id)}" data-lugar><span class="caja" aria-hidden="true"></span><span>${esc(x.t)}</span></button>`).join('')}</div></details>` : ''}
  </section>`;
}

function bloqueResultado(k, esHoy) {
  const d = dia(k);
  if (d.res) return `<section class="card resultado ${d.res}">
      <p class="res-txt">${d.res === 'ok' ? '✅ ¡Reto superado! Has sobrevivido.' : '💀 Has caído. Mañana hay otra oportunidad.'}</p>
      <button class="btn" type="button" data-res="">Cambiar</button></section>`;
  return `<section class="card resultado">
    <p class="res-txt">${esHoy ? '¿Cómo va la supervivencia? Márcalo cuando acabe el día (o cuando caigas).' : '¿Lo superaste?'}</p>
    <div class="fila-btns"><button class="btn primario" type="button" data-res="ok">✅ Superado</button>
    <button class="btn" type="button" data-res="ko">💀 He caído</button></div></section>`;
}

/* ---------- Peso (de Entreno) ---------- */
const kgTxt = v => v.toLocaleString('es-ES', { maximumFractionDigits: 1 });
/** Desde el último peso de antes de empezar Supervivencia (o el primero que haya) hasta hoy */
function pesosDesdeInicio() {
  if (!PESOS.length) return [];
  const ini = inicio(), antes = PESOS.filter(x => x.fecha <= ini).at(-1);
  return PESOS.filter(x => x.fecha >= (antes ? antes.fecha : PESOS[0].fecha));
}
function bloquePeso() {
  const ps = pesosDesdeInicio(), boton = '<button type="button" class="btn peso-btn" data-apuntar-peso>+ Apuntar peso</button>';
  if (!ps.length) return `<section class="card peso">${boton}</section>`;
  const a = ps[0], b = ps.at(-1), dif = Math.round((b.kg - a.kg) * 10) / 10;
  const cab = `<div class="peso-cab"><span class="sub">${kgTxt(b.kg)} kg${ps.length > 1 ? ` · desde ${kgTxt(a.kg)} kg el ${fechaCorta(a.fecha)}` : ` el ${fechaCorta(b.fecha)}`}</span>${ps.length > 1 ? `<span class="peso-dif ${dif <= 0 ? 'baja' : 'sube'}">${dif > 0 ? '+' : dif < 0 ? '−' : ''}${kgTxt(Math.abs(dif))} kg</span>` : ''}</div>
    `;
  if (ps.length < 2) return `<section class="card peso">${cab}${boton}</section>`;
  // Gráfico: x = días, y = kilos (con un poco de margen y 3 marcas redondas)
  const W = 320, H = 150, L = 34, Rm = 10, T = 12, B = 22;
  const t0 = fechaDe(a.fecha).getTime(), t1 = Math.max(fechaDe(b.fecha).getTime(), t0 + 864e5);
  const kgs = ps.map(x => x.kg), lo0 = Math.min(...kgs), hi0 = Math.max(...kgs), m = Math.max(0.5, (hi0 - lo0) * 0.15);
  const pasoY = [0.5, 1, 2, 5, 10].find(v => (hi0 - lo0 + 2 * m) / v <= 4) || 20;
  const lo = Math.floor((lo0 - m) / pasoY) * pasoY, hi = Math.ceil((hi0 + m) / pasoY) * pasoY;
  const X = f => L + (fechaDe(f).getTime() - t0) / (t1 - t0) * (W - L - Rm), Y = kg => T + (hi - kg) / (hi - lo) * (H - T - B);
  const marcas = []; for (let v = lo; v <= hi + 1e-9; v += pasoY) marcas.push(v);
  const puntos = ps.map(x => [X(x.fecha), Y(x.kg)]);
  return `<section class="card peso">${cab}
    <svg class="grafico-peso" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peso de ${kgTxt(a.kg)} a ${kgTxt(b.kg)} kilos">
      ${marcas.map(v => `<line class="rej" x1="${L}" x2="${W - Rm}" y1="${Y(v)}" y2="${Y(v)}"/><text class="eje" x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${kgTxt(v)}</text>`).join('')}
      <text class="eje" x="${L}" y="${H - 6}">${fechaCorta(a.fecha)}</text><text class="eje" x="${W - Rm}" y="${H - 6}" text-anchor="end">${fechaCorta(b.fecha)}</text>
      <polyline class="linea" points="${puntos.map(p => p.join(',')).join(' ')}"/>
      ${puntos.map(([x, y], i) => `<circle class="pt" cx="${x}" cy="${y}" r="${i === puntos.length - 1 ? 4.5 : 3.5}" data-i="${i}"/>`).join('')}
      <g class="tip" hidden><rect rx="5" height="20"/><text y="14"></text></g>
    </svg>${boton}</section>`;
}
/** Tocar o pasar por el gráfico: muestra el peso del punto más cercano */
function enlazarPeso() {
  const ap = $('[data-apuntar-peso]');
  if (ap) ap.onclick = () => {
    const ult = PESOS.at(-1);
    hoja(`<div class="hoja-cab"><h2>Apuntar peso</h2><button type="button" class="btn icono" data-cerrar aria-label="Cerrar">✕</button></div>
      <form id="f-peso" class="form-editar" autocomplete="off">
        <div class="dos-col"><label class="campo"><span>Kilos</span><input name="kg" type="text" inputmode="decimal" placeholder="${ult ? kgTxt(ult.kg) : 'p. ej. 80,5'}" required></label>
        <label class="campo"><span>Día</span><input name="fecha" type="date" value="${hoy()}" max="${hoy()}" required></label></div>
        <button type="submit" class="btn primario ancho">Guardar</button></form>`);
    const f = $('#f-peso');
    f.kg.focus();
    f.onsubmit = ev => {
      ev.preventDefault();
      const kg = parseFloat(f.kg.value.replace(',', '.'));
      if (!(kg >= 20 && kg <= 400)) return toast('Escribe un peso válido (p. ej. 80,5)');
      apuntarPeso(f.fecha.value || hoy(), Math.round(kg * 10) / 10);
      cerrarHoja(); render(); toast('Peso guardado');
    };
  };
  const svg = $('.grafico-peso');
  if (!svg) return;
  const ps = pesosDesdeInicio(), pts = $$('.pt', svg), tip = $('.tip', svg), r = $('rect', tip), t = $('text', tip);
  const mostrar = ev => {
    const caja = svg.getBoundingClientRect(), x = (ev.clientX - caja.left) / caja.width * 320;
    let mejor = 0;
    pts.forEach((p, i) => { if (Math.abs(p.cx.baseVal.value - x) < Math.abs(pts[mejor].cx.baseVal.value - x)) mejor = i; });
    const p = pts[mejor], d = ps[mejor];
    pts.forEach(q => q.classList.toggle('on', q === p));
    t.textContent = `${kgTxt(d.kg)} kg · ${fechaCorta(d.fecha)}`;
    tip.hidden = false;
    const w = t.getComputedTextLength() + 12, px = Math.min(320 - 10 - w, Math.max(34, p.cx.baseVal.value - w / 2));
    const py = p.cy.baseVal.value > 40 ? p.cy.baseVal.value - 28 : p.cy.baseVal.value + 10;
    r.setAttribute('width', w); r.setAttribute('x', px); r.setAttribute('y', py); t.setAttribute('x', px + 6); t.setAttribute('y', py + 14);
  };
  svg.onpointermove = svg.onpointerdown = mostrar;
  svg.onpointerleave = () => { tip.hidden = true; pts.forEach(q => q.classList.remove('on')); };
}

/* ---------- Vistas ---------- */
function vistaHoy() {
  const k = hoy();
  ajustarHoyEntreno();
  // Lo que tocó hoy ya no cambia (pero si editas uno de esos retos o requisitos, se ve con tus cambios)
  const al = (ops, lista) => ops.map(x => lista.find(y => y.id === x.id) || x);
  const or = al(retosDia(k), LR), oq = al(reqsDia(k), LQ).map(q => q.id === 'tareas' ? { id: 'tareas' } : q);
  const saga = sagaActual();
  if (JSON.stringify([or, oq, saga]) !== JSON.stringify([dia(k).or, dia(k).oq, dia(k).saga])) cambiarDia(k, d => { d.or = or; d.oq = oq; d.saga = saga; });
  const sp = sorpresaDe(k);
  if (sp && !dia(k).sorpresa) cambiarDia(k, d => { d.sorpresa = { id: sp.id, e: sp.e, cosa: sp.cosa, t: sp.t }; });
  if (reqDe(k).id === 'tareas' && !dia(k).tareas) cambiarDia(k, d => { d.tareas = tareasDe(k).map(x => ({ id: x.id, t: x.t })); });
  const r = retoDe(k), manana = sumarDias(k, 1), revelado = new Date().getHours() >= HORA_REVELAR;
  const { actual } = rachas();
  return `
  <header class="cab"><div><p class="sub">Día ${numDia(k) + 1} · ${fechaLarga(k)}</p><h1>El reto de hoy</h1></div>
    ${actual ? `<span class="racha" title="Racha de días superados">🔥 ${actual}</span>` : ''}</header>
  ${bloqueHistoria(k)}
  ${dia(k).planes ? tarjetaPlanes(true) : `${bloqueSorpresa(k)}
  ${dia(k).libre ? tarjetaLibre(!dia(k).res) : `${tarjetaReto(r, { grande: true, k })}
  ${botonCambio(k, 'ir')}
  ${botonBorrarHoy('ir', r)}
  <div id="reloj">${reloj(r, k)}</div>
  ${bloquePiezas(r, k)}
  ${bloqueComidaLibre(k)}`}
  ${bloqueProteina(k)}
  ${bloqueRequisito(k)}
  ${bloqueResultado(k, true)}`}
  <section class="card">
    <label class="campo"><span>Diario de supervivencia</span>
    <textarea id="nota" rows="3" maxlength="1000" placeholder="Cómo lo llevas, qué comiste, qué aprendiste…">${esc(dia(k).nota || '')}</textarea></label>
    <details class="calc"><summary>🧮 Calculadora de kcal</summary>
      <div class="calc-campos">
        <label class="campo"><span>kcal</span><input id="c-kcal" type="text" inputmode="decimal" placeholder="250"></label>
        <label class="campo"><span>por (g)</span><input id="c-por" type="text" inputmode="decimal" value="100"></label>
        <label class="campo"><span>comido (g)</span><input id="c-gramos" type="text" inputmode="decimal" placeholder="150"></label>
      </div>
      <p class="calc-res" id="c-res">—</p>
    </details>
  </section>
  <section class="manana ${revelado ? 'visto' : ''}">
    ${revelado ? `<p class="sub">Mañana te toca</p>${tarjetaReto(retosDia(manana)[0], { k: manana })}${tarjetaReq(reqsDia(manana)[0], manana)}`
      : `<p>🔮 Lo de mañana se revela a las ${HORA_REVELAR}:00, para que te dé tiempo a prepararte.</p>`}
  </section>
  ${!libreDeSemana(k) && !dia(k).res && !dia(k).planes ? '<button type="button" class="btn ancho libre-btn" data-libre="1">🏖️ Usar el día libre</button>' : ''}
  ${!dia(k).res && !dia(k).planes ? '<button type="button" class="btn ancho libre-btn" data-planes="1">🎉 Hoy tengo planes</button>' : ''}`;
}

/* ---------- Mi saga: la historia de cada día seguida, como un libro, con tu diario debajo ---------- */
let sagaLeida = null;
function vistaSaga() {
  const h = hoy();
  const dias = [];
  for (let k = inicio(); k <= h; k = sumarDias(k, 1)) dias.push(k);
  const usadas = [...new Set(dias.map(sagaDe))];
  if (!sagaLeida || !usadas.includes(sagaLeida)) sagaLeida = usadas.includes(sagaActual()) ? sagaActual() : usadas.at(-1);
  const S = SAGAS[sagaLeida], caps = dias.filter(k => sagaDe(k) === sagaLeida);
  return `
  <header class="cab"><div><p class="sub"><a class="enlace" href="#/diario">‹ Diario</a></p><h1>${S.e} ${esc(S.nombre)}</h1></div></header>
  ${usadas.length > 1 ? `<div class="chips-saga">${usadas.map(id => `<button type="button" class="chip ${id === sagaLeida ? 'on' : ''}" data-leer-saga="${id}">${SAGAS[id].e} ${esc(SAGAS[id].nombre)}</button>`).join('')}</div>` : ''}
  <p class="nota">${caps.length} ${caps.length === 1 ? 'capítulo' : 'capítulos'} · tu diario va debajo de cada uno. <a class="enlace" href="#cap-${h}" data-ir-hoy>Ir al de hoy ↓</a></p>
  <section class="libro">${caps.map(k => {
    const d = dia(k), nota = (d.nota || '').trim();
    return `<article class="capitulo" id="cap-${k}">
      <h3><span>Capítulo ${capituloDe(k)}</span><small>${fechaLarga(k)}${d.res ? ` · ${ESTADO[d.res]}` : k === h ? ' · hoy' : ''}</small></h3>
      <p>${esc(historia(k))}</p>
      ${nota ? `<div class="diario-historia"><span class="sub">📓 Tu diario</span><div class="txt">${esc(nota)}</div></div>` : ''}
    </article>`;
  }).join('')}</section>`;
}

let mesVisto = null;   // 'YYYY-MM'
function vistaDiario() {
  const h = hoy();
  if (!mesVisto) mesVisto = h.slice(0, 7);
  const [y, m] = mesVisto.split('-').map(Number);
  const primero = new Date(y, m - 1, 1), diasMes = new Date(y, m, 0).getDate();
  const hueco = (primero.getDay() + 6) % 7;   // lunes primero
  const celdas = [];
  for (let i = 0; i < hueco; i++) celdas.push('<span></span>');
  for (let d = 1; d <= diasMes; d++) {
    const k = `${y}-${dos(m)}-${dos(d)}`, res = dia(k).res;
    const cls = k > h ? 'futuro' : dia(k).planes ? 'planes' : res || (k < inicio() ? 'antes' : 'pend');
    celdas.push(`<button type="button" class="dia ${cls} ${k === h ? 'hoy' : ''}" data-dia="${k}" aria-label="${fechaLarga(k)}${dia(k).planes ? ', con planes' : res ? ', ' + ESTADO[res] : ''}">
      <span>${d}</span>${k <= h ? `<i aria-hidden="true">${dia(k).planes ? '🎉' : dia(k).libre ? '🏖️' : retoDe(k).e}</i>` : ''}${sorpresaDe(k) ? '<b class="sorp" aria-hidden="true">🎁</b>' : ''}</button>`);
  }
  const s = rachas(), total = s.ok + s.ko;
  const nombreMes = primero.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const recientes = Object.keys(DIAS).filter(k => k <= h && tieneAlgo(DIAS[k])).sort().reverse().slice(0, 30);
  const pref = prefDiario(), n = LOGROS.filter(l => logros()[l.id]).length;
  const secciones = {
    stats: ['📊 Rachas', '', `<section class="stats">
    <div class="stat"><b>${s.actual}</b><span>Racha actual</span></div>
    <div class="stat"><b>${s.mejor}</b><span>Mejor racha</span></div>
    <div class="stat"><b>${s.ok}</b><span>Superados</span></div>
    <div class="stat"><b>${total ? Math.round(s.ok / total * 100) + '%' : '–'}</b><span>Éxito</span></div>
  </section>`],
    peso: ['⚖️ Peso', '', bloquePeso()],
    cal: ['📅 Calendario', '', `<section class="card cal">
    <div class="cal-cab"><button type="button" class="btn icono" data-mes="-1" aria-label="Mes anterior">‹</button>
      <h3>${nombreMes}</h3><button type="button" class="btn icono" data-mes="1" aria-label="Mes siguiente">›</button></div>
    <div class="semana">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="rejilla">${celdas.join('')}</div>
    <p class="leyenda"><span><i class="ok"></i>Superado</span><span><i class="ko"></i>Caído</span><span><i class="pend"></i>Sin marcar</span><span><i class="planes"></i>Planes</span></p>
  </section>`],
    dias: ['📝 Últimos días', '', recientes.length ? `<section class="card lista-dias">${recientes.map(k => {
    const r = retoDe(k), d = DIAS[k];
    if (d.planes) return `<button type="button" class="fila-dia" data-dia="${k}"><span class="emoji-p">🎉</span>
      <span><b>Día con planes</b><small>${fechaLarga(k)}${d.nota ? ' · ' + esc(d.nota.slice(0, 50)) : ''}</small></span><span class="res-p">·</span></button>`;
    return `<button type="button" class="fila-dia" data-dia="${k}"><span class="emoji-p">${r.e}</span>
      <span><b>${esc(r.t)}</b><small>${fechaLarga(k)} · ${esc(reqDe(k).t)}${d.nota ? ' · ' + esc(d.nota.slice(0, 50)) : ''}</small></span>
      <span class="res-p">${d.res === 'ok' ? '✅' : d.res === 'ko' ? '💀' : '·'}</span></button>`;
  }).join('')}</section>` : '<p class="vacio">Aún no has marcado ningún día. Supera el reto de hoy y aparecerá aquí.</p>'],
    saga: ['📖 Mi saga', '', '<a class="card enlace-saga-libro" href="#/saga"><span aria-hidden="true">📖</span><span><b>Leer mi saga</b><small>Todos tus capítulos seguidos, con tu diario</small></span><span aria-hidden="true">›</span></a>'],
    logros: ['🏅 Logros', `${n} de ${LOGROS.length}`, bloqueLogros(true)],
  };
  const orden = [...pref.orden.filter(id => secciones[id]), ...Object.keys(secciones).filter(id => !pref.orden.includes(id))];
  return `
  <header class="cab"><div><p class="sub">Tu historial</p><h1>Diario</h1></div></header>
  <div id="secciones-diario">${orden.map(id => {
    const [t, extra, html] = secciones[id];
    return `<details class="sec-d" data-sec="${id}" ${pref.plegadas.includes(id) ? '' : 'open'}>
      <summary class="sec-cab"><b>${t}</b>${extra ? `<small>${extra}</small>` : ''}<span class="sec-flecha" aria-hidden="true">›</span></summary>
      <div class="sec-cuerpo">${html}</div></details>`;
  }).join('')}</div>
`;
}
/* Orden y secciones plegadas del diario (solo en este móvil) */
const prefDiario = () => { const p = leer('diarioSecc', {}); return { orden: Array.isArray(p.orden) ? p.orden : [], plegadas: Array.isArray(p.plegadas) ? p.plegadas : [] }; };
function enlazarDiario() {
  const cont = $('#secciones-diario');
  if (!cont) return;
  for (const d of $$('.sec-d', cont)) d.ontoggle = () => {
    const p = prefDiario(), id = d.dataset.sec;
    p.plegadas = d.open ? p.plegadas.filter(x => x !== id) : [...new Set([...p.plegadas, id])];
    guardar('diarioSecc', p);
  };
  reordenarPulsando(cont, { item: '.sec-d', asa: '.sec-cab', clase: 'ordenando', alSoltar: els => {
    guardar('diarioSecc', { ...prefDiario(), orden: els.map(x => x.dataset.sec) });
  } });
}

function vistaInfo() {
  return `
  <header class="cab"><div><p class="sub">Supervivencia</p><h1>Tu perfil</h1></div></header>
  <h2 class="sec">Tu saga</h2>
  <p class="nota">La historia de cada día es un capítulo de la saga que elijas. Si cambias, lo que llevas de cada saga se guarda: al volver, sigues por tu capítulo.</p>
  <section class="sagas">${Object.entries(SAGAS).map(([id, S]) => `<button type="button" class="saga ${sagaActual() === id ? 'on' : ''}" data-saga="${id}" aria-pressed="${sagaActual() === id}">
    <span class="emoji" aria-hidden="true">${S.e}</span><span><b>${esc(S.nombre)}</b><small>${esc(S.desc)}</small>
    ${perfil().inicios?.[id] || id === sagaActual() ? `<small class="cap">Vas por el capítulo ${Math.max(1, Math.round((fechaDe(hoy()) - fechaDe(inicioSaga(id))) / 864e5) + 1)}</small>` : ''}</span>
    <span class="check" aria-hidden="true">${sagaActual() === id ? '✓' : ''}</span></button>`).join('')}</section>
  <h2 class="sec">Cómo funciona</h2>
  <section class="card texto">
    <h3>🎲 Dos sorteos al día</h3>
    <p>Cada día a medianoche te tocan dos cosas: <b>el reto</b> (qué y cómo comes) y <b>el requisito para comer</b> (lo que tienes que hacer antes de poder comer: ejercicio, andar, escaleras, tareas de casa…).</p>
    <p>Cada uno se puede <b>cambiar dos veces</b>. Al cambiar no hay vuelta atrás: el anterior se pierde, y el tercero toca cumplirlo sí o sí.</p>
    <p>El sorteo usa la misma semilla para todo el mundo: el mismo día, a todos nos toca lo mismo (y los mismos recambios). Hay ${LR.length} retos y ${LQ.length} requisitos, y no se repiten hasta que salen todos.</p>
    <p>Cada semana (de lunes a domingo) tienes <b>un día libre</b> y <b>una comida libre</b>, que se salta el reto. Y todos los días, sea cual sea el reto, tomas <b>${PROTEINA} g de proteína</b> lo más pura posible.</p>
    <p>¿Cena fuera o algún plan? Pulsa <b>🎉 Hoy tengo planes</b> y el día se anula: no cuenta ni rompe la racha.</p>
    <p>En la pestaña <b>Editar</b> puedes cambiar, borrar o añadir tus propios retos y requisitos.</p>
    <p>📝 En <b>Editar › Tareas</b> apuntas tus cosas pendientes. Dos días al azar de cada semana el requisito será hacer una tarea de esa lista antes de comer: te propone las 3 primeras pendientes, pero puedes desplegar la lista y hacer la que quieras. Nunca son dos días seguidos. Si ese día lo cambias, vuelve un par de días después.</p>
    <p>Lo de mañana se ve a partir de las ${HORA_REVELAR}:00, para que puedas hacer la compra o preparar la comida.</p>
  </section>
  <section class="card texto aviso">
    <h3>⚠️ Sobrevivir, no hacerse daño</h3>
    <ul>
      <li>Bebe agua siempre. Ningún reto limita el agua.</li>
      <li>Si te mareas, te encuentras mal o tienes que conducir o trabajar con riesgo, come. Rendirse a tiempo también es sobrevivir.</li>
      <li>No hagas estos retos si estás embarazada o dando el pecho, si eres menor, si tienes diabetes u otra enfermedad que dependa de lo que comes, o si has tenido problemas con la comida. Ante la duda, pregunta a tu médico.</li>
      <li>Los retos son de un día. No encadenes varios días de ayuno o de muy poca comida.</li>
    </ul>
  </section>
  ${bloqueSync()}
  <section class="card texto">
    <h3>💾 Copia en un archivo</h3>
    <p>${conexion() ? 'Además de la hoja, puedes guardar una copia en un archivo.' : 'Si no la conectas a la hoja, haz una copia de vez en cuando.'}</p>
    <div class="fila-btns"><button class="btn" type="button" id="exportar">Guardar copia</button>
      <label class="btn">Recuperar copia<input type="file" id="importar" accept="application/json,.json" hidden></label></div>
  </section>
  <p class="version">Supervivencia v38 · ${LR.length} retos · ${LQ.length} requisitos${editadas() ? ' (editados)' : ''}</p>`;
}

/* ---------- Hojas ---------- */
function abrirDia(k) {
  const h = hoy();
  if (k === h) { location.hash = '#/'; return; }
  let cuerpo;
  if (k > h) {
    const revela = k === sumarDias(h, 1) && new Date().getHours() >= HORA_REVELAR;
    cuerpo = revela ? `<p class="sub">Mañana te toca</p>${tarjetaReto(retosDia(k)[0], { k })}${tarjetaReq(reqsDia(k)[0], k)}`
      : `<p class="secreto">🔒 Este reto todavía es secreto.<br><small>Se revela la víspera a las ${HORA_REVELAR}:00.</small></p>`;
  } else {
    const r = retoDe(k), d = dia(k);
    if (d.planes) cuerpo = `${bloqueHistoria(k, false)}${tarjetaPlanes(false)}
      <button type="button" class="btn ancho" data-quitar-planes>Quitar los planes de este día</button>
      <label class="campo nota-pasada"><span>Diario de este día</span>
      <textarea id="nota-pasada" rows="3" maxlength="1000" placeholder="Apunta lo que quieras de este día…">${esc(d.nota || '')}</textarea></label>`;
    else cuerpo = `${bloqueHistoria(k, false)}${bloqueSorpresa(k)}${d.libre ? tarjetaLibre(false) : tarjetaReto(r, { k })}${tarjetaReq(reqDe(k), k)}
      ${d.ir || d.iq ? `<p class="nota">Cambiaste ${[d.ir && `el reto ${d.ir === 1 ? 'una vez' : 'dos veces'}`, d.iq && `el requisito ${d.iq === 1 ? 'una vez' : 'dos veces'}`].filter(Boolean).join(' y ')}.</p>` : ''}
      ${r.piezas && d.piezas ? `<p class="nota">Comiste ${d.piezas} de ${r.piezas}.</p>` : ''}
      ${d.prot || d.comidaLibre ? `<p class="nota">${[d.prot && `🥩 Proteína: ${d.prot} de ${PROTEINA} g`, d.comidaLibre && `🍔 Comida libre a las ${esc(d.comidaLibre)}`].filter(Boolean).join(' · ')}</p>` : ''}
      ${(d.comidas || []).length ? `<p class="nota">Comidas ganadas: ${d.comidas.join(' · ')}</p>` : ''}
      ${d.tareaLugar ? `<p class="nota">En lugar del requisito hiciste una tarea: ${esc(d.tareaLugar.t)}</p>` : ''}
      ${bloqueResultado(k, false)}
      <button type="button" class="btn ancho libre-btn" data-poner-planes>🎉 Ese día tuve planes</button>
      <label class="campo nota-pasada"><span>Diario de este día</span>
      <textarea id="nota-pasada" rows="3" maxlength="1000" placeholder="Apunta lo que quieras de este día…">${esc(d.nota || '')}</textarea></label>`;
  }
  hoja(`<div class="hoja-cab"><h2>${fechaLarga(k)}</h2><button type="button" class="btn icono" data-cerrar aria-label="Cerrar">✕</button></div>${cuerpo}`, ev => {
    if (ev.target.closest('[data-poner-planes]')) { const antes = logros(); cambiarDia(k, d => { d.planes = true; d.res = undefined; d.sorpresa = undefined; }); render(); abrirDia(k); return avisarLogros(antes); }
    if (ev.target.closest('[data-quitar-planes]')) { cambiarDia(k, d => { d.planes = undefined; }); render(); return abrirDia(k); }
    const b = ev.target.closest('[data-res]');
    if (b) { const antes = logros(); cambiarDia(k, d => { d.res = b.dataset.res || undefined; }); render(); abrirDia(k); avisarLogros(antes); }
  });
  // El diario de un día pasado también se puede escribir (se guarda al momento; la lista se actualiza al salir del campo)
  const nota = $('#nota-pasada');
  if (nota) {
    nota.oninput = () => cambiarDia(k, d => { d.nota = nota.value.trim() ? nota.value : undefined; });
    nota.onchange = () => { render(); const h = $('.hoja .historia'); if (h) h.outerHTML = bloqueHistoria(k, false); };
  }
}
function hoja(html, alPulsar) {
  cerrarHoja();
  const fondo = document.createElement('div');
  fondo.className = 'fondo';
  fondo.innerHTML = `<div class="hoja" role="dialog" aria-modal="true">${html}</div>`;
  fondo.onclick = ev => {
    if (ev.target === fondo || ev.target.closest('[data-cerrar]')) return cerrarHoja();
    alPulsar?.(ev);
  };
  document.body.append(fondo);
}
const cerrarHoja = () => $('.fondo')?.remove();

function pedirCambio(campo) {
  const k = hoy(), usados = dia(k)[campo] || 0, esReto = campo === 'ir';
  const actual = esReto ? retoDe(k) : reqDe(k);
  hoja(`<h2>🎲 ¿Cambiar ${esReto ? 'el reto' : 'el requisito'}?</h2>
    <p>Si cambias, <b>«${esc(actual.t)}»</b> se pierde y no podrás volver a él.</p>
    <p>${usados + 1 < CAMBIOS ? 'Después te quedará un cambio más.' : '<b>Es tu último cambio:</b> lo que salga tocará cumplirlo sí o sí.'}</p>
    <div class="fila-btns"><button type="button" class="btn" data-cerrar>Me lo quedo</button>
      <button type="button" class="btn primario" data-si>Cambiar</button></div>`, ev => {
    if (!ev.target.closest('[data-si]')) return;
    cambiarDia(k, d => { d[campo] = Math.min(CAMBIOS, (d[campo] || 0) + 1); });
    cerrarHoja(); render();
    toast(esReto ? `Nuevo reto: ${retoDe(k).t}` : `Nuevo requisito: ${reqDe(k).t}`);
  });
}

/** Si hoy te toca (o te puede tocar al cambiar) uno que acabas de borrar, se pone otro de la lista en su lugar.
 *  No gasta cambios: el contador de cambios no se toca. Devuelve el nuevo de hoy, si cambió. */
function reponerHoy(esR, id) {
  const k = hoy(), d = dia(k), cOps = esR ? 'or' : 'oq', i = d[esR ? 'ir' : 'iq'] || 0, ops = d[cOps];
  if (!ops || !ops.slice(i).some(o => o.id === id)) return null;
  const r = mulberry32(hash(`borrado/${k}/${id}`)), nuevas = [...ops];
  for (let j = i; j < nuevas.length; j++) {
    if (nuevas[j].id !== id) continue;
    const libres = (esR ? LR : LQ).filter(x => !nuevas.some(o => o.id === x.id));
    if (libres.length) nuevas[j] = libres[Math.floor(r() * libres.length)];
  }
  cambiarDia(k, x => { x[cOps] = nuevas; });
  return nuevas[i].id !== id ? nuevas[i] : null;
}
/** Borra de tu lista el reto o requisito que te ha tocado hoy; hoy te toca otro sin contar como cambio */
function borrarDeHoy(campo) {
  const k = hoy(), esR = campo === 'ir', actual = esR ? retoDe(k) : reqDe(k);
  hoja(`<h2>🗑 ¿Borrar ${esR ? 'este reto' : 'este requisito'}?</h2>
    <p><b>«${esc(actual.t)}»</b> se borra de tu lista y no volverá a salir.</p>
    <p>Hoy te toca otro en su lugar, y <b>no cuenta como cambio</b>.</p>
    <div class="fila-btns"><button type="button" class="btn" data-cerrar>No, déjalo</button>
      <button type="button" class="btn peligro" data-si>Borrar</button></div>`, ev => {
    if (!ev.target.closest('[data-si]')) return;
    const lista = esR ? LR : LQ, l = lista.filter(x => x.id !== actual.id);
    guardarListas(esR ? l : null, esR ? null : l);
    const nuevo = reponerHoy(esR, actual.id);
    cerrarHoja(); render();
    toast(nuevo ? `Borrado. Hoy te toca: ${nuevo.t}` : 'Borrado');
  });
}
/** Enlace para borrar el de hoy (si la lista tiene más de 3; las tareas no se borran desde aquí) */
const botonBorrarHoy = (campo, o) => o.id !== 'tareas' && (campo === 'ir' ? LR : LQ).some(x => x.id === o.id) && (campo === 'ir' ? LR : LQ).length > 3
  ? `<p class="borrar-hoy"><button type="button" class="enlace" data-borrar-hoy="${campo}">🗑 ¿No debería existir? Bórralo de tu lista</button></p>` : '';

function avisoInicial() {
  if (leer('aviso')) return;
  hoja(`<h2>🏕️ Bienvenido a Supervivencia</h2>
    <p>Cada día te toca un reto de comida (ayunos, monodietas, pruebas…) y un requisito que cumplir antes de poder comer. Es lo mismo para todo el mundo, y cada uno se puede cambiar solo dos veces.</p>
    <p><b>Antes de empezar:</b> bebe agua siempre, toma tus vitaminas y, si te encuentras mal, come. Si estás embarazada, eres menor, tienes diabetes u otra enfermedad, o has tenido problemas con la comida, no hagas estos retos sin hablar con tu médico.</p>
    <button class="btn primario ancho" type="button" data-cerrar>Entendido, que empiece la supervivencia</button>`);
  guardar('aviso', true);
}

/* ---------- Editar las listas ---------- */
let pestEditar = 'retos';
function vistaEditar() {
  const esR = pestEditar === 'retos', esS = pestEditar === 'sorpresas', lista = esR ? LR : esS ? LS : LQ;
  const pestanas = `<header class="cab"><div><p class="sub">Tus listas</p><h1>Editar</h1></div></header>
  <div class="segmentos cuatro">
    <button type="button" class="${esR ? 'on' : ''}" data-pest="retos">Retos (${LR.length})</button>
    <button type="button" class="${pestEditar === 'requisitos' ? 'on' : ''}" data-pest="requisitos">Requisitos (${LQ.length})</button>
    <button type="button" class="${pestEditar === 'tareas' ? 'on' : ''}" data-pest="tareas">Tareas (${pendientes().length})</button>
    <button type="button" class="${esS ? 'on' : ''}" data-pest="sorpresas">Sorpresas (${LS.length})</button></div>`;
  if (pestEditar === 'tareas') return pestanas + vistaTareas();
  return `
  ${pestanas}
  <button type="button" class="btn primario ancho" data-nuevo>+ Añadir ${esR ? 'reto' : esS ? 'sorpresa' : 'requisito'}</button>
  <section class="card lista-dias">${lista.map((o, i) => `<button type="button" class="fila-dia" data-editar="${i}"><span class="emoji-p">${esc(o.e)}</span>
    <span><b>${esc(o.t)}</b><small>${esS ? esc(o.cosa) : esR ? `${TIPOS[o.tipo] || ''} · ${'💀'.repeat(o.d || 1)}` : o.cuando === 'primera' ? 'Una vez, antes de la primera comida' : 'Antes de cada comida'}</small></span>
    <span class="res-p">›</span></button>`).join('')}</section>
  <p class="nota">Los cambios se guardan solo en este móvil. Al cambiar las listas cambia el sorteo de los próximos días, así que ya no coincidirá con el de otras personas. Lo que te ha tocado hoy no cambia.</p>
  ${editadas() ? '<button type="button" class="btn ancho" data-fabrica>Volver a las listas de fábrica</button>' : ''}`;
}

function vistaTareas() {
  const pend = pendientes(), hechas = TAREAS.filter(x => x.hecha).sort((a, b) => b.hecha.localeCompare(a.hecha));
  return `
  <p class="nota">Tu lista de cosas pendientes. Dos días al azar de cada semana (nunca seguidos) el requisito para comer será hacer una tarea de aquí: eliges una entre las 3 primeras pendientes (mantén pulsada una y arrástrala para cambiar el orden). Las que taches ya no vuelven a salir.</p>
  <form id="f-tarea" class="nueva-tarea" autocomplete="off">
    <input name="t" maxlength="80" placeholder="Nueva tarea, p. ej. llamar al dentista" required>
    <button type="submit" class="btn primario">Añadir</button></form>
  ${pend.length ? `<section class="card lista-tareas" id="tareas-pend">${pend.map(x => `<div class="fila-tarea" data-id="${esc(x.id)}">
    <button type="button" class="txt" data-editar-tarea="${esc(x.id)}">${esc(x.t)}</button>
    <button type="button" class="btn icono" data-hecha-tarea="${esc(x.id)}" aria-label="Marcar «${esc(x.t)}» como hecha">✓</button></div>`).join('')}</section>`
    : '<p class="vacio">No tienes tareas pendientes. Mientras la lista esté vacía, el requisito de tareas no sale.</p>'}
  ${hechas.length ? `<details class="hechas"><summary>Hechas (${hechas.length})</summary><section class="card lista-tareas">${hechas.map(x => `<div class="fila-tarea hecha">
    <span class="txt">${esc(x.t)}<small>${fechaLarga(x.hecha)}</small></span>
    <button type="button" class="btn icono" data-recuperar-tarea="${esc(x.id)}" aria-label="Volver a poner «${esc(x.t)}» como pendiente">↩</button>
    <button type="button" class="btn icono" data-borrar-tarea="${esc(x.id)}" aria-label="Borrar «${esc(x.t)}»">🗑</button></div>`).join('')}</section></details>` : ''}`;
}
/** Reordenar una lista manteniendo pulsado un elemento y arrastrándolo (dedo y ratón).
 * item: los elementos de la lista (hermanos) · asa: dónde se puede pulsar · clase: se pone en cont mientras arrastras
 * (p. ej. para plegarlo todo y que quepa) · alSoltar(elementos en el orden nuevo). */
function reordenarPulsando(cont, { item, asa, clase = '', excluir = '.icon-btn, .btn, input, select, textarea', alSoltar }) {
  let g = null, tragarClick = false;
  const parar = () => { clearTimeout(g?.t); cancelAnimationFrame(g?.raf); };
  const mitad = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  const hermanos = sec => $$(item, cont).filter(x => x.parentElement === sec.parentElement);
  const deAsa = t => { const a = t.closest(asa); return a && cont.contains(a) ? a.closest(item) : null; };
  cont.addEventListener('contextmenu', ev => { if (deAsa(ev.target)) ev.preventDefault(); });
  cont.addEventListener('click', ev => { if (tragarClick) { ev.preventDefault(); ev.stopPropagation(); tragarClick = false; } }, true);
  cont.addEventListener('pointerdown', ev => {
    if (g || ev.button > 0 || ev.target.closest(excluir)) return;
    const sec = deAsa(ev.target);
    if (!sec || !cont.contains(sec) || hermanos(sec).length < 2) return;
    g = { sec, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, y: ev.clientY, activo: false };
    g.t = setTimeout(activar, 420);
  });
  function activar() {
    const sec = g.sec, antes = sec.getBoundingClientRect().top;
    if (clase) cont.classList.add(clase);
    scrollBy(0, sec.getBoundingClientRect().top - antes);   // que siga bajo el dedo
    const falta = antes - sec.getBoundingClientRect().top;  // la página no da para desplazarse: un hueco arriba mientras tanto
    if (falta > 1) cont.style.paddingTop = `${falta + (parseFloat(getComputedStyle(cont).paddingTop) || 0)}px`;
    sec.classList.add('arrastrando');
    try { sec.setPointerCapture(g.id); } catch { /* sin captura también va */ }
    navigator.vibrate?.(25);
    // Dónde lo agarraste (si al plegar no se pudo desplazar la página, el elemento salta bajo el dedo)
    Object.assign(g, { activo: true, ty: 0, off: Math.min(Math.max(g.y - antes, 0), sec.offsetHeight - 4) });
    mover();
    const paso = () => {   // cerca de los bordes, la pantalla se desplaza sola
      const arriba = 90, abajo = innerHeight - 140;
      const v = g.y < arriba ? -(arriba - g.y) / 5 : g.y > abajo ? (g.y - abajo) / 5 : 0;
      if (v) { scrollBy(0, v); mover(); }
      g.raf = requestAnimationFrame(paso);
    };
    g.raf = requestAnimationFrame(paso);
  }
  function mover() {
    const sec = g.sec, otros = hermanos(sec).filter(x => x !== sec);
    const antes = otros.filter(o => o.compareDocumentPosition(sec) & Node.DOCUMENT_POSITION_FOLLOWING);
    const despues = otros.filter(o => !antes.includes(o));
    const sube = antes.find(o => g.y < mitad(o));
    if (sube) sube.before(sec);
    else { const baja = despues.filter(o => g.y > mitad(o)).at(-1); if (baja) baja.after(sec); }
    const natural = sec.getBoundingClientRect().top - g.ty;
    g.ty = g.y - g.off - natural;
    sec.style.transform = `translateY(${g.ty}px)`;
  }
  cont.addEventListener('pointermove', ev => {
    if (!g || ev.pointerId !== g.id) return;
    g.y = ev.clientY;
    if (!g.activo) { if (Math.hypot(ev.clientX - g.x0, ev.clientY - g.y0) > 10) { parar(); g = null; } return; }
    ev.preventDefault();
    mover();
  });
  // En el móvil, que el dedo arrastre el elemento y no la página
  cont.addEventListener('touchmove', ev => { if (g?.activo) ev.preventDefault(); }, { passive: false });
  const soltar = ev => {
    if (!g || ev.pointerId !== g.id) return;
    parar();
    const { sec, activo } = g;
    g = null;
    if (!activo) return;
    tragarClick = true; setTimeout(() => { tragarClick = false; }, 350);
    sec.style.transform = '';
    sec.classList.remove('arrastrando');
    const t = sec.getBoundingClientRect().top;
    if (clase) cont.classList.remove(clase);
    cont.style.paddingTop = '';
    scrollBy(0, sec.getBoundingClientRect().top - t);
    alSoltar(hermanos(sec));
  };
  cont.addEventListener('pointerup', soltar);
  cont.addEventListener('pointercancel', soltar);
}
/** Vuelve a pintar la vista sin moverse de donde estabas */

function formTarea(id) {
  const t = TAREAS.find(x => x.id === id);
  if (!t) return;
  hoja(`<div class="hoja-cab"><h2>Editar tarea</h2><button type="button" class="btn icono" data-cerrar aria-label="Cerrar">✕</button></div>
    <form id="f-editar-tarea" class="form-editar" autocomplete="off">
      <label class="campo"><span>Tarea</span><input name="t" value="${esc(t.t)}" maxlength="80" required></label>
      <div class="fila-btns"><button type="button" class="btn peligro" data-borrar-esta>Borrar</button>
        <button type="submit" class="btn primario">Guardar</button></div></form>`, ev => {
    if (!ev.target.closest('[data-borrar-esta]') || !confirm(`¿Borrar «${t.t}»?`)) return;
    TAREAS = TAREAS.filter(x => x !== t); guardarTareas(); cerrarHoja(); render(); toast('Tarea borrada');
  });
  const f = $('#f-editar-tarea');
  f.onsubmit = ev => {
    ev.preventDefault();
    const v = f.t.value.trim();
    if (!v) return;
    t.t = v; guardarTareas(); cerrarHoja(); render(); toast('Guardada');
  };
}
document.addEventListener('submit', ev => {
  if (ev.target.id !== 'f-tarea') return;
  ev.preventDefault();
  const v = ev.target.t.value.trim();
  if (!v) return;
  TAREAS.push({ id: 't' + Date.now().toString(36), t: v });
  guardarTareas(); render();
  $('#f-tarea input')?.focus();
  toast('Tarea añadida');
});
document.addEventListener('click', ev => {
  const b = ev.target.closest('main [data-subir-tarea], main [data-editar-tarea], main [data-hecha-tarea], main [data-recuperar-tarea], main [data-borrar-tarea]');
  if (!b) return;
  const d = b.dataset, id = d.subirTarea || d.editarTarea || d.hechaTarea || d.recuperarTarea || d.borrarTarea;
  const t = TAREAS.find(x => x.id === id);
  if (!t) return;
  if (d.editarTarea) return formTarea(id);
  if (d.subirTarea) {
    const pend = pendientes(), i = pend.indexOf(t);
    if (i < 1) return;
    const a = TAREAS.indexOf(pend[i - 1]), j = TAREAS.indexOf(t);
    [TAREAS[a], TAREAS[j]] = [TAREAS[j], TAREAS[a]];
  } else if (d.hechaTarea) { t.hecha = hoy(); toast('¡Hecha!'); }
  else if (d.recuperarTarea) { delete t.hecha; toast('Vuelve a estar pendiente'); }
  else if (d.borrarTarea) { if (!confirm(`¿Borrar «${t.t}»?`)) return; TAREAS = TAREAS.filter(x => x !== t); }
  guardarTareas(); render();
});

function formSorpresa(i) {
  const o = i == null ? { e: '🎁' } : LS[i];
  hoja(`<div class="hoja-cab"><h2>${i == null ? 'Nueva' : 'Editar'} sorpresa</h2><button type="button" class="btn icono" data-cerrar aria-label="Cerrar">✕</button></div>
    <form id="f-editar" class="form-editar" autocomplete="off">
      <div class="dos-col emoji-col">
        <label class="campo"><span>Emoji</span><input name="e" value="${esc(o.e)}" maxlength="8" required></label>
        <label class="campo"><span>Lo que flota en la orilla</span><input name="cosa" value="${esc(o.cosa || '')}" maxlength="60" placeholder="una nevera de playa" required></label></div>
      <label class="campo"><span>El capricho</span><textarea name="t" rows="2" maxlength="120" placeholder="Hoy puedes comer yogures." required>${esc(o.t || '')}</textarea></label>
      <div class="fila-btns">${i != null ? `<button type="button" class="btn peligro" data-borrar-item ${LS.length <= 2 ? 'disabled title="Tiene que haber al menos 2"' : ''}>Borrar</button>` : ''}
        <button type="submit" class="btn primario">Guardar</button></div>
    </form>`, ev => {
    if (!ev.target.closest('[data-borrar-item]') || !confirm(`¿Borrar «${o.t}»?`)) return;
    LS = LS.filter((_, j) => j !== i); guardar('misSorpresas', LS);
    cerrarHoja(); render(); toast('Borrada');
  });
  const f = $('#f-editar');
  f.onsubmit = ev => {
    ev.preventDefault();
    const nuevo = { id: o.id || 'mia-' + Date.now().toString(36), e: f.e.value.trim(), cosa: f.cosa.value.trim(), t: f.t.value.trim() };
    if (!nuevo.e || !nuevo.cosa || !nuevo.t) return;
    const l = [...LS];
    if (i == null) l.push(nuevo); else l[i] = nuevo;
    LS = l; guardar('misSorpresas', l);
    // Si es la sorpresa de hoy, hoy también se ve con los cambios
    cambiarDia(hoy(), d => { if (d.sorpresa?.id === nuevo.id) d.sorpresa = nuevo; });
    cerrarHoja(); render(); toast(i == null ? 'Añadida' : 'Guardada');
  };
}

function formEditar(i) {
  if (pestEditar === 'sorpresas') return formSorpresa(i);
  const esR = pestEditar === 'retos', lista = esR ? LR : LQ;
  const o = i == null ? (esR ? { e: '🎯', tipo: 'mono', d: 3, reglas: [] } : { e: '💪', cuando: 'primera' }) : lista[i];
  const num = (n, label, v, ph) => `<label class="campo"><span>${label}</span><input name="${n}" type="text" inputmode="decimal" pattern="[0-9]+([.,][0-9]+)?" value="${v ?? ''}" placeholder="${ph}"></label>`;
  const campos = esR ? `
    <div class="dos-col">
      <label class="campo"><span>Tipo</span><select name="tipo">${Object.entries(TIPOS).map(([v, t]) => `<option value="${v}" ${o.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo"><span>Dificultad</span><select name="d">${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${o.d === n ? 'selected' : ''}>${'💀'.repeat(n)}</option>`).join('')}</select></label></div>
    <label class="campo"><span>Reglas (una por línea)</span><textarea name="reglas" rows="4" required>${esc((o.reglas || []).join('\n'))}</textarea></label>
    <label class="campo"><span>Consejo (opcional)</span><textarea name="tip" rows="2">${esc(o.tip || '')}</textarea></label>
    ${Object.entries(SAGAS).map(([id, S]) => `<label class="campo"><span>Su parte en «${esc(S.nombre)}» (opcional)</span><textarea name="historia-${id}" rows="2" placeholder="Qué pasa en la historia para que hoy toque este reto">${esc(o.historias?.[id] || S.retos[o.id] || '')}</textarea></label>`).join('')}
    <details ${o.ventana || o.piezas || o.bocado ? 'open' : ''}><summary>Herramientas de la app (opcional)</summary>
      <p class="nota">Horas para comer: la app muestra si la cocina está abierta. Contador: para retos de «como mucho N cosas». Bocados: temporizador entre bocado y bocado.</p>
      <div class="dos-col">${num('desde', 'Comer desde (hora)', o.ventana?.[0], 'p. ej. 14')}${num('hasta', 'Comer hasta (hora)', o.ventana?.[1], 'p. ej. 20')}</div>
      <div class="dos-col">${num('piezas', 'Contador (cuántas)', o.piezas, 'p. ej. 3')}${num('bocado', 'Minutos entre bocados', o.bocado, 'p. ej. 5')}</div>
    </details>`
    : `<label class="campo"><span>Cuándo</span><select name="cuando">
        <option value="primera" ${o.cuando === 'primera' ? 'selected' : ''}>Una vez, antes de la primera comida</option>
        <option value="cada" ${o.cuando !== 'primera' ? 'selected' : ''}>Antes de cada comida</option></select></label>
    <label class="campo"><span>Qué hay que hacer</span><textarea name="texto" rows="3" required>${esc(o.texto || '')}</textarea></label>
    ${Object.entries(SAGAS).map(([id, S]) => `<label class="campo"><span>Su esfuerzo en «${esc(S.nombre)}» (opcional)</span><textarea name="historia-${id}" rows="2" placeholder="Qué trabajo hay que hacer en la historia para conseguir comida">${esc(o.historias?.[id] || S.requisitos[o.id] || '')}</textarea></label>`).join('')}`;
  hoja(`<div class="hoja-cab"><h2>${i == null ? 'Nuevo' : 'Editar'} ${esR ? 'reto' : 'requisito'}</h2><button type="button" class="btn icono" data-cerrar aria-label="Cerrar">✕</button></div>
    <form id="f-editar" class="form-editar" autocomplete="off">
      <div class="dos-col emoji-col">
        <label class="campo"><span>Emoji</span><input name="e" value="${esc(o.e)}" maxlength="8" required></label>
        <label class="campo"><span>Nombre</span><input name="t" value="${esc(o.t || '')}" maxlength="60" required></label></div>
      ${campos}
      <label class="campo"><span>Al azar (opcional, una opción por línea)</span>
        <textarea name="azar" rows="3" placeholder="el salón&#10;el dormitorio principal&#10;el estudio">${esc((o.azar || []).join('\n'))}</textarea>
        <small class="nota">Cada día se elige una de estas opciones y aparece donde escribas <b>{azar}</b>.</small></label>
      <div class="fila-btns">${i != null ? `<button type="button" class="btn peligro" data-borrar-item ${lista.length <= 3 ? 'disabled title="Tiene que haber al menos 3"' : ''}>Borrar</button>` : ''}
        <button type="submit" class="btn primario">Guardar</button></div>
    </form>`, ev => {
    if (!ev.target.closest('[data-borrar-item]')) return;
    if (!confirm(`¿Borrar «${o.t}»?`)) return;
    const l = lista.filter((_, j) => j !== i);
    guardarListas(esR ? l : null, esR ? null : l);
    const nuevo = reponerHoy(esR, o.id);
    cerrarHoja(); render(); toast(nuevo ? `Borrado. Hoy te toca: ${nuevo.t}` : 'Borrado');
  });
  const f = $('#f-editar');
  f.onsubmit = ev => {
    ev.preventDefault();
    const lineas = t => t.split('\n').map(x => x.trim()).filter(Boolean);
    const n = x => { const v = parseFloat(String(f[x].value).replace(',', '.')); return Number.isFinite(v) && (v > 0 || (x === 'desde' && v === 0)) ? v : undefined; };
    const nuevo = { ...o, id: o.id || 'mio-' + Date.now().toString(36), e: f.e.value.trim(), t: f.t.value.trim(), azar: lineas(f.azar.value) };
    if (!nuevo.azar.length) delete nuevo.azar;
    if (esR) {
      Object.assign(nuevo, { tipo: f.tipo.value, d: Number(f.d.value), reglas: lineas(f.reglas.value), tip: f.tip.value.trim() || undefined });
      delete nuevo.historia;
      const hs = {};
      for (const id in SAGAS) { const v = f['historia-' + id].value.trim(); if (v && v !== SAGAS[id].retos[o.id]) hs[id] = v; }
      nuevo.historias = Object.keys(hs).length ? hs : undefined;
      const de = n('desde'), ha = n('hasta');
      nuevo.ventana = de != null || ha != null ? [Math.min(de ?? 0, 24), Math.min(ha ?? 24, 24)] : undefined;
      for (const x of ['piezas', 'bocado']) nuevo[x] = n(x);
      delete nuevo.kcal;
      if (!nuevo.reglas.length) return toast('Escribe al menos una regla');
      if (nuevo.ventana && nuevo.ventana[0] >= nuevo.ventana[1]) return toast('La hora de empezar tiene que ser antes que la de terminar');
    } else {
      Object.assign(nuevo, { cuando: f.cuando.value, texto: f.texto.value.trim() });
      const hs = {};
      for (const id in SAGAS) { const v = f['historia-' + id].value.trim(); if (v && v !== SAGAS[id].requisitos[o.id]) hs[id] = v; }
      nuevo.historias = Object.keys(hs).length ? hs : undefined;
      if (!nuevo.texto) return toast('Escribe qué hay que hacer');
    }
    for (const x in nuevo) if (nuevo[x] === undefined) delete nuevo[x];
    const l = [...lista];
    if (i == null) l.push(nuevo); else l[i] = nuevo;
    guardarListas(esR ? l : null, esR ? null : l);
    // Si es lo que te ha tocado hoy, hoy también se ve con los cambios
    cambiarDia(hoy(), d => { const c = esR ? 'or' : 'oq'; if (d[c]) d[c] = d[c].map(x => x.id === nuevo.id ? nuevo : x); });
    cerrarHoja(); render(); toast(i == null ? 'Añadido' : 'Guardado');
  };
}

document.addEventListener('click', ev => {
  const t = ev.target.closest('main [data-pest], main [data-nuevo], main [data-editar], main [data-fabrica]');
  if (!t) return;
  if (t.dataset.pest) { pestEditar = t.dataset.pest; render(); }
  else if ('nuevo' in t.dataset) formEditar(null);
  else if (t.dataset.editar) formEditar(Number(t.dataset.editar));
  else if ('fabrica' in t.dataset && confirm('¿Volver a las listas de fábrica? Se perderán los retos, requisitos y sorpresas que hayas añadido o cambiado.')) {
    try { localStorage.removeItem('superv.misRetos'); localStorage.removeItem('superv.misRequisitos'); localStorage.removeItem('superv.misSorpresas'); } catch { }
    LR = RETOS; LQ = REQUISITOS; LS = SORPRESAS; ordenes.clear(); cambioLocal(); render(); toast('Listas de fábrica');
  }
});

document.addEventListener('click', ev => {
  const b = ev.target.closest('main [data-saga]');
  if (!b || b.dataset.saga === sagaActual()) return;
  elegirSaga(b.dataset.saga);
  render();
  toast(`Saga elegida: ${SAGAS[b.dataset.saga].nombre}`);
});

/* ---------- Render y eventos ---------- */
const RUTAS = { '': vistaHoy, diario: vistaDiario, saga: vistaSaga, editar: vistaEditar, perfil: vistaInfo, info: vistaInfo };
let diaPintado = null;
function render() {
  const ruta = (location.hash.replace(/^#\/?/, '').split('/')[0]) || '';
  const vista = RUTAS[ruta] || vistaHoy;
  diaPintado = hoy();
  const y = scrollY;
  $('#app').innerHTML = `<main>${vista()}</main>
  <nav class="nav">${[['', '🏕️', 'Hoy'], ['diario', '📅', 'Diario'], ['editar', '✏️', 'Editar'], ['perfil', '👤', 'Perfil']].map(([r, e, t]) =>
    `<a href="#/${r}" class="${ruta === r || (ruta === 'info' && r === 'perfil') || (ruta === 'saga' && r === 'diario') || (!RUTAS[ruta] && !r) ? 'on' : ''}"><span aria-hidden="true">${e}</span>${t}</a>`).join('')}</nav>`;
  scrollTo(0, y);
  enlazar();
}

function enlazar() {
  const k = hoy();
  $$('[data-pieza]').forEach(b => b.onclick = () => {
    cambiarDia(k, d => { d.piezas = Math.max(0, (d.piezas || 0) + Number(b.dataset.pieza)); });
    render();
  });
  $$('[data-cambiar]').forEach(b => b.onclick = () => pedirCambio(b.dataset.cambiar));
  $$('main [data-libre]').forEach(b => b.onclick = () => {
    if (!b.dataset.libre) { cambiarDia(k, d => { d.libre = undefined; }); return render(); }
    hoja(`<h2>¿Usar hoy el día libre?</h2><p>Comes lo que quieras, pero el requisito sigue. Solo hay uno por semana.</p>
      <div class="fila-btns"><button type="button" class="btn" data-cerrar>Cancelar</button><button type="button" class="btn primario" data-si>🏖️ Usarlo</button></div>`, ev => {
      if (!ev.target.closest('[data-si]')) return;
      cambiarDia(k, d => { d.libre = true; d.sorpresa = undefined; }); cerrarHoja(); render(); scrollTo(0, 0);
    });
  });
  $$('main [data-planes]').forEach(b => b.onclick = () => {
    if (!b.dataset.planes) { cambiarDia(k, d => { d.planes = undefined; }); return render(); }
    hoja(`<h2>¿Hoy tienes planes?</h2><p>El día se anula: sin reto ni requisito, y tu racha queda en pausa.</p>
      <div class="fila-btns"><button type="button" class="btn" data-cerrar>Cancelar</button><button type="button" class="btn primario" data-si>🎉 Tengo planes</button></div>`, ev => {
      if (!ev.target.closest('[data-si]')) return;
      cambiarDia(k, d => { d.planes = true; d.sorpresa = undefined; }); cerrarHoja(); render(); scrollTo(0, 0);
    });
  });
  $$('[data-borrar-hoy]').forEach(b => b.onclick = () => borrarDeHoy(b.dataset.borrarHoy));
  $$('main [data-prot]').forEach(b => b.onclick = () => {
    const antes = dia(k).prot || 0, g = Math.max(0, antes + Number(b.dataset.prot));
    cambiarDia(k, d => { d.prot = g; });
    render();
    if (antes < PROTEINA && g >= PROTEINA) toast('🥩 ¡120 g de proteína! Objetivo del día cumplido.');
  });
  $$('main [data-comida-libre]').forEach(b => b.onclick = () => {
    if (!b.dataset.comidaLibre) { cambiarDia(k, d => { d.comidaLibre = undefined; }); return render(); }
    hoja(`<h2>¿Usar ahora la comida libre?</h2><p>Esta comida se salta el reto. Solo hay una por semana.</p>
      <div class="fila-btns"><button type="button" class="btn" data-cerrar>Cancelar</button><button type="button" class="btn primario" data-si>🍔 Usarla</button></div>`, ev => {
      if (!ev.target.closest('[data-si]')) return;
      cambiarDia(k, d => { d.comidaLibre = horaAhora(); }); cerrarHoja(); render(); toast('🍔 ¡Que aproveche!');
    });
  });
  const com = $('[data-comida]');
  if (com) com.onclick = () => {
    cambiarDia(k, d => { d.comidas = [...(d.comidas || []), horaAhora()]; });
    render();
    toast(reqDe(k).cuando === 'primera' ? '🏹 ¡Comida cazada! Ya puedes comer.' : '🍽️ Te has ganado esta comida. ¡A comer!');
  };
  // Tareas pendientes: mantener pulsada una y arrastrarla para cambiar el orden
  const lt = $('#tareas-pend');
  if (lt) reordenarPulsando(lt, { item: '.fila-tarea', asa: '.fila-tarea', excluir: '[data-hecha-tarea]', alSoltar: els => {
    const ids = els.map(x => x.dataset.id), pend = ids.map(id => TAREAS.find(t => t.id === id)).filter(Boolean);
    TAREAS = [...pend, ...TAREAS.filter(t => !pend.includes(t))];
    guardarTareas(); render();
  } });
  $$('main [data-tarea]').forEach(b => b.onclick = () => {
    const t = TAREAS.find(x => x.id === b.dataset.tarea);
    if (!t) return toast('Esa tarea ya no está en tu lista');
    const marcar = !t.hecha;
    t.hecha = marcar ? k : undefined;
    if (!marcar) delete t.hecha;
    guardarTareas();
    cambiarDia(k, d => {
      d.comidas = marcar ? [...(d.comidas || []), horaAhora()] : (d.comidas || []).slice(0, -1);
      if ('lugar' in b.dataset) d.tareaLugar = marcar ? { id: t.id, t: t.t } : undefined;
    });
    render();
    if (marcar) toast('🎉 ¡Tarea hecha! A comer.');
  });
  $$('main [data-ir-tareas]').forEach(a => a.onclick = () => { pestEditar = 'tareas'; });
  const qc = $('[data-quitar-comida]');
  if (qc) qc.onclick = () => { cambiarDia(k, d => { d.comidas = (d.comidas || []).slice(0, -1); }); render(); };
  $$('main [data-res]').forEach(b => b.onclick = () => {
    const res = b.dataset.res, antes = logros();
    cambiarDia(k, d => { d.res = res || undefined; });
    avisarLogros(antes);
    render();
    if (res === 'ok') celebrar();
  });
  // Calculadora de kcal: kcal por X gramos × los gramos que has comido
  const cNum = id => parseFloat(($(id)?.value || '').replace(',', '.'));
  const calcular = () => {
    const kcal = cNum('#c-kcal'), por = cNum('#c-por'), g = cNum('#c-gramos'), r = kcal / por * g;
    $('#c-res').textContent = kcal >= 0 && por > 0 && g >= 0 && isFinite(r) ? `${Math.round(r).toLocaleString('es-ES')} kcal` : '—';
  };
  $$('.calc input').forEach(i => i.oninput = calcular);
  const nota = $('#nota');
  if (nota) {
    nota.oninput = () => cambiarDia(k, d => { d.nota = nota.value.trim() ? nota.value : undefined; });
    nota.onchange = () => { const h = $('main .historia'); if (h) h.outerHTML = bloqueHistoria(k); };
  }
  $$('main [data-dia]').forEach(b => b.onclick = () => abrirDia(b.dataset.dia));
  enlazarPeso();
  enlazarDiario();
  $$('[data-leer-saga]').forEach(b => b.onclick = () => { sagaLeida = b.dataset.leerSaga; render(); });
  const irHoy = $('[data-ir-hoy]');
  if (irHoy) irHoy.onclick = ev => { ev.preventDefault(); ($(`#cap-${k}`) || $$('.capitulo').at(-1))?.scrollIntoView({ block: 'start' }); };
  $$('[data-mes]').forEach(b => b.onclick = () => {
    const [y, m] = mesVisto.split('-').map(Number), d = new Date(y, m - 1 + Number(b.dataset.mes), 1);
    mesVisto = `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
    render();
  });
  enlazarSync();
  const ex = $('#exportar');
  if (ex) ex.onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'supervivencia', formato: 1, inicio: inicio(), dias: DIAS, misRetos: leer('misRetos', null), misRequisitos: leer('misRequisitos', null), misSorpresas: leer('misSorpresas', null), perfil: leer('perfil', null), tareas: TAREAS }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `supervivencia-${hoy()}.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const im = $('#importar');
  if (im) im.onchange = async () => {
    try {
      const j = JSON.parse(await im.files[0].text());
      if (j.app !== 'supervivencia' || typeof j.dias !== 'object') throw 0;
      DIAS = { ...DIAS, ...j.dias }; guardar('dias', DIAS);
      if (j.inicio && j.inicio < inicio()) guardar('inicio', j.inicio);
      if (j.perfil && typeof j.perfil === 'object') guardar('perfil', j.perfil);
      if (Array.isArray(j.tareas)) { const ids = new Set(TAREAS.map(x => x.id)); TAREAS = [...TAREAS, ...j.tareas.filter(x => x?.id && x.t && !ids.has(x.id))]; guardarTareas(); }
      if (Array.isArray(j.misSorpresas) && j.misSorpresas.length) { LS = j.misSorpresas; guardar('misSorpresas', LS); }
      if (Array.isArray(j.misRetos) || Array.isArray(j.misRequisitos)) guardarListas(Array.isArray(j.misRetos) ? j.misRetos : null, Array.isArray(j.misRequisitos) ? j.misRequisitos : null);
      toast('Copia recuperada'); render();
    } catch { toast('Ese archivo no es una copia de Supervivencia'); }
  };
}

// El bocado de la tortuga se pulsa desde el reloj, que se repinta solo
document.addEventListener('click', ev => {
  if (!ev.target.closest('[data-bocado]')) return;
  cambiarDia(hoy(), d => { d.bocado = Date.now(); });
  pintarReloj();
});
function pintarReloj() {
  const r = $('#reloj');
  if (r) r.innerHTML = reloj(retoDe(hoy()), hoy());
}

function celebrar() {
  const c = document.createElement('div');
  c.className = 'celebra';
  c.innerHTML = '<span>🏆</span><b>¡Has sobrevivido!</b>';
  document.body.append(c);
  setTimeout(() => c.remove(), 1800);
}

let toastT;
function toast(t) {
  const el = $('#toast'); el.textContent = t; el.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2400);
}

// Cada segundo: si cambió el día, se pinta lo nuevo; si no, solo el reloj (cada segundo si hay cuenta atrás de bocado)
let tic = 0;
setInterval(() => {
  if (hoy() !== diaPintado) { if (!$('.fondo')) render(); return; }
  tic++;
  if (retoDe(hoy()).bocado || tic % 20 === 0) pintarReloj();
}, 1000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && hoy() !== diaPintado) render(); });
addEventListener('hashchange', () => { cerrarHoja(); render(); scrollTo(0, 0); });

/* ---------- Sincronización con tu hoja de Google (la misma que Entreno) ----------
 * Cada cosa es una fila: sv_dias (un día), sv_tareas, sv_retos y sv_requisitos (solo si has editado las listas)
 * y sv_ajustes (inicio, perfil). Gana el cambio más reciente de cada fila.
 * base = cómo estaba cada fila la última vez que se habló con la hoja; pend = filas cambiadas aquí desde entonces. */
const SV_COLS = {
  sv_dias: ['id', 'resultado', 'nota', 'datos'],
  sv_tareas: ['id', 'tarea', 'hecha', 'orden'],
  sv_retos: ['id', 'nombre', 'datos', 'orden'],
  sv_requisitos: ['id', 'nombre', 'datos', 'orden'],
  sv_ajustes: ['id', 'valor'],
};
const SV_TABLAS = Object.keys(SV_COLS);
const ahoraISO = () => new Date().toISOString();
const conexion = () => leer('conexion', null);
let estadoSync = 'local', errorSync = '', sincronizandoYa = false, otraSync = false, timerSync, timerDetectar;

/** Las filas que salen de lo que hay en este móvil: { tabla: { id: [valores en el orden de las columnas] } } */
function filasLocales() {
  const f = Object.fromEntries(SV_TABLAS.map(t => [t, {}]));
  const fila = (t, o) => { f[t][o.id] = SV_COLS[t].map(c => o[c] == null ? '' : String(o[c])); };
  for (const [k, d] of Object.entries(DIAS)) fila('sv_dias', { id: k, resultado: d.res === 'ok' ? 'superado' : d.res === 'ko' ? 'caído' : '', nota: d.nota, datos: JSON.stringify(d) });
  TAREAS.forEach((t, i) => fila('sv_tareas', { id: t.id, tarea: t.t, hecha: t.hecha, orden: i }));
  for (const [clave, t] of [['misRetos', 'sv_retos'], ['misRequisitos', 'sv_requisitos']]) {
    const l = leer(clave, null);
    if (Array.isArray(l)) l.forEach((o, i) => fila(t, { id: o.id, nombre: o.t, datos: JSON.stringify(o), orden: i }));
  }
  fila('sv_ajustes', { id: 'inicio', valor: inicio() });
  const p = leer('perfil', null);
  if (p) fila('sv_ajustes', { id: 'perfil', valor: JSON.stringify(p) });
  const ms = leer('misSorpresas', null);
  if (Array.isArray(ms)) fila('sv_ajustes', { id: 'sorpresas', valor: JSON.stringify(ms) });
  return f;
}
const claveP = (t, id) => t + '|' + id;
/** Apunta como pendiente cada fila que ya no es como la última vez que se sincronizó */
function detectarCambios() {
  const base = leer('syncBase', {}), pend = leer('syncPend', {}), loc = filasLocales();
  for (const t of SV_TABLAS) {
    const b = base[t] || {}, l = loc[t];
    for (const id of new Set([...Object.keys(b), ...Object.keys(l)])) {
      const cur = l[id] ? JSON.stringify(l[id]) : null, k = claveP(t, id);
      if (cur === (b[id] ?? null)) delete pend[k];
      else if (!pend[k] || pend[k].h !== cur) pend[k] = { m: ahoraISO(), h: cur };
    }
  }
  guardarSilencio('syncPend', pend);
  return pend;
}
// Guardar sin volver a avisar de un cambio (lo que llega de la hoja)
function guardarSilencio(k, v) { try { if (v == null) localStorage.removeItem('superv.' + k); else localStorage.setItem('superv.' + k, JSON.stringify(v)); } catch { } }
/** Lo llama guardar(): algo de lo que se sincroniza ha cambiado */
function cambioLocal() {
  if (!SYNC_LISTA) return;
  clearTimeout(timerDetectar);
  timerDetectar = setTimeout(() => { detectarCambios(); if (conexion()) { estadoSync = 'pendiente'; pintarSync(); programarSync(1500); } }, 400);
}
function programarSync(ms = 0) { clearTimeout(timerSync); timerSync = setTimeout(sincronizar, ms); }

async function apiHoja(cuerpo) {
  const c = conexion();
  const r = await fetch(c.url, { method: 'POST', body: JSON.stringify({ ...cuerpo, clave: c.clave }) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  let j;
  try { j = await r.json(); } catch { throw new Error('La URL no devuelve datos válidos'); }
  if (!j.ok) throw new Error(j.error || 'Error desconocido');
  return j;
}

/** Convierte las filas de la hoja en lo que usa la app y lo guarda en el móvil */
function aplicarFilas(filas) {
  const vals = (t, id) => { const a = JSON.parse(filas[t][id]); return Object.fromEntries(SV_COLS[t].map((c, i) => [c, a[i]])); };
  const porOrden = t => Object.keys(filas[t]).map(id => vals(t, id)).sort((a, b) => Number(a.orden) - Number(b.orden));
  const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
  const dias = {};
  for (const id of Object.keys(filas.sv_dias)) { const d = json(vals('sv_dias', id).datos, null); if (d && typeof d === 'object') dias[id] = d; }
  DIAS = dias; guardarSilencio('dias', DIAS);
  TAREAS = porOrden('sv_tareas').map(x => x.hecha ? { id: x.id, t: x.tarea, hecha: x.hecha } : { id: x.id, t: x.tarea });
  guardarSilencio('tareas', TAREAS);
  const lr = porOrden('sv_retos').map(x => json(x.datos, null)).filter(Boolean);
  const lq = porOrden('sv_requisitos').map(x => json(x.datos, null)).filter(Boolean);
  guardarSilencio('misRetos', lr.length ? lr : null); guardarSilencio('misRequisitos', lq.length ? lq : null);
  LR = lr.length ? lr : RETOS; LQ = lq.length ? lq : REQUISITOS; ordenes.clear();
  if (filas.sv_ajustes.inicio) guardarSilencio('inicio', vals('sv_ajustes', 'inicio').valor);
  if (filas.sv_ajustes.perfil) guardarSilencio('perfil', json(vals('sv_ajustes', 'perfil').valor, {}));
  const ms = filas.sv_ajustes.sorpresas ? json(vals('sv_ajustes', 'sorpresas').valor, null) : null;
  guardarSilencio('misSorpresas', Array.isArray(ms) && ms.length ? ms : null);
  LS = Array.isArray(ms) && ms.length ? ms : SORPRESAS;
}

async function sincronizar() {
  if (!conexion()) { estadoSync = 'local'; return pintarSync(); }
  if (sincronizandoYa) { otraSync = true; return; }
  if (!navigator.onLine) { estadoSync = 'offline'; return pintarSync(); }
  sincronizandoYa = true; estadoSync = 'sync'; pintarSync();
  const antes = JSON.stringify([DIAS, TAREAS, LR, LQ, LS, inicio(), leer('perfil', null)]);
  const primera = !leer('syncHecha', false);
  try {
    const pend = detectarCambios(), enviados = primera ? {} : { ...pend };
    // La primera vez solo se lee: lo que ya hay en la hoja manda, y lo que solo está en este móvil se sube después
    const cambios = Object.entries(enviados).map(([k, p]) => {
      const i = k.indexOf('|'), t = k.slice(0, i), id = k.slice(i + 1);
      const datos = p.h ? Object.fromEntries(SV_COLS[t].map((c, j) => [c, JSON.parse(p.h)[j]])) : { id };
      return { tabla: t, datos: { ...datos, modificado: p.m, borrado: p.h ? '' : '1' } };
    });
    const res = await apiHoja({ accion: 'sync', tablas: SV_TABLAS, cambios });
    if (SV_TABLAS.some(t => !Array.isArray(res[t]))) throw new Error('Falta actualizar el script de la hoja');
    const base = {};
    for (const t of SV_TABLAS) {
      base[t] = {};
      for (const r of res[t]) if (r.id && r.borrado !== '1') base[t][r.id] = JSON.stringify(SV_COLS[t].map(c => r[c] ?? ''));
    }
    // Lo enviado ya está en la hoja; lo que cambió mientras tanto sigue pendiente
    const ahoraPend = leer('syncPend', {});
    for (const k of Object.keys(enviados)) if (ahoraPend[k]?.m === enviados[k].m && ahoraPend[k]?.h === enviados[k].h) delete ahoraPend[k];
    if (primera) for (const k of Object.keys(ahoraPend)) {
      const i = k.indexOf('|'), t = k.slice(0, i), id = k.slice(i + 1);
      if (base[t][id] && !(t === 'sv_ajustes' && id === 'inicio')) delete ahoraPend[k];   // ya estaba en la hoja: manda la hoja
    }
    // Lo que verás: la hoja + lo pendiente de este móvil
    const filas = JSON.parse(JSON.stringify(base));
    for (const [k, p] of Object.entries(ahoraPend)) {
      const i = k.indexOf('|'), t = k.slice(0, i), id = k.slice(i + 1);
      if (p.h) filas[t][id] = p.h; else delete filas[t][id];
    }
    // El día de inicio: el más antiguo de los dos
    const ini = filas.sv_ajustes.inicio && JSON.parse(filas.sv_ajustes.inicio)[1], iniHoja = base.sv_ajustes.inicio && JSON.parse(base.sv_ajustes.inicio)[1];
    if (ini && iniHoja && iniHoja < ini) { filas.sv_ajustes.inicio = base.sv_ajustes.inicio; delete ahoraPend[claveP('sv_ajustes', 'inicio')]; }
    aplicarFilas(filas);
    guardarSilencio('syncBase', base);
    guardarSilencio('syncPend', ahoraPend);
    guardarSilencio('syncHecha', true);
    guardarSilencio('syncUltima', ahoraISO());
    errorSync = '';
    estadoSync = Object.keys(detectarCambios()).length ? 'pendiente' : 'ok';
    if (primera || estadoSync === 'pendiente') otraSync = true;
  } catch (e) {
    estadoSync = !navigator.onLine || e instanceof TypeError ? 'offline' : 'error';
    errorSync = e.message;
    console.warn('Sync:', e);
  } finally {
    sincronizandoYa = false;
    pintarSync();
    const cambio = JSON.stringify([DIAS, TAREAS, LR, LQ, LS, inicio(), leer('perfil', null)]) !== antes;
    const escribiendo = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if (cambio && !escribiendo && !$('.fondo')) render();
    if (otraSync && estadoSync !== 'error') { otraSync = false; programarSync(500); }
  }
}

function textoSync() {
  const n = Object.keys(leer('syncPend', {})).length, pl = n > 1 ? 's' : '';
  switch (estadoSync) {
    case 'local': return 'Solo en este móvil';
    case 'sync': return 'Sincronizando…';
    case 'offline': return n ? `Sin conexión · ${n} cambio${pl} pendiente${pl}` : 'Sin conexión';
    case 'error': return `Error al sincronizar${errorSync ? `: ${errorSync}` : ''}`;
    case 'pendiente': return `${n} cambio${pl} pendiente${pl}`;
    default: return 'Sincronizado';
  }
}
function pintarSync() { const el = $('#estado-sync'); if (el) { el.className = 'estado-sync e-' + estadoSync; el.textContent = textoSync(); } }

/** La conexión de Entreno (está en este mismo móvil y en la misma web, así que se puede leer) */
function conexionEntreno() {
  return new Promise(res => {
    let r;
    try { r = indexedDB.open('entreno', 1); } catch { return res(null); }
    r.onupgradeneeded = () => r.result.createObjectStore('kv');   // igual que Entreno, por si aún no existe
    r.onerror = () => res(null);
    r.onsuccess = () => {
      try {
        const db = r.result, q = db.transaction('kv', 'readonly').objectStore('kv').get('config');
        q.onsuccess = () => { db.close(); const c = q.result; res(c?.url && c?.clave ? { url: c.url, clave: c.clave } : null); };
        q.onerror = () => { db.close(); res(null); };
      } catch { res(null); }
    };
  });
}
async function conectar(c) {
  const previa = conexion();
  guardarSilencio('conexion', c);
  try { await apiHoja({ accion: 'ping' }); }
  catch (e) { guardarSilencio('conexion', previa); throw e; }
  guardarSilencio('sinConexion', null);
  guardarSilencio('syncHecha', null); guardarSilencio('syncBase', null);
  detectarCambios();
  await sincronizar();
}
/** Al abrir: si aún no está conectada y Entreno sí, usa la misma conexión */
async function iniciarSync() {
  SYNC_LISTA = true;
  if (!conexion() && !leer('sinConexion', false)) {
    const c = await conexionEntreno();
    if (c) { guardarSilencio('conexion', c); guardarSilencio('syncHecha', null); guardarSilencio('syncBase', null); }
  }
  if (conexion()) sincronizar(); else { estadoSync = 'local'; pintarSync(); }
}
addEventListener('online', () => programarSync());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && conexion()) programarSync(); });

function bloqueSync() {
  const c = conexion();
  return `<section class="card texto">
    <h3>☁️ Tu hoja de Google</h3>
    ${c ? `<p>Supervivencia se guarda en la misma hoja que Entreno, en las pestañas que empiezan por <b>sv_</b>. Así tienes lo mismo en todos tus móviles y no se pierde nada.</p>
      <p id="estado-sync" class="estado-sync e-${estadoSync}">${esc(textoSync())}</p>
      <div class="fila-btns"><button class="btn" type="button" id="sync-ya">Sincronizar ahora</button>
        <button class="btn" type="button" id="desconectar">Desconectar</button></div>`
    : `<p>Ahora mismo todo se guarda solo en este móvil. Conéctala a tu hoja de Google (la misma que usa Entreno) para no perder nada y tenerlo en todos tus móviles.</p>
      <button class="btn primario ancho" type="button" id="conectar-entreno">Usar la conexión de Entreno</button>
      <details class="mano"><summary>Poner la URL y la clave a mano</summary>
        <form id="f-conexion" class="form-editar" autocomplete="off">
          <label class="campo"><span>URL del script</span><input type="url" name="url" required placeholder="https://script.google.com/macros/s/…/exec"></label>
          <label class="campo"><span>Clave</span><input type="password" name="clave" required autocomplete="off"></label>
          <button class="btn primario ancho" type="submit">Conectar</button></form></details>`}
  </section>`;
}
function enlazarSync() {
  const ya = $('#sync-ya');
  if (ya) ya.onclick = () => sincronizar();
  const des = $('#desconectar');
  if (des) des.onclick = () => {
    if (!confirm('¿Desconectar de la hoja? Lo que ya está en la hoja se queda allí; este móvil dejará de sincronizar.')) return;
    guardarSilencio('conexion', null); guardarSilencio('sinConexion', true); estadoSync = 'local'; render(); toast('Desconectada: solo en este móvil');
  };
  const ce = $('#conectar-entreno');
  if (ce) ce.onclick = async () => {
    const c = await conexionEntreno();
    if (!c) return toast('Entreno no está conectada en este móvil: pon la URL y la clave a mano');
    ce.disabled = true; ce.textContent = 'Conectando…';
    try { await conectar(c); toast('Conectada a tu hoja'); } catch (e) { toast('No se pudo conectar: ' + e.message); }
    render();
  };
  const f = $('#f-conexion');
  if (f) f.onsubmit = async ev => {
    ev.preventDefault();
    const b = $('button[type=submit]', f); b.disabled = true; b.textContent = 'Conectando…';
    try { await conectar({ url: f.url.value.trim(), clave: f.clave.value }); toast('Conectada a tu hoja'); render(); }
    catch (e) { toast('No se pudo conectar: ' + e.message); b.disabled = false; b.textContent = 'Conectar'; }
  };
}

/* ---------- Actualizaciones de la app ---------- */
async function registrarSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !location.search.includes('sw')) return;
  let reg;
  try { reg = await navigator.serviceWorker.register('sw.js'); } catch { return; }
  const avisar = () => { if (reg.waiting && navigator.serviceWorker.controller) mostrarActualizacion(reg); };
  avisar();
  reg.addEventListener('updatefound', () => {
    const nuevo = reg.installing;
    nuevo?.addEventListener('statechange', () => { if (nuevo.state === 'installed') avisar(); });
  });
  let recargando = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (recargando || !mostrarActualizacion.pulsado) return;
    recargando = true; location.reload();
  });
  const comprobar = () => reg.update().catch(() => {});
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') comprobar(); });
  setInterval(comprobar, 30 * 60 * 1000);
}
function mostrarActualizacion(reg) {
  if ($('#actualizar')) return;
  const b = document.createElement('div');
  b.id = 'actualizar';
  b.innerHTML = '<span>Hay una versión nueva de la app</span><button class="btn primario" type="button">Actualizar</button>';
  $('button', b).onclick = () => {
    mostrarActualizacion.pulsado = true;
    $('button', b).disabled = true; $('button', b).textContent = 'Actualizando…';
    if (reg.waiting) reg.waiting.postMessage('actualizar'); else location.reload();
  };
  document.body.append(b);
}

// Primero se leen los datos de Entreno (para que el requisito de hoy ya cuadre con ellos)
cargarEntreno().finally(() => { render(); avisoInicial(); });
registrarSW();
iniciarSync();
// Al volver a la app (por ejemplo, desde Entreno), se vuelven a leer
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  cargarEntreno().then(() => { if (!document.querySelector('.fondo') && !document.activeElement?.matches?.('input, textarea')) render(); });
});
