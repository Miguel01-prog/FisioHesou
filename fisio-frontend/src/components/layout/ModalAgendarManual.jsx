import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import api from "../../api.js";
import { showSuccess, showError } from "../../utils/alerts.js";
import { FiCalendar, FiClock, FiPlusCircle, FiUsers, FiUserPlus, FiSearch, FiCheckCircle, FiX, FiUser } from "react-icons/fi";
import { FaExclamationTriangle } from "react-icons/fa";
import LoadingSpinner from "./LoadingSpinner.jsx";
import { getUsuarioRol, isHourPassed, toLocalISODate } from "../../utils/utils.js";

const normalizeAreaValue = (rawArea = "") => {
  const lower = String(rawArea || "").toLowerCase();
  if (lower.includes("nutri")) return "nutriologa";
  return "fisioterapia";
};

const isHourMatch = (list = [], targetHour) => {
  if (!Array.isArray(list) || !targetHour) return false;
  const targetClean = String(targetHour).trim();
  const targetHourNum = parseInt(targetClean.split(":")[0], 10);
  const targetMinNum = parseInt(targetClean.split(":")[1] || "0", 10);

  return list.some((h) => {
    if (!h) return false;
    const clean = String(h).trim();
    if (clean === targetClean) return true;
    const match = clean.match(/^(\d{1,2}):(\d{2})/);
    if (!match) return false;
    let hNum = parseInt(match[1], 10);
    const mNum = parseInt(match[2], 10);
    const upper = clean.toUpperCase();
    if (upper.includes("PM") && hNum < 12) hNum += 12;
    if (upper.includes("AM") && hNum === 12) hNum = 0;
    return hNum === targetHourNum && mNum === targetMinNum;
  });
};

