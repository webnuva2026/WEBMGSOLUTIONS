import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth';
import { getResumenReportes } from '../controllers/report.controller';

const router = Router();

// Reporte consolidado gerencial (Ventas, Préstamos/Traslados y Pedidos a Proveedores por Sede)
router.get('/reportes/resumen', authenticateToken, getResumenReportes);

export default router;
