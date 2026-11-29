import Paciente from "../models/pacientes.model.js";
import Cita from "../models/cita.model.js";
import HistorialPacientes from "../models/historial-pacientes.model.js";
import Nota from "../models/notas.model.js";
import PlanTratamiento from "../models/plan-tratamiento.model.js";
import PlanCosto from "../models/plaes-costos.models.js";
import SuscripcionPaciente from "../models/suscripcion-paciente.model.js";
import MovimientoCaja from "../models/movimiento-caja.model.js";
import Notification from "../models/notification.model.js";
import crypto from "crypto";
import mongoose from "mongoose";

export const obtenerTodosPacientes = async (req, res) => {
  console.log("- Obteniendo todos los pacientes...");
  try {
    const filter = req.user.role === 'superadmin' ? {} : { clientId: req.user.clientId };
    const pacientes = await Paciente.find(filter).sort({ nombres: 1 }).lean();

    if (!pacientes.length) {
      return res.status(404).json({ message: "No hay pacientes registrados" });
    }

    const ids = pacientes.map(p => p.identificadorPaciente).filter(Boolean);
    const suscripciones = await SuscripcionPaciente.find({
      identificadorPaciente: { $in: ids },
      ...(req.user.role === 'superadmin' ? {} : { clientId: req.user.clientId })
    }).sort({ createdAt: -1 }).lean();

    const mapSuscripciones = {};
    for (const sub of suscripciones) {
      const id = sub.identificadorPaciente;
      if (!mapSuscripciones[id]) {
        mapSuscripciones[id] = sub;
      } else if (mapSuscripciones[id].estado !== 'activo' && sub.estado === 'activo') {
        mapSuscripciones[id] = sub;
      }
    }

    const pacientesConPlan = pacientes.map(p => ({
      ...p,
      suscripcion: mapSuscripciones[p.identificadorPaciente] || null
    }));

    res.json(pacientesConPlan);
  } catch (err) {
    console.error("Error al obtener pacientes:", err);
    res.status(500).json({ message: "Error al obtener pacientes" });
  }
};

export const obtenerPacientesSinNota = async (req, res) => {
  try {
    const roleFilter = req.user.role === 'superadmin' ? {} : {
      $or: [
        { clientId: req.user.clientId },
        { clientId: { $exists: false } },
        { clientId: null }
      ]
    };

    const filter = { ...roleFilter };
    
    if (req.user.role === 'fisioterapeuta') {
      filter.area = { $in: ['fisioterapia', 'fisioterapeuta'] };
    } else if (req.user.role === 'nutriologa') {
      filter.area = { $in: ['nutriologa', 'nutricion', 'nutriología'] };
    }

    // 1. Obtener pacientes asignados al área
    const pacientes = await Paciente.find(filter).sort({ fechaRegistro: -1 });

    // 2. Obtener identificadores de pacientes que SÍ TIENEN Historial Clínico registrado
    const historiales = await HistorialPacientes.find(roleFilter, { identificadorPaciente: 1 });
    const historialesSet = new Set(
      historiales
        .map(h => h.identificadorPaciente)
        .filter(id => id && String(id).trim() !== "")
        .map(id => String(id).trim())
    );

    // 3. Obtener identificadores de pacientes que SÍ TIENEN Nota SOAP válida con contenido
    const notas = await Nota.find(roleFilter);
    const notasSet = new Set();
    notas.forEach(n => {
      if (!n.identificadorPaciente) return;
      const hasContenido = Boolean(
        n.contenidoNota && 
        n.contenidoNota.trim() !== "" && 
        n.contenidoNota !== "Nota de evolución y seguimiento clínico" &&
        n.contenidoNota !== "Nota de seguimiento clínico sin observaciones"
      );
      const hasSOAP = Boolean(
        (n.S && n.S.trim() !== "") ||
        (n.O && n.O.trim() !== "") ||
        (n.A && n.A.trim() !== "") ||
        (n.P && n.P.trim() !== "")
      );
      if (hasContenido || hasSOAP) {
        notasSet.add(String(n.identificadorPaciente).trim());
      }
    });

    // 4. Filtrar: Mostrar UNICAMENTE pacientes que tienen Historial Clínico Y NO tienen Nota SOAP
    const pacientesSinNota = pacientes.filter(p => {
      if (!p.identificadorPaciente) return false;
      const idStr = String(p.identificadorPaciente).trim();
      const tieneHistorial = historialesSet.has(idStr);
      const tieneNota = notasSet.has(idStr);
      return tieneHistorial && !tieneNota;
    });

    res.json({ ok: true, count: pacientesSinNota.length, pacientes: pacientesSinNota });
  } catch (err) {
    console.error("Error al obtener pacientes sin nota:", err);
    res.status(500).json({ ok: false, message: "Error al obtener pacientes sin nota", error: err.message });
  }
};

