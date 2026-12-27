import express from "express";
import multer from "multer";
import path from "path";
import { verifyToken, checkRole } from "../libs/auth.middleware.js";
import {
  obtenerDatosFacturacionPaciente,
  guardarDatosFacturacionPaciente,
  obtenerServiciosFacturablesPaciente,
  crearRegistroFactura,
  obtenerFacturas,
  cancelarRegistroFactura,
  subirArchivoZipFactura,
  descargarArchivoZipFactura,
  eliminarArchivoZipFactura
} from "../controllers/facturacion.controller.js";

const router = express.Router();

router.use(verifyToken, checkRole("fisioterapeuta", "recepcionista", "administrador", "superadmin"));

// Almacenamiento en memoria para persistir el binario en MongoDB (compatible con disco efímero de Render)
const uploadZip = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB máx (bajo el límite BSON de 16 MB de MongoDB)
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    const allowedMimes = [
      "application/zip",
      "application/x-zip-compressed",
      "multipart/x-zip",
      "application/octet-stream"
    ];
    if (ext === ".zip" || allowedMimes.includes((file.mimetype || "").toLowerCase())) {
      return cb(null, true);
    }
    return cb(new Error("Solo se permiten archivos en formato .zip"));
  }
});

const handleZipUploadMiddleware = (req, res, next) => {
  uploadZip.single("archivo")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ ok: false, message: err.message || "Error al procesar el archivo .zip" });
    }
    next();
  });
};

// Datos fiscales por paciente
router.get("/paciente/:identificadorPaciente/datos", obtenerDatosFacturacionPaciente);
router.put("/paciente/:identificadorPaciente/datos", guardarDatosFacturacionPaciente);

// Servicios / cobros pagados del paciente para facturar
router.get("/paciente/:identificadorPaciente/servicios", obtenerServiciosFacturablesPaciente);

// Registro e historial de facturas
router.get("/facturas", obtenerFacturas);
router.post("/facturas", crearRegistroFactura);
router.put("/facturas/:id/cancelar", cancelarRegistroFactura);

// Archivo .zip (PDF + XML) de cada factura (persistido en MongoDB)
router.post("/facturas/:id/archivo", handleZipUploadMiddleware, subirArchivoZipFactura);
router.get("/facturas/:id/archivo", descargarArchivoZipFactura);
router.delete("/facturas/:id/archivo", eliminarArchivoZipFactura);

export default router;
