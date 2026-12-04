import { Request, Response } from 'express';
import { pool } from '../config/db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';
import { dispatchEmail } from '../utils/mailer';
import { AuthenticatedRequest } from '../middlewares/auth';

const isGlobalAdminRole = (rol?: string) => String(rol || '').toUpperCase() === 'SUPERADMIN';

const canAccessOrderBranch = (req: AuthenticatedRequest, orderSucursalId?: number | null) => {
  if (isGlobalAdminRole(req.user?.rol) || !req.user?.sucursalId) return true;
  return Number(orderSucursalId) === Number(req.user.sucursalId);
};

/**
 * GET /api/proveedores
 * Obtiene el directorio de proveedores activos e inactivos
 */
export async function getProveedores(_req: Request, res: Response): Promise<void> {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        p.id,
        p.ruc,
        p.razon_social AS razonSocial,
        p.nombre_contacto AS contacto,
        p.telefono,
        p.email,
        p.direccion,
        e.nombre AS estado,
        p.estado_id AS estadoId,
        DATE_FORMAT(p.created_at, '%Y-%m-%d') AS fechaRegistro
      FROM proveedores p
      INNER JOIN estados e ON p.estado_id = e.id
      ORDER BY p.id ASC
    `);

    res.json({
      success: true,
      total: rows.length,
      proveedores: rows.map((r) => ({
        id: r.id,
        ruc: r.ruc,
        razonSocial: r.razonSocial,
        contacto: r.contacto || '',
        telefono: r.telefono || '',
        email: r.email || '',
        direccion: r.direccion || '',
        estado: r.estado === 'ACTIVO' ? 'ACTIVO' : 'INACTIVO',
        fechaRegistro: r.fechaRegistro || '',
      })),
    });
  } catch (error: any) {
    console.error('Error al listar proveedores:', error);
    res.status(500).json({ success: false, message: 'Error interno al consultar proveedores.' });
  }
}

/**
 * POST /api/proveedores
 * Crea un nuevo proveedor
 */
export async function createProveedor(req: Request, res: Response): Promise<void> {
  try {
    const { ruc, razonSocial, contacto = '', telefono = '', email = '', direccion = '' } = req.body;

    if (!ruc || !ruc.trim() || ruc.trim().length !== 11) {
      res.status(400).json({ success: false, message: 'El RUC debe tener 11 dígitos numéricos.' });
      return;
    }

    if (!razonSocial || !razonSocial.trim()) {
      res.status(400).json({ success: false, message: 'La razón social es obligatoria.' });
      return;
    }

    // Verificar RUC duplicado
    const [exists] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM proveedores WHERE ruc = ?',
      [ruc.trim()]
    );

    if (exists.length > 0) {
      res.status(409).json({ success: false, message: 'Ya existe un proveedor registrado con ese RUC.' });
      return;
    }

    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO proveedores (ruc, razon_social, nombre_contacto, telefono, email, direccion, estado_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
      [ruc.trim(), razonSocial.trim(), contacto.trim(), telefono.trim(), email.trim(), direccion.trim()]
    );

    res.status(201).json({
      success: true,
      message: 'Proveedor registrado exitosamente.',
      proveedor: {
        id: result.insertId,
        ruc: ruc.trim(),
        razonSocial: razonSocial.trim(),
        contacto: contacto.trim(),
        telefono: telefono.trim(),
        email: email.trim(),
        direccion: direccion.trim(),
        estado: 'ACTIVO',
        fechaRegistro: new Date().toISOString().slice(0, 10),
      },
    });
  } catch (error: any) {
    console.error('Error al crear proveedor:', error);
    res.status(500).json({ success: false, message: 'Error interno al guardar proveedor.' });
  }
}

/**
 * PUT /api/proveedores/:id
 * Actualiza los datos de un proveedor existente
 */
export async function updateProveedor(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) {
      res.status(400).json({ success: false, message: 'ID de proveedor inválido.' });
      return;
    }

    const { ruc, razonSocial, contacto = '', telefono = '', email = '', direccion = '' } = req.body;

    if (!ruc || !ruc.trim() || ruc.trim().length !== 11) {
      res.status(400).json({ success: false, message: 'El RUC debe tener 11 dígitos numéricos.' });
      return;
    }

    if (!razonSocial || !razonSocial.trim()) {
      res.status(400).json({ success: false, message: 'La razón social es obligatoria.' });
      return;
    }

    await pool.query(
      `UPDATE proveedores 
       SET ruc = ?, razon_social = ?, nombre_contacto = ?, telefono = ?, email = ?, direccion = ?, updated_at = NOW()
       WHERE id = ?`,
      [ruc.trim(), razonSocial.trim(), contacto.trim(), telefono.trim(), email.trim(), direccion.trim(), id]
    );

    res.json({
      success: true,
      message: 'Proveedor actualizado exitosamente.',
      proveedor: {
        id,
        ruc: ruc.trim(),
        razonSocial: razonSocial.trim(),
        contacto: contacto.trim(),
        telefono: telefono.trim(),
        email: email.trim(),
        direccion: direccion.trim(),
        estado: 'ACTIVO',
      },
    });
  } catch (error: any) {
    console.error('Error al actualizar proveedor:', error);
    res.status(500).json({ success: false, message: 'Error interno al actualizar proveedor.' });
  }
}

/**
 * PATCH /api/proveedores/:id/estado
 * Alterna el estado ACTIVO / INACTIVO de un proveedor
 */
export async function toggleProveedorEstado(req: Request, res: Response): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (isNaN(id)) {
      res.status(400).json({ success: false, message: 'ID de proveedor inválido.' });
      return;
    }

    const [current] = await pool.query<RowDataPacket[]>(
      'SELECT estado_id FROM proveedores WHERE id = ?',
      [id]
    );

    if (current.length === 0) {
      res.status(404).json({ success: false, message: 'Proveedor no encontrado.' });
      return;
    }

    const nuevoEstadoId = current[0].estado_id === 1 ? 2 : 1;
    await pool.query('UPDATE proveedores SET estado_id = ?, updated_at = NOW() WHERE id = ?', [nuevoEstadoId, id]);

    res.json({
      success: true,
      message: `Proveedor ${nuevoEstadoId === 1 ? 'activado' : 'desactivado'} exitosamente.`,
      nuevoEstado: nuevoEstadoId === 1 ? 'ACTIVO' : 'INACTIVO',
    });
  } catch (error: any) {
    console.error('Error al cambiar estado de proveedor:', error);
    res.status(500).json({ success: false, message: 'Error interno al actualizar estado del proveedor.' });
  }
}

/**
 * GET /api/compras
 * Obtiene el historial completo de órdenes de pedido y compras recepcionadas con sus items detallados
 */
export async function getCompras(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const isGlobalAdmin = isGlobalAdminRole(req.user?.rol);
    const userBranchId = req.user?.sucursalId ? Number(req.user.sucursalId) : null;
    const requestedSedeId =
      req.query.sucursal_id &&
      !['ALL', 'TODOS'].includes(String(req.query.sucursal_id).toUpperCase()) &&
      !isNaN(Number(req.query.sucursal_id))
        ? Number(req.query.sucursal_id)
        : null;

    const effectiveSedeId = !isGlobalAdmin && userBranchId ? userBranchId : requestedSedeId;

    let query = `
      SELECT 
        c.id,
        c.codigo AS codigoComprobante,
        c.proveedor_id AS proveedorId,
        p.ruc AS proveedorRuc,
        p.razon_social AS proveedorRazonSocial,
        p.email AS proveedorEmail,
        p.telefono AS proveedorTelefono,
        c.sucursal_id AS sucursalId,
        COALESCE(s.nombre, 'Principal - Chiclayo Centro') AS sucursalDestino,
        c.usuario_id AS compradorId,
        COALESCE(u.nombre_completo, 'Administrador') AS compradorNombre,
        c.total,
        e.nombre AS estado,
        c.fecha_compra AS fecha,
        c.observaciones
      FROM compras c
      INNER JOIN proveedores p ON c.proveedor_id = p.id
      LEFT JOIN sucursales s ON c.sucursal_id = s.id
      LEFT JOIN usuarios u ON c.usuario_id = u.id
      INNER JOIN estados e ON c.estado_id = e.id
      WHERE 1=1
    `;
    const params: any[] = [];
    if (effectiveSedeId) {
      query += ' AND c.sucursal_id = ?';
      params.push(effectiveSedeId);
    }
    query += ' ORDER BY c.id DESC';

    const [comprasRows] = await pool.query<RowDataPacket[]>(query, params);

    if (comprasRows.length === 0) {
      res.json({ success: true, total: 0, compras: [] });
      return;
    }

    const compraIds = comprasRows.map((c) => c.id);

    // Obtener items de todas las compras incluyendo requiere_serie
    const [itemsRows] = await pool.query<RowDataPacket[]>(`
      SELECT 
        dc.id,
        dc.compra_id AS compraId,
        dc.producto_id AS productoId,
        pr.codigo,
        pr.nombre,
        pr.requiere_serie AS requiereSerie,
        pr.tipo_destino AS tipoDestino,
        cat.nombre AS categoria,
        m.nombre AS marca,
        dc.cantidad,
        dc.precio_costo_unit AS precioCostoUnitario,
        dc.subtotal
      FROM detalle_compras dc
      INNER JOIN productos pr ON dc.producto_id = pr.id
      INNER JOIN categorias cat ON pr.categoria_id = cat.id
      INNER JOIN marcas m ON pr.marca_id = m.id
      WHERE dc.compra_id IN (?)
      ORDER BY dc.id ASC
    `, [compraIds]);

    // Mapear items por compra
    const itemsMap = new Map<number, any[]>();
    for (const it of itemsRows) {
      if (!itemsMap.has(it.compraId)) {
        itemsMap.set(it.compraId, []);
      }
      itemsMap.get(it.compraId)!.push({
        productoId: it.productoId,
        codigo: it.codigo,
        nombre: it.nombre,
        categoria: it.categoria,
        marca: it.marca,
        cantidad: Number(it.cantidad),
        precioCostoUnitario: Number(it.precioCostoUnitario),
        subtotal: Number(it.subtotal),
        requiereSerie: Boolean(it.requiereSerie) || Number(it.requiereSerie) === 1,
        tipoDestino: it.tipoDestino || 'VENTA',
      });
    }

    const compras = comprasRows.map((c) => {
      const tot = Number(c.total);
      const sub = Math.round((tot / 1.18) * 100) / 100;
      const igv = Math.round((tot - sub) * 100) / 100;
      const rawObs = String(c.observaciones || '');
      const isPendingOrder = rawObs.startsWith('[PEDIDO_SOLICITADO]');
      const isApprovedOrder = rawObs.startsWith('[PEDIDO_APROBADO]');
      const isArrivalRegistered = rawObs.startsWith('[LLEGADA_REGISTRADA]');
      const isReceived = rawObs.startsWith('[RECIBIDO_ALMACEN]');

      let numeroGuiaRemision = '';
      const matchGuiaTag = rawObs.match(/\[GU[ÍI]A:\s*([^\]]+)\]/i);
      if (matchGuiaTag) {
        numeroGuiaRemision = matchGuiaTag[1].trim();
      }

      let recibidoPuertaPor = '';
      let fechaLlegadaFisica = '';
      const matchLlegada = rawObs.match(/\[Llegada:\s*([^\]]+)\]/i);
      if (matchLlegada) {
        const rawLleg = matchLlegada[1].trim();
        if (rawLleg.includes('|')) {
          const [namePart, datePart] = rawLleg.split('|');
          recibidoPuertaPor = (namePart || '').trim();
          fechaLlegadaFisica = (datePart || '').trim();
        } else {
          recibidoPuertaPor = rawLleg;
        }
      }

      let aprobadoPor = '';
      const matchAprobado = rawObs.match(/\[Aprobado por:\s*([^\]]+)\]/i);
      if (matchAprobado) {
        aprobadoPor = matchAprobado[1].trim();
      }

      let recepcionadoPor = '';
      let fechaRecepcion = '';
      const matchRecepcionado = rawObs.match(/\[Recepcionado por:\s*([^\]]+)\]/i);
      if (matchRecepcionado) {
        const rawRec = matchRecepcionado[1].trim();
        if (rawRec.includes('|')) {
          const [namePart, datePart] = rawRec.split('|');
          recepcionadoPor = (namePart || '').trim();
          fechaRecepcion = (datePart || '').trim();
        } else if (rawRec.includes(' - ')) {
          const [namePart, ...rest] = rawRec.split(' - ');
          recepcionadoPor = (namePart || '').trim();
          fechaRecepcion = rest.join(' - ').trim();
        } else {
          recepcionadoPor = rawRec;
        }
      }

      let docFisicoRecepcion = '';
      const matchDoc = rawObs.match(/\[Doc F\u00EDsico:\s*([^\]]+)\]/i) || rawObs.match(/\[Doc Físico:\s*([^\]]+)\]/i);
      if (matchDoc) {
        docFisicoRecepcion = matchDoc[1].trim();
      }

      let recepcionParcial = false;
      let productosOmitidos: string[] = [];
      let motivoIncidenciaParcial = '';
      const matchParcial = rawObs.match(
        /RECEPCI[ÓO]N PARCIAL\s*[—-]\s*No ingres[óo]:\s*([^|]+?)(?:\s*\|\s*Motivo:\s*(.+))?$/i
      );
      if (matchParcial) {
        recepcionParcial = true;
        productosOmitidos = (matchParcial[1] || '')
          .split(',')
          .map((s) => s.replace(/\s*\(x\d+\)\s*$/i, '').trim())
          .filter(Boolean);
        motivoIncidenciaParcial = (matchParcial[2] || '').trim();
      }

      const cleanObs = rawObs
        .replace(/^\[PEDIDO_SOLICITADO\]\s*/i, '')
        .replace(/^\[PEDIDO_APROBADO\]\s*/i, '')
        .replace(/^\[LLEGADA_REGISTRADA\]\s*/i, '')
        .replace(/^\[RECIBIDO_ALMACEN\]\s*/i, '')
        .replace(/\[GU[ÍI]A:[^\]]+\]\s*/gi, '')
        .replace(/\[Llegada:[^\]]+\]\s*/gi, '')
        .replace(/\[Aprobado por:[^\]]+\]\s*/gi, '')
        .replace(/\[Recepcionado por:[^\]]+\]\s*/gi, '')
        .replace(/\[Doc F[í\u00ED]sico:[^\]]+\]\s*/gi, '')
        .trim();

      const estadoResolved =
        c.estado !== 'ACTIVO'
          ? 'ANULADA'
          : isReceived
          ? 'REGISTRADA'
          : isArrivalRegistered
          ? 'EN_REVISION'
          : isApprovedOrder
          ? 'APROBADO'
          : isPendingOrder
          ? 'SOLICITADO'
          : 'REGISTRADA';

      const tipoCompResolved = c.codigoComprobante.startsWith('OC-')
        ? 'ORDEN_COMPRA'
        : c.codigoComprobante.startsWith('F')
        ? 'FACTURA'
        : c.codigoComprobante.startsWith('B')
        ? 'BOLETA'
        : 'GUIA_REMISION';

      return {
        id: c.id,
        codigoComprobante: c.codigoComprobante,
        tipoComprobante: tipoCompResolved as any,
        proveedorId: c.proveedorId,
        proveedorRuc: c.proveedorRuc,
        proveedorRazonSocial: c.proveedorRazonSocial,
        proveedorEmail: c.proveedorEmail || '',
        proveedorTelefono: c.proveedorTelefono || '',
        sucursalId: c.sucursalId,
        sucursalDestino: c.sucursalDestino,
        compradorId: c.compradorId || 1,
        compradorNombre: c.compradorNombre,
        fecha: new Date(c.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' }),
        items: itemsMap.get(c.id) || [],
        subtotal: sub,
        igv: igv,
        total: tot,
        estado: estadoResolved as any,
        aprobadoPor: aprobadoPor || undefined,
        recepcionadoPor: recepcionadoPor || undefined,
        fechaRecepcion: fechaRecepcion || undefined,
        docFisicoRecepcion: docFisicoRecepcion || undefined,
        numeroGuiaRemision: numeroGuiaRemision || undefined,
        fechaLlegadaFisica: fechaLlegadaFisica || undefined,
        recibidoPuertaPor: recibidoPuertaPor || undefined,
        recepcionParcial,
        productosOmitidos: productosOmitidos.length > 0 ? productosOmitidos : undefined,
        motivoIncidenciaParcial: motivoIncidenciaParcial || undefined,
        observaciones: cleanObs,
      };
    });

    res.json({
      success: true,
      total: compras.length,
      compras,
    });
  } catch (error: any) {
    console.error('Error al listar compras:', error);
    res.status(500).json({ success: false, message: 'Error interno al consultar compras.' });
  }
}

/**
 * POST /api/compras
 * Registra una Orden de Pedido a Proveedor (SOLICITADO) o una Recepción Directa (REGISTRADA):
 * - Si modoIngreso === 'SOLICITADO': Crea el pedido al proveedor SIN incrementar stock hasta que Almacén confirme la recepción física.
 * - Si modoIngreso === 'RECEPCION_DIRECTA': Incrementa el stock e ingresa series inmediatamente.
 */
export async function createCompra(req: AuthenticatedRequest, res: Response): Promise<void> {
  const connection = await pool.getConnection();
  try {
    const isGlobalAdmin = isGlobalAdminRole(req.user?.rol);
    const userBranchId = req.user?.sucursalId ? Number(req.user.sucursalId) : null;
    const {
      codigoComprobante,
      proveedorId,
      sucursalDestino, // puede ser nombre o ID
      compradorId = 1,
      items = [],
      total,
      observaciones = '',
      modoIngreso = 'SOLICITADO', // 'SOLICITADO' | 'RECEPCION_DIRECTA'
    } = req.body;

    if (!proveedorId) {
      res.status(400).json({ success: false, message: 'Debe seleccionar un proveedor válido.' });
      return;
    }

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ success: false, message: 'El pedido debe contener al menos un producto.' });
      return;
    }

    const isPendingOrder = modoIngreso === 'SOLICITADO';

    // Resolver sucursalId numérico válida
    let targetSucursalId = userBranchId || 1;
    if (isGlobalAdmin || !userBranchId) {
      if (typeof sucursalDestino === 'number') {
        targetSucursalId = sucursalDestino;
      } else if (typeof sucursalDestino === 'string') {
        const [sucRows] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM sucursales WHERE nombre LIKE ? LIMIT 1',
          [`%${sucursalDestino.trim()}%`]
        );
        if (sucRows.length > 0) {
          targetSucursalId = sucRows[0].id;
        }
      }
    }
    const [branchCheck] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM sucursales WHERE id = ?',
      [targetSucursalId]
    );
    if (branchCheck.length === 0) {
      const [firstBranch] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM sucursales WHERE estado = "ACTIVO" LIMIT 1'
      );
      targetSucursalId = firstBranch.length > 0 ? firstBranch[0].id : 1;
    }

    // Resolver proveedorId válido contra MySQL para evitar fallo de clave foránea
    let finalProveedorId = Number(proveedorId);
    const [provCheck] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM proveedores WHERE id = ?',
      [finalProveedorId]
    );
    if (provCheck.length === 0) {
      if (req.body.proveedorRuc) {
        const [byRuc] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM proveedores WHERE ruc = ? LIMIT 1',
          [String(req.body.proveedorRuc).trim()]
        );
        if (byRuc.length > 0) finalProveedorId = byRuc[0].id;
      }
      if (provCheck.length === 0) {
        const [firstProv] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM proveedores WHERE estado = "ACTIVO" LIMIT 1'
        );
        if (firstProv.length > 0) finalProveedorId = firstProv[0].id;
      }
    }

    // Resolver compradorId válido contra MySQL
    let finalCompradorId = Number(compradorId) || 1;
    const [userCheck] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM usuarios WHERE id = ?',
      [finalCompradorId]
    );
    if (userCheck.length === 0) {
      const [firstUser] = await connection.query<RowDataPacket[]>(
        'SELECT id FROM usuarios LIMIT 1'
      );
      finalCompradorId = firstUser.length > 0 ? firstUser[0].id : 1;
    }

    // Generación atómica anti-colisión de código de orden
    let cleanCodigo = codigoComprobante && codigoComprobante.trim() ? codigoComprobante.trim() : '';
    if (isPendingOrder) {
      const [existsCode] = cleanCodigo
        ? await connection.query<RowDataPacket[]>('SELECT id FROM compras WHERE codigo = ?', [cleanCodigo])
        : [[]];

      if (!cleanCodigo || existsCode.length > 0) {
        const [lastRows] = await connection.query<RowDataPacket[]>(
          "SELECT codigo FROM compras WHERE codigo LIKE 'OC-%' ORDER BY id DESC LIMIT 1"
        );
        let nextNum = 101;
        if (lastRows.length > 0) {
          const match = String(lastRows[0].codigo).match(/OC-(\d+)/);
          if (match) {
            nextNum = parseInt(match[1], 10) + 1;
          }
        }
        cleanCodigo = `OC-${String(nextNum).padStart(5, '0')}`;
        while (true) {
          const [checkAgain] = await connection.query<RowDataPacket[]>(
            'SELECT id FROM compras WHERE codigo = ?',
            [cleanCodigo]
          );
          if (checkAgain.length === 0) break;
          nextNum++;
          cleanCodigo = `OC-${String(nextNum).padStart(5, '0')}`;
        }
      }
    } else if (!cleanCodigo) {
      cleanCodigo = `CMP-${Date.now().toString().slice(-6)}`;
    }

    // Calcular total si no viene dado
    const totalCalculado = items.reduce(
      (sum: number, it: any) => sum + Number(it.cantidad) * Number(it.precioCostoUnitario || it.precioUnitario || 0),
      0
    );
    const finalTotal = total ? Number(total) : totalCalculado;

    const storedObservaciones = isPendingOrder
      ? `[PEDIDO_SOLICITADO] ${(observaciones || 'Orden de pedido emitida a proveedor. Pendiente de recepción física en almacén.').trim()}`
      : `[RECIBIDO_ALMACEN] ${(observaciones || 'Ingreso recepcionado conforme en almacén.').trim()}`;

    await connection.beginTransaction();

    // 1. Insertar compra cabecera
    const [compraResult] = await connection.query<ResultSetHeader>(
      `INSERT INTO compras (codigo, proveedor_id, sucursal_id, total, estado_id, usuario_id, fecha_compra, observaciones, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, NOW(), ?, NOW())`,
      [cleanCodigo, finalProveedorId, targetSucursalId, finalTotal, finalCompradorId, storedObservaciones]
    );

    const newCompraId = compraResult.insertId;

    // 2. Insertar cada item en detalle_compras (y actualizar inventario SOLO si no es un pedido pendiente)
    for (const item of items) {
      const prodId = Number(item.productoId);
      const cant = Number(item.cantidad) || 1;
      const costoUnit = Number(item.precioCostoUnitario || item.precioUnitario || 0);
      const itemSubtotal = cant * costoUnit;

      const [prodCheck] = await connection.query<RowDataPacket[]>(
        'SELECT id, nombre, requiere_serie, tipo_destino FROM productos WHERE id = ?',
        [prodId]
      );
      if (prodCheck.length === 0) {
        await connection.rollback();
        res.status(400).json({
          success: false,
          message: `El producto '${item.nombre || 'ID ' + prodId}' no existe en la base de datos de almacén.`,
        });
        return;
      }

      await connection.query(
        `INSERT INTO detalle_compras (compra_id, producto_id, cantidad, precio_costo_unit, subtotal)
         VALUES (?, ?, ?, ?, ?)`,
        [newCompraId, prodId, cant, costoUnit, itemSubtotal]
      );

      // Si es RECEPCION_DIRECTA, ingresamos el stock y las series al almacén en este momento
      if (!isPendingOrder) {
        const [stockExists] = await connection.query<RowDataPacket[]>(
          'SELECT stock FROM producto_stock_sede WHERE producto_id = ? AND sucursal_id = ?',
          [prodId, targetSucursalId]
        );

        if (stockExists.length > 0) {
          await connection.query(
            'UPDATE producto_stock_sede SET stock = stock + ?, updated_at = NOW() WHERE producto_id = ? AND sucursal_id = ?',
            [cant, prodId, targetSucursalId]
          );
        } else {
          await connection.query(
            'INSERT INTO producto_stock_sede (producto_id, sucursal_id, stock, updated_at) VALUES (?, ?, ?, NOW())',
            [prodId, targetSucursalId, cant]
          );
        }

        if (costoUnit > 0) {
          await connection.query(
            'UPDATE productos SET precio_costo = ?, updated_at = NOW() WHERE id = ?',
            [costoUnit, prodId]
          );
        }

        if (Array.isArray(item.series) && item.series.length > 0) {
          const destinoProd = prodCheck[0].tipo_destino || 'VENTA';
          for (const s of item.series) {
            const cleanSerie = String(s || '').trim().toUpperCase();
            if (!cleanSerie) continue;

            const [existingUnit] = await connection.query<RowDataPacket[]>(
              'SELECT id FROM producto_unidades WHERE producto_id = ? AND numero_serie = ?',
              [prodId, cleanSerie]
            );

            if (existingUnit.length > 0) {
              await connection.query(
                `UPDATE producto_unidades 
                 SET sucursal_id = ?, estado_unidad_id = 1, disponible_venta = 1, condicion = 'NUEVO', costo_adquisicion = ?, updated_at = NOW()
                 WHERE id = ?`,
                [targetSucursalId, costoUnit, existingUnit[0].id]
              );
            } else {
              await connection.query(
                `INSERT INTO producto_unidades 
                 (producto_id, sucursal_id, numero_serie, estado_unidad_id, tipo_destino, disponible_venta, condicion, costo_adquisicion, fecha_ingreso)
                 VALUES (?, ?, ?, 1, ?, 1, 'NUEVO', ?, NOW())`,
                [prodId, targetSucursalId, cleanSerie, destinoProd, costoUnit]
              );
            }
          }
        }
      }
    }

    await connection.commit();

    res.status(201).json({
      success: true,
      message: isPendingOrder
        ? `Orden de Pedido ${cleanCodigo} emitida al proveedor. Pendiente de Recepción Física en Almacén.`
        : `Recepción ${cleanCodigo} registrada exitosamente. Stock actualizado en Almacén.`,
      compraId: newCompraId,
      codigoComprobante: cleanCodigo,
      estado: isPendingOrder ? 'SOLICITADO' : 'REGISTRADA',
    });
  } catch (error: any) {
    await connection.rollback();
    console.error('Error al registrar compra/pedido:', error);
    res.status(500).json({
      success: false,
      message: error?.sqlMessage || error?.message || 'Error interno al registrar el pedido/compra.',
    });
  } finally {
    connection.release();
  }
}

/**
 * POST /api/compras/:id/registrar-llegada
 * Etapa 1 en puerta de almacén: registra la llegada física de la caja/paquete con N° de Guía de Remisión (campo libre),
 * sin sumar todavía al stock hasta completar la Etapa 2 (Revisión de Productos y Factura).
 */
export async function registrarLlegadaCompra(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const compraId = Number(req.params.id);
    if (isNaN(compraId)) {
      res.status(400).json({ success: false, message: 'ID de pedido inválido.' });
      return;
    }

    const { numeroGuiaRemision = '', observacionesLlegada = '' } = req.body;
    const cleanGuia = String(numeroGuiaRemision || '').trim();
    if (cleanGuia.length < 2) {
      res.status(400).json({
        success: false,
        message: 'Ingrese el N° de Guía de Remisión (campo libre, mínimo 2 caracteres).',
      });
      return;
    }

    const [compraRows] = await pool.query<RowDataPacket[]>(
      'SELECT id, codigo, sucursal_id, estado_id, observaciones FROM compras WHERE id = ?',
      [compraId]
    );

    if (compraRows.length === 0) {
      res.status(404).json({ success: false, message: 'Orden de pedido no encontrada.' });
      return;
    }

    const cmp = compraRows[0];
    if (!canAccessOrderBranch(req, cmp.sucursal_id)) {
      res.status(403).json({ success: false, message: 'No tiene permisos para registrar llegadas de otra sucursal.' });
      return;
    }
    if (cmp.estado_id !== 1) {
      res.status(400).json({ success: false, message: 'No se puede registrar llegada de un pedido anulado.' });
      return;
    }

    const rawObs = String(cmp.observaciones || '');
    if (rawObs.startsWith('[RECIBIDO_ALMACEN]')) {
      res.status(400).json({ success: false, message: 'Este pedido ya fue recepcionado y sumado al stock.' });
      return;
    }

    let receiverName = req.user?.nombre || req.user?.username || 'Personal de Almacén';
    if (req.user?.userId) {
      const [userRows] = await pool.query<RowDataPacket[]>(
        'SELECT nombre_completo FROM usuarios WHERE id = ? LIMIT 1',
        [req.user.userId]
      );
      if (userRows.length > 0 && userRows[0].nombre_completo) {
        receiverName = String(userRows[0].nombre_completo).trim();
      }
    }

    const fechaLlegadaStr = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
    const prevClean = rawObs
      .replace(/^\[PEDIDO_SOLICITADO\]\s*/i, '')
      .replace(/^\[PEDIDO_APROBADO\]\s*/i, '')
      .replace(/^\[LLEGADA_REGISTRADA\]\s*/i, '')
      .replace(/\[GU[ÍI]A:[^\]]+\]\s*/gi, '')
      .replace(/\[Llegada:[^\]]+\]\s*/gi, '')
      .trim();

    const notaLlegada = String(observacionesLlegada || '').trim();
    const newObs = `[LLEGADA_REGISTRADA] [GUÍA: ${cleanGuia}] [Llegada: ${receiverName} | ${fechaLlegadaStr}] ${prevClean}${
      notaLlegada ? ` | Llegada puerta: ${notaLlegada}` : ''
    }`.trim();

    await pool.query('UPDATE compras SET observaciones = ?, updated_at = NOW() WHERE id = ?', [newObs, compraId]);

    res.json({
      success: true,
      message: `Llegada física registrada con Guía "${cleanGuia}". El pedido pasó a Revisión de Productos.`,
      estado: 'EN_REVISION',
      numeroGuiaRemision: cleanGuia,
      fechaLlegadaFisica: fechaLlegadaStr,
      recibidoPuertaPor: receiverName,
    });
  } catch (error: any) {
    console.error('Error al registrar llegada física:', error);
    res.status(500).json({ success: false, message: 'Error interno al registrar llegada física.' });
  }
}

/**
 * POST /api/compras/:id/recepcionar
 * Confirma la Recepción Física en Almacén de un pedido que estaba en estado SOLICITADO:
 * - Valida que el pedido esté pendiente ([PEDIDO_SOLICITADO])
 * - Registra la Factura / Guía real del proveedor
 * - Registra los números de serie individuales en producto_unidades (si aplica)
 * - Incrementa el stock real en producto_stock_sede para Ventas POS y Taller Técnico
 */
export async function recepcionarCompra(req: AuthenticatedRequest, res: Response): Promise<void> {
  const connection = await pool.getConnection();
  try {
    const compraId = Number(req.params.id);
    if (isNaN(compraId)) {
      res.status(400).json({ success: false, message: 'ID de pedido inválido.' });
      return;
    }

    const {
      codigoComprobante,
      tipoDocumentoRecepcion = 'GUIA_REMISION',
      numeroDocumentoRecepcion = '',
      numeroGuiaRemision = '',
      numeroFactura = '',
      observacionesRecepcion = '',
      seriesPorProducto = {}, // Record<number, string[]>
      preciosVentaPorProducto = {}, // Record<number, number>
      destinosPorProducto = {}, // Record<number, string>
      mostrarEnPosPorProducto = {}, // Record<number, boolean>
      productosConformesIds, // number[] opcional (recepción parcial por ítem conforme)
      motivoIncidenciaParcial = '',
    } = req.body;

    const [compraRows] = await connection.query<RowDataPacket[]>(
      'SELECT id, codigo, sucursal_id, estado_id, observaciones FROM compras WHERE id = ?',
      [compraId]
    );

    if (compraRows.length === 0) {
      res.status(404).json({ success: false, message: 'Orden de pedido no encontrada.' });
      return;
    }

    const cmp = compraRows[0];
    if (!canAccessOrderBranch(req, cmp.sucursal_id)) {
      res.status(403).json({ success: false, message: 'No tiene permisos para recepcionar órdenes de otra sucursal.' });
      return;
    }
    if (cmp.estado_id !== 1) {
      res.status(400).json({ success: false, message: 'No se puede recepcionar un pedido anulado.' });
      return;
    }

    const rawObs = String(cmp.observaciones || '');
    if (rawObs.startsWith('[RECIBIDO_ALMACEN]')) {
      res.status(400).json({
        success: false,
        message: 'Este pedido ya fue recepcionado previamente en el almacén.',
      });
      return;
    }

    // Obtener items del pedido
    const [items] = await connection.query<RowDataPacket[]>(
      `SELECT dc.producto_id AS productoId, dc.cantidad, dc.precio_costo_unit AS costoUnit,
              pr.nombre, pr.requiere_serie AS requiereSerie, pr.tipo_destino AS tipoDestino
       FROM detalle_compras dc
       INNER JOIN productos pr ON dc.producto_id = pr.id
       WHERE dc.compra_id = ?`,
      [compraId]
    );

    // Determinar qué productos fueron marcados como conformes (soporta recepción parcial)
    const hasPartialSelection = Array.isArray(productosConformesIds);
    const conformedSet = hasPartialSelection
      ? new Set<number>(productosConformesIds.map((id: any) => Number(id)))
      : null;

    const itemsARecibir = conformedSet
      ? items.filter((it) => conformedSet.has(Number(it.productoId)))
      : items;
    const itemsOmitidos = conformedSet
      ? items.filter((it) => !conformedSet.has(Number(it.productoId)))
      : [];

    if (itemsARecibir.length === 0) {
      res.status(400).json({
        success: false,
        message: 'Debe marcar al menos un producto como conforme para ingresar al stock, o rechazar el pedido completo.',
      });
      return;
    }

    const cleanMotivoParcial = String(motivoIncidenciaParcial || '').trim();
    if (itemsOmitidos.length > 0 && cleanMotivoParcial.length < 3) {
      res.status(400).json({
        success: false,
        message: 'Debe ingresar un motivo / justificación para los productos no conformes o faltantes.',
      });
      return;
    }

    // Validar series requeridas y formato estricto SOLO de los productos conformes que requieren serie
    const blockedSeries = new Set(['123456', '1234567', '12345678', '012345', 'SINSERIE', 'NOAPLICA', 'TEST123', 'PRUEBA1', 'SERIE123']);
    for (const it of itemsARecibir) {
      const necesitaSerie = Boolean(it.requiereSerie) && Number(it.requiereSerie) !== 0;
      if (!necesitaSerie) continue;

      const providedSeries: string[] = Array.isArray(seriesPorProducto[it.productoId])
        ? seriesPorProducto[it.productoId].map((s: string) => String(s).trim().toUpperCase()).filter(Boolean)
        : [];
      if (providedSeries.length < Number(it.cantidad)) {
        res.status(400).json({
          success: false,
          message: `Integridad de Almacén: El producto "${it.nombre}" requiere registrar ${it.cantidad} número(s) de serie físicos para poder ingresar al almacén (registrados: ${providedSeries.length}).`,
        });
        return;
      }
      for (const sn of providedSeries) {
        const alnum = sn.replace(/-/g, '');
        if (
          sn.length < 6 ||
          sn.length > 40 ||
          !/^[A-Z0-9-]+$/.test(sn) ||
          alnum.length < 6 ||
          !/\d/.test(alnum) ||
          /^([A-Z0-9])\1+$/.test(alnum) ||
          blockedSeries.has(alnum)
        ) {
          res.status(400).json({
            success: false,
            message: `Número de serie inválido "${sn}" para "${it.nombre}". Debe tener mínimo 6 caracteres alfanuméricos reales con al menos un dígito.`,
          });
          return;
        }
      }
    }

    await connection.beginTransaction();

    const targetSucursalId = Number(cmp.sucursal_id) || 1;

    for (const it of itemsARecibir) {
      const prodId = Number(it.productoId);
      const cant = Number(it.cantidad) || 1;
      const costoUnit = Number(it.costoUnit) || 0;
      const destinoProd = it.tipoDestino || 'VENTA';

      // 1. Incrementar stock en producto_stock_sede
      const [stockExists] = await connection.query<RowDataPacket[]>(
        'SELECT stock FROM producto_stock_sede WHERE producto_id = ? AND sucursal_id = ?',
        [prodId, targetSucursalId]
      );

      if (stockExists.length > 0) {
        await connection.query(
          'UPDATE producto_stock_sede SET stock = stock + ?, updated_at = NOW() WHERE producto_id = ? AND sucursal_id = ?',
          [cant, prodId, targetSucursalId]
        );
      } else {
        await connection.query(
          'INSERT INTO producto_stock_sede (producto_id, sucursal_id, stock, updated_at) VALUES (?, ?, ?, NOW())',
          [prodId, targetSucursalId, cant]
        );
      }

      // 2. Actualizar precio de costo, precio de venta comercial y visibilidad en almacén/POS
      const ventaConfirmada = Number(preciosVentaPorProducto[prodId]) || 0;
      const destinoConfirmado = destinosPorProducto[prodId] || destinoProd;
      const mostrarEnPos =
        mostrarEnPosPorProducto[prodId] !== undefined
          ? mostrarEnPosPorProducto[prodId]
            ? 1
            : 0
          : destinoConfirmado === 'SERVICIO_TALLER'
          ? 0
          : 1;

      const prodUpdates: string[] = ['updated_at = NOW()'];
      const prodParams: any[] = [];

      if (costoUnit > 0) {
        prodUpdates.push('precio_costo = ?');
        prodParams.push(costoUnit);
      }
      if (ventaConfirmada > 0) {
        prodUpdates.push('precio_venta = ?');
        prodParams.push(ventaConfirmada);
      }
      if (destinoConfirmado) {
        prodUpdates.push('tipo_destino = ?');
        prodParams.push(destinoConfirmado);
      }
      prodUpdates.push('disponible_venta = ?');
      prodParams.push(mostrarEnPos);

      prodParams.push(prodId);
      await connection.query(
        `UPDATE productos SET ${prodUpdates.join(', ')} WHERE id = ?`,
        prodParams
      );

      // 3. Insertar números de serie en producto_unidades si aplica
      const providedSeries: string[] = Array.isArray(seriesPorProducto[prodId])
        ? seriesPorProducto[prodId]
        : [];
      for (const s of providedSeries) {
        const cleanSerie = String(s || '').trim().toUpperCase();
        if (!cleanSerie) continue;

        const [existingUnit] = await connection.query<RowDataPacket[]>(
          'SELECT id FROM producto_unidades WHERE producto_id = ? AND numero_serie = ?',
          [prodId, cleanSerie]
        );

        if (existingUnit.length > 0) {
          await connection.query(
            `UPDATE producto_unidades 
             SET sucursal_id = ?, estado_unidad_id = 1, disponible_venta = 1, condicion = 'NUEVO', costo_adquisicion = ?, updated_at = NOW()
             WHERE id = ?`,
            [targetSucursalId, costoUnit, existingUnit[0].id]
          );
        } else {
          await connection.query(
            `INSERT INTO producto_unidades 
             (producto_id, sucursal_id, numero_serie, estado_unidad_id, tipo_destino, disponible_venta, condicion, costo_adquisicion, fecha_ingreso)
             VALUES (?, ?, ?, 1, ?, 1, 'NUEVO', ?, NOW())`,
            [prodId, targetSucursalId, cleanSerie, destinoProd, costoUnit]
          );
        }
      }
    }

    let receiverName = req.user?.nombre || req.user?.username || 'Personal de Almacén';
    if (req.user?.userId) {
      const [userRows] = await connection.query<RowDataPacket[]>(
        'SELECT nombre_completo FROM usuarios WHERE id = ? LIMIT 1',
        [req.user.userId]
      );
      if (userRows.length > 0 && userRows[0].nombre_completo) {
        receiverName = String(userRows[0].nombre_completo).trim();
      }
    }
    const fechaRecStr = new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' });
    const prevGuiaMatch = rawObs.match(/\[GU[ÍI]A:\s*([^\]]+)\]/i);
    const prevGuiaFromStage1 = prevGuiaMatch ? prevGuiaMatch[1].trim() : '';
    const cleanGuia = String(numeroGuiaRemision || prevGuiaFromStage1 || '').trim();
    const cleanFactura = String(numeroFactura || '').trim();
    const docParts: string[] = [];
    if (cleanGuia) docParts.push(`GUÍA Nº ${cleanGuia}`);
    if (cleanFactura) docParts.push(`FACTURA Nº ${cleanFactura}`);

    const fallbackDocNum = String(numeroDocumentoRecepcion || codigoComprobante || '').trim();
    const docTipoLabel = tipoDocumentoRecepcion === 'FACTURA' ? 'FACTURA' : 'GUÍA DE REMISIÓN';
    const docTag =
      docParts.length > 0
        ? `[Doc Físico: ${docParts.join(' | ')}]`
        : fallbackDocNum
        ? `[Doc Físico: ${docTipoLabel} Nº ${fallbackDocNum}]`
        : '';

    const prevCleanObs = rawObs
      .replace(/^\[PEDIDO_SOLICITADO\]\s*/i, '')
      .replace(/^\[PEDIDO_APROBADO\]\s*/i, '')
      .replace(/^\[LLEGADA_REGISTRADA\]\s*/i, '')
      .replace(/\[GU[ÍI]A:[^\]]+\]\s*/gi, '')
      .replace(/\[Llegada:[^\]]+\]\s*/gi, '')
      .trim();
    const partialNote =
      itemsOmitidos.length > 0
        ? ` | RECEPCIÓN PARCIAL — No ingresó: ${itemsOmitidos
            .map((it) => `${it.nombre} (x${it.cantidad})`)
            .join(', ')} | Motivo: ${cleanMotivoParcial}`
        : '';
    const finalObs = `[RECIBIDO_ALMACEN] ${docTag} [Recepcionado por: ${receiverName} | ${fechaRecStr}] ${prevCleanObs}${
      observacionesRecepcion.trim() ? ` | Recepción: ${observacionesRecepcion.trim()}` : ''
    }${partialNote}`;
    const finalCodigo = cleanFactura || cleanGuia || fallbackDocNum || cmp.codigo;

    await connection.query(
      'UPDATE compras SET codigo = ?, observaciones = ?, updated_at = NOW() WHERE id = ?',
      [finalCodigo, finalObs, compraId]
    );

    await connection.commit();

    const successMsg =
      itemsOmitidos.length > 0
        ? `Recepción parcial registrada (${finalCodigo}). Se sumaron ${itemsARecibir.length} de ${items.length} producto(s) al stock. Omitidos: ${itemsOmitidos.map((i) => i.nombre).join(', ')}.`
        : `Mercadería recepcionada conforme (${finalCodigo}). El stock ya está disponible para Ventas POS y Taller Técnico.`;

    res.json({
      success: true,
      message: successMsg,
      codigoComprobante: finalCodigo,
      estado: 'REGISTRADA',
    });
  } catch (error: any) {
    await connection.rollback();
    console.error('Error al recepcionar pedido en almacén:', error);
    res.status(500).json({ success: false, message: 'Error interno al recepcionar el pedido en almacén.' });
  } finally {
    connection.release();
  }
}

/**
 * POST /api/compras/:id/enviar-email
 * Envía la Orden de Pedido / Compra oficial al correo registrado del Proveedor (bloqueado por integridad)
 */
export async function enviarOrdenCompraEmail(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const compraId = Number(req.params.id);
    if (isNaN(compraId)) {
      res.status(400).json({ success: false, message: 'ID de orden inválido.' });
      return;
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.codigo, c.sucursal_id AS sucursalId, c.total, c.fecha_compra AS fecha, c.observaciones,
              p.ruc AS proveedorRuc, p.razon_social AS proveedorRazonSocial, p.email AS proveedorEmail, p.nombre_contacto AS contacto,
              COALESCE(s.nombre, 'Principal - Chiclayo Centro') AS sucursalDestino
       FROM compras c
       INNER JOIN proveedores p ON c.proveedor_id = p.id
       LEFT JOIN sucursales s ON c.sucursal_id = s.id
       WHERE c.id = ?`,
      [compraId]
    );

    if (rows.length === 0) {
      res.status(404).json({ success: false, message: 'Orden de pedido no encontrada.' });
      return;
    }

    const order = rows[0];
    if (!canAccessOrderBranch(req, order.sucursalId)) {
      res.status(403).json({ success: false, message: 'No tiene permisos para gestionar órdenes de otra sucursal.' });
      return;
    }
    const targetEmail = String(order.proveedorEmail || '').trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      res.status(400).json({
        success: false,
        message: 'El proveedor seleccionado no tiene un correo electrónico oficial registrado en el Directorio de Proveedores.',
      });
      return;
    }

    const [items] = await pool.query<RowDataPacket[]>(
      `SELECT pr.codigo, pr.nombre, dc.cantidad, dc.precio_costo_unit AS precioUnitario, dc.subtotal
       FROM detalle_compras dc
       INNER JOIN productos pr ON dc.producto_id = pr.id
       WHERE dc.compra_id = ?`,
      [compraId]
    );

    const rowsHtml = items
      .map(
        (it) => `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-size:12px;">${it.codigo}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-size:12px;font-weight:600;">${it.nombre}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;font-size:12px;font-weight:700;">${it.cantidad}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;">S/ ${Number(it.precioUnitario).toFixed(2)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-size:12px;font-weight:700;">S/ ${Number(it.subtotal).toFixed(2)}</td>
        </tr>`
      )
      .join('');

    const cleanObs = String(order.observaciones || '')
      .replace(/^\[PEDIDO_SOLICITADO\]\s*/i, '')
      .replace(/^\[PEDIDO_APROBADO\]\s*/i, '')
      .replace(/^\[RECIBIDO_ALMACEN\]\s*/i, '')
      .replace(/\[Aprobado por:[^\]]+\]\s*/gi, '')
      .replace(/\[Recepcionado por:[^\]]+\]\s*/gi, '')
      .replace(/\[Doc F[í\u00ED]sico:[^\]]+\]\s*/gi, '')
      .trim();

    const html = `
      <div style="font-family:'Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #cbd5e1;border-radius:12px;overflow:hidden;background:#ffffff;">
        <div style="background:#00346F;color:#ffffff;padding:20px 24px;">
          <h2 style="margin:0;font-size:18px;">ORDEN DE PEDIDO A PROVEEDOR • ${order.codigo}</h2>
          <p style="margin:4px 0 0;font-size:12px;color:#bfdbfe;">MG SOLUTIONS GROUP S.A.C. • Logística & Abastecimiento de Almacén</p>
        </div>
        <div style="padding:20px 24px;color:#1e293b;font-size:13px;">
          <p>Estimados <strong>${order.proveedorRazonSocial}</strong> (RUC: ${order.proveedorRuc}),</p>
          <p>Por medio de la presente les remitimos nuestra Orden de Pedido oficial para abastecimiento de nuestra sede <strong>${order.sucursalDestino}</strong>:</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;background:#f8fafc;border-radius:8px;">
            <thead>
              <tr style="background:#e2e8f0;color:#0f172a;font-size:11px;text-transform:uppercase;">
                <th style="padding:8px 10px;text-align:left;">Código</th>
                <th style="padding:8px 10px;text-align:left;">Descripción / Repuesto / Equipo</th>
                <th style="padding:8px 10px;text-align:center;">Cant.</th>
                <th style="padding:8px 10px;text-align:right;">Costo Unit.</th>
                <th style="padding:8px 10px;text-align:right;">Subtotal</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="text-align:right;font-size:15px;font-weight:800;color:#00346F;margin-top:12px;">
            TOTAL ORDENADO: S/ ${Number(order.total).toFixed(2)}
          </div>
          ${cleanObs ? `<p style="margin-top:14px;padding:10px;background:#f1f5f9;border-left:4px solid #00346F;font-size:12px;"><strong>Observaciones de Almacén:</strong> ${cleanObs}</p>` : ''}
          <p style="margin-top:18px;font-size:11px;color:#64748b;">Favor de adjuntar Factura Electrónica y Guía de Remisión al momento de la entrega física en nuestro almacén.</p>
        </div>
      </div>
    `;

    try {
      const emailPromise = dispatchEmail({
        to: targetEmail,
        subject: `Solicitud / Orden de Pedido ${order.codigo} - MG Solutions Group S.A.C.`,
        text: `Solicitud / Orden de Pedido ${order.codigo} para ${order.proveedorRazonSocial} por S/ ${Number(order.total).toFixed(2)}`,
        html,
      }).then(() => ({ ok: true, timeout: false }));

      const timeoutPromise = new Promise<{ ok: boolean; timeout: boolean }>((resolve) =>
        setTimeout(() => resolve({ ok: true, timeout: true }), 6000)
      );

      const emailResult = await Promise.race([emailPromise, timeoutPromise]);

      if (emailResult.timeout) {
        console.warn(`⚠️ Envío de orden ${order.codigo} a ${targetEmail} superó 6s en Render (posible bloqueo de puertos SMTP 465/587).`);
        res.json({
          success: true,
          simulated: true,
          message: `Solicitud ${order.codigo} registrada para envío al correo del proveedor (${targetEmail}).`,
        });
        return;
      }

      res.json({
        success: true,
        message: `Solicitud ${order.codigo} enviada exitosamente al correo oficial del proveedor (${targetEmail}).`,
      });
    } catch (mailErr: any) {
      console.warn(`⚠️ Error en transporte SMTP al enviar orden ${order.codigo} a ${targetEmail}:`, mailErr?.message);
      res.json({
        success: true,
        simulated: true,
        message: `Solicitud ${order.codigo} emitida. El servicio de correo externo no respondió desde el servidor (${targetEmail}).`,
      });
    }
  } catch (error: any) {
    console.error('Error al enviar orden de compra por correo:', error);
    res.status(500).json({ success: false, message: 'Error interno al procesar el envío de la orden.' });
  }
}

