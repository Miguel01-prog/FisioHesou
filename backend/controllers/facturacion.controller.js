import mongoose from "mongoose";
import fs from "fs";
import path from "path";
import Paciente from "../models/pacientes.model.js";
import MovimientoCaja from "../models/movimiento-caja.model.js";
import SuscripcionPaciente from "../models/suscripcion-paciente.model.js";
import Factura from "../models/factura.model.js";
import FacturaArchivo from "../models/factura-archivo.model.js";

const RFC_REGEX = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i;
const CP_REGEX = /^\d{5}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getDateKey = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10);
};

const findPacienteForClinic = async (clientId, idParam) => {
  const filters = [{ identificadorPaciente: idParam }];
  if (mongoose.Types.ObjectId.isValid(idParam)) {
    filters.push({ _id: idParam });
  }
  return Paciente.findOne({ clientId, $or: filters });
};

const normalizeDatosFacturacion = (raw = {}) => ({
  rfc: String(raw?.rfc || "").trim().toUpperCase(),
  razonSocial: String(raw?.razonSocial || "").trim(),
  regimenFiscal: String(raw?.regimenFiscal || "").trim(),
  codigoPostal: String(raw?.codigoPostal || "").trim(),
  usoCfdi: String(raw?.usoCfdi || "D01").trim() || "D01",
  correoFacturacion: String(raw?.correoFacturacion || "").trim().toLowerCase()
});

const escapeRegex = (s = "") => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Obtener datos fiscales de un paciente
 */
export const obtenerDatosFacturacionPaciente = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { identificadorPaciente } = req.params;
    const paciente = await findPacienteForClinic(clientId, identificadorPaciente);

    if (!paciente) {
      return res.status(404).json({ ok: false, message: "Paciente no encontrado" });
    }

    res.json({
      ok: true,
      paciente: {
        _id: paciente._id,
        identificadorPaciente: paciente.identificadorPaciente,
        nombres: paciente.nombres,
        apellidos: paciente.apellidos || `${paciente.apellidoPaterno || ""} ${paciente.apellidoMaterno || ""}`.trim(),
        telefono: paciente.telefono || "",
        email: paciente.email || "",
        area: paciente.area || ""
      },
      datosFacturacion: normalizeDatosFacturacion(paciente.datosFacturacion)
    });
  } catch (error) {
    console.error("Error al obtener datos de facturación:", error);
    res.status(500).json({ ok: false, message: "Error al obtener datos de facturación", error: error.message });
  }
};

/**
 * Guardar o actualizar datos fiscales (SAT México) de un paciente
 */
export const guardarDatosFacturacionPaciente = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { identificadorPaciente } = req.params;
    const paciente = await findPacienteForClinic(clientId, identificadorPaciente);

    if (!paciente) {
      return res.status(404).json({ ok: false, message: "Paciente no encontrado" });
    }

    const datos = normalizeDatosFacturacion(req.body);

    if (!datos.rfc) {
      return res.status(400).json({ ok: false, message: "El RFC es obligatorio" });
    }
    if (!RFC_REGEX.test(datos.rfc)) {
      return res.status(400).json({
        ok: false,
        message: "El formato del RFC no es válido (debe tener 12 caracteres para persona moral o 13 para persona física)"
      });
    }
    if (!datos.razonSocial) {
      return res.status(400).json({ ok: false, message: "La Razón Social o Nombre Fiscal es obligatoria" });
    }
    if (!datos.regimenFiscal) {
      return res.status(400).json({ ok: false, message: "El Régimen Fiscal es obligatorio" });
    }
    if (!datos.codigoPostal || !CP_REGEX.test(datos.codigoPostal)) {
      return res.status(400).json({ ok: false, message: "El Código Postal fiscal debe tener exactamente 5 dígitos" });
    }
    if (!datos.usoCfdi) {
      return res.status(400).json({ ok: false, message: "El Uso de CFDI es obligatorio" });
    }
    if (datos.correoFacturacion && !EMAIL_REGEX.test(datos.correoFacturacion)) {
      return res.status(400).json({ ok: false, message: "El correo electrónico de facturación no es válido" });
    }

    paciente.datosFacturacion = datos;
    await paciente.save();

    res.json({
      ok: true,
      message: "Datos de facturación guardados correctamente",
      datosFacturacion: normalizeDatosFacturacion(paciente.datosFacturacion),
      paciente
    });
  } catch (error) {
    console.error("Error al guardar datos de facturación:", error);
    res.status(500).json({ ok: false, message: "Error al guardar datos de facturación", error: error.message });
  }
};

