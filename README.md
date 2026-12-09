# Tastewise — Find Your Perfect Dish

AFA Restaurant üçün şəxsi yemək tapma platforması. İstifadəçi inqrediyent, büdcə, pəhriz və zövqünə görə menyudan uyğun yeməyi tapır, rəy yazır, sevimlilərini saxlayır və masa rezervasiyası göndərir.

- **Frontend:** HTML, CSS, vanilla JavaScript (`frontend/`)
- **Backend:** Node.js 20+, Express, PostgreSQL (`backend/`)
- **Hesablar:** qeydiyyat, 6 rəqəmli email təsdiq kodu, login, şifrə bərpası (JWT `httpOnly` cookie)
- **3 dil:** Azərbaycan (əsas), English, Русский — interfeys, menyu, xəta mesajları və emaillər

## İşə salmaq (lokal)

Lazım olanlar: **Node.js 20+** və **PostgreSQL 14+** (və ya Docker).

```bash
# 1. PostgreSQL-i qaldır
docker compose up -d

# 2. Backend
cd backend
cp .env.example .env        # JWT_SECRET-i dəyiş
npm install
npm run migrate             # cədvəlləri yaradır
npm run seed                # AFA-nın real menyusu: 9 pizza + 8 dönər
npm run dev                 # http://localhost:4000
```

Brauzerdə **http://localhost:4000** açın — backend frontend fayllarını da özü paylaşır.

### Email təsdiq kodu (development)

`.env`-də `SMTP_HOST` boşdursa, email göndərilmir: kod **server konsoluna** yazılır və API cavabında `devCode` kimi qaytarılır (saytda bildiriş kimi görünür). Bu yalnız development-də işləyir, production-da heç vaxt.

Real email üçün `.env`-də SMTP məlumatlarını doldurun (Gmail App Password, Brevo, Mailgun, Resend və s.):

```
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_USER=...
SMTP_PASS=...
MAIL_FROM="Tastewise by AFA <no-reply@your-domain.az>"
```

### Admin hesabı

Saytda qeydiyyatdan keçin, sonra:

```bash
npm run make-admin -- you@example.com
```

Admin `admin.html` səhifəsində rezervasiyaları təsdiqləyir / rədd edir; qonağa avtomatik email gedir.

## Admin: istifadəçilərin idarəsi

Admin hesabı ilə daxil olduqdan sonra yuxarıdakı menyudan **İstifadəçilər** (`admin-users.html`) səhifəsini açın.

- Ad, email və ya telefon üzrə axtarış; rol (istifadəçi / admin) və vəziyyət (aktiv, bloklanıb, təsdiqlənməyib) üzrə filtr.
- **Ətraflı:** sifariş, rezervasiya, rəy sayı, son sifarişlər və rezervasiyalar.
- **Admin et / Adminlikdən çıxar**, **Blokla / Blokdan çıxar**, **Hesabı sil**.
- Bloklanmış istifadəçi dərhal sistemdən çıxarılır və yenidən daxil ola bilmir.
- Öz hesabınızı dəyişmək və admin hesabını silmək olmaz (əvvəlcə rolu “istifadəçi”yə çevirin).

API: `GET /api/admin/users`, `GET|PATCH|DELETE /api/admin/users/:id` (yalnız admin). Yeni sütunlar `008_admin_users.sql` miqrasiyası ilə əlavə olunur; deploy zamanı `npm run migrate` onu avtomatik tətbiq edir.

## Menyunu dəyişmək

Menyu `backend/seeds/menu.json` faylındadır (restoran, kateqoriyalar, yeməklər, inqrediyentlər, allergenlər). Faylı dəyişib `npm run seed` işlədin. Seed təkrar işə salına bilər: yeməklər `slug` ilə yenilənir, rəylər və sevimlilər silinmir. Fayldan çıxarılan yemək silinmir, sadəcə gizlədilir.

Yemək şəkli `frontend/images/dishes/<slug>.jpg`-dədir (`"image"` sahəsi). Şəkil yoxdursa, kartda ikon göstərilir.

Ölçü və ya seçim olan yeməklər üçün `variants` siyahısı yazılır (məs. pizza: 18 / 30 / 35 sm; dönər: toyuq / ət). Kartda ən aşağı qiymət "…-dan" kimi göstərilir, yemək səhifəsində seçim düyməsi qiyməti dəyişir. `"best_seller": true` kartda "Ən çox satılan" lentini göstərir.

Köhnə versiyadan keçəndə: `npm run migrate` (003 miqrasiyası) və `npm run seed`. Köhnə nümunə yeməklər gizlənir, rəylər və hesablar qalır.

## Dillər (AZ / EN / RU)

