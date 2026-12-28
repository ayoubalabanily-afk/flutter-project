"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import DocumentPreview from "./document-preview";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface DriverApplication {
  id: string;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
  driver: {
    user: {
      id: string;
      fullName: string | null;
      phone: string;
    };
  };
  vehicleSnapshot: {
    make: string;
    model: string;
    year: number;
    color: string;
    plateNumber: string;
    vehicleType: string;
  } | null;
  documents: Array<{
    id: string;
    type: string;
    fileKey: string;
    status: string;
    note: string | null;
    createdAt: string;
  }>;
}

type FilterStatus = "ALL" | "PENDING" | "APPROVED" | "REJECTED";
type ReviewStatus = "APPROVED" | "REJECTED";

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

const REQUIRED_DOCUMENTS = [
  { type: "PROFILE_PHOTO", label: "الصورة الشخصية", count: 1 },
  { type: "DRIVER_LICENSE", label: "رخصة القيادة", count: 1 },
  { type: "VEHICLE_INSURANCE", label: "تأمين المركبة", count: 1 },
  { type: "VEHICLE_REGISTRATION", label: "كتيب السيارة", count: 1 },
  { type: "VEHICLE_PHOTO_EXTERIOR", label: "صور السيارة الخارجية", count: 4 },
  { type: "VEHICLE_PHOTO_INTERIOR", label: "صور السيارة الداخلية", count: 4 },
] as const;

const statusLabels: Record<string, string> = {
  PENDING: "قيد المراجعة",
  APPROVED: "معتمد",
  REJECTED: "مرفوض",
  SUSPENDED: "موقوف",
};

const documentLabels: Record<string, string> = {
  PROFILE_PHOTO: "الصورة الشخصية",
  DRIVER_LICENSE: "رخصة القيادة",
  VEHICLE_INSURANCE: "تأمين المركبة",
  VEHICLE_REGISTRATION: "كتيب السيارة",
  VEHICLE_PHOTO_EXTERIOR: "صور السيارة الخارجية",
  VEHICLE_PHOTO_INTERIOR: "صور السيارة الداخلية",
};

const vehicleTypeLabels: Record<string, string> = {
  ECONOMY: "اقتصادية",
  LUXURY: "رفاهية",
  WOMEN: "نسائية",
  MOTORCYCLE: "دراجة نارية",
  AUCTION: "مزاد",
};

function formatDate(value: string | null) {
  if (!value) return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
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

  const data = value as { success?: unknown; user?: unknown };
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

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تنفيذ العملية";
}

async function fetchDriverApplications(): Promise<DriverApplication[]> {
  const response = await fetch("/api/admin/driver-applications", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "message" in data
        ? String(data.message)
        : "تعذر تحميل طلبات السائقين";

    throw new Error(message);
  }

  if (!Array.isArray(data)) {
    throw new Error("استجابة طلبات السائقين غير صحيحة");
  }

  return data as DriverApplication[];
}

