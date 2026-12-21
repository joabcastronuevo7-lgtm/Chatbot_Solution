-- One lead per chat session. Sending the form again corrects the earlier details.
CREATE TABLE IF NOT EXISTS leads (
  id UUID PRIMARY KEY,
  session_id UUID NOT NULL UNIQUE REFERENCES sessions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  interest TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS leads_created_idx ON leads(created_at DESC);

-- Same rule as tickets: contact details stay behind Express, Realtime only sends an empty hint.
DO $$
BEGIN
 IF to_regnamespace('realtime') IS NOT NULL THEN
   REVOKE ALL ON leads FROM anon,authenticated;
   CREATE TRIGGER support_lead_changed AFTER INSERT OR UPDATE ON leads FOR EACH ROW EXECUTE FUNCTION public.support_changed();
 END IF;
END $$;
