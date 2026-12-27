import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import {
  FiFileText,
  FiSearch,
  FiRefreshCw,
  FiEdit2,
  FiCopy,
  FiCheck,
  FiPrinter,
  FiCheckCircle,
  FiAlertCircle,
  FiUser,
  FiX,
  FiXCircle,
  FiFilter,
  FiList,
  FiPlus,
  FiTrash2,
  FiCalendar,
  FiUpload,
  FiDownload,
  FiPaperclip
} from "react-icons/fi";
import api from "../../api.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { showSuccess, showError, showConfirm } from "../../utils/alerts.js";
import DatosFacturacionForm from "./DatosFacturacionForm.jsx";
import LoadingSpinner from "../layout/LoadingSpinner.jsx";
import {
  getRegimenLabel,
  getUsoCfdiLabel,
  getFormaPagoSatLabel,
  getMetodoPagoTexto,
  tieneDatosFiscalesCompletos,
  formatCurrencyMXN,
  formatFechaCorta,
  generarTextoResumenFactura,
  imprimirResumenFactura
} from "../../utils/satCatalogs.js";
import "./Finanzas.css";
import "./Facturacion.css";

export default function Facturacion() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const clinicaNombre = user?.client?.name || "Clínica";

  // Pestaña activa: "facturar" | "historial"
  const [activeTab, setActiveTab] = useState("facturar");

  // Pacientes
  const [pacientes, setPacientes] = useState([]);
  const [loadingPacientes, setLoadingPacientes] = useState(true);
  const [busquedaPaciente, setBusquedaPaciente] = useState("");
  const [selectedPacienteId, setSelectedPacienteId] = useState(() => searchParams.get("paciente") || "");

  // Datos y servicios del paciente actual
  const [loadingServicios, setLoadingServicios] = useState(false);
  const [pacienteActual, setPacienteActual] = useState(null);
  const [datosFiscales, setDatosFiscales] = useState(null);
  const [servicios, setServicios] = useState([]);
  const [resumenPaciente, setResumenPaciente] = useState({
    totalPendiente: 0,
    totalFacturado: 0,
    cantidadPendiente: 0,
    cantidadFacturada: 0
  });

  // Filtros de rango de fechas y estado (siempre visibles)
  const [estadoFiltro, setEstadoFiltro] = useState("pendientes");
  const [metodoFiltro, setMetodoFiltro] = useState("todos");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");

  // Selección de servicios y servicios manuales
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [serviciosManuales, setServiciosManuales] = useState([]);
  const [showManualForm, setShowManualForm] = useState(false);
  const [catalogoPlanes, setCatalogoPlanes] = useState([]);
  const [manualDraft, setManualDraft] = useState({
    concepto: "",
    monto: "",
    metodoPago: "efectivo",
    fecha: new Date().toISOString().slice(0, 10)
  });

  // Modales
  const [showModalEditarFiscal, setShowModalEditarFiscal] = useState(false);

  // Modal PERSISTENTE con los datos generados para facturar (no se cierra hasta presionar Cerrar)
  const [facturaPreview, setFacturaPreview] = useState(null);
  const [copiedField, setCopiedField] = useState("");
  const [folioFiscalInput, setFolioFiscalInput] = useState("");
  const [notasFacturaInput, setNotasFacturaInput] = useState("");
  const [registrandoFactura, setRegistrandoFactura] = useState(false);
  const [cancelandoFactura, setCancelandoFactura] = useState(false);
  const [zipFilePendiente, setZipFilePendiente] = useState(null);
  const [subiendoZip, setSubiendoZip] = useState(false);

  // Historial
  const [facturas, setFacturas] = useState([]);
  const [loadingFacturas, setLoadingFacturas] = useState(false);
  const [busquedaFacturas, setBusquedaFacturas] = useState("");
  const [estadoFacturasFiltro, setEstadoFacturasFiltro] = useState("todos");

  const cargarPacientes = async () => {
    try {
      setLoadingPacientes(true);
      const { data } = await api.get("/pacientes");
      if (Array.isArray(data)) setPacientes(data);
    } catch (err) {
      if (err?.response?.status === 404) setPacientes([]);
      else console.error("Error al cargar pacientes:", err);
    } finally {
      setLoadingPacientes(false);
    }
  };

  const cargarFacturas = async () => {
    try {
      setLoadingFacturas(true);
      const params = new URLSearchParams();
      if (estadoFacturasFiltro !== "todos") params.append("estado", estadoFacturasFiltro);
      if (busquedaFacturas.trim()) params.append("busqueda", busquedaFacturas.trim());
      const { data } = await api.get(`/facturacion/facturas?${params.toString()}`);
      if (data?.ok) setFacturas(data.facturas || []);
    } catch (err) {
      console.error("Error al cargar facturas:", err);
    } finally {
      setLoadingFacturas(false);
    }
  };

  const cargarServiciosPaciente = async (idPaciente) => {
    if (!idPaciente) return;
    try {
      setLoadingServicios(true);
      const { data } = await api.get(`/facturacion/paciente/${idPaciente}/servicios`);
      if (data?.ok) {
        setPacienteActual(data.paciente);
        setDatosFiscales(data.datosFacturacion);
        const lista = data.servicios || [];
        setServicios(lista);
        setResumenPaciente(
          data.resumen || {
            totalPendiente: 0,
            totalFacturado: 0,
            cantidadPendiente: 0,
            cantidadFacturada: 0
          }
        );
        const pendientesKeys = new Set(lista.filter((s) => !s.facturado).map((s) => s.itemKey));
        setSelectedKeys(pendientesKeys);
      }
    } catch (err) {
      console.error("Error al cargar servicios:", err);
      showError("Error", err?.response?.data?.message || "No se pudieron cargar los servicios del paciente.");
    } finally {
      setLoadingServicios(false);
    }
  };

  const cargarCatalogoPlanes = async () => {
    try {
      const { data } = await api.get("/costos-planes");
      const lista = Array.isArray(data) ? data : (data?.planes || data?.costos || []);
      setCatalogoPlanes(lista.filter((p) => p && p.activo !== false));
    } catch {
      setCatalogoPlanes([]);
    }
  };

  useEffect(() => {
    cargarPacientes();
    cargarFacturas();
    cargarCatalogoPlanes();
  }, []);

  useEffect(() => {
    if (selectedPacienteId) {
      cargarServiciosPaciente(selectedPacienteId);
    } else {
      setPacienteActual(null);
      setDatosFiscales(null);
      setServicios([]);
      setSelectedKeys(new Set());
    }
  }, [selectedPacienteId]);

  useEffect(() => {
    if (activeTab === "historial") cargarFacturas();
  }, [activeTab, estadoFacturasFiltro]);

  const pacientesFiltrados = useMemo(() => {
    const q = busquedaPaciente.trim().toLowerCase();
    return (pacientes || []).filter((p) => {
      if (!q) return true;
      const nombre = `${p.nombres || ""} ${p.apellidoPaterno || ""} ${p.apellidoMaterno || ""} ${p.apellidos || ""}`.toLowerCase();
      const tel = String(p.telefono || "").toLowerCase();
      const exp = String(p.identificadorPaciente || "").toLowerCase();
      const rfc = String(p.datosFacturacion?.rfc || "").toLowerCase();
      return nombre.includes(q) || tel.includes(q) || exp.includes(q) || rfc.includes(q);
    });
  }, [pacientes, busquedaPaciente]);

  const todosLosServicios = useMemo(() => {
    return [...serviciosManuales, ...(servicios || [])];
  }, [serviciosManuales, servicios]);

  // Servicios que caen dentro del rango de fechas y método de pago actual
  const serviciosEnRango = useMemo(() => {
    return todosLosServicios.filter((s) => {
      if (metodoFiltro !== "todos" && s.metodoPago !== metodoFiltro) return false;
      if (fechaInicio && new Date(s.fecha) < new Date(`${fechaInicio}T00:00:00`)) return false;
      if (fechaFin && new Date(s.fecha) > new Date(`${fechaFin}T23:59:59.999`)) return false;
      return true;
    });
  }, [todosLosServicios, metodoFiltro, fechaInicio, fechaFin]);

  const pendientesEnRango = useMemo(
    () => serviciosEnRango.filter((s) => !s.facturado),
    [serviciosEnRango]
  );

  const facturadosEnRango = useMemo(
    () => serviciosEnRango.filter((s) => s.facturado),
    [serviciosEnRango]
  );

  const serviciosFiltrados = useMemo(() => {
    if (estadoFiltro === "pendientes") return pendientesEnRango;
    if (estadoFiltro === "facturados") return facturadosEnRango;
    return serviciosEnRango;
  }, [serviciosEnRango, pendientesEnRango, facturadosEnRango, estadoFiltro]);

  // Al cambiar el rango de fechas o método de pago, seleccionar automáticamente SOLO las consultas pendientes dentro de ese rango (excluyendo ya facturadas)
  useEffect(() => {
    if (!selectedPacienteId) return;
    setSelectedKeys(new Set(pendientesEnRango.map((s) => s.itemKey)));
  }, [fechaInicio, fechaFin, metodoFiltro]);

  // Suma estrictamente solo servicios NO facturados y DENTRO del rango de fechas activo
  const serviciosSeleccionados = useMemo(() => {
    return pendientesEnRango.filter((s) => selectedKeys.has(s.itemKey));
  }, [pendientesEnRango, selectedKeys]);

  const totalSeleccionado = useMemo(() => {
    return serviciosSeleccionados.reduce((acc, s) => acc + (Number(s.monto) || 0), 0);
  }, [serviciosSeleccionados]);

  const formaPagoPrincipal = useMemo(() => {
    const sumas = {};
    serviciosSeleccionados.forEach((s) => {
      const mp = s.metodoPago || "efectivo";
      sumas[mp] = (sumas[mp] || 0) + (Number(s.monto) || 0);
    });
    let best = "efectivo";
    let maxV = -1;
    Object.entries(sumas).forEach(([k, v]) => {
      if (v > maxV) {
        maxV = v;
        best = k;
      }
    });
    return best;
  }, [serviciosSeleccionados]);

  const fiscalCompleto = tieneDatosFiscalesCompletos(datosFiscales);

  const aplicarRangoRapido = (preset) => {
    const hoy = new Date();
    const toIso = (d) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (preset === "mes_actual") {
      const ini = new Date(hoy.getFullYear(), hoy.getMonth(), 1);
      const fin = new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0);
      setFechaInicio(toIso(ini));
      setFechaFin(toIso(fin));
    } else if (preset === "mes_anterior") {
      const ini = new Date(hoy.getFullYear(), hoy.getMonth() - 1, 1);
      const fin = new Date(hoy.getFullYear(), hoy.getMonth(), 0);
      setFechaInicio(toIso(ini));
      setFechaFin(toIso(fin));
    } else {
      setFechaInicio("");
      setFechaFin("");
    }
  };

  const handleSeleccionarPaciente = (identificador) => {
    setSelectedPacienteId(identificador);
    setBusquedaPaciente("");
    setEstadoFiltro("pendientes");
    setMetodoFiltro("todos");
    setFechaInicio("");
    setFechaFin("");
    setServiciosManuales([]);
    setShowManualForm(false);
    setSearchParams({ paciente: identificador }, { replace: true });
  };

  const handleCambiarPaciente = () => {
    setSelectedPacienteId("");
    setServiciosManuales([]);
    setShowManualForm(false);
    setSearchParams({}, { replace: true });
  };

  const handleNuevaFactura = () => {
    setFacturaPreview(null);
    setActiveTab("facturar");
    setSelectedPacienteId("");
    setBusquedaPaciente("");
    setServiciosManuales([]);
    setShowManualForm(false);
    setFolioFiscalInput("");
    setNotasFacturaInput("");
    setSearchParams({}, { replace: true });
  };

  const handleAgregarManual = (e) => {
    e.preventDefault();
    const concepto = manualDraft.concepto.trim();
    const montoNum = Number(manualDraft.monto);
    if (!concepto) {
      return showError("Concepto requerido", "Escribe el nombre del servicio o concepto.");
    }
    if (isNaN(montoNum) || montoNum <= 0) {
      return showError("Monto inválido", "Ingresa un monto mayor a 0.");
    }
    const key = `man:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nuevoItem = {
      itemKey: key,
      origen: "manual",
      origenId: null,
      subPagoId: null,
      fecha: manualDraft.fecha ? new Date(`${manualDraft.fecha}T12:00:00`).toISOString() : new Date().toISOString(),
      concepto,
      categoria: "consulta",
      metodoPago: manualDraft.metodoPago || "efectivo",
      monto: montoNum,
      facturado: false,
      facturaFolio: ""
    };
    setServiciosManuales((prev) => [nuevoItem, ...prev]);
    setSelectedKeys((prev) => new Set([...prev, key]));
    setManualDraft({
      concepto: "",
      monto: "",
      metodoPago: manualDraft.metodoPago || "efectivo",
      fecha: manualDraft.fecha || new Date().toISOString().slice(0, 10)
    });
    setEstadoFiltro("pendientes");
  };

  const handleQuitarManual = (itemKey) => {
    setServiciosManuales((prev) => prev.filter((m) => m.itemKey !== itemKey));
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      next.delete(itemKey);
      return next;
    });
  };

  const toggleItem = (itemKey) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  };

  const allVisiblePendingSelected = useMemo(() => {
    const visiblesPend = serviciosFiltrados.filter((s) => !s.facturado);
    if (visiblesPend.length === 0) return false;
    return visiblesPend.every((s) => selectedKeys.has(s.itemKey));
  }, [serviciosFiltrados, selectedKeys]);

  const handleToggleAllVisible = () => {
    const visiblesPend = serviciosFiltrados.filter((s) => !s.facturado);
    const next = new Set(selectedKeys);
    if (allVisiblePendingSelected) {
      visiblesPend.forEach((s) => next.delete(s.itemKey));
    } else {
      visiblesPend.forEach((s) => next.add(s.itemKey));
    }
    setSelectedKeys(next);
  };

  // Abrir pantalla fija en pantalla con todos los datos generados para facturar
  const handleAbrirDatosFactura = () => {
    if (!pacienteActual) return;
    if (serviciosSeleccionados.length === 0) {
      return showError("Sin servicios", "Selecciona al menos un servicio para generar los datos de factura.");
    }
    setFolioFiscalInput("");
    setNotasFacturaInput("");
    setZipFilePendiente(null);
    setCopiedField("");
    setFacturaPreview({
      yaRegistrada: false,
      estado: "borrador",
      folio: "",
      folioFiscal: "",
      periodoDesde: fechaInicio,
      periodoHasta: fechaFin,
      fechaEmision: new Date(),
      identificadorPaciente: pacienteActual.identificadorPaciente,
      pacienteNombre: pacienteActual.nombreCompleto,
      datosFiscales: datosFiscales || {},
      conceptos: serviciosSeleccionados,
      total: totalSeleccionado,
      formaPagoPrincipal,
      notas: "",
      archivoZip: null
    });
  };

  const handleAbrirFacturaHistorial = (fac) => {
    setCopiedField("");
    setZipFilePendiente(null);
    setFacturaPreview({
      yaRegistrada: true,
      _id: fac._id,
      estado: fac.estado,
      folio: fac.folio,
      folioFiscal: fac.folioFiscal || "",
      periodoDesde: fac.periodoDesde || "",
      periodoHasta: fac.periodoHasta || "",
      fechaEmision: fac.fechaEmision,
      identificadorPaciente: fac.identificadorPaciente,
      pacienteNombre: fac.pacienteNombre,
      datosFiscales: fac.datosFiscales || {},
      conceptos: fac.conceptos || [],
      total: fac.total,
      formaPagoPrincipal: fac.formaPagoPrincipal || "efectivo",
      notas: fac.notas || "",
      archivoZip: fac.archivoZip || null
    });
  };

  const formatFileSize = (bytes = 0) => {
    if (!bytes) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const validateZipFile = (file) => {
    if (!file) return false;
    const isZip = file.name.toLowerCase().endsWith(".zip");
    if (!isZip) {
      showError("Formato inválido", "Por favor selecciona únicamente un archivo en formato .zip.");
      return false;
    }
    if (file.size > 10 * 1024 * 1024) {
      showError("Archivo demasiado grande", "El archivo .zip no debe superar los 10 MB.");
      return false;
    }
    return true;
  };

  const handleSubirZipAFactura = async (facturaId, file) => {
    if (!facturaId || !validateZipFile(file)) return;
    try {
      setSubiendoZip(true);
      const formData = new FormData();
      formData.append("archivo", file);
      const { data } = await api.post(`/facturacion/facturas/${facturaId}/archivo`, formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });
      if (data?.ok) {
        showSuccess("Archivo .zip guardado", `Se adjuntó "${file.name}" correctamente.`);
        if (facturaPreview && facturaPreview._id === facturaId) {
          setFacturaPreview((prev) => (prev ? { ...prev, archivoZip: data.archivoZip } : prev));
        }
        await cargarFacturas();
      }
    } catch (err) {
      console.error("Error al subir .zip:", err);
      showError("Error", err?.response?.data?.message || "No se pudo subir el archivo .zip.");
    } finally {
      setSubiendoZip(false);
    }
  };

  const handleDescargarZip = async (facturaId, nombreFallback = "factura.zip") => {
    try {
      const response = await api.get(`/facturacion/facturas/${facturaId}/archivo`, {
        responseType: "blob"
      });
      const blob = new Blob([response.data], { type: "application/zip" });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nombreFallback;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Error al descargar .zip:", err);
      showError("Error", "No se pudo descargar el archivo .zip de la factura.");
    }
  };

  const handleEliminarZip = async (facturaId) => {
    const confirmed = await showConfirm(
      "¿Quitar archivo .zip?",
      "Se eliminará el archivo .zip adjunto de esta factura. Podrás subir otro después."
    );
    if (!confirmed) return;
    try {
      setSubiendoZip(true);
      const { data } = await api.delete(`/facturacion/facturas/${facturaId}/archivo`);
      if (data?.ok) {
        showSuccess("Archivo eliminado", "Se quitó el archivo .zip de la factura.");
        if (facturaPreview && facturaPreview._id === facturaId) {
          setFacturaPreview((prev) => (prev ? { ...prev, archivoZip: null } : prev));
        }
        await cargarFacturas();
      }
    } catch (err) {
      showError("Error", err?.response?.data?.message || "No se pudo eliminar el archivo .zip.");
    } finally {
      setSubiendoZip(false);
    }
  };

  const copySingleValue = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(String(value));
      setCopiedField(key);
      setTimeout(() => {
        setCopiedField((curr) => (curr === key ? "" : curr));
      }, 1800);
    } catch {
      showError("Error", "No se pudo copiar al portapapeles.");
    }
  };

  const handleCopiarTodoModal = async () => {
    if (!facturaPreview) return;
    const texto = generarTextoResumenFactura({
      clinicaNombre,
      pacienteNombre: facturaPreview.pacienteNombre,
      datosFiscales: facturaPreview.datosFiscales,
      conceptos: facturaPreview.conceptos,
      total: facturaPreview.total,
      formaPagoPrincipal: facturaPreview.formaPagoPrincipal,
      folio: facturaPreview.folio,
      folioFiscal: facturaPreview.yaRegistrada ? facturaPreview.folioFiscal : folioFiscalInput.trim(),
      periodoDesde: facturaPreview.periodoDesde || "",
      periodoHasta: facturaPreview.periodoHasta || "",
      notas: facturaPreview.yaRegistrada ? facturaPreview.notas : notasFacturaInput.trim()
    });
    try {
      await navigator.clipboard.writeText(texto);
      setCopiedField("__ALL__");
      setTimeout(() => setCopiedField((curr) => (curr === "__ALL__" ? "" : curr)), 2000);
    } catch {
      showError("Error", "Tu navegador bloqueó el acceso al portapapeles.");
    }
  };

  const handleImprimirModal = () => {
    if (!facturaPreview) return;
    const ok = imprimirResumenFactura({
      clinicaNombre,
      pacienteNombre: facturaPreview.pacienteNombre,
      datosFiscales: facturaPreview.datosFiscales,
      conceptos: facturaPreview.conceptos,
      total: facturaPreview.total,
      formaPagoPrincipal: facturaPreview.formaPagoPrincipal,
      folio: facturaPreview.folio,
      folioFiscal: facturaPreview.yaRegistrada ? facturaPreview.folioFiscal : folioFiscalInput.trim(),
      periodoDesde: facturaPreview.periodoDesde || "",
      periodoHasta: facturaPreview.periodoHasta || "",
      fechaEmision: facturaPreview.fechaEmision,
      notas: facturaPreview.yaRegistrada ? facturaPreview.notas : notasFacturaInput.trim()
    });
    if (!ok) {
      showError("Ventana bloqueada", "Permite las ventanas emergentes para imprimir o guardar en PDF.");
    }
  };

  // Marcar como facturado SIN cerrar la ventana de datos generados (se queda en pantalla hasta que el usuario dé Cerrar)
  const handleMarcarFacturadoDesdeModal = async () => {
    if (!facturaPreview || facturaPreview.yaRegistrada) return;
    const dfActual = facturaPreview.datosFiscales || {};
    if (!tieneDatosFiscalesCompletos(dfActual)) {
      return showError(
        "Faltan datos fiscales",
        "Primero captura RFC, Razón Social, Régimen Fiscal y Código Postal del paciente."
      );
    }

    try {
      setRegistrandoFactura(true);
      const payload = {
        identificadorPaciente: facturaPreview.identificadorPaciente,
        folioFiscal: folioFiscalInput.trim(),
        notas: notasFacturaInput.trim(),
        periodoDesde: facturaPreview.periodoDesde || fechaInicio || "",
        periodoHasta: facturaPreview.periodoHasta || fechaFin || "",
        datosFiscales: dfActual,
        items: facturaPreview.conceptos.map((c) => ({
          itemKey: c.itemKey,
          origen: c.origen,
          origenId: c.origenId,
          subPagoId: c.subPagoId,
          concepto: c.concepto,
          monto: c.monto,
          metodoPago: c.metodoPago,
          fecha: c.fecha
        }))
      };

      const { data } = await api.post("/facturacion/facturas", payload);
      if (data?.ok && data.factura) {
        let archivoZipFinal = data.factura.archivoZip || null;

        // Si el usuario seleccionó un archivo .zip antes de guardar, subirlo enseguida
        if (zipFilePendiente) {
          try {
            const formData = new FormData();
            formData.append("archivo", zipFilePendiente);
            const uploadRes = await api.post(`/facturacion/facturas/${data.factura._id}/archivo`, formData, {
              headers: { "Content-Type": "multipart/form-data" }
            });
            if (uploadRes?.data?.ok) {
              archivoZipFinal = uploadRes.data.archivoZip;
            }
          } catch (uploadErr) {
            console.error("Factura guardada pero falló subida de .zip:", uploadErr);
            showError("Aviso", "La factura se registró, pero no se pudo subir el .zip. Puedes volver a intentarlo abajo.");
          }
          setZipFilePendiente(null);
        }

        // Limpiar los servicios manuales que ya se facturaron
        const facturadosKeys = new Set(facturaPreview.conceptos.map((c) => c.itemKey));
        setServiciosManuales((prev) => prev.filter((m) => !facturadosKeys.has(m.itemKey)));
        // Mantener el modal ABIERTO actualizado con el folio guardado
        setFacturaPreview({
          yaRegistrada: true,
          _id: data.factura._id,
          estado: data.factura.estado,
          folio: data.factura.folio,
          folioFiscal: data.factura.folioFiscal || "",
          periodoDesde: data.factura.periodoDesde || "",
          periodoHasta: data.factura.periodoHasta || "",
          fechaEmision: data.factura.fechaEmision,
          identificadorPaciente: data.factura.identificadorPaciente,
          pacienteNombre: data.factura.pacienteNombre,
          datosFiscales: data.factura.datosFiscales || dfActual,
          conceptos: data.factura.conceptos || facturaPreview.conceptos,
          total: data.factura.total,
          formaPagoPrincipal: data.factura.formaPagoPrincipal,
          notas: data.factura.notas || "",
          archivoZip: archivoZipFinal
        });
        showSuccess(
          "Marcado como Facturado",
          `Folio ${data.factura.folio} guardado${archivoZipFinal?.nombreOriginal ? " junto con su archivo .zip" : ""}. Los datos siguen en pantalla hasta que presiones Cerrar.`
        );
        await Promise.all([
          cargarServiciosPaciente(facturaPreview.identificadorPaciente),
          cargarFacturas()
        ]);
      }
    } catch (err) {
      console.error("Error al registrar factura:", err);
      showError("Error", err?.response?.data?.message || "No se pudo marcar como facturado.");
    } finally {
      setRegistrandoFactura(false);
    }
  };

  const handleCancelarFactura = async (fac) => {
    const confirmed = await showConfirm(
      `¿Revertir ${fac.folio}?`,
      `Los ${fac.conceptos?.length || 0} servicio(s) volverán a quedar pendientes por facturar.`
    );
    if (!confirmed) return;

    try {
      setCancelandoFactura(true);
      const { data } = await api.put(`/facturacion/facturas/${fac._id}/cancelar`);
      if (data?.ok) {
        showSuccess("Factura revertida", data.message);
        await cargarFacturas();
        if (selectedPacienteId && selectedPacienteId === fac.identificadorPaciente) {
          cargarServiciosPaciente(selectedPacienteId);
        }
      }
    } catch (err) {
      showError("Error", err?.response?.data?.message || "No se pudo cancelar la factura.");
    } finally {
      setCancelandoFactura(false);
    }
  };

  const facturasActivasCount = useMemo(
    () => facturas.filter((f) => f.estado === "facturada").length,
    [facturas]
  );

  return (
    <div className="finanzas-container fact-page">
      {registrandoFactura && <LoadingSpinner fullScreen text="Registrando factura..." />}
      {cancelandoFactura && <LoadingSpinner fullScreen text="Revirtiendo registro de factura..." />}
      {subiendoZip && <LoadingSpinner fullScreen text="Procesando archivo .zip..." />}
      {/* Header compacto */}
      <div className="finanzas-header fact-header-compact">
        <div>
          <h2 className="finanzas-title">
            <FiFileText className="title-icon" /> Facturación
          </h2>
          <p className="finanzas-subtitle">
            Selecciona al paciente, suma sus servicios y ten sus datos fiscales listos en pantalla.
          </p>
        </div>
        <div className="header-actions">
          {(selectedPacienteId || activeTab === "historial") && (
            <button type="button" className="btn-fact-new" onClick={handleNuevaFactura}>
              <FiPlus size={17} /> Nueva Factura
            </button>
          )}
          <button
            type="button"
            className="btn-refrescar"
            onClick={() => {
              cargarPacientes();
              cargarFacturas();
              if (selectedPacienteId) cargarServiciosPaciente(selectedPacienteId);
            }}
            title="Actualizar"
          >
            <FiRefreshCw className={loadingPacientes || loadingServicios || loadingFacturas ? "spin" : ""} size={18} />
          </button>
        </div>
      </div>

      {/* Pestañas */}
      <div className="facturacion-tabs">
        <button
          type="button"
          className={`facturacion-tab-btn ${activeTab === "facturar" ? "active" : ""}`}
          onClick={() => setActiveTab("facturar")}
        >
          <FiFileText size={15} /> Facturar Paciente
        </button>
        <button
          type="button"
          className={`facturacion-tab-btn ${activeTab === "historial" ? "active" : ""}`}
          onClick={() => setActiveTab("historial")}
        >
          <FiList size={15} /> Historial
          <span className="facturacion-tab-badge">{facturasActivasCount}</span>
        </button>
      </div>

      {activeTab === "facturar" ? (
        <div className="fact-simple-stack">
          {/* 1. Buscador / Paciente seleccionado */}
          {!selectedPacienteId ? (
            <div className="fact-card">
              <div className="fact-patient-input-wrap">
                <FiSearch size={18} color="#64748b" />
                <input
                  type="text"
                  value={busquedaPaciente}
                  onChange={(e) => setBusquedaPaciente(e.target.value)}
                  placeholder="Buscar paciente por nombre, teléfono o RFC..."
                />
              </div>

              <div className="fact-patient-dropdown">
                {loadingPacientes ? (
                  <div className="fact-loading-box">
                    <LoadingSpinner size="medium" text="Cargando pacientes..." />
                  </div>
                ) : pacientesFiltrados.length === 0 ? (
                  <div className="fact-empty-inline">No se encontraron pacientes.</div>
                ) : (
                  pacientesFiltrados.slice(0, 40).map((p) => {
                    const nom = `${p.nombres || ""} ${p.apellidos || `${p.apellidoPaterno || ""} ${p.apellidoMaterno || ""}`}`.replace(/\s+/g, " ").trim();
                    const listo = tieneDatosFiscalesCompletos(p.datosFacturacion);
                    return (
                      <button
                        key={p._id || p.identificadorPaciente}
                        type="button"
                        className="fact-patient-option"
                        onClick={() => handleSeleccionarPaciente(p.identificadorPaciente)}
                      >
                        <div className="fact-patient-opt-main">
                          <div className="fact-patient-option-name">{nom}</div>
                          <div className="fact-patient-option-meta">
                            {p.datosFacturacion?.rfc ? `RFC: ${p.datosFacturacion.rfc}` : "Sin RFC"}
                            {p.telefono ? ` • ${p.telefono}` : ""}
                          </div>
                        </div>
                        <span className={`fact-rfc-pill ${listo ? "ready" : "missing"}`}>
                          {listo ? "RFC listo" : "Falta RFC"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Barra compacta del paciente + sus datos fiscales */}
              <div className="fact-card fact-patient-compact-card">
                <div className="fact-patient-top-row">
                  <div className="fact-patient-identity">
                    <div className="fact-avatar">
                      <FiUser size={18} />
                    </div>
                    <div className="fact-patient-identity-text">
                      <div className="fact-patient-name-lg">
                        {pacienteActual?.nombreCompleto || "Cargando..."}
                      </div>
                      <div className="fact-patient-fiscal-mini">
                        {fiscalCompleto ? (
                          <>
                            <strong>{datosFiscales.rfc}</strong> • {datosFiscales.razonSocial} • CP {datosFiscales.codigoPostal} • {datosFiscales.usoCfdi}
                          </>
                        ) : (
                          <span style={{ color: "#b45309", fontWeight: 600 }}>
                            Sin datos fiscales completos
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="fact-patient-top-actions">
                    <button
                      type="button"
                      className={`fact-btn-fiscal ${fiscalCompleto ? "" : "highlight"}`}
                      onClick={() => setShowModalEditarFiscal(true)}
                    >
                      <FiEdit2 size={14} /> {fiscalCompleto ? "Datos fiscales" : "Capturar datos fiscales"}
                    </button>
                    <button type="button" className="btn-fact-change" onClick={handleCambiarPaciente}>
                      Cambiar
                    </button>
                  </div>
                </div>
              </div>

              {/* Rango de fechas siempre visible + filtros rápidos 
              <div className="fact-card fact-daterange-card">
                <div className="fact-daterange-head">
                  <div className="fact-daterange-title">
                    <FiCalendar size={15} style={{ color: "var(--primary, #6366f1)" }} /> Rango de fechas a consultar
                  </div>
                  <div className="fact-preset-btns">
                    <button type="button" className="fact-preset-btn" onClick={() => aplicarRangoRapido("mes_actual")}>
                      Este mes
                    </button>
                    <button type="button" className="fact-preset-btn" onClick={() => aplicarRangoRapido("mes_anterior")}>
                      Mes anterior
                    </button>
                    {(fechaInicio || fechaFin) && (
                      <button type="button" className="fact-preset-btn clear" onClick={() => aplicarRangoRapido("todo")}>
                        Todas las fechas
                      </button>
                    )}
                  </div>
                </div>

                <div className="fact-filters-row fact-filters-inline">
                  <div className="fact-filter-group">
                    <label>Desde</label>
                    <input type="date" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
                  </div>
                  <div className="fact-filter-group">
                    <label>Hasta</label>
                    <input type="date" value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} />
                  </div>
                  <div className="fact-filter-group">
                    <label>Método de pago</label>
                    <select value={metodoFiltro} onChange={(e) => setMetodoFiltro(e.target.value)}>
                      <option value="todos">Todos</option>
                      <option value="efectivo">Efectivo</option>
                      <option value="tarjeta">Tarjeta</option>
                      <option value="transferencia">Transferencia</option>
                      <option value="otro">Otro</option>
                    </select>
                  </div>
                </div>

                {facturadosEnRango.length > 0 && estadoFiltro === "pendientes" && (
                  <div className="fact-omitted-note">
                    <FiCheckCircle size={14} />
                    <span>
                      <strong>{facturadosEnRango.length}</strong> consulta{facturadosEnRango.length === 1 ? "" : "s"} en este rango ya {facturadosEnRango.length === 1 ? "fue facturada" : "fueron facturadas"} y no se consideran en la suma.
                    </span>
                  </div>
                )}
              </div>*/}

              {/* Barra directa de Total + Botón principal (visible arriba y cómodo en móvil y PC) */}
              <div className="fact-total-bar">
                <div className="fact-total-info">
                  <span className="fact-total-caption">
                    {serviciosSeleccionados.length} servicio{serviciosSeleccionados.length === 1 ? "" : "s"} pendiente{serviciosSeleccionados.length === 1 ? "" : "s"} seleccionado{serviciosSeleccionados.length === 1 ? "" : "s"} • Exento de IVA
                  </span>
                  <div className="fact-total-amount">{formatCurrencyMXN(totalSeleccionado)}</div>
                </div>

                <button
                  type="button"
                  className="btn-fact-generate"
                  disabled={serviciosSeleccionados.length === 0}
                  onClick={handleAbrirDatosFactura}
                >
                  <FiFileText size={17} /> Generar datos de factura
                </button>
              </div>

              {/* Lista simple de servicios del paciente */}
              <div className="fact-card">
                <div className="fact-services-toolbar">
                  <div className="fact-pill-toggle">
                    <button
                      type="button"
                      className={estadoFiltro === "pendientes" ? "active" : ""}
                      onClick={() => setEstadoFiltro("pendientes")}
                    >
                      Pendientes ({pendientesEnRango.length})
                    </button>
                    <button
                      type="button"
                      className={estadoFiltro === "facturados" ? "active" : ""}
                      onClick={() => setEstadoFiltro("facturados")}
                    >
                      Ya facturadas ({facturadosEnRango.length})
                    </button>
                    <button
                      type="button"
                      className={estadoFiltro === "todos" ? "active" : ""}
                      onClick={() => setEstadoFiltro("todos")}
                    >
                      Todas ({serviciosEnRango.length})
                    </button>
                  </div>

                  <div className="fact-services-right-controls">
                    <button
                      type="button"
                      className={`fact-mini-btn fact-btn-add-manual ${showManualForm ? "active" : ""}`}
                      onClick={() => setShowManualForm((v) => !v)}
                    >
                      <FiPlus size={14} /> Agregar servicio manual
                    </button>
                    {serviciosFiltrados.some((s) => !s.facturado) && (
                      <button type="button" className="fact-mini-btn" onClick={handleToggleAllVisible}>
                        {allVisiblePendingSelected ? "Deseleccionar" : "Seleccionar todos"}
                      </button>
                    )}
                  </div>
                </div>

                {showManualForm && (
                  <form className="fact-manual-box" onSubmit={handleAgregarManual}>
                    <div className="fact-manual-header">
                      <span>Agregar servicio o monto manual a la suma</span>
                      {catalogoPlanes.length > 0 && (
                        <select
                          className="fact-select-compact fact-catalog-select"
                          defaultValue=""
                          onChange={(e) => {
                            const plan = catalogoPlanes.find((p) => String(p._id) === e.target.value);
                            if (plan) {
                              setManualDraft((prev) => ({
                                ...prev,
                                concepto: plan.nombre || prev.concepto,
                                monto: String(plan.costo ?? "")
                              }));
                            }
                          }}
                        >
                          <option value="">Elegir del catálogo (opcional)...</option>
                          {catalogoPlanes.map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.nombre} — {formatCurrencyMXN(p.costo)}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="fact-manual-grid">
                      <div className="fact-filter-group fact-manual-concept">
                        <label>Servicio / Concepto *</label>
                        <input
                          type="text"
                          value={manualDraft.concepto}
                          onChange={(e) => setManualDraft((prev) => ({ ...prev, concepto: e.target.value }))}
                          placeholder="Ej. Sesión de Fisioterapia"
                          required
                        />
                      </div>
                      <div className="fact-filter-group">
                        <label>Monto (MXN) *</label>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          value={manualDraft.monto}
                          onChange={(e) => setManualDraft((prev) => ({ ...prev, monto: e.target.value }))}
                          placeholder="0.00"
                          required
                        />
                      </div>
                      <div className="fact-filter-group">
                        <label>Pago</label>
                        <select
                          value={manualDraft.metodoPago}
                          onChange={(e) => setManualDraft((prev) => ({ ...prev, metodoPago: e.target.value }))}
                        >
                          <option value="efectivo">Efectivo</option>
                          <option value="tarjeta">Tarjeta</option>
                          <option value="transferencia">Transferencia</option>
                          <option value="otro">Otro</option>
                        </select>
                      </div>
                      <div className="fact-filter-group">
                        <label>Fecha</label>
                        <input
                          type="date"
                          value={manualDraft.fecha}
                          onChange={(e) => setManualDraft((prev) => ({ ...prev, fecha: e.target.value }))}
                        />
                      </div>
                    </div>
                    <div className="fact-manual-actions">
                      <button type="button" className="btn-df-cancel" onClick={() => setShowManualForm(false)}>
                        Cerrar
                      </button>
                      <button type="submit" className="btn-df-save">
                        <FiPlus size={14} /> Agregar a la suma
                      </button>
                    </div>
                  </form>
                )}

                {loadingServicios ? (
                  <div className="fact-loading-box">
                    <LoadingSpinner size="medium" text="Consultando servicios del paciente..." />
                  </div>
                ) : serviciosFiltrados.length === 0 ? (
                  <div className="fact-empty-state">
                    <FiAlertCircle size={26} style={{ marginBottom: 6, opacity: 0.5 }} />
                    <div style={{ fontWeight: 600, color: "#334155" }}>No hay servicios en esta vista</div>
                    <div style={{ fontSize: "0.82rem", marginTop: 4 }}>
                      {estadoFiltro === "pendientes"
                        ? "Este paciente no tiene cobros pendientes por facturar."
                        : "Prueba cambiando el filtro."}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Vista Escritorio (Tabla) */}
                    <div className="fact-table-wrap fact-desktop-only">
                      <table className="fact-table">
                        <thead>
                          <tr>
                            <th style={{ width: 40, textAlign: "center" }}>Inc.</th>
                            <th style={{ width: 105 }}>Fecha</th>
                            <th>Servicio</th>
                            <th style={{ width: 120 }}>Pago</th>
                            <th style={{ width: 130 }}>Estado</th>
                            <th style={{ width: 115, textAlign: "right" }}>Importe</th>
                          </tr>
                        </thead>
                        <tbody>
                          {serviciosFiltrados.map((s) => {
                            const checked = !s.facturado && selectedKeys.has(s.itemKey);
                            return (
                              <tr
                                key={s.itemKey}
                                className={s.facturado ? "row-invoiced" : checked ? "row-selected" : ""}
                                onClick={() => !s.facturado && toggleItem(s.itemKey)}
                                style={{ cursor: s.facturado ? "default" : "pointer" }}
                              >
                                <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    className="fact-checkbox"
                                    checked={checked}
                                    disabled={s.facturado}
                                    onChange={() => toggleItem(s.itemKey)}
                                  />
                                </td>
                                <td>{formatFechaCorta(s.fecha)}</td>
                                <td>
                                  <span style={{ fontWeight: 600 }}>{s.concepto}</span>
                                  <span className={`fact-origin-tag ${s.origen === "suscripcion" ? "paquete" : s.origen === "manual" ? "manual" : ""}`}>
                                    {s.origen === "suscripcion" ? "Paquete" : s.origen === "manual" ? "Manual" : "Caja"}
                                  </span>
                                </td>
                                <td>{getMetodoPagoTexto(s.metodoPago)}</td>
                                <td>
                                  {s.facturado ? (
                                    <span className="fact-status-pill invoiced">
                                      <FiCheckCircle size={12} /> {s.facturaFolio || "Facturado"}
                                    </span>
                                  ) : (
                                    <span className="fact-status-pill pending">Pendiente</span>
                                  )}
                                </td>
                                <td style={{ textAlign: "right", fontWeight: 700 }}>
                                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                    <span>{formatCurrencyMXN(s.monto)}</span>
                                    {s.origen === "manual" && (
                                      <button
                                        type="button"
                                        className="fact-remove-manual-btn"
                                        title="Quitar servicio manual"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleQuitarManual(s.itemKey);
                                        }}
                                      >
                                        <FiTrash2 size={13} />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Vista Móvil (Tarjetas táctiles 100% responsivas) */}
                    <div className="fact-mobile-cards fact-mobile-only">
                      {serviciosFiltrados.map((s) => {
                        const checked = !s.facturado && selectedKeys.has(s.itemKey);
                        return (
                          <div
                            key={s.itemKey}
                            className={`fact-mobile-item ${s.facturado ? "invoiced" : checked ? "selected" : ""}`}
                            onClick={() => !s.facturado && toggleItem(s.itemKey)}
                          >
                            <div className="fact-mobile-item-left">
                              <input
                                type="checkbox"
                                className="fact-checkbox"
                                checked={checked}
                                disabled={s.facturado}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => toggleItem(s.itemKey)}
                              />
                              <div className="fact-mobile-item-body">
                                <div className="fact-mobile-item-title">{s.concepto}</div>
                                <div className="fact-mobile-item-meta">
                                  {formatFechaCorta(s.fecha)} • {getMetodoPagoTexto(s.metodoPago)}
                                  <span className={`fact-origin-tag ${s.origen === "suscripcion" ? "paquete" : s.origen === "manual" ? "manual" : ""}`}>
                                    {s.origen === "suscripcion" ? "Paquete" : s.origen === "manual" ? "Manual" : "Caja"}
                                  </span>
                                </div>
                              </div>
                            </div>
                            <div className="fact-mobile-item-right">
                              <div className="fact-mobile-item-amount">{formatCurrencyMXN(s.monto)}</div>
                              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                {s.facturado ? (
                                  <span className="fact-status-pill invoiced">{s.facturaFolio || "Facturado"}</span>
                                ) : (
                                  <span className="fact-status-pill pending">Pendiente</span>
                                )}
                                {s.origen === "manual" && (
                                  <button
                                    type="button"
                                    className="fact-remove-manual-btn"
                                    title="Quitar"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleQuitarManual(s.itemKey);
                                    }}
                                  >
                                    <FiTrash2 size={13} />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        /* Pestaña Historial */
        <div className="fact-card">
          <div className="fact-history-toolbar">
            <div className="fact-patient-input-wrap" style={{ flex: 1, minWidth: 200 }}>
              <FiSearch size={16} color="#64748b" />
              <input
                type="text"
                value={busquedaFacturas}
                onChange={(e) => setBusquedaFacturas(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && cargarFacturas()}
                placeholder="Buscar folio, paciente o RFC..."
              />
            </div>
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <select
                value={estadoFacturasFiltro}
                onChange={(e) => setEstadoFacturasFiltro(e.target.value)}
                className="fact-select-compact"
              >
                <option value="todos">Todas</option>
                <option value="facturada">Facturadas</option>
                <option value="cancelada">Canceladas</option>
              </select>
              <button type="button" className="fact-mini-btn" onClick={cargarFacturas}>
                Buscar
              </button>
            </div>
          </div>

          {loadingFacturas ? (
            <div className="fact-loading-box">
              <LoadingSpinner size="medium" text="Cargando historial de facturas..." />
            </div>
          ) : facturas.length === 0 ? (
            <div className="fact-empty-state">
              <FiFileText size={28} style={{ marginBottom: 6, opacity: 0.45 }} />
              <div style={{ fontWeight: 600, color: "#334155" }}>No hay facturas registradas</div>
            </div>
          ) : (
            <>
              {/* Desktop tabla historial */}
              <div className="fact-table-wrap fact-desktop-only">
                <table className="fact-table">
                  <thead>
                    <tr>
                      <th>Folio</th>
                      <th>Fecha</th>
                      <th>Paciente / RFC</th>
                      <th>Estado</th>
                      <th style={{ textAlign: "right" }}>Total</th>
                      <th style={{ textAlign: "right" }}>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facturas.map((fac) => (
                      <tr key={fac._id}>
                        <td>
                          <strong>{fac.folio}</strong>
                          {fac.folioFiscal && <div style={{ fontSize: "0.72rem", color: "#64748b" }}>{fac.folioFiscal}</div>}
                        </td>
                        <td>
                          {formatFechaCorta(fac.fechaEmision)}
                          {(fac.periodoDesde || fac.periodoHasta) && (
                            <div style={{ fontSize: "0.72rem", color: "var(--primary, #6366f1)", fontWeight: 600 }}>
                              Periodo: {fac.periodoDesde ? formatFechaCorta(`${fac.periodoDesde}T12:00:00`) : "Inicio"} – {fac.periodoHasta ? formatFechaCorta(`${fac.periodoHasta}T12:00:00`) : "Hoy"}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{fac.pacienteNombre}</div>
                          <div style={{ fontSize: "0.75rem", color: "#64748b" }}>{fac.datosFiscales?.rfc}</div>
                        </td>
                        <td>
                          {fac.estado === "facturada" ? (
                            <span className="fact-status-pill invoiced">Facturada</span>
                          ) : (
                            <span className="fact-status-pill cancelled">Cancelada</span>
                          )}
                        </td>
                        <td style={{ textAlign: "right", fontWeight: 700 }}>{formatCurrencyMXN(fac.total)}</td>
                        <td>
                          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.4rem", flexWrap: "wrap" }}>
                            {fac.archivoZip?.filename ? (
                              <button
                                type="button"
                                className="fact-mini-btn fact-zip-ready-btn"
                                title={`Descargar ${fac.archivoZip.nombreOriginal}`}
                                onClick={() => handleDescargarZip(fac._id, fac.archivoZip.nombreOriginal || `${fac.folio}.zip`)}
                              >
                                <FiDownload size={13} /> ZIP
                              </button>
                            ) : (
                              <label className="fact-mini-btn fact-zip-upload-label" title="Subir archivo .zip (PDF + XML)">
                                <FiUpload size={13} /> Subir .zip
                                <input
                                  type="file"
                                  accept=".zip,application/zip,application/x-zip-compressed"
                                  style={{ display: "none" }}
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    e.target.value = "";
                                    if (f) handleSubirZipAFactura(fac._id, f);
                                  }}
                                />
                              </label>
                            )}
                            <button type="button" className="fact-mini-btn" onClick={() => handleAbrirFacturaHistorial(fac)}>
                              <FiFileText size={13} /> Ver datos
                            </button>
                            {fac.estado === "facturada" && (
                              <button type="button" className="btn-fact-danger-sm" onClick={() => handleCancelarFactura(fac)}>
                                <FiXCircle size={12} /> Revertir
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Móvil tarjetas historial */}
              <div className="fact-mobile-cards fact-mobile-only">
                {facturas.map((fac) => (
                  <div key={fac._id} className="fact-history-mobile-card">
                    <div className="fact-hmc-top">
                      <div>
                        <strong>{fac.folio}</strong>
                        <span style={{ fontSize: "0.78rem", color: "#64748b", marginLeft: 8 }}>
                          {formatFechaCorta(fac.fechaEmision)}
                        </span>
                      </div>
                      <span className={`fact-status-pill ${fac.estado === "facturada" ? "invoiced" : "cancelled"}`}>
                        {fac.estado === "facturada" ? "Facturada" : "Cancelada"}
                      </span>
                    </div>
                    <div className="fact-hmc-patient">{fac.pacienteNombre}</div>
                    <div className="fact-hmc-meta">
                      {fac.datosFiscales?.rfc || "Sin RFC"} • {fac.conceptos?.length || 0} servicio(s)
                      {(fac.periodoDesde || fac.periodoHasta) && (
                        <>
                          <br />
                          Periodo: {fac.periodoDesde ? formatFechaCorta(`${fac.periodoDesde}T12:00:00`) : "Inicio"} – {fac.periodoHasta ? formatFechaCorta(`${fac.periodoHasta}T12:00:00`) : "Hoy"}
                        </>
                      )}
                    </div>
                    <div className="fact-hmc-bottom">
                      <strong className="fact-hmc-total">{formatCurrencyMXN(fac.total)}</strong>
                      <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                        {fac.archivoZip?.filename ? (
                          <button
                            type="button"
                            className="fact-mini-btn fact-zip-ready-btn"
                            onClick={() => handleDescargarZip(fac._id, fac.archivoZip.nombreOriginal || `${fac.folio}.zip`)}
                          >
                            <FiDownload size={13} /> ZIP
                          </button>
                        ) : (
                          <label className="fact-mini-btn fact-zip-upload-label">
                            <FiUpload size={13} /> .zip
                            <input
                              type="file"
                              accept=".zip,application/zip,application/x-zip-compressed"
                              style={{ display: "none" }}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                if (f) handleSubirZipAFactura(fac._id, f);
                              }}
                            />
                          </label>
                        )}
                        <button type="button" className="fact-mini-btn" onClick={() => handleAbrirFacturaHistorial(fac)}>
                          <FiFileText size={13} /> Ver datos
                        </button>
                        {fac.estado === "facturada" && (
                          <button type="button" className="btn-fact-danger-sm" onClick={() => handleCancelarFactura(fac)}>
                            Revertir
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* MODAL 1: Editar / Capturar Datos Fiscales */}
      {showModalEditarFiscal && selectedPacienteId && createPortal(
        <div className="fact-modal-overlay" onClick={() => setShowModalEditarFiscal(false)}>
          <div className="fact-modal-box fact-modal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="fact-modal-head">
              <div>
                <h3>Datos de Facturación (SAT)</h3>
                <p>{pacienteActual?.nombreCompleto}</p>
              </div>
              <button type="button" className="fact-modal-x" onClick={() => setShowModalEditarFiscal(false)} aria-label="Cerrar">
                <FiX size={20} />
              </button>
            </div>
            <div className="fact-modal-body">
              <DatosFacturacionForm
                identificadorPaciente={selectedPacienteId}
                pacienteNombre={pacienteActual?.nombreCompleto || ""}
                pacienteEmail={pacienteActual?.email || ""}
                datosIniciales={datosFiscales}
                onCancel={() => setShowModalEditarFiscal(false)}
                onSaved={(nuevosDatos) => {
                  setDatosFiscales(nuevosDatos);
                  setPacientes((prev) =>
                    prev.map((p) =>
                      p.identificadorPaciente === selectedPacienteId ? { ...p, datosFacturacion: nuevosDatos } : p
                    )
                  );
                  if (facturaPreview && facturaPreview.identificadorPaciente === selectedPacienteId) {
                    setFacturaPreview((prev) => (prev ? { ...prev, datosFiscales: nuevosDatos } : prev));
                  }
                  setShowModalEditarFiscal(false);
                }}
              />
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL 2 (PERSISTENTE): Datos generados para facturar — NO se cierra al dar clic fuera, solo con el botón Cerrar */}
      {facturaPreview && createPortal(
        <div className="fact-modal-overlay fact-modal-persistent">
          <div className="fact-modal-box fact-modal-lg">
            <div className="fact-modal-head">
              <div>
                <div className="fact-modal-title-row">
                  <h3>Datos listos para facturar</h3>
                  {facturaPreview.yaRegistrada && (
                    <span className={`fact-status-pill ${facturaPreview.estado === "facturada" ? "invoiced" : "cancelled"}`}>
                      {facturaPreview.estado === "facturada" ? (
                        <>
                          <FiCheckCircle size={12} /> {facturaPreview.folio}
                        </>
                      ) : (
                        <>Cancelada ({facturaPreview.folio})</>
                      )}
                    </span>
                  )}
                </div>
                <p>
                  {facturaPreview.pacienteNombre} • Esta ventana permanece abierta hasta que presiones <strong>Cerrar</strong>.
                </p>
              </div>
              <button
                type="button"
                className="fact-modal-x"
                onClick={() => setFacturaPreview(null)}
                aria-label="Cerrar"
              >
                <FiX size={20} />
              </button>
            </div>

            <div className="fact-modal-body">
              {/* Alerta rápida si faltan datos fiscales */}
              {!tieneDatosFiscalesCompletos(facturaPreview.datosFiscales) && !facturaPreview.yaRegistrada && (
                <div className="fact-missing-banner">
                  <span>Faltan datos fiscales del paciente para emitir la factura.</span>
                  <button
                    type="button"
                    className="fact-mini-btn"
                    onClick={() => setShowModalEditarFiscal(true)}
                  >
                    <FiEdit2 size={13} /> Capturar ahora
                  </button>
                </div>
              )}

              {/* Tarjeta destacada del Total */}
              <div className="fact-preview-total-banner">
                <div>
                  <div className="fact-ptb-label">TOTAL A FACTURAR (EXENTO DE IVA)</div>
                  <div className="fact-ptb-amount">{formatCurrencyMXN(facturaPreview.total)}</div>
                  <div className="fact-ptb-sub">
                    {facturaPreview.conceptos.length} servicio{facturaPreview.conceptos.length === 1 ? "" : "s"} • {getFormaPagoSatLabel(facturaPreview.formaPagoPrincipal)}
                    {(facturaPreview.periodoDesde || facturaPreview.periodoHasta) && (
                      <>
                        {" "}• Periodo: {facturaPreview.periodoDesde ? formatFechaCorta(`${facturaPreview.periodoDesde}T12:00:00`) : "Inicio"} al {facturaPreview.periodoHasta ? formatFechaCorta(`${facturaPreview.periodoHasta}T12:00:00`) : "Hoy"}
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="fact-copy-chip"
                  onClick={() => copySingleValue("total", Number(facturaPreview.total || 0).toFixed(2))}
                >
                  {copiedField === "total" ? <><FiCheck size={14} /> Copiado</> : <><FiCopy size={14} /> Copiar monto</>}
                </button>
              </div>

              {/* Datos fiscales con botón Copiar individual 1 a 1 */}
              <div className="fact-preview-section-title">Datos fiscales del receptor (clic para copiar)</div>
              <div className="fact-copy-grid">
                {[
                  { key: "rfc", label: "RFC", value: facturaPreview.datosFiscales?.rfc || "Sin registrar", copyVal: facturaPreview.datosFiscales?.rfc || "" },
                  { key: "razon", label: "Razón Social / Nombre Fiscal", value: facturaPreview.datosFiscales?.razonSocial || "Sin registrar", copyVal: facturaPreview.datosFiscales?.razonSocial || "" },
                  { key: "cp", label: "Código Postal", value: facturaPreview.datosFiscales?.codigoPostal || "Sin registrar", copyVal: facturaPreview.datosFiscales?.codigoPostal || "" },
                  { key: "regimen", label: "Régimen Fiscal", value: getRegimenLabel(facturaPreview.datosFiscales?.regimenFiscal), copyVal: facturaPreview.datosFiscales?.regimenFiscal || "" },
                  { key: "uso", label: "Uso de CFDI", value: getUsoCfdiLabel(facturaPreview.datosFiscales?.usoCfdi), copyVal: facturaPreview.datosFiscales?.usoCfdi || "" },
                  { key: "correo", label: "Correo", value: facturaPreview.datosFiscales?.correoFacturacion || "No especificado", copyVal: facturaPreview.datosFiscales?.correoFacturacion || "" }
                ].map((item) => (
                  <div key={item.key} className="fact-copy-item">
                    <div className="fact-copy-item-text">
                      <span className="df-summary-label">{item.label}</span>
                      <span className="df-summary-val">{item.value}</span>
                    </div>
                    {item.copyVal && (
                      <button
                        type="button"
                        className={`fact-copy-btn-sm ${copiedField === item.key ? "copied" : ""}`}
                        onClick={() => copySingleValue(item.key, item.copyVal)}
                        title={`Copiar ${item.label}`}
                      >
                        {copiedField === item.key ? <FiCheck size={14} /> : <FiCopy size={14} />}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {/* Desglose compacto de servicios sumados */}
              <div className="fact-preview-section-title">
                Servicios sumados ({facturaPreview.conceptos.length})
              </div>
              <div className="fact-preview-services-list">
                {facturaPreview.conceptos.map((c, idx) => (
                  <div key={c.itemKey || idx} className="fact-preview-service-row">
                    <div>
                      <div className="fact-psr-title">{c.concepto}</div>
                      <div className="fact-psr-meta">
                        {formatFechaCorta(c.fecha)} • {getMetodoPagoTexto(c.metodoPago)}
                      </div>
                    </div>
                    <strong>{formatCurrencyMXN(c.monto)}</strong>
                  </div>
                ))}
              </div>

              {/* Campos opcionales antes de marcar como facturado */}
              {!facturaPreview.yaRegistrada ? (
                <>
                  <div className="fact-preview-extras">
                    <div className="fact-filter-group">
                      <label>Folio SAT / UUID (Opcional)</label>
                      <input
                        type="text"
                        value={folioFiscalInput}
                        onChange={(e) => setFolioFiscalInput(e.target.value)}
                        placeholder="Puedes pegarlo al timbrar (opcional)"
                      />
                    </div>
                    <div className="fact-filter-group">
                      <label>Notas (Opcional)</label>
                      <input
                        type="text"
                        value={notasFacturaInput}
                        onChange={(e) => setNotasFacturaInput(e.target.value)}
                        placeholder="Nota interna..."
                      />
                    </div>
                  </div>

                  {/* Adjuntar .zip antes de marcar como facturado */}
                  <div className="fact-zip-section">
                    <div className="fact-preview-section-title" style={{ marginTop: 0 }}>
                      Archivo de la factura (.zip con PDF + XML — Opcional)
                    </div>
                    {zipFilePendiente ? (
                      <div className="fact-zip-file-card">
                        <div className="fact-zip-file-info">
                          <FiPaperclip size={16} style={{ color: "var(--primary, #6366f1)", flexShrink: 0 }} />
                          <div style={{ minWidth: 0 }}>
                            <div className="fact-zip-file-name">{zipFilePendiente.name}</div>
                            <div className="fact-zip-file-meta">
                              {formatFileSize(zipFilePendiente.size)} • Se subirá al marcar como facturado
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="fact-remove-manual-btn"
                          title="Quitar archivo seleccionado"
                          onClick={() => setZipFilePendiente(null)}
                        >
                          <FiTrash2 size={13} />
                        </button>
                      </div>
                    ) : (
                      <label className="fact-zip-dropzone">
                        <FiUpload size={17} />
                        <span>Seleccionar archivo <strong>.zip</strong> de la factura (máx. 10 MB)</span>
                        <input
                          type="file"
                          accept=".zip,application/zip,application/x-zip-compressed"
                          style={{ display: "none" }}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f && validateZipFile(f)) setZipFilePendiente(f);
                          }}
                        />
                      </label>
                    )}
                  </div>
                </>
              ) : (
                /* Sección archivo .zip para facturas ya registradas */
                <div className="fact-zip-section">
                  <div className="fact-preview-section-title" style={{ marginTop: 0 }}>
                    Archivo de la factura (.zip con PDF + XML)
                  </div>
                  {facturaPreview.archivoZip?.filename ? (
                    <div className="fact-zip-file-card">
                      <div className="fact-zip-file-info">
                        <FiPaperclip size={16} style={{ color: "var(--primary, #6366f1)", flexShrink: 0 }} />
                        <div style={{ minWidth: 0 }}>
                          <div className="fact-zip-file-name">{facturaPreview.archivoZip.nombreOriginal || `${facturaPreview.folio}.zip`}</div>
                          <div className="fact-zip-file-meta">
                            {formatFileSize(facturaPreview.archivoZip.tamano)}
                            {facturaPreview.archivoZip.fechaSubida ? ` • Subido el ${formatFechaCorta(facturaPreview.archivoZip.fechaSubida)}` : ""}
                          </div>
                        </div>
                      </div>
                      <div className="fact-zip-file-actions">
                        <button
                          type="button"
                          className="fact-mini-btn fact-zip-ready-btn"
                          onClick={() => handleDescargarZip(facturaPreview._id, facturaPreview.archivoZip.nombreOriginal || `${facturaPreview.folio}.zip`)}
                        >
                          <FiDownload size={13} /> Descargar
                        </button>
                        <label className="fact-mini-btn fact-zip-upload-label">
                          <FiUpload size={13} /> Reemplazar
                          <input
                            type="file"
                            accept=".zip,application/zip,application/x-zip-compressed"
                            style={{ display: "none" }}
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (f) handleSubirZipAFactura(facturaPreview._id, f);
                            }}
                          />
                        </label>
                        <button
                          type="button"
                          className="fact-remove-manual-btn"
                          title="Eliminar archivo .zip"
                          onClick={() => handleEliminarZip(facturaPreview._id)}
                        >
                          <FiTrash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="fact-zip-dropzone">
                      <FiUpload size={17} />
                      <span>Subir archivo <strong>.zip</strong> de la factura (PDF + XML, máx. 10 MB)</span>
                      <input
                        type="file"
                        accept=".zip,application/zip,application/x-zip-compressed"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) handleSubirZipAFactura(facturaPreview._id, f);
                        }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

            {/* Footer fijo con acciones claras */}
            <div className="fact-modal-foot">
              <div className="fact-modal-foot-left">
                <button type="button" className="btn-fact-outline" onClick={handleCopiarTodoModal}>
                  {copiedField === "__ALL__" ? <><FiCheck size={15} /> ¡Todo copiado!</> : <><FiCopy size={15} /> Copiar todo</>}
                </button>
                <button type="button" className="btn-fact-outline" onClick={handleImprimirModal}>
                  <FiPrinter size={15} /> Imprimir / PDF
                </button>
              </div>

              <div className="fact-modal-foot-right">
                {!facturaPreview.yaRegistrada ? (
                  <button
                    type="button"
                    className="btn-fact-mark"
                    disabled={registrandoFactura}
                    onClick={handleMarcarFacturadoDesdeModal}
                  >
                    <FiCheckCircle size={15} /> {registrandoFactura ? "Guardando..." : "Marcar como Facturado"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-fact-mark"
                    onClick={handleNuevaFactura}
                  >
                    <FiPlus size={15} /> Nueva Factura
                  </button>
                )}
                <button
                  type="button"
                  className="btn-fact-close-modal"
                  onClick={() => setFacturaPreview(null)}
                >
                  <FiX size={15} /> Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
