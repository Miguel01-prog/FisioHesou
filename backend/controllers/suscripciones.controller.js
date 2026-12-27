import mongoose from "mongoose";
import SuscripcionPaciente from "../models/suscripcion-paciente.model.js";
import Paciente from "../models/pacientes.model.js";
import PlanCosto from "../models/plaes-costos.models.js";
import Notification from "../models/notification.model.js";

/**
 * Obtener listado de suscripciones y planes asignados a pacientes
 */
export const obtenerSuscripciones = async (req, res) => {
  try {
    const filter = req.user.role === "superadmin" ? {} : { clientId: req.user.clientId };

    // Filtro por rol / área si corresponde
    if (req.user.role === "fisioterapeuta") {
      filter.$or = [
        { area: { $in: ["fisioterapia", "fisioterapeuta", "general"] } },
        { area: { $exists: false } }
      ];
    } else if (req.user.role === "nutriologa") {
      filter.$or = [
        { area: { $in: ["nutriologa", "nutricion", "general"] } },
        { area: { $exists: false } }
      ];
    }

    // Filtros opcionales por query params
    const { estado, estadoPago, area, search } = req.query;

    if (estado && estado !== "todos") {
      filter.estado = estado;
    }
    if (estadoPago && estadoPago !== "todos") {
      filter.estadoPago = estadoPago;
    }
    if (area && area !== "todos") {
      filter.area = area;
    }
    if (search && search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filter.$or = [
        { pacienteNombre: regex },
        { identificadorPaciente: regex },
        { planNombre: regex },
        { pacienteTelefono: regex }
      ];
    }

    const suscripciones = await SuscripcionPaciente.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      success: true,
      total: suscripciones.length,
      suscripciones
    });
  } catch (error) {
    console.error("Error al obtener suscripciones:", error);
    res.status(500).json({
      success: false,
      message: "Error al obtener suscripciones de pacientes",
      error: error.message
    });
  }
};

/**
 * Asignar un plan o paquete a N pacientes simultáneamente
 */
