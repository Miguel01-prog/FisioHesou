import mongoose from "mongoose";

const facturaArchivoSchema = new mongoose.Schema(
  {
    clientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Client",
      required: true,
      index: true
    },
    facturaId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Factura",
      required: true,
      unique: true,
      index: true
    },
    nombreOriginal: {
      type: String,
      required: true,
      trim: true
    },
    mimetype: {
      type: String,
      default: "application/zip"
    },
    tamano: {
      type: Number,
      default: 0
    },
    data: {
      type: Buffer,
      required: true
    },
    subidoPor: {
      type: String,
      default: ""
    }
  },
  {
    timestamps: true
  }
);

export default mongoose.model("FacturaArchivo", facturaArchivoSchema);
