import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { query, withTransaction } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { csvCell } from '../../utils/sanitize.js';
import { requirePermission, trackEvent } from '../../middleware/auth.js';

const orderItemSchema = z.object({
  productId: z.string().uuid().optional().nullable(),
  productName: z.string().trim().min(1).max(160),
  quantity: z.number().int().min(1).max(10000),
  unitPricePaise: z.number().int().min(0).max(100_000_000),
});

const createOrderSchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  customerName: z.string().trim().min(1).max(120),
  items: z.array(orderItemSchema).min(1).max(100),
  paidPaise: z.number().int().min(0).max(100_000_000).optional().default(0),
  status: z.enum(['pending', 'confirmed', 'packed', 'completed', 'cancelled']).optional().default('pending'),
  notes: z.string().trim().max(500).optional().default(''),
  source: z.enum(['manual', 'catalogue', 'voice']).optional().default('manual'),
});

const updateOrderSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'packed', 'completed', 'cancelled']).optional(),
  paidPaise: z.number().int().min(0).max(100_000_000).optional(),
  paymentStatus: z.enum(['pending', 'partial', 'paid']).optional(),
  notes: z.string().trim().max(500).optional(),
});

function computePaymentStatus(totalPaise: number, paidPaise: number): 'pending' | 'partial' | 'paid' {
  if (paidPaise >= totalPaise && totalPaise >= 0) return 'paid';
  if (paidPaise > 0) return 'partial';
  return 'pending';
}

