import dotenv from 'dotenv';
import { pool } from '../config/db';
import { hashPassword } from './security';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

dotenv.config();

export const ALL_MODULES = [
  'ventas',
  'clientes',
  'panel-recepcion',
  'taller',
  'panel-almacen',
  'compras',
  'movimientos',
  'reportes',
  'catalogo',
  'usuarios',
  'sucursales',
];

const ACTIVE_MODULES_SET = new Set(ALL_MODULES);
const LEGACY_MODULE_MAP: Record<string, string | null> = {
  productos: 'panel-almacen',
  categorias: 'catalogo',
  marcas: 'catalogo',
  'config-empresa': 'sucursales',
  'repuestos-catalogo': null,
  caja: null,
  equipos: null,
};

function normalizeRoleModuleList(raw: unknown, rolCodigo: string): string[] {
  if (rolCodigo === 'SUPERADMIN' || rolCodigo === 'ADMIN') {
    return [...ALL_MODULES];
  }
  let parsed: string[] = [];
  if (Array.isArray(raw)) {
    parsed = raw.map(String);
  } else if (typeof raw === 'string') {
    try {
      const json = JSON.parse(raw);
      if (Array.isArray(json)) parsed = json.map(String);
    } catch {
      parsed = [];
    }
  }
  const normalized = new Set<string>();
  for (const item of parsed) {
    const mapped = item in LEGACY_MODULE_MAP ? LEGACY_MODULE_MAP[item] : item;
    if (mapped && ACTIVE_MODULES_SET.has(mapped)) {
      normalized.add(mapped);
    }
  }
  return Array.from(normalized);
}

/**
 * Normaliza una sola vez los códigos de módulos en `roles.modulos_predeterminados`
 * para alinearlos con los módulos activos del sistema.
 */
export async function normalizeRolesModules(): Promise<void> {
  const SEED_KEY = 'roles_modules_v3_2026_12';
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS _catalog_seeds (
        seed_key VARCHAR(100) PRIMARY KEY,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    const [doneRows] = await pool.query<RowDataPacket[]>(
      'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
      [SEED_KEY]
    );
    if (doneRows.length > 0) return;

    const [roleRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, codigo, modulos_predeterminados FROM roles'
    );
    for (const r of roleRows) {
      const normalized = normalizeRoleModuleList(r.modulos_predeterminados, String(r.codigo || ''));
      await pool.query(
        'UPDATE roles SET modulos_predeterminados = ? WHERE id = ?',
        [JSON.stringify(normalized), r.id]
      );
    }

    await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [SEED_KEY]);
    console.log(`✅ Módulos de ${roleRows.length} roles normalizados (seed ${SEED_KEY}).`);
  } catch (err) {
    console.error('⚠️ Error al normalizar módulos de roles:', err);
  }

  // Habilitar módulo 'reportes' automáticamente para todos los roles administrativos (SUPERADMIN / ADMIN / Administrador)
  const REPORTES_SEED_KEY = 'roles_add_reportes_v4_2026_12';
  try {
    const [repDone] = await pool.query<RowDataPacket[]>(
      'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
      [REPORTES_SEED_KEY]
    );
    if (repDone.length === 0) {
      const [adminRoles] = await pool.query<RowDataPacket[]>(
        `SELECT id, codigo, nombre, modulos_predeterminados FROM roles
         WHERE UPPER(codigo) LIKE '%ADMIN%' OR UPPER(nombre) LIKE '%ADMIN%'`
      );
      for (const r of adminRoles) {
        let mods: string[] = [];
        try {
          mods = Array.isArray(r.modulos_predeterminados)
            ? r.modulos_predeterminados.map(String)
            : JSON.parse(String(r.modulos_predeterminados || '[]'));
        } catch {
          mods = [];
        }
        if (!mods.includes('reportes')) {
          mods.push('reportes');
          await pool.query(
            'UPDATE roles SET modulos_predeterminados = ? WHERE id = ?',
            [JSON.stringify(mods), r.id]
          );
        }
      }
      await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [REPORTES_SEED_KEY]);
      console.log(`✅ Módulo 'reportes' habilitado en ${adminRoles.length} roles administrativos.`);
    }
  } catch (err) {
    console.error('⚠️ Error al habilitar reportes en roles admin:', err);
  }
}

