-- Challenge logos: up to three pictures per challenge (a large free-form one, a small landscape rectangle and a square). They are ordinary rows in image.
ALTER TABLE challenge ADD COLUMN logo_large_id TEXT REFERENCES image(id);
ALTER TABLE challenge ADD COLUMN logo_wide_id TEXT REFERENCES image(id);
ALTER TABLE challenge ADD COLUMN logo_square_id TEXT REFERENCES image(id);
