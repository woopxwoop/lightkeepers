-- The companion now connects through the browser and uses app_keys.
DROP TABLE IF EXISTS public.sync_keys;

NOTIFY pgrst, 'reload schema';
