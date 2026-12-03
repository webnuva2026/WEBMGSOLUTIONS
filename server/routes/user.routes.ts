import { Router } from 'express';
import {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  toggleUserStatus,
  resetUserPassword,
  unlockUser,
  gestionarRenovacionUsuario,
  getCompany,
  getBranches,
  getRoles,
  createRole,
  updateRole,
  toggleRoleStatus,
  deleteRole,
  getPermisos,
  getPresencia,
  setPresencia,
} from '../controllers/user.controller';
import { authenticateToken, requirePermission } from '../middlewares/auth';

const router = Router();

// ─── USUARIOS (protegidas por permiso de módulo 'usuarios', además de ADMIN y SUPERADMIN) ───
router.get('/usuarios', authenticateToken, getUsers);
router.get('/usuarios/:id', authenticateToken, getUserById);
router.post('/usuarios', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), createUser);
router.put('/usuarios/:id', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), updateUser);
router.delete('/usuarios/:id', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), deleteUser);
router.patch('/usuarios/:id/estado', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), toggleUserStatus);
router.patch('/usuarios/:id/reset-password', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), resetUserPassword);
router.patch('/usuarios/:id/desbloquear', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), unlockUser);
router.put('/usuarios/:id/renovacion', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), gestionarRenovacionUsuario);

// ─── EMPRESA (protegidas, lectura para todos, escritura solo ADMIN y SUPERADMIN) ───
router.get('/empresa', authenticateToken, getCompany);

// ─── SUCURSALES (protegidas, lectura para todos) ───
router.get('/sucursales', authenticateToken, getBranches);

// ─── ROLES Y PERMISOS ───
router.get('/roles', authenticateToken, getRoles);
router.post('/roles', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), createRole);
router.put('/roles/:id', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), updateRole);
router.patch('/roles/:id/estado', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), toggleRoleStatus);
router.delete('/roles/:id', authenticateToken, requirePermission('usuarios', 'ADMIN', 'SUPERADMIN'), deleteRole);
router.get('/permisos', authenticateToken, getPermisos);
router.get('/presencia', authenticateToken, getPresencia);
router.put('/presencia', authenticateToken, setPresencia);

export default router;
