"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  adminOperationsApi,
  type CashPayment,
  type CashPaymentQuery,
  type OperationsOverview,
  type Paginated,
} from "@/lib/admin-operations";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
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
  return numberFormat.format(value);
}

function formatCurrency(value: string): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

function formatDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function paymentStatus(status: CashPayment["status"]) {
  const values = {
    PAID: { label: "مدفوع", className: "status-paid" },
    PENDING: { label: "معلق", className: "status-pending" },
    FAILED: { label: "فشل", className: "status-failed" },
  };

  return values[status];
}

function rideStatus(status: string): string {
  const values: Record<string, string> = {
    REQUESTED: "بانتظار سائق",
    ACCEPTED: "مقبولة",
    DRIVER_ARRIVED: "السائق وصل",
    IN_PROGRESS: "جارية",
    COMPLETED: "مكتملة",
    CANCELLED_BY_RIDER: "ملغاة",
    CANCELLED_BY_DRIVER: "ملغاة",
    NO_DRIVERS_FOUND: "بلا سائقين",
  };

  return values[status] ?? status;
}

function isAdminSession(
  value: unknown,
): value is { success: true; user: AdminUser } {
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

export default function OperationsPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [overview, setOverview] =
    useState<OperationsOverview | null>(null);
  const [payments, setPayments] =
    useState<Paginated<CashPayment> | null>(null);

  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");

  const [status, setStatus] =
    useState<CashPaymentQuery["status"] | "">("");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [page, setPage] = useState(1);

  // تغيير هذه القيمة يعيد طلب البيانات دون استدعاء دالة
  // تحتوي على setState من داخل useEffect.
  const [refreshVersion, setRefreshVersion] = useState(0);

  // التحقق من جلسة المدير.
  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const response = await fetch("/api/auth/admin/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        const data: unknown = await response.json().catch(() => null);

        if (!active) return;

        if (!response.ok || !isAdminSession(data)) {
          router.replace("/");
          return;
        }

        setUser(data.user);
      } catch {
        if (active) {
          setError("تعذر الاتصال بالخادم للتحقق من الجلسة.");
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

  // تحميل البيانات:
  // جلب البيانات مستقل عن تحديث الحالة.
  // تحديثات React تتم داخل استجابات الطلبات غير المتزامنة.
  // يمنع active تطبيق نتيجة طلب قديم بعد تغيير الفلاتر أو مغادرة الصفحة.
  useEffect(() => {
    if (!user) return;

    let active = true;

    const query: CashPaymentQuery = {
      page,
      limit: 10,
      ...(search ? { search } : {}),
      ...(status ? { status } : {}),
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    };

    Promise.all([
      adminOperationsApi.getOverview(),
      adminOperationsApi.listCashPayments(query),
    ])
      .then(([overviewData, paymentsData]) => {
        if (!active) return;

        setOverview(overviewData);
        setPayments(paymentsData);
        setError("");
      })
      .catch((exception: unknown) => {
        if (!active) return;

        setError(
          exception instanceof Error
            ? exception.message
            : "تعذر تحميل بيانات العمليات المالية.",
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [
    user,
    page,
    search,
    status,
    dateFrom,
    dateTo,
    refreshVersion,
  ]);

  // التحكم في تمرير الصفحة عند فتح القائمة الجانبية.
  useEffect(() => {
    if (!menuOpen) return;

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

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError("تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.");
      return;
    }

    setLoading(true);
    setError("");
    setPage(1);
    setSearch(searchInput.trim());
  }

  function resetFilters() {
    setLoading(true);
    setSearchInput("");
    setSearch("");
    setStatus("");
    setDateFrom("");
    setDateTo("");
    setPage(1);
    setError("");
  }

  function refreshOperations() {
    setLoading(true);
    setError("");
    setRefreshVersion((current) => current + 1);
  }

  async function logout() {
    setLoggingOut(true);
    setError("");

    try {
      const response = await fetch("/api/auth/admin/logout", {
        method: "POST",
        credentials: "same-origin",
      });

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
      <main className="operations-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="operations-center">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  const totalPages = payments?.pagination.totalPages ?? 0;

  return (
    <div className="operations-shell" dir="rtl">
      <button
        type="button"
        className={`operations-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
        id="operations-navigation"
        className={`operations-sidebar ${menuOpen ? "sidebar-open" : ""}`}
        aria-hidden={!menuOpen}
      >
        <div className="sidebar-header">
          <a
            href="/dashboard"
            className="sidebar-brand"
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => setMenuOpen(false)}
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
            <div className="navigation-section" key={section.title}>
              <div className="navigation-heading">
                {section.title}
              </div>

              {section.items.map((item) => {
                const active = item.href === "/operations";

                return (
                  <a
                    key={item.href}
                    href={item.href}
                    className={
                      active
                        ? "navigation-link active"
                        : "navigation-link"
                    }
                    aria-current={active ? "page" : undefined}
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

      <main className="operations-main">
        <header className="operations-topbar">
          <div className="topbar-leading">
            <button
              type="button"
              className="menu-toggle"
              aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
              aria-expanded={menuOpen}
              aria-controls="operations-navigation"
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

            <div className="topbar-search-label">
              العمليات المالية
            </div>
          </div>

          <div className="topbar-user">
            <span
              className={
                overview
                  ? "system-status connected"
                  : "system-status"
              }
            >
              {overview ? "النظام يعمل" : "غير متصل"}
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
              {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        </header>

        <div className="operations-heading">
          <div>
            <h1>المفقودات وتسوية النقد</h1>
            <p>
              متابعة المدفوعات النقدية وأرصدة السائقين والعمولات.
            </p>
          </div>

          <button
            type="button"
            className="refresh-button"
            onClick={refreshOperations}
            disabled={loading}
          >
            {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
          </button>
        </div>

        {error && (
          <div className="operations-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              onClick={refreshOperations}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        {!overview && loading && (
          <div className="operations-loading">
            جارٍ تحميل بيانات العمليات المالية...
          </div>
        )}

        {overview && (
          <>
            <section className="operations-section">
              <div className="section-heading">
                <h2>ملخص العمليات المالية</h2>
                <span>
                  آخر تحديث: {formatDate(overview.generatedAt)}
                </span>
              </div>

              <div className="operations-statistics">
                <article className="operation-stat-card">
                  <div className="stat-label">
                    المدفوعات النقدية
                  </div>
                  <div className="stat-value">
                    {formatNumber(overview.cashPayments.paidCount)}
                  </div>
                  <div className="stat-description">
                    {formatCurrency(overview.cashPayments.paidAmount)}
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    مدفوعات مكتملة
                  </div>
                  <div className="stat-value">
                    {formatNumber(overview.cashPayments.completedCount)}
                  </div>
                  <div className="stat-description">
                    {formatCurrency(overview.cashPayments.completedAmount)}
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    مدفوعات معلقة
                  </div>
                  <div className="stat-value warning-value">
                    {formatNumber(overview.cashPayments.pendingCount)}
                  </div>
                  <div className="stat-description">
                    تحتاج إلى متابعة
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    مدفوعات فاشلة
                  </div>
                  <div className="stat-value danger-value">
                    {formatNumber(overview.cashPayments.failedCount)}
                  </div>
                  <div className="stat-description">
                    حالات فشل مسجلة
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    إجمالي أرصدة المحافظ
                  </div>
                  <div className="stat-value compact-value">
                    {formatCurrency(overview.finance.totalWalletBalance)}
                  </div>
                  <div className="stat-description">
                    الرصيد الفعلي لمحافظ السائقين
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    العمولات المحصلة
                  </div>
                  <div className="stat-value compact-value">
                    {formatCurrency(
                      overview.finance.totalChargedCommissions,
                    )}
                  </div>
                  <div className="stat-description">
                    مجموع العمولات المسجلة كمحصلة
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    عدد السائقين
                  </div>
                  <div className="stat-value">
                    {formatNumber(overview.drivers.total)}
                  </div>
                  <div className="stat-description">
                    ملفات السائقين المسجلة
                  </div>
                </article>

                <article className="operation-stat-card">
                  <div className="stat-label">
                    تجاوز حد الائتمان
                  </div>
                  <div className="stat-value danger-value">
                    {formatNumber(overview.drivers.belowCreditLimit)}
                  </div>
                  <div className="stat-description">
                    حد الائتمان:{" "}
                    {formatCurrency(overview.drivers.creditLimit)}
                  </div>
                </article>
              </div>
            </section>

            <section className="operations-panel">
              <div className="panel-heading">
                <div>
                  <h2>سجل المدفوعات النقدية</h2>
                  <p>
                    عرض عمليات الدفع النقدي المسجلة من الرحلات.
                  </p>
                </div>

                <span className="record-count">
                  {payments
                    ? `${formatNumber(payments.pagination.total)} عملية`
                    : "—"}
                </span>
              </div>

              <form
                className="filters-form"
                onSubmit={applyFilters}
              >
                <div className="filter-field search-field">
                  <label htmlFor="payment-search">البحث</label>
                  <input
                    id="payment-search"
                    type="search"
                    maxLength={120}
                    placeholder="رقم الرحلة أو اسم الراكب أو السائق أو الهاتف"
                    value={searchInput}
                    onChange={(event) =>
                      setSearchInput(event.target.value)
                    }
                  />
                </div>

                <div className="filter-field">
                  <label htmlFor="payment-status">حالة الدفع</label>
                  <select
                    id="payment-status"
                    value={status}
                    onChange={(event) => {
                      setLoading(true);
                      setError("");
                      setStatus(
                        event.target.value as
                          | CashPaymentQuery["status"]
                          | "",
                      );
                      setPage(1);
                    }}
                  >
                    <option value="">كل الحالات</option>
                    <option value="PAID">مدفوع</option>
                    <option value="PENDING">معلق</option>
                    <option value="FAILED">فشل</option>
                  </select>
                </div>

                <div className="filter-field">
                  <label htmlFor="date-from">من تاريخ</label>
                  <input
                    id="date-from"
                    type="date"
                    value={dateFrom}
                    onChange={(event) => {
                      setLoading(true);
                      setError("");
                      setDateFrom(event.target.value);
                      setPage(1);
                    }}
                  />
                </div>

                <div className="filter-field">
                  <label htmlFor="date-to">إلى تاريخ</label>
                  <input
                    id="date-to"
                    type="date"
                    value={dateTo}
                    onChange={(event) => {
                      setLoading(true);
                      setError("");
                      setDateTo(event.target.value);
                      setPage(1);
                    }}
                  />
                </div>

                <div className="filter-actions">
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={loading}
                  >
                    تطبيق البحث
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={resetFilters}
                  >
                    إعادة ضبط
                  </button>
                </div>
              </form>

              <div className="table-wrapper">
                <table className="payments-table">
                  <thead>
                    <tr>
                      <th>الرحلة</th>
                      <th>الراكب</th>
                      <th>السائق</th>
                      <th>قيمة الدفع</th>
                      <th>سعر الرحلة</th>
                      <th>العمولة</th>
                      <th>حالة الدفع</th>
                      <th>تاريخ الدفع</th>
                    </tr>
                  </thead>

                  <tbody>
                    {payments?.items.map((payment) => {
                      const statusInfo = paymentStatus(payment.status);

                      return (
                        <tr key={payment.id}>
                          <td className="ride-id">
                            {payment.ride.id}
                          </td>

                          <td>
                            <div className="person-cell">
                              <strong>
                                {payment.ride.rider.fullName || "بدون اسم"}
                              </strong>
                              <small dir="ltr">
                                {payment.ride.rider.phone}
                              </small>
                            </div>
                          </td>

                          <td>
                            {payment.ride.driver ? (
                              <div className="person-cell">
                                <strong>
                                  {payment.ride.driver.fullName || "بدون اسم"}
                                </strong>
                                <small dir="ltr">
                                  {payment.ride.driver.phone}
                                </small>
                              </div>
                            ) : (
                              <span className="empty-value">
                                غير محدد
                              </span>
                            )}
                          </td>

                          <td className="amount-cell">
                            {formatCurrency(payment.amount)}
                          </td>

                          <td>
                            {formatCurrency(payment.ride.fare)}
                          </td>

                          <td>
                            {formatCurrency(
                              payment.ride.commissionAmount,
                            )}
                          </td>

                          <td>
                            <span
                              className={`status-badge ${statusInfo.className}`}
                            >
                              {statusInfo.label}
                            </span>
                            <small className="ride-status">
                              {rideStatus(payment.ride.status)}
                            </small>
                          </td>

                          <td>{formatDate(payment.paidAt)}</td>
                        </tr>
                      );
                    })}

                    {payments && payments.items.length === 0 && (
                      <tr>
                        <td colSpan={8} className="empty-table">
                          لا توجد مدفوعات تطابق معايير البحث.
                        </td>
                      </tr>
                    )}

                    {!payments && loading && (
                      <tr>
                        <td colSpan={8} className="empty-table">
                          جارٍ تحميل المدفوعات...
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {payments && (
                <div className="pagination">
                  <span>
                    صفحة {formatNumber(payments.pagination.page)} من{" "}
                    {formatNumber(totalPages)}
                  </span>

                  <div className="pagination-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={loading || page <= 1}
                      onClick={() => {
                        setLoading(true);
                        setPage((current) => current - 1);
                      }}
                    >
                      السابقة
                    </button>

                    <button
                      type="button"
                      className="secondary-button"
                      disabled={
                        loading ||
                        page >= totalPages ||
                        totalPages === 0
                      }
                      onClick={() => {
                        setLoading(true);
                        setPage((current) => current + 1);
                      }}
                    >
                      التالية
                    </button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        <footer className="operations-footer">
          MISHWAR ADMINISTRATION
        </footer>
      </main>

      <style jsx>{`
        .operations-shell {
          display: flex;
          min-height: 100vh;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .operations-sidebar {
          position: fixed;
          z-index: 50;
          top: 0;
          right: 0;
          bottom: 0;
          width: 230px;
          overflow-y: auto;
          padding: 20px 14px;
          background: linear-gradient(180deg, #14364a, #0d2433);
          color: #fff;
          transform: translateX(105%);
          transition: transform 0.25s ease;
        }

        .operations-sidebar.sidebar-open {
          transform: translateX(0);
        }

        .sidebar-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 0 8px 6px;
        }

        .sidebar-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #fff;
          font-size: 21px;
          font-weight: 700;
        }

        .brand-mark {
          display: grid;
          width: 36px;
          height: 36px;
          place-items: center;
          border-radius: 11px;
          background: #0ea394;
          color: #fff;
          font-size: 19px;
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
          padding: 8px 12px;
          border-radius: 9px;
          color: #fff;
          font-size: 14px;
          line-height: 1.7;
          transition: background 0.18s ease;
        }

        .navigation-link:hover {
          background: #ffffff14;
        }

        .navigation-link.active {
          background: #087f75;
          font-weight: 700;
          box-shadow: inset -3px 0 0 #6ee7d8;
        }

        .operations-backdrop {
          position: fixed;
          z-index: 40;
          inset: 0;
          visibility: hidden;
          border: 0;
          background: #071b27a8;
          opacity: 0;
          transition: opacity 0.2s ease, visibility 0.2s ease;
        }

        .operations-backdrop.visible {
          visibility: visible;
          opacity: 1;
        }

        .operations-main {
          display: flex;
          flex: 1;
          min-width: 0;
          flex-direction: column;
          gap: 20px;
          padding: 28px;
        }

        .operations-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
          padding-bottom: 15px;
          border-bottom: 1px solid #e1eaea;
        }

        .topbar-leading {
          display: flex;
          flex: 1 1 350px;
          align-items: center;
          gap: 14px;
          min-width: 0;
        }

        .menu-toggle {
          display: flex;
          width: 44px;
          height: 44px;
          flex: 0 0 44px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #dce8e6;
          border-radius: 13px;
          background: #fff;
        }

        .menu-toggle span {
          width: 19px;
          height: 2px;
          border-radius: 4px;
          background: #173448;
        }

        .topbar-brand {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #173448;
          font-size: 17px;
          font-weight: 700;
        }

        .topbar-brand .brand-mark {
          width: 34px;
          height: 34px;
          font-size: 18px;
        }

        .topbar-search-label {
          color: #5b6b76;
          font-size: 13px;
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
        }

        .logout-button:disabled {
          cursor: not-allowed;
          opacity: 0.6;
        }

        .operations-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .operations-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 26px;
          font-weight: 700;
        }

        .operations-heading p {
          margin: 6px 0 0;
          color: #71808b;
          font-size: 13px;
          line-height: 1.8;
        }

        .refresh-button {
          min-height: 38px;
          padding: 7px 14px;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          background: #fff;
          color: #087f75;
          font-size: 13px;
          font-weight: 700;
        }

        .refresh-button:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .operations-section {
          display: flex;
          flex-direction: column;
          gap: 13px;
        }

        .section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .section-heading h2 {
          margin: 0;
          color: #0f2a3b;
          font-size: 18px;
        }

        .section-heading span {
          color: #84939a;
          font-size: 12px;
        }

        .operations-statistics {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .operation-stat-card {
          min-width: 0;
          padding: 17px;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow:
            0 1px 2px #1734480a,
            0 8px 24px #1734480f;
        }

        .stat-label {
          color: #5b6b76;
          font-size: 13px;
        }

        .stat-value {
          margin-top: 6px;
          color: #087f75;
          font-size: 30px;
          font-weight: 700;
          line-height: 1.5;
          overflow-wrap: anywhere;
        }

        .stat-value.compact-value {
          font-size: 22px;
        }

        .stat-value.warning-value {
          color: #a66a08;
        }

        .stat-value.danger-value {
          color: #b42318;
        }

        .stat-description {
          margin-top: 3px;
          color: #84939a;
          font-size: 11px;
          line-height: 1.7;
        }

        .operations-panel {
          min-width: 0;
          padding: 19px;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow:
            0 1px 2px #1734480a,
            0 8px 24px #1734480f;
        }

        .panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 17px;
        }

        .panel-heading h2 {
          margin: 0;
          color: #0f2a3b;
          font-size: 18px;
        }

        .panel-heading p {
          margin: 5px 0 0;
          color: #84939a;
          font-size: 12px;
          line-height: 1.7;
        }

        .record-count {
          padding: 5px 11px;
          border-radius: 99px;
          background: #dff1ef;
          color: #075e57;
          font-size: 12px;
          white-space: nowrap;
        }

        .filters-form {
          display: flex;
          align-items: flex-end;
          flex-wrap: wrap;
          gap: 11px;
          margin-bottom: 18px;
          padding: 14px;
          border: 1px solid #e8eeee;
          border-radius: 12px;
          background: #f8fbfb;
        }

        .filter-field {
          display: flex;
          flex: 1 1 145px;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
        }

        .filter-field.search-field {
          flex: 2 1 260px;
        }

        .filter-field label {
          color: #52616a;
          font-size: 12px;
          font-weight: 700;
        }

        .filter-field input,
        .filter-field select {
          width: 100%;
          min-width: 0;
          height: 40px;
          padding: 7px 10px;
          border: 1px solid #dbe5e4;
          border-radius: 9px;
          outline: none;
          background: #fff;
          color: #173448;
          font-size: 12px;
        }

        .filter-field input:focus,
        .filter-field select:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea3941a;
        }

        .filter-actions {
          display: flex;
          flex: 1 1 190px;
          gap: 7px;
        }

        .primary-button,
        .secondary-button {
          min-height: 38px;
          padding: 7px 12px;
          border-radius: 9px;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
        }

        .primary-button {
          border: 1px solid #087f75;
          background: #087f75;
          color: #fff;
        }

        .secondary-button {
          border: 1px solid #c9d8d7;
          background: #fff;
          color: #173448;
        }

        .primary-button:disabled,
        .secondary-button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .table-wrapper {
          width: 100%;
          overflow-x: auto;
          border-radius: 10px;
        }

        .payments-table {
          width: 100%;
          min-width: 900px;
          border-collapse: collapse;
          text-align: right;
          font-size: 13px;
        }

        .payments-table th {
          padding: 11px 8px;
          background: #f3f7f7;
          color: #5b6b76;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
        }

        .payments-table td {
          padding: 13px 8px;
          border-top: 1px solid #e8eeee;
          color: #34495a;
          vertical-align: middle;
        }

        .payments-table tbody tr:hover td {
          background: #f8fbfb;
        }

        .ride-id {
          direction: ltr;
          text-align: right;
          font-weight: 700;
          white-space: nowrap;
        }

        .person-cell {
          display: flex;
          min-width: 110px;
          flex-direction: column;
          gap: 4px;
        }

        .person-cell strong {
          color: #173448;
          font-size: 12px;
          font-weight: 700;
        }

        .person-cell small {
          color: #829098;
          font-size: 11px;
          text-align: right;
        }

        .amount-cell {
          color: #087f75 !important;
          font-weight: 700;
          white-space: nowrap;
        }

        .status-badge {
          display: inline-block;
          padding: 4px 10px;
          border-radius: 99px;
          font-size: 11px;
          white-space: nowrap;
        }

        .status-paid {
          background: #dff1ef;
          color: #075e57;
        }

        .status-pending {
          background: #fdf0d5;
          color: #7a4b00;
        }

        .status-failed {
          background: #fde8e6;
          color: #9b1c12;
        }

        .ride-status {
          display: block;
          margin-top: 5px;
          color: #84939a;
          font-size: 10px;
        }

        .empty-value {
          color: #a0aeb4;
        }

        .empty-table {
          padding: 35px 12px !important;
          color: #829098 !important;
          text-align: center;
        }

        .pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 16px;
          color: #71808b;
          font-size: 12px;
        }

        .pagination-actions {
          display: flex;
          gap: 8px;
        }

        .operations-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 15px;
          border: 1px solid #f2c9c5;
          border-radius: 12px;
          background: #fff4f2;
          color: #9b1c12;
          font-size: 13px;
        }

        .operations-error button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-weight: 700;
          white-space: nowrap;
        }

        .operations-loading {
          padding: 35px 15px;
          color: #71808b;
          text-align: center;
        }

        .operations-center {
          display: flex;
          min-height: 100vh;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: #f3f7f7;
          color: #173448;
          text-align: center;
        }

        .operations-footer {
          margin-top: auto;
          padding-top: 10px;
          color: #9aa6ad;
          font-size: 10px;
          letter-spacing: 1px;
          text-align: center;
          direction: ltr;
        }

        @media (min-width: 1100px) {
          .operations-sidebar {
            position: sticky;
            top: 0;
            right: auto;
            flex: 0 0 230px;
            height: 100vh;
            transform: none;
          }

          .sidebar-close,
          .operations-backdrop {
            display: none;
          }
        }

        @media (max-width: 1099px) {
          .operations-sidebar {
            position: fixed;
          }
        }

        @media (max-width: 1000px) {
          .operations-statistics {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 700px) {
          .operations-main {
            gap: 16px;
            padding: 14px 12px 22px;
          }

          .operations-topbar {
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

          .topbar-search-label {
            display: none;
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

          .operations-heading h1 {
            font-size: 23px;
          }

          .operations-statistics {
            gap: 10px;
          }

          .operation-stat-card {
            padding: 13px;
            border-radius: 14px;
          }

          .stat-label {
            font-size: 11px;
          }

          .stat-value {
            font-size: 25px;
          }

          .stat-value.compact-value {
            font-size: 19px;
          }

          .operations-panel {
            padding: 14px;
          }

          .filters-form {
            align-items: stretch;
          }

          .filter-field,
          .filter-field.search-field {
            flex: 1 1 100%;
          }

          .filter-actions {
            flex: 1 1 100%;
          }

          .filter-actions button {
            flex: 1;
          }

          .operations-error {
            align-items: flex-start;
            flex-direction: column;
          }
        }

        @media (max-width: 380px) {
          .topbar-brand {
            display: none;
          }

          .operations-statistics {
            gap: 8px;
          }

          .operation-stat-card {
            padding: 10px;
          }

          .stat-value {
            font-size: 22px;
          }

          .stat-value.compact-value {
            font-size: 17px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          *,
          *::before,
          *::after {
            transition-duration: 0.01ms !important;
            animation-duration: 0.01ms !important;
          }
        }
      `}</style>
    </div>
  );
}
