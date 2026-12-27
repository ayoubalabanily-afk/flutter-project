"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  adminOperationsApi,
  type RiderWalletOperationInput,
  type RiderWalletOperationResult,
  type RiderWalletStatement,
  type RiderWalletStatementQuery,
  type RiderWalletTransaction,
} from "@/lib/admin-operations";

interface RiderSearchItem {
  id: string;
  fullName: string | null;
  phone: string;
  status: string;
  createdAt: string;
}

interface RiderSearchResponse {
  items: RiderSearchItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

type WalletOperation = RiderWalletOperationInput["operation"];

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormat = new Intl.NumberFormat("ar-LY");

const transactionLabels: Record<string, string> = {
  TOP_UP: "شحن المحفظة",
  RIDE_PAYMENT: "دفع أجرة رحلة",
  ADJUSTMENT: "تسوية",
  ADJUSTMENT_CREDIT: "تسوية بالزيادة",
  ADJUSTMENT_DEBIT: "تسوية بالنقصان",
  REFUND: "استرداد",
};

const operationLabels: Record<WalletOperation, string> = {
  TOP_UP: "شحن المحفظة",
  ADJUSTMENT_CREDIT: "تسوية بالزيادة",
  ADJUSTMENT_DEBIT: "تسوية بالنقصان",
  REFUND: "استرداد مبلغ",
};

const statusLabels: Record<string, string> = {
  ACTIVE: "نشط",
  SUSPENDED: "موقوف",
  DELETED: "محذوف",
};

function formatCurrency(value: string | number): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("ar-LY", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "حدث خطأ أثناء تنفيذ الطلب.";
}

async function searchRiders(
  search: string,
): Promise<RiderSearchResponse> {
  const params = new URLSearchParams();

  params.set("page", "1");
  params.set("limit", "10");

  if (search.trim()) {
    params.set("search", search.trim());
  }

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
      typeof data === "object" &&
      data !== null &&
      "message" in data
        ? String(data.message)
        : "تعذر البحث عن الركاب.";

    throw new Error(message);
  }

  if (
    typeof data !== "object" ||
    data === null ||
    !("items" in data) ||
    !Array.isArray(data.items) ||
    !("pagination" in data)
  ) {
    throw new Error("استجابة قائمة الركاب غير صحيحة.");
  }

  return data as RiderSearchResponse;
}

