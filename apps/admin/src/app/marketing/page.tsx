"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Audience = "riders" | "drivers";
type Status = "DRAFT" | "ACTIVE" | "PAUSED" | "COMPLETED" | "CANCELLED";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface Campaign {
  id: string;
  name: string;
  description?: string | null;
  type: string;
  status: Status;
  rewardAmount: string | number;
  budgetAmount: string | number;
  spentAmount: string | number;
  requiredRideCount?: number | null;
  rewardExpiryDays?: number | null;
  maxRewards?: number | null;
  perUserLimit?: number | null;
  promoCode?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  createdAt?: string;
  _count?: {
    rewards?: number;
    costs?: number;
    walletTransactions?: number;
  };
  actualSupportCost?: string;
  paidAmount?: string;
  rewardStatuses?: Array<{
    status: string;
    count: number;
    amount?: string;
  }>;
}

interface CampaignForm {
  name: string;
  description: string;
  type: string;
  rewardAmount: string;
  budgetAmount: string;
  requiredRideCount: string;
  maxRewards: string;
  startsAt: string;
  endsAt: string;
  rewardExpiryDays: string;
  perUserLimit: string;
  promoCode: string;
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

const riderTypes: Record<string, string> = {
  FIRST_RIDE: "الراكب الجديد",
  RIDE_MILESTONE: "عدد الرحلات",
  REFERRAL: "دعوة راكب جديد",
  PROMO_CODE: "كود ترويجي",
  SEASONAL: "عرض موسمي",
};

const driverTypes: Record<string, string> = {
  NEW_DRIVER: "السائق الجديد",
  RIDE_MILESTONE: "عدد الرحلات",
  PEAK_HOURS: "ساعات الذروة",
  PERFORMANCE: "الأداء والتقييم",
  REFERRAL: "دعوة سائق جديد",
};

const statusLabels: Record<Status, string> = {
  DRAFT: "مسودة",
  ACTIVE: "نشطة",
  PAUSED: "متوقفة مؤقتاً",
  COMPLETED: "مكتملة",
  CANCELLED: "ملغاة",
};

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormat = new Intl.NumberFormat("ar-LY");

function money(value: string | number | undefined): string {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount)
    ? `${currencyFormat.format(amount)} د.ل`
    : "—";
}

function number(value: number | undefined): string {
  return numberFormat.format(value ?? 0);
}

function formatDate(value?: string | null): string {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(date);
}

