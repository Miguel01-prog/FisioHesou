import React, { useState, useEffect } from "react";
import { FiSave, FiX, FiFileText, FiCheckCircle } from "react-icons/fi";
import api from "../../api.js";
import { showSuccess, showError } from "../../utils/alerts.js";
import LoadingSpinner from "../layout/LoadingSpinner.jsx";
import {
  REGIMENES_FISCALES_SAT,
  USOS_CFDI_SAT,
  validarRFC,
  validarCP
} from "../../utils/satCatalogs.js";

export default function DatosFacturacionForm({
  identificadorPaciente,
  pacienteNombre = "",
  pacienteEmail = "",
  datosIniciales = null,
  onSaved = null,
  onCancel = null,
  compact = false
}) {
  const [form, setForm] = useState({
    rfc: "",
    razonSocial: "",
    regimenFiscal: "",
    codigoPostal: "",
    usoCfdi: "D01",
    correoFacturacion: ""
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      rfc: datosIniciales?.rfc || "",
      razonSocial: datosIniciales?.razonSocial || pacienteNombre || "",
      regimenFiscal: datosIniciales?.regimenFiscal || "",
      codigoPostal: datosIniciales?.codigoPostal || "",
      usoCfdi: datosIniciales?.usoCfdi || "D01",
      correoFacturacion: datosIniciales?.correoFacturacion || pacienteEmail || ""
    });
  }, [datosIniciales, pacienteNombre, pacienteEmail, identificadorPaciente]);

  const handleChange = (field, value) => {
    if (field === "rfc") {
      const cleaned = value.toUpperCase().replace(/[^A-Z0-9Ñ&]/g, "").slice(0, 13);
      setForm((prev) => ({ ...prev, rfc: cleaned }));
      return;
    }
    if (field === "codigoPostal") {
      const cleaned = value.replace(/\D/g, "").slice(0, 5);
      setForm((prev) => ({ ...prev, codigoPostal: cleaned }));
      return;
    }
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!identificadorPaciente) {
      return showError("Paciente requerido", "No se encontró el identificador del paciente.");
    }
    if (!form.rfc.trim() || !validarRFC(form.rfc)) {
      return showError(
        "RFC inválido",
        "Ingresa un RFC válido de 12 caracteres (Persona Moral) o 13 caracteres (Persona Física)."
      );
    }
    if (!form.razonSocial.trim()) {
      return showError("Razón Social requerida", "Ingresa el nombre o razón social tal como aparece en la constancia fiscal.");
    }
    if (!form.regimenFiscal) {
      return showError("Régimen Fiscal requerido", "Selecciona el Régimen Fiscal del SAT.");
    }
    if (!validarCP(form.codigoPostal)) {
      return showError("Código Postal inválido", "El Código Postal fiscal debe tener exactamente 5 dígitos.");
    }
    if (!form.usoCfdi) {
      return showError("Uso de CFDI requerido", "Selecciona el Uso de CFDI.");
    }
    if (form.correoFacturacion.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.correoFacturacion.trim())) {
      return showError("Correo inválido", "Ingresa un correo electrónico válido para envío de factura.");
    }

    try {
      setSaving(true);
      const { data } = await api.put(`/facturacion/paciente/${identificadorPaciente}/datos`, {
        rfc: form.rfc.trim().toUpperCase(),
        razonSocial: form.razonSocial.trim(),
        regimenFiscal: form.regimenFiscal,
        codigoPostal: form.codigoPostal.trim(),
        usoCfdi: form.usoCfdi,
        correoFacturacion: form.correoFacturacion.trim().toLowerCase()
      });

      if (data?.ok) {
        showSuccess("Datos Fiscales Guardados", "Los datos de facturación del paciente se actualizaron correctamente.");
        if (onSaved) onSaved(data.datosFacturacion, data.paciente);
      }
    } catch (err) {
      console.error("Error al guardar datos de facturación:", err);
      showError("Error", err?.response?.data?.message || "No se pudieron guardar los datos de facturación.");
    } finally {
      setSaving(false);
    }
  };

  const rfcValido = validarRFC(form.rfc);

  return (
    <form onSubmit={handleSubmit} className={`datos-fiscales-form ${compact ? "compact" : ""}`}>
      {saving && <LoadingSpinner fullScreen text="Guardando datos fiscales..." />}
      <div className="df-grid">
        <div className="df-field">
          <label>
            RFC <span className="df-req">*</span>
            {form.rfc && (
              <span className={`df-rfc-badge ${rfcValido ? "ok" : "warn"}`}>
                {rfcValido ? (
                  <>
                    <FiCheckCircle size={11} /> Válido ({form.rfc.length})
                  </>
                ) : (
                  `${form.rfc.length}/12-13`
                )}
              </span>
            )}
          </label>
          <input
            type="text"
            value={form.rfc}
            onChange={(e) => handleChange("rfc", e.target.value)}
            placeholder="Ej. XAXX010101000"
            maxLength={13}
            style={{ textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.04em" }}
            required
          />
        </div>

        <div className="df-field">
          <label>
            Razón Social / Nombre Fiscal <span className="df-req">*</span>
          </label>
          <input
            type="text"
            value={form.razonSocial}
            onChange={(e) => handleChange("razonSocial", e.target.value)}
            placeholder="Tal como aparece en Constancia de Situación Fiscal"
            required
          />
        </div>

        <div className="df-field df-col-span-2">
          <label>
            Régimen Fiscal (SAT) <span className="df-req">*</span>
          </label>
          <select
            value={form.regimenFiscal}
            onChange={(e) => handleChange("regimenFiscal", e.target.value)}
            required
          >
            <option value="">-- Seleccionar Régimen Fiscal --</option>
            {REGIMENES_FISCALES_SAT.map((r) => (
              <option key={r.clave} value={r.clave}>
                {r.descripcion}
              </option>
            ))}
          </select>
        </div>

        <div className="df-field">
          <label>
            Código Postal Fiscal <span className="df-req">*</span>
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={form.codigoPostal}
            onChange={(e) => handleChange("codigoPostal", e.target.value)}
            placeholder="Ej. 76000"
            maxLength={5}
            required
          />
        </div>

        <div className="df-field">
          <label>
            Uso de CFDI <span className="df-req">*</span>
          </label>
          <select
            value={form.usoCfdi}
            onChange={(e) => handleChange("usoCfdi", e.target.value)}
            required
          >
            {USOS_CFDI_SAT.map((u) => (
              <option key={u.clave} value={u.clave}>
                {u.descripcion}
              </option>
            ))}
          </select>
        </div>

        <div className="df-field df-col-span-2">
          <label>Correo Electrónico de Facturación (Opcional)</label>
          <input
            type="email"
            value={form.correoFacturacion}
            onChange={(e) => handleChange("correoFacturacion", e.target.value)}
            placeholder="correo@ejemplo.com"
          />
        </div>
      </div>

      <div className="df-actions">
        {onCancel && (
          <button type="button" className="btn-df-cancel" onClick={onCancel} disabled={saving}>
            <FiX size={15} /> Cancelar
          </button>
        )}
        <button type="submit" className="btn-df-save" disabled={saving}>
          {saving ? (
            <>Guardando...</>
          ) : (
            <>
              <FiSave size={15} /> Guardar Datos Fiscales
            </>
          )}
        </button>
      </div>
    </form>
  );
}
