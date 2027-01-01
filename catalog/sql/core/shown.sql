-- The shown layer is worked out from the core (boio_catalog.pages). The build before it emptied catalog.* and wrote it anew; a checkout without the
-- guard in build.py could still do that, so the database refuses it. Pages says who it is; the app and the demo pages take away a few rows at most.
CREATE OR REPLACE FUNCTION core.keep_shown() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('core.pages', true) IS DISTINCT FROM 'on' AND (SELECT count(*) FROM gone) > 500 THEN
    RAISE EXCEPTION '%.% is written from the core: use boio_catalog.desk and boio_catalog.pages, not build (docs/catalog/overview.md)', TG_TABLE_SCHEMA, TG_TABLE_NAME;
  END IF;
  RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['work', 'edition', 'person', 'publisher', 'contribution'] LOOP
    EXECUTE format('CREATE OR REPLACE TRIGGER keep_shown AFTER DELETE ON catalog.%I REFERENCING OLD TABLE AS gone FOR EACH STATEMENT EXECUTE FUNCTION core.keep_shown()', t);
    EXECUTE format('ALTER TABLE catalog.%I ENABLE ALWAYS TRIGGER keep_shown', t);   -- the build switches ordinary triggers off
  END LOOP;
END $$;
