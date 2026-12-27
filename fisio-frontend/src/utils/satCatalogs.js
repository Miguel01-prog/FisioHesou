// Catálogos SAT México (CFDI 4.0) y utilidades de facturación

export const REGIMENES_FISCALES_SAT = [
  { clave: "605", descripcion: "605 - Sueldos y Salarios e Ingresos Asimilados a Salarios" },
  { clave: "612", descripcion: "612 - Personas Físicas con Actividades Empresariales y Profesionales" },
  { clave: "626", descripcion: "626 - Régimen Simplificado de Confianza (RESICO)" },
  { clave: "601", descripcion: "601 - General de Ley Personas Morales" },
  { clave: "603", descripcion: "603 - Personas Morales con Fines no Lucrativos" },
  { clave: "606", descripcion: "606 - Arrendamiento" },
  { clave: "607", descripcion: "607 - Régimen de Enajenación o Adquisición de Bienes" },
  { clave: "608", descripcion: "608 - Demás ingresos" },
  { clave: "610", descripcion: "610 - Residentes en el Extranjero sin Establecimiento Permanente en México" },
  { clave: "611", descripcion: "611 - Ingresos por Dividendos (socios y accionistas)" },
  { clave: "614", descripcion: "614 - Ingresos por intereses" },
  { clave: "615", descripcion: "615 - Régimen de los ingresos por obtención de premios" },
  { clave: "616", descripcion: "616 - Sin obligaciones fiscales" },
  { clave: "620", descripcion: "620 - Sociedades Cooperativas de Producción que optan por diferir sus ingresos" },
  { clave: "621", descripcion: "621 - Incorporación Fiscal" },
  { clave: "622", descripcion: "622 - Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras" },
  { clave: "625", descripcion: "625 - Régimen de las Actividades Empresariales con ingresos a través de Plataformas Tecnológicas" }
];

export const USOS_CFDI_SAT = [
  { clave: "D01", descripcion: "D01 - Honorarios médicos, dentales y gastos hospitalarios" },
  { clave: "D02", descripcion: "D02 - Gastos médicos por incapacidad o discapacidad" },
  { clave: "G03", descripcion: "G03 - Gastos en general" },
  { clave: "S01", descripcion: "S01 - Sin efectos fiscales" },
  { clave: "CP01", descripcion: "CP01 - Pagos" },
  { clave: "CN01", descripcion: "CN01 - Nómina" },
  { clave: "G01", descripcion: "G01 - Adquisición de mercancías" }
];

export const FORMAS_PAGO_SAT_MAP = {
  efectivo: { clave: "01", label: "01 - Efectivo" },
  transferencia: { clave: "03", label: "03 - Transferencia electrónica de fondos" },
  tarjeta: { clave: "04/28", label: "04/28 - Tarjeta de crédito / débito" },
  otro: { clave: "99", label: "99 - Por definir" }
};

export const getRegimenLabel = (clave = "") => {
  const found = REGIMENES_FISCALES_SAT.find((r) => r.clave === String(clave).trim());
  return found ? found.descripcion : (clave || "No especificado");
};

export const getUsoCfdiLabel = (clave = "") => {
  const found = USOS_CFDI_SAT.find((u) => u.clave === String(clave).trim());
  return found ? found.descripcion : (clave || "No especificado");
};

export const getFormaPagoSatLabel = (metodo = "") => {
  const m = String(metodo || "").toLowerCase();
  return FORMAS_PAGO_SAT_MAP[m]?.label || "99 - Por definir";
};

export const getMetodoPagoTexto = (metodo = "") => {
  const map = {
    efectivo: "Efectivo",
    tarjeta: "Tarjeta",
    transferencia: "Transferencia",
    otro: "Otro"
  };
  return map[String(metodo || "").toLowerCase()] || metodo || "Otro";
};

export const validarRFC = (rfc = "") => {
  return /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i.test(String(rfc || "").trim());
};

export const validarCP = (cp = "") => {
  return /^\d{5}$/.test(String(cp || "").trim());
};

export const tieneDatosFiscalesCompletos = (datos = {}) => {
  if (!datos) return false;
  return Boolean(
    validarRFC(datos.rfc) &&
    String(datos.razonSocial || "").trim() &&
    String(datos.regimenFiscal || "").trim() &&
    validarCP(datos.codigoPostal) &&
    String(datos.usoCfdi || "").trim()
  );
};

export const formatCurrencyMXN = (amount = 0) => {
  return new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2
  }).format(Number(amount) || 0);
};

export const formatFechaCorta = (dateVal) => {
  if (!dateVal) return "—";
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-MX", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
};

