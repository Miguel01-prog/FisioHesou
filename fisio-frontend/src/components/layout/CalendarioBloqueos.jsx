import React, { useState, useEffect } from "react";
import Calendar from "react-calendar";
import "react-calendar/dist/Calendar.css";
import api from "../../api";
import "../../styles/calendary.css";
import LoadingSpinner from "./LoadingSpinner";
import CalendarLegend from "./CalendarLegend.jsx";
import { showSuccess, showError } from "../../utils/alerts";
import { formatDateDDMMYYYY, toLocalISODate } from "../../utils/utils";
import { FaLock, FaClock, FaStickyNote, FaTrashAlt } from "react-icons/fa";

const WORK_HOURS = [
  "08:00", "09:00", "10:00", "11:00",
  "12:00", "13:00", "14:00", "15:00",
  "16:00", "17:00", "18:00", "19:00"
];

const CalendarioBloqueo = ({ role: initialRole }) => {
  const userStoredGlobal = JSON.parse(localStorage.getItem("user") || "{}");
  const isRecepcion = userStoredGlobal?.role === 'recepcionista';
  const [selectedRole, setSelectedRole] = useState(initialRole || 'fisioterapia');
  const [blockedDatesAdmin, setBlockedDatesAdmin] = useState([]);
  const [blockedHoursAdmin, setBlockedHoursAdmin] = useState({});
  const [blockedNotesAdmin, setBlockedNotesAdmin] = useState({});
  const [blockedDatesPaciente, setBlockedDatesPaciente] = useState([]);
  const [blockedHoursCitas, setBlockedHoursCitas] = useState({});
  const [selectedDay, setSelectedDay] = useState(null);
  const [selectedHours, setSelectedHours] = useState([]);
  const [noteText, setNoteText] = useState("");
  const [loading, setLoading] = useState(false);

  // Obtener bloqueos
  useEffect(() => {
    const fetchBlockedData = async () => {
      try {
        setLoading(true);
        const userStored = JSON.parse(localStorage.getItem("user"));
        const clientId = userStored?.client?._id || (typeof userStored?.client === "string" ? userStored.client : "");
        const query = clientId ? `?clientId=${clientId}` : "";
        const { data } = await api.get(`/horarios/${selectedRole}${query}`);
        setBlockedDatesAdmin(data.blockedDatesAdmin || []);
        setBlockedHoursAdmin(data.blockedHoursAdmin || {});
        setBlockedNotesAdmin(data.blockedNotesAdmin || {});
        setBlockedDatesPaciente(data.blockedDatesPaciente || []);
        setBlockedHoursCitas(data.blockedHoursCitas || {});
      } catch (err) {
        console.error("Error al obtener bloqueos:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchBlockedData();
  }, [selectedRole]);

  // Día lleno
  const isDayFullyBlocked = (fechaStr) => {
    const bloqueadas = (blockedHoursAdmin[fechaStr] || []).filter((h) => WORK_HOURS.includes(h));
    const citas = (blockedHoursCitas[fechaStr] || []).filter((h) => WORK_HOURS.includes(h));
    const totalOcupadas = new Set([...bloqueadas, ...citas]);
    return totalOcupadas.size >= WORK_HOURS.length;
  };

  // Clic en día
  const handleDayClick = (date) => {
    const fechaStr = toLocalISODate(date);
    const hoyStr = toLocalISODate(new Date());
    if (fechaStr < hoyStr) return; // no días pasados

    setSelectedDay(fechaStr);
    setSelectedHours((blockedHoursAdmin[fechaStr] || []).filter((h) => WORK_HOURS.includes(h)));
    setNoteText(blockedNotesAdmin[fechaStr] || "");
  };

  // Alternar hora
  const toggleHour = (hour) => {
    let updated;
    if (selectedHours.includes(hour)) {
      updated = selectedHours.filter((h) => h !== hour);
    } else {
      updated = [...selectedHours, hour];
    }
    setSelectedHours(updated);
  };

  // Guardar cambios
  const saveHours = async () => {
    if (!selectedDay) return;

    const userStored = JSON.parse(localStorage.getItem("user"));
    const clientId = userStored?.client?._id || (typeof userStored?.client === "string" ? userStored.client : "");

    const newBlockedHours = { ...blockedHoursAdmin, [selectedDay]: selectedHours };
    const newBlockedNotes = { ...blockedNotesAdmin, [selectedDay]: noteText };
    const newBlockedDates = Object.entries(newBlockedHours)
      .filter(([_, hours]) => hours.length > 0)
      .map(([day]) => day);

    try {
      await api.post(`/horarios/${selectedRole}`, {
        blockedDates: newBlockedDates,
        blockedHours: newBlockedHours,
        blockedNotes: newBlockedNotes,
        clientId
      });

      setBlockedDatesAdmin(newBlockedDates);
      setBlockedHoursAdmin(newBlockedHours);
      setBlockedNotesAdmin(newBlockedNotes);
      setSelectedDay(null);
      setSelectedHours([]);
      setNoteText("");
      showSuccess("Horario guardado", "Los bloqueos de horario se guardaron correctamente en la base de datos.");
    } catch (err) {
      console.error("Error al guardar bloqueos:", err);
      showError("Error al guardar", "No se pudieron guardar los bloqueos de horario.");
    }
  };

  // Eliminar todos los bloqueos de un día
  const deleteDayBlocks = async (fechaStr) => {
    const userStored = JSON.parse(localStorage.getItem("user"));
    const clientId = userStored?.client?._id || (typeof userStored?.client === "string" ? userStored.client : "");

    const newBlockedHours = { ...blockedHoursAdmin };
    delete newBlockedHours[fechaStr];
    const newBlockedNotes = { ...blockedNotesAdmin };
    delete newBlockedNotes[fechaStr];
    const newBlockedDates = blockedDatesAdmin.filter((day) => day !== fechaStr);

    try {
      setLoading(true);
      await api.post(`/horarios/${selectedRole}`, {
        blockedDates: newBlockedDates,
        blockedHours: newBlockedHours,
        blockedNotes: newBlockedNotes,
        clientId
      });

      setBlockedDatesAdmin(newBlockedDates);
      setBlockedHoursAdmin(newBlockedHours);
      setBlockedNotesAdmin(newBlockedNotes);
      showSuccess("Bloqueos eliminados", "Se eliminaron los bloqueos para este día en la base de datos.");
    } catch (err) {
      console.error("Error al eliminar bloqueos del día:", err);
      showError("Error al eliminar", "No se pudieron eliminar los bloqueos.");
    } finally {
      setLoading(false);
    }
  };

  const user = JSON.parse(localStorage.getItem("user"));
  const blockSundays = user?.client?.blockSundays;

  // ---- Clases visuales del calendario ----
  const tileClassName = ({ date }) => {
    const fechaStr = toLocalISODate(date);
    const hoyStr = toLocalISODate(new Date());

    if (blockSundays && date.getDay() === 0) return "sunday-blocked";

    // Días pasados → gris
    if (fechaStr < hoyStr) return "past-day";

    if (blockedDatesPaciente.includes(fechaStr)) return "blocked-paciente";
    if (isDayFullyBlocked(fechaStr)) return "blocked-admin";
    if (blockedDatesAdmin.includes(fechaStr)) return "blocked-admin";
    return "";
  };

  const tileDisabled = ({ date }) => {
    const fechaStr = toLocalISODate(date);
    const hoyStr = toLocalISODate(new Date());
    if (blockSundays && date.getDay() === 0) return true;
    return fechaStr < hoyStr;
  };

  return (
    <div className="container" style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
      <div style={{ width: '100%', maxWidth: '1100px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '2rem', padding: '1rem 0' }}>

        {/* Left Card: Calendar */}
        <div className="auth-card" style={{ marginTop: 0, padding: '2rem' }}>
          <div className="card-header-split" style={{ marginBottom: "1rem", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
            <h2 className="title_card" style={{ margin: 0 }}>Control de Horarios</h2>
            {isRecepcion && (
              <div style={{ display: 'inline-flex', background: 'rgba(0,0,0,0.06)', padding: '3px', borderRadius: '10px' }}>
                <button
                  type="button"
                  style={{
                    padding: '5px 14px',
                    fontSize: '0.82rem',
                    border: 'none',
                    borderRadius: '7px',
                    cursor: 'pointer',
                    background: selectedRole === 'fisioterapia' ? 'var(--primary)' : 'transparent',
                    color: selectedRole === 'fisioterapia' ? '#fff' : 'var(--text-muted)',
                    fontWeight: '700'
                  }}
                  onClick={() => {
                    setSelectedRole('fisioterapia');
                    setSelectedDay(null);
                    setSelectedHours([]);
                    setNoteText('');
                  }}
                >
                  Fisioterapia
                </button>
                <button
                  type="button"
                  style={{
                    padding: '5px 14px',
                    fontSize: '0.82rem',
                    border: 'none',
                    borderRadius: '7px',
                    cursor: 'pointer',
                    background: selectedRole === 'nutriologa' ? 'var(--primary)' : 'transparent',
                    color: selectedRole === 'nutriologa' ? '#fff' : 'var(--text-muted)',
                    fontWeight: '700'
                  }}
                  onClick={() => {
                    setSelectedRole('nutriologa');
                    setSelectedDay(null);
                    setSelectedHours([]);
                    setNoteText('');
                  }}
                >
                  Nutrición
                </button>
              </div>
            )}
          </div>
          <hr style={{ marginBottom: "1.5rem" }} />

          {loading && blockedDatesAdmin.length === 0 ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem 0' }}>
              <LoadingSpinner size="large" />
            </div>
          ) : (
            <Calendar
              onClickDay={handleDayClick}
              tileDisabled={tileDisabled}
              tileClassName={tileClassName}
            />
          )}

          <CalendarLegend showSundays={!!blockSundays} style={{ marginTop: '1.25rem' }} />
        </div>

        {/* Right Card: Hours Selector & Blocked Days Summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

          {selectedDay && (
            <div className="auth-card" style={{ marginTop: 0, padding: '2rem' }}>
              <div className="card-header-split" style={{ marginBottom: "1rem" }}>
                <h3 className="title_card" style={{ margin: 0, fontSize: '1.2rem' }}>
                  Bloquear horas para {formatDateDDMMYYYY(selectedDay)}
                </h3>
              </div>
              <hr style={{ marginBottom: "1.2rem" }} />

              <div className="hours-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', marginBottom: '1.5rem' }}>
                {WORK_HOURS.map((hour) => {
                  const hoyStr = toLocalISODate(new Date());
                  const bloqueadasPorPaciente = blockedHoursCitas[selectedDay]?.includes(hour);
                  const bloqueadasPorAdmin = selectedHours.includes(hour);

                  const isPastLimit = (() => {
                    if (selectedDay !== hoyStr) return false;
                    const now = new Date();
                    const currentHour = now.getHours();
                    const currentMinute = now.getMinutes();
                    const currentDecimal = currentHour + currentMinute / 60;

                    const [sHour, sMin] = hour.split(":").map(Number);
                    const slotDecimal = sHour + sMin / 60;

                    return slotDecimal < (currentDecimal - 2);
                  })();

                  const isDisabled = bloqueadasPorPaciente || isPastLimit;

                  return (
                    <button
                      key={hour}
                      type="button"
                      className={`hour-btn ${bloqueadasPorAdmin ? "blocked-admin-hour" : ""
                        } ${bloqueadasPorPaciente ? "blocked-paciente-hour" : ""
                        }`}
                      style={{
                        padding: '0.6rem 0.5rem',
                        fontSize: '0.85rem',
                        borderRadius: '6px',
                        border: '1px solid var(--border-light, #e2e8f0)',
                        background: bloqueadasPorAdmin
                          ? 'var(--primary, #5e50a1)'
                          : bloqueadasPorPaciente
                            ? 'rgba(239, 68, 68, 0.1)'
                            : isPastLimit
                              ? 'rgba(226, 232, 240, 0.4)'
                              : 'transparent',
                        color: bloqueadasPorAdmin
                          ? '#ffffff'
                          : bloqueadasPorPaciente
                            ? 'var(--danger, #ef4444)'
                            : isPastLimit
                              ? 'var(--text-muted, #94a3b8)'
                              : 'var(--text-main)',
                        cursor: isDisabled ? 'not-allowed' : 'pointer',
                        transition: 'all 0.2s',
                        fontWeight: bloqueadasPorAdmin || bloqueadasPorPaciente ? '600' : 'normal',
                      }}
                      onClick={() => !isDisabled && toggleHour(hour)}
                      disabled={isDisabled}
                    >
                      {hour} {bloqueadasPorPaciente ? "(Cita)" : isPastLimit ? "(Pasada)" : ""}
                    </button>
                  );
                })}
              </div>

              <div style={{ marginBottom: "1.2rem", textAlign: "left" }}>
                <label className="form-label" style={{ fontSize: "0.8rem", marginBottom: "0.3rem", display: "block", color: "var(--text-muted)" }}>
                  Nota del bloqueo (Se mostrará en el calendario público):
                </label>
                <textarea
                  className="textarea"
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Ej. Fuera por capacitación / Vacaciones"
                  style={{ minHeight: "55px", fontSize: "0.85rem", padding: "0.4rem 0.6rem" }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="save-btn"
                  style={{ background: "#64748b", margin: 0, flex: 1 }}
                  onClick={() => { setSelectedDay(null); setSelectedHours([]); }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="save-btn"
                  onClick={saveHours}
                  disabled={loading}
                  style={{ margin: 0, flex: 2, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  {loading ? <LoadingSpinner size="small" color="#fff" /> : "Guardar Cambios"}
                </button>
              </div>
            </div>
          )}

          {/* Blocked Days Summary Card */}
          <div className="auth-card" style={{ marginTop: 0, padding: '2rem', flex: 1 }}>
            {(() => {
              const hoyStr = toLocalISODate(new Date());
              const activeBlockedDates = blockedDatesAdmin
                .filter((dateStr) => dateStr >= hoyStr)
                .sort();

              return (
                <>
                  <div className="card-header-split" style={{ marginBottom: "1rem" }}>
                    <h3 className="title_card" style={{ margin: 0, fontSize: '1.2rem' }}>
                      Resumen de Bloqueos
                    </h3>
                    <span className="subtitle-card-badge">
                      {activeBlockedDates.length} días bloqueados
                    </span>
                  </div>
                  <hr style={{ marginBottom: "1.2rem" }} />

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '350px', overflowY: 'auto', paddingRight: '4px' }}>
                    {activeBlockedDates.length === 0 ? (
                      <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '2rem 0', fontSize: '0.9rem' }}>
                        No tienes días futuros con bloqueos activos.
                      </p>
                    ) : (
                      activeBlockedDates.map((dateStr) => {
                        const hours = (blockedHoursAdmin[dateStr] || []).filter((h) => WORK_HOURS.includes(h));
                        const isFull = hours.length >= WORK_HOURS.length;
                        return (
                          <div
                            key={dateStr}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.85rem 1rem',
                              borderRadius: '8px',
                              background: 'rgba(94, 80, 161, 0.03)',
                              border: '1px solid var(--border-light, #e2e8f0)'
                            }}
                          >
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1, minWidth: 0 }}>
                              <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>{formatDateDDMMYYYY(dateStr)}</span>
                              <span style={{ fontSize: '0.8rem', color: isFull ? 'var(--danger, #ef4444)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                {isFull ? <><FaLock size={11} /> Día Completo Bloqueado</> : <><FaClock size={11} /> Horas: {hours.join(", ")}</>}
                              </span>
                              {blockedNotesAdmin[dateStr] && (
                                <span style={{ fontSize: '0.75rem', color: 'var(--primary)', fontStyle: 'italic', wordBreak: 'break-word', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <FaStickyNote size={11} /> Nota: {blockedNotesAdmin[dateStr]}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => deleteDayBlocks(dateStr)}
                              style={{
                                background: 'rgba(239, 68, 68, 0.1)',
                                color: 'var(--danger, #ef4444)',
                                border: 'none',
                                borderRadius: '6px',
                                width: '32px',
                                height: '32px',
                                display: 'flex',
                                alignItems: 'center',
                                justifySelf: 'center',
                                justifyContent: 'center',
                                cursor: 'pointer',
                                fontSize: '0.85rem',
                                transition: 'all 0.2s'
                              }}
                              title="Eliminar bloqueos de este día"
                            >
                              <FaTrashAlt size={12} />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              );
            })()}
          </div>

        </div>

      </div>
    </div>
  );
};

export default CalendarioBloqueo;
