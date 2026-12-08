-- Fix work/total times (minutes) of the old-blog recipes imported earlier.
-- prep_time = work time, cook_time = total time (the site labels it "זמן כולל").
-- Run once in the Supabase SQL Editor.
BEGIN;
UPDATE recipes SET prep_time = 30, cook_time = 255 WHERE title = $q$🍞 עוגת שמרים פרווה$q$ AND uploader_name = $q$בלוג ישן$q$;  -- PDF: about 4¼ hours
UPDATE recipes SET prep_time = 15, cook_time = 135 WHERE title = $q$🍳 שקשוקה$q$ AND uploader_name = $q$בלוג ישן$q$;  -- frying + ~2h on low heat
UPDATE recipes SET prep_time = 15, cook_time = 25 WHERE title = $q$🍪 עוגיות שוקולצ'יפס מתכון בסיסי$q$ AND uploader_name = $q$בלוג ישן$q$;  -- was total < work time
UPDATE recipes SET prep_time = 15, cook_time = 75 WHERE title = $q$🍪 עוגיות שוקולד צ'יפס מקורמלות$q$ AND uploader_name = $q$בלוג ישן$q$;  -- includes 30-40 min chilling + 12 min baking
UPDATE recipes SET prep_time = 20, cook_time = 75 WHERE title = $q$🍪 עוגיות שוקולד צ'יפס ממש טובות$q$ AND uploader_name = $q$בלוג ישן$q$;  -- includes 30 min freezing + 17 min baking
UPDATE recipes SET prep_time = 20, cook_time = 30 WHERE title = $q$🍫 כדורי שוקולד$q$ AND uploader_name = $q$בלוג ישן$q$;  -- was 0
UPDATE recipes SET prep_time = 5, cook_time = 10 WHERE title = $q$🍫 גנאש שוקולד$q$ AND uploader_name = $q$בלוג ישן$q$;
UPDATE recipes SET prep_time = 2, cook_time = 3 WHERE title = $q$🍫 גנאש שוקולד פרווה$q$ AND uploader_name = $q$בלוג ישן$q$;  -- was total < work time
UPDATE recipes SET prep_time = 15, cook_time = 35 WHERE title = $q$🍫 בראוניז (חן ואלון)$q$ AND uploader_name = $q$בלוג ישן$q$;  -- 15 min prep + 15-20 min baking
UPDATE recipes SET prep_time = 10, cook_time = 40 WHERE title = $q$🎂 עוגת 123$q$ AND uploader_name = $q$בלוג ישן$q$;  -- 10 min prep + 30 min baking
UPDATE recipes SET prep_time = 15, cook_time = 60 WHERE title = $q$🎂 עוגת יומולדת של אלישבע$q$ AND uploader_name = $q$בלוג ישן$q$;
UPDATE recipes SET prep_time = 15, cook_time = 60 WHERE title = $q$🍋 Lemon Bars של זיידי$q$ AND uploader_name = $q$בלוג ישן$q$;  -- 15 min prep + 20 + 25 min baking
UPDATE recipes SET prep_time = 20, cook_time = 60 WHERE title = $q$🍰 עוגת וניל ופירות - מושלמת$q$ AND uploader_name = $q$בלוג ישן$q$;  -- 20 min prep + ~30-45 min baking
UPDATE recipes SET prep_time = 30, cook_time = 50 WHERE title = $q$🥞 בלינצ'ס$q$ AND uploader_name = $q$בלוג ישן$q$;  -- was total < work time
COMMIT;
