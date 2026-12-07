"""JalSetu — smart water tanker booking & live delivery tracking."""
import json
import math
import os
import re
import threading
import urllib.parse
import urllib.request
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import db
from auth import create_token, decode_token, hash_password, verify_password
from domain import (COMPLAINT_CATEGORIES, DEPOT, DEPOT_NAME, PAYEE, PAYMENTS, SIM_SPEED,
                    SIZES, SLOTS, WARDS, build_route, haversine_km, point_on_route, quote)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DEMO_ACCOUNTS = {
    "citizen": "demo@jalsetu.app",
    "driver": "driver@jalsetu.app",
}

# Owner's real UPI ID (IDFC First Bank handle). Override with OWNER_UPI_ID if it ever changes.
OWNER_UPI_ID = os.environ.get("OWNER_UPI_ID", "7735911506@ibl").strip()
# Optional free WhatsApp alert via CallMeBot (https://www.callmebot.com/blog/free-api-whatsapp-messages/).
WHATSAPP_ALERT_PHONE = os.environ.get("WHATSAPP_ALERT_PHONE", "+917735911506").strip()
CALLMEBOT_APIKEY = os.environ.get("CALLMEBOT_APIKEY", "").strip()


def upi_link(amount: int, code: str):
    if not OWNER_UPI_ID:
        return None
    query = urllib.parse.urlencode({
        "pa": OWNER_UPI_ID,
        "pn": PAYEE["name"],
        "am": f"{amount:.2f}",
        "cu": "INR",
        "tn": f"JalSetu {code}",
    })
    return "upi://pay?" + query


def whatsapp_alert(text: str):
    if not CALLMEBOT_APIKEY:
        return

    def _send():
        try:
            query = urllib.parse.urlencode({
                "phone": WHATSAPP_ALERT_PHONE, "text": text, "apikey": CALLMEBOT_APIKEY,
            })
            urllib.request.urlopen("https://api.callmebot.com/whatsapp.php?" + query, timeout=12)
        except Exception:
            pass

    threading.Thread(target=_send, daemon=True).start()


@asynccontextmanager
async def lifespan(app):
    db.init_db()
    yield


app = FastAPI(title="JalSetu API", version="1.0.0", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


# --------------------------------------------------------------------------- models
class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=60)
    email: str = Field(max_length=120)
    phone: str = Field(min_length=10, max_length=15)
    password: str = Field(min_length=8, max_length=72)
    ward: str


class LoginIn(BaseModel):
    email: str
    password: str


class DemoIn(BaseModel):
    role: str


class QuoteIn(BaseModel):
    ward: str
    liters: int
    address: str = Field(min_length=5, max_length=200)


class BookingIn(BaseModel):
    ward: str
    liters: int
    address: str = Field(min_length=5, max_length=200)
    slot: str
    payment: str


class RateIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    review: str = Field(default="", max_length=300)


class OnlineIn(BaseModel):
    online: bool


class TankerStatusIn(BaseModel):
    status: str


class ComplaintIn(BaseModel):
    category: str
    message: str = Field(min_length=10, max_length=600)
    booking_id: int | None = None


class PaidIn(BaseModel):
    paid: bool = True


class PasswordIn(BaseModel):
    current: str
    new: str = Field(min_length=8, max_length=72)


# --------------------------------------------------------------------------- helpers
def now_utc():
    return datetime.now(timezone.utc)


def parse_dt(value):
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except ValueError:
        return None


def current_user(authorization: Annotated[str | None, Header()] = None):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Please sign in to continue.")
    payload = decode_token(authorization[7:])
    if not payload:
        raise HTTPException(401, "Your session expired. Please sign in again.")
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (int(payload["sub"]),)).fetchone()
    finally:
        conn.close()
    if not row:
        raise HTTPException(401, "Account not found.")
    return dict(row)


def require_role(user, *roles):
    if user["role"] not in roles:
        raise HTTPException(403, "You don't have access to this action.")


def user_public(row):
    return {
        "id": row["id"], "name": row["name"], "email": row["email"], "phone": row["phone"],
        "role": row["role"], "ward": row["ward"], "hue": row["hue"],
    }


