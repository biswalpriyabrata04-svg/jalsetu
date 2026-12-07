"""SQLite storage: schema, connections and demo seed data."""
import json
import os
import random
import sqlite3
from datetime import datetime, timedelta, timezone

from auth import hash_password
from domain import WARDS, DEPOT, SIZES, SLOTS, PAYMENTS, build_route, quote

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("DB_PATH", os.path.join(BASE_DIR, "data", "jalsetu.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('citizen','driver','admin')),
    ward TEXT NOT NULL,
    hue INTEGER NOT NULL DEFAULT 190,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tankers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER REFERENCES users(id),
    name TEXT NOT NULL,
    reg_no TEXT NOT NULL,
    capacity_l INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available','assigned','on_trip','offline')),
    rating REAL NOT NULL DEFAULT 4.5,
    trips INTEGER NOT NULL DEFAULT 0,
    hue INTEGER NOT NULL DEFAULT 190
);

CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    tanker_id INTEGER REFERENCES tankers(id),
    ward TEXT NOT NULL,
    address TEXT NOT NULL,
    liters INTEGER NOT NULL,
    amount INTEGER NOT NULL,
    distance_km REAL NOT NULL,
    slot TEXT NOT NULL,
    payment TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','assigned','en_route','delivered','cancelled')),
    otp TEXT NOT NULL,
    origin_lat REAL NOT NULL,
    origin_lng REAL NOT NULL,
    dest_lat REAL NOT NULL,
    dest_lng REAL NOT NULL,
    route_json TEXT NOT NULL,
    total_min INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    started_at TEXT,
    delivered_at TEXT,
    paid INTEGER NOT NULL DEFAULT 0,
    paid_at TEXT,
    rating INTEGER,
    review TEXT
);

