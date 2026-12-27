import mongoose from "mongoose";

const conceptoFacturaSchema = new mongoose.Schema(
  {
    itemKey: { type: String, required: true },
    origen: {
      type: String,
      enum: ["movimiento_caja", "suscripcion", "manual"],
      required: true
    },
    origenId: { type: mongoose.Schema.Types.ObjectId, default: null },
    subPagoId: { type: mongoose.Schema.Types.ObjectId, default: null },
    fecha: { type: Date, default: Date.now },
    concepto: { type: String, required: true, trim: true },
    categoria: { type: String, default: "consulta" },
    metodoPago: { type: String, default: "efectivo" },
    monto: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const facturaSchema = new mongoose.Schema(
  {
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
      index: true
    },
    folio: {
      type: String,
      required: true,
      trim: true
    },
    folioFiscal: {
      type: String,
      default: "",
      trim: true
    },
    pacienteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Paciente",
      default: null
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
    datosFiscales: {
      rfc: { type: String, default: "", trim: true, uppercase: true },
      razonSocial: { type: String, default: "", trim: true },
      regimenFiscal: { type: String, default: "", trim: true },
      codigoPostal: { type: String, default: "", trim: true },
      usoCfdi: { type: String, default: "D01", trim: true },
      correoFacturacion: { type: String, default: "", trim: true, lowercase: true }
    },
    conceptos: {
      type: [conceptoFacturaSchema],
      default: []
    },
    formaPagoPrincipal: {
      type: String,
      default: "efectivo"
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    iva: {
      type: Number,
      default: 0,
      min: 0
    },
    exentoIva: {
      type: Boolean,
      default: true
    },
    total: {
      type: Number,
      required: true,
      min: 0
    },
    estado: {
      type: String,
      enum: ["facturada", "cancelada"],
      default: "facturada"
    },
    notas: {
      type: String,
      default: "",
      trim: true
    },
    periodoDesde: {
      type: String,
      default: "",
      trim: true
    },
    periodoHasta: {
      type: String,
      default: "",
      trim: true
    },
    archivoZip: {
      url: { type: String, default: "" },
      filename: { type: String, default: "" },
      nombreOriginal: { type: String, default: "" },
      tamano: { type: Number, default: 0 },
      fechaSubida: { type: Date, default: null },
      subidoPor: { type: String, default: "" }
    },
    usuarioId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    usuarioNombre: {
      type: String,
      default: ""
    },
    fechaEmision: {
      type: Date,
      default: Date.now,
      index: true
    },
    fechaCancelacion: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

export default mongoose.model("Factura", facturaSchema);
