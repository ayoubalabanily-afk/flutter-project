"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Audience = "ALL" | "RIDERS" | "DRIVERS" | "USER";
type Category =
  | "MARKETING"
  | "IMPORTANT"
  | "ACCOUNT"
  | "TRIP"
  | "MAINTENANCE";

type CampaignStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "PROCESSING"
  | "COMPLETED"
  | "PARTIALLY_FAILED"
  | "FAILED"
  | "CANCELLED";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface UserItem {
  id: string;
  phone: string;
  fullName: string | null;
  status: string;
}

interface Campaign {
  id: string;
  title: string;
  body: string;
  category: Category;
  audience: Audience;
  targetUserId: string | null;
  scheduledAt: string | null;
  status: CampaignStatus;
  totalRecipients: number;
  sentCount: number;
  failedCount: number;
  createdAt: string;
  updatedAt: string;
  cancelledAt?: string | null;
  creator?: {
    id: string;
    fullName: string | null;
  } | null;
  targetUser?: {
    id: string;
    fullName: string | null;
    phone: string;
  } | null;
  _count?: {
    notifications: number;
  };
  deliveryStats?: Array<{
    status: string;
    count: number;
  }>;
}

interface CampaignsResponse {
  items: Campaign[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface PreviewResponse {
  audience: Audience;
  totalRecipients: number;
}

interface CampaignForm {
  title: string;
  body: string;
  category: Category;
  audience: Audience;
  scheduledAt: string;
  targetUserId: string;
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

const audienceLabels: Record<Audience, string> = {
  ALL: "جميع المستخدمين",
  RIDERS: "الركاب",
  DRIVERS: "السائقون المعتمدون",
  USER: "مستخدم محدد",
};

const categoryLabels: Record<Category, string> = {
  MARKETING: "عروض وخصومات",
  IMPORTANT: "تنبيهات مهمة",
  ACCOUNT: "تحديثات الحساب",
  TRIP: "تحديثات الرحلات",
  MAINTENANCE: "الصيانة والتوقف",
};

const statusLabels: Record<CampaignStatus, string> = {
  DRAFT: "مسودة",
  SCHEDULED: "مجدولة",
  PROCESSING: "قيد المعالجة",
  COMPLETED: "مكتملة",
  PARTIALLY_FAILED: "مكتملة جزئياً",
  FAILED: "فشلت",
  CANCELLED: "ملغاة",
};

const statusColors: Record<
  CampaignStatus,
  { background: string; color: string }
> = {
  DRAFT: { background: "#edf1f4", color: "#52616a" },
  SCHEDULED: { background: "#e8f0ff", color: "#2455a6" },
  PROCESSING: { background: "#fff1d8", color: "#946000" },
  COMPLETED: { background: "#e1f5eb", color: "#16794c" },
  PARTIALLY_FAILED: { background: "#fff1d8", color: "#946000" },
  FAILED: { background: "#fde8e6", color: "#a52a22" },
  CANCELLED: { background: "#eeeeef", color: "#555" },
};

const emptyForm = (): CampaignForm => ({
  title: "",
  body: "",
  category: "MARKETING",
  audience: "ALL",
  scheduledAt: "",
  targetUserId: "",
});

function isObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isAdminSession(
  value: unknown,
): value is { success: true; user: AdminUser } {
  if (!isObject(value) || value.success !== true) {
    return false;
  }

  const user = value.user;

  if (!isObject(user)) {
    return false;
  }

  return (
    typeof user.id === "string" &&
    typeof user.phone === "string" &&
    user.role === "ADMIN" &&
    (typeof user.fullName === "string" ||
      user.fullName === null)
  );
}

function formatDate(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatNumber(value?: number | null): string {
  return new Intl.NumberFormat("ar-LY").format(value ?? 0);
}

function toDateTimeInput(value?: string | null): string {
  if (!value) return "";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000,
  );

  return localDate.toISOString().slice(0, 16);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تنفيذ العملية.";
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `/api/admin/notifications${path}`,
    {
      ...options,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(options.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
      },
    },
  );

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      isObject(data) && typeof data.message === "string"
        ? data.message
        : "تعذر تنفيذ العملية.";

    throw new Error(message);
  }

  return data as T;
}

function StatusBadge({
  status,
}: {
  status: CampaignStatus;
}) {
  const colors = statusColors[status];

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "6px 11px",
        borderRadius: 30,
        background: colors.background,
        color: colors.color,
        fontSize: 12,
        fontWeight: 700,
        whiteSpace: "nowrap",
      }}
    >
      {statusLabels[status]}
    </span>
  );
}

