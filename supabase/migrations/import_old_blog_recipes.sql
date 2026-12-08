-- Old blog import (בלוג מתכונים דיסין)
-- Run once in the Supabase SQL Editor.
-- 1) Adds recipes.uploader_name (display name shown as "העלאה: ...").
-- 2) Detaches the 19 recipes already on the site that came from the old blog from any user, and marks them "בלוג ישן".
-- 3) Inserts the 15 old-blog recipes that were not on the site yet, with no user and uploader "בלוג ישן".
-- 4) Lets the admin account update/delete recipes that have no owner (otherwise they could not be edited).

BEGIN;

ALTER TABLE recipes ADD COLUMN IF NOT EXISTS uploader_name text;
ALTER TABLE recipes ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE recipes ALTER COLUMN user_email DROP NOT NULL;

UPDATE recipes
SET user_id = NULL, user_email = NULL, uploader_name = $q$בלוג ישן$q$
WHERE id IN (
  'c666514a-4457-4c02-beae-d57e8adf75d4',
  '5b05c664-2616-49dd-b463-cc770dff2fca',
  '06097109-322c-49f0-8f14-cfa549e4e3f6',
  '6ca27198-dba9-41f6-a6bc-56aa83d5d370',
  'a22f22ae-328e-4ed9-9d3b-ed8566951519',
  'd396d4e9-1121-4df0-91ef-d059db362628',
  'd575c53d-2c31-42df-9fec-daeabcd85db4',
  '9b83a241-8e3d-4fcb-ba9c-bce30abac29f',
  '512c4185-e417-46b5-bde6-ee9561e8b903',
  'dc1eb550-c148-4621-8655-df7295f6abea',
  '3bbcf288-1066-4013-90fa-43f92bddfbb8',
  'fa8457d2-a643-4a9b-96fa-230daa9048af',
  '0e56b885-ab9f-485d-90e8-cfb4cf08cab6',
  '60ccbba4-8996-41ac-a1f9-9c6260e17355',
  'add46023-82fa-4565-8d67-f515f5523b7b',
  '17e4b4d6-358f-4d39-ba95-ef27e50870a8',
  '456b453c-25d6-44af-aa26-f2c62c411b80',
  '38bd98b3-5152-42d1-b158-40da1fcff0a3',
  '00516e44-73fa-485c-a50a-971976d9c199'
);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍳 שקשוקה$q$, '', '', $q$תוספות$q$, 15, 130, 1, $q$סיר$q$, 'easy', $q$בלוג מתכונים דיסין$q$,
  $q$[{"unit":"כפות","amount":3,"comment":"","amount_raw":"3","product_name":"שמן"},{"unit":"ראשי","amount":2,"comment":"חתוכים","amount_raw":"2","product_name":"שום"},{"unit":"","amount":0,"comment":"לפי הטעם","amount_raw":"","product_name":"פלפל ירוק חריף"},{"unit":"יחידות","amount":2,"comment":"חתוכות קטן","amount_raw":"2","product_name":"גמבות אדומות"},{"unit":"יחידות","amount":10,"comment":"חתוכות קטן","amount_raw":"10","product_name":"עגבניות רכות"},{"unit":"כפות","amount":2,"comment":"גדושות","amount_raw":"2","product_name":"פפריקה מתוקה"},{"unit":"","amount":0,"comment":"לפי הטעם","amount_raw":"","product_name":"מלח"},{"unit":"","amount":0,"comment":"לפי הטעם","amount_raw":"","product_name":"פלפל שחור"}]$q$::jsonb,
  $q$["לטגן בסיר את השמן והשום.","להוסיף את הפלפל החריף ולטגן ביחד.","להוסיף את הגמבות ולטגן ביחד.","להוסיף את העגבניות ולטגן ביחד.","להשאיר על אש נמוכה, בלי כיסוי, למשך כשעתיים.","להוסיף פפריקה, מלח ופלפל.","לכבות את האש 5 דקות אחרי ששמים את התבלינים."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍳 שקשוקה$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🎂 עוגת 123$q$, '', '', $q$קינוחים$q$, 10, 30, 1, $q$2 תבניות$q$, 'easy', $q$בלוג מתכונים דיסין$q$,
  $q$[{"unit":"יחידות","amount":3,"comment":"או 4","amount_raw":"3","product_name":"ביצים"},{"unit":"כוסות","amount":3,"comment":"","amount_raw":"3","product_name":"קמח"},{"unit":"כוסות","amount":3,"comment":"","amount_raw":"3","product_name":"סוכר"},{"unit":"כוסות","amount":2,"comment":"","amount_raw":"2","product_name":"מים"},{"unit":"כפיות","amount":2,"comment":"","amount_raw":"2","product_name":"תמצית וניל"},{"unit":"כפיות","amount":2,"comment":"או כפית סודה לשתיה + שקית אבקת אפיה","amount_raw":"2","product_name":"סודה לשתיה"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"שמן"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"קקאו"},{"unit":"כפית","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"מלח"}]$q$::jsonb,
  $q$["לערבב קודם את כל הנוזלים (ביצים, מים, תמצית וניל ושמן).","להוסיף את כל השאר ולערבב היטב, שלא יהיו גושים.","לשים בשתי תבניות ולאפות בחום בינוני כ-30 דקות."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🎂 עוגת 123$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🎂 עוגת יומולדת של אלישבע$q$, '', '', $q$קינוחים$q$, 15, 40, 1, $q$תבנית$q$, 'easy', $q$אלישבע$q$,
  $q$[{"unit":"יחידות","amount":3,"comment":"","amount_raw":"3","product_name":"ביצים"},{"unit":"כוס","amount":1.25,"comment":"","amount_raw":"1.25","product_name":"סוכר"},{"unit":"כוס","amount":0.75,"comment":"","amount_raw":"0.75","product_name":"שמן"},{"unit":"כוס","amount":1,"comment":"או מים","amount_raw":"1","product_name":"חלב"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"תמצית וניל"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"קקאו"},{"unit":"כוס","amount":1.5,"comment":"","amount_raw":"1.5","product_name":"קמח"},{"unit":"שקית","amount":1,"comment":"","amount_raw":"1","product_name":"אבקת אפיה"},{"unit":"","amount":0,"comment":"קצת","amount_raw":"","product_name":"מלח"}]$q$::jsonb,
  $q$["להקציף ביצים עם סוכר לתערובת תפוחה ומאוד אוורירית.","להוסיף את שאר המצרכים לאט, ולערבב עד שנטמע.","לאפות בחום 160 מעלות עד שקיסם יוצא עם פירורים לחים."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🎂 עוגת יומולדת של אלישבע$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍪 עוגיות שוקולצ'יפס מתכון בסיסי$q$, '', '', $q$קינוחים$q$, 15, 10, 1, $q$מגש עוגיות$q$, 'easy', $q$בלוג מתכונים דיסין$q$,
  $q$[{"unit":"חבילה","amount":1,"comment":"או כוס שמן","amount_raw":"1","product_name":"מרגרינה"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"סוכר לבן"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"סוכר חום"},{"unit":"יחידות","amount":2,"comment":"","amount_raw":"2","product_name":"ביצים"},{"unit":"כפיות","amount":2,"comment":"","amount_raw":"2","product_name":"תמצית וניל"},{"unit":"כוסות","amount":2.25,"comment":"","amount_raw":"2.25","product_name":"קמח"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"סודה לשתיה"},{"unit":"קורט","amount":1,"comment":"","amount_raw":"1","product_name":"מלח"},{"unit":"שקית","amount":1,"comment":"","amount_raw":"1","product_name":"שוקולצ'יפס"}]$q$::jsonb,
  $q$["לערבב את המרגרינה והסוכר.","להוסיף את הביצים ותמצית הוניל ולערבב עד לקבלת תערובת אוורירית.","להוסיף את הקמח, המלח והסודה לשתיה ולערבב עד לתערובת אחידה.","להוסיף את השוקולצ'יפס.","לעשות כדורים ולאפות בחום בינוני 8-10 דקות."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍪 עוגיות שוקולצ'יפס מתכון בסיסי$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍞 עוגת שמרים פרווה$q$, '', '', $q$קינוחים$q$, 30, 225, 1, $q$6 תבניות אנגליש קייק$q$, 'medium', $q$חן ואלון$q$,
  $q$[{"text":"לבצק","type":"subtitle"},{"unit":"ק\"ג","amount":1,"comment":"","amount_raw":"1","product_name":"קמח"},{"unit":"כפות","amount":2,"comment":"","amount_raw":"2","product_name":"שמרים יבשים"},{"unit":"כוס","amount":0.667,"comment":"","amount_raw":"0.667","product_name":"סוכר"},{"unit":"שקיות","amount":2,"comment":"","amount_raw":"2","product_name":"סוכר וניל"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"שמן"},{"unit":"יחידות","amount":3,"comment":"בגודל M","amount_raw":"3","product_name":"ביצים"},{"unit":"קורט","amount":1,"comment":"","amount_raw":"1","product_name":"מלח"},{"unit":"כוסות","amount":2.25,"comment":"","amount_raw":"2.25","product_name":"מים"},{"text":"למילוי","type":"subtitle"},{"unit":"כוס","amount":1,"comment":"איכותי","amount_raw":"1","product_name":"קקאו"},{"unit":"כוסות","amount":2,"comment":"","amount_raw":"2","product_name":"סוכר"},{"unit":"כוס","amount":0.25,"comment":"","amount_raw":"0.25","product_name":"שמן"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"מים"},{"text":"לסירופ","type":"subtitle"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"מים"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"סוכר"},{"unit":"פרוסה","amount":1,"comment":"או קלמנטינה","amount_raw":"1","product_name":"תפוז"}]$q$::jsonb,
  $q$["מכינים את הבצק: במיקסר עם וו לישה מערבלים את הקמח עם השמרים ו-2 סוגי הסוכר.","מוסיפים את המים, הביצים, השמן והמלח ומערבלים כעשר דקות על מהירות נמוכה עד ליצירת בצק רך. הבצק אמור לצאת מעט דביק, לא להיבהל, זה יסתדר בהמשך.","מכסים את הקערה בניילון נצמד ומתפיחים כשעה עד להכפלת הנפח.","\"מפילים\" את הבצק בעזרת הידיים, כלומר מורידים ממנו את נפחו מהצדדים, אך לא לשים ממש. מתפיחים כשעה נוספת.","מכינים את המילוי: מערבבים את הקקאו עם הסוכר, השמן והמים.","מקמחים את משטח העבודה ומחלקים את הבצק ל-6 כדורים שווים.","מקמחים כדור בצק ומרדדים לעלה דק ממש. חשוב שאורך הבצק לא יעלה על אורך התבנית - אם כן, מרדדים לרוחב. אם הבצק נדבק למערוך מוסיפים עוד קמח, לא לפחד מהקמח.","מורחים שכבה דקה של המילוי על כל הבצק ומגלגלים לאורכו לרולדה יפה והדוקה. חשוב ששכבת המילוי תהיה דקה, אחרת השוקולד ישתלט על הבצק. אם קשה למרוח, מוסיפים טיפה מים כדי לדלל.","בעזרת סכין חדה חותכים את הרולדה לאורכה ל-2 ויוצרים צמה משתי הרצועות. מכניסים לתבנית אנגליש קייק ומניחים בצד להתפחה.","חוזרים על הפעולה עם כל כדורי הבצק.","בזמן שהעוגות תופחות מחממים תנור ל-180 מעלות.","מכינים את הסירופ: מניחים בסיר את כל מרכיבי הסירופ ומבשלים על להבה גבוהה עד לרתיחה. מנמיכים את הלהבה ומבשלים עד להסמכה קלה.","כשהעוגות הכפילו את נפחן מכניסים לתנור ל-40 דקות, או עד שהן עולות ומשחימות היטב.","מוציאים מהתנור, משקים בסירופ וקוראים לשכנים.","(אם רוצים להקפיא את העוגות, עדיף לצנן ולהקפיא לפני שלב הסירופ. בזמן ההגשה מחממים את העוגה בתנור ושופכים עליה סירופ)"]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍞 עוגת שמרים פרווה$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍪 עוגיות שוקולד צ'יפס מקורמלות$q$, '', '', $q$קינוחים$q$, 15, 55, 1, $q$20-22 עוגיות$q$, 'easy', $q${"text":"kerenagam","url":"https://kerenagam.co.il/%D7%A2%D7%95%D7%92%D7%99%D7%95%D7%AA-%D7%97%D7%9E%D7%90%D7%94-%D7%97%D7%95%D7%9E%D7%94-%D7%95%D7%A9%D7%95%D7%A7%D7%95%D7%9C%D7%93-%D7%A6%D7%B3%D7%99%D7%A4%D7%A1/"}$q$,
  $q$[{"unit":"גרם","amount":120,"comment":"חתוכה לקוביות","amount_raw":"120","product_name":"חמאה"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"סוכר חום כהה"},{"unit":"כוס","amount":0.333,"comment":"","amount_raw":"0.333","product_name":"סוכר חום בהיר"},{"unit":"יחידה","amount":1,"comment":"גודל L","amount_raw":"1","product_name":"ביצה"},{"unit":"כוס","amount":1,"comment":"140 גרם","amount_raw":"1","product_name":"קמח"},{"unit":"כפית","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"סודה לשתיה"},{"unit":"כפית","amount":0.75,"comment":"","amount_raw":"0.75","product_name":"מלח"},{"unit":"גרם","amount":100,"comment":"קצוץ דק, או כוס שוקולד צ'יפס","amount_raw":"100","product_name":"שוקולד מריר"},{"unit":"כפית","amount":1,"comment":"או מחית/מקל וניל","amount_raw":"1","product_name":"תמצית וניל"}]$q$::jsonb,
  $q$["בסיר קטן על אש בינונית-גבוהה ממיסים את החמאה.","כשהחמאה נמסה לגמרי, מנמיכים את האש וממשיכים לבשל אותה תוך ערבוב בכף עץ, עד שהיא מתחילה לקבל צבע חום בהיר הדומה לקרמל.","מסירים את החמאה מהאש, מוסיפים את שני סוגי הסוכר ומערבבים היטב.","מוסיפים ביצה ומערבבים מהר (שלא תתקבל חביתה).","מוסיפים קמח, סודה לשתיה ומלח ומערבבים היטב. לבסוף מוסיפים את הוניל ומערבבים.","מצננים כחמש דקות, מוסיפים את השוקולד הקצוץ ומערבבים פעם-פעמיים בלבד (אם מערבבים יותר מדי, השוקולד יימס פנימה והעוגיות יהפכו לעוגיות שוקולד).","מכניסים מיד למקרר כדי שהתערובת תצטנן, חצי שעה עד ארבעים דקות.","בינתיים מחממים תנור ל-180 מעלות ומרפדים תבנית בנייר אפייה.","מוציאים את התערובת מהמקרר ובעזרת כפית יוצרים כדורים קטנים (כ-23 גרם לכדור). מניחים על התבנית במרווח של 2-3 ס\"מ - העוגיות משתטחות באפייה.","אופים כ-12 דקות, מוציאים ומצננים על רשת. העוגיות נשמרות בקופסה אטומה כשלושה-ארבעה ימים.","הערות: אפשר להשתמש גם בחמאה מומסת לא חומה. סוכר חום ניתן להמיר בסוכר חום בהיר או בסוכר לבן. שוקולד מריר ניתן להמיר בשוקולד חלב."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍪 עוגיות שוקולד צ'יפס מקורמלות$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍪 עוגיות שוקולד צ'יפס ממש טובות$q$, '', '', $q$קינוחים$q$, 20, 50, 1, $q$12 עוגיות ענק$q$, 'easy', $q${"text":"metukimsheli","url":"http://www.metukimsheli.com/2017/01/8737/"}$q$,
  $q$[{"unit":"גרם","amount":225,"comment":"קרה, חתוכה לקוביות קטנות","amount_raw":"225","product_name":"חמאה"},{"unit":"כוס","amount":0.75,"comment":"180 גרם","amount_raw":"0.75","product_name":"סוכר חום כהה"},{"unit":"כוס","amount":0.5,"comment":"100 גרם","amount_raw":"0.5","product_name":"סוכר לבן"},{"unit":"יחידות","amount":2,"comment":"בגודל L","amount_raw":"2","product_name":"ביצים"},{"unit":"כפית","amount":1,"comment":"או מחית וניל","amount_raw":"1","product_name":"תמצית וניל"},{"unit":"גרם","amount":400,"comment":"3 כוסות פחות 2 כפות","amount_raw":"400","product_name":"קמח"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"אבקת אפייה"},{"unit":"כפית","amount":0.25,"comment":"","amount_raw":"0.25","product_name":"סודה לשתייה"},{"unit":"כפית","amount":1.5,"comment":"9 גרם","amount_raw":"1.5","product_name":"מלח"},{"unit":"כוסות","amount":2,"comment":"300-330 גרם, רצוי קליבו 55%","amount_raw":"2","product_name":"שוקולד צ'יפס"},{"unit":"כוס","amount":1,"comment":"קצוצים גס, לא חובה","amount_raw":"1","product_name":"אגוזי מלך"}]$q$::jsonb,
  $q$["בקערת המיקסר עם וו גיטרה מערבלים את קוביות החמאה עם הסוכרים עד לקבלת תערובת אחידה.","מוסיפים את הביצים, בכל פעם ביצה אחת, ומערבלים היטב עד להטמעה. מוסיפים את תמצית הוניל ומערבלים שוב.","בקערה נפרדת מנפים את הקמח, אבקת האפייה והסודה לשתייה. מוסיפים את המלח ומערבבים היטב.","מוסיפים את תערובת הקמח לקערת המיקסר ומערבלים רק עד שהקמח נטמע. במידת הצורך נעזרים במרית כדי לוודא שהתערובת אחידה.","מוסיפים את השוקולד (ואם רוצים, את האגוזים) ומערבלים רק עד לפיזור אחיד.","לעוגיות ענק: יוצרים 12 כדורים במשקל 100 גרם כל אחד (בגודל כדור טניס), מניחים במרווחים גדולים במיוחד על תבנית מרופדת בנייר אפייה ולא משטחים. מקפיאים ל-30 דקות לפחות.","לעוגיות רגילות (20 גרם): מכינים כדורים, מועכים אותם ומכניסים לתנור.","מחממים תנור ל-175 מעלות. אופים כ-17 דקות, עד שהעוגיות שחומות מעט בחלקן העליון.","מוציאים ומצננים מעט. העוגיות מזכירות עוגיות ניו יורקיות כשהן עדיין חמות, אבל מצוינות גם אחרי צינון מוחלט. נשמרות עד שבוע בקופסה אטומה בטמפרטורת החדר.","אפשר לשמור את כדורי הבצק במקפיא זמן ממושך ולאפות ישר מהמקפיא בכל פעם שרוצים עוגייה טרייה."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍪 עוגיות שוקולד צ'יפס ממש טובות$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍫 כדורי שוקולד$q$, '', '', $q$קינוחים$q$, 20, 0, 1, $q$מגש כדורים$q$, 'easy', $q$לא זוכרת מקור$q$,
  $q$[{"text":"מתכון רגיל","type":"subtitle"},{"unit":"גרם","amount":500,"comment":"מעוכים","amount_raw":"500","product_name":"ביסקוויטים"},{"unit":"גרם","amount":200,"comment":"","amount_raw":"200","product_name":"חמאה"},{"unit":"כפות","amount":10,"comment":"","amount_raw":"10","product_name":"סוכר"},{"unit":"כפות","amount":5,"comment":"","amount_raw":"5","product_name":"קקאו"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"חלב"},{"unit":"כפות","amount":2,"comment":"או שקיות סוכר וניל","amount_raw":"2","product_name":"תמצית וניל"},{"unit":"","amount":0,"comment":"לציפוי","amount_raw":"","product_name":"קוקוס"},{"text":"מתכון אחר ממש קל","type":"subtitle"},{"unit":"גרם","amount":200,"comment":"","amount_raw":"200","product_name":"שוקולד מריר"},{"unit":"גרם","amount":250,"comment":"חבילה","amount_raw":"250","product_name":"שמנת מתוקה"},{"unit":"גרם","amount":250,"comment":"מפוררים","amount_raw":"250","product_name":"ביסקוויטים"},{"unit":"","amount":0,"comment":"לציפוי","amount_raw":"","product_name":"קוקוס"}]$q$::jsonb,
  $q$["מתכון רגיל: לערבב את כל המצרכים, לגלגל כדורים ולצפות בקוקוס.","מתכון אחר ממש קל: להמיס שוקולד ושמנת, לשפוך על הביסקוויטים המפוררים, לקרר ואז לגלגל לכדורים ולצפות בקוקוס."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍫 כדורי שוקולד$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍫 בראוניז (חן ואלון)$q$, '', '', $q$קינוחים$q$, 15, 20, 1, $q$תבנית$q$, 'easy', $q${"text":"mamadiali","url":"http://www.mamadiali.co.il/%D7%91%D7%A8%D7%90%D7%95%D7%A0%D7%99%D7%96-3-%D7%A9%D7%95%D7%A7%D7%95%D7%9C%D7%93%D7%99%D7%9D-%D7%9E%D7%98%D7%A8%D7%99%D7%A3/"}$q$,
  $q$[{"unit":"יחידות","amount":3,"comment":"","amount_raw":"3","product_name":"ביצים"},{"unit":"כוס","amount":1,"comment":"","amount_raw":"1","product_name":"סוכר"},{"unit":"גרם","amount":200,"comment":"","amount_raw":"200","product_name":"שוקולד מריר"},{"unit":"גרם","amount":100,"comment":"","amount_raw":"100","product_name":"חמאה"},{"unit":"כוס","amount":0.5,"comment":"איכותי","amount_raw":"0.5","product_name":"קקאו"},{"unit":"כוס","amount":0.667,"comment":"","amount_raw":"0.667","product_name":"קמח"},{"text":"תוספות (לא חובה)","type":"subtitle"},{"unit":"גרם","amount":100,"comment":"","amount_raw":"100","product_name":"שוקולד לבן"},{"unit":"גרם","amount":100,"comment":"","amount_raw":"100","product_name":"שוקולד חלב"},{"unit":"","amount":0,"comment":"","amount_raw":"","product_name":"אגוזי מלך"}]$q$::jsonb,
  $q$["להקציף ביצים וסוכר עד שיש קציפה בצבע כמעט לבן.","להמיס ביחד את השוקולד המריר והחמאה, ולקפל לתוך הקציפה.","לנפות פנימה את הקקאו והקמח ולערבב רק עד שאחיד - לא לערבב יותר מדי.","אם רוצים תוספות - לקצוץ ולהוסיף. לדעתי שוקולד לבן לא הולך טוב, אבל זה עניין של טעם. הבראוניז יוצא מעולה גם בלי תוספת.","לאפות בחום 180 מעלות עד שהקרום נסדק, 15-20 דקות."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍫 בראוניז (חן ואלון)$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍫 גנאש שוקולד$q$, '', '', $q$מדריכים$q$, 5, 5, 1, $q$קערה$q$, 'easy', $q${"text":"mistercupcake","url":"https://www.mistercupcake.net/chocolateganache/"}$q$,
  $q$[{"unit":"מ\"ל","amount":250,"comment":"מיכל אחד","amount_raw":"250","product_name":"שמנת מתוקה"},{"text":"שוקולד - לפי הסוג (בוחרים אחד)","type":"subtitle"},{"unit":"גרם","amount":250,"comment":"יחס 1:1","amount_raw":"250","product_name":"שוקולד מריר"},{"unit":"גרם","amount":500,"comment":"יחס 1:2","amount_raw":"500","product_name":"שוקולד לבן"},{"unit":"גרם","amount":375,"comment":"יחס 1:1.5","amount_raw":"375","product_name":"שוקולד חלב"}]$q$::jsonb,
  $q$["לחמם שמנת בסיר ללא מכסה עד לנקודת הרתיחה - עד שמופיעות בועות קטנות בצד.","להוריד מהאש ולשפוך על השוקולד (קצוץ או בקוביות, בתוך קערה חסינת חום). לחכות דקה ולערבב עד שנהיה חלק.","או בבן מארי: לחמם ביחד שמנת ושוקולד מעל אדים, בקערה שמונחת על סיר עם מים רותחים."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍫 גנאש שוקולד$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍫 גנאש שוקולד פרווה$q$, '', '', $q$מדריכים$q$, 2, 1, 1, $q$קערה קטנה$q$, 'easy', $q$בלוג מתכונים דיסין$q$,
  $q$[{"unit":"גרם","amount":100,"comment":"","amount_raw":"100","product_name":"שוקולד מריר"},{"unit":"כפות","amount":4,"comment":"","amount_raw":"4","product_name":"מים"},{"unit":"כפות","amount":2,"comment":"","amount_raw":"2","product_name":"שמן"},{"text":"להוסיף לפי הטעם","type":"subtitle"},{"unit":"","amount":0,"comment":"","amount_raw":"","product_name":"קקאו"},{"unit":"","amount":0,"comment":"","amount_raw":"","product_name":"סוכר"},{"unit":"","amount":0,"comment":"","amount_raw":"","product_name":"קפה"},{"unit":"","amount":0,"comment":"עוד, לפי הטעם","amount_raw":"","product_name":"שוקולד מריר"}]$q$::jsonb,
  $q$["לחמם את כל המצרכים במיקרוגל במשך 30 שניות ולערבב.","במידת הצורך לחמם שוב."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍫 גנאש שוקולד פרווה$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍋 Lemon Bars של זיידי$q$, '', '', $q$קינוחים$q$, 15, 45, 1, $q$תבנית$q$, 'easy', $q$זיידי$q$,
  $q$[{"text":"תחתית","type":"subtitle"},{"unit":"כוסות","amount":2,"comment":"","amount_raw":"2","product_name":"קמח"},{"unit":"גרם","amount":200,"comment":"או חמאה (או 1/3 כוס שמן)","amount_raw":"200","product_name":"מרגרינה"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"אבקת סוכר"},{"unit":"","amount":0,"comment":"קצת","amount_raw":"","product_name":"מלח"},{"unit":"","amount":0,"comment":"קצת","amount_raw":"","product_name":"תמצית וניל"},{"text":"מלית","type":"subtitle"},{"unit":"יחידות","amount":5,"comment":"","amount_raw":"5","product_name":"ביצים"},{"unit":"כוסות","amount":2,"comment":"308 גרם","amount_raw":"2","product_name":"סוכר"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"אבקת אפיה"},{"unit":"כפית","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"מלח"},{"unit":"כפות","amount":5,"comment":"או יותר לפי הטעם","amount_raw":"5","product_name":"מיץ לימון"}]$q$::jsonb,
  $q$["לחמם תנור ל-180 מעלות (350 פרנהייט).","ללוש קמח, חמאה ואבקת סוכר. לשטח את התחתית בתבנית, וגם קצת על הצדדים של התבנית (בסגנון של פאי).","לאפות 20 דקות.","לערבב את מצרכי המלית, לשפוך על התחתית ולאפות עוד 25 דקות, או עד שנשארת חותמת מהאצבע כשנוגעים במרכז בעדינות.","לקרר ולהגיש."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍋 Lemon Bars של זיידי$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🥞 בלינצ'ס$q$, '', '', $q$קינוחים$q$, 30, 20, 1, $q$7-8 יחידות$q$, 'medium', $q$בלוג מתכונים דיסין$q$,
  $q$[{"text":"לבלינצ'סים","type":"subtitle"},{"unit":"יחידות","amount":2,"comment":"L","amount_raw":"2","product_name":"ביצים"},{"unit":"גרם","amount":20,"comment":"2 כפות","amount_raw":"20","product_name":"סוכר"},{"unit":"מ\"ל","amount":300,"comment":"כוס ורבע","amount_raw":"300","product_name":"חלב"},{"unit":"קורט","amount":1,"comment":"","amount_raw":"1","product_name":"מלח"},{"unit":"כפית","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"תמצית וניל"},{"unit":"מ\"ל","amount":15,"comment":"כף; אפשר גם חמאה מומסת באותה כמות","amount_raw":"15","product_name":"שמן"},{"unit":"גרם","amount":140,"comment":"כוס","amount_raw":"140","product_name":"קמח"},{"text":"למלית גבינה","type":"subtitle"},{"unit":"גרם","amount":500,"comment":"2 מכלים, או מיכל גבינה + 1/2 מיכל שמנת מתוקה מוקצפת","amount_raw":"500","product_name":"גבינה לבנה"},{"unit":"כפות","amount":2,"comment":"עד 3","amount_raw":"2","product_name":"אבקת סוכר"},{"unit":"כף","amount":1,"comment":"","amount_raw":"1","product_name":"אינסטנט פודינג וניל"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"תמצית וניל"},{"unit":"","amount":0,"comment":"","amount_raw":"","product_name":"גרידת לימון"},{"text":"לזיגוג","type":"subtitle"},{"unit":"","amount":0,"comment":"","amount_raw":"","product_name":"ריבה ו/או אבקת סוכר"}]$q$::jsonb,
  $q$["הוראות ההכנה לא נרשמו בבלוג המקורי - אפשר להוסיף אותן בעריכת המתכון."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🥞 בלינצ'ס$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍰 עוגת וניל ופירות - מושלמת$q$, '', '', $q$קינוחים$q$, 20, 45, 1, $q$2 תבניות אינגליש קייק או תבנית 26 ס"מ$q$, 'easy', $q${"text":"happykitchen","url":"https://happykitchen.co.il/%D7%94%D7%91%D7%97%D7%95%D7%A9%D7%94-%D7%94%D7%9E%D7%95%D7%A9%D7%9C%D7%9E%D7%AA-%D7%95%D7%A0%D7%99%D7%9C-%D7%95%D7%A4%D7%98%D7%9C/"}$q$,
  $q$[{"unit":"גרם","amount":200,"comment":"רכה","amount_raw":"200","product_name":"חמאה"},{"unit":"כוס","amount":1,"comment":"200 גרם","amount_raw":"1","product_name":"סוכר"},{"unit":"יחידות","amount":3,"comment":"גדולות","amount_raw":"3","product_name":"ביצים"},{"unit":"כוס","amount":0.25,"comment":"60 מ\"ל","amount_raw":"0.25","product_name":"חלב"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"תמצית וניל"},{"unit":"כוסות","amount":2.5,"comment":"350 גרם","amount_raw":"2.5","product_name":"קמח"},{"unit":"כפיות","amount":2,"comment":"גדושות","amount_raw":"2","product_name":"אבקת אפיה"},{"unit":"כפית","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"סודה לשתייה"},{"unit":"כפית","amount":0.25,"comment":"","amount_raw":"0.25","product_name":"מלח"},{"unit":"מ\"ל","amount":200,"comment":"מיכל, או יוגורט טבעי","amount_raw":"200","product_name":"שמנת חמוצה"},{"unit":"חופן","amount":1,"comment":"או כל פרי","amount_raw":"1","product_name":"פירות יער קפואים"}]$q$::jsonb,
  $q$["מחממים תנור ל-180 מעלות בטורבו.","בקערת המיקסר מערבלים את החמאה והסוכר עם וו גיטרה עד שמתקבלת תערובת קרמית ורכה.","מוסיפים את הביצים אחת אחת, ובין כל הוספה מגרדים את דפנות הקערה. חשוב לערבל כל פעם עד שהביצה נטמעת לחלוטין, ורק אז להוסיף את הבאה.","מוסיפים את החלב ותמצית הוניל ומערבלים עד שנטמעים.","מוסיפים מחצית מכמות הקמח יחד עם אבקת האפיה והסודה לשתיה ומערבלים מעט.","מוסיפים את השמנת החמוצה (או היוגורט) ומערבלים עד שהתערובת אחידה. מוסיפים את יתרת הקמח ומערבלים עד שנטמע. חשוב לא לערבל יתר על המידה, אחרת העוגה מקבלת מרקם \"חנק\".","יוצקים את התערובת לתבניות ומפזרים אותה באופן אחיד בעזרת לקקן.","מערבבים בתוך העוגה ו/או מפזרים מעליה את הפירות ומכניסים לתנור. טיפ: חלק מהפירות שוקעים באפייה, אז אם רוצים שיבצבצו למעלה שומרים חלק בצד ומסדרים מעל העוגה אחרי כעשר דקות אפייה.","אופים כחצי שעה, עד שהעוגה שחומה וקיסם שננעץ בה יוצא יבש. בתבנית עגולה אופים כ-40-45 דקות.","מי שרוצה להשקיע במראה יכול לפזר אבקת סוכר בעזרת מסננת קטנה בגמר האפייה."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍰 עוגת וניל ופירות - מושלמת$q$);

INSERT INTO recipes (title, description, image, category, prep_time, cook_time, servings, servings_text, difficulty, source, ingredients, steps, tags, user_id, user_email, uploader_name)
SELECT $q$🍩 סופגניות של מוטי ורייזי$q$, '', '', $q$קינוחים$q$, 30, 120, 1, $q$הרבה סופגניות$q$, 'medium', $q$מוטי ורייזי$q$,
  $q$[{"unit":"ק\"ג","amount":1,"comment":"","amount_raw":"1","product_name":"קמח"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"סוכר"},{"unit":"גרם","amount":50,"comment":"","amount_raw":"50","product_name":"שמרים"},{"unit":"כפית","amount":1,"comment":"","amount_raw":"1","product_name":"מלח"},{"unit":"כוס","amount":0.5,"comment":"","amount_raw":"0.5","product_name":"שמן"},{"unit":"יחידות","amount":2,"comment":"","amount_raw":"2","product_name":"ביצים"},{"unit":"כוסות","amount":2,"comment":"קרים","amount_raw":"2","product_name":"מים"}]$q$::jsonb,
  $q$["הוראות ההכנה לא נרשמו בבלוג המקורי - אפשר להוסיף אותן בעריכת המתכון."]$q$::jsonb,
  '{}'::text[], NULL, NULL, $q$בלוג ישן$q$
WHERE NOT EXISTS (SELECT 1 FROM recipes WHERE title = $q$🍩 סופגניות של מוטי ורייזי$q$);

DROP POLICY IF EXISTS "admin can update unowned recipes" ON recipes;
CREATE POLICY "admin can update unowned recipes" ON recipes FOR UPDATE
  USING (user_id IS NULL AND auth.jwt() ->> 'email' = 'miriam995@gmail.com')
  WITH CHECK (auth.jwt() ->> 'email' = 'miriam995@gmail.com');

DROP POLICY IF EXISTS "admin can delete unowned recipes" ON recipes;
CREATE POLICY "admin can delete unowned recipes" ON recipes FOR DELETE
  USING (user_id IS NULL AND auth.jwt() ->> 'email' = 'miriam995@gmail.com');

COMMIT;

-- Check: should list 34 rows
-- SELECT title, uploader_name, user_id FROM recipes WHERE uploader_name = $q$בלוג ישן$q$ ORDER BY title;