export const generarTextoResumenFactura = ({
  clinicaNombre = "Clínica",
  pacienteNombre = "",
  datosFiscales = {},
  conceptos = [],
  total = 0,
  formaPagoPrincipal = "efectivo",
  folio = "",
  folioFiscal = "",
  periodoDesde = "",
  periodoHasta = "",
  notas = ""
}) => {
  const periodoTexto = periodoDesde || periodoHasta
    ? `${periodoDesde ? formatFechaCorta(`${periodoDesde}T12:00:00`) : "Inicio"} al ${periodoHasta ? formatFechaCorta(`${periodoHasta}T12:00:00`) : "Hoy"}`
    : null;
  const lineas = [
    `=== RESUMEN DE FACTURACIÓN - ${clinicaNombre.toUpperCase()} ===`,
    folio ? `Folio interno: ${folio}` : null,
    folioFiscal ? `Folio fiscal / UUID: ${folioFiscal}` : null,
    periodoTexto ? `Periodo consultado: ${periodoTexto}` : null,
    `Fecha de solicitud: ${formatFechaCorta(new Date())}`,
    "",
    "--- DATOS FISCALES DEL RECEPTOR (CFDI 4.0) ---",
    `Paciente: ${pacienteNombre || "—"}`,
    `RFC: ${datosFiscales.rfc || "Sin registrar"}`,
    `Razón Social: ${datosFiscales.razonSocial || "Sin registrar"}`,
    `Régimen Fiscal: ${getRegimenLabel(datosFiscales.regimenFiscal)}`,
    `Código Postal: ${datosFiscales.codigoPostal || "Sin registrar"}`,
    `Uso de CFDI: ${getUsoCfdiLabel(datosFiscales.usoCfdi)}`,
    `Correo: ${datosFiscales.correoFacturacion || "No especificado"}`,
    `Forma de pago SAT sugerida: ${getFormaPagoSatLabel(formaPagoPrincipal)}`,
    "",
    `--- SERVICIOS INCLUIDOS (${conceptos.length}) ---`,
    ...conceptos.map(
      (c, i) =>
        `${i + 1}. [${formatFechaCorta(c.fecha)}] ${c.concepto} (${getMetodoPagoTexto(c.metodoPago)}) — ${formatCurrencyMXN(c.monto)}`
    ),
    "",
    "--- TOTALES ---",
    `Subtotal: ${formatCurrencyMXN(total)}`,
    `IVA: $0.00 MXN (Exento de IVA - Servicios profesionales de salud, Art. 15 LIVA)`,
    `TOTAL A FACTURAR: ${formatCurrencyMXN(total)}`,
    notas ? `\nNotas: ${notas}` : null
  ].filter((l) => l !== null);

  return lineas.join("\n");
};