def booking_dict(row, with_track=True):
    route = json.loads(row["route_json"])
    data = {
        "id": row["id"], "code": row["code"], "status": row["status"], "ward": row["ward"],
        "address": row["address"], "liters": row["liters"], "amount": row["amount"],
        "distance_km": row["distance_km"], "slot": row["slot"], "payment": row["payment"],
        "otp": row["otp"], "created_at": row["created_at"], "started_at": row["started_at"],
        "delivered_at": row["delivered_at"], "rating": row["rating"], "review": row["review"],
        "paid": bool(row["paid"]) if "paid" in row.keys() else False,
        "paid_at": row["paid_at"] if "paid_at" in row.keys() else None,
        "tanker_id": row["tanker_id"],
        "origin": {"lat": row["origin_lat"], "lng": row["origin_lng"]},
        "dest": {"lat": row["dest_lat"], "lng": row["dest_lng"]},
        "payee": {
            **PAYEE,
            "upi_id": OWNER_UPI_ID or None,
            "upi_link": upi_link(row["amount"], row["code"]) if row["payment"] == "UPI" else None,
        },
    }
    if "tanker_name" in row.keys():
        data["tanker"] = None if not row["tanker_id"] else {
            "id": row["tanker_id"], "name": row["tanker_name"], "reg_no": row["tanker_reg"],
            "capacity_l": row["tanker_capacity"], "hue": row["tanker_hue"] if "tanker_hue" in row.keys() else 190,
        }
        data["customer_name"] = row["customer_name"] if "customer_name" in row.keys() else None
        data["customer_phone"] = row["customer_phone"] if "customer_phone" in row.keys() else None
        data["driver"] = None if not row["tanker_id"] else {
            "name": row["driver_name"] if "driver_name" in row.keys() else None,
            "phone": row["driver_phone"] if "driver_phone" in row.keys() else None,
        }

    if with_track and row["status"] in ("assigned", "en_route", "delivered"):
        total = max(1, row["total_min"])
        if row["status"] == "en_route" and row["started_at"]:
            started = parse_dt(row["started_at"]) or now_utc()
            sim_minutes = max(0.0, (now_utc() - started).total_seconds() * SIM_SPEED / 60.0)
        elif row["status"] == "delivered":
            sim_minutes = total
        else:
            sim_minutes = 0.0
        frac = min(1.0, sim_minutes / total)
        eta = 0 if frac >= 1 else max(1, math.ceil(total - sim_minutes))
        data["track"] = {
            "status": row["status"],
            "progress": round(frac, 4),
            "eta_min": eta,
            "total_min": total,
            "polyline": route,
            "origin": {"lat": row["origin_lat"], "lng": row["origin_lng"]},
            "dest": {"lat": row["dest_lat"], "lng": row["dest_lng"]},
            "position": point_on_route(route, frac),
            "depot": DEPOT_NAME,
        }
    return data


BOOKING_SELECT = """
SELECT b.*, t.name AS tanker_name, t.reg_no AS tanker_reg, t.capacity_l AS tanker_capacity,
       t.hue AS tanker_hue, u.name AS customer_name, u.phone AS customer_phone,
       d.name AS driver_name, d.phone AS driver_phone
FROM bookings b
LEFT JOIN tankers t ON t.id = b.tanker_id
LEFT JOIN users u ON u.id = b.user_id
LEFT JOIN users d ON d.id = t.owner_id
"""


def notify(conn, user_id, title, body):
    conn.execute(
        "INSERT INTO notifications (user_id,title,body,read,created_at) VALUES (?,?,?,0,?)",
        (user_id, title, body, db.iso(now_utc())),
    )


