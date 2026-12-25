
"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface RecentRide {
  id: string;
  status: string;
  rider: {
    fullName: string | null;
    phone: string;
  };
  driver: {
    fullName: string | null;
    phone: string;
  } | null;
  fare: string;
  requestedAt: string;
}

interface WeeklyRide {
  date: string;
  label: string;
  count: number;
}

interface DashboardOverview {
  generatedAt: string;
  users: {
    total: number;
    active: number;
    suspended: number;
  };
  drivers: {
    total: number;
    approved: number;
    pending: number;
    rejected: number;
    suspended: number;
    online: number;
    pendingApplications: number;
    pendingVehicleChanges: number;
  };
  rides: {
    total: number;
    active: number;
    waitingForDriver: number;
    completed: number;
    cancelled: number;
    cancelledByRider: number;
    cancelledByDriver: number;
    withoutDrivers: number;
  };
  recentRides: RecentRide[];
  attention: {
    pendingDriverApplications: number;
    pendingVehicleChanges: number;
    ridesWithoutDrivers: number;
  };
  weeklyRides: WeeklyRide[];
  payments: {
    paidCount: number;
    paidAmount: string;
    pendingCount: number;
    failedCount: number;
  };
  finance: {
    driverWalletBalances: string;
    outstandingCommissions: string;
    reservedCommissions: string;
  };
}

const navigation = [
  {
    title: "التشغيل",
    items: [
      { label: "الرئيسية", href: "/dashboard", active: true },
      { label: "الخريطة المباشرة", href: "/map" },
      { label: "الرحلات", href: "/rides" },
      { label: "الرحلات الملغاة", href: "/cancelled" },
      { label: "الدعم", href: "/support" },
      { label: "المفقودات والنقد", href: "/operations" },
    ],
  },
  {
    title: "الأشخاص والمركبات",
    items: [
      { label: "طلبات السائقين", href: "/drivers/applications" },
      { label: "المركبات والتقييم", href: "/fleet" },
      { label: "المستخدمين", href: "/users" },
    ],
  },
  {
    title: "المال والنمو",
    items: [
      { label: "المالية", href: "/finance" },
      { label: "التقارير", href: "/analytics" },
      { label: "العروض والحوافز", href: "/marketing" },
      { label: "الإشعارات", href: "/notifications" },
    ],
  },
  {
    title: "النظام",
    items: [
      { label: "المناطق والذروة", href: "/zones" },
      { label: "الأمان", href: "/security" },
      { label: "النظام والمحتوى", href: "/system" },
      { label: "الإعدادات", href: "/settings" },
    ],
  },
];

const numberFormat = new Intl.NumberFormat("ar-LY");

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function formatCurrency(value: string): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

function getRideStatus(status: string) {
  const statuses: Record<
    string,
    { label: string; className: string }
  > = {
    REQUESTED: {
      label: "بانتظار سائق",
      className: "status-waiting",
    },
    ACCEPTED: {
      label: "تم القبول",
      className: "status-active",
    },
    DRIVER_ARRIVED: {
      label: "السائق وصل",
      className: "status-active",
    },
    IN_PROGRESS: {
      label: "جارية",
      className: "status-active",
    },
    COMPLETED: {
      label: "مكتملة",
      className: "status-completed",
    },
    CANCELLED_BY_RIDER: {
      label: "ملغاة",
      className: "status-cancelled",
    },
    CANCELLED_BY_DRIVER: {
      label: "ملغاة",
      className: "status-cancelled",
    },
    NO_DRIVERS_FOUND: {
      label: "بلا سائقين",
      className: "status-cancelled",
    },
  };

  return (
    statuses[status] ?? {
      label: status,
      className: "status-neutral",
    }
  );
}

function isDashboardOverview(
  value: unknown,
): value is DashboardOverview {
  if (
    typeof value !== "object" ||
    value === null
  ) {
    return false;
  }

  const data = value as Record<string, unknown>;

  return (
    typeof data.generatedAt === "string" &&
    typeof data.users === "object" &&
    data.users !== null &&
    typeof data.drivers === "object" &&
    data.drivers !== null &&
    typeof data.rides === "object" &&
    data.rides !== null &&
    Array.isArray(data.recentRides) &&
    Array.isArray(data.weeklyRides) &&
    typeof data.attention === "object" &&
    data.attention !== null &&
    typeof data.payments === "object" &&
    data.payments !== null &&
    typeof data.finance === "object" &&
    data.finance !== null
  );
}

