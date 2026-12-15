import mongoose from "mongoose";
import Notification from "../models/notification.model.js";
import {
  getFisioPacientesPendientesSOAP,
  formatFechaDDMMYYYY
} from "../utils/pendingSoapHelper.js";

const checkAndGeneratePendingSoapNotifications = async (clientId) => {
  try {
    const clientMatch = {
      $or: [
        { clientId },
        { clientId: { $exists: false } },
        { clientId: null }
      ]
    };

    const targetArea = "fisioterapeuta";

    const [pendientes, existingSoapNotifs] = await Promise.all([
      getFisioPacientesPendientesSOAP(clientMatch),
      Notification.find({ type: "pending_soap", clientId }).lean()
    ]);

    const existingMap = new Map();
    const toDeleteIds = [];
    for (const n of existingSoapNotifs) {
      // Limpiar cualquier pending_soap que no sea de fisioterapia
      if (n.area !== targetArea) {
        toDeleteIds.push(n._id);
        continue;
      }
      const key = n.identificadorPaciente ? String(n.identificadorPaciente).trim() : "";
      if (!key || existingMap.has(key)) {
        toDeleteIds.push(n._id);
      } else {
        existingMap.set(key, n);
      }
    }

    const idsPendientes = new Set();
    const toInsert = [];
    const toUpdateOps = [];

    for (const pac of pendientes) {
      const idStr = String(pac.identificadorPaciente).trim();
      idsPendientes.add(idStr);

      const nombreCompleto = `${pac.nombres || ""} ${pac.apellidoPaterno || pac.apellidos || ""}`.trim();
      const esSeguimiento = pac.motivoPendiente === "seguimiento";
      const fechaFmt = formatFechaDDMMYYYY(pac.ultimaCitaFechaStr);
      const title = esSeguimiento ? "Nota SOAP de Seguimiento Pendiente" : "Nota SOAP Pendiente";
      const description = esSeguimiento
        ? `El paciente ${nombreCompleto} tuvo su última cita el ${fechaFmt}${pac.ultimaCitaHora ? ` (${pac.ultimaCitaHora})` : ""} y aún no tiene nota SOAP.`
        : `El paciente ${nombreCompleto} cuenta con expediente pero aún no tiene nota SOAP.`;

      const existing = existingMap.get(idStr);
      if (!existing) {
        toInsert.push({
          title,
          description,
          area: targetArea,
          type: "pending_soap",
          identificadorPaciente: idStr,
          clientId
        });
      } else if (existing.title !== title || existing.description !== description || (existing.descartadoPor && existing.descartadoPor.length > 0)) {
        toUpdateOps.push(
          Notification.updateOne(
            { _id: existing._id },
            { $set: { title, description, descartadoPor: [], createdAt: new Date() } }
          )
        );
      }
    }

    // Eliminar notificaciones de pacientes que ya completaron su nota o fueron eliminados
    for (const [idStr, notif] of existingMap.entries()) {
      if (!idsPendientes.has(idStr)) {
        toDeleteIds.push(notif._id);
      }
    }

    const ops = [...toUpdateOps];
    if (toInsert.length > 0) {
      ops.push(Notification.insertMany(toInsert));
    }
    if (toDeleteIds.length > 0) {
      ops.push(Notification.deleteMany({ _id: { $in: toDeleteIds } }));
    }
    if (ops.length > 0) {
      await Promise.all(ops);
    }
  } catch (err) {
    console.error("Error al generar notificaciones de notas SOAP pendientes:", err);
  }
};

export const obtenerNotificaciones = async (req, res) => {
  const { area } = req.params;
  const clientId = req.user.clientId;
  const userIdStr = String(req.user._id || req.user.id || req.user.role || "");
  const userRole = String(req.user.role || area || "");

  try {
    const isReception = (area === "recepcionista" || area === "recepcion" || area === "admin" || userRole === "recepcionista");
    const isFisio = (area === "fisioterapeuta" || area === "fisioterapia" || userRole === "fisioterapeuta");
    const isNutri = (area === "nutriologa" || area === "nutricion" || userRole === "nutriologa");

    let areasABuscar = [];
    let typesAllowed = ["new_appointment", "cancelled_appointment", "payment_movement"];

    const queryFilter = {
      clientId,
      area: { $in: areasABuscar },
      type: { $in: typesAllowed }
    };

    if (isReception) {
      // Recepción ve todos los movimientos de citas y pagos de la clínica, SIN notas SOAP
      queryFilter.area = { $in: ["fisioterapia", "fisioterapeuta", "nutriologa", "nutricion", "nutriología", "general", "recepcionista", "recepcion"] };
    } else if (isFisio) {
      // Fisioterapeuta ve citas, cobros y notas SOAP (1ª consulta y última cita sin nota) de fisioterapia
      queryFilter.area = { $in: ["fisioterapia", "fisioterapeuta", "general"] };
      typesAllowed.push("pending_soap");
      queryFilter.type = { $in: typesAllowed };
      await checkAndGeneratePendingSoapNotifications(clientId);
    } else if (isNutri) {
      // Nutrición: únicamente notificaciones de citas agendadas asignadas a su propio usuario y perfil
      queryFilter.area = { $in: ["nutriologa", "nutricion", "nutriología"] };
      queryFilter.type = { $in: ["new_appointment"] };
      if (userIdStr && mongoose.Types.ObjectId.isValid(userIdStr)) {
        queryFilter.especialistaId = new mongoose.Types.ObjectId(userIdStr);
      } else {
        return res.status(200).json({ ok: true, notifications: [] });
      }
    } else {
      queryFilter.area = { $in: ["general", area] };
    }

    const discardCheck = userIdStr ? [userIdStr] : [userRole].filter(Boolean);
    queryFilter.$or = [
      { type: "pending_soap" },
      { descartadoPor: { $nin: discardCheck } }
    ];

    const notifications = await Notification.find(queryFilter).sort({ createdAt: -1 });

    res.status(200).json({ ok: true, notifications });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};

export const eliminarNotificacion = async (req, res) => {
  const { id } = req.params;
  const clientId = req.user.clientId;
  const userIdStr = String(req.user._id || req.user.id || req.user.role || "");
  const userRole = String(req.user.role || "");

  try {
    const notif = await Notification.findOne({ _id: id, clientId });
    if (!notif) {
      return res.status(404).json({ ok: false, message: "Notificación no encontrada" });
    }

    // Las notificaciones de Nota SOAP pendiente no se descartan manualmente; solo desaparecen al registrar la nota
    if (notif.type === "pending_soap") {
      return res.status(200).json({
        ok: true,
        preserved: true,
        message: "La notificación de Nota SOAP pendiente permanece activa hasta registrar la nota"
      });
    }

    const toAdd = userIdStr ? [userIdStr] : [userRole].filter(Boolean);
    await Notification.updateOne(
      { _id: id, clientId },
      { $addToSet: { descartadoPor: { $each: toAdd } } }
    );

    res.status(200).json({ ok: true, message: "Notificación descartada para este perfil" });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};
