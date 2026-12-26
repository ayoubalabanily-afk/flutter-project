"use client";

import {
  useCallback,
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

type SupportMessage = {
  id: string;
  content: string;
  authorType: "USER" | "ADMIN";
  isInternalNote: boolean;
  createdAt: string;
  sender: {
    id: string;
    fullName: string | null;
    role: string;
  };
};

type SupportTicket = {
  id: string;
  requesterId: string;
  requesterType: "RIDER" | "DRIVER";
  subject: string;
  category: string;
  priority: string;
  status: string;
  assignedAdminId: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  lastMessageAt: string;
  createdAt: string;
  requester: {
    id: string;
    fullName: string | null;
    phone: string;
    role?: string;
  };
  assignedAdmin: {
    id: string;
    fullName: string | null;
    phone?: string;
  } | null;
  ride: {
    id: string;
    status: string;
    pickupAddress?: string | null;
    dropoffAddress?: string | null;
  } | null;
  messages: SupportMessage[];
};

type TicketListResponse = {
  items: SupportTicket[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

const navigation = [
  {
    title: "التشغيل",
    items: [
      { label: "الرئيسية", href: "/dashboard" },
      { label: "الخريطة المباشرة", href: "/map" },
      { label: "الرحلات", href: "/rides" },
      { label: "الرحلات الملغاة", href: "/cancelled" },
      { label: "الدعم", href: "/support", active: true },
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
  OPEN: "مفتوحة",
  IN_PROGRESS: "قيد المعالجة",
  WAITING_FOR_USER: "بانتظار المستخدم",
  RESOLVED: "تم الحل",
  CLOSED: "مغلقة",
};

const priorityLabels: Record<string, string> = {
  LOW: "منخفضة",
  NORMAL: "عادية",
  HIGH: "مرتفعة",
  URGENT: "عاجلة",
};

const categoryLabels: Record<string, string> = {
  TRIPS: "الرحلات",
  PAYMENTS: "المدفوعات",
  DRIVERS: "السائقون",
  ACCOUNT: "الحساب",
  SAFETY: "السلامة",
  LOST_AND_FOUND: "المفقودات",
  GENERAL: "استفسار عام",
  OTHER: "أخرى",
};

function formatDate(value: string | null | undefined) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(data: unknown) {
  if (
    typeof data === "object" &&
    data !== null &&
    "message" in data
  ) {
    const message = (data as { message?: unknown }).message;

    if (typeof message === "string") return message;
    if (Array.isArray(message)) return message.join("، ");
  }

  return "تعذر تنفيذ الطلب.";
}

async function readResponse(response: Response): Promise<unknown> {
  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(getErrorMessage(data));
  }

  return data;
}

async function fetchTicketList(
  params: URLSearchParams,
  signal: AbortSignal,
): Promise<TicketListResponse> {
  const response = await fetch(
    `/api/admin/support/tickets?${params.toString()}`,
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
    throw new Error("استجابة قائمة التذاكر غير صحيحة.");
  }

  return data as TicketListResponse;
}

async function fetchTicketDetails(
  ticketId: string,
): Promise<SupportTicket> {
  const response = await fetch(
    `/api/admin/support/tickets/${encodeURIComponent(ticketId)}`,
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
    !("messages" in data) ||
    !Array.isArray(data.messages)
  ) {
    throw new Error("بيانات التذكرة غير صحيحة.");
  }

  return data as SupportTicket;
}

function StatusBadge({ status }: { status: string }) {
  const classNames: Record<string, string> = {
    OPEN: "status-open",
    IN_PROGRESS: "status-progress",
    WAITING_FOR_USER: "status-waiting",
    RESOLVED: "status-resolved",
    CLOSED: "status-closed",
  };

  return (
    <span className={`status-badge ${classNames[status] ?? "status-closed"}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: string }) {
  const classNames: Record<string, string> = {
    LOW: "priority-low",
    NORMAL: "priority-normal",
    HIGH: "priority-high",
    URGENT: "priority-urgent",
  };

  return (
    <span className={`priority-badge ${classNames[priority] ?? ""}`}>
      {priorityLabels[priority] ?? priority}
    </span>
  );
}

export default function SupportPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 50,
    total: 0,
    totalPages: 0,
  });

  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [detailsError, setDetailsError] = useState("");

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [selectedId, setSelectedId] = useState("");
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  const [message, setMessage] = useState("");
  const [internalNote, setInternalNote] = useState(false);
  const [sending, setSending] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [actionError, setActionError] = useState("");

  const loadTickets = useCallback(
    async (signal: AbortSignal) => {
      const params = new URLSearchParams();

      params.set("page", String(page));
      params.set("limit", "50");

      if (appliedSearch.trim()) {
        params.set("search", appliedSearch.trim());
      }

      if (statusFilter !== "ALL") {
        params.set("status", statusFilter);
      }

      if (priorityFilter !== "ALL") {
        params.set("priority", priorityFilter);
      }

      const result = await fetchTicketList(params, signal);

      if (signal.aborted) return;

      setTickets(result.items);
      setPagination(result.pagination);

      if (
        selectedId &&
        !result.items.some((ticket) => ticket.id === selectedId)
      ) {
        setSelectedId("");
        setSelected(null);
      }

      if (!selectedId && result.items.length > 0) {
        setSelectedId(result.items[0].id);
      }
    },
    [
      page,
      appliedSearch,
      statusFilter,
      priorityFilter,
      selectedId,
    ],
  );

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
          setListError("تعذر الاتصال بالخادم للتحقق من الجلسة.");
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

    const timer = window.setTimeout(() => {
      setLoading(true);
      setListError("");

      void loadTickets(controller.signal)
        .catch((exception: unknown) => {
          if (!controller.signal.aborted) {
            setListError(
              exception instanceof Error
                ? exception.message
                : "تعذر تحميل التذاكر.",
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [user, loadTickets, reloadKey]);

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

  useEffect(() => {
    if (!selectedId || !user) {
      setSelected(null);
      return;
    }

    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      setDetailsLoading(true);
      setDetailsError("");

      void fetchTicketDetails(selectedId)
        .then((ticket) => {
          if (!controller.signal.aborted) {
            setSelected(ticket);
          }
        })
        .catch((exception: unknown) => {
          if (!controller.signal.aborted) {
            setDetailsError(
              exception instanceof Error
                ? exception.message
                : "تعذر تحميل تفاصيل التذكرة.",
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setDetailsLoading(false);
          }
        });
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [selectedId, user, reloadKey]);

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
    setSelectedId("");
    setSelected(null);
  };

  const resetFilters = () => {
    setSearch("");
    setAppliedSearch("");
    setStatusFilter("ALL");
    setPriorityFilter("ALL");
    setPage(1);
    setSelectedId("");
    setSelected(null);
    setReloadKey((current) => current + 1);
  };

  const refreshData = () => {
    setReloadKey((current) => current + 1);
  };

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selected || !message.trim() || sending) return;

    setSending(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/admin/support/tickets/${encodeURIComponent(selected.id)}/messages`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            content: message.trim(),
            isInternalNote: internalNote,
          }),
        },
      );

      const updated = await readResponse(response);

      if (
        typeof updated !== "object" ||
        updated === null ||
        !("id" in updated) ||
        !("messages" in updated)
      ) {
        throw new Error("استجابة إرسال الرسالة غير صحيحة.");
      }

      setSelected(updated as SupportTicket);
      setMessage("");
      setInternalNote(false);
      setReloadKey((current) => current + 1);
    } catch (exception) {
      setActionError(
        exception instanceof Error
          ? exception.message
          : "تعذر إرسال الرسالة.",
      );
    } finally {
      setSending(false);
    }
  }

  async function updateTicket(
    changes: {
      status?: string;
      priority?: string;
    },
  ) {
    if (!selected || updating) return;

    setUpdating(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/admin/support/tickets/${encodeURIComponent(selected.id)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(changes),
        },
      );

      const updated = await readResponse(response);

      if (
        typeof updated !== "object" ||
        updated === null ||
        !("id" in updated)
      ) {
        throw new Error("استجابة تحديث التذكرة غير صحيحة.");
      }

      setSelected(updated as SupportTicket);
      setReloadKey((current) => current + 1);
    } catch (exception) {
      setActionError(
        exception instanceof Error
          ? exception.message
          : "تعذر تحديث التذكرة.",
      );
    } finally {
      setUpdating(false);
    }
  }

  async function logout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setListError("");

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
      setListError("تعذر تسجيل الخروج. حاول مرة أخرى.");
      setLoggingOut(false);
    }
  }

  if (checking) {
    return (
      <main className="support-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="support-center">
        {listError || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  const selectedIsClosed = selected?.status === "CLOSED";

  return (
    <div className="support-shell" dir="rtl">
      <button
        type="button"
        className={`menu-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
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
            <div className="navigation-section" key={section.title}>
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
                  aria-current={item.active ? "page" : undefined}
                  tabIndex={menuOpen ? 0 : -1}
                  onClick={() => setMenuOpen(false)}
                >
                  {item.label}
                </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="admin-identity">
            <strong>{user.fullName || "مدير النظام"}</strong>
            <span>{user.phone}</span>
          </div>

          <button
            type="button"
            className="logout-button"
            onClick={() => void logout()}
            disabled={loggingOut}
            tabIndex={menuOpen ? 0 : -1}
          >
            {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
          </button>
        </div>
      </aside>

      <header className="support-topbar">
        <div className="topbar-leading">
          <button
            type="button"
            className="menu-toggle"
            aria-label="فتح القائمة"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(true)}
          >
            <span />
            <span />
            <span />
          </button>

          <div className="topbar-brand">
            <strong>مشوار</strong>
            <span>إدارة العمليات والدعم</span>
          </div>
        </div>

        <div className="topbar-user">
          <span className="system-status">
            <i />
            النظام متصل
          </span>

          <div className="admin-avatar">
            {(user.fullName || "م").trim().charAt(0)}
          </div>

          <div className="admin-name">
            <strong>{user.fullName || "مدير النظام"}</strong>
            <span>مدير النظام</span>
          </div>
        </div>
      </header>

      <main className="support-main">
        <section className="page-heading">
          <div>
            <div className="eyebrow">CUSTOMER EXPERIENCE</div>
            <h1>مركز الدعم والمحادثات</h1>
            <p>
              متابعة طلبات المساعدة والتواصل مع الركاب والسائقين.
            </p>
          </div>

          <button
            type="button"
            className="refresh-button"
            onClick={refreshData}
            disabled={loading}
          >
            <span className={loading ? "refresh-icon spinning" : "refresh-icon"}>
              ↻
            </span>
            تحديث البيانات
          </button>
        </section>

        {listError && (
          <div className="error-panel">
            <span>{listError}</span>
            <button type="button" onClick={refreshData}>
              إعادة المحاولة
            </button>
          </div>
        )}

        <section className="support-toolbar">
          <form className="filters-form" onSubmit={applyFilters}>
            <label className="filter-field search-field">
              <span>البحث في التذاكر</span>
              <div className="search-input-wrap">
                <span className="search-icon">⌕</span>
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="عنوان التذكرة، اسم المستخدم أو رقم الهاتف"
                  maxLength={120}
                />
              </div>
            </label>

            <label className="filter-field">
              <span>حالة التذكرة</span>
              <select
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="ALL">كل الحالات</option>
                <option value="OPEN">مفتوحة</option>
                <option value="IN_PROGRESS">قيد المعالجة</option>
                <option value="WAITING_FOR_USER">بانتظار المستخدم</option>
                <option value="RESOLVED">تم الحل</option>
                <option value="CLOSED">مغلقة</option>
              </select>
            </label>

            <label className="filter-field">
              <span>الأولوية</span>
              <select
                value={priorityFilter}
                onChange={(event) => setPriorityFilter(event.target.value)}
              >
                <option value="ALL">كل الأولويات</option>
                <option value="LOW">منخفضة</option>
                <option value="NORMAL">عادية</option>
                <option value="HIGH">مرتفعة</option>
                <option value="URGENT">عاجلة</option>
              </select>
            </label>

            <div className="filter-actions">
              <button type="submit" className="apply-button">
                تطبيق
              </button>
              <button
                type="button"
                className="reset-button"
                onClick={resetFilters}
              >
                إعادة ضبط
              </button>
            </div>
          </form>
        </section>

        <section className="support-workspace">
          <aside className="ticket-list-panel">
            <div className="panel-heading ticket-list-heading">
              <div>
                <h2>صندوق التذاكر</h2>
                <span>
                  {pagination.total.toLocaleString("ar-LY")} تذكرة
                </span>
              </div>

              <span className="list-counter">
                {tickets.length.toLocaleString("ar-LY")}
              </span>
            </div>

            <div className="ticket-list">
              {loading && tickets.length === 0 ? (
                <div className="panel-state">
                  <span className="loading-spinner" />
                  جارٍ تحميل التذاكر...
                </div>
              ) : tickets.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-icon">✉</div>
                  <strong>لا توجد تذاكر</strong>
                  <span>
                    لا توجد نتائج مطابقة للفلاتر الحالية.
                  </span>
                </div>
              ) : (
                tickets.map((ticket) => {
                  const latestMessage = ticket.messages?.[0];

                  return (
                    <button
                      type="button"
                      key={ticket.id}
                      className={
                        selectedId === ticket.id
                          ? "ticket-card selected"
                          : "ticket-card"
                      }
                      onClick={() => {
                        setSelectedId(ticket.id);
                        setSelected(null);
                        setActionError("");
                      }}
                    >
                      <div className="ticket-card-top">
                        <span className="ticket-category">
                          {categoryLabels[ticket.category] ?? ticket.category}
                        </span>

                        <PriorityBadge priority={ticket.priority} />
                      </div>

                      <strong className="ticket-subject">
                        {ticket.subject}
                      </strong>

                      <div className="ticket-requester">
                        <span className="requester-avatar">
                          {(ticket.requester?.fullName || "؟")
                            .trim()
                            .charAt(0)}
                        </span>

                        <span className="requester-name">
                          {ticket.requester?.fullName || "مستخدم"}
                        </span>

                        <span className="requester-type">
                          {ticket.requesterType === "DRIVER"
                            ? "سائق"
                            : "راكب"}
                        </span>
                      </div>

                      <p className="ticket-preview">
                        {latestMessage?.content || "لا توجد رسائل"}
                      </p>

                      <div className="ticket-card-bottom">
                        <StatusBadge status={ticket.status} />
                        <time>{formatDate(ticket.lastMessageAt)}</time>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="list-pagination">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                السابق
              </button>

              <span>
                صفحة {pagination.page.toLocaleString("ar-LY")} من{" "}
                {Math.max(1, pagination.totalPages).toLocaleString("ar-LY")}
              </span>

              <button
                type="button"
                disabled={
                  loading ||
                  pagination.totalPages === 0 ||
                  page >= pagination.totalPages
                }
                onClick={() =>
                  setPage((current) =>
                    Math.min(pagination.totalPages, current + 1),
                  )
                }
              >
                التالي
              </button>
            </div>
          </aside>

          <section className="conversation-panel">
            {!selectedId ? (
              <div className="conversation-empty">
                <div className="conversation-empty-icon">☏</div>
                <h2>اختر تذكرة للبدء</h2>
                <p>
                  اختر إحدى التذاكر من القائمة لعرض المحادثة والتفاصيل.
                </p>
              </div>
            ) : detailsLoading && !selected ? (
              <div className="panel-state">
                <span className="loading-spinner" />
                جارٍ تحميل المحادثة...
              </div>
            ) : detailsError ? (
              <div className="conversation-empty">
                <div className="empty-icon">!</div>
                <h2>تعذر تحميل التذكرة</h2>
                <p>{detailsError}</p>
                <button type="button" onClick={refreshData}>
                  إعادة المحاولة
                </button>
              </div>
            ) : selected ? (
              <>
                <div className="conversation-header">
                  <div className="conversation-title">
                    <div className="conversation-title-top">
                      <span className="ticket-reference" dir="ltr">
                        #{selected.id}
                      </span>
                      <StatusBadge status={selected.status} />
                    </div>

                    <h2>{selected.subject}</h2>

                    <span className="conversation-subtitle">
                      {selected.requester?.fullName || "مستخدم"} ·{" "}
                      {selected.requesterType === "DRIVER" ? "سائق" : "راكب"}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="details-refresh"
                    onClick={refreshData}
                    title="تحديث المحادثة"
                  >
                    ↻
                  </button>
                </div>

                <div className="conversation-messages">
                  {selected.messages.length === 0 ? (
                    <div className="empty-state">
                      لا توجد رسائل في هذه التذكرة.
                    </div>
                  ) : (
                    selected.messages.map((item) => {
                      const isAdmin = item.authorType === "ADMIN";

                      return (
                        <article
                          key={item.id}
                          className={
                            item.isInternalNote
                              ? "message-row internal-row"
                              : isAdmin
                                ? "message-row admin-row"
                                : "message-row user-row"
                          }
                        >
                          <div
                            className={
                              item.isInternalNote
                                ? "message-bubble internal-bubble"
                                : isAdmin
                                  ? "message-bubble admin-bubble"
                                  : "message-bubble user-bubble"
                            }
                          >
                            <div className="message-meta">
                              <strong>
                                {item.isInternalNote
                                  ? "ملاحظة داخلية"
                                  : isAdmin
                                    ? item.sender?.fullName || "فريق الدعم"
                                    : item.sender?.fullName || "المستخدم"}
                              </strong>

                              <time>{formatDate(item.createdAt)}</time>
                            </div>

                            <p>{item.content}</p>

                            {item.isInternalNote && (
                              <span className="internal-label">
                                مرئية للإدارة فقط
                              </span>
                            )}
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>

                <form className="reply-area" onSubmit={sendMessage}>
                  {selectedIsClosed ? (
                    <div className="closed-notice">
                      هذه التذكرة مغلقة. لا يمكن إرسال رسائل جديدة.
                    </div>
                  ) : (
                    <>
                      {actionError && (
                        <div className="action-error">{actionError}</div>
                      )}

                      <div className="reply-mode">
                        <label
                          className={
                            internalNote
                              ? "internal-toggle active"
                              : "internal-toggle"
                          }
                        >
                          <input
                            type="checkbox"
                            checked={internalNote}
                            onChange={(event) =>
                              setInternalNote(event.target.checked)
                            }
                          />
                          <span className="toggle-mark">
                            {internalNote ? "✓" : ""}
                          </span>
                          ملاحظة داخلية
                        </label>

                        <span>
                          {internalNote
                            ? "لن تظهر هذه الملاحظة للمستخدم"
                            : "سيصل الرد إلى صاحب التذكرة"}
                        </span>
                      </div>

                      <textarea
                        value={message}
                        onChange={(event) => setMessage(event.target.value)}
                        placeholder={
                          internalNote
                            ? "اكتب ملاحظة لفريق الإدارة..."
                            : "اكتب ردك على التذكرة..."
                        }
                        rows={3}
                        maxLength={5000}
                        required
                      />

                      <div className="reply-footer">
                        <span>
                          {message.length.toLocaleString("ar-LY")} / 5000
                        </span>

                        <button
                          type="submit"
                          className="send-button"
                          disabled={sending || !message.trim()}
                        >
                          {sending
                            ? "جارٍ الإرسال..."
                            : internalNote
                              ? "حفظ الملاحظة"
                              : "إرسال الرد"}
                          <span>←</span>
                        </button>
                      </div>
                    </>
                  )}
                </form>
              </>
            ) : (
              <div className="conversation-empty">
                تعذر عرض بيانات التذكرة.
              </div>
            )}
          </section>

          <aside className="ticket-details-panel">
            <div className="panel-heading">
              <div>
                <h2>بيانات التذكرة</h2>
                <span>معلومات صاحب الطلب</span>
              </div>
              <span className="details-heading-icon">i</span>
            </div>

            {!selected ? (
              <div className="details-placeholder">
                اختر تذكرة لعرض بياناتها.
              </div>
            ) : (
              <div className="ticket-details-content">
                <div className="requester-profile">
                  <div className="profile-avatar">
                    {(selected.requester?.fullName || "؟")
                      .trim()
                      .charAt(0)}
                  </div>

                  <strong>
                    {selected.requester?.fullName || "مستخدم"}
                  </strong>

                  <span>
                    {selected.requesterType === "DRIVER"
                      ? "صاحب حساب سائق"
                      : "صاحب حساب راكب"}
                  </span>
                </div>

                <div className="detail-section">
                  <h3>معلومات التواصل</h3>

                  <div className="detail-item">
                    <span>رقم الهاتف</span>
                    <strong dir="ltr">
                      {selected.requester?.phone || "—"}
                    </strong>
                  </div>

                  <div className="detail-item">
                    <span>معرّف المستخدم</span>
                    <strong dir="ltr">{selected.requesterId}</strong>
                  </div>
                </div>

                <div className="detail-section">
                  <h3>تصنيف الطلب</h3>

                  <div className="detail-item">
                    <span>التصنيف</span>
                    <strong>
                      {categoryLabels[selected.category] ?? selected.category}
                    </strong>
                  </div>

                  <div className="detail-item">
                    <span>تاريخ الإنشاء</span>
                    <strong>{formatDate(selected.createdAt)}</strong>
                  </div>

                  <div className="detail-item">
                    <span>آخر نشاط</span>
                    <strong>{formatDate(selected.lastMessageAt)}</strong>
                  </div>
                </div>

                <div className="detail-section">
                  <h3>الرحلة المرتبطة</h3>

                  {selected.ride ? (
                    <>
                      <div className="detail-item">
                        <span>رقم الرحلة</span>
                        <strong dir="ltr">{selected.ride.id}</strong>
                      </div>

                      <div className="detail-item">
                        <span>حالة الرحلة</span>
                        <strong>{selected.ride.status}</strong>
                      </div>

                      {selected.ride.pickupAddress && (
                        <div className="detail-item">
                          <span>نقطة الانطلاق</span>
                          <strong>{selected.ride.pickupAddress}</strong>
                        </div>
                      )}

                      {selected.ride.dropoffAddress && (
                        <div className="detail-item">
                          <span>الوجهة</span>
                          <strong>{selected.ride.dropoffAddress}</strong>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="muted-message">
                      لا توجد رحلة مرتبطة بهذه التذكرة.
                    </p>
                  )}
                </div>

                <div className="detail-section">
                  <h3>إدارة التذكرة</h3>

                  <label className="management-field">
                    <span>الحالة</span>
                    <select
                      value={selected.status}
                      disabled={updating}
                      onChange={(event) =>
                        void updateTicket({ status: event.target.value })
                      }
                    >
                      <option value="OPEN">مفتوحة</option>
                      <option value="IN_PROGRESS">قيد المعالجة</option>
                      <option value="WAITING_FOR_USER">بانتظار المستخدم</option>
                      <option value="RESOLVED">تم الحل</option>
                      <option value="CLOSED">مغلقة</option>
                    </select>
                  </label>

                  <label className="management-field">
                    <span>الأولوية</span>
                    <select
                      value={selected.priority}
                      disabled={updating}
                      onChange={(event) =>
                        void updateTicket({ priority: event.target.value })
                      }
                    >
                      <option value="LOW">منخفضة</option>
                      <option value="NORMAL">عادية</option>
                      <option value="HIGH">مرتفعة</option>
                      <option value="URGENT">عاجلة</option>
                    </select>
                  </label>

                  {updating && (
                    <span className="updating-hint">
                      جارٍ حفظ التغييرات...
                    </span>
                  )}

                  {actionError && (
                    <div className="action-error details-action-error">
                      {actionError}
                    </div>
                  )}
                </div>

                <div className="detail-section">
                  <h3>الموظف المسؤول</h3>

                  <div className="detail-item">
                    <span>المسؤول الحالي</span>
                    <strong>
                      {selected.assignedAdmin?.fullName || "غير معيّن"}
                    </strong>
                  </div>

                  <p className="muted-message">
                    تعيين الموظفين غير متاح حالياً في واجهة النظام؛ لن نعرض
                    قائمة موظفين غير موصولة بمصدر بيانات حقيقي.
                  </p>
                </div>
              </div>
            )}
          </aside>
        </section>
      </main>

      <style jsx>{`
        * {
          box-sizing: border-box;
        }

        .support-shell {
          min-height: 100vh;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
        }

        .support-topbar {
          min-height: 76px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 18px;
          padding: 12px 27px;
          background: #fff;
          border-bottom: 1px solid #e9eeee;
        }

        .topbar-leading,
        .topbar-user {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .menu-toggle {
          width: 43px;
          height: 43px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #e6eded;
          border-radius: 11px;
          background: #fff;
          cursor: pointer;
        }

        .menu-toggle span {
          width: 18px;
          height: 2px;
          border-radius: 3px;
          background: #173448;
        }

        .topbar-brand {
          display: grid;
          gap: 3px;
        }

        .topbar-brand strong {
          color: #173448;
          font-size: 17px;
        }

        .topbar-brand span {
          color: #8a999f;
          font-size: 10px;
        }

        .system-status {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 8px 11px;
          border: 1px solid #dcefe9;
          border-radius: 20px;
          background: #f1faf7;
          color: #16836f;
          font-size: 10px;
        }

        .system-status i {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #20a67e;
          box-shadow: 0 0 0 3px #20a67e20;
        }

        .admin-avatar {
          width: 37px;
          height: 37px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #e7f4f2;
          color: #087f75;
          font-size: 15px;
          font-weight: 700;
        }

        .admin-name {
          display: grid;
          gap: 3px;
        }

        .admin-name strong {
          color: #173448;
          font-size: 11px;
        }

        .admin-name span {
          color: #92a0a5;
          font-size: 10px;
        }

        .support-main {
          width: 100%;
          max-width: 1800px;
          display: flex;
          flex-direction: column;
          gap: 17px;
          margin: 0 auto;
          padding: 24px 25px 30px;
        }

        .page-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
        }

        .eyebrow {
          margin-bottom: 7px;
          color: #0a9285;
          font-size: 9px;
          font-weight: 700;
          letter-spacing: 1.5px;
          direction: ltr;
          text-align: right;
        }

        .page-heading h1 {
          margin: 0;
          color: #173448;
          font-size: 27px;
          font-weight: 700;
        }

        .page-heading p {
          margin: 7px 0 0;
          color: #819198;
          font-size: 12px;
        }

        .refresh-button {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 10px 14px;
          border: 1px solid #dce8e6;
          border-radius: 10px;
          background: #fff;
          color: #087f75;
          font-family: inherit;
          font-size: 11px;
          cursor: pointer;
        }

        .refresh-button:disabled {
          opacity: 0.6;
          cursor: wait;
        }

        .refresh-icon {
          font-size: 18px;
          line-height: 1;
        }

        .spinning {
          display: inline-block;
          animation: spin 1s linear infinite;
        }

        .support-toolbar {
          padding: 15px;
          border: 1px solid #e8eeee;
          border-radius: 14px;
          background: #fff;
          box-shadow: 0 3px 12px #17344805;
        }

        .filters-form {
          display: flex;
          align-items: end;
          flex-wrap: wrap;
          gap: 12px;
        }

        .filter-field {
          min-width: 155px;
          display: flex;
          flex: 1 1 160px;
          flex-direction: column;
          gap: 7px;
        }

        .filter-field > span {
          color: #6f8188;
          font-size: 10px;
          font-weight: 600;
        }

        .search-field {
          min-width: 230px;
          flex: 2 1 300px;
        }

        .search-input-wrap {
          height: 40px;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 0 11px;
          border: 1px solid #e6eded;
          border-radius: 9px;
          background: #fbfcfc;
        }

        .search-icon {
          color: #91a2a7;
          font-size: 22px;
          line-height: 1;
        }

        .search-input-wrap input {
          width: 100%;
          min-width: 0;
          border: 0;
          outline: 0;
          background: transparent;
          color: #173448;
          font-family: inherit;
          font-size: 11px;
        }

        .filter-field select,
        .management-field select {
          width: 100%;
          height: 40px;
          padding: 0 10px;
          border: 1px solid #e6eded;
          border-radius: 9px;
          outline: 0;
          background: #fbfcfc;
          color: #405967;
          font-family: inherit;
          font-size: 11px;
        }

        .filter-actions {
          display: flex;
          gap: 7px;
        }

        .filter-actions button {
          height: 40px;
          padding: 0 15px;
          border-radius: 9px;
          font-family: inherit;
          font-size: 11px;
          cursor: pointer;
        }

        .apply-button {
          border: 1px solid #087f75;
          background: #087f75;
          color: #fff;
        }

        .reset-button {
          border: 1px solid #e3eaea;
          background: #fff;
          color: #71838b;
        }

        .support-workspace {
          min-height: 660px;
          display: grid;
          grid-template-columns: minmax(260px, 0.88fr) minmax(360px, 1.65fr) minmax(245px, 0.82fr);
          gap: 13px;
          align-items: stretch;
        }

        .ticket-list-panel,
        .conversation-panel,
        .ticket-details-panel {
          min-width: 0;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          border: 1px solid #e7eeee;
          border-radius: 14px;
          background: #fff;
          box-shadow: 0 3px 14px #17344805;
        }

        .panel-heading {
          min-height: 67px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 13px 15px;
          border-bottom: 1px solid #edf1f1;
        }

        .panel-heading h2 {
          margin: 0;
          color: #173448;
          font-size: 13px;
          font-weight: 700;
        }

        .panel-heading > div > span {
          display: block;
          margin-top: 5px;
          color: #91a0a5;
          font-size: 10px;
        }

        .list-counter {
          min-width: 28px;
          height: 27px;
          display: grid;
          place-items: center;
          padding: 0 7px;
          border-radius: 8px;
          background: #eaf6f4;
          color: #087f75;
          font-size: 11px;
          font-weight: 700;
        }

        .ticket-list {
          min-height: 0;
          flex: 1;
          overflow-y: auto;
        }

        .ticket-card {
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 14px;
          border: 0;
          border-bottom: 1px solid #edf1f1;
          border-right: 3px solid transparent;
          background: #fff;
          color: inherit;
          text-align: right;
          font-family: inherit;
          cursor: pointer;
          transition: background 0.15s ease;
        }

        .ticket-card:hover {
          background: #f8fbfa;
        }

        .ticket-card.selected {
          border-right-color: #0a9385;
          background: #f0f8f6;
        }

        .ticket-card-top,
        .ticket-card-bottom {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 7px;
        }

        .ticket-category {
          color: #819198;
          font-size: 10px;
        }

        .priority-badge {
          display: inline-flex;
          align-items: center;
          padding: 4px 7px;
          border-radius: 6px;
          font-size: 9px;
          white-space: nowrap;
        }

        .priority-low {
          background: #f0f3f4;
          color: #687a82;
        }

        .priority-normal {
          background: #eaf3f8;
          color: #3b728e;
        }

        .priority-high {
          background: #fff1df;
          color: #a96718;
        }

        .priority-urgent {
          background: #ffebea;
          color: #b33d36;
        }

        .ticket-subject {
          overflow: hidden;
          color: #243f4e;
          font-size: 12px;
          font-weight: 700;
          line-height: 1.7;
          text-overflow: ellipsis;
        }

        .ticket-requester {
          display: flex;
          align-items: center;
          gap: 7px;
          min-width: 0;
        }

        .requester-avatar {
          width: 25px;
          height: 25px;
          flex: 0 0 25px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #edf4f4;
          color: #47716e;
          font-size: 10px;
        }

        .requester-name {
          overflow: hidden;
          color: #647780;
          font-size: 10px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .requester-type {
          margin-right: auto;
          color: #9aa8ad;
          font-size: 9px;
          white-space: nowrap;
        }

        .ticket-preview {
          display: -webkit-box;
          overflow: hidden;
          margin: 0;
          color: #87969c;
          font-size: 10px;
          line-height: 1.7;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
        }

        .status-badge {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          padding: 5px 8px;
          border-radius: 6px;
          font-size: 9px;
          white-space: nowrap;
        }

        .status-open {
          background: #e9f5f2;
          color: #087f75;
        }

        .status-progress {
          background: #eaf1fb;
          color: #416eaa;
        }

        .status-waiting {
          background: #fff4e4;
          color: #a86b1c;
        }

        .status-resolved {
          background: #eaf5e9;
          color: #477b40;
        }

        .status-closed {
          background: #eff1f2;
          color: #738188;
        }

        .ticket-card-bottom time {
          color: #9aa7ac;
          font-size: 9px;
          white-space: nowrap;
        }

        .list-pagination {
          min-height: 54px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding: 9px 10px;
          border-top: 1px solid #edf1f1;
        }

        .list-pagination button {
          padding: 6px 9px;
          border: 1px solid #e5eceb;
          border-radius: 7px;
          background: #fff;
          color: #526b75;
          font-family: inherit;
          font-size: 9px;
          cursor: pointer;
        }

        .list-pagination button:disabled {
          opacity: 0.4;
          cursor: not-allowed;
        }

        .list-pagination span {
          color: #8c9ba0;
          font-size: 9px;
          white-space: nowrap;
        }

        .conversation-panel {
          min-height: 660px;
        }

        .conversation-header {
          min-height: 83px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 14px 17px;
          border-bottom: 1px solid #edf1f1;
        }

        .conversation-title {
          min-width: 0;
          display: grid;
          gap: 5px;
        }

        .conversation-title-top {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .ticket-reference {
          color: #84969c;
          font-size: 9px;
        }

        .conversation-title h2 {
          overflow: hidden;
          margin: 0;
          color: #173448;
          font-size: 15px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .conversation-subtitle {
          color: #87969c;
          font-size: 10px;
        }

        .details-refresh {
          width: 34px;
          height: 34px;
          flex: 0 0 34px;
          border: 1px solid #e6eded;
          border-radius: 9px;
          background: #fff;
          color: #087f75;
          font-size: 20px;
          cursor: pointer;
        }

        .conversation-messages {
          min-height: 300px;
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 14px;
          overflow-y: auto;
          padding: 18px;
          background:
            radial-gradient(circle at 20% 20%, #e9f4f215 0, transparent 35%),
            #fbfcfc;
        }

        .message-row {
          width: 100%;
          display: flex;
        }

        .user-row {
          justify-content: flex-start;
        }

        .admin-row {
          justify-content: flex-end;
        }

        .internal-row {
          justify-content: center;
        }

        .message-bubble {
          width: fit-content;
          max-width: min(82%, 560px);
          padding: 11px 13px;
          border: 1px solid #e9eeee;
          border-radius: 12px;
          background: #fff;
          box-shadow: 0 2px 7px #17344805;
        }

        .user-bubble {
          border-top-right-radius: 3px;
        }

        .admin-bubble {
          border-color: #d8eeea;
          border-top-left-radius: 3px;
          background: #eaf6f4;
        }

        .internal-bubble {
          width: min(90%, 560px);
          border: 1px dashed #e7c98d;
          background: #fff8e9;
        }

        .message-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 9px;
          margin-bottom: 8px;
        }

        .message-meta strong {
          color: #3b5662;
          font-size: 10px;
        }

        .message-meta time {
          color: #97a4a9;
          font-size: 9px;
        }

        .message-bubble p {
          margin: 0;
          color: #405963;
          font-size: 11px;
          line-height: 1.9;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }

        .internal-label {
          display: inline-block;
          margin-top: 8px;
          color: #a8782e;
          font-size: 9px;
        }

        .reply-area {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 13px 15px;
          border-top: 1px solid #edf1f1;
          background: #fff;
        }

        .reply-mode {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
        }

        .reply-mode > span {
          color: #94a2a7;
          font-size: 9px;
        }

        .internal-toggle {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: #637780;
          font-size: 10px;
          cursor: pointer;
        }

        .internal-toggle input {
          position: absolute;
          width: 1px;
          height: 1px;
          opacity: 0;
        }

        .toggle-mark {
          width: 17px;
          height: 17px;
          display: grid;
          place-items: center;
          border: 1px solid #d7e1df;
          border-radius: 5px;
          background: #fff;
          color: #fff;
          font-size: 10px;
        }

        .internal-toggle.active {
          color: #a16b1e;
        }

        .internal-toggle.active .toggle-mark {
          border-color: #bd8737;
          background: #bd8737;
        }

        .reply-area textarea {
          width: 100%;
          min-height: 76px;
          resize: vertical;
          padding: 11px 12px;
          border: 1px solid #e5eceb;
          border-radius: 9px;
          outline: none;
          background: #fbfcfc;
          color: #173448;
          font-family: inherit;
          font-size: 11px;
          line-height: 1.8;
        }

        .reply-area textarea:focus,
        .search-input-wrap:focus-within,
        .filter-field select:focus,
        .management-field select:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea39412;
        }

        .reply-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
        }

        .reply-footer > span {
          color: #9aa7ac;
          font-size: 9px;
        }

        .send-button {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 9px 15px;
          border: 0;
          border-radius: 8px;
          background: #087f75;
          color: #fff;
          font-family: inherit;
          font-size: 10px;
          cursor: pointer;
        }

        .send-button:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }

        .send-button span {
          font-size: 15px;
        }

        .closed-notice {
          padding: 13px;
          border: 1px solid #e7eaea;
          border-radius: 9px;
          background: #f5f7f7;
          color: #74838a;
          font-size: 11px;
          text-align: center;
        }

        .ticket-details-panel {
          max-height: 850px;
        }

        .details-heading-icon {
          width: 26px;
          height: 26px;
          display: grid;
          place-items: center;
          border-radius: 50%;
          background: #edf5f4;
          color: #087f75;
          font-size: 12px;
          font-weight: 700;
        }

        .ticket-details-content {
          min-height: 0;
          overflow-y: auto;
          padding: 15px;
        }

        .requester-profile {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          padding: 13px 8px 18px;
          border-bottom: 1px solid #edf1f1;
        }

        .profile-avatar {
          width: 54px;
          height: 54px;
          display: grid;
          place-items: center;
          margin-bottom: 4px;
          border: 4px solid #edf7f5;
          border-radius: 50%;
          background: #dcefeb;
          color: #087f75;
          font-size: 20px;
          font-weight: 700;
        }

        .requester-profile strong {
          color: #244452;
          font-size: 13px;
        }

        .requester-profile > span {
          color: #91a0a5;
          font-size: 10px;
        }

        .detail-section {
          display: flex;
          flex-direction: column;
          gap: 10px;
          padding: 17px 0;
          border-bottom: 1px solid #edf1f1;
        }

        .detail-section:last-child {
          border-bottom: 0;
        }

        .detail-section h3 {
          margin: 0 0 2px;
          color: #254451;
          font-size: 11px;
        }

        .detail-item {
          display: flex;
          flex-direction: column;
          gap: 5px;
          padding: 9px 10px;
          border-radius: 8px;
          background: #f7f9f9;
        }

        .detail-item span {
          color: #91a0a5;
          font-size: 9px;
        }

        .detail-item strong {
          color: #435d68;
          font-size: 10px;
          line-height: 1.7;
          overflow-wrap: anywhere;
        }

        .management-field {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .management-field > span {
          color: #83939a;
          font-size: 10px;
        }

        .management-field select {
          height: 37px;
          background: #fff;
          font-size: 10px;
        }

        .management-field select:disabled {
          opacity: 0.6;
        }

        .updating-hint {
          color: #0a9285;
          font-size: 9px;
        }

        .muted-message {
          margin: 0;
          color: #91a0a5;
          font-size: 10px;
          line-height: 1.8;
        }

        .details-placeholder {
          display: grid;
          flex: 1;
          place-items: center;
          padding: 20px;
          color: #91a0a5;
          font-size: 11px;
          text-align: center;
        }

        .panel-state,
        .empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          min-height: 180px;
          padding: 20px;
          color: #89999f;
          font-size: 11px;
          text-align: center;
        }

        .empty-state strong {
          color: #405965;
          font-size: 12px;
        }

        .empty-state span {
          max-width: 230px;
          line-height: 1.8;
        }

        .empty-icon,
        .conversation-empty-icon {
          width: 42px;
          height: 42px;
          display: grid;
          place-items: center;
          border-radius: 13px;
          background: #eef6f5;
          color: #0a8d80;
          font-size: 19px;
        }

        .conversation-empty {
          display: flex;
          flex: 1;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          padding: 25px;
          text-align: center;
        }

        .conversation-empty h2 {
          margin: 5px 0 0;
          color: #304f5d;
          font-size: 15px;
        }

        .conversation-empty p {
          max-width: 300px;
          margin: 0;
          color: #91a0a5;
          font-size: 11px;
          line-height: 1.9;
        }

        .conversation-empty button {
          padding: 8px 13px;
          border: 1px solid #d9e9e6;
          border-radius: 8px;
          background: #fff;
          color: #087f75;
          font-family: inherit;
          font-size: 10px;
          cursor: pointer;
        }

        .loading-spinner {
          width: 23px;
          height: 23px;
          border: 2px solid #dcebe8;
          border-top-color: #0a9285;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        .error-panel,
        .action-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          padding: 11px 13px;
          border: 1px solid #f0d1ce;
          border-radius: 9px;
          background: #fff2f0;
          color: #a33b32;
          font-size: 11px;
        }

        .error-panel button {
          padding: 6px 9px;
          border: 1px solid #e8c7c3;
          border-radius: 7px;
          background: #fff;
          color: #a33b32;
          font-family: inherit;
          font-size: 10px;
          cursor: pointer;
        }

        .action-error {
          justify-content: flex-start;
          font-size: 10px;
        }

        .details-action-error {
          line-height: 1.7;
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

        .sidebar-navigation {
          flex: 1;
        }

        .navigation-section {
          margin-bottom: 11px;
        }

        .navigation-heading {
          padding: 10px 12px 6px;
          color: #8fb3b8;
          font-size: 11px;
        }

        .navigation-link {
          display: block;
          margin: 2px 0;
          padding: 10px 12px;
          border-radius: 9px;
          color: #fff;
          text-decoration: none;
          font-size: 13px;
          transition: background 0.15s ease;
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

        .logout-button:disabled {
          opacity: 0.6;
          cursor: wait;
        }

        .support-center {
          min-height: 100vh;
          display: grid;
          place-items: center;
          padding: 20px;
          background: #f3f7f7;
          color: #173448;
          font-family: "IBM Plex Sans Arabic", Arial, sans-serif;
          text-align: center;
        }

        button:focus-visible,
        a:focus-visible,
        input:focus-visible,
        select:focus-visible,
        textarea:focus-visible {
          outline: 2px solid #0ea394;
          outline-offset: 2px;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        @media (max-width: 1250px) {
          .support-workspace {
            grid-template-columns: minmax(250px, 0.85fr) minmax(340px, 1.4fr);
          }

          .ticket-details-panel {
            grid-column: 1 / -1;
            max-height: none;
          }

          .ticket-details-content {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            align-items: start;
            gap: 0 18px;
          }

          .requester-profile {
            grid-row: span 2;
          }
        }

        @media (max-width: 850px) {
          .support-workspace {
            grid-template-columns: minmax(0, 1fr);
          }

          .ticket-list-panel {
            min-height: 390px;
          }

          .conversation-panel {
            min-height: 650px;
          }

          .ticket-details-panel {
            grid-column: auto;
          }

          .ticket-details-content {
            display: block;
          }
        }

        @media (max-width: 600px) {
          .support-topbar {
            min-height: 68px;
            padding: 10px 12px;
          }

          .topbar-leading,
          .topbar-user {
            gap: 8px;
          }

          .topbar-brand span {
            display: none;
          }

          .topbar-brand strong {
            font-size: 14px;
          }

          .system-status {
            padding: 6px 8px;
            font-size: 9px;
          }

          .admin-name {
            display: none;
          }

          .support-main {
            gap: 13px;
            padding: 16px 11px 22px;
          }

          .page-heading {
            align-items: flex-start;
          }

          .page-heading h1 {
            font-size: 21px;
          }

          .page-heading p {
            max-width: 240px;
            font-size: 10px;
            line-height: 1.8;
          }

          .refresh-button {
            padding: 9px;
            font-size: 0;
          }

          .refresh-icon {
            font-size: 19px;
          }

          .support-toolbar {
            padding: 11px;
          }

          .filter-field,
          .search-field {
            min-width: 100%;
            flex-basis: 100%;
          }

          .filter-actions {
            width: 100%;
          }

          .filter-actions button {
            flex: 1;
          }

          .conversation-panel {
            min-height: 620px;
          }

          .conversation-messages {
            padding: 12px;
          }

          .message-bubble {
            max-width: 92%;
          }

          .ticket-details-content {
            padding: 12px;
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
