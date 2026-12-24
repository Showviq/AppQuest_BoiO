-- The pattern a publisher's page draws in its second colour (D-090). NULL = none.
ALTER TABLE community.publisher_page
  ADD COLUMN pattern text CHECK (pattern IN ('stitch', 'jamdani', 'alpona', 'kalka', 'waves')),
  ADD CHECK (pattern IS NULL OR colour IS NOT NULL);
