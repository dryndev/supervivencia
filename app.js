'use strict';
/* Supervivencia: un reto de comida al día, el mismo para todo el mundo.
   Los datos se guardan solo en este móvil (localStorage, claves «superv.*»). */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const leer = (k, d) => { try { const v = localStorage.getItem('superv.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const guardar = (k, v) => { try { localStorage.setItem('superv.' + k, JSON.stringify(v)); } catch { toast('No se pudo guardar en este móvil'); } };

const TIPOS = { ayuno: 'Ayuno', mono: 'Monodieta', kcal: 'Racionamiento', veto: 'Prohibición', prueba: 'Prueba' };
const HORA_REVELAR = 21;   // a esta hora se ve el reto de mañana, para poder prepararse

/* ---------- Fechas ---------- */
const dos = n => String(n).padStart(2, '0');
const claveDe = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const fechaDe = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const sumarDias = (k, n) => { const d = fechaDe(k); d.setDate(d.getDate() + n); return claveDe(d); };
const hoy = () => claveDe(new Date());
const numDia = k => { const [y, m, d] = k.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 0, 1)) / 864e5); };
const fechaLarga = k => fechaDe(k).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
const horaTxt = h => h >= 24 ? 'medianoche' : `${dos(Math.floor(h))}:${dos(Math.round((h % 1) * 60))}`;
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
/** Cada «ciclo» de N días reparte los N retos en un orden barajado: no se repite ninguno hasta agotarlos */
function barajar(ciclo) {
  const r = mulberry32(hash('supervivencia/' + ciclo)), o = RETOS.map((_, i) => i);
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; }
  return o;
}
const ordenes = new Map();
function orden(ciclo) {
  if (!ordenes.has(ciclo)) {
    const o = barajar(ciclo), anterior = barajar(ciclo - 1);
    if (o[0] === anterior[anterior.length - 1]) [o[0], o[1]] = [o[1], o[0]];   // que no se repita al cambiar de ciclo
    ordenes.set(ciclo, o);
  }
  return ordenes.get(ciclo);
}
function retoDe(k) {
  const n = numDia(k), N = RETOS.length;
  return RETOS[orden(Math.floor(n / N))[((n % N) + N) % N]];
}

/* ---------- Datos ---------- */
// dias = { 'YYYY-MM-DD': { res: 'ok' | 'ko', kcal: [{ v, n, h }], nota } }
let DIAS = leer('dias', {});
const dia = k => DIAS[k] || {};
function cambiarDia(k, f) {
  const d = { ...dia(k) };
  f(d);
  if (!d.res && !d.nota && !(d.kcal || []).length) delete DIAS[k]; else DIAS[k] = d;
  guardar('dias', DIAS);
}
if (!leer('inicio')) guardar('inicio', hoy());
const inicio = () => leer('inicio', hoy());
const kcalDe = k => (dia(k).kcal || []).reduce((a, x) => a + x.v, 0);

function rachas() {
  let actual = 0, mejor = 0, run = 0;
  const h = hoy();
  let k = dia(h).res ? h : sumarDias(h, -1);
  while (dia(k).res === 'ok') { actual++; k = sumarDias(k, -1); }
  const claves = Object.keys(DIAS).filter(x => x <= h).sort();
  let prev = null;
  for (const c of claves) {
    if (DIAS[c].res === 'ok') { run = prev && sumarDias(prev, 1) === c ? run + 1 : 1; prev = c; }
    else { run = 0; prev = null; }
    mejor = Math.max(mejor, run);
  }
  const vals = claves.map(c => DIAS[c].res).filter(Boolean);
  return { actual, mejor, ok: vals.filter(v => v === 'ok').length, ko: vals.filter(v => v === 'ko').length };
}

/* ---------- Piezas ---------- */
const calaveras = d => `<span class="dif" aria-label="Dificultad ${d} de 5" title="Dificultad ${d} de 5">${'💀'.repeat(d)}<span class="dif-off">${'💀'.repeat(5 - d)}</span></span>`;
const ESTADO = { ok: '✅ Superado', ko: '💀 Caído' };

/** Estado de la ventana para comer (solo tiene sentido hoy) */
function reloj(r) {
  const ahora = new Date(), h = ahora.getHours() + ahora.getMinutes() / 60 + ahora.getSeconds() / 3600;
  const finDia = (24 - h) * 60;
  const partes = [];
  if (r.ventana) {
    const [a, b] = r.ventana;
    if (h < a) partes.push(`<div class="reloj cerrado"><b>🔒 Cocina cerrada</b><span>Abre a las ${horaTxt(a)} · faltan ${durTxt((a - h) * 60)}</span></div>`);
    else if (h < b) partes.push(`<div class="reloj abierto"><b>🍽️ Puedes comer</b><span>${b >= 24 ? 'Hasta el final del día' : `Cierra a las ${horaTxt(b)} · quedan ${durTxt((b - h) * 60)}`}</span></div>`);
    else partes.push(`<div class="reloj cerrado"><b>🔒 Cocina cerrada hasta mañana</b><span>Aguanta: quedan ${durTxt(finDia)} para el siguiente reto</span></div>`);
  }
  partes.push(`<p class="fin-dia">⏱️ Este reto termina en ${durTxt(finDia)}</p>`);
  return partes.join('');
}

