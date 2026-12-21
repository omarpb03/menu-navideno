/* =============================================================================
   REGISTRO DE PEDIDOS — pega este código en tu Google Sheet: Extensiones > Apps Script
   Guarda en la pestaña "Pedidos" (una fila por platillo):
   - los pedidos que los clientes envían desde la página, y
   - los pedidos por teléfono que se anotan en el modo cocina (?cocina), que piden PIN.
   Si cambias este código: Implementar > Administrar implementaciones > lápiz >
   Versión: "Nueva versión" > Implementar (así la URL sigue siendo la misma).
   ============================================================================= */

const PIN = "2412";   // ← CAMBIA ESTE PIN. Solo lo saben ustedes; no se escribe en la página.

const HOJA = "Pedidos";
const ENCABEZADOS = ["Fecha de registro", "ID pedido", "Origen", "Cliente", "Teléfono", "Día de recoger",
                     "Platillo", "Categoría", "Opciones", "Cantidad", "Unidad", "Subtotal", "Total del pedido",
                     "Nota", "Confirmado", "Anotó"];
const ORIGENES = { whatsapp: "Página (WhatsApp)", copiado: "Página (copiado)", telefono: "Teléfono" };

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: "datos" }); }

  // Revisar el PIN al entrar al modo cocina
  if (d.accion === "verificar") return json({ ok: String(d.pin || "") === PIN });

  // Los pedidos por teléfono solo se aceptan con el PIN correcto
  if (d.origen === "telefono" && String(d.pin || "") !== PIN) return json({ ok: false, error: "pin" });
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
    const filas = d.lineas.map(l => [
      ahora, t(d.id), ORIGENES[d.origen] || t(d.origen), t(d.nombre), "'" + t(d.telefono), "'" + diaTexto(d.fecha),
      t(l.platillo), t(l.categoria), t(l.opciones), Number(l.cantidad) || 0, t(l.unidad),
      Number(l.subtotal) || 0, Number(d.total) || 0,
      [t(l.nota), t(d.notas)].filter(Boolean).join(" · "),
      telefono ? "Sí" : "", telefono ? t(d.anoto) : "",
    ]);
    hoja.getRange(hoja.getLastRow() + 1, 1, filas.length, ENCABEZADOS.length).setValues(filas);
    return json({ ok: true });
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