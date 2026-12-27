import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './Header.css';
import {
  FiMenu,
  FiBell,
  FiChevronDown,
  FiActivity,
  FiUser,
  FiKey,
  FiClock,
  FiFileText,
  FiUserPlus,
  FiInfo,
  FiCheckCircle,
  FiTrash2,
  FiDollarSign,
  FiAlertCircle,
  FiX,
  FiCalendar,
  FiXCircle
} from 'react-icons/fi';
import { RxExit } from "react-icons/rx";
import ModalCambiarContrasena from './ModalCambiarContrasena.jsx';
import api from '../../api';
import { obfuscateId, formatDateDDMMYYYY, toLocalISODate } from '../../utils/utils.js';

export default function Header({
  isCollapsed,
  setIsCollapsed,
  mobileOpen,
  setMobileOpen
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [bellOpen, setBellOpen] = useState(false);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const dropdownRef = useRef(null);

  const userRole = user?.role || user?.rol || 'fisioterapeuta';

  const isFixedNotification = (notif) =>
    notif?.type === 'pending_soap' || notif?.type === 'pending_note';

  const parseHourToMinutes = (text = '') => {
    const match = String(text).match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!match) return 9999;
    let hour = parseInt(match[1], 10);
    const min = parseInt(match[2], 10);
    const period = (match[3] || '').toUpperCase();
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return hour * 60 + min;
  };

  const getNotifDateISO = (notif) => {
    const todayISO = toLocalISODate(new Date());
    if (notif?.type === 'upcoming_appointment') return todayISO;
    if (notif?.createdAt) {
      const parsed = new Date(notif.createdAt);
      if (!isNaN(parsed.getTime())) return toLocalISODate(parsed);
    }
    return todayISO;
  };

  const getDateSeparatorLabel = (dateISO) => {
    const todayISO = toLocalISODate(new Date());
    const yesterdayISO = toLocalISODate(new Date(Date.now() - 86400000));
    const formatted = formatDateDDMMYYYY(dateISO);
    if (dateISO === todayISO) return `Hoy • ${formatted}`;
    if (dateISO === yesterdayISO) return `Ayer • ${formatted}`;
    return formatted;
  };

  const formatDescriptionDates = (text = '') =>
    String(text).replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3/$2/$1');

  const sortNotifications = (list = []) => {
    const typePriority = (type) => {
      if (type === 'pending_soap' || type === 'pending_note') return 0;
      if (type === 'payment_movement') return 1;
      if (type === 'cancelled_appointment') return 2;
      if (type === 'new_appointment') return 3;
      return 4;
    };
    return [...list].sort((a, b) => {
      const dateA = getNotifDateISO(a);
      const dateB = getNotifDateISO(b);
      if (dateA !== dateB) {
        return dateB.localeCompare(dateA);
      }

      const prioA = typePriority(a.type);
      const prioB = typePriority(b.type);
      if (prioA !== prioB) return prioA - prioB;

      return new Date(b.createdAt) - new Date(a.createdAt);
    });
  };

  const fetchNotifications = async () => {
    if (!userRole) return;
    try {
      const { data } = await api.get(`/notifications/${userRole}`);
      setNotifications(sortNotifications(data.notifications || []));
    } catch (err) {
      console.error("Error al cargar notificaciones:", err);
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000); // Poll every 60s
    return () => clearInterval(interval);
  }, [user, location.pathname]);

  // Fetch immediately when the bell dropdown is opened
  useEffect(() => {
    if (bellOpen) {
      fetchNotifications();
    }
  }, [bellOpen]);

  // Click outside to close notification menu
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setBellOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleNotificationClick = async (notif) => {
    try {
      setBellOpen(false);

      // Las notificaciones de Nota SOAP pendiente son fijas hasta que se llene la nota
      if (!isFixedNotification(notif)) {
        await api.delete(`/notifications/${notif._id}`);
        setNotifications(prev => prev.filter((n) => n._id !== notif._id));
      }

      if (userRole === "nutriologa") {
        navigate("/nutriologa/agenda");
      } else if (notif.identificadorPaciente) {
        navigate(`/${userRole}/paciente/${obfuscateId(notif.identificadorPaciente)}`);
      }
    } catch (err) {
      console.error("Error al procesar notificación:", err);
    }
  };

  const handleDismissSingle = async (e, notif) => {
    e.stopPropagation();
    if (isFixedNotification(notif)) return;
    try {
      await api.delete(`/notifications/${notif._id}`);
      setNotifications(prev => prev.filter((n) => n._id !== notif._id));
    } catch (err) {
      console.error("Error al descartar notificación:", err);
    }
  };

  const handleClearAll = async () => {
    const dismissible = notifications.filter(n => !isFixedNotification(n));
    setNotifications(prev => prev.filter(n => isFixedNotification(n)));
    try {
      await Promise.all(dismissible.map(n => api.delete(`/notifications/${n._id}`)));
    } catch (err) {
      console.error("Error al limpiar notificaciones:", err);
    } finally {
      // Volver a consultar al servidor para refrescar y recalcular las notificaciones de Notas SOAP pendientes
      await fetchNotifications();
    }
  };


  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const getBreadcrumbsList = () => {
    const pathParts = location.pathname.split('/').filter(Boolean);
    const list = [];

    if (pathParts.length === 0) {
      return [{ label: 'Clínica' }, { label: 'Dashboard' }];
    }

    // Role
    const role = pathParts[0] ? pathParts[0].charAt(0).toUpperCase() + pathParts[0].slice(1) : 'Personal';
    list.push({ label: role, path: `/${pathParts[0]}` });

    const page = pathParts[1];

    const getPatientName = () => {
      try {
        const local = localStorage.getItem("dataPaciente");
        if (local) {
          const parsed = JSON.parse(local);
          if (parsed && (parsed.nombres || parsed.apellidos)) {
            return `${parsed.nombres} ${parsed.apellidos || ''}`.trim();
          }
        }
      } catch (e) { }
      return "Paciente";
    };

    if (page === 'pacientes') {
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
    } else if (page === 'paciente') {
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      list.push({ label: getPatientName(), path: location.pathname });
    } else if (page === 'planes-paciente') {
      const id = pathParts[2];
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      list.push({ label: getPatientName(), path: `/${pathParts[0]}/paciente/${id}` });
      list.push({ label: 'Planes', path: location.pathname });
    } else if (page === 'crear-plan') {
      const id = pathParts[2];
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      list.push({ label: getPatientName(), path: `/${pathParts[0]}/paciente/${id}` });
      list.push({ label: 'Crear Plan', path: location.pathname });
    } else if (page === 'editar-plan') {
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      list.push({ label: getPatientName(), path: null });
      list.push({ label: 'Editar Plan', path: location.pathname });
    } else if (page === 'plan-documento') {
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      list.push({ label: getPatientName(), path: null });
      list.push({ label: 'Plan PDF', path: location.pathname });
    } else if (page === 'creacion-historial') {
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      list.push({ label: getPatientName(), path: null });
      list.push({ label: 'Crear Historial', path: location.pathname });
    } else if (page === 'historial-detalle') {
      const local = localStorage.getItem("dataPaciente");
      let patientId = '';
      if (local) {
        try {
          const parsed = JSON.parse(local);
          patientId = parsed.identificadorPaciente || parsed._id || '';
        } catch (e) { }
      }
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      if (patientId) {
        list.push({ label: getPatientName(), path: `/${pathParts[0]}/paciente/${obfuscateId(patientId)}` });
      } else {
        list.push({ label: getPatientName(), path: null });
      }
      list.push({ label: 'Historial', path: location.pathname });
    } else if (page === 'notas') {
      const local = localStorage.getItem("dataPaciente");
      let patientId = '';
      if (local) {
        try {
          const parsed = JSON.parse(local);
          patientId = parsed.identificadorPaciente || parsed._id || '';
        } catch (e) { }
      }
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      if (patientId) {
        list.push({ label: getPatientName(), path: `/${pathParts[0]}/paciente/${obfuscateId(patientId)}` });
      }
      list.push({ label: 'Nueva Nota SOAP', path: location.pathname });
    } else if (page === 'nota-detail' || page === 'nota-detalle') {
      const local = localStorage.getItem("dataPaciente");
      let patientId = '';
      if (local) {
        try {
          const parsed = JSON.parse(local);
          patientId = parsed.identificadorPaciente || parsed._id || '';
        } catch (e) { }
      }
      list.push({ label: 'Pacientes', path: `/${pathParts[0]}/pacientes` });
      if (patientId) {
        list.push({ label: getPatientName(), path: `/${pathParts[0]}/paciente/${obfuscateId(patientId)}` });
      }
      list.push({ label: 'Detalle de Nota SOAP', path: location.pathname });
    } else if (
      page === 'planes' ||
      page === 'planes-cobros' ||
      page === 'planes_y_cosotos' ||
      page === 'planes_y_costos' ||
      page === 'planes-y-costos' ||
      page === 'planesycostos'
    ) {
      list.push({ label: 'Planes y Costos', path: location.pathname });
    } else if (
      page === 'suscripciones-pacientes' ||
      page === 'suscripciones'
    ) {
      list.push({ label: 'Finanzas', path: null });
      list.push({ label: 'Suscripción de Pacientes', path: location.pathname });
    } else if (page === 'movimientos-caja' || page === 'movimientos') {
      list.push({ label: 'Finanzas', path: null });
      list.push({ label: 'Movimientos de Caja', path: location.pathname });
    } else if (page === 'facturacion') {
      if (pathParts[0] !== 'recepcionista') {
        list.push({ label: 'Finanzas', path: null });
      }
      list.push({ label: 'Facturación', path: location.pathname });
    } else {
      list.push({ label: page ? page.charAt(0).toUpperCase() + page.slice(1) : 'Resumen' });
    }

    return list;
  };

  const breadcrumbs = getBreadcrumbsList();

  // Helper to render icon for notification type
  const renderNotifIcon = (type) => {
    switch (type) {
      case 'cancelled_appointment':
        return <FiXCircle size={16} />;
      case 'new_appointment':
        return <FiCalendar size={16} />;
      case 'payment_movement':
      case 'pending_payment':
        return <FiDollarSign size={16} />;
      case 'pending_soap':
      case 'pending_note':
        return <FiFileText size={16} />;
      case 'upcoming_appointment':
        return <FiClock size={16} />;
      default:
        return <FiActivity size={16} />;
    }
  };

  const renderNotifTag = (type) => {
    switch (type) {
      case 'cancelled_appointment':
        return <span className="bell-type-tag tag-cancelled">Cita Cancelada</span>;
      case 'new_appointment':
        return <span className="bell-type-tag tag-new-appointment">Cita Agendada</span>;
      case 'payment_movement':
        return <span className="bell-type-tag tag-payment">Cobro / Caja</span>;
      case 'pending_payment':
        return <span className="bell-type-tag tag-urgent-payment">Cobro Urgente</span>;
      case 'pending_soap':
      case 'pending_note':
        return <span className="bell-type-tag tag-soap">Nota SOAP</span>;
      case 'upcoming_appointment':
        return <span className="bell-type-tag tag-appointment">Cita Hoy</span>;
      default:
        return <span className="bell-type-tag tag-info">Aviso</span>;
    }
  };

  const hasDismissibleNotifications = notifications.some(n => !isFixedNotification(n));
  const hasUrgentPayment = notifications.some(n => n.type === 'pending_payment');

  return (
    <header className="header-container">
      {/* 1. Left Block: Mobile hamburger, back button & breadcrumbs */}
      <div className="header-left-block">
        <button
          className="mobile-hamburger-btn"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Abrir menú"
        >
          <FiMenu size={20} />
        </button>

        <div className="header-breadcrumbs">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <span className="breadcrumb-divider">/</span>}
              {crumb.path && idx < breadcrumbs.length - 1 ? (
                <span
                  className="breadcrumb-parent"
                  style={{ cursor: 'pointer', textDecoration: 'none' }}
                  onClick={() => navigate(crumb.path)}
                >
                  {crumb.label}
                </span>
              ) : (
                <span className={idx === breadcrumbs.length - 1 ? "breadcrumb-current" : "breadcrumb-parent"}>
                  {crumb.label}
                </span>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* 2. Right Block: Notification Bell & Profile Controls */}
      <div className="header-right-block">

        {/* Floating Bell Trigger */}
        <div className="notifications-bell-dropdown-wrapper" ref={dropdownRef}>
          <button
            className={`header-action-icon-btn ${notifications.length > 0 ? 'has-notifications' : ''} ${hasUrgentPayment ? 'has-urgent-payment' : ''}`}
            onClick={() => setBellOpen(!bellOpen)}
            aria-label="Notificaciones"
            style={{ position: 'relative' }}
          >
            <FiBell size={19} />
            {notifications.length > 0 && (
              <span className={`bell-badge-count ${hasUrgentPayment ? 'badge-urgent' : ''}`}>
                {notifications.length}
              </span>
            )}
          </button>

          {bellOpen && (
            <div className="bell-dropdown-card glass-card">

              {/* Dropdown Header */}
              <div className="bell-dropdown-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FiBell size={16} style={{ color: 'var(--primary)' }} />
                  <span className="bell-dropdown-title">Avisos del Consultorio</span>
                  {notifications.length > 0 && (
                    <span className="bell-count-pill">{notifications.length}</span>
                  )}
                </div>
                {hasDismissibleNotifications && (
                  <button className="bell-clear-btn" onClick={handleClearAll} title="Limpiar avisos de citas">
                    Limpiar avisos
                  </button>
                )}
              </div>

              {/* Notifications List */}
              <ul className="bell-notifications-list">
                {notifications.length === 0 ? (
                  <div className="bell-empty-state">
                    <FiCheckCircle size={32} style={{ color: 'var(--success, #10b981)', marginBottom: '0.5rem', opacity: 0.85 }} />
                    <p style={{ fontWeight: '700', color: 'var(--text-main)', margin: '0 0 2px 0', fontSize: '0.875rem' }}>
                      Sin notificaciones pendientes
                    </p>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      ¡Todo está al día en tu agenda clínica!
                    </span>
                  </div>
                ) : (
                  notifications.map((notif, idx) => {
                    const currentDateISO = getNotifDateISO(notif);
                    const prevDateISO = idx > 0 ? getNotifDateISO(notifications[idx - 1]) : null;
                    const showDateSeparator = currentDateISO !== prevDateISO;

                    return (
                      <React.Fragment key={notif._id}>
                        {showDateSeparator && (
                          <li className="bell-date-separator">
                            <span className="bell-date-separator-line" />
                            <span className="bell-date-separator-badge">
                              {getDateSeparatorLabel(currentDateISO)}
                            </span>
                            <span className="bell-date-separator-line" />
                          </li>
                        )}
                        <li
                          className={`bell-notification-item notif-type-${notif.type || 'info'}`}
                          onClick={() => handleNotificationClick(notif)}
                          title="Haz clic para abrir el expediente"
                        >
                          <div className="bell-item-icon-wrapper">
                            {renderNotifIcon(notif.type)}
                          </div>

                          <div className="bell-item-content">
                            <div className="bell-item-header-meta">
                              {renderNotifTag(notif.type)}
                              <span className="bell-item-time">
                                {formatDateDDMMYYYY(currentDateISO)} • {notif.createdAt && !isNaN(new Date(notif.createdAt).getTime()) ? new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                              </span>
                            </div>
                            <span className="bell-item-title">
                              {notif.title}
                            </span>
                            <span className="bell-item-desc">
                              {formatDescriptionDates(notif.description)}
                            </span>
                          </div>

                          {!isFixedNotification(notif) && (
                            <button
                              className="bell-item-dismiss-btn"
                              onClick={(e) => handleDismissSingle(e, notif)}
                              title="Descartar notificación"
                              aria-label="Descartar"
                            >
                              <FiX size={14} />
                            </button>
                          )}
                        </li>
                      </React.Fragment>
                    );
                  })
                )}
              </ul>

              {/* Dropdown Footer */}
              <div className="bell-dropdown-footer">
                <span>Avisos de citas y movimientos de agenda</span>
              </div>

            </div>
          )}
        </div>


        {/* Practitioner details badge */}
        <div
          className="header-practitioner-profile"
          onClick={() => navigate(`/${userRole}/perfil`)}
          style={{ cursor: 'pointer' }}
          title="Editar mi perfil"
        >
          <div className="practitioner-profile-details">
            <span className="profile-details-name">{user?.name || user?.nombres || 'Usuario'}</span>
            <span className="profile-details-role">{userRole}</span>
          </div>
          <div className="practitioner-avatar-wrapper" style={{ width: 34, height: 34 }}>
            <div className="practitioner-avatar-fallback" style={{ fontSize: '0.8rem' }}>
              {(user?.name || user?.nombres || 'HE').substring(0, 2).toUpperCase()}
            </div>
          </div>
        </div>

        {/* Exit Button */}
        <button
          className="header-action-icon-btn"
          onClick={handleLogout}
          title="Cerrar Sesión"
          aria-label="Cerrar sesión"
          style={{ borderColor: 'rgba(239, 68, 68, 0.15)', color: 'var(--danger)' }}
        >
          <RxExit size={18} />
        </button>

      </div>

      {showChangePasswordModal && (
        <ModalCambiarContrasena onClose={() => setShowChangePasswordModal(false)} />
      )}
    </header>
  );
}