export const crearSuscripciones = async (req, res) => {
  try {
    const {
      pacientes, // Array de pacientes o lista de IDs
      pacienteId, // Para caso individual
      identificadorPaciente,
      pacienteNombre,
      pacienteTelefono,
      planId,
      planNombre,
      tipoServicio = "sesion",
      area = "general",
      costoTotal,
      montoPagado = 0,
      estadoPago = "pendiente",
      metodoPago = "efectivo",
      sesionesTotales = 1,
      fechaInicio = new Date(),
      fechaVencimiento = null,
      notas = ""
    } = req.body;

    if (!planId) {
      return res.status(400).json({
        success: false,
        message: "Debe seleccionar un plan o costo del catálogo"
      });
    }

    // Verificar si se enviaron múltiples pacientes o uno solo
    let listaPacientesAProcesar = [];

    if (Array.isArray(pacientes) && pacientes.length > 0) {
      const ids = pacientes
        .map((p) => (typeof p === "string" ? p : p?._id || p?.pacienteId))
        .filter(Boolean);

      if (ids.length > 0) {
        const dbPacientes = await Paciente.find({ _id: { $in: ids } });
        if (dbPacientes && dbPacientes.length > 0) {
          listaPacientesAProcesar = dbPacientes.map((p) => ({
            pacienteId: p._id,
            identificadorPaciente: p.identificadorPaciente,
            pacienteNombre: `${p.nombres} ${p.apellidos || `${p.apellidoPaterno || ""} ${p.apellidoMaterno || ""}`}`.trim(),
            pacienteTelefono: p.telefono || ""
          }));
        }
      }

      // Fallback seguro si no vinieron por IDs de MongoDB
      if (listaPacientesAProcesar.length === 0) {
        listaPacientesAProcesar = pacientes.map((p) => ({
          pacienteId: p?._id || p?.pacienteId,
          identificadorPaciente: p?.identificadorPaciente || "ID-PAC",
          pacienteNombre: p?.pacienteNombre || `${p?.nombres || ""} ${p?.apellidos || ""}`.trim() || "Paciente",
          pacienteTelefono: p?.pacienteTelefono || p?.telefono || ""
        }));
      }
    } else if (pacienteId || identificadorPaciente) {
      // Asignación individual
      let nombre = pacienteNombre;
      let tel = pacienteTelefono;
      let ident = identificadorPaciente;
      let pId = pacienteId;

      if (!nombre && pId) {
        const pac = await Paciente.findOne({ _id: pId, clientId: req.user.clientId });
        if (pac) {
          nombre = `${pac.nombres} ${pac.apellidos || `${pac.apellidoPaterno || ""} ${pac.apellidoMaterno || ""}`}`.trim();
          tel = pac.telefono || "";
          ident = pac.identificadorPaciente;
        }
      }

      listaPacientesAProcesar.push({
        pacienteId: pId,
        identificadorPaciente: ident,
        pacienteNombre: nombre,
        pacienteTelefono: tel
      });
    }

    if (listaPacientesAProcesar.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Debe seleccionar al menos un paciente para la asignación"
      });
    }

    const clientId = req.user.clientId;
    const creados = [];

    const numCosto = Math.max(0, Number(costoTotal) || 0);
    const numSesiones = Math.max(1, Number(sesionesTotales) || 1);

    const validAreas = ["general", "fisioterapia", "fisioterapeuta", "nutriologa", "nutricion"];
    const areaLower = (area || "general").toLowerCase();
    const finalArea = validAreas.includes(areaLower) ? areaLower : "general";

    const validTipos = ["sesion", "paquete", "suscripcion", "tratamiento", "consulta"];
    const tipoLower = (tipoServicio || "sesion").toLowerCase();
    const finalTipoServicio = validTipos.includes(tipoLower) ? tipoLower : "sesion";

    for (const pac of listaPacientesAProcesar) {
      let finalMontoPagado = Number(montoPagado) || 0;
      let finalEstadoPago = estadoPago;

      if (finalEstadoPago === "pagado") {
        finalMontoPagado = numCosto;
      }

      const saldoPend = Math.max(0, numCosto - finalMontoPagado);
      if (saldoPend === 0 && numCosto > 0) {
        finalEstadoPago = "pagado";
      } else if (finalMontoPagado > 0 && saldoPend > 0) {
        finalEstadoPago = "parcial";
      } else {
        finalEstadoPago = "pendiente";
      }

      const historialPagos = [];
      if (finalMontoPagado > 0) {
        historialPagos.push({
          fecha: new Date(),
          monto: finalMontoPagado,
          metodoPago: metodoPago || "efectivo",
          nota: "Pago inicial al asignar plan"
        });
      }

      // Validar pacienteId como ObjectId de Mongoose
      let finalPacienteId = pac.pacienteId;
      if (!mongoose.Types.ObjectId.isValid(finalPacienteId)) {
        const pacFound = await Paciente.findOne({
          clientId,
          $or: [
            { identificadorPaciente: pac.identificadorPaciente },
            { nombres: pac.pacienteNombre }
          ]
        });
        if (pacFound) {
          finalPacienteId = pacFound._id;
        }
      }

      const nuevaSuscripcion = new SuscripcionPaciente({
        clientId,
        pacienteId: finalPacienteId,
        identificadorPaciente: pac.identificadorPaciente || "ID-PAC",
        pacienteNombre: pac.pacienteNombre,
        pacienteTelefono: pac.pacienteTelefono || "",
        planId,
        planNombre,
        tipoServicio: finalTipoServicio,
        area: finalArea,
        costoTotal: numCosto,
        montoPagado: finalMontoPagado,
        saldoPendiente: saldoPend,
        estadoPago: finalEstadoPago,
        metodoPago: metodoPago || "efectivo",
        sesionesTotales: numSesiones,
        sesionesUsadas: 0,
        sesionesRestantes: numSesiones,
        estado: "activo",
        fechaInicio: fechaInicio ? new Date(fechaInicio) : new Date(),
        fechaVencimiento: fechaVencimiento ? new Date(fechaVencimiento) : null,
        historialConsumo: [],
        historialPagos,
        notas: (notas || "").trim()
      });

      const saved = await nuevaSuscripcion.save();
      creados.push(saved);
    }

    res.status(201).json({
      success: true,
      message: `Se asignó el plan a ${creados.length} paciente(s) exitosamente.`,
      suscripciones: creados
    });
  } catch (error) {
    console.error("Error al crear suscripciones:", error);
    res.status(500).json({
      success: false,
      message: "Error al asignar el plan a los pacientes",
      error: error.message
    });
  }
};

