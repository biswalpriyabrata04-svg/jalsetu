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
- **Frontend:** hand-written HTML/CSS/JS, Leaflet + Esri World Dark Gray map tiles, Chart.js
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

## Notes

- Online payment is a UPI instruction to the owner's account: **7735911506 (Biswal Water Services)**; the app stores only the chosen method (UPI or cash), never card or UPI credentials.
- Render free tier sleeps after ~15 minutes idle; the first request wakes it in 30–60 s.
- SQLite is reseeded on each deploy (demo data), so the site always looks alive for a demo.
- Personal credits appear in the footer and About dialog: **Biswal Priyabrata, Nahiadia, Odisha** — dedicated to **Mrutunjay Biswal** and **Mansi Biswal**.

## License

Educational / portfolio project. Demo data and business names are fictional.