function StatusBadge({ status }: { status: string }) {
  const classes: Record<string, string> = {
    PENDING: "status-pending",
    APPROVED: "status-approved",
    REJECTED: "status-rejected",
    SUSPENDED: "status-suspended",
  };

  return (
    <span className={`status-badge ${classes[status] ?? "status-pending"}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

export default function DriverApplicationsPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const [applications, setApplications] = useState<DriverApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [filter, setFilter] = useState<FilterStatus>("ALL");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<DriverApplication | null>(null);

  const [reviewBusyDocumentId, setReviewBusyDocumentId] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [reviewSuccess, setReviewSuccess] = useState("");
  const [rejectingDocumentId, setRejectingDocumentId] = useState("");
  const [rejectionNote, setRejectionNote] = useState("");

  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionError, setDecisionError] = useState("");
  const [decisionSuccess, setDecisionSuccess] = useState("");
  const [decisionRejecting, setDecisionRejecting] = useState(false);
  const [decisionRejectionReason, setDecisionRejectionReason] = useState("");

  const [refreshVersion, setRefreshVersion] = useState(0);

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
          setError("تعذر الاتصال بالخادم للتحقق من جلسة الإدارة.");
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

    let active = true;

    async function loadApplications() {
      try {
        const data = await fetchDriverApplications();
        if (!active) return;

        setApplications(data);
        setSelected((current) => {
          if (!current) return null;
          return data.find((item) => item.id === current.id) ?? null;
        });
      } catch (exception) {
        if (active) {
          setError(getErrorMessage(exception));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadApplications();

    return () => {
      active = false;
    };
  }, [user, refreshVersion]);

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

  const counts = useMemo(
    () => ({
      total: applications.length,
      pending: applications.filter((item) => item.status === "PENDING").length,
      approved: applications.filter((item) => item.status === "APPROVED").length,
      rejected: applications.filter((item) => item.status === "REJECTED").length,
    }),
    [applications],
  );

  const filteredApplications = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return applications.filter((item) => {
      const matchesStatus = filter === "ALL" || item.status === filter;

      const name = item.driver?.user?.fullName ?? "";
      const phone = item.driver?.user?.phone ?? "";
      const plate = item.vehicleSnapshot?.plateNumber ?? "";

      const matchesSearch =
        !normalizedSearch ||
        name.toLowerCase().includes(normalizedSearch) ||
        phone.toLowerCase().includes(normalizedSearch) ||
        plate.toLowerCase().includes(normalizedSearch);

      return matchesStatus && matchesSearch;
    });
  }, [applications, filter, search]);

  const updateDocumentStatus = useCallback(
    (
      applicationId: string,
      documentId: string,
      status: ReviewStatus,
      note?: string,
    ) => {
      const updateApplication = (
        application: DriverApplication,
      ): DriverApplication => {
        if (application.id !== applicationId) return application;

        return {
          ...application,
          documents: application.documents.map((document) =>
            document.id === documentId
              ? {
                  ...document,
                  status,
                  note: note ?? document.note,
                }
              : document,
          ),
        };
      };

      setApplications((current) => current.map(updateApplication));
      setSelected((current) => (current ? updateApplication(current) : current));
    },
    [],
  );

  const submitDocumentReview = useCallback(
    async (documentId: string, status: ReviewStatus, note?: string) => {
      if (!selected) return;

      setReviewBusyDocumentId(documentId);
      setReviewError("");
      setReviewSuccess("");
      setDecisionError("");
      setDecisionSuccess("");

      try {
        const response = await fetch(
          `/api/admin/driver-applications/${encodeURIComponent(documentId)}/review`,
          {
            method: "PATCH",
            credentials: "same-origin",
            headers: {
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              status,
              ...(note !== undefined ? { note } : {}),
            }),
            cache: "no-store",
          },
        );

        const data: unknown = await response.json().catch(() => null);

        if (!response.ok) {
          const message =
            typeof data === "object" && data !== null && "message" in data
              ? String(data.message)
              : "تعذرت مراجعة المستند";

          throw new Error(message);
        }

        updateDocumentStatus(selected.id, documentId, status, note);
        setRejectingDocumentId("");
        setRejectionNote("");
        setReviewSuccess(
          status === "APPROVED"
            ? "تم اعتماد المستند بنجاح."
            : "تم رفض المستند وتسجيل السبب.",
        );
      } catch (exception) {
        setReviewError(getErrorMessage(exception));
      } finally {
        setReviewBusyDocumentId("");
      }
    },
    [selected, updateDocumentStatus],
  );

  const requiredDocumentGroups = selected
    ? REQUIRED_DOCUMENTS.map((requirement) => {
        const documents = selected.documents.filter(
          (document) => document.type === requirement.type,
        );

        const approvedCount = documents.filter(
          (document) => document.status === "APPROVED",
        ).length;

        const pendingCount = documents.filter(
          (document) => document.status === "PENDING",
        ).length;

        return {
          ...requirement,
          documents,
          approvedCount,
          pendingCount,
          countMatches: documents.length === requirement.count,
        };
      })
    : [];

  const pendingRequiredDocuments = requiredDocumentGroups.filter(
    (group) => !group.countMatches || group.pendingCount > 0,
  );

  const unapprovedRequiredDocuments = requiredDocumentGroups.filter(
    (group) => !group.countMatches || group.approvedCount !== group.count,
  );

  const approvedDocumentCount = selected
    ? selected.documents.filter((document) => document.status === "APPROVED")
        .length
    : 0;

  const allRequiredDocumentsPresent =
    requiredDocumentGroups.length === REQUIRED_DOCUMENTS.length &&
    requiredDocumentGroups.every((group) => group.countMatches) &&
    selected?.documents.length === 12;

  const canMakeFinalDecision =
    Boolean(selected) &&
    selected?.status === "PENDING" &&
    allRequiredDocumentsPresent &&
    selected?.documents.every((document) => document.status !== "PENDING") &&
    !decisionBusy &&
    !reviewBusyDocumentId;

  const canApprove =
    canMakeFinalDecision &&
    unapprovedRequiredDocuments.length === 0 &&
    selected?.documents.every((document) => document.status === "APPROVED");

  const submitFinalDecision = async (status: "APPROVED" | "REJECTED") => {
    if (!selected || !canMakeFinalDecision) return;

    const reason = decisionRejectionReason.trim();

    if (status === "REJECTED" && !reason) {
      setDecisionError("يجب كتابة سبب رفض طلب الانضمام.");
      return;
    }

    if (status === "APPROVED" && !canApprove) {
      setDecisionError(
        "لا يمكن قبول الطلب قبل اعتماد المستندات الاثني عشر كلها.",
      );
      return;
    }

    const confirmed = window.confirm(
      status === "APPROVED"
        ? "هل أنت متأكد من قبول طلب انضمام هذا السائق؟"
        : "هل أنت متأكد من رفض طلب انضمام هذا السائق؟",
    );

    if (!confirmed) return;

    setDecisionBusy(true);
    setDecisionError("");
    setDecisionSuccess("");

    try {
      const response = await fetch(
        `/api/admin/driver-applications/${encodeURIComponent(selected.id)}/decision`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status,
            ...(status === "REJECTED" ? { rejectionReason: reason } : {}),
          }),
          cache: "no-store",
        },
      );

      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          typeof data === "object" && data !== null && "message" in data
            ? String(data.message)
            : "تعذر تنفيذ القرار النهائي";

        throw new Error(message);
      }

      const updatedApplication: DriverApplication = {
        ...selected,
        status,
        reviewedAt: new Date().toISOString(),
        rejectionReason: status === "REJECTED" ? reason : null,
      };

      setApplications((current) =>
        current.map((item) =>
          item.id === selected.id ? updatedApplication : item,
        ),
      );

      setSelected(updatedApplication);
      setDecisionRejecting(false);
      setDecisionRejectionReason("");
      setDecisionSuccess(
        status === "APPROVED"
          ? "تم قبول طلب السائق بنجاح واعتماد ملفه."
          : "تم رفض طلب انضمام السائق وتسجيل السبب.",
      );
    } catch (exception) {
      setDecisionError(getErrorMessage(exception));
    } finally {
      setDecisionBusy(false);
    }
  };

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

  function openApplication(application: DriverApplication) {
    setSelected(application);
    setReviewError("");
    setReviewSuccess("");
    setRejectingDocumentId("");
    setRejectionNote("");
    setDecisionError("");
    setDecisionSuccess("");
    setDecisionRejecting(false);
    setDecisionRejectionReason("");
  }

  function closeApplication() {
    if (reviewBusyDocumentId || decisionBusy) return;

    setSelected(null);
    setRejectingDocumentId("");
    setDecisionRejecting(false);
  }

  if (checking) {
    return (
      <main className="admin-center">جارٍ التحقق من صلاحيات المدير...</main>
    );
  }

  if (!user) {
    return (
      <main className="admin-center">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  return (
    <div className="admin-shell" dir="rtl">
      <button
        type="button"
        className={`admin-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
        id="admin-navigation"
        className={`admin-sidebar ${menuOpen ? "sidebar-open" : ""}`}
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
              <div className="navigation-heading">{section.title}</div>

              {section.items.map((item) => {
                const active = item.href === "/drivers/applications";

                return (
                  <a
                    key={item.href}
                    href={item.href}
                    className={
                      active ? "navigation-link active" : "navigation-link"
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

        <div className="sidebar-footer">
          <span className="sidebar-user-mark">م</span>
          <div>
            <strong>مدير النظام</strong>
            <small>أهلاً بك في مشوار</small>
          </div>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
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

            <div className="topbar-section-name">إدارة السائقين</div>
          </div>

          <div className="topbar-user">
            <span className="system-status connected">النظام يعمل</span>
            <span className="admin-avatar">م</span>
            <span className="admin-name">{user.fullName || user.phone}</span>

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

        <div className="page-heading">
          <div>
            <div className="page-eyebrow">MISHWAR ADMINISTRATION</div>
            <h1>طلبات انضمام السائقين</h1>
            <p>
              مراجعة بيانات السائقين والمركبات والمستندات قبل اعتماد الحساب.
            </p>
          </div>

          <button
            type="button"
            className="refresh-button"
            onClick={() => {
              setError("");
              setLoading(true);
              setRefreshVersion((current) => current + 1);
            }}
            disabled={loading}
          >
            {loading ? "جارٍ التحديث..." : "تحديث البيانات"}
          </button>
        </div>

        {error && (
          <div className="admin-error" role="alert">
            <span>{error}</span>

            <button
              type="button"
              onClick={() => {
                setError("");
                setLoading(true);
                setRefreshVersion((current) => current + 1);
              }}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        <section className="statistics-section">
          <div className="section-heading">
            <h2>ملخص طلبات السائقين</h2>
            <span>إحصائيات الطلبات المسجلة</span>
          </div>

          <div className="statistics-grid">
            <article className="stat-card">
              <div className="stat-label">إجمالي الطلبات</div>
              <div className="stat-value">{counts.total}</div>
              <div className="stat-description">كل طلبات الانضمام</div>
            </article>

            <article className="stat-card">
              <div className="stat-label">قيد المراجعة</div>
              <div className="stat-value warning-value">{counts.pending}</div>
              <div className="stat-description">تحتاج إلى مراجعة</div>
            </article>

            <article className="stat-card">
              <div className="stat-label">الطلبات المقبولة</div>
              <div className="stat-value success-value">{counts.approved}</div>
              <div className="stat-description">سائقون تم اعتمادهم</div>
            </article>

            <article className="stat-card">
              <div className="stat-label">الطلبات المرفوضة</div>
              <div className="stat-value danger-value">{counts.rejected}</div>
              <div className="stat-description">طلبات لم يتم قبولها</div>
            </article>
          </div>
        </section>

        <section className="admin-panel">
          <div className="panel-heading">
            <div>
              <h2>سجل طلبات الانضمام</h2>
              <p>ابحث عن السائق وافتح طلبه لمراجعة بياناته ومستنداته.</p>
            </div>

            <span className="record-count">
              {filteredApplications.length} طلب
            </span>
          </div>

          <div className="filters-row">
            <div className="search-field">
              <label htmlFor="driver-search">البحث</label>
              <input
                id="driver-search"
                type="search"
                maxLength={120}
                placeholder="اسم السائق أو رقم الهاتف أو رقم اللوحة"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <div className="filter-field">
              <label htmlFor="driver-status">حالة الطلب</label>
              <select
                id="driver-status"
                value={filter}
                onChange={(event) =>
                  setFilter(event.target.value as FilterStatus)
                }
              >
                <option value="ALL">كل الطلبات</option>
                <option value="PENDING">قيد المراجعة</option>
                <option value="APPROVED">مقبول</option>
                <option value="REJECTED">مرفوض</option>
              </select>
            </div>
          </div>

          {loading && (
            <div className="admin-loading">جارٍ تحميل طلبات السائقين...</div>
          )}

          {!loading && !error && filteredApplications.length === 0 && (
            <div className="empty-state">
              <div className="empty-state-mark">—</div>
              <strong>لا توجد طلبات مطابقة</strong>
              <p>جرّب تغيير البحث أو فلتر الحالة.</p>
            </div>
          )}

          {!loading && !error && filteredApplications.length > 0 && (
            <div className="table-wrapper">
              <table className="applications-table">
                <thead>
                  <tr>
                    <th>السائق</th>
                    <th>الهاتف</th>
                    <th>المركبة</th>
                    <th>رقم اللوحة</th>
                    <th>تاريخ التقديم</th>
                    <th>الحالة</th>
                    <th>التفاصيل</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredApplications.map((application) => (
                    <tr key={application.id}>
                      <td>
                        <div className="driver-cell">
                          <span className="driver-avatar">
                            {(application.driver?.user?.fullName || "س").charAt(
                              0,
                            )}
                          </span>

                          <strong>
                            {application.driver?.user?.fullName || "بدون اسم"}
                          </strong>
                        </div>
                      </td>

                      <td className="phone-cell" dir="ltr">
                        {application.driver?.user?.phone || "—"}
                      </td>

                      <td>
                        {application.vehicleSnapshot
                          ? `${application.vehicleSnapshot.make} ${application.vehicleSnapshot.model}`
                          : "—"}
                      </td>

                      <td className="plate-cell">
                        {application.vehicleSnapshot?.plateNumber || "—"}
                      </td>

                      <td className="date-cell">
                        {formatDate(application.submittedAt)}
                      </td>

                      <td>
                        <StatusBadge status={application.status} />
                      </td>

                      <td>
                        <button
                          type="button"
                          className="details-button"
                          onClick={() => openApplication(application)}
                        >
                          عرض الطلب
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="admin-footer">MISHWAR ADMINISTRATION</footer>
      </main>

      {selected && (
        <div className="modal-backdrop" onClick={closeApplication}>
          <section
            className="application-modal"
            role="dialog"
            aria-modal="true"
            aria-label="تفاصيل طلب السائق"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="modal-eyebrow">DRIVER APPLICATION</span>
                <h2>تفاصيل طلب السائق</h2>
                <p>مراجعة بيانات السائق والمركبة والمستندات المرفقة.</p>
              </div>

              <button
                type="button"
                className="modal-close"
                disabled={Boolean(reviewBusyDocumentId) || decisionBusy}
                onClick={closeApplication}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            <div className="modal-status-row">
              <StatusBadge status={selected.status} />

              <span className="application-date">
                تاريخ التقديم: {formatDate(selected.submittedAt)}
              </span>
            </div>

            <section className="details-section">
              <div className="details-section-heading">
                <h3>بيانات السائق</h3>
              </div>

              <div className="details-grid">
                <div className="detail-item">
                  <span>الاسم الكامل</span>
                  <strong>
                    {selected.driver?.user?.fullName || "غير متوفر"}
                  </strong>
                </div>

                <div className="detail-item">
                  <span>رقم الهاتف</span>
                  <strong dir="ltr">
                    {selected.driver?.user?.phone || "—"}
                  </strong>
                </div>
              </div>
            </section>

            <section className="details-section">
              <div className="details-section-heading">
                <h3>بيانات المركبة</h3>
              </div>

              {selected.vehicleSnapshot ? (
                <div className="details-grid">
                  <div className="detail-item">
                    <span>الشركة</span>
                    <strong>{selected.vehicleSnapshot.make}</strong>
                  </div>

                  <div className="detail-item">
                    <span>الطراز</span>
                    <strong>{selected.vehicleSnapshot.model}</strong>
                  </div>

                  <div className="detail-item">
                    <span>سنة الصنع</span>
                    <strong>{selected.vehicleSnapshot.year}</strong>
                  </div>

                  <div className="detail-item">
                    <span>اللون</span>
                    <strong>{selected.vehicleSnapshot.color}</strong>
                  </div>

                  <div className="detail-item">
                    <span>رقم اللوحة</span>
                    <strong>{selected.vehicleSnapshot.plateNumber}</strong>
                  </div>

                  <div className="detail-item">
                    <span>نوع المركبة</span>
                    <strong>
                      {vehicleTypeLabels[selected.vehicleSnapshot.vehicleType] ??
                        "غير محدد"}
                    </strong>
                  </div>
                </div>
              ) : (
                <p className="empty-inline">لا توجد بيانات مركبة.</p>
              )}
            </section>

            <section className="details-section">
              <div className="documents-heading">
                <div>
                  <h3>المستندات المرفقة</h3>
                  <p>تتم مراجعة كل صورة ومستند بشكل مستقل.</p>
                </div>

                <span className="documents-total">
                  {approvedDocumentCount} من 12 معتمد
                </span>
              </div>

              <div className="document-progress">
                <div
                  className="document-progress-fill"
                  style={{
                    width: `${Math.min(100, (approvedDocumentCount / 12) * 100)}%`,
                  }}
                />
              </div>

              <div className="document-requirements">
                {requiredDocumentGroups.map((group) => (
                  <div className="requirement-row" key={group.type}>
                    <span>{group.label}</span>

                    <strong
                      className={
                        group.approvedCount === group.count &&
                        group.countMatches
                          ? "requirement-approved"
                          : "requirement-pending"
                      }
                    >
                      {group.approvedCount}/{group.count} معتمد
                    </strong>
                  </div>
                ))}
              </div>

              {selected.documents.length === 0 ? (
                <p className="empty-inline">لا توجد مستندات مسجلة.</p>
              ) : (
                <div className="documents-list">
                  {selected.documents.map((document, index) => {
                    const requirement = REQUIRED_DOCUMENTS.find(
                      (item) => item.type === document.type,
                    );

                    const sameTypeIndex = selected.documents
                      .slice(0, index + 1)
                      .filter((item) => item.type === document.type).length;

                    const requiredCount = requirement?.count ?? 1;
                    const documentTitle =
                      documentLabels[document.type] ?? document.type;

                    return (
                      <article className="document-card" key={document.id}>
                        <div className="document-card-heading">
                          <div>
                            <strong>{documentTitle}</strong>

                            {requiredCount > 1 && (
                              <small>
                                الصورة {sameTypeIndex} من {requiredCount}
                              </small>
                            )}
                          </div>

                          <StatusBadge status={document.status} />
                        </div>

                        <DocumentPreview
                          documentId={document.id}
                          label={documentTitle}
                        />

                        {document.note && (
                          <div
                            className={
                              document.status === "REJECTED"
                                ? "document-note rejected-note"
                                : "document-note"
                            }
                          >
                            ملاحظة المراجعة: {document.note}
                          </div>
                        )}

                        {document.status === "PENDING" && (
                          <div className="document-actions">
                            <button
                              type="button"
                              className="approve-document-button"
                              disabled={
                                Boolean(reviewBusyDocumentId) || decisionBusy
                              }
                              onClick={() =>
                                void submitDocumentReview(
                                  document.id,
                                  "APPROVED",
                                )
                              }
                            >
                              {reviewBusyDocumentId === document.id
                                ? "جارٍ الحفظ..."
                                : "اعتماد المستند"}
                            </button>

                            <button
                              type="button"
                              className="reject-document-button"
                              disabled={
                                Boolean(reviewBusyDocumentId) || decisionBusy
                              }
                              onClick={() => {
                                setReviewError("");
                                setReviewSuccess("");
                                setRejectingDocumentId(document.id);
                                setRejectionNote("");
                              }}
                            >
                              رفض المستند
                            </button>
                          </div>
                        )}

                        {rejectingDocumentId === document.id && (
                          <div className="rejection-form">
                            <label htmlFor={`rejection-${document.id}`}>
                              سبب رفض المستند (إلزامي)
                            </label>

                            <textarea
                              id={`rejection-${document.id}`}
                              value={rejectionNote}
                              onChange={(event) =>
                                setRejectionNote(event.target.value)
                              }
                              maxLength={500}
                              rows={3}
                              placeholder="اكتب سبب الرفض بوضوح..."
                            />

                            <div className="rejection-form-footer">
                              <span>{rejectionNote.length}/500</span>

                              <div>
                                <button
                                  type="button"
                                  className="cancel-button"
                                  disabled={Boolean(reviewBusyDocumentId)}
                                  onClick={() => {
                                    setRejectingDocumentId("");
                                    setRejectionNote("");
                                    setReviewError("");
                                  }}
                                >
                                  إلغاء
                                </button>

                                <button
                                  type="button"
                                  className="confirm-rejection-button"
                                  disabled={
                                    Boolean(reviewBusyDocumentId) ||
                                    !rejectionNote.trim()
                                  }
                                  onClick={() =>
                                    void submitDocumentReview(
                                      document.id,
                                      "REJECTED",
                                      rejectionNote.trim(),
                                    )
                                  }
                                >
                                  تأكيد الرفض
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {reviewError && (
                <div className="message-error" role="alert">
                  {reviewError}
                </div>
              )}

              {reviewSuccess && (
                <div className="message-success" role="status">
                  {reviewSuccess}
                </div>
              )}
            </section>

            <section className="details-section final-decision-section">
              <div className="details-section-heading">
                <h3>القرار النهائي لطلب الانضمام</h3>
              </div>

              {selected.status === "PENDING" ? (
                <>
                  {!allRequiredDocumentsPresent && (
                    <div className="message-warning">
                      عدد المستندات المرفقة لا يطابق المطلوب. يجب توفر
                      المستندات الاثني عشر كاملة قبل اتخاذ القرار النهائي.
                    </div>
                  )}

                  {allRequiredDocumentsPresent &&
                    pendingRequiredDocuments.length > 0 && (
                      <div className="message-warning">
                        لا يمكن اتخاذ القرار النهائي قبل مراجعة المستندات
                        المطلوبة كلها.

                        <div className="pending-requirements">
                          {pendingRequiredDocuments.map((group) => (
                            <div key={group.type}>
                              {group.label}:{" "}
                              {!group.countMatches
                                ? `المرفق ${group.documents.length} من ${group.count}`
                                : `${group.pendingCount} قيد المراجعة`}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {canMakeFinalDecision && !canApprove && (
                    <div className="message-warning">
                      تمت مراجعة المستندات، لكن لا يمكن قبول الطلب لأن بعض
                      المستندات مرفوضة أو غير معتمدة.

                      <div className="pending-requirements">
                        {unapprovedRequiredDocuments.map((group) => (
                          <div key={group.type}>
                            {group.label}: {group.approvedCount}/{group.count}{" "}
                            معتمد
                          </div>
                        ))}
                      </div>

                      يمكن رفض طلب الانضمام بعد مراجعة جميع المستندات.
                    </div>
                  )}

                  {canApprove && (
                    <div className="message-success">
                      جميع المستندات الاثني عشر معتمدة. يمكن الآن قبول طلب
                      انضمام السائق.
                    </div>
                  )}

                  {decisionRejecting && (
                    <div className="rejection-form final-rejection-form">
                      <label htmlFor="application-rejection-reason">
                        سبب رفض طلب الانضمام (إلزامي)
                      </label>

                      <textarea
                        id="application-rejection-reason"
                        value={decisionRejectionReason}
                        onChange={(event) =>
                          setDecisionRejectionReason(event.target.value)
                        }
                        maxLength={500}
                        rows={4}
                        placeholder="اكتب السبب الذي سيُسجل في ملف السائق..."
                      />

                      <div className="rejection-form-footer">
                        <span>{decisionRejectionReason.length}/500</span>

                        <div>
                          <button
                            type="button"
                            className="cancel-button"
                            disabled={decisionBusy}
                            onClick={() => {
                              setDecisionRejecting(false);
                              setDecisionRejectionReason("");
                              setDecisionError("");
                            }}
                          >
                            إلغاء
                          </button>

                          <button
                            type="button"
                            className="confirm-rejection-button"
                            disabled={
                              decisionBusy || !decisionRejectionReason.trim()
                            }
                            onClick={() =>
                              void submitFinalDecision("REJECTED")
                            }
                          >
                            {decisionBusy
                              ? "جارٍ التنفيذ..."
                              : "تأكيد رفض الطلب"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {!decisionRejecting && (
                    <div className="final-decision-actions">
                      <button
                        type="button"
                        className="approve-application-button"
                        disabled={!canApprove}
                        onClick={() => void submitFinalDecision("APPROVED")}
                      >
                        {decisionBusy ? "جارٍ التنفيذ..." : "قبول طلب السائق"}
                      </button>

                      <button
                        type="button"
                        className="reject-application-button"
                        disabled={!canMakeFinalDecision}
                        onClick={() => {
                          setDecisionError("");
                          setDecisionSuccess("");
                          setDecisionRejecting(true);
                          setDecisionRejectionReason("");
                        }}
                      >
                        رفض طلب الانضمام
                      </button>
                    </div>
                  )}

                  {decisionError && (
                    <div className="message-error" role="alert">
                      {decisionError}
                    </div>
                  )}

                  {decisionSuccess && (
                    <div className="message-success" role="status">
                      {decisionSuccess}
                    </div>
                  )}
                </>
              ) : (
                <div className="finalized-state">
                  تم اتخاذ القرار النهائي بشأن هذا الطلب.

                  <div className="finalized-status">
                    الحالة: <StatusBadge status={selected.status} />
                  </div>

                  {selected.rejectionReason && (
                    <p className="rejection-reason">
                      سبب الرفض: {selected.rejectionReason}
                    </p>
                  )}
                </div>
              )}
            </section>

            {selected.reviewedAt && (
              <div className="reviewed-date">
                تاريخ المراجعة: {formatDate(selected.reviewedAt)}
              </div>
            )}

            <div className="modal-footer">
              <p>
                مراجعة المستندات تتم بشكل مستقل. اعتماد المستند لا يعني اعتماد
                طلب انضمام السائق بالكامل. قبول الطلب النهائي ينشئ المركبة
                ويعتمد ملف السائق في النظام.
              </p>

              <button
                type="button"
                className="modal-footer-close"
                disabled={Boolean(reviewBusyDocumentId) || decisionBusy}
                onClick={closeApplication}
              >
                إغلاق التفاصيل
              </button>
            </div>
          </section>
        </div>
      )}

      <style jsx>{`
        .admin-shell {
          display: flex;
          min-height: 100vh;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, Tahoma, sans-serif;
        }

        .admin-sidebar {
          position: fixed;
          z-index: 50;
          top: 0;
          right: 0;
          bottom: 0;
          display: flex;
          width: 230px;
          flex-direction: column;
          overflow-y: auto;
          padding: 20px 14px;
          background: linear-gradient(180deg, #14364a, #0d2433);
          color: #fff;
          transform: translateX(105%);
          transition: transform 0.25s ease;
        }

        .admin-sidebar.sidebar-open {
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
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.08);
          color: #fff;
          font-size: 23px;
          cursor: pointer;
        }

        .sidebar-navigation {
          display: flex;
          flex: 1;
          flex-direction: column;
          gap: 25px;
          margin-top: 34px;
        }

        .navigation-section {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .navigation-heading {
          padding: 0 12px 8px;
          color: #91b0bd;
          font-size: 11px;
          font-weight: 700;
        }

        .navigation-link {
          display: flex;
          min-height: 43px;
          align-items: center;
          padding: 0 13px;
          border-radius: 10px;
          color: #d8e5e9;
          font-size: 13px;
          transition: background 0.2s ease, color 0.2s ease;
        }

        .navigation-link:hover,
        .navigation-link.active {
          background: rgba(14, 163, 148, 0.2);
          color: #fff;
        }

        .navigation-link.active {
          border-right: 3px solid #25c4b2;
          font-weight: 700;
        }

        .sidebar-footer {
          display: flex;
          align-items: center;
          gap: 11px;
          margin-top: 25px;
          padding: 16px 8px 4px;
          border-top: 1px solid rgba(255, 255, 255, 0.12);
        }

        .sidebar-user-mark,
        .admin-avatar {
          display: grid;
          width: 36px;
          height: 36px;
          flex: 0 0 auto;
          place-items: center;
          border-radius: 50%;
          background: #d9f4ef;
          color: #087e73;
          font-weight: 700;
        }

        .sidebar-footer strong,
        .sidebar-footer small {
          display: block;
        }

        .sidebar-footer strong {
          font-size: 12px;
        }

        .sidebar-footer small {
          margin-top: 4px;
          color: #9bb4bf;
          font-size: 10px;
        }

        .admin-backdrop {
          position: fixed;
          z-index: 40;
          inset: 0;
          visibility: hidden;
          border: 0;
          background: rgba(8, 25, 36, 0.48);
          opacity: 0;
          transition: opacity 0.25s ease, visibility 0.25s ease;
        }

        .admin-backdrop.visible {
          visibility: visible;
          opacity: 1;
        }

        .admin-main {
          width: 100%;
          min-width: 0;
          padding: 0 28px 25px;
        }

        .admin-topbar {
          display: flex;
          min-height: 76px;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          border-bottom: 1px solid #e3ebeb;
        }

        .topbar-leading,
        .topbar-user {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .menu-toggle {
          display: flex;
          width: 40px;
          height: 40px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #dce8e7;
          border-radius: 10px;
          background: #fff;
          cursor: pointer;
        }

        .menu-toggle span {
          width: 17px;
          height: 2px;
          border-radius: 2px;
          background: #24475a;
        }

        .topbar-brand {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #173b4d;
          font-size: 17px;
          font-weight: 800;
        }

        .topbar-brand .brand-mark {
          width: 31px;
          height: 31px;
          border-radius: 9px;
          font-size: 16px;
        }

        .topbar-section-name {
          padding-right: 14px;
          border-right: 1px solid #dce7e7;
          color: #617987;
          font-size: 13px;
        }

        .system-status {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #138477;
          font-size: 11px;
        }

        .system-status::before {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #20b69f;
          content: "";
        }

        .admin-name {
          max-width: 150px;
          overflow: hidden;
          color: #365365;
          font-size: 12px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .logout-button {
          min-height: 36px;
          padding: 0 12px;
          border: 1px solid #dce7e7;
          border-radius: 9px;
          background: #fff;
          color: #456273;
          font-size: 11px;
          cursor: pointer;
        }

        .logout-button:disabled {
          cursor: not-allowed;
          opacity: 0.6;
        }

        .page-heading {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 20px;
          padding: 34px 0 25px;
        }

        .page-eyebrow,
        .modal-eyebrow {
          color: #0c9b8d;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1px;
        }

        .page-heading h1 {
          margin: 8px 0;
          color: #17394c;
          font-size: 25px;
          font-weight: 800;
        }

        .page-heading p {
          margin: 0;
          color: #718692;
          font-size: 13px;
        }

        .refresh-button {
          min-height: 40px;
          padding: 0 17px;
          border: 0;
          border-radius: 10px;
          background: #0d9f91;
          color: #fff;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }

        .refresh-button:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .admin-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 18px;
          padding: 13px 15px;
          border: 1px solid #f1caca;
          border-radius: 10px;
          background: #fff3f3;
          color: #a33b3b;
          font-size: 12px;
        }

        .admin-error button {
          border: 0;
          background: transparent;
          color: #963333;
          font-weight: 700;
          cursor: pointer;
        }

        .statistics-section {
          margin-bottom: 24px;
        }

        .section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 13px;
        }

        .section-heading h2,
        .panel-heading h2 {
          margin: 0;
          color: #23465a;
          font-size: 16px;
          font-weight: 800;
        }

        .section-heading span {
          color: #82949e;
          font-size: 11px;
        }

        .statistics-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .stat-card {
          min-height: 112px;
          padding: 17px;
          border: 1px solid #e6eeee;
          border-radius: 13px;
          background: #fff;
          box-shadow: 0 4px 14px rgba(24, 61, 75, 0.035);
        }

        .stat-label {
          color: #758a95;
          font-size: 11px;
        }

        .stat-value {
          margin-top: 7px;
          color: #23465a;
          font-size: 27px;
          font-weight: 800;
        }

        .warning-value {
          color: #c58b32;
        }

        .success-value {
          color: #15947f;
        }

        .danger-value {
          color: #c65a5a;
        }

        .stat-description {
          margin-top: 3px;
          color: #9aabb3;
          font-size: 10px;
        }

        .admin-panel {
          overflow: hidden;
          border: 1px solid #e4ecec;
          border-radius: 14px;
          background: #fff;
          box-shadow: 0 5px 20px rgba(24, 61, 75, 0.035);
        }

        .panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          padding: 19px 20px;
          border-bottom: 1px solid #edf1f1;
        }

        .panel-heading p {
          margin: 6px 0 0;
          color: #84959e;
          font-size: 11px;
        }

        .record-count {
          flex: 0 0 auto;
          padding: 6px 10px;
          border-radius: 20px;
          background: #eaf7f5;
          color: #128d80;
          font-size: 11px;
          font-weight: 700;
        }

        .filters-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 220px;
          gap: 13px;
          padding: 17px 20px;
          border-bottom: 1px solid #edf1f1;
        }

        .search-field,
        .filter-field {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .search-field label,
        .filter-field label {
          color: #607985;
          font-size: 11px;
          font-weight: 700;
        }

        .search-field input,
        .filter-field select {
          width: 100%;
          min-height: 40px;
          padding: 0 12px;
          border: 1px solid #dce7e7;
          border-radius: 9px;
          outline: none;
          background: #fff;
          color: #24475a;
          font: inherit;
          font-size: 12px;
        }

        .search-field input:focus,
        .filter-field select:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px rgba(14, 163, 148, 0.1);
        }

        .admin-loading,
        .empty-state {
          padding: 45px 20px;
          color: #80939d;
          text-align: center;
          font-size: 12px;
        }

        .empty-state-mark {
          margin-bottom: 9px;
          color: #b6c5c9;
          font-size: 30px;
        }

        .empty-state strong {
          display: block;
          color: #38596a;
          font-size: 13px;
        }

        .empty-state p {
          margin: 7px 0 0;
        }

        .table-wrapper {
          width: 100%;
          overflow-x: auto;
        }

        .applications-table {
          width: 100%;
          border-collapse: collapse;
          text-align: right;
          white-space: nowrap;
        }

        .applications-table th {
          padding: 13px 15px;
          background: #f8fbfb;
          color: #728792;
          font-size: 10px;
          font-weight: 700;
        }

        .applications-table td {
          padding: 14px 15px;
          border-top: 1px solid #edf2f2;
          color: #3d5b6a;
          font-size: 11px;
        }

        .driver-cell {
          display: flex;
          align-items: center;
          gap: 9px;
        }

        .driver-avatar {
          display: grid;
          width: 30px;
          height: 30px;
          flex: 0 0 auto;
          place-items: center;
          border-radius: 50%;
          background: #e6f5f2;
          color: #118c7e;
          font-weight: 800;
        }

        .driver-cell strong {
          color: #294b5d;
          font-size: 11px;
        }

        .phone-cell,
        .plate-cell {
          font-weight: 600;
        }

        .date-cell {
          color: #81939c !important;
        }

        .details-button {
          min-height: 31px;
          padding: 0 11px;
          border: 1px solid #bfe7e1;
          border-radius: 8px;
          background: #f0faf8;
          color: #0d8f82;
          font-size: 10px;
          font-weight: 700;
          cursor: pointer;
        }

        .admin-footer {
          padding: 20px 0 4px;
          color: #a1b0b7;
          font-size: 9px;
          letter-spacing: 1px;
          text-align: center;
        }

        .modal-backdrop {
          position: fixed;
          z-index: 100;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow-y: auto;
          padding: 24px;
          background: rgba(9, 29, 41, 0.62);
        }

        .application-modal {
          width: min(900px, 100%);
          max-height: calc(100vh - 48px);
          overflow-y: auto;
          padding: 23px;
          border-radius: 16px;
          background: #fff;
          box-shadow: 0 18px 65px rgba(0, 0, 0, 0.2);
        }

        .modal-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 15px;
        }

        .modal-header h2 {
          margin: 7px 0;
          color: #1d4255;
          font-size: 20px;
        }

        .modal-header p {
          margin: 0;
          color: #84959e;
          font-size: 11px;
        }

        .modal-close {
          display: grid;
          width: 35px;
          height: 35px;
          flex: 0 0 auto;
          place-items: center;
          border: 1px solid #e3ebeb;
          border-radius: 9px;
          background: #fff;
          color: #607985;
          font-size: 22px;
          cursor: pointer;
        }

        .modal-status-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin: 20px 0;
          padding: 12px 14px;
          border-radius: 10px;
          background: #f7faf9;
        }

        .application-date {
          color: #81939c;
          font-size: 10px;
        }

        .details-section {
          margin-top: 17px;
          padding: 17px;
          border: 1px solid #e8eeee;
          border-radius: 12px;
        }

        .details-section-heading {
          margin-bottom: 13px;
        }

        .details-section-heading h3,
        .documents-heading h3 {
          margin: 0;
          color: #2a4b5d;
          font-size: 14px;
        }

        .details-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 15px;
        }

        .detail-item {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
        }

        .detail-item span {
          color: #84969f;
          font-size: 10px;
        }

        .detail-item strong {
          overflow-wrap: anywhere;
          color: #355667;
          font-size: 12px;
        }

        .empty-inline {
          margin: 0;
          color: #8b9ca4;
          font-size: 11px;
        }

        .documents-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
        }

        .documents-heading p {
          margin: 5px 0 0;
          color: #8799a1;
          font-size: 10px;
        }

        .documents-total {
          flex: 0 0 auto;
          color: #118d80;
          font-size: 11px;
          font-weight: 800;
        }

        .document-progress {
          height: 7px;
          overflow: hidden;
          margin: 14px 0;
          border-radius: 10px;
          background: #eaf0ef;
        }

        .document-progress-fill {
          height: 100%;
          border-radius: inherit;
          background: #16a493;
          transition: width 0.2s ease;
        }

        .document-requirements {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          margin-bottom: 15px;
        }

        .requirement-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 10px;
          border: 1px solid #edf1f1;
          border-radius: 8px;
          color: #617985;
          font-size: 10px;
        }

        .requirement-row strong {
          flex: 0 0 auto;
          font-size: 10px;
        }

        .requirement-approved {
          color: #118e7d;
        }

        .requirement-pending {
          color: #b17b2e;
        }

        .documents-list {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }

        .document-card {
          min-width: 0;
          padding: 13px;
          border: 1px solid #e5eded;
          border-radius: 11px;
          background: #fbfdfd;
        }

        .document-card-heading {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 10px;
        }

        .document-card-heading strong {
          display: block;
          color: #345667;
          font-size: 11px;
        }

        .document-card-heading small {
          display: block;
          margin-top: 4px;
          color: #8b9ca4;
          font-size: 9px;
        }

        .document-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 7px;
          margin-top: 10px;
        }

        .approve-document-button,
        .reject-document-button,
        .confirm-rejection-button,
        .cancel-button {
          min-height: 32px;
          padding: 0 11px;
          border: 0;
          border-radius: 7px;
          font-size: 10px;
          font-weight: 700;
          cursor: pointer;
        }

        .approve-document-button {
          background: #e8f7f3;
          color: #118a78;
        }

        .reject-document-button {
          background: #fff0ef;
          color: #b34f4b;
        }

        .rejection-form {
          margin-top: 12px;
          padding: 12px;
          border: 1px solid #f0dddd;
          border-radius: 9px;
          background: #fffafa;
        }

        .rejection-form label {
          display: block;
          margin-bottom: 7px;
          color: #785c5c;
          font-size: 10px;
          font-weight: 700;
        }

        .rejection-form textarea {
          width: 100%;
          resize: vertical;
          padding: 9px;
          border: 1px solid #e8dada;
          border-radius: 7px;
          outline: none;
          color: #4b5e67;
          font: inherit;
          font-size: 11px;
        }

        .rejection-form-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-top: 9px;
          color: #9a8585;
          font-size: 9px;
        }

        .rejection-form-footer > div {
          display: flex;
          gap: 6px;
        }

        .cancel-button {
          background: #edf1f2;
          color: #607681;
        }

        .confirm-rejection-button {
          background: #bd5550;
          color: #fff;
        }

        .message-error,
        .message-success,
        .message-warning {
          margin-top: 12px;
          padding: 11px 13px;
          border-radius: 8px;
          font-size: 11px;
          line-height: 1.8;
        }

        .message-error {
          background: #fff0ef;
          color: #a84440;
        }

        .message-success {
          background: #eaf8f3;
          color: #13806e;
        }

        .message-warning {
          background: #fff8e9;
          color: #966b2d;
        }

        .pending-requirements {
          margin-top: 8px;
          padding-right: 15px;
          line-height: 1.9;
        }

        .final-decision-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          margin-top: 14px;
        }

        .approve-application-button,
        .reject-application-button {
          min-height: 39px;
          padding: 0 16px;
          border: 0;
          border-radius: 8px;
          font-size: 11px;
          font-weight: 800;
          cursor: pointer;
        }

        .approve-application-button {
          background: #0f9c8d;
          color: #fff;
        }

        .reject-application-button {
          background: #fff0ef;
          color: #b34e49;
        }

        .approve-application-button:disabled,
        .reject-application-button:disabled,
        .document-actions button:disabled,
        .confirm-rejection-button:disabled {
          cursor: not-allowed;
          opacity: 0.45;
        }

        .finalized-state {
          color: #54707d;
          font-size: 12px;
        }

        .finalized-status {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 10px;
        }

        .rejection-reason {
          padding: 10px;
          border-radius: 8px;
          background: #fff4f3;
          color: #a64b46;
          font-size: 11px;
        }

        .reviewed-date {
          margin-top: 15px;
          color: #84969f;
          font-size: 10px;
        }

        .modal-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          margin-top: 18px;
          padding-top: 15px;
          border-top: 1px solid #e9eeee;
        }

        .modal-footer p {
          max-width: 620px;
          margin: 0;
          color: #83949c;
          font-size: 10px;
          line-height: 1.8;
        }

        .modal-footer-close {
          min-height: 35px;
          flex: 0 0 auto;
          padding: 0 13px;
          border: 1px solid #dce7e7;
          border-radius: 8px;
          background: #fff;
          color: #4c6978;
          font-size: 10px;
          cursor: pointer;
        }

        .admin-center {
          display: grid;
          min-height: 100vh;
          place-items: center;
          padding: 20px;
          background: #f3f7f7;
          color: #456273;
          font-family: "IBM Plex Sans Arabic", Arial, Tahoma, sans-serif;
          font-size: 13px;
        }

        @media (min-width: 1100px) {
          .admin-sidebar {
            transform: translateX(0);
          }

          .admin-main {
            width: calc(100% - 230px);
            margin-right: 230px;
          }

          .admin-backdrop {
            display: none;
          }

          .sidebar-close {
            display: none;
          }

          .menu-toggle {
            display: none;
          }
        }

        @media (max-width: 850px) {
          .admin-main {
            padding-right: 17px;
            padding-left: 17px;
          }

          .statistics-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .topbar-section-name,
          .system-status {
            display: none;
          }

          .details-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 600px) {
          .admin-main {
            padding-right: 12px;
            padding-left: 12px;
          }

          .admin-topbar {
            min-height: 65px;
          }

          .topbar-leading,
          .topbar-user {
            gap: 8px;
          }

          .topbar-brand {
            font-size: 14px;
          }

          .topbar-brand .brand-mark {
            width: 28px;
            height: 28px;
          }

          .admin-avatar {
            width: 30px;
            height: 30px;
          }

          .admin-name {
            display: none;
          }

          .logout-button {
            min-height: 33px;
            padding: 0 8px;
            font-size: 10px;
          }

          .page-heading {
            align-items: flex-start;
            flex-direction: column;
            padding: 25px 0 19px;
          }

          .page-heading h1 {
            font-size: 21px;
          }

          .page-heading p {
            max-width: 320px;
            line-height: 1.8;
          }

          .refresh-button {
            width: 100%;
          }

          .section-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .statistics-grid {
            gap: 9px;
          }

          .stat-card {
            min-height: 100px;
            padding: 12px;
          }

          .stat-value {
            font-size: 23px;
          }

          .panel-heading {
            align-items: flex-start;
            padding: 15px 12px;
          }

          .filters-row {
            grid-template-columns: 1fr;
            padding: 14px 12px;
          }

          .table-wrapper {
            overflow-x: auto;
          }

          .applications-table {
            min-width: 760px;
          }

          .modal-backdrop {
            align-items: flex-start;
            padding: 10px;
          }

          .application-modal {
            max-height: calc(100vh - 20px);
            padding: 15px;
            border-radius: 12px;
          }

          .modal-header h2 {
            font-size: 17px;
          }

          .details-section {
            padding: 12px;
          }

          .details-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
          }

          .document-requirements,
          .documents-list {
            grid-template-columns: 1fr;
          }

          .documents-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .modal-footer {
            align-items: stretch;
            flex-direction: column;
          }

          .modal-footer-close {
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}
