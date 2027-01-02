"use client";

import { useEffect, useState } from "react";

type UserStatus = "ACTIVE" | "SUSPENDED" | "DELETED";

interface Vehicle {
  id: string;
  make: string;
  model: string;
  year: number;
  color: string;
  plateNumber: string;
  vehicleType: string;
}

interface DriverProfile {
  id: string;
  status: string;
  isOnline: boolean;
  walletBalance: number | string;
  outstandingCommission: number | string;
  reservedCommission: number | string;
  ratingAvg: number | string;
  ratingCount: number;
  totalRides: number;
  approvedAt: string | null;
  vehicles: Vehicle[];
}

interface UserItem {
  id: string;
  phone: string;
  fullName: string | null;
  status: UserStatus;
  language: string;
  createdAt: string;
  driverProfile: {
    status: string;
    isOnline: boolean;
    ratingAvg: number | string;
    totalRides: number;
  } | null;
  _count: {
    ridesAsRider: number;
  };
}

interface UserDetails extends UserItem {
  email: string | null;
  avatarUrl: string | null;
  updatedAt: string;
  driverProfile: DriverProfile | null;
}

interface UsersResponse {
  items: UserItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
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

async function fetchUsersPage(
  page: number,
  appliedSearch: string,
  filter: string,
  signal?: AbortSignal,
): Promise<UsersResponse> {
  const params = new URLSearchParams();

  params.set("page", String(page));
  params.set("limit", "20");

  if (appliedSearch.trim()) {
    params.set("search", appliedSearch.trim());
  }

  if (filter !== "ALL") {
    params.set("status", filter);
  }

  const response = await fetch(
    `/api/admin/users?${params.toString()}`,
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

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? String(data.message)
        : "تعذر تحميل المستخدمين";

    throw new Error(message);
  }

  if (
    typeof data !== "object" ||
    data === null ||
    !("items" in data) ||
    !Array.isArray(data.items) ||
    !("pagination" in data)
  ) {
    throw new Error("استجابة المستخدمين غير صحيحة");
  }

  return data as UsersResponse;
}

const statusLabels: Record<string, string> = {
  ACTIVE: "نشط",
  SUSPENDED: "موقوف",
  DELETED: "محذوف",
  PENDING: "قيد المراجعة",
  APPROVED: "معتمد",
  REJECTED: "مرفوض",
};

const driverStatusLabels: Record<string, string> = {
  PENDING: "قيد المراجعة",
  APPROVED: "معتمد",
  REJECTED: "مرفوض",
  SUSPENDED: "موقوف",
};

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatNumber(value: number | string | null | undefined) {
  const number = Number(value ?? 0);

  if (!Number.isFinite(number)) return "0";

  return new Intl.NumberFormat("ar-LY", {
    maximumFractionDigits: 2,
  }).format(number);
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تنفيذ العملية";
}

function StatusBadge({ status }: { status: string }) {
  const colors: Record<string, { bg: string; color: string }> = {
    ACTIVE: { bg: "#e2f6ed", color: "#16794c" },
    SUSPENDED: { bg: "#fde9e8", color: "#b42318" },
    DELETED: { bg: "#eeeeef", color: "#555" },
    APPROVED: { bg: "#e2f6ed", color: "#16794c" },
    PENDING: { bg: "#fff4d8", color: "#946200" },
    REJECTED: { bg: "#fde9e8", color: "#b42318" },
  };

  const style = colors[status] ?? colors.PENDING;

  return (
    <span
      style={{
        display: "inline-block",
        padding: "6px 11px",
        borderRadius: 20,
        background: style.bg,
        color: style.color,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {statusLabels[status] ?? status}
    </span>
  );
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });

  const [selected, setSelected] = useState<UserDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState("");

  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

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

  const loadUsers = () => {
    setLoading(true);
    setError("");
    setReloadKey((current) => current + 1);
  };

  useEffect(() => {
    const controller = new AbortController();

    fetchUsersPage(page, appliedSearch, filter, controller.signal)
      .then((result) => {
        setUsers(result.items);
        setPagination(result.pagination);
        setError("");
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [page, appliedSearch, filter, reloadKey]);

  const openDetails = async (userId: string) => {
    setSelected(null);
    setDetailsError("");
    setDetailsLoading(true);
    setActionError("");
    setActionSuccess("");

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(userId)}`,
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
          "message" in data
            ? String(data.message)
            : "تعذر تحميل بيانات المستخدم";

        throw new Error(message);
      }

      setSelected(data as UserDetails);
    } catch (err) {
      setDetailsError(getErrorMessage(err));
    } finally {
      setDetailsLoading(false);
    }
  };

  const updateStatus = async (status: "ACTIVE" | "SUSPENDED") => {
    if (!selected || actionBusy) return;

    const message =
      status === "SUSPENDED"
        ? "هل أنت متأكد من إيقاف هذا الحساب؟ لن يتمكن صاحبه من استخدام الخدمات التي تتطلب تسجيل الدخول."
        : "هل أنت متأكد من إعادة تفعيل هذا الحساب؟";

    if (!window.confirm(message)) return;

    setActionBusy(true);
    setActionError("");
    setActionSuccess("");

    try {
      const response = await fetch(
        `/api/admin/users/${encodeURIComponent(selected.id)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ status }),
        },
      );

      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          typeof data === "object" &&
          data !== null &&
          "message" in data
            ? String(data.message)
            : "تعذر تحديث حالة الحساب";

        throw new Error(message);
      }