function toDateInput(value?: string | null): string {
  if (!value) return "";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function emptyForm(audience: Audience): CampaignForm {
  return {
    name: "",
    description: "",
    type: audience === "riders" ? "FIRST_RIDE" : "NEW_DRIVER",
    rewardAmount: "",
    budgetAmount: "",
    requiredRideCount: "",
    maxRewards: "",
    startsAt: "",
    endsAt: "",
    rewardExpiryDays: "",
    perUserLimit: "1",
    promoCode: "",
  };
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

async function apiRequest<T>(
  audience: Audience,
  path = "",
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(
    `/api/admin/marketing/${audience}${path}`,
    {
      ...options,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(options.body
          ? { "Content-Type": "application/json" }
          : {}),
        ...options.headers,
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
        : "تعذر تنفيذ العملية.";

    throw new Error(message);
  }

  return data as T;
}

export default function MarketingPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [audience, setAudience] = useState<Audience>("riders");
  const [items, setItems] = useState<Campaign[]>([]);
  const [selected, setSelected] = useState<Campaign | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [form, setForm] = useState<CampaignForm>(emptyForm("riders"));

  const [detailsLoading, setDetailsLoading] = useState(false);

  const typeLabels = audience === "riders" ? riderTypes : driverTypes;

  const fetchCampaigns = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      limit: "20",
    });

    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);
    if (typeFilter) params.set("type", typeFilter);

    return apiRequest<{
      items: Campaign[];
      pagination: {
        total: number;
        totalPages: number;
      };
    }>(audience, `?${params.toString()}`);
  }, [audience, page, search, statusFilter, typeFilter]);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);

    try {
      const result = await fetchCampaigns();

      setItems(result.items);
      setTotalItems(result.pagination.total);
      setTotalPages(Math.max(1, result.pagination.totalPages));
      setError("");
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تحميل الحملات.",
      );
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [fetchCampaigns]);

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
    void loadCampaigns();
  }, [user, loadCampaigns]);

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

  function switchAudience(next: Audience) {
    if (next === audience) return;

    setAudience(next);
    setPage(1);
    setSearch("");
    setSearchInput("");
    setStatusFilter("");
    setTypeFilter("");
    setSelected(null);
    setFormOpen(false);
    setNotice("");
    setError("");
  }

  function applySearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  function openCreate() {
    setEditing(null);
    setForm(emptyForm(audience));
    setError("");
    setNotice("");
    setFormOpen(true);
  }

  async function openEdit(campaign: Campaign) {
    if (campaign.status !== "DRAFT" && campaign.status !== "PAUSED") {
      setError("يمكن تعديل الحملات وهي مسودة أو متوقفة مؤقتاً فقط.");
      return;
    }

    setEditing(campaign);
    setForm({
      name: campaign.name,
      description: campaign.description ?? "",
      type: campaign.type,
      rewardAmount: String(campaign.rewardAmount),
      budgetAmount: String(campaign.budgetAmount),
      requiredRideCount: campaign.requiredRideCount
        ? String(campaign.requiredRideCount)
        : "",
      maxRewards: campaign.maxRewards
        ? String(campaign.maxRewards)
        : "",
      startsAt: toDateInput(campaign.startsAt),
      endsAt: toDateInput(campaign.endsAt),
      rewardExpiryDays: campaign.rewardExpiryDays
        ? String(campaign.rewardExpiryDays)
        : "",
      perUserLimit: String(campaign.perUserLimit ?? 1),
      promoCode: campaign.promoCode ?? "",
    });

    setError("");
    setNotice("");
    setFormOpen(true);
  }

  async function openDetails(campaign: Campaign) {
    setSelected(campaign);
    setDetailsLoading(true);
    setError("");

    try {
      const details = await apiRequest<Campaign>(
        audience,
        `/${encodeURIComponent(campaign.id)}`,
      );
      setSelected(details);
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تحميل تفاصيل الحملة.",
      );
      setSelected(null);
    } finally {
      setDetailsLoading(false);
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
  }

  async function submitCampaign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (form.name.trim().length < 3) {
      setError("اسم الحملة يجب ألا يقل عن ثلاثة أحرف.");
      return;
    }

    const reward = Number(form.rewardAmount);
    const budget = Number(form.budgetAmount);

    if (
      !Number.isFinite(reward) ||
      reward <= 0 ||
      !Number.isFinite(budget) ||
      budget <= 0
    ) {
      setError("أدخل قيمة مكافأة وميزانية صحيحتين.");
      return;
    }

    if (reward > budget) {
      setError("قيمة المكافأة لا يمكن أن تتجاوز ميزانية الحملة.");
      return;
    }

    if (
      form.startsAt &&
      form.endsAt &&
      form.startsAt >= form.endsAt
    ) {
      setError("تاريخ نهاية الحملة يجب أن يكون بعد تاريخ بدايتها.");
      return;
    }

    if (
      form.type === "RIDE_MILESTONE" &&
      (!form.requiredRideCount ||
        Number(form.requiredRideCount) < 1)
    ) {
      setError("حدد عدد الرحلات المطلوبة لهذه الحملة.");
      return;
    }

    if (
      audience === "riders" &&
      form.type === "PROMO_CODE" &&
      form.promoCode.trim().length < 3
    ) {
      setError("أدخل كوداً ترويجياً صالحاً.");
      return;
    }

    const payload: Record<string, unknown> = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      type: form.type,
      rewardAmount: form.rewardAmount,
      budgetAmount: form.budgetAmount,
      ...(form.requiredRideCount
        ? { requiredRideCount: Number(form.requiredRideCount) }
        : {}),
      ...(form.maxRewards
        ? { maxRewards: Number(form.maxRewards) }
        : {}),
      ...(form.startsAt
        ? { startsAt: new Date(`${form.startsAt}T00:00:00`).toISOString() }
        : { startsAt: null }),
      ...(form.endsAt
        ? { endsAt: new Date(`${form.endsAt}T23:59:59`).toISOString() }
        : { endsAt: null }),
    };

    if (audience === "riders") {
      payload.perUserLimit = Number(form.perUserLimit || 1);

      if (form.rewardExpiryDays) {
        payload.rewardExpiryDays = Number(form.rewardExpiryDays);
      }

      payload.promoCode = form.promoCode.trim() || null;
    }

    setSaving(true);
    setError("");
    setNotice("");

    try {
      if (editing) {
        await apiRequest(
          audience,
          `/${encodeURIComponent(editing.id)}`,
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          },
        );
        setNotice("تم تحديث الحملة بنجاح.");
      } else {
        await apiRequest(audience, "", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setNotice("تم إنشاء الحملة بنجاح كمسودة.");
      }

      setFormOpen(false);
      setEditing(null);
      await loadCampaigns();
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر حفظ الحملة.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(
    campaign: Campaign,
    nextStatus: Status,
  ) {
    const actionLabels: Record<Status, string> = {
      DRAFT: "إرجاع إلى مسودة",
      ACTIVE: "تفعيل",
      PAUSED: "إيقاف مؤقت",
      COMPLETED: "إنهاء",
      CANCELLED: "إلغاء",
    };

    if (
      !window.confirm(
        `هل تريد ${actionLabels[nextStatus]} الحملة «${campaign.name}»؟`,
      )
    ) {
      return;
    }

    setChangingStatus(true);
    setError("");
    setNotice("");

    try {
      await apiRequest(
        audience,
        `/${encodeURIComponent(campaign.id)}/status`,
        {
          method: "POST",
          body: JSON.stringify({ status: nextStatus }),
        },
      );

      setNotice(`تم تغيير حالة الحملة إلى ${statusLabels[nextStatus]}.`);

      if (selected?.id === campaign.id) {
        const details = await apiRequest<Campaign>(
          audience,
          `/${encodeURIComponent(campaign.id)}`,
        );
        setSelected(details);
      }

      await loadCampaigns();
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تغيير حالة الحملة.",
      );
    } finally {
      setChangingStatus(false);
    }
  }

  function statusActions(campaign: Campaign) {
    if (campaign.status === "DRAFT") {
      return (
        <>
          <button
            className="action-button success"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "ACTIVE")}
          >
            تفعيل
          </button>
          <button
            className="action-button danger"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "CANCELLED")}
          >
            إلغاء
          </button>
        </>
      );
    }

    if (campaign.status === "ACTIVE") {
      return (
        <>
          <button
            className="action-button warning"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "PAUSED")}
          >
            إيقاف مؤقت
          </button>
          <button
            className="action-button neutral"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "COMPLETED")}
          >
            إنهاء
          </button>
          <button
            className="action-button danger"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "CANCELLED")}
          >
            إلغاء
          </button>
        </>
      );
    }

    if (campaign.status === "PAUSED") {
      return (
        <>
          <button
            className="action-button success"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "ACTIVE")}
          >
            إعادة التفعيل
          </button>
          <button
            className="action-button neutral"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "COMPLETED")}
          >
            إنهاء
          </button>
          <button
            className="action-button danger"
            disabled={changingStatus}
            onClick={() => void changeStatus(campaign, "CANCELLED")}
          >
            إلغاء
          </button>
        </>
      );
    }

    return null;
  }

  if (checking) {
    return (
      <div className="marketing-center">
        جارٍ التحقق من صلاحيات الإدارة...
        <style jsx global>{globalStyles}</style>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="marketing-center">
        {error || "جارٍ التحقق من جلسة الإدارة..."}
        <style jsx global>{globalStyles}</style>
      </div>
    );
  }

  const activeCount = items.filter(
    (item) => item.status === "ACTIVE",
  ).length;

  const totalBudget = items.reduce(
    (sum, item) => sum + Number(item.budgetAmount || 0),
    0,
  );

  const totalSpent = items.reduce(
    (sum, item) => sum + Number(item.spentAmount || 0),
    0,
  );

  return (
    <div className="marketing-shell">
      {menuOpen && (
        <button
          className="menu-backdrop visible"
          aria-label="إغلاق القائمة"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`marketing-sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-header">
          <a className="sidebar-brand" href="/dashboard">
            <span className="brand-mark">م</span>
            <span>MISHWAR</span>
          </a>

          <button
            className="sidebar-close"
            onClick={() => setMenuOpen(false)}
            aria-label="إغلاق القائمة"
          >
            ×
          </button>
        </div>

        <nav className="sidebar-navigation">
          {navigation.map((section) => (
            <div className="navigation-section" key={section.title}>
              <div className="navigation-heading">{section.title}</div>

              {section.items.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className={`navigation-link ${
                    item.href === "/marketing" ? "active" : ""
                  }`}
                >
                  {item.label}
                </a>
              ))}
            </div>
          ))}
        </nav>
      </aside>

      <main className="marketing-main">
        <header className="marketing-topbar">
          <div className="topbar-leading">
            <button
              className="menu-toggle"
              onClick={() => setMenuOpen(true)}
              aria-label="فتح القائمة"
            >
              <span />
              <span />
              <span />
            </button>

            <div className="topbar-brand">
              <span className="brand-mark">م</span>
              <span>MISHWAR</span>
            </div>

            <div className="page-context">
              <strong>منصة مشوار لإدارة النقل الذكي</strong>
              <small>إدارة العروض والحوافز</small>
            </div>
          </div>

          <div className="topbar-user">
            <span className="system-status connected">النظام الإداري</span>
            <span className="admin-avatar">
              {(user.fullName || "م").trim().charAt(0)}
            </span>
            <span className="admin-name">{user.fullName || user.phone}</span>
            <button
              className="logout-button"
              onClick={() => void logout()}
              disabled={loggingOut}
            >
              {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        </header>

        <section className="page-heading">
          <div>
            <div className="eyebrow">MARKETING & GROWTH</div>
            <h1>العروض والحوافز</h1>
            <p>
              إدارة الحملات الترويجية للركاب وحوافز السائقين بشكل مستقل.
            </p>
          </div>

          <button className="primary-button" onClick={openCreate}>
            + إنشاء حملة جديدة
          </button>
        </section>

        {error && (
          <div className="notice error-notice">
            <span>{error}</span>
            <button onClick={() => setError("")}>إغلاق</button>
          </div>
        )}

        {notice && (
          <div className="notice success-notice">
            <span>{notice}</span>
            <button onClick={() => setNotice("")}>إغلاق</button>
          </div>
        )}

        <section className="audience-tabs">
          <button
            className={`audience-tab ${audience === "riders" ? "selected" : ""}`}
            onClick={() => switchAudience("riders")}
          >
            <span className="tab-icon">♙</span>
            <span>
              <strong>عروض الركاب</strong>
              <small>المكافآت والأكواد والرصيد الترويجي</small>
            </span>
          </button>

          <button
            className={`audience-tab ${audience === "drivers" ? "selected" : ""}`}
            onClick={() => switchAudience("drivers")}
          >
            <span className="tab-icon">♧</span>
            <span>
              <strong>حوافز السائقين</strong>
              <small>مكافآت الرحلات والأداء والذروة</small>
            </span>
          </button>
        </section>

        <section className="statistics-grid">
          <article className="stat-card">
            <span className="stat-label">عدد الحملات المعروضة</span>
            <strong className="stat-value">{number(totalItems)}</strong>
          </article>

          <article className="stat-card">
            <span className="stat-label">الحملات النشطة في الصفحة</span>
            <strong className="stat-value">{number(activeCount)}</strong>
          </article>

          <article className="stat-card">
            <span className="stat-label">ميزانية الحملات المعروضة</span>
            <strong className="stat-value money-value">{money(totalBudget)}</strong>
          </article>

          <article className="stat-card">
            <span className="stat-label">المبلغ المسجل كمصروف</span>
            <strong className="stat-value money-value">{money(totalSpent)}</strong>
          </article>
        </section>

        <section className="campaign-panel">
          <div className="panel-heading">
            <div>
              <h2>
                {audience === "riders"
                  ? "حملات عروض الركاب"
                  : "حملات حوافز السائقين"}
              </h2>
              <p>
                {audience === "riders"
                  ? "دفتر مستقل للعروض والرصيد الترويجي للركاب."
                  : "دفتر مستقل لمستحقات ومكافآت السائقين."}
              </p>
            </div>

            <button
              className="refresh-button"
              onClick={() => void loadCampaigns()}
              disabled={loading}
            >
              {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
            </button>
          </div>

          <form className="filters" onSubmit={applySearch}>
            <input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="ابحث باسم الحملة أو كود العرض..."
              maxLength={120}
            />

            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">كل الحالات</option>
              <option value="DRAFT">مسودة</option>
              <option value="ACTIVE">نشطة</option>
              <option value="PAUSED">متوقفة مؤقتاً</option>
              <option value="COMPLETED">مكتملة</option>
              <option value="CANCELLED">ملغاة</option>
            </select>

            <select
              value={typeFilter}
              onChange={(event) => {
                setTypeFilter(event.target.value);
                setPage(1);
              }}
            >
              <option value="">كل الأنواع</option>
              {Object.entries(typeLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>

            <button className="filter-button" type="submit">
              بحث
            </button>

            <button
              className="clear-button"
              type="button"
              onClick={() => {
                setSearchInput("");
                setSearch("");
                setStatusFilter("");
                setTypeFilter("");
                setPage(1);
              }}
            >
              مسح
            </button>
          </form>

          <div className="table-wrapper">
            <table className="campaign-table">
              <thead>
                <tr>
                  <th>الحملة</th>
                  <th>النوع</th>
                  <th>المكافأة</th>
                  <th>الميزانية</th>
                  <th>المصروف المسجل</th>
                  <th>عدد المكافآت</th>
                  <th>الحالة</th>
                  <th>الإجراءات</th>
                </tr>
              </thead>

              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="empty-table">
                      جارٍ تحميل بيانات الحملات...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="empty-table">
                      لا توجد حملات مطابقة للبحث.
                    </td>
                  </tr>
                ) : (
                  items.map((campaign) => (
                    <tr key={campaign.id}>
                      <td>
                        <button
                          className="campaign-name"
                          onClick={() => void openDetails(campaign)}
                        >
                          {campaign.name}
                        </button>
                        <small className="campaign-id">
                          {campaign.id}
                        </small>
                      </td>

                      <td>{typeLabels[campaign.type] || campaign.type}</td>

                      <td className="money-cell">
                        {money(campaign.rewardAmount)}
                      </td>

                      <td>{money(campaign.budgetAmount)}</td>

                      <td>{money(campaign.spentAmount)}</td>

                      <td>
                        {number(campaign._count?.rewards)}
                      </td>

                      <td>
                        <span className={`status-badge status-${campaign.status.toLowerCase()}`}>
                          {statusLabels[campaign.status]}
                        </span>
                      </td>

                      <td>
                        <div className="row-actions">
                          <button
                            className="small-action"
                            onClick={() => void openDetails(campaign)}
                          >
                            التفاصيل
                          </button>

                          {(campaign.status === "DRAFT" ||
                            campaign.status === "PAUSED") && (
                            <button
                              className="small-action edit-action"
                              onClick={() => void openEdit(campaign)}
                            >
                              تعديل
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <span>
              صفحة {number(page)} من {number(totalPages)}
            </span>

            <div>
              <button
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => current - 1)}
              >
                السابقة
              </button>

              <button
                disabled={page >= totalPages || loading}
                onClick={() => setPage((current) => current + 1)}
              >
                التالية
              </button>
            </div>
          </div>
        </section>

        <footer className="marketing-footer">
          MISHWAR ADMINISTRATION
        </footer>
      </main>

      {formOpen && (
        <div className="modal-backdrop" onMouseDown={() => setFormOpen(false)}>
          <section
            className="campaign-modal form-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">
                  {audience === "riders" ? "RIDER PROMOTION" : "DRIVER INCENTIVE"}
                </span>
                <h2>{editing ? "تعديل الحملة" : "إنشاء حملة جديدة"}</h2>
              </div>

              <button
                className="modal-close"
                onClick={() => setFormOpen(false)}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            <form onSubmit={submitCampaign}>
              <div className="form-grid">
                <label className="form-field full-field">
                  <span>اسم الحملة *</span>
                  <input
                    value={form.name}
                    onChange={(event) => updateForm("name", event.target.value)}
                    required
                    minLength={3}
                    maxLength={120}
                    placeholder="مثال: مكافأة إكمال الرحلات"
                  />
                </label>

                <label className="form-field">
                  <span>نوع الحملة *</span>
                  <select
                    value={form.type}
                    onChange={(event) => updateForm("type", event.target.value)}
                  >
                    {Object.entries(typeLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>قيمة المكافأة بالدينار *</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.rewardAmount}
                    onChange={(event) => updateForm("rewardAmount", event.target.value)}
                    required
                  />
                </label>

                <label className="form-field">
                  <span>ميزانية الحملة بالدينار *</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={form.budgetAmount}
                    onChange={(event) => updateForm("budgetAmount", event.target.value)}
                    required
                  />
                </label>

                <label className="form-field">
                  <span>الحد الأقصى للمكافآت</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={form.maxRewards}
                    onChange={(event) => updateForm("maxRewards", event.target.value)}
                    placeholder="اتركه فارغاً دون حد محدد"
                  />
                </label>

                {form.type === "RIDE_MILESTONE" && (
                  <label className="form-field">
                    <span>عدد الرحلات المطلوبة *</span>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={form.requiredRideCount}
                      onChange={(event) =>
                        updateForm("requiredRideCount", event.target.value)
                      }
                      required
                    />
                  </label>
                )}

                {audience === "riders" && (
                  <>
                    <label className="form-field">
                      <span>عدد مرات الاستفادة لكل راكب</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={form.perUserLimit}
                        onChange={(event) =>
                          updateForm("perUserLimit", event.target.value)
                        }
                        required
                      />
                    </label>

                    <label className="form-field">
                      <span>صلاحية المكافأة بالأيام</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={form.rewardExpiryDays}
                        onChange={(event) =>
                          updateForm("rewardExpiryDays", event.target.value)
                        }
                        placeholder="اختياري"
                      />
                    </label>

                    {form.type === "PROMO_CODE" && (
                      <label className="form-field">
                        <span>كود العرض *</span>
                        <input
                          value={form.promoCode}
                          onChange={(event) =>
                            updateForm("promoCode", event.target.value.toUpperCase())
                          }
                          required
                          minLength={3}
                          maxLength={40}
                          dir="ltr"
                          placeholder="MISHWAR2027"
                        />
                      </label>
                    )}
                  </>
                )}

                <label className="form-field">
                  <span>تاريخ بداية الحملة</span>
                  <input
                    type="date"
                    value={form.startsAt}
                    onChange={(event) => updateForm("startsAt", event.target.value)}
                  />
                </label>

                <label className="form-field">
                  <span>تاريخ نهاية الحملة</span>
                  <input
                    type="date"
                    value={form.endsAt}
                    onChange={(event) => updateForm("endsAt", event.target.value)}
                  />
                </label>

                <label className="form-field full-field">
                  <span>وصف الحملة</span>
                  <textarea
                    value={form.description}
                    onChange={(event) =>
                      updateForm("description", event.target.value)
                    }
                    maxLength={1000}
                    rows={3}
                    placeholder="تفاصيل الحملة وشروطها..."
                  />
                </label>
              </div>

              <div className="form-note">
                ستُحفظ الحملة كمسودة. تفعيلها يتم من قائمة الحملات بعد مراجعة البيانات.
              </div>

              {error && <div className="modal-error">{error}</div>}

              <div className="modal-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setFormOpen(false)}
                  disabled={saving}
                >
                  إلغاء
                </button>

                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  {saving
                    ? "جارٍ الحفظ..."
                    : editing
                      ? "حفظ التعديلات"
                      : "إنشاء الحملة"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selected && (
        <div className="modal-backdrop" onMouseDown={() => setSelected(null)}>
          <section
            className="campaign-modal details-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="modal-heading">
              <div>
                <span className="eyebrow">CAMPAIGN DETAILS</span>
                <h2>تفاصيل الحملة</h2>
              </div>

              <button
                className="modal-close"
                onClick={() => setSelected(null)}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            {detailsLoading ? (
              <div className="loading-details">جارٍ تحميل التفاصيل...</div>
            ) : (
              <>
                <div className="details-title">
                  <h3>{selected.name}</h3>
                  <span className={`status-badge status-${selected.status.toLowerCase()}`}>
                    {statusLabels[selected.status]}
                  </span>
                </div>

                {selected.description && (
                  <p className="details-description">{selected.description}</p>
                )}

                <div className="details-grid">
                  <div className="detail-box">
                    <span>نوع الحملة</span>
                    <strong>{typeLabels[selected.type] || selected.type}</strong>
                  </div>

                  <div className="detail-box">
                    <span>قيمة المكافأة</span>
                    <strong>{money(selected.rewardAmount)}</strong>
                  </div>

                  <div className="detail-box">
                    <span>الميزانية</span>
                    <strong>{money(selected.budgetAmount)}</strong>
                  </div>

                  <div className="detail-box">
                    <span>المبلغ المسجل كمصروف</span>
                    <strong>{money(selected.spentAmount)}</strong>
                  </div>

                  <div className="detail-box">
                    <span>عدد المكافآت</span>
                    <strong>{number(selected._count?.rewards)}</strong>
                  </div>

                  <div className="detail-box">
                    <span>الحد الأقصى للمكافآت</span>
                    <strong>{selected.maxRewards ?? "غير محدد"}</strong>
                  </div>

                  <div className="detail-box">
                    <span>تاريخ البداية</span>
                    <strong>{formatDate(selected.startsAt)}</strong>
                  </div>

                  <div className="detail-box">
                    <span>تاريخ النهاية</span>
                    <strong>{formatDate(selected.endsAt)}</strong>
                  </div>

                  {selected.requiredRideCount && (
                    <div className="detail-box">
                      <span>الرحلات المطلوبة</span>
                      <strong>{number(selected.requiredRideCount)}</strong>
                    </div>
                  )}

                  {audience === "riders" && (
                    <>
                      <div className="detail-box">
                        <span>حد الاستفادة لكل راكب</span>
                        <strong>{selected.perUserLimit ?? 1}</strong>
                      </div>

                      <div className="detail-box">
                        <span>صلاحية المكافأة</span>
                        <strong>
                          {selected.rewardExpiryDays
                            ? `${selected.rewardExpiryDays} يوم`
                            : "غير محددة"}
                        </strong>
                      </div>

                      {selected.promoCode && (
                        <div className="detail-box">
                          <span>كود العرض</span>
                          <strong dir="ltr">{selected.promoCode}</strong>
                        </div>
                      )}

                      <div className="detail-box">
                        <span>تكلفة الدعم الفعلية</span>
                        <strong>{money(selected.actualSupportCost)}</strong>
                      </div>
                    </>
                  )}

                  {audience === "drivers" && (
                    <div className="detail-box">
                      <span>قيمة المكافآت المصروفة</span>
                      <strong>{money(selected.paidAmount)}</strong>
                    </div>
                  )}
                </div>

                {selected.rewardStatuses && selected.rewardStatuses.length > 0 && (
                  <section className="reward-status-section">
                    <h3>حالة المكافآت</h3>

                    <div className="reward-status-list">
                      {selected.rewardStatuses.map((reward) => (
                        <div className="reward-status-row" key={reward.status}>
                          <span>{reward.status}</span>
                          <strong>{number(reward.count)}</strong>
                          {reward.amount !== undefined && (
                            <span>{money(reward.amount)}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <div className="details-actions">
                  {(selected.status === "DRAFT" ||
                    selected.status === "PAUSED") && (
                    <button
                      className="secondary-button"
                      onClick={() => {
                        const campaign = selected;
                        setSelected(null);
                        void openEdit(campaign);
                      }}
                    >
                      تعديل الحملة
                    </button>
                  )}

                  {statusActions(selected)}

                  <button
                    className="secondary-button"
                    onClick={() => setSelected(null)}
                  >
                    إغلاق
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      <style jsx global>{globalStyles}</style>
    </div>
  );
}

const globalStyles = `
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

  button, input, select, textarea {
    font: inherit;
  }

  button {
    cursor: pointer;
  }

  button:disabled {
    cursor: not-allowed;
    opacity: .55;
  }

  .marketing-shell {
    display: flex;
    min-height: 100vh;
    min-height: 100dvh;
    width: 100%;
    direction: rtl;
    background: #f3f7f7;
    color: #173448;
    overflow-x: clip;
  }

  .marketing-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
    min-height: 100vh;
    min-height: 100dvh;
    padding: 24px clamp(14px, 3vw, 42px);
  }

  .marketing-sidebar {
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
    background: linear-gradient(180deg, #14364a, #0d2433);
    color: #fff;
    box-shadow: -18px 0 55px #071c2b35;
    transform: translateX(110%);
    visibility: hidden;
    transition: transform .28s ease, visibility .28s;
  }

  .marketing-sidebar.sidebar-open {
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
  }

  .navigation-link:hover {
    background: #ffffff14;
  }

  .navigation-link.active {
    background: #087f75;
    font-weight: 700;
    box-shadow: inset -3px 0 0 #6ee7d8;
  }

  .marketing-topbar {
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
    flex: 1 1 400px;
    align-items: center;
    gap: 13px;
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

  .page-context {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    color: #173448;
    font-size: 13px;
  }

  .page-context small {
    color: #829098;
    font-size: 11px;
  }

  .topbar-user {
    display: flex;
    align-items: center;
    gap: 11px;
    font-size: 13px;
  }

  .system-status {
    padding: 5px 12px;
    border-radius: 99px;
    background: #dff1ef;
    color: #075e57;
    font-size: 12px;
    white-space: nowrap;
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

  .logout-button, .refresh-button {
    min-height: 36px;
    padding: 7px 12px;
    border: 1px solid #dbe5e4;
    border-radius: 10px;
    background: #fff;
    color: #173448;
    font-size: 12px;
  }

  .page-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  .eyebrow {
    color: #0b9185;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 1.2px;
    direction: ltr;
    text-align: right;
  }

  .page-heading h1 {
    margin: 4px 0;
    color: #173448;
    font-size: 27px;
  }

  .page-heading p {
    margin: 0;
    color: #71808b;
    font-size: 13px;
  }

  .primary-button {
    min-height: 42px;
    padding: 9px 17px;
    border: 0;
    border-radius: 11px;
    background: #087f75;
    color: #fff;
    font-weight: 700;
    font-size: 13px;
    box-shadow: 0 5px 15px #087f7525;
  }

  .primary-button:hover {
    background: #075e57;
  }

  .notice {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 12px 15px;
    border-radius: 12px;
    font-size: 13px;
  }

  .notice button {
    border: 0;
    background: transparent;
    font-weight: 700;
    white-space: nowrap;
  }

  .error-notice {
    border: 1px solid #f2c9c5;
    background: #fff4f2;
    color: #9b1c12;
  }

  .success-notice {
    border: 1px solid #b9e2d6;
    background: #effaf6;
    color: #075e57;
  }

  .audience-tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .audience-tab {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    padding: 17px;
    border: 1px solid #e2ebea;
    border-radius: 17px;
    background: #ffffffd9;
    color: #173448;
    text-align: right;
    box-shadow: 0 8px 24px #1734480b;
    transition: border-color .2s, background .2s;
  }

  .audience-tab.selected {
    border-color: #0b9185;
    background: #eff9f7;
    box-shadow: inset 0 0 0 1px #0b918520, 0 8px 24px #1734480b;
  }

  .tab-icon {
    display: grid;
    width: 43px;
    height: 43px;
    flex: 0 0 43px;
    place-items: center;
    border-radius: 13px;
    background: #dff1ef;
    color: #087f75;
    font-size: 23px;
  }

  .audience-tab strong, .audience-tab small {
    display: block;
  }

  .audience-tab strong {
    font-size: 15px;
  }

  .audience-tab small {
    margin-top: 4px;
    color: #71808b;
    font-size: 11px;
  }

  .statistics-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 14px;
  }

  .stat-card {
    min-width: 0;
    padding: 16px;
    border: 1px solid #e6eded;
    border-radius: 16px;
    background: #ffffffd9;
    box-shadow: 0 8px 24px #1734480d;
    backdrop-filter: blur(12px);
  }

  .stat-label {
    display: block;
    color: #5b6b76;
    font-size: 12px;
  }

  .stat-value {
    display: block;
    margin-top: 7px;
    color: #087f75;
    font-size: 27px;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .money-value {
    font-size: 19px;
  }

  .campaign-panel {
    min-width: 0;
    padding: 19px;
    border: 1px solid #e6eded;
    border-radius: 18px;
    background: #ffffffd9;
    box-shadow: 0 8px 24px #1734480d;
    backdrop-filter: blur(12px);
  }

  .panel-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 16px;
  }

  .panel-heading h2 {
    margin: 0;
    color: #0f2a3b;
    font-size: 19px;
  }

  .panel-heading p {
    margin: 4px 0 0;
    color: #84939a;
    font-size: 12px;
  }

  .refresh-button {
    color: #087f75;
    font-weight: 700;
  }

  .filters {
    display: grid;
    grid-template-columns: minmax(180px, 1fr) 160px 170px auto auto;
    gap: 9px;
    margin-bottom: 15px;
  }

  .filters input, .filters select {
    min-width: 0;
    height: 40px;
    padding: 8px 11px;
    border: 1px solid #dbe5e4;
    border-radius: 10px;
    outline: none;
    background: #fff;
    color: #173448;
    font-size: 12px;
  }

  .filters input:focus, .filters select:focus,
  .form-field input:focus, .form-field select:focus,
  .form-field textarea:focus {
    border-color: #0ea394;
    box-shadow: 0 0 0 3px #0ea3941a;
  }

  .filter-button, .clear-button {
    min-height: 40px;
    padding: 7px 14px;
    border: 0;
    border-radius: 10px;
    background: #087f75;
    color: #fff;
    font-size: 12px;
    font-weight: 700;
  }

  .clear-button {
    border: 1px solid #dbe5e4;
    background: #fff;
    color: #52616a;
  }

  .table-wrapper {
    width: 100%;
    overflow-x: auto;
    border-radius: 10px;
  }

  .campaign-table {
    width: 100%;
    min-width: 950px;
    border-collapse: collapse;
    text-align: right;
    font-size: 12px;
  }

  .campaign-table th {
    padding: 12px 9px;
    background: #f3f7f7;
    color: #5b6b76;
    font-size: 11px;
    font-weight: 700;
    white-space: nowrap;
  }

  .campaign-table td {
    padding: 13px 9px;
    border-top: 1px solid #e8eeee;
    color: #34495a;
    vertical-align: middle;
  }

  .campaign-table tbody tr:hover td {
    background: #f8fbfb;
  }

  .campaign-name {
    display: block;
    padding: 0;
    border: 0;
    background: transparent;
    color: #087f75;
    font-size: 12px;
    font-weight: 700;
    text-align: right;
  }

  .campaign-id {
    display: block;
    max-width: 150px;
    margin-top: 4px;
    overflow: hidden;
    color: #a0aeb4;
    font-size: 9px;
    direction: ltr;
    text-align: right;
    text-overflow: ellipsis;
  }

  .money-cell {
    color: #087f75 !important;
    font-weight: 700;
    white-space: nowrap;
  }

  .status-badge {
    display: inline-block;
    padding: 4px 9px;
    border-radius: 99px;
    font-size: 10px;
    white-space: nowrap;
  }

  .status-draft {
    background: #edf1f3;
    color: #52616a;
  }

  .status-active {
    background: #dff1ef;
    color: #075e57;
  }

  .status-paused {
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

  .row-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .small-action {
    padding: 5px 8px;
    border: 1px solid #dbe5e4;
    border-radius: 7px;
    background: #fff;
    color: #087f75;
    font-size: 10px;
    font-weight: 700;
    white-space: nowrap;
  }

  .edit-action {
    color: #52616a;
  }

  .empty-table {
    padding: 35px 12px !important;
    color: #829098 !important;
    text-align: center;
  }

  .pagination {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding-top: 15px;
    color: #71808b;
    font-size: 12px;
  }

  .pagination div {
    display: flex;
    gap: 7px;
  }

  .pagination button {
    min-height: 34px;
    padding: 5px 12px;
    border: 1px solid #dbe5e4;
    border-radius: 8px;
    background: #fff;
    color: #087f75;
    font-size: 11px;
    font-weight: 700;
  }

  .marketing-footer {
    margin-top: auto;
    padding-top: 15px;
    color: #9aa6ad;
    font-size: 10px;
    letter-spacing: 1px;
    text-align: center;
    direction: ltr;
  }

  .modal-backdrop {
    position: fixed;
    z-index: 1100;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
    overflow-y: auto;
    background: #071c2b80;
    backdrop-filter: blur(5px);
  }

  .campaign-modal {
    width: min(760px, 100%);
    max-height: calc(100vh - 36px);
    max-height: calc(100dvh - 36px);
    padding: 22px;
    overflow-y: auto;
    border: 1px solid #ffffffb5;
    border-radius: 20px;
    background: #fbfdfd;
    box-shadow: 0 24px 80px #071c2b35;
  }

  .modal-heading {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
  }

  .modal-heading h2 {
    margin: 4px 0 0;
    color: #173448;
    font-size: 21px;
  }

  .modal-close {
    display: grid;
    width: 36px;
    height: 36px;
    flex: 0 0 36px;
    place-items: center;
    border: 1px solid #dbe5e4;
    border-radius: 10px;
    background: #fff;
    color: #52616a;
    font-size: 24px;
  }

  .form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
  }

  .form-field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
    color: #52616a;
    font-size: 12px;
    font-weight: 600;
  }

  .full-field {
    grid-column: 1 / -1;
  }

  .form-field input, .form-field select, .form-field textarea {
    width: 100%;
    min-height: 41px;
    padding: 9px 11px;
    border: 1px solid #dbe5e4;
    border-radius: 10px;
    outline: none;
    background: #fff;
    color: #173448;
    font-size: 13px;
    font-weight: 400;
  }

  .form-field textarea {
    resize: vertical;
  }

  .form-note {
    margin-top: 16px;
    padding: 11px 13px;
    border-radius: 10px;
    background: #eff6f5;
    color: #52616a;
    font-size: 11px;
    line-height: 1.8;
  }

  .modal-error {
    margin-top: 12px;
    padding: 10px 12px;
    border-radius: 9px;
    background: #fff0ee;
    color: #9b1c12;
    font-size: 12px;
  }

  .modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 9px;
    margin-top: 18px;
  }

  .secondary-button {
    min-height: 40px;
    padding: 8px 14px;
    border: 1px solid #dbe5e4;
    border-radius: 10px;
    background: #fff;
    color: #52616a;
    font-size: 12px;
    font-weight: 700;
  }

  .details-modal {
    width: min(700px, 100%);
  }

  .details-title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 13px;
    border-radius: 12px;
    background: #f1f7f6;
  }

  .details-title h3 {
    margin: 0;
    color: #173448;
    font-size: 17px;
  }

  .details-description {
    margin: 13px 0;
    color: #71808b;
    font-size: 12px;
    line-height: 1.9;
  }

  .details-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-top: 14px;
  }

  .detail-box {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    padding: 12px;
    border: 1px solid #e6eded;
    border-radius: 11px;
    background: #fff;
  }

  .detail-box span {
    color: #829098;
    font-size: 10px;
  }

  .detail-box strong {
    color: #173448;
    font-size: 13px;
    overflow-wrap: anywhere;
  }

  .reward-status-section {
    margin-top: 18px;
  }

  .reward-status-section h3 {
    margin: 0 0 10px;
    color: #173448;
    font-size: 14px;
  }

  .reward-status-list {
    border: 1px solid #e6eded;
    border-radius: 10px;
    overflow: hidden;
  }

  .reward-status-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-bottom: 1px solid #edf1f1;
    color: #52616a;
    font-size: 11px;
  }

  .reward-status-row:last-child {
    border-bottom: 0;
  }

  .reward-status-row strong {
    color: #087f75;
  }

  .details-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 20px;
    padding-top: 15px;
    border-top: 1px solid #e8eeee;
  }

  .action-button {
    min-height: 37px;
    padding: 7px 11px;
    border: 0;
    border-radius: 9px;
    color: #fff;
    font-size: 11px;
    font-weight: 700;
  }

  .action-button.success {
    background: #087f75;
  }

  .action-button.warning {
    background: #b7791f;
  }

  .action-button.danger {
    background: #a93226;
  }

  .action-button.neutral {
    background: #52616a;
  }

  .loading-details {
    padding: 35px;
    color: #71808b;
    text-align: center;
  }

  .marketing-center {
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

    .filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .filters input {
      grid-column: 1 / -1;
    }
  }

  @media (max-width: 700px) {
    .marketing-main {
      gap: 15px;
      padding: 14px 12px 22px;
    }

    .marketing-topbar {
      align-items: stretch;
      gap: 12px;
    }

    .topbar-leading {
      flex: 1 1 100%;
      gap: 9px;
    }

    .topbar-brand {
      font-size: 14px;
    }

    .page-context {
      font-size: 11px;
    }

    .topbar-user {
      width: 100%;
      flex-wrap: wrap;
      gap: 8px;
    }

    .admin-name {
      flex: 1;
      max-width: none;
    }

    .page-heading {
      align-items: flex-start;
      flex-direction: column;
    }

    .page-heading h1 {
      font-size: 23px;
    }

    .audience-tabs {
      grid-template-columns: 1fr;
      gap: 9px;
    }

    .audience-tab {
      padding: 13px;
    }

    .statistics-grid {
      gap: 9px;
    }

    .stat-card {
      padding: 12px;
      border-radius: 13px;
    }

    .stat-label {
      font-size: 10px;
    }

    .stat-value {
      font-size: 23px;
    }

    .money-value {
      font-size: 16px;
    }

    .campaign-panel {
      padding: 13px;
      border-radius: 15px;
    }

    .panel-heading {
      align-items: flex-start;
      flex-direction: column;
    }

    .filters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .filters input {
      grid-column: 1 / -1;
    }

    .filters select {
      min-width: 0;
    }

    .pagination {
      font-size: 10px;
    }

    .campaign-modal {
      padding: 16px;
      border-radius: 16px;
    }

    .form-grid, .details-grid {
      grid-template-columns: 1fr;
    }

    .full-field {
      grid-column: auto;
    }

    .details-actions {
      flex-direction: column;
    }

    .details-actions button {
      width: 100%;
    }
  }

  @media (max-width: 380px) {
    .topbar-brand {
      display: none;
    }

    .filters {
      grid-template-columns: 1fr;
    }

    .filters input {
      grid-column: auto;
    }

    .statistics-grid {
      gap: 7px;
    }

    .stat-card {
      padding: 10px;
    }

    .stat-value {
      font-size: 20px;
    }

    .notice {
      align-items: flex-start;
      flex-direction: column;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      scroll-behavior: auto !important;
      transition-duration: .01ms !important;
      animation-duration: .01ms !important;
    }
  }
`;
