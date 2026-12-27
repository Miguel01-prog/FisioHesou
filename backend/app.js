import express from "express";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import cors from "cors";
import mongoSanitize from "express-mongo-sanitize";

import authRoutes from "./routes/auth.routes.js";
import citasRoutes from "./routes/citas.routes.js";
import horariosRoutes from "./routes/horarios.routes.js";
import pacientesRoutes from "./routes/pacientes.router.js";
import notasRoutes from "./routes/notas.route.js";
import historialNotasRoutes from "./routes/historial-notas.route.js";
import configuracionRoutes from "./routes/configuracion.routes.js";
import ejerciciosRoutes from "./routes/ejercicios.routes.js";
import planesRoutes from "./routes/planes.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import clientRoutes from "./routes/client.routes.js";
import moduleRoutes from "./routes/module.routes.js";
import expedienteArchivosRoutes from "./routes/expediente-archivo.routes.js";
import costosPlanesRoutes from "./routes/costos-planes.routes.js";
import suscripcionesRoutes from "./routes/suscripciones.routes.js";
import movimientosCajaRoutes from "./routes/movimientos-caja.routes.js";
import facturacionRoutes from "./routes/facturacion.routes.js";
import path from "path";

const app = express();

import helmet from "helmet";
import rateLimit from "express-rate-limit";

if (process.env.NODE_ENV === "production") {
  app.use(helmet({
    crossOriginResourcePolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false
  }));
} else {
  // Relaxed development security to allow cross-origin assets, iframes and images
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: false,
    crossOriginEmbedderPolicy: false,
    frameguard: false
  }));
}

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === "production" ? 100 : 20000, // Safe high limit in development to avoid blockages
  message: "Demasiadas solicitudes desde esta IP, por favor intente de nuevo después de 15 minutos"
});
app.use(limiter);

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "http://127.0.0.1:5175",
  "http://127.0.0.1:3000",
  "https://fisio-hesou.vercel.app"
];

if (process.env.FRONTEND_URL) {
  const envOrigins = process.env.FRONTEND_URL.split(",").map(o => o.trim()).filter(Boolean);
  allowedOrigins.push(...envOrigins);
}

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);

    if (allowedOrigins.indexOf(origin) !== -1) {
      return callback(null, true);
    }

    callback(new Error("No permitido por la política de CORS de la aplicación"));
  },
  credentials: true
}));

app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use((req, res, next) => {
  if (req.body) mongoSanitize.sanitize(req.body);
  if (req.params) mongoSanitize.sanitize(req.params);
  if (req.query) mongoSanitize.sanitize(req.query);
  next();
});
app.use(cookieParser());

// Bloquear acceso estático público a cualquier archivo fiscal (.zip) que pudiera existir en /uploads/facturas
app.use("/uploads/facturas", (req, res) => {
  return res.status(403).json({ ok: false, message: "Acceso restringido. Usa el endpoint autenticado de facturación." });
});

// Servir archivos estáticos para las imágenes y documentos PDF
app.use(
  "/uploads",
  (req, res, next) => {
    res.removeHeader("X-Frame-Options");
    const reqOrigin = req.headers.origin;
    if (reqOrigin && allowedOrigins.includes(reqOrigin)) {
      res.setHeader("Access-Control-Allow-Origin", reqOrigin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    next();
  },
  express.static(path.join(process.cwd(), "uploads"))
);

app.use("/api/auth", authRoutes);
app.use("/api/citas", citasRoutes);
app.use("/api/horarios", horariosRoutes);
app.use("/api/pacientes", pacientesRoutes);
app.use("/api/notas", notasRoutes);
app.use("/api/historial-notas", historialNotasRoutes);
app.use("/api/configuracion", configuracionRoutes);
app.use("/api/ejercicios", ejerciciosRoutes);
app.use("/api/planes", planesRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/clients", clientRoutes);
app.use("/api/modules", moduleRoutes);
app.use("/api/costos-planes", costosPlanesRoutes);
app.use("/api/suscripciones-pacientes", suscripcionesRoutes);
app.use("/api/movimientos-caja", movimientosCajaRoutes);
app.use("/api/facturacion", facturacionRoutes);
app.use("/api/expediente-archivos", expedienteArchivosRoutes);

export default app;