export default function AdminDashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [overview, setOverview] =
    useState<DashboardOverview | null>(null);

  const [checking, setChecking] = useState(true);
  const [dashboardLoading, setDashboardLoading] =
    useState(false);

  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setDashboardLoading(true);
    setError("");

    try {
      const response = await fetch(
        "/api/admin/dashboard/overview",
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        },
      );

      const data: unknown = await response
        .json()
        .catch(() => null);

      if (response.status === 401) {
        router.replace("/");
        return;
      }

      if (!response.ok) {
        const message =
          typeof data === "object" &&
          data !== null &&
          "message" in data &&
          typeof data.message === "string"
            ? data.message
            : "تعذر تحميل بيانات لوحة الإدارة.";

        throw new Error(message);
      }

      if (!isDashboardOverview(data)) {
        throw new Error(
          "استجابة بيانات لوحة الإدارة غير مكتملة.",
        );
      }

      setOverview(data);
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر الاتصال بالخادم.",
      );
    } finally {
      setDashboardLoading(false);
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

        const data = await response
          .json()
          .catch(() => null);

        if (!active) {
          return;
        }

        if (
          !response.ok ||
          !data?.success ||
          data.user?.role !== "ADMIN"
        ) {
          router.replace("/");
          return;
        }

        setUser(data.user);
        await loadDashboard();
      } catch {
        if (active) {
          setError(
            "تعذر الاتصال بالخادم للتحقق من الجلسة.",
          );
        }
      } finally {
        if (active) {
          setChecking(false);
        }
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [router, loadDashboard]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const filteredRides = useMemo(() => {
    if (!overview) {
      return [];
    }

    const query = search.trim().toLowerCase();

    if (!query) {
      return overview.recentRides;
    }

    return overview.recentRides.filter((ride) => {
      const searchable = [
        ride.id,
        ride.status,
        ride.rider.fullName ?? "",
        ride.rider.phone,
        ride.driver?.fullName ?? "",
        ride.driver?.phone ?? "",
      ]
        .join(" ")
        .toLowerCase();

      return searchable.includes(query);
    });
  }, [overview, search]);

  async function logout() {
    setLoggingOut(true);
    setError("");

    try {
      const response = await fetch(
        "/api/auth/admin/logout",
        {
          method: "POST",
          credentials: "same-origin",
        },
      );

      if (!response.ok) {
        throw new Error("تعذر تسجيل الخروج.");
      }

      router.replace("/");
    } catch {
      setError("تعذر تسجيل الخروج. حاول مرة أخرى.");
      setLoggingOut(false);
    }
  }

  if (checking) {
    return (
      <main className="dashboard-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="dashboard-center">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  const pendingReviews = overview
    ? overview.attention.pendingDriverApplications +
      overview.attention.pendingVehicleChanges
    : 0;

  const weeklyMaximum = overview
    ? Math.max(
        1,
        ...overview.weeklyRides.map((day) => day.count),
      )
    : 1;

  return (
    <div className="dashboard-shell" dir="rtl">
      <button
        type="button"
        className={`menu-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
        id="admin-navigation"
        className={`dashboard-sidebar ${menuOpen ? "sidebar-open" : ""}`}
        aria-hidden={!menuOpen}
      >
        <div className="sidebar-header">
          <a
            href="/dashboard"
            className="sidebar-brand"
            onClick={() => setMenuOpen(false)}
            tabIndex={menuOpen ? 0 : -1}
          >
            <span className="brand-mark">م</span>
            <span>مشوار</span>
          </a>

          <button
            type="button"
            className="sidebar-close"
            aria-label="إغلاق القائمة"
            onClick={() => setMenuOpen(false)}
            tabIndex={menuOpen ? 0 : -1}
          >
            ×
          </button>
        </div>

        <nav className="sidebar-navigation">
          {navigation.map((section) => (
            <div
              className="navigation-section"
              key={section.title}
            >
              <div className="navigation-heading">
                {section.title}
              </div>

              {section.items.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className={
                    item.active
                      ? "navigation-link active"
                      : "navigation-link"
                  }
                  aria-current={
                    item.active ? "page" : undefined
                  }
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => setMenuOpen(false)}
                >
                  {item.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <main className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="topbar-leading">
            <button
              type="button"
              className="menu-toggle"
              aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
              aria-expanded={menuOpen}
              aria-controls="admin-navigation"
              onClick={() => setMenuOpen((current) => !current)}
            >
              <span />
              <span />
              <span />
            </button>

            <div className="topbar-brand">
              <span className="brand-mark">م</span>
              <span>مشوار</span>
            </div>

            <input
              className="global-search"
              type="search"
              aria-label="بحث عام"
              placeholder="ابحث عن رحلة أو سائق أو هاتف"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <div className="topbar-user">
            <span
              className={
                overview
                  ? "system-status connected"
                  : "system-status"
              }
            >
              {overview ? "متصل" : "غير متصل"}
            </span>

            <span className="admin-avatar">م</span>

            <span className="admin-name">
              {user.fullName || user.phone}
            </span>

            <button
              type="button"
              className="logout-button"
              onClick={logout}
              disabled={loggingOut}
            >
              {loggingOut
                ? "جارٍ الخروج..."
                : "تسجيل الخروج"}
            </button>
          </div>
        </header>

        <div className="dashboard-heading">
          <div>
            <h1>الرئيسية</h1>
          </div>

          <button
            type="button"
            className="refresh-button"
            onClick={() => void loadDashboard()}
            disabled={dashboardLoading}
          >
            {dashboardLoading
              ? "جارٍ التحديث..."
              : "تحديث البيانات"}
          </button>
        </div>

        {error && (
          <div className="dashboard-error" role="alert">
            <span>{error}</span>

            <button
              type="button"
              onClick={() => void loadDashboard()}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {!overview && dashboardLoading && (
          <div className="dashboard-loading">
            جارٍ تحميل بيانات لوحة الإدارة...
          </div>
        )}

        {overview && (
          <>
            <section className="statistics-grid">
              <article className="stat-card">
                <div className="stat-label">رحلات جارية</div>
                <div className="stat-value">
                  {formatNumber(overview.rides.active)}
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-label">بانتظار سائق</div>
                <div className="stat-value">
                  {formatNumber(overview.rides.waitingForDriver)}
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-label">سائقين متصلين</div>
                <div className="stat-value">
                  {formatNumber(overview.drivers.online)}
                </div>
              </article>

              <article className="stat-card">
                <div className="stat-label">طلبات للمراجعة</div>
                <div className="stat-value">
                  {formatNumber(pendingReviews)}
                </div>
              </article>
            </section>

            <section className="dashboard-content-grid">
              <article className="dashboard-panel recent-panel">
                <div className="panel-heading">
                  <h2>أحدث الرحلات</h2>
                  <a href="/rides" className="panel-link">
                    عرض الكل
                  </a>
                </div>

                <div className="table-wrapper">
                  <table className="rides-table">
                    <thead>
                      <tr>
                        <th>الرحلة</th>
                        <th>الحالة</th>
                        <th>الراكب</th>
                        <th>السائق</th>
                        <th>السعر</th>
                      </tr>
                    </thead>

                    <tbody>
                      {filteredRides.map((ride) => {
                        const status = getRideStatus(ride.status);

                        return (
                          <tr key={ride.id}>
                            <td className="ride-id">
                              {ride.id.slice(0, 8)}
                            </td>

                            <td>
                              <span
                                className={`status-badge ${status.className}`}
                              >
                                {status.label}
                              </span>
                            </td>

                            <td>
                              <div className="person-cell">
                                <strong>
                                  {ride.rider.fullName || "بدون اسم"}
                                </strong>
                                <small>{ride.rider.phone}</small>
                              </div>
                            </td>

                            <td>
                              {ride.driver ? (
                                <div className="person-cell">
                                  <strong>
                                    {ride.driver.fullName || "بدون اسم"}
                                  </strong>
                                  <small>{ride.driver.phone}</small>
                                </div>
                              ) : (
                                <span className="empty-value">—</span>
                              )}
                            </td>

                            <td className="fare-cell">
                              {formatCurrency(ride.fare)}
                            </td>
                          </tr>
                        );
                      })}

                      {filteredRides.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="empty-table"
                          >
                            {search
                              ? "لا توجد رحلات مطابقة للبحث."
                              : "لا توجد رحلات لعرضها حالياً."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </article>

              <article className="dashboard-panel attention-panel">
                <div className="panel-heading">
                  <h2>تحتاج تدخلك</h2>
                </div>

                <a
                  href="/drivers/applications"
                  className="attention-row"
                >
                  <span>طلبات انضمام سائقين</span>
                  <strong>
                    {formatNumber(
                      overview.attention.pendingDriverApplications,
                    )}
                  </strong>
                </a>

                <a href="/fleet" className="attention-row">
                  <span>طلبات تغيير مركبة</span>
                  <strong>
                    {formatNumber(
                      overview.attention.pendingVehicleChanges,
                    )}
                  </strong>
                </a>

                <a href="/rides" className="attention-row">
                  <span>رحلات بلا سائق</span>
                  <strong>
                    {formatNumber(
                      overview.attention.ridesWithoutDrivers,
                    )}
                  </strong>
                </a>
              </article>
            </section>

            <section className="dashboard-panel weekly-panel">
              <div className="panel-heading">
                <h2>الرحلات خلال الأسبوع</h2>
                <span className="chart-caption">آخر 7 أيام</span>
              </div>

              <div
                className="weekly-chart"
                aria-label="عدد الرحلات خلال آخر سبعة أيام"
              >
                {overview.weeklyRides.map((day) => {
                  const height = Math.max(
                    4,
                    (day.count / weeklyMaximum) * 120,
                  );

                  return (
                    <div
                      className="chart-column"
                      key={day.date}
                      title={`${day.label}: ${day.count}`}
                    >
                      <strong className="chart-count">
                        {formatNumber(day.count)}
                      </strong>

                      <div className="chart-bar-area">
                        <div
                          className="chart-bar"
                          style={{ height: `${height}px` }}
                        />
                      </div>

                      <span className="chart-label">
                        {day.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        <footer className="dashboard-footer">
          MISHWAR ADMINISTRATION
        </footer>
      </main>

      <style jsx global>{`
        @import url("https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;700&display=swap");

        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .dashboard-shell {
          position: relative;
          display: flex;
          width: 100%;
          min-height: 100vh;
          min-height: 100dvh;
          overflow-x: clip;
          background: #f3f7f7;
          color: #173448;
          direction: rtl;
        }

        .dashboard-main {
          display: flex;
          flex: 1 1 100%;
          flex-direction: column;
          gap: 20px;
          width: 100%;
          min-width: 0;
          min-height: 100vh;
          min-height: 100dvh;
          padding: 24px clamp(14px, 3vw, 42px);
        }

        .dashboard-sidebar {
          position: fixed;
          z-index: 1002;
          top: 0;
          right: 0;
          display: flex;
          flex-direction: column;
          width: min(310px, 86vw);
          height: 100vh;
          height: 100dvh;
          padding: 22px 16px;
          overflow-y: auto;
          overscroll-behavior: contain;
          background: linear-gradient(180deg, #14364a, #0d2433);
          color: #fff;
          box-shadow: -18px 0 55px #071c2b35;
          transform: translateX(110%);
          visibility: hidden;
          transition:
            transform 0.28s cubic-bezier(0.2, 0.75, 0.25, 1),
            visibility 0.28s;
        }

        .dashboard-sidebar.sidebar-open {
          transform: translateX(0);
          visibility: visible;
        }

        .menu-backdrop {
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
          transition:
            opacity 0.25s ease,
            visibility 0.25s ease;
        }

        .menu-backdrop.visible {
          opacity: 1;
          visibility: visible;
        }

        .sidebar-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 20px;
          border-bottom: 1px solid #ffffff20;
        }

        .sidebar-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #fff;
          font-size: 21px;
          font-weight: 700;
          text-decoration: none;
        }

        .brand-mark {
          display: grid;
          width: 38px;
          height: 38px;
          flex-shrink: 0;
          place-items: center;
          border-radius: 12px;
          background: #0ea394;
          color: #fff;
          font-size: 21px;
          font-weight: 700;
        }

        .sidebar-close {
          display: grid;
          width: 36px;
          height: 36px;
          place-items: center;
          border: 1px solid #ffffff30;
          border-radius: 10px;
          background: #ffffff10;
          color: #fff;
          font-size: 25px;
          line-height: 1;
        }

        .sidebar-navigation {
          margin-top: 12px;
        }

        .navigation-section {
          margin-bottom: 12px;
        }

        .navigation-heading {
          padding: 12px 12px 5px;
          color: #8fb3b8;
          font-size: 12px;
        }

        .navigation-link {
          display: block;
          margin-bottom: 3px;
          padding: 10px 12px;
          border-radius: 10px;
          color: #fff;
          font-size: 14px;
          line-height: 1.7;
          text-decoration: none;
          transition:
            background 0.18s ease,
            color 0.18s ease;
        }

        .navigation-link:hover {
          background: #ffffff14;
          color: #fff;
        }

        .navigation-link.active {
          background: #087f75;
          color: #fff;
          font-weight: 700;
          box-shadow: inset -3px 0 0 #6ee7d8;
        }

        .dashboard-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
          padding-bottom: 16px;
          border-bottom: 1px solid #e1eaea;
        }

        .topbar-leading {
          display: flex;
          flex: 1 1 440px;
          align-items: center;
          gap: 14px;
          min-width: 0;
        }

        .menu-toggle {
          display: flex;
          flex: 0 0 44px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          width: 44px;
          height: 44px;
          padding: 10px;
          border: 1px solid #dce8e6;
          border-radius: 13px;
          background: #ffffffd9;
          box-shadow: 0 5px 16px #1734480b;
          cursor: pointer;
          transition:
            background 0.2s ease,
            border-color 0.2s ease,
            transform 0.2s ease;
        }

        .menu-toggle:hover {
          border-color: #0ea394;
          background: #eff9f7;
          transform: translateY(-1px);
        }

        .menu-toggle span {
          display: block;
          width: 19px;
          height: 2px;
          border-radius: 4px;
          background: #173448;
        }

        .topbar-brand {
          display: flex;
          flex: 0 0 auto;
          align-items: center;
          gap: 8px;
          color: #173448;
          font-size: 17px;
          font-weight: 700;
          white-space: nowrap;
        }

        .topbar-brand .brand-mark {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          font-size: 18px;
        }

        .global-search {
          flex: 1 1 260px;
          width: 100%;
          min-width: 0;
          height: 42px;
          padding: 9px 14px;
          border: 1px solid #dbe5e4;
          border-radius: 12px;
          outline: none;
          background: #ffffffd9;
          color: #173448;
          font-family: inherit;
          font-size: 14px;
          transition:
            border-color 0.2s ease,
            box-shadow 0.2s ease;
        }

        .global-search:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea3941a;
        }

        .global-search::placeholder {
          color: #84939a;
        }

        .topbar-user {
          display: flex;
          align-items: center;
          gap: 11px;
          font-size: 14px;
        }

        .system-status {
          padding: 5px 12px;
          border-radius: 99px;
          background: #fce9e7;
          color: #9b1c12;
          font-size: 12px;
          white-space: nowrap;
        }

        .system-status.connected {
          background: #dff1ef;
          color: #075e57;
        }

        .admin-avatar {
          display: grid;
          width: 36px;
          height: 36px;
          flex-shrink: 0;
          place-items: center;
          border-radius: 50%;
          background: #173448;
          color: #fff;
          font-weight: 700;
        }

        .admin-name {
          max-width: 150px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .logout-button {
          min-height: 36px;
          padding: 7px 11px;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          background: #fff;
          color: #173448;
          font-size: 12px;
          font-family: inherit;
        }

        .logout-button:hover {
          background: #f5f8f8;
        }

        .logout-button:disabled {
          cursor: not-allowed;
          opacity: 0.6;
        }

        .dashboard-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .dashboard-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 26px;
          font-weight: 700;
          letter-spacing: 0;
        }

        .refresh-button {
          min-height: 38px;
          padding: 7px 14px;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          background: #fff;
          color: #087f75;
          font-family: inherit;
          font-size: 13px;
          font-weight: 700;
        }

        .refresh-button:hover {
          background: #f0f8f7;
        }

        .refresh-button:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .statistics-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 16px;
        }

        .stat-card {
          min-width: 0;
          padding: 18px;
          border: 1px solid #e6eded;
          border-radius: 18px;
          background: #ffffffd9;
          box-shadow:
            0 1px 2px #1734480a,
            0 8px 24px #1734480f;
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
        }

        .stat-label {
          color: #5b6b76;
          font-size: 14px;
        }

        .stat-value {
          margin-top: 5px;
          color: #087f75;
          font-size: 34px;
          font-weight: 700;
          line-height: 1.4;
          overflow-wrap: anywhere;
        }

        .dashboard-content-grid {
          display: grid;
          grid-template-columns:
            minmax(0, 3fr)
            minmax(240px, 1fr);
          gap: 16px;
          align-items: stretch;
        }

        .dashboard-panel {
          min-width: 0;
          padding: 18px;
          border: 1px solid #e6eded;
          border-radius: 18px;
          background: #ffffffd9;
          box-shadow:
            0 1px 2px #1734480a,
            0 8px 24px #1734480f;
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
        }

        .panel-heading {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          margin-bottom: 14px;
        }

        .panel-heading h2 {
          margin: 0;
          color: #0f2a3b;
          font-size: 18px;
          font-weight: 700;
        }

        .panel-link {
          color: #087f75;
          font-size: 13px;
          font-weight: 700;
          text-decoration: none;
        }

        .panel-link:hover {
          color: #075e57;
        }

        .table-wrapper {
          width: 100%;
          overflow-x: auto;
          border-radius: 10px;
        }

        .rides-table {
          width: 100%;
          min-width: 620px;
          border-collapse: collapse;
          text-align: right;
          font-size: 13px;
        }

        .rides-table th {
          padding: 10px 8px;
          background: #f3f7f7;
          color: #5b6b76;
          font-size: 12.5px;
          font-weight: 700;
          white-space: nowrap;
        }

        .rides-table td {
          padding: 13px 8px;
          border-top: 1px solid #e8eeee;
          color: #34495a;
          vertical-align: middle;
        }

        .rides-table tbody tr:hover td {
          background: #f8fbfb;
        }

        .ride-id {
          direction: ltr;
          text-align: right;
          font-weight: 700;
        }

        .person-cell {
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 100px;
        }

        .person-cell strong {
          color: #173448;
          font-size: 12.5px;
          font-weight: 700;
        }

        .person-cell small {
          color: #829098;
          font-size: 11px;
          direction: ltr;
          text-align: right;
        }

        .fare-cell {
          color: #087f75 !important;
          font-weight: 700;
          white-space: nowrap;
        }

        .status-badge {
          display: inline-block;
          padding: 3px 10px;
          border-radius: 99px;
          font-size: 12px;
          white-space: nowrap;
        }

        .status-active {
          background: #dff1ef;
          color: #075e57;
        }

        .status-waiting {
          background: #fdf0d5;
          color: #7a4b00;
        }

        .status-completed {
          background: #e8eeee;
          color: #34495a;
        }

        .status-cancelled {
          background: #fde8e6;
          color: #9b1c12;
        }

        .status-neutral {
          background: #edf1f3;
          color: #52616a;
        }

        .empty-value {
          color: #a0aeb4;
        }

        .empty-table {
          padding: 30px 12px !important;
          color: #829098 !important;
          text-align: center;
        }

        .attention-panel {
          display: flex;
          flex-direction: column;
        }

        .attention-panel .panel-heading {
          margin-bottom: 8px;
        }

        .attention-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding: 15px 2px;
          border-bottom: 1px solid #edf1f1;
          color: #52616a;
          font-size: 13px;
          text-decoration: none;
        }

        .attention-row:last-child {
          border-bottom: 0;
        }

        .attention-row:hover {
          color: #087f75;
        }

        .attention-row strong {
          display: grid;
          min-width: 32px;
          min-height: 28px;
          place-items: center;
          padding: 3px 7px;
          border-radius: 8px;
          background: #f3f7f7;
          color: #087f75;
          font-size: 14px;
        }

        .weekly-panel {
          width: 100%;
        }

        .chart-caption {
          color: #84939a;
          font-size: 12px;
        }

        .weekly-chart {
          display: grid;
          grid-template-columns: repeat(7, minmax(0, 1fr));
          gap: 10px;
          align-items: end;
          min-height: 190px;
          padding: 10px 5px 0;
        }

        .chart-column {
          display: flex;
          min-width: 0;
          flex-direction: column;
          align-items: center;
          justify-content: flex-end;
          gap: 6px;
        }

        .chart-count {
          color: #5b6b76;
          font-size: 11px;
          font-weight: 500;
        }

        .chart-bar-area {
          display: flex;
          width: 100%;
          height: 125px;
          align-items: flex-end;
          justify-content: center;
        }

        .chart-bar {
          width: min(100%, 48px);
          min-height: 4px;
          border-radius: 6px 6px 0 0;
          background: #087f75;
          transition: height 0.25s ease;
        }

        .chart-label {
          color: #5b6b76;
          font-size: 12px;
          text-align: center;
        }

        .dashboard-error {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 12px 15px;
          border: 1px solid #f2c9c5;
          border-radius: 12px;
          background: #fff4f2;
          color: #9b1c12;
          font-size: 13px;
        }

        .dashboard-error button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-weight: 700;
          font-family: inherit;
          white-space: nowrap;
        }

        .dashboard-loading {
          padding: 35px 15px;
          color: #71808b;
          text-align: center;
        }

        .dashboard-footer {
          margin-top: auto;
          padding-top: 15px;
          color: #9aa6ad;
          font-size: 10px;
          letter-spacing: 1px;
          text-align: center;
          direction: ltr;
        }

        .dashboard-center {
          display: flex;
          min-height: 100vh;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
          text-align: center;
        }

        @media (max-width: 1100px) {
          .statistics-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .dashboard-content-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 700px) {
          .dashboard-main {
            gap: 16px;
            padding: 14px 12px 22px;
          }

          .dashboard-topbar {
            align-items: stretch;
            gap: 12px;
          }

          .topbar-leading {
            flex: 1 1 100%;
            gap: 10px;
          }

          .topbar-brand {
            font-size: 15px;
          }

          .global-search {
            flex-basis: 100%;
            min-width: 0;
            height: 40px;
          }

          .topbar-user {
            width: 100%;
            flex-wrap: wrap;
            gap: 9px;
          }

          .admin-name {
            flex: 1 1 auto;
            max-width: none;
          }

          .dashboard-heading h1 {
            font-size: 23px;
          }

          .statistics-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 10px;
          }

          .stat-card {
            padding: 14px;
            border-radius: 15px;
          }

          .stat-label {
            font-size: 12px;
          }

          .stat-value {
            font-size: 28px;
          }

          .dashboard-content-grid {
            grid-template-columns: minmax(0, 1fr);
            gap: 12px;
          }

          .dashboard-panel {
            padding: 15px;
            border-radius: 16px;
          }

          .weekly-chart {
            gap: 4px;
          }

          .chart-label {
            font-size: 10px;
          }
        }

        @media (max-width: 380px) {
          .topbar-brand {
            display: none;
          }

          .menu-toggle {
            flex-basis: 42px;
            width: 42px;
            height: 42px;
          }

          .statistics-grid {
            gap: 8px;
          }

          .stat-card {
            padding: 11px;
          }

          .stat-value {
            font-size: 25px;
          }

          .dashboard-error {
            align-items: flex-start;
            flex-direction: column;
          }

          .logout-button {
            padding-inline: 8px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          *,
          *::before,
          *::after {
            scroll-behavior: auto !important;
            transition-duration: 0.01ms !important;
            animation-duration: 0.01ms !important;
          }
        }
      `}</style>
    </div>
  );
}