export default function RiderWalletSection() {
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [riders, setRiders] = useState<RiderSearchResponse | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchVersion, setSearchVersion] = useState(0);

  const [selectedRiderId, setSelectedRiderId] = useState<string | null>(
    null,
  );

  const [statement, setStatement] = useState<RiderWalletStatement | null>(
    null,
  );

  const [statementLoading, setStatementLoading] = useState(false);
  const [statementError, setStatementError] = useState("");
  const [statementPage, setStatementPage] = useState(1);
  const [statementType, setStatementType] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [statementVersion, setStatementVersion] = useState(0);

  const [operationOpen, setOperationOpen] = useState(false);
  const [operation, setOperation] = useState<WalletOperation>("TOP_UP");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");

  const [confirmation, setConfirmation] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [operationError, setOperationError] = useState("");
  const [operationResult, setOperationResult] =
    useState<RiderWalletOperationResult | null>(null);

  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(() => {
        if (!active) return null;

        setSearchLoading(true);
        setSearchError("");

        return searchRiders(appliedSearch);
      })
      .then((result) => {
        if (!active || !result) return;

        setRiders(result);
      })
      .catch((error: unknown) => {
        if (!active) return;

        setSearchError(getErrorMessage(error));
      })
      .finally(() => {
        if (active) {
          setSearchLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [appliedSearch, searchVersion]);

  useEffect(() => {
    if (!selectedRiderId) {
      return;
    }

    let active = true;

    const query: RiderWalletStatementQuery = {
      page: statementPage,
      limit: 10,
      ...(statementType
        ? {
            type: statementType as RiderWalletStatementQuery["type"],
          }
        : {}),
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    };

    Promise.resolve()
      .then(() => {
        if (!active) return null;

        setStatementLoading(true);
        setStatementError("");

        return adminOperationsApi.getRiderWalletStatement(
          selectedRiderId,
          query,
        );
      })
      .then((result) => {
        if (!active || !result) return;

        setStatement(result);
      })
      .catch((error: unknown) => {
        if (!active) return;

        setStatementError(getErrorMessage(error));
      })
      .finally(() => {
        if (active) {
          setStatementLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [
    selectedRiderId,
    statementPage,
    statementType,
    dateFrom,
    dateTo,
    statementVersion,
  ]);

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextSearch = searchInput.trim();

    if (nextSearch === appliedSearch) {
      setSearchVersion((current) => current + 1);
      return;
    }

    setAppliedSearch(nextSearch);
  }

  function resetSearch() {
    setSearchInput("");
    setAppliedSearch("");
    setSearchError("");
    setSearchVersion((current) => current + 1);
  }

  function selectRider(riderId: string) {
    setSelectedRiderId(riderId);
    setStatement(null);
    setStatementError("");
    setStatementPage(1);
    setStatementType("");
    setDateFrom("");
    setDateTo("");
    setStatementVersion((current) => current + 1);
  }

  function refreshStatement() {
    if (!selectedRiderId) return;

    setStatementLoading(true);
    setStatementError("");
    setStatementVersion((current) => current + 1);
  }

  function changeStatementPage(nextPage: number) {
    const totalPages = statement?.transactions.pagination.totalPages ?? 0;

    if (
      statementLoading ||
      nextPage < 1 ||
      nextPage > totalPages
    ) {
      return;
    }

    setStatementPage(nextPage);
  }

  function openOperation() {
    if (!statement || !selectedRiderId) return;

    setOperation("TOP_UP");
    setAmount("");
    setNote("");
    setReference("");
    setConfirmation(false);
    setAttempted(false);
    setIdempotencyKey("");
    setOperationError("");
    setOperationResult(null);
    setOperationOpen(true);
  }

  function closeOperation() {
    if (submitting || (attempted && !operationResult)) {
      return;
    }

    setOperationOpen(false);
    setConfirmation(false);
    setOperationError("");
    setOperationResult(null);
  }

  function reviewOperation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!statement || !selectedRiderId) return;

    const normalizedAmount = amount.trim();
    const normalizedNote = note.trim();
    const normalizedReference = reference.trim();

    if (!/^\d+(\.\d{1,2})?$/.test(normalizedAmount)) {
      setOperationError(
        "أدخل مبلغاً صحيحاً بحد أقصى منزلتين عشريتين.",
      );
      return;
    }

    const parsedAmount = Number(normalizedAmount);

    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      parsedAmount > 1000000
    ) {
      setOperationError(
        "يجب أن يكون المبلغ أكبر من صفر ولا يتجاوز مليون دينار.",
      );
      return;
    }

    if (
      normalizedNote.length < 3 ||
      normalizedNote.length > 500
    ) {
      setOperationError(
        "سبب العملية مطلوب، ويجب أن يكون بين 3 و500 حرف.",
      );
      return;
    }

    if (normalizedReference.length > 120) {
      setOperationError(
        "مرجع العملية يجب ألا يتجاوز 120 حرفاً.",
      );
      return;
    }

    if (
      operation === "ADJUSTMENT_DEBIT" &&
      parsedAmount > Number(statement.rider.walletBalance)
    ) {
      setOperationError(
        "المبلغ أكبر من الرصيد الحالي للراكب.",
      );
      return;
    }

    if (!globalThis.crypto?.randomUUID) {
      setOperationError(
        "تعذر إنشاء رقم آمن للعملية. حدّث المتصفح وحاول مجدداً.",
      );
      return;
    }

    setAmount(normalizedAmount);
    setNote(normalizedNote);
    setReference(normalizedReference);
    setIdempotencyKey(globalThis.crypto.randomUUID());
    setOperationError("");
    setConfirmation(true);
  }

  async function confirmOperation() {
    if (
      !selectedRiderId ||
      !confirmation ||
      !idempotencyKey ||
      submitting ||
      operationResult
    ) {
      return;
    }

    setSubmitting(true);
    setAttempted(true);
    setOperationError("");

    try {
      const result = await adminOperationsApi.executeRiderWalletOperation(
        selectedRiderId,
        {
          operation,
          amount,
          note: note.trim(),
          ...(reference.trim()
            ? { reference: reference.trim() }
            : {}),
          idempotencyKey,
        },
      );

      setOperationResult(result);
      setStatementVersion((current) => current + 1);
      setSearchVersion((current) => current + 1);
    } catch (error: unknown) {
      setOperationError(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  function editOperation() {
    if (attempted || submitting) return;

    setConfirmation(false);
    setIdempotencyKey("");
    setOperationError("");
  }

  const transactions = statement?.transactions.items ?? [];
  const pagination = statement?.transactions.pagination;

  const currentBalance = statement
    ? Number(statement.rider.walletBalance)
    : 0;

  const previewBalance =
    operation === "ADJUSTMENT_DEBIT"
      ? currentBalance - Number(amount || 0)
      : currentBalance + Number(amount || 0);

  return (
    <>
      <section className="rider-wallet-panel" dir="rtl">
        <div className="rider-panel-heading">
          <div>
            <h2>محافظ الركاب</h2>
            <p>
              إدارة أرصدة الركاب ومراجعة الحركات المالية وتنفيذ الشحن
              والتسويات والاستردادات.
            </p>
          </div>

          <button
            type="button"
            className="rider-refresh-button"
            onClick={() => setSearchVersion((current) => current + 1)}
            disabled={searchLoading}
          >
            {searchLoading ? "جارٍ التحديث..." : "تحديث الركاب"}
          </button>
        </div>

        <form className="rider-search-form" onSubmit={applySearch}>
          <label className="rider-search-field">
            <span>البحث عن راكب</span>
            <input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="اسم الراكب أو رقم الهاتف"
              maxLength={120}
            />
          </label>

          <div className="rider-search-actions">
            <button
              type="submit"
              className="rider-primary-button"
              disabled={searchLoading}
            >
              بحث
            </button>

            <button
              type="button"
              className="rider-secondary-button"
              onClick={resetSearch}
              disabled={searchLoading && !searchInput && !appliedSearch}
            >
              إعادة ضبط
            </button>
          </div>
        </form>

        {searchError && (
          <div className="rider-error" role="alert">
            <span>{searchError}</span>
            <button
              type="button"
              onClick={() => setSearchVersion((current) => current + 1)}
            >
              إعادة المحاولة
            </button>
          </div>
        )}

        <div className="rider-table-wrapper">
          <table className="rider-table">
            <thead>
              <tr>
                <th>الراكب</th>
                <th>رقم الهاتف</th>
                <th>حالة الحساب</th>
                <th>تاريخ التسجيل</th>
                <th>إدارة المحفظة</th>
              </tr>
            </thead>

            <tbody>
              {searchLoading && !riders && (
                <tr>
                  <td colSpan={5} className="rider-empty-cell">
                    جارٍ تحميل قائمة الركاب...
                  </td>
                </tr>
              )}

              {!searchLoading && riders?.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="rider-empty-cell">
                    لا توجد حسابات ركاب مطابقة للبحث.
                  </td>
                </tr>
              )}

              {riders?.items.map((rider) => (
                <tr
                  key={rider.id}
                  className={
                    selectedRiderId === rider.id
                      ? "rider-selected-row"
                      : ""
                  }
                >
                  <td>
                    <div className="rider-person-cell">
                      <strong>{rider.fullName || "بدون اسم"}</strong>
                      <small dir="ltr">{rider.id}</small>
                    </div>
                  </td>

                  <td dir="ltr">{rider.phone}</td>

                  <td>
                    <span
                      className={
                        rider.status === "ACTIVE"
                          ? "rider-status active"
                          : "rider-status inactive"
                      }
                    >
                      {statusLabels[rider.status] ?? rider.status}
                    </span>
                  </td>

                  <td>{formatDate(rider.createdAt)}</td>

                  <td>
                    <button
                      type="button"
                      className="rider-select-button"
                      onClick={() => selectRider(rider.id)}
                      disabled={statementLoading && selectedRiderId === rider.id}
                    >
                      {selectedRiderId === rider.id
                        ? "عرض الحساب"
                        : "كشف المحفظة"}
                    </button>
                  </td>
                </tr>
              ))}

              {searchLoading && riders && (
                <tr>
                  <td colSpan={5} className="rider-loading-cell">
                    جارٍ تحديث قائمة الركاب...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {riders && (
          <div className="rider-list-footer">
            <span>
              إجمالي الركاب المطابقين:{" "}
              {formatNumber(riders.pagination.total)}
            </span>
            <span>
              عرض {formatNumber(riders.items.length)} من النتائج
            </span>
          </div>
        )}

        {statementError && (
          <div className="rider-error" role="alert">
            <span>{statementError}</span>
            <button type="button" onClick={refreshStatement}>
              إعادة المحاولة
            </button>
          </div>
        )}

        {statementLoading && !statement && (
          <div className="rider-statement-loading">
            جارٍ تحميل كشف حساب الراكب...
          </div>
        )}

        {statement && (
          <section className="rider-statement">
            <div className="rider-statement-heading">
              <div>
                <h3>كشف حساب الراكب</h3>
                <p>
                  {statement.rider.fullName || "بدون اسم"} ·{" "}
                  <span dir="ltr">{statement.rider.phone}</span>
                </p>
              </div>

              <div className="rider-statement-actions">
                <button
                  type="button"
                  className="rider-refresh-button"
                  onClick={refreshStatement}
                  disabled={statementLoading}
                >
                  تحديث الكشف
                </button>

                <button
                  type="button"
                  className="rider-primary-button"
                  onClick={openOperation}
                >
                  عملية على المحفظة
                </button>
              </div>
            </div>

            <div className="rider-balance-card">
              <div>
                <span>الرصيد الحالي</span>
                <strong>{formatCurrency(statement.rider.walletBalance)}</strong>
              </div>

              <div>
                <span>حالة الحساب</span>
                <strong>
                  {statusLabels[statement.rider.status] ??
                    statement.rider.status}
                </strong>
              </div>

              <div>
                <span>عدد الحركات في الكشف</span>
                <strong>
                  {formatNumber(pagination?.total ?? 0)}
                </strong>
              </div>

              <div>
                <span>رقم حساب الراكب</span>
                <strong dir="ltr">{statement.rider.id}</strong>
              </div>
            </div>

            <div className="rider-statement-filters">
              <label>
                <span>نوع الحركة</span>
                <select
                  value={statementType}
                  onChange={(event) => {
                    setStatementType(event.target.value);
                    setStatementPage(1);
                  }}
                >
                  <option value="">كل الحركات</option>
                  <option value="TOP_UP">شحن المحفظة</option>
                  <option value="RIDE_PAYMENT">دفع أجرة رحلة</option>
                  <option value="ADJUSTMENT">تسوية</option>
                  <option value="ADJUSTMENT_CREDIT">تسوية بالزيادة</option>
                  <option value="ADJUSTMENT_DEBIT">تسوية بالنقصان</option>
                  <option value="REFUND">استرداد</option>
                </select>
              </label>

              <label>
                <span>من تاريخ</span>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(event) => {
                    setDateFrom(event.target.value);
                    setStatementPage(1);
                  }}
                />
              </label>

              <label>
                <span>إلى تاريخ</span>
                <input
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => {
                    setDateTo(event.target.value);
                    setStatementPage(1);
                  }}
                />
              </label>

              <button
                type="button"
                className="rider-secondary-button"
                onClick={() => {
                  setStatementType("");
                  setDateFrom("");
                  setDateTo("");
                  setStatementPage(1);
                }}
              >
                مسح التصفية
              </button>
            </div>

            <div className="rider-table-wrapper">
              <table className="rider-table rider-transactions-table">
                <thead>
                  <tr>
                    <th>تاريخ الحركة</th>
                    <th>نوع الحركة</th>
                    <th>المبلغ</th>
                    <th>الرصيد بعد الحركة</th>
                    <th>الرحلة</th>
                    <th>المرجع</th>
                    <th>التفاصيل</th>
                  </tr>
                </thead>

                <tbody>
                  {statementLoading && (
                    <tr>
                      <td colSpan={7} className="rider-empty-cell">
                        جارٍ تحديث كشف الحساب...
                      </td>
                    </tr>
                  )}

                  {!statementLoading && transactions.length === 0 && (
                    <tr>
                      <td colSpan={7} className="rider-empty-cell">
                        لا توجد حركات مالية لهذا الراكب ضمن التصفية المحددة.
                      </td>
                    </tr>
                  )}

                  {!statementLoading &&
                    transactions.map((transaction: RiderWalletTransaction) => (
                      <tr key={transaction.id}>
                        <td>{formatDate(transaction.createdAt)}</td>

                        <td>
                          <span className="rider-transaction-type">
                            {transactionLabels[transaction.type] ??
                              transaction.type}
                          </span>
                        </td>

                        <td>
                          <strong
                            className={
                              transaction.type === "RIDE_PAYMENT" ||
                              transaction.type === "ADJUSTMENT_DEBIT"
                                ? "rider-amount debit"
                                : "rider-amount credit"
                            }
                          >
                            {formatCurrency(transaction.amount)}
                          </strong>
                        </td>

                        <td>
                          <strong className="rider-balance-value">
                            {formatCurrency(transaction.balanceAfter)}
                          </strong>
                        </td>

                        <td>
                          {transaction.rideId ? (
                            <span dir="ltr">{transaction.rideId}</span>
                          ) : (
                            "—"
                          )}
                        </td>

                        <td>
                          {transaction.reference || "—"}
                        </td>

                        <td>
                          <div className="rider-transaction-details">
                            <span>{transaction.note || "—"}</span>
                            {transaction.ride && (
                              <small>
                                أجرة الرحلة:{" "}
                                {formatCurrency(transaction.ride.fare)}
                              </small>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>

            {pagination && (
              <div className="rider-pagination">
                <span>
                  إجمالي الحركات: {formatNumber(pagination.total)}
                </span>

                <div>
                  <button
                    type="button"
                    className="rider-secondary-button"
                    onClick={() => changeStatementPage(statementPage - 1)}
                    disabled={
                      statementLoading ||
                      statementPage <= 1
                    }
                  >
                    السابق
                  </button>

                  <span>
                    صفحة {formatNumber(pagination.page)} من{" "}
                    {formatNumber(Math.max(1, pagination.totalPages))}
                  </span>

                  <button
                    type="button"
                    className="rider-secondary-button"
                    onClick={() => changeStatementPage(statementPage + 1)}
                    disabled={
                      statementLoading ||
                      statementPage >= pagination.totalPages
                    }
                  >
                    التالي
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </section>

      {operationOpen && statement && (
        <div className="rider-operation-overlay" dir="rtl">
          <section
            className="rider-operation-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rider-operation-title"
          >
            <div className="rider-operation-header">
              <div>
                <h2 id="rider-operation-title">
                  إدارة محفظة الراكب
                </h2>
                <p>
                  تنفيذ عملية مالية موثقة على حساب الراكب.
                </p>
              </div>

              <button
                type="button"
                className="rider-close-button"
                onClick={closeOperation}
                disabled={submitting || (attempted && !operationResult)}
                aria-label="إغلاق النافذة"
              >
                ×
              </button>
            </div>

            <div className="rider-operation-profile">
              <div className="rider-operation-avatar">ر</div>

              <div className="rider-operation-person">
                <strong>
                  {statement.rider.fullName || "بدون اسم"}
                </strong>
                <span dir="ltr">{statement.rider.phone}</span>
                <small dir="ltr">{statement.rider.id}</small>
              </div>

              <div className="rider-operation-balance">
                <span>الرصيد الحالي</span>
                <strong>
                  {formatCurrency(statement.rider.walletBalance)}
                </strong>
              </div>
            </div>

            {operationResult ? (
              <div className="rider-operation-success" role="status">
                <div className="rider-success-icon">✓</div>

                <h3>تم تنفيذ العملية بنجاح</h3>

                <div className="rider-result-grid">
                  <div>
                    <span>نوع العملية</span>
                    <strong>
                      {operationLabels[operationResult.operation]}
                    </strong>
                  </div>

                  <div>
                    <span>المبلغ</span>
                    <strong>
                      {formatCurrency(operationResult.amount)}
                    </strong>
                  </div>

                  <div>
                    <span>الرصيد السابق</span>
                    <strong>
                      {formatCurrency(operationResult.balanceBefore)}
                    </strong>
                  </div>

                  <div>
                    <span>الرصيد الجديد</span>
                    <strong>
                      {formatCurrency(operationResult.balanceAfter)}
                    </strong>
                  </div>

                  <div>
                    <span>رقم الحركة</span>
                    <strong dir="ltr">
                      {operationResult.transactionId}
                    </strong>
                  </div>

                  <div>
                    <span>تاريخ التنفيذ</span>
                    <strong>
                      {formatDate(operationResult.createdAt)}
                    </strong>
                  </div>
                </div>

                <p>
                  تم تسجيل الحركة في كشف المحفظة وسجل التدقيق.
                </p>

                <button
                  type="button"
                  className="rider-primary-button"
                  onClick={() => {
                    setOperationOpen(false);
                    setOperationResult(null);
                    setConfirmation(false);
                    setStatementVersion((current) => current + 1);
                  }}
                >
                  إغلاق
                </button>
              </div>
            ) : confirmation ? (
              <div className="rider-operation-confirmation">
                <h3>مراجعة وتأكيد العملية</h3>

                <p>
                  راجع بيانات العملية والرصيد المتوقع قبل التنفيذ.
                </p>

                <div className="rider-confirmation-card">
                  <div>
                    <span>الراكب</span>
                    <strong>
                      {statement.rider.fullName ||
                        statement.rider.phone}
                    </strong>
                  </div>

                  <div>
                    <span>نوع العملية</span>
                    <strong>{operationLabels[operation]}</strong>
                  </div>

                  <div>
                    <span>المبلغ</span>
                    <strong>{formatCurrency(amount)}</strong>
                  </div>

                  <div>
                    <span>الرصيد الحالي</span>
                    <strong>
                      {formatCurrency(statement.rider.walletBalance)}
                    </strong>
                  </div>

                  <div>
                    <span>الرصيد بعد العملية المتوقع</span>
                    <strong className="rider-new-balance">
                      {formatCurrency(previewBalance.toFixed(2))}
                    </strong>
                  </div>

                  <div>
                    <span>سبب العملية</span>
                    <strong>{note}</strong>
                  </div>

                  {reference && (
                    <div>
                      <span>المرجع</span>
                      <strong>{reference}</strong>
                    </div>
                  )}
                </div>

                <div className="rider-operation-warning">
                  <strong>تنبيه مالي:</strong>
                  <span>
                    عند التأكيد سيتم تحديث رصيد الراكب وتسجيل الحركة
                    وسجل التدقيق. لا يمكن التراجع عن العملية تلقائياً.
                  </span>
                </div>

                {operationError && (
                  <div className="rider-error" role="alert">
                    {operationError}

                    {attempted && (
                      <p>
                        أعد المحاولة من نفس النافذة وبنفس رقم العملية
                        لتجنب تكرار الخصم أو الإضافة.
                      </p>
                    )}
                  </div>
                )}

                <div className="rider-operation-actions">
                  {!attempted && (
                    <button
                      type="button"
                      className="rider-secondary-button"
                      onClick={editOperation}
                      disabled={submitting}
                    >
                      تعديل البيانات
                    </button>
                  )}

                  <button
                    type="button"
                    className="rider-primary-button"
                    onClick={confirmOperation}
                    disabled={submitting}
                  >
                    {submitting
                      ? "جارٍ تنفيذ العملية..."
                      : attempted
                        ? "إعادة المحاولة بنفس رقم العملية"
                        : "تأكيد وتنفيذ العملية"}
                  </button>
                </div>
              </div>
            ) : (
              <form
                className="rider-operation-form"
                onSubmit={reviewOperation}
              >
                <label className="rider-operation-field">
                  <span>نوع العملية</span>
                  <select
                    value={operation}
                    onChange={(event) =>
                      setOperation(event.target.value as WalletOperation)
                    }
                  >
                    <option value="TOP_UP">شحن المحفظة</option>
                    <option value="ADJUSTMENT_CREDIT">
                      تسوية بالزيادة
                    </option>
                    <option value="ADJUSTMENT_DEBIT">
                      تسوية بالنقصان
                    </option>
                    <option value="REFUND">استرداد مبلغ</option>
                  </select>
                </label>

                <label className="rider-operation-field">
                  <span>المبلغ (د.ل)</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    max="1000000"
                    step="0.01"
                    value={amount}
                    onChange={(event) => setAmount(event.target.value)}
                    placeholder="مثال: 50.00"
                    required
                  />
                </label>

                <label className="rider-operation-field">
                  <span>سبب العملية</span>
                  <textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="اكتب سبب تنفيذ العملية..."
                    minLength={3}
                    maxLength={500}
                    rows={3}
                    required
                  />
                  <small>{note.length} / 500</small>
                </label>

                <label className="rider-operation-field">
                  <span>مرجع العملية (اختياري)</span>
                  <input
                    type="text"
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="رقم إيصال أو مرجع داخلي"
                    maxLength={120}
                  />
                </label>

                {operationError && (
                  <div className="rider-error" role="alert">
                    {operationError}
                  </div>
                )}

                <div className="rider-operation-actions">
                  <button
                    type="button"
                    className="rider-secondary-button"
                    onClick={closeOperation}
                  >
                    إلغاء
                  </button>

                  <button
                    type="submit"
                    className="rider-primary-button"
                  >
                    مراجعة العملية
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}

      <style jsx>{`
        .rider-wallet-panel {
          margin-top: 25px;
          padding: 22px;
          border: 1px solid #e5ecec;
          border-radius: 15px;
          background: #fff;
          box-shadow: 0 5px 20px rgba(26, 55, 65, 0.035);
          color: #263b44;
        }

        .rider-panel-heading,
        .rider-statement-heading {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 15px;
          margin-bottom: 20px;
        }

        .rider-panel-heading h2,
        .rider-statement-heading h3 {
          margin: 0;
          color: #243b44;
          font-size: 18px;
          font-weight: 800;
        }

        .rider-panel-heading p,
        .rider-statement-heading p {
          margin: 7px 0 0;
          color: #778890;
          font-size: 12px;
          line-height: 1.8;
        }

        .rider-refresh-button,
        .rider-primary-button,
        .rider-secondary-button,
        .rider-select-button {
          min-height: 38px;
          padding: 0 13px;
          border-radius: 8px;
          font-family: inherit;
          font-size: 11px;
          font-weight: 800;
          cursor: pointer;
          transition: 0.15s ease;
        }

        .rider-refresh-button,
        .rider-secondary-button {
          border: 1px solid #dce6e6;
          background: #fff;
          color: #536970;
        }

        .rider-primary-button {
          border: 1px solid #55b9ad;
          background: #55b9ad;
          color: #fff;
        }

        .rider-primary-button:hover:not(:disabled) {
          border-color: #329f94;
          background: #329f94;
        }

        .rider-select-button {
          border: 1px solid #cce8e4;
          background: #eff9f7;
          color: #16877c;
        }

        .rider-refresh-button:disabled,
        .rider-primary-button:disabled,
        .rider-secondary-button:disabled,
        .rider-select-button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .rider-search-form {
          display: flex;
          align-items: flex-end;
          flex-wrap: wrap;
          gap: 10px;
          margin-bottom: 17px;
          padding: 15px;
          border: 1px solid #e8eeee;
          border-radius: 11px;
          background: #f9fbfb;
        }

        .rider-search-field {
          display: flex;
          min-width: 220px;
          flex: 1;
          flex-direction: column;
          gap: 7px;
        }

        .rider-search-field span,
        .rider-statement-filters label span,
        .rider-operation-field span {
          color: #435860;
          font-size: 11px;
          font-weight: 800;
        }

        .rider-search-field input,
        .rider-statement-filters input,
        .rider-statement-filters select,
        .rider-operation-field input,
        .rider-operation-field select,
        .rider-operation-field textarea {
          width: 100%;
          box-sizing: border-box;
          min-height: 39px;
          padding: 9px 11px;
          border: 1px solid #dce6e6;
          border-radius: 8px;
          outline: none;
          background: #fff;
          color: #344b53;
          font-family: inherit;
          font-size: 12px;
        }

        .rider-search-field input:focus,
        .rider-statement-filters input:focus,
        .rider-statement-filters select:focus,
        .rider-operation-field input:focus,
        .rider-operation-field select:focus,
        .rider-operation-field textarea:focus {
          border-color: #55b9ad;
        }

        .rider-search-actions,
        .rider-statement-actions,
        .rider-operation-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .rider-table-wrapper {
          width: 100%;
          overflow-x: auto;
          border: 1px solid #e8eeee;
          border-radius: 10px;
        }

        .rider-table {
          width: 100%;
          min-width: 720px;
          border-collapse: collapse;
          text-align: right;
          font-size: 11px;
        }

        .rider-table thead {
          background: #f4f8f8;
        }

        .rider-table th {
          padding: 12px 11px;
          color: #60737a;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .rider-table td {
          padding: 12px 11px;
          border-top: 1px solid #edf1f1;
          color: #52666d;
          vertical-align: middle;
        }

        .rider-table tbody tr:hover {
          background: #fbfdfd;
        }

        .rider-table .rider-selected-row {
          background: #f0faf8;
        }

        .rider-person-cell,
        .rider-transaction-details {
          display: flex;
          min-width: 130px;
          flex-direction: column;
          gap: 5px;
        }

        .rider-person-cell strong {
          color: #30464e;
          font-size: 12px;
        }

        .rider-person-cell small {
          max-width: 180px;
          overflow-wrap: anywhere;
          color: #9aa6aa;
          font-size: 9px;
        }

        .rider-status,
        .rider-transaction-type {
          display: inline-flex;
          align-items: center;
          padding: 5px 9px;
          border-radius: 20px;
          background: #edf3f3;
          color: #60747a;
          font-size: 10px;
          font-weight: 800;
          white-space: nowrap;
        }

        .rider-status.active {
          background: #e5f5ee;
          color: #21805b;
        }

        .rider-status.inactive {
          background: #fff1e7;
          color: #a75d2e;
        }

        .rider-empty-cell,
        .rider-loading-cell {
          padding: 24px !important;
          color: #829197 !important;
          text-align: center;
        }

        .rider-list-footer,
        .rider-pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px;
          margin-top: 12px;
          color: #829197;
          font-size: 10px;
        }

        .rider-statement-loading {
          padding: 22px;
          color: #778890;
          text-align: center;
          font-size: 12px;
        }

        .rider-statement {
          margin-top: 24px;
          padding-top: 22px;
          border-top: 1px solid #e9eeee;
        }

        .rider-statement-heading {
          align-items: center;
        }

        .rider-balance-card {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          margin-bottom: 18px;
        }

        .rider-balance-card > div {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 8px;
          padding: 14px;
          border: 1px solid #e4eeee;
          border-radius: 10px;
          background: #f8fbfb;
        }

        .rider-balance-card span {
          color: #829197;
          font-size: 10px;
        }

        .rider-balance-card strong {
          overflow-wrap: anywhere;
          color: #16877c;
          font-size: 14px;
          font-weight: 800;
        }

        .rider-statement-filters {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          align-items: end;
          gap: 10px;
          margin-bottom: 14px;
          padding: 13px;
          border: 1px solid #e8eeee;
          border-radius: 10px;
          background: #fafcfc;
        }

        .rider-statement-filters label,
        .rider-operation-field {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 7px;
        }

        .rider-pagination > div {
          display: flex;
          align-items: center;
          gap: 8px;
        }

        .rider-pagination > div > span {
          color: #62757b;
          font-size: 10px;
        }

        .rider-amount {
          white-space: nowrap;
          font-size: 11px;
        }

        .rider-amount.credit {
          color: #16845d;
        }

        .rider-amount.debit {
          color: #b64d4d;
        }

        .rider-balance-value {
          color: #344b53;
          white-space: nowrap;
        }

        .rider-transaction-details {
          max-width: 220px;
        }

        .rider-transaction-details small {
          color: #8a999e;
          font-size: 9px;
        }

        .rider-error {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          margin: 12px 0;
          padding: 12px;
          border: 1px solid #f0d2d2;
          border-radius: 9px;
          background: #fff7f7;
          color: #a44848;
          font-size: 11px;
          line-height: 1.8;
          overflow-wrap: anywhere;
        }

        .rider-error button {
          border: 0;
          background: transparent;
          color: #a44848;
          font-family: inherit;
          font-size: 11px;
          font-weight: 800;
          text-decoration: underline;
          cursor: pointer;
        }

        .rider-error p {
          width: 100%;
          margin: 3px 0 0;
        }

        .rider-operation-overlay {
          position: fixed;
          inset: 0;
          z-index: 1100;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow-y: auto;
          padding: 16px;
          background: rgba(17, 35, 43, 0.58);
        }

        .rider-operation-modal {
          width: 100%;
          max-width: 550px;
          max-height: calc(100vh - 32px);
          overflow-y: auto;
          padding: 22px;
          border: 1px solid #e4ebeb;
          border-radius: 15px;
          background: #fff;
          box-shadow: 0 20px 60px rgba(15, 29, 39, 0.22);
        }

        .rider-operation-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 18px;
        }

        .rider-operation-header h2 {
          margin: 0;
          color: #263b44;
          font-size: 18px;
          font-weight: 800;
        }

        .rider-operation-header p {
          margin: 6px 0 0;
          color: #819096;
          font-size: 11px;
        }

        .rider-close-button {
          width: 34px;
          height: 34px;
          flex: 0 0 auto;
          border: 1px solid #e5ebeb;
          border-radius: 8px;
          background: #fff;
          color: #61717a;
          font-size: 23px;
          cursor: pointer;
        }

        .rider-close-button:disabled {
          cursor: not-allowed;
          opacity: 0.4;
        }

        .rider-operation-profile {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 19px;
          padding: 12px;
          border: 1px solid #e4eeee;
          border-radius: 10px;
          background: #f8fbfb;
        }

        .rider-operation-avatar {
          display: grid;
          width: 40px;
          height: 40px;
          flex: 0 0 auto;
          place-items: center;
          border-radius: 50%;
          background: #dff2ef;
          color: #087f75;
          font-size: 17px;
          font-weight: 800;
        }

        .rider-operation-person {
          display: flex;
          min-width: 0;
          flex: 1;
          flex-direction: column;
          gap: 4px;
        }

        .rider-operation-person strong {
          color: #30464e;
          font-size: 12px;
        }

        .rider-operation-person span {
          color: #647780;
          font-size: 11px;
        }

        .rider-operation-person small {
          overflow-wrap: anywhere;
          color: #96a3a8;
          font-size: 9px;
        }

        .rider-operation-balance {
          display: flex;
          flex: 0 0 auto;
          flex-direction: column;
          gap: 5px;
          text-align: left;
        }

        .rider-operation-balance span {
          color: #7a898f;
          font-size: 10px;
        }

        .rider-operation-balance strong {
          color: #087f75;
          font-size: 13px;
        }

        .rider-operation-form {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .rider-operation-field textarea {
          resize: vertical;
          line-height: 1.7;
        }

        .rider-operation-field small {
          color: #89979c;
          font-size: 10px;
          text-align: left;
        }

        .rider-operation-actions {
          margin-top: 5px;
        }

        .rider-operation-actions .rider-primary-button {
          flex: 1;
        }

        .rider-operation-confirmation h3,
        .rider-operation-success h3 {
          margin: 0 0 7px;
          color: #263b44;
          font-size: 16px;
          font-weight: 800;
        }

        .rider-operation-confirmation > p {
          margin: 0 0 14px;
          color: #71818a;
          font-size: 11px;
        }

        .rider-confirmation-card {
          display: flex;
          flex-direction: column;
          gap: 11px;
          padding: 13px;
          border: 1px solid #e3ebeb;
          border-radius: 10px;
          background: #fbfdfd;
        }

        .rider-confirmation-card > div {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        .rider-confirmation-card span {
          color: #71818a;
          font-size: 10px;
        }

        .rider-confirmation-card strong {
          max-width: 65%;
          overflow-wrap: anywhere;
          color: #334a53;
          font-size: 11px;
          text-align: left;
        }

        .rider-confirmation-card .rider-new-balance {
          color: #087f75;
          font-size: 13px;
        }

        .rider-operation-warning {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 12px;
          padding: 10px;
          border: 1px solid #f0e5c8;
          border-radius: 8px;
          background: #fffaf0;
          color: #77633b;
          font-size: 10px;
          line-height: 1.8;
        }

        .rider-operation-confirmation .rider-operation-actions {
          margin-top: 14px;
        }

        .rider-operation-success {
          text-align: center;
        }

        .rider-success-icon {
          display: grid;
          width: 46px;
          height: 46px;
          place-items: center;
          margin: 0 auto 13px;
          border-radius: 50%;
          background: #e1f4ef;
          color: #087f75;
          font-size: 24px;
          font-weight: 800;
        }

        .rider-operation-success > p {
          margin: 13px 0;
          color: #71818a;
          font-size: 11px;
        }

        .rider-result-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 9px;
          margin-top: 16px;
          text-align: right;
        }

        .rider-result-grid > div {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
          padding: 10px;
          border: 1px solid #e4ebeb;
          border-radius: 8px;
          background: #fbfdfd;
        }

        .rider-result-grid span {
          color: #7b898f;
          font-size: 9px;
        }

        .rider-result-grid strong {
          overflow-wrap: anywhere;
          color: #344b54;
          font-size: 11px;
        }

        .rider-operation-success > .rider-primary-button {
          width: 100%;
          margin-top: 15px;
        }

        @media (max-width: 850px) {
          .rider-balance-card {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .rider-statement-filters {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 560px) {
          .rider-wallet-panel {
            padding: 14px;
          }

          .rider-panel-heading,
          .rider-statement-heading {
            align-items: stretch;
          }

          .rider-search-form {
            align-items: stretch;
          }

          .rider-search-actions,
          .rider-statement-actions {
            width: 100%;
          }

          .rider-search-actions button,
          .rider-statement-actions button {
            flex: 1;
          }

          .rider-balance-card,
          .rider-statement-filters {
            grid-template-columns: 1fr;
          }

          .rider-operation-overlay {
            align-items: flex-start;
            padding: 9px;
          }

          .rider-operation-modal {
            max-height: calc(100vh - 18px);
            padding: 15px;
          }

          .rider-operation-profile {
            flex-wrap: wrap;
          }

          .rider-operation-balance {
            width: 100%;
            padding-top: 8px;
            border-top: 1px solid #e4eeee;
            text-align: right;
          }

          .rider-operation-actions {
            flex-direction: column;
          }

          .rider-operation-actions button {
            width: 100%;
          }

          .rider-result-grid {
            grid-template-columns: 1fr;
          }

          .rider-pagination {
            align-items: flex-start;
            flex-direction: column;
          }

          .rider-pagination > div {
            width: 100%;
            justify-content: space-between;
          }
        }
      `}</style>
    </>
  );
}