export const crearPaciente = async (req, res) => {
  console.log("- Creando nuevo paciente manualmente...");
  try {
    const {
      nombres,
      apellidoPaterno,
      apellidoMaterno,
      edad,
      telefono,
      email,
      area,
      planId,
      estadoPago = "pendiente",
      montoPagado = 0,
      metodoPago = "efectivo"
    } = req.body;

    if (!nombres || !apellidoPaterno || !edad || !telefono || !area) {
      return res.status(400).json({ message: "Los campos Nombres, Apellido Paterno, Edad, Teléfono y Área son requeridos" });
    }

    if (!planId) {
      return res.status(400).json({ message: "Es obligatorio asignar un plan o costo al registrar al paciente." });
    }

    const cleanEmail = email ? email.trim().toLowerCase() : "";

    // Verificar si ya existe en la misma clínica
    let pacienteExiste = null;
    if (cleanEmail !== "") {
      pacienteExiste = await Paciente.findOne({
        clientId: req.user.clientId,
        $or: [
          {
            nombres: { $regex: new RegExp(`^${nombres.trim()}$`, "i") },
            apellidoPaterno: { $regex: new RegExp(`^${apellidoPaterno.trim()}$`, "i") },
            apellidoMaterno: { $regex: new RegExp(`^${(apellidoMaterno || "").trim()}$`, "i") },
            telefono: telefono.trim()
          },
          { email: cleanEmail }
        ]
      });
    } else {
      pacienteExiste = await Paciente.findOne({
        clientId: req.user.clientId,
        nombres: { $regex: new RegExp(`^${nombres.trim()}$`, "i") },
        apellidoPaterno: { $regex: new RegExp(`^${apellidoPaterno.trim()}$`, "i") },
        apellidoMaterno: { $regex: new RegExp(`^${(apellidoMaterno || "").trim()}$`, "i") },
        telefono: telefono.trim()
      });
    }

    if (pacienteExiste) {
      return res.status(409).json({ message: "El paciente ya se encuentra registrado con esos datos o correo electrónico", paciente: pacienteExiste });
    }

    const identificadorPaciente = crypto.randomBytes(6).toString("hex");

    const nuevoPaciente = await Paciente.create({
      nombres,
      apellidoPaterno,
      apellidoMaterno: apellidoMaterno || "",
      edad,
      telefono,
      email: cleanEmail,
      area,
      identificadorPaciente,
      esNuevo: true,
      fechaRegistro: new Date(),
      clientId: req.user.clientId
    });

    let suscripcionCreada = null;

    // Asignación de plan o costo del catálogo si se proporcionó
    if (planId) {
      const plan = await PlanCosto.findOne({
        _id: planId,
        clientId: req.user.clientId
      });

      if (plan) {
        const numMontoPagado = estadoPago === "pagado" ? plan.costo : (Number(montoPagado) || 0);
        const saldoPend = Math.max(0, plan.costo - numMontoPagado);
        const finalEstadoPago = saldoPend === 0 ? "pagado" : (numMontoPagado > 0 ? "parcial" : "pendiente");

        suscripcionCreada = await SuscripcionPaciente.create({
          clientId: req.user.clientId,
          pacienteId: nuevoPaciente._id,
          identificadorPaciente: nuevoPaciente.identificadorPaciente,
          pacienteNombre: `${nuevoPaciente.nombres} ${nuevoPaciente.apellidoPaterno} ${nuevoPaciente.apellidoMaterno || ""}`.trim(),
          pacienteTelefono: nuevoPaciente.telefono || "",
          planId: plan._id,
          planNombre: plan.nombre,
          tipoServicio: plan.tipo || "sesion",
          area: plan.area || nuevoPaciente.area || "general",
          costoTotal: plan.costo,
          montoPagado: numMontoPagado,
          saldoPendiente: saldoPend,
          estadoPago: finalEstadoPago,
          metodoPago: metodoPago || "efectivo",
          sesionesTotales: plan.sesiones || 1,
          sesionesUsadas: 0,
          sesionesRestantes: plan.sesiones || 1,
          estado: "activo",
          fechaInicio: new Date(),
          historialPagos: numMontoPagado > 0 ? [{
            fecha: new Date(),
            monto: numMontoPagado,
            metodoPago: metodoPago || "efectivo",
            nota: "Pago registrado al dar de alta al paciente"
          }] : []
        });

        // Si se pagó de inmediato, registrar ingreso en MovimientoCaja
        if (numMontoPagado > 0) {
          await MovimientoCaja.create({
            clientId: req.user.clientId,
            tipo: "ingreso",
            categoria: plan.tipo === "paquete" ? "paquete" : "consulta",
            monto: numMontoPagado,
            metodoPago: metodoPago || "efectivo",
            concepto: `Pago de ${plan.nombre}`,
            identificadorPaciente: nuevoPaciente.identificadorPaciente,
            pacienteNombre: `${nuevoPaciente.nombres} ${nuevoPaciente.apellidoPaterno}`.trim(),
            suscripcionId: suscripcionCreada._id,
            sesionDescontada: false,
            usuarioId: req.user._id || req.user.id,
            usuarioNombre: req.user.username || req.user.name || "Usuario",
            area: nuevoPaciente.area,
            fecha: new Date(),
            notas: "Pago inicial al registrar paciente"
          });
        } else {
          // Generar notificación de cobro pendiente urgente
          const areaNotif = nuevoPaciente.area === "nutriologa" || nuevoPaciente.area === "nutricion" ? "nutriologa" : "fisioterapeuta";
          await Notification.create({
            title: "Cobro de Paquete Pendiente",
            description: `El nuevo paciente ${nuevoPaciente.nombres} ${nuevoPaciente.apellidoPaterno} fue registrado con el plan ${plan.nombre} por $${saldoPend} MXN pendiente de cobro.`,
            area: areaNotif,
            type: "pending_payment",
            identificadorPaciente: nuevoPaciente.identificadorPaciente,
            clientId: req.user.clientId
          });
        }
      }
    }

    res.status(201).json({
      message: "Paciente registrado correctamente",
      paciente: nuevoPaciente,
      suscripcion: suscripcionCreada
    });
  } catch (err) {
    console.error("Error al crear paciente:", err);
    res.status(500).json({ message: "Error al registrar el paciente", error: err.message });
  }
};

