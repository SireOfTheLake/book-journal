-- Which characters tell a book from their point of view. It belongs to the book's link to the character, because the same character can be the POV in one book and not in another.
ALTER TABLE book_character ADD COLUMN is_pov INTEGER NOT NULL DEFAULT 0;