const escapeHtml = (str = "") =>
  String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const imprimirResumenFactura = ({
  clinicaNombre = "Clínica",
  pacienteNombre = "",
  datosFiscales = {},
  conceptos = [],
  total = 0,
  formaPagoPrincipal = "efectivo",
  folio = "",
  folioFiscal = "",
  periodoDesde = "",
  periodoHasta = "",
  fechaEmision = new Date(),
  notas = ""
}) => {
  const periodoTexto = periodoDesde || periodoHasta
    ? `${periodoDesde ? formatFechaCorta(`${periodoDesde}T12:00:00`) : "Inicio"} al ${periodoHasta ? formatFechaCorta(`${periodoHasta}T12:00:00`) : "Hoy"}`
    : "";
  const filasHtml = conceptos
    .map(
      (c, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td>${escapeHtml(formatFechaCorta(c.fecha))}</td>
        <td>${escapeHtml(c.concepto)}</td>
        <td>${escapeHtml(getMetodoPagoTexto(c.metodoPago))}</td>
        <td style="text-align:right;font-weight:600;">${escapeHtml(formatCurrencyMXN(c.monto))}</td>
      </tr>
    `
    )
    .join("");

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Resumen de Facturación ${folio ? `- ${escapeHtml(folio)}` : ""}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1e293b; margin: 0; padding: 28px; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #6366f1; padding-bottom: 14px; margin-bottom: 20px; }
    .clinic { font-size: 20px; font-weight: 800; color: #0f172a; margin: 0 0 4px; }
    .subtitle { font-size: 12px; color: #64748b; margin: 0; }
    .folio-box { text-align: right; font-size: 12px; color: #334155; }
    .folio-badge { display: inline-block; background: #eef2ff; color: #4f46e5; border: 1px solid #c7d2fe; padding: 4px 10px; border-radius: 6px; font-weight: 700; font-size: 13px; margin-bottom: 4px; }
    .section-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #4f46e5; margin: 18px 0 8px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px; font-size: 13px; }
    .field-label { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 600; display: block; margin-bottom: 2px; }
    .field-val { font-weight: 600; color: #0f172a; word-break: break-word; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th { background: #f1f5f9; color: #334155; text-align: left; padding: 9px 10px; font-size: 11px; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; }
    td { padding: 9px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    .totals { margin-top: 18px; margin-left: auto; width: 320px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 16px; background: #f8fafc; }
    .total-row { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; color: #334155; }
    .total-row.final { border-top: 2px solid #6366f1; margin-top: 8px; padding-top: 10px; font-size: 16px; font-weight: 800; color: #0f172a; }
    .tax-note { font-size: 11px; color: #64748b; margin-top: 6px; }
    .notes-box { margin-top: 16px; padding: 10px 14px; border-left: 3px solid #6366f1; background: #f8fafc; font-size: 12px; color: #334155; }
    .footer { margin-top: 28px; font-size: 11px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="clinic">${escapeHtml(clinicaNombre)}</h1>
      <p class="subtitle">Resumen de Servicios para Facturación (CFDI 4.0)</p>
    </div>
    <div class="folio-box">
      ${folio ? `<div class="folio-badge">${escapeHtml(folio)}</div><br/>` : ""}
      ${folioFiscal ? `<div><strong>Folio SAT / UUID:</strong> ${escapeHtml(folioFiscal)}</div>` : ""}
      ${periodoTexto ? `<div><strong>Periodo:</strong> ${escapeHtml(periodoTexto)}</div>` : ""}
      <div><strong>Fecha:</strong> ${escapeHtml(formatFechaCorta(fechaEmision))}</div>
    </div>
  </div>

  <div class="section-title">Datos Fiscales del Receptor</div>
  <div class="grid">
    <div><span class="field-label">RFC</span><span class="field-val">${escapeHtml(datosFiscales.rfc || "Sin registrar")}</span></div>
    <div><span class="field-label">Razón Social / Nombre Fiscal</span><span class="field-val">${escapeHtml(datosFiscales.razonSocial || pacienteNombre || "Sin registrar")}</span></div>
    <div><span class="field-label">Régimen Fiscal</span><span class="field-val">${escapeHtml(getRegimenLabel(datosFiscales.regimenFiscal))}</span></div>
    <div><span class="field-label">Código Postal Fiscal</span><span class="field-val">${escapeHtml(datosFiscales.codigoPostal || "Sin registrar")}</span></div>
    <div><span class="field-label">Uso de CFDI</span><span class="field-val">${escapeHtml(getUsoCfdiLabel(datosFiscales.usoCfdi))}</span></div>
    <div><span class="field-label">Correo de envío</span><span class="field-val">${escapeHtml(datosFiscales.correoFacturacion || "No especificado")}</span></div>
    <div><span class="field-label">Paciente</span><span class="field-val">${escapeHtml(pacienteNombre || "—")}</span></div>
    <div><span class="field-label">Forma de Pago SAT</span><span class="field-val">${escapeHtml(getFormaPagoSatLabel(formaPagoPrincipal))}</span></div>
  </div>

  <div class="section-title">Detalle de Servicios (${conceptos.length})</div>
  <table>
    <thead>
      <tr>
        <th style="width:40px;text-align:center;">#</th>
        <th style="width:95px;">Fecha</th>
        <th>Concepto / Servicio</th>
        <th style="width:120px;">Método de Pago</th>
        <th style="width:120px;text-align:right;">Importe</th>
      </tr>
    </thead>
    <tbody>
      ${filasHtml}
    </tbody>
  </table>

  <div class="totals">
    <div class="total-row"><span>Subtotal:</span><span>${escapeHtml(formatCurrencyMXN(total))}</span></div>
    <div class="total-row"><span>IVA (Exento):</span><span>$0.00</span></div>
    <div class="total-row final"><span>Total a Facturar:</span><span>${escapeHtml(formatCurrencyMXN(total))}</span></div>
    <div class="tax-note">Servicios profesionales de medicina / fisioterapia exentos de IVA conforme al Art. 15 fracción XIV de la LIVA.</div>
  </div>

  ${notas ? `<div class="notes-box"><strong>Notas:</strong> ${escapeHtml(notas)}</div>` : ""}

  <div class="footer">Documento informativo de apoyo para emisión de factura CFDI 4.0 — No constituye un comprobante fiscal timbrado.</div>

  <script>
    window.onload = function() { setTimeout(function(){ window.print(); }, 200); };
  </script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=900,height=720");
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
};
