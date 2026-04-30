-- ============================================
-- MIGRATION: Enable Row Level Security (RLS)
-- Public READ access for everyone
-- WRITE access only for admin/owner (via staff_roles)
-- Guests can INSERT into housekeeping, bookings, ratings, push_subscriptions
-- 
-- Run this ONCE in Supabase SQL Editor
-- ============================================

-- ============================================
-- 1. HELPER FUNCTION: Check if current user is admin or owner
-- Uses SECURITY DEFINER to bypass RLS on staff_roles table
-- ============================================

CREATE OR REPLACE FUNCTION public.is_admin_or_owner()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.staff_roles
    WHERE email = (auth.jwt() ->> 'email')
    AND role IN ('admin', 'owner')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================
-- 2. ENABLE RLS ON ALL TABLES
-- ============================================

ALTER TABLE minibar_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE tours ENABLE ROW LEVEL SECURITY;
ALTER TABLE rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE hot_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE housekeeping_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE housekeeping_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_roles ENABLE ROW LEVEL SECURITY;

-- ============================================
-- 3. DROP ANY EXISTING POLICIES (clean slate)
-- ============================================

-- Content tables
DO $$ 
DECLARE
  tbl TEXT;
  pol RECORD;
BEGIN
  FOR tbl IN SELECT unnest(ARRAY[
    'minibar_items', 'services', 'tours', 'rules', 'translations',
    'hot_deals', 'app_settings', 'notification_recipients',
    'housekeeping_requests', 'housekeeping_ratings', 'bookings',
    'push_subscriptions', 'rooms', 'staff_roles'
  ]) LOOP
    FOR pol IN SELECT policyname FROM pg_policies WHERE tablename = tbl AND schemaname = 'public' LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
    END LOOP;
  END LOOP;
END $$;

-- ============================================
-- 4. CONTENT TABLES — Public READ, Admin/Owner WRITE
-- (minibar_items, services, tours, rules, translations, hot_deals)
-- ============================================

-- MINIBAR_ITEMS
CREATE POLICY "Anyone can read minibar_items"
  ON minibar_items FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert minibar_items"
  ON minibar_items FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update minibar_items"
  ON minibar_items FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete minibar_items"
  ON minibar_items FOR DELETE
  USING (public.is_admin_or_owner());

-- SERVICES
CREATE POLICY "Anyone can read services"
  ON services FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert services"
  ON services FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update services"
  ON services FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete services"
  ON services FOR DELETE
  USING (public.is_admin_or_owner());

-- TOURS
CREATE POLICY "Anyone can read tours"
  ON tours FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert tours"
  ON tours FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update tours"
  ON tours FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete tours"
  ON tours FOR DELETE
  USING (public.is_admin_or_owner());

-- RULES
CREATE POLICY "Anyone can read rules"
  ON rules FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert rules"
  ON rules FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update rules"
  ON rules FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete rules"
  ON rules FOR DELETE
  USING (public.is_admin_or_owner());

-- TRANSLATIONS
CREATE POLICY "Anyone can read translations"
  ON translations FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert translations"
  ON translations FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update translations"
  ON translations FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete translations"
  ON translations FOR DELETE
  USING (public.is_admin_or_owner());

-- HOT_DEALS
CREATE POLICY "Anyone can read hot_deals"
  ON hot_deals FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert hot_deals"
  ON hot_deals FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update hot_deals"
  ON hot_deals FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete hot_deals"
  ON hot_deals FOR DELETE
  USING (public.is_admin_or_owner());

-- ============================================
-- 5. APP_SETTINGS — Public READ, Admin/Owner WRITE
-- (frontend reads 'hot_deals_active', admin writes 'staff_password')
-- ============================================

CREATE POLICY "Anyone can read app_settings"
  ON app_settings FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert app_settings"
  ON app_settings FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update app_settings"
  ON app_settings FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete app_settings"
  ON app_settings FOR DELETE
  USING (public.is_admin_or_owner());

-- ============================================
-- 6. NOTIFICATION_RECIPIENTS — Authenticated READ, Admin/Owner WRITE
-- (frontend reads enabled recipients to send notifications)
-- ============================================

CREATE POLICY "Anyone can read notification_recipients"
  ON notification_recipients FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert notification_recipients"
  ON notification_recipients FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update notification_recipients"
  ON notification_recipients FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete notification_recipients"
  ON notification_recipients FOR DELETE
  USING (public.is_admin_or_owner());

-- ============================================
-- 7. GUEST-WRITABLE TABLES
-- Public READ, any authenticated user can INSERT
-- Only admin/owner can UPDATE/DELETE
-- ============================================

-- HOUSEKEEPING_REQUESTS
CREATE POLICY "Anyone can read housekeeping_requests"
  ON housekeeping_requests FOR SELECT
  USING (true);