/**
 * Obtener servicios/cobros pagados de un paciente para calcular suma y facturar
 */
export const obtenerServiciosFacturablesPaciente = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { identificadorPaciente } = req.params;
    const { fechaInicio, fechaFin, metodoPago, estadoFacturacion = "todos" } = req.query;

    const paciente = await findPacienteForClinic(clientId, identificadorPaciente);
    if (!paciente) {
      return res.status(404).json({ ok: false, message: "Paciente no encontrado" });
    }

    const nombreCompleto = `${paciente.nombres || ""} ${paciente.apellidos || `${paciente.apellidoPaterno || ""} ${paciente.apellidoMaterno || ""}`}`.replace(/\s+/g, " ").trim();

    // 1. Buscar ingresos pagados en MovimientoCaja
    const movOr = [
      { identificadorPaciente: paciente.identificadorPaciente },
      { pacienteId: paciente._id }
    ];
    if (nombreCompleto) {
      movOr.push({
        identificadorPaciente: { $in: ["", null] },
        pacienteId: null,
        pacienteNombre: { $regex: new RegExp(`^${escapeRegex(nombreCompleto)}$`, "i") }
      });
    }

    const [movimientos, suscripciones] = await Promise.all([
      MovimientoCaja.find({
        clientId,
        tipo: "ingreso",
        monto: { $gt: 0 },
        metodoPago: { $ne: "sesion_paquete" },
        $or: movOr
      })
        .sort({ fecha: -1, createdAt: -1 })
        .lean(),
      SuscripcionPaciente.find({
        clientId,
        $or: [
          { identificadorPaciente: paciente.identificadorPaciente },
          { pacienteId: paciente._id }
        ]
      })
        .sort({ createdAt: -1 })
        .lean()
    ]);

    const items = [];
    const movSubSignatures = new Set();

    movimientos.forEach((mov) => {
      const fecha = mov.fecha || mov.createdAt;
      if (mov.suscripcionId) {
        movSubSignatures.add(`${String(mov.suscripcionId)}|${Number(mov.monto)}|${getDateKey(fecha)}`);
      }
      items.push({
        itemKey: `mov:${String(mov._id)}`,
        origen: "movimiento_caja",
        origenId: String(mov._id),
        subPagoId: null,
        fecha,
        concepto: mov.concepto || "Servicio de consulta",
        categoria: mov.categoria || "consulta",
        metodoPago: mov.metodoPago || "efectivo",
        monto: Number(mov.monto) || 0,
        area: mov.area || paciente.area || "fisioterapia",
        notas: mov.notas || "",
        facturado: Boolean(mov.facturado),
        facturaId: mov.facturaId ? String(mov.facturaId) : null,
        facturaFolio: mov.facturaFolio || "",
        fechaFacturacion: mov.fechaFacturacion || null
      });
    });

    // 2. Incorporar pagos registrados directamente en SuscripcionPaciente.historialPagos (evitando duplicados con caja)
    suscripciones.forEach((sub) => {
      const pagos = Array.isArray(sub.historialPagos) ? sub.historialPagos : [];
      pagos.forEach((pago) => {
        const monto = Number(pago.monto) || 0;
        if (monto <= 0) return;
        const fecha = pago.fecha || sub.fechaInicio || sub.createdAt;
        const sig = `${String(sub._id)}|${monto}|${getDateKey(fecha)}`;
        if (movSubSignatures.has(sig)) return;

        const notaExtra = pago.nota ? ` — ${pago.nota}` : "";
        items.push({
          itemKey: `sub:${String(sub._id)}:${String(pago._id)}`,
          origen: "suscripcion",
          origenId: String(sub._id),
          subPagoId: String(pago._id),
          fecha,
          concepto: `Paquete / Plan: ${sub.planNombre}${notaExtra}`,
          categoria: "paquete",
          metodoPago: pago.metodoPago || sub.metodoPago || "efectivo",
          monto,
          area: sub.area || paciente.area || "fisioterapia",
          notas: pago.nota || sub.notas || "",
          facturado: Boolean(pago.facturado),
          facturaId: pago.facturaId ? String(pago.facturaId) : null,
          facturaFolio: pago.facturaFolio || "",
          fechaFacturacion: pago.fechaFacturacion || null
        });
      });
    });

    // Ordenar cronológicamente (más recientes primero)
    items.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());

    // Resumen global sin filtros
    let totalPendiente = 0;
    let totalFacturado = 0;
    let cantidadPendiente = 0;
    let cantidadFacturada = 0;

    items.forEach((it) => {
      if (it.facturado) {
        totalFacturado += it.monto;
        cantidadFacturada += 1;
      } else {
        totalPendiente += it.monto;
        cantidadPendiente += 1;
      }
    });

    // Aplicar filtros opcionales
    let filtered = items;
    if (fechaInicio) {
      const start = new Date(`${String(fechaInicio).slice(0, 10)}T00:00:00.000`);
      filtered = filtered.filter((it) => new Date(it.fecha) >= start);
    }
    if (fechaFin) {
      const end = new Date(`${String(fechaFin).slice(0, 10)}T23:59:59.999`);
      filtered = filtered.filter((it) => new Date(it.fecha) <= end);
    }
    if (metodoPago && metodoPago !== "todos") {
      filtered = filtered.filter((it) => it.metodoPago === metodoPago);
    }
    if (estadoFacturacion === "pendientes") {
      filtered = filtered.filter((it) => !it.facturado);
    } else if (estadoFacturacion === "facturados") {
      filtered = filtered.filter((it) => it.facturado);
    }

    res.json({
      ok: true,
      paciente: {
        _id: paciente._id,
        identificadorPaciente: paciente.identificadorPaciente,
        nombres: paciente.nombres,
        apellidos: paciente.apellidos || `${paciente.apellidoPaterno || ""} ${paciente.apellidoMaterno || ""}`.trim(),
        nombreCompleto,
        telefono: paciente.telefono || "",
        email: paciente.email || "",
        area: paciente.area || ""
      },
      datosFacturacion: normalizeDatosFacturacion(paciente.datosFacturacion),
      servicios: filtered,
      resumen: {
        totalPendiente,
        totalFacturado,
        cantidadPendiente,
        cantidadFacturada,
        totalGeneral: totalPendiente + totalFacturado
      }
    });
  } catch (error) {
    console.error("Error al obtener servicios facturables:", error);
    res.status(500).json({ ok: false, message: "Error al obtener servicios del paciente", error: error.message });
  }
};

