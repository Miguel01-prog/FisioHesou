import mongoose from "mongoose";

const consumoSchema = new mongoose.Schema({
  fecha: { type: Date, default: Date.now },
  sesionesDescontadas: { type: Number, default: 1 },
  nota: { type: String, default: "" },
  registradoPor: { type: String, default: "" }
});

const pagoSchema = new mongoose.Schema({
  fecha: { type: Date, default: Date.now },
  monto: { type: Number, required: true },
  metodoPago: { type: String, enum: ["efectivo", "transferencia", "tarjeta", "otro"], default: "efectivo" },
  nota: { type: String, default: "" },
  facturado: { type: Boolean, default: false },
  facturaId: { type: mongoose.Schema.Types.ObjectId, ref: "Factura", default: null },
  facturaFolio: { type: String, default: "", trim: true },
  fechaFacturacion: { type: Date, default: null }
});

const suscripcionPacienteSchema = new mongoose.Schema(
  {
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
      index: true
    },
    pacienteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Paciente",
      required: true
    },
    identificadorPaciente: {
      type: String,
      required: true,
      index: true
    },
    pacienteNombre: {
      type: String,
      required: true,
      trim: true
    },
    pacienteTelefono: {
      type: String,
      default: ""
    },
    planId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PlanCosto",
      required: true
    },
    planNombre: {
      type: String,
      required: true,
      trim: true
    },
    tipoServicio: {
      type: String,
      enum: ["sesion", "paquete", "suscripcion", "tratamiento", "consulta"],
      default: "sesion"
    },
    area: {
      type: String,
      enum: ["general", "fisioterapia", "fisioterapeuta", "nutriologa", "nutricion"],
      default: "general"
    },
    costoTotal: {
      type: Number,
      required: true,
      min: [0, "El costo total no puede ser negativo"]
    },
    montoPagado: {
      type: Number,
      default: 0,
      min: [0, "El monto pagado no puede ser negativo"]
    },
    saldoPendiente: {
      type: Number,
      default: 0
    },
    estadoPago: {
      type: String,
      enum: ["pagado", "parcial", "pendiente"],
      default: "pendiente"
    },
    metodoPago: {
      type: String,
      enum: ["efectivo", "transferencia", "tarjeta", "otro"],
      default: "efectivo"
    },
    sesionesTotales: {
      type: Number,
      required: true,
      min: [1, "Debe ser al menos 1 sesión"]
    },
    sesionesUsadas: {
      type: Number,
      default: 0,
      min: [0, "Las sesiones usadas no pueden ser negativas"]
    },
    sesionesRestantes: {
      type: Number,
      required: true,
      min: [0, "Las sesiones restantes no pueden ser negativas"]
    },
    estado: {
      type: String,
      enum: ["activo", "completado", "cancelado"],
      default: "activo"
    },
    fechaInicio: {
      type: Date,
      default: Date.now
    },
    fechaVencimiento: {
      type: Date,
      default: null
    },
    historialConsumo: [consumoSchema],
    historialPagos: [pagoSchema],
    notas: {
      type: String,
      trim: true,
      default: ""
    }
  },
  {
    timestamps: true
  }
);

suscripcionPacienteSchema.pre("save", function (next) {
  // Calcular saldo pendiente automáticamente
  this.saldoPendiente = Math.max(0, (this.costoTotal || 0) - (this.montoPagado || 0));

  // Ajustar estado de pago si no fue forzado
  if (this.saldoPendiente === 0 && (this.costoTotal || 0) > 0) {
    this.estadoPago = "pagado";
  } else if ((this.montoPagado || 0) > 0 && this.saldoPendiente > 0) {
    this.estadoPago = "parcial";
  } else if ((this.montoPagado || 0) === 0) {
    this.estadoPago = "pendiente";
  }

  // Ajustar estado según sesiones
  if (this.sesionesRestantes <= 0 && this.estado === "activo") {
    this.estado = "completado";
  }

  next();
});

export default mongoose.model("SuscripcionPaciente", suscripcionPacienteSchema);

