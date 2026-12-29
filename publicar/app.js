"use strict";
/* =============================================================================
   APP.JS — Lógica de la tienda navideña
   Parte 1: lógica pura (cantidades, precios, recomendador, mensaje de WhatsApp)
   Parte 2: interfaz (solo corre en el navegador)
   Los datos del menú viven en menu.js
   ============================================================================= */

const D = (typeof module !== "undefined" && module.exports)
  ? require("./menu.js")
  : { CONFIG, CATEGORIAS, PLATILLOS };
const CFG = D.CONFIG;
const FECHAS = CFG.fechasEntrega || ["2026-12-24", "2026-12-31"];   // únicas fechas de entrega que se pueden elegir
const MENU = D.PLATILLOS.filter(p => !p.oculto);                       // los platillos con "oculto: true" no se muestran
const CATS = D.CATEGORIAS.filter(c => MENU.some(p => p.cat === c.id)); // y las categorías vacías tampoco
const POR_ID = Object.fromEntries(MENU.map(p => [p.id, p]));

/* ============================== PARTE 1: LÓGICA ============================== */

const dinero = n => new Intl.NumberFormat("es-MX", {
  style: "currency", currency: "MXN", minimumFractionDigits: 0, maximumFractionDigits: 2,
}).format(n);

const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const techo = (n, paso) => Math.ceil(n / paso - 1e-9) * paso;
const r2 = n => Math.round(n * 100) / 100;

const pasoDe = p => p.paso || (p.unidad === "pza" ? 1 : 0.5);
const minDe = p => p.min || pasoDe(p);

function textoCantidad(p, qty) {
  if (p.unidad === "pza") return `${qty} ${qty === 1 ? p.unidadSing : p.unidadPlur}`;
  return `${qty} ${p.unidad}`;
}

function etiquetaPrecio(p) {
  if (p.precioEtiqueta) return p.precioEtiqueta;
  return `${dinero(p.precio)} / ${p.unidad}`;
}

/* ---- opciones y precios ---- */
function extrasDe(p, opts) {
  let extra = 0;
  for (const g of p.opciones || []) {
    const sel = opts[g.id];
    const lista = Array.isArray(sel) ? sel : (sel ? [sel] : []);
    for (const nombre of lista) {
      const el = g.elecciones.find(x => x.nombre === nombre);
      if (el) extra += el.extra || 0;
    }
  }
  return extra;
}
const precioUnit = (p, opts) => p.precio + extrasDe(p, opts || {});
const totalLinea = l => r2(precioUnit(POR_ID[l.id], l.opts) * l.qty);
const totalCarrito = cart => r2(cart.reduce((s, l) => s + totalLinea(l), 0));

function opcionesPorDefecto(p) {
  const o = {};
  for (const g of p.opciones || []) if (g.requerida && !g.multiple) o[g.id] = g.elecciones[0].nombre;
  return o;
}
function opcionesFaltantes(p, opts) {
  return (p.opciones || []).filter(g => g.requerida && !(opts[g.id] && opts[g.id].length)).map(g => g.titulo);
}
function textoOpciones(p, opts) {
  return (p.opciones || [])
    .map(g => {
      const sel = opts[g.id];
      const lista = Array.isArray(sel) ? sel : (sel ? [sel] : []);
      return lista.length ? `${g.titulo}: ${lista.join(", ")}` : "";
    })
    .filter(Boolean).join(" · ");
}

/* ---- carrito ---- */
function claveLinea(l) {
  const o = Object.keys(l.opts || {}).sort().map(k => [k, l.opts[k]]);
  return `${l.id}|${JSON.stringify(o)}|${l.nota || ""}`;
}
function agregarAlCarrito(cart, linea) {
  const k = claveLinea(linea);
  const existente = cart.find(l => claveLinea(l) === k);
  if (existente) existente.qty = r2(existente.qty + linea.qty);
  else cart.push({ id: linea.id, qty: linea.qty, opts: { ...(linea.opts || {}) }, nota: linea.nota || "" });
}

