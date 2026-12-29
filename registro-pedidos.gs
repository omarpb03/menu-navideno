/* =============================================================================
   REGISTRO DE PEDIDOS — pega este código en tu Google Sheet: Extensiones > Apps Script
   Guarda en la pestaña "Pedidos" (una fila por platillo):
   - los pedidos que los clientes envían desde la página, y
   - los pedidos por teléfono que se anotan en el modo cocina (?cocina), que piden PIN.
   El modo cocina también lee aquí la lista de pedidos y marca Confirmado / Entregado (con PIN).
   Si cambias este código: Implementar > Administrar implementaciones > lápiz >
   Versión: "Nueva versión" > Implementar (así la URL sigue siendo la misma).
   ============================================================================= */

// El PIN NO se escribe en este archivo (el repositorio es público). Se guarda en Apps Script:
// Configuración del proyecto (engrane) > Propiedades del script > propiedad "PIN".
// Si la propiedad falta o está vacía, no se acepta ningún PIN.
function pinCorrecto(pin) {
  const real = String(PropertiesService.getScriptProperties().getProperty("PIN") || "").trim();
  return real !== "" && String(pin || "") === real;
}

const HOJA = "Pedidos";
const ENCABEZADOS = ["Fecha de registro", "ID pedido", "Origen", "Cliente", "Teléfono", "Día de recoger",
                     "Platillo", "Categoría", "Opciones", "Cantidad", "Unidad", "Subtotal", "Total del pedido",
                     "Nota", "Confirmado", "Anotó", "Entregado"];
const ORIGENES = { whatsapp: "Página (WhatsApp)", copiado: "Página (copiado)", telefono: "Teléfono" };

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: "datos" }); }

  // Revisar el PIN al entrar al modo cocina
  if (d.accion === "verificar") return json({ ok: pinCorrecto(d.pin) });

  // Lista de pedidos y cambios de estado: solo con el PIN
  if (d.accion === "listar" || d.accion === "estado") {
    if (!pinCorrecto(d.pin)) return json({ ok: false, error: "pin" });
    if (d.accion === "listar") return json({ ok: true, pedidos: listar() });
    return json(cambiarEstado(String(d.id || ""), String(d.campo || ""), String(d.valor || "")));
  }
  if (d.accion) return json({ ok: false, error: "accion" });

  // Los pedidos por teléfono solo se aceptan con el PIN correcto
  if (d.origen === "telefono" && !pinCorrecto(d.pin)) return json({ ok: false, error: "pin" });
  if (!Array.isArray(d.lineas) || !d.lineas.length || d.lineas.length > 60) return json({ ok: false, error: "vacio" });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let hoja = ss.getSheetByName(HOJA);
    if (!hoja) {
      hoja = ss.insertSheet(HOJA);
      hoja.appendRow(ENCABEZADOS);
      hoja.setFrozenRows(1);
      hoja.getRange(1, 1, 1, ENCABEZADOS.length).setFontWeight("bold");
    }
    const ahora = new Date();
    const t = v => String(v == null ? "" : v).slice(0, 300);
    const telefono = d.origen === "telefono";
    // Si el mismo pedido llega otra vez (el cliente lo cambió y lo volvió a mandar, o se reintentó
    // el guardado), se borra la versión anterior y se conserva su Confirmado / Entregado.
    let confirmadoAntes = "", entregadoAntes = "";
    const idNuevo = t(d.id);
    if (idNuevo && hoja.getLastRow() > 1) {
      const viejas = hoja.getRange(2, 1, hoja.getLastRow() - 1, ENCABEZADOS.length).getValues();
      for (let i = viejas.length - 1; i >= 0; i--) {
        if (String(viejas[i][1]) !== idNuevo) continue;
        if (!/cancel/i.test(String(viejas[i][14]))) { confirmadoAntes = confirmadoAntes || String(viejas[i][14]); entregadoAntes = entregadoAntes || String(viejas[i][16]); }
        hoja.deleteRow(i + 2);
      }
    }
    const filas = d.lineas.map(l => [
      ahora, t(d.id), ORIGENES[d.origen] || t(d.origen), t(d.nombre), "'" + t(d.telefono), "'" + diaTexto(d.fecha),
      t(l.platillo), t(l.categoria), t(l.opciones), Number(l.cantidad) || 0, t(l.unidad),
      Number(l.subtotal) || 0, Number(d.total) || 0,
      [t(l.nota), t(d.notas)].filter(Boolean).join(" · "),
      telefono ? "Sí" : confirmadoAntes, telefono ? t(d.anoto) : "", entregadoAntes,
    ]);
    hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, ENCABEZADOS.length).setValues(filas);
    return json({ ok: true });
  } finally {
    lock.releaseLock();
  }
}

// Junta las filas por ID de pedido: un pedido con sus platillos
function listar() {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA);
  if (!hoja || hoja.getLastRow() < 2) return [];
  const filas = hoja.getRange(2, 1, hoja.getLastRow() - 1, ENCABEZADOS.length).getValues();
  const s = v => String(v == null ? "" : v).replace(/^'/, "");
  const por = {};
  for (const r of filas) {
    const id = s(r[1]); if (!id) continue;
    if (!por[id]) por[id] = { id, registrado: r[0] instanceof Date ? r[0].getTime() : 0, origen: s(r[2]), cliente: s(r[3]),
      telefono: s(r[4]), dia: s(r[5]), total: Number(r[12]) || 0, confirmado: s(r[14]), anoto: s(r[15]), entregado: s(r[16]), lineas: [] };
    por[id].lineas.push({ platillo: s(r[6]), opciones: s(r[8]), cantidad: Number(r[9]) || 0, unidad: s(r[10]), subtotal: Number(r[11]) || 0, nota: s(r[13]) });
  }
  return Object.values(por);
}

// Marca Confirmado ("Sí", "Cancelado" o vacío) o Entregado ("Sí" o vacío) en todas las filas del pedido
function cambiarEstado(id, campo, valor) {
  if (!id || !["confirmado", "entregado"].includes(campo) || !["", "Sí", "Cancelado"].includes(valor)) return { ok: false, error: "datos" };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJA);
    if (!hoja || hoja.getLastRow() < 2) return { ok: false, error: "vacio" };
    if (hoja.getRange(1, 17).getValue() !== "Entregado") hoja.getRange(1, 17).setValue("Entregado").setFontWeight("bold");
    const col = campo === "entregado" ? 17 : 15;
    const ids = hoja.getRange(2, 2, hoja.getLastRow() - 1, 1).getValues();
    let n = 0;
    ids.forEach((r, i) => { if (String(r[0]) === id) { hoja.getRange(i + 2, col).setValue(valor); n++; } });
    return n ? { ok: true } : { ok: false, error: "no-existe" };
  } finally {
    lock.releaseLock();
  }
}

// "2026-12-24" → "24 de diciembre" (como texto, para que la hoja no lo cambie a fecha)
function diaTexto(iso) {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(iso || ""));
  const meses = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
  return m ? `${Number(m[2])} de ${meses[Number(m[1]) - 1]}` : String(iso || "");
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
