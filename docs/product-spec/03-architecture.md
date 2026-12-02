# 3. ארכיטקטורה טכנית

## 3.1 סקירה

```
דפדפן (אפליקציית אינטרנט React, PWA)
   │  Firebase SDK: Auth · Firestore · Storage
   │     ↳ כללי האבטחה נאכפים בצד Firebase (firestore.rules, storage.rules)
   │  fetch אל /.netlify/functions/*  עם Bearer <Firebase ID token>
   ▼
Netlify (אירוח + פונקציות שרת, Node 20, esbuild)
   │  Firebase Admin SDK: עוקף את החוקים, לכן כל פונקציה בודקת הרשאה בעצמה
   │     ↳ Firestore · Storage · Auth
   └  Anthropic API (Claude Haiku 5.5): צ'אטבוטים, ניתוח הצעות מחיר, סיכומים
```

## 3.2 מחסנית טכנולוגית

| שכבה | טכנולוגיה | הערות |
|:---|:---|:-----------------|
| ממשק | React 19, TypeScript (strict), Vite 8, Tailwind 4, React Router 7 | RTL מלא, עברית בלבד |
| PWA | `vite-plugin-pwa` (`generateSW`, עדכון אוטומטי) | ה-service worker לא מטפל בניווט אל `/.netlify/`, `/templates/`, `/articles/` ובכל כתובת עם סיומת קובץ (אחרת קישורי קבצים החזירו את דף הבית) |
| נתונים | Firebase Firestore | זמן אמת בעזרת `onSnapshot`; `ignoreUndefinedProperties` פעיל |
| קבצים | Firebase Storage (דלי `shachentov-crm.firebasestorage.app`) | העלאה עד 25MB; קבצים ישנים שמורים כ-base64 בתוך מסמכים (ראו 4.4) |
| הזדהות | Firebase Auth: אימייל וסיסמה, Google (הצמדה לחשבון קיים), טוקן מותאם אישית לרכזים | |
| שרת | Netlify Functions (TypeScript, `node_bundler = esbuild`) | Node 20; זמן ריצה 10 שניות כברירת מחדל, 26 לפונקציות שהוגדרו |
| בינה מלאכותית | Anthropic Messages API, `claude-haiku-5-5` | המפתח רק בשרת (`ANTHROPIC_API_KEY`) |
| חילוץ טקסט מקבצים | `mammoth` (Word), `exceljs` (Excel), `pdfjs-dist` (PDF) | בתוך הפונקציות; PDF סרוק מתומלל בעזרת Claude בלחיצה |
| ייצוא | `papaparse` (CSV), `pdfmake`, `exceljs`, `xlsx` | `xlsx` מסומנת בפגיעות ללא תיקון (פרק 6.9) |
| אחר | `@hebcal/core` (לוח עברי), `date-fns`, `@dnd-kit` (קנבן), `react-big-calendar` | |
| בדיקות | Vitest (511), בדיקות חוקים באמולטור Firestore (16), Playwright (בדיקת עשן אחת) | |

## 3.3 אירוח ופריסה