/**
 * Registrar factura (marcar servicios seleccionados como facturados)
 */
export const crearRegistroFactura = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const {
      identificadorPaciente,
      items = [],
      folioFiscal = "",
      notas = "",
      periodoDesde = "",
      periodoHasta = "",
      datosFiscales: datosFiscalesBody = null
    } = req.body;

    if (!identificadorPaciente) {
      return res.status(400).json({ ok: false, message: "El paciente es obligatorio" });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ ok: false, message: "Selecciona al menos un servicio para facturar" });
    }

    const paciente = await findPacienteForClinic(clientId, identificadorPaciente);
    if (!paciente) {
      return res.status(404).json({ ok: false, message: "Paciente no encontrado" });
    }

    const datosFiscales = normalizeDatosFacturacion(
      datosFiscalesBody && datosFiscalesBody.rfc ? datosFiscalesBody : paciente.datosFacturacion
    );

    if (!datosFiscales.rfc || !datosFiscales.razonSocial || !datosFiscales.regimenFiscal || !datosFiscales.codigoPostal) {
      return res.status(400).json({
        ok: false,
        message: "Completa y guarda los datos fiscales del paciente (RFC, Razón Social, Régimen Fiscal y Código Postal) antes de registrar la factura."
      });
    }

    const conceptosResueltos = [];
    const movIdsToMark = [];
    const subPagosToMark = []; // { subId, pagoId }
    const metodoSumas = {};

    for (const reqItem of items) {
      if (!reqItem || !reqItem.origen) continue;

      if (reqItem.origen === "manual") {
        const conceptoManual = String(reqItem.concepto || "").trim();
        const montoManual = Number(reqItem.monto) || 0;
        if (!conceptoManual || montoManual <= 0) {
          return res.status(400).json({
            ok: false,
            message: "Cada servicio manual debe tener concepto y un monto mayor a 0"
          });
        }
        const mp = ["efectivo", "tarjeta", "transferencia", "otro"].includes(reqItem.metodoPago)
          ? reqItem.metodoPago
          : "efectivo";
        conceptosResueltos.push({
          itemKey: reqItem.itemKey || `man:${Date.now()}-${conceptosResueltos.length}`,
          origen: "manual",
          origenId: null,
          subPagoId: null,
          fecha: reqItem.fecha ? new Date(reqItem.fecha) : new Date(),
          concepto: conceptoManual,
          categoria: "consulta",
          metodoPago: mp,
          monto: montoManual
        });
        metodoSumas[mp] = (metodoSumas[mp] || 0) + montoManual;
        continue;
      }

      if (!reqItem.origenId) continue;

      if (reqItem.origen === "movimiento_caja") {
        if (!mongoose.Types.ObjectId.isValid(reqItem.origenId)) continue;
        const mov = await MovimientoCaja.findOne({ _id: reqItem.origenId, clientId });
        if (!mov) {
          return res.status(404).json({ ok: false, message: "Uno de los cobros seleccionados no existe" });
        }
        if (mov.facturado) {
          return res.status(409).json({
            ok: false,
            message: `El movimiento "${mov.concepto}" ya fue marcado como facturado (${mov.facturaFolio || "sin folio"}).`
          });
        }
        const monto = Number(mov.monto) || 0;
        conceptosResueltos.push({
          itemKey: `mov:${String(mov._id)}`,
          origen: "movimiento_caja",
          origenId: mov._id,
          subPagoId: null,
          fecha: mov.fecha || mov.createdAt,
          concepto: mov.concepto,
          categoria: mov.categoria || "consulta",
          metodoPago: mov.metodoPago || "efectivo",
          monto
        });
        movIdsToMark.push(mov._id);
        const mp = mov.metodoPago || "efectivo";
        metodoSumas[mp] = (metodoSumas[mp] || 0) + monto;
      } else if (reqItem.origen === "suscripcion") {
        if (!mongoose.Types.ObjectId.isValid(reqItem.origenId) || !mongoose.Types.ObjectId.isValid(reqItem.subPagoId)) {
          continue;
        }
        const sub = await SuscripcionPaciente.findOne({ _id: reqItem.origenId, clientId });
        if (!sub) {
          return res.status(404).json({ ok: false, message: "Una de las suscripciones seleccionadas no existe" });
        }
        const pago = sub.historialPagos.id(reqItem.subPagoId);
        if (!pago) {
          return res.status(404).json({ ok: false, message: "Uno de los pagos de paquete seleccionados no existe" });
        }
        if (pago.facturado) {
          return res.status(409).json({
            ok: false,
            message: `El pago del paquete "${sub.planNombre}" ya fue marcado como facturado (${pago.facturaFolio || "sin folio"}).`
          });
        }
        const monto = Number(pago.monto) || 0;
        const notaExtra = pago.nota ? ` — ${pago.nota}` : "";
        conceptosResueltos.push({
          itemKey: `sub:${String(sub._id)}:${String(pago._id)}`,
          origen: "suscripcion",
          origenId: sub._id,
          subPagoId: pago._id,
          fecha: pago.fecha || sub.fechaInicio || sub.createdAt,
          concepto: `Paquete / Plan: ${sub.planNombre}${notaExtra}`,
          categoria: "paquete",
          metodoPago: pago.metodoPago || sub.metodoPago || "efectivo",
          monto
        });
        subPagosToMark.push({ subId: sub._id, pagoId: pago._id });
        const mp = pago.metodoPago || sub.metodoPago || "efectivo";
        metodoSumas[mp] = (metodoSumas[mp] || 0) + monto;
      }
    }

    if (conceptosResueltos.length === 0) {
      return res.status(400).json({ ok: false, message: "No se encontraron servicios válidos para facturar" });
    }

    const subtotal = conceptosResueltos.reduce((acc, c) => acc + (Number(c.monto) || 0), 0);
    const iva = 0; // Servicios profesionales de salud / fisioterapia exentos de IVA (Art. 15 LIVA)
    const total = subtotal;

    let formaPagoPrincipal = "efectivo";
    let maxMetodo = -1;
    Object.entries(metodoSumas).forEach(([metodo, sum]) => {
      if (sum > maxMetodo) {
        maxMetodo = sum;
        formaPagoPrincipal = metodo;
      }
    });

    // Generar folio consecutivo interno (FAC-YYYY-0001)
    const year = new Date().getFullYear();
    const startOfYear = new Date(year, 0, 1);
    const countYear = await Factura.countDocuments({
      clientId,
      createdAt: { $gte: startOfYear }
    });
    const folioInterno = `FAC-${year}-${String(countYear + 1).padStart(4, "0")}`;

    const pacienteNombre = `${paciente.nombres || ""} ${paciente.apellidos || `${paciente.apellidoPaterno || ""} ${paciente.apellidoMaterno || ""}`}`.replace(/\s+/g, " ").trim();
    const fechaEmision = new Date();

    const fechasConceptos = conceptosResueltos
      .map((c) => getDateKey(c.fecha))
      .filter(Boolean)
      .sort();
    const periodoDesdeFinal = String(periodoDesde || "").trim() || fechasConceptos[0] || "";
    const periodoHastaFinal = String(periodoHasta || "").trim() || fechasConceptos[fechasConceptos.length - 1] || "";

    const nuevaFactura = await Factura.create({
      clientId,
      folio: folioInterno,
      folioFiscal: String(folioFiscal || "").trim(),
      pacienteId: paciente._id,
      identificadorPaciente: paciente.identificadorPaciente,
      pacienteNombre,
      datosFiscales,
      conceptos: conceptosResueltos,
      formaPagoPrincipal,
      subtotal,
      iva,
      exentoIva: true,
      total,
      estado: "facturada",
      notas: String(notas || "").trim(),
      periodoDesde: periodoDesdeFinal,
      periodoHasta: periodoHastaFinal,
      usuarioId: req.user._id || req.user.id || null,
      usuarioNombre: req.user.name || req.user.username || "Usuario",
      fechaEmision
    });

    // Marcar MovimientoCaja como facturados
    if (movIdsToMark.length > 0) {
      await MovimientoCaja.updateMany(
        { _id: { $in: movIdsToMark }, clientId },
        {
          $set: {
            facturado: true,
            facturaId: nuevaFactura._id,
            facturaFolio: nuevaFactura.folio,
            fechaFacturacion: fechaEmision
          }
        }
      );
    }

    // Marcar pagos en SuscripcionPaciente como facturados
    if (subPagosToMark.length > 0) {
      const groupedBySub = new Map();
      subPagosToMark.forEach(({ subId, pagoId }) => {
        const key = String(subId);
        if (!groupedBySub.has(key)) groupedBySub.set(key, []);
        groupedBySub.get(key).push(String(pagoId));
      });

      for (const [subId, pagoIds] of groupedBySub.entries()) {
        const subDoc = await SuscripcionPaciente.findOne({ _id: subId, clientId });
        if (!subDoc) continue;
        pagoIds.forEach((pId) => {
          const pagoSub = subDoc.historialPagos.id(pId);
          if (pagoSub) {
            pagoSub.facturado = true;
            pagoSub.facturaId = nuevaFactura._id;
            pagoSub.facturaFolio = nuevaFactura.folio;
            pagoSub.fechaFacturacion = fechaEmision;
          }
        });
        await subDoc.save();
      }
    }

    res.status(201).json({
      ok: true,
      message: `Factura ${nuevaFactura.folio} registrada correctamente`,
      factura: nuevaFactura
    });
  } catch (error) {
    console.error("Error al registrar factura:", error);
    res.status(500).json({ ok: false, message: "Error al registrar la factura", error: error.message });
  }
};

