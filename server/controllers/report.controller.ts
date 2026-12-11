import { Response } from 'express';
import ExcelJS from 'exceljs';
import { pool } from '../config/db';
import { RowDataPacket } from 'mysql2';
import { AuthenticatedRequest } from '../middlewares/auth';

const isGlobalAdminRole = (rol?: string) => String(rol || '').toUpperCase() === 'SUPERADMIN';

const getTodayLimaIso = (): string => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value || '2026';
  const m = parts.find((p) => p.type === 'month')?.value || '01';
  const d = parts.find((p) => p.type === 'day')?.value || '01';
  return `${y}-${m}-${d}`;
};

const isValidIsoDate = (val: unknown): val is string =>
  typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());

const formatLimaDateTime = (raw?: string | Date | null): string => {
  if (!raw) return '-';
  try {
    const dt = raw instanceof Date ? raw : new Date(raw);
    if (isNaN(dt.getTime())) return String(raw);
    return dt.toLocaleString('es-PE', {
      timeZone: 'America/Lima',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return String(raw);
  }
};

async function buildReportPayload(req: AuthenticatedRequest) {
  const today = getTodayLimaIso();
  const fechaInicio = isValidIsoDate(req.query.fechaInicio) ? String(req.query.fechaInicio).trim() : today;
  const fechaFin = isValidIsoDate(req.query.fechaFin) ? String(req.query.fechaFin).trim() : today;

  const isGlobalAdmin = isGlobalAdminRole(req.user?.rol);
  const userBranchId = req.user?.sucursalId ? Number(req.user.sucursalId) : null;
  const rawSedeParam = req.query.sucursal_id ? String(req.query.sucursal_id).toUpperCase() : 'ALL';
  const requestedSedeId =
    rawSedeParam !== 'ALL' && rawSedeParam !== 'TODOS' && !isNaN(Number(rawSedeParam))
      ? Number(rawSedeParam)
      : null;

  const effectiveSedeId = !isGlobalAdmin && userBranchId ? userBranchId : requestedSedeId;

  // 1. Sucursales activas
  const [sucursalesRows] = await pool.query<RowDataPacket[]>(
    `SELECT s.id, s.codigo, s.nombre, s.direccion
     FROM sucursales s
     INNER JOIN estados e ON s.estado_id = e.id
     WHERE e.nombre = 'ACTIVO'
     ${effectiveSedeId ? 'AND s.id = ?' : ''}
     ORDER BY s.id ASC`,
    effectiveSedeId ? [effectiveSedeId] : []
  );

  const sedeNombreLabel = effectiveSedeId
    ? sucursalesRows[0]?.nombre || `Sede #${effectiveSedeId}`
    : 'Todas las Sedes (Consolidado)';

  // 2. VENTAS del período
  const ventasParams: any[] = [fechaInicio, fechaFin];
  let ventasSql = `
    SELECT
      v.id,
      v.codigo_comprobante AS codigoComprobante,
      tc.codigo AS tipoComprobanteCodigo,
      tc.nombre AS tipoComprobanteNombre,
      v.sucursal_id AS sucursalId,
      COALESCE(s.nombre, 'Principal - Chiclayo Centro') AS sucursalNombre,
      COALESCE(NULLIF(TRIM(c.razon_social), ''), CONCAT(COALESCE(per.nombres, ''), ' ', COALESCE(per.apellidos, '')), 'Cliente General') AS clienteNombre,
      COALESCE(c.ruc, per.dni, '') AS clienteDocumento,
      COALESCE(u.nombre_completo, 'Vendedor') AS vendedorNombre,
      mp.codigo AS metodoPagoCodigo,
      mp.nombre AS metodoPagoNombre,
      v.subtotal,
      v.igv,
      v.total,
      e.nombre AS estado,
      v.estado_id AS estadoId,
      v.fecha_venta AS fechaVenta,
      v.observaciones,
      COUNT(dv.id) AS totalItems,
      COALESCE(SUM(dv.cantidad), 0) AS totalUnidades
    FROM ventas v
    INNER JOIN tipos_comprobante tc ON v.tipo_comprobante_id = tc.id
    INNER JOIN estados e ON v.estado_id = e.id
    INNER JOIN metodos_pago mp ON v.metodo_pago_id = mp.id
    LEFT JOIN clientes c ON v.cliente_id = c.id_cliente
    LEFT JOIN personas per ON c.id_persona = per.id_persona
    LEFT JOIN sucursales s ON v.sucursal_id = s.id
    LEFT JOIN usuarios u ON v.usuario_id = u.id
    LEFT JOIN detalle_ventas dv ON dv.venta_id = v.id
    WHERE DATE(v.fecha_venta) BETWEEN ? AND ?
  `;
  if (effectiveSedeId) {
    ventasSql += ' AND v.sucursal_id = ?';
    ventasParams.push(effectiveSedeId);
  }
  ventasSql += `
    GROUP BY v.id, v.codigo_comprobante, tc.codigo, tc.nombre, v.sucursal_id, s.nombre,
             c.razon_social, per.nombres, per.apellidos, c.ruc, per.dni, u.nombre_completo,
             mp.codigo, mp.nombre, v.subtotal, v.igv, v.total, e.nombre, v.estado_id, v.fecha_venta, v.observaciones
    ORDER BY v.fecha_venta DESC, v.id DESC
  `;

  const [ventasRows] = await pool.query<RowDataPacket[]>(ventasSql, ventasParams);

  const ventasDetalle = ventasRows.map((r) => {
    const opMatch = String(r.observaciones || '').match(/\[OP:\s*([^\]]+)\]/i);
    return {
      id: r.id,
      codigoComprobante: r.codigoComprobante,
      tipoComprobante: r.tipoComprobanteNombre || r.tipoComprobanteCodigo,
      sucursalId: Number(r.sucursalId) || 1,
      sucursalNombre: r.sucursalNombre,
      clienteNombre: String(r.clienteNombre || 'Cliente General').trim(),
      clienteDocumento: r.clienteDocumento || '',
      vendedorNombre: r.vendedorNombre,
      metodoPago: r.metodoPagoNombre || r.metodoPagoCodigo || 'Efectivo',
      codigoOperacion: opMatch ? opMatch[1].trim() : '',
      subtotal: Number(r.subtotal) || 0,
      igv: Number(r.igv) || 0,
      total: Number(r.total) || 0,
      estado: r.estado === 'ANULADO' || Number(r.estadoId) === 2 ? 'ANULADO' : 'EMITIDO',
      fechaVenta: r.fechaVenta,
      totalItems: Number(r.totalItems) || 0,
      totalUnidades: Number(r.totalUnidades) || 0,
    };
  });

  const ventasValidas = ventasDetalle.filter((v) => v.estado !== 'ANULADO');
  const ventasAnuladas = ventasDetalle.filter((v) => v.estado === 'ANULADO');
  const totalVendido = ventasValidas.reduce((acc, v) => acc + v.total, 0);
  const ticketPromedio = ventasValidas.length > 0 ? totalVendido / ventasValidas.length : 0;

  const metodosMap = new Map<string, { metodo: string; cantidad: number; total: number }>();
  for (const v of ventasValidas) {
    const key = v.metodoPago || 'Otros';
    const entry = metodosMap.get(key) || { metodo: key, cantidad: 0, total: 0 };
    entry.cantidad += 1;
    entry.total += v.total;
    metodosMap.set(key, entry);
  }
  const ventasPorMetodoPago = Array.from(metodosMap.values()).sort((a, b) => b.total - a.total);

  // 3. PRÉSTAMOS Y TRASLADOS ENTRE SEDES
  const movParams: any[] = [fechaInicio, fechaFin];
  let movSql = `
    SELECT
      m.id,
      m.codigo,
      m.tipo,
      m.producto_id AS productoId,
      p.codigo AS productoCodigo,
      p.nombre AS productoNombre,
      m.sede_origen_id AS sedeOrigenId,
      so.nombre AS sedeOrigenNombre,
      m.sede_destino_id AS sedeDestinoId,
      sd.nombre AS sedeDestinoNombre,
      m.cantidad,
      m.solicitado_por AS solicitadoPor,
      m.aprobado_por AS aprobadoPor,
      m.recibido_por AS recibidoPor,
      em.codigo AS estadoCodigo,
      em.nombre AS estadoNombre,
      m.motivo,
      m.fecha_solicitud AS fechaSolicitud,
      m.fecha_recepcion AS fechaRecepcion,
      m.fecha_devolucion AS fechaDevolucion,
      m.created_at AS createdAt
    FROM movimientos_inventario m
    INNER JOIN productos p ON m.producto_id = p.id
    INNER JOIN sucursales so ON m.sede_origen_id = so.id
    INNER JOIN sucursales sd ON m.sede_destino_id = sd.id
    INNER JOIN estados_movimiento em ON m.estado_movimiento_id = em.id
    WHERE DATE(COALESCE(m.fecha_solicitud, m.created_at)) BETWEEN ? AND ?
  `;
  if (effectiveSedeId) {
    movSql += ' AND (m.sede_origen_id = ? OR m.sede_destino_id = ?)';
    movParams.push(effectiveSedeId, effectiveSedeId);
  }
  movSql += ' ORDER BY m.id DESC';

  const [movRows] = await pool.query<RowDataPacket[]>(movSql, movParams);

  const movimientosDetalle = movRows.map((m) => ({
    id: m.id,
    codigo: m.codigo,
    tipo: (m.tipo || 'PRESTAMO') as 'PRESTAMO' | 'TRASLADO',
    productoCodigo: m.productoCodigo || '',
    productoNombre: m.productoNombre || 'Producto',
    sedeOrigenId: Number(m.sedeOrigenId),
    sedeOrigenNombre: m.sedeOrigenNombre,
    sedeDestinoId: Number(m.sedeDestinoId),
    sedeDestinoNombre: m.sedeDestinoNombre,
    cantidad: Number(m.cantidad) || 0,
    solicitadoPor: m.solicitadoPor || '-',
    aprobadoPor: m.aprobadoPor || '-',
    recibidoPor: m.recibidoPor || '-',
    estadoCodigo: String(m.estadoCodigo || 'SOLICITADO').toUpperCase(),
    estadoNombre: m.estadoNombre || m.estadoCodigo || 'Solicitado',
    motivo: m.motivo || '',
    fechaSolicitud: m.fechaSolicitud || m.createdAt,
    fechaRecepcion: m.fechaRecepcion || null,
    fechaDevolucion: m.fechaDevolucion || null,
  }));

  const totalPrestamos = movimientosDetalle.filter((m) => m.tipo === 'PRESTAMO').length;
  const totalTraslados = movimientosDetalle.filter((m) => m.tipo === 'TRASLADO').length;
  const movimientosPendientes = movimientosDetalle.filter(
    (m) =>
      !['DEVUELTO', 'RECHAZADO', 'CANCELADO', 'COMPLETADO'].includes(m.estadoCodigo) &&
      !(m.tipo === 'TRASLADO' && m.estadoCodigo === 'RECIBIDO')
  ).length;
  const totalUnidadesMovidas = movimientosDetalle.reduce((acc, m) => acc + m.cantidad, 0);

  // 4. PEDIDOS A PROVEEDORES
  const compParams: any[] = [fechaInicio, fechaFin];
  let compSql = `
    SELECT
      c.id,
      c.codigo AS codigoComprobante,
      c.proveedor_id AS proveedorId,
      p.ruc AS proveedorRuc,
      p.razon_social AS proveedorRazonSocial,
      c.sucursal_id AS sucursalId,
      COALESCE(s.nombre, 'Principal - Chiclayo Centro') AS sucursalNombre,
      COALESCE(u.nombre_completo, 'Administrador') AS compradorNombre,
      c.total,
      e.nombre AS estadoDb,
      c.estado_id AS estadoId,
      c.fecha_compra AS fechaCompra,
      c.observaciones
    FROM compras c
    INNER JOIN proveedores p ON c.proveedor_id = p.id
    LEFT JOIN sucursales s ON c.sucursal_id = s.id
    LEFT JOIN usuarios u ON c.usuario_id = u.id
    INNER JOIN estados e ON c.estado_id = e.id
    WHERE DATE(c.fecha_compra) BETWEEN ? AND ?
  `;
  if (effectiveSedeId) {
    compSql += ' AND c.sucursal_id = ?';
    compParams.push(effectiveSedeId);
  }
  compSql += ' ORDER BY c.fecha_compra DESC, c.id DESC';

  const [comprasRows] = await pool.query<RowDataPacket[]>(compSql, compParams);

  const compraItemsMap = new Map<
    number,
    Array<{
      codigo: string;
      nombre: string;
      categoria: string;
      marca: string;
      cantidad: number;
      precioUnitario: number;
      subtotal: number;
      tipoDestino: string;
    }>
  >();

  if (comprasRows.length > 0) {
    const compraIds = comprasRows.map((c) => c.id);
    const [cItems] = await pool.query<RowDataPacket[]>(
      `SELECT
         dc.compra_id AS compraId,
         pr.codigo,
         pr.nombre,
         pr.tipo_destino AS tipoDestino,
         cat.nombre AS categoria,
         m.nombre AS marca,
         dc.cantidad,
         dc.precio_costo_unit AS precioUnitario,
         dc.subtotal
       FROM detalle_compras dc
       INNER JOIN productos pr ON dc.producto_id = pr.id
       INNER JOIN categorias cat ON pr.categoria_id = cat.id
       INNER JOIN marcas m ON pr.marca_id = m.id
       WHERE dc.compra_id IN (?)
       ORDER BY dc.id ASC`,
      [compraIds]
    );

    for (const it of cItems) {
      if (!compraItemsMap.has(it.compraId)) compraItemsMap.set(it.compraId, []);
      compraItemsMap.get(it.compraId)!.push({
        codigo: it.codigo || '',
        nombre: it.nombre || 'Producto',
        categoria: it.categoria || '',
        marca: it.marca || '',
        cantidad: Number(it.cantidad) || 0,
        precioUnitario: Number(it.precioUnitario) || 0,
        subtotal: Number(it.subtotal) || 0,
        tipoDestino: it.tipoDestino || 'VENTA',
      });
    }
  }

  const pedidosDetalle = comprasRows.map((c) => {
    const rawObs = String(c.observaciones || '');
    const isAnulado = c.estadoDb === 'ANULADO' || Number(c.estadoId) === 2;
    const isPendingOrder = rawObs.startsWith('[PEDIDO_SOLICITADO]');
    const isApprovedOrder = rawObs.startsWith('[PEDIDO_APROBADO]');
    const isArrivalRegistered = rawObs.startsWith('[LLEGADA_REGISTRADA]');
    const isReceived = rawObs.startsWith('[RECIBIDO_ALMACEN]');

    let estadoFlujo: 'PENDIENTE' | 'APROBADO' | 'LLEGO_EN_REVISION' | 'INGRESADO_STOCK' | 'ANULADO' = 'INGRESADO_STOCK';
    let estadoEtiqueta = 'Ingresado al Stock';
    let llego = true;

    if (isAnulado) {
      estadoFlujo = 'ANULADO';
      estadoEtiqueta = 'Anulado';
      llego = false;
    } else if (isPendingOrder) {
      estadoFlujo = 'PENDIENTE';
      estadoEtiqueta = 'Pedido Solicitado (Pendiente)';
      llego = false;
    } else if (isApprovedOrder) {
      estadoFlujo = 'APROBADO';
      estadoEtiqueta = 'Pedido Aprobado (En Camino)';
      llego = false;
    } else if (isArrivalRegistered) {
      estadoFlujo = 'LLEGO_EN_REVISION';
      estadoEtiqueta = 'Llegó a Almacén (En Revisión)';
      llego = true;
    } else if (isReceived) {
      estadoFlujo = 'INGRESADO_STOCK';
      estadoEtiqueta = 'Llegó e Ingresó al Stock';
      llego = true;
    }

    const matchGuia = rawObs.match(/\[GU[ÍI]A:\s*([^\]]+)\]/i);
    const matchFactura = rawObs.match(/\[FACTURA:\s*([^\]]+)\]/i);
    const matchLlegada = rawObs.match(/\[Llegada:\s*([^\]]+)\]/i);
    const matchRecep = rawObs.match(/\[Recepcionado por:\s*([^\]]+)\]/i);

    const items = compraItemsMap.get(c.id) || [];
    const totalUnidades = items.reduce((sum, x) => sum + x.cantidad, 0);

    return {
      id: c.id,
      codigo: c.codigoComprobante,
      proveedorId: Number(c.proveedorId),
      proveedorRuc: c.proveedorRuc || '',
      proveedorRazonSocial: c.proveedorRazonSocial || 'Proveedor',
      sucursalId: Number(c.sucursalId) || 1,
      sucursalNombre: c.sucursalNombre,
      compradorNombre: c.compradorNombre,
      total: Number(c.total) || 0,
      fechaCompra: c.fechaCompra,
      estadoFlujo,
      estadoEtiqueta,
      llego,
      guiaRemision: matchGuia ? matchGuia[1].trim() : '',
      facturaProveedor: matchFactura ? matchFactura[1].trim() : '',
      llegadaInfo: matchLlegada ? matchLlegada[1].trim() : '',
      recepcionInfo: matchRecep ? matchRecep[1].trim() : '',
      totalUnidades,
      items,
    };
  });

  const pedidosActivos = pedidosDetalle.filter((p) => p.estadoFlujo !== 'ANULADO');
  const pedidosLlegados = pedidosActivos.filter((p) => p.llego);
  const pedidosPendientes = pedidosActivos.filter((p) => !p.llego);
  const totalPedidosMonto = pedidosActivos.reduce((acc, p) => acc + p.total, 0);
  const totalLlegadosMonto = pedidosLlegados.reduce((acc, p) => acc + p.total, 0);

  // 5. REPUESTOS RETIRADOS / SOLICITADOS POR TÉCNICOS (control de quién jaló cada repuesto)
  let repuestosRows: RowDataPacket[] = [];
  try {
    const repParams: any[] = [fechaInicio, fechaFin];
    let repSql = `
      SELECT
        orp.id,
        orp.orden_id AS ordenId,
        os.codigo AS ordenCodigo,
        os.sucursal_id AS sucursalId,
        COALESCE(s.nombre, 'Principal - Chiclayo Centro') AS sucursalNombre,
        COALESCE(orp.solicitado_por_id, os.usuario_tecnico_id) AS tecnicoId,
        COALESCE(uSol.nombre_completo, uTec.nombre_completo, 'Técnico no asignado') AS tecnicoNombre,
        CONCAT(COALESCE(eq.marca, ''), ' ', COALESCE(eq.modelo, '')) AS equipoNombre,
        COALESCE(NULLIF(TRIM(c.razon_social), ''), CONCAT(COALESCE(per.nombres, ''), ' ', COALESCE(per.apellidos, '')), 'Cliente') AS clienteNombre,
        COALESCE(orp.codigo, pr.codigo, '-') AS productoCodigo,
        orp.descripcion,
        orp.cantidad,
        orp.precio_unitario AS precioUnitario,
        orp.total,
        orp.descontado_stock AS descontadoStock,
        COALESCE(eos.nombre, 'En proceso') AS estadoOrden,
        COALESCE(orp.fecha_registro, os.updated_at, os.fecha_ingreso) AS fechaRegistro
      FROM orden_repuestos orp
      INNER JOIN ordenes_servicio os ON orp.orden_id = os.id
      LEFT JOIN sucursales s ON os.sucursal_id = s.id
      LEFT JOIN usuarios uSol ON orp.solicitado_por_id = uSol.id
      LEFT JOIN usuarios uTec ON os.usuario_tecnico_id = uTec.id
      LEFT JOIN equipos eq ON os.equipo_id = eq.id
      LEFT JOIN clientes c ON os.cliente_id = c.id_cliente
      LEFT JOIN personas per ON c.id_persona = per.id_persona
      LEFT JOIN productos pr ON orp.producto_id = pr.id
      LEFT JOIN estados_orden_servicio eos ON os.estado_orden_id = eos.id
      WHERE DATE(COALESCE(orp.fecha_registro, os.updated_at, os.fecha_ingreso)) BETWEEN ? AND ?
    `;
    if (effectiveSedeId) {
      repSql += ' AND os.sucursal_id = ?';
      repParams.push(effectiveSedeId);
    }
    repSql += ' ORDER BY fechaRegistro DESC, orp.id DESC';
    const [rows] = await pool.query<RowDataPacket[]>(repSql, repParams);
    repuestosRows = rows;
  } catch {
    // Fallback si las columnas solicitado_por_id / fecha_registro aún no existen
    const repParams: any[] = [fechaInicio, fechaFin];
    let repSql = `
      SELECT
        orp.id,
        orp.orden_id AS ordenId,
        os.codigo AS ordenCodigo,
        os.sucursal_id AS sucursalId,
        COALESCE(s.nombre, 'Principal - Chiclayo Centro') AS sucursalNombre,
        os.usuario_tecnico_id AS tecnicoId,
        COALESCE(uTec.nombre_completo, 'Técnico no asignado') AS tecnicoNombre,
        CONCAT(COALESCE(eq.marca, ''), ' ', COALESCE(eq.modelo, '')) AS equipoNombre,
        COALESCE(NULLIF(TRIM(c.razon_social), ''), CONCAT(COALESCE(per.nombres, ''), ' ', COALESCE(per.apellidos, '')), 'Cliente') AS clienteNombre,
        COALESCE(orp.codigo, pr.codigo, '-') AS productoCodigo,
        orp.descripcion,
        orp.cantidad,
        orp.precio_unitario AS precioUnitario,
        orp.total,
        orp.descontado_stock AS descontadoStock,
        COALESCE(eos.nombre, 'En proceso') AS estadoOrden,
        COALESCE(os.updated_at, os.fecha_ingreso) AS fechaRegistro
      FROM orden_repuestos orp
      INNER JOIN ordenes_servicio os ON orp.orden_id = os.id
      LEFT JOIN sucursales s ON os.sucursal_id = s.id
      LEFT JOIN usuarios uTec ON os.usuario_tecnico_id = uTec.id
      LEFT JOIN equipos eq ON os.equipo_id = eq.id
      LEFT JOIN clientes c ON os.cliente_id = c.id_cliente
      LEFT JOIN personas per ON c.id_persona = per.id_persona
      LEFT JOIN productos pr ON orp.producto_id = pr.id
      LEFT JOIN estados_orden_servicio eos ON os.estado_orden_id = eos.id
      WHERE DATE(COALESCE(os.updated_at, os.fecha_ingreso)) BETWEEN ? AND ?
    `;
    if (effectiveSedeId) {
      repSql += ' AND os.sucursal_id = ?';
      repParams.push(effectiveSedeId);
    }
    repSql += ' ORDER BY fechaRegistro DESC, orp.id DESC';
    const [rows] = await pool.query<RowDataPacket[]>(repSql, repParams);
    repuestosRows = rows;
  }

  const repuestosDetalle = repuestosRows.map((r) => ({
    id: r.id,
    ordenId: Number(r.ordenId),
    ordenCodigo: r.ordenCodigo || '',
    sucursalId: Number(r.sucursalId) || 1,
    sucursalNombre: r.sucursalNombre,
    tecnicoId: Number(r.tecnicoId) || 0,
    tecnicoNombre: String(r.tecnicoNombre || 'Técnico').trim(),
    equipoNombre: String(r.equipoNombre || 'Equipo').trim(),
    clienteNombre: String(r.clienteNombre || 'Cliente').trim(),
    productoCodigo: r.productoCodigo || '-',
    descripcion: r.descripcion || 'Repuesto',
    cantidad: Number(r.cantidad) || 1,
    precioUnitario: Number(r.precioUnitario) || 0,
    total: Number(r.total) || 0,
    descontadoStock: Boolean(r.descontadoStock) || Number(r.descontadoStock) === 1,
    estadoOrden: r.estadoOrden || 'En proceso',
    fechaRegistro: r.fechaRegistro,
  }));

  const tecnicosRepMap = new Map<
    string,
    {
      tecnicoId: number;
      tecnicoNombre: string;
      totalSolicitudes: number;
      unidadesDescontadas: number;
      unidadesReservadas: number;
      montoTotal: number;
    }
  >();

  for (const r of repuestosDetalle) {
    const key = `${r.tecnicoId}-${r.tecnicoNombre}`;
    const entry = tecnicosRepMap.get(key) || {
      tecnicoId: r.tecnicoId,
      tecnicoNombre: r.tecnicoNombre,
      totalSolicitudes: 0,
      unidadesDescontadas: 0,
      unidadesReservadas: 0,
      montoTotal: 0,
    };
    entry.totalSolicitudes += 1;
    if (r.descontadoStock) entry.unidadesDescontadas += r.cantidad;
    else entry.unidadesReservadas += r.cantidad;
    entry.montoTotal += r.total;
    tecnicosRepMap.set(key, entry);
  }
  const repuestosPorTecnico = Array.from(tecnicosRepMap.values()).sort((a, b) => b.montoTotal - a.montoTotal);
  const unidadesRepuestosDescontadas = repuestosDetalle
    .filter((r) => r.descontadoStock)
    .reduce((sum, r) => sum + r.cantidad, 0);
  const montoRepuestosTecnicos = repuestosDetalle.reduce((sum, r) => sum + r.total, 0);

  // 6. CONSOLIDADO COMPARATIVO POR SEDE
  const sedesMap = new Map<
    number,
    {
      sucursalId: number;
      sucursalNombre: string;
      ventasCantidad: number;
      ventasTotal: number;
      prestamosEnviados: number;
      prestamosRecibidos: number;
      trasladosEnviados: number;
      trasladosRecibidos: number;
      pedidosTotalCantidad: number;
      pedidosLlegadosCantidad: number;
      pedidosPendientesCantidad: number;
      pedidosMontoTotal: number;
      repuestosRetiradosUnidades: number;
    }
  >();

  const makeSedeRow = (id: number, nombre: string) => ({
    sucursalId: id,
    sucursalNombre: nombre || `Sede #${id}`,
    ventasCantidad: 0,
    ventasTotal: 0,
    prestamosEnviados: 0,
    prestamosRecibidos: 0,
    trasladosEnviados: 0,
    trasladosRecibidos: 0,
    pedidosTotalCantidad: 0,
    pedidosLlegadosCantidad: 0,
    pedidosPendientesCantidad: 0,
    pedidosMontoTotal: 0,
    repuestosRetiradosUnidades: 0,
  });

  for (const s of sucursalesRows) {
    sedesMap.set(Number(s.id), makeSedeRow(Number(s.id), s.nombre));
  }

  const ensureSede = (id: number, nombre: string) => {
    if (!sedesMap.has(id)) sedesMap.set(id, makeSedeRow(id, nombre));
    return sedesMap.get(id)!;
  };

  for (const v of ventasValidas) {
    const s = ensureSede(v.sucursalId, v.sucursalNombre);
    s.ventasCantidad += 1;
    s.ventasTotal += v.total;
  }

  for (const m of movimientosDetalle) {
    if (!effectiveSedeId || m.sedeOrigenId === effectiveSedeId) {
      const so = ensureSede(m.sedeOrigenId, m.sedeOrigenNombre);
      if (m.tipo === 'PRESTAMO') so.prestamosEnviados += 1;
      else so.trasladosEnviados += 1;
    }
    if (!effectiveSedeId || m.sedeDestinoId === effectiveSedeId) {
      const sd = ensureSede(m.sedeDestinoId, m.sedeDestinoNombre);
      if (m.tipo === 'PRESTAMO') sd.prestamosRecibidos += 1;
      else sd.trasladosRecibidos += 1;
    }
  }

  for (const p of pedidosActivos) {
    const s = ensureSede(p.sucursalId, p.sucursalNombre);
    s.pedidosTotalCantidad += 1;
    s.pedidosMontoTotal += p.total;
    if (p.llego) s.pedidosLlegadosCantidad += 1;
    else s.pedidosPendientesCantidad += 1;
  }

  for (const r of repuestosDetalle) {
    const s = ensureSede(r.sucursalId, r.sucursalNombre);
    s.repuestosRetiradosUnidades += r.cantidad;
  }

  const comparativaSedes = Array.from(sedesMap.values()).sort((a, b) => b.ventasTotal - a.ventasTotal);

  return {
    filtros: {
      fechaInicio,
      fechaFin,
      sucursalId: effectiveSedeId,
      sedeNombre: sedeNombreLabel,
    },
    kpis: {
      totalVendido,
      cantidadVentas: ventasValidas.length,
      cantidadVentasAnuladas: ventasAnuladas.length,
      ticketPromedio,
      totalMovimientos: movimientosDetalle.length,
      totalPrestamos,
      totalTraslados,
      movimientosPendientes,
      totalUnidadesMovidas,
      totalPedidos: pedidosActivos.length,
      pedidosLlegados: pedidosLlegados.length,
      pedidosPendientes: pedidosPendientes.length,
      totalPedidosMonto,
      totalLlegadosMonto,
      totalRepuestosTecnicos: repuestosDetalle.length,
      unidadesRepuestosDescontadas,
      montoRepuestosTecnicos,
    },
    comparativaSedes,
    ventas: {
      porMetodoPago: ventasPorMetodoPago,
      detalle: ventasDetalle,
    },
    movimientos: {
      detalle: movimientosDetalle,
    },
    pedidos: {
      detalle: pedidosDetalle,
    },
    repuestosTecnicos: {
      porTecnico: repuestosPorTecnico,
      detalle: repuestosDetalle,
    },
  };
}

