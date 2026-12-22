# راه‌اندازی

۱. در گیت‌هاب یک ریپوی **خالی و عمومی** به نام `telluric` بساز و در پوشه‌ی پروژه اجرا کن:

```sh
git init -b main
git add .
git commit -m "Telluric: planetary ledger, forecast arena, resilience fund, day spirits"
git remote add origin https://github.com/USERNAME/telluric.git
git push -u origin main
```

۲. در `Settings → Secrets and variables → Actions → Variables` این‌ها را بساز:

| نام | مقدار |
|---|---|
| `COMMIT_NAME` | نام خودت |
| `COMMIT_EMAIL` | ایمیل ثبت‌شده در گیت‌هاب یا ایمیل noreply حساب |
| `OBSERVE_UNTIL` | اختیاری؛ تاریخ پایان، پیش‌فرض `2027-12-22` |

بدون `COMMIT_EMAIL` کامیت‌ها به نام ربات گیت‌هاب ثبت می‌شوند و در نمودار تو نمی‌آیند.

۳. در تب **Actions**، ورک‌فلوی **Daily observation** را باز کن و **Run workflow** را بزن.

## اختیاری: ثبت روی تست‌نت

قراردادها را طبق README دیپلوی کن. بعد متغیر `LEDGER_ADDRESS` و دو Secret با نام `RPC_URL` و `REPORTER_KEY` بساز.
برای `REPORTER_KEY` فقط یک کیف‌پول جدید و مخصوص تست‌نت استفاده کن.
