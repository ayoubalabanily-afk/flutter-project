"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

interface Coordinates {
  lat: number;
  lng: number;
}

interface Driver {
  id: string;
  user: {
    id: string;
    fullName: string | null;
    phone: string;
  };
  isOnline: boolean;
  location: Coordinates | null;
  locationAvailable: boolean;
  locationFresh: boolean;
  lastSeenAt: string | null;
  locationAgeSeconds: number | null;
  ratingAvg: number;
  ratingCount: number;
  totalRides: number;
  vehicle: {
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
    vehicleType: string;
  } | null;
}

interface Ride {
  id: string;
  status: string;
  vehicleType: string;
  pickup: {
    lat: number | null;
    lng: number | null;
    address: string | null;
  };
  dropoff: {
    lat: number | null;
    lng: number | null;
    address: string | null;
  };
  estimatedFare: string;
  requestedAt: string;
  acceptedAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  rider: {
    id: string;
    fullName: string | null;
    phone: string;
  };
  driver: {
    id: string;
    user: {
      id: string;
      fullName: string | null;
      phone: string;
    };
    location: Coordinates | null;
    locationFresh: boolean;
    lastSeenAt: string | null;
  } | null;
}

interface LiveMapData {
  generatedAt: string;
  locationFreshnessSeconds: number;
  summary: {
    onlineDrivers: number;
    driversWithFreshLocations: number;
    driversWithoutFreshLocations: number;
    activeRides: number;
    waitingRides: number;
    ridesInProgress: number;
  };
  drivers: Driver[];
  rides: Ride[];
  waitingRides: Ride[];
}

type ViewFilter = "all" | "fresh" | "stale";

const MAP_TOKEN =
  process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN ?? "";

const numberFormat = new Intl.NumberFormat("ar-LY");

function formatNumber(value: number) {
  return numberFormat.format(value);
}

function formatAge(seconds: number | null) {
  if (seconds === null) return "غير معروف";
  if (seconds < 60) return `منذ ${formatNumber(seconds)} ثانية`;

  const minutes = Math.floor(seconds / 60);

  if (minutes < 60) {
    return `منذ ${formatNumber(minutes)} دقيقة`;
  }

  return `منذ ${formatNumber(Math.floor(minutes / 60))} ساعة`;
}

