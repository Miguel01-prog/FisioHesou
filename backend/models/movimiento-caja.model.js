import mongoose from "mongoose";

const movimientoCajaSchema = new mongoose.Schema(
  {
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
      index: true
    },
    tipo: {
      type: String,
      enum: ["ingreso", "egreso"],
      default: "ingreso"
    },
    categoria: {
      type: String,
      enum: ["consulta", "paquete", "gasto", "ajuste", "otro"],
      default: "consulta"
    },
    monto: {
      type: Number,
      required: true,
      min: 0,
      default: 0
    },
    metodoPago: {
      type: String,
      enum: ["efectivo", "tarjeta", "transferencia", "sesion_paquete", "otro"],
      default: "efectivo"
    },
    concepto: {
      type: String,
      required: [true, "El concepto del movimiento es obligatorio"],
      trim: true
    },
    pacienteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Paciente"
    },
    identificadorPaciente: {
      type: String,
      trim: true
    },
    pacienteNombre: {
      type: String,
      trim: true,
      default: ""
    },
    citaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Cita"
    },
    suscripcionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SuscripcionPaciente"
    },
    sesionDescontada: {
      type: Boolean,
      default: false
    },
    usuarioId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    usuarioNombre: {
      type: String,
      default: ""
    },
    area: {
      type: String,
      default: "fisioterapia"
    },
    fecha: {
      type: Date,
      default: Date.now,
      index: true
    },
    notas: {
      type: String,
      default: "",
      trim: true
    },
    facturado: {
      type: Boolean,
      default: false,
      index: true
    },
    facturaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Factura",
      default: null
    },
    facturaFolio: {
      type: String,
      default: "",
      trim: true
    },
    fechaFacturacion: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

export default mongoose.model("MovimientoCaja", movimientoCajaSchema);
