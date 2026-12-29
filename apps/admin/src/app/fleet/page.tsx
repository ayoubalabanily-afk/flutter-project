"use client";

import {
  useEffect,
  useState,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";

type AdminUser = {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type VehicleItem = {
  id: string;
  driverId: string;
  make: string;
  model: string;
  year: number;
  color: string;
  plateNumber: string;
  vehicleType: string;
  isActive: boolean;
  createdAt: string;
  driver: {
    id: string;
    status: string;
    user: {
      id: string;
      fullName: string | null;
      phone: string;
      status: string;
    };
  } | null;
};

type VehiclesResponse = {
  items: VehicleItem[];
  pagination: Pagination;
};

type RatingItem = {
  id: string;
  rideId: string;
  stars: number;
  comment: string | null;
  createdAt: string;
  from: {
    id: string;
    fullName: string | null;
    phone: string;
  };
  to: {
    id: string;
    fullName: string | null;
    phone: string;
    accountType: "DRIVER" | "USER";
  };
  ride: {
    id: string;
    status: string;
    vehicleType: string;
    requestedAt: string;
  };
};

type RatingsResponse = {
  items: RatingItem[];
  statistics: {
    total: number;
    averageStars: number;
  };
  pagination: Pagination;
};

type Tab = "vehicles" | "ratings";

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

const vehicleLabels: Record<string, string> = {
  ECONOMY: "اقتصادية",
  LUXURY: "رفاهية",
  WOMEN: "نسائية",
  MOTORCYCLE: "دراجة نارية",
  AUCTION: "مزاد",
};

const driverStatusLabels: Record<string, string> = {
  APPROVED: "معتمد",
  ACTIVE: "نشط",
  PENDING: "قيد المراجعة",
  REJECTED: "مرفوض",
  SUSPENDED: "موقوف",
  INACTIVE: "غير نشط",
};

const rideStatusLabels: Record<string, string> = {
  REQUESTED: "بانتظار سائق",
  ACCEPTED: "تم القبول",
  DRIVER_ARRIVED: "السائق وصل",
  IN_PROGRESS: "جارية",
  COMPLETED: "مكتملة",
  CANCELLED_BY_RIDER: "ألغيت بواسطة الراكب",
  CANCELLED_BY_DRIVER: "ألغيت بواسطة السائق",
  NO_DRIVERS_FOUND: "لم يتم العثور على سائق",
};

const vehicleTypeOptions = [
  { value: "ECONOMY", label: "اقتصادية" },
  { value: "LUXURY", label: "رفاهية" },
  { value: "WOMEN", label: "نسائية" },
  { value: "MOTORCYCLE", label: "دراجة نارية" },
  { value: "AUCTION", label: "مزاد" },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function formatNumber(
  value: number | string | null | undefined,
  maximumFractionDigits = 0,
) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const number = Number(value);

  if (!Number.isFinite(number)) {
    return "—";
  }

  return new Intl.NumberFormat("ar-LY", {
    maximumFractionDigits,
  }).format(number);
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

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

async function readResponse(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      isRecord(data) && "message" in data
        ? String(data.message)
        : "تعذر تنفيذ الطلب.";

    throw new Error(message);
  }

  return data;
}

function parsePagination(value: unknown): Pagination {
  if (!isRecord(value)) {
    throw new Error("بيانات الصفحات غير صحيحة.");
  }

  const page = Number(value.page);
  const limit = Number(value.limit);
  const total = Number(value.total);
  const totalPages = Number(value.totalPages);

  if (
    !Number.isInteger(page) ||
    !Number.isInteger(limit) ||
    !Number.isInteger(total) ||
    !Number.isInteger(totalPages) ||
    page < 1 ||
    limit < 1 ||
    total < 0 ||
    totalPages < 0
  ) {
    throw new Error("بيانات الصفحات غير صحيحة.");
  }

  return {
    page,
    limit,
    total,
    totalPages,
  };
}

async function fetchVehicles(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<VehiclesResponse> {
  const response = await fetch(
    `/api/admin/vehicles?${params.toString()}`,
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
    !isRecord(data) ||
    !Array.isArray(data.items) ||
    !("pagination" in data)
  ) {
    throw new Error("استجابة المركبات غير صحيحة.");
  }

  return {
    items: data.items as VehicleItem[],
    pagination: parsePagination(data.pagination),
  };
}

async function fetchRatings(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<RatingsResponse> {
  const response = await fetch(
    `/api/admin/ratings?${params.toString()}`,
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
    !isRecord(data) ||
    !Array.isArray(data.items) ||
    !isRecord(data.statistics) ||
    !("pagination" in data)
  ) {
    throw new Error("استجابة التقييمات غير صحيحة.");
  }

  const total = Number(data.statistics.total);
  const averageStars = Number(data.statistics.averageStars);

  if (
    !Number.isFinite(total) ||
    !Number.isFinite(averageStars)
  ) {
    throw new Error("إحصائيات التقييمات غير صحيحة.");
  }

  return {
    items: data.items as RatingItem[],
    statistics: {
      total,
      averageStars,
    },
    pagination: parsePagination(data.pagination),
  };
}

function StatusBadge({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <span className={`fleet-status ${active ? "is-active" : "is-inactive"}`}>
      <span className="fleet-status-dot" />
      {children}
    </span>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="fleet-stars" aria-label={`${value} من 5 نجوم`}>
      {"★".repeat(Math.max(0, Math.min(5, value)))}
      <span className="fleet-stars-empty">
        {"★".repeat(Math.max(0, 5 - Math.min(5, value)))}
      </span>
      <strong>{formatNumber(value)}</strong>
    </span>
  );
}

export default function FleetPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [activeTab, setActiveTab] = useState<Tab>("vehicles");

  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [ratings, setRatings] = useState<RatingItem[]>([]);

  const [vehiclesPagination, setVehiclesPagination] =
    useState<Pagination>({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
    });

  const [ratingsPagination, setRatingsPagination] =
    useState<Pagination>({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
    });

  const [ratingStatistics, setRatingStatistics] = useState({
    total: 0,
    averageStars: 0,
  });

  const [vehicleSearch, setVehicleSearch] = useState("");
  const [appliedVehicleSearch, setAppliedVehicleSearch] = useState("");
  const [vehicleType, setVehicleType] = useState("ALL");
  const [vehicleActive, setVehicleActive] = useState("ALL");

  const [ratingSearch, setRatingSearch] = useState("");
  const [appliedRatingSearch, setAppliedRatingSearch] = useState("");
  const [ratingStars, setRatingStars] = useState("ALL");

  const [vehiclePage, setVehiclePage] = useState(1);
  const [ratingPage, setRatingPage] = useState(1);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [loggingError, setLoggingError] = useState("");

  const [reloadKey, setReloadKey] = useState(0);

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

        if (
          !response.ok ||
          !isRecord(data) ||
          data.success !== true ||
          !isRecord(data.user) ||
          data.user.role !== "ADMIN"
        ) {
          router.replace("/");
          return;
        }

        setUser(data.user as AdminUser);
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
    if (!user) return;

    const controller = new AbortController();
    const params = new URLSearchParams();

    params.set("page", String(vehiclePage));
    params.set("limit", "20");

    if (appliedVehicleSearch.trim()) {
      params.set("search", appliedVehicleSearch.trim());
    }

    if (vehicleType !== "ALL") {
      params.set("vehicleType", vehicleType);
    }

    if (vehicleActive !== "ALL") {
      params.set("isActive", vehicleActive);
    }

    if (activeTab === "vehicles") {
      void Promise.resolve().then(() => {
        if (controller.signal.aborted) return;

        setLoading(true);
        setError("");

        return fetchVehicles(params, controller.signal)
          .then((result) => {
            setVehicles(result.items);
            setVehiclesPagination(result.pagination);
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
      });
    }

    return () => controller.abort();
  }, [
    user,
    activeTab,
    vehiclePage,
    appliedVehicleSearch,
    vehicleType,
    vehicleActive,
    reloadKey,
  ]);

  useEffect(() => {
    if (!user) return;

    const controller = new AbortController();
    const params = new URLSearchParams();

    params.set("page", String(ratingPage));
    params.set("limit", "20");

    if (appliedRatingSearch.trim()) {
      params.set("search", appliedRatingSearch.trim());
    }

    if (ratingStars !== "ALL") {
      params.set("stars", ratingStars);
    }

    if (activeTab === "ratings") {
      void Promise.resolve().then(() => {
        if (controller.signal.aborted) return;

        setLoading(true);
        setError("");

        return fetchRatings(params, controller.signal)
          .then((result) => {
            setRatings(result.items);
            setRatingsPagination(result.pagination);
            setRatingStatistics(result.statistics);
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
      });
    }

    return () => controller.abort();
  }, [
    user,
    activeTab,
    ratingPage,
    appliedRatingSearch,
    ratingStars,
    reloadKey,
  ]);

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

  const applyVehicleFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setVehiclePage(1);
    setAppliedVehicleSearch(vehicleSearch.trim());
  };

  const applyRatingFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRatingPage(1);
    setAppliedRatingSearch(ratingSearch.trim());
  };

  const resetVehicleFilters = () => {
    setVehicleSearch("");
    setAppliedVehicleSearch("");
    setVehicleType("ALL");
    setVehicleActive("ALL");
    setVehiclePage(1);
    setError("");
    setReloadKey((current) => current + 1);
  };

  const resetRatingFilters = () => {
    setRatingSearch("");
    setAppliedRatingSearch("");
    setRatingStars("ALL");
    setRatingPage(1);
    setError("");
    setReloadKey((current) => current + 1);
  };

  const logout = async () => {
    setLoggingOut(true);
    setLoggingError("");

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
      setLoggingError("تعذر تسجيل الخروج. حاول مرة أخرى.");
      setLoggingOut(false);
    }
  };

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
    <div className="fleet-shell" dir="rtl">
      <button
        type="button"
        className={`fleet-backdrop ${menuOpen ? "visible" : ""}`}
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
                className={`nav-link ${
                  item.href === "/fleet" ? "nav-link-active" : ""
                }`}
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

      <main className="fleet-main">
        <header className="fleet-topbar">
          <div className="fleet-topbar-start">
            <button
              type="button"
              className="fleet-menu-button"
              aria-label="فتح القائمة"
              aria-expanded={menuOpen}
              aria-controls="admin-navigation"
              onClick={() => setMenuOpen(true)}
            >
              <span />
              <span />
              <span />
            </button>

            <div className="fleet-breadcrumb">
              <span>مشوار</span>
              <span className="fleet-breadcrumb-separator">/</span>
              <strong>المركبات والتقييم</strong>
            </div>
          </div>

          <div className="fleet-topbar-end">
            <span className="fleet-system-status">
              <span />
              النظام يعمل
            </span>

            <div className="fleet-topbar-user">
              <span className="fleet-topbar-avatar">م</span>
              <span>{user.fullName || "مشرف الإدارة"}</span>
            </div>
          </div>
        </header>

        <div className="fleet-content">
          <section className="fleet-heading">
            <div>
              <span className="fleet-eyebrow">إدارة الأسطول والجودة</span>
              <h1>المركبات والتقييمات</h1>
              <p>
                متابعة المركبات المسجلة وقياس جودة الخدمة من خلال تقييمات الرحلات.
              </p>
            </div>

            <button
              type="button"
              className="fleet-refresh-button"
              onClick={() => setReloadKey((current) => current + 1)}
              disabled={loading}
            >
              <span className={loading ? "fleet-refresh-icon spinning" : "fleet-refresh-icon"}>
                ↻
              </span>
              تحديث البيانات
            </button>
          </section>

          <section className="fleet-tabs" aria-label="أقسام الشاشة">
            <button
              type="button"
              className={`fleet-tab ${activeTab === "vehicles" ? "active" : ""}`}
              onClick={() => {
                setActiveTab("vehicles");
                setError("");
              }}
            >
              <span className="fleet-tab-icon">▣</span>
              المركبات
              <span className="fleet-tab-count">
                {formatNumber(vehiclesPagination.total)}
              </span>
            </button>

            <button
              type="button"
              className={`fleet-tab ${activeTab === "ratings" ? "active" : ""}`}
              onClick={() => {
                setActiveTab("ratings");
                setError("");
              }}
            >
              <span className="fleet-tab-icon">★</span>
              التقييمات
              <span className="fleet-tab-count">
                {formatNumber(ratingStatistics.total)}
              </span>
            </button>
          </section>

          {activeTab === "vehicles" && (
            <>
              <section className="fleet-summary-grid">
                <article className="fleet-summary-card">
                  <div className="fleet-summary-icon vehicle-icon">▣</div>
                  <div>
                    <span>إجمالي المركبات</span>
                    <strong>{formatNumber(vehiclesPagination.total)}</strong>
                  </div>
                </article>

                <article className="fleet-summary-card">
                  <div className="fleet-summary-icon active-icon">✓</div>
                  <div>
                    <span>المركبات المعروضة</span>
                    <strong>{formatNumber(vehicles.length)}</strong>
                  </div>
                </article>

                <article className="fleet-summary-card">
                  <div className="fleet-summary-icon category-icon">⌕</div>
                  <div>
                    <span>الفئات المعتمدة</span>
                    <strong>5</strong>
                  </div>
                </article>
              </section>

              <section className="fleet-panel">
                <div className="fleet-panel-heading">
                  <div>
                    <h2>قائمة المركبات</h2>
                    <p>بيانات المركبات والسائقين المرتبطين بها.</p>
                  </div>

                  <span className="fleet-result-count">
                    {formatNumber(vehiclesPagination.total)} مركبة
                  </span>
                </div>

                <form
                  className="fleet-filters"
                  onSubmit={applyVehicleFilters}
                >
                  <label className="fleet-filter search-filter">
                    <span>البحث</span>
                    <input
                      value={vehicleSearch}
                      onChange={(event) => setVehicleSearch(event.target.value)}
                      placeholder="اسم السائق أو الهاتف أو رقم اللوحة..."
                      maxLength={120}
                    />
                  </label>

                  <label className="fleet-filter">
                    <span>فئة المركبة</span>
                    <select
                      value={vehicleType}
                      onChange={(event) => setVehicleType(event.target.value)}
                    >
                      <option value="ALL">كل الفئات</option>
                      {vehicleTypeOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="fleet-filter">
                    <span>حالة المركبة</span>
                    <select
                      value={vehicleActive}
                      onChange={(event) => setVehicleActive(event.target.value)}
                    >
                      <option value="ALL">كل الحالات</option>
                      <option value="true">نشطة</option>
                      <option value="false">غير نشطة</option>
                    </select>
                  </label>

                  <div className="fleet-filter-actions">
                    <button
                      type="submit"
                      className="fleet-primary-button"
                      disabled={loading}
                    >
                      بحث
                    </button>

                    <button
                      type="button"
                      className="fleet-secondary-button"
                      onClick={resetVehicleFilters}
                    >
                      إعادة ضبط
                    </button>
                  </div>
                </form>

                {error && (
                  <div className="fleet-error" role="alert">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => setReloadKey((current) => current + 1)}
                    >
                      إعادة المحاولة
                    </button>
                  </div>
                )}

                <div className="fleet-table-wrap">
                  <table className="fleet-table">
                    <thead>
                      <tr>
                        <th>المركبة</th>
                        <th>رقم اللوحة</th>
                        <th>الفئة</th>
                        <th>السائق</th>
                        <th>هاتف السائق</th>
                        <th>حالة السائق</th>
                        <th>حالة المركبة</th>
                        <th>تاريخ التسجيل</th>
                      </tr>
                    </thead>

                    <tbody>
                      {loading ? (
                        <tr>
                          <td colSpan={8} className="fleet-table-message">
                            جارٍ تحميل المركبات...
                          </td>
                        </tr>
                      ) : error ? (
                        <tr>
                          <td colSpan={8} className="fleet-table-message">
                            تعذر تحميل البيانات.
                          </td>
                        </tr>
                      ) : vehicles.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="fleet-table-message">
                            لا توجد مركبات تطابق معايير البحث.
                          </td>
                        </tr>
                      ) : (
                        vehicles.map((vehicle) => (
                          <tr key={vehicle.id}>
                            <td>
                              <div className="fleet-vehicle-cell">
                                <span className="fleet-vehicle-avatar">▣</span>
                                <div>
                                  <strong>
                                    {vehicle.make} {vehicle.model}
                                  </strong>
                                  <span>
                                    {formatNumber(vehicle.year)} · {vehicle.color || "—"}
                                  </span>
                                </div>
                              </div>
                            </td>

                            <td>
                              <span className="fleet-plate" dir="auto">
                                {vehicle.plateNumber}
                              </span>
                            </td>

                            <td>
                              <span className="fleet-category">
                                {vehicleLabels[vehicle.vehicleType] ?? "غير معروف"}
                              </span>
                            </td>

                            <td>
                              <strong className="fleet-person-name">
                                {vehicle.driver?.user.fullName || "—"}
                              </strong>
                            </td>

                            <td>
                              <span dir="ltr" className="fleet-phone">
                                {vehicle.driver?.user.phone || "—"}
                              </span>
                            </td>

                            <td>
                              <span className="fleet-driver-status">
                                {vehicle.driver
                                  ? driverStatusLabels[vehicle.driver.status] ??
                                    vehicle.driver.status
                                  : "—"}
                              </span>
                            </td>

                            <td>
                              <StatusBadge active={vehicle.isActive}>
                                {vehicle.isActive ? "نشطة" : "غير نشطة"}
                              </StatusBadge>
                            </td>

                            <td>
                              <span className="fleet-date">
                                {formatDate(vehicle.createdAt)}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="fleet-pagination">
                  <span>
                    عرض {formatNumber(vehicles.length)} من{" "}
                    {formatNumber(vehiclesPagination.total)} مركبة
                  </span>

                  <div className="fleet-pagination-controls">
                    <button
                      type="button"
                      disabled={
                        loading ||
                        vehiclesPagination.page <= 1
                      }
                      onClick={() =>
                        setVehiclePage((current) => Math.max(1, current - 1))
                      }
                    >
                      السابق
                    </button>

                    <span>
                      {formatNumber(vehiclesPagination.page)} /{" "}
                      {formatNumber(
                        Math.max(vehiclesPagination.totalPages, 1),
                      )}
                    </span>

                    <button
                      type="button"
                      disabled={
                        loading ||
                        vehiclesPagination.page >=
                          vehiclesPagination.totalPages
                      }
                      onClick={() =>
                        setVehiclePage((current) => current + 1)
                      }
                    >
                      التالي
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {activeTab === "ratings" && (
            <>
              <section className="fleet-summary-grid">
                <article className="fleet-summary-card">
                  <div className="fleet-summary-icon rating-icon">★</div>
                  <div>
                    <span>إجمالي التقييمات</span>
                    <strong>{formatNumber(ratingStatistics.total)}</strong>
                  </div>
                </article>

                <article className="fleet-summary-card">
                  <div className="fleet-summary-icon average-icon">★</div>
                  <div>
                    <span>متوسط التقييم</span>
                    <strong>
                      {formatNumber(ratingStatistics.averageStars, 2)}
                      <small> / 5</small>
                    </strong>
                  </div>
                </article>

                <article className="fleet-summary-card">
                  <div className="fleet-summary-icon review-icon">☰</div>
                  <div>
                    <span>التقييمات المعروضة</span>
                    <strong>{formatNumber(ratings.length)}</strong>
                  </div>
                </article>
              </section>

              <section className="fleet-panel">
                <div className="fleet-panel-heading">
                  <div>
                    <h2>تقييمات الرحلات</h2>
                    <p>آراء المستخدمين وتقييماتهم للسائقين والركاب.</p>
                  </div>

                  <span className="fleet-result-count">
                    {formatNumber(ratingsPagination.total)} تقييم
                  </span>
                </div>

                <form
                  className="fleet-filters"
                  onSubmit={applyRatingFilters}
                >
                  <label className="fleet-filter search-filter">
                    <span>البحث</span>
                    <input
                      value={ratingSearch}
                      onChange={(event) => setRatingSearch(event.target.value)}
                      placeholder="اسم أو هاتف أو رقم رحلة أو تعليق..."
                      maxLength={120}
                    />
                  </label>

                  <label className="fleet-filter">
                    <span>عدد النجوم</span>
                    <select
                      value={ratingStars}
                      onChange={(event) => setRatingStars(event.target.value)}
                    >
                      <option value="ALL">كل التقييمات</option>
                      <option value="5">5 نجوم</option>
                      <option value="4">4 نجوم</option>
                      <option value="3">3 نجوم</option>
                      <option value="2">نجمتان</option>
                      <option value="1">نجمة واحدة</option>
                    </select>
                  </label>

                  <div className="fleet-filter-actions">
                    <button
                      type="submit"
                      className="fleet-primary-button"
                      disabled={loading}
                    >
                      بحث
                    </button>

                    <button
                      type="button"
                      className="fleet-secondary-button"
                      onClick={resetRatingFilters}
                    >
                      إعادة ضبط
                    </button>
                  </div>
                </form>

                {error && (
                  <div className="fleet-error" role="alert">
                    <span>{error}</span>
                    <button
                      type="button"
                      onClick={() => setReloadKey((current) => current + 1)}
                    >
                      إعادة المحاولة
                    </button>
                  </div>
                )}

                <div className="fleet-table-wrap">
                  <table className="fleet-table ratings-table">
                    <thead>
                      <tr>
                        <th>التقييم</th>
                        <th>صاحب التقييم</th>
                        <th>التقييم موجّه إلى</th>
                        <th>التعليق</th>
                        <th>رقم الرحلة</th>
                        <th>فئة الرحلة</th>
                        <th>حالة الرحلة</th>
                        <th>التاريخ</th>
                      </tr>
                    </thead>

                    <tbody>
                      {loading ? (
                        <tr>
                          <td colSpan={8} className="fleet-table-message">
                            جارٍ تحميل التقييمات...
                          </td>
                        </tr>
                      ) : error ? (
                        <tr>
                          <td colSpan={8} className="fleet-table-message">
                            تعذر تحميل البيانات.
                          </td>
                        </tr>
                      ) : ratings.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="fleet-table-message">
                            لا توجد تقييمات تطابق معايير البحث.
                          </td>
                        </tr>
                      ) : (
                        ratings.map((rating) => (
                          <tr key={rating.id}>
                            <td>
                              <Stars value={rating.stars} />
                            </td>

                            <td>
                              <div className="fleet-rating-person">
                                <strong>
                                  {rating.from.fullName || "مستخدم"}
                                </strong>
                                <span dir="ltr">
                                  {rating.from.phone}
                                </span>
                              </div>
                            </td>

                            <td>
                              <div className="fleet-rating-person">
                                <strong>
                                  {rating.to.fullName || "مستخدم"}
                                </strong>
                                <span>
                                  {rating.to.accountType === "DRIVER"
                                    ? "سائق"
                                    : "راكب"}
                                  {" · "}
                                  <span dir="ltr">
                                    {rating.to.phone}
                                  </span>
                                </span>
                              </div>
                            </td>

                            <td>
                              <span className="fleet-comment">
                                {rating.comment?.trim() || "بدون تعليق"}
                              </span>
                            </td>

                            <td>
                              <span className="fleet-ride-id" dir="ltr">
                                {rating.rideId.slice(0, 8)}
                              </span>
                            </td>

                            <td>
                              <span className="fleet-category">
                                {vehicleLabels[rating.ride.vehicleType] ??
                                  "غير معروف"}
                              </span>
                            </td>

                            <td>
                              <span className="fleet-ride-status">
                                {rideStatusLabels[rating.ride.status] ??
                                  rating.ride.status}
                              </span>
                            </td>

                            <td>
                              <span className="fleet-date">
                                {formatDate(rating.createdAt)}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="fleet-pagination">
                  <span>
                    عرض {formatNumber(ratings.length)} من{" "}
                    {formatNumber(ratingsPagination.total)} تقييم
                  </span>

                  <div className="fleet-pagination-controls">
                    <button
                      type="button"
                      disabled={
                        loading ||
                        ratingsPagination.page <= 1
                      }
                      onClick={() =>
                        setRatingPage((current) => Math.max(1, current - 1))
                      }
                    >
                      السابق
                    </button>

                    <span>
                      {formatNumber(ratingsPagination.page)} /{" "}
                      {formatNumber(
                        Math.max(ratingsPagination.totalPages, 1),
                      )}
                    </span>

                    <button
                      type="button"
                      disabled={
                        loading ||
                        ratingsPagination.page >=
                          ratingsPagination.totalPages
                      }
                      onClick={() =>
                        setRatingPage((current) => current + 1)
                      }
                    >
                      التالي
                    </button>
                  </div>
                </div>
              </section>
            </>
          )}

          {loggingError && (
            <div className="fleet-error fleet-logout-error" role="alert">
              {loggingError}
            </div>
          )}

          <footer className="fleet-footer">
            <span>MISHWAR</span>
            <span>منصة مشوار لإدارة النقل الذكي</span>
          </footer>
        </div>
      </main>

      <style jsx>{`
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
          visibility: hidden;
          transition: transform 0.24s ease, visibility 0.24s ease;
        }

        .dashboard-sidebar.sidebar-open {
          transform: translateX(0);
          visibility: visible;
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

        .sidebar-brand .brand-mark {
          width: 36px;
          height: 36px;
          display: grid;
          place-items: center;
          border-radius: 11px;
          background: #0ea394;
          color: #fff;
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

        .admin-avatar {
          width: 34px;
          height: 34px;
          flex: 0 0 34px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #e2f1ef;
          color: #087f75;
          font-weight: 700;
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

        .logout-button:disabled {
          cursor: wait;
          opacity: 0.55;
        }

        .fleet-shell {
          min-height: 100vh;
          background: #f4f7fa;
          color: #142d42;
          direction: rtl;
        }

        .fleet-main {
          min-height: 100vh;
          width: 100%;
        }

        .fleet-backdrop {
          position: fixed;
          inset: 0;
          z-index: 80;
          border: 0;
          background: rgba(5, 20, 34, 0.48);
          opacity: 0;
          visibility: hidden;
          transition: opacity 0.2s ease, visibility 0.2s ease;
        }

        .fleet-backdrop.visible {
          opacity: 1;
          visibility: visible;
        }

        .fleet-topbar {
          position: sticky;
          top: 0;
          z-index: 50;
          display: flex;
          align-items: center;
          justify-content: space-between;
          min-height: 76px;
          padding: 0 34px;
          border-bottom: 1px solid #e6edf2;
          background: rgba(255, 255, 255, 0.94);
          backdrop-filter: blur(16px);
        }

        .fleet-topbar-start,
        .fleet-topbar-end {
          display: flex;
          align-items: center;
          gap: 20px;
        }

        .fleet-menu-button {
          display: flex;
          width: 42px;
          height: 42px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #e3eaf0;
          border-radius: 12px;
          background: #fff;
          cursor: pointer;
        }

        .fleet-menu-button span {
          width: 18px;
          height: 2px;
          border-radius: 2px;
          background: #17364e;
        }

        .fleet-breadcrumb {
          display: flex;
          align-items: center;
          gap: 10px;
          color: #8493a1;
          font-size: 12px;
        }

        .fleet-breadcrumb strong {
          color: #18354c;
          font-weight: 800;
        }

        .fleet-breadcrumb-separator {
          color: #b4c0ca;
        }

        .fleet-system-status {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #638073;
          font-size: 11px;
          font-weight: 700;
        }

        .fleet-system-status > span {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #31b887;
          box-shadow: 0 0 0 4px rgba(49, 184, 135, 0.1);
        }

        .fleet-topbar-user {
          display: flex;
          align-items: center;
          gap: 9px;
          color: #314b60;
          font-size: 12px;
          font-weight: 700;
        }

        .fleet-topbar-avatar {
          display: grid;
          width: 34px;
          height: 34px;
          place-items: center;
          border-radius: 11px;
          background: #e7f3f2;
          color: #218c83;
          font-weight: 900;
        }

        .fleet-content {
          width: 100%;
          max-width: 1600px;
          margin: 0 auto;
          padding: 34px 38px 22px;
        }

        .fleet-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
          margin-bottom: 27px;
        }

        .fleet-eyebrow {
          display: block;
          margin-bottom: 8px;
          color: #299b91;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1.3px;
        }

        .fleet-heading h1 {
          margin: 0;
          color: #17344b;
          font-size: 27px;
          font-weight: 900;
          letter-spacing: -0.5px;
        }

        .fleet-heading p {
          margin: 9px 0 0;
          color: #81909e;
          font-size: 12px;
          line-height: 1.8;
        }

        .fleet-refresh-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          min-height: 42px;
          padding: 0 16px;
          border: 1px solid #dce7eb;
          border-radius: 11px;
          background: #fff;
          color: #31546a;
          font-size: 11px;
          font-weight: 800;
          cursor: pointer;
          transition: border-color 0.2s, background 0.2s;
        }

        .fleet-refresh-button:hover {
          border-color: #7dc8bf;
          background: #f7fcfb;
        }

        .fleet-refresh-button:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .fleet-refresh-icon {
          color: #269b91;
          font-size: 19px;
          line-height: 1;
        }

        .fleet-refresh-icon.spinning {
          animation: fleet-spin 1s linear infinite;
        }

        @keyframes fleet-spin {
          to {
            transform: rotate(360deg);
          }
        }

        .fleet-tabs {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 20px;
          padding: 7px;
          border: 1px solid #e5ebef;
          border-radius: 15px;
          background: #fff;
          width: fit-content;
          max-width: 100%;
        }

        .fleet-tab {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 9px;
          min-height: 42px;
          padding: 0 17px;
          border: 0;
          border-radius: 10px;
          background: transparent;
          color: #788a98;
          font-size: 12px;
          font-weight: 800;
          white-space: nowrap;
          cursor: pointer;
          transition: background 0.2s, color 0.2s;
        }

        .fleet-tab.active {
          background: #e8f5f3;
          color: #168b82;
        }

        .fleet-tab-icon {
          font-size: 16px;
        }

        .fleet-tab-count {
          display: inline-grid;
          min-width: 23px;
          height: 22px;
          padding: 0 5px;
          place-items: center;
          border-radius: 7px;
          background: rgba(23, 139, 130, 0.09);
          color: inherit;
          font-size: 10px;
          font-weight: 800;
        }

        .fleet-summary-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 15px;
          margin-bottom: 20px;
        }

        .fleet-summary-card {
          display: flex;
          align-items: center;
          gap: 15px;
          min-height: 104px;
          padding: 19px 21px;
          border: 1px solid #e7edf1;
          border-radius: 15px;
          background: #fff;
          box-shadow: 0 5px 18px rgba(20, 45, 66, 0.025);
        }

        .fleet-summary-icon {
          display: grid;
          width: 43px;
          height: 43px;
          flex: 0 0 43px;
          place-items: center;
          border-radius: 13px;
          font-size: 19px;
          font-weight: 900;
        }

        .vehicle-icon {
          background: #e9f2fa;
          color: #427ba7;
        }

        .active-icon {
          background: #e8f7ef;
          color: #259c69;
        }

        .category-icon {
          background: #f1edfc;
          color: #8064bb;
        }

        .rating-icon {
          background: #fff5df;
          color: #d39a2e;
        }

        .average-icon {
          background: #e8f5f3;
          color: #219b8f;
        }

        .review-icon {
          background: #edf1f8;
          color: #5d78a4;
        }

        .fleet-summary-card > div:last-child {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 7px;
        }

        .fleet-summary-card span {
          color: #82909d;
          font-size: 11px;
          font-weight: 700;
        }

        .fleet-summary-card strong {
          color: #1b3b52;
          font-size: 23px;
          font-weight: 900;
          line-height: 1;
        }

        .fleet-summary-card strong small {
          color: #93a0aa;
          font-size: 11px;
          font-weight: 700;
        }

        .fleet-panel {
          overflow: hidden;
          border: 1px solid #e5ebef;
          border-radius: 17px;
          background: #fff;
          box-shadow: 0 7px 25px rgba(20, 45, 66, 0.025);
        }

        .fleet-panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          padding: 23px 24px 18px;
        }

        .fleet-panel-heading h2 {
          margin: 0;
          color: #1b394f;
          font-size: 16px;
          font-weight: 900;
        }

        .fleet-panel-heading p {
          margin: 7px 0 0;
          color: #8a98a4;
          font-size: 11px;
        }

        .fleet-result-count {
          display: inline-flex;
          align-items: center;
          min-height: 29px;
          padding: 0 11px;
          border: 1px solid #e4eeec;
          border-radius: 8px;
          background: #f5faf9;
          color: #348c83;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .fleet-filters {
          display: flex;
          align-items: flex-end;
          gap: 12px;
          padding: 0 24px 19px;
          border-bottom: 1px solid #edf1f4;
        }

        .fleet-filter {
          display: flex;
          min-width: 155px;
          flex: 0 1 190px;
          flex-direction: column;
          gap: 8px;
        }

        .fleet-filter.search-filter {
          min-width: 210px;
          flex: 1 1 300px;
        }

        .fleet-filter > span {
          color: #687c8b;
          font-size: 10px;
          font-weight: 800;
        }

        .fleet-filter input,
        .fleet-filter select {
          width: 100%;
          height: 42px;
          padding: 0 12px;
          outline: none;
          border: 1px solid #e1e8ed;
          border-radius: 9px;
          background: #fbfcfd;
          color: #29465a;
          font-size: 11px;
          transition: border-color 0.2s, box-shadow 0.2s;
        }

        .fleet-filter input:focus,
        .fleet-filter select:focus {
          border-color: #69bdb4;
          box-shadow: 0 0 0 3px rgba(77, 177, 166, 0.1);
        }

        .fleet-filter input::placeholder {
          color: #a4b0b9;
        }

        .fleet-filter-actions {
          display: flex;
          align-items: center;
          gap: 7px;
        }

        .fleet-primary-button,
        .fleet-secondary-button {
          height: 42px;
          padding: 0 15px;
          border-radius: 9px;
          font-size: 11px;
          font-weight: 800;
          white-space: nowrap;
          cursor: pointer;
          transition: background 0.2s, border-color 0.2s;
        }

        .fleet-primary-button {
          border: 1px solid #168f86;
          background: #168f86;
          color: #fff;
        }

        .fleet-primary-button:hover {
          border-color: #117d75;
          background: #117d75;
        }

        .fleet-secondary-button {
          border: 1px solid #e0e7ec;
          background: #fff;
          color: #667c8b;
        }

        .fleet-secondary-button:hover {
          border-color: #b9c9d2;
          background: #f8fafb;
        }

        .fleet-primary-button:disabled,
        .fleet-secondary-button:disabled {
          cursor: wait;
          opacity: 0.6;
        }

        .fleet-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin: 15px 24px;
          padding: 12px 14px;
          border: 1px solid #f2d5d2;
          border-radius: 10px;
          background: #fff8f7;
          color: #a44a43;
          font-size: 11px;
        }

        .fleet-error button {
          padding: 6px 10px;
          border: 1px solid #edc5c1;
          border-radius: 7px;
          background: #fff;
          color: #984a43;
          font-size: 10px;
          font-weight: 800;
          cursor: pointer;
        }

        .fleet-table-wrap {
          width: 100%;
          overflow-x: auto;
        }

        .fleet-table {
          width: 100%;
          min-width: 1050px;
          border-collapse: collapse;
          text-align: right;
        }

        .ratings-table {
          min-width: 1180px;
        }

        .fleet-table thead {
          background: #f8fafb;
        }

        .fleet-table th {
          height: 48px;
          padding: 0 15px;
          border-bottom: 1px solid #e9eef1;
          color: #7b8b98;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .fleet-table td {
          height: 68px;
          padding: 10px 15px;
          border-bottom: 1px solid #eff2f4;
          color: #4d6576;
          font-size: 11px;
          vertical-align: middle;
        }

        .fleet-table tbody tr:last-child td {
          border-bottom: 0;
        }

        .fleet-table tbody tr:hover {
          background: #fbfdfd;
        }

        .fleet-table-message {
          height: 145px !important;
          text-align: center;
          color: #84939f !important;
          font-size: 12px !important;
        }

        .fleet-vehicle-cell {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 150px;
        }

        .fleet-vehicle-avatar {
          display: grid;
          width: 35px;
          height: 35px;
          flex: 0 0 35px;
          place-items: center;
          border-radius: 10px;
          background: #edf4f8;
          color: #4d83a4;
          font-size: 16px;
        }

        .fleet-vehicle-cell > div {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .fleet-vehicle-cell strong,
        .fleet-person-name {
          color: #29465a;
          font-size: 11px;
          font-weight: 800;
        }

        .fleet-vehicle-cell span:not(.fleet-vehicle-avatar) {
          color: #93a0aa;
          font-size: 10px;
        }

        .fleet-plate {
          display: inline-block;
          padding: 6px 9px;
          border: 1px solid #e6ebef;
          border-radius: 7px;
          background: #fafcfd;
          color: #435d70;
          font-size: 10px;
          font-weight: 800;
        }

        .fleet-category {
          display: inline-flex;
          align-items: center;
          min-height: 25px;
          padding: 0 8px;
          border-radius: 7px;
          background: #edf6f5;
          color: #35877f;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .fleet-phone {
          color: #637b8d;
          font-size: 10px;
          white-space: nowrap;
        }

        .fleet-driver-status,
        .fleet-ride-status {
          color: #667d8d;
          font-size: 10px;
          font-weight: 700;
        }

        .fleet-status {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          min-height: 25px;
          padding: 0 8px;
          border-radius: 7px;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .fleet-status.is-active {
          background: #eaf7f0;
          color: #27865b;
        }

        .fleet-status.is-inactive {
          background: #f2f3f5;
          color: #78838c;
        }

        .fleet-status-dot {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: currentColor;
        }

        .fleet-date {
          display: inline-block;
          color: #83919c;
          font-size: 10px;
          white-space: nowrap;
        }

        .fleet-stars {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          color: #e0a332;
          font-size: 13px;
          white-space: nowrap;
          direction: ltr;
        }

        .fleet-stars-empty {
          color: #e3e8ec;
        }

        .fleet-stars strong {
          margin-left: 5px;
          color: #536d7f;
          font-size: 10px;
        }

        .fleet-rating-person {
          display: flex;
          min-width: 125px;
          flex-direction: column;
          gap: 5px;
        }

        .fleet-rating-person strong {
          color: #29465a;
          font-size: 10px;
          font-weight: 800;
        }

        .fleet-rating-person span {
          color: #8b9aa5;
          font-size: 9px;
          white-space: nowrap;
        }

        .fleet-comment {
          display: inline-block;
          max-width: 180px;
          overflow: hidden;
          color: #617786;
          font-size: 10px;
          line-height: 1.7;
          text-overflow: ellipsis;
          white-space: nowrap;
          vertical-align: middle;
        }

        .fleet-ride-id {
          display: inline-block;
          padding: 5px 7px;
          border-radius: 6px;
          background: #f4f6f8;
          color: #647b8b;
          font-size: 9px;
        }

        .fleet-pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          min-height: 66px;
          padding: 12px 22px;
          border-top: 1px solid #edf1f4;
          color: #8795a0;
          font-size: 10px;
        }

        .fleet-pagination-controls {
          display: flex;
          align-items: center;
          gap: 9px;
        }

        .fleet-pagination-controls button {
          min-width: 64px;
          height: 31px;
          padding: 0 9px;
          border: 1px solid #e1e8ed;
          border-radius: 7px;
          background: #fff;
          color: #536d7e;
          font-size: 10px;
          font-weight: 800;
          cursor: pointer;
        }

        .fleet-pagination-controls button:disabled {
          cursor: not-allowed;
          opacity: 0.4;
        }

        .fleet-pagination-controls span {
          min-width: 54px;
          color: #536d7e;
          font-weight: 800;
          text-align: center;
        }

        .fleet-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          padding: 23px 3px 5px;
          color: #a0acb5;
          font-size: 9px;
        }

        .fleet-footer span:first-child {
          color: #6c8798;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: 1.5px;
          direction: ltr;
        }

        .fleet-logout-error {
          margin: 15px 0 0;
        }

        @media (min-width: 1500px) {
          .fleet-content {
            padding-right: 48px;
            padding-left: 48px;
          }
        }

        @media (max-width: 1050px) {
          .fleet-content {
            padding: 27px 22px 20px;
          }

          .fleet-filters {
            flex-wrap: wrap;
          }

          .fleet-filter.search-filter {
            flex-basis: 100%;
          }

          .fleet-filter {
            flex: 1 1 180px;
          }

          .fleet-filter-actions {
            flex: 1 1 100%;
          }
        }

        @media (max-width: 700px) {
          .fleet-topbar {
            min-height: 65px;
            padding: 0 15px;
          }

          .fleet-topbar-start,
          .fleet-topbar-end {
            gap: 11px;
          }

          .fleet-topbar-user > span:last-child {
            display: none;
          }

          .fleet-system-status {
            font-size: 9px;
          }

          .fleet-content {
            padding: 23px 13px 18px;
          }

          .fleet-heading {
            align-items: flex-start;
            flex-direction: column;
            gap: 15px;
            margin-bottom: 20px;
          }

          .fleet-heading h1 {
            font-size: 22px;
          }

          .fleet-refresh-button {
            min-height: 38px;
          }

          .fleet-tabs {
            width: 100%;
          }

          .fleet-tab {
            flex: 1;
            padding: 0 9px;
            font-size: 11px;
          }

          .fleet-summary-grid {
            grid-template-columns: 1fr;
            gap: 9px;
          }

          .fleet-summary-card {
            min-height: 79px;
            padding: 13px 15px;
          }

          .fleet-summary-icon {
            width: 38px;
            height: 38px;
            flex-basis: 38px;
          }

          .fleet-summary-card strong {
            font-size: 20px;
          }

          .fleet-panel-heading {
            align-items: flex-start;
            padding: 18px 15px 15px;
          }

          .fleet-panel-heading h2 {
            font-size: 14px;
          }

          .fleet-panel-heading p {
            max-width: 220px;
            line-height: 1.7;
          }

          .fleet-filters {
            gap: 11px;
            padding: 0 15px 16px;
          }

          .fleet-filter,
          .fleet-filter.search-filter {
            min-width: 100%;
            flex-basis: 100%;
          }

          .fleet-filter-actions {
            width: 100%;
          }

          .fleet-filter-actions button {
            flex: 1;
          }

          .fleet-pagination {
            align-items: flex-start;
            flex-direction: column;
            padding: 14px 15px;
          }

          .fleet-pagination-controls {
            width: 100%;
            justify-content: space-between;
          }

          .fleet-footer {
            padding-top: 18px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .fleet-refresh-icon.spinning {
            animation: none;
          }

          .fleet-backdrop,
          .fleet-tab,
          .fleet-refresh-button {
            transition: none;
          }
        }
      `}</style>
    </div>
  );
}