      setSelected((current) =>
        current ? { ...current, status } : current,
      );

      setActionSuccess(
        status === "SUSPENDED"
          ? "تم إيقاف الحساب بنجاح."
          : "تمت إعادة تفعيل الحساب بنجاح.",
      );

      loadUsers();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setActionBusy(false);
    }
  };

  const cardStyle: React.CSSProperties = {
    background: "#fff",
    border: "1px solid #e8edf1",
    borderRadius: 14,
    padding: 18,
  };

  const buttonStyle: React.CSSProperties = {
    border: "1px solid #dce4e9",
    borderRadius: 9,
    padding: "9px 13px",
    background: "#fff",
    color: "#263746",
    fontWeight: 700,
    cursor: "pointer",
    fontFamily: "inherit",
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "11px 13px",
    border: "1px solid #dce4e9",
    borderRadius: 9,
    outlineColor: "#55b9ad",
    fontSize: 13,
    background: "#fff",
    fontFamily: "inherit",
  };

  return (
    <>
      <button
        type="button"
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 1001,
          width: "100%",
          height: "100%",
          padding: 0,
          border: 0,
          background: "#071c2b80",
          opacity: menuOpen ? 1 : 0,
          visibility: menuOpen ? "visible" : "hidden",
          transition: "opacity 0.25s ease, visibility 0.25s ease",
        }}
      />

      <aside
        id="admin-navigation"
        aria-hidden={!menuOpen}
        style={{
          position: "fixed",
          zIndex: 1002,
          top: 0,
          right: 0,
          display: "flex",
          flexDirection: "column",
          width: "min(310px, 86vw)",
          height: "100vh",
          height: "100dvh",
          padding: "22px 16px",
          overflowY: "auto",
          overscrollBehavior: "contain",
          background: "linear-gradient(180deg, #14364a, #0d2433)",
          color: "#fff",
          boxShadow: "-18px 0 55px #071c2b35",
          transform: menuOpen ? "translateX(0)" : "translateX(110%)",
          visibility: menuOpen ? "visible" : "hidden",
          transition:
            "transform 0.28s cubic-bezier(0.2, 0.75, 0.25, 1), visibility 0.28s",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            paddingBottom: 20,
            borderBottom: "1px solid #ffffff20",
          }}
        >
          <a
            href="/dashboard"
            onClick={() => setMenuOpen(false)}
            tabIndex={menuOpen ? 0 : -1}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: "#fff",
              fontSize: 21,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            <span
              style={{
                display: "grid",
                width: 38,
                height: 38,
                flexShrink: 0,
                placeItems: "center",
                borderRadius: 12,
                background: "#0ea394",
                color: "#fff",
                fontSize: 21,
              }}
            >
              م
            </span>
            مشوار
          </a>

          <button
            type="button"
            aria-label="إغلاق القائمة"
            onClick={() => setMenuOpen(false)}
            tabIndex={menuOpen ? 0 : -1}
            style={{
              display: "grid",
              width: 36,
              height: 36,
              placeItems: "center",
              border: "1px solid #ffffff30",
              borderRadius: 10,
              background: "#ffffff10",
              color: "#fff",
              fontSize: 25,
              lineHeight: 1,
              cursor: "pointer",
            }}
          >
            ×
          </button>
        </div>

        <nav style={{ marginTop: 12 }}>
          {navigation.map((section) => (
            <div key={section.title} style={{ marginBottom: 12 }}>
              <div
                style={{
                  padding: "12px 12px 5px",
                  color: "#8fb3b8",
                  fontSize: 12,
                }}
              >
                {section.title}
              </div>

              {section.items.map((item) => {
                const active = item.href === "/users";

                return (
                  <a
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    tabIndex={menuOpen ? 0 : -1}
                    onClick={() => setMenuOpen(false)}
                    style={{
                      display: "block",
                      marginBottom: 3,
                      padding: "10px 12px",
                      borderRadius: 10,
                      background: active ? "#087f75" : "transparent",
                      color: "#fff",
                      fontSize: 14,
                      lineHeight: 1.7,
                      fontWeight: active ? 700 : 400,
                      textDecoration: "none",
                      boxShadow: active
                        ? "inset -3px 0 0 #6ee7d8"
                        : "none",
                    }}
                  >
                    {item.label}
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <main
        dir="rtl"
        style={{
          minHeight: "100vh",
          background: "#f4f7f9",
          color: "#172b3a",
          padding: "28px 20px",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ maxWidth: 1180, margin: "0 auto" }}>
          <header
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 16,
              marginBottom: 28,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <button
                type="button"
                aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
                aria-expanded={menuOpen}
                aria-controls="admin-navigation"
                onClick={() => setMenuOpen((current) => !current)}
                style={{
                  display: "flex",
                  flex: "0 0 44px",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 5,
                  width: 44,
                  height: 44,
                  padding: 10,
                  border: "1px solid #dce8e6",
                  borderRadius: 13,
                  background: "#ffffffd9",
                  boxShadow: "0 5px 16px #1734480b",
                  cursor: "pointer",
                }}
              >
                <span style={{ display: "block", width: 19, height: 2, borderRadius: 4, background: "#173448" }} />
                <span style={{ display: "block", width: 19, height: 2, borderRadius: 4, background: "#173448" }} />
                <span style={{ display: "block", width: 19, height: 2, borderRadius: 4, background: "#173448" }} />
              </button>

              <div>
                <div
                  style={{
                    color: "#55b9ad",
                    fontWeight: 800,
                    fontSize: 12,
                    letterSpacing: 1,
                    marginBottom: 8,
                  }}
                >
                  MISHWAR ADMINISTRATION
                </div>

                <h1 style={{ fontSize: 25, margin: 0 }}>
                  إدارة المستخدمين
                </h1>

                <p style={{ color: "#71808b", margin: "9px 0 0", fontSize: 14 }}>
                  إدارة حسابات الركاب والسائقين ومتابعة حالتها.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={loading}
              style={{
                ...buttonStyle,
                background: "#173448",
                color: "#fff",
                border: 0,
                opacity: loading ? 0.6 : 1,
              }}
            >
              {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
            </button>
          </header>

          <section
            style={{
              ...cardStyle,
              marginBottom: 20,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
            }}
          >
            <div>
              <div style={{ color: "#71808b", fontSize: 13 }}>
                إجمالي الحسابات المطابقة
              </div>
              <strong style={{ display: "block", fontSize: 27, marginTop: 8 }}>
                {formatNumber(pagination.total)}
              </strong>
            </div>

            <div style={{ color: "#71808b", fontSize: 12 }}>
              الصفحة {pagination.page} من{" "}
              {Math.max(1, pagination.totalPages)}
            </div>
          </section>

          <section style={{ ...cardStyle, marginBottom: 20 }}>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                setPage(1);
                setAppliedSearch(search);
                setLoading(true);
                setError("");
                setReloadKey((current) => current + 1);
              }}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div style={{ flex: "1 1 260px" }}>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="ابحث بالاسم أو رقم الهاتف..."
                  style={inputStyle}
                />
              </div>

              <select
                value={filter}
                onChange={(event) => {
                  setLoading(true);
                  setError("");
                  setFilter(event.target.value);
                  setPage(1);
                }}
                style={{
                  ...inputStyle,
                  width: "auto",
                  minWidth: 150,
                }}
              >
                <option value="ALL">كل الحالات</option>
                <option value="ACTIVE">الحسابات النشطة</option>
                <option value="SUSPENDED">الحسابات الموقوفة</option>
                <option value="DELETED">الحسابات المحذوفة</option>
              </select>

              <button
                type="submit"
                style={{
                  ...buttonStyle,
                  background: "#173448",
                  color: "#fff",
                  borderColor: "#173448",
                  padding: "11px 20px",
                }}
              >
                بحث
              </button>

              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setAppliedSearch("");
                  setFilter("ALL");
                  setPage(1);
                  setLoading(true);
                  setError("");
                  setReloadKey((current) => current + 1);
                }}
                style={buttonStyle}
              >
                إعادة ضبط
              </button>
            </form>
          </section>

          <section style={cardStyle}>
            <h2 style={{ fontSize: 17, margin: "0 0 18px" }}>
              سجل المستخدمين
            </h2>

            {loading && (
              <div style={{ padding: 35, textAlign: "center", color: "#71808b" }}>
                جارٍ تحميل المستخدمين...
              </div>
            )}

            {!loading && error && (
              <div
                role="alert"
                style={{
                  padding: 18,
                  borderRadius: 10,
                  background: "#fff0ef",
                  color: "#a52a22",
                  lineHeight: 1.8,
                }}
              >
                <div>{error}</div>
                <button
                  type="button"
                  onClick={() => void loadUsers()}
                  style={{ ...buttonStyle, marginTop: 12 }}
                >
                  إعادة المحاولة
                </button>
              </div>
            )}

            {!loading && !error && users.length === 0 && (
              <div
                style={{
                  padding: 35,
                  textAlign: "center",
                  color: "#71808b",
                  lineHeight: 1.9,
                }}
              >
                لا توجد حسابات تطابق معايير البحث.
              </div>
            )}

            {!loading && !error && users.length > 0 && (
              <>
                <div style={{ overflowX: "auto" }}>
                  <table
                    style={{
                      width: "100%",
                      minWidth: 720,
                      borderCollapse: "collapse",
                      textAlign: "right",
                    }}
                  >
                    <thead>
                      <tr style={{ background: "#f7f9fa" }}>
                        {[
                          "المستخدم",
                          "رقم الهاتف",
                          "نوع الحساب",
                          "حالة الحساب",
                          "الرحلات",
                          "تاريخ التسجيل",
                          "التفاصيل",
                        ].map((heading) => (
                          <th
                            key={heading}
                            style={{
                              padding: 13,
                              color: "#71808b",
                              fontSize: 12,
                              fontWeight: 700,
                              borderBottom: "1px solid #e8edf1",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {users.map((user) => (
                        <tr key={user.id}>
                          <td style={tableCellStyle}>
                            <strong>
                              {user.fullName || "بدون اسم"}
                            </strong>
                          </td>

                          <td style={tableCellStyle} dir="ltr">
                            {user.phone}
                          </td>

                          <td style={tableCellStyle}>
                            {user.driverProfile
                              ? "راكب وسائق"
                              : "راكب"}
                          </td>

                          <td style={tableCellStyle}>
                            <StatusBadge status={user.status} />
                          </td>

                          <td style={tableCellStyle}>
                            {formatNumber(user._count?.ridesAsRider)}
                          </td>

                          <td style={tableCellStyle}>
                            {formatDate(user.createdAt)}
                          </td>

                          <td style={tableCellStyle}>
                            <button
                              type="button"
                              onClick={() => void openDetails(user.id)}
                              style={{
                                ...buttonStyle,
                                color: "#087f75",
                              }}
                            >
                              عرض التفاصيل
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                    marginTop: 20,
                  }}
                >
                  <span style={{ color: "#71808b", fontSize: 12 }}>
                    عرض {users.length} من أصل {formatNumber(pagination.total)} حساب
                  </span>

                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      disabled={page <= 1 || loading}
                      onClick={() => {
                        setLoading(true);
                        setPage((current) => Math.max(1, current - 1));
                      }}
                      style={{
                        ...buttonStyle,
                        opacity: page <= 1 ? 0.45 : 1,
                      }}
                    >
                      السابق
                    </button>

                    <button
                      type="button"
                      disabled={
                        page >= pagination.totalPages ||
                        pagination.totalPages === 0 ||
                        loading
                      }
                      onClick={() => {
                        setLoading(true);
                        setPage((current) =>
                          Math.min(pagination.totalPages, current + 1),
                        );
                      }}
                      style={{
                        ...buttonStyle,
                        opacity:
                          page >= pagination.totalPages ||
                          pagination.totalPages === 0
                            ? 0.45
                            : 1,
                      }}
                    >
                      التالي
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>

        {(detailsLoading || detailsError || selected) && (
          <div
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setSelected(null);
                setDetailsError("");
              }
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 100,
              background: "rgba(13, 31, 43, 0.58)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              overflowY: "auto",
            }}
          >
            <section
              dir="rtl"
              style={{
                width: "100%",
                maxWidth: 650,
                maxHeight: "90vh",
                overflowY: "auto",
                background: "#fff",
                borderRadius: 16,
                padding: 22,
                boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
                color: "#173448",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  marginBottom: 20,
                }}
              >
                <h2 style={{ fontSize: 19, margin: 0 }}>
                  تفاصيل المستخدم
                </h2>

                <button
                  type="button"
                  onClick={() => {
                    setSelected(null);
                    setDetailsError("");
                  }}
                  style={buttonStyle}
                >
                  إغلاق
                </button>
              </div>

              {detailsLoading && (
                <div style={{ padding: 30, textAlign: "center" }}>
                  جارٍ تحميل البيانات...
                </div>
              )}

              {detailsError && (
                <div
                  role="alert"
                  style={{
                    padding: 15,
                    background: "#fff0ef",
                    color: "#a52a22",
                    borderRadius: 9,
                  }}
                >
                  {detailsError}
                </div>
              )}

              {selected && (
                <>
                  <div
                    style={{
                      background: "#f7f9fa",
                      borderRadius: 12,
                      padding: 16,
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ fontSize: 19, fontWeight: 800 }}>
                      {selected.fullName || "بدون اسم"}
                    </div>

                    <div
                      dir="ltr"
                      style={{
                        textAlign: "right",
                        color: "#71808b",
                        marginTop: 7,
                      }}
                    >
                      {selected.phone}
                    </div>

                    <div style={{ marginTop: 12 }}>
                      <StatusBadge status={selected.status} />
                    </div>
                  </div>

                  <div style={detailGridStyle}>
                    <DetailItem label="البريد الإلكتروني" value={selected.email || "غير مسجل"} />
                    <DetailItem label="اللغة" value={selected.language || "—"} />
                    <DetailItem label="عدد رحلات الراكب" value={formatNumber(selected._count?.ridesAsRider)} />
                    <DetailItem label="تاريخ التسجيل" value={formatDate(selected.createdAt)} />
                    <DetailItem label="آخر تحديث" value={formatDate(selected.updatedAt)} />
                  </div>

                  {selected.driverProfile && (
                    <>
                      <h3 style={{ fontSize: 16, margin: "24px 0 14px" }}>
                        بيانات السائق
                      </h3>

                      <div style={detailGridStyle}>
                        <DetailItem
                          label="حالة السائق"
                          value={
                            driverStatusLabels[selected.driverProfile.status] ??
                            selected.driverProfile.status
                          }
                        />
                        <DetailItem
                          label="حالة الاتصال"
                          value={selected.driverProfile.isOnline ? "متصل" : "غير متصل"}
                        />
                        <DetailItem
                          label="تقييم السائق"
                          value={formatNumber(selected.driverProfile.ratingAvg)}
                        />
                        <DetailItem
                          label="إجمالي رحلات السائق"
                          value={formatNumber(selected.driverProfile.totalRides)}
                        />
                        <DetailItem
                          label="رصيد المحفظة"
                          value={`${formatNumber(selected.driverProfile.walletBalance)} د.ل`}
                        />
                        <DetailItem
                          label="العمولة المستحقة"
                          value={`${formatNumber(selected.driverProfile.outstandingCommission)} د.ل`}
                        />
                        <DetailItem
                          label="العمولة المحجوزة"
                          value={`${formatNumber(selected.driverProfile.reservedCommission)} د.ل`}
                        />
                        <DetailItem
                          label="عدد التقييمات"
                          value={formatNumber(selected.driverProfile.ratingCount)}
                        />
                      </div>

                      <h3 style={{ fontSize: 16, margin: "24px 0 14px" }}>
                        المركبات النشطة
                      </h3>

                      {selected.driverProfile.vehicles.length === 0 ? (
                        <p style={{ color: "#71808b", fontSize: 13 }}>
                          لا توجد مركبات نشطة مسجلة.
                        </p>
                      ) : (
                        <div style={{ display: "grid", gap: 10 }}>
                          {selected.driverProfile.vehicles.map((vehicle) => (
                            <div
                              key={vehicle.id}
                              style={{
                                border: "1px solid #e8edf1",
                                borderRadius: 10,
                                padding: 13,
                                fontSize: 13,
                                lineHeight: 1.9,
                              }}
                            >
                              <strong>
                                {vehicle.make} {vehicle.model} - {vehicle.year}
                              </strong>
                              <div>اللون: {vehicle.color}</div>
                              <div>رقم اللوحة: {vehicle.plateNumber}</div>
                              <div>نوع المركبة: {vehicle.vehicleType}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}

                  <div style={{ marginTop: 24 }}>
                    {actionError && (
                      <p
                        role="alert"
                        style={{
                          color: "#b42318",
                          background: "#fff0ef",
                          padding: 12,
                          borderRadius: 8,
                          fontSize: 13,
                        }}
                      >
                        {actionError}
                      </p>
                    )}

                    {actionSuccess && (
                      <p
                        role="status"
                        style={{
                          color: "#16794c",
                          background: "#e2f6ed",
                          padding: 12,
                          borderRadius: 8,
                          fontSize: 13,
                        }}
                      >
                        {actionSuccess}
                      </p>
                    )}

                    {selected.status === "ACTIVE" && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void updateStatus("SUSPENDED")}
                        style={{
                          ...buttonStyle,
                          background: "#b42318",
                          color: "#fff",
                          borderColor: "#b42318",
                          width: "100%",
                          padding: 12,
                          opacity: actionBusy ? 0.6 : 1,
                        }}
                      >
                        {actionBusy ? "جارٍ التنفيذ..." : "إيقاف الحساب"}
                      </button>
                    )}

                    {selected.status === "SUSPENDED" && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => void updateStatus("ACTIVE")}
                        style={{
                          ...buttonStyle,
                          background: "#16794c",
                          color: "#fff",
                          borderColor: "#16794c",
                          width: "100%",
                          padding: 12,
                          opacity: actionBusy ? 0.6 : 1,
                        }}
                      >
                        {actionBusy ? "جارٍ التنفيذ..." : "إعادة تفعيل الحساب"}
                      </button>
                    )}

                    {selected.status === "DELETED" && (
                      <p style={{ color: "#b42318", fontSize: 13 }}>
                        هذا الحساب محذوف ولا يمكن إعادة تفعيله من هذا القسم.
                      </p>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}

function DetailItem({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div
      style={{
        background: "#f7f9fa",
        borderRadius: 9,
        padding: 12,
        minWidth: 0,
      }}
    >
      <div style={{ color: "#71808b", fontSize: 11, marginBottom: 7 }}>
        {label}
      </div>
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          overflowWrap: "anywhere",
        }}
      >
        {value}
      </div>
    </div>
  );
}

const tableCellStyle: React.CSSProperties = {
  padding: 13,
  borderBottom: "1px solid #edf0f2",
  fontSize: 13,
  verticalAlign: "middle",
};

const detailGridStyle: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
  gap: 10,
};
