import express from "express";
import {
  obtenerSuscripciones,
  crearSuscripciones,
  actualizarSuscripcion,
  consumirSesion,
  revertirSesion,
  registrarAbono,
  eliminarSuscripcion,
  toggleEstadoPago,
  reasignarPlanSuscripcion,
  obtenerEstadoSesionPaciente
} from "../controllers/suscripciones.controller.js";
import { verifyToken, checkRole } from "../libs/auth.middleware.js";

const router = express.Router();

router.use(verifyToken, checkRole("fisioterapeuta", "recepcionista", "administrador", "superadmin"));

router.get("/paciente/:identificadorPaciente/estado-sesion", obtenerEstadoSesionPaciente);
router.get("/", obtenerSuscripciones);
router.post("/", crearSuscripciones);
router.put("/:id", actualizarSuscripcion);
router.patch("/:id/consumir-sesion", consumirSesion);
router.patch("/:id/revertir-sesion", revertirSesion);
router.patch("/:id/toggle-pago", toggleEstadoPago);
router.patch("/:id/reasignar", reasignarPlanSuscripcion);
router.post("/:id/pagos", registrarAbono);
router.delete("/:id", eliminarSuscripcion);

export default router;

