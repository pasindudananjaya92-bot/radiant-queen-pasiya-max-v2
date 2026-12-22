const sql = `
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema='public' AND table_name='queen_alerts'
ORDER BY ordinal_position;
`;

// If "seen" is missing (unlikely — businessPack inserts seen:false):
// ALTER TABLE public.queen_alerts ADD COLUMN IF NOT EXISTS seen boolean DEFAULT false;

export default sql;