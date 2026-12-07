/* JalSetu landing page */
(function () {
  const $ = (s, r = document) => r.querySelector(s);

  const WARD_COORDS = {
    Patia: [20.3550, 85.8170], Chandrasekharpur: [20.3210, 85.8180],
    "Jaydev Vihar": [20.3010, 85.8260], "Saheed Nagar": [20.2930, 85.8440],
    Nayapalli: [20.2970, 85.8180], Khandagiri: [20.2530, 85.7780],
    "Old Town": [20.2400, 85.8390], Tamando: [20.2500, 85.7200]
  };
  const DEPOT = [20.3495, 85.8090];
  const STATUS = { available: ["Available", "ok"], assigned: ["Assigned", "warn"], on_trip: ["On trip", "live"], offline: ["Offline", "muted"] };

  const year = $("#year");
  if (year) year.textContent = new Date().getFullYear();

  const nav = $("#nav");
  const burger = $("#navBurger");
  if (burger) burger.addEventListener("click", () => nav.classList.toggle("open"));
  document.querySelectorAll(".nav-links a").forEach((a) => a.addEventListener("click", () => nav.classList.remove("open")));

  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach((el) => io.observe(el));

  function animateNumber(el, target, suffix = "") {
    if (!el) return;
    const start = performance.now();
    const dur = 1100;
    const initial = 0;
    function frame(t) {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const value = Math.round(initial + (target - initial) * eased);
      el.textContent = value.toLocaleString("en-IN") + suffix;
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  const fleetIcon = (hue) => L.divIcon({
    className: "vehicle-marker",
    html: `<div class="vehicle" style="--h:${hue}"><svg viewBox="0 0 24 24" fill="none"><path d="M3 16V8a1 1 0 0 1 1-1h9v9H3Zm10-6h4l3 3v3h-7V10Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="7" cy="17.5" r="1.8" stroke="currentColor" stroke-width="1.4"/><circle cx="17" cy="17.5" r="1.8" stroke="currentColor" stroke-width="1.4"/></svg></div>`,
    iconSize: [36, 36], iconAnchor: [18, 18]
  });

  let map = null;
  const markers = {};

  function initMap(fleet) {
    if (!map) {
      map = L.map("landingMap", { zoomControl: false, attributionControl: false, scrollWheelZoom: false }).setView([20.296, 85.805], 12.4);
      L.tileLayer("https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", { subdomains: ["mt0", "mt1", "mt2", "mt3"], maxZoom: 20, attribution: "© Google" }).addTo(map);
      Object.entries(WARD_COORDS).forEach(([name, coords]) => {
        L.circleMarker(coords, { radius: 5, color: "#22d3ee", weight: 1.5, fillColor: "#22d3ee", fillOpacity: 0.25 }).addTo(map)
          .bindTooltip(name, { direction: "top", className: "map-label" });
      });
      L.circleMarker(DEPOT, { radius: 7, color: "#34d399", weight: 2, fillColor: "#34d399", fillOpacity: 0.3 }).addTo(map)
        .bindTooltip("JalSetu Depot", { direction: "top", className: "map-label" });
    }
    fleet.forEach((t) => {
      if (markers[t.id]) {
        markers[t.id].setLatLng([t.lat, t.lng]);
        markers[t.id].setIcon(fleetIcon(t.hue));
      } else {
        markers[t.id] = L.marker([t.lat, t.lng], { icon: fleetIcon(t.hue) })
          .addTo(map)
          .bindPopup(`<b>${t.name}</b><br>${t.reg_no}<br>${t.capacity_l.toLocaleString("en-IN")} L · ★ ${t.rating}<br>${STATUS[t.status]?.[0] || t.status}`);
      }
    });
  }

  function renderFleet(fleet) {
    const grid = $("#fleetGrid");
    if (!grid) return;
    grid.innerHTML = fleet.map((t) => {
      const [label, cls] = STATUS[t.status] || [t.status, "dark"];
      return `<article class="fleet-card">
        <div class="fleet-top"><b>${t.name}</b><span class="status ${cls}">${label}</span></div>
        <div class="reg mono">${t.reg_no}</div>
        <div class="fleet-meta"><span>${t.capacity_l.toLocaleString("en-IN")} L</span><span>★ ${t.rating} · ${t.home_ward || "Bhubaneswar"}</span></div>
      </article>`;
    }).join("");
  }

  function renderWards(wards) {
    const wrap = $("#wardChips");
    if (!wrap) return;
    wrap.innerHTML = wards.map((w) => `<span class="ward-chip">${w.name}<b>${w.demand}</b></span>`).join("");
  }

  async function load() {
    try {
      const res = await fetch("/api/public/overview");
      if (!res.ok) throw new Error("bad response");
      const data = await res.json();
      animateNumber($("#statDeliveries"), data.stats.liters, " L");
      animateNumber($("#statTankers"), data.stats.tankers);
      animateNumber($("#statWards"), data.stats.wards);
      const rating = $("#statRating");
      if (rating) rating.textContent = Number(data.stats.avg_rating).toFixed(1) + "★";
      const hd = $("#heroDeliveries");
      if (hd) hd.textContent = data.stats.deliveries.toLocaleString("en-IN");
      const hr = $("#heroRating");
      if (hr) hr.textContent = Number(data.stats.avg_rating).toFixed(1);
      renderFleet(data.fleet);
      renderWards(data.wards);
      initMap(data.fleet);
      setInterval(async () => {
        try {
          const r = await fetch("/api/public/overview");
          const d = await r.json();
          renderFleet(d.fleet);
          if (map) d.fleet.forEach((t) => {
            if (markers[t.id]) markers[t.id].setLatLng([t.lat, t.lng]);
          });
        } catch (_) { /* keep last state */ }
      }, 30000);
    } catch (err) {
      console.warn("JalSetu landing stats unavailable", err);
    }
  }
  load();
})();
