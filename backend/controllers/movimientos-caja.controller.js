import mongoose from "mongoose";
import MovimientoCaja from "../models/movimiento-caja.model.js";
import SuscripcionPaciente from "../models/suscripcion-paciente.model.js";
import Cita from "../models/cita.model.js";
import Paciente from "../models/pacientes.model.js";
import Notification from "../models/notification.model.js";

/**
 * Obtener movimientos de caja con filtros y métricas agregadas
 */
export const obtenerMovimientosCaja = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const {
      fechaInicio,
      fechaFin,
      periodo,
      metodoPago,
      tipo,
      categoria,
      area,
      busqueda
    } = req.query;

    const filtro = { clientId };

    // Filtro por período de fecha
    if (periodo && periodo !== "todos") {
      const ahora = new Date();
      if (periodo === "hoy") {
        const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 0, 0, 0);
        const finHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 23, 59, 59, 999);
        filtro.fecha = { $gte: inicioHoy, $lte: finHoy };
      } else if (periodo === "semana") {
        const diaSemana = ahora.getDay();
        const diffLunes = ahora.getDate() - diaSemana + (diaSemana === 0 ? -6 : 1);
        const lunes = new Date(ahora.getFullYear(), ahora.getMonth(), diffLunes, 0, 0, 0);
        const domingo = new Date(lunes.getTime() + 6 * 24 * 60 * 60 * 1000 + (23 * 3600 + 59 * 60 + 59) * 1000 + 999);
        filtro.fecha = { $gte: lunes, $lte: domingo };
      } else if (periodo === "mes") {
        const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1, 0, 0, 0);
        const finMes = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59, 999);
        filtro.fecha = { $gte: inicioMes, $lte: finMes };
      }
    } else if (fechaInicio || fechaFin) {
      filtro.fecha = {};
      if (fechaInicio) filtro.fecha.$gte = new Date(fechaInicio);
      if (fechaFin) {
        const end = new Date(fechaFin);
        end.setHours(23, 59, 59, 999);
        filtro.fecha.$lte = end;
      }
    }

    if (metodoPago && metodoPago !== "todos") {
      filtro.metodoPago = metodoPago;
    }

    if (tipo && tipo !== "todos") {
      filtro.tipo = tipo;
    }

    if (categoria && categoria !== "todos") {
      filtro.categoria = categoria;
    }

    if (area && area !== "todos") {
      filtro.area = area;
    }

    if (busqueda && busqueda.trim()) {
      const escaped = busqueda.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(escaped, "i");
      filtro.$or = [
        { concepto: regex },
        { pacienteNombre: regex },
        { identificadorPaciente: regex },
        { usuarioNombre: regex },
        { notas: regex }
      ];
    }

    const movimientos = await MovimientoCaja.find(filtro).sort({ fecha: -1, createdAt: -1 });

    // Calcular KPIs
    let totalIngresos = 0;
    let totalEgresos = 0;
    let totalEfectivo = 0;
    let totalTarjeta = 0;
    let totalTransferencia = 0;
    let totalSesionesPaquete = 0;

    for (const mov of movimientos) {
      const monto = Number(mov.monto) || 0;
      if (mov.tipo === "ingreso") {
        if (mov.metodoPago === "sesion_paquete") {
          totalSesionesPaquete += 1;
        } else {
          totalIngresos += monto;
          if (mov.metodoPago === "efectivo") totalEfectivo += monto;
          else if (mov.metodoPago === "tarjeta") totalTarjeta += monto;
          else if (mov.metodoPago === "transferencia") totalTransferencia += monto;
        }
      } else if (mov.tipo === "egreso") {
        totalEgresos += monto;
        if (mov.metodoPago === "efectivo") totalEfectivo -= monto;
      }
    }

    res.status(200).json({
      ok: true,
      movimientos,
      total: movimientos.length,
      kpis: {
        totalIngresos,
        totalEgresos,
        balanceNeto: totalIngresos - totalEgresos,
        totalEfectivo,
        totalTarjeta,
        totalTransferencia,
        totalBancos: totalTarjeta + totalTransferencia,
        totalSesionesPaquete
      }
    });
  } catch (error) {
    console.error("Error al obtener movimientos de caja:", error);
    res.status(500).json({
      ok: false,
      message: "Error al obtener movimientos de caja",
      error: error.message
    });
  }
};

/**
 * Crear un movimiento manual de caja (ingreso o egreso)
 */
