"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  companyAccountApi,
  type CompanyAccountOverview,
  type CompanyAccountPendingCommission,
  type CompanyAccountTransaction,
  type CompanyAccountTransactionType,
} from "@/lib/company-account";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

type OperationKind = "EXPENSE" | "ADJUSTMENT_CREDIT" | "ADJUSTMENT_DEBIT";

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

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormat = new Intl.NumberFormat("ar-LY");

function money(value: string | number): string {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `${currencyFormat.format(amount)} د.ل`
    : "—";
}

function number(value: number): string {
  return numberFormat.format(value);
}

function date(value: string | null | undefined): string {
  if (!value) return "—";

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(parsed);
}

function transactionLabel(type: CompanyAccountTransactionType): string {
  const labels: Record<CompanyAccountTransactionType, string> = {
    COMMISSION_COLLECTION: "تحصيل عمولة",
    EXPENSE: "مصروف",
    ADJUSTMENT_CREDIT: "تسوية دائنة",
    ADJUSTMENT_DEBIT: "تسوية مدينة",
  };

  return labels[type];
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

function createIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  return `finance-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}`;
}

export default function FinancePage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [overview, setOverview] =
    useState<CompanyAccountOverview | null>(null);

  const [commissions, setCommissions] =
    useState<CompanyAccountPendingCommission[]>([]);

  const [transactions, setTransactions] =
    useState<CompanyAccountTransaction[]>([]);

  const [pendingTotal, setPendingTotal] = useState("0");
  const [pendingCount, setPendingCount] = useState(0);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [commissionPage, setCommissionPage] = useState(1);
  const [commissionPages, setCommissionPages] = useState(0);
  const [transactionPage, setTransactionPage] = useState(1);
  const [transactionPages, setTransactionPages] = useState(0);

  const [operationKind, setOperationKind] =
    useState<OperationKind>("EXPENSE");

  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");

  const [operationOpen, setOperationOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [collectingId, setCollectingId] = useState("");

  const loadData = useCallback(async () => {
    setRefreshing(true);
    setError("");

    try {
      const query = {
        page: commissionPage,
        limit: 10,
        ...(search ? { search } : {}),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      };

      const transactionQuery = {
        page: transactionPage,
        limit: 10,
        ...(search ? { search } : {}),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      };

      const [
        overviewData,
        pendingData,
        transactionData,
      ] = await Promise.all([
        companyAccountApi.getOverview(),
        companyAccountApi.listPendingCommissions(query),
        companyAccountApi.listTransactions(transactionQuery),
      ]);

      setOverview(overviewData);
      setCommissions(pendingData.items);
      setPendingTotal(pendingData.totals.pendingAmount);
      setPendingCount(pendingData.totals.pendingCount);
      setCommissionPages(pendingData.pagination.totalPages);

      setTransactions(transactionData.items);
      setTransactionPages(transactionData.pagination.totalPages);
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تحميل بيانات حساب إدارة مشوار.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    commissionPage,
    transactionPage,
    search,
    dateFrom,
    dateTo,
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

    const timer = window.setTimeout(() => {
      void loadData();
    }, 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [user, loadData]);

  useEffect(() => {
    if (!menuOpen && !operationOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setOperationOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, operationOpen]);

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setError("تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.");
      return;
    }

    setError("");
    setSearch(searchInput.trim());
    setCommissionPage(1);
    setTransactionPage(1);
  }

  function resetFilters() {
    setSearchInput("");
    setSearch("");
    setDateFrom("");
    setDateTo("");
    setCommissionPage(1);
    setTransactionPage(1);
    setError("");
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

  function openOperation(kind: OperationKind) {
    setOperationKind(kind);
    setAmount("");
    setNote("");
    setReference("");
    setError("");
    setNotice("");
    setOperationOpen(true);
  }

  async function submitOperation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const numericAmount = Number(amount);

    if (
      !Number.isFinite(numericAmount) ||
      numericAmount <= 0 ||
      numericAmount > 1000000
    ) {
      setError("أدخل مبلغاً صحيحاً أكبر من صفر ولا يتجاوز مليون دينار.");
      return;
    }

    if (note.trim().length < 3) {
      setError("سبب العملية مطلوب، ويجب ألا يقل عن ثلاثة أحرف.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");

    const input = {
      amount: amount.trim(),
      note: note.trim(),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      idempotencyKey: createIdempotencyKey(),
    };

    try {
      if (operationKind === "EXPENSE") {
        await companyAccountApi.createExpense(input);
      } else if (operationKind === "ADJUSTMENT_CREDIT") {
        await companyAccountApi.createAdjustmentCredit(input);
      } else {
        await companyAccountApi.createAdjustmentDebit(input);
      }

      setOperationOpen(false);
      setNotice("تم تسجيل العملية المالية بنجاح.");
      setLoading(true);
      await loadData();
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تسجيل العملية المالية.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function collectCommission(item: CompanyAccountPendingCommission) {
    const confirmed = window.confirm(
      `تأكيد تسجيل تحصيل عمولة السائق ${item.driver.fullName || item.driver.phone} بقيمة ${money(item.amount)}؟`,
    );

    if (!confirmed) return;

    setCollectingId(item.ledgerId);
    setError("");
    setNotice("");

    try {
      await companyAccountApi.collectCommission(
        item.ledgerId,
        {
          amount: item.amount,
          note: `تحصيل عمولة الرحلة ${item.rideId || item.ledgerId}`,
          reference: item.rideId || item.ledgerId,
          idempotencyKey: createIdempotencyKey(),
        },
      );

      setNotice("تم تسجيل تحصيل العمولة في حساب إدارة مشوار.");
      setLoading(true);
      await loadData();
    } catch (exception) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تسجيل تحصيل العمولة.",
      );
    } finally {
      setCollectingId("");
    }
  }

  if (checking) {
    return (
      <main className="finance-center">
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main className="finance-center">
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  return (
    <div className="finance-shell" dir="rtl">
      <button
        type="button"
        className={`finance-backdrop ${menuOpen ? "visible" : ""}`}
        aria-label="إغلاق القائمة"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <aside
        id="finance-navigation"
        className={`finance-sidebar ${menuOpen ? "sidebar-open" : ""}`}
        aria-hidden={!menuOpen}
      >
        <div className="finance-sidebar-header">
          <a
            href="/dashboard"
            className="finance-brand"
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => setMenuOpen(false)}
          >
            <span className="finance-brand-mark">م</span>
            <span>مشوار</span>
          </a>

          <button
            type="button"
            className="finance-sidebar-close"
            aria-label="إغلاق القائمة"
            onClick={() => setMenuOpen(false)}
            tabIndex={menuOpen ? 0 : -1}
          >
            ×
          </button>
        </div>

        <nav className="finance-navigation">
          {navigation.map((section) => (
            <div className="finance-nav-section" key={section.title}>
              <div className="finance-nav-heading">{section.title}</div>

              {section.items.map((item) => {
                const active = item.href === "/finance";

                return (
                  <a
                    key={item.href}
                    href={item.href}
                    className={
                      active
                        ? "finance-nav-link active"
                        : "finance-nav-link"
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

      <main className="finance-main">
        <header className="finance-topbar">
          <div className="finance-topbar-leading">
            <button
              type="button"
              className="finance-menu-toggle"
              aria-label={menuOpen ? "إغلاق القائمة" : "فتح القائمة"}
              aria-expanded={menuOpen}
              aria-controls="finance-navigation"
              onClick={() => setMenuOpen((current) => !current)}
            >
              <span />
              <span />
              <span />
            </button>

            <div className="finance-topbar-brand">
              <span className="finance-brand-mark">م</span>
              <span>مشوار</span>
            </div>

            <div className="finance-topbar-label">
              الإدارة المالية
            </div>
          </div>

          <div className="finance-topbar-user">
            <span className={`finance-system-status ${overview ? "connected" : ""}`}>
              {overview ? "النظام يعمل" : "جاري الاتصال"}
            </span>

            <span className="finance-avatar">م</span>

            <span className="finance-admin-name">
              {user.fullName || user.phone}
            </span>

            <button
              type="button"
              className="finance-logout"
              onClick={logout}
              disabled={loggingOut}
            >
              {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        </header>

        <section className="finance-heading">
          <div>
            <div className="finance-eyebrow">MISHWAR / FINANCIAL CONTROL</div>
            <h1>حساب إدارة مشوار</h1>
            <p>
              متابعة الإيرادات المحصلة والمصروفات والتسويات المالية
              في حساب الشركة المستقل.
            </p>
          </div>

          <button
            type="button"
            className="finance-refresh"
            onClick={() => {
              setLoading(true);
              void loadData();
            }}
            disabled={refreshing}
          >
            {refreshing ? "جارٍ التحديث..." : "تحديث البيانات"}
          </button>
        </section>

        {error && (
          <div className="finance-alert finance-alert-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")}>
              إغلاق
            </button>
          </div>
        )}

        {notice && (
          <div className="finance-alert finance-alert-success" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")}>
              إغلاق
            </button>
          </div>
        )}

        {loading && !overview && (
          <div className="finance-loading">
            جارٍ تحميل الحساب المالي...
          </div>
        )}

        {overview && (
          <>
            <section className="finance-account-card">
              <div className="finance-account-top">
                <div>
                  <span className="finance-account-kicker">
                    COMPANY ACCOUNT
                  </span>
                  <h2>{overview.account.name}</h2>
                  <p>الحساب المالي المستقل لمنصة مشوار</p>
                </div>

                <div className="finance-account-symbol">د.ل</div>
              </div>

              <div className="finance-balance-label">
                الرصيد الحالي لحساب الإدارة
              </div>

              <div className="finance-balance">
                {money(overview.account.currentBalance)}
              </div>

              <div className="finance-account-bottom">
                <span>العملة: الدينار الليبي</span>
                <span>آخر تحديث: {date(overview.account.updatedAt)}</span>
              </div>
            </section>

            <section className="finance-stats">
              <article className="finance-stat">
                <div className="finance-stat-icon">↙</div>
                <div className="finance-stat-label">العمولات المحصلة</div>
                <div className="finance-stat-value">
                  {money(overview.totals.commissionCollections.amount)}
                </div>
                <div className="finance-stat-note">
                  {number(overview.totals.commissionCollections.count)} عملية تحصيل
                </div>
              </article>

              <article className="finance-stat">
                <div className="finance-stat-icon expense">−</div>
                <div className="finance-stat-label">إجمالي المصروفات</div>
                <div className="finance-stat-value">
                  {money(overview.totals.expenses.amount)}
                </div>
                <div className="finance-stat-note">
                  {number(overview.totals.expenses.count)} عملية مصروف
                </div>
              </article>

              <article className="finance-stat">
                <div className="finance-stat-icon credit">+</div>
                <div className="finance-stat-label">التسويات الدائنة</div>
                <div className="finance-stat-value">
                  {money(overview.totals.adjustmentCredits)}
                </div>
                <div className="finance-stat-note">
                  مبالغ أضيفت للحساب
                </div>
              </article>

              <article className="finance-stat">
                <div className="finance-stat-icon debit">−</div>
                <div className="finance-stat-label">التسويات المدينة</div>
                <div className="finance-stat-value">
                  {money(overview.totals.adjustmentDebits)}
                </div>
                <div className="finance-stat-note">
                  مبالغ خصمت من الحساب
                </div>
              </article>
            </section>

            <section className="finance-actions">
              <div>
                <h2>العمليات المالية</h2>
                <p>كل عملية تسجل في حساب الإدارة وسجل التدقيق.</p>
              </div>

              <div className="finance-action-buttons">
                <button
                  type="button"
                  className="finance-action-button expense-button"
                  onClick={() => openOperation("EXPENSE")}
                >
                  تسجيل مصروف
                </button>

                <button
                  type="button"
                  className="finance-action-button credit-button"
                  onClick={() => openOperation("ADJUSTMENT_CREDIT")}
                >
                  تسوية دائنة
                </button>

                <button
                  type="button"
                  className="finance-action-button debit-button"
                  onClick={() => openOperation("ADJUSTMENT_DEBIT")}
                >
                  تسوية مدينة
                </button>
              </div>
            </section>

            <section className="finance-panel">
              <div className="finance-panel-heading">
                <div>
                  <span className="finance-section-kicker">
                    PENDING COMMISSIONS
                  </span>
                  <h2>العمولات غير المحصلة</h2>
                  <p>
                    عمولات سجلت على السائقين ولم تسجل بعد كتحصيل في حساب الشركة.
                  </p>
                </div>

                <div className="finance-pending-summary">
                  <span>المبلغ المعلق</span>
                  <strong>{money(pendingTotal)}</strong>
                  <small>{number(pendingCount)} عمولة</small>
                </div>
              </div>

              <div className="finance-table-wrap">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th>السائق</th>
                      <th>رقم الهاتف</th>
                      <th>الرحلة</th>
                      <th>مبلغ العمولة</th>
                      <th>تاريخ التسجيل</th>
                      <th>الحالة</th>
                      <th>الإجراء</th>
                    </tr>
                  </thead>

                  <tbody>
                    {commissions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="finance-empty">
                          لا توجد عمولات غير محصلة ضمن نتائج البحث.
                        </td>
                      </tr>
                    ) : (
                      commissions.map((item) => (
                        <tr key={item.ledgerId}>
                          <td className="finance-primary-cell">
                            {item.driver.fullName || "بدون اسم"}
                          </td>
                          <td dir="ltr">{item.driver.phone}</td>
                          <td>{item.rideId || "—"}</td>
                          <td className="finance-money-cell">
                            {money(item.amount)}
                          </td>
                          <td>{date(item.createdAt)}</td>
                          <td>
                            <span className="finance-status pending">
                              غير محصلة
                            </span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="finance-collect-button"
                              disabled={collectingId === item.ledgerId}
                              onClick={() => void collectCommission(item)}
                            >
                              {collectingId === item.ledgerId
                                ? "جارٍ التسجيل..."
                                : "تسجيل التحصيل"}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="finance-pagination">
                <span>
                  الصفحة {number(commissionPage)} من{" "}
                  {number(Math.max(commissionPages, 1))}
                </span>

                <div>
                  <button
                    type="button"
                    disabled={commissionPage <= 1}
                    onClick={() => setCommissionPage((page) => page - 1)}
                  >
                    السابق
                  </button>

                  <button
                    type="button"
                    disabled={
                      commissionPages === 0 ||
                      commissionPage >= commissionPages
                    }
                    onClick={() => setCommissionPage((page) => page + 1)}
                  >
                    التالي
                  </button>
                </div>
              </div>
            </section>

            <section className="finance-panel">
              <div className="finance-panel-heading">
                <div>
                  <span className="finance-section-kicker">
                    ACCOUNT STATEMENT
                  </span>
                  <h2>كشف حساب إدارة مشوار</h2>
                  <p>
                    سجل التحصيلات والمصروفات والتسويات المسجلة على حساب الشركة.
                  </p>
                </div>

                <div className="finance-transaction-count">
                  {number(overview.totals.transactionCount)} حركة مسجلة
                </div>
              </div>

              <form className="finance-filters" onSubmit={applyFilters}>
                <div>
                  <label htmlFor="finance-search">بحث</label>
                  <input
                    id="finance-search"
                    type="search"
                    maxLength={120}
                    placeholder="بحث في المرجع أو وصف العملية"
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="finance-from">من تاريخ</label>
                  <input
                    id="finance-from"
                    type="date"
                    value={dateFrom}
                    onChange={(event) => setDateFrom(event.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="finance-to">إلى تاريخ</label>
                  <input
                    id="finance-to"
                    type="date"
                    value={dateTo}
                    onChange={(event) => setDateTo(event.target.value)}
                  />
                </div>

                <div className="finance-filter-buttons">
                  <button type="submit">بحث</button>
                  <button type="button" onClick={resetFilters}>
                    إعادة ضبط
                  </button>
                </div>
              </form>

              <div className="finance-table-wrap">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th>نوع الحركة</th>
                      <th>المبلغ</th>
                      <th>الرصيد بعد العملية</th>
                      <th>المرجع</th>
                      <th>التفاصيل</th>
                      <th>تاريخ العملية</th>
                    </tr>
                  </thead>

                  <tbody>
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="finance-empty">
                          لا توجد حركات مالية مسجلة حتى الآن.
                        </td>
                      </tr>
                    ) : (
                      transactions.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <span
                              className={`finance-type type-${item.type.toLowerCase()}`}
                            >
                              {transactionLabel(item.type)}
                            </span>
                          </td>
                          <td className="finance-money-cell">
                            {money(item.amount)}
                          </td>
                          <td>{money(item.balanceAfter)}</td>
                          <td>{item.reference || "—"}</td>
                          <td>
                            <div className="finance-note">
                              {item.note || "—"}
                            </div>
                            {item.commission && (
                              <small className="finance-related">
                                {item.commission.driver.fullName ||
                                  item.commission.driver.phone}
                                {item.commission.rideId
                                  ? ` · رحلة ${item.commission.rideId}`
                                  : ""}
                              </small>
                            )}
                          </td>
                          <td>{date(item.createdAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="finance-pagination">
                <span>
                  الصفحة {number(transactionPage)} من{" "}
                  {number(Math.max(transactionPages, 1))}
                </span>

                <div>
                  <button
                    type="button"
                    disabled={transactionPage <= 1}
                    onClick={() => setTransactionPage((page) => page - 1)}
                  >
                    السابق
                  </button>

                  <button
                    type="button"
                    disabled={
                      transactionPages === 0 ||
                      transactionPage >= transactionPages
                    }
                    onClick={() => setTransactionPage((page) => page + 1)}
                  >
                    التالي
                  </button>
                </div>
              </div>
            </section>

            <footer className="finance-footer">
              MISHWAR · FINANCIAL MANAGEMENT · LYD
            </footer>
          </>
        )}

        {operationOpen && (
          <div
            className="finance-modal-backdrop"
            role="presentation"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !saving) {
                setOperationOpen(false);
              }
            }}
          >
            <section
              className="finance-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="finance-modal-title"
            >
              <div className="finance-modal-heading">
                <div>
                  <span className="finance-section-kicker">
                    COMPANY ACCOUNT OPERATION
                  </span>
                  <h2 id="finance-modal-title">
                    {operationKind === "EXPENSE"
                      ? "تسجيل مصروف جديد"
                      : operationKind === "ADJUSTMENT_CREDIT"
                        ? "تسجيل تسوية دائنة"
                        : "تسجيل تسوية مدينة"}
                  </h2>
                </div>

                <button
                  type="button"
                  className="finance-modal-close"
                  aria-label="إغلاق"
                  disabled={saving}
                  onClick={() => setOperationOpen(false)}
                >
                  ×
                </button>
              </div>

              <form className="finance-operation-form" onSubmit={submitOperation}>
                <div>
                  <label htmlFor="finance-amount">المبلغ بالدينار الليبي</label>
                  <input
                    id="finance-amount"
                    type="number"
                    min="0.01"
                    max="1000000"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="0.00"
                  />
                </div>

                <div>
                  <label htmlFor="finance-note">سبب العملية</label>
                  <textarea
                    id="finance-note"
                    required
                    minLength={3}
                    maxLength={500}
                    rows={3}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="اكتب وصفاً واضحاً للعملية..."
                  />
                </div>

                <div>
                  <label htmlFor="finance-reference">المرجع (اختياري)</label>
                  <input
                    id="finance-reference"
                    type="text"
                    maxLength={120}
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="رقم مستند أو مرجع العملية"
                  />
                </div>

                <div className="finance-modal-actions">
                  <button
                    type="button"
                    className="finance-cancel-button"
                    disabled={saving}
                    onClick={() => setOperationOpen(false)}
                  >
                    إلغاء
                  </button>

                  <button
                    type="submit"
                    className="finance-submit-button"
                    disabled={saving}
                  >
                    {saving ? "جارٍ الحفظ..." : "تأكيد وتسجيل العملية"}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>

      <style jsx>{`
        .finance-shell {
          display: flex;
          min-height: 100vh;
          background:
            radial-gradient(circle at 80% 0%, rgba(86, 180, 200, 0.08), transparent 30%),
            #f3f7f8;
          color: #173448;
        }

        .finance-main {
          display: flex;
          min-width: 0;
          flex: 1;
          flex-direction: column;
          gap: 22px;
          padding: 22px 28px 30px;
        }

        .finance-sidebar {
          z-index: 50;
          display: flex;
          width: 250px;
          flex: 0 0 250px;
          flex-direction: column;
          min-height: 100vh;
          padding: 20px 14px;
          overflow-y: auto;
          overscroll-behavior-y: contain;
          -webkit-overflow-scrolling: touch;
          background: linear-gradient(165deg, #102e45, #0b2032);
          color: #fff;
          box-shadow: 8px 0 30px rgba(10, 32, 48, 0.12);
        }

        .finance-sidebar-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 8px 24px;
          border-bottom: 1px solid rgba(255,255,255,.1);
        }

        .finance-brand {
          display: flex;
          align-items: center;
          gap: 12px;
          font-size: 19px;
          font-weight: 800;
        }

        .finance-brand-mark {
          display: grid;
          width: 39px;
          height: 39px;
          flex: 0 0 39px;
          place-items: center;
          border-radius: 13px;
          background: linear-gradient(145deg, #69c9c0, #329b9c);
          color: #fff;
          font-size: 21px;
          font-weight: 800;
          box-shadow: 0 6px 18px rgba(70, 184, 177, .25);
        }

        .finance-sidebar-close {
          display: none;
          border: 0;
          background: transparent;
          color: white;
          font-size: 27px;
        }

        .finance-navigation {
          display: flex;
          flex-direction: column;
          gap: 23px;
          padding: 23px 0;
        }

        .finance-nav-section {
          display: flex;
          flex-direction: column;
          gap: 5px;
        }

        .finance-nav-heading {
          padding: 0 12px 8px;
          color: #7fa0b3;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: .7px;
        }

        .finance-nav-link {
          display: block;
          padding: 11px 13px;
          border: 1px solid transparent;
          border-radius: 10px;
          color: #c3d3dc;
          font-size: 12px;
          transition: .2s ease;
        }

        .finance-nav-link:hover {
          background: rgba(255,255,255,.07);
          color: white;
        }

        .finance-nav-link.active {
          border-color: rgba(101, 205, 195, .2);
          background: linear-gradient(90deg, rgba(82, 187, 178, .2), rgba(82, 187, 178, .08));
          color: #8de0d7;
          font-weight: 800;
        }

        .finance-topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          padding: 12px 17px;
          border: 1px solid rgba(220, 231, 235, .9);
          border-radius: 16px;
          background: rgba(255,255,255,.86);
          box-shadow: 0 8px 25px rgba(25, 57, 73, .035);
        }

        .finance-topbar-leading,
        .finance-topbar-user {
          display: flex;
          align-items: center;
          gap: 13px;
        }

        .finance-topbar-brand {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 14px;
          font-weight: 800;
        }

        .finance-topbar-brand .finance-brand-mark {
          width: 32px;
          height: 32px;
          flex-basis: 32px;
          border-radius: 10px;
          font-size: 17px;
        }

        .finance-topbar-label {
          padding-right: 14px;
          border-right: 1px solid #e4ebee;
          color: #82939c;
          font-size: 12px;
        }

        .finance-menu-toggle {
          display: none;
          width: 39px;
          height: 37px;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 5px;
          border: 1px solid #e0e9ed;
          border-radius: 10px;
          background: white;
        }

        .finance-menu-toggle span {
          width: 17px;
          height: 2px;
          border-radius: 2px;
          background: #173448;
        }

        .finance-system-status {
          padding: 6px 10px;
          border-radius: 20px;
          background: #f1f4f5;
          color: #82939c;
          font-size: 10px;
          font-weight: 700;
        }

        .finance-system-status.connected {
          background: #e4f5f0;
          color: #16856e;
        }

        .finance-avatar {
          display: grid;
          width: 31px;
          height: 31px;
          place-items: center;
          border-radius: 50%;
          background: #e3f3f1;
          color: #238f89;
          font-weight: 800;
        }

        .finance-admin-name {
          max-width: 160px;
          overflow: hidden;
          color: #526975;
          font-size: 11px;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .finance-logout {
          padding: 8px 11px;
          border: 1px solid #e5ebee;
          border-radius: 9px;
          background: #fff;
          color: #71838c;
          font-size: 10px;
        }

        .finance-logout:disabled {
          opacity: .5;
          cursor: not-allowed;
        }

        .finance-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
        }

        .finance-eyebrow,
        .finance-section-kicker,
        .finance-account-kicker {
          color: #399e9b;
          font-size: 9px;
          font-weight: 900;
          letter-spacing: 1.5px;
          direction: ltr;
          text-align: right;
        }

        .finance-heading h1 {
          margin: 7px 0 5px;
          color: #173448;
          font-size: 27px;
          font-weight: 850;
        }

        .finance-heading p {
          margin: 0;
          color: #82939c;
          font-size: 12px;
          line-height: 1.8;
        }

        .finance-refresh {
          min-height: 39px;
          padding: 0 16px;
          border: 1px solid #dce8e9;
          border-radius: 10px;
          background: #fff;
          color: #397f80;
          font-size: 11px;
          font-weight: 800;
          white-space: nowrap;
        }

        .finance-refresh:disabled {
          opacity: .55;
          cursor: wait;
        }

        .finance-account-card {
          position: relative;
          overflow: hidden;
          padding: 25px 28px;
          border: 1px solid rgba(255,255,255,.14);
          border-radius: 21px;
          background:
            radial-gradient(circle at 8% 100%, rgba(85, 198, 186, .24), transparent 30%),
            radial-gradient(circle at 90% 0%, rgba(109, 177, 202, .18), transparent 30%),
            linear-gradient(125deg, #173c53, #102a40 65%, #0c2235);
          color: white;
          box-shadow: 0 18px 40px rgba(15, 44, 64, .13);
        }

        .finance-account-card::after {
          position: absolute;
          top: -90px;
          left: -60px;
          width: 240px;
          height: 240px;
          border: 1px solid rgba(255,255,255,.08);
          border-radius: 50%;
          content: "";
          box-shadow: 0 0 0 25px rgba(255,255,255,.025), 0 0 0 50px rgba(255,255,255,.02);
          pointer-events: none;
        }

        .finance-account-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 15px;
        }

        .finance-account-kicker {
          color: #7ed7ce;
        }

        .finance-account-top h2 {
          margin: 8px 0 4px;
          font-size: 19px;
        }

        .finance-account-top p {
          margin: 0;
          color: #b0c4cf;
          font-size: 11px;
        }

        .finance-account-symbol {
          display: grid;
          width: 46px;
          height: 46px;
          place-items: center;
          border: 1px solid rgba(255,255,255,.16);
          border-radius: 14px;
          background: rgba(255,255,255,.08);
          color: #9ae2d9;
          font-size: 16px;
          font-weight: 900;
        }

        .finance-balance-label {
          margin-top: 27px;
          color: #b6cbd4;
          font-size: 11px;
        }

        .finance-balance {
          margin-top: 7px;
          color: #fff;
          font-size: clamp(27px, 4vw, 39px);
          font-weight: 850;
          letter-spacing: .3px;
          direction: rtl;
        }

        .finance-account-bottom {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          margin-top: 24px;
          padding-top: 14px;
          border-top: 1px solid rgba(255,255,255,.13);
          color: #9fb6c2;
          font-size: 10px;
        }

        .finance-stats {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 13px;
        }

        .finance-stat {
          min-width: 0;
          padding: 17px;
          border: 1px solid #e5edef;
          border-radius: 15px;
          background: rgba(255,255,255,.92);
          box-shadow: 0 7px 22px rgba(28, 58, 72, .035);
        }

        .finance-stat-icon {
          display: grid;
          width: 30px;
          height: 30px;
          place-items: center;
          margin-bottom: 12px;
          border-radius: 10px;
          background: #e6f4f1;
          color: #26958b;
          font-size: 18px;
          font-weight: 900;
        }

        .finance-stat-icon.expense {
          background: #fff0ed;
          color: #c76c5b;
        }

        .finance-stat-icon.credit {
          background: #eaf2fb;
          color: #477db3;
        }

        .finance-stat-icon.debit {
          background: #f5eef8;
          color: #9862a7;
        }

        .finance-stat-label {
          color: #7d909a;
          font-size: 11px;
        }

        .finance-stat-value {
          overflow-wrap: anywhere;
          margin-top: 8px;
          color: #173448;
          font-size: clamp(17px, 2vw, 23px);
          font-weight: 850;
        }

        .finance-stat-note {
          margin-top: 6px;
          color: #9aa9b0;
          font-size: 10px;
        }

        .finance-actions,
        .finance-panel {
          padding: 20px;
          border: 1px solid #e4ecef;
          border-radius: 17px;
          background: rgba(255,255,255,.95);
          box-shadow: 0 8px 25px rgba(25, 57, 73, .035);
        }

        .finance-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
        }

        .finance-actions h2,
        .finance-panel-heading h2 {
          margin: 5px 0;
          color: #173448;
          font-size: 16px;
        }

        .finance-actions p,
        .finance-panel-heading p {
          margin: 0;
          color: #8798a0;
          font-size: 11px;
          line-height: 1.8;
        }

        .finance-action-buttons {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .finance-action-button {
          min-height: 38px;
          padding: 0 13px;
          border: 1px solid transparent;
          border-radius: 9px;
          font-size: 10px;
          font-weight: 800;
        }

        .expense-button {
          border-color: #f0d8d3;
          background: #fff5f2;
          color: #a95b4d;
        }

        .credit-button {
          border-color: #d6e9e6;
          background: #eff9f6;
          color: #258779;
        }

        .debit-button {
          border-color: #e3dced;
          background: #f7f3fa;
          color: #85619a;
        }

        .finance-panel {
          min-width: 0;
        }

        .finance-panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 15px;
          margin-bottom: 17px;
        }

        .finance-pending-summary {
          display: flex;
          min-width: 150px;
          flex-direction: column;
          gap: 5px;
          padding: 12px 15px;
          border: 1px solid #f0e2c9;
          border-radius: 12px;
          background: #fffaf1;
        }

        .finance-pending-summary span,
        .finance-pending-summary small {
          color: #9b8968;
          font-size: 10px;
        }

        .finance-pending-summary strong {
          color: #805b20;
          font-size: 17px;
        }

        .finance-transaction-count {
          padding: 8px 12px;
          border-radius: 20px;
          background: #eff5f6;
          color: #65808b;
          font-size: 10px;
          white-space: nowrap;
        }

        .finance-table-wrap {
          width: 100%;
          overflow-x: auto;
          border: 1px solid #e8eef0;
          border-radius: 11px;
        }

        .finance-table {
          width: 100%;
          min-width: 760px;
          border-collapse: collapse;
          text-align: right;
        }

        .finance-table th {
          padding: 12px 13px;
          background: #f5f8f9;
          color: #718791;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .finance-table td {
          padding: 13px;
          border-top: 1px solid #edf1f2;
          color: #647983;
          font-size: 10px;
          vertical-align: middle;
        }

        .finance-primary-cell {
          color: #25485a !important;
          font-weight: 800;
        }

        .finance-money-cell {
          color: #258b81 !important;
          font-weight: 850;
          white-space: nowrap;
        }

        .finance-status {
          display: inline-block;
          padding: 5px 9px;
          border-radius: 20px;
          font-size: 9px;
          font-weight: 800;
          white-space: nowrap;
        }

        .finance-status.pending {
          background: #fff2d9;
          color: #93631d;
        }

        .finance-collect-button {
          padding: 8px 10px;
          border: 1px solid #d4e9e4;
          border-radius: 8px;
          background: #edf8f4;
          color: #218374;
          font-size: 9px;
          font-weight: 800;
          white-space: nowrap;
        }

        .finance-collect-button:disabled {
          opacity: .5;
          cursor: wait;
        }

        .finance-empty {
          padding: 30px 12px !important;
          color: #94a2a8 !important;
          text-align: center;
        }

        .finance-type {
          display: inline-block;
          padding: 6px 9px;
          border-radius: 7px;
          background: #edf5f6;
          color: #527783;
          font-size: 9px;
          font-weight: 800;
          white-space: nowrap;
        }

        .type-commission_collection,
        .type-adjustment_credit {
          background: #e9f6f1;
          color: #258474;
        }

        .type-expense,
        .type-adjustment_debit {
          background: #fff0ed;
          color: #b36555;
        }

        .finance-note {
          min-width: 120px;
          max-width: 230px;
          overflow-wrap: anywhere;
          color: #526b77;
          line-height: 1.7;
        }

        .finance-related {
          display: block;
          margin-top: 5px;
          color: #39958d;
        }

        .finance-pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-top: 14px;
          color: #85969e;
          font-size: 10px;
        }

        .finance-pagination div {
          display: flex;
          gap: 7px;
        }

        .finance-pagination button {
          padding: 7px 12px;
          border: 1px solid #e2eaed;
          border-radius: 8px;
          background: white;
          color: #55717d;
          font-size: 10px;
        }

        .finance-pagination button:disabled {
          opacity: .4;
          cursor: not-allowed;
        }

        .finance-filters {
          display: flex;
          align-items: flex-end;
          flex-wrap: wrap;
          gap: 10px;
          margin: 17px 0;
        }

        .finance-filters > div {
          display: flex;
          min-width: 145px;
          flex: 1;
          flex-direction: column;
          gap: 6px;
        }

        .finance-filters label,
        .finance-operation-form label {
          color: #536e79;
          font-size: 10px;
          font-weight: 800;
        }

        .finance-filters input,
        .finance-operation-form input,
        .finance-operation-form textarea {
          width: 100%;
          min-height: 38px;
          padding: 9px 11px;
          border: 1px solid #dfe8eb;
          border-radius: 8px;
          outline: none;
          background: #fbfcfd;
          color: #173448;
          font-size: 11px;
        }

        .finance-filters input:focus,
        .finance-operation-form input:focus,
        .finance-operation-form textarea:focus {
          border-color: #65bdb5;
          box-shadow: 0 0 0 3px rgba(86, 180, 170, .1);
        }

        .finance-filters .finance-filter-buttons {
          min-width: auto;
          flex: 0 0 auto;
          flex-direction: row;
          gap: 7px;
        }

        .finance-filter-buttons button {
          min-height: 38px;
          padding: 0 13px;
          border: 1px solid #d9e8e8;
          border-radius: 8px;
          background: #eaf5f3;
          color: #267f7b;
          font-size: 10px;
          font-weight: 800;
        }

        .finance-filter-buttons button:last-child {
          border-color: #e3e9eb;
          background: white;
          color: #758891;
        }

        .finance-alert {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 15px;
          border: 1px solid;
          border-radius: 11px;
          font-size: 11px;
        }

        .finance-alert button {
          border: 0;
          background: transparent;
          font-size: 10px;
          font-weight: 800;
        }

        .finance-alert-error {
          border-color: #f0d1cc;
          background: #fff5f2;
          color: #a64d40;
        }

        .finance-alert-success {
          border-color: #d3eae2;
          background: #eff9f4;
          color: #247b68;
        }

        .finance-loading,
        .finance-center {
          display: flex;
          min-height: 230px;
          align-items: center;
          justify-content: center;
          color: #7b909a;
          font-size: 13px;
        }

        .finance-center {
          min-height: 100vh;
          background: #f3f7f8;
        }

        .finance-footer {
          margin-top: auto;
          padding-top: 8px;
          color: #9baab0;
          font-size: 9px;
          letter-spacing: 1.5px;
          text-align: center;
          direction: ltr;
        }

        .finance-backdrop {
          display: none;
        }

        .finance-modal-backdrop {
          position: fixed;
          z-index: 100;
          inset: 0;
          display: grid;
          place-items: center;
          padding: 18px;
          background: rgba(8, 27, 40, .56);
          backdrop-filter: blur(5px);
        }

        .finance-modal {
          width: 100%;
          max-width: 470px;
          padding: 23px;
          border: 1px solid rgba(255,255,255,.6);
          border-radius: 17px;
          background: #fff;
          box-shadow: 0 25px 70px rgba(5, 26, 40, .25);
        }

        .finance-modal-heading {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 22px;
        }

        .finance-modal-heading h2 {
          margin: 7px 0 0;
          color: #173448;
          font-size: 18px;
        }

        .finance-modal-close {
          width: 31px;
          height: 31px;
          border: 1px solid #e6ecee;
          border-radius: 9px;
          background: #fff;
          color: #7b8e96;
          font-size: 20px;
        }

        .finance-operation-form {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }

        .finance-operation-form > div:not(.finance-modal-actions) {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .finance-operation-form textarea {
          resize: vertical;
          min-height: 80px;
        }

        .finance-modal-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          margin-top: 5px;
        }

        .finance-modal-actions button {
          min-height: 39px;
          padding: 0 14px;
          border-radius: 8px;
          font-size: 10px;
          font-weight: 800;
        }

        .finance-cancel-button {
          border: 1px solid #e2e9eb;
          background: #fff;
          color: #71858e;
        }

        .finance-submit-button {
          border: 1px solid #278f87;
          background: linear-gradient(135deg, #3eaaa0, #278b89);
          color: white;
        }

        .finance-submit-button:disabled,
        .finance-cancel-button:disabled,
        .finance-modal-close:disabled {
          opacity: .5;
          cursor: not-allowed;
        }

        @media (min-width: 1100px) {
          .finance-sidebar {
            position: sticky;
            top: 0;
            height: 100vh;
          }
        }

        @media (max-width: 1099px) {
          .finance-sidebar {
            position: fixed;
            top: 0;
            right: 0;
            bottom: 0;
            width: 275px;
            max-width: 85vw;
            min-height: 100vh;
            transform: translateX(110%);
            transition: transform .25s ease;
          }

          .finance-sidebar.sidebar-open {
            transform: translateX(0);
          }

          .finance-sidebar-close,
          .finance-menu-toggle {
            display: flex;
          }

          .finance-backdrop.visible {
            position: fixed;
            z-index: 49;
            inset: 0;
            display: block;
            border: 0;
            background: rgba(8, 27, 40, .48);
          }
        }

        @media (max-width: 900px) {
          .finance-stats {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .finance-actions {
            align-items: flex-start;
            flex-direction: column;
          }

          .finance-action-buttons {
            width: 100%;
          }
        }

        @media (max-width: 650px) {
          .finance-main {
            gap: 15px;
            padding: 12px 11px 20px;
          }

          .finance-topbar {
            align-items: flex-start;
            flex-direction: column;
          }

          .finance-topbar-leading {
            width: 100%;
          }

          .finance-topbar-user {
            width: 100%;
            flex-wrap: wrap;
            gap: 8px;
          }

          .finance-admin-name {
            flex: 1;
            max-width: none;
          }

          .finance-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .finance-heading h1 {
            font-size: 23px;
          }

          .finance-refresh {
            width: 100%;
          }

          .finance-account-card {
            padding: 20px;
          }

          .finance-balance {
            font-size: 29px;
          }

          .finance-account-bottom {
            align-items: flex-start;
            flex-direction: column;
            gap: 7px;
          }

          .finance-stats {
            gap: 9px;
          }

          .finance-stat {
            padding: 12px;
          }

          .finance-stat-value {
            font-size: 17px;
          }

          .finance-actions,
          .finance-panel {
            padding: 14px;
          }

          .finance-action-buttons {
            display: grid;
            grid-template-columns: 1fr;
          }

          .finance-action-button {
            width: 100%;
          }

          .finance-panel-heading {
            align-items: flex-start;
            flex-direction: column;
          }

          .finance-pending-summary {
            width: 100%;
          }

          .finance-filters > div {
            min-width: 100%;
          }

          .finance-filters .finance-filter-buttons {
            min-width: 100%;
          }

          .finance-filter-buttons button {
            flex: 1;
          }

          .finance-alert {
            align-items: flex-start;
            flex-direction: column;
          }
        }

        @media (max-width: 380px) {
          .finance-stats {
            grid-template-columns: 1fr;
          }

          .finance-topbar-brand {
            display: none;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          *,
          *::before,
          *::after {
            transition-duration: .01ms !important;
            animation-duration: .01ms !important;
          }
        }
      `}</style>
    </div>
  );
}