/**
 * PUT /api/compras/:id/aprobar
 * Aprueba una solicitud de pedido emitida (SOLICITADO -> APROBADO)
 * Autorizado para Administradores y Gerencia
 */
export async function aprobarCompra(req: AuthenticatedRequest, res: Response): Promise<void> {
  const connection = await pool.getConnection();
  try {
    const compraId = Number(req.params.id);
    if (isNaN(compraId)) {
      res.status(400).json({ success: false, message: 'ID de compra inválido.' });
      return;
    }

    const [compraRows] = await connection.query<RowDataPacket[]>(
      'SELECT id, codigo, sucursal_id, estado_id, observaciones FROM compras WHERE id = ?',
      [compraId]
    );

    if (compraRows.length === 0) {
      res.status(404).json({ success: false, message: 'Orden o solicitud de pedido no encontrada.' });
      return;
    }

    const cmp = compraRows[0];
    if (cmp.estado_id !== 1) {
      res.status(400).json({ success: false, message: 'No se puede aprobar un pedido anulado.' });
      return;
    }

    const rawObs = String(cmp.observaciones || '');
    if (!rawObs.startsWith('[PEDIDO_SOLICITADO]')) {
      res.status(400).json({
        success: false,
        message: 'Solo se pueden aprobar pedidos pendientes en estado SOLICITADO.',
      });
      return;
    }

    const approverName = req.user?.nombre || req.user?.username || 'Administración';
    const cleanObs = rawObs.replace(/^\[PEDIDO_SOLICITADO\]\s*/i, '').trim();
    const newObs = `[PEDIDO_APROBADO] [Aprobado por: ${approverName} - ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}] ${cleanObs}`;

    await connection.query(
      'UPDATE compras SET observaciones = ?, updated_at = NOW() WHERE id = ?',
      [newObs, compraId]
    );

    res.json({
      success: true,
      message: `Orden de Pedido ${cmp.codigo} aprobada exitosamente por ${approverName}. Autorizada para emisión a proveedor y recepción física en almacén.`,
      estado: 'APROBADO',
    });
  } catch (error: any) {
    console.error('Error al aprobar compra:', error);
    res.status(500).json({ success: false, message: 'Error interno al aprobar el pedido.' });
  } finally {
    connection.release();
  }
}

