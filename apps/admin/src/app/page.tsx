"use client";

import { FormEvent, useState } from "react";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

interface ApiError {
  message?: string;
}

export default function LoginPage() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "otp" | "success">(
    "phone",
  );
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function requestOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const normalizedPhone = phone.trim();

    if (!/^\+2189\d{8}$/.test(normalizedPhone)) {
      setError("أدخل رقم هاتف ليبي بصيغة +2189XXXXXXXX");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        "/api/auth/admin/otp/request",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phone: normalizedPhone,
          }),
        },
      );

      const data = (await response.json().catch(() => null)) as
        | ApiError
        | null;

      if (!response.ok) {
        throw new Error(
          data?.message ?? "تعذر إرسال رمز التحقق",
        );
      }

      setPhone(normalizedPhone);
      setStep("otp");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء إرسال الرمز",
      );
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!/^\d{6}$/.test(code)) {
      setError("رمز التحقق يجب أن يتكون من 6 أرقام");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch(
        "/api/auth/admin/otp/verify",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phone,
            code,
          }),
        },
      );

      const data = (await response.json().catch(() => null)) as
        | {
            message?: string;
            success?: boolean;
            user?: AdminUser;
          }
        | null;

      if (!response.ok) {
        throw new Error(
          data?.message ?? "رمز التحقق غير صحيح",
        );
      }

      if (!data?.success || data.user?.role !== "ADMIN") {
        throw new Error("تعذر تأكيد صلاحيات حساب الإدارة");
      }

      setUser(data.user);
      setStep("success");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء التحقق",
      );
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    setLoading(true);
    setError("");

    try {
      await fetch("/api/auth/admin/logout", {
        method: "POST",
      });

      setUser(null);
      setCode("");
      setPhone("");
      setStep("phone");
    } catch {
      setError("تعذر تسجيل الخروج");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <section className="login-card">
        <div className="brand">
          <div className="brand-mark">م</div>
          <div>
            <h1>MISHWAR</h1>
            <p>منصة مشوار لإدارة النقل الذكي</p>
          </div>
        </div>

        <div className="login-heading">
          <span className="login-label">ADMINISTRATION</span>

          <h2>
            {step === "success"
              ? "تم تسجيل الدخول"
              : "مرحباً بعودتك"}
          </h2>

          <p>
            {step === "phone" &&
              "أدخل رقم هاتف حساب الإدارة للمتابعة."}

            {step === "otp" &&
              `أدخل رمز التحقق المرسل إلى ${phone}.`}

            {step === "success" &&
              "تم التحقق من حساب الإدارة بنجاح."}
          </p>
        </div>

        {step === "phone" && (
          <form className="login-form" onSubmit={requestOtp}>
            <div className="form-group">
              <label htmlFor="phone">رقم الهاتف</label>

              <input
                id="phone"
                name="phone"
                type="tel"
                inputMode="tel"
                dir="ltr"
                placeholder="+2189XXXXXXXX"
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                required
                disabled={loading}
              />
            </div>

            <button
              className="login-button"
              type="submit"
              disabled={loading}
            >
              {loading
                ? "جارٍ إرسال الرمز..."
                : "إرسال رمز التحقق"}
            </button>
          </form>
        )}

        {step === "otp" && (
          <form className="login-form" onSubmit={verifyOtp}>
            <div className="form-group">
              <label htmlFor="code">رمز التحقق</label>

              <input
                id="code"
                name="code"
                type="text"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                placeholder="000000"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) =>
                  setCode(
                    event.target.value
                      .replace(/\D/g, "")
                      .slice(0, 6),
                  )
                }
                required
                disabled={loading}
              />
            </div>

            <button
              className="login-button"
              type="submit"
              disabled={loading}
            >
              {loading
                ? "جارٍ التحقق..."
                : "تأكيد الدخول"}
            </button>

            <button
              className="login-button"
              type="button"
              disabled={loading}
              onClick={() => {
                setCode("");
                setError("");
                setStep("phone");
              }}
            >
              تغيير رقم الهاتف
            </button>
          </form>
        )}

        {step === "success" && user && (
          <div className="login-form">
            <div className="form-group">
              <label>الحساب الإداري</label>

              <input
                value={user.fullName || user.phone}
                readOnly
                dir="auto"
              />
            </div>

            <div className="form-group">
              <label>الصلاحية</label>

              <input value="مدير النظام" readOnly />
            </div>

            <p>
              جلسة الإدارة جاهزة. واجهة لوحة التحكم لم تُربط
              بعد، ولن نعرض بيانات تشغيل غير متصلة بالخادم.
            </p>

            <button
              className="login-button"
              type="button"
              onClick={logout}
              disabled={loading}
            >
              {loading ? "جارٍ تسجيل الخروج..." : "تسجيل الخروج"}
            </button>
          </div>
        )}

        {error && (
          <p
            role="alert"
            style={{
              marginTop: 18,
              color: "#c0392b",
              fontSize: 13,
              lineHeight: 1.8,
            }}
          >
            {error}
          </p>
        )}

        <div className="login-footer">
          <span>نظام إدارة مشوار</span>
          <span>الإصدار الأول</span>
        </div>
      </section>

      <aside className="login-decoration">
        <div className="decoration-content">
          <span>إدارة مركزية</span>

          <h2>
            كل عمليات مشوار
            <br />
            في مكان واحد.
          </h2>

          <p>
            منصة موحدة لمتابعة الرحلات والسائقين والركاب
            وإدارة عمليات التشغيل.
          </p>

          <div className="decoration-line" />

          <span className="decoration-caption">
            MISHWAR ADMINISTRATION PLATFORM
          </span>
        </div>
      </aside>
    </main>
  );
}