export async function seedSuperAdmin(): Promise<void> {
  const superadminName = process.env.SUPERADMIN_NAME || 'JOSE MIGUEL ORLANDO OBLITAS JIMENEZ';
  const superadminUsername = (process.env.SUPERADMIN_USERNAME || 'MG-854136').trim();
  const superadminEmail = (process.env.SUPERADMIN_EMAIL || 'mgsolutionsg@gmail.com').trim().toLowerCase();
  const superadminPassword = process.env.SUPERADMIN_PASSWORD || 'CambiarEsto2026!';

  try {
    // 1. Verificar o crear el Rol SUPERADMIN
    let superadminRoleId: number;

    const [existingRoles] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM roles WHERE codigo = ? LIMIT 1',
      ['SUPERADMIN']
    );

    if (existingRoles.length > 0) {
      superadminRoleId = existingRoles[0].id;
    } else {
      console.log('📌 Creando rol del sistema SUPERADMIN...');
      const [roleResult] = await pool.query<ResultSetHeader>(
        `INSERT INTO roles (codigo, nombre, descripcion, modulos_predeterminados, es_sistema, estado_id)
         VALUES (?, ?, ?, ?, 1, 1)`,
        [
          'SUPERADMIN',
          'Super Administrador',
          'Acceso total, irrestricto y de supervisión general sobre todos los módulos y gestión de roles.',
          JSON.stringify(ALL_MODULES),
        ]
      );
      superadminRoleId = roleResult.insertId;

      // Asignar todos los permisos existentes al rol SUPERADMIN
      const [allPermisos] = await pool.query<RowDataPacket[]>('SELECT id FROM permisos');
      for (const p of allPermisos) {
        await pool.query(
          'INSERT IGNORE INTO rol_permisos (rol_id, permiso_id) VALUES (?, ?)',
          [superadminRoleId, p.id]
        );
      }
      console.log(`✅ Rol SUPERADMIN creado con ID: ${superadminRoleId}`);
    }

    // 2. Buscar cuenta oficial del dueño (mgsolutionsg@gmail.com / MG-854136) y cuenta ficticia anterior (superadmin@mgsolutions.pe)
    const [ownerRows] = await pool.query<RowDataPacket[]>(
      `SELECT id, username, email, rol_id
       FROM usuarios
       WHERE LOWER(email) = ? OR UPPER(username) = UPPER(?)
       ORDER BY id ASC
       LIMIT 1`,
      [superadminEmail, superadminUsername]
    );

    const [legacyRows] = await pool.query<RowDataPacket[]>(
      `SELECT id, username, email
       FROM usuarios
       WHERE LOWER(email) = 'superadmin@mgsolutions.pe' OR LOWER(username) = 'superadmin'
       ORDER BY id ASC`
    );

    if (ownerRows.length > 0) {
      const owner = ownerRows[0];
      // Promover cuenta del dueño a SUPERADMIN sin sobrescribir su contraseña ni su 2FA
      await pool.query(
        `UPDATE usuarios
         SET rol_id = ?,
             estado_id = 1,
             fecha_vigencia = NULL,
             intentos_fallidos = 0,
             bloqueado_hasta = NULL
         WHERE id = ?`,
        [superadminRoleId, owner.id]
      );

      // Transferir historial y eliminar cualquier cuenta ficticia anterior (superadmin@mgsolutions.pe)
      for (const leg of legacyRows) {
        if (Number(leg.id) === Number(owner.id)) continue;
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          const fkUpdates: [string, string][] = [
            ['ventas', 'usuario_id'],
            ['compras', 'usuario_id'],
            ['ordenes_servicio', 'usuario_recibe_id'],
            ['ordenes_servicio', 'usuario_tecnico_id'],
            ['orden_bitacora', 'usuario_id'],
            ['movimientos_inventario', 'solicitado_por'],
            ['movimientos_inventario', 'aprobado_por'],
            ['usuarios', 'created_by'],
          ];
          for (const [tbl, col] of fkUpdates) {
            try {
              await conn.query(`UPDATE \`${tbl}\` SET \`${col}\` = ? WHERE \`${col}\` = ?`, [owner.id, leg.id]);
            } catch {
              // Ignorar si la tabla o columna aún no existe
            }
          }
          const childDeletes: [string, string][] = [
            ['sesiones_tokens', 'usuario_id'],
            ['codigos_recuperacion', 'usuario_id'],
            ['auth_two_factor_challenges', 'usuario_id'],
            ['usuario_permisos', 'usuario_id'],
            ['vendedores', 'usuario_id'],
            ['tecnicos', 'usuario_id'],
          ];
          for (const [tbl, col] of childDeletes) {
            try {
              await conn.query(`DELETE FROM \`${tbl}\` WHERE \`${col}\` = ?`, [leg.id]);
            } catch {
              // Ignorar si la tabla aún no existe
            }
          }
          await conn.query('DELETE FROM usuarios WHERE id = ?', [leg.id]);
          await conn.commit();
          console.log(`✅ Cuenta ficticia '${leg.email}' transferida al dueño '${owner.email}' (ID ${owner.id}) y eliminada.`);
        } catch (migErr) {
          await conn.rollback();
          console.warn(`⚠️ No se pudo eliminar cuenta ficticia '${leg.email}', desactivándola:`, migErr);
          await pool.query(
            'UPDATE usuarios SET estado_id = (SELECT id FROM estados WHERE nombre = "INACTIVO" LIMIT 1) WHERE id = ?',
            [leg.id]
          ).catch(() => {});
        } finally {
          conn.release();
        }
      }

      // Migración puntual: pasar cuenta secundaria cachay35.78@gmail.com (@MG-159535) al rol ADMIN
      try {
        const DEMOTE_KEY = 'demote_arnold_to_admin_2026_12';
        await pool.query(`
          CREATE TABLE IF NOT EXISTS _catalog_seeds (
            seed_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        const [demoteDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [DEMOTE_KEY]
        );
        if (demoteDone.length === 0) {
          const [adminRoleRows] = await pool.query<RowDataPacket[]>(
            "SELECT id FROM roles WHERE codigo = 'ADMIN' LIMIT 1"
          );
          if (adminRoleRows.length > 0) {
            const adminRoleId = adminRoleRows[0].id;
            const [updRes] = await pool.query<ResultSetHeader>(
              `UPDATE usuarios
               SET rol_id = ?
               WHERE LOWER(email) = 'cachay35.78@gmail.com'
                  OR UPPER(username) = 'MG-159535'`,
              [adminRoleId]
            );
            if (updRes.affectedRows > 0) {
              console.log(`✅ Usuario cachay35.78@gmail.com (@MG-159535) reasignado a rol ADMIN (rol_id=${adminRoleId}).`);
            }
            await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [DEMOTE_KEY]);
          }
        }
      } catch (demoteErr) {
        console.warn('⚠️ No se pudo ejecutar migración de rol para cachay35.78@gmail.com:', demoteErr);
      }

      // Migración puntual: limpieza para pruebas en limpio (usuario @MG-407918, traslados, taller, compras/recepción, ventas y stock)
      try {
        const CLEANUP_KEY = 'clean_slate_2026_12_04';
        await pool.query(`
          CREATE TABLE IF NOT EXISTS _catalog_seeds (
            seed_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        const [cleanupDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [CLEANUP_KEY]
        );
        if (cleanupDone.length === 0) {
          const cleanConn = await pool.getConnection();
          try {
            await cleanConn.query('SET FOREIGN_KEY_CHECKS = 0');

            // 1. Vaciar historiales operativos y stock (preservando Catálogo Maestro, Sucursales, Clientes, Proveedores y Usuarios)
            const tablesToTruncate = [
              'movimientos_inventario',
              'orden_bitacora',
              'orden_comunicaciones',
              'orden_servicios_mano_obra',
              'orden_repuestos',
              'ordenes_servicio',
              'detalle_compras',
              'compras',
              'detalle_ventas',
              'ventas',
              'producto_series_garantia',
              'producto_unidades',
            ];
            for (const tbl of tablesToTruncate) {
              try {
                await cleanConn.query(`TRUNCATE TABLE \`${tbl}\``);
              } catch {
                try {
                  await cleanConn.query(`DELETE FROM \`${tbl}\``);
                } catch {
                  // Ignorar si la tabla no existe en este entorno
                }
              }
            }

            // 2. Vaciar stock por sede a 0
            try {
              await cleanConn.query('UPDATE producto_stock_sede SET stock = 0');
            } catch {
              // Ignorar si no existe
            }

            // 3. Eliminar usuario @MG-407918 (fatc@gmail.com - LIZZ STEFANY PIZARRO VEGA)
            const [targetUsers] = await cleanConn.query<RowDataPacket[]>(
              `SELECT id, email, username FROM usuarios
               WHERE LOWER(email) = 'fatc@gmail.com'
                  OR UPPER(username) = 'MG-407918'`
            );
            for (const u of targetUsers) {
              if (u.id === owner.id) continue;
              const childDelTables: [string, string][] = [
                ['sesiones_tokens', 'usuario_id'],
                ['codigos_recuperacion', 'usuario_id'],
                ['auth_two_factor_challenges', 'usuario_id'],
                ['usuario_permisos', 'usuario_id'],
                ['vendedores', 'usuario_id'],
                ['tecnicos', 'usuario_id'],
              ];
              for (const [tbl, col] of childDelTables) {
                try {
                  await cleanConn.query(`DELETE FROM \`${tbl}\` WHERE \`${col}\` = ?`, [u.id]);
                } catch {}
              }
              try {
                await cleanConn.query('UPDATE usuarios SET created_by = ? WHERE created_by = ?', [owner.id, u.id]);
              } catch {}
              await cleanConn.query('DELETE FROM usuarios WHERE id = ?', [u.id]);
              console.log(`✅ Usuario ${u.username} (${u.email}) eliminado permanentemente.`);
            }

            await cleanConn.query('SET FOREIGN_KEY_CHECKS = 1');
            await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [CLEANUP_KEY]);
            console.log('✅ Limpieza operativa completada (traslados, taller, compras/recepción, ventas y stock en 0).');
          } catch (cleanErr) {
            try {
              await cleanConn.query('SET FOREIGN_KEY_CHECKS = 1');
            } catch {}
            console.warn('⚠️ Error durante limpieza operativa:', cleanErr);
          } finally {
            cleanConn.release();
          }
        }
      } catch (cleanOuterErr) {
        console.warn('⚠️ No se pudo ejecutar bloque clean_slate_2026_12_04:', cleanOuterErr);
      }

      // Migración puntual: columna categoria_padre_id y jerarquía de repuestos bajo IMPRESORAS
      try {
        const [colCheck] = await pool.query<RowDataPacket[]>(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'categorias' AND COLUMN_NAME = 'categoria_padre_id'
           LIMIT 1`
        );
        if (colCheck.length === 0) {
          await pool.query(
            'ALTER TABLE categorias ADD COLUMN categoria_padre_id INT NULL DEFAULT NULL'
          );
          console.log('✅ Columna categoria_padre_id agregada a categorias.');
        }

        const HIERARCHY_KEY = 'categoria_padre_impresoras_2026_12';
        await pool.query(`
          CREATE TABLE IF NOT EXISTS _catalog_seeds (
            seed_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        const [hierDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [HIERARCHY_KEY]
        );
        if (hierDone.length === 0) {
          const [impRows] = await pool.query<RowDataPacket[]>(
            "SELECT id FROM categorias WHERE UPPER(nombre) LIKE 'IMPRESORA%' ORDER BY id ASC LIMIT 1"
          );
          if (impRows.length > 0) {
            const impId = impRows[0].id;
            // Vincular ALMOHADILLAS DE TINTA, CABEZAL DE IMPRESIÓN y RODILLO DE ALIMENTACIÓN bajo IMPRESORAS
            await pool.query(
              `UPDATE categorias
               SET categoria_padre_id = ?,
                   es_repuesto_taller = 1,
                   es_venta = 0,
                   es_equipo_taller = 0
               WHERE id != ?
                 AND (
                   UPPER(nombre) LIKE '%ALMOHADILLA%'
                   OR UPPER(nombre) LIKE '%CABEZAL%'
                   OR UPPER(nombre) LIKE '%RODILLO%'
                 )`,
              [impId, impId]
            );
            console.log(`✅ Repuestos de impresora vinculados bajo IMPRESORAS (id=${impId}) y RODILLO DE ALIMENTACIÓN marcado como repuesto interno.`);
          }
          await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [HIERARCHY_KEY]);
        }
      } catch (hierErr) {
        console.warn('⚠️ Error al configurar jerarquía categoria_padre_id:', hierErr);
      }

      // Migración puntual: columna modelos.requiere_serie y ajuste de consumibles sin serie (Pasta Térmica, Almohadillas, Rodillo, Tintas)
      try {
        const [reqSerieCol] = await pool.query<RowDataPacket[]>(
          `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'modelos' AND COLUMN_NAME = 'requiere_serie'
           LIMIT 1`
        );
        if (reqSerieCol.length === 0) {
          await pool.query(
            'ALTER TABLE modelos ADD COLUMN requiere_serie TINYINT(1) NOT NULL DEFAULT 1'
          );
          console.log('✅ Columna requiere_serie agregada a modelos.');
        }

        const SERIE_KEY = 'modelos_requiere_serie_consumibles_2026_12';
        await pool.query(`
          CREATE TABLE IF NOT EXISTS _catalog_seeds (
            seed_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        const [serieDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [SERIE_KEY]
        );
        if (serieDone.length === 0) {
          await pool.query(`
            UPDATE modelos mo
            INNER JOIN marcas m ON mo.marca_id = m.id
            INNER JOIN categorias c ON m.categoria_id = c.id
            SET mo.requiere_serie = 0
            WHERE UPPER(c.nombre) LIKE '%PASTA%'
               OR UPPER(c.nombre) LIKE '%ALMOHADILLA%'
               OR UPPER(c.nombre) LIKE '%RODILLO%'
               OR UPPER(c.nombre) LIKE '%TINTA%'
          `);
          await pool.query(`
            UPDATE productos p
            INNER JOIN categorias c ON p.categoria_id = c.id
            SET p.requiere_serie = 0
            WHERE UPPER(c.nombre) LIKE '%PASTA%'
               OR UPPER(c.nombre) LIKE '%ALMOHADILLA%'
               OR UPPER(c.nombre) LIKE '%RODILLO%'
               OR UPPER(c.nombre) LIKE '%TINTA%'
          `);
          await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [SERIE_KEY]);
          console.log('✅ Consumibles (Pasta Térmica, Almohadillas, Rodillo, Tintas) configurados sin número de serie obligatorio.');
        }
      } catch (serieErr) {
        console.warn('⚠️ Error al configurar modelos.requiere_serie:', serieErr);
      }

      // Migración puntual: eliminar usuarios de prueba UTP (@MG-391032, u21316643@utp.edu.pe, u20225340@utp.edu.pe)
      try {
        const DEL_UTP_KEY = 'delete_test_users_utp_v4_2026_12_04';
        await pool.query(`
          CREATE TABLE IF NOT EXISTS _catalog_seeds (
            seed_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        const [delUtpDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [DEL_UTP_KEY]
        );
        if (delUtpDone.length === 0) {
          const delConn = await pool.getConnection();
          try {
            await delConn.query('SET FOREIGN_KEY_CHECKS = 0');
            const [utpUsers] = await delConn.query<RowDataPacket[]>(
              `SELECT id, email, username FROM usuarios
               WHERE LOWER(email) IN ('u21316643@utp.edu.pe', 'u20225340@utp.edu.pe')
                  OR UPPER(username) IN ('MG-985986', 'MG-142668', 'MG-302109', 'MG-804875', 'MG-987781', 'MG-869407', 'MG-391032')`
            );
            for (const u of utpUsers) {
              if (u.id === owner.id) continue;
              const fkTransfer: [string, string][] = [
                ['ordenes_servicio', 'tecnico_asignado_id'],
                ['ordenes_servicio', 'recepcionado_por'],
                ['orden_bitacora', 'usuario_id'],
                ['ventas', 'usuario_id'],
                ['compras', 'usuario_id'],
                ['compras', 'recibido_por'],
                ['movimientos_inventario', 'solicitado_por'],
                ['movimientos_inventario', 'aprobado_por'],
                ['movimientos_inventario', 'recibido_por'],
                ['usuarios', 'created_by'],
              ];
              for (const [tbl, col] of fkTransfer) {
                try {
                  await delConn.query(`UPDATE \`${tbl}\` SET \`${col}\` = ? WHERE \`${col}\` = ?`, [owner.id, u.id]);
                } catch {}
              }
              const childDel: [string, string][] = [
                ['sesiones_tokens', 'usuario_id'],
                ['codigos_recuperacion', 'usuario_id'],
                ['auth_two_factor_challenges', 'usuario_id'],
                ['usuario_permisos', 'usuario_id'],
                ['vendedores', 'usuario_id'],
                ['tecnicos', 'usuario_id'],
              ];
              for (const [tbl, col] of childDel) {
                try {
                  await delConn.query(`DELETE FROM \`${tbl}\` WHERE \`${col}\` = ?`, [u.id]);
                } catch {}
              }
              await delConn.query('DELETE FROM usuarios WHERE id = ?', [u.id]);
              console.log(`✅ Usuario ${u.username} (${u.email}) eliminado permanentemente.`);
            }
            await delConn.query('SET FOREIGN_KEY_CHECKS = 1');
            await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [DEL_UTP_KEY]);
          } catch (delErr) {
            try {
              await delConn.query('SET FOREIGN_KEY_CHECKS = 1');
            } catch {}
            console.warn('⚠️ Error eliminando usuarios UTP de prueba:', delErr);
          } finally {
            delConn.release();
          }
        }
      } catch (delOuterErr) {
        console.warn('⚠️ No se pudo ejecutar bloque delete_test_users_utp_2026_12_04:', delOuterErr);
      }

      // Migración puntual: eliminar productos huérfanos fuera del Catálogo Maestro (modelo_id NULL o inexistente y stock 0)
      try {
        const ORPHAN_PROD_KEY = 'cleanup_orphan_products_2026_12_04';
        await pool.query(`
          CREATE TABLE IF NOT EXISTS _catalog_seeds (
            seed_key VARCHAR(100) PRIMARY KEY,
            applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
          )
        `);
        const [orphanDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [ORPHAN_PROD_KEY]
        );
        if (orphanDone.length === 0) {
          const orphanConn = await pool.getConnection();
          try {
            await orphanConn.query('SET FOREIGN_KEY_CHECKS = 0');
            const [orphanRows] = await orphanConn.query<RowDataPacket[]>(
              `SELECT p.id, p.codigo, p.nombre
               FROM productos p
               LEFT JOIN modelos mo ON p.modelo_id = mo.id
               LEFT JOIN (
                 SELECT producto_id, COALESCE(SUM(stock), 0) AS total_stock
                 FROM producto_stock_sede
                 GROUP BY producto_id
               ) st ON st.producto_id = p.id
               WHERE (p.modelo_id IS NULL OR mo.id IS NULL OR p.codigo IN ('PRD-171380', 'PRD-656777'))
                 AND COALESCE(st.total_stock, 0) = 0`
            );
            for (const op of orphanRows) {
              try {
                await orphanConn.query('DELETE FROM producto_stock_sede WHERE producto_id = ?', [op.id]);
              } catch {}
              try {
                await orphanConn.query('DELETE FROM producto_unidades WHERE producto_id = ?', [op.id]);
              } catch {}
              try {
                await orphanConn.query('DELETE FROM producto_detalle WHERE producto_id = ?', [op.id]);
              } catch {}
              await orphanConn.query('DELETE FROM productos WHERE id = ?', [op.id]);
              console.log(`✅ Producto huérfano eliminado: [${op.codigo}] ${op.nombre}`);
            }
            await orphanConn.query('SET FOREIGN_KEY_CHECKS = 1');
            await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [ORPHAN_PROD_KEY]);
          } catch (orphErr) {
            try {
              await orphanConn.query('SET FOREIGN_KEY_CHECKS = 1');
            } catch {}
            console.warn('⚠️ Error limpiando productos huérfanos:', orphErr);
          } finally {
            orphanConn.release();
          }
        }
      } catch (orphOuterErr) {
        console.warn('⚠️ No se pudo ejecutar cleanup_orphan_products_2026_12_04:', orphOuterErr);
      }

      // Migración única: promover a @MG-468278 (ROBERTO MARTIN CELIS OSORES / C23919@utp.edu.pe) a SUPERADMIN
      try {
        const PROMOTE_ROBERTO_KEY = 'promote_mg468278_superadmin_2026_12_11';
        const [promDone] = await pool.query<RowDataPacket[]>(
          'SELECT seed_key FROM _catalog_seeds WHERE seed_key = ? LIMIT 1',
          [PROMOTE_ROBERTO_KEY]
        );
        if (promDone.length === 0) {
          const [updRes] = await pool.query<ResultSetHeader>(
            `UPDATE usuarios
             SET rol_id = ?,
                 estado_id = 1,
                 fecha_vigencia = NULL
             WHERE UPPER(TRIM(username)) = 'MG-468278'
                OR LOWER(TRIM(email)) = 'c23919@utp.edu.pe'`,
            [superadminRoleId]
          );
          try {
            await pool.query(
              `UPDATE usuarios
               SET modulos_personalizados = ?
               WHERE UPPER(TRIM(username)) = 'MG-468278'
                  OR LOWER(TRIM(email)) = 'c23919@utp.edu.pe'`,
              [JSON.stringify(ALL_MODULES)]
            );
          } catch {
            /* ignorar si la columna no existe */
          }
          await pool.query('INSERT IGNORE INTO _catalog_seeds (seed_key) VALUES (?)', [PROMOTE_ROBERTO_KEY]);
          console.log(`✅ Usuario @MG-468278 (C23919@utp.edu.pe) promovido a SUPERADMIN (${updRes.affectedRows} fila actualizada).`);
        }
      } catch (promErr) {
        console.warn('⚠️ No se pudo ejecutar promote_mg468278_superadmin_2026_12_11:', promErr);
      }

      console.log(`✅ Super Administrador activo confirmado: ${owner.email} (ID ${owner.id}). Contraseña y 2FA preservados.`);
      return;
    }

    // 2b. Si solo existe la cuenta ficticia (BD nueva) y no existe aún la del dueño, actualizar su correo al oficial
    if (legacyRows.length > 0) {
      const leg = legacyRows[0];
      await pool.query(
        `UPDATE usuarios
         SET email = ?,
             nombre_completo = ?,
             rol_id = ?,
             estado_id = 1,
             fecha_vigencia = NULL,
             intentos_fallidos = 0,
             bloqueado_hasta = NULL
         WHERE id = ?`,
        [superadminEmail, superadminName, superadminRoleId, leg.id]
      );
      console.log(`✅ Cuenta raíz actualizada al correo oficial del dueño: ${superadminEmail}`);
      return;
    }

    // 2c. Si ya existe otro usuario con rol SUPERADMIN, respetarlo sin pisar su contraseña
    const [anySuper] = await pool.query<RowDataPacket[]>(
      `SELECT u.id, u.email FROM usuarios u JOIN roles r ON u.rol_id = r.id WHERE r.codigo = 'SUPERADMIN' LIMIT 1`
    );
    if (anySuper.length > 0) {
      console.log(`✅ Cuenta SUPERADMIN existente preservada: ${anySuper[0].email}`);
      return;
    }

    // 3. Crear el usuario SUPERADMIN
    console.log(`🌱 Sembrando cuenta SUPERADMIN inicial: ${superadminUsername} (${superadminEmail})...`);
    const passwordHash = await hashPassword(superadminPassword);

    // Obtener la sucursal principal si existe
    const [sucursales] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM sucursales WHERE es_principal = 1 OR estado_id = 1 ORDER BY id ASC LIMIT 1'
    );
    const sucursalId = sucursales.length > 0 ? sucursales[0].id : null;

    await pool.query(
      `INSERT INTO usuarios (
        username, password_hash, nombre_completo, email, rol_id, sucursal_id,
        estado_id, requiere_cambio_password, avatar_url
      ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?)`,
      [
        superadminUsername,
        passwordHash,
        superadminName,
        superadminEmail,
        superadminRoleId,
        sucursalId,
        'SA',
      ]
    );

    console.log('╔══════════════════════════════════════════════════════════╗');
    console.log('║   🎉 SUPERADMIN CREADO EXITOSAMENTE (SEEDING)            ║');
    console.log('╠══════════════════════════════════════════════════════════╣');
    console.log(`║   Usuario:   ${superadminUsername.padEnd(44)}║`);
    console.log(`║   Correo:    ${superadminEmail.padEnd(44)}║`);
    console.log('║   Seguridad: Forzar cambio de contraseña = SÍ (Modal)    ║');
    console.log('╚══════════════════════════════════════════════════════════╝');
  } catch (error) {
    console.error('❌ Error en seedSuperAdmin:', error);
  }
}

// Ejecutar si se invoca directamente desde CLI
if (process.argv[1]?.includes('seed-superadmin')) {
  seedSuperAdmin().then(() => {
    pool.end();
  });
}
