import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { Errors } from '../../utils/errors.js';
import { requirePermission } from '../../middleware/auth.js';

const customerSchema = z.object({
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(24).optional().nullable(),
  email: z.string().trim().email().max(160).optional().nullable().or(z.literal('')),
  notes: z.string().trim().max(500).optional().default(''),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional().default([]),
});

const enquirySchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  contactName: z.string().trim().min(1).max(120),
  channel: z.enum(['whatsapp', 'walk_in', 'instagram', 'phone', 'catalogue', 'other']).default('whatsapp'),
  message: z.string().trim().min(1).max(1000),
});

export async function customersRoutes(app: FastifyInstance): Promise<void> {
  const canCustomers = requirePermission('customers');

  app.get('/api/v1/customers', { preHandler: [canCustomers] }, async (request) => {
    const q = z
      .object({
        search: z.string().trim().max(100).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(50),
        offset: z.coerce.number().int().min(0).default(0),
      })
      .parse(request.query);

    const businessId = request.auth!.businessId!;
    const params: unknown[] = [businessId];
    let filterSql = '';
    if (q.search) {
      params.push(`%${q.search.toLowerCase()}%`);
      filterSql = `AND (LOWER(c.name) LIKE $2 OR LOWER(COALESCE(c.phone, '')) LIKE $2 OR LOWER(c.notes) LIKE $2)`;
    }
    params.push(q.limit, q.offset);

    const res = await query(
      `SELECT c.id, c.name, c.phone, c.email, c.notes, c.tags, c.is_demo, c.created_at, c.updated_at,
              COUNT(o.id) FILTER (WHERE o.status <> 'cancelled')::int AS order_count,
              COALESCE(SUM(o.total_paise) FILTER (WHERE o.status <> 'cancelled'), 0)::bigint AS total_spent_paise,
              COALESCE(SUM(GREATEST(o.total_paise - o.paid_paise, 0)) FILTER (WHERE o.status <> 'cancelled'), 0)::bigint AS pending_paise
       FROM customers c
       LEFT JOIN orders o ON o.customer_id = c.id AND o.business_id = c.business_id
       WHERE c.business_id = $1 ${filterSql}
       GROUP BY c.id
       ORDER BY c.updated_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    const countRes = await query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM customers c WHERE c.business_id = $1 ${filterSql}`,
      q.search ? [businessId, `%${q.search.toLowerCase()}%`] : [businessId],
    );

    return {
      customers: res.rows.map((r) => ({
        ...r,
        total_spent_paise: Number(r.total_spent_paise),
        pending_paise: Number(r.pending_paise),
      })),
      total: Number(countRes.rows[0]?.c ?? 0),
    };
  });

  app.post('/api/v1/customers', { preHandler: [canCustomers] }, async (request, reply) => {
    const body = customerSchema.parse(request.body);
    const res = await query(
      `INSERT INTO customers (business_id, name, phone, email, notes, tags)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        request.auth!.businessId,
        body.name,
        body.phone || null,
        body.email || null,
        body.notes,
        body.tags,
      ],
    );
    return reply.code(201).send({ customer: res.rows[0] });
  });

  app.get('/api/v1/customers/:id', { preHandler: [canCustomers] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const businessId = request.auth!.businessId!;
    const cust = await query('SELECT * FROM customers WHERE id = $1 AND business_id = $2', [id, businessId]);
    if (!cust.rows[0]) throw Errors.notFound('Customer not found.');
    const orders = await query(
      `SELECT id, order_number, status, payment_status, total_paise, paid_paise, created_at
       FROM orders WHERE customer_id = $1 AND business_id = $2 ORDER BY created_at DESC LIMIT 30`,
      [id, businessId],
    );
    const enquiries = await query(
      `SELECT * FROM customer_enquiries WHERE customer_id = $1 AND business_id = $2 ORDER BY created_at DESC LIMIT 30`,
      [id, businessId],
    );
    return { customer: cust.rows[0], orders: orders.rows, enquiries: enquiries.rows };
  });

  app.patch('/api/v1/customers/:id', { preHandler: [canCustomers] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = customerSchema.partial().parse(request.body);
    const res = await query(
      `UPDATE customers SET
         name = COALESCE($3, name),
         phone = CASE WHEN $4 THEN $5 ELSE phone END,
         email = CASE WHEN $6 THEN $7 ELSE email END,
         notes = COALESCE($8, notes),
         tags = COALESCE($9, tags),
         updated_at = NOW()
       WHERE id = $1 AND business_id = $2
       RETURNING *`,
      [
        id,
        request.auth!.businessId,
        body.name ?? null,
        body.phone !== undefined,
        body.phone || null,
        body.email !== undefined,
        body.email || null,
        body.notes ?? null,
        body.tags ?? null,
      ],
    );
    if (!res.rows[0]) throw Errors.notFound('Customer not found.');
    return { customer: res.rows[0] };
  });

  app.delete('/api/v1/customers/:id', { preHandler: [canCustomers] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const res = await query('DELETE FROM customers WHERE id = $1 AND business_id = $2 RETURNING id', [
      id,
      request.auth!.businessId,
    ]);
    if (res.rowCount === 0) throw Errors.notFound('Customer not found.');
    return { ok: true };
  });

  // Customer enquiries
  app.get('/api/v1/enquiries', { preHandler: [canCustomers] }, async (request) => {
    const q = z
      .object({
        status: z.enum(['open', 'followed_up', 'converted', 'closed']).optional(),
      })
      .parse(request.query);
    const params: unknown[] = [request.auth!.businessId];
    let sql = `SELECT * FROM customer_enquiries WHERE business_id = $1`;
    if (q.status) {
      params.push(q.status);
      sql += ` AND status = $2`;
    }
    sql += ` ORDER BY created_at DESC LIMIT 100`;
    const res = await query(sql, params);
    return { enquiries: res.rows };
  });

  app.post('/api/v1/enquiries', { preHandler: [canCustomers] }, async (request, reply) => {
    const body = enquirySchema.parse(request.body);
    const businessId = request.auth!.businessId!;
    if (body.customerId) {
      const check = await query('SELECT id FROM customers WHERE id = $1 AND business_id = $2', [
        body.customerId,
        businessId,
      ]);
      if (check.rowCount === 0) throw Errors.badRequest('Invalid customer reference.');
    }
    const res = await query(
      `INSERT INTO customer_enquiries (business_id, customer_id, contact_name, channel, message)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [businessId, body.customerId ?? null, body.contactName, body.channel, body.message],
    );
    return reply.code(201).send({ enquiry: res.rows[0] });
  });

  app.patch('/api/v1/enquiries/:id', { preHandler: [canCustomers] }, async (request) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const body = z
      .object({ status: z.enum(['open', 'followed_up', 'converted', 'closed']) })
      .parse(request.body);
    const res = await query(
      `UPDATE customer_enquiries SET status = $3, updated_at = NOW()
       WHERE id = $1 AND business_id = $2 RETURNING *`,
      [id, request.auth!.businessId, body.status],
    );
    if (!res.rows[0]) throw Errors.notFound('Enquiry not found.');
    return { enquiry: res.rows[0] };
  });
}
