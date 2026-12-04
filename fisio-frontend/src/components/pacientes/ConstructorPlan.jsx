import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import api from "../../api";
import LoadingSpinner from "../layout/LoadingSpinner";
import { showError, showSuccess } from "../../utils/alerts";
import { FaPlus, FaTrash, FaDumbbell, FaCamera, FaSearch, FaCheck, FaArrowUp, FaArrowDown, FaTimes } from "react-icons/fa";
import {
  deobfuscateId,
  resolveExerciseImage,
  compressImageToBase64,
  saveExerciseImageCache,
  getExerciseImageCache
} from "../../utils/utils.js";

const ConstructorPlan = () => {
  const { id: rawId, idPlan } = useParams();
  const id = deobfuscateId(rawId);
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ejerciciosCatalogo, setEjerciciosCatalogo] = useState([]);
  const [cargandoCatalogo, setCargandoCatalogo] = useState(true);
  const [cargandoPlan, setCargandoPlan] = useState(Boolean(idPlan));
  const [pacienteIdState, setPacienteIdState] = useState(id || "");
  const [failedImages, setFailedImages] = useState({});
  const replaceInputRef = useRef(null);
  const [ejercicioParaImagen, setEjercicioParaImagen] = useState(null);
  const [subiendoImagenId, setSubiendoImagenId] = useState(null);
  
  // Estado del Plan
  const [notasGenerales, setNotasGenerales] = useState("");
  const [ejerciciosPlan, setEjerciciosPlan] = useState([]);
  const [planOrigenFecha, setPlanOrigenFecha] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [busquedaCatalogo, setBusquedaCatalogo] = useState("");
  const [busquedaRapida, setBusquedaRapida] = useState("");
  const [mostrarDropdownRapido, setMostrarDropdownRapido] = useState(false);
  const quickSearchRef = useRef(null);

  const customStyles = `
    .plan-exercise-card {
      background: var(--card-bg, rgba(255,255,255,0.02));
      border: 1px solid var(--border-light, rgba(255,255,255,0.08));
      border-radius: 12px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      box-shadow: var(--shadow-sm);
    }
    .plan-exercise-card:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-md);
      border-color: rgba(139, 92, 246, 0.25) !important;
    }
    .plan-exercise-card:hover .exercise-img {
      transform: scale(1.04);
    }
    .add-to-plan-btn:hover {
      background: var(--primary-hover, #7c3aed) !important;
      transform: translateY(-1px);
    }
  `;

  useEffect(() => {
    cargarDatos();
  }, [idPlan]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (quickSearchRef.current && !quickSearchRef.current.contains(event.target)) {
        setMostrarDropdownRapido(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const cargarDatos = async () => {
    setCargandoCatalogo(true);
    if (idPlan) {
      setCargandoPlan(true);
    }

    // Cargar plan y catálogo en paralelo para no bloquear Ejercicios Asignados
    const promCatalogo = api
      .get("/ejercicios")
      .then((resCat) => {
        setEjerciciosCatalogo(resCat.data.ejercicios || []);
      })
      .catch((err) => {
        console.error(err);
        showError("Error", "No se pudo cargar el catálogo de ejercicios.");
      })
      .finally(() => {
        setCargandoCatalogo(false);
      });

    const promPlan = idPlan
      ? api
          .get(`/planes/${idPlan}`)
          .then((resPlan) => {
            const plan = resPlan.data.plan;
            setNotasGenerales(plan.notasGenerales || "");
            setPlanOrigenFecha(plan.fechaCreacion || null);
            if (plan.identificadorPaciente) {
              setPacienteIdState(plan.identificadorPaciente);
            }

            const ejerciciosCargados = (plan.ejercicios || []).map((e) => ({
              ejercicio: e.ejercicio,
              series: e.series || "",
              repeticiones: e.repeticiones || "",
              frecuencia: e.frecuencia || "",
              notas: e.notas || ""
            }));
            setEjerciciosPlan(ejerciciosCargados);
          })
          .catch((err) => {
            console.error(err);
            showError("Error", "No se pudieron cargar los ejercicios asignados del plan.");
          })
          .finally(() => {
            setCargandoPlan(false);
          })
      : Promise.resolve();

    await Promise.all([promPlan, promCatalogo]);
  };

  const handleTriggerImagen = (ej) => {
    if (!ej) return;
    setEjercicioParaImagen(ej);
    if (replaceInputRef.current) {
      replaceInputRef.current.value = "";
      replaceInputRef.current.click();
    }
  };

  const handleReemplazarImagen = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !ejercicioParaImagen) return;

    const targetEj = ejercicioParaImagen;
    setSubiendoImagenId(targetEj._id);
    try {
      const base64DataUrl = await compressImageToBase64(file);
      saveExerciseImageCache(targetEj, base64DataUrl);

      setEjerciciosPlan((prev) =>
        prev.map((item) =>
          item.ejercicio?._id === targetEj._id
            ? { ...item, ejercicio: { ...item.ejercicio, imagenUrl: base64DataUrl, imagenBase64: base64DataUrl } }
            : item
        )
      );
      setEjerciciosCatalogo((prev) =>
        prev.map((item) =>
          item._id === targetEj._id
            ? { ...item, imagenUrl: base64DataUrl, imagenBase64: base64DataUrl }
            : item
        )
      );
      setFailedImages((prev) => ({ ...prev, [targetEj._id]: false }));

      if (targetEj._id) {
        const formData = new FormData();
        formData.append("nombre", targetEj.nombre || "");
        formData.append("descripcion", targetEj.descripcion || "");
        formData.append("imagen", file);
        formData.append("imagenBase64", base64DataUrl);
        formData.append("imagenUrl", base64DataUrl);
        try {
          await api.put(`/ejercicios/${targetEj._id}`, formData, {
            headers: { "Content-Type": "multipart/form-data" }
          });
        } catch (putErr) {
          console.warn("Imagen guardada en caché local:", putErr);
        }
      }

      showSuccess("Imagen actualizada", `Se asignó la imagen a "${targetEj.nombre}".`);
    } catch (err) {
      console.error(err);
      showError("Error", "No se pudo cargar la imagen.");
    } finally {
      setSubiendoImagenId(null);
      setEjercicioParaImagen(null);
    }
  };

  const estaEnElPlan = (ejercicioId) =>
    ejerciciosPlan.some((e) => e.ejercicio?._id === ejercicioId);

  const toggleEjercicioEnPlan = (ejercicio) => {
    if (!ejercicio?._id) return;
    if (estaEnElPlan(ejercicio._id)) {
      setEjerciciosPlan((prev) => prev.filter((e) => e.ejercicio?._id !== ejercicio._id));
      return;
    }

    setEjerciciosPlan((prev) => [
      ...prev,
      {
        ejercicio,
        series: "",
        repeticiones: "",
        frecuencia: "",
        notas: ""
      }
    ]);
  };

  const moverEjercicio = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= ejerciciosPlan.length) return;
    setEjerciciosPlan((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const filtrarCatalogo = (query) => {
    const q = (query || "").trim().toLowerCase();
    if (!q) return ejerciciosCatalogo;
    return ejerciciosCatalogo.filter((ej) => {
      const nombre = (ej.nombre || "").toLowerCase();
      const desc = (ej.descripcion || "").toLowerCase();
      return nombre.includes(q) || desc.includes(q);
    });
  };

  const ejerciciosFiltradosModal = filtrarCatalogo(busquedaCatalogo);
  const ejerciciosFiltradosRapidos = filtrarCatalogo(busquedaRapida).slice(0, 8);

  const quitarEjercicio = (index) => {
    const nuevoPlan = [...ejerciciosPlan];
    nuevoPlan.splice(index, 1);
    setEjerciciosPlan(nuevoPlan);
  };

  const handleChangeIndicaciones = (index, campo, valor) => {
    const nuevoPlan = [...ejerciciosPlan];
    nuevoPlan[index][campo] = valor;
    setEjerciciosPlan(nuevoPlan);
  };

  const guardarPlan = async () => {
    if (ejerciciosPlan.length === 0) {
      showError("Plan vacío", "Agrega al menos un ejercicio al plan.");
      return;
    }

    const finalPacienteId = id || pacienteIdState;

    setGuardando(true);
    try {
      const payload = {
        identificadorPaciente: finalPacienteId,
        notasGenerales,
        ...(idPlan ? { planOrigenId: idPlan } : {}),
        ejercicios: ejerciciosPlan.map(e => ({
          ejercicio: e.ejercicio._id,
          series: e.series,
          repeticiones: e.repeticiones,
          frecuencia: e.frecuencia,
          notas: e.notas
        }))
      };

      const rolePath = user?.role || 'fisioterapeuta';
      // Siempre crear un nuevo registro para conservar intacto el plan histórico anterior
      const res = await api.post("/planes", payload);
      if (idPlan) {
        showSuccess("¡Nueva Versión Guardada!", "Se creó un nuevo plan conservando intacto el registro anterior.");
      } else {
        showSuccess("¡Plan Creado!", "El plan de tratamiento ha sido guardado.");
      }
      
      // Reemplazar en el historial para que el botón "Volver" regrese al Historial de Planes y no a la edición
      navigate(`/${rolePath}/plan-documento/${res.data.plan._id}`, { replace: true });
    } catch (err) {
      console.error(err);
      showError("Error", "No se pudo guardar el plan.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="auth-wrapper-content">
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/png, image/jpeg, image/jpg, image/webp, image/gif"
        style={{ display: "none" }}
        onChange={handleReemplazarImagen}
      />
      
      <div className="cards-column">
        <div className="auth-card auth-card-detail">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '1rem' }}>
            <h2 className="title_card" style={{ margin: 0 }}>
              {idPlan ? "Nueva Versión del Plan de Tratamiento" : "Nuevo Plan de Tratamiento"}
            </h2>
            
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button 
                className="btn btn-secondary" 
                onClick={() => setMostrarModal(true)} 
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              >
                <FaPlus size={12} /> Añadir Ejercicio
              </button>
              <button 
                className="btn btn-primary glow-pulse-purple" 
                onClick={guardarPlan} 
                disabled={guardando || cargandoPlan} 
                style={{ minWidth: '160px' }}
              >
                {guardando ? <LoadingSpinner size="small" color="#fff" /> : (idPlan ? "Guardar Nuevo Plan" : "Guardar y Ver")}
              </button>
            </div>
          </div>

          {idPlan && (
            <div style={{
              background: 'rgba(99, 102, 241, 0.08)',
              border: '1px solid rgba(99, 102, 241, 0.25)',
              borderRadius: '10px',
              padding: '0.75rem 1rem',
              marginBottom: '1rem',
              fontSize: '0.84rem',
              color: 'var(--text-main)',
              lineHeight: 1.45
            }}>
              <strong style={{ color: 'var(--primary)' }}>Historial protegido:</strong> Estás editando con base en el plan
              {planOrigenFecha ? ` del ${new Date(planOrigenFecha).toLocaleDateString('es-MX')}` : " seleccionado"}.
              Al guardar se generará un <strong>nuevo registro con fecha de hoy</strong> y el plan anterior permanecerá sin modificaciones.
            </div>
          )}
          <hr />

          <div className="form-row">
            <div className="form-col full-width">
              <label className="form-label">Notas Generales (Recomendaciones globales):</label>
              <textarea 
                className="textarea" 
                value={notasGenerales} 
                onChange={(e) => setNotasGenerales(e.target.value)}
                placeholder="Ej. Aplicar hielo después de la sesión..."
              />
            </div>
          </div>

          {/* Buscador rápido inline para agregar ejercicios sin abrir modal */}
          <div style={{ marginTop: '20px', marginBottom: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
              <h3 className="title_card" style={{ fontSize: '1rem', margin: 0 }}>
                Ejercicios Asignados {!cargandoPlan && `(${ejerciciosPlan.length})`}
              </h3>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setBusquedaCatalogo("");
                  setMostrarModal(true);
                }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '0.45rem 0.9rem', fontSize: '0.84rem' }}
              >
                <FaDumbbell size={12} /> Explorar Catálogo ({ejerciciosCatalogo.length})
              </button>
            </div>

            <div ref={quickSearchRef} style={{ position: 'relative' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <FaSearch size={13} style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)', pointerEvents: 'none' }} />
                <input
                  type="text"
                  className="input"
                  value={busquedaRapida}
                  onFocus={() => setMostrarDropdownRapido(true)}
                  onChange={(e) => {
                    setBusquedaRapida(e.target.value);
                    setMostrarDropdownRapido(true);
                  }}
                  placeholder="Buscar y agregar ejercicio rápido por nombre o descripción..."
                  style={{ paddingLeft: '36px', paddingRight: busquedaRapida ? '34px' : '12px', margin: 0, width: '100%' }}
                />
                {busquedaRapida && (
                  <button
                    type="button"
                    onClick={() => setBusquedaRapida("")}
                    style={{ position: 'absolute', right: '10px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
                    aria-label="Limpiar búsqueda"
                  >
                    <FaTimes size={13} />
                  </button>
                )}
              </div>

              {mostrarDropdownRapido && (
                <div style={{
                  position: 'absolute',
                  top: 'calc(100% + 6px)',
                  left: 0,
                  right: 0,
                  zIndex: 30,
                  background: '#ffffff',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '12px',
                  boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                  maxHeight: '290px',
                  overflowY: 'auto',
                  padding: '6px'
                }}>
                  {cargandoCatalogo ? (
                    <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
                      <LoadingSpinner size="small" />
                    </div>
                  ) : ejerciciosFiltradosRapidos.length === 0 ? (
                    <div style={{ padding: '14px', textAlign: 'center', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                      No se encontraron ejercicios con “{busquedaRapida}”.
                    </div>
                  ) : (
                    ejerciciosFiltradosRapidos.map((ej) => {
                      const agregado = estaEnElPlan(ej._id);
                      const cached = getExerciseImageCache(ej);
                      const imgSrc = cached || resolveExerciseImage(ej);
                      const hasValidImage = Boolean(imgSrc) && (!failedImages[ej._id] || Boolean(cached));

                      return (
                        <div
                          key={ej._id}
                          onClick={() => toggleEjercicioEnPlan(ej)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '10px',
                            padding: '8px 10px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            background: agregado ? 'rgba(16, 185, 129, 0.08)' : 'transparent',
                            transition: 'background 0.15s'
                          }}
                          onMouseEnter={(e) => { if (!agregado) e.currentTarget.style.background = 'rgba(99, 102, 241, 0.06)'; }}
                          onMouseLeave={(e) => { if (!agregado) e.currentTarget.style.background = 'transparent'; }}
                        >
                          {hasValidImage ? (
                            <img
                              src={imgSrc}
                              alt={ej.nombre}
                              onError={() => setFailedImages((prev) => ({ ...prev, [ej._id]: true }))}
                              style={{ width: '40px', height: '40px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0 }}
                            />
                          ) : (
                            <div style={{ width: '40px', height: '40px', borderRadius: '6px', background: 'rgba(99, 102, 241, 0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                              <FaDumbbell size={14} style={{ color: 'var(--primary)' }} />
                            </div>
                          )}

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 700, fontSize: '0.86rem', color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {ej.nombre}
                            </div>
                            {ej.descripcion && (
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {ej.descripcion}
                              </div>
                            )}
                          </div>

                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            flexShrink: 0,
                            background: agregado ? 'rgba(16, 185, 129, 0.16)' : 'rgba(94, 80, 161, 0.12)',
                            color: agregado ? '#059669' : 'var(--primary)'
                          }}>
                            {agregado ? <><FaCheck size={10} /> Agregado</> : <><FaPlus size={10} /> Agregar</>}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
          
          {cargandoPlan ? (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '48px 20px', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '12px', border: '1px dashed var(--border-light)' }}>
              <LoadingSpinner size="large" />
              <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)', fontWeight: '500' }}>
                Cargando ejercicios asignados...
              </span>
            </div>
          ) : ejerciciosPlan.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '12px', border: '1px dashed var(--border-light)', color: 'var(--text-muted)' }}>
              Presiona <strong>"+ Añadir Ejercicio"</strong> para seleccionar los ejercicios del catálogo y armar el plan.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {ejerciciosPlan.map((item, idx) => {
                const ejId = item.ejercicio?._id || `plan-${idx}`;
                const cached = getExerciseImageCache(item.ejercicio);
                const imgSrc = cached || resolveExerciseImage(item.ejercicio);
                const hasValidImage = Boolean(imgSrc) && (!failedImages[ejId] || Boolean(cached));
                const isUploadingThis = subiendoImagenId && subiendoImagenId === item.ejercicio?._id;

                return (
                  <div key={idx} style={{ border: '1px solid var(--border-light)', borderRadius: '12px', padding: '16px', position: 'relative', background: 'rgba(255, 255, 255, 0.01)' }}>
                    <div style={{ position: 'absolute', top: '12px', right: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => moverEjercicio(idx, -1)}
                        disabled={idx === 0}
                        style={{
                          background: 'rgba(148, 163, 184, 0.12)',
                          border: 'none',
                          borderRadius: '6px',
                          width: '28px',
                          height: '28px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: idx === 0 ? '#cbd5e1' : 'var(--text-main)',
                          cursor: idx === 0 ? 'not-allowed' : 'pointer'
                        }}
                        title="Subir orden"
                      >
                        <FaArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => moverEjercicio(idx, 1)}
                        disabled={idx === ejerciciosPlan.length - 1}
                        style={{
                          background: 'rgba(148, 163, 184, 0.12)',
                          border: 'none',
                          borderRadius: '6px',
                          width: '28px',
                          height: '28px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: idx === ejerciciosPlan.length - 1 ? '#cbd5e1' : 'var(--text-main)',
                          cursor: idx === ejerciciosPlan.length - 1 ? 'not-allowed' : 'pointer'
                        }}
                        title="Bajar orden"
                      >
                        <FaArrowDown size={11} />
                      </button>
                      <button 
                        type="button"
                        onClick={() => quitarEjercicio(idx)}
                        style={{
                          background: 'rgba(239, 68, 68, 0.1)',
                          border: 'none',
                          borderRadius: '6px',
                          width: '28px',
                          height: '28px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--danger, #ef4444)',
                          cursor: 'pointer'
                        }}
                        title="Eliminar ejercicio del plan"
                      >
                        <FaTrash size={12} />
                      </button>
                    </div>
                    
                    <div style={{ display: 'flex', gap: '15px', marginBottom: '15px', flexWrap: 'wrap' }}>
                      {isUploadingThis ? (
                        <div style={{ width: '90px', height: '90px', borderRadius: '8px', background: 'rgba(139, 92, 246, 0.06)', border: '1px dashed var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <LoadingSpinner size="small" />
                        </div>
                      ) : hasValidImage ? (
                        <div style={{ position: 'relative', width: '90px', height: '90px' }}>
                          <img
                            src={imgSrc}
                            alt={item.ejercicio?.nombre}
                            onError={() => setFailedImages((prev) => ({ ...prev, [ejId]: true }))}
                            style={{ width: '90px', height: '90px', objectFit: 'cover', borderRadius: '8px', border: '1px solid var(--border-light)' }}
                          />
                          <button
                            type="button"
                            onClick={() => handleTriggerImagen(item.ejercicio)}
                            style={{
                              position: 'absolute',
                              bottom: '3px',
                              right: '3px',
                              background: 'rgba(15, 23, 42, 0.78)',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '4px',
                              padding: '2px 5px',
                              fontSize: '0.65rem',
                              cursor: 'pointer'
                            }}
                            title="Cambiar imagen"
                          >
                            <FaCamera size={10} />
                          </button>
                        </div>
                      ) : (
                        <div
                          onClick={() => handleTriggerImagen(item.ejercicio)}
                          style={{ width: '90px', height: '90px', borderRadius: '8px', background: 'rgba(139, 92, 246, 0.05)', border: '1px dashed var(--primary)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', cursor: 'pointer' }}
                          title="Subir imagen para este ejercicio"
                        >
                          <FaCamera size={18} style={{ color: 'var(--primary)' }} />
                          <span style={{ fontSize: '0.68rem', color: 'var(--primary)', fontWeight: '600', textAlign: 'center' }}>Subir foto</span>
                        </div>
                      )}
                      <div style={{ flex: '1 1 200px', paddingRight: '100px' }}>
                          <h4 style={{ margin: '0 0 5px 0', color: 'var(--primary)', fontWeight: '700' }}>
                            #{idx + 1} — {item.ejercicio?.nombre}
                          </h4>
                          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>{item.ejercicio?.descripcion}</p>
                      </div>
                    </div>
                    
                    <div className="form-row" style={{ gap: '10px', flexWrap: 'wrap' }}>
                      <div className="form-col" style={{ flex: '1 1 80px' }}>
                        <label className="form-label" style={{fontSize: '12px'}}>Series:</label>
                        <input type="text" className="input" placeholder="Ej. 3" value={item.series} onChange={(e) => handleChangeIndicaciones(idx, "series", e.target.value)} />
                      </div>
                      <div className="form-col" style={{ flex: '1 1 80px' }}>
                        <label className="form-label" style={{fontSize: '12px'}}>Reps:</label>
                        <input type="text" className="input" placeholder="Ej. 10" value={item.repeticiones} onChange={(e) => handleChangeIndicaciones(idx, "repeticiones", e.target.value)} />
                      </div>
                      <div className="form-col" style={{ flex: '1 1 120px' }}>
                        <label className="form-label" style={{fontSize: '12px'}}>Frecuencia:</label>
                        <input type="text" className="input" placeholder="Ej. 2 veces al día" value={item.frecuencia} onChange={(e) => handleChangeIndicaciones(idx, "frecuencia", e.target.value)} />
                      </div>
                      <div className="form-col" style={{ flex: '2 1 200px' }}>
                        <label className="form-label" style={{fontSize: '12px'}}>Notas específicas:</label>
                        <input type="text" className="input" placeholder="Ej. Mantener 5 segundos..." value={item.notas || item.notes || ""} onChange={(e) => handleChangeIndicaciones(idx, "notas", e.target.value)} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Modal del Catálogo de Ejercicios (con búsqueda y selección múltiple sin cerrarse) */}
      {mostrarModal && createPortal(
        <div className="modal-backdrop" onClick={() => setMostrarModal(false)}>
          <style>{customStyles}</style>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '760px', width: '92%', maxHeight: '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'var(--card-bg)', border: '1px solid var(--border-light)', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', gap: '10px' }}>
              <div>
                <h2 className="title_card" style={{ margin: 0, color: 'var(--primary)' }}>Catálogo de Ejercicios</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Selecciona todos los ejercicios que necesites; el catálogo permanece abierto hasta que presiones Listo.
                </span>
              </div>
              <button type="button" className="close-btn" onClick={() => setMostrarModal(false)} style={{ position: 'relative', right: '0', top: '0', margin: '0' }}>✕</button>
            </div>

            {/* Buscador dentro del catálogo */}
            <div style={{ position: 'relative', marginBottom: '12px' }}>
              <FaSearch size={13} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', pointerEvents: 'none' }} />
              <input
                type="text"
                className="input"
                value={busquedaCatalogo}
                onChange={(e) => setBusquedaCatalogo(e.target.value)}
                placeholder="Filtrar ejercicios por nombre o descripción..."
                style={{ paddingLeft: '36px', margin: 0, width: '100%' }}
                autoFocus
              />
            </div>
            
            <div style={{ overflowY: 'auto', flex: 1, paddingRight: '6px' }}>
              {cargandoCatalogo ? (
                <div style={{ display: 'flex', justifyContent: 'center', padding: '20px' }}>
                  <LoadingSpinner size="large" />
                </div>
              ) : ejerciciosFiltradosModal.length === 0 ? (
                <p className="text-muted" style={{ textAlign: 'center', padding: '2rem 0' }}>
                  {ejerciciosCatalogo.length === 0 ? "No hay ejercicios en el catálogo." : `No se encontraron ejercicios para "${busquedaCatalogo}".`}
                </p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '12px', paddingBottom: '8px' }}>
                  {ejerciciosFiltradosModal.map((ej) => {
                    const cached = getExerciseImageCache(ej);
                    const imgSrc = cached || resolveExerciseImage(ej);
                    const hasValidImage = Boolean(imgSrc) && (!failedImages[ej._id] || Boolean(cached));
                    const seleccionado = estaEnElPlan(ej._id);

                    return (
                      <div
                        key={ej._id}
                        className="plan-exercise-card"
                        style={{
                          border: seleccionado ? '2px solid #10b981' : '1px solid var(--border-light, rgba(148,163,184,0.25))',
                          background: seleccionado ? 'rgba(16, 185, 129, 0.05)' : undefined
                        }}
                      >
                        {hasValidImage ? (
                          <div style={{ width: '100%', height: '105px', overflow: 'hidden', position: 'relative', background: 'rgba(139, 92, 246, 0.05)' }}>
                            <img
                              src={imgSrc}
                              alt={ej.nombre}
                              onError={() => setFailedImages((prev) => ({ ...prev, [ej._id]: true }))}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.4s' }}
                              className="exercise-img"
                            />
                            {seleccionado && (
                              <span style={{
                                position: 'absolute',
                                top: '6px',
                                right: '6px',
                                background: '#10b981',
                                color: '#fff',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}>
                                <FaCheck size={9} /> En el plan
                              </span>
                            )}
                          </div>
                        ) : (
                          <div
                            onClick={() => handleTriggerImagen(ej)}
                            style={{ width: '100%', height: '105px', background: 'rgba(139, 92, 246, 0.05)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px', cursor: 'pointer', position: 'relative' }}
                            title="Haz clic para subir imagen"
                          >
                            <FaDumbbell size={22} style={{ color: 'var(--text-muted)' }} />
                            <span style={{ fontSize: '0.7rem', color: 'var(--primary)', fontWeight: '600' }}>Subir foto</span>
                            {seleccionado && (
                              <span style={{
                                position: 'absolute',
                                top: '6px',
                                right: '6px',
                                background: '#10b981',
                                color: '#fff',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '2px 8px',
                                borderRadius: '999px'
                              }}>
                                ✓ En el plan
                              </span>
                            )}
                          </div>
                        )}
                        <div style={{ padding: '0.75rem', flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', justifyContent: 'space-between' }}>
                          <div>
                            <h4 style={{ margin: '0', fontSize: '0.88rem', color: 'var(--primary)', fontWeight: '700', textAlign: 'center', lineHeight: '1.3' }}>{ej.nombre}</h4>
                            {ej.descripcion && (
                              <p style={{ margin: '4px 0 0 0', fontSize: '0.74rem', color: 'var(--text-muted)', textAlign: 'center', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                                {ej.descripcion}
                              </p>
                            )}
                          </div>
                          <button 
                            type="button"
                            onClick={() => toggleEjercicioEnPlan(ej)}
                            style={{
                              background: seleccionado ? 'rgba(16, 185, 129, 0.14)' : 'var(--primary)',
                              color: seleccionado ? '#059669' : 'white',
                              border: seleccionado ? '1px solid rgba(16, 185, 129, 0.4)' : 'none',
                              borderRadius: '6px',
                              padding: '6px 12px',
                              width: '100%',
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              fontSize: '0.8rem',
                              fontWeight: '700',
                              transition: 'all 0.2s'
                            }}
                            className={seleccionado ? "" : "add-to-plan-btn"}
                          >
                            {seleccionado ? <><FaCheck size={11} /> Quitar del plan</> : <><FaPlus size={11} /> Agregar al plan</>}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer fijo con conteo y botón Listo */}
            <div style={{
              marginTop: '12px',
              paddingTop: '12px',
              borderTop: '1px solid var(--border-light, #e2e8f0)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap'
            }}>
              <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-main)' }}>
                {ejerciciosPlan.length} {ejerciciosPlan.length === 1 ? 'ejercicio seleccionado' : 'ejercicios seleccionados'}
              </span>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setMostrarModal(false)}
                style={{ padding: '0.5rem 1.35rem', fontWeight: 700 }}
              >
                Listo
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
};

export default ConstructorPlan;