function tarjetaReto(r, k, { grande = false } = {}) {
  return `<article class="reto ${grande ? 'grande' : ''}">
    <div class="reto-cab"><span class="emoji" aria-hidden="true">${r.e}</span>
      <div><span class="tipo">${TIPOS[r.tipo]}</span><h2>${esc(r.t)}</h2>${calaveras(r.d)}</div></div>
    <ul class="reglas">${r.reglas.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    ${r.tipo === 'ayuno' || r.ventana ? '<p class="nota">Agua, café solo, té e infusiones sin azúcar están siempre permitidos.</p>' : ''}
    ${r.tip ? `<p class="tip">💡 ${esc(r.tip)}</p>` : ''}
  </article>`;
}

function bloqueKcal(r, k) {
  if (!r.kcal) return '';
  const lista = dia(k).kcal || [], total = kcalDe(k), quedan = r.kcal - total, pct = Math.min(100, total / r.kcal * 100);
  return `<section class="card kcal">
    <div class="kcal-cab"><h3>Raciones de hoy</h3><span class="${quedan < 0 ? 'pasado' : ''}">${total} / ${r.kcal} kcal</span></div>
    <div class="barra"><i style="width:${pct}%" class="${quedan < 0 ? 'pasado' : ''}"></i></div>
    <p class="nota">${quedan >= 0 ? `Te quedan <b>${quedan} kcal</b>.` : `Te has pasado <b>${-quedan} kcal</b>.`}</p>
    <form id="f-kcal" class="fila-kcal" autocomplete="off">
      <input name="n" placeholder="Qué (opcional)" maxlength="40">
      <input name="v" type="number" inputmode="numeric" min="1" max="5000" placeholder="kcal" required>
      <button class="btn primario" type="submit">Añadir</button>
    </form>
    ${lista.length ? `<ul class="lista-kcal">${lista.map((x, i) => `<li><span class="h">${esc(x.h || '')}</span><span>${esc(x.n || 'Sin nombre')}</span><b>${x.v}</b><button type="button" class="x" data-borrar="${i}" aria-label="Borrar">✕</button></li>`).join('')}</ul>` : ''}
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

/* ---------- Vistas ---------- */
function vistaHoy() {
  const k = hoy(), r = retoDe(k), ahora = new Date();
  const manana = sumarDias(k, 1), revelado = ahora.getHours() >= HORA_REVELAR;
  const { actual } = rachas();
  return `
  <header class="cab"><div><p class="sub">Día ${numDia(k) + 1} · ${fechaLarga(k)}</p><h1>El reto de hoy</h1></div>
    ${actual ? `<span class="racha" title="Racha de días superados">🔥 ${actual}</span>` : ''}</header>
  ${tarjetaReto(r, k, { grande: true })}
  <div id="reloj">${reloj(r)}</div>
  ${bloqueKcal(r, k)}
  ${bloqueResultado(k, true)}
  <section class="card">
    <label class="campo"><span>Diario de supervivencia</span>
    <textarea id="nota" rows="3" maxlength="1000" placeholder="Cómo lo llevas, qué comiste, qué aprendiste…">${esc(dia(k).nota || '')}</textarea></label>
  </section>
  <section class="manana ${revelado ? 'visto' : ''}">
    ${revelado ? `<p class="sub">Mañana te toca</p>${tarjetaReto(retoDe(manana), manana)}`
      : `<p>🔮 El reto de mañana se revela a las ${HORA_REVELAR}:00, para que te dé tiempo a prepararte.</p>`}
  </section>`;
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
    const cls = k > h ? 'futuro' : res || (k < inicio() ? 'antes' : 'pend');
    celdas.push(`<button type="button" class="dia ${cls} ${k === h ? 'hoy' : ''}" data-dia="${k}" aria-label="${fechaLarga(k)}${res ? ', ' + ESTADO[res] : ''}">
      <span>${d}</span>${k <= h ? `<i aria-hidden="true">${res === 'ok' ? '✓' : res === 'ko' ? '✕' : retoDe(k).e}</i>` : ''}</button>`);
  }
  const s = rachas(), total = s.ok + s.ko;
  const nombreMes = primero.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  const recientes = Object.keys(DIAS).filter(k => k <= h).sort().reverse().slice(0, 30);
  return `
  <header class="cab"><div><p class="sub">Tu historial</p><h1>Diario</h1></div></header>
  <section class="stats">
    <div class="stat"><b>${s.actual}</b><span>Racha actual</span></div>
    <div class="stat"><b>${s.mejor}</b><span>Mejor racha</span></div>
    <div class="stat"><b>${s.ok}</b><span>Superados</span></div>
    <div class="stat"><b>${total ? Math.round(s.ok / total * 100) + '%' : '–'}</b><span>Éxito</span></div>
  </section>
  <section class="card cal">
    <div class="cal-cab"><button type="button" class="btn icono" data-mes="-1" aria-label="Mes anterior">‹</button>
      <h3>${nombreMes}</h3><button type="button" class="btn icono" data-mes="1" aria-label="Mes siguiente">›</button></div>
    <div class="semana">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div>
    <div class="rejilla">${celdas.join('')}</div>
    <p class="leyenda"><span><i class="ok"></i>Superado</span><span><i class="ko"></i>Caído</span><span><i class="pend"></i>Sin marcar</span></p>
  </section>
  ${recientes.length ? `<h2 class="sec">Últimos días</h2><section class="card lista-dias">${recientes.map(k => {
    const r = retoDe(k), d = DIAS[k];
    return `<button type="button" class="fila-dia" data-dia="${k}"><span class="emoji-p">${r.e}</span>
      <span><b>${esc(r.t)}</b><small>${fechaLarga(k)}${d.nota ? ' · ' + esc(d.nota.slice(0, 50)) : ''}</small></span>
      <span class="res-p">${d.res === 'ok' ? '✅' : d.res === 'ko' ? '💀' : '·'}</span></button>`;
  }).join('')}</section>` : '<p class="vacio">Aún no has marcado ningún día. Supera el reto de hoy y aparecerá aquí.</p>'}`;
}

function vistaInfo() {
  return `
  <header class="cab"><div><p class="sub">Supervivencia</p><h1>Cómo funciona</h1></div></header>
  <section class="card texto">
    <h3>🎲 Un reto al día</h3>
    <p>Cada día a medianoche toca un reto nuevo. No se puede cambiar: te tocó el que te tocó.</p>
    <p>El sorteo usa la misma semilla para todo el mundo, así que el mismo día a todos nos toca el mismo reto. Hasta que no salen los ${RETOS.length} retos, ninguno se repite.</p>
    <p>El reto de mañana se ve a partir de las ${HORA_REVELAR}:00, para que puedas hacer la compra o preparar la comida.</p>
  </section>
  <section class="card texto aviso">
    <h3>⚠️ Sobrevivir, no hacerse daño</h3>
    <ul>
      <li>Bebe agua siempre. Ningún reto limita el agua.</li>
      <li>Si te mareas, te encuentras mal o tienes que conducir o trabajar con riesgo, come. Rendirse a tiempo también es sobrevivir.</li>
      <li>No hagas estos retos si estás embarazada o dando el pecho, si eres menor, si tienes diabetes u otra enfermedad que dependa de lo que comes, o si has tenido problemas con la comida. Ante la duda, pregunta a tu médico.</li>
      <li>Los retos son de un día. No encadenes varios días de ayuno o de pocas calorías.</li>
    </ul>
  </section>
  <section class="card texto">
    <h3>💾 Tus datos</h3>
    <p>Todo se guarda solo en este móvil. Haz una copia de vez en cuando.</p>
    <div class="fila-btns"><button class="btn" type="button" id="exportar">Guardar copia</button>
      <label class="btn">Recuperar copia<input type="file" id="importar" accept="application/json,.json" hidden></label></div>
  </section>
  <p class="version">Supervivencia v1 · ${RETOS.length} retos</p>`;
}

/* ---------- Hoja (detalle de un día) ---------- */
function abrirDia(k) {
  const h = hoy();
  if (k === h) { location.hash = '#/'; return; }
  let cuerpo;
  if (k > h) {
    const revela = k === sumarDias(h, 1) && new Date().getHours() >= HORA_REVELAR;
    cuerpo = revela ? `<p class="sub">Mañana te toca</p>${tarjetaReto(retoDe(k), k)}`
      : `<p class="secreto">🔒 Este reto todavía es secreto.<br><small>Se revela la víspera a las ${HORA_REVELAR}:00.</small></p>`;
  } else {
    const r = retoDe(k), d = dia(k);
    cuerpo = `${tarjetaReto(r, k)}
      ${r.kcal && kcalDe(k) ? `<p class="nota">Apuntaste ${kcalDe(k)} de ${r.kcal} kcal.</p>` : ''}
      ${d.nota ? `<p class="nota-dia">${esc(d.nota)}</p>` : ''}
      ${bloqueResultado(k, false)}`;
  }
  hoja(`<div class="hoja-cab"><h2>${fechaLarga(k)}</h2><button type="button" class="btn icono" data-cerrar aria-label="Cerrar">✕</button></div>${cuerpo}`, k);
}
function hoja(html, k) {
  cerrarHoja();
  const fondo = document.createElement('div');
  fondo.className = 'fondo';
  fondo.innerHTML = `<div class="hoja" role="dialog" aria-modal="true">${html}</div>`;
  fondo.onclick = ev => {
    if (ev.target === fondo || ev.target.closest('[data-cerrar]')) return cerrarHoja();
    const b = ev.target.closest('[data-res]');
    if (b && k) { cambiarDia(k, d => { d.res = b.dataset.res || undefined; }); render(); abrirDia(k); }
  };
  document.body.append(fondo);
}
const cerrarHoja = () => $('.fondo')?.remove();

function avisoInicial() {
  if (leer('aviso')) return;
  hoja(`<h2>🏕️ Bienvenido a Supervivencia</h2>
    <p>Cada día te toca un reto de comida: ayunos, monodietas, raciones mínimas… El mismo para todo el mundo y sin cambios.</p>
    <p><b>Antes de empezar:</b> bebe agua siempre, toma tus vitaminas y, si te encuentras mal, come. Si estás embarazada, eres menor, tienes diabetes u otra enfermedad, o has tenido problemas con la comida, no hagas estos retos sin hablar con tu médico.</p>
    <button class="btn primario ancho" type="button" data-cerrar>Entendido, que empiece la supervivencia</button>`);
  guardar('aviso', true);
}

/* ---------- Render y eventos ---------- */
const RUTAS = { '': vistaHoy, diario: vistaDiario, info: vistaInfo };
let diaPintado = null;
function render() {
  const ruta = (location.hash.replace(/^#\/?/, '').split('/')[0]) || '';
  const vista = RUTAS[ruta] || vistaHoy;
  diaPintado = hoy();
  $('#app').innerHTML = `<main>${vista()}</main>
  <nav class="nav">${[['', '🏕️', 'Hoy'], ['diario', '📅', 'Diario'], ['info', '🧭', 'Info']].map(([r, e, t]) =>
    `<a href="#/${r}" class="${ruta === r || (!RUTAS[ruta] && !r) ? 'on' : ''}"><span aria-hidden="true">${e}</span>${t}</a>`).join('')}</nav>`;
  enlazar();
}

function enlazar() {
  const k = hoy();
  const fk = $('#f-kcal');
  if (fk) fk.onsubmit = ev => {
    ev.preventDefault();
    const v = Math.round(Number(fk.v.value));
    if (!(v > 0)) return;
    const ahora = new Date();
    cambiarDia(k, d => { d.kcal = [...(d.kcal || []), { v, n: fk.n.value.trim(), h: `${dos(ahora.getHours())}:${dos(ahora.getMinutes())}` }]; });
    render();
    $('#f-kcal [name=v]')?.focus();
  };
  $$('[data-borrar]').forEach(b => b.onclick = () => {
    const i = Number(b.dataset.borrar);
    cambiarDia(k, d => { d.kcal = (d.kcal || []).filter((_, j) => j !== i); });
    render();
  });
  $$('main [data-res]').forEach(b => b.onclick = () => {
    const res = b.dataset.res;
    cambiarDia(k, d => { d.res = res || undefined; });
    render();
    if (res === 'ok') celebrar();
  });
  const nota = $('#nota');
  if (nota) nota.oninput = () => cambiarDia(k, d => { d.nota = nota.value.trim() ? nota.value : undefined; });
  $$('main [data-dia]').forEach(b => b.onclick = () => abrirDia(b.dataset.dia));
  $$('[data-mes]').forEach(b => b.onclick = () => {
    const [y, m] = mesVisto.split('-').map(Number), d = new Date(y, m - 1 + Number(b.dataset.mes), 1);
    mesVisto = `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
    render();
  });
  const ex = $('#exportar');
  if (ex) ex.onclick = () => {
    const blob = new Blob([JSON.stringify({ app: 'supervivencia', formato: 1, inicio: inicio(), dias: DIAS }, null, 1)], { type: 'application/json' });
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
      toast('Copia recuperada'); render();
    } catch { toast('Ese archivo no es una copia de Supervivencia'); }
  };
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

// Cada 20 s: si cambió el día, se pinta el reto nuevo; si no, solo el reloj
setInterval(() => {
  if (hoy() !== diaPintado) { if (!$('.fondo')) render(); return; }
  const r = $('#reloj');
  if (r) r.innerHTML = reloj(retoDe(hoy()));
}, 20000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && hoy() !== diaPintado) render(); });
addEventListener('hashchange', () => { cerrarHoja(); render(); scrollTo(0, 0); });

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

render();
avisoInicial();
registrarSW();
