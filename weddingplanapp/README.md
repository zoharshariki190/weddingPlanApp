# זהר & זיו · אתר תכנון החתונה 💍

ספירה לאחור ל-12.12.2027, תקציב כללי, והשוואת ספקים. הנתונים נשמרים ב-Postgres של Vercel (Neon).

## מבנה
```
public/        האתר עצמו (HTML/CSS/JS, אייקונים, manifest)
api/data.js    כל הקריאה והכתיבה של הנתונים
api/login.js   כניסה עם סיסמה משותפת
lib/db.js      חיבור ל-DB + יצירת טבלאות אוטומטית
lib/seed.js    נתוני הפתיחה מהאקסל (נטענים פעם אחת בכניסה הראשונה)
```

## חיבור ל-Vercel + מסד הנתונים
1. מעלים את התיקייה ל-GitHub (ריפו חדש).
2. ב-Vercel: **Add New → Project** ← בוחרים את הריפו ← Framework Preset: **Other** ← **Deploy**.
3. בפרויקט: לשונית **Storage** ← **Create Database** ← **Neon** (Serverless Postgres) ← Continue.
   - אזור: Frankfurt (הכי קרוב לישראל), תוכנית Free מספיקה.
   - ב-**Connect Project** לבחור את הפרויקט ואת כל הסביבות. Vercel מוסיף לבד את `DATABASE_URL`.
4. **Settings → Environment Variables** ← להוסיף `APP_PASSWORD` = הסיסמה המשותפת שלכן.
   (בלי המשתנה הזה האתר פתוח לכל מי שיש לו את הקישור.)
5. **Deployments** ← שלוש נקודות על הפריסה האחרונה ← **Redeploy**.
6. נכנסים לאתר: הטבלאות ונתוני האקסל נוצרים אוטומטית בכניסה הראשונה.

## הרצה מקומית (לא חובה)
```
npm install
DATABASE_URL="postgres://..." APP_PASSWORD="..." npm run dev
```