/**
 * Actualizar una suscripción/asignación existente
 */
export const actualizarSuscripcion = async (req, res) => {
  try {
    const { id } = req.params;
    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId: req.user.clientId };

    const suscripcion = await SuscripcionPaciente.findOne(filter);
    if (!suscripcion) {
      return res.status(404).json({ success: false, message: "Suscripción no encontrada" });
    }

    const {
      costoTotal,
      montoPagado,
      estadoPago,
      metodoPago,
      sesionesTotales,
      sesionesRestantes,
      sesionesUsadas,
      estado,
      fechaVencimiento,
      notas
    } = req.body;

    if (costoTotal !== undefined) suscripcion.costoTotal = Number(costoTotal);
    if (montoPagado !== undefined) suscripcion.montoPagado = Number(montoPagado);
    if (estadoPago !== undefined) suscripcion.estadoPago = estadoPago;
    if (metodoPago !== undefined) suscripcion.metodoPago = metodoPago;
    if (sesionesTotales !== undefined) suscripcion.sesionesTotales = Number(sesionesTotales);
    if (sesionesRestantes !== undefined) suscripcion.sesionesRestantes = Number(sesionesRestantes);
    if (sesionesUsadas !== undefined) suscripcion.sesionesUsadas = Number(sesionesUsadas);
    if (estado !== undefined) suscripcion.estado = estado;
    if (fechaVencimiento !== undefined) suscripcion.fechaVencimiento = fechaVencimiento ? new Date(fechaVencimiento) : null;
    if (notas !== undefined) suscripcion.notas = (notas || "").trim();

    await suscripcion.save();


    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de $${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }

    res.json({
      success: true,
      message: "Suscripción actualizada exitosamente",
      suscripcion
    });
  } catch (error) {
    console.error("Error al actualizar suscripción:", error);
    res.status(500).json({
      success: false,
      message: "Error al actualizar la suscripción",
      error: error.message
    });
  }
};

/**
 * Consumir 1 o más sesiones de una suscripción
 */
export const consumirSesion = async (req, res) => {
  try {
    const { id } = req.params;
    const { cantidad = 1, nota = "" } = req.body;

    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId: req.user.clientId };
    const suscripcion = await SuscripcionPaciente.findOne(filter);

    if (!suscripcion) {
      return res.status(404).json({ success: false, message: "Suscripción no encontrada" });
    }

    const cant = Math.max(1, Number(cantidad) || 1);

    if (suscripcion.sesionesRestantes < cant) {
      return res.status(400).json({
        success: false,
        message: `Solo quedan ${suscripcion.sesionesRestantes} sesión(es) disponibles en este plan.`
      });
    }

    suscripcion.sesionesUsadas += cant;
    suscripcion.sesionesRestantes = Math.max(0, suscripcion.sesionesRestantes - cant);

    suscripcion.historialConsumo.push({
      fecha: new Date(),
      sesionesDescontadas: cant,
      nota: nota || `Sesión atendida (${suscripcion.sesionesUsadas}/${suscripcion.sesionesTotales})`,
      registradoPor: req.user?.username || req.user?.name || ""
    });

    if (suscripcion.sesionesRestantes === 0) {
      suscripcion.estado = "completado";
    }

    await suscripcion.save();


    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de $${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }

    res.json({
      success: true,
      message: `Se registró el consumo de ${cant} sesión(es). Restantes: ${suscripcion.sesionesRestantes}`,
      suscripcion
    });
  } catch (error) {
    console.error("Error al consumir sesión:", error);
    res.status(500).json({
      success: false,
      message: "Error al registrar el consumo de la sesión",
      error: error.message
    });
  }
};

