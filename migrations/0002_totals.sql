-- Aggregate counts on write so public reads do not scan the lights table.
CREATE TABLE light_counts (egg TEXT PRIMARY KEY REFERENCES eggs(id), total INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO light_counts SELECT egg, count(*) FROM lights GROUP BY egg;
--> statement-breakpoint
CREATE TRIGGER count_light AFTER INSERT ON lights BEGIN
  INSERT INTO light_counts VALUES (NEW.egg,1)
  ON CONFLICT(egg) DO UPDATE SET total=total+1;
END;
--> statement-breakpoint
CREATE TRIGGER count_unlight AFTER DELETE ON lights BEGIN
  UPDATE light_counts SET total=total-1 WHERE egg=OLD.egg;
END;