export const eliminarPaciente = async (req, res) => {
  console.log("- Eliminando paciente...");
  try {
    const { id } = req.params;

    // 1. Buscar al paciente
    const paciente = await Paciente.findOne({ identificadorPaciente: id, clientId: req.user.clientId });
    if (!paciente) {
      return res.status(404).json({ message: "Paciente no encontrado" });
    }

    // 2. Eliminar paciente
    await Paciente.deleteOne({ identificadorPaciente: id, clientId: req.user.clientId });

    // 3. Eliminar registros relacionados (Cascade Delete)
    await Cita.deleteMany({ identificadorPaciente: id, clientId: req.user.clientId });
    await HistorialPacientes.deleteMany({ identificadorPaciente: id, clientId: req.user.clientId });
    await Nota.deleteMany({ identificadorPaciente: id, clientId: req.user.clientId });
    await PlanTratamiento.deleteMany({ identificadorPaciente: id, clientId: req.user.clientId });

    res.json({ message: "Paciente y todos sus registros relacionados fueron eliminados correctamente" });
  } catch (err) {
    console.error("Error al eliminar paciente:", err);
    res.status(500).json({ message: "Error al eliminar paciente", error: err.message });
  }
};

export const obtenerPacientePorId = async (req, res) => {
  console.log("- Obteniendo paciente por ID:", req.params.id);
  try {
    const { id } = req.params;
    const isObjectId = mongoose.Types.ObjectId.isValid(id);

    const matchConditions = [
      { identificadorPaciente: id },
      ...(isObjectId ? [{ _id: id }] : [])
    ];

    let filter = {};
    if (req.user.role === 'superadmin') {
      filter = { $or: matchConditions };
    } else {
      filter = {
        clientId: req.user.clientId,
        $or: matchConditions
      };
    }

    const paciente = await Paciente.findOne(filter);
    if (!paciente) {
      return res.status(404).json({ message: "Paciente no encontrado" });
    }
    res.json(paciente);
  } catch (err) {
    console.error("Error al obtener paciente por ID:", err);
    res.status(500).json({ message: "Error al obtener paciente" });
  }
};


