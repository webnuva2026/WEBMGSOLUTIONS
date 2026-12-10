import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth';
import { getResumenReportes, exportarReportesExcel } from '../controllers/report.controller';

const router = Router();

// Reporte consolidado gerencial (Ventas, Préstamos/Traslados, Pedidos a Proveedores y Repuestos por Técnico)
router.get('/reportes/resumen', authenticateToken, getResumenReportes);

// Descarga de libro Excel nativo (.xlsx) profesional con 5 hojas estilizadas
router.get('/reportes/excel', authenticateToken, exportarReportesExcel);

export default router;