export default function NotificationsPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [items, setItems] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [audienceFilter, setAudienceFilter] = useState("");

  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState<CampaignForm>(emptyForm());

  const [saving, setSaving] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewCount, setPreviewCount] = useState<number | null>(null);

  const [userSearch, setUserSearch] = useState("");
  const [userResults, setUserResults] = useState<UserItem[]>([]);
  const [userSearchLoading, setUserSearchLoading] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserItem | null>(null);

  const [selected, setSelected] = useState<Campaign | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const loadCampaigns = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      limit: "20",
    });

    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);
    if (categoryFilter) params.set("category", categoryFilter);
    if (audienceFilter) params.set("audience", audienceFilter);

    const result = await apiRequest<CampaignsResponse>(
      `?${params.toString()}`,
    );

    setItems(result.items);
    setTotal(result.pagination.total);
    setTotalPages(Math.max(1, result.pagination.totalPages));
  }, [
    page,
    search,
    statusFilter,
    categoryFilter,
    audienceFilter,
  ]);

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
          setError("تعذر الاتصال للتحقق من جلسة الإدارة.");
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

  useEffect(() => {
    if (!user) return;

    let active = true;

    async function fetchCampaigns() {
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "20",
        });

        if (search) params.set("search", search);
        if (statusFilter) params.set("status", statusFilter);
        if (categoryFilter) params.set("category", categoryFilter);
        if (audienceFilter) params.set("audience", audienceFilter);

        const result = await apiRequest<CampaignsResponse>(
          `?${params.toString()}`,
        );

        if (!active) return;

        setItems(result.items);
        setTotal(result.pagination.total);
        setTotalPages(
          Math.max(1, result.pagination.totalPages),
        );
        setError("");
      } catch (exception) {
        if (!active) return;

        setError(getErrorMessage(exception));
        setItems([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchCampaigns();

    return () => {
      active = false;
    };
  }, [
    user,
    page,
    search,
    statusFilter,
    categoryFilter,
    audienceFilter,
    reloadKey,
  ]);

  useEffect(() => {
    if (!menuOpen && !formOpen && !selected) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setFormOpen(false);
        setSelected(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, formOpen, selected]);

  function refreshCampaigns() {
    setLoading(true);
    setReloadKey((current) => current + 1);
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
    } catch (exception) {
      setError(getErrorMessage(exception));
      setLoggingOut(false);
    }
  }

  function updateForm<K extends keyof CampaignForm>(
    key: K,
    value: CampaignForm[K],
  ) {
    setForm((current) => ({
      ...current,
      [key]: value,
    }));

    setPreviewCount(null);
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setPreviewCount(null);
    setSelectedUser(null);
    setUserSearch("");
    setUserResults([]);
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  function openEdit(campaign: Campaign) {
    if (
      campaign.status !== "DRAFT" &&
      campaign.status !== "SCHEDULED"
    ) {
      setError("لا يمكن تعديل الحملة بعد بدء معالجتها.");
      return;
    }

    setEditing(campaign);

    setForm({
      title: campaign.title,
      body: campaign.body,
      category: campaign.category,
      audience: campaign.audience,
      scheduledAt: toDateTimeInput(campaign.scheduledAt),
      targetUserId: campaign.targetUserId ?? "",
    });

    setSelectedUser(
      campaign.targetUser
        ? {
            id: campaign.targetUser.id,
            fullName: campaign.targetUser.fullName,
            phone: campaign.targetUser.phone,
            status: "ACTIVE",
          }
        : null,
    );

    setPreviewCount(null);
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  async function searchUsers() {
    const query = userSearch.trim();

    if (query.length < 2) {
      setError("أدخل اسم المستخدم أو رقم هاتفه للبحث.");
      return;
    }

    setUserSearchLoading(true);
    setUserResults([]);
    setError("");

    try {
      const params = new URLSearchParams({
        page: "1",
        limit: "10",
        search: query,
        status: "ACTIVE",
      });

      const response = await fetch(
        `/api/admin/users?${params.toString()}`,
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
          isObject(data) && typeof data.message === "string"
            ? data.message
            : "تعذر البحث عن المستخدم.";

        throw new Error(message);
      }

      if (
        !isObject(data) ||
        !Array.isArray(data.items) ||
        !("pagination" in data)
      ) {
        throw new Error("استجابة البحث عن المستخدم غير صحيحة.");
      }

      const results = data.items.filter(
        (item): item is UserItem =>
          isObject(item) &&
          typeof item.id === "string" &&
          typeof item.phone === "string" &&
          (typeof item.fullName === "string" ||
            item.fullName === null) &&
          typeof item.status === "string",
      );

      setUserResults(results);
    } catch (exception) {
      setError(getErrorMessage(exception));
    } finally {
      setUserSearchLoading(false);
    }
  }

  async function previewRecipients() {
    if (
      form.audience === "USER" &&
      !form.targetUserId
    ) {
      setError("حدد المستخدم المستهدف أولاً.");
      return;
    }

    setPreviewLoading(true);
    setError("");
    setPreviewCount(null);

    try {
      const result = await apiRequest<PreviewResponse>(
        "/preview",
        {
          method: "POST",
          body: JSON.stringify({
            audience: form.audience,
            targetUserId:
              form.audience === "USER"
                ? form.targetUserId
                : null,
          }),
        },
      );

      setPreviewCount(result.totalRecipients);
    } catch (exception) {
      setError(getErrorMessage(exception));
    } finally {
      setPreviewLoading(false);
    }
  }

  async function submitCampaign(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    setError("");
    setNotice("");

    if (form.title.trim().length < 3) {
      setError("عنوان الإشعار يجب ألا يقل عن ثلاثة أحرف.");
      return;
    }

    if (!form.body.trim()) {
      setError("محتوى الإشعار مطلوب.");
      return;
    }

    if (form.body.trim().length > 2000) {
      setError("محتوى الإشعار يتجاوز الحد المسموح.");
      return;
    }

    if (
      form.audience === "USER" &&
      !form.targetUserId
    ) {
      setError("حدد المستخدم المستهدف.");
      return;
    }

    let scheduledAt: string | null = null;

    if (form.scheduledAt) {
      const date = new Date(form.scheduledAt);

      if (Number.isNaN(date.getTime())) {
        setError("موعد الإرسال غير صالح.");
        return;
      }

      if (date.getTime() <= Date.now()) {
        setError(
          "موعد الإرسال المجدول يجب أن يكون في المستقبل.",
        );
        return;
      }

      scheduledAt = date.toISOString();
    }

    if (
      previewCount === null ||
      previewCount < 1
    ) {
      setError(
        "نفّذ معاينة المستلمين وتأكد من وجود مستلمين قبل الحفظ.",
      );
      return;
    }

    setSaving(true);

    try {
      const payload = {
        title: form.title.trim(),
        body: form.body.trim(),
        category: form.category,
        audience: form.audience,
        targetUserId:
          form.audience === "USER"
            ? form.targetUserId
            : null,
        scheduledAt,
      };

      if (editing) {
        await apiRequest(
          `/${encodeURIComponent(editing.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );

        setNotice("تم تحديث الحملة بنجاح.");
      } else {
        await apiRequest(
          "",
          {
            method: "POST",
            body: JSON.stringify(payload),
          },
        );

        setNotice(
          scheduledAt
            ? "تم إنشاء الحملة وجدولتها بنجاح."
            : "تم إنشاء الحملة كمسودة. يمكنك مراجعتها ثم بدء معالجتها.",
        );
      }

      setFormOpen(false);
      setEditing(null);
      setSelectedUser(null);
      setPreviewCount(null);
      refreshCampaigns();
    } catch (exception) {
      setError(getErrorMessage(exception));
    } finally {
      setSaving(false);
    }
  }

  async function openDetails(campaign: Campaign) {
    setSelected(campaign);
    setDetailsLoading(true);
    setError("");

    try {
      const details = await apiRequest<Campaign>(
        `/${encodeURIComponent(campaign.id)}`,
      );

      setSelected(details);
    } catch (exception) {
      setError(getErrorMessage(exception));
      setSelected(null);
    } finally {
      setDetailsLoading(false);
    }
  }

  async function startCampaign(campaign: Campaign) {
    if (
      !window.confirm(
        `هل تريد اعتماد الحملة "${campaign.title}" وبدء معالجتها؟`,
      )
    ) {
      return;
    }

    setActionBusy(true);
    setError("");
    setNotice("");

    try {
      const result = await apiRequest<{
        success: boolean;
        message?: string;
      }>(
        `/${encodeURIComponent(campaign.id)}/send`,
        {
          method: "POST",
        },
      );

      setNotice(
        result.message ??
          "تم اعتماد الحملة وإضافتها إلى قائمة المعالجة.",
      );

      setSelected(null);
      refreshCampaigns();
    } catch (exception) {
      setError(getErrorMessage(exception));
    } finally {
      setActionBusy(false);
    }
  }

  async function cancelCampaign(campaign: Campaign) {
    if (
      !window.confirm(
        `هل تريد إلغاء الحملة "${campaign.title}"؟`,
      )
    ) {
      return;
    }

    setActionBusy(true);
    setError("");
    setNotice("");

    try {
      await apiRequest(
        `/${encodeURIComponent(campaign.id)}/cancel`,
        {
          method: "POST",
        },
      );

      setNotice("تم إلغاء الحملة بنجاح.");
      setSelected(null);
      refreshCampaigns();
    } catch (exception) {
      setError(getErrorMessage(exception));
    } finally {
      setActionBusy(false);
    }
  }

  const cardStyle: React.CSSProperties = {
    minWidth: 0,
    padding: 20,
    border: "1px solid #e5eded",
    borderRadius: 18,
    background: "#ffffffdf",
    boxShadow: "0 8px 24px rgba(23,52,72,0.07)",
    backdropFilter: "blur(12px)",
  };

  const buttonStyle: React.CSSProperties = {
    minHeight: 40,
    padding: "9px 14px",
    border: "1px solid #dce6e5",
    borderRadius: 10,
    background: "#fff",
    color: "#173448",
    fontFamily: "inherit",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  };

  const primaryButtonStyle: React.CSSProperties = {
    ...buttonStyle,
    borderColor: "#087f75",
    background: "#087f75",
    color: "#fff",
  };

  const inputStyle: React.CSSProperties = {
    width: "100%",
    minHeight: 43,
    padding: "10px 12px",
    border: "1px solid #dce5e5",
    borderRadius: 10,
    outlineColor: "#0ea394",
    background: "#fff",
    color: "#173448",
    fontFamily: "inherit",
    fontSize: 13,
  };

  if (checking) {
    return (
      <main className="notifications-center">
        <div className="notifications-loading">
          جارٍ التحقق من جلسة الإدارة...
        </div>

        <style jsx>{`
          .notifications-center {
            display: grid;
            min-height: 100vh;
            place-items: center;
            background: #f3f7f7;
            color: #52616a;
            font-family: Arial, sans-serif;
          }

          .notifications-loading {
            padding: 24px;
            text-align: center;
          }
        `}</style>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="notifications-page"
    >
      <div className="page-shell">
        <header className="topbar">
          <div className="topbar-leading">
            <button
              type="button"
              className="menu-toggle"
              aria-label="فتح القائمة"
              onClick={() => setMenuOpen(true)}
            >
              <span />
              <span />
              <span />
            </button>

            <div className="brand">
              <span className="brand-mark">م</span>
              <span>MISHWAR</span>
            </div>

            <div className="topbar-heading">
              <strong>منصة مشوار لإدارة النقل الذكي</strong>
              <small>ADMINISTRATION</small>
            </div>
          </div>

          <div className="topbar-user">
            <span className="system-status">
              مركز الإشعارات
            </span>

            <span className="admin-avatar">
              {(user?.fullName || "م").slice(0, 1)}
            </span>

            <span className="admin-name">
              {user?.fullName || "مدير النظام"}
            </span>

            <button
              type="button"
              className="logout-button"
              disabled={loggingOut}
              onClick={() => void logout()}
            >
              {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        </header>

        <section className="page-heading">
          <div>
            <div className="eyebrow">
              NOTIFICATION MANAGEMENT
            </div>

            <h1>مركز الإشعارات</h1>

            <p>
              إدارة الإشعارات والحملات الموجهة للركاب والسائقين ومتابعة حالتها.
            </p>
          </div>

          <button
            type="button"
            style={primaryButtonStyle}
            onClick={openCreate}
          >
            <span className="button-plus">＋</span>
            إنشاء إشعار جديد
          </button>
        </section>

        {error && (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError("")}
              aria-label="إغلاق التنبيه"
            >
              ×
            </button>
          </div>
        )}

        {notice && (
          <div className="alert alert-success" role="status">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="إغلاق التنبيه"
            >
              ×
            </button>
          </div>
        )}

        <section className="stats-grid">
          <div className="stat-card">
            <span>إجمالي الحملات المطابقة</span>
            <strong>{formatNumber(total)}</strong>
          </div>

          <div className="stat-card">
            <span>عدد الحملات في الصفحة</span>
            <strong>{formatNumber(items.length)}</strong>
          </div>

          <div className="stat-card">
            <span>الحملات المجدولة في الصفحة</span>
            <strong>
              {formatNumber(
                items.filter(
                  (item) => item.status === "SCHEDULED",
                ).length,
              )}
            </strong>
          </div>

          <div className="stat-card">
            <span>قيد المعالجة في الصفحة</span>
            <strong>
              {formatNumber(
                items.filter(
                  (item) => item.status === "PROCESSING",
                ).length,
              )}
            </strong>
          </div>
        </section>

        <section style={cardStyle}>
          <div className="section-heading">
            <div>
              <h2>سجل الحملات والإشعارات</h2>
              <p>ابحث عن الحملات وراجع حالة كل حملة.</p>
            </div>

            <button
              type="button"
              style={buttonStyle}
              disabled={loading}
              onClick={refreshCampaigns}
            >
              {loading ? "جارٍ التحديث..." : "تحديث"}
            </button>
          </div>

          <form
            className="filters"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setSearch(searchInput.trim());
              setLoading(true);
            }}
          >
            <input
              style={inputStyle}
              type="search"
              value={searchInput}
              onChange={(event) =>
                setSearchInput(event.target.value)
              }
              placeholder="ابحث بعنوان الإشعار أو محتواه..."
            />

            <select
              style={inputStyle}
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
                setLoading(true);
              }}
            >
              <option value="">كل الحالات</option>
              {Object.entries(statusLabels).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>

            <select
              style={inputStyle}
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPage(1);
                setLoading(true);
              }}
            >
              <option value="">كل التصنيفات</option>
              {Object.entries(categoryLabels).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>

            <select
              style={inputStyle}
              value={audienceFilter}
              onChange={(event) => {
                setAudienceFilter(event.target.value);
                setPage(1);
                setLoading(true);
              }}
            >
              <option value="">كل الفئات المستهدفة</option>
              {Object.entries(audienceLabels).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ),
              )}
            </select>

            <button
              type="submit"
              style={primaryButtonStyle}
            >
              بحث
            </button>

            <button
              type="button"
              style={buttonStyle}
              onClick={() => {
                setSearchInput("");
                setSearch("");
                setStatusFilter("");
                setCategoryFilter("");
                setAudienceFilter("");
                setPage(1);
                setLoading(true);
              }}
            >
              إعادة ضبط
            </button>
          </form>

          {loading ? (
            <div className="empty-state">
              جارٍ تحميل الحملات...
            </div>
          ) : items.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">◉</div>
              <strong>لا توجد حملات إشعارات</strong>
              <span>
                لم يتم العثور على حملات تطابق معايير البحث الحالية.
              </span>
            </div>
          ) : (
            <div className="table-wrapper">
              <table className="campaign-table">
                <thead>
                  <tr>
                    <th>عنوان الإشعار</th>
                    <th>التصنيف</th>
                    <th>الفئة المستهدفة</th>
                    <th>المستلمون</th>
                    <th>الحالة</th>
                    <th>موعد الإرسال</th>
                    <th>التفاصيل</th>
                  </tr>
                </thead>

                <tbody>
                  {items.map((campaign) => (
                    <tr key={campaign.id}>
                      <td>
                        <div className="campaign-title">
                          <strong>{campaign.title}</strong>
                          <small>
                            {formatDate(campaign.createdAt)}
                          </small>
                        </div>
                      </td>

                      <td>
                        {categoryLabels[campaign.category]}
                      </td>

                      <td>
                        {audienceLabels[campaign.audience]}
                      </td>

                      <td>
                        {formatNumber(campaign.totalRecipients)}
                      </td>

                      <td>
                        <StatusBadge status={campaign.status} />
                      </td>

                      <td>
                        {formatDate(campaign.scheduledAt)}
                      </td>

                      <td>
                        <button
                          type="button"
                          style={buttonStyle}
                          onClick={() => void openDetails(campaign)}
                        >
                          عرض
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="pagination">
            <span>
              إجمالي النتائج: {formatNumber(total)}
              {" · "}
              الصفحة {formatNumber(page)} من{" "}
              {formatNumber(totalPages)}
            </span>

            <div>
              <button
                type="button"
                style={buttonStyle}
                disabled={page <= 1 || loading}
                onClick={() => {
                  setPage((current) =>
                    Math.max(1, current - 1),
                  );
                  setLoading(true);
                }}
              >
                السابق
              </button>

              <button
                type="button"
                style={buttonStyle}
                disabled={page >= totalPages || loading}
                onClick={() => {
                  setPage((current) =>
                    Math.min(totalPages, current + 1),
                  );
                  setLoading(true);
                }}
              >
                التالي
              </button>
            </div>
          </div>
        </section>

        <footer className="page-footer">
          MISHWAR ADMINISTRATION · NOTIFICATION CENTER
        </footer>
      </div>

      {menuOpen && (
        <div
          className="drawer-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setMenuOpen(false);
            }
          }}
        >
          <aside className="navigation-drawer">
            <div className="drawer-heading">
              <div>
                <strong>MISHWAR</strong>
                <small>لوحة الإدارة</small>
              </div>

              <button
                type="button"
                style={buttonStyle}
                onClick={() => setMenuOpen(false)}
              >
                ×
              </button>
            </div>

            <nav>
              {navigation.map((group) => (
                <div className="nav-group" key={group.title}>
                  <h3>{group.title}</h3>

                  {group.items.map((item) => (
                    <button
                      type="button"
                      key={item.href}
                      className={
                        item.href === "/notifications"
                          ? "nav-link active"
                          : "nav-link"
                      }
                      onClick={() => {
                        setMenuOpen(false);
                        router.push(item.href);
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {formOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !saving
            ) {
              setFormOpen(false);
            }
          }}
        >
          <section className="campaign-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">
                  CAMPAIGN EDITOR
                </span>
                <h2>
                  {editing
                    ? "تعديل حملة الإشعارات"
                    : "إنشاء إشعار جديد"}
                </h2>
              </div>

              <button
                type="button"
                style={buttonStyle}
                disabled={saving}
                onClick={() => setFormOpen(false)}
              >
                إغلاق
              </button>
            </div>

            <form
              onSubmit={(event) =>
                void submitCampaign(event)
              }
            >
              <div className="form-grid">
                <label className="field full">
                  <span>عنوان الإشعار</span>
                  <input
                    style={inputStyle}
                    value={form.title}
                    maxLength={120}
                    onChange={(event) =>
                      updateForm("title", event.target.value)
                    }
                    placeholder="اكتب عنوان الإشعار"
                    required
                  />
                </label>

                <label className="field full">
                  <span>محتوى الإشعار</span>
                  <textarea
                    style={{
                      ...inputStyle,
                      minHeight: 125,
                      resize: "vertical",
                      lineHeight: 1.8,
                    }}
                    value={form.body}
                    maxLength={2000}
                    onChange={(event) =>
                      updateForm("body", event.target.value)
                    }
                    placeholder="اكتب محتوى الإشعار..."
                    required
                  />
                  <small>
                    {form.body.length} / 2000
                  </small>
                </label>

                <label className="field">
                  <span>تصنيف الإشعار</span>
                  <select
                    style={inputStyle}
                    value={form.category}
                    onChange={(event) =>
                      updateForm(
                        "category",
                        event.target.value as Category,
                      )
                    }
                  >
                    {Object.entries(categoryLabels).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                <label className="field">
                  <span>الفئة المستهدفة</span>
                  <select
                    style={inputStyle}
                    value={form.audience}
                    onChange={(event) => {
                      const audience =
                        event.target.value as Audience;

                      setForm((current) => ({
                        ...current,
                        audience,
                        targetUserId:
                          audience === "USER"
                            ? current.targetUserId
                            : "",
                      }));

                      if (audience !== "USER") {
                        setSelectedUser(null);
                        setUserResults([]);
                        setUserSearch("");
                      }

                      setPreviewCount(null);
                    }}
                  >
                    {Object.entries(audienceLabels).map(
                      ([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ),
                    )}
                  </select>
                </label>

                {form.audience === "USER" && (
                  <div className="field full user-picker">
                    <span>المستخدم المستهدف</span>

                    {selectedUser ? (
                      <div className="selected-user">
                        <div>
                          <strong>
                            {selectedUser.fullName || "بدون اسم"}
                          </strong>
                          <small dir="ltr">
                            {selectedUser.phone}
                          </small>
                        </div>

                        <button
                          type="button"
                          style={buttonStyle}
                          onClick={() => {
                            setSelectedUser(null);
                            setUserResults([]);
                            setForm((current) => ({
                              ...current,
                              targetUserId: "",
                            }));
                            setPreviewCount(null);
                          }}
                        >
                          تغيير المستخدم
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="user-search">
                          <input
                            style={inputStyle}
                            value={userSearch}
                            onChange={(event) =>
                              setUserSearch(event.target.value)
                            }
                            placeholder="ابحث بالاسم أو رقم الهاتف..."
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                void searchUsers();
                              }
                            }}
                          />

                          <button
                            type="button"
                            style={buttonStyle}
                            disabled={userSearchLoading}
                            onClick={() => void searchUsers()}
                          >
                            {userSearchLoading
                              ? "جارٍ البحث..."
                              : "بحث"}
                          </button>
                        </div>

                        {userResults.length > 0 && (
                          <div className="user-results">
                            {userResults.map((result) => (
                              <button
                                type="button"
                                key={result.id}
                                onClick={() => {
                                  setSelectedUser(result);
                                  setForm((current) => ({
                                    ...current,
                                    targetUserId: result.id,
                                  }));
                                  setUserResults([]);
                                  setPreviewCount(null);
                                }}
                              >
                                <strong>
                                  {result.fullName || "بدون اسم"}
                                </strong>
                                <small dir="ltr">
                                  {result.phone}
                                </small>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                <label className="field full">
                  <span>موعد الإرسال</span>
                  <input
                    style={inputStyle}
                    type="datetime-local"
                    value={form.scheduledAt}
                    onChange={(event) =>
                      updateForm(
                        "scheduledAt",
                        event.target.value,
                      )
                    }
                  />
                  <small>
                    اترك الموعد فارغاً لإنشاء حملة فورية كمسودة.
                  </small>
                </label>
              </div>

              <div className="preview-panel">
                <div>
                  <strong>معاينة عدد المستلمين</strong>
                  <small>
                    يتم احتساب المستخدمين النشطين المطابقين للفئة المستهدفة.
                  </small>
                </div>

                <button
                  type="button"
                  style={buttonStyle}
                  disabled={previewLoading || saving}
                  onClick={() => void previewRecipients()}
                >
                  {previewLoading
                    ? "جارٍ الاحتساب..."
                    : "معاينة المستلمين"}
                </button>

                {previewCount !== null && (
                  <div className="preview-count">
                    {formatNumber(previewCount)}
                    <small>مستلم متوقع</small>
                  </div>
                )}
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  style={buttonStyle}
                  disabled={saving}
                  onClick={() => setFormOpen(false)}
                >
                  إلغاء
                </button>

                <button
                  type="submit"
                  style={primaryButtonStyle}
                  disabled={
                    saving ||
                    previewCount === null ||
                    previewCount < 1
                  }
                >
                  {saving
                    ? "جارٍ الحفظ..."
                    : editing
                      ? "حفظ التعديلات"
                      : form.scheduledAt
                        ? "حفظ وجدولة الحملة"
                        : "إنشاء المسودة"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selected && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !actionBusy
            ) {
              setSelected(null);
            }
          }}
        >
          <section className="details-modal">
            <div className="modal-heading">
              <div>
                <span className="eyebrow">
                  CAMPAIGN DETAILS
                </span>
                <h2>تفاصيل الحملة</h2>
              </div>

              <button
                type="button"
                style={buttonStyle}
                onClick={() => setSelected(null)}
              >
                إغلاق
              </button>
            </div>

            {detailsLoading ? (
              <div className="empty-state">
                جارٍ تحميل التفاصيل...
              </div>
            ) : (
              <>
                <div className="details-title">
                  <h3>{selected.title}</h3>
                  <StatusBadge status={selected.status} />
                  <p>{selected.body}</p>
                </div>

                <div className="details-grid">
                  <div>
                    <span>التصنيف</span>
                    <strong>
                      {categoryLabels[selected.category]}
                    </strong>
                  </div>

                  <div>
                    <span>الفئة المستهدفة</span>
                    <strong>
                      {audienceLabels[selected.audience]}
                    </strong>
                  </div>

                  <div>
                    <span>عدد المستلمين</span>
                    <strong>
                      {formatNumber(selected.totalRecipients)}
                    </strong>
                  </div>

                  <div>
                    <span>عدد الإشعارات المسجلة</span>
                    <strong>
                      {formatNumber(
                        selected._count?.notifications,
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>تاريخ الإنشاء</span>
                    <strong>
                      {formatDate(selected.createdAt)}
                    </strong>
                  </div>

                  <div>
                    <span>موعد الإرسال</span>
                    <strong>
                      {formatDate(selected.scheduledAt)}
                    </strong>
                  </div>

                  <div>
                    <span>المدير المنشئ</span>
                    <strong>
                      {selected.creator?.fullName || "—"}
                    </strong>
                  </div>

                  {selected.targetUser && (
                    <div>
                      <span>المستخدم المستهدف</span>
                      <strong>
                        {selected.targetUser.fullName || "بدون اسم"}
                        {" · "}
                        {selected.targetUser.phone}
                      </strong>
                    </div>
                  )}
                </div>

                {selected.deliveryStats &&
                  selected.deliveryStats.length > 0 && (
                    <div className="delivery-stats">
                      <h3>إحصائيات المعالجة</h3>

                      {selected.deliveryStats.map((stat) => (
                        <div key={stat.status}>
                          <span>
                            {stat.status === "SENT"
                              ? "محفوظة في صندوق الإشعارات"
                              : stat.status === "FAILED"
                                ? "فشلت"
                                : "قيد الانتظار"}
                          </span>
                          <strong>
                            {formatNumber(stat.count)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}

                <div className="delivery-note">
                  حالة SENT تعني حفظ الإشعار داخل صندوق المستخدم في النظام،
                  ولا تعني وصول إشعار Push إلى الهاتف. يتطلب ذلك ربط FCM
                  وتسجيل رموز الأجهزة.
                </div>

                <div className="modal-actions">
                  {(selected.status === "DRAFT" ||
                    selected.status === "SCHEDULED") && (
                    <>
                      <button
                        type="button"
                        style={buttonStyle}
                        disabled={actionBusy}
                        onClick={() => {
                          const campaign = selected;
                          setSelected(null);
                          openEdit(campaign);
                        }}
                      >
                        تعديل الحملة
                      </button>

                      <button
                        type="button"
                        style={{
                          ...buttonStyle,
                          color: "#a52a22",
                          borderColor: "#efc9c5",
                        }}
                        disabled={actionBusy}
                        onClick={() =>
                          void cancelCampaign(selected)
                        }
                      >
                        إلغاء الحملة
                      </button>
                    </>
                  )}

                  {selected.status === "DRAFT" &&
                    selected.scheduledAt === null && (
                    <button
                      type="button"
                      style={primaryButtonStyle}
                      disabled={actionBusy}
                      onClick={() =>
                        void startCampaign(selected)
                      }
                    >
                      {actionBusy
                        ? "جارٍ الاعتماد..."
                        : "اعتماد وبدء المعالجة"}
                    </button>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <style jsx>{`
        .notifications-page {
          min-height: 100vh;
          padding: 22px;
          background:
            radial-gradient(circle at 8% 4%, #dff3ef 0, transparent 28%),
            radial-gradient(circle at 95% 92%, #e7eef7 0, transparent 28%),
            #f3f7f7;
          color: #173448;
          font-family: Arial, Tahoma, sans-serif;
        }

        .page-shell {
          width: 100%;
          max-width: 1500px;
          min-height: calc(100vh - 44px);
          margin: 0 auto;
          display: flex;
          flex-direction: column;
          gap: 20px;
        }

        .topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          padding: 14px 17px;
          border: 1px solid #e2ebea;
          border-radius: 18px;
          background: #ffffffd9;
          box-shadow: 0 8px 24px #1734480b;
          backdrop-filter: blur(12px);
        }

        .topbar-leading,
        .topbar-user {
          display: flex;
          align-items: center;
          gap: 12px;
          min-width: 0;
        }

        .menu-toggle {
          display: flex;
          width: 43px;
          height: 43px;
          flex: 0 0 43px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #dce8e6;
          border-radius: 12px;
          background: #fff;
        }

        .menu-toggle span {
          width: 19px;
          height: 2px;
          border-radius: 4px;
          background: #173448;
        }

        .brand {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #173448;
          font-size: 17px;
          font-weight: 800;
          direction: ltr;
        }

        .brand-mark {
          display: grid;
          width: 34px;
          height: 34px;
          place-items: center;
          border-radius: 10px;
          background: #087f75;
          color: white;
          direction: rtl;
        }

        .topbar-heading {
          display: flex;
          flex-direction: column;
          gap: 4px;
          padding-right: 12px;
          border-right: 1px solid #e6eded;
          font-size: 12px;
        }

        .topbar-heading small {
          color: #0a9385;
          font-size: 9px;
          letter-spacing: 1.4px;
          direction: ltr;
          text-align: right;
        }

        .topbar-user {
          flex-wrap: wrap;
          justify-content: flex-end;
          font-size: 12px;
        }

        .system-status {
          padding: 7px 11px;
          border-radius: 20px;
          background: #e1f5ef;
          color: #08745f;
          white-space: nowrap;
          font-weight: 700;
        }

        .admin-avatar {
          display: grid;
          width: 34px;
          height: 34px;
          flex: 0 0 34px;
          place-items: center;
          border-radius: 50%;
          background: #173448;
          color: white;
          font-weight: 800;
        }

        .admin-name {
          max-width: 130px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .logout-button {
          min-height: 35px;
          padding: 7px 10px;
          border: 1px solid #dce6e5;
          border-radius: 9px;
          background: white;
          color: #52616a;
          font-family: inherit;
          font-size: 11px;
        }

        .logout-button:disabled {
          opacity: 0.5;
        }

        .page-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          padding: 8px 2px;
        }

        .eyebrow {
          margin-bottom: 8px;
          color: #0b9384;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1.5px;
          direction: ltr;
          text-align: right;
        }

        .page-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 27px;
        }

        .page-heading p {
          margin: 8px 0 0;
          color: #71808b;
          font-size: 13px;
          line-height: 1.8;
        }

        .button-plus {
          margin-left: 5px;
          font-size: 17px;
        }

        .stats-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 13px;
        }

        .stat-card {
          min-width: 0;
          padding: 18px;
          border: 1px solid #e4eceb;
          border-radius: 16px;
          background: #ffffffd9;
          box-shadow: 0 7px 22px #1734480b;
          backdrop-filter: blur(10px);
        }

        .stat-card span {
          display: block;
          color: #71808b;
          font-size: 12px;
        }

        .stat-card strong {
          display: block;
          margin-top: 8px;
          color: #087f75;
          font-size: 28px;
        }

        .section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 18px;
        }

        .section-heading h2 {
          margin: 0;
          color: #173448;
          font-size: 17px;
        }

        .section-heading p {
          margin: 7px 0 0;
          color: #84939a;
          font-size: 12px;
        }

        .filters {
          display: grid;
          grid-template-columns:
            minmax(180px, 2fr)
            repeat(3, minmax(145px, 1fr))
            auto auto;
          gap: 9px;
          margin-bottom: 18px;
        }

        .table-wrapper {
          width: 100%;
          overflow-x: auto;
          border: 1px solid #e8eeee;
          border-radius: 12px;
        }

        .campaign-table {
          width: 100%;
          min-width: 850px;
          border-collapse: collapse;
          text-align: right;
          font-size: 12px;
        }

        .campaign-table th {
          padding: 13px 11px;
          background: #f3f7f7;
          color: #60717a;
          font-size: 11px;
          white-space: nowrap;
        }

        .campaign-table td {
          padding: 13px 11px;
          border-top: 1px solid #edf1f1;
          color: #52616a;
          vertical-align: middle;
        }

        .campaign-table tbody tr:hover td {
          background: #f9fcfb;
        }

        .campaign-title {
          display: flex;
          min-width: 150px;
          flex-direction: column;
          gap: 5px;
        }

        .campaign-title strong {
          color: #173448;
          font-size: 12px;
        }

        .campaign-title small {
          color: #94a0a5;
          font-size: 10px;
        }

        .empty-state {
          display: flex;
          min-height: 190px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 9px;
          color: #84939a;
          text-align: center;
          font-size: 12px;
        }

        .empty-state strong {
          color: #52616a;
          font-size: 14px;
        }

        .empty-icon {
          display: grid;
          width: 43px;
          height: 43px;
          place-items: center;
          border-radius: 14px;
          background: #e7f4f1;
          color: #087f75;
          font-size: 23px;
        }

        .pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-top: 18px;
          color: #84939a;
          font-size: 11px;
        }

        .pagination > div {
          display: flex;
          gap: 7px;
        }

        .pagination button:disabled {
          cursor: not-allowed;
          opacity: 0.45;
        }

        .page-footer {
          margin-top: auto;
          padding: 12px;
          color: #a0aaaf;
          font-size: 9px;
          letter-spacing: 1.2px;
          text-align: center;
          direction: ltr;
        }

        .alert {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 15px;
          border-radius: 11px;
          font-size: 12px;
          line-height: 1.7;
        }

        .alert button {
          border: 0;
          background: transparent;
          font-size: 20px;
        }

        .alert-error {
          border: 1px solid #f0c9c5;
          background: #fff3f1;
          color: #a52a22;
        }

        .alert-success {
          border: 1px solid #c8e8d8;
          background: #effaf4;
          color: #16794c;
        }

        .drawer-backdrop,
        .modal-backdrop {
          position: fixed;
          inset: 0;
          z-index: 100;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          overflow-y: auto;
          background: rgba(13, 31, 43, 0.58);
          backdrop-filter: blur(4px);
        }

        .drawer-backdrop {
          justify-content: flex-start;
          padding: 0;
        }

        .navigation-drawer {
          width: min(330px, 88vw);
          height: 100%;
          padding: 22px 17px;
          overflow-y: auto;
          background: #fff;
          box-shadow: 15px 0 50px #102a4326;
        }

        .drawer-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding-bottom: 19px;
          border-bottom: 1px solid #edf1f1;
        }

        .drawer-heading div {
          display: flex;
          flex-direction: column;
          gap: 5px;
          direction: ltr;
        }

        .drawer-heading strong {
          color: #173448;
          font-size: 17px;
        }

        .drawer-heading small {
          color: #84939a;
          direction: rtl;
        }

        .nav-group {
          padding-top: 19px;
        }

        .nav-group h3 {
          margin: 0 9px 9px;
          color: #98a4a9;
          font-size: 11px;
        }

        .nav-link {
          display: block;
          width: 100%;
          padding: 11px 12px;
          border: 0;
          border-radius: 9px;
          background: transparent;
          color: #52616a;
          font-family: inherit;
          font-size: 13px;
          text-align: right;
        }

        .nav-link:hover {
          background: #f3f8f7;
          color: #087f75;
        }

        .nav-link.active {
          background: #e6f5f1;
          color: #087f75;
          font-weight: 800;
        }

        .campaign-modal,
        .details-modal {
          width: 100%;
          max-width: 760px;
          max-height: 92vh;
          overflow-y: auto;
          padding: 23px;
          border: 1px solid #e5eded;
          border-radius: 19px;
          background: #fff;
          box-shadow: 0 25px 70px #102a4333;
        }

        .details-modal {
          max-width: 680px;
        }

        .modal-heading {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 14px;
          margin-bottom: 22px;
        }

        .modal-heading h2 {
          margin: 0;
          color: #173448;
          font-size: 20px;
        }

        .form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 15px;
        }

        .field {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 8px;
          color: #52616a;
          font-size: 12px;
          font-weight: 700;
        }

        .field.full {
          grid-column: 1 / -1;
        }

        .field small {
          color: #94a0a5;
          font-size: 10px;
          font-weight: 400;
        }

        .preview-panel {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 13px;
          margin-top: 20px;
          padding: 15px;
          border: 1px solid #dcece8;
          border-radius: 12px;
          background: #f4faf8;
        }

        .preview-panel > div:first-child {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .preview-panel strong {
          color: #173448;
          font-size: 13px;
        }

        .preview-panel small {
          color: #71808b;
          font-size: 10px;
        }

        .preview-count {
          display: flex;
          flex-direction: column;
          align-items: center;
          color: #087f75;
          font-size: 23px;
          font-weight: 800;
        }

        .preview-count small {
          font-size: 10px;
          font-weight: 400;
        }

        .modal-actions {
          display: flex;
          justify-content: flex-end;
          flex-wrap: wrap;
          gap: 9px;
          margin-top: 22px;
          padding-top: 17px;
          border-top: 1px solid #edf1f1;
        }

        .selected-user {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px;
          border: 1px solid #dcece8;
          border-radius: 10px;
          background: #f4faf8;
        }

        .selected-user > div {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .selected-user strong {
          color: #173448;
        }

        .selected-user small {
          color: #71808b;
        }

        .user-search {
          display: flex;
          gap: 8px;
        }

        .user-search input {
          flex: 1;
          min-width: 0;
        }

        .user-results {
          display: grid;
          gap: 6px;
          max-height: 180px;
          margin-top: 9px;
          overflow-y: auto;
        }

        .user-results button {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 11px;
          border: 1px solid #e6eded;
          border-radius: 9px;
          background: #fff;
          color: #173448;
          font-family: inherit;
          font-size: 12px;
          text-align: right;
        }

        .user-results button:hover {
          border-color: #9bd3c8;
          background: #f5fbf9;
        }

        .user-results small {
          color: #71808b;
        }

        .details-title {
          padding: 16px;
          border: 1px solid #e6eded;
          border-radius: 13px;
          background: #f7faf9;
        }

        .details-title h3 {
          margin: 0 0 12px;
          color: #173448;
          font-size: 18px;
        }

        .details-title p {
          margin: 12px 0 0;
          color: #52616a;
          font-size: 13px;
          line-height: 1.9;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }

        .details-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 9px;
          margin-top: 15px;
        }

        .details-grid > div {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 7px;
          padding: 12px;
          border-radius: 10px;
          background: #f4f7f8;
        }

        .details-grid span {
          color: #84939a;
          font-size: 10px;
        }

        .details-grid strong {
          color: #34495a;
          font-size: 12px;
          overflow-wrap: anywhere;
        }

        .delivery-stats {
          margin-top: 18px;
          padding: 14px;
          border: 1px solid #e6eded;
          border-radius: 11px;
        }

        .delivery-stats h3 {
          margin: 0 0 10px;
          font-size: 13px;
        }

        .delivery-stats > div {
          display: flex;
          justify-content: space-between;
          gap: 10px;
          padding: 9px 0;
          border-top: 1px solid #edf1f1;
          color: #52616a;
          font-size: 12px;
        }

        .delivery-stats strong {
          color: #087f75;
        }

        .delivery-note {
          margin-top: 15px;
          padding: 12px;
          border: 1px solid #e8e2ca;
          border-radius: 10px;
          background: #fffaf0;
          color: #755d20;
          font-size: 11px;
          line-height: 1.8;
        }

        @media (max-width: 1050px) {
          .filters {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .stats-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 700px) {
          .notifications-page {
            padding: 12px;
          }

          .topbar {
            align-items: flex-start;
            flex-direction: column;
            padding: 12px;
          }

          .topbar-leading {
            width: 100%;
          }

          .topbar-heading {
            display: none;
          }

          .topbar-user {
            width: 100%;
            justify-content: flex-start;
          }

          .page-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .page-heading h1 {
            font-size: 23px;
          }

          .stats-grid {
            gap: 9px;
          }

          .stat-card {
            padding: 13px;
          }

          .stat-card strong {
            font-size: 24px;
          }

          .filters {
            grid-template-columns: 1fr;
          }

          .form-grid,
          .details-grid {
            grid-template-columns: 1fr;
          }

          .campaign-modal,
          .details-modal {
            padding: 16px;
          }

          .pagination {
            align-items: flex-start;
            flex-direction: column;
          }
        }

        @media (max-width: 380px) {
          .brand {
            font-size: 14px;
          }

          .system-status {
            display: none;
          }

          .admin-name {
            flex: 1;
          }

          .preview-panel {
            align-items: stretch;
            flex-direction: column;
          }

          .user-search {
            align-items: stretch;
            flex-direction: column;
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
    </main>
  );
}
