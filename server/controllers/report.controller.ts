import { Response } from 'express';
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

/**
 * GET /api/reportes/resumen
 * Query params:
 *  - fechaInicio: YYYY-MM-DD (default: hoy Perú)
 *  - fechaFin: YYYY-MM-DD (default: hoy Perú)
 *  - sucursal_id: 'ALL' | number (solo SUPERADMIN puede consultar ALL u otra sede)
 */
export async function getResumenReportes(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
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

    // 1. Sucursales activas (para construir comparativa completa por sede)
    const [sucursalesRows] = await pool.query<RowDataPacket[]>(
      `SELECT s.id, s.codigo, s.nombre, s.direccion
       FROM sucursales s
       INNER JOIN estados e ON s.estado_id = e.id
       WHERE e.nombre = 'ACTIVO'
       ${effectiveSedeId ? 'AND s.id = ?' : ''}
       ORDER BY s.id ASC`,
      effectiveSedeId ? [effectiveSedeId] : []
    );

    // 2. VENTAS del período (filtradas por fecha y sede)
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
               mp.codigo, mp.nombre, v.subtotal, v.igv, v.total, e.nombre, v.estado_id, v.fecha_venta
      ORDER BY v.fecha_venta DESC, v.id DESC
    `;

    const [ventasRows] = await pool.query<RowDataPacket[]>(ventasSql, ventasParams);

    const ventasDetalle = ventasRows.map((r) => ({
      id: r.id,
      codigoComprobante: r.codigoComprobante,
      tipoComprobante: r.tipoComprobanteNombre || r.tipoComprobanteCodigo,
      sucursalId: Number(r.sucursalId) || 1,
      sucursalNombre: r.sucursalNombre,
      clienteNombre: String(r.clienteNombre || 'Cliente General').trim(),
      clienteDocumento: r.clienteDocumento || '',
      vendedorNombre: r.vendedorNombre,
      metodoPago: r.metodoPagoNombre || r.metodoPagoCodigo || 'Efectivo',
      subtotal: Number(r.subtotal) || 0,
      igv: Number(r.igv) || 0,
      total: Number(r.total) || 0,
      estado: r.estado === 'ANULADO' || Number(r.estadoId) === 2 ? 'ANULADO' : 'EMITIDO',
      fechaVenta: r.fechaVenta,
      totalItems: Number(r.totalItems) || 0,
      totalUnidades: Number(r.totalUnidades) || 0,
    }));

    const ventasValidas = ventasDetalle.filter((v) => v.estado !== 'ANULADO');
    const ventasAnuladas = ventasDetalle.filter((v) => v.estado === 'ANULADO');
    const totalVendido = ventasValidas.reduce((acc, v) => acc + v.total, 0);
    const ticketPromedio = ventasValidas.length > 0 ? totalVendido / ventasValidas.length : 0;

    // Desglose por método de pago
    const metodosMap = new Map<string, { metodo: string; cantidad: number; total: number }>();
    for (const v of ventasValidas) {
      const key = v.metodoPago || 'Otros';
      const entry = metodosMap.get(key) || { metodo: key, cantidad: 0, total: 0 };
      entry.cantidad += 1;
      entry.total += v.total;
      metodosMap.set(key, entry);
    }
    const ventasPorMetodoPago = Array.from(metodosMap.values()).sort((a, b) => b.total - a.total);

    // 3. PRÉSTAMOS Y TRASLADOS ENTRE SEDES del período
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
      (m) => !['DEVUELTO', 'RECHAZADO', 'CANCELADO', 'COMPLETADO'].includes(m.estadoCodigo) &&
             !(m.tipo === 'TRASLADO' && m.estadoCodigo === 'RECIBIDO')
    ).length;
    const totalUnidadesMovidas = movimientosDetalle.reduce((acc, m) => acc + m.cantidad, 0);

    // 4. PEDIDOS A PROVEEDORES (Qué se pidió y qué llegó por sede)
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

    const compraItemsMap = new Map<number, Array<{
      codigo: string;
      nombre: string;
      categoria: string;
      marca: string;
      cantidad: number;
      precioUnitario: number;
      subtotal: number;
      tipoDestino: string;
    }>>();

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

    // 5. CONSOLIDADO COMPARATIVO POR SEDE
    const sedesMap = new Map<number, {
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
    }>();

    for (const s of sucursalesRows) {
      sedesMap.set(Number(s.id), {
        sucursalId: Number(s.id),
        sucursalNombre: s.nombre,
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
      });
    }

    const ensureSede = (id: number, nombre: string) => {
      if (!sedesMap.has(id)) {
        sedesMap.set(id, {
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
        });
      }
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

    const comparativaSedes = Array.from(sedesMap.values()).sort((a, b) => b.ventasTotal - a.ventasTotal);

    res.json({
      success: true,
      filtros: {
        fechaInicio,
        fechaFin,
        sucursalId: effectiveSedeId,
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
    });
  } catch (error: any) {
    console.error('Error al generar reporte gerencial:', error);
    res.status(500).json({
      success: false,
      message: 'Error interno al consultar los datos del reporte.',
    });
  }
}