/**
 * Listar historial de facturas registradas
 */
export const obtenerFacturas = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { identificadorPaciente, estado, busqueda } = req.query;

    const filtro = { clientId };
    if (identificadorPaciente) {
      filtro.identificadorPaciente = identificadorPaciente;
    }
    if (estado && estado !== "todos") {
      filtro.estado = estado;
    }
    if (busqueda && busqueda.trim()) {
      const regex = new RegExp(escapeRegex(busqueda.trim()), "i");
      filtro.$or = [
        { folio: regex },
        { folioFiscal: regex },
        { pacienteNombre: regex },
        { "datosFiscales.rfc": regex },
        { "datosFiscales.razonSocial": regex }
      ];
    }

    const facturas = await Factura.find(filtro).sort({ fechaEmision: -1, createdAt: -1 }).lean();

    const totalFacturado = facturas
      .filter((f) => f.estado === "facturada")
      .reduce((acc, f) => acc + (Number(f.total) || 0), 0);

    res.json({
      ok: true,
      facturas,
      total: facturas.length,
      totalFacturado
    });
  } catch (error) {
    console.error("Error al obtener historial de facturas:", error);
    res.status(500).json({ ok: false, message: "Error al obtener facturas", error: error.message });
  }
};

/**
 * Cancelar / revertir un registro de factura (vuelve a dejar los cobros como pendientes por facturar)
 */