export const actualizarPaciente = async (req, res) => {
  console.log("- Actualizando datos del paciente:", req.params.id);
  try {
    const { id } = req.params;
    const { nombres, apellidos, apellidoPaterno, apellidoMaterno, edad, telefono, email } = req.body;

    const isObjectId = mongoose.Types.ObjectId.isValid(id);
    const matchConditions = [
      { identificadorPaciente: id },
      ...(isObjectId ? [{ _id: id }] : [])
    ];

    const filter =
      req.user.role === "superadmin"
        ? { $or: matchConditions }
        : { clientId: req.user.clientId, $or: matchConditions };

    const paciente = await Paciente.findOne(filter);
    if (!paciente) {
      return res.status(404).json({ message: "Paciente no encontrado" });
    }

    const updateFields = {};
    if (typeof nombres === "string" && nombres.trim() !== "") {
      updateFields.nombres = nombres.trim();
    }

    if (typeof apellidos === "string" && apellidos.trim() !== "") {
      const cleanApellidos = apellidos.trim().replace(/\s+/g, " ");
      const parts = cleanApellidos.split(" ");
      updateFields.apellidoPaterno = (apellidoPaterno && String(apellidoPaterno).trim()) || parts[0] || "";
      updateFields.apellidoMaterno =
        apellidoMaterno !== undefined ? String(apellidoMaterno).trim() : parts.slice(1).join(" ") || "";
      updateFields.apellidos = cleanApellidos;
    } else if (typeof apellidoPaterno === "string" && apellidoPaterno.trim() !== "") {
      updateFields.apellidoPaterno = apellidoPaterno.trim();
      if (typeof apellidoMaterno === "string") {
        updateFields.apellidoMaterno = apellidoMaterno.trim();
      }
      updateFields.apellidos = `${updateFields.apellidoPaterno} ${updateFields.apellidoMaterno || ""}`.trim();
    }

    if (edad !== undefined && edad !== null && String(edad).trim() !== "") {
      const numEdad = Number(edad);
      if (!isNaN(numEdad)) {
        updateFields.edad = numEdad;
      }
    }

    if (typeof telefono === "string" && telefono.trim() !== "") {
      updateFields.telefono = telefono.trim();
    }

    if (typeof email === "string") {
      updateFields.email = email.trim().toLowerCase();
    }

    Object.assign(paciente, updateFields);
    await paciente.save();

    // Sincronizar también en las citas asociadas a este paciente
    if (Object.keys(updateFields).length > 0 && paciente.identificadorPaciente) {
      const citaFilter =
        req.user.role === "superadmin"
          ? { identificadorPaciente: paciente.identificadorPaciente }
          : { identificadorPaciente: paciente.identificadorPaciente, clientId: req.user.clientId };

      await Cita.updateMany(citaFilter, { $set: updateFields });
    }

    res.json({ ok: true, message: "Paciente actualizado correctamente", paciente });
  } catch (err) {
    console.error("Error al actualizar paciente:", err);
    res.status(500).json({ message: "Error al actualizar paciente", error: err.message });
  }
};
