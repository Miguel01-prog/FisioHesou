import Paciente from "../models/pacientes.model.js";
import HistorialPacientes from "../models/historial-pacientes.model.js";
import Nota from "../models/notas.model.js";
import Cita from "../models/cita.model.js";

const TZ = "America/Mexico_City";

export const isNotaValida = (n) => {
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

const getNowMexicoParts = () => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date());

  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return {
    hoyStr: `${map.year}-${map.month}-${map.day}`,
    currentMinutes: (parseInt(map.hour, 10) % 24) * 60 + parseInt(map.minute, 10)
  };
};

const dateToMexicoISODate = (dateVal) => {
  if (!dateVal) return "";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(d);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
};

const parseHourToMinutes = (horaStr) => {
  if (!horaStr) return 0;
  const match = String(horaStr).match(/(\d{1,2}):(\d{2})/);
  if (!match) return 0;
  let h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  const upper = String(horaStr).toUpperCase();
  if (upper.includes("PM") && h < 12) h += 12;
  if (upper.includes("AM") && h === 12) h = 0;
  return h * 60 + m;
};

export const formatFechaDDMMYYYY = (isoStr) => {
  if (!isoStr || typeof isoStr !== "string") return "";
  const parts = isoStr.substring(0, 10).split("-");
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

/**
 * Obtiene pacientes de Fisioterapia con Nota SOAP pendiente:
 * 1) Primera consulta: cuenta con historial clínico pero 0 notas SOAP válidas.
 * 2) Sesión de seguimiento: tuvo su última cita atendida/transcurrida (no cancelada ni inasistencia)
 *    sin ninguna nota SOAP válida creada en o después de la fecha de esa cita.
 */
export const getFisioPacientesPendientesSOAP = async (clientMatch) => {
  const areasFisio = ["fisioterapia", "fisioterapeuta"];
  const { hoyStr, currentMinutes } = getNowMexicoParts();

  const [pacientes, historiales, notas, citas] = await Promise.all([
    Paciente.find(
      { ...clientMatch, area: { $in: areasFisio } },
      { identificadorPaciente: 1, nombres: 1, apellidoPaterno: 1, apellidoMaterno: 1, apellidos: 1, telefono: 1, edad: 1, area: 1, fechaRegistro: 1 }
    ).sort({ fechaRegistro: -1 }).lean(),
    HistorialPacientes.find(clientMatch, { identificadorPaciente: 1 }).lean(),
    Nota.find(clientMatch, { identificadorPaciente: 1, contenidoNota: 1, S: 1, O: 1, A: 1, P: 1, fechaNota: 1, createdAt: 1 }).lean(),
    Cita.find(
      {
        ...clientMatch,
        area: { $in: areasFisio },
        estado: { $nin: ["Cancelado", "No asistió"] }
      },
      { identificadorPaciente: 1, fechaCitaStr: 1, horaCita: 1, estado: 1 }
    ).lean()
  ]);

  const historialesSet = new Set(
    historiales
      .map((h) => h.identificadorPaciente)
      .filter((id) => id && String(id).trim() !== "")
      .map((id) => String(id).trim())
  );

  // Mapa: identificadorPaciente -> última fecha (YYYY-MM-DD) de nota SOAP válida
  const ultimaNotaFechaMap = new Map();
  for (const n of notas) {
    if (!n.identificadorPaciente || !isNotaValida(n)) continue;
    const idStr = String(n.identificadorPaciente).trim();
    const fechaNotaStr = dateToMexicoISODate(n.fechaNota || n.createdAt);
    const prev = ultimaNotaFechaMap.get(idStr) || "";
    if (fechaNotaStr >= prev) {
      ultimaNotaFechaMap.set(idStr, fechaNotaStr);
    }
  }

  // Mapa: identificadorPaciente -> última cita atendida o ya transcurrida
  const ultimaCitaAtendidaMap = new Map();
  for (const c of citas) {
    if (!c.identificadorPaciente || !c.fechaCitaStr) continue;
    const idStr = String(c.identificadorPaciente).trim();
    const fechaStr = String(c.fechaCitaStr).substring(0, 10);
    const estadoLower = String(c.estado || "").toLowerCase();
    const esCompletada = estadoLower === "completado" || estadoLower === "asistió" || estadoLower === "asistio";
    const yaPaso =
      fechaStr < hoyStr ||
      (fechaStr === hoyStr && currentMinutes >= parseHourToMinutes(c.horaCita));

    if (!esCompletada && !yaPaso) continue;

    const prev = ultimaCitaAtendidaMap.get(idStr);
    if (
      !prev ||
      fechaStr > prev.fechaCitaStr ||
      (fechaStr === prev.fechaCitaStr && parseHourToMinutes(c.horaCita) > parseHourToMinutes(prev.horaCita))
    ) {
      ultimaCitaAtendidaMap.set(idStr, {
        fechaCitaStr: fechaStr,
        horaCita: c.horaCita || "",
        estado: c.estado || ""
      });
    }
  }

  const pendientes = [];

  for (const pac of pacientes) {
    if (!pac.identificadorPaciente) continue;
    const idStr = String(pac.identificadorPaciente).trim();
    const tieneHistorial = historialesSet.has(idStr);
    const ultimaNotaFechaStr = ultimaNotaFechaMap.get(idStr) || "";
    const tieneAlgunaNota = Boolean(ultimaNotaFechaStr);
    const ultimaCita = ultimaCitaAtendidaMap.get(idStr) || null;

    // Caso 1: Tiene historial clínico pero 0 notas SOAP válidas
    if (tieneHistorial && !tieneAlgunaNota) {
      pendientes.push({
        ...pac,
        motivoPendiente: "primera_nota",
        ultimaCitaFechaStr: ultimaCita?.fechaCitaStr || "",
        ultimaCitaHora: ultimaCita?.horaCita || ""
      });
      continue;
    }

    // Caso 2: Sesión de seguimiento -> tuvo última cita atendida/transcurrida después de su última nota SOAP
    if (ultimaCita && (tieneHistorial || String(ultimaCita.estado || "").toLowerCase() === "completado")) {
      if (!ultimaNotaFechaStr || ultimaCita.fechaCitaStr > ultimaNotaFechaStr) {
        pendientes.push({
          ...pac,
          motivoPendiente: "seguimiento",
          ultimaCitaFechaStr: ultimaCita.fechaCitaStr,
          ultimaCitaHora: ultimaCita.horaCita
        });
      }
    }
  }

  // Ordenar: primero los de última cita más reciente
  pendientes.sort((a, b) => (b.ultimaCitaFechaStr || "").localeCompare(a.ultimaCitaFechaStr || ""));

  return pendientes;
};