export const cancelarRegistroFactura = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { id } = req.params;

    const factura = await Factura.findOne({ _id: id, clientId });
    if (!factura) {
      return res.status(404).json({ ok: false, message: "Registro de factura no encontrado" });
    }
    if (factura.estado === "cancelada") {
      return res.status(400).json({ ok: false, message: "Este registro de factura ya está cancelado" });
    }

    factura.estado = "cancelada";
    factura.fechaCancelacion = new Date();
    await factura.save();

    // Liberar MovimientoCaja asociados
    await MovimientoCaja.updateMany(
      { facturaId: factura._id, clientId },
      {
        $set: {
          facturado: false,
          facturaId: null,
          facturaFolio: "",
          fechaFacturacion: null
        }
      }
    );

    // Liberar pagos de SuscripcionPaciente asociados
    const subConcepts = (factura.conceptos || []).filter((c) => c.origen === "suscripcion");
    const subIds = [...new Set(subConcepts.map((c) => String(c.origenId)))];
    for (const subId of subIds) {
      const subDoc = await SuscripcionPaciente.findOne({ _id: subId, clientId });
      if (!subDoc) continue;
      let changed = false;
      subDoc.historialPagos.forEach((pago) => {
        if (pago.facturaId && String(pago.facturaId) === String(factura._id)) {
          pago.facturado = false;
          pago.facturaId = null;
          pago.facturaFolio = "";
          pago.fechaFacturacion = null;
          changed = true;
        }
      });
      if (changed) await subDoc.save();
    }

    res.json({
      ok: true,
      message: `Factura ${factura.folio} cancelada. Los servicios volvieron a quedar pendientes por facturar.`,
      factura
    });
  } catch (error) {
    console.error("Error al cancelar registro de factura:", error);
    res.status(500).json({ ok: false, message: "Error al cancelar la factura", error: error.message });
  }
};

