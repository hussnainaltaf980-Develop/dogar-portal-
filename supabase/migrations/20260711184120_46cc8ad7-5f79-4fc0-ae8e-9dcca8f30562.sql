
-- RLS policies for candidate-photos bucket (private, staff-only)
CREATE POLICY "Authenticated can read candidate photos"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'candidate-photos');

CREATE POLICY "Authenticated can upload candidate photos"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'candidate-photos');

CREATE POLICY "Authenticated can update candidate photos"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'candidate-photos');

CREATE POLICY "Authenticated can delete candidate photos"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'candidate-photos');
