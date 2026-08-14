
-- Roles enum + table
CREATE TYPE public.app_role AS ENUM ('admin','manager','staff');

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "profiles_self_read" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "profiles_self_update" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid());
CREATE POLICY "profiles_self_insert" ON public.profiles FOR INSERT TO authenticated WITH CHECK (id = auth.uid());

CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_roles_self_read" ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role public.app_role)
RETURNS BOOLEAN LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

-- Auto-create profile + first user becomes admin
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  is_first BOOLEAN;
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name',''), NEW.email);

  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles) INTO is_first;
  IF is_first THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin');
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'staff');
  END IF;
  RETURN NEW;
END; $$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Lookups
CREATE TABLE public.cities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'Pakistan',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cities TO authenticated;
GRANT ALL ON public.cities TO service_role;
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cities_read" ON public.cities FOR SELECT TO authenticated USING (true);
CREATE POLICY "cities_admin_write" ON public.cities FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

CREATE TABLE public.visa_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.visa_categories TO authenticated;
GRANT ALL ON public.visa_categories TO service_role;
ALTER TABLE public.visa_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "visa_categories_read" ON public.visa_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "visa_categories_write" ON public.visa_categories FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

CREATE TABLE public.embassies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  country TEXT NOT NULL,
  city TEXT,
  address TEXT,
  phone TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.embassies TO authenticated;
GRANT ALL ON public.embassies TO service_role;
ALTER TABLE public.embassies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "embassies_read" ON public.embassies FOR SELECT TO authenticated USING (true);
CREATE POLICY "embassies_write" ON public.embassies FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

CREATE TABLE public.medical_centers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  city TEXT,
  address TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.medical_centers TO authenticated;
GRANT ALL ON public.medical_centers TO service_role;
ALTER TABLE public.medical_centers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "medical_read" ON public.medical_centers FOR SELECT TO authenticated USING (true);
CREATE POLICY "medical_write" ON public.medical_centers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'))
  WITH CHECK (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'manager'));

-- Clients (sponsors / customers)
CREATE TABLE public.clients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_arabic TEXT,
  owner_name TEXT,
  oep_license_number TEXT,
  emigrant_office TEXT,
  emigrant_office_name TEXT,
  emigrant_office_city TEXT,
  address TEXT,
  address_arabic TEXT,
  phone TEXT,
  mobile TEXT,
  fax TEXT,
  email TEXT,
  subdomain TEXT,
  slug TEXT,
  file_prefix TEXT,
  starting_point TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  plan_name TEXT,
  expiry_date DATE,
  city TEXT,
  country TEXT DEFAULT 'Pakistan',
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX clients_name_idx ON public.clients (name);
CREATE INDEX clients_status_idx ON public.clients (status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clients TO authenticated;
GRANT ALL ON public.clients TO service_role;
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY "clients_read_all" ON public.clients FOR SELECT TO authenticated USING (true);
CREATE POLICY "clients_insert_staff" ON public.clients FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "clients_update_staff" ON public.clients FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "clients_delete_admin" ON public.clients FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.client_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  designation TEXT,
  phone TEXT,
  email TEXT,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.client_contacts TO authenticated;
GRANT ALL ON public.client_contacts TO service_role;
ALTER TABLE public.client_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "contacts_all" ON public.client_contacts FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Demand files
CREATE TABLE public.demand_files (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  file_number TEXT NOT NULL UNIQUE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  receiving_date DATE,
  sponsor_name TEXT,
  visa_number TEXT,
  country TEXT,
  permission_no TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX demand_files_client_idx ON public.demand_files (client_id);
CREATE INDEX demand_files_status_idx ON public.demand_files (status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.demand_files TO authenticated;
GRANT ALL ON public.demand_files TO service_role;
ALTER TABLE public.demand_files ENABLE ROW LEVEL SECURITY;
CREATE POLICY "df_read" ON public.demand_files FOR SELECT TO authenticated USING (true);
CREATE POLICY "df_write" ON public.demand_files FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "df_update" ON public.demand_files FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "df_delete" ON public.demand_files FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- Job categories (trades) on a demand file
CREATE TABLE public.demand_trades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  demand_file_id UUID NOT NULL REFERENCES public.demand_files(id) ON DELETE CASCADE,
  visa_category_id UUID REFERENCES public.visa_categories(id),
  visa_category_name TEXT NOT NULL,
  quantity INT NOT NULL DEFAULT 1,
  salary NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.demand_trades TO authenticated;
GRANT ALL ON public.demand_trades TO service_role;
ALTER TABLE public.demand_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "trades_all" ON public.demand_trades FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Candidates
CREATE TABLE public.candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  name_arabic TEXT,
  father_name TEXT,
  father_name_arabic TEXT,
  mother_name TEXT,
  gender TEXT,
  marital_status TEXT,
  religion TEXT,
  date_of_birth DATE,
  place_of_birth TEXT,
  place_of_birth_arabic TEXT,
  nationality TEXT DEFAULT 'PAKISTANI',
  address TEXT,
  phone TEXT,
  tehsil TEXT,
  district TEXT,
  province TEXT,
  qualification TEXT,
  passport_no TEXT,
  passport_issue_date DATE,
  passport_expiry_date DATE,
  passport_issue_place TEXT,
  nicop TEXT,
  cnic TEXT,
  next_of_kin_name TEXT,
  next_of_kin_relation TEXT,
  next_of_kin_phone TEXT,
  next_of_kin_nic TEXT,
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.candidates TO authenticated;
GRANT ALL ON public.candidates TO service_role;
ALTER TABLE public.candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cand_read" ON public.candidates FOR SELECT TO authenticated USING (true);
CREATE POLICY "cand_write" ON public.candidates FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "cand_update" ON public.candidates FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "cand_delete" ON public.candidates FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.trade_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_id UUID NOT NULL REFERENCES public.demand_trades(id) ON DELETE CASCADE,
  candidate_id UUID NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trade_id, candidate_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trade_assignments TO authenticated;
GRANT ALL ON public.trade_assignments TO service_role;
ALTER TABLE public.trade_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ta_all" ON public.trade_assignments FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Statement transactions
CREATE TABLE public.transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  demand_file_id UUID REFERENCES public.demand_files(id) ON DELETE SET NULL,
  txn_type TEXT NOT NULL DEFAULT 'invoice', -- invoice, payment, credit, debit
  txn_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT NOT NULL DEFAULT '',
  debit NUMERIC(12,2) NOT NULL DEFAULT 0,
  credit NUMERIC(12,2) NOT NULL DEFAULT 0,
  reference TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX txn_client_idx ON public.transactions (client_id, txn_date);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.transactions TO authenticated;
GRANT ALL ON public.transactions TO service_role;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "txn_read" ON public.transactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "txn_write" ON public.transactions FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "txn_update" ON public.transactions FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "txn_delete" ON public.transactions FOR DELETE TO authenticated USING (public.has_role(auth.uid(),'admin'));