export const crearMovimientoCaja = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const {
      tipo = "ingreso",
      categoria = "consulta",
      monto = 0,
      metodoPago = "efectivo",
      concepto,
      pacienteId,
      identificadorPaciente,
      pacienteNombre,
      citaId,
      suscripcionId,
      sesionDescontada = false,
      area = "general",
      fecha,
      notas = ""
    } = req.body;

    if (!concepto || !concepto.trim()) {
      return res.status(400).json({
        ok: false,
        message: "El concepto del movimiento es obligatorio"
      });
    }

    const numMonto = Math.max(0, Number(monto) || 0);

    const nuevoMovimiento = new MovimientoCaja({
      clientId,
      tipo,
      categoria,
      monto: numMonto,
      metodoPago,
      concepto: concepto.trim(),
      pacienteId: pacienteId || null,
      identificadorPaciente: identificadorPaciente || "",
      pacienteNombre: pacienteNombre || "",
      citaId: citaId || null,
      suscripcionId: suscripcionId || null,
      sesionDescontada: Boolean(sesionDescontada),
      usuarioId: req.user._id || req.user.id,
      usuarioNombre: req.user.username || req.user.name || "Usuario",
      area,
      fecha: fecha ? new Date(fecha) : new Date(),
      notas: notas.trim()
    });

    await nuevoMovimiento.save();

    // Notificar al especialista y recepción sobre el cobro / movimiento realizado
    try {
      const areaNotif = (area === "fisioterapia" || area === "fisioterapeuta") ? "fisioterapeuta" : (area === "nutricion" || area === "nutriologa" ? "nutriologa" : "general");
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");
      const montoTexto = numMonto > 0 ? ` ($${numMonto} MXN)` : "";

      await Notification.create({
        title: tipo === "ingreso" ? "Cobro Registrado" : "Movimiento de Caja",
        description: `${concepto.trim()}${montoTexto}${pacienteNombre ? ` para ${pacienteNombre}` : ''}. Registrado por: ${cobrador} (${rolTexto}).`,
        area: areaNotif,
        type: "payment_movement",
        citaId: citaId || null,
        identificadorPaciente: identificadorPaciente || "",
        clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar movimiento de caja:", eNotif);
    }

    res.status(201).json({
      ok: true,
      message: "Movimiento registrado exitosamente",
      movimiento: nuevoMovimiento
    });
  } catch (error) {
    console.error("Error al registrar movimiento:", error);
    res.status(500).json({
      ok: false,
      message: "Error al registrar movimiento de caja",
      error: error.message
    });
  }
};

/**
 * Endpoint para completar sesión y procesar cobro / descuento de paquete de forma atómica
 */