/**
 * Revertir / Restaurar una sesión consumida
 */
export const revertirSesion = async (req, res) => {
  try {
    const { id } = req.params;
    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId: req.user.clientId };
    const suscripcion = await SuscripcionPaciente.findOne(filter);

    if (!suscripcion) {
      return res.status(404).json({ success: false, message: "Suscripción no encontrada" });
    }

    if (suscripcion.sesionesUsadas <= 0) {
      return res.status(400).json({
        success: false,
        message: "No hay sesiones consumidas para revertir."
      });
    }

    suscripcion.sesionesUsadas = Math.max(0, suscripcion.sesionesUsadas - 1);
    suscripcion.sesionesRestantes = Math.min(suscripcion.sesionesTotales, suscripcion.sesionesRestantes + 1);

    // Quitar el último registro del historial de consumo
    if (suscripcion.historialConsumo && suscripcion.historialConsumo.length > 0) {
      suscripcion.historialConsumo.pop();
    }

    if (suscripcion.sesionesRestantes > 0 && suscripcion.estado === "completado") {
      suscripcion.estado = "activo";
    }

    await suscripcion.save();


    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de $${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }

    res.json({
      success: true,
      message: `Se restauró 1 sesión. Restantes: ${suscripcion.sesionesRestantes}`,
      suscripcion
    });
  } catch (error) {
    console.error("Error al revertir sesión:", error);
    res.status(500).json({
      success: false,
      message: "Error al revertir sesión",
      error: error.message
    });
  }
};

/**
 * Registrar un abono o pago a la suscripción
 */
export const registrarAbono = async (req, res) => {
  try {
    const { id } = req.params;
    const { monto, metodoPago = "efectivo", nota = "" } = req.body;

    const numMonto = Number(monto);
    if (isNaN(numMonto) || numMonto <= 0) {
      return res.status(400).json({
        success: false,
        message: "El monto del pago debe ser mayor a 0"
      });
    }

    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId: req.user.clientId };
    const suscripcion = await SuscripcionPaciente.findOne(filter);

    if (!suscripcion) {
      return res.status(404).json({ success: false, message: "Suscripción no encontrada" });
    }

    suscripcion.montoPagado = (suscripcion.montoPagado || 0) + numMonto;

    suscripcion.historialPagos.push({
      fecha: new Date(),
      monto: numMonto,
      metodoPago,
      nota: nota || "Abono a cuenta de suscripción"
    });

    await suscripcion.save();
    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de ${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: ${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }


    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de $${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }

    res.json({
      success: true,
      message: `Se registró el pago de $${numMonto.toFixed(2)} exitosamente. Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)}`,
      suscripcion
    });
  } catch (error) {
    console.error("Error al registrar abono:", error);
    res.status(500).json({
      success: false,
      message: "Error al registrar el pago",
      error: error.message
    });
  }
};

/**
 * Eliminar una suscripción
 */
export const eliminarSuscripcion = async (req, res) => {
  try {
    const { id } = req.params;
    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId: req.user.clientId };

    const eliminada = await SuscripcionPaciente.findOneAndDelete(filter);
    if (!eliminada) {
      return res.status(404).json({ success: false, message: "Suscripción no encontrada" });
    }

    res.json({
      success: true,
      message: `La suscripción del plan "${eliminada.planNombre}" para "${eliminada.pacienteNombre}" fue eliminada.`
    });
  } catch (error) {
    console.error("Error al eliminar suscripción:", error);
    res.status(500).json({
      success: false,
      message: "Error al eliminar la suscripción",
      error: error.message
    });
  }
};

/**
 * Alternar estado de pago (Pagado <-> Pendiente)
 */
