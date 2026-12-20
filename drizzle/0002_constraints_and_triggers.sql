-- Hàm bỏ dấu tiếng Việt, IMMUTABLE để dùng được trong index.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text AS $$
  SELECT public.unaccent('public.unaccent'::regdictionary, replace(replace($1, 'đ', 'd'), 'Đ', 'D'))
$$ LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT;--> statement-breakpoint
CREATE INDEX "challenges_title_trgm_idx" ON "challenges" USING gin (f_unaccent(lower("title")) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "challenges_summary_trgm_idx" ON "challenges" USING gin (f_unaccent(lower("summary")) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "companies_name_trgm_idx" ON "companies" USING gin (f_unaccent(lower("name")) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "skills_name_trgm_idx" ON "skills" USING gin (f_unaccent(lower("name")) gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "users_name_trgm_idx" ON "users" USING gin (f_unaccent(lower("name")) gin_trgm_ops);--> statement-breakpoint

-- audit_logs chỉ cho thêm: chặn sửa và xóa.
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs là bảng chỉ thêm, không được % bản ghi', TG_OP USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();--> statement-breakpoint
CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON "audit_logs" FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();--> statement-breakpoint

-- Tiêu chí chấm: tổng trọng số của một bài toán đã duyệt không được vượt 100.
CREATE OR REPLACE FUNCTION challenge_criteria_weight_guard() RETURNS trigger AS $$
DECLARE total int;
BEGIN
  SELECT COALESCE(SUM(weight), 0) INTO total FROM challenge_criteria
   WHERE challenge_id = NEW.challenge_id AND id <> COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid);
  IF total + NEW.weight > 100 THEN
    RAISE EXCEPTION 'Tổng trọng số tiêu chí vượt 100%%' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER challenge_criteria_weight_guard_trg BEFORE INSERT OR UPDATE ON "challenge_criteria"
  FOR EACH ROW EXECUTE FUNCTION challenge_criteria_weight_guard();--> statement-breakpoint

-- Tiêu chí bị khóa từ lúc duyệt: không sửa/xóa khi bài toán đã có criteria_locked_at.
CREATE OR REPLACE FUNCTION challenge_criteria_lock_guard() RETURNS trigger AS $$
DECLARE locked timestamptz; cid uuid;
BEGIN
  cid := COALESCE(NEW.challenge_id, OLD.challenge_id);
  SELECT criteria_locked_at INTO locked FROM challenges WHERE id = cid;
  IF locked IS NOT NULL THEN
    RAISE EXCEPTION 'Tiêu chí và trọng số đã bị khóa từ lúc duyệt' USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER challenge_criteria_lock_guard_trg BEFORE INSERT OR UPDATE OR DELETE ON "challenge_criteria"
  FOR EACH ROW EXECUTE FUNCTION challenge_criteria_lock_guard();
