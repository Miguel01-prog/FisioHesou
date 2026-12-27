import Horarios from "../models/horarios.model.js";
import Cita from "../models/cita.model.js";
import User from "../models/user.model.js";
import { getJwtSecret } from "../libs/auth.middleware.js";

// Convierte "YYYY-MM-DD" en Date sin errores de zona horaria
const toDate = (fechaStr) => new Date(fechaStr + "T00:00:00.000Z");

// Normaliza cualquier formato de hora (ej. "8:00", "08:00", "3:00 PM") a "HH:MM" (24h)
const normalizeHour = (horaStr = "") => {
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
};

const normalizeAreaKey = (areaStr = "") => {
  const lower = String(areaStr || "").toLowerCase();
  if (lower.includes("nutri")) return "nutricion";
  if (lower.includes("fisio")) return "fisioterapia";
  return lower;
};

// Helper para determinar si una cita ya transcurrió según la hora local (America/Mexico_City)
const hasAppointmentPassed = (fechaCitaStr, horaCita) => {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(now);

  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }
  const hoyStr = `${map.year}-${map.month}-${map.day}`;
  const currentMinutes = (parseInt(map.hour, 10) % 24) * 60 + parseInt(map.minute, 10);

  if (fechaCitaStr < hoyStr) return true;
  if (fechaCitaStr > hoyStr) return false;

  if (!horaCita) return false;
  const match = horaCita.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return false;

  let apptHour = parseInt(match[1], 10);
  const apptMin = parseInt(match[2], 10);
  const upper = horaCita.toUpperCase();
  if (upper.includes("PM") && apptHour < 12) apptHour += 12;
  if (upper.includes("AM") && apptHour === 12) apptHour = 0;

  const apptMinutes = apptHour * 60 + apptMin;
  return currentMinutes >= apptMinutes;
};

// ---- Crear o actualizar bloqueos manuales (días y horas) ----
export const crearOBloquear = async (req, res) => {
  const { area } = req.params;
  const { blockedDates = [], blockedHours = {}, blockedNotes = {} } = req.body;

  if (!Array.isArray(blockedDates)) {
    return res.status(400).json({ error: "blockedDates debe ser un arreglo" });
  }

  try {
    const results = [];

    for (const fechaStr of blockedDates) {
      if (typeof fechaStr !== "string") continue;
      const fecha = toDate(fechaStr);

      const horas = Array.isArray(blockedHours[fechaStr]) ? blockedHours[fechaStr] : [];
      const note = typeof blockedNotes[fechaStr] === "string" ? blockedNotes[fechaStr] : "";

      const bloqueo = await Horarios.findOneAndUpdate(
        { area, fechaStr, clientId: req.user.clientId },
        { area, fecha, fechaStr, blockedHours: horas, note, clientId: req.user.clientId },
        { new: true, upsert: true, setDefaultsOnInsert: true }
      );

      results.push(bloqueo);
    }

    await Horarios.deleteMany({
      area,
      fechaStr: { $nin: blockedDates },
      clientId: req.user.clientId
    });

    const actualizado = await Horarios.find({ area, clientId: req.user.clientId });
    res.status(200).json(actualizado);
  } catch (e) {
    console.error("Error al guardar bloqueos:", e);
    res.status(500).json({ error: e.message });
  }
};

