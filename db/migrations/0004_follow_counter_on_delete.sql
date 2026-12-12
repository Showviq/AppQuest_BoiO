-- Deleting an account removes its follows (ON DELETE CASCADE); the counter must then only update
-- the stats rows that still exist, never create one for the reader being deleted.
CREATE OR REPLACE FUNCTION social.follow_counters() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  d_acc int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'accepted' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'accepted' THEN 1 ELSE 0 END);
  d_req int := (CASE WHEN TG_OP <> 'DELETE' AND NEW.status = 'pending' THEN 1 ELSE 0 END)
             - (CASE WHEN TG_OP <> 'INSERT' AND OLD.status = 'pending' THEN 1 ELSE 0 END);
  r record;
BEGIN
  IF TG_OP = 'DELETE' THEN r := OLD; ELSE r := NEW; END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO library.user_stats (user_id) VALUES (r.follower_id), (r.followee_id) ON CONFLICT DO NOTHING;
  END IF;
  IF d_acc <> 0 THEN
    UPDATE library.user_stats SET following = following + d_acc WHERE user_id = r.follower_id;
    UPDATE library.user_stats SET followers = followers + d_acc WHERE user_id = r.followee_id;
  END IF;
  IF d_req <> 0 THEN
    UPDATE library.user_stats SET pending_requests = pending_requests + d_req WHERE user_id = r.followee_id;
  END IF;
  RETURN NULL;
END $$;