/**
 * GET /api/reportes/resumen
 */
export async function getResumenReportes(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const payload = await buildReportPayload(req);
    res.json({ success: true, ...payload });
  } catch (error: any) {
    console.error('Error al generar reporte gerencial:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno al consultar los datos del reporte.',
    });
  }
}

/**
 * Helper de estilo corporativo para hojas de ExcelJS
 */
function setupStyledSheet(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  title: string,
  subtitle: string,
  columns: Array<{ header: string; key: string; width: number; numFmt?: string; align?: 'left' | 'center' | 'right' }>,
  rows: Array<Record<string, any>>,
  totalsRow?: Record<string, any>
) {
  const ws = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 4 }],
  });

  const colCount = columns.length;
  const lastColLetter = ws.getColumn(colCount).letter;

  // Fila 1: Banner corporativo
  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = `MG SOLUTIONS GROUP S.A.C. — ${title}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00346F' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Fila 2: Subtítulo con filtros
  ws.mergeCells(`A2:${lastColLetter}2`);
  const subCell = ws.getCell('A2');
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF1E3A5F' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF4FF' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 8;

  // Configurar anchos de columnas
  columns.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width;
  });

  // Fila 4: Encabezados de tabla
  const headerRow = ws.getRow(4);
  headerRow.height = 24;
  columns.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D469B' } };
    cell.alignment = { vertical: 'middle', horizontal: col.align || 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF00346F' } },
      bottom: { style: 'medium', color: { argb: 'FF00346F' } },
      left: { style: 'thin', color: { argb: 'FF1E56A0' } },
      right: { style: 'thin', color: { argb: 'FF1E56A0' } },
    };
  });

  // AutoFilter en fila 4
  ws.autoFilter = `A4:${lastColLetter}4`;

  // Filas de datos
  rows.forEach((rowObj, idx) => {
    const r = ws.addRow(columns.map((c) => rowObj[c.key] ?? ''));
    r.height = 20;
    const isEven = idx % 2 === 1;
    columns.forEach((col, i) => {
      const cell = r.getCell(i + 1);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      if (col.numFmt) cell.numFmt = col.numFmt;
      cell.alignment = { vertical: 'middle', horizontal: col.align || 'left' };
      cell.border = {
        top: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'hair', color: { argb: 'FFE2E8F0' } },
        right: { style: 'hair', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Fila de totales
  if (totalsRow) {
    const tRow = ws.addRow(columns.map((c) => totalsRow[c.key] ?? ''));
    tRow.height = 23;
    columns.forEach((col, i) => {
      const cell = tRow.getCell(i + 1);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF00346F' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      if (col.numFmt) cell.numFmt = col.numFmt;
      cell.alignment = { vertical: 'middle', horizontal: col.align || 'left' };
      cell.border = {
        top: { style: 'medium', color: { argb: 'FF00346F' } },
        bottom: { style: 'double', color: { argb: 'FF00346F' } },
      };
    });
  }
}

/**
 * GET /api/reportes/excel
 * Genera y descarga un archivo .xlsx profesional con 5 hojas estilizadas
 */
export async function exportarReportesExcel(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const data = await buildReportPayload(req);
    const { fechaInicio, fechaFin, sedeNombre } = data.filtros;
    const generadoPor = req.user?.nombreCompleto || 'Usuario';
    const generadoEn = formatLimaDateTime(new Date());
    const subtitle = `Sede: ${sedeNombre}  |  Período: ${fechaInicio} al ${fechaFin}  |  Generado por: ${generadoPor} (${generadoEn})`;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'MG Solutions ERP';
    workbook.created = new Date();

    const MONEY_FMT = '"S/ "#,##0.00';
    const INT_FMT = '#,##0';

    // Hoja 1: Resumen por Sede
    setupStyledSheet(
      workbook,
      'Resumen por Sede',
      'RESUMEN COMPARATIVO POR SEDE',
      subtitle,
      [
        { header: 'Sede / Sucursal', key: 'sucursalNombre', width: 28 },
        { header: 'Ventas (#)', key: 'ventasCantidad', width: 13, numFmt: INT_FMT, align: 'right' },
        { header: 'Total Vendido', key: 'ventasTotal', width: 18, numFmt: MONEY_FMT, align: 'right' },
        { header: 'Préstamos Env.', key: 'prestamosEnviados', width: 15, numFmt: INT_FMT, align: 'center' },
        { header: 'Préstamos Rec.', key: 'prestamosRecibidos', width: 15, numFmt: INT_FMT, align: 'center' },
        { header: 'Traslados Env.', key: 'trasladosEnviados', width: 15, numFmt: INT_FMT, align: 'center' },
        { header: 'Pedidos Llegaron', key: 'pedidosLlegadosCantidad', width: 17, numFmt: INT_FMT, align: 'center' },
        { header: 'Pedidos Pend.', key: 'pedidosPendientesCantidad', width: 15, numFmt: INT_FMT, align: 'center' },
        { header: 'Monto Pedidos', key: 'pedidosMontoTotal', width: 18, numFmt: MONEY_FMT, align: 'right' },
        { header: 'Repuestos Téc. (Und.)', key: 'repuestosRetiradosUnidades', width: 20, numFmt: INT_FMT, align: 'center' },
      ],
      data.comparativaSedes,
      {
        sucursalNombre: 'TOTAL CONSOLIDADO',
        ventasCantidad: data.kpis.cantidadVentas,
        ventasTotal: data.kpis.totalVendido,
        prestamosEnviados: data.comparativaSedes.reduce((a, s) => a + s.prestamosEnviados, 0),
        prestamosRecibidos: data.comparativaSedes.reduce((a, s) => a + s.prestamosRecibidos, 0),
        trasladosEnviados: data.comparativaSedes.reduce((a, s) => a + s.trasladosEnviados, 0),
        pedidosLlegadosCantidad: data.kpis.pedidosLlegados,
        pedidosPendientesCantidad: data.kpis.pedidosPendientes,
        pedidosMontoTotal: data.kpis.totalPedidosMonto,
        repuestosRetiradosUnidades: data.comparativaSedes.reduce((a, s) => a + s.repuestosRetiradosUnidades, 0),
      }
    );

    // Hoja 2: Ventas
    setupStyledSheet(
      workbook,
      'Ventas',
      'DETALLE DE VENTAS EMITIDAS',
      subtitle,
      [
        { header: 'Comprobante', key: 'codigoComprobante', width: 16 },
        { header: 'Tipo', key: 'tipoComprobante', width: 24 },
        { header: 'Fecha y Hora', key: 'fecha', width: 19, align: 'center' },
        { header: 'Sede', key: 'sucursalNombre', width: 24 },
        { header: 'Cliente', key: 'clienteNombre', width: 32 },
        { header: 'DNI / RUC', key: 'clienteDocumento', width: 14, align: 'center' },
        { header: 'Vendedor', key: 'vendedorNombre', width: 26 },
        { header: 'Método de Pago', key: 'metodoPago', width: 22 },
        { header: 'Cód. Operación', key: 'codigoOperacion', width: 18, align: 'center' },
        { header: 'Und.', key: 'totalUnidades', width: 8, numFmt: INT_FMT, align: 'center' },
        { header: 'Total (S/)', key: 'total', width: 16, numFmt: MONEY_FMT, align: 'right' },
        { header: 'Estado', key: 'estado', width: 12, align: 'center' },
      ],
      data.ventas.detalle.map((v) => ({
        ...v,
        codigoOperacion: v.codigoOperacion || '-',
        fecha: formatLimaDateTime(v.fechaVenta),
      })),
      {
        codigoComprobante: 'TOTAL EMITIDO',
        totalUnidades: data.ventas.detalle
          .filter((v) => v.estado !== 'ANULADO')
          .reduce((a, v) => a + v.totalUnidades, 0),
        total: data.kpis.totalVendido,
      }
    );

    // Hoja 3: Préstamos y Traslados
    setupStyledSheet(
      workbook,
      'Prestamos y Traslados',
      'PRÉSTAMOS Y TRASLADOS ENTRE SEDES',
      subtitle,
      [
        { header: 'Código', key: 'codigo', width: 16 },
        { header: 'Tipo', key: 'tipo', width: 13, align: 'center' },
        { header: 'Fecha Solicitud', key: 'fecha', width: 19, align: 'center' },
        { header: 'Producto', key: 'productoNombre', width: 34 },
        { header: 'Cantidad', key: 'cantidad', width: 11, numFmt: INT_FMT, align: 'center' },
        { header: 'Sede Origen', key: 'sedeOrigenNombre', width: 24 },
        { header: 'Sede Destino', key: 'sedeDestinoNombre', width: 24 },
        { header: 'Solicitado Por', key: 'solicitadoPor', width: 24 },
        { header: 'Aprobado Por', key: 'aprobadoPor', width: 24 },
        { header: 'Estado', key: 'estadoNombre', width: 18, align: 'center' },
        { header: 'Motivo', key: 'motivo', width: 28 },
      ],
      data.movimientos.detalle.map((m) => ({
        ...m,
        fecha: formatLimaDateTime(m.fechaSolicitud),
      })),
      {
        codigo: 'TOTAL MOVIMIENTOS',
        productoNombre: `${data.kpis.totalMovimientos} registros`,
        cantidad: data.kpis.totalUnidadesMovidas,
      }
    );

    // Hoja 4: Pedidos a Proveedores
    setupStyledSheet(
      workbook,
      'Pedidos Proveedores',
      'PEDIDOS A PROVEEDORES (SOLICITADOS VS LLEGADOS)',
      subtitle,
      [
        { header: 'Orden', key: 'codigo', width: 16 },
        { header: 'Fecha Pedido', key: 'fecha', width: 19, align: 'center' },
        { header: 'Sede Destino', key: 'sucursalNombre', width: 24 },
        { header: 'Proveedor', key: 'proveedorRazonSocial', width: 30 },
        { header: 'RUC', key: 'proveedorRuc', width: 14, align: 'center' },
        { header: 'Estado de Llegada', key: 'estadoEtiqueta', width: 28 },
        { header: '¿Llegó?', key: 'llegoTxt', width: 10, align: 'center' },
        { header: 'Guía', key: 'guiaRemision', width: 16 },
        { header: 'Factura', key: 'facturaProveedor', width: 16 },
        { header: 'Und.', key: 'totalUnidades', width: 9, numFmt: INT_FMT, align: 'center' },
        { header: 'Productos Pedidos', key: 'productosTxt', width: 42 },
        { header: 'Total (S/)', key: 'total', width: 16, numFmt: MONEY_FMT, align: 'right' },
      ],
      data.pedidos.detalle.map((p) => ({
        ...p,
        fecha: formatLimaDateTime(p.fechaCompra),
        llegoTxt: p.llego ? 'SÍ' : 'NO',
        guiaRemision: p.guiaRemision || '-',
        facturaProveedor: p.facturaProveedor || '-',
        productosTxt: p.items.map((it) => `${it.cantidad}x ${it.nombre}`).join(' | '),
      })),
      {
        codigo: 'TOTAL PEDIDOS',
        totalUnidades: data.pedidos.detalle
          .filter((p) => p.estadoFlujo !== 'ANULADO')
          .reduce((a, p) => a + p.totalUnidades, 0),
        total: data.kpis.totalPedidosMonto,
      }
    );

    // Hoja 5: Repuestos Retirados por Técnicos
    setupStyledSheet(
      workbook,
      'Repuestos Tecnicos',
      'CONTROL DE REPUESTOS RETIRADOS POR TÉCNICOS',
      subtitle,
      [
        { header: 'Fecha y Hora', key: 'fecha', width: 19, align: 'center' },
        { header: 'Técnico Responsable', key: 'tecnicoNombre', width: 28 },
        { header: 'Sede', key: 'sucursalNombre', width: 24 },
        { header: 'Orden (OT)', key: 'ordenCodigo', width: 15, align: 'center' },
        { header: 'Equipo / Cliente', key: 'equipoCliente', width: 32 },
        { header: 'Cód. Repuesto', key: 'productoCodigo', width: 16 },
        { header: 'Repuesto Solicitado', key: 'descripcion', width: 34 },
        { header: 'Cant.', key: 'cantidad', width: 9, numFmt: INT_FMT, align: 'center' },
        { header: 'P. Unit (S/)', key: 'precioUnitario', width: 15, numFmt: MONEY_FMT, align: 'right' },
        { header: 'Total (S/)', key: 'total', width: 15, numFmt: MONEY_FMT, align: 'right' },
        { header: 'Estado Stock', key: 'stockEstado', width: 22, align: 'center' },
      ],
      data.repuestosTecnicos.detalle.map((r) => ({
        ...r,
        fecha: formatLimaDateTime(r.fechaRegistro),
        equipoCliente: `${r.equipoNombre} — ${r.clienteNombre}`,
        stockEstado: r.descontadoStock ? 'Descontado del Almacén' : 'En Presupuesto / Reservado',
      })),
      {
        fecha: 'TOTAL REPUESTOS',
        tecnicoNombre: `${data.repuestosTecnicos.detalle.length} registros`,
        cantidad: data.repuestosTecnicos.detalle.reduce((a, r) => a + r.cantidad, 0),
        total: data.kpis.montoRepuestosTecnicos,
      }
    );

    const filename = `Reporte_MG_Solutions_${fechaInicio}_al_${fechaFin}.xlsx`;
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    await workbook.xlsx.write(res);
    res.end();
  } catch (error: any) {
    console.error('Error al exportar Excel gerencial:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno al generar el archivo Excel.',
    });
  }
}
