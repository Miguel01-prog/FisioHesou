import React, { useState, useEffect } from "react";
import {
  FiDollarSign,
  FiCreditCard,
  FiSend,
  FiCheckCircle,
  FiPlus,
  FiFilter,
  FiSearch,
  FiArrowUpRight,
  FiArrowDownRight,
  FiCalendar,
  FiUser,
  FiUserCheck,
  FiTrash2,
  FiRefreshCw,
  FiPieChart,
  FiTag,
  FiChevronDown
} from "react-icons/fi";
import api from "../../api.js";
import { showSuccess, showError, showConfirm } from "../../utils/alerts.js";
import "./Finanzas.css";

export default function MovimientosEfectivo() {
  const [loading, setLoading] = useState(true);
  const [movimientos, setMovimientos] = useState([]);
  const [kpis, setKpis] = useState({
    totalIngresos: 0,
    totalEgresos: 0,
    balanceNeto: 0,
    totalEfectivo: 0,
    totalTarjeta: 0,
    totalTransferencia: 0,
    totalBancos: 0,
    totalSesionesPaquete: 0
  });

  // Filtros
  const [periodo, setPeriodo] = useState("mes");
  const [tipoFiltro, setTipoFiltro] = useState("todos");
  const [metodoFiltro, setMetodoFiltro] = useState("todos");
  const [busqueda, setBusqueda] = useState("");

  // Control de filas colapsables / acordeón
  const [expandedRows, setExpandedRows] = useState(new Set());

  const toggleRow = (id) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Modal para nuevo movimiento manual
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [nuevoMovimiento, setNuevoMovimiento] = useState({
    tipo: "ingreso",
    categoria: "consulta",
    monto: "",
    metodoPago: "efectivo",
    concepto: "",
    pacienteNombre: "",
    notas: ""
  });

  const cargarMovimientos = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (periodo !== "todos") params.append("periodo", periodo);
      if (tipoFiltro !== "todos") params.append("tipo", tipoFiltro);
      if (metodoFiltro !== "todos") params.append("metodoPago", metodoFiltro);
      if (busqueda.trim()) params.append("busqueda", busqueda.trim());

      const res = await api.get(`/movimientos-caja?${params.toString()}`);
      if (res.data && res.data.ok) {
        setMovimientos(res.data.movimientos || []);
        setKpis(res.data.kpis || {
          totalIngresos: 0,
          totalEgresos: 0,
          balanceNeto: 0,
          totalEfectivo: 0,
          totalTarjeta: 0,
          totalTransferencia: 0,
          totalBancos: 0,
          totalSesionesPaquete: 0
        });
      }
    } catch (error) {
      console.error("Error al cargar movimientos:", error);
      showError("Error", "No se pudieron cargar los movimientos de caja");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarMovimientos();
  }, [periodo, tipoFiltro, metodoFiltro]);

  const handleBuscar = (e) => {
    e.preventDefault();
    cargarMovimientos();
  };

  const handleCrearMovimiento = async (e) => {
    e.preventDefault();
    if (!nuevoMovimiento.concepto.trim()) {
      showError("Campo Requerido", "Por favor ingresa un concepto para el movimiento.");
      return;
    }
    const montoNum = Number(nuevoMovimiento.monto);
    if (isNaN(montoNum) || montoNum <= 0) {
      showError("Monto Inválido", "Por favor ingresa un monto válido mayor a 0.");
      return;
    }

    try {
      setSubmitting(true);
      const res = await api.post("/movimientos-caja", {
        ...nuevoMovimiento,
        monto: montoNum
      });

      if (res.data && res.data.ok) {
        showSuccess("Movimiento Registrado", "El movimiento se guardó exitosamente.");
        setModalOpen(false);
        setNuevoMovimiento({
          tipo: "ingreso",
          categoria: "consulta",
          monto: "",
          metodoPago: "efectivo",
          concepto: "",
          pacienteNombre: "",
          notas: ""
        });
        cargarMovimientos();
      }
    } catch (error) {
      console.error("Error al registrar movimiento:", error);
      showError("Error", error.response?.data?.message || "Error al guardar el movimiento");
    } finally {
      setSubmitting(false);
    }
  };

  const handleEliminar = async (id, concepto) => {
    const isConfirm = await showConfirm(
      "¿Eliminar movimiento?",
      `¿Estás seguro de que deseas eliminar "${concepto}"? Esta acción no se puede deshacer.`
    );

    if (isConfirm) {
      try {
        const res = await api.delete(`/movimientos-caja/${id}`);
        if (res.data && res.data.ok) {
          showSuccess("Eliminado", "Movimiento eliminado exitosamente.");
          cargarMovimientos();
        }
      } catch (error) {
        console.error("Error al eliminar movimiento:", error);
        showError("Error", "No se pudo eliminar el movimiento");
      }
    }
  };

  const formatMoneda = (num) => {
    return new Intl.NumberFormat("es-MX", {
      style: "currency",
      currency: "MXN",
      minimumFractionDigits: 2
    }).format(num || 0);
  };

  const formatFecha = (fechaStr) => {
    if (!fechaStr) return "";
    const d = new Date(fechaStr);
    return d.toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  const formatConcepto = (concepto) => {
    if (!concepto) return "";
    return concepto
      .replace(/\[(EFECTIVO|TARJETA|TRANSFERENCIA|SESION_PAQUETE|OTRO)\]/gi, "")
      .replace(/\s*-\s*[\w\sáéíóúñÁÉÍÓÚÑ]+$/i, "")
      .replace(/\s+y\s+1ª\s+sesión\s+completada/gi, "")
      .replace(/Cobro de paquete/gi, "Pago de paquete")
      .replace(/\s{2,}/g, " ")
      .trim();
  };

  const renderMetodoBadge = (metodo) => {
    switch (metodo) {
      case "efectivo":
        return (
          <span className="badge-metodo badge-efectivo">
            <FiDollarSign size={13} /> Efectivo
          </span>
        );
      case "tarjeta":
        return (
          <span className="badge-metodo badge-tarjeta">
            <FiCreditCard size={13} /> Tarjeta
          </span>
        );
      case "transferencia":
        return (
          <span className="badge-metodo badge-transferencia">
            <FiSend size={13} /> Transferencia
          </span>
        );
      case "sesion_paquete":
        return (
          <span className="badge-metodo badge-paquete">
            <FiTag size={13} /> Sesión Paquete
          </span>
        );
      default:
        return <span className="badge-metodo badge-otro">{metodo}</span>;
    }
  };

  return (
    <div className="finanzas-container">
      {/* Header */}
      <div className="finanzas-header">
        <div>
          <h1 className="finanzas-title">
            <FiDollarSign className="title-icon" /> Control de Movimientos de Caja y Efectivo
          </h1>
          <p className="finanzas-subtitle">
            Monitorea cobros de consultas, consumos de sesiones de paquetes e ingresos y egresos de caja.
          </p>
        </div>
        <div className="header-actions">
          <button className="btn-refrescar" onClick={cargarMovimientos} title="Recargar datos">
            <FiRefreshCw className={loading ? "spin" : ""} />
          </button>
          <button className="btn-nuevo-movimiento" onClick={() => setModalOpen(true)}>
            <FiPlus size={18} /> Nuevo Movimiento
          </button>
        </div>
      </div>

      {/* KPIs Cards */}
      <div className="kpis-grid">
        {/* Total Efectivo */}
        <div className="kpi-card kpi-card-efectivo">
          <div className="kpi-icon-wrap icon-efectivo">
            <FiDollarSign size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Efectivo en Caja</span>
            <h3 className="kpi-value">{formatMoneda(kpis.totalEfectivo)}</h3>
            <span className="kpi-foot">Dinero físico disponible</span>
          </div>
        </div>

        {/* Total Bancario */}
        <div className="kpi-card kpi-card-bancos">
          <div className="kpi-icon-wrap icon-bancos">
            <FiCreditCard size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Bancos / Digital</span>
            <h3 className="kpi-value">{formatMoneda(kpis.totalBancos)}</h3>
            <span className="kpi-foot">Tarjetas y transferencias</span>
          </div>
        </div>

        {/* Total Ingresos */}
        <div className="kpi-card kpi-card-ingresos">
          <div className="kpi-icon-wrap icon-ingresos">
            <FiArrowUpRight size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Total Ingresos</span>
            <h3 className="kpi-value">{formatMoneda(kpis.totalIngresos)}</h3>
            <span className="kpi-foot">Flujo total del período</span>
          </div>
        </div>

        {/* Sesiones de Paquete */}
        <div className="kpi-card kpi-card-paquetes">
          <div className="kpi-icon-wrap icon-paquetes">
            <FiCheckCircle size={24} />
          </div>
          <div className="kpi-content">
            <span className="kpi-label">Sesiones de Paquete</span>
            <h3 className="kpi-value">{kpis.totalSesionesPaquete}</h3>
            <span className="kpi-foot">Consumidas en citas</span>
          </div>
        </div>
      </div>

      {/* Toolbar & Filters */}
      <div className="toolbar-container">
        {/* Period Selector Tabs */}
        <div className="period-tabs">
          <button
            className={`period-btn ${periodo === "hoy" ? "active" : ""}`}
            onClick={() => setPeriodo("hoy")}
          >
            Hoy
          </button>
          <button
            className={`period-btn ${periodo === "semana" ? "active" : ""}`}
            onClick={() => setPeriodo("semana")}
          >
            Esta Semana
          </button>
          <button
            className={`period-btn ${periodo === "mes" ? "active" : ""}`}
            onClick={() => setPeriodo("mes")}
          >
            Este Mes
          </button>
          <button
            className={`period-btn ${periodo === "todos" ? "active" : ""}`}
            onClick={() => setPeriodo("todos")}
          >
            Todo el Historial
          </button>
        </div>

        {/* Filters and Search */}
        <div className="filters-row">
          <form onSubmit={handleBuscar} className="search-form">
            <FiSearch className="search-icon" />
            <input
              type="text"
              placeholder="Buscar por paciente, concepto o cobrado por..."
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="search-input"
            />
          </form>

          <div className="select-filters">
            <div className="filter-item">
              <label>Tipo:</label>
              <select
                value={tipoFiltro}
                onChange={(e) => setTipoFiltro(e.target.value)}
                className="select-custom"
              >
                <option value="todos">Todos</option>
                <option value="ingreso">Ingresos (+)</option>
                <option value="egreso">Egresos (-)</option>
              </select>
            </div>

            <div className="filter-item">
              <label>Método:</label>
              <select
                value={metodoFiltro}
                onChange={(e) => setMetodoFiltro(e.target.value)}
                className="select-custom"
              >
                <option value="todos">Todos</option>
                <option value="efectivo">Efectivo</option>
                <option value="tarjeta">Tarjeta</option>
                <option value="transferencia">Transferencia</option>
                <option value="sesion_paquete">Sesión Paquete</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Table of Movements */}
      <div className="table-card">
        {loading ? (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Cargando movimientos de caja...</p>
          </div>
        ) : movimientos.length === 0 ? (
          <div className="empty-state">
            <FiDollarSign size={48} className="empty-icon" />
            <h3>No se encontraron movimientos</h3>
            <p>No hay registros de caja que coincidan con los filtros seleccionados.</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="movimientos-table collapsible-table">
              <thead>
                <tr>
                  <th className="col-chevron"></th>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th className="hide-mobile">Paciente</th>
                  <th className="hide-mobile">Cobrado por</th>
                  <th className="hide-mobile">Método</th>
                  <th style={{ textAlign: "right" }}>Monto</th>
                  <th className="hide-mobile" style={{ textAlign: "center" }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {movimientos.map((m) => {
                  const isExpanded = expandedRows.has(m._id);
                  const isPaquete = m.metodoPago === "sesion_paquete";
                  const isIngreso = m.tipo === "ingreso";

                  return (
                    <React.Fragment key={m._id}>
                      <tr
                        className={`row-${m.tipo} ${isExpanded ? "row-expanded" : ""}`}
                        onClick={() => toggleRow(m._id)}
                      >
                        <td className="cell-chevron">
                          <span
                            className={`chevron-icon ${isExpanded ? "open" : ""}`}
                            title={isExpanded ? "Colapsar detalles" : "Expandir detalles"}
                          >
                            <FiChevronDown size={14} />
                          </span>
                        </td>
                        <td className="cell-fecha">
                          <div className="date-main">{formatFecha(m.fecha)}</div>
                        </td>
                        <td className="cell-concepto">
                          <div className="concepto-title">{formatConcepto(m.concepto)}</div>
                          {m.notas && <div className="concepto-notas hide-mobile">{m.notas}</div>}
                        </td>
                        <td className="cell-paciente hide-mobile">
                          {m.pacienteNombre ? (
                            <div className="paciente-badge">
                              <FiUser size={13} />
                              <span>{m.pacienteNombre}</span>
                            </div>
                          ) : (
                            <span className="text-muted">-</span>
                          )}
                        </td>
                        <td className="cell-usuario hide-mobile">
                          {m.usuarioNombre ? (
                            <div className="usuario-badge" title="Personal que registró el cobro">
                              <FiUserCheck size={14} />
                              <span>{m.usuarioNombre}</span>
                            </div>
                          ) : (
                            <span className="text-muted">-</span>
                          )}
                        </td>
                        <td className="cell-metodo hide-mobile">{renderMetodoBadge(m.metodoPago)}</td>
                        <td className="cell-monto" style={{ textAlign: "right" }}>
                          {isPaquete ? (
                            <span className="monto-paquete">1 Sesión</span>
                          ) : (
                            <span className={isIngreso ? "monto-ingreso" : "monto-egreso"}>
                              {isIngreso ? "+" : "-"} {formatMoneda(m.monto)}
                            </span>
                          )}
                        </td>
                        <td className="cell-acciones hide-mobile" style={{ textAlign: "center" }}>
                          <button
                            className="btn-trash"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEliminar(m._id, m.concepto);
                            }}
                            title="Eliminar movimiento"
                          >
                            <FiTrash2 size={15} />
                          </button>
                        </td>
                      </tr>

                      {/* Sub-fila colapsable / acordeón desplegable */}
                      {isExpanded && (
                        <tr className="collapse-subrow animate-fade-in">
                          <td colSpan={8}>
                            <div className="collapse-drawer" onClick={(e) => e.stopPropagation()}>
                              <div className="collapse-header-info">
                                <div className="collapse-tipo-badge">
                                  <span className={`badge-operacion op-${m.tipo}`}>
                                    {m.tipo === "ingreso" ? <FiArrowUpRight size={13} /> : <FiArrowDownRight size={13} />}
                                    {m.tipo === "ingreso" ? "Ingreso a Caja" : "Egreso de Caja"}
                                  </span>
                                  <span className="collapse-date-text">
                                    <FiCalendar size={13} /> {formatFecha(m.fecha)}
                                  </span>
                                </div>
                                <div className="collapse-monto-highlight">
                                  {isPaquete ? (
                                    <span className="monto-paquete">1 Sesión</span>
                                  ) : (
                                    <span className={isIngreso ? "monto-ingreso" : "monto-egreso"}>
                                      {isIngreso ? "+" : "-"} {formatMoneda(m.monto)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="collapse-grid">
                                <div className="collapse-item">
                                  <span className="collapse-label">Cobrado por</span>
                                  <div className="collapse-value highlight-cobrado">
                                    <FiUserCheck size={15} />
                                    <span>{m.usuarioNombre || "Sistema"}</span>
                                  </div>
                                </div>

                                <div className="collapse-item">
                                  <span className="collapse-label">Paciente</span>
                                  <div className="collapse-value highlight-paciente">
                                    <FiUser size={15} />
                                    <span>{m.pacienteNombre || "No asignado"}</span>
                                  </div>
                                </div>

                                <div className="collapse-item">
                                  <span className="collapse-label">Método de Pago</span>
                                  <div className="collapse-value">
                                    {renderMetodoBadge(m.metodoPago)}
                                  </div>
                                </div>

                                <div className="collapse-item">
                                  <span className="collapse-label">Concepto</span>
                                  <div className="collapse-value">
                                    <span style={{ fontWeight: 600 }}>{formatConcepto(m.concepto)}</span>
                                  </div>
                                </div>

                                <div className="collapse-item col-span-all">
                                  <span className="collapse-label">Notas u Observaciones</span>
                                  <div className="collapse-value notas-box">
                                    {m.notas ? `"${m.notas}"` : <span className="text-muted-notes">Sin notas adicionales registradas</span>}
                                  </div>
                                </div>
                              </div>

                              <div className="collapse-actions">
                                <button
                                  className="btn-eliminar-collapse"
                                  onClick={() => handleEliminar(m._id, m.concepto)}
                                  title="Eliminar este movimiento"
                                >
                                  <FiTrash2 size={14} /> Eliminar Movimiento
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal Nuevo Movimiento Manual */}
      {modalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content animate-pop">
            <div className="modal-header">
              <h2>
                <FiDollarSign /> Registrar Movimiento de Caja
              </h2>
              <button className="modal-close" onClick={() => setModalOpen(false)}>
                &times;
              </button>
            </div>
            <form onSubmit={handleCrearMovimiento}>
              <div className="modal-body">
                {/* Tipo de movimiento */}
                <div className="form-group">
                  <label className="form-label">Tipo de Movimiento</label>
                  <div className="tipo-selector">
                    <button
                      type="button"
                      className={`tipo-option option-ingreso ${
                        nuevoMovimiento.tipo === "ingreso" ? "selected" : ""
                      }`}
                      onClick={() => setNuevoMovimiento({ ...nuevoMovimiento, tipo: "ingreso" })}
                    >
                      <FiArrowUpRight size={18} /> Ingreso (Entrada)
                    </button>
                    <button
                      type="button"
                      className={`tipo-option option-egreso ${
                        nuevoMovimiento.tipo === "egreso" ? "selected" : ""
                      }`}
                      onClick={() => setNuevoMovimiento({ ...nuevoMovimiento, tipo: "egreso" })}
                    >
                      <FiArrowDownRight size={18} /> Egreso (Gasto / Salida)
                    </button>
                  </div>
                </div>

                {/* Concepto */}
                <div className="form-group">
                  <label className="form-label">Concepto *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Cobro de consulta personalizada, Insumos médicos, etc."
                    value={nuevoMovimiento.concepto}
                    onChange={(e) =>
                      setNuevoMovimiento({ ...nuevoMovimiento, concepto: e.target.value })
                    }
                    className="form-input"
                  />
                </div>

                {/* Monto y Método de Pago */}
                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label">Monto ($ MXN) *</label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      placeholder="0.00"
                      value={nuevoMovimiento.monto}
                      onChange={(e) =>
                        setNuevoMovimiento({ ...nuevoMovimiento, monto: e.target.value })
                      }
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Método de Pago</label>
                    <select
                      value={nuevoMovimiento.metodoPago}
                      onChange={(e) =>
                        setNuevoMovimiento({ ...nuevoMovimiento, metodoPago: e.target.value })
                      }
                      className="form-input"
                    >
                      <option value="efectivo">💵 Efectivo</option>
                      <option value="tarjeta">💳 Tarjeta (Terminal)</option>
                      <option value="transferencia">📱 Transferencia / SPEI</option>
                      <option value="otro">Otro</option>
                    </select>
                  </div>
                </div>

                {/* Categoría y Paciente */}
                <div className="form-row-2">
                  <div className="form-group">
                    <label className="form-label">Categoría</label>
                    <select
                      value={nuevoMovimiento.categoria}
                      onChange={(e) =>
                        setNuevoMovimiento({ ...nuevoMovimiento, categoria: e.target.value })
                      }
                      className="form-input"
                    >
                      <option value="consulta">Consulta</option>
                      <option value="paquete">Paquete</option>
                      <option value="gasto">Gasto / Operativo</option>
                      <option value="ajuste">Ajuste de Caja</option>
                      <option value="otro">Otro</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Paciente (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Nombre del paciente"
                      value={nuevoMovimiento.pacienteNombre}
                      onChange={(e) =>
                        setNuevoMovimiento({
                          ...nuevoMovimiento,
                          pacienteNombre: e.target.value
                        })
                      }
                      className="form-input"
                    />
                  </div>
                </div>

                {/* Notas adicionales */}
                <div className="form-group">
                  <label className="form-label">Notas Adicionales (Opcional)</label>
                  <textarea
                    rows="2"
                    placeholder="Detalles sobre el recibo, ticket, observaciones..."
                    value={nuevoMovimiento.notas}
                    onChange={(e) =>
                      setNuevoMovimiento({ ...nuevoMovimiento, notas: e.target.value })
                    }
                    className="form-input"
                  ></textarea>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-cancelar"
                  onClick={() => setModalOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-guardar"
                >
                  {submitting ? "Guardando..." : "Registrar Movimiento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
