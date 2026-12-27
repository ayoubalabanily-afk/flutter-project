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
  {
    type: "PROFILE_PHOTO",
    label: "الصورة الشخصية",
    count: 1,
  },
  {
    type: "DRIVER_LICENSE",
    label: "رخصة القيادة",
    count: 1,
  },
  {
    type: "VEHICLE_INSURANCE",
    label: "تأمين المركبة",
    count: 1,
  },
  {
    type: "VEHICLE_REGISTRATION",
    label: "كتيب السيارة",
    count: 1,
  },
  {
    type: "VEHICLE_PHOTO_EXTERIOR",
    label: "صور السيارة الخارجية",
    count: 4,
  },
  {
    type: "VEHICLE_PHOTO_INTERIOR",
    label: "صور السيارة الداخلية",
    count: 4,
  },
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
      typeof data === "object" &&
      data !== null &&
      "message" in data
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

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await fetchDriverApplications();

      setApplications(data);

      setSelected((current) => {
        if (!current) return null;
        return data.find((item) => item.id === current.id) ?? null;
      });
    } catch (exception) {
      setError(getErrorMessage(exception));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    void loadApplications();
  }, [user, refreshVersion, loadApplications]);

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
      setSelected((current) =>
        current ? updateApplication(current) : current,
      );
    },
    [],
  );

  const submitDocumentReview = useCallback(
    async (
      documentId: string,
      status: ReviewStatus,
      note?: string,
    ) => {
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
            typeof data === "object" &&
            data !== null &&
            "message" in data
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
    (group) =>
      !group.countMatches ||
      group.pendingCount > 0,
  );

  const unapprovedRequiredDocuments = requiredDocumentGroups.filter(
    (group) =>
      !group.countMatches ||
      group.approvedCount !== group.count,
  );

  const reviewedDocumentCount = selected
    ? selected.documents.filter(
        (document) => document.status !== "PENDING",
      ).length
    : 0;

  const approvedDocumentCount = selected
    ? selected.documents.filter(
        (document) => document.status === "APPROVED",
      ).length
    : 0;

  const allRequiredDocumentsPresent =
    requiredDocumentGroups.length === REQUIRED_DOCUMENTS.length &&
    requiredDocumentGroups.every((group) => group.countMatches) &&
    selected?.documents.length === 12;

  const canMakeFinalDecision =
    Boolean(selected) &&
    selected?.status === "PENDING" &&
    allRequiredDocumentsPresent &&
    selected?.documents.every(
      (document) => document.status !== "PENDING",
    ) &&
    !decisionBusy &&
    !reviewBusyDocumentId;

  const canApprove =
    canMakeFinalDecision &&
    unapprovedRequiredDocuments.length === 0 &&
    selected?.documents.every(
      (document) => document.status === "APPROVED",
    );

  const submitFinalDecision = async (
    status: "APPROVED" | "REJECTED",
  ) => {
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
            ...(status === "REJECTED"
              ? { rejectionReason: reason }
              : {}),
          }),
          cache: "no-store",
        },
      );

      const data: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const message =
          typeof data === "object" &&
          data !== null &&
          "message" in data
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
      <main className="admin-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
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
              <div className="navigation-heading">
                {section.title}
              </div>

              {section.items.map((item) => {
                const active = item.href === "/drivers/applications";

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

            <div className="topbar-section-name">
              إدارة السائقين
            </div>
          </div>

          <div className="topbar-user">
            <span className="system-status connected">
              النظام يعمل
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

        <div className="page-heading">
          <div>
            <div className="page-eyebrow">
              MISHWAR ADMINISTRATION
            </div>

            <h1>طلبات انضمام السائقين</h1>

            <p>
              مراجعة بيانات السائقين والمركبات والمستندات قبل اعتماد الحساب.
            </p>
          </div>

          <button
            type="button"
            className="refresh-button"
            onClick={() => setRefreshVersion((current) => current + 1)}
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
              onClick={() => setRefreshVersion((current) => current + 1)}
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
              <div className="stat-value warning-value">
                {counts.pending}
              </div>
              <div className="stat-description">تحتاج إلى مراجعة</div>
            </article>

            <article className="stat-card">
              <div className="stat-label">الطلبات المقبولة</div>
              <div className="stat-value success-value">
                {counts.approved}
              </div>
              <div className="stat-description">سائقون تم اعتمادهم</div>
            </article>

            <article className="stat-card">
              <div className="stat-label">الطلبات المرفوضة</div>
              <div className="stat-value danger-value">
                {counts.rejected}
              </div>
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
            <div className="admin-loading">
              جارٍ تحميل طلبات السائقين...
            </div>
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
                            {(application.driver?.user?.fullName || "س").charAt(0)}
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

        <footer className="admin-footer">
          MISHWAR ADMINISTRATION
        </footer>
      </main>

      {selected && (
        <div
          className="modal-backdrop"
          onClick={closeApplication}
        >
          <section
            className="application-modal"
            role="dialog"
            aria-modal="true"
            aria-label="تفاصيل طلب السائق"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="modal-eyebrow">
                  DRIVER APPLICATION
                </span>

                <h2>تفاصيل طلب السائق</h2>

                <p>
                  مراجعة بيانات السائق والمركبة والمستندات المرفقة.
                </p>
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
                    <strong>{selected.vehicleSnapshot.vehicleType}</strong>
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
                  <p>
                    تتم مراجعة كل صورة ومستند بشكل مستقل.
                  </p>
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
                <p className="empty-inline">
                  لا توجد مستندات مسجلة.
                </p>
              ) : (
                <div className="documents-list">
                  {selected.documents.map((document, index) => {
                    const requirement = REQUIRED_DOCUMENTS.find(
                      (item) => item.type === document.type,
                    );

                    const sameTypeIndex = selected.documents
                      .slice(0, index + 1)
                      .filter((item) => item.type === document.type)
                      .length;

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
                      تمت مراجعة المستندات، لكن لا يمكن قبول الطلب لأن
                      بعض المستندات مرفوضة أو غير معتمدة.

                      <div className="pending-requirements">
                        {unapprovedRequiredDocuments.map((group) => (
                          <div key={group.type}>
                            {group.label}: {group.approvedCount}/{group.count}
                            {" "}معتمد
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
                              decisionBusy ||
                              !decisionRejectionReason.trim()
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
                        onClick={() =>
                          void submitFinalDecision("APPROVED")
                        }
                      >
                        {decisionBusy
                          ? "جارٍ التنفيذ..."
                          : "قبول طلب السائق"}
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
                مراجعة المستندات تتم بشكل مستقل. اعتماد المستند لا يعني
                اعتماد طلب انضمام السائق بالكامل. قبول الطلب النهائي ينشئ
                المركبة ويعتمد ملف السائق في النظام.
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

        .sidebar-footer {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: auto;
          padding: 16px 8px 4px;
          border-top: 1px solid #ffffff20;
        }

        .sidebar-user-mark {
          display: grid;
          width: 36px;
          height: 36px;
          flex: 0 0 36px;
          place-items: center;
          border-radius: 50%;
          background: #0ea394;
          color: #fff;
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
          color: #9bb6bd;
          font-size: 10px;
        }

        .admin-backdrop {
          position: fixed;
          z-index: 40;
          inset: 0;
          visibility: hidden;
          border: 0;
          background: #071b27a8;
          opacity: 0;
          transition: opacity 0.2s ease, visibility 0.2s ease;
        }

        .admin-backdrop.visible {
          visibility: visible;
          opacity: 1;
        }

        .admin-main {
          display: flex;
          flex: 1;
          min-width: 0;
          flex-direction: column;
          gap: 20px;
          padding: 28px;
        }

        .admin-topbar {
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

        .topbar-section-name {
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

        .page-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .page-eyebrow {
          margin-bottom: 7px;
          color: #0b9488;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1.5px;
          direction: ltr;
          text-align: right;
        }

        .page-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 26px;
          font-weight: 700;
        }

        .page-heading p {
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

        .statistics-section {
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

        .statistics-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
        }

        .stat-card {
          min-width: 0;
          padding: 17px;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow: 0 1px 2px #1734480a, 0 8px 24px #1734480f;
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
        }

        .warning-value {
          color: #a66a08;
        }

        .success-value {
          color: #087f75;
        }

        .danger-value {
          color: #b42318;
        }

        .stat-description {
          margin-top: 3px;
          color: #84939a;
          font-size: 11px;
          line-height: 1.7;
        }

        .admin-panel {
          min-width: 0;
          padding: 19px;
          border: 1px solid #e6eded;
          border-radius: 16px;
          background: #fff;
          box-shadow: 0 1px 2px #1734480a, 0 8px 24px #1734480f;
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

        .filters-row {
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

        .search-field,
        .filter-field {
          display: flex;
          flex: 1 1 180px;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
        }

        .search-field {
          flex: 2 1 300px;
        }

        .search-field label,
        .filter-field label {
          color: #52616a;
          font-size: 12px;
          font-weight: 700;
        }

        .search-field input,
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

        .search-field input:focus,
        .filter-field select:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea3941a;
        }

        .table-wrapper {
          width: 100%;
          overflow-x: auto;
          border-radius: 10px;
        }

        .applications-table {
          width: 100%;
          min-width: 850px;
          border-collapse: collapse;
          text-align: right;
          font-size: 13px;
        }

        .applications-table th {
          padding: 12px 9px;
          background: #f3f7f7;
          color: #5b6b76;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
        }

        .applications-table td {
          padding: 13px 9px;
          border-top: 1px solid #e8eeee;
          color: #34495a;
          vertical-align: middle;
        }

        .applications-table tbody tr:hover td {
          background: #f8fbfb;
        }

        .driver-cell {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 130px;
        }

        .driver-cell strong {
          color: #173448;
          font-size: 12px;
        }

        .driver-avatar {
          display: grid;
          width: 34px;
          height: 34px;
          flex: 0 0 34px;
          place-items: center;
          border-radius: 50%;
          background: #dff1ef;
          color: #087f75;
          font-weight: 700;
        }

        .phone-cell {
          text-align: right;
          white-space: nowrap;
        }

        .plate-cell {
          direction: ltr;
          text-align: right;
          white-space: nowrap;
        }

        .date-cell {
          color: #71808b !important;
          font-size: 11px;
          white-space: nowrap;
        }

        .status-badge {
          display: inline-block;
          padding: 5px 10px;
          border-radius: 99px;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
        }

        .status-pending {
          background: #fdf0d5;
          color: #7a4b00;
        }

        .status-approved {
          background: #dff1ef;
          color: #075e57;
        }

        .status-rejected {
          background: #fde8e6;
          color: #9b1c12;
        }

        .status-suspended {
          background: #eeeeef;
          color: #555;
        }

        .details-button {
          min-height: 34px;
          padding: 6px 12px;
          border: 1px solid #b9e2dd;
          border-radius: 9px;
          background: #fff;
          color: #087f75;
          font-size: 12px;
          font-weight: 700;
          white-space: nowrap;
        }

        .details-button:hover {
          background: #edf8f6;
        }

        .admin-loading {
          padding: 35px 15px;
          color: #71808b;
          text-align: center;
        }

        .empty-state {
          display: flex;
          min-height: 180px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 25px;
          border-radius: 12px;
          background: #f8fbfb;
          text-align: center;
        }

        .empty-state-mark {
          display: grid;
          width: 42px;
          height: 42px;
          place-items: center;
          margin-bottom: 10px;
          border-radius: 50%;
          background: #e5f2f0;
          color: #087f75;
          font-size: 23px;
        }

        .empty-state strong {
          color: #173448;
          font-size: 14px;
        }

        .empty-state p {
          margin: 7px 0 0;
          color: #84939a;
          font-size: 12px;
        }

        .admin-error {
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

        .admin-error button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-weight: 700;
          white-space: nowrap;
        }

        .admin-footer {
          margin-top: auto;
          padding-top: 10px;
          color: #9aa6ad;
          font-size: 10px;
          letter-spacing: 1px;
          text-align: center;
          direction: ltr;
        }

        .admin-center {
          display: flex;
          min-height: 100vh;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: #f3f7f7;
          color: #173448;
          text-align: center;
        }

        .modal-backdrop {
          position: fixed;
          z-index: 100;
          inset: 0;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          overflow-y: auto;
          padding: 24px 14px;
          background: #071b27b8;
        }

        .application-modal {
          width: min(100%, 850px);
          max-height: none;
          margin: auto;
          padding: 22px;
          border: 1px solid #e5eded;
          border-radius: 18px;
          background: #fff;
          box-shadow: 0 24px 70px #071b2740;
        }

        .modal-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 15px;
          padding-bottom: 17px;
          border-bottom: 1px solid #e8eeee;
        }

        .modal-eyebrow {
          color: #0b9488;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1.4px;
          direction: ltr;
        }

        .modal-header h2 {
          margin: 6px 0 0;
          color: #173448;
          font-size: 21px;
        }

        .modal-header p {
          margin: 6px 0 0;
          color: #84939a;
          font-size: 12px;
          line-height: 1.7;
        }

        .modal-close {
          display: grid;
          width: 38px;
          height: 38px;
          flex: 0 0 38px;
          place-items: center;
          border: 1px solid #dce8e6;
          border-radius: 11px;
          background: #fff;
          color: #173448;
          font-size: 25px;
        }

        .modal-close:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .modal-status-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          padding: 16px 0 4px;
        }

        .application-date {
          color: #84939a;
          font-size: 11px;
        }

        .details-section {
          margin-top: 19px;
          padding: 17px;
          border: 1px solid #e6eded;
          border-radius: 14px;
          background: #fff;
        }

        .details-section-heading {
          margin-bottom: 13px;
        }

        .details-section-heading h3,
        .documents-heading h3 {
          margin: 0;
          color: #173448;
          font-size: 15px;
        }

        .details-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        .detail-item {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
          padding: 11px;
          border: 1px solid #edf1f1;
          border-radius: 10px;
          background: #f8fbfb;
        }

        .detail-item span {
          color: #84939a;
          font-size: 11px;
        }

        .detail-item strong {
          overflow-wrap: anywhere;
          color: #173448;
          font-size: 13px;
        }

        .empty-inline {
          margin: 0;
          color: #84939a;
          font-size: 13px;
        }

        .documents-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .documents-heading p {
          margin: 5px 0 0;
          color: #84939a;
          font-size: 11px;
        }

        .documents-total {
          padding: 6px 10px;
          border-radius: 99px;
          background: #dff1ef;
          color: #075e57;
          font-size: 11px;
          font-weight: 700;
          white-space: nowrap;
        }

        .document-progress {
          height: 7px;
          margin-top: 14px;
          overflow: hidden;
          border-radius: 99px;
          background: #e9f0ef;
        }

        .document-progress-fill {
          height: 100%;
          border-radius: inherit;
          background: #0ea394;
          transition: width 0.2s ease;
        }

        .document-requirements {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          margin-top: 13px;
          padding: 12px;
          border: 1px solid #e8eeee;
          border-radius: 11px;
          background: #f8fbfb;
        }

        .requirement-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 7px;
          font-size: 11px;
        }

        .requirement-row span {
          color: #52616a;
        }

        .requirement-row strong {
          white-space: nowrap;
        }

        .requirement-approved {
          color: #087f75;
        }

        .requirement-pending {
          color: #a66a08;
        }

        .documents-list {
          display: grid;
          gap: 13px;
          margin-top: 16px;
        }

        .document-card {
          display: grid;
          gap: 12px;
          min-width: 0;
          padding: 14px;
          border: 1px solid #e6eded;
          border-radius: 12px;
          background: #fff;
        }

        .document-card-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .document-card-heading strong,
        .document-card-heading small {
          display: block;
        }

        .document-card-heading strong {
          color: #173448;
          font-size: 13px;
        }

        .document-card-heading small {
          margin-top: 4px;
          color: #84939a;
          font-size: 10px;
        }

        .document-note {
          padding: 10px;
          border-radius: 8px;
          background: #f5f8fa;
          color: #667783;
          font-size: 11px;
          line-height: 1.8;
        }

        .rejected-note {
          background: #fff4f2;
          color: #9b1c12;
        }

        .document-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .approve-document-button,
        .reject-document-button,
        .cancel-button,
        .confirm-rejection-button,
        .approve-application-button,
        .reject-application-button,
        .modal-footer-close {
          min-height: 38px;
          padding: 8px 13px;
          border-radius: 9px;
          font-size: 12px;
          font-weight: 700;
        }

        .approve-document-button,
        .approve-application-button {
          border: 1px solid #087f75;
          background: #087f75;
          color: #fff;
        }

        .reject-document-button,
        .reject-application-button {
          border: 1px solid #efc4c1;
          background: #fff;
          color: #b42318;
        }

        .approve-document-button:disabled,
        .reject-document-button:disabled,
        .confirm-rejection-button:disabled,
        .approve-application-button:disabled,
        .reject-application-button:disabled {
          cursor: not-allowed;
          opacity: 0.45;
        }

        .rejection-form {
          display: grid;
          gap: 10px;
          padding: 13px;
          border: 1px solid #f2d3d0;
          border-radius: 10px;
          background: #fff7f6;
        }

        .rejection-form label {
          color: #8f2822;
          font-size: 12px;
          font-weight: 700;
        }

        .rejection-form textarea {
          width: 100%;
          box-sizing: border-box;
          resize: vertical;
          padding: 11px;
          border: 1px solid #e2c5c2;
          border-radius: 8px;
          outline-color: #0ea394;
          background: #fff;
          color: #173448;
          font-family: inherit;
          font-size: 12px;
        }

        .rejection-form-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
        }

        .rejection-form-footer > span {
          color: #84939a;
          font-size: 10px;
        }

        .rejection-form-footer > div {
          display: flex;
          gap: 7px;
        }

        .cancel-button {
          border: 1px solid #dce5e5;
          background: #fff;
          color: #52616a;
        }

        .confirm-rejection-button {
          border: 1px solid #b42318;
          background: #b42318;
          color: #fff;
        }

        .message-error,
        .message-success,
        .message-warning {
          margin-top: 12px;
          padding: 12px;
          border-radius: 9px;
          font-size: 12px;
          line-height: 1.8;
        }

        .message-error {
          background: #fff0ef;
          color: #a52a22;
        }

        .message-success {
          background: #e2f6ed;
          color: #16794c;
        }

        .message-warning {
          background: #fff4d8;
          color: #946200;
        }

        .pending-requirements {
          margin-top: 7px;
        }

        .final-decision-section {
          background: #fbfdfd;
        }

        .final-decision-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          margin-top: 14px;
        }

        .finalized-state {
          padding: 14px;
          border-radius: 10px;
          background: #f5f8fa;
          color: #52616a;
          font-size: 13px;
          line-height: 1.9;
        }

        .finalized-status {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 8px;
        }

        .rejection-reason {
          margin-bottom: 0;
          color: #b42318;
        }

        .reviewed-date {
          margin-top: 15px;
          color: #71808b;
          font-size: 12px;
        }

        .modal-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 18px;
          padding-top: 16px;
          border-top: 1px solid #e8eeee;
        }

        .modal-footer p {
          flex: 1 1 350px;
          margin: 0;
          color: #71808b;
          font-size: 11px;
          line-height: 1.9;
        }

        .modal-footer-close {
          border: 1px solid #dce5e5;
          background: #fff;
          color: #173448;
        }

        .modal-footer-close:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        @media (min-width: 1100px) {
          .admin-sidebar {
            position: sticky;
            top: 0;
            right: auto;
            flex: 0 0 230px;
            height: 100vh;
            transform: none;
          }

          .sidebar-close,
          .admin-backdrop {
            display: none;
          }
        }

        @media (max-width: 1099px) {
          .admin-sidebar {
            position: fixed;
          }
        }

        @media (max-width: 1000px) {
          .statistics-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 700px) {
          .admin-main {
            gap: 16px;
            padding: 14px 12px 22px;
          }

          .admin-topbar {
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

          .topbar-section-name {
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

          .page-heading h1 {
            font-size: 23px;
          }

          .statistics-grid {
            gap: 10px;
          }

          .stat-card {
            padding: 13px;
            border-radius: 14px;
          }

          .stat-label {
            font-size: 11px;
          }

          .stat-value {
            font-size: 25px;
          }

          .admin-panel {
            padding: 14px;
          }

          .filters-row {
            align-items: stretch;
          }

          .search-field,
          .filter-field {
            flex: 1 1 100%;
          }

          .admin-error {
            align-items: flex-start;
            flex-direction: column;
          }

          .application-modal {
            padding: 15px;
            border-radius: 14px;
          }

          .details-section {
            padding: 13px;
          }
        }

        @media (max-width: 480px) {
          .details-grid,
          .document-requirements {
            grid-template-columns: 1fr;
          }

          .modal-backdrop {
            padding: 8px;
          }

          .modal-header h2 {
            font-size: 18px;
          }

          .document-actions > button {
            flex: 1 1 100%;
          }

          .final-decision-actions > button {
            flex: 1 1 100%;
          }

          .rejection-form-footer {
            align-items: flex-start;
            flex-direction: column;
          }

          .rejection-form-footer > div {
            width: 100%;
          }

          .rejection-form-footer > div button {
            flex: 1;
          }
        }

        @media (max-width: 380px) {
          .topbar-brand {
            display: none;
          }

          .statistics-grid {
            gap: 8px;
          }

          .stat-card {
            padding: 10px;
          }

          .stat-value {
            font-size: 22px;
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
