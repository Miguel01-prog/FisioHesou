import PlanCosto from "../models/plaes-costos.models.js";
import SuscripcionPaciente from "../models/suscripcion-paciente.model.js";
import Notification from "../models/notification.model.js";

// Obtener todos los planes y costos de la clínica
export const obtenerPlanesCostos = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { area, activo, tipo } = req.query;

    const filtro = { clientId };

    if (area && area !== "todos") {
      filtro.$or = [
        { area },
        { area: "general" }
      ];
    }

    if (activo !== undefined && activo !== "todos") {
      filtro.activo = activo === "true" || activo === true;
    }

    if (tipo && tipo !== "todos") {
      filtro.tipo = tipo;
    }

    const planes = await PlanCosto.find(filtro).sort({ activo: -1, createdAt: -1 });

    res.status(200).json({
      ok: true,
      planes,
      total: planes.length
    });
  } catch (error) {
    console.error("Error al obtener planes y costos:", error);
    res.status(500).json({
      ok: false,
      message: "Error al obtener planes y costos",
      error: error.message
    });
  }
};

// Obtener un plan específico por ID
export const obtenerPlanCostoPorId = async (req, res) => {
  try {
    const { id } = req.params;
    const clientId = req.user.clientId;

    const plan = await PlanCosto.findOne({ _id: id, clientId });
    if (!plan) {
      return res.status(404).json({ ok: false, message: "Plan o costo no encontrado" });
    }

    res.status(200).json({ ok: true, plan });
  } catch (error) {
    console.error("Error al obtener plan por ID:", error);
    res.status(500).json({
      ok: false,
      message: "Error al obtener el plan",
      error: error.message
    });
  }
};

// Crear un nuevo plan o costo
export const crearPlanCosto = async (req, res) => {
  try {
    const clientId = req.user.clientId;
    const { nombre, descripcion, costo, sesiones, tipo, area, activo } = req.body;

    if (!nombre || nombre.trim().length === 0) {
      return res.status(400).json({ ok: false, message: "El nombre del plan o servicio es obligatorio" });
    }

    if (costo === undefined || costo === null || isNaN(Number(costo))) {
      return res.status(400).json({ ok: false, message: "El costo o precio debe ser un número válido" });
    }

    const nuevoPlan = new PlanCosto({
      clientId,
      nombre: nombre.trim(),
      descripcion: (descripcion || "").trim(),
      costo: Math.max(0, Number(costo)),
      sesiones: sesiones ? Math.max(1, parseInt(sesiones, 10)) : 1,
      tipo: tipo || "sesion",
      area: area || "general",
      activo: activo !== undefined ? Boolean(activo) : true
    });

    const guardado = await nuevoPlan.save();

    res.status(201).json({
      ok: true,
      message: "Plan o costo creado exitosamente",
      plan: guardado
    });
  } catch (error) {
    console.error("Error al crear plan o costo:", error);
    res.status(500).json({
      ok: false,
      message: "Error al crear el plan o costo",
      error: error.message
    });
  }
};

