"use client";

import { useEffect, useState } from "react";
import {
  adminOperationsApi,
  type DriverStatement,
  type WalletTransaction,
  type CommissionLedgerEntry,
  type DriverRideStatement,
} from "@/lib/admin-operations";

interface DriverStatementSectionProps {
  driverId: string;
  onClose: () => void;
}

const numberFormat = new Intl.NumberFormat("ar-LY");

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatNumber(value: number): string {
  return numberFormat.format(value);
}

function formatCurrency(value: string): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

function formatDate(value: string | null): string {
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

function walletTypeLabel(type: WalletTransaction["type"]): string {
  const labels: Record<WalletTransaction["type"], string> = {
    TOP_UP: "شحن محفظة",
    COMMISSION: "خصم عمولة",
    ADJUSTMENT: "تسوية إدارية",
    REFUND: "استرداد",
  };

  return labels[type] ?? type;
}

function ledgerTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    RESERVATION_CREATED: "حجز عمولة",
    RESERVATION_RELEASED: "تحرير حجز عمولة",
    COMMISSION_CHARGED: "خصم العمولة",
    OUTSTANDING_CREATED: "تسجيل عمولة مستحقة",
    OUTSTANDING_SETTLED: "تسوية عمولة مستحقة",
  };

  return labels[type] ?? type;
}

function paymentStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    PAID: "مدفوع",
    PENDING: "معلق",
    FAILED: "فشل",
  };

  return labels[status] ?? status;
}

function paymentMethodLabel(method: string): string {
  const labels: Record<string, string> = {
    CASH: "نقداً",
    WALLET: "المحفظة",
  };

  return labels[method] ?? method;
}

function rideStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    COMPLETED: "مكتملة",
    CANCELLED: "ملغاة",
    IN_PROGRESS: "جارية",
  };

  return labels[status] ?? status;
}

