import Cita from "../models/cita.model.js";
import Paciente from "../models/pacientes.model.js";
import SuscripcionPaciente from "../models/suscripcion-paciente.model.js";
import crypto from "crypto";
import Notification from "../models/notification.model.js";
import User from "../models/user.model.js";


function getHoursUntilAppointment(fechaCitaStr, horaCita) {
  if (!fechaCitaStr || !horaCita) return 9999;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).formatToParts(new Date());
  const map = {};
  parts.forEach((p) => { map[p.type] = p.value; });
  const nowUtcEquiv = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour === "24" ? 0 : map.hour),
    Number(map.minute),
    Number(map.second || 0)
  );

  const [y, m, d] = String(fechaCitaStr).substring(0, 10).split("-").map(Number);
  const timeMatch = String(horaCita).match(/(\d{1,2}):(\d{2})/);
  const h = timeMatch ? Number(timeMatch[1]) : 0;
  const min = timeMatch ? Number(timeMatch[2]) : 0;
  const apptUtcEquiv = Date.UTC(y, (m || 1) - 1, d || 1, h, min, 0);

  return (apptUtcEquiv - nowUtcEquiv) / (1000 * 60 * 60);
}

function generarIdentificadorPaciente(nombres, apellidos, telefono) {
  const base = `${nombres.trim().toLowerCase()}-${apellidos.trim().toLowerCase()}-${telefono}`;
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 10);
}

