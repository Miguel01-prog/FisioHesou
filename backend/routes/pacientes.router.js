import express from 'express';
import {
  obtenerTodosPacientes,
  obtenerPacientesSinNota,
  crearPaciente,
  eliminarPaciente,
  obtenerPacientePorId,
  actualizarPaciente
} from '../controllers/pacientes.controller.js';
import { verifyToken, checkRole } from '../libs/auth.middleware.js';

const router = express.Router();

router.use(verifyToken);

router.get('/', checkRole('fisioterapeuta', 'recepcionista', 'administrador', 'superadmin'), obtenerTodosPacientes);
router.get('/sin-nota', checkRole('fisioterapeuta', 'administrador', 'superadmin'), obtenerPacientesSinNota);
router.get('/:id', checkRole('fisioterapeuta', 'recepcionista', 'administrador', 'superadmin'), obtenerPacientePorId);
router.post('/', checkRole('fisioterapeuta', 'recepcionista', 'administrador', 'superadmin'), crearPaciente);
router.put('/:id', checkRole('fisioterapeuta', 'recepcionista', 'administrador', 'superadmin'), actualizarPaciente);
router.delete('/:id', checkRole('fisioterapeuta', 'administrador', 'superadmin'), eliminarPaciente);

export default router;
