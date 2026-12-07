# JalSetu — two-sided water tanker booking with live tracking

> "The tanker is coming, sir" → replaced by a fixed price, a live map and an OTP-secured handover.

JalSetu is a full-stack water tanker business app with exactly two sides: **customers** book water with itemised pricing and live tracking, and the **shop owner** runs every order from one order console — seeing the customer's name, phone and map location, accepting the order, dispatching a tanker and closing the delivery. Customers only ever see their own data.

Built and designed by **Biswal Priyabrata** (Nahiadia, Odisha) · Python + FastAPI backend, SQLite database, vanilla-JS frontend.

---

## Live demo

**https://jalsetu-rfyf.onrender.com** *(deployed on Render — first visit after idle may take ~30 s to wake on the free plan)*

One-click customer demo on the landing page (or sign in with):

| Side | Email | Password |
| --- | --- | --- |
| Customer (demo) | `demo@jalsetu.app` | `Demo@1234` |

You can also open `/app?demo=citizen` to sign in as the demo customer instantly.

**Shop owner access is private.** The owner account is not published anywhere on the site or in this repository — only the shop's own owner can sign in with it. The owner can change the password from the avatar menu → **Change password**.

## The problem

In many Indian towns, water tankers are booked over phone. Prices are negotiated at the gate, ETAs are guesses, quantity is unverifiable and complaints disappear. Citizens have no record; drivers have no job queue; the city has no data.

## The product

- **Customers** get an itemised quote (water + road distance + GST), place an order, watch the accepted tanker move on a live map with ETA, show a delivery OTP, then rate the service and raise complaints. They see only their own orders — never another customer's details.
- **The shop owner** (the admin side) sees every incoming order with the customer's name, phone number, full address and map location. From the order desk the owner accepts the order (a suitable tanker is assigned), starts the delivery, marks it delivered or cancels it — and also manages fleet availability, revenue/ward analytics and complaints.
- Access is role-separated on the server: only the owner account can list all orders; customers are scoped to their own rows by JWT role checks.

## Tech stack

- **Backend:** Python 3.12, FastAPI, Uvicorn
- **Database:** SQLite (WAL, parameterised SQL, seeded demo data)
- **Auth:** PBKDF2-SHA256 password hashing + JWT (HS256, 7-day tokens), role-based access control
- **Frontend:** hand-written HTML/CSS/JS, Leaflet + Google Maps road tiles, Chart.js
- **Deploy:** Render Blueprint (`render.yaml`), health check at `/healthz`

## Architecture

```
static/            landing page + SPA shell, design system, app logic
app.py             FastAPI routes: auth, quotes, bookings, tracking, owner order desk, staff tools
db.py              schema, seed data, connection handling
domain.py          wards, pricing, route generation, live-trip simulation
auth.py            PBKDF2 hashing + JWT helpers
```

Live tracking is deterministic and server-driven: a trip has a depot origin, a destination derived from the ward and address, a bent 3-point route, and a simulated speed-up (8×) so judges and recruiters can see movement within a minute. Position, progress and ETA are computed on every request, so every client sees the same state without a WebSocket service.

## Local run

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
uvicorn app:app --reload
```

Open http://127.0.0.1:8000. The database is created and seeded on first start (`data/jalsetu.db`). Delete that file to reseed.

## API surface (selected)

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` · `/api/auth/login` · `/api/auth/demo` | accounts and demo access |
| GET | `/api/public/overview` | landing stats, fleet positions, ward demand |
| POST | `/api/quote` | itemised price + ETA + destination point |
| POST / GET | `/api/bookings` | create / list role-scoped bookings |
| GET | `/api/bookings/{id}` | detail with live track (position, polyline, ETA) |
| POST | `/api/bookings/{id}/cancel` · `/rate` | cancel before pickup, rate after delivery |
| POST | `/api/account/password` | change your own password |
| POST | `/api/admin/bookings/{id}/accept` · `/start` · `/complete` | owner order lifecycle (assign tanker → deliver) |
| POST | `/api/admin/bookings/{id}/paid` | owner confirms the UPI payment arrived (notifies the customer) |
| POST | `/api/driver/bookings/{id}/start` · `/complete` | staff trip lifecycle (internal tooling) |
| GET | `/api/driver/summary` | online state, earnings, queue, active trip |
| GET | `/api/admin/overview` | KPIs, order queue with customer details, 7-day series, ward demand, complaints |
| POST | `/api/admin/tankers/{id}/status` · `/complaints/{id}/resolve` | fleet + complaint operations |

## Resume bullets this project supports

- Built **JalSetu**, a two-sided water-tanker ordering platform (Python/FastAPI + SQLite + JWT) with a customer app and an owner order console, live trip simulation, OTP handover and role-scoped data access.
- Designed a server-side pricing engine (distance + capacity + GST) and an owner-driven dispatch flow that assigns the smallest sufficient tanker on acceptance.
- Implemented deterministic live tracking: route interpolation with ETA computed per request, rendered on Leaflet with polling and animated markers.
- Built the shop owner's order desk: every order with customer name, phone, address and map, plus accept/start/deliver/cancel actions and 7-day revenue/ward analytics (Chart.js).
- Shipped to production on Render with a Blueprint, health checks, environment-based secrets and seeded demo data for recruiters.

## Payments

- Online payment is real UPI to the owner's account: **7735911506@ibl (Priyabrata Biswal)**. On a UPI order the customer sees a scannable QR plus an "Open UPI app" link with the exact amount; the owner taps **Mark paid** in the order desk once the money lands, and the customer is notified. Cash-on-delivery orders show a clear "pay the driver at handover" instruction instead.
- The app never stores card or UPI credentials — only the chosen method and a paid/unpaid flag.

### Optional environment variables (Render → Environment)

| Key | Purpose |
| --- | --- |
| `OWNER_UPI_ID` | Override the built-in `7735911506@ibl` if the owner's UPI ID changes |
| `CALLMEBOT_APIKEY` | Free [CallMeBot](https://www.callmebot.com/blog/free-api-whatsapp-messages/) key — sends the owner a WhatsApp alert on every new order. To get one, WhatsApp `I allow callmebot to send me messages` to +34 644 51 95 23 |
| `WHATSAPP_ALERT_PHONE` | Destination number for those alerts (default `+917735911506`) |
| `DB_PATH` | Point at a persistent disk (paid plan) so orders survive restarts |

## Notes

- Render free tier sleeps after ~15 minutes idle; the first request wakes it in 30–60 s.
- On the free plan SQLite lives on ephemeral disk, so orders are reseeded (demo data) on each deploy/restart. For permanent order history, upgrade the service and mount a disk at `/var/data` with `DB_PATH=/var/data/jalsetu.db` — the code already reads that variable.
- Personal credits appear in the footer and About dialog: **Biswal Priyabrata, Nahiadia, Odisha** — dedicated to **Mrutunjay Biswal** and **Mansi Biswal**.

## License

Educational / portfolio project. Demo data and business names are fictional.
