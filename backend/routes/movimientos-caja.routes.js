import express from "express";
import {
  obtenerMovimientosCaja,
  crearMovimientoCaja,
  completarSesionConCobro,
  eliminarMovimientoCaja
} from "../controllers/movimientos-caja.controller.js";
import { verifyToken, checkRole } from "../libs/auth.middleware.js";

const router = express.Router();

router.use(verifyToken, checkRole("fisioterapeuta", "recepcionista", "administrador", "superadmin"));

router.get("/", obtenerMovimientosCaja);
router.post("/", crearMovimientoCaja);
router.post("/completar-sesion", completarSesionConCobro);
router.delete("/:id", eliminarMovimientoCaja);

export default router;
