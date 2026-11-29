import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import api from "../../api.js";
import { showSuccess, showError, showConfirm } from "../../utils/alerts.js";
import LoadingSpinner from "../layout/LoadingSpinner.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import {
    FaUserCheck,
    FaPlus,
    FaSearch,
    FaCalendarCheck,
    FaDollarSign,
    FaLayerGroup,
    FaTrash,
    FaCheckCircle,
    FaClock,
    FaTimes,
    FaUsers,
    FaHistory,
    FaUndoAlt,
    FaHeartbeat,
    FaAppleAlt,
    FaBoxes,
    FaStethoscope,
    FaCheck,
    FaChevronDown,
    FaChevronUp
} from "react-icons/fa";

export default function SuscripcionesPacientes() {
    const { user } = useAuth();

    // Pestaña activa: "paquetes" o "consultas"
    const [tabActiva, setTabActiva] = useState("paquetes");

    // Estados principales de datos
    const [suscripciones, setSuscripciones] = useState([]);
    const [planesCatalogo, setPlanesCatalogo] = useState([]);
    const [pacientes, setPacientes] = useState([]);
    const [loading, setLoading] = useState(true);

    // Filtros de búsqueda
    const [busqueda, setBusqueda] = useState("");

    // Modal Crear / Asignar
    const [modalAbierto, setModalAbierto] = useState(false);
    const [modalModo, setModalModo] = useState("paquete"); // "paquete" | "consulta"
    const [guardando, setGuardando] = useState(false);

    // Formulario del Modal
    const [pacientesSeleccionados, setPacientesSeleccionados] = useState([]);
    const [filtroBusquedaPacientes, setFiltroBusquedaPacientes] = useState("");
    const [planSeleccionadoId, setPlanSeleccionadoId] = useState("");
    const [costoPersonalizado, setCostoPersonalizado] = useState("");
    const [sesionesTotalesForm, setSesionesTotalesForm] = useState(5);
    const [fechaInicioForm, setFechaInicioForm] = useState(new Date().toISOString().split("T")[0]);
    const [notasForm, setNotasForm] = useState("");

    // Modal de Historial de Sesiones
    const [modalDetalle, setModalDetalle] = useState(null);

    // Modal de Reasignar Plan / Tarifa
    const [modalReasignar, setModalReasignar] = useState(null);
    const [nuevoPlanReasignarId, setNuevoPlanReasignarId] = useState("");
    const [nuevoCostoReasignar, setNuevoCostoReasignar] = useState("");
    const [guardandoReasignacion, setGuardandoReasignacion] = useState(false);

    // Detectar especialidad
    const userRole = user?.role || "fisioterapeuta";
    const userArea = userRole === "nutriologa" ? "nutriologa" : "fisioterapia";

    // Cargar datos
    useEffect(() => {
        cargarTodosLosDatos();
    }, []);

    const cargarTodosLosDatos = async () => {
        try {
            setLoading(true);
            const [resSuscripciones, resPlanes, resPacientes] = await Promise.all([
                api.get("/suscripciones-pacientes").catch(() => ({ data: { suscripciones: [] } })),
                api.get("/costos-planes").catch(() => ({ data: { planes: [] } })),
                api.get("/pacientes").catch(() => ({ data: [] }))
            ]);

            setSuscripciones(resSuscripciones.data?.suscripciones || []);
            const planesRaw = resPlanes.data?.planes || [];
            setPlanesCatalogo(planesRaw.filter((p) => p.activo !== false));
            setPacientes(Array.isArray(resPacientes.data) ? resPacientes.data : []);
        } catch (err) {
            console.error("Error al cargar datos:", err);
            showError("Error", "No se pudieron cargar los datos de pacientes y planes");
        } finally {
            setLoading(false);
        }
    };

    // Abrir Modal de Asignación de Plan / Tarifa
    const abrirModalCrear = (modo = "paquete", planPredefinidoId = "") => {
        setModalModo(modo);
        setPacientesSeleccionados([]);
        setFiltroBusquedaPacientes("");
        setPlanSeleccionadoId(planPredefinidoId);
        setFechaInicioForm(new Date().toISOString().split("T")[0]);
        setNotasForm("");

        if (planPredefinidoId) {
            const p = planesCatalogo.find((item) => item._id === planPredefinidoId);
            if (p) {
                setCostoPersonalizado(String(p.costo));
                setSesionesTotalesForm(modo === "paquete" ? p.sesiones || 5 : 1);
            }
        } else {
            setCostoPersonalizado("");
            setSesionesTotalesForm(modo === "paquete" ? 5 : 1);
        }

        setModalAbierto(true);
    };

    const cerrarModal = () => {
        setModalAbierto(false);
    };

    // Abrir y cerrar modal de reasignación
    const abrirModalReasignar = (item) => {
        setModalReasignar(item);
        const primerPlan = planesCatalogo[0];
        if (primerPlan) {
            setNuevoPlanReasignarId(primerPlan._id);
            setNuevoCostoReasignar(String(primerPlan.costo));
        } else {
            setNuevoPlanReasignarId("");
            setNuevoCostoReasignar("");
        }
    };

    const cerrarModalReasignar = () => {
        setModalReasignar(null);
        setNuevoPlanReasignarId("");
        setNuevoCostoReasignar("");
    };

    const handleReasignarPlan = async (e) => {
        e.preventDefault();
        if (!modalReasignar || !nuevoPlanReasignarId) {
            return showError("Selecciona un plan", "Debes seleccionar un plan o tarifa activa del catálogo.");
        }

        try {
            setGuardandoReasignacion(true);
            const res = await api.patch(`/suscripciones-pacientes/${modalReasignar._id}/reasignar`, {
                nuevoPlanId: nuevoPlanReasignarId,
                nuevoCosto: nuevoCostoReasignar !== "" ? Number(nuevoCostoReasignar) : undefined
            });

            showSuccess("Plan Reasignado", res.data?.message || "El paciente fue reasignado exitosamente al nuevo plan.");
            cerrarModalReasignar();
            await cargarTodosLosDatos();
        } catch (err) {
            console.error("Error al reasignar plan:", err);
            showError("Error", err?.response?.data?.message || "No se pudo reasignar el plan.");
        } finally {
            setGuardandoReasignacion(false);
        }
    };

    // Al seleccionar plan en el modal
    const handleSelectPlan = (planId) => {
        setPlanSeleccionadoId(planId);
        if (!planId) {
            setCostoPersonalizado("");
            return;
        }
        const plan = planesCatalogo.find((p) => p._id === planId);
        if (plan) {
            setCostoPersonalizado(String(plan.costo));
            if (modalModo === "paquete") {
                setSesionesTotalesForm(plan.sesiones || 5);
            } else {
                setSesionesTotalesForm(1);
            }
        }
    };

    // Manejo de pacientes seleccionados
    const toggleSeleccionPaciente = (paciente) => {
        const key = paciente._id || paciente.identificadorPaciente;
        setPacientesSeleccionados((prev) => {
            const existe = prev.some((p) => (p._id || p.identificadorPaciente) === key);
            if (existe) {
                return prev.filter((p) => (p._id || p.identificadorPaciente) !== key);
            } else {
                return [...prev, paciente];
            }
        });
    };

    const removerPacienteSeleccionado = (pacienteId) => {
        setPacientesSeleccionados((prev) =>
            prev.filter((p) => (p._id || p.identificadorPaciente) !== pacienteId)
        );
    };

    const seleccionarTodosVisibles = () => {
        const idsActuales = new Set(
            pacientesSeleccionados.map((p) => p._id || p.identificadorPaciente)
        );
        const nuevos = pacientesFiltradosModal.filter(
            (p) => !idsActuales.has(p._id || p.identificadorPaciente)
        );
        setPacientesSeleccionados((prev) => [...prev, ...nuevos]);
    };

    // Pacientes filtrados para selector modal
    const pacientesFiltradosModal = useMemo(() => {
        if (!filtroBusquedaPacientes.trim()) return pacientes.slice(0, 30);
        const q = filtroBusquedaPacientes.toLowerCase().trim();
        return pacientes.filter((p) => {
            const nom = `${p.nombres || ""} ${p.apellidos || ""} ${p.apellidoPaterno || ""}`.toLowerCase();
            const tel = (p.telefono || "").toLowerCase();
            const id = (p.identificadorPaciente || "").toLowerCase();
            return nom.includes(q) || tel.includes(q) || id.includes(q);
        });
    }, [pacientes, filtroBusquedaPacientes]);

    // Guardar Asignación o Cobro
    const handleGuardar = async (e) => {
        e.preventDefault();

        if (pacientesSeleccionados.length === 0) {
            showError("Pacientes requeridos", "Por favor selecciona al menos un paciente.");
            return;
        }

        if (!planSeleccionadoId) {
            showError("Servicio requerido", "Selecciona el plan o servicio a asignar del catálogo.");
            return;
        }

        const planObj = planesCatalogo.find((p) => p._id === planSeleccionadoId);
        if (!planObj) {
            showError("Error", "El servicio seleccionado no es válido.");
            return;
        }

        const costoNum = parseFloat(costoPersonalizado);
        if (isNaN(costoNum) || costoNum < 0) {
            showError("Costo inválido", "Ingresa un monto válido.");
            return;
        }

        const sesionesNum = modalModo === "paquete" ? Math.max(2, parseInt(sesionesTotalesForm, 10) || 2) : 1;

        try {
            setGuardando(true);

            const payload = {
                pacientes: pacientesSeleccionados.map((p) => ({
                    pacienteId: p._id,
                    identificadorPaciente: p.identificadorPaciente,
                    pacienteNombre: `${p.nombres || ""} ${p.apellidos || `${p.apellidoPaterno || ""} ${p.apellidoMaterno || ""}`}`.trim(),
                    pacienteTelefono: p.telefono || ""
                })),
                planId: planObj._id,
                planNombre: planObj.nombre,
                tipoServicio: modalModo === "paquete" ? "paquete" : "sesion",
                area: planObj.area || userArea,
                costoTotal: costoNum,
                sesionesTotales: sesionesNum,
                fechaInicio: fechaInicioForm,
                notas: notasForm
            };

            await api.post("/suscripciones-pacientes", payload);

            showSuccess(
                "Asignación Exitosa",
                `Se asignó ${modalModo === "paquete" ? "el paquete" : "la tarifa"} a ${pacientesSeleccionados.length} paciente(s).`
            );

            cerrarModal();
            const updatedRes = await api.get("/suscripciones-pacientes");
            setSuscripciones(updatedRes.data?.suscripciones || []);
        } catch (err) {
            console.error("Error al guardar:", err);
            showError("Error", err.response?.data?.message || "Ocurrió un error al guardar.");
        } finally {
            setGuardando(false);
        }
    };

    // Descontar 1 Sesión (Atender Sesión)
    const handleConsumirSesion = async (item) => {
        if (item.sesionesRestantes <= 0) {
            showError("Paquete Concluido", "Este paciente ya completó todas las sesiones de su paquete.");
            return;
        }

        const confirmado = await showConfirm(
            "¿Registrar Sesión Atendida?",
            `¿Descontar 1 sesión del paquete "${item.planNombre}" de ${item.pacienteNombre}? Le faltarán ${item.sesionesRestantes - 1} sesiones.`
        );

        if (!confirmado) return;

        try {
            const res = await api.patch(`/suscripciones-pacientes/${item._id}/consumir-sesion`, {
                cantidad: 1,
                nota: `Sesión atendida el ${new Date().toLocaleDateString("es-MX")}`
            });

            setSuscripciones((prev) =>
                prev.map((s) => (s._id === item._id ? res.data.suscripcion : s))
            );
            showSuccess(
                "Sesión Registrada",
                `Se atendió la sesión. Faltan ${res.data.suscripcion.sesionesRestantes} sesiones.`
            );
        } catch (err) {
            console.error("Error al descontar sesión:", err);
            showError("Error", err.response?.data?.message || "No se pudo descontar la sesión");
        }
    };

    // Revertir 1 Sesión
    const handleRevertirSesion = async (item) => {
        if (item.sesionesUsadas <= 0) {
            showError("Sin sesiones", "No hay sesiones registradas para revertir.");
            return;
        }

        const confirmado = await showConfirm(
            "¿Revertir Sesión?",
            `¿Deseas restaurar 1 sesión a ${item.pacienteNombre}?`
        );

        if (!confirmado) return;

        try {
            const res = await api.patch(`/suscripciones-pacientes/${item._id}/revertir-sesion`);
            setSuscripciones((prev) =>
                prev.map((s) => (s._id === item._id ? res.data.suscripcion : s))
            );
            showSuccess("Sesión Revertida", "Se restauró 1 sesión al paciente.");
        } catch (err) {
            console.error("Error al revertir sesión:", err);
            showError("Error", "No se pudo revertir la sesión.");
        }
    };

    // Eliminar Asignación / Cobro
    const handleEliminar = async (item) => {
        const confirmado = await showConfirm(
            "¿Eliminar Registro?",
            `¿Estás seguro de eliminar el registro de "${item.planNombre}" para ${item.pacienteNombre}?`
        );

        if (!confirmado) return;

        try {
            await api.delete(`/suscripciones-pacientes/${item._id}`);
            setSuscripciones((prev) => prev.filter((s) => s._id !== item._id));
            showSuccess("Eliminado", "El registro fue eliminado correctamente.");
        } catch (err) {
            console.error("Error al eliminar:", err);
            showError("Error", "No se pudo eliminar el registro.");
        }
    };

    // Filtrado de Paquetes (Pestaña 1)
    const pacientesConPlan = useMemo(() => {
        return suscripciones.filter((s) => {
            if (s.tipoServicio !== "paquete" && (s.sesionesTotales || 1) <= 1) return false;

            if (busqueda.trim()) {
                const q = busqueda.toLowerCase().trim();
                const pac = (s.pacienteNombre || "").toLowerCase();
                const plan = (s.planNombre || "").toLowerCase();
                const tel = (s.pacienteTelefono || "").toLowerCase();
                if (!pac.includes(q) && !plan.includes(q) && !tel.includes(q)) return false;
            }

            return true;
        });
    }, [suscripciones, busqueda]);

    // Filtrado de Pacientes con Tarifa de Consulta (Pestaña 2)
    const cobrosNormales = useMemo(() => {
        return suscripciones.filter((s) => {
            if (s.tipoServicio === "paquete" && (s.sesionesTotales || 1) > 1) return false;

            if (busqueda.trim()) {
                const q = busqueda.toLowerCase().trim();
                const pac = (s.pacienteNombre || "").toLowerCase();
                const plan = (s.planNombre || "").toLowerCase();
                const tel = (s.pacienteTelefono || "").toLowerCase();
                if (!pac.includes(q) && !plan.includes(q) && !tel.includes(q)) return false;
            }

            return true;
        });
    }, [suscripciones, busqueda]);

    // Agrupación de Pacientes por Tarifa Oficial de Consulta
    const cobrosAgrupadosPorCosto = useMemo(() => {
        // 1. Obtener todas las tarifas de consulta configuradas
        const planesConsulta = planesCatalogo.filter((p) => p.tipo !== "paquete" && (p.sesiones || 1) === 1);

        // 2. Mapear cada plan con sus pacientes asignados
        const grupos = planesConsulta.map((plan) => {
            const items = cobrosNormales.filter((c) => {
                const idPlanC = String(c.planId?._id || c.planId || "");
                const idPlanT = String(plan._id);
                const nomC = (c.planNombre || "").trim().toLowerCase();
                const nomT = (plan.nombre || "").trim().toLowerCase();
                return idPlanC === idPlanT || (nomC && nomC === nomT);
            });

            return {
                plan,
                items,
                totalPacientes: items.length
            };
        });

        // 3. Capturar asignaciones que no correspondan exactamente a un plan actual (huérfanos)
        const idsPlanes = new Set(planesConsulta.map((p) => String(p._id)));
        const nombresPlanes = new Set(planesConsulta.map((p) => (p.nombre || "").trim().toLowerCase()));
        const otrosCobros = cobrosNormales.filter((c) => {
            const idPlanC = String(c.planId?._id || c.planId || "");
            const nomC = (c.planNombre || "").trim().toLowerCase();
            return !idsPlanes.has(idPlanC) && !nombresPlanes.has(nomC);
        });

        if (otrosCobros.length > 0) {
            grupos.push({
                plan: {
                    _id: "otros",
                    nombre: "Otras Tarifas / Modificadas",
                    costo: 0,
                    area: "general",
                    esHuerfano: true
                },
                items: otrosCobros,
                totalPacientes: otrosCobros.length
            });
        }

        return grupos;
    }, [planesCatalogo, cobrosNormales]);

    // KPIs Generales
    const stats = useMemo(() => {
        const totalPaquetes = suscripciones.filter((s) => s.tipoServicio === "paquete" && (s.sesionesTotales || 1) > 1);
        const sesionesFaltantes = totalPaquetes.reduce((acc, curr) => acc + (curr.sesionesRestantes || 0), 0);
        const totalConsultas = suscripciones.filter((s) => s.tipoServicio !== "paquete" || (s.sesionesTotales || 1) <= 1).length;

        return {
            pacientesEnPlan: totalPaquetes.length,
            sesionesFaltantes,
            totalConsultas
        };
    }, [suscripciones]);

    // Iniciales de paciente
    const getInitials = (nombre = "") => {
        const parts = nombre.trim().split(" ");
        if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
        return (parts[0]?.[0] || "P").toUpperCase();
    };

    // Badge de Área
    const getBadgeArea = (area) => {
        if (area === "nutriologa" || area === "nutricion") {
            return { label: "Nutrición", color: "#10b981", bg: "rgba(16, 185, 129, 0.12)", icon: <FaAppleAlt size={10} /> };
        }
        return { label: "Fisioterapia", color: "#6366f1", bg: "rgba(99, 102, 241, 0.12)", icon: <FaHeartbeat size={10} /> };
    };

    return (
        <div className="auth-wrapper-content fade-in-up" style={{ width: "100%", paddingBottom: "3rem" }}>
            {/* ========================================================================= */}
            {/* ESTILOS DEL SISTEMA DE FINANZAS Y GESTIÓN DE COBROS                       */}
            {/* ========================================================================= */}
            <style>{`
        /* Pestañas de Navegación dentro de tarjeta / div contenedor */
        .finanzas-tabs-container {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
          margin: 0;
          padding: 4px;
          background: rgba(241, 245, 249, 0.7);
          border-radius: 12px;
          width: 100%;
        }

        [data-theme="dark"] .finanzas-tabs-container {
          background: rgba(15, 23, 42, 0.5);
        }

        .finanzas-tab-btn {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 12px 20px;
          border: none;
          background: transparent;
          color: var(--text-muted);
          font-family: var(--font-family-display, inherit);
          font-weight: 700;
          font-size: 0.95rem;
          cursor: pointer;
          border-radius: 10px;
          position: relative;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
        }

        .finanzas-tab-btn:hover:not(.active) {
          color: var(--primary, #6366f1);
          background: rgba(99, 102, 241, 0.05);
        }

        .finanzas-tab-btn.active {
          color: var(--primary, #6366f1);
          background: #ffffff;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.08);
        }

        [data-theme="dark"] .finanzas-tab-btn.active {
          background: #1e293b;
          color: #ffffff;
        }

        .finanzas-tab-badge {
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 0.74rem;
          font-weight: 800;
          background: rgba(148, 163, 184, 0.18);
          color: var(--text-muted);
          transition: all 0.2s ease;
        }

        .finanzas-tab-btn.active .finanzas-tab-badge {
          background: var(--primary-light, rgba(99, 102, 241, 0.15));
          color: var(--primary, #6366f1);
        }

        /* KPI Cards */
        .finanzas-stats-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
          gap: 1.15rem;
          margin-bottom: 1.75rem;
        }

        .finanzas-stat-card {
          background: rgba(255, 255, 255, 0.85);
          backdrop-filter: blur(8px);
          border: 1px solid var(--card-border, rgba(255, 255, 255, 0.8));
          border-radius: var(--radius-md, 16px);
          padding: 1.25rem 1.35rem;
          display: flex;
          align-items: center;
          gap: 1.15rem;
          box-shadow: var(--shadow-sm);
        }

        [data-theme="dark"] .finanzas-stat-card {
          background: rgba(15, 23, 42, 0.7);
          border-color: rgba(255, 255, 255, 0.08);
        }

        .finanzas-stat-icon-bubble {
          width: 50px;
          height: 50px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.35rem;
          flex-shrink: 0;
        }

        /* Tabla Estilizada */
        .finanzas-table-wrapper {
          width: 100%;
          overflow-x: auto;
          -webkit-overflow-scrolling: touch;
          border-radius: 12px;
        }

        .tabla-finanzas {
          width: 100%;
          min-width: 820px;
          border-collapse: separate;
          border-spacing: 0 8px;
          margin-top: -6px;
        }

        .tabla-finanzas th {
          color: var(--text-muted);
          font-weight: 700;
          font-size: 0.82rem;
          padding: 0.75rem 1rem;
          text-align: left;
          border-bottom: 2px solid rgba(99, 102, 241, 0.12);
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }

        .tabla-finanzas tbody tr {
          background: rgba(255, 255, 255, 0.65);
          box-shadow: var(--shadow-sm);
          border-radius: 10px;
          transition: transform 0.15s, box-shadow 0.15s;
        }

        [data-theme="dark"] .tabla-finanzas tbody tr {
          background: rgba(15, 23, 42, 0.45);
        }

        .tabla-finanzas tbody tr:hover {
          transform: translateY(-2px);
          box-shadow: 0 6px 18px rgba(99, 102, 241, 0.1);
          background: #ffffff;
        }

        [data-theme="dark"] .tabla-finanzas tbody tr:hover {
          background: rgba(15, 23, 42, 0.8);
        }

        .tabla-finanzas td {
          padding: 1rem 1.15rem;
          vertical-align: middle;
          border-top: 1px solid var(--card-border, rgba(255, 255, 255, 0.7));
          border-bottom: 1px solid var(--card-border, rgba(255, 255, 255, 0.7));
          color: var(--text-main);
          font-size: 0.88rem;
        }

        .tabla-finanzas tr td:first-child {
          border-top-left-radius: 10px;
          border-bottom-left-radius: 10px;
          border-left: 1px solid var(--card-border, rgba(255, 255, 255, 0.7));
        }

        .tabla-finanzas tr td:last-child {
          border-top-right-radius: 10px;
          border-bottom-right-radius: 10px;
          border-right: 1px solid var(--card-border, rgba(255, 255, 255, 0.7));
        }

        .tabla-finanzas td::before {
          content: none !important;
          display: none !important;
        }

        /* Badge de Estado de Pago */
        .badge-pago-toggle {
          border: none;
          padding: 6px 12px;
          border-radius: 999px;
          font-size: 0.78rem;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          transition: all 0.2s ease;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
        }

        .badge-pago-toggle.pagado {
          background: rgba(16, 185, 129, 0.14);
          color: #059669;
          border: 1px solid rgba(16, 185, 129, 0.3);
        }

        .badge-pago-toggle.pagado:hover {
          background: rgba(16, 185, 129, 0.25);
          transform: scale(1.04);
        }

        .badge-pago-toggle.pendiente {
          background: rgba(245, 158, 11, 0.14);
          color: #d97706;
          border: 1px solid rgba(245, 158, 11, 0.35);
        }

        .badge-pago-toggle.pendiente:hover {
          background: rgba(245, 158, 11, 0.25);
          transform: scale(1.04);
        }

        /* Tarjeta de Grupo de Cobros */
        .tarjeta-grupo-costo {
          background: rgba(255, 255, 255, 0.9);
          border: 1.5px solid rgba(226, 232, 240, 0.95);
          border-radius: 16px;
          padding: 1.35rem 1.5rem;
          margin-bottom: 1.5rem;
          box-shadow: var(--shadow-sm);
        }

        [data-theme="dark"] .tarjeta-grupo-costo {
          background: rgba(15, 23, 42, 0.65);
          border-color: rgba(255, 255, 255, 0.08);
        }

        .header-grupo-costo {
          display: flex;
          justify-content: space-between;
          align-items: center;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 1rem;
          padding-bottom: 0.85rem;
          border-bottom: 1px solid rgba(226, 232, 240, 0.8);
        }

        /* Modal Styles */
        .modal-premium-backdrop {
          position: fixed;
          top: 0; left: 0; right: 0; bottom: 0;
          width: 100vw; height: 100vh;
          background: rgba(15, 23, 42, 0.68);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          display: flex; align-items: center; justify-content: center;
          z-index: 99999 !important;
          padding: 1rem;
        }

        .modal-premium-dialog {
          background: #ffffff;
          border-radius: 22px;
          width: 100%;
          max-width: 650px;
          max-height: 88vh;
          display: flex;
          flex-direction: column;
          box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.3);
          border: 1px solid rgba(255, 255, 255, 0.9);
          overflow: hidden;
        }

        [data-theme="dark"] .modal-premium-dialog {
          background: #0f172a;
          border-color: rgba(255, 255, 255, 0.1);
        }

        .modal-header-bar {
          padding: 1.25rem 1.6rem;
          border-bottom: 1px solid rgba(226, 232, 240, 0.8);
          display: flex; align-items: center; justify-content: space-between;
          background: #ffffff;
          flex-shrink: 0;
        }

        [data-theme="dark"] .modal-header-bar {
          background: #0f172a;
          border-color: rgba(255, 255, 255, 0.08);
        }

        .modal-body-scrollable {
          padding: 1.35rem 1.6rem;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          flex: 1 1 auto;
          min-height: 0;
        }

        .modal-footer-bar {
          padding: 1.15rem 1.6rem;
          border-top: 1px solid rgba(226, 232, 240, 0.8);
          background: rgba(255, 255, 255, 0.98);
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-shrink: 0;
          gap: 12px;
        }

        [data-theme="dark"] .modal-footer-bar {
          background: #0f172a;
          border-color: rgba(255, 255, 255, 0.08);
        }

        .modal-step-card {
          background: rgba(248, 250, 252, 0.85);
          border: 1px solid rgba(226, 232, 240, 0.95);
          border-radius: 14px;
          padding: 1.15rem;
          margin-bottom: 1.15rem;
        }

        [data-theme="dark"] .modal-step-card {
          background: rgba(30, 41, 59, 0.45);
          border-color: rgba(255, 255, 255, 0.08);
        }

        .form-control-styled {
          width: 100%;
          height: 42px;
          padding: 0 14px;
          border-radius: 10px;
          border: 1.5px solid rgba(203, 213, 225, 0.9);
          background: #ffffff;
          color: var(--text-main);
          font-size: 0.9rem;
          outline: none;
          transition: all 0.2s ease;
        }

        [data-theme="dark"] .form-control-styled {
          background: #1e293b;
          border-color: rgba(255, 255, 255, 0.12);
        }

        .form-control-styled:focus {
          border-color: var(--primary, #6366f1);
          box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.18);
        }

        select.form-control-styled {
          appearance: none;
          -webkit-appearance: none;
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%236366f1' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
          background-repeat: no-repeat;
          background-position: right 14px center;
          padding-right: 40px;
          cursor: pointer;
        }

        .patient-selector-item {
          display: flex; align-items: center; justify-content: space-between;
          padding: 8px 12px;
          border-bottom: 1px solid rgba(226, 232, 240, 0.6);
          cursor: pointer;
          transition: all 0.15s;
        }

        .patient-selector-item:hover {
          background: rgba(99, 102, 241, 0.06);
        }

        .patient-selector-item.selected {
          background: rgba(99, 102, 241, 0.12);
        }

        .btn-modal-ghost {
          height: 40px; padding: 0 18px; border-radius: 10px;
          border: 1.5px solid rgba(148, 163, 184, 0.35);
          background: transparent; color: var(--text-main);
          font-weight: 600; cursor: pointer;
        }

        .btn-modal-primary {
          height: 40px; padding: 0 22px; border-radius: 10px;
          background: linear-gradient(135deg, var(--primary, #6366f1), #8b5cf6);
          border: none; color: #ffffff;
          font-weight: 700; cursor: pointer;
          display: inline-flex; align-items: center; gap: 8px;
          box-shadow: 0 4px 14px rgba(99, 102, 241, 0.35);
        }
      `}</style>

            {/* HERO HEADER */}
            <div className="auth-card" style={{ padding: "1.5rem 1.75rem", marginBottom: "1.5rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                        <div>
                            <h2 className="title_card" style={{ margin: 0, fontSize: "1.55rem" }}>
                                Gestión de Cobros y Planes
                            </h2>
                        </div>
                    </div>

                    <div>
                        <button
                            type="button"
                            className="save-btn hover-grow"
                            onClick={() => abrirModalCrear(tabActiva === "paquetes" ? "paquete" : "consulta")}
                            style={{
                                height: "42px",
                                padding: "0 1.25rem",
                                fontSize: "0.9rem",
                                borderRadius: "var(--radius-sm, 10px)",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "8px",
                                margin: 0
                            }}
                        >
                            <FaPlus size={12} />
                            <span>
                                {tabActiva === "paquetes" ? "Asignar Paquete a Paciente(s)" : "Asignar Tarifa a Paciente(s)"}
                            </span>
                        </button>
                    </div>
                </div>
            </div>

            {/* KPI METRICS (ENFOCADO EN ASIGNACIONES) */}
            <div className="finanzas-stats-grid">
                <div className="finanzas-stat-card">
                    <div className="finanzas-stat-icon-bubble" style={{ background: "rgba(99, 102, 241, 0.12)", color: "#6366f1" }}>
                        <FaBoxes />
                    </div>
                    <div>
                        <span style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>Pacientes con Paquete</span>
                        <h3 style={{ margin: "2px 0 0 0", fontSize: "1.45rem", fontWeight: 800, color: "var(--text-main)" }}>
                            {stats.pacientesEnPlan}
                        </h3>
                        <span style={{ fontSize: "0.72rem", color: "#6366f1", fontWeight: 700 }}>
                            Multi-sesiones
                        </span>
                    </div>
                </div>
                <div className="finanzas-stat-card">
                    <div className="finanzas-stat-icon-bubble" style={{ background: "rgba(59, 130, 246, 0.12)", color: "#3b82f6" }}>
                        <FaStethoscope />
                    </div>
                    <div>
                        <span style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>Pacientes con Tarifa de Consulta</span>
                        <h3 style={{ margin: "2px 0 0 0", fontSize: "1.45rem", fontWeight: 800, color: "var(--text-main)" }}>
                            {stats.totalConsultas}
                        </h3>
                        <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>Tarifas por consulta</span>
                    </div>
                </div>
            </div>

            {/* PESTAÑAS (TABS DENTRO DE CARD / DIV) */}
            <div className="auth-card" style={{ padding: "8px", marginBottom: "1.25rem" }}>
                <div className="finanzas-tabs-container">
                    <button
                        type="button"
                        className={`finanzas-tab-btn ${tabActiva === "paquetes" ? "active" : ""}`}
                        onClick={() => { setTabActiva("paquetes"); setBusqueda(""); }}
                    >
                        <FaBoxes />
                        <span>Pacientes con Plan / Paquete</span>
                        <span className="finanzas-tab-badge">{pacientesConPlan.length}</span>
                    </button>

                    <button
                        type="button"
                        className={`finanzas-tab-btn ${tabActiva === "consultas" ? "active" : ""}`}
                        onClick={() => { setTabActiva("consultas"); setBusqueda(""); }}
                    >
                        <FaStethoscope />
                        <span>Pacientes con Tarifa de Consulta</span>
                        <span className="finanzas-tab-badge">{cobrosNormales.length}</span>
                    </button>
                </div>
            </div>

            {/* BARRA DE FILTROS */}
            <div
                className="auth-card"
                style={{
                    padding: "1rem 1.25rem",
                    marginBottom: "1.25rem",
                    display: "flex",
                    gap: "1rem",
                    alignItems: "center"
                }}
            >
                <div style={{ flex: "1 1 100%", position: "relative" }}>
                    <FaSearch
                        style={{
                            position: "absolute",
                            left: "14px",
                            top: "50%",
                            transform: "translateY(-50%)",
                            color: "var(--text-muted)",
                            fontSize: "0.85rem"
                        }}
                    />
                    <input
                        type="text"
                        className="form-control-styled"
                        value={busqueda}
                        onChange={(e) => setBusqueda(e.target.value)}
                        placeholder="Buscar paciente asignado por nombre, teléfono o plan..."
                        style={{ paddingLeft: "38px", width: "100%" }}
                    />
                </div>
            </div>

            {/* ========================================================================= */}
            {/* CONTENIDO PESTAÑA 1: PACIENTES CON PLAN / PAQUETE                         */}
            {/* ========================================================================= */}
            {tabActiva === "paquetes" && (
                <>
                    {loading ? (
                        <div style={{ padding: "4rem 0", display: "flex", justifyContent: "center" }}>
                            <LoadingSpinner text="Cargando pacientes con paquete..." />
                        </div>
                    ) : pacientesConPlan.length === 0 ? (
                        <div className="auth-card" style={{ textAlign: "center", padding: "3.5rem 1.5rem" }}>
                            <div
                                style={{
                                    width: "56px",
                                    height: "56px",
                                    borderRadius: "50%",
                                    background: "rgba(99, 102, 241, 0.1)",
                                    color: "var(--primary, #6366f1)",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    margin: "0 auto 1.25rem auto",
                                    fontSize: "1.4rem"
                                }}
                            >
                                <FaBoxes />
                            </div>
                            <h3 className="title_card" style={{ margin: "0 0 0.5rem 0", fontSize: "1.25rem" }}>
                                No hay pacientes con paquetes activos
                            </h3>
                            <p className="text-muted" style={{ margin: "0 0 1.5rem 0", fontSize: "0.9rem" }}>
                                Asigna un paquete de sesiones a tus pacientes para controlar cuántas sesiones les faltan.
                            </p>
                            <button
                                type="button"
                                className="save-btn hover-grow"
                                onClick={() => abrirModalCrear("paquete")}
                                style={{ height: "42px", padding: "0 22px", borderRadius: "10px", margin: "0 auto" }}
                            >
                                <FaPlus size={12} style={{ marginRight: "6px" }} /> Asignar Paquete a Paciente(s)
                            </button>
                        </div>
                    ) : (
                        <div className="auth-card" style={{ padding: "1.25rem", width: "100%" }}>
                            <div className="finanzas-table-wrapper">
                                <table className="tabla-finanzas">
                                    <thead>
                                        <tr>
                                            <th>Paciente</th>
                                            <th>Paquete Asignado</th>
                                            <th style={{ width: "230px" }}>Sesiones Faltantes</th>
                                            <th>Tarifa Asignada</th>
                                            <th style={{ textAlign: "right" }}>Acciones</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {pacientesConPlan.map((item) => {
                                            const pctUsado = item.sesionesTotales > 0
                                                ? Math.min(100, Math.round(((item.sesionesUsadas || 0) / item.sesionesTotales) * 100))
                                                : 0;

                                            return (
                                                <tr key={item._id}>
                                                    {/* PACIENTE */}
                                                    <td>
                                                        <strong style={{ color: "var(--text-main)", fontSize: "0.92rem", display: "block" }}>
                                                            {item.pacienteNombre}
                                                        </strong>
                                                        <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "2px" }}>
                                                            {item.pacienteTelefono ? `Tel: ${item.pacienteTelefono}` : `ID: ${item.identificadorPaciente}`}
                                                        </div>
                                                    </td>

                                                    {/* PAQUETE */}
                                                    <td>
                                                        <strong style={{ fontSize: "0.9rem", color: "var(--text-main)" }}>
                                                            {item.planNombre}
                                                        </strong>
                                                        <div style={{ fontSize: "0.76rem", color: "var(--text-muted)", marginTop: "2px" }}>
                                                            Total: {item.sesionesTotales} sesiones
                                                        </div>
                                                    </td>

                                                    {/* SESIONES FALTANTES */}
                                                    <td>
                                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                            <strong
                                                                style={{
                                                                    fontSize: "0.88rem",
                                                                    color: item.sesionesRestantes > 0 ? "var(--primary, #6366f1)" : "#10b981"
                                                                }}
                                                            >
                                                                {item.sesionesRestantes > 0
                                                                    ? `Faltan ${item.sesionesRestantes} sesiones`
                                                                    : "Completado"}
                                                            </strong>
                                                            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                                                                {item.sesionesUsadas}/{item.sesionesTotales}
                                                            </span>
                                                        </div>

                                                        <div
                                                            style={{
                                                                background: "rgba(148, 163, 184, 0.2)",
                                                                borderRadius: "999px",
                                                                height: "7px",
                                                                width: "100%",
                                                                overflow: "hidden",
                                                                marginTop: "6px"
                                                            }}
                                                        >
                                                            <div
                                                                style={{
                                                                    height: "100%",
                                                                    borderRadius: "999px",
                                                                    width: `${pctUsado}%`,
                                                                    background: item.sesionesRestantes === 0 ? "#10b981" : "linear-gradient(90deg, #6366f1, #8b5cf6)"
                                                                }}
                                                            />
                                                        </div>
                                                    </td>

                                                    {/* TARIFA ASIGNADA */}
                                                    <td>
                                                        <strong style={{ fontSize: "1rem", color: "var(--text-main)" }}>
                                                            ${(item.costoTotal || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                                                        </strong>
                                                    </td>

                                                    {/* ACCIONES */}
                                                    <td>
                                                        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "6px" }}>
                                                            {/* Botón Atender Sesión (-1) */}
                                                            <button
                                                                type="button"
                                                                onClick={() => handleConsumirSesion(item)}
                                                                disabled={item.sesionesRestantes <= 0}
                                                                title="Registrar asistencia y descontar 1 sesión"
                                                                style={{
                                                                    background: item.sesionesRestantes > 0 ? "var(--primary-light, rgba(99, 102, 241, 0.12))" : "#e2e8f0",
                                                                    color: item.sesionesRestantes > 0 ? "var(--primary, #6366f1)" : "#94a3b8",
                                                                    border: "none",
                                                                    borderRadius: "8px",
                                                                    padding: "6px 10px",
                                                                    fontSize: "0.78rem",
                                                                    fontWeight: 700,
                                                                    cursor: item.sesionesRestantes > 0 ? "pointer" : "not-allowed",
                                                                    display: "inline-flex",
                                                                    alignItems: "center",
                                                                    gap: "4px"
                                                                }}
                                                            >
                                                                <FaCalendarCheck size={11} /> <span>-1 Sesión</span>
                                                            </button>

                                                            {/* Botón Revertir */}
                                                            {item.sesionesUsadas > 0 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => handleRevertirSesion(item)}
                                                                    title="Revertir última sesión"
                                                                    style={{
                                                                        background: "rgba(148, 163, 184, 0.15)",
                                                                        color: "var(--text-muted)",
                                                                        border: "none",
                                                                        borderRadius: "8px",
                                                                        padding: "6px 8px",
                                                                        fontSize: "0.78rem",
                                                                        cursor: "pointer"
                                                                    }}
                                                                >
                                                                    <FaUndoAlt size={10} />
                                                                </button>
                                                            )}

                                                            {/* Historial */}
                                                            <button
                                                                type="button"
                                                                onClick={() => setModalDetalle(item)}
                                                                title="Ver historial de sesiones"
                                                                style={{
                                                                    background: "rgba(59, 130, 246, 0.12)",
                                                                    color: "#3b82f6",
                                                                    border: "none",
                                                                    borderRadius: "8px",
                                                                    padding: "6px 8px",
                                                                    fontSize: "0.78rem",
                                                                    cursor: "pointer"
                                                                }}
                                                            >
                                                                <FaHistory size={11} />
                                                            </button>

                                                            {/* Eliminar */}
                                                            <button
                                                                type="button"
                                                                onClick={() => handleEliminar(item)}
                                                                title="Eliminar registro"
                                                                style={{
                                                                    background: "rgba(239, 68, 68, 0.1)",
                                                                    color: "#ef4444",
                                                                    border: "none",
                                                                    borderRadius: "8px",
                                                                    padding: "6px 8px",
                                                                    fontSize: "0.78rem",
                                                                    cursor: "pointer"
                                                                }}
                                                            >
                                                                <FaTrash size={11} />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </>
            )}

            {/* ========================================================================= */}
            {/* CONTENIDO PESTAÑA 2: COBROS NORMALES AGRUPADOS POR COSTOS DE CONFIG       */}
            {/* ========================================================================= */}
            {tabActiva === "consultas" && (
                <div>
                    {loading ? (
                        <div style={{ padding: "4rem 0", display: "flex", justifyContent: "center" }}>
                            <LoadingSpinner text="Cargando cobros por consulta..." />
                        </div>
                    ) : cobrosAgrupadosPorCosto.length === 0 ? (
                        <div className="auth-card" style={{ textAlign: "center", padding: "3.5rem 1.5rem" }}>
                            <div
                                style={{
                                    width: "56px",
                                    height: "56px",
                                    borderRadius: "50%",
                                    background: "rgba(16, 185, 129, 0.1)",
                                    color: "#10b981",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "center",
                                    margin: "0 auto 1.25rem auto",
                                    fontSize: "1.4rem"
                                }}
                            >
                                <FaStethoscope />
                            </div>
                            <h3 className="title_card" style={{ margin: "0 0 0.5rem 0", fontSize: "1.25rem" }}>
                                No hay tarifas de consulta registradas
                            </h3>
                            <p className="text-muted" style={{ margin: "0 0 1.5rem 0", fontSize: "0.9rem" }}>
                                Configura primero tus tarifas en Configuración / Planes y Costos.
                            </p>
                        </div>
                    ) : (
                        cobrosAgrupadosPorCosto.map((grupo) => {
                            const { plan, items, totalCobrado, pagados, pendientes } = grupo;
                            const esHuerfano = Boolean(plan.esHuerfano);

                            return (
                                <div
                                    key={plan._id}
                                    className="tarjeta-grupo-costo"
                                    style={esHuerfano ? { border: "1px dashed rgba(245, 158, 11, 0.6)" } : {}}
                                >
                                    {/* Encabezado del Grupo */}
                                    <div className="header-grupo-costo">
                                        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                            <div
                                                style={{
                                                    width: "42px",
                                                    height: "42px",
                                                    borderRadius: "12px",
                                                    background: esHuerfano ? "rgba(245, 158, 11, 0.15)" : "rgba(16, 185, 129, 0.12)",
                                                    color: esHuerfano ? "#f59e0b" : "#10b981",
                                                    display: "flex",
                                                    alignItems: "center",
                                                    justifyContent: "center",
                                                    fontSize: "1.2rem"
                                                }}
                                            >
                                                <FaStethoscope />
                                            </div>
                                            <div>
                                                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                                                    <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "var(--text-main)" }}>
                                                        {plan.nombre}
                                                    </h3>
                                                    <span
                                                        style={{
                                                            background: esHuerfano ? "rgba(245, 158, 11, 0.15)" : "rgba(16, 185, 129, 0.14)",
                                                            color: esHuerfano ? "#b45309" : "#059669",
                                                            padding: "2px 10px",
                                                            borderRadius: "999px",
                                                            fontSize: "0.8rem",
                                                            fontWeight: 800
                                                        }}
                                                    >
                                                        {esHuerfano
                                                            ? "Tarifa Desvinculada"
                                                            : `Tarifa: $${(plan.costo || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`}
                                                    </span>
                                                </div>
                                                <div style={{ fontSize: "0.78rem", color: "var(--text-muted)", marginTop: "3px" }}>
                                                    {items.length} paciente(s) con esta tarifa asignada
                                                </div>
                                            </div>
                                        </div>

                                        {!esHuerfano && (
                                            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                                <button
                                                    type="button"
                                                    onClick={() => abrirModalCrear("consulta", plan._id !== "otros" ? plan._id : "")}
                                                    style={{
                                                        background: "var(--primary-light, rgba(99, 102, 241, 0.12))",
                                                        color: "var(--primary, #6366f1)",
                                                        border: "none",
                                                        borderRadius: "8px",
                                                        padding: "6px 14px",
                                                        fontSize: "0.8rem",
                                                        fontWeight: 700,
                                                        cursor: "pointer",
                                                        display: "inline-flex",
                                                        alignItems: "center",
                                                        gap: "6px"
                                                    }}
                                                >
                                                    <FaPlus size={10} /> <span>Asignar Paciente</span>
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Banner informativo para tarifas modificadas o eliminadas */}
                                    {esHuerfano && (
                                        <div
                                            style={{
                                                margin: "0 0 1rem 0",
                                                padding: "0.85rem 1.15rem",
                                                borderRadius: "10px",
                                                background: "rgba(245, 158, 11, 0.12)",
                                                border: "1px solid rgba(245, 158, 11, 0.3)",
                                                display: "flex",
                                                alignItems: "center",
                                                gap: "10px",
                                                fontSize: "0.83rem",
                                                color: "#b45309"
                                            }}
                                        >
                                            <span style={{ fontSize: "1.2rem" }}>⚠️</span>
                                            <div>
                                                <strong>Tarifas no encontradas en el catálogo actual:</strong> Estos cobros corresponden a
                                                conceptos que fueron modificados o eliminados de <em>Configuración &gt; Planes y Costos</em>.
                                                Puedes reasignar a cada paciente a una tarifa oficial activa haciendo clic en <strong>Reasignar</strong>.
                                            </div>
                                        </div>
                                    )}

                                    {/* Tabla de pacientes asignados a esta tarifa */}
                                    {items.length === 0 ? (
                                        <div style={{ padding: "1.25rem", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem", fontStyle: "italic" }}>
                                            Aún no hay pacientes asignados a esta tarifa.
                                        </div>
                                    ) : (
                                        <div className="finanzas-table-wrapper">
                                            <table className="tabla-finanzas" style={{ margin: 0 }}>
                                                <thead>
                                                    <tr>
                                                        <th>Paciente</th>
                                                        <th>Fecha de Asignación</th>
                                                        <th>Tarifa Asignada</th>
                                                        <th style={{ textAlign: "right" }}>Acciones</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {items.map((c) => {
                                                        return (
                                                            <tr key={c._id}>
                                                                <td>
                                                                    <strong style={{ color: "var(--text-main)", fontSize: "0.9rem", display: "block" }}>
                                                                        {c.pacienteNombre}
                                                                    </strong>
                                                                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                                                                        {c.pacienteTelefono ? `Tel: ${c.pacienteTelefono}` : `ID: ${c.identificadorPaciente}`}
                                                                    </div>
                                                                </td>

                                                                <td>
                                                                    <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                                                                        {c.fechaInicio ? new Date(c.fechaInicio).toLocaleDateString("es-MX") : "-"}
                                                                    </span>
                                                                </td>

                                                                <td>
                                                                    <strong style={{ fontSize: "0.95rem", color: "var(--text-main)" }}>
                                                                        ${(c.costoTotal || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                                                                    </strong>
                                                                </td>

                                                                <td>
                                                                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "6px" }}>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => abrirModalReasignar(c)}
                                                                            title="Reasignar a una tarifa oficial activa"
                                                                            style={{
                                                                                background: "rgba(99, 102, 241, 0.12)",
                                                                                color: "#6366f1",
                                                                                border: "none",
                                                                                borderRadius: "8px",
                                                                                padding: "6px 10px",
                                                                                fontSize: "0.78rem",
                                                                                fontWeight: 700,
                                                                                cursor: "pointer",
                                                                                display: "inline-flex",
                                                                                alignItems: "center",
                                                                                gap: "4px"
                                                                            }}
                                                                        >
                                                                            <FaLayerGroup size={11} /> <span>Reasignar</span>
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleEliminar(c)}
                                                                            title="Eliminar asignación"
                                                                            style={{
                                                                                background: "rgba(239, 68, 68, 0.1)",
                                                                                color: "#ef4444",
                                                                                border: "none",
                                                                                borderRadius: "8px",
                                                                                padding: "6px 8px",
                                                                                fontSize: "0.78rem",
                                                                                cursor: "pointer"
                                                                            }}
                                                                        >
                                                                            <FaTrash size={11} />
                                                                        </button>
                                                                    </div>
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            );
                        })
                    )}
                </div>
            )}

            {/* ========================================================================= */}
            {/* MODAL REGISTRO: ASIGNAR PAQUETE O REGISTRAR COBRO                         */}
            {/* ========================================================================= */}
            {modalAbierto &&
                createPortal(
                    <div className="modal-premium-backdrop" onClick={cerrarModal}>
                        <div className="modal-premium-dialog" onClick={(e) => e.stopPropagation()}>
                            <div className="modal-header-bar">
                                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                                    <div
                                        style={{
                                            width: "42px",
                                            height: "42px",
                                            borderRadius: "12px",
                                            background: modalModo === "paquete" ? "rgba(99, 102, 241, 0.15)" : "rgba(16, 185, 129, 0.15)",
                                            color: modalModo === "paquete" ? "#6366f1" : "#10b981",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: "1.2rem"
                                        }}
                                    >
                                        {modalModo === "paquete" ? <FaBoxes /> : <FaStethoscope />}
                                    </div>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 800, color: "var(--text-main)" }}>
                                            {modalModo === "paquete" ? "Asignar Paquete a Paciente(s)" : "Registrar Cobro de Consulta"}
                                        </h3>
                                        <p style={{ margin: "2px 0 0 0", fontSize: "0.8rem", color: "var(--text-muted)" }}>
                                            {modalModo === "paquete"
                                                ? "Selecciona el paquete de sesiones y define cuánto se le cobrará."
                                                : "Selecciona el servicio de consulta y el estado de pago del paciente."}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={cerrarModal}
                                    style={{
                                        width: "34px",
                                        height: "34px",
                                        borderRadius: "50%",
                                        background: "rgba(148, 163, 184, 0.15)",
                                        border: "none",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        cursor: "pointer",
                                        color: "var(--text-muted)"
                                    }}
                                >
                                    <FaTimes />
                                </button>
                            </div>

                            <form onSubmit={handleGuardar} style={{ display: "flex", flexDirection: "column", flex: "1 1 auto", minHeight: 0, overflow: "hidden" }}>
                                <div className="modal-body-scrollable">
                                    {/* SELECCIÓN DE PACIENTES */}
                                    <div className="modal-step-card">
                                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                                            <strong style={{ fontSize: "0.85rem", color: "var(--text-main)" }}>
                                                1. Paciente(s) ({pacientesSeleccionados.length} seleccionados)
                                            </strong>
                                            <div style={{ display: "flex", gap: "8px" }}>
                                                <button
                                                    type="button"
                                                    onClick={seleccionarTodosVisibles}
                                                    style={{ background: "none", border: "none", color: "var(--primary, #6366f1)", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
                                                >
                                                    Seleccionar visibles
                                                </button>
                                                {pacientesSeleccionados.length > 0 && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setPacientesSeleccionados([])}
                                                        style={{ background: "none", border: "none", color: "#ef4444", fontSize: "0.75rem", fontWeight: 700, cursor: "pointer" }}
                                                    >
                                                        Limpiar
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {/* Chips */}
                                        {pacientesSeleccionados.length > 0 && (
                                            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "8px", maxHeight: "90px", overflowY: "auto" }}>
                                                {pacientesSeleccionados.map((p) => {
                                                    const key = p._id || p.identificadorPaciente;
                                                    return (
                                                        <span
                                                            key={key}
                                                            style={{
                                                                display: "inline-flex",
                                                                alignItems: "center",
                                                                gap: "6px",
                                                                background: "var(--primary-light, rgba(99, 102, 241, 0.12))",
                                                                color: "var(--primary, #6366f1)",
                                                                padding: "4px 10px",
                                                                borderRadius: "999px",
                                                                fontSize: "0.75rem",
                                                                fontWeight: 700
                                                            }}
                                                        >
                                                            <span>{p.nombres} {p.apellidoPaterno || p.apellidos || ""}</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => removerPacienteSeleccionado(key)}
                                                                style={{ border: "none", background: "transparent", color: "inherit", cursor: "pointer", padding: 0 }}
                                                            >
                                                                <FaTimes size={10} />
                                                            </button>
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        )}

                                        {/* Buscador */}
                                        <div style={{ position: "relative" }}>
                                            <FaSearch style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)", fontSize: "0.8rem" }} />
                                            <input
                                                type="text"
                                                className="form-control-styled"
                                                value={filtroBusquedaPacientes}
                                                onChange={(e) => setFiltroBusquedaPacientes(e.target.value)}
                                                placeholder="Buscar paciente por nombre o teléfono..."
                                                style={{ paddingLeft: "34px", height: "38px" }}
                                            />
                                        </div>

                                        {/* Lista con scroll */}
                                        <div style={{ maxHeight: "150px", overflowY: "auto", border: "1px solid rgba(226, 232, 240, 0.9)", borderRadius: "10px", background: "#ffffff", marginTop: "8px" }}>
                                            {pacientesFiltradosModal.length === 0 ? (
                                                <div style={{ padding: "10px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.8rem" }}>
                                                    No se encontraron pacientes
                                                </div>
                                            ) : (
                                                pacientesFiltradosModal.map((pac) => {
                                                    const key = pac._id || pac.identificadorPaciente;
                                                    const sel = pacientesSeleccionados.some((p) => (p._id || p.identificadorPaciente) === key);

                                                    return (
                                                        <div
                                                            key={key}
                                                            className={`patient-selector-item ${sel ? "selected" : ""}`}
                                                            onClick={() => toggleSeleccionPaciente(pac)}
                                                        >
                                                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                                                                <div
                                                                    style={{
                                                                        width: "28px",
                                                                        height: "28px",
                                                                        borderRadius: "50%",
                                                                        background: "rgba(99, 102, 241, 0.12)",
                                                                        color: "var(--primary, #6366f1)",
                                                                        fontSize: "0.75rem",
                                                                        fontWeight: 700,
                                                                        display: "flex",
                                                                        alignItems: "center",
                                                                        justifyContent: "center"
                                                                    }}
                                                                >
                                                                    {getInitials(pac.nombres)}
                                                                </div>
                                                                <span style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--text-main)" }}>
                                                                    {pac.nombres} {pac.apellidoPaterno || pac.apellidos || ""}
                                                                </span>
                                                                {pac.telefono && (
                                                                    <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
                                                                        ({pac.telefono})
                                                                    </span>
                                                                )}
                                                            </div>

                                                            <input
                                                                type="checkbox"
                                                                checked={sel}
                                                                onChange={() => { }}
                                                                style={{ accentColor: "var(--primary, #6366f1)", cursor: "pointer" }}
                                                            />
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </div>

                                    {/* SELECCIÓN DE PLAN / SERVICIO DE CONFIGURACIÓN */}
                                    <div className="modal-step-card">
                                        <strong style={{ fontSize: "0.85rem", color: "var(--text-main)", display: "block", marginBottom: "8px" }}>
                                            2. {modalModo === "paquete" ? "Paquete Oficial (Configuración)" : "Tarifa de Consulta (Configuración)"}
                                        </strong>

                                        <select
                                            className="form-control-styled"
                                            value={planSeleccionadoId}
                                            onChange={(e) => handleSelectPlan(e.target.value)}
                                            required
                                        >
                                            <option value="">Seleccione...</option>
                                            {planesCatalogo
                                                .filter((p) => (modalModo === "paquete" ? p.tipo === "paquete" : p.tipo !== "paquete"))
                                                .map((p) => (
                                                    <option key={p._id} value={p._id}>
                                                        {p.nombre} — ${p.costo} {modalModo === "paquete" ? `(${p.sesiones} sesiones)` : ""}
                                                    </option>
                                                ))}
                                        </select>

                                        {/* Fila: Monto a Cobrar y Sesiones (si es paquete) */}
                                        <div style={{ display: "grid", gridTemplateColumns: modalModo === "paquete" ? "1fr 1fr" : "1fr", gap: "1rem", marginTop: "10px" }}>
                                            <div>
                                                <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", display: "block", marginBottom: "4px" }}>
                                                    Monto a Cobrar ($ MXN)
                                                </label>
                                                <div style={{ position: "relative" }}>
                                                    <span style={{ position: "absolute", left: "12px", top: "50%", transform: "translateY(-50%)", fontWeight: 700, color: "var(--text-muted)" }}>$</span>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        min="0"
                                                        className="form-control-styled"
                                                        style={{ paddingLeft: "28px", fontWeight: 700 }}
                                                        value={costoPersonalizado}
                                                        onChange={(e) => setCostoPersonalizado(e.target.value)}
                                                        placeholder="0.00"
                                                        required
                                                    />
                                                </div>
                                            </div>

                                            {modalModo === "paquete" && (
                                                <div>
                                                    <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", display: "block", marginBottom: "4px" }}>
                                                        Cantidad de Sesiones
                                                    </label>
                                                    <input
                                                        type="number"
                                                        min="2"
                                                        className="form-control-styled"
                                                        value={sesionesTotalesForm}
                                                        onChange={(e) => setSesionesTotalesForm(e.target.value)}
                                                        required
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* FECHA Y DETALLES DE ASIGNACIÓN */}
                                    <div className="modal-step-card" style={{ marginBottom: 0 }}>
                                        <strong style={{ fontSize: "0.85rem", color: "var(--text-main)", display: "block", marginBottom: "8px" }}>
                                            3. Fecha de Asignación
                                        </strong>

                                        <div>
                                            <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", display: "block", marginBottom: "4px" }}>
                                                Fecha de Asignación / Inicio
                                            </label>
                                            <input
                                                type="date"
                                                className="form-control-styled"
                                                value={fechaInicioForm}
                                                onChange={(e) => setFechaInicioForm(e.target.value)}
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* FOOTER */}
                                <div className="modal-footer-bar">
                                    <span style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>
                                        {pacientesSeleccionados.length > 0 && costoPersonalizado ? (
                                            <span>Tarifa por paciente: <strong>${parseFloat(costoPersonalizado || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</strong></span>
                                        ) : (
                                            "Selecciona paciente(s) y tarifa a asignar"
                                        )}
                                    </span>

                                    <div style={{ display: "flex", gap: "10px" }}>
                                        <button type="button" className="btn-modal-ghost" onClick={cerrarModal} disabled={guardando}>
                                            Cancelar
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={guardando || pacientesSeleccionados.length === 0 || !planSeleccionadoId}
                                            className="btn-modal-primary"
                                        >
                                            {guardando ? "Guardando..." : `Asignar a ${pacientesSeleccionados.length || 0} Paciente(s)`}
                                        </button>
                                    </div>
                                </div>
                            </form>
                        </div>
                    </div>,
                    document.body
                )}

            {/* ========================================================================= */}
            {/* MODAL DETALLES DE SESIONES                                                */}
            {/* ========================================================================= */}
            {modalDetalle &&
                createPortal(
                    <div className="modal-premium-backdrop" onClick={() => setModalDetalle(null)}>
                        <div className="modal-premium-dialog" style={{ maxWidth: "520px" }} onClick={(e) => e.stopPropagation()}>
                            <div className="modal-header-bar">
                                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                    <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "rgba(99, 102, 241, 0.12)", color: "#6366f1", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                        <FaHistory />
                                    </div>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "var(--text-main)" }}>
                                            Historial de Sesiones
                                        </h3>
                                        <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                                            {modalDetalle.pacienteNombre} — {modalDetalle.planNombre}
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setModalDetalle(null)}
                                    style={{ border: "none", background: "transparent", cursor: "pointer", color: "var(--text-muted)" }}
                                >
                                    <FaTimes />
                                </button>
                            </div>

                            <div className="modal-body-scrollable">
                                <div style={{ background: "rgba(248, 250, 252, 0.9)", border: "1px solid rgba(226, 232, 240, 0.9)", borderRadius: "12px", padding: "12px 16px", marginBottom: "1rem", display: "flex", justifyContent: "space-between" }}>
                                    <div>
                                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>Sesiones Faltantes</span>
                                        <strong style={{ fontSize: "1.1rem", color: "var(--primary, #6366f1)" }}>
                                            {modalDetalle.sesionesRestantes} de {modalDetalle.sesionesTotales}
                                        </strong>
                                    </div>
                                    <div>
                                        <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", display: "block" }}>Estado de Pago</span>
                                        <strong style={{ fontSize: "0.95rem", color: modalDetalle.estadoPago === "pagado" ? "#10b981" : "#f59e0b" }}>
                                            {modalDetalle.estadoPago === "pagado" ? "Ya se pagó" : "Pendiente de pago"}
                                        </strong>
                                    </div>
                                </div>

                                <h4 style={{ margin: "0 0 8px 0", fontSize: "0.85rem", fontWeight: 700, color: "var(--text-main)" }}>
                                    Sesiones Atendidas ({modalDetalle.historialConsumo?.length || 0})
                                </h4>

                                {(!modalDetalle.historialConsumo || modalDetalle.historialConsumo.length === 0) ? (
                                    <div style={{ padding: "12px", textAlign: "center", color: "var(--text-muted)", fontSize: "0.82rem", fontStyle: "italic" }}>
                                        Aún no se han registrado sesiones atendidas
                                    </div>
                                ) : (
                                    <div style={{ maxHeight: "180px", overflowY: "auto", border: "1px solid rgba(226, 232, 240, 0.8)", borderRadius: "10px" }}>
                                        {modalDetalle.historialConsumo.map((c, idx) => (
                                            <div
                                                key={idx}
                                                style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", borderBottom: "1px solid rgba(0,0,0,0.04)", fontSize: "0.8rem" }}
                                            >
                                                <div>
                                                    <strong>Sesión #{idx + 1}</strong>
                                                    {c.nota && <span style={{ color: "var(--text-muted)", marginLeft: "8px" }}>— {c.nota}</span>}
                                                </div>
                                                <span style={{ color: "var(--text-muted)" }}>
                                                    {new Date(c.fecha).toLocaleString("es-MX")}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="modal-footer-bar" style={{ justifyContent: "flex-end" }}>
                                <button type="button" className="btn-modal-primary" onClick={() => setModalDetalle(null)}>
                                    Cerrar
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body
                )}

            {/* ========================================================================= */}
            {/* MODAL REASIGNAR A NUEVO PLAN O TARIFA                                     */}
            {/* ========================================================================= */}
            {modalReasignar &&
                createPortal(
                    <div className="modal-premium-backdrop" onClick={cerrarModalReasignar}>
                        <div className="modal-premium-dialog" style={{ maxWidth: "480px" }} onClick={(e) => e.stopPropagation()}>
                            <div className="modal-header-bar">
                                <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                                    <div
                                        style={{
                                            width: "38px",
                                            height: "38px",
                                            borderRadius: "10px",
                                            background: "rgba(99, 102, 241, 0.12)",
                                            color: "#6366f1",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            fontSize: "1.1rem"
                                        }}
                                    >
                                        <FaLayerGroup />
                                    </div>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 800, color: "var(--text-main)" }}>
                                            Reasignar a Tarifa Activa
                                        </h3>
                                        <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-muted)" }}>
                                            {modalReasignar.pacienteNombre} ({modalReasignar.planNombre || "Sin plan"})
                                        </p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={cerrarModalReasignar}
                                    style={{ border: "none", background: "transparent", cursor: "pointer", color: "var(--text-muted)", fontSize: "1rem" }}
                                >
                                    <FaTimes />
                                </button>
                            </div>

                            <form
                                onSubmit={handleReasignarPlan}
                                style={{ display: "flex", flexDirection: "column", flex: "1 1 auto", minHeight: 0, overflow: "hidden" }}
                            >
                                <div className="modal-body-scrollable">
                                    <div style={{ marginBottom: "1.15rem" }}>
                                        <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-main)", display: "block", marginBottom: "6px" }}>
                                            Nuevo Plan o Tarifa Oficial (Configuración) <span style={{ color: "#ef4444" }}>*</span>
                                        </label>
                                        <select
                                            className="form-control-styled"
                                            value={nuevoPlanReasignarId}
                                            onChange={(e) => {
                                                const id = e.target.value;
                                                setNuevoPlanReasignarId(id);
                                                const p = planesCatalogo.find((x) => x._id === id);
                                                if (p) setNuevoCostoReasignar(String(p.costo));
                                            }}
                                            required
                                        >
                                            <option value="">-- Selecciona un plan o tarifa --</option>
                                            {planesCatalogo.map((p) => (
                                                <option key={p._id} value={p._id}>
                                                    {p.nombre} — ${(p.costo || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })} ({p.tipo === "paquete" ? `${p.sesiones} sesiones` : "Monto por Consulta"})
                                                </option>
                                            ))}
                                        </select>
                                    </div>

                                    <div style={{ marginBottom: "1rem" }}>
                                        <label style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--text-main)", display: "block", marginBottom: "6px" }}>
                                            Monto a Cobrar ($ MXN) <span style={{ color: "#ef4444" }}>*</span>
                                        </label>
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            className="form-control-styled"
                                            value={nuevoCostoReasignar}
                                            onChange={(e) => setNuevoCostoReasignar(e.target.value)}
                                            placeholder="0.00"
                                            required
                                        />
                                        <small style={{ color: "var(--text-muted)", fontSize: "0.75rem", display: "block", marginTop: "4px" }}>
                                            Se actualizará el plan del paciente y el monto registrado.
                                        </small>
                                    </div>
                                </div>

                                <div className="modal-footer-bar">
                                    <button type="button" className="btn-modal-ghost" onClick={cerrarModalReasignar} disabled={guardandoReasignacion}>
                                        Cancelar
                                    </button>
                                    <button
                                        type="submit"
                                        className="btn-modal-primary"
                                        disabled={guardandoReasignacion || !nuevoPlanReasignarId}
                                    >
                                        {guardandoReasignacion ? "Reasignando..." : "Confirmar Reasignación"}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>,
                    document.body
                )}
        </div>
    );
}