- **מקור הקוד:** GitHub, ענף `main`. **פריסה:** Netlify בונה אוטומטית מ-`main` (`npm run build` = `prebuild` + `tsc -b` + `vite build`). אם הבנייה נכשלת, האתר נשאר בגרסה הקודמת. זה בדיוק מה שקרה בנובמבר 2026: שגיאות טיפוסים חסמו כל פריסה במשך שבועות ("כלום לא השתנה"), ותוקנו ב-20.11.2026.
- **`prebuild`:** `scripts/list-static-files.mjs` יוצר את `netlify/functions/_staticFiles.json`, רשימת הקבצים שתחת `public/templates` ו-`public/articles`, כי פונקציה לא יכולה לרשום תיקיות בזמן ריצה.
- **שני דברים שלא מתפרסמים אוטומטית, והבעלים מדביק אותם ידנית:** `firestore.rules` ו-`storage.rules`, ב-Firebase Console. נכון ל-2.12.2026 החוקים החיים של Firestore זהים לקובץ שבקוד (פורסמו ב-19.11.2026 בשעה 13:42 UTC).
- **סביבות:** פרודקשן בלבד. אין סביבת staging. ל-Netlify יש Deploy Preview לבקשות משיכה (בבקשה מס' 15 נוצרה תצוגה מקדימה בפרויקט Netlify בשם `seker-racazim`), ואמולטורי Firebase זמינים בפיתוח מקומי (`VITE_FIREBASE_EMULATORS=true`).
- **החזרה לאחור:** ב-Netlify אפשר לפרסם מחדש פריסה קודמת בלחיצה. נתונים ב-Firestore אינם מוחזרים לאחור (ראו 7.4).

## 3.4 פונקציות שרת

כל הפונקציות ב-`netlify/functions`. קבצים שמתחילים בקו תחתון הם מודולי עזר משותפים, לא נקודות קצה.

| פונקציה | תפקיד | מי יכול לקרוא | הערות |
|:---|:----------------|:------------|:-----------|
| `portal-login` | כניסת רכז: שם מלא וטלפון, מחזירה טוקן כניסה | ציבורי | הגבלת 4 ניסיונות לאדם+מכשיר, נעילה 15 דקות; הודעת שגיאה אחידה |
| `google-signin` | מחליפה טוקן Google של Firebase בטוקן כניסה לחשבון הקיים לפי אימייל | ציבורי, דורשת טוקן Google תקף | מצרפת רק אימייל מאומת וספק `google.com` |
| `admin-users` | יצירה ותיקון של כניסת איש מטה, איפוס סיסמה, מחיקת אדם | מנהל מערכת בלבד | משתמשת ב-Admin SDK |
| `hq-chat` | צ'אטבוט מטה: קבצים, נתוני מערכת וידע | צוות מטה | `claude-haiku-5-5`, עד 2,000 טוקנים בתשובה |
| `chat` | צ'אטבוט רכזים, על ידע הסניף | רכז של הסניף | בודקת `canAccessBranch` |
| `index-files` | סטטוס והרצה של אינדוקס הקבצים לבוט | צוות מטה | 26 שניות לבקשה |
| `index-files-background` | תמלול PDF סרוק (OCR) בעזרת Claude | צוות מטה | פונקציית רקע, עד 15 דקות; לא אומתה על Netlify |
| `fetch-logo` | מציאת לוגו של גוף מהאתר שלו ושמירה ב-Storage | צוות מטה | הגנת SSRF: https בלבד, חסימת כתובות פנימיות, מגבלות גודל וזמן |
| `branch-suppliers` | ספקים ושותפים של סניף, עם פרטי קשר | רכז של הסניף | מחזירה שדות מותרים בלבד |
| `update-branch-ops` | עדכון נתוני תפעול של הסניף על ידי הרכז | רכז של הסניף | רשימת שדות מותרים, ולידציה, מסמך אחד עם המטה |
| `analyze-quote` | ניתוח הצעת מחיר של ספק (סל המזון) | צוות מטה | 26 שניות |
| `summarize-article` | סיכום מאמר לספרייה | צוות מטה (מ-2.12.2026) | עד אז לא נדרש אימות. תוקן |
| `volunteer-page` | דף המתנדב: הרשמה, ביטול, "לא החודש" | ציבורי, לפי טוקן בכתובת | מוסתר; מתעד גם פתיחת קישור |
| `hq-chat-health` | בדיקת תקינות להגדרות הבוט | ציבורי | מחזירה אמת/שקר בלבד, בלי סודות |
| `ai-proxy` | שלד לעתיד ("שלב 2") | | מחזירה 501, לא בשימוש |

**מודולי עזר:** `_cors` (רשימת מקורות מותרים), `_branchAuth` (הרשאת סניף, כולל חישוב מחדש מהתפקידים), `_branchOps` (ולידציה של שדות תפעול), `_rateLimit`/`_rateLimitCore` (הגבלת ניסיונות), `_indexAuth`/`_indexRunner`/`_fileSources`/`_extractText`/`_retrieval`/`_records`/`_snapshot`/`_chatContext` (הבוט והאינדקס), `_logoCore` (לוגואים).

## 3.5 משתני סביבה

| משתנה | איפה | מה | סוד |
|:---|:---|:-----------------|:-:|
| `VITE_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_STORAGE_BUCKET`, `_MESSAGING_SENDER_ID`, `_APP_ID` | Netlify (בנייה) | הגדרות Firebase לדפדפן. אינן סוד, והאבטחה נשענת על החוקים | לא |
| `FIREBASE_SERVICE_ACCOUNT` | Netlify (פונקציות) | מפתח חשבון שירות (Admin SDK). **עוקף את כל החוקים** | **כן** |
| `ANTHROPIC_API_KEY` | Netlify (פונקציות) | מפתח ה-API של Claude. כל קריאה עולה כסף | **כן** |
| `FIREBASE_STORAGE_BUCKET` | Netlify (פונקציות, לא חובה) | שם הדלי, אם שונה מברירת המחדל | לא |
| `URL`, `DEPLOY_URL` | Netlify (אוטומטי) | כתובת האתר; משמשת את `_cors` ואת האינדקס | לא |
| `VITE_FIREBASE_EMULATORS`, `VITE_VOTING_DEMO` | פיתוח מקומי בלבד | אמולטורים; מצב הדגמה של הסקר | לא |

## 3.6 גבולות מוכרים של התשתית

- **Node 20 הגיע לסוף תמיכה** באפריל 2026. הוא גם גרם לתקלת ה-PDF (ספריית `pdfjs-dist` דורשת `Promise.withResolvers` שקיים מ-Node 22). נוסף פוליפיל, אבל המעבר ל-Node 22 (`NODE_VERSION` ב-`netlify.toml`) עדיין לא בוצע.
- **זמני ריצה:** `timeout = 26` מוגדר לפונקציות כבדות, אך Netlify מתעלמת ממנו בתוכניות שלא תומכות בו. התוכנית של האתר לא נבדקה.
- **אין CI לריפו הראשי.** קיים תהליך `voting-ci.yml` רק לתיקיית `voting/` (האפליקציה העצמאית הישנה של הסקר). בדיקות, lint ובנייה של ה-CRM רצים רק אצל מי שמפתח, וב-Netlify (בנייה בלבד).

\newpage