const escapeRegex = (str = "") => String(str || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Normaliza una hora (ej. "8:00", "08:00", "3:00 PM") a "HH:MM" para evitar traslapes por formato
function normalizeHourStr(horaStr = "") {
  if (!horaStr) return "";
  const clean = String(horaStr).trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return clean;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const upper = clean.toUpperCase();
  if (upper.includes("PM") && h < 12) h += 12;
  if (upper.includes("AM") && h === 12) h = 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function getAreaLabel(areaStr = "") {
  const lower = String(areaStr || "").toLowerCase();
  if (lower.includes("nutri")) return "Nutrición";
  if (lower.includes("fisio")) return "Fisioterapia";
  return areaStr || "otra agenda";
}

function getAreaRole(areaStr = "") {
  const lower = String(areaStr || "").toLowerCase();
  if (lower.includes("nutri")) return "nutriologa";
  if (lower.includes("fisio")) return "fisioterapeuta";
  return "";
}

// Resuelve el especialista real (nunca un usuario de recepción/admin como "Admin Hesou")
async function resolverEspecialistaCita({ clientId, area, especialistaId, especialistaNombre, reqUser = null }) {
  const targetRole = getAreaRole(area);
  const clinicUsers = clientId
    ? await User.find({ clientId }).select("_id name role ocultarEnAgenda").lean()
    : [];

  const nonSpecialistNames = new Set();
  const userById = new Map();
  const areaSpecialists = [];

  clinicUsers.forEach((u) => {
    userById.set(String(u._id), u);
    const roleLower = String(u.role || "").toLowerCase();
    const nameClean = (u.name || "").trim();
    if (roleLower === targetRole && nameClean && !u.ocultarEnAgenda) {
      areaSpecialists.push(u);
    }
    if (roleLower !== "fisioterapeuta" && roleLower !== "nutriologa" && nameClean) {
      nonSpecialistNames.add(nameClean.toLowerCase());
    }
  });

  const isValidName = (name = "") => {
    const clean = String(name || "").trim();
    if (!clean) return false;
    if (nonSpecialistNames.has(clean.toLowerCase())) return false;
    if (/^(admin|recepci[oó]n)/i.test(clean)) return false;
    return true;
  };

  // 1. Si viene un especialistaId que corresponde a un especialista real
  if (especialistaId) {
    const matched = userById.get(String(especialistaId));
    const r = String(matched?.role || "").toLowerCase();
    if (matched && (r === "fisioterapeuta" || r === "nutriologa")) {
      return { especialistaId: matched._id, especialistaNombre: (matched.name || "").trim() };
    }
  }

  // 2. Si el usuario autenticado es especialista del área
  const reqRole = String(reqUser?.role || "").toLowerCase();
  if (reqUser && (reqRole === "fisioterapeuta" || reqRole === "nutriologa")) {
    const reqName = (reqUser.name || reqUser.nombre || "").trim();
    if (!targetRole || reqRole === targetRole) {
      return {
        especialistaId: reqUser._id || reqUser.id || undefined,
        especialistaNombre: reqName
      };
    }
  }

  // 3. Si viene un nombre válido de especialista
  if (isValidName(especialistaNombre)) {
    const cleanName = String(especialistaNombre).trim();
    const matchedByName = areaSpecialists.find((u) => (u.name || "").trim().toLowerCase() === cleanName.toLowerCase());
    return {
      especialistaId: matchedByName?._id || undefined,
      especialistaNombre: matchedByName ? matchedByName.name.trim() : cleanName
    };
  }

  // 4. Fallback al especialista principal del área en la clínica
  if (areaSpecialists.length > 0) {
    const chosen = areaSpecialists[areaSpecialists.length - 1];
    return { especialistaId: chosen._id, especialistaNombre: (chosen.name || "").trim() };
  }

  return { especialistaId: undefined, especialistaNombre: "" };
}

// Verifica si ya existe una cita activa en la misma fecha y hora en CUALQUIER perfil/área de la clínica
async function buscarConflictoHorario({ clientId, fechaCitaStr, horaCita, excludeCitaId = null }) {
  if (!clientId || !fechaCitaStr || !horaCita) return null;
  const targetNorm = normalizeHourStr(horaCita);
  const filtro = {
    clientId,
    fechaCitaStr: String(fechaCitaStr).substring(0, 10),
    estado: { $ne: "Cancelado" }
  };
  if (excludeCitaId) {
    filtro._id = { $ne: excludeCitaId };
  }
  const citasMismoDia = await Cita.find(filtro).select("horaCita area especialistaId especialistaNombre").lean();
  const conflicto = citasMismoDia.find((c) => normalizeHourStr(c.horaCita) === targetNorm) || null;
  if (!conflicto) return null;

  const resolved = await resolverEspecialistaCita({
    clientId,
    area: conflicto.area,
    especialistaId: conflicto.especialistaId,
    especialistaNombre: conflicto.especialistaNombre
  });
  return {
    ...conflicto,
    especialistaNombre: resolved.especialistaNombre || ""
  };
}

function formatMensajeConflicto(fechaCitaStr, horaCita, conflicto) {
  const fechaFmt = String(fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
  const areaLabel = getAreaLabel(conflicto?.area);
  const atiendeTexto = conflicto?.especialistaNombre
    ? `Atiende: ${conflicto.especialistaNombre} (${areaLabel})`
    : areaLabel;
  return `El horario ${horaCita} del ${fechaFmt} ya está ocupado — ${atiendeTexto}.`;
}


export const crearCita = async (req, res) => {
  console.log("- Crear cita: Creando una nueva cita...");
  try {
    const { nombres, apellidoPaterno, apellidoMaterno, edad, telefono, email, fechaCitaStr, horaCita, area, clientId, especialistaId, especialistaNombre } = req.body;

    if (!nombres || !apellidoPaterno || !edad || !telefono || !fechaCitaStr || !horaCita || !area || !clientId) {
      return res.status(400).json({ message: "Todos los campos obligatorios deben ser completados" });
    }

    // Validar que el horario no esté ocupado en ningún perfil/área de la clínica
    const conflicto = await buscarConflictoHorario({ clientId, fechaCitaStr, horaCita });
    if (conflicto) {
      return res.status(409).json({
        code: "SLOT_OCCUPIED",
        message: formatMensajeConflicto(fechaCitaStr, horaCita, conflicto)
      });
    }

    // 1. Verificar si el paciente ya existe de forma robusta por nombres, apellidos separados y teléfono, O amarrado por email
    let pacienteExiste = null;
    const cleanEmail = email ? email.trim().toLowerCase() : "";

    if (cleanEmail !== "") {
      pacienteExiste = await Paciente.findOne({
        clientId,
        $or: [
          {
            nombres: { $regex: new RegExp(`^${escapeRegex(nombres.trim())}$`, "i") },
            apellidoPaterno: { $regex: new RegExp(`^${escapeRegex(apellidoPaterno.trim())}$`, "i") },
            apellidoMaterno: { $regex: new RegExp(`^${escapeRegex((apellidoMaterno || "").trim())}$`, "i") },
            telefono: telefono.trim()
          },
          {
            email: cleanEmail
          }
        ]
      });
    } else {
      pacienteExiste = await Paciente.findOne({
        clientId,
        nombres: { $regex: new RegExp(`^${escapeRegex(nombres.trim())}$`, "i") },
        apellidoPaterno: { $regex: new RegExp(`^${escapeRegex(apellidoPaterno.trim())}$`, "i") },
        apellidoMaterno: { $regex: new RegExp(`^${escapeRegex((apellidoMaterno || "").trim())}$`, "i") },
        telefono: telefono.trim()
      });
    }

    let identificadorPaciente;
    const esNuevoPaciente = !pacienteExiste;

    if (pacienteExiste) {
      // Reutilizar el identificador del expediente existente
      identificadorPaciente = pacienteExiste.identificadorPaciente;
      console.log(`Paciente existente detectado. ID Reutilizado: ${identificadorPaciente}`);
    } else {
      // Generar identificador único aleatorio para expediente nuevo
      identificadorPaciente = crypto.randomBytes(6).toString("hex");
      console.log(`Paciente nuevo detectado. ID Único Generado: ${identificadorPaciente}`);
    }

    // 2. Si no existe → crear paciente de forma transparente (el pre-save hook compilará 'apellidos')
    if (!pacienteExiste) {
      await Paciente.create({
        nombres,
        apellidoPaterno,
        apellidoMaterno: apellidoMaterno || "",
        edad,
        telefono,
        email: cleanEmail,
        identificadorPaciente,
        area,
        esNuevo: true,
        fechaRegistro: new Date(),
        clientId
      });
      console.log("Paciente nuevo creado automáticamente con apellidos separados y email único.");
    }

    // 3. Registrar la cita
    const fechaCita = new Date(fechaCitaStr);
    const espResuelto = await resolverEspecialistaCita({
      clientId,
      area,
      especialistaId,
      especialistaNombre
    });

    const nuevaCita = new Cita({
      nombres,
      apellidoPaterno,
      apellidoMaterno: apellidoMaterno || "",
      edad,
      telefono,
      email: cleanEmail,
      fechaCita,
      fechaCitaStr,
      horaCita,
      area,
      especialistaId: espResuelto.especialistaId,
      especialistaNombre: espResuelto.especialistaNombre,
      identificadorPaciente,
      esNuevoPaciente,
      clientId
    });

    await nuevaCita.save();

    // Crear notificación para el especialista
    try {
      const fechaFmt = String(fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
      const areaLabel = (area === "fisioterapia" || area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";
      await Notification.create({
        title: "Nueva Cita Agendada (Pública)",
        description: `Cita de ${areaLabel} para ${nombres} ${apellidoPaterno || ""} agendada para el ${fechaFmt} a las ${horaCita}. Agendada por: Paciente (Portal Web).`,
        area: area === "fisioterapia" || area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
        type: "new_appointment",
        citaId: nuevaCita._id,
        especialistaId: nuevaCita.especialistaId || null,
        identificadorPaciente: nuevaCita.identificadorPaciente,
        clientId
      });
    } catch (e) {
      console.error("Error al crear notificación de cita pública:", e);
    }

    res.status(201).json({ 
      message: esNuevoPaciente ? "Cita y expediente creados correctamente" : "Cita creada correctamente", 
      cita: nuevaCita,
      pacienteNuevo: esNuevoPaciente 
    });
  } catch (err) {
    console.error(" Error al crear cita:", err);
    res.status(500).json({ message: "Error al crear la cita", error: err.message });
  }
};

export const crearCitaManual = async (req, res) => {
  console.log("- Crear cita manual (paciente existente)...");
  try {
    const { identificadorPaciente, fechaCitaStr, horaCita, area } = req.body;

    if (!identificadorPaciente || !fechaCitaStr || !horaCita || !area) {
      return res.status(400).json({ message: "Todos los campos obligatorios deben ser completados" });
    }

    // Validar que el horario no esté ocupado en ningún perfil/área de la clínica
    const conflicto = await buscarConflictoHorario({
      clientId: req.user.clientId,
      fechaCitaStr,
      horaCita
    });
    if (conflicto) {
      return res.status(409).json({
        code: "SLOT_OCCUPIED",
        message: formatMensajeConflicto(fechaCitaStr, horaCita, conflicto)
      });
    }

    // Buscar al paciente existente por su identificadorPaciente y clínica
    const paciente = await Paciente.findOne({ identificadorPaciente, clientId: req.user.clientId });
    if (!paciente) {
      return res.status(404).json({ message: "Paciente no encontrado" });
    }

    const fechaCita = new Date(fechaCitaStr);

    const parts = (paciente.apellidos || "").trim().split(/\s+/);
    const paternal = paciente.apellidoPaterno || parts[0] || "No especificado";
    const maternal = paciente.apellidoMaterno || parts.slice(1).join(" ") || "";
    const espResuelto = await resolverEspecialistaCita({
      clientId: req.user.clientId,
      area,
      especialistaId: req.body.especialistaId,
      especialistaNombre: req.body.especialistaNombre,
      reqUser: req.user
    });

    const nuevaCita = new Cita({
      nombres: paciente.nombres,
      apellidoPaterno: paternal,
      apellidoMaterno: maternal,
      apellidos: paciente.apellidos || `${paternal} ${maternal}`.trim(),
      edad: paciente.edad,
      telefono: paciente.telefono,
      email: paciente.email || "",
      fechaCita,
      fechaCitaStr,
      horaCita,
      area,
      especialistaId: espResuelto.especialistaId,
      especialistaNombre: espResuelto.especialistaNombre,
      identificadorPaciente,
      esNuevoPaciente: false,
      clientId: req.user.clientId
    });

    await nuevaCita.save();

    // Crear notificación para el especialista
    try {
      const fechaFmt = String(fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
      const areaLabel = (area === "fisioterapia" || area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";
      const creadorNombre = req.user?.name || req.user?.nombre || "Personal de Clínica";
      const creadorRol = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");
      const agendadaPor = `${creadorNombre} (${creadorRol})`;

      await Notification.create({
        title: "Nueva Cita Agendada",
        description: `Cita de ${areaLabel} para ${paciente.nombres} ${paternal} agendada para el ${fechaFmt} a las ${horaCita}. Agendada por: ${agendadaPor}.`,
        area: area === "fisioterapia" || area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
        type: "new_appointment",
        citaId: nuevaCita._id,
        especialistaId: nuevaCita.especialistaId || (req.user?.role === "nutriologa" || req.user?.role === "fisioterapeuta" ? (req.user._id || req.user.id) : null),
        identificadorPaciente: nuevaCita.identificadorPaciente,
        clientId: req.user.clientId
      });
    } catch (e) {
      console.error("Error al crear notificación de cita manual:", e);
    }

    res.status(201).json({ 
      message: "Cita creada correctamente para el paciente existente", 
      cita: nuevaCita
    });
  } catch (err) {
    console.error(" Error al crear cita manual:", err);
    res.status(500).json({ message: "Error al crear la cita", error: err.message });
  }
};



export const obtenerCitas = async (req, res) => {
  console.log("- Obtener Citas: Obteniendo todas las citas por area...");
  try {
    const { area } = req.query;
    let filtro = { clientId: req.user.clientId };
    if (area && area !== "todas" && area !== "recepcionista" && area !== "recepcion") {
      const areasABuscar = [area];
      if (area === "fisioterapia" || area === "fisioterapeuta") {
        areasABuscar.push("fisioterapia", "fisioterapeuta");
      } else if (area === "nutriologa" || area === "nutricion" || area === "nutriología") {
        areasABuscar.push("nutriologa", "nutricion", "nutriología");
      }
      filtro.area = { $in: areasABuscar };
    }
    const citas = await Cita.find(filtro).sort({ fechaCita: 1 });
    res.json(citas);
  } catch (err) {
    console.error(" Error al obtener citas:", err);
    res.status(500).json({ message: "Error al obtener citas" });
  }
};


export const obtenerCitaPorId = async (req, res) => {
  console.log("Obteniendo cita por ID...");
  try {
    const { id } = req.params;
    const cita = await Cita.findOne({ _id: id, clientId: req.user.clientId });
    if (!cita) return res.status(404).json({ message: "Cita no encontrada" });
    res.json(cita);
  } catch (err) {
    console.error(" Error al obtener cita:", err);
    res.status(500).json({ message: "Error al obtener cita" });
  }
};


export const eliminarCita = async (req, res) => {
  console.log("Eliminando cita...");
  try {
    const { id } = req.params;
    const citaEliminada = await Cita.findOneAndDelete({ _id: id, clientId: req.user.clientId });
    if (!citaEliminada) return res.status(404).json({ message: "Cita no encontrada" });
    await Notification.deleteMany({ citaId: citaEliminada._id, clientId: req.user.clientId });
    res.json({ message: "Cita eliminada correctamente" });
  } catch (err) {
    console.error(" Error al eliminar cita:", err);
    res.status(500).json({ message: "Error al eliminar cita" });
  }
};


export const obtenerCitasPorRol = async (req, res) => {
  console.log("Obteniendo citas por rol...");
  try {
    const { rol } = req.params;
    if (!rol) {
      return res.status(400).json({ message: "Debe especificar un rol o área" });
    }

    if (rol === "recepcionista" || rol === "recepcion" || rol === "todas" || rol === "general") {
      const citas = await Cita.find({ clientId: req.user.clientId }).sort({ fechaCita: 1 });
      return res.json(citas);
    }

    const areasABuscar = [rol];
    if (rol === "fisioterapia" || rol === "fisioterapeuta") {
      areasABuscar.push("fisioterapia", "fisioterapeuta");
    } else if (rol === "nutriologa" || rol === "nutricion" || rol === "nutriología") {
      areasABuscar.push("nutriologa", "nutricion", "nutriología");
    }

    const citas = await Cita.find({ area: { $in: areasABuscar }, clientId: req.user.clientId }).sort({ fechaCita: 1 });
    res.json(citas);
  } catch (err) {
    console.error(" Error al obtener citas por rol:", err);
    res.status(500).json({ message: "Error al obtener citas por rol" });
  }
};


export const validarPacientesNoRegistrados = async (req, res) => {
  console.log("Validando pacientes no registrados...");
  try {
    const citas = await Cita.find({ clientId: req.user.clientId });

    if (!citas.length) {
      return res.status(404).json({ message: "No hay citas registradas" });
    }

    console.log("Se esta generando identificadores de pacientes...");
    const identificadoresCitas = citas.map(c =>
      generarIdentificadorPaciente(c.nombres, c.apellidos, c.telefono)
    );

    
    const pacientesExistentes = await Paciente.find({
      identificadorPaciente: { $in: identificadoresCitas },
      clientId: req.user.clientId
    }).select("identificadorPaciente");

    const idsExistentes = new Set(pacientesExistentes.map(p => p.identificadorPaciente));

    const nuevosPacientes = [];

   
    for (const cita of citas) {
      const idPaciente = generarIdentificadorPaciente(cita.nombres, cita.apellidos, cita.telefono);

      if (!idsExistentes.has(idPaciente)) {
        console.log(`Registrando nuevo paciente: ${cita.nombres} ${cita.apellidos}`);
        const nuevoPaciente = new Paciente({
          nombres: cita.nombres,
          apellidoPaterno: cita.apellidoPaterno,
          apellidoMaterno: cita.apellidoMaterno || "",
          apellidos: cita.apellidos,
          edad: cita.edad,
          telefono: cita.telefono,
          identificadorPaciente: idPaciente,
          area: cita.area,
          esNuevo: true, 
          fechaRegistro: new Date(),
          clientId: req.user.clientId
        });

        await nuevoPaciente.save();
        nuevosPacientes.push(nuevoPaciente);
        idsExistentes.add(idPaciente);
      }
    }

    console.log("Se registro correctamente los pacientes nuevos.");

    res.json({
      totalCitas: citas.length,
      pacientesRegistrados: idsExistentes.size,
      pacientesNuevosCreados: nuevosPacientes.length,
      nuevosPacientes
    });
  } catch (err) {
    console.error("Error al validar o registrar pacientes:", err);
    res.status(500).json({ message: "Error al validar o registrar pacientes", error: err.message });
  }
};


export const ObtenerDetallesPaciente = async (req, res) => {
  try {
    const { id } = req.params;
    console.log("Obteniendo detalles del paciente con ID:", id);
    const historial = await Cita.find({ identificadorPaciente: id, clientId: req.user.clientId })
      .sort({ fechaCitaStr: 1, horaCita: 1 });

    let suscripcion = await SuscripcionPaciente.findOne({
      identificadorPaciente: id,
      clientId: req.user.clientId,
      estado: "activo"
    }).sort({ createdAt: -1 }).lean();

    if (!suscripcion) {
      suscripcion = await SuscripcionPaciente.findOne({
        identificadorPaciente: id,
        clientId: req.user.clientId
      }).sort({ createdAt: -1 }).lean();
    }

    return res.status(200).json({
      total: historial.length,
      historial,
      suscripcion: suscripcion || null
    });

  } catch (err) {
    console.error("Error en obtenerHistorialPaciente:", err);
    res.status(500).json({ error: "Error al obtener historial del paciente" });
  }
};

export const actualizarEstadoCita = async (req, res) => {
  console.log("Actualizando estado de cita...");
  try {
    const { id } = req.params;
    const { estado, motivoCancelacion, canceladoPor, forzar } = req.body;
    const citaExistente = await Cita.findOne({ _id: id, clientId: req.user.clientId });
    if (!citaExistente) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }
    if (estado === "Cancelado") {
      const hoursRemaining = getHoursUntilAppointment(citaExistente.fechaCitaStr, citaExistente.horaCita);
      if (hoursRemaining <= 0) {
        return res.status(400).json({ message: "No se pueden cancelar ni modificar citas pasadas." });
      }
      if (hoursRemaining < 24 && !forzar) {
        return res.status(400).json({
          code: "LESS_THAN_24H",
          hoursRemaining: Math.max(0, Math.round(hoursRemaining * 10) / 10),
          message: "Las cancelaciones requieren al menos 24 horas de anticipación respecto a la hora de la cita."
        });
      }
      citaExistente.estado = "Cancelado";
      citaExistente.fechaCancelacion = new Date();
      citaExistente.motivoCancelacion = (motivoCancelacion || "Cancelada desde el sistema").trim();
      citaExistente.canceladoPor = canceladoPor || req.user?.role || "especialista";
      // Cancelación tardía (< 24 hrs): se registra adeudo para cobrarlo en la siguiente cita
      if (hoursRemaining < 24) {
        citaExistente.tieneAdeudo = true;
        citaExistente.adeudoPagado = false;
        citaExistente.adeudoFechaCitaStr = citaExistente.fechaCitaStr;
        citaExistente.adeudoHoraCita = citaExistente.horaCita;
        citaExistente.adeudoHorasAnticipacion = Math.max(0, Math.round(hoursRemaining * 10) / 10);
        citaExistente.fechaPagoAdeudo = null;
      }
      const canceladorNombre = req.user?.name || req.user?.nombre || "Personal de Clínica";
      const canceladorRol = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");
      const canceladoPorDetalle = `${canceladorNombre} (${canceladorRol})`;
      citaExistente.canceladoPor = canceladoPor || canceladoPorDetalle;

      await citaExistente.save();
      await Notification.deleteMany({ citaId: citaExistente._id, clientId: req.user.clientId });

      try {
        const fechaFormateada = String(citaExistente.fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
        const pacienteNombre = `${citaExistente.nombres} ${citaExistente.apellidoPaterno || ""}`.trim();
        const areaLabel = (citaExistente.area === "fisioterapia" || citaExistente.area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";

        await Notification.create({
          title: "Cita Cancelada",
          description: `Cita de ${areaLabel} para ${pacienteNombre} (${fechaFormateada} a las ${citaExistente.horaCita}) ha sido cancelada. Cancelada por: ${canceladoPorDetalle}. Motivo: ${citaExistente.motivoCancelacion}.`,
          area: citaExistente.area === "fisioterapia" || citaExistente.area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
          type: "cancelled_appointment",
          citaId: citaExistente._id,
          especialistaId: citaExistente.especialistaId || null,
          identificadorPaciente: citaExistente.identificadorPaciente,
          clientId: req.user.clientId
        });
      } catch (errNotif) {
        console.error("Error al crear notificación de cancelación:", errNotif);
      }

      return res.json({ message: "Cita cancelada correctamente", cita: citaExistente });
    }
    
    if (!estado) {
      return res.status(400).json({ message: "El campo 'estado' es requerido" });
    }

    const citaActualizada = await Cita.findOneAndUpdate(
      { _id: id, clientId: req.user.clientId },
      { estado },
      { new: true }
    );

    if (!citaActualizada) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }

    if (["Cancelado", "Completado", "Asistió"].includes(estado)) {
      await Notification.deleteMany({ citaId: citaActualizada._id, clientId: req.user.clientId });
    }

    res.json({ message: "Estado de cita actualizado correctamente", cita: citaActualizada });
  } catch (err) {
    console.error("Error al actualizar estado de cita:", err);
    res.status(500).json({ message: "Error al actualizar estado de la cita", error: err.message });
  }
};

export const actualizarCita = async (req, res) => {
  console.log("- Actualizando/Reagendando cita...");
  try {
    const { id } = req.params;
    const { fechaCitaStr, horaCita, area, forzar } = req.body;
    const citaExistente = await Cita.findOne({ _id: id, clientId: req.user.clientId });
    if (!citaExistente) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }
    const hoursRemaining = getHoursUntilAppointment(citaExistente.fechaCitaStr, citaExistente.horaCita);
    if (hoursRemaining <= 0) {
      return res.status(400).json({ message: "No se pueden modificar ni reprogramar citas pasadas." });
    }
    if (citaExistente.estado !== "Cancelado") {
      if (hoursRemaining < 24) {
        return res.status(400).json({
          code: "LESS_THAN_24H",
          hoursRemaining: Math.max(0, Math.round(hoursRemaining * 10) / 10),
          message: "Las citas con menos de 24 horas no pueden reprogramarse directamente. Primero deben cancelarse registrando el cobro / adeudo correspondiente."
        });
      }
    }

    if (!fechaCitaStr || !horaCita) {
      return res.status(400).json({ message: "La fecha y la hora son requeridas" });
    }

    // Validar que el nuevo horario no choque con otra cita activa en ningún perfil/área
    const conflicto = await buscarConflictoHorario({
      clientId: req.user.clientId,
      fechaCitaStr,
      horaCita,
      excludeCitaId: id
    });
    if (conflicto) {
      return res.status(409).json({
        code: "SLOT_OCCUPIED",
        message: formatMensajeConflicto(fechaCitaStr, horaCita, conflicto)
      });
    }

    const fechaCita = new Date(fechaCitaStr);

    const updateFields = {
      fechaCita,
      fechaCitaStr,
      horaCita,
      estado: "Programado",
      fechaAnteriorStr: citaExistente.fechaCitaStr || "",
      horaAnterior: citaExistente.horaCita || "",
      fechaCancelacion: null,
      motivoCancelacion: "",
      canceladoPor: ""
    };
    if (area) {
      updateFields.area = area;
    }

    const citaActualizada = await Cita.findOneAndUpdate(
      { _id: id, clientId: req.user.clientId },
      updateFields,
      { new: true }
    );

    if (!citaActualizada) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }

    await Notification.deleteMany({ citaId: citaActualizada._id, clientId: req.user.clientId });

    try {
      const reprogramadorNombre = req.user?.name || req.user?.nombre || "Personal de Clínica";
      const reprogramadorRol = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");
      const reprogramadoPor = `${reprogramadorNombre} (${reprogramadorRol})`;
      const fechaFmt = String(citaActualizada.fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
      const areaLabel = (citaActualizada.area === "fisioterapia" || citaActualizada.area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";
      const pacienteNombre = `${citaActualizada.nombres} ${citaActualizada.apellidoPaterno || ""}`.trim();

      await Notification.create({
        title: "Cita Reprogramada",
        description: `Cita de ${areaLabel} para ${pacienteNombre} reprogramada para el ${fechaFmt} a las ${citaActualizada.horaCita}. Reprogramada por: ${reprogramadoPor}.`,
        area: citaActualizada.area === "fisioterapia" || citaActualizada.area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
        type: "new_appointment",
        citaId: citaActualizada._id,
        especialistaId: citaActualizada.especialistaId || null,
        identificadorPaciente: citaActualizada.identificadorPaciente,
        clientId: req.user.clientId
      });
    } catch (eReprog) {
      console.error("Error al crear notificación de reprogramación:", eReprog);
    }

    res.json({ message: "Cita reprogramada correctamente", cita: citaActualizada });
  } catch (err) {
    console.error("Error al actualizar cita:", err);
    res.status(500).json({ message: "Error al actualizar la cita", error: err.message });
  }
};

export const crearCitaManualCompleta = async (req, res) => {
  console.log("- Crear cita manual completa...");
  try {
    let { identificadorPaciente, nombres, apellidoPaterno, apellidoMaterno, edad, telefono, email, fechaCitaStr, horaCita, area, especialistaId, especialistaNombre, citasProgramadas } = req.body;

    // Determinar la lista de citas a programar (soporta múltiples fechas o una sola)
    let listaCitas = [];
    if (Array.isArray(citasProgramadas) && citasProgramadas.length > 0) {
      listaCitas = citasProgramadas.filter(c => c && c.fechaCitaStr && c.horaCita);
    } else if (fechaCitaStr && horaCita) {
      listaCitas = [{ fechaCitaStr, horaCita }];
    }

    if (listaCitas.length === 0 || !area) {
      return res.status(400).json({ message: "La fecha, hora y área de la cita son obligatorios" });
    }

    // Validar duplicados dentro de la misma solicitud y traslapes con cualquier perfil/área de la clínica
    const slotsSolicitados = new Set();
    for (const item of listaCitas) {
      const fechaNorm = String(item.fechaCitaStr).substring(0, 10);
      const horaNorm = normalizeHourStr(item.horaCita);
      const slotKey = `${fechaNorm}|${horaNorm}`;
      if (slotsSolicitados.has(slotKey)) {
        const fechaFmt = fechaNorm.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
        return res.status(409).json({
          code: "DUPLICATE_SLOT",
          message: `Seleccionaste dos veces el horario ${item.horaCita} del ${fechaFmt}.`
        });
      }
      slotsSolicitados.add(slotKey);

      const conflicto = await buscarConflictoHorario({
        clientId: req.user.clientId,
        fechaCitaStr: fechaNorm,
        horaCita: item.horaCita
      });
      if (conflicto) {
        return res.status(409).json({
          code: "SLOT_OCCUPIED",
          message: formatMensajeConflicto(fechaNorm, item.horaCita, conflicto)
        });
      }
    }

    let esNuevoPaciente = true;
    let pacienteExiste = null;

    // Si se pasa un ID directo, buscar primero por ID y clínica
    if (identificadorPaciente) {
      pacienteExiste = await Paciente.findOne({ identificadorPaciente, clientId: req.user.clientId });
      if (pacienteExiste) {
        esNuevoPaciente = false;
        console.log(`Paciente existente encontrado por ID: ${identificadorPaciente}`);
      }
    }

    // Si no se encontró por ID, pero tenemos datos relevantes, buscar por nombres/teléfono
    const tieneNombres = nombres && nombres.trim() !== "";
    const tieneApellido = apellidoPaterno && apellidoPaterno.trim() !== "";
    const tieneTelefono = telefono && telefono.trim() !== "";
    const tieneDatosRelevantes = tieneNombres && tieneApellido && tieneTelefono;

    if (esNuevoPaciente && tieneDatosRelevantes) {
      // 1. Verificar si el paciente ya existe en la base de datos de esta clínica
      const cleanEmail = email ? email.trim().toLowerCase() : "";
      if (cleanEmail !== "") {
        pacienteExiste = await Paciente.findOne({
          clientId: req.user.clientId,
          $or: [
            {
              nombres: { $regex: new RegExp(`^${escapeRegex(nombres.trim())}$`, "i") },
              apellidoPaterno: { $regex: new RegExp(`^${escapeRegex(apellidoPaterno.trim())}$`, "i") },
              apellidoMaterno: { $regex: new RegExp(`^${escapeRegex((apellidoMaterno || "").trim())}$`, "i") },
              telefono: telefono.trim()
            },
            {
              email: cleanEmail
            }
          ]
        });
      } else {
        pacienteExiste = await Paciente.findOne({
          clientId: req.user.clientId,
          nombres: { $regex: new RegExp(`^${escapeRegex(nombres.trim())}$`, "i") },
          apellidoPaterno: { $regex: new RegExp(`^${escapeRegex(apellidoPaterno.trim())}$`, "i") },
          apellidoMaterno: { $regex: new RegExp(`^${escapeRegex((apellidoMaterno || "").trim())}$`, "i") },
          telefono: telefono.trim()
        });
      }

      if (pacienteExiste) {
        identificadorPaciente = pacienteExiste.identificadorPaciente;
        esNuevoPaciente = false;
        console.log(`Paciente existente encontrado por coincidencia de datos: ID ${identificadorPaciente}`);
      } else {
        // Generar identificador normal (12-char hex)
        identificadorPaciente = crypto.randomBytes(6).toString("hex");
        console.log(`Paciente nuevo con datos completos. ID: ${identificadorPaciente}`);
      }
    } else if (esNuevoPaciente) {
      // Si faltan datos relevantes y no existe por ID:
      // Asignar placeholders para cumplir las validaciones del esquema
      nombres = nombres && nombres.trim() !== "" ? nombres.trim() : "Paciente Manual Incompleto";
      apellidoPaterno = apellidoPaterno && apellidoPaterno.trim() !== "" ? apellidoPaterno.trim() : "Sin Apellido";
      apellidoMaterno = apellidoMaterno || "";
      edad = edad ? Number(edad) : 0;
      
      // Asignar un número de teléfono diferente para distinguir que faltan datos
      telefono = telefono && telefono.trim() !== "" ? telefono.trim() : `000-${Math.floor(100000 + Math.random() * 900000)}`;
      email = email ? email.trim().toLowerCase() : "";

      // Asignar un identificador de paciente diferente (prefijo INC-)
      identificadorPaciente = `INC-${Math.floor(100000 + Math.random() * 900000)}`;
      console.log(`Paciente incompleto. Generando ID de control: ${identificadorPaciente} y Teléfono: ${telefono}`);
    }

    // 2. Si es un nuevo expediente (ya sea completo o incompleto), crearlo
    if (esNuevoPaciente) {
      pacienteExiste = await Paciente.create({
        nombres,
        apellidoPaterno,
        apellidoMaterno: apellidoMaterno || "",
        edad: edad || 0,
        telefono,
        email: email || "",
        identificadorPaciente,
        area,
        esNuevo: true,
        fechaRegistro: new Date(),
        clientId: req.user.clientId
      });
      console.log("Paciente creado automáticamente desde cita manual.");
    } else {
      // Si el paciente ya existe, nos aseguramos de usar sus datos guardados para la cita
      nombres = pacienteExiste.nombres;
      apellidoPaterno = pacienteExiste.apellidoPaterno;
      apellidoMaterno = pacienteExiste.apellidoMaterno;
      edad = pacienteExiste.edad;
      telefono = pacienteExiste.telefono;
      email = pacienteExiste.email;
    }

    // 3. Resolver especialista real y crear la(s) cita(s) programada(s)
    const espResuelto = await resolverEspecialistaCita({
      clientId: req.user.clientId,
      area,
      especialistaId,
      especialistaNombre,
      reqUser: req.user
    });

    const nuevasCitas = [];
    for (const item of listaCitas) {
      const fechaCita = new Date(item.fechaCitaStr);
      const nuevaCita = new Cita({
        nombres,
        apellidoPaterno,
        apellidoMaterno: apellidoMaterno || "",
        edad: edad || 0,
        telefono,
        email: email || "",
        fechaCita,
        fechaCitaStr: item.fechaCitaStr,
        horaCita: item.horaCita,
        area,
        especialistaId: espResuelto.especialistaId,
        especialistaNombre: espResuelto.especialistaNombre,
        identificadorPaciente,
        esNuevoPaciente,
        clientId: req.user.clientId
      });

      await nuevaCita.save();
      nuevasCitas.push(nuevaCita);
    }

    try {
      const creadorNombre = req.user?.name || req.user?.nombre || "Personal de Clínica";
      const creadorRol = req.user?.role === "recepcionista" ? "Recepción" : (req.user?.role || "Personal");
      const agendadaPor = `${creadorNombre} (${creadorRol})`;
      const areaLabel = (area === "fisioterapia" || area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";

      for (const citaCreada of nuevasCitas) {
        const fechaFmt = String(citaCreada.fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
        const espTexto = citaCreada.especialistaNombre ? ` Especialista: ${citaCreada.especialistaNombre}.` : "";
        await Notification.create({
          title: "Nueva Cita Agendada",
          description: `Cita de ${areaLabel} para ${nombres} ${apellidoPaterno || ""} agendada para el ${fechaFmt} a las ${citaCreada.horaCita}.${espTexto} Agendada por: ${agendadaPor}.`,
          area: area === "fisioterapia" || area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
          type: "new_appointment",
          citaId: citaCreada._id,
          especialistaId: citaCreada.especialistaId || null,
          identificadorPaciente: citaCreada.identificadorPaciente,
          clientId: req.user.clientId
        });
      }
    } catch (eNotif) {
      console.error("Error al crear notificaciones en crearCitaManualCompleta:", eNotif);
    }

    const mensajeExito = nuevasCitas.length > 1
      ? `Se agendaron ${nuevasCitas.length} citas con éxito para ${nombres}.`
      : (esNuevoPaciente ? "Cita y expediente creados correctamente" : "Cita creada para paciente existente");

    res.status(201).json({
      message: mensajeExito,
      citas: nuevasCitas,
      cita: nuevasCitas[0],
      totalCitas: nuevasCitas.length,
      pacienteNuevo: esNuevoPaciente,
      datosIncompletos: !tieneDatosRelevantes
    });
  } catch (error) {
    console.error("Error al crear cita manual completa:", error);
    res.status(500).json({ message: "Error al crear la cita manual", error: error.message });
  }
};

export const consultarCitasPublicas = async (req, res) => {
  try {
    const { telefono, clientId } = req.query;
    if (!telefono || !clientId) {
      return res.status(400).json({ message: "Teléfono y clínica son requeridos" });
    }
    const cleanPhone = String(telefono).replace(/\D/g, "");
    const citas = await Cita.find({
      clientId,
      telefono: cleanPhone
    }).sort({ fechaCitaStr: -1, horaCita: 1 });

    const resultado = citas.map((c) => {
      const hoursRemaining = getHoursUntilAppointment(c.fechaCitaStr, c.horaCita);
      // Minimizar exposición de datos personales en consulta pública (sin email, edad ni identificador de expediente)
      const inicialApellido = c.apellidoPaterno ? `${c.apellidoPaterno.charAt(0)}.` : "";
      return {
        _id: c._id,
        nombres: c.nombres,
        apellidos: inicialApellido,
        fechaCitaStr: c.fechaCitaStr,
        horaCita: c.horaCita,
        area: c.area,
        estado: c.estado,
        hoursRemaining: Math.round(hoursRemaining * 10) / 10,
        canModify: hoursRemaining >= 24 && c.estado === "Programado"
      };
    });

    res.json({ citas: resultado });
  } catch (err) {
    console.error("Error al consultar citas públicas:", err);
    res.status(500).json({ message: "Error al consultar citas", error: err.message });
  }
};

export const cancelarCitaPublica = async (req, res) => {
  try {
    const { id } = req.params;
    const { telefono, clientId, motivoCancelacion } = req.body;
    if (!telefono || !clientId) {
      return res.status(400).json({ message: "Teléfono y clínica son requeridos para cancelar" });
    }
    const cleanPhone = String(telefono).replace(/\D/g, "");
    const cita = await Cita.findOne({ _id: id, clientId, telefono: cleanPhone });
    if (!cita) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }
    if (cita.estado === "Cancelado") {
      return res.status(400).json({ message: "Esta cita ya se encuentra cancelada" });
    }

    const hoursRemaining = getHoursUntilAppointment(cita.fechaCitaStr, cita.horaCita);
    if (hoursRemaining < 24) {
      return res.status(400).json({
        code: "LESS_THAN_24H",
        hoursRemaining: Math.max(0, Math.round(hoursRemaining * 10) / 10),
        message: "Las cancelaciones requieren al menos 24 horas de anticipación respecto a la fecha y hora de tu cita."
      });
    }

    cita.estado = "Cancelado";
    cita.fechaCancelacion = new Date();
    cita.motivoCancelacion = (motivoCancelacion || "Cancelada por el paciente desde el portal público").trim();
    cita.canceladoPor = "paciente";
    await cita.save();

    await Notification.deleteMany({ citaId: cita._id, clientId });

    try {
      const fechaFormateada = String(cita.fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
      const areaLabel = (cita.area === "fisioterapia" || cita.area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";
      const pacienteNombre = `${cita.nombres} ${cita.apellidoPaterno || ""}`.trim();

      await Notification.create({
        title: "Cita Cancelada por Paciente",
        description: `Cita de ${areaLabel} para ${pacienteNombre} (${fechaFormateada} a las ${cita.horaCita}) cancelada. Cancelada por: Paciente (Portal Web). Motivo: ${cita.motivoCancelacion}.`,
        area: cita.area === "fisioterapia" || cita.area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
        type: "cancelled_appointment",
        citaId: cita._id,
        especialistaId: cita.especialistaId || null,
        identificadorPaciente: cita.identificadorPaciente,
        clientId
      });
    } catch (e) {
      console.error("Error al crear notificación de cancelación:", e);
    }

    res.json({ message: "Cita cancelada exitosamente", cita });
  } catch (err) {
    console.error("Error al cancelar cita pública:", err);
    res.status(500).json({ message: "Error al cancelar la cita", error: err.message });
  }
};

export const reagendarCitaPublica = async (req, res) => {
  try {
    const { id } = req.params;
    const { telefono, clientId, fechaCitaStr, horaCita } = req.body;
    if (!telefono || !clientId || !fechaCitaStr || !horaCita) {
      return res.status(400).json({ message: "Todos los datos son requeridos para reprogramar" });
    }
    const cleanPhone = String(telefono).replace(/\D/g, "");
    const cita = await Cita.findOne({ _id: id, clientId, telefono: cleanPhone });
    if (!cita) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }

    if (cita.estado !== "Cancelado") {
      const hoursRemaining = getHoursUntilAppointment(cita.fechaCitaStr, cita.horaCita);
      if (hoursRemaining < 24) {
        return res.status(400).json({
          code: "LESS_THAN_24H",
          hoursRemaining: Math.max(0, Math.round(hoursRemaining * 10) / 10),
          message: "Las reprogramaciones requieren al menos 24 horas de anticipación respecto a la hora original de tu cita."
        });
      }
    }

    // Validar que el nuevo horario no esté ocupado en ningún perfil/área de la clínica
    const conflicto = await buscarConflictoHorario({
      clientId,
      fechaCitaStr,
      horaCita,
      excludeCitaId: cita._id
    });
    if (conflicto) {
      return res.status(409).json({
        code: "SLOT_OCCUPIED",
        message: formatMensajeConflicto(fechaCitaStr, horaCita, conflicto)
      });
    }

    const fechaAnterior = cita.fechaCitaStr;
    const horaAnterior = cita.horaCita;

    cita.fechaAnteriorStr = fechaAnterior;
    cita.horaAnterior = horaAnterior;
    cita.fechaCita = new Date(fechaCitaStr);
    cita.fechaCitaStr = fechaCitaStr;
    cita.horaCita = horaCita;
    cita.estado = "Programado";
    cita.fechaCancelacion = null;
    cita.motivoCancelacion = "";
    cita.canceladoPor = "";
    await cita.save();

    await Notification.deleteMany({ citaId: cita._id, clientId });

    try {
      const fechaNuevaFmt = String(fechaCitaStr).replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");
      const areaLabel = (cita.area === "fisioterapia" || cita.area === "fisioterapeuta") ? "Fisioterapia" : "Nutrición";
      const pacienteNombre = `${cita.nombres} ${cita.apellidoPaterno || ""}`.trim();

      await Notification.create({
        title: "Cita Reprogramada (Pública)",
        description: `Cita de ${areaLabel} para ${pacienteNombre} reprogramada para el ${fechaNuevaFmt} a las ${horaCita}. Reprogramada por: Paciente (Portal Web).`,
        area: cita.area === "fisioterapia" || cita.area === "fisioterapeuta" ? "fisioterapeuta" : "nutriologa",
        type: "new_appointment",
        citaId: cita._id,
        especialistaId: cita.especialistaId || null,
        identificadorPaciente: cita.identificadorPaciente,
        clientId
      });
    } catch (e) {
      console.error("Error al crear notificación de reagendado:", e);
    }

    res.json({ message: "Cita reprogramada exitosamente", cita });
  } catch (err) {
    console.error("Error al reagendar cita pública:", err);
    res.status(500).json({ message: "Error al reprogramar la cita", error: err.message });
  }
};


// Marca como cobrado el adeudo generado por una cancelación tardía (< 24 hrs)
export const marcarAdeudoPagado = async (req, res) => {
  try {
    const { id } = req.params;
    const cita = await Cita.findOne({ _id: id, clientId: req.user.clientId });
    if (!cita) {
      return res.status(404).json({ message: "Cita no encontrada" });
    }
    if (!cita.tieneAdeudo) {
      return res.status(400).json({ message: "Esta cita no tiene un adeudo registrado" });
    }
    if (cita.adeudoPagado) {
      return res.status(400).json({ message: "El adeudo de esta cita ya fue cobrado" });
    }

    cita.adeudoPagado = true;
    cita.fechaPagoAdeudo = new Date();
    await cita.save();

    res.json({ message: "Adeudo marcado como cobrado", cita });
  } catch (err) {
    console.error("Error al marcar adeudo como pagado:", err);
    res.status(500).json({ message: "Error al registrar el cobro del adeudo", error: err.message });
  }
};