function formatCurrency(value: string) {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${new Intl.NumberFormat("ar-LY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)} د.ل`;
}

function validCoordinates(
  lat: unknown,
  lng: unknown,
): Coordinates | null {
  const latitude = Number(lat);
  const longitude = Number(lng);

  if (
    lat === null ||
    lng === null ||
    lat === undefined ||
    lng === undefined ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return { lat: latitude, lng: longitude };
}

function getRideStatus(status: string) {
  const statuses: Record<string, string> = {
    REQUESTED: "بانتظار سائق",
    ACCEPTED: "تم قبول الرحلة",
    DRIVER_ARRIVED: "السائق وصل",
    IN_PROGRESS: "رحلة جارية",
  };

  return statuses[status] ?? status;
}

function createMarkerElement(className: string, label: string) {
  const element = document.createElement("div");
  element.className = className;
  element.setAttribute("role", "img");
  element.setAttribute("aria-label", label);
  element.title = label;

  const symbol = document.createElement("span");
  symbol.textContent = className.includes("driver")
    ? "●"
    : className.includes("pickup")
      ? "A"
      : "B";

  element.appendChild(symbol);
  return element;
}

export default function LiveMapPage() {
  const router = useRouter();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<mapboxgl.Marker[]>([]);
  const hasFittedBoundsRef = useRef(false);

  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const [data, setData] = useState<LiveMapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mapError, setMapError] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [filter, setFilter] = useState<ViewFilter>("all");
  const [selectedDriver, setSelectedDriver] =
    useState<string | null>(null);
  const [selectedRide, setSelectedRide] =
    useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState("");

  const loadData = useCallback(async () => {
    try {
      const response = await fetch(
        "/api/admin/dashboard/live-map",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      const result: unknown = await response
        .json()
        .catch(() => null);

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (!response.ok) {
        const message =
          typeof result === "object" &&
          result !== null &&
          "message" in result
            ? String(result.message)
            : "تعذر تحميل بيانات الخريطة.";

        throw new Error(message);
      }

      if (
        typeof result !== "object" ||
        result === null ||
        !("summary" in result) ||
        !("drivers" in result) ||
        !("rides" in result) ||
        !Array.isArray(result.drivers) ||
        !Array.isArray(result.rides)
      ) {
        throw new Error("استجابة الخريطة غير مكتملة.");
      }

      const liveData = result as LiveMapData;

      setData(liveData);
      setLastUpdated(new Date().toISOString());
      setError("");
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر الاتصال بالخادم.",
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const response = await fetch(
          "/api/auth/admin/session",
          {
            method: "GET",
            credentials: "same-origin",
            cache: "no-store",
          },
        );

        const result = await response
          .json()
          .catch(() => null);

        if (!active) return;

        if (
          !response.ok ||
          !result?.success ||
          result.user?.role !== "ADMIN"
        ) {
          router.replace("/");
          return;
        }

        setAuthorized(true);
      } catch {
        if (active) {
          setError("تعذر التحقق من جلسة المدير.");
          setLoading(false);
        }
      } finally {
        if (active) setChecking(false);
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [router]);

  // تأجيل بدء تحميل البيانات خارج دورة تنفيذ useEffect المباشرة.
  useEffect(() => {
    if (!authorized) return;

    let active = true;
    let intervalId: number | undefined;

    const initialTimeout = window.setTimeout(() => {
      if (!active) return;

      void loadData();

      intervalId = window.setInterval(() => {
        if (active) void loadData();
      }, 15000);
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(initialTimeout);

      if (intervalId !== undefined) {
        window.clearInterval(intervalId);
      }
    };
  }, [authorized, loadData]);

  useEffect(() => {
    if (!menuOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!authorized || !MAP_TOKEN || !mapContainerRef.current) {
      return;
    }

    if (mapRef.current) return;

    mapboxgl.accessToken = MAP_TOKEN;

    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: "mapbox://styles/mapbox/streets-v12",
      center: [13.1913, 32.8872],
      zoom: 11,
      attributionControl: true,
      cooperativeGestures: true,
    });

    mapRef.current = map;

    map.addControl(
      new mapboxgl.NavigationControl({
        showCompass: true,
        showZoom: true,
        visualizePitch: false,
      }),
      "top-left",
    );

    map.addControl(
      new mapboxgl.ScaleControl({
        maxWidth: 110,
        unit: "metric",
      }),
      "bottom-left",
    );

    map.on("load", () => {
      setMapReady(true);
      setMapError("");

      window.setTimeout(() => {
        map.resize();
      }, 100);
    });

    map.on("error", (event) => {
      setMapError(
        event.error?.message ?? "تعذر تحميل الخريطة.",
      );
    });

    return () => {
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];

      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, [authorized]);

  const visibleDrivers = useMemo(() => {
    if (!data) return [];

    if (filter === "fresh") {
      return data.drivers.filter(
        (driver) =>
          driver.locationAvailable && driver.locationFresh,
      );
    }

    if (filter === "stale") {
      return data.drivers.filter(
        (driver) =>
          driver.locationAvailable && !driver.locationFresh,
      );
    }

    return data.drivers;
  }, [data, filter]);

  useEffect(() => {
    const map = mapRef.current;

    if (!map || !mapReady || !data) return;

    // تثبيت النوع غير الفارغ لاستخدامه داخل الدالة الداخلية.
    const activeMap: mapboxgl.Map = map;

    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = [];

    const bounds = new mapboxgl.LngLatBounds();
    let markerCount = 0;

    function addMarker(
      coordinates: Coordinates,
      element: HTMLElement,
      popupText: string,
    ) {
      const marker = new mapboxgl.Marker({
        element,
        anchor: "bottom",
      })
        .setLngLat([coordinates.lng, coordinates.lat])
        .setPopup(
          new mapboxgl.Popup({
            offset: 22,
            closeButton: false,
            maxWidth: "260px",
          }).setText(popupText),
        )
        .addTo(activeMap);

      markersRef.current.push(marker);
      bounds.extend([coordinates.lng, coordinates.lat]);
      markerCount++;
    }

    visibleDrivers.forEach((driver) => {
      if (!driver.location) return;

      const driverName =
        driver.user.fullName || driver.user.phone;

      const freshness = driver.locationFresh
        ? "موقع حديث"
        : "موقع قديم";

      const element = createMarkerElement(
        driver.locationFresh
          ? "live-map-marker driver-marker"
          : "live-map-marker driver-marker stale-marker",
        `السائق ${driverName} - ${freshness}`,
      );

      addMarker(
        driver.location,
        element,
        `السائق: ${driverName}\n${freshness}\n${formatAge(
          driver.locationAgeSeconds,
        )}`,
      );
    });

    data.rides.forEach((ride) => {
      const pickup = validCoordinates(
        ride.pickup.lat,
        ride.pickup.lng,
      );

      const dropoff = validCoordinates(
        ride.dropoff.lat,
        ride.dropoff.lng,
      );

      if (pickup) {
        const element = createMarkerElement(
          "live-map-marker pickup-marker",
          `نقطة انطلاق الرحلة ${ride.id}`,
        );

        addMarker(
          pickup,
          element,
          `نقطة الانطلاق\n${ride.pickup.address ?? "غير محدد"}\n${getRideStatus(ride.status)}`,
        );
      }

      if (dropoff) {
        const element = createMarkerElement(
          "live-map-marker dropoff-marker",
          `نقطة وصول الرحلة ${ride.id}`,
        );

        addMarker(
          dropoff,
          element,
          `نقطة الوصول\n${ride.dropoff.address ?? "غير محدد"}`,
        );
      }
    });

    if (markerCount > 0 && !hasFittedBoundsRef.current) {
      if (markerCount === 1) {
        map.setCenter(bounds.getCenter());
        map.setZoom(14);
      } else {
        map.fitBounds(bounds, {
          padding: {
            top: 90,
            right: 90,
            bottom: 90,
            left: 90,
          },
          maxZoom: 14,
          duration: 800,
        });
      }

      hasFittedBoundsRef.current = true;
    }
  }, [data, mapReady, visibleDrivers]);

  const selectedDriverData = useMemo(
    () =>
      data?.drivers.find(
        (driver) => driver.id === selectedDriver,
      ) ?? null,
    [data, selectedDriver],
  );

  const selectedRideData = useMemo(
    () =>
      data?.rides.find(
        (ride) => ride.id === selectedRide,
      ) ?? null,
    [data, selectedRide],
  );

  function focusDriver(driver: Driver) {
    setSelectedDriver(driver.id);
    setSelectedRide(null);

    if (driver.location && mapRef.current) {
      mapRef.current.flyTo({
        center: [
          driver.location.lng,
          driver.location.lat,
        ],
        zoom: 15,
        duration: 700,
      });
    }
  }

  function focusRide(ride: Ride) {
    setSelectedRide(ride.id);
    setSelectedDriver(null);

    const pickup = validCoordinates(
      ride.pickup.lat,
      ride.pickup.lng,
    );

    if (pickup && mapRef.current) {
      mapRef.current.flyTo({
        center: [pickup.lng, pickup.lat],
        zoom: 14,
        duration: 700,
      });
    }
  }

  if (checking) {
    return (
      <main className="map-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="map-center">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  return (
    <main className="live-map-page" dir="rtl">
      <button
        type="button"
        className={`map-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
        className={`map-sidebar ${menuOpen ? "sidebar-open" : ""}`}
        aria-hidden={!menuOpen}
      >
        <div className="map-sidebar-header">
          <div className="map-brand">
            <span className="map-brand-mark">م</span>
            <span>مشوار</span>
          </div>

          <button
            type="button"
            className="map-sidebar-close"
            onClick={() => setMenuOpen(false)}
            tabIndex={menuOpen ? 0 : -1}
            aria-label="إغلاق القائمة"
          >
            ×
          </button>
        </div>

        <nav className="map-navigation">
          <div className="map-nav-heading">التشغيل</div>
          <a href="/dashboard" tabIndex={menuOpen ? 0 : -1}>
            الرئيسية
          </a>
          <a
            href="/map"
            className="active"
            aria-current="page"
            tabIndex={menuOpen ? 0 : -1}
          >
            الخريطة المباشرة
          </a>
          <a href="/rides" tabIndex={menuOpen ? 0 : -1}>
            الرحلات
          </a>
          <a href="/cancelled" tabIndex={menuOpen ? 0 : -1}>
            الرحلات الملغاة
          </a>
          <a href="/support" tabIndex={menuOpen ? 0 : -1}>
            الدعم
          </a>

          <div className="map-nav-heading">
            الأشخاص والمركبات
          </div>
          <a
            href="/drivers/applications"
            tabIndex={menuOpen ? 0 : -1}
          >
            طلبات السائقين
          </a>
          <a href="/fleet" tabIndex={menuOpen ? 0 : -1}>
            المركبات والتقييم
          </a>
          <a href="/users" tabIndex={menuOpen ? 0 : -1}>
            المستخدمون
          </a>

          <div className="map-nav-heading">المال والنظام</div>
          <a href="/finance" tabIndex={menuOpen ? 0 : -1}>
            المالية
          </a>
          <a href="/analytics" tabIndex={menuOpen ? 0 : -1}>
            التقارير
          </a>
          <a href="/settings" tabIndex={menuOpen ? 0 : -1}>
            الإعدادات
          </a>
        </nav>
      </aside>

      <section className="map-main">
        <header className="map-topbar">
          <div className="map-topbar-leading">
            <button
              type="button"
              className="map-menu-toggle"
              aria-label="فتح القائمة"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((value) => !value)}
            >
              <span />
              <span />
              <span />
            </button>

            <div>
              <h1>الخريطة المباشرة</h1>
              <p>المراقبة التشغيلية للسائقين والرحلات</p>
            </div>
          </div>

          <div className="map-topbar-actions">
            <span className="map-connection">
              <i />
              {data ? "متصل بالخادم" : "في انتظار البيانات"}
            </span>

            <button
              type="button"
              className="map-refresh-button"
              onClick={() => void loadData()}
              disabled={loading}
            >
              {loading ? "جارٍ التحديث..." : "تحديث"}
            </button>
          </div>
        </header>

        {error && (
          <div className="map-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void loadData()}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {!MAP_TOKEN && (
          <div className="map-error" role="alert">
            مفتاح Mapbox غير متاح في نسخة الموقع الحالية.
            تأكد من إعداد NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN
            ثم أعد نشر المشروع.
          </div>
        )}

        <section className="map-statistics">
          <article className="map-stat-card">
            <span>السائقون المتصلون</span>
            <strong>
              {formatNumber(data?.summary.onlineDrivers ?? 0)}
            </strong>
            <small>سائق معتمد ومتصل</small>
          </article>

          <article className="map-stat-card">
            <span>مواقع حديثة</span>
            <strong className="fresh-value">
              {formatNumber(
                data?.summary.driversWithFreshLocations ?? 0,
              )}
            </strong>
            <small>آخر تحديث خلال 90 ثانية</small>
          </article>

          <article className="map-stat-card">
            <span>طلبات تنتظر سائقاً</span>
            <strong className="waiting-value">
              {formatNumber(data?.summary.waitingRides ?? 0)}
            </strong>
            <small>طلبات لم يتم قبولها</small>
          </article>

          <article className="map-stat-card">
            <span>رحلات جارية</span>
            <strong>
              {formatNumber(data?.summary.ridesInProgress ?? 0)}
            </strong>
            <small>رحلات قيد التنفيذ</small>
          </article>
        </section>

        <section className="map-workspace">
          <div className="map-canvas-panel">
            <div className="map-canvas-heading">
              <div>
                <h2>خريطة التشغيل</h2>
                <p>
                  عرض مواقع السائقين ونقاط الرحلات المتاحة
                </p>
              </div>

              <span className="map-update-label">
                {lastUpdated
                  ? `آخر تحديث ${new Date(lastUpdated).toLocaleTimeString("ar-LY")}`
                  : "في انتظار أول تحديث"}
              </span>
            </div>

            <div className="map-legend">
              <span>
                <i className="legend-driver" />
                سائق بموقع حديث
              </span>
              <span>
                <i className="legend-stale" />
                موقع قديم
              </span>
              <span>
                <i className="legend-pickup" />
                انطلاق
              </span>
              <span>
                <i className="legend-dropoff" />
                وصول
              </span>
            </div>

            <div className="map-canvas-wrap">
              <div
                ref={mapContainerRef}
                className="map-canvas"
                aria-label="خريطة مواقع السائقين والرحلات"
              />

              {!mapReady && MAP_TOKEN && (
                <div className="map-loading-overlay">
                  جارٍ تحميل الخريطة...
                </div>
              )}

              {mapError && (
                <div className="map-error-overlay">
                  تعذر تحميل خريطة Mapbox. تحقق من صلاحية المفتاح
                  وإعدادات النطاق المسموح به.
                </div>
              )}
            </div>

            <div className="map-canvas-footer">
              <span>
                يتم تحديث البيانات تلقائياً كل 15 ثانية
              </span>
              <span>
                لا يتم عرض مواقع غير متوفرة أو إحداثيات غير صالحة
              </span>
            </div>
          </div>

          <aside className="map-details-panel">
            <div className="details-heading">
              <div>
                <h2>مركز التشغيل</h2>
                <p>السائقون والرحلات النشطة</p>
              </div>

              <span className="details-count">
                {formatNumber(data?.drivers.length ?? 0)}
              </span>
            </div>

            <div className="map-filters">
              <button
                type="button"
                className={filter === "all" ? "selected" : ""}
                onClick={() => setFilter("all")}
              >
                الكل
              </button>
              <button
                type="button"
                className={filter === "fresh" ? "selected" : ""}
                onClick={() => setFilter("fresh")}
              >
                مواقع حديثة
              </button>
              <button
                type="button"
                className={filter === "stale" ? "selected" : ""}
                onClick={() => setFilter("stale")}
              >
                مواقع قديمة
              </button>
            </div>

            <div className="details-section-title">
              <h3>السائقون المتصلون</h3>
              <span>{formatNumber(visibleDrivers.length)}</span>
            </div>

            <div className="map-list">
              {visibleDrivers.map((driver) => (
                <button
                  type="button"
                  key={driver.id}
                  className={`map-list-item ${
                    selectedDriver === driver.id ? "item-selected" : ""
                  }`}
                  onClick={() => focusDriver(driver)}
                >
                  <span
                    className={
                      driver.locationFresh
                        ? "driver-status-dot fresh"
                        : driver.locationAvailable
                          ? "driver-status-dot stale"
                          : "driver-status-dot unavailable"
                    }
                  />

                  <span className="map-item-content">
                    <strong>
                      {driver.user.fullName || driver.user.phone}
                    </strong>
                    <small>{driver.user.phone}</small>
                    <small>
                      {driver.locationAvailable
                        ? formatAge(driver.locationAgeSeconds)
                        : "لا يوجد موقع متاح"}
                    </small>
                  </span>

                  <span className="map-item-arrow">‹</span>
                </button>
              ))}

              {visibleDrivers.length === 0 && (
                <div className="map-empty">
                  لا توجد سجلات مطابقة لهذا التصنيف.
                </div>
              )}
            </div>

            <div className="details-section-title rides-title">
              <h3>الرحلات النشطة</h3>
              <span>{formatNumber(data?.rides.length ?? 0)}</span>
            </div>

            <div className="map-list ride-list">
              {data?.rides.map((ride) => (
                <button
                  type="button"
                  key={ride.id}
                  className={`map-list-item ride-item ${
                    selectedRide === ride.id ? "item-selected" : ""
                  }`}
                  onClick={() => focusRide(ride)}
                >
                  <span className="ride-status-icon">↗</span>

                  <span className="map-item-content">
                    <strong>{getRideStatus(ride.status)}</strong>
                    <small>
                      {ride.rider.fullName || ride.rider.phone}
                    </small>
                    <small>
                      {formatCurrency(ride.estimatedFare)}
                    </small>
                  </span>

                  <span className="map-item-arrow">‹</span>
                </button>
              ))}

              {(!data || data.rides.length === 0) && (
                <div className="map-empty">
                  لا توجد رحلات نشطة حالياً.
                </div>
              )}
            </div>

            {selectedDriverData && (
              <div className="selection-details">
                <strong>تفاصيل السائق المحدد</strong>
                <span>
                  {selectedDriverData.user.fullName ||
                    selectedDriverData.user.phone}
                </span>
                <span>
                  إجمالي الرحلات:{" "}
                  {formatNumber(selectedDriverData.totalRides)}
                </span>
                <span>
                  التقييم: {selectedDriverData.ratingAvg}
                </span>
                <span>
                  حالة الموقع:{" "}
                  {selectedDriverData.locationFresh
                    ? "حديث"
                    : selectedDriverData.locationAvailable
                      ? "قديم"
                      : "غير متاح"}
                </span>
              </div>
            )}

            {selectedRideData && (
              <div className="selection-details">
                <strong>تفاصيل الرحلة المحددة</strong>
                <span>{getRideStatus(selectedRideData.status)}</span>
                <span>
                  الراكب:{" "}
                  {selectedRideData.rider.fullName ||
                    selectedRideData.rider.phone}
                </span>
                <span>
                  الانطلاق:{" "}
                  {selectedRideData.pickup.address || "غير محدد"}
                </span>
                <span>
                  الوصول:{" "}
                  {selectedRideData.dropoff.address || "غير محدد"}
                </span>
              </div>
            )}
          </aside>
        </section>

        <footer className="map-footer">
          MISHWAR OPERATIONS · LIVE MAP
        </footer>
      </section>

      <style jsx global>{`
        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .live-map-page {
          min-height: 100vh;
          min-height: 100dvh;
          background: #f3f7f7;
          color: #173448;
          direction: rtl;
        }

        .map-main {
          display: flex;
          flex-direction: column;
          gap: 17px;
          min-height: 100vh;
          min-height: 100dvh;
          padding: 20px clamp(12px, 2.5vw, 34px);
        }

        .map-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          flex-wrap: wrap;
          padding-bottom: 14px;
          border-bottom: 1px solid #e1eaea;
        }

        .map-topbar-leading,
        .map-topbar-actions {
          display: flex;
          align-items: center;
          gap: 13px;
        }

        .map-topbar-leading h1 {
          margin: 0;
          font-size: 23px;
          font-weight: 700;
        }

        .map-topbar-leading p {
          margin: 3px 0 0;
          color: #819198;
          font-size: 12px;
        }

        .map-menu-toggle {
          display: flex;
          width: 43px;
          height: 43px;
          flex-shrink: 0;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #dce8e6;
          border-radius: 12px;
          background: #fff;
          cursor: pointer;
        }

        .map-menu-toggle span {
          width: 19px;
          height: 2px;
          border-radius: 3px;
          background: #173448;
        }

        .map-connection {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 7px 11px;
          border-radius: 20px;
          background: #e1f3ef;
          color: #087f75;
          font-size: 12px;
          white-space: nowrap;
        }

        .map-connection i {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #0ea394;
        }

        .map-refresh-button {
          min-height: 37px;
          padding: 7px 14px;
          border: 1px solid #dce8e6;
          border-radius: 10px;
          background: #fff;
          color: #087f75;
          font-family: inherit;
          font-size: 12px;
          font-weight: 700;
        }

        .map-refresh-button:disabled {
          opacity: 0.6;
          cursor: wait;
        }

        .map-statistics {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 13px;
        }

        .map-stat-card {
          min-width: 0;
          padding: 14px 17px;
          border: 1px solid #e5eded;
          border-radius: 16px;
          background: #ffffffd9;
          box-shadow: 0 7px 22px #1734480a;
          backdrop-filter: blur(12px);
        }

        .map-stat-card span {
          display: block;
          color: #657781;
          font-size: 12px;
        }

        .map-stat-card strong {
          display: block;
          margin-top: 4px;
          color: #087f75;
          font-size: 29px;
          line-height: 1.5;
        }

        .map-stat-card strong.fresh-value {
          color: #15966f;
        }

        .map-stat-card strong.waiting-value {
          color: #b87919;
        }

        .map-stat-card small {
          color: #98a5aa;
          font-size: 10px;
        }

        .map-workspace {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 340px;
          gap: 15px;
          min-height: 610px;
          flex: 1;
        }

        .map-canvas-panel,
        .map-details-panel {
          min-width: 0;
          overflow: hidden;
          border: 1px solid #e5eded;
          border-radius: 18px;
          background: #fff;
          box-shadow: 0 8px 26px #1734480b;
        }

        .map-canvas-panel {
          display: flex;
          flex-direction: column;
          min-height: 610px;
        }

        .map-canvas-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 16px 18px 10px;
        }

        .map-canvas-heading h2,
        .details-heading h2 {
          margin: 0;
          font-size: 16px;
          font-weight: 700;
        }

        .map-canvas-heading p,
        .details-heading p {
          margin: 4px 0 0;
          color: #89979d;
          font-size: 11px;
        }

        .map-update-label {
          color: #819198;
          font-size: 10px;
          white-space: nowrap;
        }

        .map-legend {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 13px;
          padding: 5px 18px 12px;
          color: #6d7e85;
          font-size: 10px;
        }

        .map-legend span {
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }

        .map-legend i {
          display: inline-block;
          width: 9px;
          height: 9px;
          border-radius: 50%;
        }

        .legend-driver {
          background: #087f75;
        }

        .legend-stale {
          background: #b4a16b;
        }

        .legend-pickup {
          background: #15966f;
        }

        .legend-dropoff {
          background: #d65b55;
        }

        .map-canvas-wrap {
          position: relative;
          flex: 1;
          min-height: 470px;
          overflow: hidden;
          background: #e9f0ef;
        }

        .map-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
        }

        .map-loading-overlay,
        .map-error-overlay {
          position: absolute;
          z-index: 5;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 25px;
          background: #f3f7f7ef;
          color: #526b72;
          font-size: 13px;
          text-align: center;
        }

        .map-error-overlay {
          background: #fff4f2ee;
          color: #9b1c12;
        }

        .map-canvas-footer {
          display: flex;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          padding: 10px 15px;
          border-top: 1px solid #edf1f1;
          color: #8b999f;
          font-size: 10px;
        }

        .map-details-panel {
          display: flex;
          flex-direction: column;
          min-height: 610px;
          max-height: 790px;
          padding: 15px;
        }

        .details-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .details-count {
          display: grid;
          width: 34px;
          height: 34px;
          place-items: center;
          border-radius: 10px;
          background: #e6f4f1;
          color: #087f75;
          font-size: 13px;
          font-weight: 700;
        }

        .map-filters {
          display: flex;
          gap: 5px;
          margin-top: 14px;
          padding: 4px;
          border-radius: 10px;
          background: #f3f7f7;
        }

        .map-filters button {
          flex: 1;
          min-width: 0;
          padding: 8px 3px;
          border: 0;
          border-radius: 8px;
          background: transparent;
          color: #6d7e85;
          font-family: inherit;
          font-size: 10px;
          cursor: pointer;
        }

        .map-filters button.selected {
          background: #fff;
          color: #087f75;
          font-weight: 700;
          box-shadow: 0 2px 8px #17344810;
        }

        .details-section-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin: 16px 0 8px;
        }

        .details-section-title h3 {
          margin: 0;
          color: #334c58;
          font-size: 12px;
        }

        .details-section-title span {
          color: #087f75;
          font-size: 11px;
          font-weight: 700;
        }

        .map-list {
          display: flex;
          flex-direction: column;
          gap: 5px;
          max-height: 235px;
          overflow-y: auto;
          overscroll-behavior: contain;
        }

        .map-list-item {
          display: flex;
          width: 100%;
          align-items: center;
          gap: 9px;
          padding: 10px 8px;
          border: 1px solid transparent;
          border-radius: 11px;
          background: #f8fafa;
          color: #173448;
          text-align: right;
          cursor: pointer;
          transition: background 0.18s, border-color 0.18s;
        }

        .map-list-item:hover,
        .map-list-item.item-selected {
          border-color: #b8ded8;
          background: #eff8f6;
        }

        .driver-status-dot {
          width: 9px;
          height: 9px;
          flex-shrink: 0;
          border-radius: 50%;
        }

        .driver-status-dot.fresh {
          background: #15966f;
          box-shadow: 0 0 0 3px #15966f18;
        }

        .driver-status-dot.stale {
          background: #b4a16b;
        }

        .driver-status-dot.unavailable {
          background: #b9c3c5;
        }

        .map-item-content {
          display: flex;
          flex: 1;
          flex-direction: column;
          min-width: 0;
          gap: 2px;
        }

        .map-item-content strong {
          overflow: hidden;
          color: #28434f;
          font-size: 11px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .map-item-content small {
          overflow: hidden;
          color: #89979d;
          font-size: 10px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .map-item-arrow {
          color: #9aabad;
          font-size: 20px;
        }

        .rides-title {
          padding-top: 11px;
          border-top: 1px solid #edf1f1;
        }

        .ride-list {
          max-height: 190px;
        }

        .ride-status-icon {
          display: grid;
          width: 29px;
          height: 29px;
          flex-shrink: 0;
          place-items: center;
          border-radius: 9px;
          background: #e6f4f1;
          color: #087f75;
        }

        .map-empty {
          padding: 20px 10px;
          color: #9aa6aa;
          font-size: 11px;
          text-align: center;
        }

        .selection-details {
          display: flex;
          flex-direction: column;
          gap: 6px;
          margin-top: 12px;
          padding: 12px;
          border: 1px solid #dcece8;
          border-radius: 12px;
          background: #f2f9f7;
          color: #587078;
          font-size: 10px;
        }

        .selection-details strong {
          margin-bottom: 2px;
          color: #087f75;
          font-size: 11px;
        }

        .map-sidebar {
          position: fixed;
          z-index: 1002;
          top: 0;
          right: 0;
          display: flex;
          width: min(310px, 86vw);
          height: 100vh;
          height: 100dvh;
          flex-direction: column;
          padding: 22px 16px;
          overflow-y: auto;
          background: linear-gradient(180deg, #14364a, #0d2433);
          color: #fff;
          box-shadow: -18px 0 55px #071c2b35;
          transform: translateX(110%);
          visibility: hidden;
          transition:
            transform 0.28s ease,
            visibility 0.28s;
        }

        .map-sidebar.sidebar-open {
          transform: translateX(0);
          visibility: visible;
        }

        .map-backdrop {
          position: fixed;
          z-index: 1001;
          inset: 0;
          width: 100%;
          height: 100%;
          padding: 0;
          border: 0;
          background: #071c2b80;
          opacity: 0;
          visibility: hidden;
          cursor: default;
          transition: opacity 0.25s, visibility 0.25s;
        }

        .map-backdrop.visible {
          opacity: 1;
          visibility: visible;
        }

        .map-sidebar-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 20px;
          border-bottom: 1px solid #ffffff20;
        }

        .map-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #fff;
          font-size: 21px;
          font-weight: 700;
        }

        .map-brand-mark {
          display: grid;
          width: 38px;
          height: 38px;
          place-items: center;
          border-radius: 12px;
          background: #0ea394;
          color: #fff;
        }

        .map-sidebar-close {
          width: 36px;
          height: 36px;
          border: 1px solid #ffffff30;
          border-radius: 10px;
          background: #ffffff10;
          color: #fff;
          font-size: 24px;
        }

        .map-navigation {
          display: flex;
          flex-direction: column;
          gap: 4px;
          margin-top: 12px;
        }

        .map-nav-heading {
          margin-top: 12px;
          padding: 8px 12px 4px;
          color: #8fb3b8;
          font-size: 11px;
        }

        .map-navigation a {
          padding: 10px 12px;
          border-radius: 10px;
          color: #fff;
          font-size: 13px;
          text-decoration: none;
        }

        .map-navigation a:hover {
          background: #ffffff14;
        }

        .map-navigation a.active {
          background: #087f75;
          font-weight: 700;
          box-shadow: inset -3px 0 0 #6ee7d8;
        }

        .map-error {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 14px;
          border: 1px solid #f2c9c5;
          border-radius: 11px;
          background: #fff4f2;
          color: #9b1c12;
          font-size: 12px;
        }

        .map-error button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-family: inherit;
          font-weight: 700;
        }

        .map-footer {
          padding-top: 8px;
          color: #9aa6ad;
          font-size: 9px;
          letter-spacing: 1px;
          text-align: center;
          direction: ltr;
        }

        .map-center {
          display: flex;
          min-height: 100vh;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .live-map-marker {
          display: grid;
          width: 28px;
          height: 28px;
          place-items: center;
          border: 2px solid #fff;
          border-radius: 50% 50% 50% 5px;
          box-shadow: 0 3px 10px #102a4335;
          transform: rotate(-45deg);
          cursor: pointer;
        }

        .live-map-marker span {
          color: #fff;
          font-family: Arial, sans-serif;
          font-size: 11px;
          font-weight: 700;
          transform: rotate(45deg);
        }

        .driver-marker {
          background: #087f75;
        }

        .driver-marker.stale-marker {
          background: #b4a16b;
        }

        .pickup-marker {
          background: #15966f;
        }

        .dropoff-marker {
          background: #d65b55;
        }

        .mapboxgl-popup-content {
          border-radius: 10px;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
          font-size: 12px;
          line-height: 1.8;
          text-align: right;
          white-space: pre-line;
        }

        @media (max-width: 1050px) {
          .map-workspace {
            grid-template-columns: minmax(0, 1fr) 300px;
          }
        }

        @media (max-width: 850px) {
          .map-workspace {
            grid-template-columns: 1fr;
          }

          .map-details-panel {
            max-height: none;
            min-height: 400px;
          }

          .map-canvas-panel {
            min-height: 520px;
          }

          .map-canvas-wrap {
            min-height: 390px;
          }

          .map-statistics {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 520px) {
          .map-main {
            gap: 12px;
            padding: 12px 10px 18px;
          }

          .map-topbar {
            align-items: flex-start;
          }

          .map-topbar-leading h1 {
            font-size: 18px;
          }

          .map-topbar-leading p {
            font-size: 10px;
          }

          .map-topbar-actions {
            width: 100%;
            justify-content: space-between;
          }

          .map-statistics {
            gap: 8px;
          }

          .map-stat-card {
            padding: 11px;
            border-radius: 13px;
          }

          .map-stat-card strong {
            font-size: 24px;
          }

          .map-canvas-panel {
            min-height: 460px;
            border-radius: 14px;
          }

          .map-canvas-wrap {
            min-height: 340px;
          }

          .map-canvas-heading {
            align-items: flex-start;
            flex-direction: column;
            padding: 13px;
          }

          .map-legend {
            gap: 9px;
            padding-inline: 13px;
          }

          .map-canvas-footer {
            flex-direction: column;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          *,
          *::before,
          *::after {
            transition-duration: 0.01ms !important;
          }
        }
      `}</style>
    </main>
  );
}
