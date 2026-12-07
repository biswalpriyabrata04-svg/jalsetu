"""Core domain rules for JalSetu: wards, pricing, routing and live-trip simulation."""
import hashlib
import math

WARDS = {
    "Patia": (20.3550, 85.8170),
    "Chandrasekharpur": (20.3210, 85.8180),
    "Jaydev Vihar": (20.3010, 85.8260),
    "Saheed Nagar": (20.2930, 85.8440),
    "Nayapalli": (20.2970, 85.8180),
    "Khandagiri": (20.2530, 85.7780),
    "Old Town": (20.2400, 85.8390),
    "Tamando": (20.2500, 85.7200),
}

DEPOT = (20.3495, 85.8090)
DEPOT_NAME = "JalSetu Depot, Patia"

# Water charge in INR per standard tanker size.
SIZES = {1000: 480, 2000: 850, 5000: 1900}

ROAD_FACTOR = 1.35      # straight-line -> road distance
AVG_SPEED_KMH = 22
HANDLING_MIN = 8
SIM_SPEED = 8.0         # demo accelerates trips 8x so tracking is visible

PAYMENTS = ["UPI", "Cash on delivery"]
PAYEE = {"name": "Biswal Water Services", "phone": "7735911506", "upi_label": "UPI · 7735911506"}
SLOTS = ["Today 4-6 PM", "Today 6-8 PM", "Tomorrow 8-10 AM", "Tomorrow 4-6 PM"]
COMPLAINT_CATEGORIES = ["Late delivery", "Quantity short", "Water quality", "Billing issue", "App problem", "Other"]


def haversine_km(a, b):
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def destination_point(ward, address):
    """Ward centre plus a deterministic small offset derived from the address text."""
    lat, lng = WARDS[ward]
    digest = hashlib.md5(address.strip().lower().encode()).digest()
    dy = (digest[0] / 255 - 0.5) * 0.010
    dx = (digest[1] / 255 - 0.5) * 0.010
    return round(lat + dy, 6), round(lng + dx, 6)


def quote(liters, ward, address):
    dest = destination_point(ward, address)
    straight = haversine_km(DEPOT, dest)
    distance = round(straight * ROAD_FACTOR, 1)
    water = SIZES[liters]
    delivery = round(distance * 9)
    gst = round((water + delivery) * 0.05)
    total = water + delivery + gst
    eta = round(distance / AVG_SPEED_KMH * 60 + HANDLING_MIN)
    return {
        "distance_km": distance,
        "water_charge": water,
        "delivery_charge": delivery,
        "gst": gst,
        "total": total,
        "eta_min": eta,
        "dest": {"lat": dest[0], "lng": dest[1]},
        "origin": {"lat": DEPOT[0], "lng": DEPOT[1]},
    }


def build_route(origin, dest):
    """3-point polyline with a slight bend so the trip looks like a road, not a laser."""
    (lat1, lng1), (lat2, lng2) = origin, dest
    mid_lat, mid_lng = (lat1 + lat2) / 2, (lng1 + lng2) / 2
    dx, dy = lng2 - lng1, lat2 - lat1
    norm = math.hypot(dx, dy) or 1e-9
    bend = norm * 0.18
    mid_lat += (-dx / norm) * bend * 0.35
    mid_lng += (dy / norm) * bend * 0.35
    route = [[round(lat1, 6), round(lng1, 6)], [round(mid_lat, 6), round(mid_lng, 6)], [round(lat2, 6), round(lng2, 6)]]
    return route


def point_on_route(route, frac):
    frac = max(0.0, min(1.0, frac))
    seg_lengths = []
    total = 0.0
    for i in range(len(route) - 1):
        length = haversine_km(route[i], route[i + 1])
        seg_lengths.append(length)
        total += length
    if total == 0:
        return {"lat": route[-1][0], "lng": route[-1][1]}
    target = frac * total
    walked = 0.0
    for i, length in enumerate(seg_lengths):
        if walked + length >= target or i == len(seg_lengths) - 1:
            t = 0.0 if length == 0 else (target - walked) / length
            lat = route[i][0] + (route[i + 1][0] - route[i][0]) * t
            lng = route[i][1] + (route[i + 1][1] - route[i][1]) * t
            return {"lat": round(lat, 6), "lng": round(lng, 6)}
        walked += length
    return {"lat": route[-1][0], "lng": route[-1][1]}
