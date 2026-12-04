import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import api from "../../api";
import {
  FaEye,
  FaPlus,
  FaCalendarAlt,
  FaDumbbell,
  FaChevronDown,
  FaChevronUp,
  FaCopy,
  FaStickyNote
} from "react-icons/fa";
import LoadingSpinner from "../layout/LoadingSpinner";
import { formatDateDDMMYYYY, deobfuscateId } from "../../utils/utils";

const ListaPlanesPaciente = () => {
  const { id: rawId } = useParams();
  const id = deobfuscateId(rawId);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [planes, setPlanes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [expandedPlanId, setExpandedPlanId] = useState(null);

  useEffect(() => {
    cargarPlanes();
  }, [id]);

  const cargarPlanes = async () => {
    try {
      setCargando(true);
      const res = await api.get(`/planes/paciente/${id}`);
      const list = res.data.planes || [];
      setPlanes(list);
      if (list.length > 0) {
        setExpandedPlanId(list[0]._id);
      }
    } catch (err) {
      console.error("Error al cargar planes:", err);
    } finally {
      setCargando(false);
    }
  };

  const formatTime = (dateVal) => {
    if (!dateVal) return "";
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
  };

  const rolePath = user?.role || user?.rol || "fisioterapeuta";

  return (
    <div className="auth-wrapper-content">
      <div className="cards-column" style={{ width: "100%", maxWidth: "1050px", margin: "0 auto" }}>
        <div className="auth-card auth-card-detail" style={{ width: "100%" }}>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "0.75rem" }}>
            <div>
              <h2 className="title_card" style={{ margin: 0 }}>
                Historial de Planes de Tratamiento
              </h2>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.84rem", color: "var(--text-muted)" }}>
                Cada modificación genera una nueva versión para conservar intacto el historial clínico del paciente.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary glow-pulse-purple"
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
              onClick={() => navigate(`/${rolePath}/crear-plan/${id}`)}
            >
              <FaPlus size={12} /> Crear Nuevo Plan
            </button>
          </div>

          <hr style={{ marginBottom: "1.25rem" }} />

          {cargando ? (
            <div style={{ display: "flex", justifyContent: "center", padding: "36px 20px" }}>
              <LoadingSpinner size="large" />
            </div>
          ) : planes.length === 0 ? (
            <div style={{
              textAlign: "center",
              padding: "2.5rem 1.5rem",
              borderRadius: "12px",
              border: "1px dashed var(--border-light, #cbd5e1)",
              color: "var(--text-muted)"
            }}>
              <FaDumbbell size={28} style={{ opacity: 0.45, marginBottom: "0.65rem" }} />
              <p style={{ margin: 0, fontWeight: 600 }}>No hay planes de tratamiento registrados para este paciente.</p>
              <p style={{ margin: "4px 0 0 0", fontSize: "0.84rem" }}>
                Haz clic en <strong>+ Crear Nuevo Plan</strong> para asignar su rutina de ejercicios.
              </p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem", width: "100%" }}>
              {planes.map((item, idx) => {
                const isLatest = idx === 0;
                const versionNumber = planes.length - idx;
                const isExpanded = expandedPlanId === item._id;
                const ejercicios = Array.isArray(item.ejercicios) ? item.ejercicios : [];
                const horaCreacion = formatTime(item.fechaCreacion);

                return (
                  <div
                    key={item._id}
                    style={{
                      borderRadius: "14px",
                      border: isLatest
                        ? "1.5px solid rgba(94, 80, 161, 0.35)"
                        : "1px solid var(--border-light, rgba(148, 163, 184, 0.25))",
                      background: isLatest
                        ? "rgba(94, 80, 161, 0.03)"
                        : "var(--card-bg, rgba(255, 255, 255, 0.6))",
                      padding: "1.15rem 1.25rem",
                      boxShadow: "var(--shadow-sm)",
                      transition: "all 0.2s ease"
                    }}
                  >
                    {/* Cabecera de la tarjeta del plan */}
                    <div style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.85rem"
                    }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 260px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span style={{
                            fontSize: "0.75rem",
                            fontWeight: 800,
                            padding: "3px 10px",
                            borderRadius: "999px",
                            background: isLatest ? "rgba(16, 185, 129, 0.14)" : "rgba(148, 163, 184, 0.16)",
                            color: isLatest ? "#059669" : "#64748b",
                            letterSpacing: "0.2px"
                          }}>
                            Plan #{versionNumber} • {isLatest ? "Vigente" : "Histórico"}
                          </span>

                          <span style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            fontSize: "0.88rem",
                            fontWeight: 700,
                            color: "var(--text-main)"
                          }}>
                            <FaCalendarAlt size={12} style={{ color: "var(--primary)" }} />
                            {formatDateDDMMYYYY(item.fechaCreacion)}
                            {horaCreacion && (
                              <span style={{ fontWeight: 500, color: "var(--text-muted)", fontSize: "0.8rem" }}>
                                ({horaCreacion})
                              </span>
                            )}
                          </span>

                          <span style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            fontSize: "0.78rem",
                            fontWeight: 700,
                            padding: "2px 9px",
                            borderRadius: "8px",
                            background: "rgba(99, 102, 241, 0.1)",
                            color: "var(--primary)"
                          }}>
                            <FaDumbbell size={11} /> {ejercicios.length} {ejercicios.length === 1 ? "ejercicio" : "ejercicios"}
                          </span>
                        </div>

                        {/* Vista previa rápida de nombres de ejercicios */}
                        {!isExpanded && ejercicios.length > 0 && (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", marginTop: "2px" }}>
                            {ejercicios.slice(0, 5).map((ejItem, eIdx) => (
                              <span
                                key={eIdx}
                                style={{
                                  fontSize: "0.75rem",
                                  padding: "2px 8px",
                                  borderRadius: "6px",
                                  background: "rgba(148, 163, 184, 0.12)",
                                  color: "var(--text-main)",
                                  fontWeight: 500
                                }}
                              >
                                {ejItem.ejercicio?.nombre || "Ejercicio"}
                              </span>
                            ))}
                            {ejercicios.length > 5 && (
                              <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", fontWeight: 600, alignSelf: "center" }}>
                                +{ejercicios.length - 5} más
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Acciones */}
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => setExpandedPlanId(isExpanded ? null : item._id)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            padding: "0.48rem 0.85rem",
                            borderRadius: "8px",
                            border: "1px solid var(--border-light, rgba(148, 163, 184, 0.3))",
                            background: "transparent",
                            color: "var(--text-main)",
                            fontSize: "0.8rem",
                            fontWeight: 600,
                            cursor: "pointer"
                          }}
                        >
                          {isExpanded ? <FaChevronUp size={11} /> : <FaChevronDown size={11} />}
                          {isExpanded ? "Ocultar" : "Resumen"}
                        </button>

                        <button
                          type="button"
                          onClick={() => navigate(`/${rolePath}/plan-documento/${item._id}`)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "0.48rem 0.9rem",
                            borderRadius: "8px",
                            border: "1px solid rgba(94, 80, 161, 0.25)",
                            background: "rgba(94, 80, 161, 0.1)",
                            color: "var(--primary, #5e50a1)",
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            cursor: "pointer"
                          }}
                          title="Ver documento completo o imprimir"
                        >
                          <FaEye size={13} /> Ver Plan
                        </button>

                        <button
                          type="button"
                          onClick={() => navigate(`/${rolePath}/editar-plan/${item._id}`)}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "0.48rem 0.9rem",
                            borderRadius: "8px",
                            border: "1px solid rgba(14, 165, 233, 0.3)",
                            background: "rgba(14, 165, 233, 0.1)",
                            color: "#0284c7",
                            fontSize: "0.82rem",
                            fontWeight: 700,
                            cursor: "pointer"
                          }}
                          title="Editar tomando este plan como base (crea un nuevo registro sin alterar el anterior)"
                        >
                          <FaCopy size={12} /> Nueva Versión
                        </button>
                      </div>
                    </div>

                    {/* Detalle expandido de ejercicios y notas */}
                    {isExpanded && (
                      <div style={{
                        marginTop: "1rem",
                        paddingTop: "0.95rem",
                        borderTop: "1px dashed var(--border-light, rgba(148, 163, 184, 0.3))",
                        display: "flex",
                        flexDirection: "column",
                        gap: "0.75rem"
                      }}>
                        {item.notasGenerales && item.notasGenerales.trim() !== "" && (
                          <div style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: "8px",
                            padding: "0.65rem 0.85rem",
                            borderRadius: "8px",
                            background: "rgba(245, 158, 11, 0.08)",
                            border: "1px solid rgba(245, 158, 11, 0.2)",
                            fontSize: "0.82rem",
                            color: "var(--text-main)"
                          }}>
                            <FaStickyNote size={13} style={{ color: "#d97706", marginTop: "2px", flexShrink: 0 }} />
                            <div>
                              <strong>Indicaciones generales:</strong> {item.notasGenerales}
                            </div>
                          </div>
                        )}

                        <div style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                          gap: "0.65rem"
                        }}>
                          {ejercicios.map((ejItem, eIdx) => (
                            <div
                              key={eIdx}
                              style={{
                                padding: "0.7rem 0.85rem",
                                borderRadius: "10px",
                                background: "rgba(255, 255, 255, 0.7)",
                                border: "1px solid var(--border-light, rgba(148, 163, 184, 0.22))",
                                display: "flex",
                                flexDirection: "column",
                                gap: "4px"
                              }}
                            >
                              <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "var(--primary)" }}>
                                {eIdx + 1}. {ejItem.ejercicio?.nombre || "Ejercicio"}
                              </div>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", fontSize: "0.76rem", color: "var(--text-muted)" }}>
                                {ejItem.series && <span><strong>Series:</strong> {ejItem.series}</span>}
                                {ejItem.repeticiones && <span><strong>Reps:</strong> {ejItem.repeticiones}</span>}
                                {ejItem.frecuencia && <span><strong>Frec:</strong> {ejItem.frecuencia}</span>}
                              </div>
                              {ejItem.notas && (
                                <div style={{ fontSize: "0.75rem", color: "var(--text-main)", fontStyle: "italic", marginTop: "2px" }}>
                                  “{ejItem.notas}”
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default ListaPlanesPaciente;
