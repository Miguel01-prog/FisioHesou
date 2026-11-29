import React, { useState, useEffect } from "react";
import ReactDOM from "react-dom";
import {
  FiCheckCircle,
  FiDollarSign,
  FiCreditCard,
  FiSend,
  FiTag,
  FiUser,
  FiClock,
  FiAlertCircle,
  FiPackage,
  FiX,
  FiShield
} from "react-icons/fi";
import api from "../../api.js";
import "./ModalCompletarSesion.css";

export default function ModalCompletarSesion({
  isOpen,
  onClose,
  patient,
  onSuccess,
  onSessionCompleted
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const [estadoSesion, setEstadoSesion] = useState(null);
  const [monto, setMonto] = useState("");
  const [metodoPago, setMetodoPago] = useState("efectivo");
  const [notas, setNotas] = useState("");

  // Bloquear scroll de fondo mientras el modal está activo
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "unset";
    }
    return () => {
      document.body.style.overflow = "unset";
    };
  }, [isOpen]);

  // Normalizar datos del paciente independientemente de cómo se mandó
  const patientObj = typeof patient === "object" && patient !== null
    ? patient
    : { id: patient, _id: patient, name: "Paciente" };

  const citaId = patientObj._id || patientObj.id || patientObj.citaId || (typeof patient === "string" ? patient : null);
  const identificadorPaciente = patientObj.identificadorPaciente || patientObj.patientId || estadoSesion?.paciente?.identificadorPaciente || citaId || "";
  const pacienteNombre = patientObj.name || patientObj.nombres || patientObj.pacienteNombre || estadoSesion?.paciente?.pacienteNombre || "Paciente";
  const pacienteHora = patientObj.hour || patientObj.horaCita || "Hoy";

  useEffect(() => {
    if (!isOpen || !patient) return;

    const fetchEstado = async () => {
      try {
        setLoading(true);
        setErrorMsg("");

        const idTarget = identificadorPaciente || citaId;
        const areaTarget = patientObj.area || "fisioterapia";

        const res = await api.get(
          `/suscripciones-pacientes/paciente/${idTarget}/estado-sesion?area=${areaTarget}`
        );

        if (res.data && res.data.ok) {
          const data = res.data;
          setEstadoSesion(data);

          const pacPaquete = data.paquete;
          if (data.tienePaquete && pacPaquete && pacPaquete.sesionesRestantes > 0) {
            const estaPagado = pacPaquete.estadoPago === "pagado" || (pacPaquete.saldoPendiente !== undefined && pacPaquete.saldoPendiente <= 0);
            if (!estaPagado) {
              const pend = pacPaquete.saldoPendiente > 0 ? pacPaquete.saldoPendiente : pacPaquete.costoTotal;
              setMonto(pend || 0);
              setMetodoPago("efectivo");
            } else {
              setMonto(0);
              setMetodoPago("sesion_paquete");
            }
          } else {
            // Sin paquete: cobrar consulta normal
            setMonto(data.costoConsulta || 500);
            setMetodoPago("efectivo");
          }
          setNotas("");
        }
      } catch (err) {
        console.error("Error al consultar estado de sesión:", err);
        setErrorMsg("No se pudo obtener información del paquete. Puedes registrar el cobro manualmente.");
        setMonto(500);
        setMetodoPago("efectivo");
      } finally {
        setLoading(false);
      }
    };

    fetchEstado();
  }, [isOpen, patient]);

  if (!isOpen || !patient) return null;

  const paquete = estadoSesion?.paquete;
  const tienePaqueteValido = estadoSesion?.tienePaquete && paquete && paquete.sesionesRestantes > 0;
  const paqueteEstaPagado = tienePaqueteValido && (paquete.estadoPago === "pagado" || (paquete.saldoPendiente !== undefined && paquete.saldoPendiente <= 0));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!citaId) {
      setErrorMsg("No se detectó el identificador de la cita a completar.");
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg("");

      let payload = {};

      if (tienePaqueteValido) {
        if (!paqueteEstaPagado) {
          const montoNum = Number(monto);
          if (isNaN(montoNum) || montoNum <= 0) {
            setErrorMsg("Por favor ingresa el monto a cobrar para el pago del paquete.");
            setSubmitting(false);
            return;
          }
          payload = {
            citaId,
            identificadorPaciente,
            pacienteNombre,
            tipoAccion: "paquete",
            suscripcionId: paquete._id,
            monto: montoNum,
            metodoPago: metodoPago || "efectivo",
            notas: notas.trim(),
            area: patientObj.area || "fisioterapia"
          };
        } else {
          // Paquete ya pagado: solo descontar sesión
          payload = {
            citaId,
            identificadorPaciente,
            pacienteNombre,
            tipoAccion: "paquete",
            suscripcionId: paquete._id,
            monto: 0,
            metodoPago: "sesion_paquete",
            notas: notas.trim(),
            area: patientObj.area || "fisioterapia"
          };
        }
      } else {
        // Consulta normal sin paquete
        const montoNum = Number(monto);
        if (isNaN(montoNum) || montoNum < 0) {
          setErrorMsg("Por favor ingresa un monto válido para la consulta.");
          setSubmitting(false);
          return;
        }
        payload = {
          citaId,
          identificadorPaciente,
          pacienteNombre,
          tipoAccion: "cobro",
          suscripcionId: null,
          monto: montoNum,
          metodoPago: metodoPago || "efectivo",
          notas: notas.trim(),
          area: patientObj.area || "fisioterapia"
        };
      }

      const res = await api.post("/movimientos-caja/completar-sesion", payload);

      if (res.data && res.data.ok) {
        const completedData = {
          ...patientObj,
          id: citaId,
          _id: citaId,
          name: pacienteNombre,
          actionType: tienePaqueteValido ? "paquete" : "cobro",
          movimiento: res.data.movimiento
        };

        if (typeof onSuccess === "function") {
          onSuccess(completedData);
        }
        if (typeof onSessionCompleted === "function") {
          onSessionCompleted(completedData);
        }
        if (typeof onClose === "function") {
          onClose();
        }
      } else {
        setErrorMsg(res.data?.message || "Error al completar la sesión");
      }
    } catch (err) {
      console.error("Error al completar sesión:", err);
      setErrorMsg(err.response?.data?.message || "Error al procesar la sesión");
    } finally {
      setSubmitting(false);
    }
  };

  const modalNode = (
    <div className="modal-sesion-backdrop">
      <div className="modal-sesion-card animate-scale-up">
        {/* Header */}
        <div className="modal-sesion-header">
          <div className="header-info">
            <h2 className="title">
              <FiCheckCircle className="icon-success" /> Completar Sesión y Registrar
            </h2>
            <p className="subtitle">
              Paciente: <strong>{pacienteNombre}</strong> • Hora: {pacienteHora}
            </p>
          </div>
          <button className="btn-close-modal" onClick={onClose} disabled={submitting}>
            <FiX size={20} />
          </button>
        </div>

        {/* Content Body */}
        {loading ? (
          <div className="modal-sesion-loading">
            <div className="spinner-teal"></div>
            <h4>Verificando paquete y estado de pago del paciente...</h4>
            <p>Comprobando si cuenta con sesiones y si el paquete ya fue liquidado.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="modal-sesion-form">
            {errorMsg && (
              <div className="alert-error-box">
                <FiAlertCircle size={18} />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* CASO A: PACIENTE CUENTA CON PAQUETE ACTIVO */}
            {tienePaqueteValido ? (
              <div className="paquete-detected-section">
                {/* Tarjeta Visual del Paquete */}
                <div className={`paquete-card-glow ${paqueteEstaPagado ? "paquete-glow-pagado" : "paquete-glow-pendiente"}`}>
                  <div className="paquete-card-top">
                    <span className={paqueteEstaPagado ? "badge-paquete-pagado" : "badge-paquete-pendiente"}>
                      {paqueteEstaPagado ? <FiShield size={14} /> : <FiAlertCircle size={14} />}
                      {paqueteEstaPagado ? "Paquete Pagado" : "Pago de Paquete Pendiente"}
                    </span>
                    <span className="paquete-restantes-pill">
                      <strong>{paquete.sesionesRestantes}</strong> de {paquete.sesionesTotales} sesiones disponibles
                    </span>
                  </div>

                  <h3 className="paquete-plan-nombre">{paquete.planNombre}</h3>

                  <div className="paquete-progress-bar-wrap">
                    <div
                      className="paquete-progress-bar"
                      style={{
                        width: `${Math.min(
                          100,
                          (paquete.sesionesUsadas / paquete.sesionesTotales) * 100
                        )}%`
                      }}
                    ></div>
                  </div>
                  <div className="paquete-stats-foot">
                    <span>{paquete.sesionesUsadas} sesiones consumidas</span>
                    <span>Quedarán {paquete.sesionesRestantes - 1} tras esta cita</span>
                  </div>
                </div>

                {/* SUB-CASO A1: PAQUETE PAGADO (Sesiones subsecuentes) -> No requiere cobro ni cajas adicionales */}
                {paqueteEstaPagado ? null : (
                  /* SUB-CASO A2: PAQUETE PENDIENTE DE PAGO (1er Cobro directo) */
                  <div className="cobro-paquete-inicial animate-fade-in" style={{ marginTop: "0.5rem" }}>
                    <div className="cobro-form-section">
                      <div className="input-group-row">
                        <div className="input-group">
                          <label className="input-label">Monto a Cobrar (Solo lectura)</label>
                          <div className="monto-readonly-box">
                            <div className="monto-readonly-val">
                              <span className="currency">$</span>
                              <span className="amount">{Number(monto) || 0}</span>
                              <span className="tag">MXN</span>
                            </div>
                            <span className="sugerencia-tarifa">
                              Costo total del paquete: ${paquete.costoTotal} MXN
                            </span>
                          </div>
                        </div>

                        <div className="input-group">
                          <label className="input-label">Método de Pago *</label>
                          <div className="metodos-grid">
                            <button
                              type="button"
                              className={`metodo-btn ${metodoPago === "efectivo" ? "selected" : ""}`}
                              onClick={() => setMetodoPago("efectivo")}
                            >
                              <FiDollarSign size={16} /> Efectivo
                            </button>
                            <button
                              type="button"
                              className={`metodo-btn ${metodoPago === "tarjeta" ? "selected" : ""}`}
                              onClick={() => setMetodoPago("tarjeta")}
                            >
                              <FiCreditCard size={16} /> Tarjeta
                            </button>
                            <button
                              type="button"
                              className={`metodo-btn ${metodoPago === "transferencia" ? "selected" : ""}`}
                              onClick={() => setMetodoPago("transferencia")}
                            >
                              <FiSend size={16} /> Transferencia
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="input-group" style={{ marginTop: "0.85rem" }}>
                        <label className="input-label">Notas u Observaciones (Opcional)</label>
                        <input
                          type="text"
                          placeholder="Ej. Recibo de paquete, folio de transferencia, etc."
                          value={notas}
                          onChange={(e) => setNotas(e.target.value)}
                          className="input-text"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* CASO B: PACIENTE NO TIENE PAQUETE ACTIVO (Cobro de consulta individual) */
              <div className="sin-paquete-section">
                <div style={{ marginBottom: "0.75rem", display: "flex", alignItems: "center", gap: "0.5rem", color: "#64748b", fontSize: "0.875rem" }}>
                  <FiTag size={16} style={{ color: "#0d9488" }} />
                  <span>Cobro de consulta individual (sin paquete activo)</span>
                </div>

                <div className="cobro-form-section animate-fade-in">
                  <div className="input-group-row">
                    <div className="input-group">
                      <label className="input-label">Monto de Consulta (Solo lectura)</label>
                      <div className="monto-readonly-box">
                        <div className="monto-readonly-val">
                          <span className="currency">$</span>
                          <span className="amount">{Number(monto) || 0}</span>
                          <span className="tag">MXN</span>
                        </div>
                        {estadoSesion?.nombreConsulta && (
                          <span className="sugerencia-tarifa">
                            Tarifa: {estadoSesion.nombreConsulta}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="input-group">
                      <label className="input-label">Método de Pago *</label>
                      <div className="metodos-grid">
                        <button
                          type="button"
                          className={`metodo-btn ${metodoPago === "efectivo" ? "selected" : ""}`}
                          onClick={() => setMetodoPago("efectivo")}
                        >
                          <FiDollarSign size={16} /> Efectivo
                        </button>
                        <button
                          type="button"
                          className={`metodo-btn ${metodoPago === "tarjeta" ? "selected" : ""}`}
                          onClick={() => setMetodoPago("tarjeta")}
                        >
                          <FiCreditCard size={16} /> Tarjeta
                        </button>
                        <button
                          type="button"
                          className={`metodo-btn ${metodoPago === "transferencia" ? "selected" : ""}`}
                          onClick={() => setMetodoPago("transferencia")}
                        >
                          <FiSend size={16} /> Transferencia
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="input-group" style={{ marginTop: "0.85rem" }}>
                    <label className="input-label">Notas u Observaciones (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ej. Recibo emitido, descuento autorizado, etc."
                      value={notas}
                      onChange={(e) => setNotas(e.target.value)}
                      className="input-text"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="modal-sesion-footer">
              <button
                type="button"
                className="btn-cancelar"
                onClick={onClose}
                disabled={submitting}
              >
                Cancelar
              </button>

              <button
                type="submit"
                className={`btn-confirmar ${
                  tienePaqueteValido && paqueteEstaPagado
                    ? "btn-confirmar-descuento"
                    : "btn-confirmar-cobro"
                }`}
                disabled={submitting}
              >
                {submitting ? (
                  "Procesando..."
                ) : tienePaqueteValido ? (
                  paqueteEstaPagado ? (
                    <>
                      <FiCheckCircle size={18} /> Descontar Sesión y Concluir Cita
                    </>
                  ) : (
                    <>
                      <FiDollarSign size={18} /> Cobrar Paquete (${Number(monto) || 0}) y Descontar 1ª Sesión
                    </>
                  )
                ) : (
                  <>
                    <FiDollarSign size={18} /> Registrar Cobro (${Number(monto) || 0}) y Completar
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined"
    ? ReactDOM.createPortal(modalNode, document.body)
    : modalNode;
}