/* ---- fechas ---- */
function fechaDesdeISO(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function fechaLarga(iso) {
  if (!iso) return "";
  return fechaDesdeISO(iso).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
}

/* ---- validación del pedido ---- */
function validarPedido(cart, f) {
  const e = [];
  if (!cart.length) e.push("Agrega al menos un platillo a tu pedido.");
  if (cart.length && CFG.pedidoMinimo && totalCarrito(cart) < CFG.pedidoMinimo)
    e.push(`El pedido mínimo es de ${dinero(CFG.pedidoMinimo)}.`);
  if ((f.nombre || "").trim().length < 2) e.push("Escribe tu nombre.");
  if ((f.telefono || "").replace(/\D/g, "").length < 10) e.push("Escribe un teléfono de 10 dígitos.");
  if (!FECHAS.includes(f.fecha)) e.push("Elige la fecha en que pasarás a recoger tu pedido.");
  return e;
}

/* ---- mensaje de WhatsApp ---- */
const folioDe = id => String(id || "").slice(-5).toUpperCase();
function mensajePedido(cart, f, id) {
  const L = [];
  L.push(`*Pedido Navideño*${id ? ` · Folio ${folioDe(id)}` : ""}`, "");
  L.push(`*Nombre:* ${f.nombre.trim()}`);
  L.push(`*Teléfono:* ${f.telefono.trim()}`);
  L.push("*Entrega:* Paso a recoger con ustedes");
  L.push(`*Fecha:* ${fechaLarga(f.fecha)}`);
  L.push("", "*Mi pedido:*");
  for (const l of cart) {
    const p = POR_ID[l.id];
    const o = textoOpciones(p, l.opts);
    L.push(`• ${p.nombre} — ${textoCantidad(p, l.qty)}${o ? ` (${o})` : ""} — ${dinero(totalLinea(l))}`);
    if (l.nota) L.push(`   _${l.nota}_`);
  }
  L.push("", `*Total estimado:* ${dinero(totalCarrito(cart))}`);
  if ((f.notas || "").trim()) L.push("", `*Notas:* ${f.notas.trim()}`);
  L.push("", "_El total es estimado; la disponibilidad y la dirección para recoger se confirman por este medio._");
  return L.join("\n");
}

/* ---- recomendador ---- */
const BONUS_OCASION = { familia: "tradicional", amigos: "compartir", pareja: "elegante" };
const ETIQ_GUSTO = {
  tradicional: "lo tradicional de Navidad", italiano: "algo italiano", queso: "con queso",
  ligero: "algo fresco y ligero", mexicano: "sabor mexicano",
};
const FRASE_OCASION = {
  tradicional: "Un clásico para la mesa familiar.",
  compartir: "Ideal para compartir entre amigos.",
  elegante: "Elegante para una cena íntima.",
};

function permitido(p, r) {
  const malos = [...(p.contiene || []), ...(p.posibleContiene || [])];
  return !malos.some(x => r.evitar.includes(x));
}
function puntaje(p, r) {
  let s = 0;
  for (const g of r.gustos) if (p.tags.includes(g)) s += 3;
  if (p.tags.includes(BONUS_OCASION[r.ocasion])) s += 1;
  return s;
}
function ranking(rol, r) {
  return MENU.map((p, i) => ({ p, i }))
    .filter(({ p }) => p.rol === rol && permitido(p, r))
    .sort((a, b) => puntaje(b.p, r) - puntaje(a.p, r) || a.i - b.i)
    .map(x => x.p);
}
function elegir(lista, variante, usados) {
  const cand = lista.filter(p => !usados.has(p.id) && !(p.familia && usados.has(p.familia)));
  if (!cand.length) return null;
  const top = cand.slice(0, Math.min(3, cand.length));
  return top[variante % top.length];
}
function motivoDe(p, r) {
  const g = r.gustos.find(x => p.tags.includes(x));
  if (g) return `Va con lo que se les antoja: ${ETIQ_GUSTO[g]}.`;
  const b = BONUS_OCASION[r.ocasion];
  return p.tags.includes(b) ? FRASE_OCASION[b] : "";
}

/* Charolas de lasagna: 6 o 12 personas */
function lineasLasagna(n) {
  if (n <= 6) return [{ qty: 1, opts: { tamano: "6 personas" } }];
  if (n <= 12) return [{ qty: 1, opts: { tamano: "12 personas" } }];
  const doces = Math.floor(n / 12), resto = n - doces * 12;
  const out = [];
  if (resto > 6) out.push({ qty: doces + 1, opts: { tamano: "12 personas" } });
  else {
    out.push({ qty: doces, opts: { tamano: "12 personas" } });
    if (resto > 0) out.push({ qty: 1, opts: { tamano: "6 personas" } });
  }
  return out;
}

/* Cantidad sugerida por persona: fuerte 300 g (170 g c/u si hay dos), guarnición/pasta 150 g,
   ensalada 120 g, crema 250 ml. Se redondea hacia arriba al paso del producto. */
function lineasSugeridas(p, r, nFuertes) {
  const n = r.personas;
  const personasPlato = nFuertes > 1 ? Math.ceil(n / 2) : n;
  if (p.id === "lasagna") return lineasLasagna(personasPlato);
  if (p.unidad === "pza") {
    return [{ qty: Math.max(1, Math.ceil(n / (p.personas || 4))), opts: opcionesPorDefecto(p) }];
  }
  let pp;
  if (p.rol === "fuerte") pp = nFuertes > 1 ? 0.17 : 0.3;
  else if (p.unidad === "lt") pp = 0.25;
  else if (p.cat === "ensaladas") pp = 0.12;
  else pp = 0.15;
  const qty = Math.max(minDe(p), techo(n * pp, pasoDe(p)));
  return [{ qty, opts: opcionesPorDefecto(p) }];
}

function recomendar(r, variante = 0) {
  const usados = new Set();
  const nFuertes = r.personas >= 10 ? 2 : 1;
  const elegidos = [];

  for (let i = 0; i < nFuertes; i++) {
    const p = elegir(ranking("fuerte", r), variante, usados);
    if (p) { usados.add(p.id); if (p.familia) usados.add(p.familia); elegidos.push(p); }
  }
  const g = elegir(ranking("guarnicion", r), variante, usados);
  if (g) { usados.add(g.id); elegidos.push(g); }
  const e = elegir(ranking("entrada", r), variante, usados);
  if (e) { usados.add(e.id); elegidos.push(e); }

  if (!elegidos.length) return { vacio: true, lineas: [], total: 0 };

  const lineas = [];
  for (const p of elegidos) {
    for (const l of lineasSugeridas(p, r, nFuertes)) {
      lineas.push({ id: p.id, qty: l.qty, opts: l.opts, motivo: motivoDe(p, r) });
    }
  }
  return { vacio: false, lineas, total: totalCarrito(lineas) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    POR_ID, dinero, textoCantidad, precioUnit, totalLinea, totalCarrito, agregarAlCarrito,
    opcionesPorDefecto, opcionesFaltantes, textoOpciones, mensajePedido, validarPedido,
    recomendar, lineasLasagna, claveLinea, fechaLarga,
  };
}

/* ============================== PARTE 2: INTERFAZ ============================== */

if (typeof document !== "undefined") {

  /* Modo cocina: cenas-navidenas.pages.dev/?cocina — para anotar pedidos que llegan por teléfono.
     Pide un PIN (se revisa en el Apps Script, no aquí) y guarda directo en la hoja de pedidos. */
  const COCINA = new URLSearchParams(location.search).has("cocina");
  const CLAVE_GUARDADO = COCINA ? "menu-navideno-2026-cocina" : "menu-navideno-2026";
  const CLAVE_PIN = "menu-navideno-pin";
  const S = {
    cart: [],
    form: { nombre: "", telefono: "", fecha: "", notas: "", anoto: "" },
    guardando: false,
    idPedido: "",     // modo cocina: se conserva si hay que reintentar el guardado
    hoja: null,       // platillo abierto en la hoja de detalle
    asist: null,      // estado del asistente
    errores: [],
    enviado: false,
  };

  const $ = s => document.querySelector(s);

  function guardar() {
    try { localStorage.setItem(CLAVE_GUARDADO, JSON.stringify({ cart: S.cart, form: S.form })); } catch (e) { /* sin almacenamiento */ }
  }
  function cargarGuardado() {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE_GUARDADO) || "null");
      if (g && Array.isArray(g.cart)) {
        S.cart = g.cart.filter(l => POR_ID[l.id]);
        S.form = { ...S.form, ...(g.form || {}) };
        if (!FECHAS.includes(S.form.fecha)) S.form.fecha = "";   // por si cambian las fechas disponibles
      }
    } catch (e) { /* ignorar */ }
  }

  /* ---------- toast ---------- */
  let toastTimer;
  function aviso(texto) {
    const t = $("#toast");
    t.textContent = texto;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3800);
  }

  /* ---------- modales ---------- */
  function mostrar(id) { $("#" + id).hidden = false; document.body.classList.add("sin-scroll"); }
  function ocultar(id) {
    $("#" + id).hidden = true;
    if (!document.querySelector(".modal:not([hidden])")) document.body.classList.remove("sin-scroll");
  }
  function cerrarTodo() {
    if (COCINA && !$("#hoja").hidden) { history.back(); return; }   // al regresar se cierra la hoja
    ["hoja", "carrito", "asistente", "acceso"].forEach(ocultar);
  }

  /* Gatito chef (ilustración propia, SVG): el ayudante que recomienda platillos. */
  const GATO_SVG = `<svg class="gato" viewBox="0 0 120 124" aria-hidden="true" focusable="false">
    <g stroke="#c97a2b" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round">
      <path d="M20 66L15 35L45 52Z" fill="#f4a259"/><path d="M100 66L105 35L75 52Z" fill="#f4a259"/>
      <ellipse cx="60" cy="80" rx="42" ry="33" fill="#f4a259"/>
      <ellipse cx="42" cy="113" rx="10" ry="7" fill="#f4a259"/><ellipse cx="78" cy="113" rx="10" ry="7" fill="#f4a259"/>
    </g>
    <path d="M23 59L21 43L36 52Z" fill="#ffb3c1"/><path d="M97 59L99 43L84 52Z" fill="#ffb3c1"/>
    <g stroke="#d9822b" stroke-width="3" stroke-linecap="round"><path d="M60 54v8M51 55l2 7M69 55l-2 7"/></g>
    <ellipse cx="60" cy="93" rx="19" ry="13" fill="#fff1dc"/>
    <ellipse cx="34" cy="87" rx="6.5" ry="4.2" fill="#ff8fa3" opacity=".7"/><ellipse cx="86" cy="87" rx="6.5" ry="4.2" fill="#ff8fa3" opacity=".7"/>
    <g fill="none" stroke="#3b2a2a" stroke-width="4" stroke-linecap="round"><path d="M39 77Q46 68 53 77"/><path d="M67 77Q74 68 81 77"/></g>
    <path d="M56 85h8l-4 5z" fill="#ff6f8a"/>
    <g fill="none" stroke="#3b2a2a" stroke-width="2.6" stroke-linecap="round"><path d="M60 90Q55 98 50 92"/><path d="M60 90Q65 98 70 92"/></g>
    <g stroke="#3b2a2a" stroke-width="2" stroke-linecap="round" opacity=".55"><path d="M27 88L9 85M27 93L9 96M93 88L111 85M93 93L111 96"/></g>
    <g fill="#fff" stroke="#e3d6c6" stroke-width="2.5" stroke-linejoin="round">
      <circle cx="41" cy="29" r="14"/><circle cx="79" cy="29" r="14"/><circle cx="60" cy="21" r="17"/>
      <rect x="37" y="35" width="46" height="15" rx="6"/>
    </g>
    <path d="M45 42h30" stroke="#f0e6da" stroke-width="2" stroke-linecap="round"/>
  </svg>`;
  function ponerGatos() { document.querySelectorAll("[data-gato]").forEach(el => { el.innerHTML = GATO_SVG; }); }

  const ICO_X = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg>`;

  /* Cada hoja tiene un cuerpo que se desplaza y un pie fijo con la acción principal
     (siempre al alcance del pulgar). Se conserva el desplazamiento al repintar. */
  function pintarPanel(id, cuerpo, pie) {
    const panel = $("#" + id + "-panel");
    const viejo = panel.querySelector(".cuerpo");
    const y = viejo ? viejo.scrollTop : 0;
    panel.innerHTML = `<button class="cerrar" data-acc="cerrar" aria-label="Cerrar">${ICO_X}</button>
      <div class="cuerpo">${cuerpo}</div>${pie ? `<div class="pie">${pie}</div>` : ""}`;
    panel.querySelector(".cuerpo").scrollTop = y;
  }
  function limpiarPanel(id) { $("#" + id + "-panel").innerHTML = ""; }

  /* ---------- portada y menú ---------- */
  function pintarPortada() {
    document.title = CFG.titulo;
    $("#titulo").textContent = CFG.titulo;
    $("#lema").textContent = CFG.lema;
    $("#fechas").textContent = CFG.avisoFechas || "";
    const f = $("#firma"); f.textContent = CFG.firma || ""; f.hidden = !CFG.firma;   // "By ..." al final de la página
  }

  function pintarCategorias() {
    $("#cats").innerHTML = `<button class="chip-ayuda" data-acc="asistente"><span class="gato-mini" data-gato></span>Ayúdame a elegir</button>` + CATS.map(c =>
      `<a class="chip-cat" href="#cat-${c.id}">${esc(c.nombre)}</a>`).join("");
  }

  /* Resalta en la barra la categoría que se está viendo y la mantiene visible. */
  function vigilarCategorias() {
    if (typeof IntersectionObserver === "undefined") return;
    const chips = [...document.querySelectorAll(".chip-cat")];
    const io = new IntersectionObserver(entradas => {
      for (const e of entradas) {
        if (!e.isIntersecting) continue;
        for (const ch of chips) {
          const on = ch.getAttribute("href") === "#" + e.target.id;
          ch.classList.toggle("activo", on);
          if (on && ch.scrollIntoView) ch.scrollIntoView({ block: "nearest", inline: "center" });
        }
      }
    }, { rootMargin: "-25% 0px -65% 0px" });
    document.querySelectorAll(".categoria").forEach(s => io.observe(s));
  }

  function pintarMenu() {
    $("#menu").innerHTML = CATS.map(c => {
      const items = MENU.filter(p => p.cat === c.id);
      return `<section class="categoria" id="cat-${c.id}">
        <h2>${esc(c.nombre)}</h2>
        <div class="rejilla">${items.map(p => tarjeta(p, c)).join("")}</div>
      </section>`;
    }).join("");
  }

  /* Si el platillo tiene su propia foto se usa; si no, se usa la imagen de fondo
     (fotos/fondo.jpg) con otro encuadre en cada tarjeta y un tinte del color de la categoría. */
  const ENCUADRES = ["80% 62%", "25% 78%", "48% 48%", "45% 12%", "8% 35%", "50% 92%", "95% 28%", "78% 95%"];
  function fotoHTML(p, c, clase) {
    const i = Math.max(0, MENU.indexOf(p));
    if (p.foto) return `<span class="${clase}" style="--c:${c.color}"><img src="${esc(p.foto)}" alt="${esc(p.nombre)}" loading="lazy">`;
    return `<span class="${clase} generica" style="--c:${c.color};--pos:${ENCUADRES[i % ENCUADRES.length]}">`;
  }
  function tarjeta(p, c) {
    return `<button class="tarjeta" data-acc="abrir" data-id="${p.id}" aria-label="Ver ${esc(p.nombre)}">
      ${fotoHTML(p, c, "foto")}<span class="mas" aria-hidden="true">+</span></span>
      <span class="fila"><span class="nombre">${esc(p.nombre)}</span><span class="precio">${esc(etiquetaPrecio(p))}</span></span>
      <span class="desc">${esc(p.desc || "")}</span>
    </button>`;
  }

  /* ---------- barra inferior ---------- */
  function pintarBarra() {
    const n = S.cart.length;
    const badge = $("#barra-n");
    badge.hidden = n === 0;
    badge.textContent = n;
    $("#barra-texto").textContent = n ? dinero(totalCarrito(S.cart)) : "Mi pedido";
  }

  /* ---------- hoja de detalle de platillo ---------- */
  function abrirHoja(id) {
    const p = POR_ID[id];
    S.hoja = { p, opts: opcionesPorDefecto(p), qty: Math.max(minDe(p), 1), nota: "" };
    limpiarPanel("hoja");
    pintarHoja();
    mostrar("hoja");
  }

  function pintarHoja() {
    const { p } = S.hoja;
    const cat = CATS.find(x => x.id === p.cat);
    const grupos = (p.opciones || []).map(g => {
      const tipo = g.multiple ? "checkbox" : "radio";
      return `<fieldset class="grupo">
        <legend>${esc(g.titulo)} ${g.requerida ? '<em>obligatorio</em>' : '<em>opcional</em>'}</legend>
        ${g.elecciones.map(el => {
          const marcado = g.multiple
            ? (S.hoja.opts[g.id] || []).includes(el.nombre)
            : S.hoja.opts[g.id] === el.nombre;
          return `<label class="opcion">
            <input type="${tipo}" name="g-${g.id}" data-grupo="${g.id}" value="${esc(el.nombre)}" ${marcado ? "checked" : ""}>
            <span>${esc(el.nombre)}</span>
            ${el.extra ? `<small>+${dinero(el.extra)}</small>` : ""}
          </label>`;
        }).join("")}
      </fieldset>`;
    }).join("");

    const cuerpo = `
      ${fotoHTML(p, cat, "foto-hoja")}</span>
      <h3>${esc(p.nombre)}</h3>
      <p class="desc-hoja">${esc(p.desc || "")}</p>
      <p class="precio-hoja">${esc(etiquetaPrecio(p))}</p>
      ${grupos}
      <div class="grupo">
        <span class="etiqueta">Cantidad (${p.unidad === "pza" ? esc(p.unidadPlur) : p.unidad})</span>
        <div class="paso">
          <button class="btn-paso" data-acc="hoja-menos" aria-label="Menos">−</button>
          <output id="hoja-qty">${esc(textoCantidad(p, S.hoja.qty))}</output>
          <button class="btn-paso" data-acc="hoja-mas" aria-label="Más">+</button>
        </div>
      </div>
      <label class="grupo">
        <span class="etiqueta">Nota para este platillo <em>opcional</em></span>
        <textarea id="hoja-nota" rows="2" maxlength="200" placeholder="Ej. sin picante, bien cocido…">${esc(S.hoja.nota)}</textarea>
      </label>
      <p class="error" id="hoja-error" hidden></p>`;
    pintarPanel("hoja", cuerpo,
      `<button class="btn btn-primario" data-acc="hoja-agregar"><span>Agregar al pedido</span><strong id="hoja-total"></strong></button>`);
    actualizarHoja();
  }

  function actualizarHoja() {
    const { p, opts, qty } = S.hoja;
    $("#hoja-qty").textContent = COCINA ? cap(cantidadHablada(p, qty)) : textoCantidad(p, qty);
    $("#hoja-total").textContent = dinero(r2(precioUnit(p, opts) * qty));
  }

  function agregarDesdeHoja() {
    const { p, opts, qty, nota } = S.hoja;
    const faltan = opcionesFaltantes(p, opts);
    if (faltan.length) {
      const e = $("#hoja-error");
      e.textContent = `Elige: ${faltan.join(", ")}.`;
      e.hidden = false;
      return;
    }
    agregarAlCarrito(S.cart, { id: p.id, qty, opts, nota: nota.trim() });
    S.enviado = false;
    guardar(); pintarBarra();
    ocultar("hoja");
    aviso(`${p.nombre} agregado a tu pedido`);
  }

  /* ---------- carrito ---------- */
  function abrirCarrito() { S.errores = []; limpiarPanel("carrito"); pintarCarrito(); mostrar("carrito"); }

  function pintarCarrito() {
    const f = S.form;
    const lineas = S.cart.map((l, i) => {
      const p = POR_ID[l.id];
      const o = textoOpciones(p, l.opts);
      return `<li class="linea">
        <div class="linea-info">
          <strong>${esc(p.nombre)}</strong>
          ${o ? `<span class="chico">${esc(o)}</span>` : ""}
          ${l.nota ? `<span class="chico nota">“${esc(l.nota)}”</span>` : ""}
          <span class="chico">${esc(dinero(precioUnit(p, l.opts)))} · ${p.unidad === "pza" ? esc(p.unidadSing) : p.unidad}</span>
        </div>
        <div class="linea-der">
          <div class="paso paso-chico">
            <button class="btn-paso" data-acc="linea-menos" data-i="${i}" aria-label="Menos">−</button>
            <output>${esc(textoCantidad(p, l.qty))}</output>
            <button class="btn-paso" data-acc="linea-mas" data-i="${i}" aria-label="Más">+</button>
          </div>
          <strong>${dinero(totalLinea(l))}</strong>
          <button class="quitar" data-acc="linea-quitar" data-i="${i}">Quitar</button>
        </div>
      </li>`;
    }).join("");

    const cuerpo = `
      <h3>Mi pedido</h3>
      ${S.cart.length ? `<ul class="lineas">${lineas}</ul>
        <div class="total"><span>Total estimado</span><strong>${dinero(totalCarrito(S.cart))}</strong></div>`
        : `<p class="vacio">Aún no has agregado nada. Elige platillos del menú o deja que el asistente te recomiende.</p>`}

      ${S.cart.length ? `
      <h4>Tus datos</h4>
      <label class="campo"><span>Nombre</span>
        <input id="f-nombre" autocomplete="name" autocapitalize="words" enterkeyhint="next" value="${esc(f.nombre)}" placeholder="Tu nombre"></label>
      <label class="campo"><span>Teléfono (WhatsApp)</span>
        <input id="f-telefono" type="tel" inputmode="tel" autocomplete="tel" value="${esc(f.telefono)}" placeholder="10 dígitos"></label>

      <div class="aviso-recoger"><strong>Recoge tu pedido con nosotros</strong>
        <span>${esc(CFG.notaRecoger || "")}</span></div>

      <fieldset class="grupo">
        <legend>¿Qué día pasas a recoger?</legend>
        ${FECHAS.map(d => `<label class="opcion"><input type="radio" name="fecha" value="${d}" ${f.fecha === d ? "checked" : ""}><span>${esc(cap(fechaLarga(d)))}</span></label>`).join("")}
      </fieldset>
      <p class="chico">${esc(CFG.avisoFechas || "")}</p>

      <label class="campo"><span>Notas generales <em>opcional</em></span>
        <textarea id="f-notas" rows="2" placeholder="Alergias, comentarios…">${esc(f.notas)}</textarea></label>

      ${S.errores.length ? `<ul class="errores" id="errores">${S.errores.map(e => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
      ${S.enviado ? `<p class="exito">Se abrió WhatsApp con tu pedido. Presiona <b>Enviar</b> allá para terminar. Si no se abrió, usa “Copiar pedido”.</p>` : ""}

      <button class="btn btn-suave" data-acc="copiar">Copiar pedido</button>
      <button class="btn btn-texto" data-acc="vaciar">Vaciar pedido</button>` : `
      <button class="btn btn-primario" data-acc="cerrar">Ver el menú</button>
      <button class="btn btn-suave" data-acc="asistente">Ayúdame a elegir</button>`}`;
    const pie = S.cart.length
      ? `<button class="btn btn-whats" data-acc="enviar"><span>Enviar por WhatsApp</span><strong>${dinero(totalCarrito(S.cart))}</strong></button>` : "";
    pintarPanel("carrito", cuerpo, pie);
  }

  /* ---------- registro de pedidos (opcional) ----------
     Si en menu.js pones CONFIG.registro con la URL de tu Google Apps Script,
     cada pedido enviado se guarda en tu Google Sheet (una fila por platillo). */
  /* Un mismo pedido conserva su ID aunque el cliente regrese, lo cambie y lo vuelva a mandar:
     la hoja reemplaza la versión anterior en lugar de sumar otra. El ID se renueva al vaciar
     el pedido o 12 horas después del primer envío. */
  const CLAVE_ID = "menu-navideno-2026-id";
  function idCliente() {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE_ID) || "null");
      if (g && g.id && Date.now() - g.t < 12 * 3600000) return g.id;
      const id = nuevoId(); localStorage.setItem(CLAVE_ID, JSON.stringify({ id, t: Date.now() })); return id;
    } catch (e) { return S.idPedido || (S.idPedido = nuevoId()); }
  }
  function olvidarIdCliente() { try { localStorage.removeItem(CLAVE_ID); } catch (e) { /* nada */ } }
  let ultimoRegistro = "";
  function registrarPedido(origen) {
    S.idPedido = idCliente();
    if (!CFG.registro) return S.idPedido;
    const firma = JSON.stringify([S.cart, S.form, S.idPedido]);
    if (firma === ultimoRegistro) return S.idPedido;   // evita duplicados si presionan dos veces
    ultimoRegistro = firma;
    try {
      fetch(CFG.registro, {
        method: "POST", mode: "no-cors", keepalive: true,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(datosPedido(origen)),
      }).catch(() => {});
    } catch (e) { /* si falla, el pedido sigue normal */ }
    return S.idPedido;
  }

  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  function datosPedido(origen) {
    return {
      id: S.idPedido || nuevoId(),
      origen,
      nombre: S.form.nombre.trim(),
      telefono: S.form.telefono.trim(),
      fecha: S.form.fecha,
      notas: (S.form.notas || "").trim(),
      total: totalCarrito(S.cart),
      lineas: S.cart.map(l => {
        const p = POR_ID[l.id];
        const c = D.CATEGORIAS.find(x => x.id === p.cat);
        return {
          platillo: p.nombre, categoria: c ? c.nombre : p.cat,
          opciones: textoOpciones(p, l.opts), cantidad: l.qty,
          unidad: p.unidad === "pza" ? p.unidadPlur : p.unidad,
          subtotal: totalLinea(l), nota: l.nota || "",
        };
      }),
    };
  }

  /* ---------- modo cocina: PIN y guardado ---------- */
  function leerPin() { try { return localStorage.getItem(CLAVE_PIN) || ""; } catch (e) { return ""; } }
  function ponerPin(p) { try { p ? localStorage.setItem(CLAVE_PIN, p) : localStorage.removeItem(CLAVE_PIN); } catch (e) { /* nada */ } }

  async function llamarRegistro(datos) {
    const r = await fetch(CFG.registro, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(datos),
    });
    return r.json();
  }

  function abrirAcceso(error) {
    const cuerpo = `<h3>Modo cocina</h3>
      <p class="chico">Aquí ven todos los pedidos y anotan los que llegan por teléfono. Escribe el PIN para continuar.</p>
      ${CFG.registro ? `<label class="campo"><span>PIN</span>
        <input id="pin" type="password" inputmode="numeric" autocomplete="off" enterkeyhint="go"></label>`
        : `<p class="errores">Falta poner la dirección del registro (registro: "...") en menu.js.</p>`}
      ${error ? `<p class="error">${esc(error)}</p>` : ""}`;
    pintarPanel("acceso", cuerpo, CFG.registro ? `<button class="btn btn-primario" data-acc="pin-entrar"><span>Entrar</span></button>` : "");
    mostrar("acceso");
    const i = $("#pin"); if (i) i.focus();
  }

  async function entrarCocina() {
    const pin = ($("#pin") || {}).value || "";
    if (!pin.trim()) return abrirAcceso("Escribe el PIN.");
    const b = $("#acceso-panel .pie .btn"); if (b) { b.disabled = true; b.firstElementChild.textContent = "Revisando…"; }
    try {
      const res = await llamarRegistro({ accion: "verificar", pin: pin.trim() });
      if (res.ok) {
        ponerPin(pin.trim()); ocultar("acceso");
        if (C.guardarAlEntrar) { C.guardarAlEntrar = false; guardarCocina(); }   // venía de presionar Guardar
        else if (P.cargarAlEntrar) { P.cargarAlEntrar = false; cargarPedidos(); }
        else aviso("Listo, ya puedes anotar pedidos.");
      }
      else abrirAcceso("PIN incorrecto.");
    } catch (e) { abrirAcceso("No hay conexión con la hoja. Revisa tu internet."); }
  }

  /* ---------- modo cocina: pantalla propia en tres pasos ----------
     1) ¿Qué va a pedir?  2) ¿Para quién es?  3) Revisa el pedido  →  Pedido guardado.
     Cada paso queda en el historial, así el botón Atrás del celular regresa un paso. */
  const PASOS = { 1: "¿Qué va a pedir?", 2: "¿Para quién es?", 3: "Revisa el pedido" };
  const C = { paso: 0, busca: "", pendiente: false, editarAnoto: false, guardado: null, guardarAlEntrar: false };

  /* ---------- modo cocina: lista de pedidos (los de la página y los anotados aquí) ----------
     Se leen de la hoja con el PIN; ellas nunca tienen que abrir Google Sheets. */
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const diaTexto = iso => { const d = fechaDesdeISO(iso); return `${d.getDate()} de ${MESES[d.getMonth()]}`; };
  function diaInicial() {
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const prox = FECHAS.find(f => fechaDesdeISO(f) >= hoy);
    return diaTexto(prox || FECHAS[FECHAS.length - 1]);
  }
  const P = { lista: null, cargando: false, error: "", dia: diaInicial(), busca: "", hora: 0, cargarAlEntrar: false };
  const POR_NOMBRE = Object.fromEntries(MENU.map(p => [p.nombre, p]));
  function cantTexto(l) {
    const p = POR_NOMBRE[l.platillo];
    if (l.unidad === "kg" || l.unidad === "lt") return cantidadHablada({ unidad: l.unidad }, l.cantidad);
    if (p && p.unidad === "pza") return textoCantidad(p, l.cantidad);
    return `${l.cantidad} ${l.unidad}`;
  }
  const esCancelado = p => /cancel/i.test(p.confirmado);
  const esConfirmado = p => /^s[ií]/i.test(p.confirmado);
  const esEntregado = p => /^s[ií]/i.test(p.entregado);

  async function cargarPedidos(silencioso) {
    if (!CFG.registro) { P.error = "Falta poner la dirección del registro en menu.js."; return pintarListaPedidos(); }
    const pin = leerPin();
    if (!pin) { P.cargarAlEntrar = true; abrirAcceso(); return; }
    if (P.cargando) return;
    P.cargando = true; if (!silencioso) pintarListaPedidos();
    try {
      const res = await llamarRegistro({ accion: "listar", pin });
      if (res.ok) { P.lista = res.pedidos || []; P.error = ""; P.hora = Date.now(); }
      else if (res.error === "pin") { ponerPin(""); P.cargarAlEntrar = true; abrirAcceso("El PIN cambió. Escríbelo de nuevo."); }
      else P.error = res.error === "accion" ? "Falta actualizar el código de la hoja (Apps Script) para ver los pedidos." : "No se pudieron traer los pedidos.";
    } catch (e) { P.error = "No hay conexión con la hoja. Revisa tu internet."; }
    P.cargando = false;
    if (C.paso === 0) pintarListaPedidos();
  }

  async function cambiarEstado(id, campo, valor) {
    const p = (P.lista || []).find(x => x.id === id); if (!p) return;
    const antes = { confirmado: p.confirmado, entregado: p.entregado };
    if (campo === "entregado") p.entregado = valor; else p.confirmado = valor;
    pintarListaPedidos();
    try {
      const res = await llamarRegistro({ accion: "estado", pin: leerPin(), id, campo, valor });
      if (!res.ok) throw new Error(res.error || "no");
    } catch (e) {
      Object.assign(p, antes); pintarListaPedidos();
      aviso("No se pudo guardar el cambio. Revisa tu internet e inténtalo otra vez.");
    }
  }

  function cocinaPedidos() {
    const quien = S.form.nombre.trim();
    return `${S.cart.length ? `<div class="co-aviso"><strong>Tienes un pedido a medias${quien ? ` de ${esc(quien)}` : ""}</strong>
        <button class="btn co-btn co-centro" data-acc="co-seguir1">Seguir anotándolo</button></div>` : ""}
      <div class="co-dias" role="group" aria-label="Día de entrega">
        ${[...FECHAS.map(diaTexto), "Todos"].map(d => `<button class="co-dia ${P.dia === d ? "activo" : ""}" data-acc="co-dia" data-d="${esc(d)}" aria-pressed="${P.dia === d}">${esc(d.replace(/ de (\S{3})\S*/, " $1"))}</button>`).join("")}
      </div>
      <input class="co-busca" id="co-busca-ped" type="search" autocomplete="off" enterkeyhint="search" placeholder="Buscar por nombre" aria-label="Buscar pedido por nombre" value="${esc(P.busca)}">
      <div id="co-peds"></div>
      <p class="co-salir"><a href="./">Ver la página de clientes</a></p>`;
  }

  function tarjetaPedido(p) {
    const cancel = esCancelado(p), conf = esConfirmado(p), entr = esEntregado(p);
    const notas = [...new Set(p.lineas.map(l => l.nota).filter(Boolean))];
    const tel = (p.telefono || "").replace(/\D/g, "");
    const estado = cancel ? "Cancelado" : entr ? "Entregado" : conf ? "Confirmado" : "Por confirmar";
    return `<article class="co-ped ${cancel ? "cancelado" : entr ? "entregado" : conf ? "confirmado" : "nuevo"}">
      <div class="co-ped-cab"><div><strong>${esc(p.cliente || "Sin nombre")}</strong>
        <span>${esc(p.dia)} · ${/tel/i.test(p.origen) ? "Por teléfono" : "Desde la página"} · Folio ${esc(folioDe(p.id))}${p.anoto ? " · anotó " + esc(p.anoto) : ""}</span></div>
        <div class="co-ped-der"><b>${dinero(p.total)}</b><em class="co-est">${estado}</em></div></div>
      <ul class="co-ped-lineas">${p.lineas.map(l => `<li><b>${esc(cap(cantTexto(l)))}</b> ${esc(l.platillo)}${l.opciones ? `<small>${esc(l.opciones)}</small>` : ""}</li>`).join("")}</ul>
      ${notas.length ? `<p class="co-ped-nota">${notas.map(esc).join("<br>")}</p>` : ""}
      ${tel ? `<p class="co-ped-tel"><a href="tel:${tel}">Llamar ${esc(p.telefono)}</a> · <a href="https://wa.me/52${tel.slice(-10)}" target="_blank" rel="noopener">WhatsApp</a></p>` : ""}
      ${cancel ? `<button class="co-cambiar" data-acc="co-est" data-id="${esc(p.id)}" data-campo="confirmado" data-v="">Quitar cancelación</button>` : `
      <div class="co-ped-botones">
        <button class="co-toggle ${conf ? "si" : ""}" data-acc="co-est" data-id="${esc(p.id)}" data-campo="confirmado" data-v="${conf ? "" : "Sí"}" aria-pressed="${conf}">${conf ? "✓ Confirmado" : "Confirmar"}</button>
        <button class="co-toggle ${entr ? "si" : ""}" data-acc="co-est" data-id="${esc(p.id)}" data-campo="entregado" data-v="${entr ? "" : "Sí"}" aria-pressed="${entr}">${entr ? "✓ Entregado" : "Entregar"}</button>
      </div>
      <button class="co-cambiar" data-acc="co-est" data-id="${esc(p.id)}" data-campo="confirmado" data-v="Cancelado" data-pregunta="1">Cancelar pedido</button>`}
    </article>`;
  }

  function pintarListaPedidos() {
    const caja = $("#co-peds"); if (!caja) return;
    if (!P.lista) {
      caja.innerHTML = P.error ? `<div class="co-aviso"><strong>${esc(P.error)}</strong><button class="btn co-btn co-centro" data-acc="co-recargar">Intentar otra vez</button></div>`
        : !leerPin() && !P.cargando ? `<div class="co-aviso"><strong>Escribe el PIN para ver los pedidos.</strong><button class="btn co-btn co-centro" data-acc="co-recargar">Escribir PIN</button></div>`
        : `<p class="co-guia">Cargando pedidos…</p>`;
      return;
    }
    const q = sinAcentos(P.busca.trim());
    const delDia = P.lista.filter(p => P.dia === "Todos" || p.dia === P.dia);
    const lista = delDia.filter(p => !q || sinAcentos(p.cliente || "").includes(q))
      .sort((a, b) => (esEntregado(a) || esCancelado(a)) - (esEntregado(b) || esCancelado(b)) || b.registrado - a.registrado);
    const vivos = delDia.filter(p => !esCancelado(p));
    const porConfirmar = vivos.filter(p => !esConfirmado(p)).length, entregados = vivos.filter(esEntregado).length;
    // Cuánto hay que preparar del día (sin cancelados)
    const suma = {};
    for (const p of vivos) for (const l of p.lineas) {
      const k = l.platillo + "|" + l.unidad + "|" + (l.opciones || "");
      (suma[k] = suma[k] || { ...l, cantidad: 0 }).cantidad = r2(suma[k].cantidad + l.cantidad);
    }
    const prep = Object.values(suma).sort((a, b) => a.platillo.localeCompare(b.platillo));
    caja.innerHTML = `${P.error ? `<p class="co-error">${esc(P.error)}</p>` : ""}
      <div class="co-resumen">
        <div><b>${vivos.length}</b><span>pedido${vivos.length === 1 ? "" : "s"}</span></div>
        <div class="${porConfirmar ? "ojo" : ""}"><b>${porConfirmar}</b><span>por confirmar</span></div>
        <div><b>${entregados}</b><span>entregado${entregados === 1 ? "" : "s"}</span></div>
      </div>
      <div class="co-total co-total-dia"><span>Total</span><strong>${dinero(vivos.reduce((s, p) => s + p.total, 0))}</strong></div>
      ${prep.length ? `<details class="co-prep"><summary>Cuánto hay que preparar${P.dia === "Todos" ? "" : " para el " + esc(P.dia)}</summary>
        <ul>${prep.map(l => `<li><b>${esc(cap(cantTexto(l)))}</b> ${esc(l.platillo)}${l.opciones ? `<small>${esc(l.opciones)}</small>` : ""}</li>`).join("")}</ul></details>` : ""}
      ${lista.length ? lista.map(tarjetaPedido).join("") : `<p class="co-nada">${q ? "Nadie con ese nombre." : "Todavía no hay pedidos para este día."}</p>`}
      <p class="co-guia co-hora">${P.cargando ? "Actualizando…" : P.hora ? `Actualizado a las ${new Date(P.hora).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}` : ""}</p>`;
  }


  const sinAcentos = s => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  /* Cantidades como se dicen por teléfono: "1 kilo y medio", "medio litro", "2 flanes". */
  function cantidadHablada(p, qty) {
    if (p.unidad === "pza") return textoCantidad(p, qty);
    const u = p.unidad === "lt" ? "litro" : "kilo";
    if (qty === 0.5) return `medio ${u}`;
    const n = Math.floor(qty);
    if (qty === n) return `${n} ${u}${n === 1 ? "" : "s"}`;
    if (qty === n + 0.5) return `${n} ${u}${n === 1 ? "" : "s"} y medio`;
    return `${qty} ${u}s`;
  }
  /* Usa siempre el precio con el que se cobra (precio), no la etiqueta. */
  function precioHablado(p) {
    const u = p.unidad === "kg" ? "kilo" : p.unidad === "lt" ? "litro" : p.unidadSing;
    const varia = (p.opciones || []).some(g => g.elecciones.some(e => e.extra));
    return `${varia ? "Desde " : ""}${dinero(p.precio)} por ${u}`;
  }

  function irPaso(n) { history.pushState({ paso: n }, ""); verPaso(n); }
  function verPaso(n) {
    if (n === 4 && !C.guardado) n = 0;
    if ((n === 2 || n === 3) && !S.cart.length) n = 1;
    C.paso = n;
    pintarCocina();
    window.scrollTo(0, 0);
  }

  function pintarCocina() {
    const cuerpo = { 0: cocinaPedidos, 1: cocinaPlatillos, 2: cocinaCliente, 3: cocinaRevisar, 4: cocinaListo }[C.paso]();
    const cab = C.paso === 0 ? `<header class="co-cab"><div style="flex:1"><span>Cocina</span><h1>Pedidos</h1></div>
        <button class="co-atras" data-acc="co-recargar" aria-label="Actualizar la lista">Actualizar</button></header>`
      : C.paso === 4 ? "" : `<header class="co-cab">
        <button class="co-atras" data-acc="co-paso" data-n="${C.paso - 1}">${C.paso === 1 ? "Pedidos" : "Atrás"}</button>
        <div><span>Pedido nuevo · paso ${C.paso} de 3</span><h1>${PASOS[C.paso]}</h1></div>
      </header>`;
    $("#cocina").innerHTML = cab + `<div class="co-cuerpo">${cuerpo}</div><div class="co-pie" id="co-pie"></div>`;
    if (C.paso === 0) { pintarListaPedidos(); if (!P.lista || Date.now() - P.hora > 20000) cargarPedidos(!!P.lista); }
    if (C.paso === 1) pintarListaCocina();
    pintarPieCocina();
  }

  function pintarPieCocina() {
    const total = dinero(totalCarrito(S.cart));
    const boton = (acc, texto, extra = "") => `<button class="btn co-btn" data-acc="${acc}" ${extra}><span>${texto}</span><strong>${total}</strong></button>`;
    const errores = C.paso === 3 && S.errores.length ? `<p class="co-error" role="alert">${S.errores.map(esc).join(" ")}</p>` : "";
    $("#co-pie").innerHTML =
      C.paso === 0 ? `<button class="btn co-btn co-centro" data-acc="co-paso" data-n="1">+ Anotar pedido nuevo</button>`
      : C.paso === 1 ? (S.cart.length ? boton("co-paso", "Continuar", 'data-n="2"') : `<p class="co-guia">Toca un platillo para agregarlo</p>`)
      : C.paso === 2 ? boton("co-a-revisar", "Continuar")
      : C.paso === 3 ? errores + boton("guardar", S.guardando ? "Guardando…" : "Guardar pedido", S.guardando ? "disabled" : "")
      : `<button class="btn co-btn co-centro" data-acc="co-paso" data-n="0">Ver todos los pedidos</button>
         <button class="btn co-btn2 co-centro" data-acc="co-otro">Anotar otro pedido</button>`;
  }

  /* Paso 1: lista corrida de platillos, sin fotos, con buscador. */
  function cocinaPlatillos() {
    const quien = S.form.nombre.trim();
    return `${C.pendiente ? `<div class="co-aviso"><strong>Quedó un pedido sin guardar${quien ? ` de ${esc(quien)}` : ""}</strong>
        <button class="btn co-btn co-centro" data-acc="co-seguir">Seguir con ese pedido</button>
        <button class="btn co-btn2" data-acc="co-nuevo">Borrarlo y empezar otro</button></div>` : ""}
      <input class="co-busca" id="co-busca" type="search" autocomplete="off" enterkeyhint="search" placeholder="Buscar platillo" aria-label="Buscar platillo" value="${esc(C.busca)}">
      <div id="co-lista"></div>
      <p class="co-salir"><a href="./">Ver la página de clientes</a></p>`;
  }
  function pintarListaCocina() {
    const q = sinAcentos(C.busca.trim());
    const html = CATS.map(c => {
      const items = MENU.filter(p => p.cat === c.id && (!q || sinAcentos(p.nombre).includes(q)));
      return items.length ? `<h2>${esc(c.nombre)}</h2>${items.map(p => {
        const lleva = S.cart.filter(l => l.id === p.id).reduce((s, l) => r2(s + l.qty), 0);
        return `<button class="co-fila ${lleva ? "lleva" : ""}" data-acc="abrir" data-id="${p.id}">
          <span><strong>${esc(p.nombre)}</strong><small>${esc(precioHablado(p))}</small>
          ${lleva ? `<b>Lleva ${esc(cantidadHablada(p, lleva))}</b>` : ""}</span><i aria-hidden="true">+</i></button>`;
      }).join("")}` : "";
    }).join("");
    $("#co-lista").innerHTML = html || `<p class="co-nada">No hay ningún platillo con ese nombre.</p>`;
  }

  /* Hoja de un platillo. "i" es la línea del pedido si se está cambiando una que ya estaba.
     Las opciones empiezan sin marcar, para que nadie guarde una salsa que el cliente no pidió. */
  function abrirHojaCocina(id, i) {
    const l = i === undefined ? null : S.cart[i];
    const p = POR_ID[id];
    S.hoja = { p, i, opts: l ? { ...l.opts } : {}, qty: l ? l.qty : Math.max(minDe(p), 1), nota: l ? l.nota : "" };
    limpiarPanel("hoja");
    const grupos = (p.opciones || []).map(g => `<fieldset class="grupo"><legend>${esc(g.titulo)}</legend>
      <div class="co-opciones">${g.elecciones.map(el => {
        const sel = S.hoja.opts[g.id];
        const on = g.multiple ? (sel || []).includes(el.nombre) : sel === el.nombre;
        return `<label class="opcion"><input type="${g.multiple ? "checkbox" : "radio"}" name="g-${g.id}" data-grupo="${g.id}" value="${esc(el.nombre)}" ${on ? "checked" : ""}>
          <span>${esc(el.nombre)}${el.extra ? ` <small>+${dinero(el.extra)}</small>` : ""}</span></label>`;
      }).join("")}</div></fieldset>`).join("");
    pintarPanel("hoja", `<h3>${esc(p.nombre)}</h3><p class="desc-hoja">${esc(precioHablado(p))}</p>
      ${grupos}
      <div class="grupo"><span class="etiqueta">¿Cuánto?</span>
        <div class="paso co-cantidad">
          <button class="btn-paso" data-acc="hoja-menos" aria-label="Menos">−</button>
          <output id="hoja-qty" aria-live="polite"></output>
          <button class="btn-paso" data-acc="hoja-mas" aria-label="Más">+</button>
        </div></div>
      <label class="grupo"><span class="etiqueta">Nota <em>si hace falta</em></span>
        <input id="hoja-nota" autocomplete="off" maxlength="200" placeholder="Ej. sin picante" value="${esc(S.hoja.nota)}"></label>
      ${l ? `<button class="btn co-btn2" data-acc="co-quitar">Quitar del pedido</button>` : ""}`,
      `<p class="co-error" id="hoja-error" role="alert" hidden></p>
       <button class="btn co-btn" data-acc="hoja-agregar"><span>${l ? "Guardar cambio" : "Agregar"}</span><strong id="hoja-total"></strong></button>`);
    actualizarHoja();
    history.pushState({ paso: C.paso, hoja: true }, "");
    mostrar("hoja");
  }
  function agregarDesdeHojaCocina() {
    const { p, i, opts, qty, nota } = S.hoja;
    const faltan = opcionesFaltantes(p, opts);
    if (faltan.length) {
      const e = $("#hoja-error");
      e.textContent = `Falta elegir: ${faltan.join(" y ").toLowerCase()}.`;
      e.hidden = false;
      return;
    }
    const linea = { id: p.id, qty, opts, nota: nota.trim() };
    if (i === undefined) agregarAlCarrito(S.cart, linea);
    else {
      S.cart.splice(i, 1);
      if (S.cart.some(l => claveLinea(l) === claveLinea(linea))) agregarAlCarrito(S.cart, linea);
      else S.cart.splice(i, 0, linea);
    }
    C.busca = ""; C.pendiente = false;
    guardar();
    aviso(i === undefined ? `Agregado: ${p.nombre}` : "Cambio guardado");
    cerrarTodo();
  }

  /* Paso 2: datos del cliente. */
  function cocinaCliente() {
    const f = S.form;
    const falta = campo => S.errores.includes(campo);
    return `<label class="co-campo"><span>Nombre del cliente</span>
        <input id="f-nombre" autocomplete="off" autocapitalize="words" enterkeyhint="next" value="${esc(f.nombre)}">
        ${falta("nombre") ? `<b class="co-error" role="alert">Escribe el nombre del cliente.</b>` : ""}</label>
      <fieldset class="grupo co-campo"><legend>¿Qué día recoge?</legend>
        ${FECHAS.map(d => `<label class="opcion"><input type="radio" name="fecha" value="${d}" ${f.fecha === d ? "checked" : ""}><span>${esc(cap(fechaLarga(d)))}</span></label>`).join("")}
        ${falta("fecha") ? `<b class="co-error" role="alert">Elige el día.</b>` : ""}</fieldset>
      <label class="co-campo"><span>Teléfono <em>opcional</em></span>
        <input id="f-telefono" type="tel" inputmode="tel" autocomplete="off" value="${esc(f.telefono)}" placeholder="10 números"></label>
      <label class="co-campo"><span>Notas <em>opcional</em></span>
        <textarea id="f-notas" rows="2" placeholder="Anticipo, hora, alergias">${esc(f.notas)}</textarea></label>
      ${f.anoto.trim() && !C.editarAnoto
        ? `<p class="co-anoto">Lo anota <strong>${esc(f.anoto)}</strong> <button class="quitar" data-acc="co-anoto">Cambiar</button></p>`
        : `<label class="co-campo"><span>¿Quién lo anota? <em>opcional, se queda guardado en este celular</em></span>
        <input id="f-anoto" autocomplete="off" autocapitalize="words" value="${esc(f.anoto)}"></label>`}`;
  }
  function quitarErrorCampo(el) {
    const e = COCINA && el.closest(".co-campo") && el.closest(".co-campo").querySelector(".co-error");
    if (e) e.remove();
  }
  function pasarARevisar() {
    S.errores = [];
    if (S.form.nombre.trim().length < 2) S.errores.push("nombre");
    if (!FECHAS.includes(S.form.fecha)) S.errores.push("fecha");
    if (S.errores.length) {
      pintarCocina();
      $("#cocina .co-campo .co-error").parentElement.scrollIntoView({ block: "center" });
      return;
    }
    C.editarAnoto = false;
    irPaso(3);
  }

  /* Paso 3: resumen para leérselo al cliente. */
  function cocinaRevisar() {
    const f = S.form, digitos = f.telefono.replace(/\D/g, "").length;
    return `<p class="co-guia">Léele el pedido al cliente antes de guardarlo.</p>
      <section class="co-caja"><div class="co-linea"><div><strong>${esc(f.nombre)}</strong>
          <span>Recoge el ${esc(fechaLarga(f.fecha))}</span>
          ${f.telefono.trim() ? `<span>Tel. ${esc(f.telefono)}</span>` : ""}
          ${digitos && digitos < 10 ? `<b class="co-error">Al teléfono le faltan números (tiene ${digitos}).</b>` : ""}
          ${f.notas.trim() ? `<span>Nota: ${esc(f.notas)}</span>` : ""}</div>
        <button class="co-cambiar" data-acc="co-paso" data-n="2" aria-label="Cambiar datos del cliente">Cambiar</button></div></section>
      <section class="co-caja">${S.cart.map((l, i) => {
        const p = POR_ID[l.id], o = textoOpciones(p, l.opts);
        return `<div class="co-linea"><div><strong>${esc(p.nombre)}</strong>
            <span>${esc(cap(cantidadHablada(p, l.qty)))} · ${dinero(totalLinea(l))}</span>
            ${o ? `<span>${esc(o)}</span>` : ""}${l.nota ? `<span>Nota: ${esc(l.nota)}</span>` : ""}</div>
          <button class="co-cambiar" data-acc="co-editar" data-i="${i}" aria-label="Cambiar ${esc(p.nombre)}">Cambiar</button></div>`;
      }).join("")}
        <div class="co-total"><span>Total</span><strong>${dinero(totalCarrito(S.cart))}</strong></div></section>
      <button class="btn co-btn2" data-acc="co-paso" data-n="1">Agregar otro platillo</button>
      <button class="btn btn-texto" data-acc="co-nuevo">Borrar todo el pedido</button>`;
  }

  function cocinaListo() {
    const g = C.guardado;
    return `<div class="co-listo" role="status">
      <svg width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.4 3.4L17 9"/></svg>
      <h1>Pedido guardado</h1><p><strong>${esc(g.nombre)}</strong><br>${esc(cap(fechaLarga(g.fecha)))}<br>${dinero(g.total)}</p></div>`;
  }

  function limpiarPedidoCocina() {
    S.cart = []; S.errores = []; S.idPedido = "";
    S.form = { ...S.form, nombre: "", telefono: "", fecha: "", notas: "" };
    C.busca = ""; C.pendiente = false;
    guardar();
  }

  async function guardarCocina() {
    if (S.guardando) return;
    const pin = leerPin();
    if (!pin) { C.guardarAlEntrar = true; abrirAcceso(); return; }
    S.errores = []; S.guardando = true; pintarPieCocina();
    // Mismo ID si se reintenta: si quedara repetido en la hoja, se nota.
    S.idPedido = S.idPedido || nuevoId();
    // Copia de lo que se manda: es lo que se confirma en la pantalla final.
    const pedido = { nombre: S.form.nombre.trim(), fecha: S.form.fecha, total: totalCarrito(S.cart) };
    try {
      const res = await llamarRegistro({ ...datosPedido("telefono"), pin, anoto: S.form.anoto.trim() });
      if (res.ok) {
        C.guardado = pedido;
        P.hora = 0;   // la lista se vuelve a traer al regresar a Pedidos
        limpiarPedidoCocina();
        S.guardando = false;
        history.replaceState({ paso: 4 }, "");
        verPaso(4);
        return;
      }
      if (res.error === "pin") {
        ponerPin(""); C.guardarAlEntrar = true;
        abrirAcceso("El PIN cambió. Escríbelo de nuevo para guardar el pedido.");
      } else S.errores = ["No se pudo guardar. Inténtalo otra vez."];
    } catch (e) {
      S.errores = ["No se pudo confirmar que se guardó. Revisa tu internet y presiona Guardar otra vez. El pedido sigue aquí."];
    }
    S.guardando = false;
    pintarPieCocina();
  }

  function iniciarCocina() {
    document.documentElement.classList.add("cocina");
    document.body.classList.add("modo-cocina");
    document.title = "Cocina · " + CFG.titulo;
    $("#cocina").hidden = false;
    C.pendiente = S.cart.length > 0;
    history.scrollRestoration = "manual";
    history.replaceState({ paso: 0 }, "");
    window.addEventListener("popstate", ev => {
      if (S.guardando) { history.pushState({ paso: 3 }, ""); return; }   // no salirse a medio guardar
      const n = ev.state && typeof ev.state.paso === "number" ? ev.state.paso : 0;
      const mismaPantalla = n === C.paso;
      ocultar("hoja"); ocultar("acceso");
      if (mismaPantalla) { const y = window.scrollY; if (n === 3 && !S.cart.length) return verPaso(1); pintarCocina(); window.scrollTo(0, y); }
      else verPaso(n);
    });
    pintarCocina();
    // Se actualiza sola cada minuto mientras esté abierta la lista
    setInterval(() => { if (C.paso === 0 && !document.hidden && document.querySelector(".modal:not([hidden])") === null) cargarPedidos(true); }, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && C.paso === 0 && Date.now() - P.hora > 30000) cargarPedidos(true); });
  }

  function enviarPedido() {
    S.errores = validarPedido(S.cart, S.form);
    if (S.errores.length) {
      pintarCarrito();
      const e = $("#errores"); if (e && e.scrollIntoView) e.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    if (/X/i.test(CFG.whatsapp)) {
      aviso("Falta configurar el número de WhatsApp en menu.js");
      return;
    }
    const id = registrarPedido("whatsapp");
    const texto = mensajePedido(S.cart, S.form, id);
    const num = CFG.whatsapp.replace(/\D/g, "");
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(texto)}`, "_blank", "noopener");
    S.enviado = true; guardar(); pintarCarrito();
  }

  async function copiarPedido() {
    S.errores = validarPedido(S.cart, S.form);
    if (S.errores.length) { pintarCarrito(); return; }
    const id = registrarPedido("copiado");
    const texto = mensajePedido(S.cart, S.form, id);
    try { await navigator.clipboard.writeText(texto); aviso("Pedido copiado. Pégalo en WhatsApp."); }
    catch (e) { window.prompt("Copia tu pedido:", texto); }
  }

  /* ---------- asistente ---------- */
  const PREGUNTAS = [
    { id: "ocasion", tipo: "uno", titulo: "¿Con quién será la cena?",
      opciones: [["familia", "En familia"], ["amigos", "Con amigos"], ["pareja", "Cena íntima, en pareja"]] },
    { id: "personas", tipo: "numero", titulo: "¿Cuántas personas serán?" },
    { id: "evitar", tipo: "multi", titulo: "¿Hay algo que NO coman?",
      opciones: [["cerdo", "Cerdo"], ["mariscos", "Mariscos y pescado"], ["frutos_secos", "Nueces y frutos secos"], ["queso", "Queso"]],
      ninguno: "Nada, comemos de todo" },
    { id: "gustos", tipo: "multi", titulo: "¿Qué se les antoja?",
      opciones: [["tradicional", "Lo tradicional"], ["mexicano", "Sabor mexicano"], ["italiano", "Algo italiano"], ["queso", "Con queso"], ["ligero", "Fresco y ligero"]],
      ninguno: "Sorpréndanme" },
  ];

  function abrirAsistente() {
    ocultar("carrito");
    S.asist = { paso: 0, resp: { ocasion: null, personas: 6, evitar: [], gustos: [] }, variante: 0, res: null };
    limpiarPanel("asistente");
    pintarAsistente();
    mostrar("asistente");
  }

  function etiquetaRespuesta(q, r) {
    if (q.tipo === "numero") return `${r.personas} ${r.personas === 1 ? "persona" : "personas"}`;
    if (q.tipo === "uno") return q.opciones.find(o => o[0] === r.ocasion)[1];
    const sel = r[q.id];
    return sel.length ? sel.map(k => q.opciones.find(o => o[0] === k)[1]).join(", ") : q.ninguno;
  }

  function pintarAsistente() {
    const A = S.asist;
    let html = `<div class="asist-cab"><span class="gato-grande">${GATO_SVG}</span><div><h3>Te ayudamos a elegir</h3>
      <p class="chico">Responde unas preguntas y armamos una propuesta con cantidades.</p></div></div><div class="chat">`;
    let pie = "";

    const hechas = A.res ? PREGUNTAS.length : A.paso;
    for (let i = 0; i < hechas; i++) {
      html += `<div class="burbuja bot">${esc(PREGUNTAS[i].titulo)}</div>
               <div class="burbuja yo">${esc(etiquetaRespuesta(PREGUNTAS[i], A.resp))}</div>`;
    }

    if (!A.res) {
      const q = PREGUNTAS[A.paso];
      const sig = `<button class="btn btn-primario" data-acc="as-sig">Continuar</button>`;
      html += `<div class="burbuja bot">${esc(q.titulo)}</div><div class="respuestas">`;
      if (q.tipo === "uno") {
        html += q.opciones.map(([v, t]) => `<button class="chip" data-acc="as-uno" data-v="${v}">${esc(t)}</button>`).join("");
      } else if (q.tipo === "numero") {
        html += `<div class="paso paso-grande"><button class="btn-paso" data-acc="as-menos" aria-label="Menos">−</button>
          <output>${A.resp.personas}</output>
          <button class="btn-paso" data-acc="as-mas" aria-label="Más">+</button></div>`;
        pie = sig;
      } else {
        const sel = A.resp[q.id];
        html += q.opciones.map(([v, t]) =>
          `<button class="chip ${sel.includes(v) ? "activo" : ""}" data-acc="as-multi" data-v="${v}" aria-pressed="${sel.includes(v)}">${esc(t)}</button>`).join("");
        html += `<button class="chip ${sel.length ? "" : "activo"}" data-acc="as-ninguno">${esc(q.ninguno)}</button>`;
        pie = sig;
      }
      html += `</div>`;
      if (A.paso > 0) pie = `<div class="pie-fila"><button class="btn btn-suave btn-atras" data-acc="as-atras">Atrás</button>${pie}</div>`;
    } else {
      html += `<div class="burbuja bot" id="as-inicio">${A.res.vacio
        ? "Con esas restricciones no encontré una combinación completa. Escríbenos por WhatsApp y armamos algo a tu medida."
        : `Esto les propongo para ${A.resp.personas} ${A.resp.personas === 1 ? "persona" : "personas"}:`}</div>`;
      if (!A.res.vacio) html += propuestaHTML(A);
      html += `<div class="acciones">
        ${A.res.vacio ? "" : `<button class="btn btn-suave" data-acc="as-otra">Otra propuesta</button>`}
        <button class="btn btn-texto" data-acc="as-reiniciar">Cambiar mis respuestas</button></div>`;
      if (!A.res.vacio)
        pie = `<button class="btn btn-primario" data-acc="as-agregar"><span>Agregar todo al pedido</span><strong>${dinero(A.res.total)}</strong></button>`;
    }
    html += `</div>`;
    pintarPanel("asistente", html, pie);

    const cuerpo = $("#asistente-panel .cuerpo");
    if (!A.res) cuerpo.scrollTop = cuerpo.scrollHeight;          // la pregunta nueva queda a la vista
    else if (A.nuevo) {
      A.nuevo = false;
      const t = $("#as-inicio");
      if (t && t.scrollIntoView) t.scrollIntoView({ block: "start" });
    }
  }

  function propuestaHTML(A) {
    const lineas = A.res.lineas.map((l, i) => {
      const p = POR_ID[l.id];
      const selects = (p.opciones || []).map(g => `
        <label class="mini-sel"><span>${esc(g.titulo)}</span>
          <select data-acc-sel="1" data-i="${i}" data-grupo="${g.id}">
            ${g.elecciones.map(el => `<option ${l.opts[g.id] === el.nombre ? "selected" : ""}>${esc(el.nombre)}</option>`).join("")}
          </select></label>`).join("");
      return `<li class="linea">
        <div class="linea-info">
          <strong>${esc(p.nombre)}</strong>
          <span class="chico">${esc(textoCantidad(p, l.qty))}</span>
          ${l.motivo ? `<span class="chico motivo">${esc(l.motivo)}</span>` : ""}
          ${selects}
        </div>
        <strong class="sub">${dinero(totalLinea(l))}</strong>
      </li>`;
    }).join("");
    return `<div class="propuesta"><ul class="lineas">${lineas}</ul>
      <div class="total"><span>Total estimado</span><strong id="as-total">${dinero(A.res.total)}</strong></div>
      <p class="chico">Cantidades calculadas para ${A.resp.personas} personas, con porciones generosas. Puedes ajustarlas después en tu pedido.
      Si hay alergias, confírmalo con nosotras: el filtro se basa en los ingredientes que conocemos del menú.</p></div>`;
  }

  function calcularPropuesta() { S.asist.res = recomendar(S.asist.resp, S.asist.variante); S.asist.nuevo = true; }

  /* ---------- eventos ---------- */
  document.addEventListener("click", ev => {
    const el = ev.target.closest("[data-acc]");
    if (!el) {
      if (ev.target.classList && ev.target.classList.contains("modal")) cerrarTodo();
      return;
    }
    const acc = el.dataset.acc;
    const i = Number(el.dataset.i);
    switch (acc) {
      case "abrir": (COCINA ? abrirHojaCocina : abrirHoja)(el.dataset.id); break;
      case "cerrar": C.guardarAlEntrar = false; cerrarTodo(); break;
      case "asistente": abrirAsistente(); break;
      case "carrito": abrirCarrito(); break;
      case "inicio": cerrarTodo(); window.scrollTo({ top: 0, behavior: "smooth" }); break;

      case "hoja-menos": { const h = S.hoja; h.qty = r2(Math.max(minDe(h.p), h.qty - pasoDe(h.p))); actualizarHoja(); break; }
      case "hoja-mas": { const h = S.hoja; h.qty = r2(h.qty + pasoDe(h.p)); actualizarHoja(); break; }
      case "hoja-agregar": COCINA ? agregarDesdeHojaCocina() : agregarDesdeHoja(); break;

      case "linea-menos": {
        const l = S.cart[i], p = POR_ID[l.id];
        l.qty = r2(Math.max(minDe(p), l.qty - pasoDe(p)));
        guardar(); pintarBarra(); pintarCarrito(); break;
      }
      case "linea-mas": { const l = S.cart[i]; l.qty = r2(l.qty + pasoDe(POR_ID[l.id])); guardar(); pintarBarra(); pintarCarrito(); break; }
      case "linea-quitar": S.cart.splice(i, 1); guardar(); pintarBarra(); pintarCarrito(); break;
      case "vaciar": if (window.confirm("¿Vaciar todo tu pedido?")) { S.cart = []; S.enviado = false; olvidarIdCliente(); ultimoRegistro = ""; guardar(); pintarBarra(); pintarCarrito(); } break;
      case "enviar": enviarPedido(); break;
      case "copiar": copiarPedido(); break;
      case "guardar": guardarCocina(); break;
      case "pin-entrar": entrarCocina(); break;
      case "co-paso": if (S.guardando) break; S.errores = []; irPaso(Number(el.dataset.n)); break;
      case "co-a-revisar": pasarARevisar(); break;
      case "co-editar": if (!S.guardando) abrirHojaCocina(S.cart[i].id, i); break;
      case "co-quitar": S.cart.splice(S.hoja.i, 1); guardar(); cerrarTodo(); break;
      case "co-seguir": C.pendiente = false; pintarCocina(); break;
      case "co-nuevo": if (!S.guardando && window.confirm("¿Borrar este pedido y empezar otro?")) { limpiarPedidoCocina(); irPaso(1); } break;
      case "co-otro": irPaso(1); break;
      case "co-seguir1": C.pendiente = false; irPaso(1); break;
      case "co-dia": P.dia = el.dataset.d; document.querySelectorAll(".co-dia").forEach(b => { const on = b.dataset.d === P.dia; b.classList.toggle("activo", on); b.setAttribute("aria-pressed", on); }); pintarListaPedidos(); break;
      case "co-recargar": cargarPedidos(); break;
      case "co-est": {
        const p = (P.lista || []).find(x => x.id === el.dataset.id);
        if (el.dataset.pregunta && !window.confirm(`¿Cancelar el pedido de ${p ? p.cliente : "este cliente"}?`)) break;
        cambiarEstado(el.dataset.id, el.dataset.campo, el.dataset.v); break;
      }
      case "co-anoto": C.editarAnoto = true; pintarCocina(); $("#f-anoto").focus(); break;

      case "as-uno": S.asist.resp.ocasion = el.dataset.v; S.asist.paso++; pintarAsistente(); break;
      case "as-menos": S.asist.resp.personas = Math.max(1, S.asist.resp.personas - 1); pintarAsistente(); break;
      case "as-mas": S.asist.resp.personas = Math.min(80, S.asist.resp.personas + 1); pintarAsistente(); break;
      case "as-multi": {
        const q = PREGUNTAS[S.asist.paso], sel = S.asist.resp[q.id], v = el.dataset.v;
        S.asist.resp[q.id] = sel.includes(v) ? sel.filter(x => x !== v) : [...sel, v];
        pintarAsistente(); break;
      }
      case "as-ninguno": S.asist.resp[PREGUNTAS[S.asist.paso].id] = []; pintarAsistente(); break;
      case "as-sig":
        if (S.asist.paso < PREGUNTAS.length - 1) S.asist.paso++;
        else calcularPropuesta();
        pintarAsistente(); break;
      case "as-atras": S.asist.paso = Math.max(0, S.asist.paso - 1); pintarAsistente(); break;
      case "as-otra": S.asist.variante++; calcularPropuesta(); pintarAsistente(); break;
      case "as-reiniciar": S.asist.res = null; S.asist.paso = 0; S.asist.variante = 0; pintarAsistente(); break;
      case "as-agregar":
        for (const l of S.asist.res.lineas) agregarAlCarrito(S.cart, { id: l.id, qty: l.qty, opts: l.opts, nota: "" });
        S.enviado = false; guardar(); pintarBarra(); ocultar("asistente"); abrirCarrito();
        aviso("Propuesta agregada. Revisa cantidades y completa tus datos."); break;
    }
  });

  document.addEventListener("change", ev => {
    const t = ev.target;
    // Opciones en la hoja de detalle
    if (t.dataset && t.dataset.grupo && S.hoja && !t.dataset.accSel) {
      const g = S.hoja.p.opciones.find(x => x.id === t.dataset.grupo);
      if (g.multiple) {
        const cur = new Set(S.hoja.opts[g.id] || []);
        t.checked ? cur.add(t.value) : cur.delete(t.value);
        S.hoja.opts[g.id] = [...cur];
      } else S.hoja.opts[g.id] = t.value;
      const e = $("#hoja-error"); if (e) e.hidden = true;
      actualizarHoja();
      return;
    }
    // Selector dentro de la propuesta del asistente
    if (t.dataset && t.dataset.accSel && S.asist && S.asist.res) {
      const l = S.asist.res.lineas[Number(t.dataset.i)];
      l.opts[t.dataset.grupo] = t.value;
      S.asist.res.total = totalCarrito(S.asist.res.lineas);
      pintarAsistente();
      return;
    }
    // Formulario del pedido
    if (t.name === "fecha") { S.form.fecha = t.value; guardar(); quitarErrorCampo(t); }
  });

  document.addEventListener("input", ev => {
    const t = ev.target;
    if (t.id === "hoja-nota" && S.hoja) S.hoja.nota = t.value;
    if (t.id === "co-busca") { C.busca = t.value; pintarListaCocina(); }
    if (t.id === "co-busca-ped") { P.busca = t.value; pintarListaPedidos(); }
    const mapa = { "f-nombre": "nombre", "f-telefono": "telefono", "f-notas": "notas", "f-anoto": "anoto" };
    if (mapa[t.id]) { S.form[mapa[t.id]] = t.value; guardar(); quitarErrorCampo(t); }
  });

  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape") cerrarTodo();
    if (ev.key === "Enter" && ev.target.id === "pin") { ev.preventDefault(); entrarCocina(); }
  });

  /* ---------- inicio ---------- */
  function iniciar() {
    cargarGuardado();
    if (COCINA) { iniciarCocina(); return; }
    pintarPortada(); pintarCategorias(); pintarMenu(); vigilarCategorias(); pintarBarra(); ponerGatos();
  }
  iniciar();
}