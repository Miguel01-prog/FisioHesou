import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import api from '../../api.js';
import LoadingSpinner from '../../components/layout/LoadingSpinner.jsx';
import ModalCompletarSesion from '../../components/layout/ModalCompletarSesion.jsx';
import ModalCancelarCita from '../../components/layout/ModalCancelarCita.jsx';
import { showSuccess, showError } from '../../utils/alerts.js';
import { formatDateDDMMYYYY, toLocalISODate } from '../../utils/utils.js';
import {
  FiUsers,
  FiCalendar,
  FiClock,
  FiCheckCircle,
  FiSearch,
  FiDollarSign,
  FiCreditCard,
  FiAlertCircle,
  FiBox,
  FiPhone,
  FiX,
  FiFileText
} from 'react-icons/fi';
import { FaPhoneAlt } from 'react-icons/fa';

export default function DashboardRecepcion() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [patients, setPatients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('todas'); // 'todas', 'pendientes', 'cobradas'
  const [areaFilter, setAreaFilter] = useState('todas'); // 'todas', 'fisioterapia', 'nutriologa'
  const [citaParaCompletar, setCitaParaCompletar] = useState(null);
  const [citaParaCancelar, setCitaParaCancelar] = useState(null);

  const [stats, setStats] = useState({
    citasHoyCount: 0,
    cobradasHoy: 0,
    pendientesHoy: 0,
    citasFisioCount: 0,
    fisioCobradas: 0,
    fisioPendientes: 0,
    citasNutriCount: 0,
    nutriCobradas: 0,
    nutriPendientes: 0
  });

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      // Fetch todas las citas de la clínica (fisioterapia + nutriología)
      const citasRes = await api.get('/citas');
      const citasData = citasRes.data || [];

      const hoyStr = toLocalISODate(new Date());

      // Filtrar citas del día de hoy que no estén canceladas
      const todaySessions = citasData.filter(
        c => (c.fechaCitaStr === hoyStr || c.fechaCita === hoyStr) && c.estado !== 'Cancelado'
      );
      todaySessions.sort((a, b) => (a.horaCita > b.horaCita ? 1 : -1));

      // Mapear datos enriquecidos para la vista de recepción
      const formatted = todaySessions.map((c, index) => {
        const esCobrado = c.estado === 'Completado' || c.estado === 'Asistió' || c.pagado === true;
        const areaNorm = (c.area || 'fisioterapia').toLowerCase();
        const areaDisplay = areaNorm.includes('nutri') ? 'Nutrición' : 'Fisioterapia';

        return {
          id: c._id || `temp-${index}`,
          _id: c._id,
          identificadorPaciente: c.identificadorPaciente,
          name: `${c.nombres || ''} ${c.apellidoPaterno || ''}`.trim() || 'Sin Nombre',
          telefono: c.telefono || '',
          hour: c.horaCita || '00:00',
          area: c.area || 'fisioterapia',
          areaDisplay,
          status: c.estado || 'Programado',
          esCobrado,
          treatment: c.motivo || c.tipoServicio || 'Consulta / Sesión',
          planNombre: c.planNombre || '',
          rawCita: c
        };
      });

      setPatients(formatted);

      const cobradas = formatted.filter(p => p.esCobrado).length;
      const pendientes = formatted.length - cobradas;

      const citasFisio = formatted.filter(p => !p.area.toLowerCase().includes('nutri'));
      const citasNutri = formatted.filter(p => p.area.toLowerCase().includes('nutri'));

      const fisioCobradas = citasFisio.filter(p => p.esCobrado).length;
      const fisioPendientes = citasFisio.length - fisioCobradas;

      const nutriCobradas = citasNutri.filter(p => p.esCobrado).length;
      const nutriPendientes = citasNutri.length - nutriCobradas;

      setStats({
        citasHoyCount: formatted.length,
        cobradasHoy: cobradas,
        pendientesHoy: pendientes,
        citasFisioCount: citasFisio.length,
        fisioCobradas,
        fisioPendientes,
        citasNutriCount: citasNutri.length,
        nutriCobradas,
        nutriPendientes
      });
    } catch (err) {
      console.error('Error al cargar datos del dashboard de recepción:', err);
      showError('Error', 'No se pudieron cargar las citas del día.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  const handleCobrarSesion = (patient) => {
    setCitaParaCompletar({
      ...patient,
      citaId: patient._id,
      patientId: patient.identificadorPaciente,
      nombres: patient.name
    });
  };

  const handleSessionCompleted = (updatedData) => {
    setCitaParaCompletar(null);
    showSuccess('Cobro registrado', 'El cobro y la sesión se han registrado correctamente.');
    fetchDashboardData();
  };

  const filteredPatients = useMemo(() => {
    return patients.filter(p => {
      // Filtro de estado de cobro
      if (statusFilter === 'pendientes' && p.esCobrado) return false;
      if (statusFilter === 'cobradas' && !p.esCobrado) return false;

      // Filtro de área médica
      if (areaFilter !== 'todas') {
        const pArea = p.area.toLowerCase();
        if (areaFilter === 'fisioterapia' && !pArea.includes('fisio')) return false;
        if (areaFilter === 'nutriologa' && !pArea.includes('nutri')) return false;
      }

      // Buscador por nombre o teléfono
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchName = p.name.toLowerCase().includes(q);
        const matchTel = p.telefono.includes(q);
        const matchTreat = p.treatment.toLowerCase().includes(q);
        if (!matchName && !matchTel && !matchTreat) return false;
      }

      return true;
    });
  }, [patients, statusFilter, areaFilter, searchTerm]);

  const completionPct = stats.citasHoyCount > 0
    ? Math.round((stats.cobradasHoy / stats.citasHoyCount) * 100)
    : 0;

  return (
    <div className="layout-content-view animate-fade-in" style={{ padding: '0 0.5rem' }}>
      {/* Modal de Cobro y Conclusión de Sesión */}
      {citaParaCompletar && (
        <ModalCompletarSesion
          isOpen={Boolean(citaParaCompletar)}
          patient={citaParaCompletar}
          onClose={() => setCitaParaCompletar(null)}
          onSuccess={handleSessionCompleted}
          onSessionCompleted={handleSessionCompleted}
        />
      )}

      <div style={{ marginBottom: '1.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.85rem' }}>
        <div>
          <h1 style={{ fontSize: '1.6rem', fontWeight: '800', color: 'var(--primary)', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '10px' }}>
            Panel de Recepción
          </h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>
            Gestión de cobros de consultas y paquetes de hoy ({formatDateDDMMYYYY(toLocalISODate(new Date()))}).
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate('/recepcionista/facturacion')}
          style={{
            background: 'linear-gradient(135deg, var(--primary, #6366f1) 0%, var(--primary-hover, #4f46e5) 100%)',
            border: 'none',
            padding: '0.62rem 1.15rem',
            borderRadius: '10px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: '700',
            fontSize: '0.88rem',
            cursor: 'pointer',
            boxShadow: '0 4px 12px var(--primary-glow, rgba(99, 102, 241, 0.28))'
          }}
        >
          <FiFileText size={16} /> Facturación
        </button>
      </div>

      {/* 📊 Tarjetas de Métricas de Cobro y Citas por Área */}
      <div className="dashboard-grid" style={{ marginBottom: '1.75rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
        
        {/* 🗂️ Card Dividida: Citas del Día (Fisioterapia vs Nutrición) */}
        <div
          className="auth-card dashboard-metric-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            padding: '1.25rem',
            background: 'var(--card-bg, #ffffff)',
            borderRadius: '16px',
            border: '1px solid var(--border-light)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
            <span className="form-label dashboard-metric-label" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FiCalendar style={{ color: 'var(--primary)' }} /> Citas del Día por Especialidad
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: '800', color: 'var(--primary)', background: 'rgba(99, 102, 241, 0.1)', padding: '2px 8px', borderRadius: '6px' }}>
              {stats.citasHoyCount} en total
            </span>
          </div>

          {/* División 2 columnas: Fisioterapia | Nutrición */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            {/* Columna Fisioterapia */}
            <div
              onClick={() => setAreaFilter(areaFilter === 'fisioterapia' ? 'todas' : 'fisioterapia')}
              style={{
                background: areaFilter === 'fisioterapia' ? 'rgba(99, 102, 241, 0.16)' : 'rgba(99, 102, 241, 0.05)',
                border: areaFilter === 'fisioterapia' ? '2px solid var(--primary)' : '1px solid rgba(99, 102, 241, 0.18)',
                borderRadius: '12px',
                padding: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px'
              }}
              title="Haz clic para filtrar las citas de Fisioterapia"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--primary)' }}>
                  Fisioterapia
                </span>
                <span style={{ fontSize: '1rem' }}>🦽</span>
              </div>
              <strong style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--text-main)', lineHeight: 1.1 }}>
                {stats.citasFisioCount}
              </strong>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                {stats.fisioCobradas} cobradas · {stats.fisioPendientes} por cobrar
              </span>
            </div>

            {/* Columna Nutrición */}
            <div
              onClick={() => setAreaFilter(areaFilter === 'nutriologa' ? 'todas' : 'nutriologa')}
              style={{
                background: areaFilter === 'nutriologa' ? 'rgba(22, 163, 74, 0.16)' : 'rgba(22, 163, 74, 0.05)',
                border: areaFilter === 'nutriologa' ? '2px solid #16a34a' : '1px solid rgba(22, 163, 74, 0.18)',
                borderRadius: '12px',
                padding: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px'
              }}
              title="Haz clic para filtrar las citas de Nutrición"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#16a34a' }}>
                  Nutrición
                </span>
                <span style={{ fontSize: '1rem' }}>🥗</span>
              </div>
              <strong style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--text-main)', lineHeight: 1.1 }}>
                {stats.citasNutriCount}
              </strong>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                {stats.nutriCobradas} cobradas · {stats.nutriPendientes} por cobrar
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Cobradas / Concluidas */}
        <div className="auth-card dashboard-metric-card hover-grow">
          <div className="dashboard-metric-icon" style={{ background: 'rgba(16, 185, 129, 0.1)', color: 'var(--success, #10b981)' }}>
            <FiCheckCircle />
          </div>
          <div className="dashboard-metric-info">
            <span className="form-label dashboard-metric-label">Cobradas / Concluidas</span>
            <strong className="dashboard-metric-value">{stats.cobradasHoy}</strong>
            <span className="text-muted dashboard-metric-meta">
              {stats.pendientesHoy} sesiones pendientes de cobro
            </span>
            <div style={{ height: '5px', width: '100%', background: 'rgba(0,0,0,0.06)', borderRadius: '10px', marginTop: '6px', overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${completionPct}%`, background: '#10b981', transition: 'width 0.4s ease' }}></div>
            </div>
          </div>
        </div>

        {/* Card 3: Pendientes de Cobro */}
        <div className="auth-card dashboard-metric-card hover-grow">
          <div className="dashboard-metric-icon" style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#d97706' }}>
            <FiDollarSign />
          </div>
          <div className="dashboard-metric-info">
            <span className="form-label dashboard-metric-label">Por Cobrar al Llegar</span>
            <strong className="dashboard-metric-value" style={{ color: stats.pendientesHoy > 0 ? '#d97706' : 'inherit' }}>
              {stats.pendientesHoy}
            </strong>
            <span className="text-muted dashboard-metric-meta">
              Pacientes con saldo o sesión pendiente
            </span>
          </div>
        </div>

      </div>
      <div className="auth-card" style={{ padding: '1.5rem', borderRadius: '16px', background: 'rgba(255,255,255,0.7)', backdropFilter: 'blur(10px)', border: '1px solid var(--border-light)' }}>
        {/* Barra Superior con Filtros */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.15rem', fontWeight: '700', color: 'var(--text-main)', margin: '0 0 4px 0' }}>
              Pacientes Citados Hoy
            </h2>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Selecciona el paciente para cobrar la sesión o paquete correspondiente
            </span>
          </div>

          {/* Filtros por Especialidad y Estado */}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Filtro Área */}
            <div style={{ display: 'inline-flex', background: 'rgba(0,0,0,0.04)', padding: '3px', borderRadius: '10px' }}>
              <button
                type="button"
                className={`segmented-view-btn ${areaFilter === 'todas' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: '0.8rem', border: 'none', borderRadius: '7px', cursor: 'pointer', background: areaFilter === 'todas' ? 'var(--primary)' : 'transparent', color: areaFilter === 'todas' ? '#fff' : 'var(--text-muted)' }}
                onClick={() => setAreaFilter('todas')}
              >
                Todas
              </button>
              <button
                type="button"
                className={`segmented-view-btn ${areaFilter === 'fisioterapia' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: '0.8rem', border: 'none', borderRadius: '7px', cursor: 'pointer', background: areaFilter === 'fisioterapia' ? 'var(--primary)' : 'transparent', color: areaFilter === 'fisioterapia' ? '#fff' : 'var(--text-muted)' }}
                onClick={() => setAreaFilter('fisioterapia')}
              >
                Fisioterapia
              </button>
              <button
                type="button"
                className={`segmented-view-btn ${areaFilter === 'nutriologa' ? 'active' : ''}`}
                style={{ padding: '4px 10px', fontSize: '0.8rem', border: 'none', borderRadius: '7px', cursor: 'pointer', background: areaFilter === 'nutriologa' ? 'var(--primary)' : 'transparent', color: areaFilter === 'nutriologa' ? '#fff' : 'var(--text-muted)' }}
                onClick={() => setAreaFilter('nutriologa')}
              >
                Nutrición
              </button>
            </div>

            {/* Filtro Estatus Cobro */}
            <div style={{ display: 'inline-flex', background: 'rgba(0,0,0,0.04)', padding: '3px', borderRadius: '10px' }}>
              <button
                type="button"
                style={{ padding: '4px 10px', fontSize: '0.8rem', border: 'none', borderRadius: '7px', cursor: 'pointer', background: statusFilter === 'todas' ? 'var(--primary)' : 'transparent', color: statusFilter === 'todas' ? '#fff' : 'var(--text-muted)' }}
                onClick={() => setStatusFilter('todas')}
              >
                Todas ({patients.length})
              </button>
              <button
                type="button"
                style={{ padding: '4px 10px', fontSize: '0.8rem', border: 'none', borderRadius: '7px', cursor: 'pointer', background: statusFilter === 'pendientes' ? '#d97706' : 'transparent', color: statusFilter === 'pendientes' ? '#fff' : 'var(--text-muted)' }}
                onClick={() => setStatusFilter('pendientes')}
              >
                Por Cobrar ({stats.pendientesHoy})
              </button>
              <button
                type="button"
                style={{ padding: '4px 10px', fontSize: '0.8rem', border: 'none', borderRadius: '7px', cursor: 'pointer', background: statusFilter === 'cobradas' ? '#10b981' : 'transparent', color: statusFilter === 'cobradas' ? '#fff' : 'var(--text-muted)' }}
                onClick={() => setStatusFilter('cobradas')}
              >
                Cobradas ({stats.cobradasHoy})
              </button>
            </div>
          </div>
        </div>

        {/* Buscador */}
        <div style={{ position: 'relative', marginBottom: '1.25rem' }}>
          <FiSearch style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Buscar por paciente, teléfono o servicio..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="form-input"
            style={{ paddingLeft: '36px', height: '38px', fontSize: '0.88rem', width: '100%', borderRadius: '8px' }}
          />
        </div>

        {/* Contenido Tabla y Tarjetas Responsivas */}
        {loading ? (
          <div style={{ padding: '3rem 0', display: 'flex', justifyContent: 'center' }}>
            <LoadingSpinner size="large" />
          </div>
        ) : filteredPatients.length > 0 ? (
          <div className="responsive-table-container">
            {/* 🖥️ Tabla para Escritorio (>= 1201px) */}
            <table className="desktop-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border-light)', textAlign: 'left', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '0.75rem 0.5rem' }}>Hora</th>
                  <th style={{ padding: '0.75rem 0.5rem' }}>Paciente</th>
                  <th style={{ padding: '0.75rem 0.5rem' }}>Especialidad</th>
                  <th style={{ padding: '0.75rem 0.5rem' }}>Tratamiento / Servicio</th>
                  <th style={{ padding: '0.75rem 0.5rem' }}>Estatus de Cobro</th>
                  <th style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>Acción de Cobro</th>
                </tr>
              </thead>
              <tbody>
                {filteredPatients.map((p) => {
                  return (
                    <tr key={p.id} style={{ borderBottom: '1px solid var(--border-light)', fontSize: '0.9rem' }}>
                      {/* Hora */}
                      <td style={{ padding: '0.85rem 0.5rem', fontWeight: '700', color: 'var(--primary)' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <FiClock size={13} /> {p.hour}
                        </div>
                      </td>

                      {/* Paciente y Teléfono */}
                      <td style={{ padding: '0.85rem 0.5rem' }}>
                        <div style={{ fontWeight: '700', color: 'var(--text-main)' }}>{p.name}</div>
                        {p.telefono && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '2px' }}>
                            <FaPhoneAlt size={10} /> {p.telefono}
                          </div>
                        )}
                      </td>

                      {/* Especialidad */}
                      <td style={{ padding: '0.85rem 0.5rem' }}>
                        <span style={{
                          fontSize: '0.78rem',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          fontWeight: '600',
                          background: p.areaDisplay === 'Nutrición' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(99, 102, 241, 0.12)',
                          color: p.areaDisplay === 'Nutrición' ? '#16a34a' : 'var(--primary)'
                        }}>
                          {p.areaDisplay}
                        </span>
                      </td>

                      {/* Tratamiento / Motivo */}
                      <td style={{ padding: '0.85rem 0.5rem', color: 'var(--text-muted)' }}>
                        {p.treatment}
                      </td>

                      {/* Estatus */}
                      <td style={{ padding: '0.85rem 0.5rem' }}>
                        {p.esCobrado ? (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: 'rgba(16, 185, 129, 0.12)',
                            color: '#10b981',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '0.8rem',
                            fontWeight: '600'
                          }}>
                            <FiCheckCircle size={12} /> Cobrado
                          </span>
                        ) : (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            background: 'rgba(245, 158, 11, 0.12)',
                            color: '#d97706',
                            padding: '3px 8px',
                            borderRadius: '6px',
                            fontSize: '0.8rem',
                            fontWeight: '600'
                          }}>
                            <FiAlertCircle size={12} /> Por cobrar
                          </span>
                        )}
                      </td>

                      {/* Acción de Cobro y Cancelación */}
                      <td style={{ padding: '0.85rem 0.5rem', textAlign: 'right' }}>
                        {p.esCobrado ? (
                          <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-end' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                background: 'rgba(16, 185, 129, 0.12)',
                                color: '#10b981',
                                padding: '5px 12px',
                                borderRadius: '7px',
                                fontSize: '0.82rem',
                                fontWeight: '700'
                              }}
                            >
                              <FiCheckCircle size={13} /> Cobrado
                            </span>
                            {p.identificadorPaciente && (
                              <button
                                type="button"
                                onClick={() => navigate(`/recepcionista/facturacion?paciente=${encodeURIComponent(p.identificadorPaciente)}`)}
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: 'rgba(99, 102, 241, 0.1)',
                                  color: 'var(--primary, #6366f1)',
                                  border: '1px solid rgba(99, 102, 241, 0.28)',
                                  padding: '5px 10px',
                                  borderRadius: '7px',
                                  fontSize: '0.8rem',
                                  fontWeight: '700',
                                  cursor: 'pointer'
                                }}
                                title="Ir a facturación de este paciente"
                              >
                                <FiFileText size={13} /> Facturar
                              </button>
                            )}
                          </div>
                        ) : (
                          <div style={{ display: 'inline-flex', gap: '8px', alignItems: 'center', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{
                                padding: '6px 14px',
                                fontSize: '0.82rem',
                                height: '34px',
                                background: '#10b981',
                                borderColor: '#10b981',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontWeight: '700'
                              }}
                              onClick={() => handleCobrarSesion(p)}
                            >
                              <FiDollarSign size={14} /> Cobrar
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{
                                padding: '6px 10px',
                                fontSize: '0.8rem',
                                height: '34px',
                                color: '#ef4444',
                                borderColor: 'rgba(239, 68, 68, 0.25)',
                                background: 'rgba(239, 68, 68, 0.06)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                fontWeight: '600'
                              }}
                              onClick={() => setCitaParaCancelar(p.citaCompleta || p)}
                              title="Cancelar cita del paciente"
                            >
                              <FiX size={13} /> Cancelar
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* 📱 Tarjetas para Modo Responsivo / Tablet / Móvil (<= 1200px) */}
            <div className="mobile-table-cards">
              {filteredPatients.map((p) => {
                return (
                  <div
                    key={p.id}
                    className="mobile-row-card glass-card"
                    style={{
                      background: 'rgba(255, 255, 255, 0.9)',
                      border: '1px solid var(--border-light)',
                      borderRadius: '12px',
                      padding: '1.25rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem',
                      boxShadow: 'var(--shadow-sm)'
                    }}
                  >
                    {/* Header de la tarjeta */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <div style={{
                          width: '38px',
                          height: '38px',
                          borderRadius: '50%',
                          background: 'linear-gradient(135deg, var(--primary) 0%, #a855f7 100%)',
                          color: '#fff',
                          fontWeight: '800',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1rem'
                        }}>
                          {(p.name || 'P').charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div style={{ fontWeight: '700', fontSize: '1rem', color: 'var(--text-main)' }}>
                            {p.name}
                          </div>
                          <span style={{
                            fontSize: '0.75rem',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontWeight: '600',
                            background: p.areaDisplay === 'Nutrición' ? 'rgba(34, 197, 94, 0.12)' : 'rgba(99, 102, 241, 0.12)',
                            color: p.areaDisplay === 'Nutrición' ? '#16a34a' : 'var(--primary)',
                            display: 'inline-block',
                            marginTop: '2px'
                          }}>
                            {p.areaDisplay}
                          </span>
                        </div>
                      </div>

                      {/* Hora */}
                      <span style={{
                        fontWeight: '700',
                        fontSize: '0.88rem',
                        color: 'var(--primary)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        background: 'rgba(99, 102, 241, 0.08)',
                        padding: '4px 8px',
                        borderRadius: '6px'
                      }}>
                        <FiClock size={13} /> {p.hour}
                      </span>
                    </div>

                    {/* Detalles */}
                    <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '4px', padding: '0.5rem 0', borderTop: '1px solid rgba(0,0,0,0.05)', borderBottom: '1px solid rgba(0,0,0,0.05)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Servicio:</span>
                        <strong style={{ color: 'var(--text-main)' }}>{p.treatment}</strong>
                      </div>
                      {p.telefono && (
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Teléfono:</span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-main)' }}>
                            <FaPhoneAlt size={10} /> {p.telefono}
                          </span>
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                        <span>Estatus Cobro:</span>
                        {p.esCobrado ? (
                          <span style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#10b981', padding: '2px 8px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <FiCheckCircle size={11} /> Cobrado
                          </span>
                        ) : (
                          <span style={{ background: 'rgba(245, 158, 11, 0.12)', color: '#d97706', padding: '2px 8px', borderRadius: '6px', fontSize: '0.78rem', fontWeight: '700', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <FiAlertCircle size={11} /> Por cobrar
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Botones de Acción de Cobro y Cancelación en Móvil */}
                    <div style={{ marginTop: '0.25rem' }}>
                      {p.esCobrado ? (
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <div
                            style={{
                              flex: 1,
                              padding: '8px',
                              background: 'rgba(16, 185, 129, 0.1)',
                              color: '#10b981',
                              borderRadius: '8px',
                              fontWeight: '700',
                              fontSize: '0.85rem',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px'
                            }}
                          >
                            <FiCheckCircle size={15} /> Cobrada
                          </div>
                          {p.identificadorPaciente && (
                            <button
                              type="button"
                              onClick={() => navigate(`/recepcionista/facturacion?paciente=${encodeURIComponent(p.identificadorPaciente)}`)}
                              style={{
                                flex: 1,
                                padding: '8px',
                                background: 'rgba(99, 102, 241, 0.1)',
                                color: 'var(--primary, #6366f1)',
                                border: '1px solid rgba(99, 102, 241, 0.3)',
                                borderRadius: '8px',
                                fontWeight: '700',
                                fontSize: '0.85rem',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '6px',
                                cursor: 'pointer'
                              }}
                            >
                              <FiFileText size={14} /> Facturar
                            </button>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{
                              flex: 1,
                              padding: '8px',
                              fontSize: '0.85rem',
                              height: '40px',
                              background: '#10b981',
                              borderColor: '#10b981',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              fontWeight: '700',
                              boxShadow: '0 4px 10px rgba(16, 185, 129, 0.25)'
                            }}
                            onClick={() => handleCobrarSesion(p)}
                          >
                            <FiDollarSign size={15} /> Cobrar
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              flex: 1,
                              padding: '8px',
                              fontSize: '0.85rem',
                              height: '40px',
                              color: '#ef4444',
                              borderColor: 'rgba(239, 68, 68, 0.25)',
                              background: 'rgba(239, 68, 68, 0.06)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              fontWeight: '600'
                            }}
                            onClick={() => setCitaParaCancelar(p.citaCompleta || p)}
                          >
                            <FiX size={15} /> Cancelar Cita
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

          </div>
        ) : (
          <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            <FiCalendar size={36} style={{ marginBottom: '0.75rem', opacity: 0.5 }} />
            <p style={{ fontWeight: '600', color: 'var(--text-main)', margin: '0 0 4px 0' }}>
              {searchTerm ? 'No se encontraron citas con ese criterio de búsqueda' : 'No hay citas registradas para hoy'}
            </p>
            <p style={{ fontSize: '0.85rem', margin: 0 }}>
              Puedes consultar la agenda general en el menú lateral.
            </p>
          </div>
        )}
      </div>

      {/* 🛑 Modal Cancelar Cita para Recepción */}
      {citaParaCancelar && (
        <ModalCancelarCita
          cita={citaParaCancelar}
          onClose={() => setCitaParaCancelar(null)}
          onCancelSuccess={() => {
            setCitaParaCancelar(null);
            showSuccess('Cita cancelada', 'La cita ha sido cancelada correctamente.');
            fetchDashboardData();
          }}
        />
      )}
    </div>
  );
}