def get_booking(conn, booking_id):
    row = conn.execute(BOOKING_SELECT + " WHERE b.id = ?", (booking_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Booking not found.")
    return row


def can_view_booking(user, conn, row):
    if user["role"] == "admin" or row["user_id"] == user["id"]:
        return True
    if user["role"] == "driver" and row["tanker_id"]:
        owner = conn.execute("SELECT owner_id FROM tankers WHERE id = ?", (row["tanker_id"],)).fetchone()
        return bool(owner and owner["owner_id"] == user["id"])
    return False


# --------------------------------------------------------------------------- health & pages
@app.get("/healthz")
def healthz():
    return {"app": "JalSetu", "status": "ok", "time": db.iso(now_utc())}


@app.get("/")
def landing():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.get("/app")
def app_page():
    return FileResponse(os.path.join(STATIC_DIR, "app.html"))


# --------------------------------------------------------------------------- auth
@app.post("/api/auth/register")
def register(payload: RegisterIn):
    if not EMAIL_RE.match(payload.email):
        raise HTTPException(400, "Please enter a valid email address.")
    if payload.ward not in WARDS:
        raise HTTPException(400, "Please choose a valid ward.")
    if not re.fullmatch(r"[0-9+\-\s]{10,15}", payload.phone):
        raise HTTPException(400, "Please enter a valid phone number.")
    email = payload.email.strip().lower()
    conn = db.get_conn()
    try:
        exists = conn.execute("SELECT 1 FROM users WHERE lower(email) = ?", (email,)).fetchone()
        if exists:
            raise HTTPException(409, "An account with this email already exists. Try signing in.")
        cur = conn.execute(
            "INSERT INTO users (name,email,phone,password_hash,role,ward,hue,created_at) VALUES (?,?,?,?,?,?,?,?)",
            (payload.name.strip(), email, payload.phone.strip(), hash_password(payload.password),
             "citizen", payload.ward, 190, db.iso(now_utc())),
        )
        conn.commit()
        user = conn.execute("SELECT * FROM users WHERE id = ?", (cur.lastrowid,)).fetchone()
        notify(conn, user["id"], "Welcome to JalSetu", "Book your first tanker and track it live from the map.")
        conn.commit()
        return {"token": create_token(user["id"]), "user": user_public(user)}
    finally:
        conn.close()


@app.post("/api/auth/login")
def login(payload: LoginIn):
    conn = db.get_conn()
    try:
        user = conn.execute("SELECT * FROM users WHERE lower(email) = ?", (payload.email.strip().lower(),)).fetchone()
    finally:
        conn.close()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(401, "Email or password is incorrect.")
    return {"token": create_token(user["id"]), "user": user_public(user)}


@app.post("/api/auth/demo")
def demo_login(payload: DemoIn):
    email = DEMO_ACCOUNTS.get(payload.role)
    if not email:
        raise HTTPException(400, "Unknown demo role.")
    conn = db.get_conn()
    try:
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    finally:
        conn.close()
    if not user:
        raise HTTPException(500, "Demo account missing. Restart the server to reseed.")
    return {"token": create_token(user["id"]), "user": user_public(user)}


@app.get("/api/me")
def me(user=Depends(current_user)):
    conn = db.get_conn()
    try:
        unread = conn.execute(
            "SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND read = 0", (user["id"],)
        ).fetchone()["c"]
    finally:
        conn.close()
    return {"user": user_public(user), "unread": unread}


@app.post("/api/account/password")
def change_password(payload: PasswordIn, user=Depends(current_user)):
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT password_hash FROM users WHERE id=?", (user["id"],)).fetchone()
        if not verify_password(payload.current, row["password_hash"]):
            raise HTTPException(400, "Current password is incorrect.")
        conn.execute("UPDATE users SET password_hash=? WHERE id=?", (hash_password(payload.new), user["id"]))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# --------------------------------------------------------------------------- public
@app.get("/api/public/overview")
def public_overview():
    conn = db.get_conn()
    try:
        stats = conn.execute(
            """SELECT COUNT(*) FILTER (WHERE status='delivered') AS deliveries,
                      COALESCE(SUM(liters) FILTER (WHERE status='delivered'),0) AS liters,
                      COALESCE(ROUND(AVG(rating),2),0) AS avg_rating
               FROM bookings"""
        ).fetchone()
        tankers = conn.execute(
            """SELECT t.id, t.name, t.reg_no, t.capacity_l, t.status, t.rating, t.hue,
                      u.ward AS home_ward
               FROM tankers t LEFT JOIN users u ON u.id = t.owner_id ORDER BY t.id"""
        ).fetchall()
        demand = {
            row["ward"]: row["c"]
            for row in conn.execute("SELECT ward, COUNT(*) AS c FROM bookings GROUP BY ward").fetchall()
        }
        fleet = []
        for t in tankers:
            item = dict(t)
            item["lat"] = round(DEPOT[0] + ((t["id"] % 3) - 1) * 0.0035, 6)
            item["lng"] = round(DEPOT[1] + ((t["id"] % 4) - 1.5) * 0.0035, 6)
            if t["status"] == "on_trip":
                live = conn.execute(
                    """SELECT route_json, started_at, total_min FROM bookings
                       WHERE tanker_id = ? AND status = 'en_route' ORDER BY started_at DESC LIMIT 1""",
                    (t["id"],),
                ).fetchone()
                started = parse_dt(live["started_at"]) if live else None
                if live and started:
                    sim = max(0.0, (now_utc() - started).total_seconds() * SIM_SPEED / 60.0)
                    frac = min(1.0, sim / max(1, live["total_min"]))
                    pos = point_on_route(json.loads(live["route_json"]), frac)
                    item["lat"], item["lng"] = pos["lat"], pos["lng"]
            fleet.append(item)
    finally:
        conn.close()
    return {
        "stats": {
            "deliveries": stats["deliveries"],
            "liters": stats["liters"],
            "avg_rating": stats["avg_rating"] or 4.7,
            "tankers": len(tankers),
            "wards": len(WARDS),
        },
        "fleet": fleet,
        "wards": [{"name": w, "demand": demand.get(w, 0)} for w in WARDS],
        "config": {"sizes": list(SIZES), "payments": PAYMENTS, "slots": SLOTS, "depot": DEPOT_NAME},
    }


# --------------------------------------------------------------------------- quotes & bookings
@app.post("/api/quote")
def get_quote(payload: QuoteIn, user=Depends(current_user)):
    if payload.liters not in SIZES:
        raise HTTPException(400, "Choose a standard tanker size.")
    if payload.ward not in WARDS:
        raise HTTPException(400, "Choose a valid ward.")
    return quote(payload.liters, payload.ward, payload.address)


@app.post("/api/bookings")
def create_booking(payload: BookingIn, user=Depends(current_user)):
    require_role(user, "citizen", "admin")
    if payload.liters not in SIZES:
        raise HTTPException(400, "Choose a standard tanker size.")
    if payload.ward not in WARDS:
        raise HTTPException(400, "Choose a valid ward.")
    if payload.slot not in SLOTS:
        raise HTTPException(400, "Choose a delivery slot.")
    if payload.payment not in PAYMENTS:
        raise HTTPException(400, "Choose a payment method.")

    q = quote(payload.liters, payload.ward, payload.address)
    conn = db.get_conn()
    try:
        route = build_route((q["origin"]["lat"], q["origin"]["lng"]), (q["dest"]["lat"], q["dest"]["lng"]))
        codes = {r["code"] for r in conn.execute("SELECT code FROM bookings").fetchall()}
        code = db.new_code(codes)
        otp = f"{int(now_utc().timestamp()) % 9000 + 1000}"
        cur = conn.execute(
            """INSERT INTO bookings
               (code,user_id,tanker_id,ward,address,liters,amount,distance_km,slot,payment,status,otp,
                origin_lat,origin_lng,dest_lat,dest_lng,route_json,total_min,created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (code, user["id"], None, payload.ward, payload.address.strip(),
             payload.liters, q["total"], q["distance_km"], payload.slot, payload.payment, "pending", otp,
             q["origin"]["lat"], q["origin"]["lng"], q["dest"]["lat"], q["dest"]["lng"],
             json.dumps(route), q["eta_min"], db.iso(now_utc())),
        )
        notify(conn, user["id"], "Order received",
               f"{code}: {payload.liters:,} L for {payload.ward}. The shop has been alerted and will accept it shortly.")
        for admin in conn.execute("SELECT id FROM users WHERE role='admin'").fetchall():
            notify(conn, admin["id"], "New order to accept",
                   f"{code}: {payload.liters:,} L for {payload.ward} — {payload.address.strip()}. Accept it from your order desk.")
        conn.commit()
        row = get_booking(conn, cur.lastrowid)
        whatsapp_alert(
            f"New JalSetu order {code}: {payload.liters:,} L for {payload.ward} — "
            f"₹{q['total']:,}. {payload.address.strip()}. "
            f"Customer: {user['name']} ({user['phone']}). Payment: {payload.payment}."
        )
        return booking_dict(row)
    finally:
        conn.close()


@app.get("/api/bookings")
def list_bookings(user=Depends(current_user)):
    conn = db.get_conn()
    try:
        if user["role"] == "citizen":
            rows = conn.execute(BOOKING_SELECT + " WHERE b.user_id = ? ORDER BY b.created_at DESC", (user["id"],)).fetchall()
        elif user["role"] == "driver":
            rows = conn.execute(
                BOOKING_SELECT + """ WHERE b.tanker_id IN (SELECT id FROM tankers WHERE owner_id = ?)
                ORDER BY b.created_at DESC""",
                (user["id"],),
            ).fetchall()
        else:
            rows = conn.execute(BOOKING_SELECT + " ORDER BY b.created_at DESC LIMIT 100").fetchall()
    finally:
        conn.close()
    return [booking_dict(r) for r in rows]


@app.get("/api/bookings/{booking_id}")
def booking_detail(booking_id: int, user=Depends(current_user)):
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if not can_view_booking(user, conn, row):
            raise HTTPException(403, "You can't view this booking.")
        return booking_dict(row)
    finally:
        conn.close()


@app.post("/api/bookings/{booking_id}/cancel")
def cancel_booking(booking_id: int, user=Depends(current_user)):
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if not can_view_booking(user, conn, row):
            raise HTTPException(403, "You can't cancel this booking.")
        if row["status"] not in ("pending", "assigned"):
            raise HTTPException(400, "Only bookings that have not started can be cancelled.")
        conn.execute("UPDATE bookings SET status='cancelled' WHERE id=?", (booking_id,))
        if row["tanker_id"]:
            conn.execute("UPDATE tankers SET status='available' WHERE id=?", (row["tanker_id"],))
        notify(conn, row["user_id"], "Booking cancelled", f"{row['code']} has been cancelled. No amount was charged.")
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


@app.post("/api/bookings/{booking_id}/rate")
def rate_booking(booking_id: int, payload: RateIn, user=Depends(current_user)):
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if row["user_id"] != user["id"] and user["role"] != "admin":
            raise HTTPException(403, "You can only rate your own delivery.")
        if row["status"] != "delivered":
            raise HTTPException(400, "You can rate after the water is delivered.")
        if row["rating"]:
            raise HTTPException(400, "This delivery is already rated.")
        conn.execute("UPDATE bookings SET rating=?, review=? WHERE id=?",
                     (payload.rating, payload.review.strip(), booking_id))
        if row["tanker_id"]:
            avg = conn.execute("SELECT AVG(rating) AS a FROM bookings WHERE tanker_id=? AND rating IS NOT NULL",
                               (row["tanker_id"],)).fetchone()["a"]
            if avg:
                conn.execute("UPDATE tankers SET rating=? WHERE id=?", (round(avg, 2), row["tanker_id"]))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# --------------------------------------------------------------------------- driver
@app.get("/api/driver/summary")
def driver_summary(user=Depends(current_user)):
    require_role(user, "driver")
    conn = db.get_conn()
    try:
        tankers = conn.execute("SELECT * FROM tankers WHERE owner_id=?", (user["id"],)).fetchall()
        if not tankers:
            raise HTTPException(400, "No tanker is linked to this driver account.")
        ids = [t["id"] for t in tankers]
        placeholders = ",".join("?" for _ in ids)
        today = db.iso(now_utc())[:10]
        earnings = conn.execute(
            f"""SELECT COALESCE(SUM(amount),0) AS a FROM bookings
                WHERE tanker_id IN ({placeholders}) AND status='delivered' AND substr(delivered_at,1,10)=?""",
            (*ids, today),
        ).fetchone()["a"]
        trips_today = conn.execute(
            f"""SELECT COUNT(*) AS c FROM bookings WHERE tanker_id IN ({placeholders})
                AND status='delivered' AND substr(delivered_at,1,10)=?""",
            (*ids, today),
        ).fetchone()["c"]
        assigned = conn.execute(
            BOOKING_SELECT + f" WHERE b.tanker_id IN ({placeholders}) AND b.status='assigned' ORDER BY b.created_at",
            (*ids,),
        ).fetchall()
        active = conn.execute(
            BOOKING_SELECT + f" WHERE b.tanker_id IN ({placeholders}) AND b.status='en_route' ORDER BY b.started_at DESC LIMIT 1",
            (*ids,),
        ).fetchone()
        recent = conn.execute(
            BOOKING_SELECT + f""" WHERE b.tanker_id IN ({placeholders}) AND b.status IN ('delivered','cancelled')
                ORDER BY b.created_at DESC LIMIT 6""",
            (*ids,),
        ).fetchall()
        online = any(t["status"] != "offline" for t in tankers)
        rating = round(sum(t["rating"] for t in tankers) / len(tankers), 2)
    finally:
        conn.close()
    return {
        "online": online,
        "tanker": {"name": tankers[0]["name"], "reg_no": tankers[0]["reg_no"], "capacity_l": tankers[0]["capacity_l"],
                   "status": tankers[0]["status"], "hue": tankers[0]["hue"], "fleet_size": len(tankers)},
        "earnings_today": round(earnings * 0.65),
        "revenue_today": earnings,
        "trips_today": trips_today,
        "rating": rating,
        "assigned": [booking_dict(r) for r in assigned],
        "active": booking_dict(active) if active else None,
        "recent": [booking_dict(r) for r in recent],
    }


@app.post("/api/driver/online")
def driver_online(payload: OnlineIn, user=Depends(current_user)):
    require_role(user, "driver")
    conn = db.get_conn()
    try:
        tankers = conn.execute("SELECT id,status FROM tankers WHERE owner_id=?", (user["id"],)).fetchall()
        if not tankers:
            raise HTTPException(400, "No tanker linked to this account.")
        target = "available" if payload.online else "offline"
        for t in tankers:
            if t["status"] in ("available", "offline"):
                conn.execute("UPDATE tankers SET status=? WHERE id=?", (target, t["id"]))
        conn.commit()
        return {"online": payload.online}
    finally:
        conn.close()


def _begin_trip(conn, row):
    if row["status"] != "assigned":
        raise HTTPException(400, "This job has already started or finished.")
    conn.execute("UPDATE bookings SET status='en_route', started_at=? WHERE id=?",
                 (db.iso(now_utc()), row["id"]))
    conn.execute("UPDATE tankers SET status='on_trip' WHERE id=?", (row["tanker_id"],))
    notify(conn, row["user_id"], "Tanker is on the way",
           f"{row['code']}: {row['tanker_name']} just left the depot. Track it live in the app.")
    conn.commit()
    return booking_dict(get_booking(conn, row["id"]))


def _finish_trip(conn, row):
    if row["status"] != "en_route":
        raise HTTPException(400, "Start the trip before marking it delivered.")
    conn.execute("UPDATE bookings SET status='delivered', delivered_at=? WHERE id=?",
                 (db.iso(now_utc()), row["id"]))
    conn.execute("UPDATE tankers SET status='available', trips=trips+1 WHERE id=?", (row["tanker_id"],))
    notify(conn, row["user_id"], "Water delivered",
           f"{row['code']}: delivery completed. Please rate your experience and check the invoice.")
    conn.commit()
    return booking_dict(get_booking(conn, row["id"]))


@app.post("/api/driver/bookings/{booking_id}/start")
def start_trip(booking_id: int, user=Depends(current_user)):
    require_role(user, "driver")
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if not can_view_booking(user, conn, row):
            raise HTTPException(403, "This job is not assigned to your tanker.")
        return _begin_trip(conn, row)
    finally:
        conn.close()


@app.post("/api/driver/bookings/{booking_id}/complete")
def complete_trip(booking_id: int, user=Depends(current_user)):
    require_role(user, "driver")
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if not can_view_booking(user, conn, row):
            raise HTTPException(403, "This job is not assigned to your tanker.")
        return _finish_trip(conn, row)
    finally:
        conn.close()


# --------------------------------------------------------------------------- admin
@app.get("/api/admin/overview")
def admin_overview(user=Depends(current_user)):
    require_role(user, "admin")
    conn = db.get_conn()
    try:
        kpi = conn.execute(
            """SELECT COUNT(*) AS bookings,
                      COUNT(*) FILTER (WHERE status='delivered') AS delivered,
                      COALESCE(SUM(liters) FILTER (WHERE status='delivered'),0) AS liters,
                      COALESCE(SUM(amount) FILTER (WHERE status='delivered'),0) AS revenue,
                      COALESCE(ROUND(AVG(rating),2),0) AS avg_rating
               FROM bookings"""
        ).fetchone()
        tanker_count = conn.execute(
            "SELECT COUNT(*) AS c FROM tankers WHERE status != 'offline'").fetchone()["c"]
        open_complaints = conn.execute("SELECT COUNT(*) AS c FROM complaints WHERE status='open'").fetchone()["c"]
        pending = conn.execute("SELECT COUNT(*) AS c FROM bookings WHERE status IN ('pending','assigned')").fetchone()["c"]
        today = now_utc().date().isoformat()
        today_row = conn.execute(
            """SELECT COUNT(*) AS bookings, COALESCE(SUM(amount) FILTER (WHERE status='delivered'),0) AS revenue
               FROM bookings WHERE substr(created_at,1,10)=?""", (today,)
        ).fetchone()

        days = []
        for i in range(6, -1, -1):
            day = (now_utc().date() - timedelta(days=i)).isoformat()
            row = conn.execute(
                """SELECT COUNT(*) AS bookings,
                          COALESCE(SUM(amount) FILTER (WHERE status='delivered'),0) AS revenue,
                          COALESCE(SUM(liters) FILTER (WHERE status='delivered'),0) AS liters
                   FROM bookings WHERE substr(created_at,1,10)=?""", (day,)
            ).fetchone()
            days.append({"date": day, "label": day[5:], "bookings": row["bookings"],
                         "revenue": row["revenue"], "liters": row["liters"]})

        sizes = [{"liters": r["liters"], "count": r["c"], "revenue": r["r"]} for r in conn.execute(
            "SELECT liters, COUNT(*) AS c, COALESCE(SUM(amount),0) AS r FROM bookings GROUP BY liters ORDER BY liters"
        ).fetchall()]
        wards = [{"ward": r["ward"], "count": r["c"], "liters": r["l"]} for r in conn.execute(
            """SELECT ward, COUNT(*) AS c, COALESCE(SUM(liters),0) AS l FROM bookings
               GROUP BY ward ORDER BY c DESC"""
        ).fetchall()]
        fleet = [dict(r) for r in conn.execute(
            """SELECT t.*, u.name AS owner_name FROM tankers t LEFT JOIN users u ON u.id=t.owner_id ORDER BY t.id"""
        ).fetchall()]
        recent = [booking_dict(r) for r in conn.execute(
            BOOKING_SELECT + " ORDER BY b.created_at DESC LIMIT 12").fetchall()]
        queue = [booking_dict(r) for r in conn.execute(
            BOOKING_SELECT + """ WHERE b.status IN ('pending','assigned','en_route')
               ORDER BY CASE b.status WHEN 'pending' THEN 0 WHEN 'assigned' THEN 1 ELSE 2 END,
                        b.created_at ASC"""
        ).fetchall()]
        complaints = [dict(r) for r in conn.execute(
            """SELECT c.*, u.name AS user_name FROM complaints c JOIN users u ON u.id=c.user_id
               ORDER BY c.status='open' DESC, c.created_at DESC LIMIT 10"""
        ).fetchall()]
    finally:
        conn.close()
    return {
        "kpis": {
            "bookings": kpi["bookings"], "delivered": kpi["delivered"], "liters": kpi["liters"],
            "revenue": kpi["revenue"], "avg_rating": kpi["avg_rating"] or 4.7,
            "tankers_active": tanker_count, "open_complaints": open_complaints, "pending": pending,
            "today_bookings": today_row["bookings"], "today_revenue": today_row["revenue"],
        },
        "days": days, "sizes": sizes, "wards": wards, "fleet": fleet,
        "bookings": recent, "complaints": complaints, "queue": queue,
    }


@app.post("/api/admin/bookings/{booking_id}/accept")
def admin_accept_booking(booking_id: int, user=Depends(current_user)):
    require_role(user, "admin")
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if row["status"] != "pending":
            raise HTTPException(400, "This order is already being handled.")
        tanker = conn.execute(
            """SELECT * FROM tankers WHERE status='available' AND capacity_l>=?
               ORDER BY capacity_l ASC, id ASC LIMIT 1""", (row["liters"],)
        ).fetchone()
        if not tanker:
            raise HTTPException(400, "No free tanker of this capacity right now.")
        conn.execute("UPDATE bookings SET tanker_id=?, status='assigned' WHERE id=?",
                     (tanker["id"], booking_id))
        conn.execute("UPDATE tankers SET status='assigned' WHERE id=?", (tanker["id"],))
        notify(conn, row["user_id"], "Order accepted",
               f"{row['code']}: your order was accepted. {tanker['name']} ({tanker['capacity_l']} L) is being prepared at the depot.")
        conn.commit()
        return booking_dict(get_booking(conn, booking_id))
    finally:
        conn.close()


@app.post("/api/admin/bookings/{booking_id}/start")
def admin_start_booking(booking_id: int, user=Depends(current_user)):
    require_role(user, "admin")
    conn = db.get_conn()
    try:
        return _begin_trip(conn, get_booking(conn, booking_id))
    finally:
        conn.close()


@app.post("/api/admin/bookings/{booking_id}/complete")
def admin_complete_booking(booking_id: int, user=Depends(current_user)):
    require_role(user, "admin")
    conn = db.get_conn()
    try:
        return _finish_trip(conn, get_booking(conn, booking_id))
    finally:
        conn.close()


@app.post("/api/admin/bookings/{booking_id}/paid")
def admin_mark_paid(booking_id: int, payload: PaidIn, user=Depends(current_user)):
    require_role(user, "admin")
    conn = db.get_conn()
    try:
        row = get_booking(conn, booking_id)
        if row["status"] == "cancelled":
            raise HTTPException(400, "Cancelled orders don't need payment.")
        conn.execute(
            "UPDATE bookings SET paid=?, paid_at=? WHERE id=?",
            (1 if payload.paid else 0, db.iso(now_utc()) if payload.paid else None, booking_id),
        )
        if payload.paid:
            notify(conn, row["user_id"], "Payment received",
                   f"{row['code']}: the shop confirmed your payment of ₹{row['amount']:,}. Thank you!")
        conn.commit()
        return booking_dict(get_booking(conn, booking_id))
    finally:
        conn.close()


@app.post("/api/admin/tankers/{tanker_id}/status")
def admin_tanker_status(tanker_id: int, payload: TankerStatusIn, user=Depends(current_user)):
    require_role(user, "admin")
    if payload.status not in ("available", "offline"):
        raise HTTPException(400, "Status must be available or offline.")
    conn = db.get_conn()
    try:
        tanker = conn.execute("SELECT * FROM tankers WHERE id=?", (tanker_id,)).fetchone()
        if not tanker:
            raise HTTPException(404, "Tanker not found.")
        if tanker["status"] in ("assigned", "on_trip"):
            raise HTTPException(400, "This tanker is on a live job and can't be taken offline.")
        conn.execute("UPDATE tankers SET status=? WHERE id=?", (payload.status, tanker_id))
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


@app.post("/api/admin/complaints/{complaint_id}/resolve")
def resolve_complaint(complaint_id: int, user=Depends(current_user)):
    require_role(user, "admin")
    conn = db.get_conn()
    try:
        row = conn.execute("SELECT * FROM complaints WHERE id=?", (complaint_id,)).fetchone()
        if not row:
            raise HTTPException(404, "Complaint not found.")
        conn.execute("UPDATE complaints SET status='resolved' WHERE id=?", (complaint_id,))
        notify(conn, row["user_id"], "Complaint resolved",
               f"Your complaint '{row['category']}' has been reviewed and closed by the city water desk.")
        conn.commit()
        return {"ok": True}
    finally:
        conn.close()


# --------------------------------------------------------------------------- complaints & notifications
@app.post("/api/complaints")
def create_complaint(payload: ComplaintIn, user=Depends(current_user)):
    if payload.category not in COMPLAINT_CATEGORIES:
        raise HTTPException(400, "Choose a valid complaint category.")
    conn = db.get_conn()
    try:
        if payload.booking_id:
            owned = conn.execute("SELECT user_id FROM bookings WHERE id=?", (payload.booking_id,)).fetchone()
            if not owned or (owned["user_id"] != user["id"] and user["role"] != "admin"):
                raise HTTPException(400, "That booking is not yours.")
        cur = conn.execute(
            "INSERT INTO complaints (user_id,booking_id,category,message,status,created_at) VALUES (?,?,?,?, 'open', ?)",
            (user["id"], payload.booking_id, payload.category, payload.message.strip(), db.iso(now_utc())),
        )
        conn.commit()
        return {"ok": True, "id": cur.lastrowid}
    finally:
        conn.close()


@app.get("/api/complaints")
def my_complaints(user=Depends(current_user)):
    conn = db.get_conn()
    try:
        rows = conn.execute(
            """SELECT c.*, b.code AS booking_code FROM complaints c
               LEFT JOIN bookings b ON b.id=c.booking_id
               WHERE c.user_id=? ORDER BY c.created_at DESC""", (user["id"],)
        ).fetchall()
    finally:
        conn.close()
    return [dict(r) for r in rows]


@app.get("/api/notifications")
def list_notifications(user=Depends(current_user)):
    conn = db.get_conn()
    try:
        rows = conn.execute(
            "SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 20", (user["id"],)
        ).fetchall()
        unread = conn.execute(
            "SELECT COUNT(*) AS c FROM notifications WHERE user_id=? AND read=0", (user["id"],)
        ).fetchone()["c"]
    finally:
        conn.close()
    return {"items": [dict(r) for r in rows], "unread": unread}


@app.post("/api/notifications/read")
def mark_read(user=Depends(current_user)):
    conn = db.get_conn()
    try:
        conn.execute("UPDATE notifications SET read=1 WHERE user_id=?", (user["id"],))
        conn.commit()
    finally:
        conn.close()
    return {"ok": True}


@app.exception_handler(Exception)
async def unhandled_error(request, exc):
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please retry."})
