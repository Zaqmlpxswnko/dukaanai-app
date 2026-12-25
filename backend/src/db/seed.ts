import { getEnv } from '../config/env.js';
import { closePool, query, withTransaction } from './pool.js';
import { hashPassword, generateReferralCode, generateSlug } from '../utils/crypto.js';

async function seed() {
  const env = getEnv();

  // 1. Optional Admin bootstrap account (credentials come strictly from environment variables)
  if (env.ADMIN_BOOTSTRAP_EMAIL && env.ADMIN_BOOTSTRAP_PASSWORD) {
    const email = env.ADMIN_BOOTSTRAP_EMAIL.toLowerCase();
    const existing = await query('SELECT id FROM users WHERE LOWER(email) = $1', [email]);
    if (existing.rowCount === 0) {
      const hash = await hashPassword(env.ADMIN_BOOTSTRAP_PASSWORD);
      await query(
        `INSERT INTO users (email, password_hash, full_name, role, email_verified, privacy_accepted_at)
         VALUES ($1, $2, $3, 'admin', TRUE, NOW())`,
        [email, hash, env.ADMIN_BOOTSTRAP_NAME],
      );
      console.log(`Bootstrapped admin user: ${email}`);
    } else {
      console.log(`Admin user already exists: ${email}`);
    }
  } else {
    console.log('Skipping admin bootstrap (set ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD to create one).');
  }

  // 2. Clearly labelled Demonstration Mode data (ONLY when SEED_DEMO_DATA=true)
  if (!env.SEED_DEMO_DATA) {
    console.log('Skipping demo data seed (SEED_DEMO_DATA is false).');
    await closePool();
    return;
  }

  const demoEmail = 'demo@dukaanai.example';
  const existingDemo = await query('SELECT id FROM users WHERE LOWER(email) = $1', [demoEmail]);
  if (existingDemo.rowCount && existingDemo.rowCount > 0) {
    console.log('Demo business already seeded.');
    await closePool();
    return;
  }

  const demoPassword = process.env.DEMO_USER_PASSWORD || 'DemoShop#2026!';
  const pwHash = await hashPassword(demoPassword);

  await withTransaction(async (client) => {
    const userRes = await client.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, full_name, preferred_language, privacy_accepted_at)
       VALUES ($1, $2, 'Aarav Sharma (Demo Mode)', 'en', NOW()) RETURNING id`,
      [demoEmail, pwHash],
    );
    const userId = userRes.rows[0].id;

    const bizRes = await client.query<{ id: string }>(
      `INSERT INTO businesses (
         owner_id, name, slug, category, description, phone, whatsapp, city, state,
         brand_color, default_language, referral_code, is_demo
       ) VALUES ($1,$2,$3,'kirana',$4,'+919800000000','919800000000','Jaipur','Rajasthan','#0F6A51','en',$5,TRUE)
       RETURNING id`,
      [
        userId,
        'Sharma General Store [DEMO]',
        generateSlug('sharma-demo-store'),
        'Sample demonstration store showing DukaanAI features. Replace with your real business data.',
        generateReferralCode('DEMO'),
      ],
    );
    const bizId = bizRes.rows[0].id;

    await client.query(
      `INSERT INTO business_members (business_id, user_id, role, status, permissions)
       VALUES ($1,$2,'owner','active','{"catalogues":true,"orders":true,"customers":true,"marketing":true,"posters":true,"settings":true}'::jsonb)`,
      [bizId, userId],
    );
    await client.query(
      `INSERT INTO subscriptions (business_id, plan_code, status, source) VALUES ($1,'STARTER','active','admin_grant')`,
      [bizId],
    );

    const catRes = await client.query<{ id: string }>(
      `INSERT INTO catalogues (business_id, title, slug, description, category, language, is_published, is_demo)
       VALUES ($1,'Daily Essentials [DEMO]',$2,'Sample catalogue for demonstration mode only.','kirana','en',TRUE,TRUE)
       RETURNING id`,
      [bizId, generateSlug('daily-essentials-demo')],
    );
    const catId = catRes.rows[0].id;

    const p1 = await client.query<{ id: string }>(
      `INSERT INTO products (business_id, catalogue_id, name, description, category, price_paise, mrp_paise, unit, stock_qty, is_demo)
       VALUES ($1,$2,'Basmati Rice 5kg','Aged long-grain rice (sample item)','Grains',54000,59900,'bag',25,TRUE) RETURNING id`,
      [bizId, catId],
    );
    const p2 = await client.query<{ id: string }>(
      `INSERT INTO products (business_id, catalogue_id, name, description, category, price_paise, mrp_paise, unit, stock_qty, is_demo)
       VALUES ($1,$2,'Cold-Pressed Mustard Oil 1L','Traditional bottle (sample item)','Oils',21000,23500,'bottle',40,TRUE) RETURNING id`,
      [bizId, catId],
    );
    await client.query(
      `INSERT INTO products (business_id, catalogue_id, name, description, category, price_paise, mrp_paise, unit, stock_qty, is_demo)
       VALUES ($1,$2,'Masala Chai Blend 500g','Assam CTC with cardamom (sample item)','Beverages',28500,31000,'pack',18,TRUE)`,
      [bizId, catId],
    );

    const c1 = await client.query<{ id: string }>(
      `INSERT INTO customers (business_id, name, phone, notes, is_demo)
       VALUES ($1,'Meera Patel (Sample)','+919800000001','Prefers evening delivery',TRUE) RETURNING id`,
      [bizId],
    );
    const c2 = await client.query<{ id: string }>(
      `INSERT INTO customers (business_id, name, phone, notes, is_demo)
       VALUES ($1,'Rohan Verma (Sample)','+919800000002','Monthly grocery order',TRUE) RETURNING id`,
      [bizId],
    );

    const o1 = await client.query<{ id: string }>(
      `INSERT INTO orders (business_id, customer_id, order_number, customer_name_snapshot, status, payment_status, total_paise, paid_paise, notes, is_demo, created_at)
       VALUES ($1,$2,'DK-DEMO-1001','Meera Patel (Sample)','completed','paid',75000,75000,'Demo sample order',TRUE, NOW() - INTERVAL '2 days') RETURNING id`,
      [bizId, c1.rows[0].id],
    );
    await client.query(
      `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price_paise, line_total_paise)
       VALUES ($1,$2,'Basmati Rice 5kg',1,54000,54000), ($1,$3,'Cold-Pressed Mustard Oil 1L',1,21000,21000)`,
      [o1.rows[0].id, p1.rows[0].id, p2.rows[0].id],
    );

    const o2 = await client.query<{ id: string }>(
      `INSERT INTO orders (business_id, customer_id, order_number, customer_name_snapshot, status, payment_status, total_paise, paid_paise, notes, is_demo, created_at)
       VALUES ($1,$2,'DK-DEMO-1002','Rohan Verma (Sample)','pending','pending',108000,0,'Demo pending order',TRUE, NOW() - INTERVAL '4 hours') RETURNING id`,
      [bizId, c2.rows[0].id],
    );
    await client.query(
      `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price_paise, line_total_paise)
       VALUES ($1,$2,'Basmati Rice 5kg',2,54000,108000)`,
      [o2.rows[0].id, p1.rows[0].id],
    );
  });

  console.log(`Seeded clearly labelled DEMO account: ${demoEmail}`);
  await closePool();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await closePool();
  process.exit(1);
});
