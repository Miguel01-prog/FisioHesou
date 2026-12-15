import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import api from "../../api.js";
import { showSuccess, showError } from "../../utils/alerts.js";
import { useAuth } from "../../context/AuthContext";
import { isHourPassed, getHoursUntilAppointment } from "../../utils/utils.js";
import { FaStickyNote, FaExclamationTriangle, FaExclamationCircle, FaTimesCircle } from "react-icons/fa";
import CalendarLegend from "./CalendarLegend.jsx";

export default function ModalAgendarCita({ paciente, onClose, onSaveSuccess = null, citaAReagendar = null, onCancelarYCobrar = null }) {
  const { user } = useAuth();
  const [blockedDatesAdmin, setBlockedDatesAdmin] = useState([]);
  const [blockedHoursAdmin, setBlockedHoursAdmin] = useState({});
  const [blockedNotesAdmin, setBlockedNotesAdmin] = useState({});
  const [blockedDatesPaciente, setBlockedDatesPaciente] = useState([]);
  const [blockedHoursCitas, setBlockedHoursCitas] = useState({});
  
  const initialDate = (() => {
    if (!citaAReagendar || !citaAReagendar.fechaCitaStr) return null;
    const hoyIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().split("T")[0];
    return citaAReagendar.fechaCitaStr >= hoyIso ? citaAReagendar.fechaCitaStr : null;
  })();
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [forzarReagendado, setForzarReagendado] = useState(false);
  const hoursRemainingOriginal = citaAReagendar && citaAReagendar.estado !== "Cancelado"
    ? getHoursUntilAppointment(citaAReagendar.fechaCitaStr, citaAReagendar.horaCita)
    : 9999;
  const isOriginalLessThan24h = hoursRemainingOriginal < 24;
  const esActivaMenor24h = !!(citaAReagendar && citaAReagendar.estado !== "Cancelado" && isOriginalLessThan24h);
  const [selectedHour, setSelectedHour] = useState(citaAReagendar ? citaAReagendar.horaCita : null);
  const [availableHours, setAvailableHours] = useState([]);
  const [showHours, setShowHours] = useState(!!citaAReagendar);

  const allHours = [
    "08:00", "09:00", "10:00", "11:00", "12:00",
    "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00"
  ];

  const toLocalISODate = (date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  };

  const formatDateDDMMYYYY = (isoDate) => {
    if (!isoDate) return "";
    const [year, month, day] = isoDate.split("-");
    return `${day}/${month}/${year}`;
  };

  const calculateAvailableHours = (iso) => {
    const bloqueadasAdmin = blockedHoursAdmin[iso] || [];
    const bloqueadasPacientes = blockedHoursCitas[iso] || [];
    const bloqueadasPacientesFiltered = citaAReagendar && citaAReagendar.fechaCitaStr === iso
      ? bloqueadasPacientes.filter(h => h !== citaAReagendar.horaCita)
      : bloqueadasPacientes;
    const bloqueadas = [...new Set([...bloqueadasAdmin, ...bloqueadasPacientesFiltered])];

    const disponibles = allHours.filter((h) => {
      if (bloqueadas.includes(h)) return false;
      if (isHourPassed(h, iso)) return false;
      return true;
    });

    setAvailableHours(disponibles);
  };


  useEffect(() => {
    if (!paciente || !paciente.area) return;
    const fetchBlockedDates = async () => {
      try {
        const clientId = user?.client?._id || (typeof user?.client === "string" ? user.client : "");
        const query = clientId ? `?clientId=${clientId}` : "";
        const { data } = await api.get(`/horarios/${paciente.area}${query}`);
        setBlockedDatesAdmin(data.blockedDatesAdmin || []);
        setBlockedHoursAdmin(data.blockedHoursAdmin || {});
        setBlockedNotesAdmin(data.blockedNotesAdmin || {});
        setBlockedDatesPaciente(data.blockedDatesPaciente || []);
        setBlockedHoursCitas(data.blockedHoursCitas || {});
      } catch (err) {
        console.error("Error al obtener bloqueos:", err);
      }
    };
    fetchBlockedDates();
  }, [paciente, user]);

  useEffect(() => {
    if (selectedDate && Object.keys(blockedHoursAdmin).length >= 0) {
      calculateAvailableHours(selectedDate);
    }
  }, [selectedDate, blockedHoursAdmin, blockedHoursCitas]);

  const isDayFullyBlocked = (iso) => {
    const bloqueadasAdmin = blockedHoursAdmin[iso] || [];
    const bloqueadasPacientes = blockedHoursCitas[iso] || [];
    const bloqueadasPacientesFiltered = citaAReagendar && citaAReagendar.fechaCitaStr === iso
      ? bloqueadasPacientes.filter(h => h !== citaAReagendar.horaCita)
      : bloqueadasPacientes;
    const bloqueadas = [...new Set([...bloqueadasAdmin, ...bloqueadasPacientesFiltered])].filter((h) => allHours.includes(h));
    return bloqueadas.length >= allHours.length;
  };

  const handleDateSelect = (date) => {
    const iso = toLocalISODate(date);
    const hoy = toLocalISODate(new Date());

    if (iso < hoy) {
      showError("Fecha inválida", "No puedes seleccionar fechas anteriores a hoy.");
      return;
    }

    setSelectedDate(iso);
    setSelectedHour(null);
    setShowHours(true);
  };

  const handleGuardarCita = async () => {
    if (!selectedDate || !selectedHour) {
      return showError("Campos incompletos", "Selecciona fecha y hora antes de guardar.");
    }

    try {
      if (citaAReagendar) {
        if (esActivaMenor24h) {
          return showError(
            "Política de 24 horas",
            "Esta cita tiene menos de 24 horas y no puede reprogramarse directamente: solo podrá cancelar y marcar como cobro."
          );
        }
        const payload = {
          fechaCitaStr: selectedDate,
          horaCita: selectedHour,
          area: paciente.area
        };
        await api.put(`/citas/${citaAReagendar._id}`, payload);
        if (onSaveSuccess) onSaveSuccess();
        onClose();
        showSuccess("Cita reprogramada", `Se reagendó la cita para el ${formatDateDDMMYYYY(selectedDate)} a las ${selectedHour}.`);
        return;
      } else if (paciente.identificadorPaciente) {
        // Usar la nueva función manual para evitar duplicar pacientes existentes
        const payload = {
          identificadorPaciente: paciente.identificadorPaciente,
          fechaCitaStr: selectedDate,
          horaCita: selectedHour,
          area: paciente.area
        };
        await api.post("/citas/manual", payload);
        if (onSaveSuccess) onSaveSuccess();
        onClose();
        showSuccess("Cita guardada", `Se agendó la cita para el ${formatDateDDMMYYYY(selectedDate)} a las ${selectedHour}.`);
        return;
      } else {
        const parts = (paciente.apellidos || "").trim().split(/\s+/);
        const paternal = paciente.apellidoPaterno || parts[0] || "";
        const maternal = paciente.apellidoMaterno || parts.slice(1).join(" ") || "";

        const payload = {
          nombres: paciente.nombres,
          apellidoPaterno: paternal,
          apellidoMaterno: maternal,
          apellidos: paciente.apellidos || `${paternal} ${maternal}`.trim(),
          edad: paciente.edad,
          telefono: paciente.telefono,
          email: paciente.email || "",
          fechaCitaStr: selectedDate,
          horaCita: selectedHour,
          area: paciente.area
        };
        await api.post("/citas", payload);
        if (onSaveSuccess) onSaveSuccess();
        onClose();
        showSuccess("Cita guardada", `Se agendó la cita para el ${formatDateDDMMYYYY(selectedDate)} a las ${selectedHour}.`);
        return;
      }

      onClose();
    } catch (err) {
      console.error(err);
      const errMsg = err?.response?.data?.message || "No se pudo guardar la cita.";
      if (err?.response?.status === 409) {
        try {
          const clientId = user?.client?._id || (typeof user?.client === "string" ? user.client : "");
          const query = clientId ? `?clientId=${clientId}` : "";
          const { data } = await api.get(`/horarios/${paciente.area}${query}`);
          setBlockedDatesAdmin(data.blockedDatesAdmin || []);
          setBlockedHoursAdmin(data.blockedHoursAdmin || {});
          setBlockedNotesAdmin(data.blockedNotesAdmin || {});
          setBlockedDatesPaciente(data.blockedDatesPaciente || []);
          setBlockedHoursCitas(data.blockedHoursCitas || {});
          setSelectedHour(null);
        } catch {
          // ignore refresh error
        }
        showError("Horario no disponible", errMsg);
      } else {
        showError("Error", errMsg);
      }
    }
  };

  return createPortal(
    <div className="modal-backdrop" onClick={(e) => e.stopPropagation()}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "550px", width: "100%" }}>
        <button 
          className="close-btn" 
          onClick={onClose} 
          aria-label="Cerrar modal"
        >
          ✕
        </button>
        
        <h4 className="logo-agendar" style={{ marginBottom: "1.5rem" }}>
          {citaAReagendar ? "Reprogramar Cita" : "Agendar Nueva Cita"}
        </h4>
        <hr style={{ marginBottom: "1.5rem" }} />
        
        <p className="text-muted text-center mb-2" style={{ fontSize: '0.95rem', lineHeight: '1.5' }}>
          Paciente: <strong>{paciente?.nombres} {paciente?.apellidos}</strong><br/>
          Área: <strong style={{ textTransform: 'capitalize', color: 'var(--primary)' }}>{paciente?.area}</strong>
        </p>
        <hr style={{ marginBottom: "1.5rem" }} />

        {/* Notificación de Adeudo Pendiente si la cita a reagendar tiene adeudo no pagado */}
        {citaAReagendar && citaAReagendar.tieneAdeudo && !citaAReagendar.adeudoPagado && (
          <div
            style={{
              background: "rgba(239, 68, 68, 0.09)",
              border: "1.5px solid rgba(239, 68, 68, 0.35)",
              borderRadius: "10px",
              padding: "0.85rem 1rem",
              marginBottom: "1.25rem",
              textAlign: "left"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#dc2626", fontWeight: 800, fontSize: "0.88rem", marginBottom: "4px" }}>
              <FaExclamationCircle size={15} />
              <span>Adeudo Pendiente por Cancelación Tardía</span>
            </div>
            <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-main)", lineHeight: 1.45 }}>
              Esta cita fue cancelada con menos de 24 horas de anticipación ({citaAReagendar.adeudoHorasAnticipacion != null ? `${citaAReagendar.adeudoHorasAnticipacion} hrs antes` : "<24 hrs"}).
              <strong> Recuerda cobrar la sesión de esta cita al recibir al paciente.</strong>
            </p>
          </div>
        )}

        {esActivaMenor24h && (
          <div
            style={{
              background: "rgba(239, 68, 68, 0.08)",
              border: "1.5px solid rgba(239, 68, 68, 0.35)",
              borderRadius: "10px",
              padding: "1rem 1.15rem",
              marginBottom: "1.5rem",
              textAlign: "left"
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#dc2626", fontWeight: 800, fontSize: "0.9rem", marginBottom: "6px" }}>
              <FaExclamationTriangle size={16} />
              <span>Política de Cancelación y Reagendado (&lt; 24 hrs)</span>
            </div>
            <p style={{ margin: "0 0 0.85rem 0", fontSize: "0.82rem", color: "var(--text-main)", lineHeight: 1.5 }}>
              La cita original de <strong>{paciente?.nombres || "el paciente"}</strong> ({formatDateDDMMYYYY(citaAReagendar.fechaCitaStr)} a las {citaAReagendar.horaCita}) tiene menos de 24 horas de anticipación ({Math.max(0, Math.round(hoursRemainingOriginal * 10) / 10)} hrs restantes).
              <br />
              <strong>Por política de la clínica, no es posible reprogramar directamente:</strong> solo se puede cancelar registrando el cobro / adeudo correspondiente para su próxima consulta.
            </p>
            <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
              {onCancelarYCobrar && (
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{
                    background: "#dc2626",
                    borderColor: "#dc2626",
                    flex: 1,
                    minWidth: "220px",
                    height: "40px",
                    fontSize: "0.82rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "6px"
                  }}
                  onClick={() => {
                    onClose();
                    onCancelarYCobrar(citaAReagendar);
                  }}
                >
                  <FaTimesCircle size={13} /> Cancelar Cita y Marcar Cobro
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1, height: "40px", justifyContent: "center" }}
                onClick={onClose}
              >
                Volver
              </button>
            </div>
          </div>
        )}

        {!esActivaMenor24h && (
          <>

        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1.5rem' }}>
          <Calendar
            onClickDay={handleDateSelect}
            value={selectedDate ? new Date(selectedDate + "T12:00:00") : null}
            tileDisabled={({ date }) => {
              const iso = toLocalISODate(date);
              const hoy = toLocalISODate(new Date());
              if (user?.client?.blockSundays && date.getDay() === 0) return true;
              return iso < hoy || isDayFullyBlocked(iso);
            }}
            tileClassName={({ date }) => {
              const iso = toLocalISODate(date);
              const hoy = toLocalISODate(new Date());
              if (user?.client?.blockSundays && date.getDay() === 0) return "sunday-blocked";
              if (iso < hoy) return "past-day";
              if (blockedDatesPaciente.includes(iso)) return "blocked-paciente";
              if (blockedDatesAdmin.includes(iso)) return "blocked-admin";
              return null;
            }}
          />
        </div>

        {!citaAReagendar && (
          <CalendarLegend showSundays={!!user?.client?.blockSundays} style={{ maxWidth: '440px', margin: '0 auto 1.5rem auto' }} />
        )}

        {showHours && selectedDate && (
          <div style={{ marginTop: "20px", textAlign: "center" }}>
            <h4 className="text-muted mb-2" style={{ fontSize: '1rem', fontWeight: 600 }}>
              Horas disponibles para el {formatDateDDMMYYYY(selectedDate)}
            </h4>
            <hr style={{ marginBottom: "1rem" }} />

            {blockedNotesAdmin[selectedDate] && (
              <div 
                style={{
                  background: 'rgba(239, 68, 68, 0.06)',
                  border: '1px solid rgba(239, 68, 68, 0.15)',
                  borderRadius: '6px',
                  padding: '0.6rem 0.75rem',
                  marginBottom: '1rem',
                  color: 'var(--danger, #ef4444)',
                  fontSize: '0.85rem',
                  fontWeight: '500',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <FaStickyNote size={14} style={{ color: "var(--primary)", flexShrink: 0 }} />
                <span><strong>Nota:</strong> {blockedNotesAdmin[selectedDate]}</span>
              </div>
            )}
            {availableHours.length > 0 ? (
              <div className="hours-grid-modern">
                {allHours.filter((h) => !isHourPassed(h, selectedDate)).map((hour) => {
                  const isBlockedAdmin = blockedHoursAdmin[selectedDate]?.includes(hour);
                  const isBlockedPaciente = blockedHoursCitas[selectedDate]?.includes(hour);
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
                      disabled={!isAvailable}
                      onClick={() => isAvailable && setSelectedHour(hour)}
                    >
                      {hour}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-muted mt-2" style={{ fontSize: '0.9rem' }}>No hay horas disponibles para esta fecha.</p>
            )}

          </div>
        )}

        {selectedDate && selectedHour && (
          <div style={{ marginTop: '25px', display: 'flex', gap: '0.75rem' }}>
            <button 
              type="button" 
              className="save-btn" 
              style={{ background: "#64748b", margin: 0, flex: 1 }} 
              onClick={onClose}
            >
              Cancelar
            </button>
            <button 
              type="button"
              className="save-btn" 
              onClick={handleGuardarCita}
              style={{ margin: 0, flex: 2 }}
            >
              {citaAReagendar ? "Confirmar Reprogramación" : "Confirmar Cita"}
            </button>
          </div>
        )}
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
