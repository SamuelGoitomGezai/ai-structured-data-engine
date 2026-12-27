CREATE TABLE feedback (
  day TEXT NOT NULL,
  tool TEXT NOT NULL CHECK (tool IN ('review','challenge','match','probe')),
  value TEXT NOT NULL CHECK (value IN ('yes','maybe','no')),
  priority TEXT NOT NULL CHECK (priority IN ('accuracy','clarity','import','export','language','other')),
  votes INTEGER NOT NULL DEFAULT 1 CHECK (votes BETWEEN 1 AND 500),
  PRIMARY KEY (day, tool, value, priority)
);