export const completarSesionConCobro = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const {
      citaId,
      identificadorPaciente,
      pacienteNombre,
      tipoAccion, // "paquete" o "cobro"
      suscripcionId,
      monto = 0,
      metodoPago = "efectivo",
      notas = "",
      area = "fisioterapia"
    } = req.body;

    if (!citaId) {
      return res.status(400).json({ ok: false, message: "ID de la cita requerido" });
    }

    const validCitaId = mongoose.Types.ObjectId.isValid(citaId) ? citaId : null;
    let citaExistente = null;
    if (validCitaId) {
      citaExistente = await Cita.findOne({ _id: validCitaId, clientId });
      if (!citaExistente) {
        return res.status(404).json({ ok: false, message: "Cita no encontrada" });
      }
      if (citaExistente.estado === "Completado") {
        return res.status(400).json({ ok: false, message: "Esta cita ya fue completada y procesada previamente." });
      }
    }

    let sesionDescontada = false;
    let finalSuscripcionId = null;
    let concepto = "";
    let finalMonto = 0;
    let finalMetodo = metodoPago;

    if (tipoAccion === "paquete") {
      // Descontar sesión de la suscripción y procesar pago si aplica
      const suscripcion = await SuscripcionPaciente.findOne({
        _id: suscripcionId,
        clientId
      });

      if (!suscripcion) {
        return res.status(404).json({ ok: false, message: "No se encontró el paquete del paciente" });
      }

      if (suscripcion.sesionesRestantes <= 0) {
        return res.status(400).json({ ok: false, message: "El paquete ya no cuenta con sesiones disponibles" });
      }

      const numMonto = Math.max(0, Number(monto) || 0);

      // Si el paquete tenía saldo pendiente y se realizó el pago en esta primera sesión
      if (numMonto > 0) {
        suscripcion.montoPagado = (suscripcion.montoPagado || 0) + numMonto;
        suscripcion.saldoPendiente = Math.max(0, (suscripcion.costoTotal || 0) - suscripcion.montoPagado);
        if (suscripcion.saldoPendiente === 0) {
          suscripcion.estadoPago = "pagado";
          // Limpiar notificación de cobro pendiente para este paciente
          if (suscripcion.identificadorPaciente) {
            await Notification.deleteMany({
              clientId,
              identificadorPaciente: suscripcion.identificadorPaciente,
              type: "pending_payment"
            });
          }
        } else {
          suscripcion.estadoPago = "parcial";
        }

        suscripcion.historialPagos.push({
          fecha: new Date(),
          monto: numMonto,
          metodoPago: metodoPago || "efectivo",
          nota: notas ? `Pago paquete: ${notas}` : "Cobro inicial al completar 1ª sesión"
        });

        finalMonto = numMonto;
        finalMetodo = metodoPago || "efectivo";
        concepto = `Pago de ${suscripcion.planNombre}`;
      } else {
        // Paquete ya pagado previamente: únicamente se descuenta la sesión
        finalMonto = 0;
        finalMetodo = "sesion_paquete";
        concepto = `Sesión ${suscripcion.sesionesUsadas + 1}/${suscripcion.sesionesTotales} (${suscripcion.planNombre})`;
      }

      suscripcion.sesionesUsadas += 1;
      suscripcion.sesionesRestantes = Math.max(0, suscripcion.sesionesRestantes - 1);
      suscripcion.historialConsumo.push({
        fecha: new Date(),
        sesionesDescontadas: 1,
        nota: `Sesión completada en cita (${suscripcion.sesionesUsadas}/${suscripcion.sesionesTotales})`,
        registradoPor: req.user?.username || req.user?.name || ""
      });

      if (suscripcion.sesionesRestantes === 0) {
        suscripcion.estado = "completado";
      }

      await suscripcion.save();
      sesionDescontada = true;
      finalSuscripcionId = suscripcion._id;
    } else {
      // Cobro individual de consulta
      finalMonto = Math.max(0, Number(monto) || 0);
      concepto = "Consulta individual";
    }

    // Registrar en MovimientoCaja
    const movimiento = new MovimientoCaja({
      clientId,
      tipo: "ingreso",
      categoria: tipoAccion === "paquete" ? "paquete" : "consulta",
      monto: finalMonto,
      metodoPago: finalMetodo,
      concepto,
      identificadorPaciente: identificadorPaciente || "",
      pacienteNombre: pacienteNombre || "",
      citaId: validCitaId,
      suscripcionId: finalSuscripcionId,
      sesionDescontada,
      usuarioId: req.user._id || req.user.id,
      usuarioNombre: req.user.username || req.user.name || "Usuario",
      area,
      fecha: new Date(),
      notas: notas.trim()
    });

    await movimiento.save();

    // Actualizar estado de la Cita a 'Completado'
    if (validCitaId) {
      await Cita.findByIdAndUpdate(
        validCitaId,
        { estado: "Completado" },
        { new: true }
      );
    }

    // Notificar al especialista sobre el cobro / sesión completada
    try {
      const areaNotif = (area === "fisioterapia" || area === "fisioterapeuta") ? "fisioterapeuta" : "nutriologa";
      const cobrador = req.user?.name || req.user?.username || "Recepción";
      const rolTexto = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");
      const montoTexto = finalMonto > 0 ? ` ($${finalMonto} MXN)` : "";

      await Notification.create({
        title: "Cobro / Sesión Completada",
        description: `${concepto}${montoTexto} para ${pacienteNombre || 'Paciente'} registrado en caja. Realizado por: ${cobrador} (${rolTexto}).`,
        area: areaNotif,
        type: "payment_movement",
        citaId: validCitaId,
        identificadorPaciente: identificadorPaciente || "",
        clientId
      });
    } catch (eNotif) {
      console.error("Error al notificar movimiento de caja:", eNotif);
    }

    res.status(200).json({
      ok: true,
      message: tipoAccion === "paquete" ? "Sesión de paquete descontada y cita completada" : "Pago registrado y cita completada",
      movimiento
    });
  } catch (error) {
    console.error("Error al completar sesión con cobro:", error);
    res.status(500).json({
      ok: false,
      message: "Error al completar la sesión y registrar el cobro",
      error: error.message
    });
  }
};

/**
 * Eliminar un movimiento de caja
 */
export const eliminarMovimientoCaja = async (req, res) => {
  try {
    const { id } = req.params;
    const clientId = req.user.clientId;

    const filter = req.user.role === "superadmin" ? { _id: id } : { _id: id, clientId };
    const deleted = await MovimientoCaja.findOneAndDelete(filter);

    if (!deleted) {
      return res.status(404).json({ ok: false, message: "Movimiento no encontrado" });
    }

    res.status(200).json({
      ok: true,
      message: "Movimiento eliminado exitosamente"
    });
  } catch (error) {
    console.error("Error al eliminar movimiento:", error);
    res.status(500).json({
      ok: false,
      message: "Error al eliminar el movimiento de caja",
      error: error.message
    });
  }
};