export const toggleEstadoPago = async (req, res) => {
  try {
    const { id } = req.params;
    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId: req.user.clientId };
    const suscripcion = await SuscripcionPaciente.findOne(filter);

    if (!suscripcion) {
      return res.status(404).json({ success: false, message: "Registro no encontrado" });
    }

    if (suscripcion.estadoPago === "pagado") {
      suscripcion.estadoPago = "pendiente";
      suscripcion.montoPagado = 0;
      suscripcion.saldoPendiente = suscripcion.costoTotal;
    } else {
      suscripcion.estadoPago = "pagado";
      suscripcion.montoPagado = suscripcion.costoTotal;
      suscripcion.saldoPendiente = 0;
      if (!suscripcion.historialPagos || suscripcion.historialPagos.length === 0) {
        suscripcion.historialPagos = [
          {
            fecha: new Date(),
            monto: suscripcion.costoTotal,
            metodoPago: suscripcion.metodoPago || "efectivo",
            nota: "Marcado como pagado"
          }
        ];
      }
    }

    await suscripcion.save();


    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de $${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }

    res.json({
      success: true,
      message: `Estado actualizado a "${suscripcion.estadoPago === "pagado" ? "Pagado" : "Pendiente de pago"}".`,
      suscripcion
    });
  } catch (error) {
    console.error("Error al alternar estado de pago:", error);
    res.status(500).json({
      success: false,
      message: "Error al actualizar estado de pago",
      error: error.message
    });
  }
};

/**
 * Reasignar paciente a un plan activo del catálogo
 */
