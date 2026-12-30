"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface ReportOverview {
  generatedAt: string;
  period: {
    dateFrom: string;
    dateTo: string;
    days: number;
  };
  rides: {
    total: number;
    completed: number;
    cancelled: number;
    cancelledByRider: number;
    cancelledByDriver: number;
    withoutDrivers: number;
    active: number;
    completionRate: number;
    cancellationRate: number;
    averageFare: number;
    completedFareTotal: string;
  };
  dailyRides: {
    date: string;
    label: string;
    count: number;
  }[];
  categories: {
    vehicleType: string;
    rideCount: number;
    completedFare: string;
  }[];
  payments: {
    paidCount: number;
    paidAmount: string;
    pendingCount: number;
    failedCount: number;
  };
  riders: {
    total: number;
    newDuringPeriod: number;
    topRiders: {
      id: string;
      fullName: string;
      phone: string | null;
      completedRides: number;
    }[];
  };
  drivers: {
    total: number;
    approved: number;
    online: number;
    newDuringPeriod: number;
    topDrivers: {
      id: string;
      fullName: string;
      phone: string | null;
      completedRides: number;
      ratingAverage: number;
      ratingCount: number;
    }[];
  };
  ratings: {
    count: number;
    average: number;
  };
  finance: {
    commissionCollections: {
      amount: string;
      count: number;
    };
    expenses: {
      amount: string;
      count: number;
    };
    adjustmentCredits: string;
    adjustmentDebits: string;
    pendingCommissions: {
      amount: string;
      count: number;
    };
    netRecordedMovement: number;
  };
}

