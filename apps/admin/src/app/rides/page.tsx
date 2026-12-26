"use client";

import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";

type RideItem = {
  id: string;
  status: string;
  vehicleType: string;
  pickupAddress: string | null;
  dropoffAddress: string | null;
  estimatedDistanceKm: number | string | null;
  estimatedDurationMin: number | null;
  estimatedFare: number | string | null;
  finalFare: number | string | null;
  paymentMethod: string;
  requestedAt: string;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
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
  } | null;
  payment: {
    id: string;
    amount: number | string;
    method: string;
    status: string;
    paidAt: string | null;
  } | null;
};

type RideDetails = {
  id: string;
  status: string;
  vehicleType: string;
  pickupLat: number | string;
  pickupLng: number | string;
  pickupAddress: string | null;
  dropoffLat: number | string;
  dropoffLng: number | string;
  dropoffAddress: string | null;
  estimatedDistanceKm: number | string | null;
  estimatedDurationMin: number | null;
  estimatedFare: number | string | null;
  appliedPricePerKm: number | string | null;
  appliedMinimumFare: number | string | null;
  appliedCommissionPercent: number | string | null;
  actualDistanceKm: number | string | null;
  actualDurationMin: number | null;
  finalFare: number | string | null;
  commissionAmount: number | string | null;
  driverEarning: number | string | null;
  paymentMethod: string;
  cancelReason: string | null;
  requestedAt: string;
  acceptedAt: string | null;
  arrivedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  rider: {
    id: string;
    fullName: string | null;
    phone: string;
    status: string;
  };
  driver: {
    id: string;
    status: string;
    user: {
      id: string;
      fullName: string | null;
      phone: string;
      status: string;
    };
    vehicles: {
      id: string;
      make: string;
      model: string;
      year: number;
      color: string;
      plateNumber: string;
      vehicleType: string;
    }[];
  } | null;
  payment: {
    id: string;
    amount: number | string;
    method: string;
    status: string;
    paidAt: string | null;
    createdAt: string;
  } | null;
};