CREATE POLICY "Authenticated can insert housekeeping_requests"
  ON housekeeping_requests FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Admin/Owner can update housekeeping_requests"
  ON housekeeping_requests FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete housekeeping_requests"
  ON housekeeping_requests FOR DELETE
  USING (public.is_admin_or_owner());

-- HOUSEKEEPING_RATINGS
CREATE POLICY "Anyone can read housekeeping_ratings"
  ON housekeeping_ratings FOR SELECT
  USING (true);

CREATE POLICY "Authenticated can insert housekeeping_ratings"
  ON housekeeping_ratings FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Admin/Owner can update housekeeping_ratings"
  ON housekeeping_ratings FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete housekeeping_ratings"
  ON housekeeping_ratings FOR DELETE
  USING (public.is_admin_or_owner());

-- BOOKINGS
CREATE POLICY "Anyone can read bookings"
  ON bookings FOR SELECT
  USING (true);

CREATE POLICY "Authenticated can insert bookings"
  ON bookings FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Admin/Owner can update bookings"
  ON bookings FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete bookings"
  ON bookings FOR DELETE
  USING (public.is_admin_or_owner());

-- PUSH_SUBSCRIPTIONS
CREATE POLICY "Anyone can read push_subscriptions"
  ON push_subscriptions FOR SELECT
  USING (true);

CREATE POLICY "Authenticated can insert push_subscriptions"
  ON push_subscriptions FOR INSERT
  WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Admin/Owner can update push_subscriptions"
  ON push_subscriptions FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete push_subscriptions"
  ON push_subscriptions FOR DELETE
  USING (public.is_admin_or_owner());

-- ============================================
-- 8. ROOMS — Public READ, Admin/Owner WRITE
-- ============================================

CREATE POLICY "Anyone can read rooms"
  ON rooms FOR SELECT
  USING (true);

CREATE POLICY "Admin/Owner can insert rooms"
  ON rooms FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update rooms"
  ON rooms FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete rooms"
  ON rooms FOR DELETE
  USING (public.is_admin_or_owner());

-- ============================================
-- 9. STAFF_ROLES — Authenticated READ, Admin/Owner WRITE
-- (admin panel reads role on login)
-- ============================================

CREATE POLICY "Authenticated can read staff_roles"
  ON staff_roles FOR SELECT
  USING (auth.role() = 'authenticated');

CREATE POLICY "Admin/Owner can insert staff_roles"
  ON staff_roles FOR INSERT
  WITH CHECK (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can update staff_roles"
  ON staff_roles FOR UPDATE
  USING (public.is_admin_or_owner());

CREATE POLICY "Admin/Owner can delete staff_roles"
  ON staff_roles FOR DELETE
  USING (public.is_admin_or_owner());

-- ============================================
-- 10. GRANT PERMISSIONS (keep existing grants)
-- These work together with RLS:
-- GRANT = what operations are technically possible
-- RLS = what rows/actions are actually allowed
-- ============================================

-- Keep existing grants (already set, just ensuring)
GRANT SELECT ON minibar_items TO anon;
GRANT ALL ON minibar_items TO authenticated, service_role;

GRANT SELECT ON services TO anon;
GRANT ALL ON services TO authenticated, service_role;

GRANT SELECT ON tours TO anon;
GRANT ALL ON tours TO authenticated, service_role;

GRANT SELECT ON rules TO anon;
GRANT ALL ON rules TO authenticated, service_role;

GRANT SELECT ON translations TO anon;
GRANT ALL ON translations TO authenticated, service_role;

GRANT SELECT ON hot_deals TO anon;
GRANT ALL ON hot_deals TO authenticated, service_role;

GRANT SELECT ON app_settings TO anon;
GRANT ALL ON app_settings TO authenticated, service_role;

GRANT SELECT ON notification_recipients TO anon;
GRANT ALL ON notification_recipients TO authenticated, service_role;

GRANT SELECT ON housekeeping_requests TO anon;
GRANT ALL ON housekeeping_requests TO authenticated, service_role;

GRANT SELECT ON housekeeping_ratings TO anon;
GRANT ALL ON housekeeping_ratings TO authenticated, service_role;

GRANT SELECT ON bookings TO anon;
GRANT ALL ON bookings TO authenticated, service_role;

GRANT SELECT ON push_subscriptions TO anon;
GRANT ALL ON push_subscriptions TO authenticated, service_role;

GRANT SELECT ON rooms TO anon;
GRANT ALL ON rooms TO authenticated, service_role;

GRANT ALL ON staff_roles TO authenticated, service_role;

GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- ============================================
-- DONE! RLS is now enabled with the following rules:
--
-- ✅ EVERYONE (anon + authenticated) can READ all tables
-- ✅ Authenticated GUESTS can INSERT: bookings, housekeeping_requests,
--    housekeeping_ratings, push_subscriptions
-- ✅ Only ADMIN/OWNER can INSERT/UPDATE/DELETE content tables
--    (minibar, services, tours, rules, translations, hot_deals, etc.)
-- ✅ service_role bypasses RLS completely (for Edge Functions)
-- ============================================
