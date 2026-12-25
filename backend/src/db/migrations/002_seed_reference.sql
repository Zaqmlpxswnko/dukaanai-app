-- Seed configurable subscription plans (pricing editable from admin panel — never hardcoded in app)
INSERT INTO subscription_plans (
  code, display_name, description, price_inr_paise, currency, billing_period,
  play_product_id, play_base_plan_id, sort_order, is_active, limits_json, highlights_json
) VALUES
(
  'FREE',
  'Free',
  'Essential tools to get your shop online with DukaanAI.',
  0,
  'INR',
  'monthly',
  NULL,
  NULL,
  1,
  TRUE,
  '{"monthly_poster_limit":10,"monthly_ai_text_limit":40,"max_catalogues":2,"max_products":30,"max_staff":1,"watermark_required":true,"premium_templates":false,"advanced_analytics":false,"pdf_export":true,"custom_branding":false}'::jsonb,
  '["10 posters / month (with DukaanAI badge)","40 AI marketing generations / month","2 shareable catalogues (up to 30 products)","Customers, orders & payment tracking"]'::jsonb
),
(
  'STARTER',
  'Starter',
  'Grow faster with premium templates, watermark-free exports, and more limits.',
  19900,
  'INR',
  'monthly',
  'dukaanai_starter_monthly',
  'starter-monthly',
  2,
  TRUE,
  '{"monthly_poster_limit":60,"monthly_ai_text_limit":250,"max_catalogues":10,"max_products":250,"max_staff":2,"watermark_required":false,"premium_templates":true,"advanced_analytics":false,"pdf_export":true,"custom_branding":true}'::jsonb,
  '["60 posters / month without watermark","250 AI marketing generations / month","Premium & festival poster templates","10 catalogues (up to 250 products)","Optional custom shop branding"]'::jsonb
),
(
  'PRO',
  'Pro',
  'Full AI marketing power, deep analytics, and large catalogue capacity.',
  49900,
  'INR',
  'monthly',
  'dukaanai_pro_monthly',
  'pro-monthly',
  3,
  TRUE,
  '{"monthly_poster_limit":250,"monthly_ai_text_limit":1000,"max_catalogues":50,"max_products":1500,"max_staff":3,"watermark_required":false,"premium_templates":true,"advanced_analytics":true,"pdf_export":true,"custom_branding":true}'::jsonb,
  '["250 posters / month without watermark","1,000 AI generations / month","Advanced analytics & export reports","50 catalogues (up to 1,500 products)","Priority AI routing"]'::jsonb
),
(
  'BUSINESS',
  'Business',
  'Built for busy stores and multi-staff teams managing high volumes.',
  99900,
  'INR',
  'monthly',
  'dukaanai_business_monthly',
  'business-monthly',
  4,
  TRUE,
  '{"monthly_poster_limit":1000,"monthly_ai_text_limit":4000,"max_catalogues":200,"max_products":10000,"max_staff":10,"watermark_required":false,"premium_templates":true,"advanced_analytics":true,"pdf_export":true,"custom_branding":true}'::jsonb,
  '["1,000 posters / month without watermark","4,000 AI generations / month","Up to 10 team/staff accounts","200 catalogues (up to 10,000 products)","Advanced analytics & dedicated support"]'::jsonb
)
ON CONFLICT (code) DO NOTHING;