export const reasignarPlanSuscripcion = async (req, res) => {
  try {
    const { id } = req.params;
    const { nuevoPlanId, nuevoCosto } = req.body;
    const clientId = req.user.clientId;

    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId };
    const suscripcion = await SuscripcionPaciente.findOne(filter);
    if (!suscripcion) {
      return res.status(404).json({ success: false, message: "Registro no encontrado" });
    }

    const nuevoPlan = await PlanCosto.findOne(
      req.user.role === "superadmin" ? { _id: nuevoPlanId } : { _id: nuevoPlanId, clientId }
    );
    if (!nuevoPlan) {
      return res.status(404).json({ success: false, message: "El nuevo plan seleccionado no existe" });
    }

    suscripcion.planId = nuevoPlan._id;
    suscripcion.planNombre = nuevoPlan.nombre;
    suscripcion.tipoServicio = nuevoPlan.tipo || "sesion";
    suscripcion.area = nuevoPlan.area || "general";

    if (nuevoCosto !== undefined && !isNaN(Number(nuevoCosto)) && Number(nuevoCosto) >= 0) {
      suscripcion.costoTotal = Number(nuevoCosto);
    } else {
      suscripcion.costoTotal = nuevoPlan.costo;
    }

    if (nuevoPlan.tipo === "paquete") {
      suscripcion.sesionesTotales = nuevoPlan.sesiones || 5;
      suscripcion.sesionesRestantes = Math.max(0, suscripcion.sesionesTotales - (suscripcion.sesionesUsadas || 0));
    } else {
      suscripcion.sesionesTotales = 1;
      suscripcion.sesionesRestantes = 1;
    }

    await suscripcion.save();


    // Notificar al especialista del abono / cobro registrado por recepción o personal
    try {
      const areaNotif = (suscripcion.area === "fisioterapia" || suscripcion.area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");

      await Notification.create({
        title: "Abono / Pago Registrado",
        description: `Pago de $${numMonto.toFixed(2)} MXN registrado para el plan "${suscripcion.planNombre}" de ${suscripcion.pacienteNombre}. Registrado por: ${cobrador} (${rolTexto}). Saldo restante: $${suscripcion.saldoPendiente.toFixed(2)} MXN.`,
        area: areaNotif,
        type: "payment_movement",
        identificadorPaciente: suscripcion.identificadorPaciente || "",
        clientId: suscripcion.clientId || req.user.clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar abono:", eNotif);
    }

    res.json({
      success: true,
      message: `El cobro fue reasignado exitosamente al plan "${nuevoPlan.nombre}".`,
      suscripcion
    });
  } catch (error) {
    console.error("Error al reasignar plan:", error);
    res.status(500).json({
      success: false,
      message: "Error al reasignar el plan",
      error: error.message
    });
  }
};

/**
 * Consultar el estado de sesión y costos de un paciente para completar cita
 * Busca si tiene un paquete activo con sesiones disponibles o cuánto cuesta su consulta
 */
export const obtenerEstadoSesionPaciente = async (req, res) => {
  try {
    const { identificadorPaciente } = req.params;
    const clientId = req.user.clientId;
    const { area } = req.query;

    if (!identificadorPaciente) {
      return res.status(400).json({ ok: false, message: "Identificador del paciente requerido" });
    }

    // 1. Buscar suscripción activa con sesiones restantes
    const querySuscripcion = {
      clientId,
      identificadorPaciente,
      estado: "activo",
      sesionesRestantes: { $gt: 0 }
    };

    if (area && area !== "todos" && area !== "general") {
      const areaLower = String(area).toLowerCase();
      const areasMatch = areaLower.includes("nutri")
        ? ["nutriologa", "nutricion", "nutriología", "general"]
        : ["fisioterapia", "fisioterapeuta", "general"];

      querySuscripcion.$or = [
        { area: { $in: areasMatch } },
        { area: { $exists: false } },
        { area: null }
      ];
    }

    // Priorizar paquetes o los que tengan más sesiones
    const paqueteActivo = await SuscripcionPaciente.findOne(querySuscripcion).sort({
      sesionesRestantes: -1,
      createdAt: -1
    });

    // 2. Buscar costo de consulta sugerido
    let costoConsulta = 500;
    let nombreConsulta = "Consulta General";

    // Primero ver si hay un plan individual para este paciente
    const planIndividual = await SuscripcionPaciente.findOne({
      clientId,
      identificadorPaciente,
      tipoServicio: { $in: ["sesion", "consulta"] }
    }).sort({ createdAt: -1 });

    if (planIndividual && planIndividual.costoTotal > 0) {
      costoConsulta = planIndividual.costoTotal;
      nombreConsulta = planIndividual.planNombre;
    } else {
      // Buscar en catálogo de Planes y Costos de la clínica
      const planFiltro = { clientId, activo: true };
      if (area && area !== "todos" && area !== "general") {
        planFiltro.$or = [{ area }, { area: "general" }];
      }

      const planCatalogo = await PlanCosto.findOne({
        ...planFiltro,
        $or: [
          { tipo: { $in: ["sesion", "consulta"] } },
          { nombre: { $regex: /consulta|sesi[oó]n/i } }
        ]
      }).sort({ costo: 1 });

      if (planCatalogo) {
        costoConsulta = planCatalogo.costo;
        nombreConsulta = planCatalogo.nombre;
      }
    }

    // 3. Buscar información del paciente
    const pacienteData = await Paciente.findOne({
      clientId,
      identificadorPaciente
    });

    const pacienteNombre = pacienteData
      ? `${pacienteData.nombres} ${pacienteData.apellidoPaterno || pacienteData.apellidos || ""}`.trim()
      : paqueteActivo?.pacienteNombre || "";

    res.status(200).json({
      ok: true,
      tienePaquete: Boolean(paqueteActivo),
      paquete: paqueteActivo
        ? {
            _id: paqueteActivo._id,
            planNombre: paqueteActivo.planNombre,
            tipoServicio: paqueteActivo.tipoServicio,
            sesionesTotales: paqueteActivo.sesionesTotales,
            sesionesUsadas: paqueteActivo.sesionesUsadas,
            sesionesRestantes: paqueteActivo.sesionesRestantes,
            costoTotal: paqueteActivo.costoTotal,
            montoPagado: paqueteActivo.montoPagado || 0,
            saldoPendiente: paqueteActivo.saldoPendiente,
            estadoPago: paqueteActivo.estadoPago
          }
        : null,
      costoConsulta,
      nombreConsulta,
      paciente: {
        identificadorPaciente,
        pacienteNombre,
        telefono: pacienteData?.telefono || paqueteActivo?.pacienteTelefono || ""
      }
    });
  } catch (error) {
    console.error("Error al obtener estado de sesión del paciente:", error);
    res.status(500).json({
      ok: false,
      message: "Error al consultar estado de sesión del paciente",
      error: error.message
    });
  }
};


