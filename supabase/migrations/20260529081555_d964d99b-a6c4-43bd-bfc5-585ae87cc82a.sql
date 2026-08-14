-- Link candidates to their demand file and original legacy IDs for traceability
ALTER TABLE public.candidates
  ADD COLUMN IF NOT EXISTS demand_file_id uuid,
  ADD COLUMN IF NOT EXISTS visa_category_id uuid,
  ADD COLUMN IF NOT EXISTS legacy_id integer;

ALTER TABLE public.demand_files
  ADD COLUMN IF NOT EXISTS legacy_id integer,
  ADD COLUMN IF NOT EXISTS visa_category_id uuid,
  ADD COLUMN IF NOT EXISTS sponsor_address text,
  ADD COLUMN IF NOT EXISTS sponsor_phone text,
  ADD COLUMN IF NOT EXISTS total_visas integer,
  ADD COLUMN IF NOT EXISTS total_amount numeric;

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS legacy_id integer;

ALTER TABLE public.visa_categories
  ADD COLUMN IF NOT EXISTS legacy_id integer,
  ADD COLUMN IF NOT EXISTS name_arabic text;

ALTER TABLE public.cities
  ADD COLUMN IF NOT EXISTS legacy_id integer,
  ADD COLUMN IF NOT EXISTS name_arabic text;

ALTER TABLE public.embassies
  ADD COLUMN IF NOT EXISTS legacy_id integer;

ALTER TABLE public.medical_centers
  ADD COLUMN IF NOT EXISTS legacy_id integer,
  ADD COLUMN IF NOT EXISTS code text;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS legacy_id integer,
  ADD COLUMN IF NOT EXISTS method text;

CREATE INDEX IF NOT EXISTS idx_candidates_demand_file ON public.candidates(demand_file_id);
CREATE INDEX IF NOT EXISTS idx_demand_files_client ON public.demand_files(client_id);
CREATE INDEX IF NOT EXISTS idx_transactions_demand_file ON public.transactions(demand_file_id);
CREATE INDEX IF NOT EXISTS idx_clients_legacy ON public.clients(legacy_id);
CREATE INDEX IF NOT EXISTS idx_demand_files_legacy ON public.demand_files(legacy_id);
CREATE INDEX IF NOT EXISTS idx_candidates_legacy ON public.candidates(legacy_id);