export default function ModalAgendarManual({ selectedDateInitial, initialArea, onClose, onSaveSuccess }) {
  // Selector de Modo: 'registrado' (paciente existente) | 'nuevo' (escribir nombre/datos manualmente)
  const [modo, setModo] = useState("registrado");

  // Pacientes registrados
  const [pacientes, setPacientes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("listaPacientes")) || [];
    } catch {
      return [];
    }
  });
  const [loadingPacientes, setLoadingPacientes] = useState(false);
  const [selectedPaciente, setSelectedPaciente] = useState(null);
  const [searchPacienteQuery, setSearchPacienteQuery] = useState("");

  // Campos para Registro Manual / Nuevo Paciente
  const [nombres, setNombres] = useState("");
  const [apellidoPaterno, setApellidoPaterno] = useState("");
  const [apellidoMaterno, setApellidoMaterno] = useState("");
  const [edad, setEdad] = useState("");
  const [telefono, setTelefono] = useState("");
  const [email, setEmail] = useState("");

  // Datos del usuario en sesión actual
  const user = JSON.parse(localStorage.getItem("user"));
  const userRole = user?.role || user?.rol || "fisioterapeuta";
  const defaultArea = getUsuarioRol(user) || (userRole === "nutriologa" ? "nutriologa" : "fisioterapia");

  // Si es superadmin o administrador/recepción, dejamos elegir área. Si es especialista, lo tomamos de su sesión
  const esEspecialista = userRole === "fisioterapeuta" || userRole === "nutriologa";
  const [area, setArea] = useState(
    esEspecialista ? normalizeAreaValue(defaultArea) : normalizeAreaValue(initialArea || "fisioterapia")
  );

  const [selectedHour, setSelectedHour] = useState(null);
  const [fechaActual, setFechaActual] = useState(selectedDateInitial || toLocalISODate(new Date()));
  const [citasLista, setCitasLista] = useState([]);
  const [availableHours, setAvailableHours] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingHorarios, setLoadingHorarios] = useState(false);

  // Blockages states
  const [blockedDatesAdmin, setBlockedDatesAdmin] = useState([]);
  const [blockedHoursAdmin, setBlockedHoursAdmin] = useState({});
  const [blockedNotesAdmin, setBlockedNotesAdmin] = useState({});
  const [blockedHoursCitas, setBlockedHoursCitas] = useState({});

  // Especialistas de la clínica (para asignación desde recepción/admin)
  const [empleados, setEmpleados] = useState([]);
  const [selectedEspecialistaId, setSelectedEspecialistaId] = useState("");

  const allHours = [
    "08:00", "09:00", "10:00", "11:00", "12:00",
    "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00"
  ];

  const formatDateDDMMYYYY = (isoDate) => {
    if (!isoDate) return "";
    const [year, month, day] = isoDate.split("-");
    return `${day}/${month}/${year}`;
  };

  // Cargar lista de pacientes registrados
  useEffect(() => {
    const fetchPacientes = async () => {
      try {
        setLoadingPacientes(true);
        const { data } = await api.get("/pacientes");
        if (Array.isArray(data)) {
          setPacientes(data);
          localStorage.setItem("listaPacientes", JSON.stringify(data));
        }
      } catch (err) {
        if (err.response?.status === 404) {
          setPacientes([]);
        } else {
          console.error("Error al cargar pacientes en agendar manual:", err);
        }
      } finally {
        setLoadingPacientes(false);
      }
    };
    fetchPacientes();

    if (!esEspecialista) {
      api.get("/auth/empleados")
        .then(({ data }) => {
          if (Array.isArray(data)) setEmpleados(data);
        })
        .catch((err) => console.error("Error al cargar especialistas:", err));
    }
  }, []);

  const especialistasDelArea = empleados.filter((emp) => {
    const r = String(emp.role || "").toLowerCase();
    if (area === "nutriologa") return r === "nutriologa";
    return r === "fisioterapeuta";
  });

  useEffect(() => {
    if (!esEspecialista) {
      if (especialistasDelArea.length > 0) {
        const stillValid = especialistasDelArea.some((e) => e._id === selectedEspecialistaId);
        if (!stillValid) {
          setSelectedEspecialistaId(especialistasDelArea[0]._id);
        }
      } else {
        setSelectedEspecialistaId("");
      }
    }
  }, [area, empleados]);

  useEffect(() => {
    if (!area) return;
    let cancelled = false;

    const fetchBlockedDates = async () => {
      setLoadingHorarios(true);
      setSelectedHour(null);
      try {
        const clientId = user?.client?._id || (typeof user?.client === "string" ? user.client : "");
        const query = clientId ? `?clientId=${clientId}` : "";
        const { data } = await api.get(`/horarios/${area}${query}`);
        if (cancelled) return;
        setBlockedDatesAdmin(data.blockedDatesAdmin || []);
        setBlockedHoursAdmin(data.blockedHoursAdmin || {});
        setBlockedNotesAdmin(data.blockedNotesAdmin || {});
        setBlockedHoursCitas(data.blockedHoursCitas || {});
      } catch (err) {
        if (!cancelled) {
          console.error("Error al obtener bloqueos:", err);
          setBlockedDatesAdmin([]);
          setBlockedHoursAdmin({});
          setBlockedNotesAdmin({});
          setBlockedHoursCitas({});
        }
      } finally {
        if (!cancelled) {
          setLoadingHorarios(false);
        }
      }
    };

    fetchBlockedDates();
    return () => {
      cancelled = true;
    };
  }, [area, fechaActual]);

  const isDayFullBlocked = (iso) => {
    if (!iso) return false;
    const isSunday = new Date(iso + "T00:00:00").getDay() === 0;
    if (user?.client?.blockSundays && isSunday) return true;
    const horasAdmin = (blockedHoursAdmin[iso] || []).filter((h) => isHourMatch(allHours, h));
    if (blockedDatesAdmin.includes(iso) && (horasAdmin.length === 0 || horasAdmin.length >= allHours.length)) {
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (fechaActual) {
      calculateAvailableHours(fechaActual);
    }
  }, [fechaActual, area, blockedDatesAdmin, blockedHoursAdmin, blockedHoursCitas, citasLista]);

  const calculateAvailableHours = (iso) => {
    if (isDayFullBlocked(iso)) {
      setAvailableHours([]);
      setSelectedHour(null);
      return;
    }

    const bloqueadasAdmin = blockedHoursAdmin[iso] || [];
    const bloqueadasPacientes = blockedHoursCitas[iso] || [];
    const enLista = citasLista.filter((c) => c.fechaCitaStr === iso).map((c) => c.horaCita);

    const disponibles = allHours.filter((h) => {
      if (isHourMatch(bloqueadasAdmin, h)) return false;
      if (isHourMatch(bloqueadasPacientes, h)) return false;
      if (isHourMatch(enLista, h)) return false;
      if (isHourPassed(h, iso)) return false;
      return true;
    });

    setAvailableHours(disponibles);
    setSelectedHour((prev) => (prev && !disponibles.includes(prev) ? null : prev));
  };

  const handleAgregarCitaALista = () => {
    if (!fechaActual || !selectedHour) {
      return showError("Hora requerida", "Selecciona una hora para esta fecha antes de agregarla a la lista.");
    }
    const yaExiste = citasLista.some((c) => c.fechaCitaStr === fechaActual && c.horaCita === selectedHour);
    if (yaExiste) {
      return showError("Cita ya en lista", "Ya agregaste esta fecha y hora a la lista.");
    }
    setCitasLista((prev) => [...prev, { fechaCitaStr: fechaActual, horaCita: selectedHour }]);
    setSelectedHour(null);
  };

  const handleRemoverCitaDeLista = (index) => {
    setCitasLista((prev) => prev.filter((_, i) => i !== index));
  };

  // Filtrado de pacientes registrados (estrictamente por área seleccionada: Fisioterapia y Nutrición no comparten pacientes)
  const pacientesFiltrados = pacientes.filter((p) => {
    const pArea = normalizeAreaValue(p.area);
    if (pArea !== area) return false;
    if (!searchPacienteQuery.trim()) return true;
    const q = searchPacienteQuery.toLowerCase().trim();
    const nombreCompleto = `${p.nombres || ""} ${p.apellidoPaterno || ""} ${p.apellidoMaterno || ""} ${p.apellidos || ""}`.toLowerCase();
    const tel = (p.telefono || "").toLowerCase();
    const id = (p.identificadorPaciente || "").toLowerCase();
    return nombreCompleto.includes(q) || tel.includes(q) || id.includes(q);
  });

  const esAreaNutricion = area === "nutriologa";

  const handleGuardarCita = async () => {
    const todasLasCitas = [...citasLista];
    if (selectedHour && !todasLasCitas.some((c) => c.fechaCitaStr === fechaActual && c.horaCita === selectedHour)) {
      todasLasCitas.push({ fechaCitaStr: fechaActual, horaCita: selectedHour });
    }

    if (todasLasCitas.length === 0) {
      return showError("Hora requerida", "Selecciona al menos una fecha y hora antes de confirmar.");
    }

    // Resolver especialista: si es especialista toma sesión actual; si es recepción/admin toma el seleccionado del área (nunca el nombre del usuario de recepción/admin)
    const espElegido = !esEspecialista
      ? (especialistasDelArea.find((e) => e._id === selectedEspecialistaId) || especialistasDelArea[0] || null)
      : null;
    const especialistaId = esEspecialista
      ? (user?._id || user?.id || undefined)
      : (espElegido?._id || undefined);
    const especialistaNombre = esEspecialista
      ? (user?.name || user?.nombre || "")
      : (espElegido?.name || "");

    let payload = {};

    if (!esAreaNutricion && modo === "registrado") {
      if (!selectedPaciente) {
        return showError("Paciente requerido", "Por favor selecciona un paciente registrado de la lista.");
      }

      const parts = (selectedPaciente.apellidos || "").trim().split(/\s+/);
      const paternal = selectedPaciente.apellidoPaterno || parts[0] || "Sin Apellido";
      const maternal = selectedPaciente.apellidoMaterno || parts.slice(1).join(" ") || "";

      payload = {
        identificadorPaciente: selectedPaciente.identificadorPaciente,
        nombres: selectedPaciente.nombres,
        apellidoPaterno: paternal,
        apellidoMaterno: maternal,
        edad: selectedPaciente.edad ? Number(selectedPaciente.edad) : undefined,
        telefono: selectedPaciente.telefono || undefined,
        email: selectedPaciente.email || undefined,
        fechaCitaStr: todasLasCitas[0].fechaCitaStr,
        horaCita: todasLasCitas[0].horaCita,
        citasProgramadas: todasLasCitas,
        area,
        especialistaId,
        especialistaNombre
      };
    } else {
      // Modo Nuevo / Manual (y siempre para Nutrición)
      if (esAreaNutricion && (!nombres.trim() || !apellidoPaterno.trim())) {
        return showError("Datos requeridos", "Por favor ingresa el nombre y apellido paterno del paciente.");
      }
      if (telefono && telefono.replace(/\D/g, "").length !== 10) {
        return showError("Teléfono inválido", "El número de teléfono debe constar exactamente de 10 dígitos.");
      }

      payload = {
        nombres: nombres.trim() || undefined,
        apellidoPaterno: apellidoPaterno.trim() || undefined,
        apellidoMaterno: apellidoMaterno.trim() || undefined,
        edad: !esAreaNutricion && edad ? Number(edad) : undefined,
        telefono: telefono ? telefono.trim() : undefined,
        email: email ? email.trim() : undefined,
        fechaCitaStr: todasLasCitas[0].fechaCitaStr,
        horaCita: todasLasCitas[0].horaCita,
        citasProgramadas: todasLasCitas,
        area,
        especialistaId,
        especialistaNombre
      };
    }

    setLoading(true);
    try {
      const { data } = await api.post("/citas/manual-completa", payload);

      if (onSaveSuccess) onSaveSuccess();
      onClose();

      const nom = (!esAreaNutricion && modo === "registrado") ? selectedPaciente.nombres || "el paciente" : nombres || "el paciente";
      if (todasLasCitas.length > 1) {
        showSuccess("Citas agendadas", `Se agendaron con éxito ${todasLasCitas.length} citas para ${nom}.`);
      } else if (data.datosIncompletos && !esAreaNutricion) {
        showSuccess(
          "Cita guardada (Incompleta)",
          `Se creó la cita con datos provisionales para el expediente debido a la falta de información.`
        );
      } else {
        showSuccess("Cita agendada", `Se agendó la cita con éxito para ${nom}.`);
      }
    } catch (err) {
      console.error(err);
      const errMsg = err.response?.data?.message || "No se pudo agendar la cita manual.";
      if (err.response?.status === 409) {
        try {
          const clientId = user?.client?._id || (typeof user?.client === "string" ? user.client : "");
          const query = clientId ? `?clientId=${clientId}` : "";
          const { data: freshBlocks } = await api.get(`/horarios/${area}${query}`);
          setBlockedDatesAdmin(freshBlocks.blockedDatesAdmin || []);
          setBlockedHoursAdmin(freshBlocks.blockedHoursAdmin || {});
          setBlockedNotesAdmin(freshBlocks.blockedNotesAdmin || {});
          setBlockedHoursCitas(freshBlocks.blockedHoursCitas || {});
        } catch {
          // ignore refresh error
        }
        showError("Horario no disponible", errMsg);
      } else {
        showError("Error", errMsg);
      }
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop" onClick={(e) => e.stopPropagation()}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "relative",
          maxWidth: "520px",
          width: "95%",
          padding: "1.5rem",
          borderRadius: "16px",
          maxHeight: "92vh",
          overflowY: "auto"
        }}
      >
        {loading && <div className="spinner-overlay" style={{ borderRadius: "16px" }}><LoadingSpinner /></div>}
        <button className="close-btn" onClick={onClose} aria-label="Cerrar modal" disabled={loading}>✕</button>

        <h4 className="logo-agendar" style={{ marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.5rem", fontSize: "1.2rem" }}>
          <FiPlusCircle style={{ color: "var(--primary)" }} /> Agendar Cita Manual
        </h4>

        {/* Pestañas para alternar entre Paciente Registrado y Registro Manual (ocultas en Nutrición) */}
        {!esAreaNutricion && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "6px",
              background: "rgba(99, 102, 241, 0.08)",
              padding: "4px",
              borderRadius: "10px",
              marginBottom: "0.9rem"
            }}
          >
            <button
              type="button"
              onClick={() => setModo("registrado")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "8px 10px",
                fontSize: "0.82rem",
                fontWeight: modo === "registrado" ? "700" : "500",
                border: "none",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "all 0.2s ease",
                background: modo === "registrado" ? "var(--primary, #6366f1)" : "transparent",
                color: modo === "registrado" ? "#ffffff" : "var(--text-main, #334155)",
                boxShadow: modo === "registrado" ? "0 2px 8px rgba(99, 102, 241, 0.3)" : "none"
              }}
            >
              <FiUsers size={15} /> Pacientes Registrados
            </button>
            <button
              type="button"
              onClick={() => setModo("nuevo")}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "8px 10px",
                fontSize: "0.82rem",
                fontWeight: modo === "nuevo" ? "700" : "500",
                border: "none",
                borderRadius: "8px",
                cursor: "pointer",
                transition: "all 0.2s ease",
                background: modo === "nuevo" ? "var(--primary, #6366f1)" : "transparent",
                color: modo === "nuevo" ? "#ffffff" : "var(--text-main, #334155)",
                boxShadow: modo === "nuevo" ? "0 2px 8px rgba(99, 102, 241, 0.3)" : "none"
              }}
            >
              <FiUserPlus size={15} /> Poner Nombre (Manual)
            </button>
          </div>
        )}

        {/* Selector de Día / Fecha */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            background: "var(--primary-glow, rgba(99, 102, 241, 0.08))",
            padding: "0.45rem 0.75rem",
            borderRadius: "10px",
            color: "var(--primary)",
            marginBottom: "0.9rem",
            flexWrap: "wrap"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "6px", fontWeight: "700", fontSize: "0.84rem" }}>
            <FiCalendar size={15} />
            <span>Fecha de la cita:</span>
          </div>
          <input
            type="date"
            className="input"
            value={fechaActual}
            min={toLocalISODate(new Date())}
            onChange={(e) => {
              setFechaActual(e.target.value);
              setSelectedHour(null);
            }}
            style={{
              height: "32px",
              padding: "0 8px",
              fontSize: "0.82rem",
              borderRadius: "6px",
              width: "auto",
              border: "1px solid rgba(99, 102, 241, 0.3)",
              background: "#ffffff",
              fontWeight: "600"
            }}
          />
        </div>

        {/* Selector de Área visible para administradores y recepción ANTES de elegir paciente */}
        {!esEspecialista && (
          <div className="form-row" style={{ display: "flex", flexDirection: "column", gap: "0.4rem", margin: "0 0 0.9rem 0" }}>
            <label className="form-label" style={{ fontSize: "0.82rem", fontWeight: "600", color: "var(--text-main)", margin: 0 }}>
              Área de Especialidad
            </label>
            <select
              className="input"
              value={area}
              onChange={(e) => {
                const nuevaArea = normalizeAreaValue(e.target.value);
                setArea(nuevaArea);
                setSelectedPaciente(null);
                setSearchPacienteQuery("");
                setSelectedHour(null);
                setCitasLista([]);
              }}
              style={{
                width: "100%",
                height: "44px",
                padding: "0.55rem 1rem",
                fontSize: "0.92rem",
                fontWeight: "600",
                borderRadius: "10px",
                border: "1.5px solid rgba(99, 102, 241, 0.25)",
                background: "#ffffff",
                color: "var(--text-main)",
                cursor: "pointer",
                boxShadow: "0 1px 3px rgba(0, 0, 0, 0.05)",
                outline: "none"
              }}
            >
              <option value="fisioterapia">Fisioterapia</option>
              <option value="nutriologa">Nutrición</option>
            </select>

            {especialistasDelArea.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem", marginTop: "0.35rem" }}>
                <label className="form-label" style={{ fontSize: "0.78rem", fontWeight: "600", color: "var(--text-main)", margin: 0 }}>
                  Especialista ({area === "nutriologa" ? "Nutrición" : "Fisioterapia"})
                </label>
                <select
                  className="input"
                  value={selectedEspecialistaId}
                  onChange={(e) => setSelectedEspecialistaId(e.target.value)}
                  style={{
                    width: "100%",
                    height: "40px",
                    padding: "0.45rem 0.9rem",
                    fontSize: "0.86rem",
                    fontWeight: "600",
                    borderRadius: "8px",
                    border: "1px solid rgba(99, 102, 241, 0.25)",
                    background: "#ffffff",
                    color: "var(--text-main)",
                    cursor: "pointer"
                  }}
                >
                  {especialistasDelArea.map((esp) => (
                    <option key={esp._id} value={esp._id}>
                      {esp.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        <div className="form" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>

          {/* ======================================================== */}
          {/* OPCIÓN 1: PACIENTE YA REGISTRADO (solo Fisioterapia)     */}
          {/* ======================================================== */}
          {!esAreaNutricion && modo === "registrado" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
              {!selectedPaciente ? (
                <>
                  <label className="form-label" style={{ fontSize: "0.78rem", fontWeight: "600", margin: 0 }}>
                    Buscar Paciente Registrado ({area === "nutriologa" ? "Nutrición" : "Fisioterapia"}):
                  </label>
                  <div style={{ position: "relative" }}>
                    <FiSearch
                      size={15}
                      style={{
                        position: "absolute",
                        left: "11px",
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "#94a3b8",
                        pointerEvents: "none"
                      }}
                    />
                    <input
                      type="text"
                      className="input"
                      placeholder="Escribe nombre, apellido, teléfono o expediente..."
                      value={searchPacienteQuery}
                      onChange={(e) => setSearchPacienteQuery(e.target.value)}
                      style={{
                        paddingLeft: "32px",
                        paddingRight: searchPacienteQuery ? "32px" : "12px",
                        height: "38px",
                        fontSize: "0.85rem",
                        width: "100%"
                      }}
                    />
                    {searchPacienteQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchPacienteQuery("")}
                        style={{
                          position: "absolute",
                          right: "8px",
                          top: "50%",
                          transform: "translateY(-50%)",
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          color: "#94a3b8",
                          display: "flex",
                          alignItems: "center"
                        }}
                      >
                        <FiX size={14} />
                      </button>
                    )}
                  </div>

                  {/* Listado de resultados */}
                  <div
                    style={{
                      maxHeight: "175px",
                      overflowY: "auto",
                      border: "1px solid var(--border-light, #e2e8f0)",
                      borderRadius: "8px",
                      padding: "4px",
                      display: "flex",
                      flexDirection: "column",
                      gap: "4px",
                      background: "rgba(248, 250, 252, 0.5)"
                    }}
                  >
                    {loadingPacientes ? (
                      <p style={{ textAlign: "center", fontSize: "0.8rem", color: "var(--text-muted)", padding: "1rem 0", margin: 0 }}>
                        Cargando pacientes...
                      </p>
                    ) : pacientesFiltrados.length === 0 ? (
                      <div style={{ textAlign: "center", padding: "1rem 0.5rem", color: "var(--text-muted)", fontSize: "0.8rem" }}>
                        {pacientes.length === 0
                          ? "No hay pacientes registrados en tu clínica aún. Puedes usar la pestaña 'Poner Nombre (Manual)'."
                          : "No se encontraron pacientes que coincidan con la búsqueda."}
                      </div>
                    ) : (
                      pacientesFiltrados.slice(0, 30).map((p) => {
                        const fullName = `${p.nombres || ""} ${p.apellidoPaterno || ""} ${p.apellidoMaterno || ""}`.trim() || p.apellidos || "Sin Nombre";
                        return (
                          <div
                            key={p._id || p.identificadorPaciente}
                            onClick={() => {
                              setSelectedPaciente(p);
                              if (p.area && !esEspecialista) {
                                setArea(normalizeAreaValue(p.area));
                              }
                            }}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "0.45rem 0.65rem",
                              borderRadius: "6px",
                              cursor: "pointer",
                              transition: "background 0.15s ease",
                              background: "#ffffff",
                              border: "1px solid rgba(226, 232, 240, 0.8)"
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(99, 102, 241, 0.08)")}
                            onMouseLeave={(e) => (e.currentTarget.style.background = "#ffffff")}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                              <div
                                style={{
                                  width: "28px",
                                  height: "28px",
                                  borderRadius: "50%",
                                  background: "rgba(99, 102, 241, 0.12)",
                                  color: "var(--primary)",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  fontSize: "0.75rem",
                                  fontWeight: "700",
                                  flexShrink: 0
                                }}
                              >
                                {p.nombres?.charAt(0)?.toUpperCase() || <FiUser size={12} />}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: "0.82rem", fontWeight: "600", color: "var(--text-main)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {fullName}
                                </div>
                                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", display: "flex", gap: "6px", flexWrap: "wrap" }}>
                                  {p.telefono && <span>📞 {p.telefono}</span>}

                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              style={{
                                background: "var(--primary, #6366f1)",
                                color: "#ffffff",
                                border: "none",
                                borderRadius: "4px",
                                padding: "3px 8px",
                                fontSize: "0.72rem",
                                fontWeight: "600",
                                cursor: "pointer",
                                flexShrink: 0
                              }}
                            >
                              Elegir
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                /* Tarjeta de Paciente Seleccionado */
                <div
                  style={{
                    border: "1.5px solid var(--primary, #6366f1)",
                    borderRadius: "10px",
                    background: "rgba(99, 102, 241, 0.05)",
                    padding: "0.75rem 0.85rem",
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.4rem"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.75rem", color: "#10b981", fontWeight: "700" }}>
                      <FiCheckCircle size={14} /> Paciente Seleccionado
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPaciente(null)}
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--primary)",
                        fontSize: "0.75rem",
                        fontWeight: "600",
                        cursor: "pointer",
                        textDecoration: "underline",
                        padding: 0
                      }}
                    >
                      Cambiar paciente
                    </button>
                  </div>

                  <div style={{ fontSize: "0.95rem", fontWeight: "700", color: "var(--text-main)" }}>
                    {`${selectedPaciente.nombres || ""} ${selectedPaciente.apellidoPaterno || ""} ${selectedPaciente.apellidoMaterno || ""}`.trim() || selectedPaciente.apellidos}
                  </div>

                  <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    <div><strong>Tel:</strong> {selectedPaciente.telefono || "Sin teléfono"}</div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ======================================================== */}
          {/* OPCIÓN 2: NUEVO PACIENTE / PONER NOMBRE MANUALMENTE      */}
          {/* ======================================================== */}
          {(esAreaNutricion || modo === "nuevo") && (
            <>
              {/* Fila 1: Nombres y Apellido Paterno */}
              <div className="form-row" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 180px" }}>
                  <label className="form-label" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>Nombre(s)</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="Ej. Juan"
                    value={nombres}
                    onChange={(e) => setNombres(e.target.value)}
                    style={{ height: "38px", fontSize: "0.85rem" }}
                  />
                </div>
                <div style={{ flex: "1 1 180px" }}>
                  <label className="form-label" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>Apellido paterno</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="Ej. Pérez"
                    value={apellidoPaterno}
                    onChange={(e) => setApellidoPaterno(e.target.value)}
                    style={{ height: "38px", fontSize: "0.85rem" }}
                  />
                </div>
              </div>

              {/* Fila 2: Apellido Materno (y Edad solo en Fisioterapia) */}
              <div className="form-row" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 180px" }}>
                  <label className="form-label" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>Apellido materno (Opcional)</label>
                  <input
                    type="text"
                    className="input"
                    placeholder="Ej. Ruiz"
                    value={apellidoMaterno}
                    onChange={(e) => setApellidoMaterno(e.target.value)}
                    style={{ height: "38px", fontSize: "0.85rem" }}
                  />
                </div>
                {!esAreaNutricion && (
                  <div style={{ flex: "1 1 80px" }}>
                    <label className="form-label" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>Edad</label>
                    <input
                      type="number"
                      className="input"
                      placeholder="Ej. 25"
                      value={edad}
                      onChange={(e) => setEdad(e.target.value)}
                      style={{ height: "38px", fontSize: "0.85rem" }}
                    />
                  </div>
                )}
              </div>

              {/* Fila 3: Teléfono y Email (opcionales en Nutrición) */}
              <div className="form-row" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 180px" }}>
                  <label className="form-label" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>
                    {esAreaNutricion ? "Teléfono (Opcional)" : "Teléfono"}
                  </label>
                  <input
                    type="tel"
                    className="input"
                    placeholder="Ej. 4421234567 (10 dígitos)"
                    value={telefono}
                    onChange={(e) => setTelefono(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    maxLength={10}
                    style={{ height: "38px", fontSize: "0.85rem" }}
                  />
                </div>
                <div style={{ flex: "1 1 180px" }}>
                  <label className="form-label" style={{ fontSize: "0.75rem", marginBottom: "0.15rem" }}>Correo electrónico (Opcional)</label>
                  <input
                    type="email"
                    className="input"
                    placeholder="Ej. correo@ejemplo.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    style={{ height: "38px", fontSize: "0.85rem" }}
                  />
                </div>
              </div>
            </>
          )}

          {/* Horas del día */}
          <div className="form-row" style={{ display: "flex", flexDirection: "column", gap: "0.35rem" }}>
            <label className="form-label" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.3rem", fontSize: "0.75rem", flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                <FiClock size={12} /> Horas Disponibles ({area === "nutriologa" ? "Nutrición" : "Fisioterapia"}) para {formatDateDDMMYYYY(fechaActual)}:
              </span>
              {!loadingHorarios && (
                <span style={{ fontSize: "0.72rem", fontWeight: 700, color: availableHours.length > 0 ? "#10b981" : "var(--danger)" }}>
                  {availableHours.length} {availableHours.length === 1 ? "disponible" : "disponibles"}
                </span>
              )}
            </label>

            {blockedNotesAdmin[fechaActual] && (
              <div style={{
                fontSize: "0.75rem",
                color: "#b91c1c",
                background: "rgba(239, 68, 68, 0.08)",
                border: "1px solid rgba(239, 68, 68, 0.2)",
                borderRadius: "6px",
                padding: "4px 8px"
              }}>
                <strong>Nota de bloqueo:</strong> {blockedNotesAdmin[fechaActual]}
              </div>
            )}

            {loadingHorarios ? (
              <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "0.75rem 0", fontSize: "0.82rem", color: "var(--text-muted)" }}>
                <LoadingSpinner size="small" />
                <span>Consultando horarios disponibles de {area === "nutriologa" ? "Nutrición" : "Fisioterapia"}...</span>
              </div>
            ) : availableHours.length > 0 ? (
              <div className="hours-grid-modern">
                {allHours.filter((h) => !isHourPassed(h, fechaActual)).map((hour) => {
                  const isBlockedAdmin = isHourMatch(blockedHoursAdmin[fechaActual] || [], hour);
                  const isBlockedPaciente = isHourMatch(blockedHoursCitas[fechaActual] || [], hour);
                  const isEnLista = citasLista.some((c) => c.fechaCitaStr === fechaActual && isHourMatch([c.horaCita], hour));
                  const isAvailable = availableHours.includes(hour);
                  const isSelected = selectedHour === hour;

                  return (
                    <button
                      key={hour}
                      type="button"
                      className={`hour-btn 
                        ${isBlockedAdmin ? "blocked-admin-hour" : ""} 
                        ${isBlockedPaciente ? "blocked-paciente-hour" : ""} 
                        ${isAvailable ? "" : "disabled"}
                        ${isSelected ? "selected-hour" : ""}`}
                      disabled={!isAvailable || isEnLista}
                      title={
                        isEnLista
                          ? "Ya agregada a la lista"
                          : isBlockedAdmin
                            ? "Horario bloqueado por administración"
                            : isBlockedPaciente
                              ? "Horario ocupado por otra cita"
                              : `Seleccionar ${hour}`
                      }
                      onClick={() => isAvailable && !isEnLista && setSelectedHour(hour)}
                    >
                      {hour} {isEnLista ? "✓" : ""}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p style={{ color: "var(--danger)", fontSize: "0.8rem", fontWeight: "500", margin: "0.15rem 0" }}>
                {user?.client?.blockSundays && fechaActual && new Date(fechaActual + "T00:00:00").getDay() === 0
                  ? "Los domingos están bloqueados por configuración de la clínica."
                  : isDayFullBlocked(fechaActual)
                    ? `Día completo bloqueado para ${area === "nutriologa" ? "Nutrición" : "Fisioterapia"}.`
                    : `No hay horarios disponibles de ${area === "nutriologa" ? "Nutrición" : "Fisioterapia"} para esta fecha.`}
              </p>
            )}

            {/* Botón para añadir este día y hora a la lista de citas múltiples */}
            {selectedHour && (
              <button
                type="button"
                onClick={handleAgregarCitaALista}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                  marginTop: "6px",
                  padding: "7px 12px",
                  background: "rgba(99, 102, 241, 0.08)",
                  color: "var(--primary, #6366f1)",
                  border: "1.5px dashed var(--primary, #6366f1)",
                  borderRadius: "8px",
                  fontSize: "0.8rem",
                  fontWeight: "700",
                  cursor: "pointer",
                  width: "100%",
                  transition: "all 0.2s ease"
                }}
              >
                <FiPlusCircle size={14} /> + Programar otro día / sesión para este paciente
              </button>
            )}
          </div>

          {/* Lista de Citas Programadas (Múltiples Días) */}
          {citasLista.length > 0 && (
            <div
              style={{
                background: "rgba(99, 102, 241, 0.05)",
                border: "1px solid rgba(99, 102, 241, 0.22)",
                borderRadius: "10px",
                padding: "8px 12px",
                marginTop: "0.2rem"
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <span style={{ fontSize: "0.78rem", fontWeight: "800", color: "var(--primary, #6366f1)" }}>
                  📅 Citas a confirmar ({citasLista.length + (selectedHour ? 1 : 0)}):
                </span>
                <button
                  type="button"
                  onClick={() => setCitasLista([])}
                  style={{ background: "none", border: "none", color: "#ef4444", fontSize: "0.72rem", fontWeight: "600", cursor: "pointer", padding: 0 }}
                >
                  Limpiar lista
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: "5px", maxHeight: "120px", overflowY: "auto" }}>
                {citasLista.map((c, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: "#ffffff",
                      padding: "5px 8px",
                      borderRadius: "6px",
                      border: "1px solid rgba(226, 232, 240, 0.9)",
                      fontSize: "0.78rem"
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: "700", color: "var(--primary)" }}>Sesión #{idx + 1}:</span>{" "}
                      <span>{formatDateDDMMYYYY(c.fechaCitaStr)}</span> — <strong>{c.horaCita} hrs</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoverCitaDeLista(idx)}
                      title="Quitar esta sesión"
                      style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer", padding: "2px", display: "flex", alignItems: "center" }}
                    >
                      <FiX size={13} />
                    </button>
                  </div>
                ))}

                {selectedHour && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      background: "rgba(16, 185, 129, 0.08)",
                      padding: "5px 8px",
                      borderRadius: "6px",
                      border: "1px dashed #10b981",
                      fontSize: "0.78rem",
                      color: "#059669"
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: "700" }}>Sesión #{citasLista.length + 1} (Actual):</span>{" "}
                      <span>{formatDateDDMMYYYY(fechaActual)}</span> — <strong>{selectedHour} hrs</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedHour(null)}
                      title="Deseleccionar hora actual"
                      style={{ background: "none", border: "none", color: "#059669", cursor: "pointer", padding: "2px", display: "flex", alignItems: "center" }}
                    >
                      <FiX size={13} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Advertencias según el modo */}
          {!esAreaNutricion && modo === "nuevo" && (!nombres.trim() || !apellidoPaterno.trim() || !telefono.trim()) && (
            <p style={{ color: "var(--warning)", fontSize: "0.75rem", margin: "0.15rem 0", fontWeight: "600", lineHeight: "1.3", display: "flex", alignItems: "center", gap: "4px" }}>
              <FaExclamationTriangle size={11} /> Faltan datos relevantes. Se generarán datos provisionales.
            </p>
          )}

        </div>

        {/* Acciones */}
        <div style={{ display: "flex", gap: "0.5rem", marginTop: "1rem" }}>
          <button
            type="button"
            className="save-btn"
            style={{ background: "#64748b", margin: 0, flex: 1, height: "38px", fontSize: "0.85rem" }}
            onClick={onClose}
            disabled={loading}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="save-btn"
            onClick={handleGuardarCita}
            style={{ margin: 0, flex: 2, height: "38px", fontSize: "0.85rem" }}
            disabled={
              loading ||
              (citasLista.length === 0 && !selectedHour) ||
              (!esAreaNutricion && modo === "registrado" && !selectedPaciente) ||
              (esAreaNutricion && (!nombres.trim() || !apellidoPaterno.trim()))
            }
          >
            {loading
              ? "Confirmando..."
              : (!esAreaNutricion && modo === "registrado" && !selectedPaciente)
                ? "Selecciona un paciente"
                : (esAreaNutricion && (!nombres.trim() || !apellidoPaterno.trim()))
                  ? "Ingresa nombre y apellido"
                  : citasLista.length + (selectedHour ? 1 : 0) === 0
                    ? "Selecciona una hora"
                    : citasLista.length + (selectedHour ? 1 : 0) > 1
                      ? `Confirmar ${citasLista.length + (selectedHour ? 1 : 0)} Citas`
                      : "Confirmar Cita"}
          </button>
        </div>

      </div>
    </div>,
    document.body
  );
}
