-- v1.11 (founder 3 Dec 2026, look-alike groups). Mirrors packages/contracts/schema.sql.
-- A sticker or marker colour the family put on a look-alike medicine, or 'none' (left plain in a marked group).
alter table medicines add column if not exists colour_mark text;
