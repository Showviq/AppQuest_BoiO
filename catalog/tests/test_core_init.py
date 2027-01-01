"""`core init`: a new database gets an empty core that works, and no other database is touched. In a database of its own."""
import unittest

import psycopg

from boio_catalog.db import connect, has_core, init_core, migrate
from boio_catalog.pages import remake

NAME = "boio_core_init_test"


class CoreInit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            cls.main = connect()
        except psycopg.OperationalError:
            raise unittest.SkipTest("no database")
        cls.main.autocommit = True
        cls.main.execute(f"DROP DATABASE IF EXISTS {NAME}")
        cls.main.execute(f"CREATE DATABASE {NAME}")
        i = cls.main.info
        cls.db = psycopg.connect(host=i.host, port=i.port, user=i.user, password=i.password, dbname=NAME)

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.main.execute(f"DROP DATABASE IF EXISTS {NAME}")
        cls.main.close()

    def refused(self, why):
        with self.assertRaises(SystemExit) as e:
            init_core(self.db)
        self.assertIn(why, str(e.exception))

    def test_init(self):
        self.refused("migrate")
        migrate(self.db)
        with self.db.transaction(force_rollback=True):
            self.db.execute("INSERT INTO catalog.work (id, title) VALUES (gen_random_uuid(), 'বই')")
            self.refused("holds books")
        init_core(self.db)
        self.assertTrue(has_core(self.db))
        self.assertEqual(self.db.execute("SELECT count(*) FROM pg_trigger WHERE tgname = 'keep_shown'").fetchone()[0], 5)
        self.assertFalse(remake(self.db))        # nothing in it, nothing shown
        self.refused("already")