export default function DriverStatementSection({
  driverId,
  onClose,
}: DriverStatementSectionProps) {
  const [statement, setStatement] = useState<DriverStatement | null>(null);

  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [dateFromInput, setDateFromInput] = useState("");
  const [dateToInput, setDateToInput] = useState("");

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [refreshVersion, setRefreshVersion] = useState(0);

  useEffect(() => {
    let active = true;

    adminOperationsApi
      .getDriverStatement(driverId, {
        page,
        limit: 10,
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      })
      .then((result) => {
        if (!active) return;

        setStatement(result);
        setError("");
      })
      .catch((exception: unknown) => {
        if (!active) return;

        setError(
          exception instanceof Error
            ? exception.message
            : "تعذر تحميل كشف حساب السائق.",
        );
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [driverId, page, dateFrom, dateTo, refreshVersion]);

  function applyDateFilter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      dateFromInput &&
      dateToInput &&
      dateFromInput > dateToInput
    ) {
      setError("تاريخ البداية يجب ألا يكون بعد تاريخ النهاية.");
      return;
    }

    setLoading(true);
    setError("");
    setPage(1);
    setDateFrom(dateFromInput);
    setDateTo(dateToInput);

    if (page === 1 && dateFrom === dateFromInput && dateTo === dateToInput) {
      setRefreshVersion((current) => current + 1);
    }
  }

  function resetDateFilter() {
    setLoading(true);
    setError("");
    setPage(1);
    setDateFromInput("");
    setDateToInput("");
    setDateFrom("");
    setDateTo("");

    if (page === 1 && !dateFrom && !dateTo) {
      setRefreshVersion((current) => current + 1);
    }
  }

  function refreshStatement() {
    setLoading(true);
    setError("");
    setRefreshVersion((current) => current + 1);
  }

  const walletPagination = statement?.walletTransactions.pagination;
  const ledgerPagination = statement?.commissionLedger.pagination;
  const ridesPagination = statement?.rides.pagination;

  const totalPages = Math.max(
    walletPagination?.totalPages ?? 0,
    ledgerPagination?.totalPages ?? 0,
    ridesPagination?.totalPages ?? 0,
  );

  const driver = statement?.driver;

  return (
    <div
      className="statement-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="statement-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-statement-title"
        dir="rtl"
      >
        <header className="statement-header">
          <div>
            <span className="statement-eyebrow">
              MISHWAR FINANCIAL RECORD
            </span>

            <h2 id="driver-statement-title">
              كشف الحساب التفصيلي
            </h2>

            <p>
              عرض السجل المالي والرحلات المرتبطة بالسائق.
            </p>
          </div>

          <button
            type="button"
            className="statement-close"
            onClick={onClose}
            aria-label="إغلاق كشف الحساب"
          >
            ×
          </button>
        </header>

        {error && (
          <div className="statement-error" role="alert">
            <span>{error}</span>

            <button type="button" onClick={refreshStatement}>
              إعادة المحاولة
            </button>
          </div>
        )}

        {loading && !statement && (
          <div className="statement-loading">
            جارٍ تحميل كشف الحساب من الخادم...
          </div>
        )}

        {driver && (
          <>
            <section className="statement-driver-card">
              <div className="statement-driver-heading">
                <div className="statement-avatar">
                  {(driver.user.fullName || "س").charAt(0)}
                </div>

                <div className="statement-driver-info">
                  <h3>{driver.user.fullName || "بدون اسم"}</h3>
                  <span dir="ltr">{driver.user.phone}</span>
                  <small dir="ltr">{driver.id}</small>
                </div>

                <button
                  type="button"
                  className="statement-refresh"
                  onClick={refreshStatement}
                  disabled={loading}
                >
                  تحديث الكشف
                </button>
              </div>

              <div className="statement-balance-grid">
                <div className="statement-balance-item">
                  <span>الرصيد الفعلي</span>

                  <strong
                    className={
                      Number(driver.walletBalance) < 0
                        ? "negative"
                        : "positive"
                    }
                  >
                    {formatCurrency(driver.walletBalance)}
                  </strong>
                </div>

                <div className="statement-balance-item">
                  <span>العمولات المستحقة</span>

                  <strong>
                    {formatCurrency(driver.outstandingCommission)}
                  </strong>
                </div>

                <div className="statement-balance-item">
                  <span>العمولات المحجوزة</span>

                  <strong>
                    {formatCurrency(driver.reservedCommission)}
                  </strong>
                </div>

                <div className="statement-balance-item">
                  <span>حد الائتمان</span>

                  <strong>
                    {formatCurrency(driver.creditLimit)}
                  </strong>
                </div>
              </div>

              {driver.belowCreditLimit && (
                <div className="statement-credit-warning">
                  رصيد السائق تجاوز حد الائتمان المعتمد.
                </div>
              )}
            </section>

            <form
              className="statement-date-filter"
              onSubmit={applyDateFilter}
            >
              <label>
                <span>من تاريخ</span>

                <input
                  type="date"
                  value={dateFromInput}
                  onChange={(event) =>
                    setDateFromInput(event.target.value)
                  }
                />
              </label>

              <label>
                <span>إلى تاريخ</span>

                <input
                  type="date"
                  value={dateToInput}
                  onChange={(event) =>
                    setDateToInput(event.target.value)
                  }
                />
              </label>

              <div className="statement-filter-actions">
                <button
                  type="submit"
                  className="statement-primary-button"
                  disabled={loading}
                >
                  تطبيق الفترة
                </button>

                <button
                  type="button"
                  className="statement-secondary-button"
                  onClick={resetDateFilter}
                  disabled={loading && !dateFrom && !dateTo}
                >
                  إلغاء التصفية
                </button>
              </div>
            </form>

            <div className="statement-financial-note">
              <strong>ملاحظة محاسبية:</strong>

              <span>
                الرصيد الفعلي هو رصيد المحفظة المعتمد. العمولات المستحقة
                والمحجوزة بيانات توضيحية منفصلة، ولا تُضاف مرة أخرى إلى
                الرصيد أو تُخصم منه عند عرض هذا الكشف.
              </span>
            </div>

            <section className="statement-section">
              <div className="statement-section-heading">
                <div>
                  <h3>حركات المحفظة</h3>
                  <p>كل حركة مالية وأثرها على الرصيد بعد تنفيذها.</p>
                </div>

                <span>
                  {formatNumber(walletPagination?.total ?? 0)} حركة
                </span>
              </div>

              <div className="statement-table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>نوع الحركة</th>
                      <th>المبلغ</th>
                      <th>الرصيد بعدها</th>
                      <th>الرحلة المرتبطة</th>
                      <th>ملاحظات</th>
                      <th>التاريخ</th>
                    </tr>
                  </thead>

                  <tbody>
                    {statement.walletTransactions.items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="statement-empty">
                          لا توجد حركات محفظة خلال الفترة المحددة.
                        </td>
                      </tr>
                    ) : (
                      statement.walletTransactions.items.map(
                        (transaction) => (
                          <tr key={transaction.id}>
                            <td>
                              {walletTypeLabel(transaction.type)}
                            </td>

                            <td className="statement-amount">
                              {formatCurrency(transaction.amount)}
                            </td>

                            <td>
                              <strong
                                className={
                                  Number(transaction.balanceAfter) < 0
                                    ? "negative"
                                    : ""
                                }
                              >
                                {formatCurrency(transaction.balanceAfter)}
                              </strong>
                            </td>

                            <td dir="ltr">
                              {transaction.rideId || "—"}
                            </td>

                            <td>
                              {transaction.note || "—"}
                            </td>

                            <td>{formatDate(transaction.createdAt)}</td>
                          </tr>
                        ),
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="statement-section">
              <div className="statement-section-heading">
                <div>
                  <h3>سجل العمولات والحجوزات</h3>
                  <p>
                    سجل تدقيقي لتغيرات العمولات والأرصدة المرتبطة بها.
                  </p>
                </div>

                <span>
                  {formatNumber(ledgerPagination?.total ?? 0)} سجل
                </span>
              </div>

              <div className="statement-table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>نوع العملية</th>
                      <th>المبلغ</th>
                      <th>المستحق بعدها</th>
                      <th>المحجوز بعدها</th>
                      <th>رصيد المحفظة بعدها</th>
                      <th>الرحلة</th>
                      <th>التاريخ</th>
                    </tr>
                  </thead>

                  <tbody>
                    {statement.commissionLedger.items.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="statement-empty">
                          لا توجد سجلات عمولات خلال الفترة المحددة.
                        </td>
                      </tr>
                    ) : (
                      statement.commissionLedger.items.map(
                        (entry: CommissionLedgerEntry) => (
                          <tr key={entry.id}>
                            <td>{ledgerTypeLabel(entry.type)}</td>

                            <td className="statement-amount">
                              {formatCurrency(entry.amount)}
                            </td>

                            <td>
                              {formatCurrency(entry.outstandingAfter)}
                            </td>

                            <td>
                              {formatCurrency(entry.reservedAfter)}
                            </td>

                            <td>
                              <strong
                                className={
                                  Number(entry.walletBalanceAfter) < 0
                                    ? "negative"
                                    : ""
                                }
                              >
                                {formatCurrency(entry.walletBalanceAfter)}
                              </strong>
                            </td>

                            <td dir="ltr">{entry.rideId || "—"}</td>

                            <td>{formatDate(entry.createdAt)}</td>
                          </tr>
                        ),
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="statement-section">
              <div className="statement-section-heading">
                <div>
                  <h3>الرحلات المكتملة</h3>
                  <p>
                    قيمة الرحلة والعمولة وصافي استحقاق السائق وحالة الدفع.
                  </p>
                </div>

                <span>
                  {formatNumber(ridesPagination?.total ?? 0)} رحلة
                </span>
              </div>

              <div className="statement-table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>معرّف الرحلة</th>
                      <th>حالة الرحلة</th>
                      <th>قيمة الرحلة</th>
                      <th>العمولة</th>
                      <th>استحقاق السائق</th>
                      <th>طريقة الدفع</th>
                      <th>حالة الدفع</th>
                      <th>تاريخ الدفع</th>
                    </tr>
                  </thead>

                  <tbody>
                    {statement.rides.items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="statement-empty">
                          لا توجد رحلات خلال الفترة المحددة.
                        </td>
                      </tr>
                    ) : (
                      statement.rides.items.map(
                        (ride: DriverRideStatement) => (
                          <tr key={ride.id}>
                            <td dir="ltr" className="statement-id">
                              {ride.id}
                            </td>

                            <td>{rideStatusLabel(ride.status)}</td>

                            <td className="statement-amount">
                              {formatCurrency(ride.fare)}
                            </td>

                            <td>
                              {formatCurrency(ride.commissionAmount)}
                            </td>

                            <td className="statement-amount">
                              {formatCurrency(ride.driverEarning)}
                            </td>

                            <td>
                              {ride.payment
                                ? paymentMethodLabel(ride.payment.method)
                                : "—"}
                            </td>

                            <td>
                              {ride.payment
                                ? paymentStatusLabel(ride.payment.status)
                                : "لا يوجد سجل دفع"}
                            </td>

                            <td>
                              {formatDate(ride.payment?.paidAt ?? null)}
                            </td>
                          </tr>
                        ),
                      )
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="statement-pagination">
              <span>
                صفحة {formatNumber(page)} من {formatNumber(totalPages)}
              </span>

              <div>
                <button
                  type="button"
                  disabled={loading || page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setError("");
                    setPage((current) => current - 1);
                  }}
                >
                  السابقة
                </button>

                <button
                  type="button"
                  disabled={loading || page >= totalPages || totalPages === 0}
                  onClick={() => {
                    setLoading(true);
                    setError("");
                    setPage((current) => current + 1);
                  }}
                >
                  التالية
                </button>
              </div>
            </div>

            {loading && (
              <div className="statement-updating">
                جارٍ تحديث بيانات الكشف...
              </div>
            )}
          </>
        )}

        <footer className="statement-footer">
          MISHWAR FINANCIAL STATEMENT
        </footer>
      </section>

      <style jsx>{`
        .statement-overlay {
          position: fixed;
          z-index: 200;
          inset: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 18px;
          background: #071b27a8;
          backdrop-filter: blur(3px);
        }

        .statement-dialog {
          display: flex;
          width: min(1120px, 100%);
          max-height: 94vh;
          flex-direction: column;
          overflow-y: auto;
          padding: 22px;
          border: 1px solid #e3ebeb;
          border-radius: 18px;
          background: #f5f8f8;
          color: #173448;
          box-shadow: 0 24px 80px #071b2740;
        }

        .statement-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 15px;
          margin-bottom: 18px;
        }

        .statement-eyebrow {
          color: #0b8e83;
          font-size: 10px;
          font-weight: 800;
          letter-spacing: 1px;
          direction: ltr;
          display: block;
          text-align: right;
        }

        .statement-header h2 {
          margin: 6px 0 0;
          color: #173448;
          font-size: 22px;
        }

        .statement-header p {
          margin: 5px 0 0;
          color: #829098;
          font-size: 12px;
        }

        .statement-close {
          display: grid;
          width: 38px;
          height: 38px;
          flex: 0 0 38px;
          place-items: center;
          border: 1px solid #dbe5e4;
          border-radius: 10px;
          background: #fff;
          color: #52616a;
          font-size: 25px;
          cursor: pointer;
        }

        .statement-driver-card,
        .statement-section {
          margin-bottom: 16px;
          padding: 17px;
          border: 1px solid #e5eded;
          border-radius: 14px;
          background: #fff;
          box-shadow: 0 5px 18px #17344808;
        }

        .statement-driver-heading {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .statement-avatar {
          display: grid;
          width: 46px;
          height: 46px;
          flex: 0 0 46px;
          place-items: center;
          border-radius: 14px;
          background: #dff1ef;
          color: #087f75;
          font-size: 19px;
          font-weight: 800;
        }

        .statement-driver-info {
          display: flex;
          min-width: 0;
          flex: 1;
          flex-direction: column;
          gap: 4px;
        }

        .statement-driver-info h3 {
          margin: 0;
          color: #173448;
          font-size: 15px;
        }

        .statement-driver-info span,
        .statement-driver-info small {
          color: #829098;
          font-size: 11px;
        }

        .statement-driver-info small {
          overflow-wrap: anywhere;
          direction: ltr;
          text-align: right;
        }

        .statement-refresh,
        .statement-primary-button,
        .statement-secondary-button {
          min-height: 36px;
          padding: 7px 12px;
          border-radius: 9px;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }

        .statement-refresh,
        .statement-secondary-button {
          border: 1px solid #c9d8d7;
          background: #fff;
          color: #087f75;
        }

        .statement-primary-button {
          border: 1px solid #087f75;
          background: #087f75;
          color: #fff;
        }

        .statement-refresh:disabled,
        .statement-primary-button:disabled,
        .statement-secondary-button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .statement-balance-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          margin-top: 17px;
        }

        .statement-balance-item {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 7px;
          padding: 12px;
          border: 1px solid #e9eeee;
          border-radius: 10px;
          background: #f8fbfb;
        }

        .statement-balance-item span {
          color: #71808b;
          font-size: 11px;
        }

        .statement-balance-item strong {
          color: #087f75;
          font-size: 15px;
          overflow-wrap: anywhere;
        }

        .statement-balance-item strong.negative {
          color: #b42318;
        }

        .statement-balance-item strong.positive {
          color: #087f75;
        }

        .negative {
          color: #b42318 !important;
        }

        .statement-credit-warning {
          margin-top: 12px;
          padding: 10px 12px;
          border: 1px solid #f2c9c5;
          border-radius: 9px;
          background: #fff4f2;
          color: #9b1c12;
          font-size: 12px;
          font-weight: 700;
        }

        .statement-date-filter {
          display: flex;
          align-items: flex-end;
          gap: 10px;
          flex-wrap: wrap;
          margin-bottom: 12px;
          padding: 14px;
          border: 1px solid #e5eded;
          border-radius: 12px;
          background: #fff;
        }

        .statement-date-filter label {
          display: flex;
          flex: 1 1 170px;
          flex-direction: column;
          gap: 6px;
        }

        .statement-date-filter label span {
          color: #52616a;
          font-size: 11px;
          font-weight: 700;
        }

        .statement-date-filter input {
          width: 100%;
          min-width: 0;
          height: 38px;
          padding: 6px 9px;
          border: 1px solid #dbe5e4;
          border-radius: 8px;
          outline: none;
          background: #fff;
          color: #173448;
          font-size: 12px;
        }

        .statement-date-filter input:focus {
          border-color: #0ea394;
          box-shadow: 0 0 0 3px #0ea3941a;
        }

        .statement-filter-actions {
          display: flex;
          gap: 7px;
        }

        .statement-financial-note {
          display: flex;
          gap: 5px;
          flex-wrap: wrap;
          margin-bottom: 16px;
          padding: 11px 13px;
          border: 1px solid #dcebe9;
          border-radius: 10px;
          background: #f0f9f7;
          color: #526b69;
          font-size: 11px;
          line-height: 1.8;
        }

        .statement-financial-note strong {
          color: #087f75;
        }

        .statement-section-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-wrap: wrap;
          margin-bottom: 13px;
        }

        .statement-section-heading h3 {
          margin: 0;
          color: #173448;
          font-size: 15px;
        }

        .statement-section-heading p {
          margin: 5px 0 0;
          color: #829098;
          font-size: 11px;
          line-height: 1.7;
        }

        .statement-section-heading > span {
          padding: 5px 10px;
          border-radius: 99px;
          background: #dff1ef;
          color: #075e57;
          font-size: 11px;
          white-space: nowrap;
        }

        .statement-table-wrapper {
          width: 100%;
          overflow-x: auto;
          border-radius: 9px;
        }

        .statement-table-wrapper table {
          width: 100%;
          min-width: 850px;
          border-collapse: collapse;
          text-align: right;
          font-size: 11px;
        }

        .statement-table-wrapper th {
          padding: 11px 9px;
          background: #f3f7f7;
          color: #5b6b76;
          font-weight: 700;
          white-space: nowrap;
        }

        .statement-table-wrapper td {
          padding: 12px 9px;
          border-top: 1px solid #e8eeee;
          color: #34495a;
          vertical-align: middle;
          white-space: nowrap;
        }

        .statement-table-wrapper tbody tr:hover td {
          background: #f8fbfb;
        }

        .statement-table-wrapper .statement-amount {
          color: #087f75;
          font-weight: 700;
        }

        .statement-table-wrapper .statement-id {
          direction: ltr;
          text-align: right;
          font-weight: 700;
        }

        .statement-empty {
          padding: 25px 10px !important;
          color: #829098 !important;
          text-align: center;
        }

        .statement-pagination {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          margin: 3px 0 12px;
          color: #71808b;
          font-size: 12px;
        }

        .statement-pagination > div {
          display: flex;
          gap: 8px;
        }

        .statement-pagination button {
          min-height: 34px;
          padding: 6px 12px;
          border: 1px solid #dbe5e4;
          border-radius: 8px;
          background: #fff;
          color: #087f75;
          font-size: 11px;
          font-weight: 700;
        }

        .statement-pagination button:disabled {
          cursor: not-allowed;
          opacity: 0.45;
        }

        .statement-loading,
        .statement-updating {
          padding: 24px 12px;
          color: #71808b;
          text-align: center;
          font-size: 12px;
        }

        .statement-updating {
          padding: 10px;
        }

        .statement-error {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          margin-bottom: 14px;
          padding: 11px 13px;
          border: 1px solid #f2c9c5;
          border-radius: 10px;
          background: #fff4f2;
          color: #9b1c12;
          font-size: 12px;
        }

        .statement-error button {
          border: 0;
          background: transparent;
          color: #9b1c12;
          font-weight: 700;
          white-space: nowrap;
        }

        .statement-footer {
          padding-top: 12px;
          color: #9aa6ad;
          font-size: 9px;
          letter-spacing: 1px;
          text-align: center;
          direction: ltr;
        }

        @media (max-width: 700px) {
          .statement-overlay {
            align-items: flex-end;
            padding: 0;
          }

          .statement-dialog {
            width: 100%;
            max-height: 96vh;
            padding: 15px 12px;
            border-radius: 18px 18px 0 0;
          }

          .statement-header h2 {
            font-size: 19px;
          }

          .statement-balance-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          .statement-date-filter {
            align-items: stretch;
          }

          .statement-date-filter label {
            flex-basis: 100%;
          }

          .statement-filter-actions {
            width: 100%;
          }

          .statement-filter-actions button {
            flex: 1;
          }

          .statement-driver-heading {
            align-items: flex-start;
          }

          .statement-refresh {
            flex: 1 1 100%;
          }

          .statement-error {
            align-items: flex-start;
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
    </div>
  );
}