/**
 * Subir o reemplazar el archivo .zip (PDF + XML) asociado a una factura (persistido en MongoDB)
 */
export const subirArchivoZipFactura = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { id } = req.params;

    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({ ok: false, message: "Selecciona un archivo .zip válido para subir" });
    }

    // Validar cabecera mágica de archivo ZIP (PK = 0x50 0x4B)
    const buf = req.file.buffer;
    if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) {
      return res.status(400).json({ ok: false, message: "El archivo seleccionado no es un archivo .zip válido" });
    }

    const factura = await Factura.findOne({ _id: id, clientId });
    if (!factura) {
      return res.status(404).json({ ok: false, message: "Factura no encontrada" });
    }

    const subidoPor = req.user?.name || req.user?.username || "Usuario";
    const nombreOriginal = path.basename(req.file.originalname || `${factura.folio}.zip`);

    const archivoDoc = await FacturaArchivo.findOneAndUpdate(
      { facturaId: factura._id, clientId },
      {
        clientId,
        facturaId: factura._id,
        nombreOriginal,
        mimetype: "application/zip",
        tamano: req.file.size || buf.length,
        data: buf,
        subidoPor
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    factura.archivoZip = {
      url: `/api/facturacion/facturas/${factura._id}/archivo`,
      filename: String(archivoDoc._id),
      nombreOriginal,
      tamano: req.file.size || buf.length,
      fechaSubida: new Date(),
      subidoPor
    };

    await factura.save();

    res.json({
      ok: true,
      message: "Archivo .zip de la factura guardado correctamente",
      factura,
      archivoZip: factura.archivoZip
    });
  } catch (error) {
    console.error("Error al subir archivo .zip de factura:", error);
    res.status(500).json({ ok: false, message: "Error al subir el archivo .zip", error: error.message });
  }
};