type RidesResponse = {
  items: RideItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type AdminUser = {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
};

const navigation = [
  {
    title: "التشغيل",
    items: [
      { label: "الرئيسية", href: "/dashboard" },
      { label: "الخريطة المباشرة", href: "/map" },
      { label: "الرحلات", href: "/rides", active: true },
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

const statusLabels: Record<string, string> = {
  REQUESTED: "بانتظار سائق",
  ACCEPTED: "تم القبول",
  DRIVER_ARRIVED: "السائق وصل",
  IN_PROGRESS: "جارية",
  COMPLETED: "مكتملة",
  CANCELLED_BY_RIDER: "ألغيت بواسطة الراكب",
  CANCELLED_BY_DRIVER: "ألغيت بواسطة السائق",
  NO_DRIVERS_FOUND: "بلا سائقين",
};

const vehicleLabels: Record<string, string> = {
  ECONOMY: "اقتصادية",
  COMFORT: "مريحة",
  FAMILY: "عائلية",
  WOMEN: "نسائية",
  GOODS: "نقل بضائع",
  MOTORCYCLE: "دراجة نارية",
};

const paymentMethodLabels: Record<string, string> = {
  CASH: "نقداً",
  WALLET: "المحفظة",
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: "قيد الانتظار",
  PAID: "مدفوع",
  FAILED: "فشل الدفع",
};

function formatNumber(
  value: number | string | null | undefined,
) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return new Intl.NumberFormat("ar-LY", {
    maximumFractionDigits: 2,
  }).format(number);
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تحميل البيانات.";
}

async function readResponse(response: Response) {
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? String(data.message)
        : "تعذر تنفيذ الطلب.";

    throw new Error(message);
  }

  return data;
}

async function fetchRides(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<RidesResponse> {
  const response = await fetch(
    `/api/admin/rides?${params.toString()}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: {
        Accept: "application/json",
      },
    },
  );

  const data = await readResponse(response);

  if (
    typeof data !== "object" ||
    data === null ||
    !("items" in data) ||
    !Array.isArray(data.items) ||
    !("pagination" in data)
  ) {
    throw new Error("استجابة الرحلات غير صحيحة.");
  }

  return data as RidesResponse;
}

async function fetchRideDetails(
  rideId: string,
): Promise<RideDetails> {
  const response = await fetch(
    `/api/admin/rides/${encodeURIComponent(rideId)}`,
    {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
      },
    },
  );

  const data = await readResponse(response);

  if (
    typeof data !== "object" ||
    data === null ||
    !("id" in data) ||
    !("requestedAt" in data)
  ) {
    throw new Error("بيانات تفاصيل الرحلة غير صحيحة.");
  }

  return data as RideDetails;
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    REQUESTED: "status-waiting",
    ACCEPTED: "status-active",
    DRIVER_ARRIVED: "status-active",
    IN_PROGRESS: "status-active",
    COMPLETED: "status-completed",
    CANCELLED_BY_RIDER: "status-cancelled",
    CANCELLED_BY_DRIVER: "status-cancelled",
    NO_DRIVERS_FOUND: "status-neutral",
  };

  return (
    <span className={`status-badge ${styles[status] ?? "status-neutral"}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

function DetailItem({
  label,
  value,
  direction,
}: {
  label: string;
  value: string;
  direction?: "ltr" | "rtl";
}) {
  return (
    <div className="detail-item">
      <span className="detail-label">{label}</span>
      <strong dir={direction ?? "auto"}>{value || "—"}</strong>
    </div>
  );
}

export default function RidesPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [rides, setRides] = useState<RideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });

  const [selectedId, setSelectedId] = useState("");
  const [selected, setSelected] = useState<RideDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");

  const beginListRequest = useCallback(() => {
    setLoading(true);
    setError("");
  }, []);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const response = await fetch("/api/auth/admin/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        const data = await response.json().catch(() => null);

        if (!active) return;

        if (
          !response.ok ||
          !data?.success ||
          data.user?.role !== "ADMIN"
        ) {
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

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();

    params.set("page", String(page));
    params.set("limit", "20");

    if (appliedSearch.trim()) {
      params.set("search", appliedSearch.trim());
    }

    if (status !== "ALL") {
      params.set("status", status);
    }

    if (dateFrom) {
      params.set("dateFrom", dateFrom);
    }

    if (dateTo) {
      params.set("dateTo", dateTo);
    }

    fetchRides(params, controller.signal)
      .then((result) => {
        setRides(result.items);
        setPagination(result.pagination);

        if (
          selectedId &&
          !result.items.some((ride) => ride.id === selectedId)
        ) {
          setSelectedId("");
          setSelected(null);
        }
      })
      .catch((exception: unknown) => {
        if (!controller.signal.aborted) {
          setError(getErrorMessage(exception));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [
    page,
    appliedSearch,
    status,
    dateFrom,
    dateTo,
    reloadKey,
    selectedId,
  ]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    beginListRequest();
    setPage(1);
    setAppliedSearch(search.trim());
  };

  const resetFilters = () => {
    setSearch("");
    setAppliedSearch("");
    setStatus("ALL");
    setDateFrom("");
    setDateTo("");
    setPage(1);
    beginListRequest();
    setReloadKey((current) => current + 1);
  };

  const openDetails = async (rideId: string) => {
    setSelectedId(rideId);
    setSelected(null);
    setDetailsError("");
    setDetailsLoading(true);

    try {
      const result = await fetchRideDetails(rideId);
      setSelected(result);
    } catch (exception: unknown) {
      setDetailsError(getErrorMessage(exception));
    } finally {
      setDetailsLoading(false);
    }
  };

  const logout = async () => {
    setLoggingOut(true);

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
  };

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

  if (checking) {
    return (
      <main className="page-center" dir="rtl">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page-center" dir="rtl">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  return (
    <div className="rides-shell" dir="rtl">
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
            onClick={() => setMenuOpen(false)}
            aria-label="إغلاق القائمة"
          >
            ×
          </button>
        </div>

        {navigation.map((group) => (
          <div className="nav-group" key={group.title}>
            <div className="nav-group-title">{group.title}</div>

            {group.items.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`nav-link ${item.active ? "nav-link-active" : ""}`}
                onClick={() => setMenuOpen(false)}
                tabIndex={menuOpen ? 0 : -1}
              >
                {item.label}
              </a>
            ))}
          </div>
        ))}

        <div className="sidebar-footer">
          <div className="admin-avatar">م</div>

          <div className="admin-identity">
            <strong>{user.fullName || "مشرف الإدارة"}</strong>
            <span>مدير النظام</span>
          </div>

          <button
            type="button"
            className="logout-button"
            onClick={() => void logout()}
            disabled={loggingOut}
          >
            {loggingOut ? "..." : "خروج"}
          </button>
        </div>
      </aside>

      <main className="rides-main">
        <header className="topbar">
          <div className="topbar-start">
            <button
              type="button"
              className="menu-button"
              aria-label="فتح القائمة"
              aria-expanded={menuOpen}
              aria-controls="admin-navigation"
              onClick={() => setMenuOpen(true)}
            >
              <span />
              <span />
              <span />
            </button>

            <form className="global-search" onSubmit={applyFilters}>
              <span className="search-icon">⌕</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="ابحث عن رحلة أو سائق أو هاتف"
                aria-label="البحث العام"
                maxLength={120}
              />
            </form>
          </div>

          <div className="topbar-end">
            <span className="system-status">
              <span className="system-dot" />
              النظام يعمل
            </span>

            <div className="topbar-user">
              <span className="topbar-avatar">م</span>
              <span>{user.fullName || "مشرف الإدارة"}</span>
            </div>
          </div>
        </header>

        <div className="page-heading">
          <h1>إدارة الرحلات</h1>
        </div>

        <form className="filters-row" onSubmit={applyFilters}>
          <label className="filter-field search-field">
            <span>البحث</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="رقم الرحلة أو الهاتف"
              maxLength={120}
            />
          </label>

          <label className="filter-field">
            <span>الحالة</span>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="ALL">كل الحالات</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>من تاريخ</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </label>

          <label className="filter-field">
            <span>إلى تاريخ</span>
            <input
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
              min={dateFrom || undefined}
            />
          </label>

          <div className="filter-actions">
            <button
              type="submit"
              className="primary-button"
              disabled={loading}
            >
              بحث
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

        {error && (
          <div className="error-panel" role="alert">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                beginListRequest();
                setReloadKey((current) => current + 1);
              }}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        <section className="workspace">
          <article className="rides-list-panel">
            <div className="panel-heading">
              <div>
                <h2>سجل الرحلات</h2>
                <p>
                  {formatNumber(pagination.total)} رحلة
                </p>
              </div>

              <span className="live-indicator">
                <span className="system-dot" />
                بيانات النظام
              </span>
            </div>

            {loading ? (
              <div className="empty-state">
                <span className="loading-spinner" />
                <strong>جارٍ تحميل الرحلات</strong>
              </div>
            ) : rides.length === 0 ? (
              <div className="empty-state">
                <span className="empty-icon">⌕</span>
                <strong>لا توجد رحلات مطابقة</strong>
                <p>
                  لا توجد نتائج للبحث أو الفلاتر الحالية.
                </p>
              </div>
            ) : (
              <div className="table-scroll">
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
                    {rides.map((ride) => (
                      <tr
                        key={ride.id}
                        className={
                          selectedId === ride.id ? "selected-row" : ""
                        }
                        onClick={() => void openDetails(ride.id)}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" ||
                            event.key === " "
                          ) {
                            event.preventDefault();
                            void openDetails(ride.id);
                          }
                        }}
                        tabIndex={0}
                        aria-label={`عرض تفاصيل الرحلة ${ride.id}`}
                      >
                        <td>
                          <strong className="ride-reference">
                            {ride.id}
                          </strong>
                          <span className="ride-route">
                            <span>من:</span>{" "}
                            {ride.pickupAddress || "غير محدد"}
                          </span>
                          <span className="ride-route">
                            <span>إلى:</span>{" "}
                            {ride.dropoffAddress || "غير محدد"}
                          </span>
                          <span className="ride-date">
                            {formatDate(ride.requestedAt)}
                          </span>
                        </td>

                        <td>
                          <StatusBadge status={ride.status} />
                        </td>

                        <td>
                          <strong>
                            {ride.rider.fullName || "بدون اسم"}
                          </strong>
                          <span className="cell-subtext" dir="ltr">
                            {ride.rider.phone}
                          </span>
                        </td>

                        <td>
                          {ride.driver ? (
                            <>
                              <strong>
                                {ride.driver.user.fullName || "بدون اسم"}
                              </strong>
                              <span className="cell-subtext" dir="ltr">
                                {ride.driver.user.phone}
                              </span>
                            </>
                          ) : (
                            <span className="unassigned">
                              لم يحدد بعد
                            </span>
                          )}
                        </td>

                        <td>
                          <strong className="fare-value">
                            {formatNumber(
                              ride.finalFare ?? ride.estimatedFare,
                            )}
                          </strong>
                          <span className="cell-subtext">د.ل</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="pagination">
              <span>
                إجمالي النتائج: {formatNumber(pagination.total)}
              </span>

              <div className="pagination-controls">
                <button
                  type="button"
                  disabled={loading || page <= 1}
                  onClick={() => {
                    beginListRequest();
                    setPage((current) => Math.max(1, current - 1));
                  }}
                >
                  السابق
                </button>

                <strong>
                  {formatNumber(page)} من{" "}
                  {formatNumber(pagination.totalPages)}
                </strong>

                <button
                  type="button"
                  disabled={
                    loading ||
                    pagination.totalPages === 0 ||
                    page >= pagination.totalPages
                  }
                  onClick={() => {
                    beginListRequest();
                    setPage((current) => current + 1);
                  }}
                >
                  التالي
                </button>
              </div>
            </div>
          </article>

          <aside className="details-panel">
            <div className="panel-heading">
              <div>
                <h2>تفاصيل الرحلة</h2>
                <p>بيانات الرحلة المحددة</p>
              </div>

              <span className="details-icon">⌕</span>
            </div>

            {detailsLoading ? (
              <div className="details-empty">
                <span className="loading-spinner" />
                <strong>جارٍ تحميل التفاصيل</strong>
              </div>
            ) : detailsError ? (
              <div className="details-empty">
                <strong>تعذر تحميل التفاصيل</strong>
                <p>{detailsError}</p>
                {selectedId && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void openDetails(selectedId)}
                  >
                    إعادة المحاولة
                  </button>
                )}
              </div>
            ) : !selected ? (
              <div className="details-empty">
                <span className="empty-icon">▤</span>
                <strong>اختر رحلة من الجدول</strong>
                <p>
                  ستظهر هنا معلومات الراكب والسائق والسعر وتوقيتات الرحلة.
                </p>
              </div>
            ) : (
              <div className="details-content">
                <div className="selected-ride-header">
                  <strong dir="ltr">{selected.id}</strong>
                  <StatusBadge status={selected.status} />
                  <span className="selected-date">
                    {formatDate(selected.requestedAt)}
                  </span>
                </div>

                <h3>معلومات الرحلة</h3>

                <div className="detail-grid">
                  <DetailItem
                    label="نوع المركبة"
                    value={vehicleLabels[selected.vehicleType] ?? selected.vehicleType}
                  />
                  <DetailItem
                    label="السعر التقديري"
                    value={`${formatNumber(selected.estimatedFare)} د.ل`}
                  />
                  <DetailItem
                    label="المسافة المقدرة"
                    value={`${formatNumber(selected.estimatedDistanceKm)} كم`}
                  />
                  <DetailItem
                    label="المدة المقدرة"
                    value={
                      selected.estimatedDurationMin === null
                        ? "—"
                        : `${formatNumber(selected.estimatedDurationMin)} دقيقة`
                    }
                  />
                  <DetailItem
                    label="السعر النهائي"
                    value={`${formatNumber(selected.finalFare)} د.ل`}
                  />
                  <DetailItem
                    label="طريقة الدفع"
                    value={
                      paymentMethodLabels[selected.paymentMethod] ??
                      selected.paymentMethod
                    }
                  />
                </div>

                <h3>الموقع</h3>

                <div className="detail-grid">
                  <DetailItem
                    label="نقطة الانطلاق"
                    value={selected.pickupAddress || "غير محدد"}
                  />
                  <DetailItem
                    label="الوجهة"
                    value={selected.dropoffAddress || "غير محدد"}
                  />
                </div>

                <h3>الراكب</h3>

                <div className="detail-grid">
                  <DetailItem
                    label="الاسم"
                    value={selected.rider.fullName || "بدون اسم"}
                  />
                  <DetailItem
                    label="رقم الهاتف"
                    value={selected.rider.phone}
                    direction="ltr"
                  />
                  <DetailItem
                    label="حالة الحساب"
                    value={selected.rider.status}
                  />
                </div>

                <h3>السائق</h3>

                {selected.driver ? (
                  <>
                    <div className="detail-grid">
                      <DetailItem
                        label="الاسم"
                        value={selected.driver.user.fullName || "بدون اسم"}
                      />
                      <DetailItem
                        label="رقم الهاتف"
                        value={selected.driver.user.phone}
                        direction="ltr"
                      />
                      <DetailItem
                        label="حالة السائق"
                        value={selected.driver.status}
                      />
                    </div>

                    {selected.driver.vehicles.length > 0 && (
                      <div className="vehicle-list">
                        {selected.driver.vehicles.map((vehicle) => (
                          <div className="vehicle-card" key={vehicle.id}>
                            <strong>
                              {vehicle.make} {vehicle.model} ({vehicle.year})
                            </strong>
                            <span>
                              {vehicle.color} · {vehicle.plateNumber}
                            </span>
                            <span>
                              {vehicleLabels[vehicle.vehicleType] ??
                                vehicle.vehicleType}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="muted-message">
                    لم يتم تعيين سائق لهذه الرحلة.
                  </p>
                )}

                <h3>الدفع</h3>

                {selected.payment ? (
                  <div className="detail-grid">
                    <DetailItem
                      label="المبلغ"
                      value={`${formatNumber(selected.payment.amount)} د.ل`}
                    />
                    <DetailItem
                      label="طريقة الدفع"
                      value={
                        paymentMethodLabels[selected.payment.method] ??
                        selected.payment.method
                      }
                    />
                    <DetailItem
                      label="حالة الدفع"
                      value={
                        paymentStatusLabels[selected.payment.status] ??
                        selected.payment.status
                      }
                    />
                    <DetailItem
                      label="تاريخ الدفع"
                      value={formatDate(selected.payment.paidAt)}
                    />
                  </div>
                ) : (
                  <p className="muted-message">
                    لا توجد عملية دفع مسجلة لهذه الرحلة.
                  </p>
                )}

                <h3>التوقيتات</h3>

                <div className="detail-grid">
                  <DetailItem
                    label="طلب الرحلة"
                    value={formatDate(selected.requestedAt)}
                  />
                  <DetailItem
                    label="قبول الرحلة"
                    value={formatDate(selected.acceptedAt)}
                  />
                  <DetailItem
                    label="وصول السائق"
                    value={formatDate(selected.arrivedAt)}
                  />
                  <DetailItem
                    label="بدء الرحلة"
                    value={formatDate(selected.startedAt)}
                  />
                  <DetailItem
                    label="اكتمال الرحلة"
                    value={formatDate(selected.completedAt)}
                  />
                  <DetailItem
                    label="إلغاء الرحلة"
                    value={formatDate(selected.cancelledAt)}
                  />
                </div>

                {selected.cancelReason && (
                  <>
                    <h3>سبب الإلغاء</h3>
                    <div className="cancel-reason">
                      {selected.cancelReason}
                    </div>
                  </>
                )}

                <div className="read-only-notice">
                  هذه الشاشة مخصصة للعرض والمتابعة فقط. لا يتم تعديل الرحلة
                  أو تغيير حالتها من هنا.
                </div>
              </div>
            )}
          </aside>
        </section>
      </main>

      <style jsx global>{`
        * {
          box-sizing: border-box;
        }

        html,
        body {
          margin: 0;
          min-height: 100%;
          background: #f3f7f7;
        }

        body {
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .rides-shell {
          min-height: 100vh;
          background: #f3f7f7;
          color: #173448;
          direction: rtl;
        }

        .rides-main {
          width: 100%;
          min-height: 100vh;
          padding: 0 28px 28px;
          margin: 0;
        }

        .topbar {
          min-height: 76px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          border-bottom: 1px solid #e1eaea;
          margin-bottom: 25px;
        }

        .topbar-start,
        .topbar-end {
          display: flex;
          align-items: center;
          gap: 15px;
          min-width: 0;
        }

        .menu-button {
          width: 40px;
          height: 40px;
          flex: 0 0 auto;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          gap: 5px;
          border: 1px solid #e1eaea;
          border-radius: 11px;
          background: #fff;
          cursor: pointer;
        }

        .menu-button span {
          width: 17px;
          height: 2px;
          border-radius: 2px;
          background: #173448;
        }

        .global-search {
          width: min(360px, 38vw);
          height: 42px;
          display: flex;
          align-items: center;
          gap: 9px;
          padding: 0 12px;
          border: 1px solid #e1eaea;
          border-radius: 11px;
          background: #fff;
        }

        .search-icon {
          color: #82919a;
          font-size: 22px;
          line-height: 1;
        }

        .global-search input {
          width: 100%;
          min-width: 0;
          border: 0;
          outline: 0;
          background: transparent;
          color: #173448;
          font: inherit;
          font-size: 12px;
        }

        .global-search input::placeholder {
          color: #91a0a7;
        }

        .system-status {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 8px 12px;
          border: 1px solid #dcece8;
          border-radius: 30px;
          background: #edf8f5;
          color: #087f75;
          font-size: 11px;
          white-space: nowrap;
        }

        .system-dot {
          width: 7px;
          height: 7px;
          display: inline-block;
          flex: 0 0 auto;
          border-radius: 50%;
          background: #0ea394;
        }

        .topbar-user {
          display: flex;
          align-items: center;
          gap: 9px;
          color: #173448;
          font-size: 12px;
          font-weight: 600;
          white-space: nowrap;
        }

        .topbar-avatar,
        .admin-avatar {
          width: 34px;
          height: 34px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #e2f1ef;
          color: #087f75;
          font-weight: 700;
        }

        .page-heading {
          margin-bottom: 19px;
        }

        .page-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 26px;
          font-weight: 700;
          letter-spacing: 0;
        }

        button,
        input,
        select {
          font-family: inherit;
        }

        button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .filters-row {
          display: flex;
          align-items: end;
          flex-wrap: wrap;
          gap: 16px;
          margin-bottom: 19px;
          padding: 17px 19px;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow: 0 1px 2px #1734480a, 0 8px 24px #1734480f;
        }

        .filter-field {
          min-width: 145px;
          flex: 1 1 145px;
          display: grid;
          gap: 7px;
        }

        .filter-field.search-field {
          flex: 2 1 220px;
        }

        .filter-field > span {
          color: #526675;
          font-size: 11px;
          font-weight: 700;
        }

        .filter-field input,
        .filter-field select {
          width: 100%;
          height: 40px;
          min-width: 0;
          padding: 8px 10px;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          outline: none;
          background: #fff;
          color: #173448;
          font-size: 12px;
        }

        .filter-field input:focus,
        .filter-field select:focus,
        .global-search:focus-within {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea39418;
        }

        .filter-actions {
          display: flex;
          align-items: center;
          gap: 7px;
        }

        .primary-button,
        .secondary-button {
          min-height: 40px;
          padding: 8px 16px;
          border-radius: 10px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }

        .primary-button {
          border: 1px solid #087f75;
          background: #087f75;
          color: #fff;
        }

        .secondary-button {
          border: 1px solid #dbe5e4;
          background: #fff;
          color: #173448;
        }

        .workspace {
          display: flex;
          align-items: flex-start;
          gap: 16px;
        }

        .rides-list-panel,
        .details-panel {
          min-width: 0;
          overflow: hidden;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow: 0 1px 2px #1734480a, 0 8px 24px #1734480f;
        }

        .rides-list-panel {
          flex: 3 1 460px;
        }

        .details-panel {
          flex: 1 1 260px;
        }

        .panel-heading {
          min-height: 72px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 15px 18px;
          border-bottom: 1px solid #edf1f1;
        }

        .panel-heading h2 {
          margin: 0;
          color: #0f2a3b;
          font-size: 16px;
        }

        .panel-heading p {
          margin: 5px 0 0;
          color: #71808b;
          font-size: 11px;
        }

        .live-indicator {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: #087f75;
          font-size: 10px;
          white-space: nowrap;
        }

        .details-icon {
          width: 35px;
          height: 35px;
          display: grid;
          place-items: center;
          border-radius: 11px;
          background: #e4f3f1;
          color: #087f75;
          font-size: 22px;
        }

        .table-scroll {
          width: 100%;
          overflow-x: auto;
        }

        .rides-table {
          width: 100%;
          min-width: 660px;
          border-collapse: collapse;
          text-align: right;
          font-size: 12px;
        }

        .rides-table th {
          padding: 12px 10px;
          background: #f3f7f7;
          color: #5b6b76;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
        }

        .rides-table td {
          padding: 13px 10px;
          border-bottom: 1px solid #edf1f1;
          vertical-align: middle;
        }

        .rides-table tbody tr {
          cursor: pointer;
          transition: background 0.15s ease;
        }

        .rides-table tbody tr:hover td {
          background: #f8fbfb;
        }

        .rides-table tbody tr.selected-row td {
          background: #eaf6f4;
        }

        .rides-table tbody tr:focus-visible {
          outline: 2px solid #0ea394;
          outline-offset: -2px;
        }

        .rides-table td strong {
          display: block;
          color: #173448;
          font-size: 12px;
          font-weight: 700;
        }

        .ride-reference {
          direction: ltr;
          text-align: right;
          overflow-wrap: anywhere;
        }

        .ride-route {
          display: block;
          max-width: 180px;
          margin-top: 5px;
          color: #526675;
          font-size: 10px;
          line-height: 1.7;
          overflow-wrap: anywhere;
        }

        .ride-route span {
          color: #087f75;
        }

        .ride-date,
        .cell-subtext {
          display: block;
          margin-top: 5px;
          color: #82919a;
          font-size: 10px;
          white-space: nowrap;
        }

        .unassigned {
          color: #82919a;
          font-size: 11px;
        }

        .fare-value {
          color: #087f75 !important;
          font-size: 14px !important;
        }

        .status-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 5px 9px;
          border-radius: 30px;
          font-size: 10px;
          font-weight: 700;
          white-space: nowrap;
        }

        .status-waiting {
          background: #fdf0d5;
          color: #7a4b00;
        }

        .status-active {
          background: #dff1ef;
          color: #075e57;
        }

        .status-completed {
          background: #e4f4e9;
          color: #16794c;
        }

        .status-cancelled {
          background: #fde8e6;
          color: #9b1c12;
        }

        .status-neutral {
          background: #e8eeee;
          color: #34495a;
        }

        .pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          padding: 14px 17px;
          border-top: 1px solid #edf1f1;
          color: #71808b;
          font-size: 11px;
        }

        .pagination-controls {
          display: flex;
          align-items: center;
          gap: 9px;
        }

        .pagination-controls button {
          min-height: 33px;
          padding: 6px 12px;
          border: 1px solid #dbe5e4;
          border-radius: 9px;
          background: #fff;
          color: #173448;
          font-size: 11px;
          cursor: pointer;
        }

        .pagination-controls strong {
          color: #173448;
          font-size: 11px;
          white-space: nowrap;
        }

        .empty-state,
        .details-empty {
          min-height: 210px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 9px;
          padding: 25px;
          text-align: center;
          color: #71808b;
        }

        .empty-state strong,
        .details-empty strong {
          color: #173448;
          font-size: 13px;
        }

        .empty-state p,
        .details-empty p {
          max-width: 280px;
          margin: 0;
          font-size: 11px;
          line-height: 1.8;
        }

        .empty-icon {
          color: #0ea394;
          font-size: 32px;
        }

        .loading-spinner {
          width: 23px;
          height: 23px;
          border: 2px solid #d8e9e6;
          border-top-color: #087f75;
          border-radius: 50%;
          animation: rides-spin 0.8s linear infinite;
        }

        @keyframes rides-spin {
          to {
            transform: rotate(360deg);
          }
        }

        .details-content {
          max-height: 900px;
          overflow-y: auto;
          padding: 15px;
        }

        .selected-ride-header {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 9px;
          padding: 14px;
          border-radius: 12px;
          background: #f3f8f7;
        }

        .selected-ride-header > strong {
          color: #173448;
          font-size: 12px;
          overflow-wrap: anywhere;
        }

        .selected-date {
          color: #71808b;
          font-size: 10px;
        }

        .details-content h3 {
          margin: 22px 0 11px;
          padding-bottom: 8px;
          border-bottom: 1px solid #e8eeee;
          color: #0f2a3b;
          font-size: 13px;
        }

        .detail-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
        }

        .detail-item {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 6px;
          padding: 10px;
          border-radius: 10px;
          background: #f7f9f9;
        }

        .detail-label {
          color: #71808b;
          font-size: 10px;
        }

        .detail-item strong {
          color: #173448;
          font-size: 11px;
          line-height: 1.7;
          overflow-wrap: anywhere;
        }

        .vehicle-list {
          display: grid;
          gap: 9px;
          margin-top: 10px;
        }

        .vehicle-card {
          display: grid;
          gap: 5px;
          padding: 12px;
          border: 1px solid #e6eded;
          border-radius: 11px;
          color: #526675;
          font-size: 11px;
        }

        .vehicle-card strong {
          color: #173448;
          font-size: 12px;
        }

        .muted-message {
          color: #71808b;
          font-size: 11px;
          line-height: 1.8;
        }

        .cancel-reason {
          padding: 12px;
          border-radius: 10px;
          background: #fff0ef;
          color: #a52a22;
          font-size: 12px;
          line-height: 1.8;
        }

        .read-only-notice {
          margin-top: 20px;
          padding: 12px;
          border-radius: 10px;
          background: #eaf6f4;
          color: #087f75;
          font-size: 10px;
          line-height: 1.9;
        }

        .error-panel {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          margin-bottom: 15px;
          padding: 13px;
          border: 1px solid #f2d1ce;
          border-radius: 11px;
          background: #fff0ef;
          color: #a52a22;
          font-size: 12px;
        }

        .error-panel button {
          padding: 7px 11px;
          border: 1px solid #e9c4c0;
          border-radius: 8px;
          background: #fff;
          color: #a52a22;
          cursor: pointer;
        }

        .menu-backdrop {
          position: fixed;
          inset: 0;
          z-index: 80;
          visibility: hidden;
          opacity: 0;
          border: 0;
          background: #071c2a99;
          transition: opacity 0.2s ease, visibility 0.2s ease;
        }

        .menu-backdrop.visible {
          visibility: visible;
          opacity: 1;
        }

        .dashboard-sidebar {
          position: fixed;
          top: 0;
          right: 0;
          bottom: 0;
          z-index: 90;
          width: min(290px, 86vw);
          display: flex;
          flex-direction: column;
          overflow-y: auto;
          padding: 18px 14px;
          background: linear-gradient(180deg, #14364a, #0d2433);
          color: #fff;
          box-shadow: -15px 0 45px #071c2a25;
          transform: translateX(110%);
          transition: transform 0.24s ease;
        }

        .dashboard-sidebar.sidebar-open {
          transform: translateX(0);
        }

        .sidebar-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 4px 7px 19px;
        }

        .sidebar-brand {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #fff;
          text-decoration: none;
          font-size: 20px;
          font-weight: 700;
        }

        .brand-mark {
          width: 36px;
          height: 36px;
          display: grid;
          place-items: center;
          border-radius: 11px;
          background: #0ea394;
        }

        .sidebar-close {
          width: 34px;
          height: 34px;
          border: 1px solid #ffffff25;
          border-radius: 9px;
          background: #ffffff10;
          color: #fff;
          font-size: 22px;
          cursor: pointer;
        }

        .nav-group {
          margin-bottom: 11px;
        }

        .nav-group-title {
          padding: 10px 12px 6px;
          color: #8fb3b8;
          font-size: 11px;
        }

        .nav-link {
          display: block;
          margin: 2px 0;
          padding: 10px 12px;
          border-radius: 9px;
          color: #fff;
          text-decoration: none;
          font-size: 13px;
          transition: background 0.15s ease;
        }

        .nav-link:hover {
          background: #ffffff14;
        }

        .nav-link-active {
          background: #087f75;
          font-weight: 700;
          box-shadow: inset -3px 0 0 #6ee7d8;
        }

        .sidebar-footer {
          display: flex;
          align-items: center;
          gap: 9px;
          margin-top: auto;
          padding: 16px 5px 5px;
          border-top: 1px solid #ffffff20;
        }

        .admin-identity {
          min-width: 0;
          flex: 1;
          display: grid;
          gap: 3px;
        }

        .admin-identity strong {
          overflow: hidden;
          color: #fff;
          font-size: 11px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .admin-identity span {
          color: #a6c2c4;
          font-size: 10px;
        }

        .logout-button {
          padding: 7px 10px;
          border: 1px solid #ffffff30;
          border-radius: 8px;
          background: transparent;
          color: #fff;
          font-size: 10px;
          cursor: pointer;
        }

        .page-center {
          min-height: 100vh;
          display: grid;
          place-items: center;
          padding: 20px;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        button:focus-visible,
        a:focus-visible,
        input:focus-visible,
        select:focus-visible {
          outline: 2px solid #0ea394;
          outline-offset: 2px;
        }

        @media (max-width: 950px) {
          .workspace {
            flex-direction: column;
          }

          .rides-list-panel,
          .details-panel {
            width: 100%;
            flex: 1 1 auto;
          }

          .details-content {
            max-height: none;
          }
        }

        @media (max-width: 650px) {
          .rides-main {
            padding: 0 13px 18px;
          }

          .topbar {
            min-height: 68px;
            gap: 8px;
          }

          .topbar-start,
          .topbar-end {
            gap: 7px;
          }

          .global-search {
            width: min(230px, 43vw);
          }

          .global-search input {
            font-size: 10px;
          }

          .topbar-user > span:last-child {
            display: none;
          }

          .system-status {
            padding: 6px 8px;
            font-size: 9px;
          }

          .page-heading h1 {
            font-size: 23px;
          }

          .filters-row {
            gap: 11px;
            padding: 13px;
          }

          .filter-field {
            min-width: calc(50% - 6px);
            flex: 1 1 calc(50% - 6px);
          }

          .filter-field.search-field {
            min-width: 100%;
            flex: 1 1 100%;
          }

          .filter-actions {
            width: 100%;
          }

          .filter-actions button {
            flex: 1;
          }

          .panel-heading {
            padding: 13px;
          }

          .live-indicator {
            font-size: 9px;
          }

          .detail-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 380px) {
          .filter-field {
            min-width: 100%;
            flex-basis: 100%;
          }

          .detail-grid {
            grid-template-columns: 1fr;
          }

          .pagination {
            align-items: flex-start;
            flex-direction: column;
          }
        }
      `}</style>
    </div>
  );
}