-- Seed poster templates across business categories and Indian festivals
INSERT INTO poster_templates (id, name, category, festival_tag, is_premium, default_palette, layout_style, sort_order) VALUES
  ('kirana_fresh', 'Fresh Daily Mart', 'kirana', NULL, FALSE, '{"bg":"#F4FBF6","surface":"#FFFFFF","primary":"#0F6A51","accent":"#D97706","ink":"#13201A"}'::jsonb, 'editorial_split', 1),
  ('kirana_saver', 'Super Saver Offer', 'kirana', NULL, FALSE, '{"bg":"#FFF8EB","surface":"#FFFFFF","primary":"#B45309","accent":"#0F6A51","ink":"#1F1A14"}'::jsonb, 'bold_badge', 2),
  ('clothing_atelier', 'Modern Boutique', 'clothing', NULL, FALSE, '{"bg":"#FAF5F0","surface":"#FFFFFF","primary":"#7C2D12","accent":"#B45309","ink":"#1E1714"}'::jsonb, 'framed_minimal', 3),
  ('clothing_ethnic', 'Heritage Ethnic', 'clothing', NULL, TRUE, '{"bg":"#241715","surface":"#32211D","primary":"#E5A84B","accent":"#F3D9B1","ink":"#FAF5EE"}'::jsonb, 'dark_luxury', 4),
  ('electronics_pro', 'Tech Showcase', 'electronics', NULL, FALSE, '{"bg":"#0F172A","surface":"#182235","primary":"#38BDF8","accent":"#F59E0B","ink":"#F1F5F9"}'::jsonb, 'dark_tech', 5),
  ('bakery_warm', 'Warm Oven Special', 'bakery', NULL, FALSE, '{"bg":"#FFF6ED","surface":"#FFFFFF","primary":"#9A3412","accent":"#D97706","ink":"#241610"}'::jsonb, 'soft_arch', 6),
  ('restaurant_spice', 'Signature Kitchen', 'restaurant', NULL, FALSE, '{"bg":"#1E130F","surface":"#2D1C16","primary":"#EA580C","accent":"#FBBF24","ink":"#FFF8F2"}'::jsonb, 'dark_luxury', 7),
  ('beauty_glow', 'Radiant Studio', 'beauty', NULL, TRUE, '{"bg":"#FDF2F4","surface":"#FFFFFF","primary":"#9F1239","accent":"#B45309","ink":"#261217"}'::jsonb, 'framed_minimal', 8),
  ('home_craft', 'Handcrafted Home', 'home_business', NULL, FALSE, '{"bg":"#F6F7F2","surface":"#FFFFFF","primary":"#3F6212","accent":"#C2410C","ink":"#1A1F16"}'::jsonb, 'editorial_split', 9),
  ('insta_drop', 'Creator Drop', 'instagram_seller', NULL, FALSE, '{"bg":"#F4F4F5","surface":"#FFFFFF","primary":"#18181B","accent":"#0F6A51","ink":"#09090B"}'::jsonb, 'bold_badge', 10),
  ('fest_diwali', 'Diwali Festive Lights', 'festival', 'diwali', FALSE, '{"bg":"#21120E","surface":"#311B14","primary":"#F59E0B","accent":"#FDE68A","ink":"#FFFBEB"}'::jsonb, 'festive_frame', 11),
  ('fest_eid', 'Eid Mubarak Classic', 'festival', 'eid', FALSE, '{"bg":"#0C231D","surface":"#13332B","primary":"#D4AF37","accent":"#ECFDF5","ink":"#F0FDF4"}'::jsonb, 'festive_frame', 12),
  ('fest_holi', 'Holi Rang Utsav', 'festival', 'holi', TRUE, '{"bg":"#FFF7ED","surface":"#FFFFFF","primary":"#BE123C","accent":"#0D9488","ink":"#1C1917"}'::jsonb, 'bold_badge', 13),
  ('fest_navratri', 'Navratri Celebration', 'festival', 'navratri', TRUE, '{"bg":"#2B1115","surface":"#3D1920","primary":"#F59E0B","accent":"#FB7185","ink":"#FFF1F2"}'::jsonb, 'festive_frame', 14),
  ('fest_newyear', 'Season Greeting Sale', 'festival', 'new_year', FALSE, '{"bg":"#101820","surface":"#1A2632","primary":"#2DD4BF","accent":"#FBBF24","ink":"#F8FAFC"}'::jsonb, 'dark_tech', 15)
ON CONFLICT (id) DO NOTHING;

-- Seed default feature flags
INSERT INTO feature_flags (key, enabled, description, config_json) VALUES
  ('ai_external_enabled', TRUE, 'Master kill-switch for external LLM API calls (falls back to local templates when disabled)', '{}'::jsonb),
  ('poster_generation_enabled', TRUE, 'Enable AI promotional poster generator endpoint', '{}'::jsonb),
  ('voice_assistant_enabled', TRUE, 'Enable voice business assistant command interpretation', '{}'::jsonb),
  ('public_catalogues_enabled', TRUE, 'Allow published catalogues to be served publicly at /c/:slug', '{}'::jsonb),
  ('referrals_enabled', TRUE, 'Allow transparent referral credit tracking and rewards', '{}'::jsonb),
  ('new_registrations_enabled', TRUE, 'Allow new user signups', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;