- Dil header-dəki **AZ · EN · RU** düymələri ilə dəyişir və brauzerdə yadda qalır. İlk girişdə brauzerin dili yoxlanılır, uyğun gəlmirsə Azərbaycan dili açılır.
- **Interfeys mətnləri:** `frontend/js/i18n.js` — hər açar üç dildə. HTML-də `data-i18n="açar"` atributları var.
- **Menyu:** `backend/seeds/menu.json`-da hər yeməyin `i18n` sahəsi (az/ru ad və təsvir), kateqoriyaların `i18n`-i və `ingredient_names` (inqrediyent tərcümələri). İngilis dili əsas sahələrdədir (`name`, `description`).
- **Server mesajları və emaillər:** `backend/src/i18n.js`. Brauzer hər sorğuda `X-Lang` başlığını göndərir; emaillər istifadəçinin son istifadə etdiyi dildə gedir (`users.locale`).
- Axtarış və filtrlər üç dildə işləyir: "qoz", "орехи", "nuts" eyni nəticəni verir. Qruplar: süd məhsulları / молочное / dairy, qlüten / глютен / gluten, ət / мясо / meat, dəniz məhsulları / морепродукты / seafood.

Yeni yemək əlavə edəndə `i18n` sahəsini də doldurun, yoxsa həmin yemək AZ/RU-da ingiliscə görünəcək.

## Struktur

```
tastewise/
├─ frontend/
│  ├─ index.html      Ana səhifə: inqrediyent + büdcə axtarışı, populyar yeməklər
│  ├─ explore.html    Kəşf et: filtrlər (qiymət, kateqoriya, pəhriz, reytinq), sıralama
│  ├─ dish.html       yemək, ölçü/seçim, inqrediyentlər, rəylər
│  ├─ favorites.html  sevimlilər
│  ├─ about.html      haqqımızda
│  ├─ visit.html      AFA-ya gəlin: restoran, qalereya, xəritə
│  ├─ reserve.html    masa sifarişi
│  ├─ order.html      onlayn sifariş (səbət)
│  ├─ admin-orders.html  gələn sifarişlər (admin)
│  ├─ account.html    hesabım: profil, fəaliyyət, rezervasiyalar, sevimlilər, tənzimləmələr
│  ├─ login.html  register.html  verify.html  forgot.html  admin.html  404.html
│  ├─ menu.html       köhnə link → explore.html
│  ├─ images/  dishes/  site/
│  ├─ css/style.css
│  └─ js/  i18n.js  api.js  common.js  <səhifə>.js
└─ backend/
   ├─ migrations/001_init.sql  002_i18n.sql  003_menu_variants.sql  004_profile.sql  005_orders.sql
   ├─ seeds/menu.json
   └─ src/
      ├─ server.js  app.js  config.js  db.js  i18n.js
      ├─ middleware/  auth  validate  rateLimit  errors
      ├─ routes/      auth  me  dishes  reviews  favorites  reservations  restaurant  admin  newsletter
      ├─ services/    codes  email  dishes  ingredients  recommend
      └─ scripts/     migrate  seed  make-admin
```

## API (qısa)

| Metod | Yol | Giriş | Təsvir |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | — | Hesab + email kodu |
| POST | `/api/auth/verify-email` | — | `{ email, code }` → təsdiq + giriş |
| POST | `/api/auth/resend-code` | — | Yeni kod (2 dəq. gözləmə) |
| POST | `/api/auth/login` · `/logout` | — | Sessiya cookie (`remember: true` → 30 gün, yoxsa brauzer bağlananda bitir) |
| GET | `/api/auth/me` | — | `{ user }` və ya `{ user: null }` |
| POST | `/api/auth/forgot-password` · `/reset-password` | — | Şifrə bərpası kodu |
| GET | `/api/dishes` | — | `q, prefer, category, cuisine, diet, meal, minPrice, maxPrice, maxSpice, minRating, include, exclude, sort (match·popular·price_asc·price_desc·name), page, limit` |
| GET | `/api/dishes/:id` | — | Yemək + inqrediyentlər (allergen) |
| POST | `/api/recommendations` | — | `{ meal, cuisine[], mood, diet[], spice, budget, love, avoid }` |
| GET | `/api/categories` · `/cuisines` · `/ingredients` · `/restaurant` | — | Siyahılar |
| GET / PUT / DELETE | `/api/dishes/:id/reviews` | PUT/DELETE: ✔ | Rəylər (1 istifadəçi = 1 rəy) |
| GET · PATCH | `/api/me/profile` | ✔ | Profil (ad, telefon, şəhər) + fəaliyyət sayları |
| POST | `/api/me/password` | ✔ | Şifrəni dəyiş (digər cihazlarda çıxış edilir) |
| GET · PUT · DELETE | `/api/me/favorites[/:dishId]` | ✔ | Sevimlilər |
| GET | `/api/reservations/availability?date=` | — | Masalar + həmin gün tutulmuş vaxtlar (anonim) |
| POST | `/api/reservations` | ✔ | Rezervasiya (`tableIds` ixtiyari — verilməsə avtomatik seçilir) |
| GET · POST | `/api/cron/reminders` | `CRON_SECRET` | Xatırlatma emailləri (xarici pinger üçün) |
| GET · POST | `/api/me/reservations` · `/:id/cancel` | ✔ | Öz rezervasiyaları |
| GET · PATCH | `/api/admin/reservations[/:id]` | admin | Təsdiq / rədd |
| POST | `/api/newsletter` | — | `{ email }` — xəbər abunəsi |
| GET | `/api/orders/config` | — | Çatdırılma haqqı və minimum məbləğ |
| POST | `/api/orders` | ✔ təsdiqli | `{ items:[{dishId, variant, quantity}], fulfillment: pickup·delivery, payment: cash·card, address, phone, note }` — qiymətləri server hesablayır |
| GET | `/api/me/orders` · POST `/api/me/orders/:id/cancel` | ✔ | Sifarişlərim / gözləyən sifarişi ləğv et |
| GET · PATCH | `/api/admin/orders[/:id]` | admin | Təsdiq → hazır → tamamlandı (və ya rədd) |