const navigation = [
  {
    title: "التشغيل",
    items: [
      { label: "الرئيسية", href: "/dashboard" },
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
  return numberFormat.format(
    Number.isFinite(value) ? value : 0,
  );
}

function formatMoney(value: string | number): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return "—";
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

function formatPercent(value: number): string {
  return `${currencyFormat.format(value)}٪`;
}

function formatDate(value: string): string {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function categoryLabel(value: string): string {
  const labels: Record<string, string> = {
    ECONOMY: "اقتصادية",
    LUXURY: "رفاهية",
    WOMEN: "نسائية",
    MOTORCYCLE: "دراجة نارية",
    AUCTION: "مزاد",
  };

  return labels[value] || value;
}

function isAdminSession(
  value: unknown,
): value is {
  success: true;
  user: AdminUser;
} {
  if (
    typeof value !== "object" ||
    value === null ||
    !("success" in value) ||
    !("user" in value)
  ) {
    return false;
  }

  const data = value as {
    success?: unknown;
    user?: unknown;
  };

  if (
    data.success !== true ||
    typeof data.user !== "object" ||
    data.user === null
  ) {
    return false;
  }

  const user = data.user as Record<string, unknown>;

  return (
    typeof user.id === "string" &&
    typeof user.phone === "string" &&
    user.role === "ADMIN"
  );
}

function StatCard({
  label,
  value,
  note,
  accent = "",
}: {
  label: string;
  value: string;
  note?: string;
  accent?: string;
}) {
  return (
    <article className={`report-stat ${accent}`}>
      <div className="report-stat-label">{label}</div>
      <div className="report-stat-value">{value}</div>
      {note && (
        <div className="report-stat-note">{note}</div>
      )}
    </article>
  );
}

function SectionTitle({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="report-section-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
    </div>
  );
}

function EmptyState({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="report-empty">
      {children}
    </div>
  );
}

export default function AnalyticsPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [report, setReport] =
    useState<ReportOverview | null>(null);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [appliedDateFrom, setAppliedDateFrom] = useState("");
  const [appliedDateTo, setAppliedDateTo] = useState("");

  const [error, setError] = useState("");

  const loadReports = useCallback(async (
    from: string,
    to: string,
  ) => {
    setRefreshing(true);
    setError("");

    try {
      const params = new URLSearchParams();

      if (from) {
        params.set("dateFrom", from);
      }

      if (to) {
        params.set("dateTo", to);
      }

      const query = params.toString();

      const response = await fetch(
        `/api/admin/reports/overview${query ? `?${query}` : ""}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        },
      );

      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          typeof data === "object" &&
          data !== null &&
          "message" in data &&
          typeof data.message === "string"
            ? data.message
            : "تعذر تحميل التقارير.";

        throw new Error(message);
      }

      if (
        typeof data !== "object" ||
        data === null ||
        !("rides" in data) ||
        !("finance" in data) ||
        !("drivers" in data) ||
        !("riders" in data)
      ) {
        throw new Error(
          "استجابة التقارير من الخادم غير مكتملة.",
        );
      }

      setReport(data as ReportOverview);
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "حدث خطأ أثناء تحميل التقارير.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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

        const data: unknown = await response
          .json()
          .catch(() => null);

        if (!active) {
          return;
        }

        if (!response.ok || !isAdminSession(data)) {
          router.replace("/");
          return;
        }

        setUser(data.user);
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
  }, [router]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const timer = window.setTimeout(() => {
      void loadReports(
        appliedDateFrom,
        appliedDateTo,
      );
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    user,
    loadReports,
    appliedDateFrom,
    appliedDateTo,
  ]);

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
      window.removeEventListener(
        "keydown",
        handleKeyDown,
      );
    };
  }, [menuOpen]);

  function applyFilters(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (
      dateFrom &&
      dateTo &&
      dateFrom > dateTo
    ) {
      setError(
        "تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.",
      );
      return;
    }

    if (dateFrom && dateTo) {
      const start = new Date(`${dateFrom}T00:00:00`);
      const end = new Date(`${dateTo}T23:59:59`);

      const days =
        Math.ceil(
          (end.getTime() - start.getTime()) /
            (24 * 60 * 60 * 1000),
        ) + 1;

      if (days > 366) {
        setError(
          "الفترة القصوى للتقارير هي 366 يوماً.",
        );
        return;
      }
    }

    setError("");
    setAppliedDateFrom(dateFrom);
    setAppliedDateTo(dateTo);
  }

  function resetFilters() {
    setDateFrom("");
    setDateTo("");
    setAppliedDateFrom("");
    setAppliedDateTo("");
    setError("");
  }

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
      <main className="report-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="report-center">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  const maximumDailyRides = Math.max(
    1,
    ...(report?.dailyRides.map((day) => day.count) || [1]),
  );

  const maximumCategoryRides = Math.max(
    1,
    ...(report?.categories.map((item) => item.rideCount) || [1]),
  );

  return (
    <div className="reports-shell" dir="rtl">
      <button
        type="button"
        className={`reports-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
        id="reports-navigation"
        className={`reports-sidebar ${menuOpen ? "sidebar-open" : ""}`}
        aria-hidden={!menuOpen}
      >
        <div className="reports-sidebar-header">
          <a
            href="/dashboard"
            className="reports-brand"
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => setMenuOpen(false)}
          >
            <span className="reports-brand-mark">م</span>
            <span>مشوار</span>
          </a>

          <button
            type="button"
            className="reports-sidebar-close"
            aria-label="إغلاق القائمة"
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => setMenuOpen(false)}
          >
            ×
          </button>
        </div>

        <nav className="reports-navigation">
          {navigation.map((section) => (
            <div
              className="reports-nav-section"
              key={section.title}
            >
              <div className="reports-nav-heading">
                {section.title}
              </div>

              {section.items.map((item) => {
                const active = item.href === "/analytics";

                return (
                  <a
                    key={item.href}
                    href={item.href}
                    className={
                      active
                        ? "reports-nav-link active"
                        : "reports-nav-link"
                    }
                    aria-current={
                      active ? "page" : undefined
                    }
                    tabIndex={menuOpen ? 0 : -1}
                    onClick={() => setMenuOpen(false)}
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <main className="reports-main">
        <header className="reports-topbar">
          <div className="reports-topbar-leading">
            <button
              type="button"
              className="reports-menu-toggle"
              aria-label={
                menuOpen ? "إغلاق القائمة" : "فتح القائمة"
              }
              aria-expanded={menuOpen}
              aria-controls="reports-navigation"
              onClick={() => setMenuOpen((current) => !current)}
            >
              <span />
              <span />
              <span />
            </button>

            <div className="reports-topbar-brand">
              <span className="reports-brand-mark">م</span>
              <span>مشوار</span>
            </div>

            <div className="reports-topbar-label">
              مركز التقارير والتحليلات
            </div>
          </div>

          <div className="reports-topbar-user">
            <span
              className={`reports-system-status ${
                report ? "connected" : ""
              }`}
            >
              {report ? "النظام يعمل" : "جاري الاتصال"}
            </span>

            <span className="reports-avatar">م</span>

            <span className="reports-admin-name">
              {user.fullName || user.phone}
            </span>

            <button
              type="button"
              className="reports-logout"
              onClick={logout}
              disabled={loggingOut}
            >
              {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        </header>

        <section className="reports-heading">
          <div>
            <div className="reports-eyebrow">
              MISHWAR / BUSINESS INTELLIGENCE
            </div>

            <h1>التقارير والتحليلات</h1>

            <p>
              قراءة أداء المنصة والرحلات والسائقين والركاب
              والحركة المالية من البيانات المسجلة فعلياً.
            </p>
          </div>

          <button
            type="button"
            className="reports-refresh"
            onClick={() => {
              void loadReports(
                appliedDateFrom,
                appliedDateTo,
              );
            }}
            disabled={refreshing}
          >
            {refreshing ? "جارٍ التحديث..." : "تحديث التقارير"}
          </button>
        </section>

        <form
          className="reports-filter-panel"
          onSubmit={applyFilters}
        >
          <div className="reports-filter-title">
            <div>
              <strong>الفترة الزمنية</strong>
              <span>
                الافتراضي: آخر 30 يوماً
              </span>
            </div>
          </div>

          <div className="reports-filter-fields">
            <label>
              <span>من تاريخ</span>
              <input
                type="date"
                value={dateFrom}
                onChange={(event) =>
                  setDateFrom(event.target.value)
                }
              />
            </label>

            <label>
              <span>إلى تاريخ</span>
              <input
                type="date"
                value={dateTo}
                onChange={(event) =>
                  setDateTo(event.target.value)
                }
              />
            </label>

            <div className="reports-filter-actions">
              <button
                type="submit"
                className="reports-apply"
                disabled={refreshing}
              >
                تطبيق الفترة
              </button>

              <button
                type="button"
                className="reports-reset"
                onClick={resetFilters}
                disabled={refreshing}
              >
                إعادة ضبط
              </button>
            </div>
          </div>
        </form>

        {error && (
          <div
            className="reports-alert"
            role="alert"
          >
            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError("")}
            >
              إغلاق
            </button>
          </div>
        )}

        {loading && !report && (
          <div className="reports-loading">
            <span className="reports-loader" />
            جارٍ تحميل بيانات التقارير...
          </div>
        )}

        {report && (
          <>
            <section className="reports-period-info">
              <div>
                <span className="reports-period-dot" />
                الفترة المعروضة:
                <strong>
                  {formatDate(report.period.dateFrom)}
                </strong>
                <span>إلى</span>
                <strong>
                  {formatDate(report.period.dateTo)}
                </strong>
              </div>

              <span>
                {formatNumber(report.period.days)} يوم
              </span>
            </section>

            <section className="reports-section">
              <SectionTitle
                title="مؤشرات الرحلات"
                description="ملخص حركة الرحلات وحالاتها خلال الفترة المحددة."
              />

              <div className="reports-stats-grid">
                <StatCard
                  label="إجمالي الرحلات"
                  value={formatNumber(report.rides.total)}
                  note="جميع الرحلات المسجلة"
                />

                <StatCard
                  label="الرحلات المكتملة"
                  value={formatNumber(report.rides.completed)}
                  note={`نسبة الإكمال ${formatPercent(report.rides.completionRate)}`}
                  accent="stat-positive"
                />

                <StatCard
                  label="الرحلات الملغاة"
                  value={formatNumber(report.rides.cancelled)}
                  note={`نسبة الإلغاء ${formatPercent(report.rides.cancellationRate)}`}
                  accent="stat-warning"
                />

                <StatCard
                  label="الرحلات النشطة"
                  value={formatNumber(report.rides.active)}
                  note="قيد التنفيذ أو الانتظار"
                />

                <StatCard
                  label="متوسط قيمة الرحلة"
                  value={formatMoney(report.rides.averageFare)}
                  note="للرحلات المكتملة"
                />

                <StatCard
                  label="قيمة الرحلات المكتملة"
                  value={formatMoney(report.rides.completedFareTotal)}
                  note="حسب السعر النهائي المسجل"
                  accent="stat-positive"
                />
              </div>
            </section>

            <section className="reports-content-grid">
              <article className="reports-panel">
                <SectionTitle
                  title="نشاط الرحلات اليومي"
                  description="عدد الرحلات المطلوبة لكل يوم."
                />

                {report.dailyRides.length === 0 ? (
                  <EmptyState>
                    لا توجد بيانات يومية لهذه الفترة.
                  </EmptyState>
                ) : (
                  <div className="reports-daily-chart">
                    {report.dailyRides.map((day) => {
                      const height = Math.max(
                        4,
                        (day.count / maximumDailyRides) * 135,
                      );

                      return (
                        <div
                          className="reports-chart-column"
                          key={day.date}
                          title={`${day.label}: ${formatNumber(day.count)} رحلة`}
                        >
                          <strong>
                            {formatNumber(day.count)}
                          </strong>

                          <div className="reports-chart-bar-area">
                            <div
                              className="reports-chart-bar"
                              style={{
                                height: `${height}px`,
                              }}
                            />
                          </div>

                          <span>{day.label}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>

              <article className="reports-panel">
                <SectionTitle
                  title="حالات الرحلات"
                  description="تفصيل الإلغاء والرحلات التي لم تجد سائقاً."
                />

                <div className="reports-breakdown">
                  <div>
                    <span>إلغاء بواسطة الراكب</span>
                    <strong>
                      {formatNumber(report.rides.cancelledByRider)}
                    </strong>
                  </div>

                  <div>
                    <span>إلغاء بواسطة السائق</span>
                    <strong>
                      {formatNumber(report.rides.cancelledByDriver)}
                    </strong>
                  </div>

                  <div>
                    <span>لم يتم العثور على سائق</span>
                    <strong>
                      {formatNumber(report.rides.withoutDrivers)}
                    </strong>
                  </div>
                </div>
              </article>
            </section>

            <section className="reports-section">
              <SectionTitle
                title="توزيع الرحلات حسب الفئة"
                description="عدد الرحلات وقيمة الرحلات المكتملة لكل فئة."
              />

              <div className="reports-panel">
                {report.categories.length === 0 ? (
                  <EmptyState>
                    لا توجد بيانات للفئات في هذه الفترة.
                  </EmptyState>
                ) : (
                  <div className="reports-category-list">
                    {report.categories.map((item) => (
                      <div
                        className="reports-category-row"
                        key={item.vehicleType}
                      >
                        <div className="reports-category-info">
                          <strong>
                            {categoryLabel(item.vehicleType)}
                          </strong>

                          <span>
                            {formatNumber(item.rideCount)} رحلة
                          </span>
                        </div>

                        <div className="reports-category-track">
                          <div
                            className="reports-category-fill"
                            style={{
                              width: `${
                                (item.rideCount /
                                  maximumCategoryRides) *
                                100
                              }%`,
                            }}
                          />
                        </div>

                        <strong className="reports-category-money">
                          {formatMoney(item.completedFare)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <section className="reports-section">
              <SectionTitle
                title="الركاب والسائقون"
                description="إحصاءات الحسابات والنشاط خلال الفترة المحددة."
              />

              <div className="reports-stats-grid">
                <StatCard
                  label="إجمالي الركاب"
                  value={formatNumber(report.riders.total)}
                />

                <StatCard
                  label="الركاب الجدد"
                  value={formatNumber(report.riders.newDuringPeriod)}
                  note="حسابات جديدة خلال الفترة"
                />

                <StatCard
                  label="إجمالي السائقين"
                  value={formatNumber(report.drivers.total)}
                />

                <StatCard
                  label="السائقون المعتمدون"
                  value={formatNumber(report.drivers.approved)}
                  accent="stat-positive"
                />

                <StatCard
                  label="السائقون المتصلون"
                  value={formatNumber(report.drivers.online)}
                  note="من السائقين المعتمدين"
                />

                <StatCard
                  label="السائقون الجدد"
                  value={formatNumber(report.drivers.newDuringPeriod)}
                  note="طلبات ملفات جديدة خلال الفترة"
                />
              </div>
            </section>

            <section className="reports-content-grid">
              <article className="reports-panel">
                <SectionTitle
                  title="أفضل السائقين"
                  description="حسب عدد الرحلات المكتملة خلال الفترة."
                />

                {report.drivers.topDrivers.length === 0 ? (
                  <EmptyState>
                    لا توجد رحلات مكتملة للسائقين خلال الفترة.
                  </EmptyState>
                ) : (
                  <div className="reports-ranking-list">
                    {report.drivers.topDrivers.map(
                      (driver, index) => (
                        <div
                          className="reports-ranking-row"
                          key={driver.id}
                        >
                          <span className="reports-rank">
                            {formatNumber(index + 1)}
                          </span>

                          <div className="reports-ranking-person">
                            <strong>
                              {driver.fullName}
                            </strong>

                            <span dir="ltr">
                              {driver.phone || "—"}
                            </span>
                          </div>

                          <div className="reports-ranking-result">
                            <strong>
                              {formatNumber(driver.completedRides)}
                            </strong>

                            <span>
                              رحلة
                            </span>
                          </div>

                          <div className="reports-ranking-rating">
                            <strong>
                              {Number(driver.ratingAverage).toFixed(1)}
                            </strong>

                            <span>
                              ★
                            </span>
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </article>

              <article className="reports-panel">
                <SectionTitle
                  title="أفضل الركاب"
                  description="حسب عدد الرحلات المكتملة خلال الفترة."
                />

                {report.riders.topRiders.length === 0 ? (
                  <EmptyState>
                    لا توجد رحلات مكتملة للركاب خلال الفترة.
                  </EmptyState>
                ) : (
                  <div className="reports-ranking-list">
                    {report.riders.topRiders.map(
                      (rider, index) => (
                        <div
                          className="reports-ranking-row"
                          key={rider.id}
                        >
                          <span className="reports-rank">
                            {formatNumber(index + 1)}
                          </span>

                          <div className="reports-ranking-person">
                            <strong>
                              {rider.fullName}
                            </strong>

                            <span dir="ltr">
                              {rider.phone || "—"}
                            </span>
                          </div>

                          <div className="reports-ranking-result">
                            <strong>
                              {formatNumber(rider.completedRides)}
                            </strong>

                            <span>
                              رحلة
                            </span>
                          </div>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </article>
            </section>

            <section className="reports-section">
              <SectionTitle
                title="التقييمات"
                description="متوسط تقييمات الرحلات المسجلة خلال الفترة."
              />

              <div className="reports-stats-grid reports-rating-grid">
                <StatCard
                  label="عدد التقييمات"
                  value={formatNumber(report.ratings.count)}
                />

                <StatCard
                  label="متوسط التقييم"
                  value={`${Number(report.ratings.average).toFixed(2)} / 5`}
                  note="من التقييمات المسجلة"
                  accent="stat-positive"
                />
              </div>
            </section>

            <section className="reports-section">
              <SectionTitle
                title="التقارير المالية"
                description="حركة حساب إدارة مشوار المسجلة فقط، دون اعتبار أرصدة محافظ الركاب والسائقين إيراداً للشركة."
              />

              <div className="reports-stats-grid">
                <StatCard
                  label="العمولات المحصلة"
                  value={formatMoney(
                    report.finance.commissionCollections.amount,
                  )}
                  note={`${formatNumber(report.finance.commissionCollections.count)} عملية تحصيل`}
                  accent="stat-positive"
                />

                <StatCard
                  label="المصروفات"
                  value={formatMoney(
                    report.finance.expenses.amount,
                  )}
                  note={`${formatNumber(report.finance.expenses.count)} عملية مصروف`}
                  accent="stat-warning"
                />

                <StatCard
                  label="العمولات غير المحصلة"
                  value={formatMoney(
                    report.finance.pendingCommissions.amount,
                  )}
                  note={`${formatNumber(report.finance.pendingCommissions.count)} سجل عمولة`}
                />

                <StatCard
                  label="صافي الحركة المسجلة"
                  value={formatMoney(
                    report.finance.netRecordedMovement,
                  )}
                  note="التحصيلات والتسويات مطروحاً منها المصروفات"
                />
              </div>

              <div className="reports-content-grid reports-finance-details">
                <article className="reports-panel">
                  <SectionTitle
                    title="تفاصيل التسويات"
                  />

                  <div className="reports-breakdown">
                    <div>
                      <span>التسويات الدائنة</span>
                      <strong className="report-positive">
                        {formatMoney(
                          report.finance.adjustmentCredits,
                        )}
                      </strong>
                    </div>

                    <div>
                      <span>التسويات المدينة</span>
                      <strong className="report-negative">
                        {formatMoney(
                          report.finance.adjustmentDebits,
                        )}
                      </strong>
                    </div>
                  </div>
                </article>

                <article className="reports-panel">
                  <SectionTitle
                    title="حركة المدفوعات"
                  />

                  <div className="reports-breakdown">
                    <div>
                      <span>المدفوعات الناجحة</span>
                      <strong className="report-positive">
                        {formatNumber(report.payments.paidCount)}
                      </strong>
                    </div>

                    <div>
                      <span>المدفوعات المعلقة</span>
                      <strong>
                        {formatNumber(report.payments.pendingCount)}
                      </strong>
                    </div>

                    <div>
                      <span>المدفوعات الفاشلة</span>
                      <strong className="report-negative">
                        {formatNumber(report.payments.failedCount)}
                      </strong>
                    </div>

                    <div>
                      <span>قيمة المدفوعات الناجحة</span>
                      <strong>
                        {formatMoney(report.payments.paidAmount)}
                      </strong>
                    </div>
                  </div>
                </article>
              </div>
            </section>

            <footer className="reports-footer">
              <span>
                MISHWAR ADMINISTRATION
              </span>

              <span>
                آخر تحديث: {formatDate(report.generatedAt)}
              </span>
            </footer>
          </>
        )}

        {!report && !loading && (
          <div className="reports-panel reports-no-data">
            لا توجد بيانات معروضة حالياً.
            <button
              type="button"
              className="reports-apply"
              onClick={() => {
                void loadReports(
                  appliedDateFrom,
                  appliedDateTo,
                );
              }}
            >
              إعادة المحاولة
            </button>
          </div>
        )}
      </main>

      <style jsx global>{`
        @import url("https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap");

        * {
          box-sizing: border-box;
        }

        body {
          margin: 0;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .reports-shell {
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

        .reports-main {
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

        .reports-sidebar {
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

        .reports-sidebar.sidebar-open {
          transform: translateX(0);
          visibility: visible;
        }

        .reports-backdrop {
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

        .reports-backdrop.visible {
          opacity: 1;
          visibility: visible;
        }

        .reports-sidebar-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 20px;
          border-bottom: 1px solid #ffffff20;
        }

        .reports-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #fff;
          font-size: 21px;
          font-weight: 700;
          text-decoration: none;
        }

        .reports-brand-mark {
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

        .reports-sidebar-close {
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
          cursor: pointer;
        }

        .reports-navigation {
          margin-top: 12px;
        }

        .reports-nav-section {
          margin-bottom: 12px;
        }

        .reports-nav-heading {
          padding: 12px 12px 5px;
          color: #8fb3b8;
          font-size: 12px;
        }

        .reports-nav-link {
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

        .reports-nav-link:hover {
          background: #ffffff14;
          color: #fff;
        }

        .reports-nav-link.active {
          background: #087f75;
          color: #fff;
          font-weight: 700;
          box-shadow: inset -3px 0 0 #6ee7d8;
        }

        .reports-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
          padding-bottom: 16px;
          border-bottom: 1px solid #e1eaea;
        }

        .reports-topbar-leading {
          display: flex;
          flex: 1 1 440px;
          align-items: center;
          gap: 14px;
          min-width: 0;
        }

        .reports-menu-toggle {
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
        }

        .reports-menu-toggle span {
          display: block;
          width: 19px;
          height: 2px;
          border-radius: 4px;
          background: #173448;
        }

        .reports-topbar-brand {
          display: flex;
          flex: 0 0 auto;
          align-items: center;
          gap: 8px;
          color: #173448;
          font-size: 17px;
          font-weight: 700;
          white-space: nowrap;
        }

        .reports-topbar-brand .reports-brand-mark {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          font-size: 18px;
        }

        .reports-topbar-label {
          padding-right: 14px;
          border-right: 1px solid #dce5e5;
          color: #647681;
          font-size: 13px;
        }

        .reports-topbar-user {
          display: flex;
          align-items: center;
          gap: 11px;
          font-size: 14px;
        }

        .reports-system-status {
          padding: 5px 12px;
          border-radius: 99px;
          background: #fce9e7;
          color: #9b1c12;
          font-size: 12px;
          white-space: nowrap;
        }

        .reports-system-status.connected {
          background: #dff1ef;
          color: #075e57;
        }

        .reports-avatar {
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

        .reports-admin-name {
          max-width: 150px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .reports-logout {
          min-height: 36px;
          padding: 7px 11px;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          background: #fff;
          color: #173448;
          font-size: 12px;
          font-family: inherit;
          cursor: pointer;
        }

        .reports-logout:disabled {
          cursor: not-allowed;
          opacity: 0.6;
        }

        .reports-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }

        .reports-eyebrow {
          margin-bottom: 5px;
          color: #0b8c80;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 1.1px;
          direction: ltr;
          text-align: right;
        }

        .reports-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 27px;
          font-weight: 700;
        }

        .reports-heading p {
          margin: 7px 0 0;
          color: #71818a;
          font-size: 13px;
          line-height: 1.8;
        }

        .reports-refresh {
          min-height: 40px;
          padding: 8px 15px;
          border: 1px solid #dbe5e4;
          border-radius: 11px;
          background: #fff;
          color: #087f75;
          font-family: inherit;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .reports-refresh:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .reports-filter-panel,
        .reports-panel,
        .report-stat {
          min-width: 0;
          border: 1px solid #e6eded;
          border-radius: 18px;
          background: #ffffffd9;
          box-shadow:
            0 1px 2px #1734480a,
            0 8px 24px #1734480f;
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
        }

        .reports-filter-panel {
          padding: 17px 19px;
        }

        .reports-filter-title {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 14px;
        }

        .reports-filter-title div {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .reports-filter-title strong {
          color: #173448;
          font-size: 14px;
        }

        .reports-filter-title span {
          color: #8a999f;
          font-size: 12px;
        }

        .reports-filter-fields {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
          gap: 13px;
          align-items: end;
        }

        .reports-filter-fields label {
          display: flex;
          flex-direction: column;
          gap: 6px;
          color: #647681;
          font-size: 12px;
        }

        .reports-filter-fields input {
          width: 100%;
          min-height: 41px;
          padding: 8px 11px;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          outline: none;
          background: #fff;
          color: #173448;
          font-family: inherit;
          font-size: 13px;
        }

        .reports-filter-fields input:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea3941a;
        }

        .reports-filter-actions {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .reports-apply,
        .reports-reset {
          min-height: 41px;
          padding: 8px 15px;
          border: 1px solid transparent;
          border-radius: 10px;
          font-family: inherit;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .reports-apply {
          background: #087f75;
          color: #fff;
        }

        .reports-apply:hover {
          background: #076b63;
        }

        .reports-reset {
          border-color: #dbe5e4;
          background: #fff;
          color: #5b6b76;
        }

        .reports-apply:disabled,
        .reports-reset:disabled {
          cursor: not-allowed;
          opacity: 0.6;
        }

        .reports-alert {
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

        .reports-alert button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-family: inherit;
          font-weight: 700;
          cursor: pointer;
        }

        .reports-loading,
        .reports-center {
          display: flex;
          min-height: 160px;
          align-items: center;
          justify-content: center;
          gap: 12px;
          color: #71808b;
          text-align: center;
        }

        .reports-center {
          min-height: 100vh;
          padding: 20px;
          background: #f3f7f7;
        }

        .reports-loader {
          width: 19px;
          height: 19px;
          border: 2px solid #cde2df;
          border-top-color: #087f75;
          border-radius: 50%;
          animation: reports-spin 0.8s linear infinite;
        }

        @keyframes reports-spin {
          to {
            transform: rotate(360deg);
          }
        }

        .reports-period-info {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
          padding: 11px 15px;
          border: 1px solid #dcebe8;
          border-radius: 12px;
          background: #eff8f6;
          color: #526d70;
          font-size: 12px;
        }

        .reports-period-info > div {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }

        .reports-period-info strong {
          color: #173448;
          font-weight: 700;
        }

        .reports-period-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #0ea394;
        }

        .reports-section {
          display: flex;
          flex-direction: column;
          gap: 13px;
        }

        .report-section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .report-section-heading h2 {
          margin: 0;
          color: #173448;
          font-size: 18px;
          font-weight: 700;
        }

        .report-section-heading p {
          margin: 4px 0 0;
          color: #829098;
          font-size: 12px;
          line-height: 1.7;
        }

        .reports-stats-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 13px;
        }

        .report-stat {
          padding: 17px;
        }

        .report-stat-label {
          color: #647681;
          font-size: 13px;
        }

        .report-stat-value {
          margin-top: 7px;
          color: #087f75;
          font-size: 27px;
          font-weight: 700;
          line-height: 1.5;
          overflow-wrap: anywhere;
        }

        .report-stat-note {
          margin-top: 4px;
          color: #8a999f;
          font-size: 11px;
        }

        .report-stat.stat-positive .report-stat-value {
          color: #087f75;
        }

        .report-stat.stat-warning .report-stat-value {
          color: #b7791f;
        }

        .reports-content-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
          gap: 14px;
          align-items: stretch;
        }

        .reports-panel {
          padding: 18px;
        }

        .reports-panel > .report-section-heading {
          margin-bottom: 15px;
        }

        .reports-daily-chart {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
          gap: 7px;
          align-items: end;
          min-height: 190px;
          padding: 8px 2px 0;
        }

        .reports-chart-column {
          display: flex;
          min-width: 0;
          flex-direction: column;
          align-items: center;
          justify-content: flex-end;
          gap: 6px;
        }

        .reports-chart-column strong {
          color: #526d70;
          font-size: 10px;
          font-weight: 600;
        }

        .reports-chart-bar-area {
          display: flex;
          width: 100%;
          height: 135px;
          align-items: flex-end;
          justify-content: center;
        }

        .reports-chart-bar {
          width: min(100%, 28px);
          min-height: 4px;
          border-radius: 6px 6px 0 0;
          background: linear-gradient(180deg, #36b6a7, #087f75);
          transition: height 0.25s ease;
        }

        .reports-chart-column span {
          color: #7e8d94;
          font-size: 10px;
          white-space: nowrap;
        }

        .reports-breakdown {
          display: flex;
          flex-direction: column;
        }

        .reports-breakdown > div {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 13px 2px;
          border-bottom: 1px solid #edf1f1;
          color: #647681;
          font-size: 13px;
        }

        .reports-breakdown > div:last-child {
          border-bottom: 0;
        }

        .reports-breakdown strong {
          color: #173448;
          font-size: 14px;
          font-weight: 700;
          white-space: nowrap;
        }

        .reports-breakdown .report-positive {
          color: #087f75;
        }

        .reports-breakdown .report-negative {
          color: #b45349;
        }

        .reports-category-list {
          display: flex;
          flex-direction: column;
          gap: 17px;
        }

        .reports-category-row {
          display: grid;
          grid-template-columns: minmax(100px, 1fr) minmax(100px, 2fr) minmax(110px, 1fr);
          gap: 15px;
          align-items: center;
        }

        .reports-category-info {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .reports-category-info strong {
          color: #173448;
          font-size: 13px;
        }

        .reports-category-info span {
          color: #8a999f;
          font-size: 11px;
        }

        .reports-category-track {
          height: 9px;
          overflow: hidden;
          border-radius: 99px;
          background: #edf2f1;
        }

        .reports-category-fill {
          height: 100%;
          border-radius: 99px;
          background: linear-gradient(90deg, #0ea394, #64c9ba);
          transition: width 0.25s ease;
        }

        .reports-category-money {
          color: #087f75;
          font-size: 12px;
          text-align: left;
          white-space: nowrap;
        }

        .reports-ranking-list {
          display: flex;
          flex-direction: column;
        }

        .reports-ranking-row {
          display: flex;
          align-items: center;
          gap: 11px;
          padding: 12px 0;
          border-bottom: 1px solid #edf1f1;
        }

        .reports-ranking-row:last-child {
          border-bottom: 0;
        }

        .reports-rank {
          display: grid;
          width: 30px;
          height: 30px;
          flex-shrink: 0;
          place-items: center;
          border-radius: 9px;
          background: #eaf4f2;
          color: #087f75;
          font-size: 12px;
          font-weight: 700;
        }

        .reports-ranking-person {
          display: flex;
          flex: 1;
          min-width: 0;
          flex-direction: column;
          gap: 3px;
        }

        .reports-ranking-person strong {
          overflow: hidden;
          color: #173448;
          font-size: 12px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .reports-ranking-person span {
          color: #8a999f;
          font-size: 10px;
          text-align: right;
        }

        .reports-ranking-result {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 2px;
        }

        .reports-ranking-result strong {
          color: #087f75;
          font-size: 14px;
        }

        .reports-ranking-result span {
          color: #8a999f;
          font-size: 10px;
        }

        .reports-ranking-rating {
          display: flex;
          align-items: center;
          gap: 3px;
          color: #b7791f;
          font-size: 12px;
        }

        .reports-ranking-rating strong {
          font-size: 12px;
        }

        .reports-rating-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }

        .reports-finance-details {
          margin-top: 14px;
        }

        .report-empty {
          display: flex;
          min-height: 100px;
          align-items: center;
          justify-content: center;
          padding: 15px;
          color: #8a999f;
          font-size: 13px;
          text-align: center;
        }

        .reports-no-data {
          display: flex;
          align-items: center;
          justify-content: center;
          flex-direction: column;
          gap: 14px;
          min-height: 180px;
          color: #829098;
        }

        .reports-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: auto;
          padding-top: 15px;
          color: #9aa6ad;
          font-size: 10px;
        }

        .reports-footer span:first-child {
          letter-spacing: 1px;
          direction: ltr;
        }

        @media (max-width: 1100px) {
          .reports-stats-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .reports-content-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 700px) {
          .reports-main {
            gap: 15px;
            padding: 14px 12px 22px;
          }

          .reports-topbar {
            align-items: stretch;
            gap: 12px;
          }

          .reports-topbar-leading {
            flex: 1 1 100%;
            gap: 10px;
          }

          .reports-topbar-brand {
            font-size: 15px;
          }

          .reports-topbar-label {
            font-size: 11px;
          }

          .reports-topbar-user {
            width: 100%;
            flex-wrap: wrap;
            gap: 9px;
          }

          .reports-admin-name {
            flex: 1 1 auto;
            max-width: none;
          }

          .reports-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .reports-heading h1 {
            font-size: 23px;
          }

          .reports-heading p {
            font-size: 12px;
          }

          .reports-refresh {
            width: 100%;
          }

          .reports-filter-panel {
            padding: 14px;
          }

          .reports-filter-fields {
            grid-template-columns: 1fr;
          }

          .reports-filter-actions {
            display: grid;
            grid-template-columns: 1fr 1fr;
          }

          .reports-stats-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 9px;
          }

          .report-stat {
            padding: 13px;
            border-radius: 15px;
          }

          .report-stat-label {
            font-size: 11px;
          }

          .report-stat-value {
            font-size: 22px;
          }

          .report-stat-note {
            font-size: 10px;
          }

          .reports-panel {
            padding: 14px;
            border-radius: 16px;
          }

          .report-section-heading h2 {
            font-size: 16px;
          }

          .report-section-heading p {
            font-size: 11px;
          }

          .reports-daily-chart {
            gap: 3px;
          }

          .reports-chart-column span {
            font-size: 9px;
          }

          .reports-category-row {
            grid-template-columns: minmax(85px, 1fr) minmax(65px, 1fr);
            gap: 8px;
          }

          .reports-category-track {
            grid-column: 1 / -1;
            grid-row: 2;
          }

          .reports-category-money {
            text-align: left;
          }

          .reports-rating-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .reports-period-info {
            align-items: flex-start;
            flex-direction: column;
          }

          .reports-footer {
            flex-direction: column;
            align-items: flex-start;
          }
        }

        @media (max-width: 380px) {
          .reports-topbar-brand {
            display: none;
          }

          .reports-menu-toggle {
            flex-basis: 42px;
            width: 42px;
            height: 42px;
          }

          .reports-stats-grid {
            gap: 7px;
          }

          .report-stat {
            padding: 10px;
          }

          .report-stat-value {
            font-size: 19px;
          }

          .reports-ranking-row {
            gap: 7px;
          }

          .reports-ranking-person strong {
            font-size: 11px;
          }

          .reports-ranking-result strong {
            font-size: 12px;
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