export async function ordersRoutes(app: FastifyInstance): Promise<void> {
  const canOrders = requirePermission('orders');

  app.get('/api/v1/orders', { preHandler: [canOrders] }, async (request) => {
    const q = z
      .object({
        status: z.enum(['pending', 'confirmed', 'packed', 'completed', 'cancelled']).optional(),
        paymentStatus: z.enum(['pending', 'partial', 'paid']).optional(),
        search: z.string().trim().max(100).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(request.query);

    const businessId = request.auth!.businessId!;
    const params: unknown[] = [businessId];
    const conds: string[] = ['o.business_id = $1'];

    if (q.status) {
      params.push(q.status);
      conds.push(`o.status = $${params.length}`);
    }
    if (q.paymentStatus) {
      params.push(q.paymentStatus);
      conds.push(`o.payment_status = $${params.length}`);
    }
    if (q.search) {
      params.push(`%${q.search.toLowerCase()}%`);
      conds.push(`(LOWER(o.order_number) LIKE $${params.length} OR LOWER(o.customer_name_snapshot) LIKE $${params.length})`);
    }
    params.push(q.limit, q.offset);

    const res = await query(
      `SELECT o.*,
              COALESCE((
                SELECT json_agg(json_build_object(
                  'id', oi.id,
                  'product_id', oi.product_id,
                  'product_name', oi.product_name,
                  'quantity', oi.quantity,
                  'unit_price_paise', oi.unit_price_paise,
                  'line_total_paise', oi.line_total_paise
                )) FROM order_items oi WHERE oi.order_id = o.id
              ), '[]'::json) AS items
       FROM orders o
       WHERE ${conds.join(' AND ')}
       ORDER BY o.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    const summaryRes = await query<{
      total_orders: string;
      pending_orders: string;
      pending_payment_paise: string;
      recorded_sales_paise: string;
    }>(
      `SELECT COUNT(*)::text AS total_orders,
              COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'packed'))::text AS pending_orders,
              COALESCE(SUM(GREATEST(total_paise - paid_paise, 0)) FILTER (WHERE status <> 'cancelled'), 0)::text AS pending_payment_paise,
              COALESCE(SUM(total_paise) FILTER (WHERE status <> 'cancelled'), 0)::text AS recorded_sales_paise
       FROM orders WHERE business_id = $1`,
      [businessId],
    );

    const s = summaryRes.rows[0];
    return {
      orders: res.rows,
      summary: {
        totalOrders: Number(s.total_orders),
        pendingOrders: Number(s.pending_orders),
        pendingPaymentPaise: Number(s.pending_payment_paise),
        recordedSalesPaise: Number(s.recorded_sales_paise),
        disclaimer: 'Recorded sales are based on entries made by you and are not independently verified.',
      },
    };
  });

  app.post('/api/v1/orders', { preHandler: [canOrders] }, async (request, reply) => {
    const body = createOrderSchema.parse(request.body);
    const businessId = request.auth!.businessId!;

    const order = await withTransaction(async (client) => {
      if (body.customerId) {
        const check = await client.query('SELECT id FROM customers WHERE id = $1 AND business_id = $2', [
          body.customerId,
          businessId,
        ]);
        if (check.rowCount === 0) throw Errors.badRequest('Invalid customer reference.');
      }

      // Compute line totals & grand total strictly server-side
      let totalPaise = 0;
      const computedItems = body.items.map((item) => {
        const lineTotal = item.quantity * item.unitPricePaise;
        totalPaise += lineTotal;
        return { ...item, lineTotalPaise: lineTotal };
      });
      const paidPaise = Math.min(body.paidPaise, totalPaise);
      const paymentStatus = computePaymentStatus(totalPaise, paidPaise);
      const orderNumber = `DK-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomBytes(2).toString('hex').toUpperCase()}`;

      const inserted = await client.query(
        `INSERT INTO orders (
           business_id, customer_id, order_number, customer_name_snapshot,
           status, payment_status, total_paise, paid_paise, notes, source
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         RETURNING *`,
        [
          businessId,
          body.customerId ?? null,
          orderNumber,
          body.customerName,
          body.status,
          paymentStatus,
          totalPaise,
          paidPaise,
          body.notes,
          body.source,
        ],
      );
      const row = inserted.rows[0];

      const itemsOut = [];
      for (const item of computedItems) {
        const itemRes = await client.query(
          `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price_paise, line_total_paise)
           VALUES ($1,$2,$3,$4,$5,$6)
           RETURNING *`,
          [row.id, item.productId ?? null, item.productName, item.quantity, item.unitPricePaise, item.lineTotalPaise],
        );
        itemsOut.push(itemRes.rows[0]);
      }

      return { ...row, items: itemsOut };
    });

    await trackEvent({ businessId, userId: request.auth!.userId, eventName: 'order_created', properties: { source: body.source } });
    return reply.code(201).send({ order });
  });

  app.get('/api/v1/orders/:id', { preHandler: [canOrders] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query(
      `SELECT o.*,
              COALESCE((SELECT json_agg(oi.*) FROM order_items oi WHERE oi.order_id = o.id), '[]'::json) AS items
       FROM orders o WHERE o.id = $1 AND o.business_id = $2`,
      [id, request.auth!.businessId],
    );
    if (!res.rows[0]) throw Errors.notFound('Order not found.');
    return { order: res.rows[0] };
  });

  app.patch('/api/v1/orders/:id', { preHandler: [canOrders] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = updateOrderSchema.parse(request.body);
    const businessId = request.auth!.businessId!;

    const updated = await withTransaction(async (client) => {
      const existingRes = await client.query<{
        id: string;
        total_paise: number;
        paid_paise: number;
        payment_status: 'pending' | 'partial' | 'paid';
      }>('SELECT id, total_paise, paid_paise, payment_status FROM orders WHERE id = $1 AND business_id = $2 FOR UPDATE', [
        id,
        businessId,
      ]);
      const existing = existingRes.rows[0];
      if (!existing) throw Errors.notFound('Order not found.');

      let paidPaise = existing.paid_paise;
      let paymentStatus = existing.payment_status;

      if (body.paidPaise !== undefined) {
        paidPaise = Math.min(body.paidPaise, existing.total_paise);
        paymentStatus = computePaymentStatus(existing.total_paise, paidPaise);
      } else if (body.paymentStatus !== undefined) {
        paymentStatus = body.paymentStatus;
        if (paymentStatus === 'paid') paidPaise = existing.total_paise;
        if (paymentStatus === 'pending') paidPaise = 0;
      }

      const res = await client.query(
        `UPDATE orders SET
           status = COALESCE($3, status),
           paid_paise = $4,
           payment_status = $5,
           notes = COALESCE($6, notes),
           updated_at = NOW()
         WHERE id = $1 AND business_id = $2
         RETURNING *`,
        [id, businessId, body.status ?? null, paidPaise, paymentStatus, body.notes ?? null],
      );
      return res.rows[0];
    });

    return { order: updated };
  });

  app.delete('/api/v1/orders/:id', { preHandler: [canOrders] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query('DELETE FROM orders WHERE id = $1 AND business_id = $2 RETURNING id', [
      id,
      request.auth!.businessId,
    ]);
    if (res.rowCount === 0) throw Errors.notFound('Order not found.');
    return { ok: true };
  });

  // Safe CSV report export (neutralizes spreadsheet formula injection)
  app.get('/api/v1/orders/export/csv', { preHandler: [canOrders] }, async (request, reply) => {
    const res = await query<{
      order_number: string;
      customer_name_snapshot: string;
      status: string;
      payment_status: string;
      total_paise: number;
      paid_paise: number;
      source: string;
      notes: string;
      created_at: Date;
    }>(
      `SELECT order_number, customer_name_snapshot, status, payment_status,
              total_paise, paid_paise, source, notes, created_at
       FROM orders WHERE business_id = $1 ORDER BY created_at DESC LIMIT 5000`,
      [request.auth!.businessId],
    );

    const header = [
      'Order Number',
      'Customer',
      'Order Status',
      'Payment Status',
      'Total (INR)',
      'Paid (INR)',
      'Pending (INR)',
      'Source',
      'Notes',
      'Created At',
    ]
      .map(csvCell)
      .join(',');

    const lines = res.rows.map((r) =>
      [
        r.order_number,
        r.customer_name_snapshot,
        r.status,
        r.payment_status,
        (r.total_paise / 100).toFixed(2),
        (r.paid_paise / 100).toFixed(2),
        (Math.max(r.total_paise - r.paid_paise, 0) / 100).toFixed(2),
        r.source,
        r.notes,
        r.created_at.toISOString(),
      ]
        .map(csvCell)
        .join(','),
    );

    const csv = [
      csvCell('NOTE: Recorded sales reflect user-entered data and are not independently verified.'),
      header,
      ...lines,
    ].join('\n');

    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="dukaanai-orders-report.csv"')
      .send(csv);
  });
}
