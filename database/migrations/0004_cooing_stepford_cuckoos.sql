ALTER TABLE "plots" ADD COLUMN "forestix_ref" text;
--> statement-breakpoint
UPDATE plots AS p
SET forestix_ref = COALESCE(
  (SELECT m.raw->>'plot_id' FROM ml_analysis_results AS m
   WHERE m.organization_id = p.organization_id AND m.plot_id = p.id
     AND m.provenance = 'FORESTIX_TRAIN' AND m.raw->>'plot_id' ~ '^(G[1-4]|LOSS)-'
   ORDER BY m.analyzed_at, m.id LIMIT 1),
  CASE WHEN p.code ~ '^(G[1-4]|LOSS)-' THEN p.code END
)
WHERE p.provenance = 'FORESTIX_TRAIN';
--> statement-breakpoint
WITH legacy AS (
  SELECT id, organization_id, lower(btrim(regexp_replace(btrim(district), '^อำเภอ', ''))) AS district_name
  FROM plots WHERE code !~ '^NAN-[A-Z]{2,3}-[0-9]{4}$'
), districts AS (
  SELECT id, organization_id, 'NAN-' || CASE
    WHEN district_name IN ('mueang nan', 'เมืองน่าน') THEN 'MN'
    WHEN district_name IN ('mae charim', 'แม่จริม') THEN 'MC'
    WHEN district_name IN ('ban luang', 'บ้านหลวง') THEN 'BL'
    WHEN district_name IN ('na noi', 'นาน้อย') THEN 'NN'
    WHEN district_name IN ('pua', 'ปัว') THEN 'PUA'
    WHEN district_name IN ('tha wang pha', 'ท่าวังผา') THEN 'TWP'
    WHEN district_name IN ('wiang sa', 'เวียงสา') THEN 'WS'
    WHEN district_name IN ('thung chang', 'ทุ่งช้าง') THEN 'TC'
    WHEN district_name IN ('chiang klang', 'เชียงกลาง') THEN 'CK'
    WHEN district_name IN ('na muen', 'นาหมื่น') THEN 'NM'
    WHEN district_name IN ('santi suk', 'สันติสุข') THEN 'SS'
    WHEN district_name IN ('bo kluea', 'บ่อเกลือ') THEN 'BK'
    WHEN district_name IN ('song khwae', 'สองแคว') THEN 'SK'
    WHEN district_name IN ('phu phiang', 'ภูเพียง') THEN 'PP'
    WHEN district_name IN ('chaloem phra kiat', 'เฉลิมพระเกียรติ') THEN 'CPK'
    ELSE 'UNK' END || '-' AS prefix
  FROM legacy
), used AS (
  SELECT organization_id, left(code, length(code) - 4) AS prefix, max(right(code, 4)::integer) AS last_used
  FROM plots WHERE code ~ '^NAN-[A-Z]{2,3}-[0-9]{4}$'
  GROUP BY organization_id, left(code, length(code) - 4)
), numbered AS (
  SELECT d.id, d.prefix, COALESCE(u.last_used, 0) +
    row_number() OVER (PARTITION BY d.organization_id, d.prefix ORDER BY d.id) AS sequence
  FROM districts AS d LEFT JOIN used AS u USING (organization_id, prefix)
)
UPDATE plots AS p
SET code = n.prefix || repeat('0', greatest(0, 4 - length(n.sequence::text))) || n.sequence::text
FROM numbered AS n WHERE p.id = n.id;