// Actualizar un plan o costo existente
export const actualizarPlanCosto = async (req, res) => {
  try {
    const { id } = req.params;
    const clientId = req.user.clientId;
    const { nombre, descripcion, costo, sesiones, tipo, area, activo } = req.body;

    const plan = await PlanCosto.findOne({ _id: id, clientId });
    if (!plan) {
      return res.status(404).json({ ok: false, message: "Plan o costo no encontrado" });
    }

    const nombreAnterior = plan.nombre;
    const costoAnterior = plan.costo;

    if (nombre !== undefined) plan.nombre = nombre.trim();
    if (descripcion !== undefined) plan.descripcion = descripcion.trim();
    if (costo !== undefined) plan.costo = Math.max(0, Number(costo));
    if (sesiones !== undefined) plan.sesiones = Math.max(1, parseInt(sesiones, 10));
    if (tipo !== undefined) plan.tipo = tipo;
    if (area !== undefined) plan.area = area;
    if (activo !== undefined) plan.activo = Boolean(activo);

    const actualizado = await plan.save();

    const nuevoNombre = plan.nombre;
    const nuevoCosto = plan.costo;
    const nuevasSesiones = plan.sesiones;

    // Sincronizar automáticamente en las suscripciones y cobros de los pacientes asociados
    const filtroSuscripciones = {
      clientId,
      $or: [{ planId: plan._id }, { planNombre: nombreAnterior }, { planNombre: nuevoNombre }]
    };

    const suscripcionesAfectadas = await SuscripcionPaciente.find(filtroSuscripciones);

    for (const sub of suscripcionesAfectadas) {
      let modificado = false;

      // 1. Sincronizar ID, nombre y tipo si cambiaron
      if (String(sub.planId) !== String(plan._id)) {
        sub.planId = plan._id;
        modificado = true;
      }
      if (sub.planNombre !== nuevoNombre) {
        sub.planNombre = nuevoNombre;
        modificado = true;
      }
      if (tipo && sub.tipoServicio !== tipo) {
        sub.tipoServicio = tipo;
        modificado = true;
      }

      // 2. Sincronizar costo automáticamente si cambió
      if (costo !== undefined && sub.costoTotal !== nuevoCosto) {
        const costoViejo = sub.costoTotal;
        sub.costoTotal = nuevoCosto;

        if (sub.estadoPago === "pagado") {
          // Si ya estaba pagado al costo anterior, ajustar el monto pagado al nuevo costo
          if (sub.montoPagado === costoViejo || sub.saldoPendiente === 0) {
            sub.montoPagado = nuevoCosto;
            sub.saldoPendiente = 0;
          } else {
            sub.saldoPendiente = Math.max(0, nuevoCosto - (sub.montoPagado || 0));
            if (sub.saldoPendiente > 0) sub.estadoPago = "parcial";
          }
        } else if (sub.estadoPago === "pendiente") {
          sub.montoPagado = 0;
          sub.saldoPendiente = nuevoCosto;
        } else if (sub.estadoPago === "parcial") {
          sub.saldoPendiente = Math.max(0, nuevoCosto - (sub.montoPagado || 0));
          if (sub.saldoPendiente <= 0) {
            sub.estadoPago = "pagado";
            sub.saldoPendiente = 0;
          }
        }
        modificado = true;
      }

      // 3. Sincronizar sesiones en paquetes si cambiaron las sesiones configuradas
      if (sesiones !== undefined && plan.tipo === "paquete" && sub.tipoServicio === "paquete") {
        if (sub.sesionesTotales !== nuevasSesiones) {
          sub.sesionesTotales = nuevasSesiones;
          sub.sesionesRestantes = Math.max(0, nuevasSesiones - (sub.sesionesUsadas || 0));
          modificado = true;
        }
      }

      if (modificado) {
        await sub.save();
      }
    }

    res.status(200).json({
      ok: true,
      message: "Plan o costo actualizado correctamente",
      plan: actualizado
    });
  } catch (error) {
    console.error("Error al actualizar plan o costo:", error);
    res.status(500).json({
      ok: false,
      message: "Error al actualizar el plan o costo",
      error: error.message
    });
  }
};

// Alternar estado activo/inactivo
export const toggleEstadoPlanCosto = async (req, res) => {
  try {
    const { id } = req.params;
    const clientId = req.user.clientId;

    const plan = await PlanCosto.findOne({ _id: id, clientId });
    if (!plan) {
      return res.status(404).json({ ok: false, message: "Plan o costo no encontrado" });
    }

    plan.activo = !plan.activo;
    await plan.save();

    res.status(200).json({
      ok: true,
      message: `Plan ${plan.activo ? "activado" : "desactivado"} correctamente`,
      plan
    });
  } catch (error) {
    console.error("Error al cambiar estado de plan:", error);
    res.status(500).json({
      ok: false,
      message: "Error al cambiar estado del plan",
      error: error.message
    });
  }
};

// Eliminar un plan o costo
export const eliminarPlanCosto = async (req, res) => {
  try {
    const { id } = req.params;
    const clientId = req.user.clientId;

    const plan = await PlanCosto.findOneAndDelete({ _id: id, clientId });
    if (!plan) {
      return res.status(404).json({ ok: false, message: "Plan o costo no encontrado" });
    }

    // Verificar si había pacientes asignados a este plan
    const pacientesAfectados = await SuscripcionPaciente.find({
      clientId,
      $or: [{ planId: plan._id }, { planNombre: plan.nombre }]
    });

    if (pacientesAfectados.length > 0) {
      try {
        await Notification.create({
          title: "Reasignación de Plan Requerida",
          description: `El servicio "${plan.nombre}" fue eliminado. Hay ${pacientesAfectados.length} paciente(s) que requieren ser reasignados a un nuevo plan en Finanzas.`,
          area: plan.area || req.user.role || "fisioterapeuta",
          type: "warning",
          clientId
        });
      } catch (notifErr) {
        console.error("Error al crear notificación de reasignación:", notifErr);
      }
    }

    res.status(200).json({
      ok: true,
      message: "Plan o costo eliminado correctamente",
      pacientesAfectados: pacientesAfectados.length
    });
  } catch (error) {
    console.error("Error al eliminar plan o costo:", error);
    res.status(500).json({
      ok: false,
      message: "Error al eliminar el plan o costo",
      error: error.message
    });
  }
};

