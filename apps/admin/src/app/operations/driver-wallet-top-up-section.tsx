
"use client";

import { useState } from "react";
import {
  adminOperationsApi,
  type OperationsDriver,
  type TopUpResult,
} from "@/lib/admin-operations";

interface DriverWalletTopUpSectionProps {
  driver: OperationsDriver;
  onClose: () => void;
  onSuccess: () => void;
}

const currencyFormat = new Intl.NumberFormat("ar-LY", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatCurrency(value: string): string {
  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return `${value} د.ل`;
  }

  return `${currencyFormat.format(amount)} د.ل`;
}

export default function DriverWalletTopUpSection({
  driver,
  onClose,
  onSuccess,
}: DriverWalletTopUpSectionProps) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");

  const [confirmation, setConfirmation] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [attempted, setAttempted] = useState(false);

  const [error, setError] = useState("");
  const [result, setResult] = useState<TopUpResult | null>(null);

  const balanceBefore = Number(driver.walletBalance);
  const amountValue = Number(amount);

  const previewBalance =
    Number.isFinite(balanceBefore) &&
    Number.isFinite(amountValue)
      ? balanceBefore + amountValue
      : null;

  function closeModal() {
    if (attempted && !result) return;
    onClose();
  }

  function reviewTopUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const normalizedAmount = amount.trim();
    const normalizedNote = note.trim();
    const normalizedReference = reference.trim();

    if (!/^\d{1,9}(\.\d{1,2})?$/.test(normalizedAmount)) {
      setError("أدخل مبلغاً صحيحاً بحد أقصى منزلتين عشريتين.");
      return;
    }

    const parsedAmount = Number(normalizedAmount);

    if (
      !Number.isFinite(parsedAmount) ||
      parsedAmount <= 0 ||
      parsedAmount > 1000000
    ) {
      setError("يجب أن يكون المبلغ أكبر من صفر ولا يتجاوز مليون دينار.");
      return;
    }

    if (normalizedNote.length < 3 || normalizedNote.length > 500) {
      setError("سبب الشحن مطلوب، ويجب أن يكون بين 3 و500 حرف.");
      return;
    }

    if (normalizedReference.length > 120) {
      setError("المرجع يجب ألا يتجاوز 120 حرفاً.");
      return;
    }

    if (!Number.isFinite(balanceBefore)) {
      setError("تعذر قراءة رصيد السائق الحالي.");
      return;
    }

    if (!globalThis.crypto?.randomUUID) {
      setError("تعذر إنشاء مفتاح آمن للعملية. حدّث المتصفح وحاول مجدداً.");
      return;
    }

    setAmount(normalizedAmount);
    setNote(normalizedNote);
    setReference(normalizedReference);
    setIdempotencyKey(globalThis.crypto.randomUUID());
    setConfirmation(true);
  }

  async function confirmTopUp() {
    if (!confirmation || !idempotencyKey || submitting || result) {
      return;
    }

    setSubmitting(true);
    setAttempted(true);
    setError("");

    try {
      const response = await adminOperationsApi.topUpDriverWallet(
        driver.id,
        {
          amount,
          note: note.trim(),
          ...(reference.trim()
            ? { reference: reference.trim() }
            : {}),
          idempotencyKey,
        },
      );

      setResult(response);
      onSuccess();
    } catch (exception: unknown) {
      setError(
        exception instanceof Error
          ? exception.message
          : "تعذر تنفيذ عملية الشحن.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function editDetails() {
    if (attempted || submitting) return;

    setConfirmation(false);
    setIdempotencyKey("");
    setError("");
  }

  return (
    <div
      className="top-up-overlay"
      dir="rtl"
      role="presentation"
    >
      <section
        className="top-up-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="top-up-title"
      >
        <div className="top-up-header">
          <div>
            <h2 id="top-up-title">شحن محفظة السائق</h2>
            <p>تنفيذ عملية مالية موثقة على محفظة السائق.</p>
          </div>

          <button
            type="button"
            className="top-up-close"
            onClick={closeModal}
            disabled={attempted && !result}
            aria-label="إغلاق النافذة"
          >
            ×
          </button>
        </div>

        <div className="top-up-driver">
          <div className="top-up-avatar">س</div>

          <div className="top-up-driver-details">
            <strong>
              {driver.user.fullName || "بدون اسم"}
            </strong>

            <span dir="ltr">{driver.user.phone}</span>
            <small dir="ltr">{driver.id}</small>
          </div>

          <div className="top-up-current-balance">
            <span>الرصيد الحالي</span>
            <strong>{formatCurrency(driver.walletBalance)}</strong>
          </div>
        </div>

        {result ? (
          <div className="top-up-success" role="status">
            <div className="top-up-success-icon">✓</div>

            <h3>تم شحن المحفظة بنجاح</h3>

            <div className="top-up-result-grid">
              <div>
                <span>مبلغ الشحن</span>
                <strong>{formatCurrency(result.amount)}</strong>
              </div>

              <div>
                <span>الرصيد السابق</span>
                <strong>{formatCurrency(result.balanceBefore)}</strong>
              </div>

              <div>
                <span>الرصيد الجديد</span>
                <strong>{formatCurrency(result.balanceAfter)}</strong>
              </div>

              <div>
                <span>رقم حركة المحفظة</span>
                <strong dir="ltr">{result.walletTransactionId}</strong>
              </div>
            </div>

            <p>
              تم تسجيل العملية في سجل المحفظة وسجل التدقيق.
            </p>

            <button
              type="button"
              className="top-up-primary-button"
              onClick={onClose}
            >
              إغلاق
            </button>
          </div>
        ) : confirmation ? (
          <div className="top-up-confirmation">
            <h3>مراجعة وتأكيد الشحن</h3>

            <p>
              راجع البيانات التالية قبل اعتماد العملية.
            </p>

            <div className="top-up-confirmation-card">
              <div>
                <span>السائق</span>
                <strong>
                  {driver.user.fullName || driver.user.phone}
                </strong>
              </div>

              <div>
                <span>مبلغ الشحن</span>
                <strong>{formatCurrency(amount)}</strong>
              </div>

              <div>
                <span>الرصيد قبل الشحن</span>
                <strong>{formatCurrency(driver.walletBalance)}</strong>
              </div>

              <div>
                <span>الرصيد بعد الشحن المتوقع</span>
                <strong className="top-up-new-balance">
                  {previewBalance === null
                    ? "—"
                    : formatCurrency(previewBalance.toFixed(2))}
                </strong>
              </div>

              <div>
                <span>سبب الشحن</span>
                <strong>{note}</strong>
              </div>

              {reference && (
                <div>
                  <span>مرجع العملية</span>
                  <strong>{reference}</strong>
                </div>
              )}
            </div>

            <div className="top-up-warning">
              <strong>تنبيه:</strong>
              <span>
                عند التأكيد سيُضاف المبلغ إلى رصيد السائق
                وتُسجل حركة مالية دائمة باسم المدير المنفذ.
              </span>
            </div>

            {error && (
              <div className="top-up-error" role="alert">
                {error}
                {attempted && (
                  <p>
                    أعد المحاولة من نفس النافذة حتى لا تنشئ
                    عملية شحن مكررة بمفتاح جديد.
                  </p>
                )}
              </div>
            )}

            <div className="top-up-actions">
              {!attempted && (
                <button
                  type="button"
                  className="top-up-secondary-button"
                  onClick={editDetails}
                  disabled={submitting}
                >
                  تعديل البيانات
                </button>
              )}

              <button
                type="button"
                className="top-up-primary-button"
                onClick={confirmTopUp}
                disabled={submitting}
              >
                {submitting
                  ? "جارٍ تنفيذ الشحن..."
                  : attempted
                    ? "إعادة المحاولة بنفس رقم العملية"
                    : "تأكيد وتنفيذ الشحن"}
              </button>
            </div>
          </div>
        ) : (
          <form className="top-up-form" onSubmit={reviewTopUp}>
            <label className="top-up-field">
              <span>مبلغ الشحن (د.ل)</span>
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

            <label className="top-up-field">
              <span>سبب الشحن</span>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="اكتب سبب إضافة الرصيد..."
                minLength={3}
                maxLength={500}
                rows={3}
                required
              />
              <small>{note.length} / 500</small>
            </label>

            <label className="top-up-field">
              <span>مرجع العملية (اختياري)</span>
              <input
                type="text"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="رقم إيصال أو مرجع داخلي"
                maxLength={120}
              />
            </label>

            {error && (
              <div className="top-up-error" role="alert">
                {error}
              </div>
            )}

            <div className="top-up-actions">
              <button
                type="button"
                className="top-up-secondary-button"
                onClick={onClose}
              >
                إلغاء
              </button>

              <button
                type="submit"
                className="top-up-primary-button"
              >
                مراجعة الشحن
              </button>
            </div>
          </form>
        )}
      </section>

      <style jsx>{`
        .top-up-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 18px;
          background: rgba(15, 29, 39, 0.58);
          overflow-y: auto;
        }

        .top-up-modal {
          width: 100%;
          max-width: 540px;
          max-height: calc(100vh - 36px);
          overflow-y: auto;
          padding: 22px;
          border: 1px solid #e4ebeb;
          border-radius: 17px;
          background: #fff;
          box-shadow: 0 20px 60px rgba(15, 29, 39, 0.22);
        }

        .top-up-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 20px;
        }

        .top-up-header h2 {
          margin: 0;
          color: #20333c;
          font-size: 19px;
          font-weight: 800;
        }

        .top-up-header p {
          margin: 6px 0 0;
          color: #71818a;
          font-size: 12px;
          line-height: 1.7;
        }

        .top-up-close {
          width: 34px;
          height: 34px;
          flex: 0 0 auto;
          border: 1px solid #e5ebeb;
          border-radius: 9px;
          background: #fff;
          color: #61717a;
          font-size: 23px;
          cursor: pointer;
        }

        .top-up-close:disabled {
          cursor: not-allowed;
          opacity: 0.4;
        }

        .top-up-driver {
          display: flex;
          align-items: center;
          gap: 11px;
          padding: 13px;
          border: 1px solid #e4eeee;
          border-radius: 12px;
          background: #f8fbfb;
          margin-bottom: 20px;
        }

        .top-up-avatar {
          display: grid;
          width: 42px;
          height: 42px;
          flex: 0 0 auto;
          place-items: center;
          border-radius: 50%;
          background: #dff2ef;
          color: #087f75;
          font-size: 18px;
          font-weight: 800;
        }

        .top-up-driver-details {
          display: flex;
          min-width: 0;
          flex: 1;
          flex-direction: column;
          gap: 3px;
        }

        .top-up-driver-details strong {
          overflow-wrap: anywhere;
          color: #263b44;
          font-size: 13px;
        }

        .top-up-driver-details span {
          color: #647780;
          font-size: 12px;
        }

        .top-up-driver-details small {
          overflow-wrap: anywhere;
          color: #96a3a8;
          font-size: 9px;
        }

        .top-up-current-balance {
          display: flex;
          flex: 0 0 auto;
          flex-direction: column;
          gap: 5px;
          text-align: left;
        }

        .top-up-current-balance span {
          color: #7a898f;
          font-size: 10px;
        }

        .top-up-current-balance strong {
          color: #087f75;
          font-size: 13px;
        }

        .top-up-form {
          display: flex;
          flex-direction: column;
          gap: 15px;
        }

        .top-up-field {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .top-up-field > span {
          color: #354b54;
          font-size: 12px;
          font-weight: 700;
        }

        .top-up-field input,
        .top-up-field textarea {
          width: 100%;
          box-sizing: border-box;
          border: 1px solid #dce6e6;
          border-radius: 9px;
          outline: none;
          padding: 11px 12px;
          background: #fff;
          color: #263b44;
          font-family: inherit;
          font-size: 13px;
          transition: border-color 0.15s ease;
        }

        .top-up-field input:focus,
        .top-up-field textarea:focus {
          border-color: #55b9ad;
        }

        .top-up-field textarea {
          resize: vertical;
          line-height: 1.7;
        }

        .top-up-field small {
          color: #89979c;
          font-size: 10px;
          text-align: left;
        }

        .top-up-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          margin-top: 5px;
        }

        .top-up-primary-button,
        .top-up-secondary-button {
          min-height: 42px;
          padding: 0 17px;
          border-radius: 9px;
          font-family: inherit;
          font-size: 12px;
          font-weight: 800;
          cursor: pointer;
        }

        .top-up-primary-button {
          flex: 1;
          border: 1px solid #55b9ad;
          background: #55b9ad;
          color: #fff;
        }

        .top-up-primary-button:hover:not(:disabled) {
          background: #329f94;
        }

        .top-up-secondary-button {
          border: 1px solid #dce6e6;
          background: #fff;
          color: #53666e;
        }

        .top-up-primary-button:disabled,
        .top-up-secondary-button:disabled {
          cursor: not-allowed;
          opacity: 0.55;
        }

        .top-up-confirmation h3,
        .top-up-success h3 {
          margin: 0 0 7px;
          color: #263b44;
          font-size: 16px;
          font-weight: 800;
        }

        .top-up-confirmation > p {
          margin: 0 0 15px;
          color: #71818a;
          font-size: 12px;
        }

        .top-up-confirmation-card {
          display: flex;
          flex-direction: column;
          gap: 12px;
          padding: 14px;
          border: 1px solid #e3ebeb;
          border-radius: 11px;
          background: #fbfdfd;
        }

        .top-up-confirmation-card > div {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }

        .top-up-confirmation-card span {
          color: #71818a;
          font-size: 11px;
        }

        .top-up-confirmation-card strong {
          max-width: 65%;
          overflow-wrap: anywhere;
          color: #334a53;
          font-size: 12px;
          text-align: left;
        }

        .top-up-confirmation-card .top-up-new-balance {
          color: #087f75;
          font-size: 14px;
        }

        .top-up-warning {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          margin-top: 13px;
          padding: 11px;
          border: 1px solid #f0e5c8;
          border-radius: 9px;
          background: #fffaf0;
          color: #77633b;
          font-size: 11px;
          line-height: 1.8;
        }

        .top-up-error {
          margin-top: 12px;
          padding: 11px;
          border: 1px solid #f0cccc;
          border-radius: 9px;
          background: #fff6f6;
          color: #a33e3e;
          font-size: 12px;
          line-height: 1.7;
          overflow-wrap: anywhere;
        }

        .top-up-error p {
          margin: 6px 0 0;
          font-size: 11px;
        }

        .top-up-confirmation .top-up-actions {
          margin-top: 15px;
        }

        .top-up-success {
          text-align: center;
        }

        .top-up-success-icon {
          display: grid;
          width: 48px;
          height: 48px;
          place-items: center;
          margin: 0 auto 13px;
          border-radius: 50%;
          background: #e1f4ef;
          color: #087f75;
          font-size: 25px;
          font-weight: 800;
        }

        .top-up-success > p {
          margin: 13px 0;
          color: #71818a;
          font-size: 11px;
        }

        .top-up-result-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
          margin-top: 17px;
          text-align: right;
        }

        .top-up-result-grid > div {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 6px;
          padding: 11px;
          border: 1px solid #e4ebeb;
          border-radius: 9px;
          background: #fbfdfd;
        }

        .top-up-result-grid span {
          color: #7b898f;
          font-size: 10px;
        }

        .top-up-result-grid strong {
          overflow-wrap: anywhere;
          color: #344b54;
          font-size: 12px;
        }

        .top-up-success > .top-up-primary-button {
          width: 100%;
          margin-top: 16px;
        }

        @media (max-width: 520px) {
          .top-up-overlay {
            align-items: flex-start;
            padding: 10px;
          }

          .top-up-modal {
            max-height: calc(100vh - 20px);
            padding: 16px;
          }

          .top-up-driver {
            flex-wrap: wrap;
          }

          .top-up-current-balance {
            width: 100%;
            padding-top: 8px;
            border-top: 1px solid #e4eeee;
            text-align: right;
          }

          .top-up-result-grid {
            grid-template-columns: 1fr;
          }

          .top-up-actions {
            flex-direction: column;
          }

          .top-up-primary-button,
          .top-up-secondary-button {
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}