/**
 * Descargar el archivo .zip asociado a una factura (desde MongoDB con respaldo a disco legacy)
 */
export const descargarArchivoZipFactura = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { id } = req.params;

    const factura = await Factura.findOne({ _id: id, clientId }).lean();
    if (!factura) {
      return res.status(404).json({ ok: false, message: "Factura no encontrada" });
    }

    const archivoDoc = await FacturaArchivo.findOne({ facturaId: factura._id, clientId });
    if (archivoDoc && archivoDoc.data) {
      const safeDownloadName = (archivoDoc.nombreOriginal || `${factura.folio}.zip`).replace(/["\r\n]/g, "_");
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${safeDownloadName}"`);
      res.setHeader("Content-Length", archivoDoc.data.length);
      return res.send(archivoDoc.data);
    }

    // Respaldo solo para archivos guardados localmente antes de migrar a MongoDB
    if (factura.archivoZip?.filename) {
      const safeName = path.basename(factura.archivoZip.filename);
      const privatePath = path.join(process.cwd(), "private_uploads", "facturas", safeName);
      const legacyPath = path.join(process.cwd(), "uploads", "facturas", safeName);
      const filePath = fs.existsSync(privatePath) ? privatePath : legacyPath;
      if (fs.existsSync(filePath)) {
        const downloadName = factura.archivoZip.nombreOriginal || `${factura.folio}.zip`;
        return res.download(filePath, downloadName);
      }
    }

    return res.status(404).json({ ok: false, message: "Esta factura aún no tiene un archivo .zip adjunto" });
  } catch (error) {
    console.error("Error al descargar archivo .zip de factura:", error);
    res.status(500).json({ ok: false, message: "Error al descargar el archivo .zip", error: error.message });
  }
};

/**
 * Eliminar el archivo .zip asociado a una factura
 */
export const eliminarArchivoZipFactura = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { id } = req.params;

    const factura = await Factura.findOne({ _id: id, clientId });
    if (!factura) {
      return res.status(404).json({ ok: false, message: "Factura no encontrada" });
    }

    await FacturaArchivo.deleteOne({ facturaId: factura._id, clientId });

    // Limpieza legacy en disco si existiera
    if (factura.archivoZip?.filename) {
      const safeName = path.basename(factura.archivoZip.filename);
      for (const baseDir of ["private_uploads", "uploads"]) {
        const filePath = path.join(process.cwd(), baseDir, "facturas", safeName);
        try {
          if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        } catch (errUnlink) {
          console.warn("No se pudo borrar archivo físico:", errUnlink.message);
        }
      }
    }

    factura.archivoZip = {
      url: "",
      filename: "",
      nombreOriginal: "",
      tamano: 0,
      fechaSubida: null,
      subidoPor: ""
    };
    await factura.save();

    res.json({
      ok: true,
      message: "Archivo .zip eliminado de la factura",
      factura
    });
  } catch (error) {
    console.error("Error al eliminar archivo .zip de factura:", error);
    res.status(500).json({ ok: false, message: "Error al eliminar el archivo .zip", error: error.message });
  }
};
