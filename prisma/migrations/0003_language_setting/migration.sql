INSERT INTO "Setting" ("key", "value") VALUES ('whisper_language', 'auto')
ON CONFLICT ("key") DO NOTHING;
