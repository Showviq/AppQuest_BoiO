-- Undo takes back verdicts on pairs (desk.pair) and answered questions (desk.task) too, and says no when somebody read what it would take
-- away. Before, every split that made a new person could not be undone: the pair "two people" still led to the new one.
-- Safe to run again. `python -m boio_catalog core migrate` runs every numbered file here; core.sql itself is for an empty database.

-- Inside a change set a pair and a question are logged like a row of the core; outside one (an importer's own questions) they need none. UTC: a time as text has to read the same in every session.
CREATE OR REPLACE FUNCTION desk.log_note() RETURNS trigger LANGUAGE plpgsql SET timezone = 'UTC' AS $$
DECLARE s bigint := nullif(current_setting('desk.set', true), '')::bigint;
BEGIN
  IF s IS NULL OR (TG_OP = 'UPDATE' AND to_jsonb(OLD) = to_jsonb(NEW)) THEN RETURN NULL; END IF;
  INSERT INTO desk.change (set_id, tbl, before, after, k_old, k_new) VALUES (s, TG_TABLE_NAME,
    CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END, CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END,
    CASE WHEN TG_OP <> 'INSERT' THEN desk.key(to_jsonb(OLD), TG_ARGV) END, CASE WHEN TG_OP <> 'DELETE' THEN desk.key(to_jsonb(NEW), TG_ARGV) END);
  RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER log AFTER INSERT OR UPDATE OR DELETE ON desk.pair FOR EACH ROW EXECUTE FUNCTION desk.log_note('a', 'b');
CREATE OR REPLACE TRIGGER log AFTER INSERT OR UPDATE OR DELETE ON desk.task FOR EACH ROW EXECUTE FUNCTION desk.log_note('id');

-- The same two helpers as in core.sql, for the tables of desk as well.
CREATE OR REPLACE FUNCTION desk.by_key(tbl text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT string_agg(format('t.%1$I = r.%1$I', a.attname), ' AND ') FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
  WHERE i.indrelid = coalesce(to_regclass('core.' || quote_ident(tbl)), to_regclass('desk.' || quote_ident(tbl))) AND i.indisprimary
$$;
CREATE OR REPLACE FUNCTION desk.own_columns(tbl text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT string_agg(quote_ident(attname), ',' ORDER BY attnum) FROM pg_attribute
  WHERE attrelid = coalesce(to_regclass('core.' || quote_ident(tbl)), to_regclass('desk.' || quote_ident(tbl))) AND attnum > 0 AND NOT attisdropped AND attgenerated = ''
$$;

-- desk.undo of core.sql, with pairs, questions and readings.
CREATE OR REPLACE FUNCTION desk.undo(target bigint, who text, why text) RETURNS bigint LANGUAGE plpgsql SET timezone = 'UTC' AS $$
DECLARE c record; s bigint; n int; later text; cols text; key text; sch text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM desk.change_set WHERE id = target) THEN RAISE EXCEPTION 'no change set %', target; END IF;
  IF EXISTS (SELECT 1 FROM desk.change_set WHERE undoes = target) THEN RAISE EXCEPTION 'undo %: undone already', target; END IF;
  IF EXISTS (SELECT 1 FROM desk.change_set x WHERE x.id = target AND x.action IN ('audited_ok', 'not_sacred', 'own_volumes'))
     AND NOT EXISTS (SELECT 1 FROM desk.change WHERE set_id = target) THEN
    RAISE EXCEPTION 'undo %: what was read stays read (desk.reading); there is nothing to take back', target; END IF;
  -- a thing it made goes: what somebody read about it since would hang in the air
  SELECT string_agg(DISTINCT r.reader, ', ') INTO later FROM desk.change m JOIN desk.reading r ON r.thing_id::text = m.after->>'id'
    WHERE m.set_id = target AND m.tbl = 'thing' AND m.before IS NULL;
  IF later IS NOT NULL THEN RAISE EXCEPTION 'undo %: what it made was read since by %; correct it with a new change instead', target, later; END IF;
  s := desk.begin('undo', who, why, target);
  SELECT string_agg(DISTINCT l.set_id::text, ', ') INTO later FROM desk.change m JOIN desk.change l ON l.tbl = m.tbl AND l.tbl <> 'task' AND l.id > m.id AND l.set_id <> target
    AND (l.k_old IN (m.k_old, m.k_new) OR l.k_new IN (m.k_old, m.k_new)) JOIN desk.change_set x ON x.id = l.set_id AND x.depth % 2 = 0
    WHERE m.set_id = target AND NOT EXISTS (SELECT 1 FROM desk.change_set u WHERE u.undoes = x.id);
  IF later IS NOT NULL THEN RAISE EXCEPTION 'undo %: changed since by change set %; undo that first', target, later; END IF;
  -- what it made is gone after this: no later change that stands may have used it, even if nothing leads to it at the moment
  SELECT string_agg(DISTINCT l.set_id::text, ', ') INTO later FROM desk.change m
    JOIN desk.change l ON l.tbl <> 'task' AND l.id > m.id AND l.set_id <> target
     AND CASE m.tbl WHEN 'thing' THEN position(m.k_new IN concat(l.before::text, l.after::text)) > 0
                    ELSE l.tbl = 'credit' AND m.k_new IN (concat_ws('|', l.before->>'source', l.before->>'source_id'), concat_ws('|', l.after->>'source', l.after->>'source_id')) END
    JOIN desk.change_set x ON x.id = l.set_id AND x.depth % 2 = 0
    WHERE m.set_id = target AND m.before IS NULL AND m.tbl IN ('thing', 'record_link') AND NOT EXISTS (SELECT 1 FROM desk.change_set u WHERE u.undoes = x.id);
  IF later IS NOT NULL THEN RAISE EXCEPTION 'undo %: change set % uses what it made; undo that first', target, later; END IF;
  -- verdicts and questions about what it made, written before they were logged or outside a change set, go with it
  CREATE TEMP TABLE IF NOT EXISTS undo_made (id uuid) ON COMMIT DROP;
  TRUNCATE undo_made;
  INSERT INTO undo_made SELECT (m.after->>'id')::uuid FROM desk.change m WHERE m.set_id = target AND m.tbl = 'thing' AND m.before IS NULL;
  IF EXISTS (SELECT 1 FROM undo_made) THEN
    DELETE FROM desk.pair p WHERE (p.a IN (SELECT id FROM undo_made) OR p.b IN (SELECT id FROM undo_made))
      AND NOT EXISTS (SELECT 1 FROM desk.change m WHERE m.set_id = target AND m.tbl = 'pair' AND m.k_new = p.a || '|' || p.b);
    DELETE FROM desk.task t WHERE t.thing_id IN (SELECT id FROM undo_made)
      AND NOT EXISTS (SELECT 1 FROM desk.change m WHERE m.set_id = target AND m.tbl = 'task' AND m.k_new = t.id::text);
  END IF;
  -- a split onto somebody held already, from before verdicts were logged: its "two people" is taken back too
  DELETE FROM desk.pair p USING desk.change_set x WHERE x.id = target AND x.action = 'split_person' AND p.verdict = 'different' AND p.who = x.who AND left(p.why, 1000) = x.why
    AND NOT EXISTS (SELECT 1 FROM desk.change m WHERE m.set_id = target AND m.tbl = 'pair')
    AND EXISTS (SELECT 1 FROM desk.change m WHERE m.set_id = target AND m.tbl = 'credit'
                AND (p.a::text, p.b::text) IN ((m.before->>'person_id', m.after->>'person_id'), (m.after->>'person_id', m.before->>'person_id')));
  FOR c IN SELECT * FROM desk.change WHERE set_id = target ORDER BY id DESC LOOP
    IF c.tbl = 'patch' THEN                                  -- a record's text (clean.patch): ours off, the one before it on again
      UPDATE clean.patch SET revoked_at = now(), revoked_by = 'desk:' || s WHERE tag = 'desk:' || target AND revoked_at IS NULL
        AND source = c.after->>'source' AND source_id = c.after->>'source_id' AND field = c.after->>'field';
      IF NOT FOUND THEN RAISE EXCEPTION 'undo %: the % of record % was changed since; undo that first', target, c.after->>'field', c.after->>'source_id'; END IF;
      UPDATE clean.patch SET revoked_at = NULL, revoked_by = NULL WHERE revoked_by = 'desk:' || target
        AND source = c.after->>'source' AND source_id = c.after->>'source_id' AND field = c.after->>'field';
      INSERT INTO desk.change (set_id, tbl, after, k_new) VALUES (s, 'patch', c.after, c.k_new);
      CONTINUE;
    END IF;
    sch := CASE WHEN c.tbl IN ('pair', 'task') THEN 'desk' ELSE 'core' END;
    cols := desk.own_columns(c.tbl); key := desk.by_key(c.tbl);
    IF c.after IS NULL THEN
      EXECUTE format('INSERT INTO %3$I.%1$I (%2$s) SELECT %2$s FROM jsonb_populate_record(NULL::%3$I.%1$I, $1)' || CASE c.tbl WHEN 'task' THEN ' ON CONFLICT DO NOTHING' ELSE '' END, c.tbl, cols, sch) USING c.before;
    ELSIF c.before IS NULL THEN
      EXECUTE format('DELETE FROM %3$I.%1$I t USING jsonb_populate_record(NULL::%3$I.%1$I, $1) r WHERE %2$s AND (to_jsonb(t) = $1 OR $2)', c.tbl, key, sch)
        USING c.after, c.tbl = 'task';      -- a question it asked goes, answered or not
    ELSE
      EXECUTE format('UPDATE %4$I.%1$I t SET (%2$s) = (SELECT %2$s FROM jsonb_populate_record(NULL::%4$I.%1$I, $1)) '
                     'FROM jsonb_populate_record(NULL::%4$I.%1$I, $2) r WHERE %3$s AND to_jsonb(t) = $2', c.tbl, cols, key, sch) USING c.before, c.after;
    END IF;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF n <> 1 AND c.tbl <> 'task' THEN        -- a question answered since keeps its answer
      RAISE EXCEPTION 'undo %: a row of %.% is not as it left it', target, sch, c.tbl;
    END IF;
  END LOOP;
  RETURN s;
END $$;