Xəta formatı: `{ "error": { "code": "INVALID_CODE", "message": "...", "details": ... } }`

## Təhlükəsizlik qeydləri

- Şifrələr `bcrypt` (12 raund), təsdiq kodları peppered SHA-256 kimi saxlanır.
- Kod 10 dəqiqə keçərlidir, 5 səhv cəhddən sonra bloklanır, yeni kod 2 dəqiqədən tez istənilmir.
- Sessiya: JWT `httpOnly`, `SameSite=Lax`, production-da `Secure` cookie; şifrə dəyişəndə köhnə sessiyalar etibarsız olur.
- Auth endpoint-lərinə IP üzrə limit (15 dəq / 30 sorğu), `helmet` başlıqları, parametrli SQL.

## Production

1. İdarə olunan PostgreSQL (Render, Railway, Neon, Supabase…) — `DATABASE_URL`, lazım olsa `DATABASE_SSL=true`.
2. `NODE_ENV=production`, uzun təsadüfi `JWT_SECRET`, `APP_URL=https://your-domain`.
3. SMTP məlumatları.
4. `npm ci && npm run migrate && npm run seed && npm start` (HTTPS arxasında).


## Masa xəritəsi, təqvim və xatırlatma
- Masalar `backend/seeds/tables.json`-dadır (kod, yer sayı, xəritədə x/y). `npm run seed` onları bazaya yazır; yeni masa əlavə etmək üçün faylı dəyişib yenidən seed edin.
- Rezervasiya masanı **2 saat** (`duration_min`) tutur. Eyni masa üst-üstə düşən vaxtda bir daha verilmir (bazada gün üzrə advisory lock ilə, 409 qaytarılır). Boz masa = həmin saatda tutulub.
- Qonaq sayına görə ən uyğun masa (və ya bir neçə masa) avtomatik seçilir; istifadəçi xəritədə özü də dəyişə bilər.
- Rezervasiya **təsdiqlənibsə**, vaxtdan ~2 saat əvvəl emailə xatırlatma gedir (restoran, vaxt, masa, qonaq sayı; istifadəçinin dilində). Server hər dəqiqə yoxlayır (`REMINDERS=off` ilə söndürülür).
- Render pulsuz planda server yatır, ona görə `https://SAYT/api/cron/reminders?key=CRON_SECRET` ünvanını xarici xidmətlə (məs. cron-job.org) hər 5 dəqiqədən bir çağırın.

## İş saatları, admin e-poçtu, rezervasiyanın silinməsi
- İş saatları `backend/src/config.js` → `hours` (standart 10:00–23:00). Ayrıca tarix üçün dəyişmək: `HOURS_OVERRIDES="2026-12-08=01:00"` (standart olaraq 8 dekabr 01:00-dək işləyir). Sifariş üçün son vaxt bağlanmadan 30 dəq, rezervasiya üçün 60 dəq əvvəldir. Gecə yarısından sonrakı saatlar (00:00, 00:30) həmin iş gününə aiddir.
- Rezervasiya səhifəsi hər saat üçün göstərir: boş, dolu və ya «restoran bağlanır» (boz zolaqlı).
- `ADMIN_EMAILS` (standart `weareready.100@gmail.com`): bu emailli hesab təsdiqləndikdə / daxil olduqda / `npm run seed` zamanı avtomatik admin olur.
- Admin rezervasiyanı silmək istəyəndə kod **rezervasiya sahibinin emailinə** gedir; admin sahibdən kodu alıb daxil edir (`POST /api/admin/reservations/:id/delete-code` və `/delete`). Öz rezervasiyasını silən admin üçün kod tələb olunmur.
- İstifadəçi «Rezervasiyalarım»da xəritədə masasını görür və `PUT /api/me/reservations/:id/tables` ilə dəyişə bilər.

