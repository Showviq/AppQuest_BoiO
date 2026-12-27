-- What was read, author by author (CATALOGING.md 4a, D-112), so that nothing is read twice and a later build can be
-- held against it. One row per book and round, one per author and round. Internal: no page shows it.
CREATE TABLE IF NOT EXISTS ref.author_round (
    person_id   uuid NOT NULL,                  -- as it was then; redirects are followed
    round       text NOT NULL,                  -- the folder's name: 'trial-1', 'batch-2'
    name        text NOT NULL,
    a           jsonb NOT NULL,                 -- each reader's page on the person: identity, years, sources, namesakes
    b           jsonb NOT NULL,
    checked_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (person_id, round)
);
CREATE TABLE IF NOT EXISTS ref.work_round (
    work_id     uuid NOT NULL,
    person_id   uuid NOT NULL,                  -- on whose page the book was read
    round       text NOT NULL,
    title       text NOT NULL,
    outcome     text NOT NULL CHECK (outcome IN ('verified', 'checked_one_source', 'fix', 'not_this_author', 'look_closer', 'unclear')),
    records     text[] NOT NULL,                -- source records it stood on: another set later is another book, or news
    a           jsonb NOT NULL,
    b           jsonb NOT NULL,
    checked_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (work_id, person_id, round)
);