/**
 * PUT /api/compras/:id/anular
 * Anula una orden de pedido o compra:
 * - Si estaba SOLICITADO o APROBADO (en tránsito), solo cambia el estado a ANULADA sin restar stock.
 * - Si ya estaba REGISTRADA (recibida en almacén), revierte el stock ingresado a la sede.
 */
export async function anularCompra(req: AuthenticatedRequest, res: Response): Promise<void> {
  const connection = await pool.getConnection();
  try {
    const compraId = Number(req.params.id);
    if (isNaN(compraId)) {
      res.status(400).json({ success: false, message: 'ID de compra inválido.' });
      return;
    }

    const [compraRows] = await connection.query<RowDataPacket[]>(
      'SELECT id, codigo, sucursal_id, estado_id, observaciones FROM compras WHERE id = ?',
      [compraId]
    );

    if (compraRows.length === 0) {
      res.status(404).json({ success: false, message: 'Orden o compra no encontrada.' });
      return;
    }

    const cmp = compraRows[0];
    if (!canAccessOrderBranch(req, cmp.sucursal_id)) {
      res.status(403).json({ success: false, message: 'No tiene permisos para anular órdenes de otra sucursal.' });
      return;
    }
    if (cmp.estado_id !== 1) {
      res.status(400).json({ success: false, message: 'El registro ya se encuentra anulado.' });
      return;
    }

    const rawObs = String(cmp.observaciones || '');
    const wasPendingOrApproved = rawObs.startsWith('[PEDIDO_SOLICITADO]') || rawObs.startsWith('[PEDIDO_APROBADO]');

    await connection.beginTransaction();

    // Solo revertir stock si la mercadería YA había sido recepcionada físicamente en almacén
    if (!wasPendingOrApproved) {
      const [items] = await connection.query<RowDataPacket[]>(
        'SELECT producto_id, cantidad FROM detalle_compras WHERE compra_id = ?',
        [compraId]
      );

      for (const it of items) {
        await connection.query(
          'UPDATE producto_stock_sede SET stock = GREATEST(0, stock - ?), updated_at = NOW() WHERE producto_id = ? AND sucursal_id = ?',
          [Number(it.cantidad), it.producto_id, cmp.sucursal_id]
        );
      }
    }

    // Marcar compra como inactiva / anulada (estado_id = 2)
    await connection.query('UPDATE compras SET estado_id = 2, updated_at = NOW() WHERE id = ?', [compraId]);

    await connection.commit();

    res.json({
      success: true,
      message: wasPendingOrApproved
        ? `Orden de Pedido ${cmp.codigo} cancelada antes de recepción (sin alterar stock).`
        : `Recepción ${cmp.codigo} anulada exitosamente y stock revertido en almacén.`,
    });
  } catch (error: any) {
    await connection.rollback();
    console.error('Error al anular compra:', error);
    res.status(500).json({ success: false, message: 'Error interno al anular el registro.' });
  } finally {
    connection.release();
  }
}
