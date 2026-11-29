import Notification from "../models/notification.model.js";
import Paciente from "../models/pacientes.model.js";
import HistorialPacientes from "../models/historial-pacientes.model.js";
import Nota from "../models/notas.model.js";

const isNotaValida = (n) => {
  if (!n) return false;
  const hasContenido = Boolean(
    n.contenidoNota &&
      n.contenidoNota.trim() !== "" &&
      n.contenidoNota !== "Nota de evolución y seguimiento clínico" &&
      n.contenidoNota !== "Nota de seguimiento clínico sin observaciones"
  );
  const hasSOAP = Boolean(
    (n.S && n.S.trim() !== "") ||
      (n.O && n.O.trim() !== "") ||
      (n.A && n.A.trim() !== "") ||
      (n.P && n.P.trim() !== "")
  );
  return hasContenido || hasSOAP;
};

const checkAndGeneratePendingSoapNotifications = async (area, clientId) => {
  try {
    const areasABuscar = (area === "fisioterapeuta" || area === "fisioterapia")
      ? ["fisioterapia", "fisioterapeuta"]
      : ["nutriologa", "nutricion", "nutriología"];

    const clientMatch = {
      $or: [
        { clientId },
        { clientId: { $exists: false } },
        { clientId: null }
      ]
    };

    const targetArea = (area === "fisioterapeuta" || area === "fisioterapia") ? "fisioterapeuta" : "nutriologa";

    // 1. Ejecutar las consultas en paralelo con .lean() y solo campos necesarios
    const [pacientes, historiales, notas, existingSoapNotifs] = await Promise.all([
      Paciente.find({ ...clientMatch, area: { $in: areasABuscar } }, { identificadorPaciente: 1, nombres: 1, apellidoPaterno: 1, apellidos: 1 }).lean(),
      HistorialPacientes.find(clientMatch, { identificadorPaciente: 1 }).lean(),
      Nota.find(clientMatch, { identificadorPaciente: 1, contenidoNota: 1, S: 1, O: 1, A: 1, P: 1 }).lean(),
      Notification.find({ type: "pending_soap", area: targetArea, clientId }).lean()
    ]);

    const historialesSet = new Set(
      historiales
        .map((h) => h.identificadorPaciente)
        .filter((id) => id && String(id).trim() !== "")
        .map((id) => String(id).trim())
    );

    const notasValidasSet = new Set();
    notas.forEach((n) => {
      if (n.identificadorPaciente && isNotaValida(n)) {
        notasValidasSet.add(String(n.identificadorPaciente).trim());
      }
    });

    const existingMap = new Map();
    existingSoapNotifs.forEach((n) => {
      if (n.identificadorPaciente) existingMap.set(String(n.identificadorPaciente).trim(), n);
    });

    const idsSinNota = new Set();
    const toInsert = [];
    const toDeleteIds = [];

    for (const pac of pacientes) {
      if (!pac.identificadorPaciente) continue;
      const idStr = String(pac.identificadorPaciente).trim();
      const tieneHistorial = historialesSet.has(idStr);
      const tieneNotaValida = notasValidasSet.has(idStr);

      if (tieneHistorial && !tieneNotaValida) {
        idsSinNota.add(idStr);
        if (!existingMap.has(idStr)) {
          const nombreCompleto = `${pac.nombres || ""} ${pac.apellidoPaterno || pac.apellidos || ""}`.trim();
          toInsert.push({
            title: "Nota SOAP Pendiente",
            description: `El paciente ${nombreCompleto} cuenta con expediente pero aún no tiene nota SOAP.`,
            area: targetArea,
            type: "pending_soap",
            identificadorPaciente: idStr,
            clientId
          });
        }
      } else {
        const notifExiste = existingMap.get(idStr);
        if (notifExiste) {
          toDeleteIds.push(notifExiste._id);
        }
      }
    }

    // Identificar notificaciones huérfanas de pacientes que ya tienen nota o fueron eliminados
    for (const notif of existingSoapNotifs) {
      const idStr = notif.identificadorPaciente ? String(notif.identificadorPaciente).trim() : "";
      if (!idStr || !idsSinNota.has(idStr)) {
        toDeleteIds.push(notif._id);
      }
    }

    // 2. Operaciones por lote únicas (cero consultas en bucle)
    const ops = [];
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

    if (isReception) {
      // Recepción ve todos los movimientos de citas y pagos de la clínica, SIN notas SOAP
      areasABuscar = ["fisioterapia", "fisioterapeuta", "nutriologa", "nutricion", "nutriología", "general", "recepcionista", "recepcion"];
    } else if (isFisio) {
      // Fisioterapeuta ve citas, cobros y notas SOAP de fisioterapia
      areasABuscar = ["fisioterapia", "fisioterapeuta", "general"];
      typesAllowed.push("pending_soap");
      await checkAndGeneratePendingSoapNotifications("fisioterapeuta", clientId);
    } else if (isNutri) {
      // Nutrióloga ve citas, cobros y notas SOAP de nutrición
      areasABuscar = ["nutriologa", "nutricion", "nutriología", "general"];
      typesAllowed.push("pending_soap");
      await checkAndGeneratePendingSoapNotifications("nutriologa", clientId);
    } else {
      areasABuscar = ["general", area];
    }

    const discardCheck = [userIdStr, userRole].filter(Boolean);
    const notifications = await Notification.find({
      clientId,
      area: { $in: areasABuscar },
      type: { $in: typesAllowed },
      descartadoPor: { $nin: discardCheck }
    }).sort({ createdAt: -1 });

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

    const toAdd = [userIdStr, userRole].filter(Boolean);
    await Notification.updateOne(
      { _id: id, clientId },
      { $addToSet: { descartadoPor: { $each: toAdd } } }
    );

    res.status(200).json({ ok: true, message: "Notificación descartada para este perfil" });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
};