## Ləğvetmə, avtomatik təsdiq, masa toqquşması
- **Ləğv:** istifadəçi rezervasiyanı/sifarişi təsdiqdən əvvəl istənilən vaxt, təsdiqdən sonra isə vaxtına **2,5 saatdan çox** qalanda ləğv edə bilər (`cancelCutoffMinutes: 150`, `config.js`). Hər ləğvdə (istifadəçi və ya admin silməsi) istifadəçiyə email gedir.
- **Avtomatik təsdiq:** admin 2 dəqiqə ərzində cavab verməsə, gözləyən rezervasiya və sifarişlər sistem tərəfindən təsdiqlənir və istifadəçiyə «təsdiqləndi» emaili gedir (`AUTO_CONFIRM_MINUTES`, standart 2, `0` = söndürülüb). Rezerv/sifariş yaranan kimi server 2 dəqiqəlik taymer qurur, üstəlik hər dəqiqə yoxlayır; Render pulsuz planda `/api/cron/reminders?key=CRON_SECRET` ünvanını xarici xidmətlə hər 5 dəqiqədən bir çağırın (xatırlatma + avtomatik təsdiq eyni ünvanda işləyir).
- **Masa toqquşması:** masada (`dinein`) verilən sifariş həmin masanı sifariş andan 2 saat tutur və xəritədə boz görünür, o vaxta həmin masa rezerv edilə bilməz. Əksinə, başqasının 2 saat içində rezerv etdiyi masadan masada sifariş vermək olmur (rezervasiya sahibi öz masasında sifariş verə bilər). Sifariş formasında masa adı xəritədəki kodla (A1, B2 …) yazılır.

## Onlayn sifariş

Səbət brauzerdə saxlanılır. Sifariş üçün hesaba daxil olmaq lazımdır. Ödəniş təhvil zamanı edilir (nağd və ya kart), restorandan götürmə və ya çatdırılma seçilir. Bütün qiymətləri server bazadan özü hesablayır.

İstəyə görə `.env` / Render dəyişənləri:

| Dəyişən | Mənası |
|---|---|
| `ORDER_NOTIFY_EMAIL` | Yeni sifariş gələndə restorana email (məs. `info@afa-restaurant.az`) |
| `DELIVERY_FEE` | Çatdırılma haqqı, ₼ (default `0` — pulsuz) |
| `ORDER_MIN_TOTAL` | Çatdırılma üçün minimum sifariş, ₼ (default `0`) |


## Sifariş növləri (masada / özü götürmə / çatdırılma)

| Növ | `fulfillment` | Nə tələb olunur | Çatdırılma haqqı | Vaxt seçimi |
|---|---|---|---|---|
| Restoranda (masada) | `dinein` | masa nömrəsi (telefon ixtiyari) | yox | yox, dərhal |
| Özü götürmə | `pickup` | telefon | yox | ən tez və ya seçilmiş vaxt |
| Çatdırılma | `delivery` | ünvan + telefon | `DELIVERY_FEE` | ən tez və ya seçilmiş vaxt |

- Masalardakı QR kod `order.html?table=7` ünvanına yönəlir; masa nömrəsi avtomatik doldurulur.
- Admin sifariş səhifəsində hər növün öz nişanı var; "hazırdır" statusu masada üçün "Masaya göndər", çatdırılma üçün "Yola sal" olur.
- Miqrasiya `009_dine_in_orders.sql` yalnız yeni sütun (`table_no`) əlavə edir və yoxlama qaydalarını yeniləyir; köhnə sifarişlər dəyişmir.

## Stay length and early release

- The reservation form has a **Length of stay** selector: 1 h … 3.5 h in 30-minute steps (default 2 h). The table is held for exactly that long, so nobody can book or order it in between. Limits: `RES_MIN_DURATION` / `RES_MAX_DURATION` (minutes, defaults 60 / 210).
- The whole stay must end by closing time; slots that do not fit are greyed out (the API answers `RES_DURATION_CLOSE`).
- Admin → Reservations: while a reservation is running, **Free the table** closes it as `completed`, cuts its length to the time the guests really sat, and the table is free at once (map, new bookings, dine-in orders). Needs migration `012_reservation_completed.sql` (runs with `npm run migrate`).