CREATE TABLE IF NOT EXISTS complaints (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    booking_id INTEGER,
    category TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_tanker ON bookings(tanker_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
"""


def get_conn():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    return conn


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="seconds")


def new_code(existing):
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    while True:
        code = "JL-" + "".join(random.choice(alphabet) for _ in range(4))
        if code not in existing:
            return code


def init_db():
    conn = get_conn()
    try:
        conn.executescript(SCHEMA)
        cols = {row["name"] for row in conn.execute("PRAGMA table_info(bookings)").fetchall()}
        if "paid" not in cols:
            conn.execute("ALTER TABLE bookings ADD COLUMN paid INTEGER NOT NULL DEFAULT 0")
        if "paid_at" not in cols:
            conn.execute("ALTER TABLE bookings ADD COLUMN paid_at TEXT")
        conn.commit()
        count = conn.execute("SELECT COUNT(*) AS c FROM users").fetchone()["c"]
        if count == 0:
            seed(conn)
    finally:
        conn.close()


def seed(conn):
    rnd = random.Random(7)
    now = datetime.now(timezone.utc)

    users = [
        ("Sourav Mohapatra", "demo@jalsetu.app", "9876500001", "Demo@1234", "citizen", "Patia", 190),
        ("Meera Patel", "meera@jalsetu.app", "9876500002", "Demo@1234", "citizen", "Jaydev Vihar", 265),
        ("Karan Jena", "karan@jalsetu.app", "9876500003", "Demo@1234", "citizen", "Saheed Nagar", 25),
        ("Sneha Rout", "sneha@jalsetu.app", "9876500004", "Demo@1234", "citizen", "Nayapalli", 320),
        ("Ananya Das", "ananya@jalsetu.app", "9876500005", "Demo@1234", "citizen", "Old Town", 210),
        ("Ramesh Behera", "driver@jalsetu.app", "9876500006", "Drive@1234", "driver", "Patia", 160),
        ("Bijay Sahu", "bijay@jalsetu.app", "9876500007", "Drive@1234", "driver", "Khandagiri", 140),
        ("Sanjay Pradhan", "sanjay@jalsetu.app", "9876500010", "Drive@1234", "driver", "Chandrasekharpur", 96),
        ("Biswal Water Services", "owner@jalsetu.app", "7735911506", "Jalsetu@Owner2026", "admin", "Patia", 205),
    ]
    for name, email, phone, password, role, ward, hue in users:
        conn.execute(
            "INSERT INTO users (name,email,phone,password_hash,role,ward,hue,created_at) VALUES (?,?,?,?,?,?,?,?)",
            (name, email, phone, hash_password(password), role, ward, hue, iso(now - timedelta(days=40))),
        )

    tankers = [
        (8, "Ganga", "OD-02-AB-1234", 5000, "available", 4.7, 380, 195),
        (6, "Mahanadi", "OD-02-CD-5678", 2000, "on_trip", 4.8, 512, 185),
        (7, "Rushikulya", "OD-02-EF-9012", 1000, "on_trip", 4.6, 289, 160),
        (8, "Subarnarekha", "OD-02-GH-3456", 5000, "available", 4.9, 611, 200),
        (6, "Baitarani", "OD-02-IJ-7890", 1000, "assigned", 4.5, 198, 175),
        (7, "Tel", "OD-02-KL-2345", 2000, "available", 4.4, 143, 205),
    ]
    for t in tankers:
        conn.execute(
            "INSERT INTO tankers (owner_id,name,reg_no,capacity_l,status,rating,trips,hue) VALUES (?,?,?,?,?,?,?,?)",
            t,
        )

    # ---- 7 days of completed history for the admin analytics ----
    codes = set()
    reviews = [
        "Tanker reached on time, driver was polite.",
        "Clean water and proper quantity. Recommended.",
        "Slight delay but the tracking kept me updated.",
        "Great service during the summer rush.",
        "Delivery was smooth and the invoice matched the app.",
        "",
    ]
    for days_ago in range(7, 0, -1):
        for _ in range(rnd.randint(3, 8)):
            ward = rnd.choice(list(WARDS))
            address = rnd.choice(
                ["Plot 214, Lane 3", "Flat B-402, Sunrise Residency", "House 17, Sector 9", "Apartment 8C, Aqua Heights", "Plot 56, Back Lane"]
            ) + ", " + ward
            liters = rnd.choice(list(SIZES))
            q = quote(liters, ward, address)
            status = "delivered" if rnd.random() < 0.86 else "cancelled"
            created = now - timedelta(days=days_ago, hours=rnd.randint(1, 10), minutes=rnd.randint(0, 59))
            started = created + timedelta(minutes=rnd.randint(6, 20))
            delivered = started + timedelta(minutes=rnd.randint(18, 50))
            rating = rnd.choices([5, 4, 3], weights=[6, 3, 1])[0] if status == "delivered" and rnd.random() < 0.8 else None
            code = new_code(codes)
            codes.add(code)
            conn.execute(
                """INSERT INTO bookings
                   (code,user_id,tanker_id,ward,address,liters,amount,distance_km,slot,payment,status,otp,
                    origin_lat,origin_lng,dest_lat,dest_lng,route_json,total_min,created_at,started_at,delivered_at,rating,review)
                   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    code, rnd.randint(1, 5), rnd.randint(1, 6), ward, address, liters, q["total"], q["distance_km"],
                    rnd.choice(SLOTS), rnd.choice(PAYMENTS), status, f"{rnd.randint(1000,9999)}",
                    q["origin"]["lat"], q["origin"]["lng"], q["dest"]["lat"], q["dest"]["lng"],
                    json.dumps(build_route((q["origin"]["lat"], q["origin"]["lng"]), (q["dest"]["lat"], q["dest"]["lng"]))),
                    q["eta_min"], iso(created), iso(started),
                    iso(delivered) if status == "delivered" else None, rating,
                    rnd.choice(reviews) if rating else None,
                ),
            )

    # ---- live demo trips so the map is doing something the moment someone opens it ----
    def live_booking(user_id, tanker_id, ward, address, liters, started_offset_s, status):
        q = quote(liters, ward, address)
        route = build_route((q["origin"]["lat"], q["origin"]["lng"]), (q["dest"]["lat"], q["dest"]["lng"]))
        code = new_code(codes)
        codes.add(code)
        started = now - timedelta(seconds=started_offset_s) if started_offset_s is not None else None
        conn.execute(
            """INSERT INTO bookings
               (code,user_id,tanker_id,ward,address,liters,amount,distance_km,slot,payment,status,otp,
                origin_lat,origin_lng,dest_lat,dest_lng,route_json,total_min,created_at,started_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                code, user_id, tanker_id, ward, address, liters, q["total"], q["distance_km"], SLOTS[0], "UPI",
                status, f"{rnd.randint(1000,9999)}", q["origin"]["lat"], q["origin"]["lng"],
                q["dest"]["lat"], q["dest"]["lng"], json.dumps(route), q["eta_min"], iso(now - timedelta(minutes=30)),
                iso(started) if started else None,
            ),
        )
        return code

    code_a = live_booking(1, 2, "Patia", "Plot 214, Lane 3, Patia", 2000, 75, "en_route")
    live_booking(2, 3, "Jaydev Vihar", "Flat B-402, Sunrise Residency, Jaydev Vihar", 1000, 25, "en_route")
    code_c = live_booking(3, 5, "Saheed Nagar", "House 17, Sector 9, Saheed Nagar", 1000, None, "assigned")
    code_p = live_booking(1, None, "Chandrasekharpur", "Plot 9, Niladri Vihar, Chandrasekharpur", 2000, None, "pending")

    # ---- notifications ----
    notes = [
        (1, "Tanker on the way", f"{code_a}: Mahanadi (JAL-02) has left the depot and is heading to you.", 0),
        (1, "Water-saving tip", "Reuse RO reject water for cleaning. Every litre counts this summer.", 1),
        (6, "New job assigned", f"{code_c}: 1,000 L for Saheed Nagar. Open your driver hub to start the trip.", 0),
        (2, "Tanker assigned", "Rushikulya (JAL-03) is on the way to Jaydev Vihar.", 1),
        (9, "New order to accept", f"{code_p}: 2,000 L for Chandrasekharpur — Plot 9, Niladri Vihar. Accept it from your order desk.", 0),
    ]
    for user_id, title, body, read in notes:
        conn.execute(
            "INSERT INTO notifications (user_id,title,body,read,created_at) VALUES (?,?,?,?,?)",
            (user_id, title, body, read, iso(now - timedelta(minutes=rnd.randint(5, 300)))),
        )

    # ---- complaints ----
    complaints = [
        (1, None, "Late delivery", "Tanker arrived almost 40 minutes after the ETA shown in the app. The tracking was helpful but please improve the estimate.", "open"),
        (2, None, "Quantity short", "The meter showed 780 L against a 1,000 L booking. Driver said the tank was full; request an audit of the meter.", "open"),
        (3, None, "App problem", "Could not download the invoice on my phone. It works on desktop now, so this is resolved.", "resolved"),
    ]
    for user_id, booking_id, category, message, status in complaints:
        conn.execute(
            "INSERT INTO complaints (user_id,booking_id,category,message,status,created_at) VALUES (?,?,?,?,?,?)",
            (user_id, booking_id, category, message, status, iso(now - timedelta(days=rnd.randint(1, 5)))),
        )

    conn.execute("UPDATE bookings SET paid=1, paid_at=delivered_at WHERE status='delivered'")

    conn.commit()