export const obtenerBloqueos = async (req, res) => {
  const { area } = req.params;
  let clientId = req.user?.clientId || null;
  let isAuthenticated = Boolean(req.user);

  if (!isAuthenticated) {
    try {
      const authHeader = req.headers.authorization;
      const token =
        (authHeader && authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null) ||
        req.cookies?.token;
      if (token) {
        const jwt = (await import("jsonwebtoken")).default;
        const decoded = jwt.verify(token, getJwtSecret());
        if (decoded?.clientId) {
          clientId = decoded.clientId;
          isAuthenticated = true;
        }
      }
    } catch (err) {
      // Token inválido o ausente: tratar como consulta pública
    }
  }

  if (!clientId) {
    clientId = req.query.clientId;
  }

  if (!clientId) {
    return res.status(400).json({ error: "clientId es requerido para esta consulta" });
  }

  const areasABuscar = [area];
  if (area === "fisioterapia" || area === "fisioterapeuta") {
    areasABuscar.push("fisioterapia", "fisioterapeuta");
  } else if (area === "nutriologa" || area === "nutricion" || area === "nutriología") {
    areasABuscar.push("nutriologa", "nutricion", "nutriología");
  } else if (area === "todas" || area === "all" || area === "recepcionista" || area === "recepcion") {
    areasABuscar.push("fisioterapia", "fisioterapeuta", "nutriologa", "nutricion", "nutriología");
  }

  try {
    // 1️⃣ Bloqueos manuales (admin) - fusionar si existen múltiples registros/alias para el mismo día
    const bloqueos = await Horarios.find({ area: { $in: areasABuscar }, clientId });
    const blockedHoursAdmin = {};
    const blockedNotesAdmin = {};
    const blockedDatesAdminSet = new Set();

    bloqueos.forEach((b) => {
      if (!b.fechaStr) return;
      const existingHours = blockedHoursAdmin[b.fechaStr] || [];
      const mergedHours = [...new Set([...existingHours, ...(b.blockedHours || [])])];
      blockedHoursAdmin[b.fechaStr] = mergedHours;

      const noteStr = (b.note || "").trim();
      if (noteStr) {
        if (!blockedNotesAdmin[b.fechaStr]) {
          blockedNotesAdmin[b.fechaStr] = noteStr;
        } else if (!blockedNotesAdmin[b.fechaStr].includes(noteStr)) {
          blockedNotesAdmin[b.fechaStr] = `${blockedNotesAdmin[b.fechaStr]} / ${noteStr}`;
        }
      } else if (blockedNotesAdmin[b.fechaStr] === undefined) {
        blockedNotesAdmin[b.fechaStr] = "";
      }

      blockedDatesAdminSet.add(b.fechaStr);
    });

    const blockedDatesAdmin = Array.from(blockedDatesAdminSet);

    // 2️⃣ Bloqueos por citas de pacientes en TODA la clínica (sin traslapes entre perfiles/áreas)
    // Si Nutrición o cualquier otro perfil ya tiene una hora agendada, ningún otro perfil puede agendarla.
    const [citas, clinicUsers] = await Promise.all([
      Cita.find({
        estado: { $ne: "Cancelado" },
        clientId
      }).select("fechaCitaStr horaCita area especialistaId especialistaNombre").lean(),
      User.find({ clientId }).select("_id name role ocultarEnAgenda").lean()
    ]);

    const userById = new Map();
    const nonSpecialistNames = new Set();
    const specialistsByArea = { fisioterapia: [], nutricion: [] };

    clinicUsers.forEach((u) => {
      userById.set(String(u._id), u);
      const roleLower = String(u.role || "").toLowerCase();
      const nameClean = (u.name || "").trim();
      if (roleLower === "fisioterapeuta") {
        if (nameClean && !u.ocultarEnAgenda) specialistsByArea.fisioterapia.push(u);
      } else if (roleLower === "nutriologa") {
        if (nameClean && !u.ocultarEnAgenda) specialistsByArea.nutricion.push(u);
      } else if (nameClean) {
        nonSpecialistNames.add(nameClean.toLowerCase());
      }
    });

    const isValidSpecialistName = (name = "") => {
      const clean = String(name || "").trim();
      if (!clean) return false;
      const lower = clean.toLowerCase();
      if (nonSpecialistNames.has(lower)) return false;
      if (/^(admin|recepci[oó]n)/i.test(clean)) return false;
      return true;
    };

    // Determinar especialista principal por área (para citas históricas sin especialistaNombre o guardadas con usuario de recepción/admin)
    const nameCountsByArea = { fisioterapia: new Map(), nutricion: new Map() };
    citas.forEach((c) => {
      const aKey = normalizeAreaKey(c.area);
      if (!nameCountsByArea[aKey]) return;
      const espUser = c.especialistaId ? userById.get(String(c.especialistaId)) : null;
      const espRole = String(espUser?.role || "").toLowerCase();
      const cand = (espUser && (espRole === "fisioterapeuta" || espRole === "nutriologa"))
        ? (espUser.name || "").trim()
        : (c.especialistaNombre || "").trim();
      if (isValidSpecialistName(cand)) {
        nameCountsByArea[aKey].set(cand, (nameCountsByArea[aKey].get(cand) || 0) + 1);
      }
    });

    const getDefaultSpecialistName = (areaKey) => {
      const counts = nameCountsByArea[areaKey];
      if (counts && counts.size > 0) {
        let bestName = "";
        let bestCount = -1;
        for (const [name, count] of counts.entries()) {
          if (count > bestCount) {
            bestCount = count;
            bestName = name;
          }
        }
        if (bestName) return bestName;
      }
      const list = specialistsByArea[areaKey] || [];
      if (list.length > 0) {
        return (list[list.length - 1].name || "").trim();
      }
      return "";
    };

    const defaultSpecialistByArea = {
      fisioterapia: getDefaultSpecialistName("fisioterapia"),
      nutricion: getDefaultSpecialistName("nutricion")
    };

    const resolveEspecialistaNombre = (cita, areaKey) => {
      if (cita.especialistaId) {
        const espUser = userById.get(String(cita.especialistaId));
        const espRole = String(espUser?.role || "").toLowerCase();
        if (espUser && (espRole === "fisioterapeuta" || espRole === "nutriologa") && (espUser.name || "").trim()) {
          return espUser.name.trim();
        }
      }
      if (isValidSpecialistName(cita.especialistaNombre)) {
        return String(cita.especialistaNombre).trim();
      }
      return defaultSpecialistByArea[areaKey] || "";
    };

    const blockedHoursCitasMap = {};
    const occupiedSlotsByDate = {};
    const blockedDatesPacienteSet = new Set();

    citas.forEach((cita) => {
      const fecha = cita.fechaCitaStr;
      const horaNorm = normalizeHour(cita.horaCita);
      if (!fecha || !horaNorm) return;

      const areaKey = normalizeAreaKey(cita.area);
      const especialistaNombre = resolveEspecialistaNombre(cita, areaKey);

      if (!occupiedSlotsByDate[fecha]) occupiedSlotsByDate[fecha] = [];
      const alreadyRegistered = occupiedSlotsByDate[fecha].some(
        (slot) => slot.hora === horaNorm && slot.area === areaKey
      );
      if (!alreadyRegistered) {
        occupiedSlotsByDate[fecha].push({
          hora: horaNorm,
          area: areaKey,
          especialistaNombre
        });
      }

      if (!hasAppointmentPassed(fecha, horaNorm)) {
        if (!blockedHoursCitasMap[fecha]) blockedHoursCitasMap[fecha] = new Set();
        blockedHoursCitasMap[fecha].add(horaNorm);
        blockedDatesPacienteSet.add(fecha);
      }
    });

    const blockedHoursCitas = {};
    Object.keys(blockedHoursCitasMap).forEach((fecha) => {
      blockedHoursCitas[fecha] = Array.from(blockedHoursCitasMap[fecha]).sort();
    });

    const blockedDatesPacienteUnique = Array.from(blockedDatesPacienteSet);

    const responsePayload = {
      blockedDatesAdmin,
      blockedHoursAdmin,
      blockedNotesAdmin,
      blockedDatesPaciente: blockedDatesPacienteUnique,
      blockedHoursCitas,
    };

    // Solo devolver el detalle con nombres de especialistas a usuarios autenticados de la clínica
    if (isAuthenticated) {
      responsePayload.occupiedSlotsByDate = occupiedSlotsByDate;
    }

    res.status(200).json(responsePayload);
  } catch (e) {
    console.error("Error al obtener bloqueos:", e);
    res.status(500).json({ error: e.message });
  }
};