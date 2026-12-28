
"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

type LoginStep = "phone" | "password" | "otp" | "setup";
type OtpPurpose = "first-setup" | "new-device";

const LIBYA_PHONE = /^\+2189\d{8}$/;
const OTP_CODE = /^\d{6}$/;

export default function LoginPage() {
  const router = useRouter();

  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");

  const [step, setStep] = useState<LoginStep>("phone");
  const [otpPurpose, setOtpPurpose] = useState<OtpPurpose>("first-setup");

  const [challengeToken, setChallengeToken] = useState("");
  const [checkingSession, setCheckingSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const response = await fetch("/api/auth/admin/session", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        const data = await response.json().catch(() => null) as
          | {
              success?: boolean;
              user?: AdminUser;
              message?: string;
            }
          | null;

        if (!active) return;

        if (
          response.ok &&
          data?.success &&
          data.user?.role === "ADMIN"
        ) {
          router.replace("/dashboard");
          return;
        }

        if (response.status !== 401 && response.status !== 403) {
          setError(data?.message ?? "تعذر التحقق من جلسة الإدارة");
        }
      } catch {
        if (active) {
          setError("تعذر الاتصال بالخادم للتحقق من الجلسة");
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    void restoreSession();

    return () => {
      active = false;
    };
  }, [router]);

  function validatePhone(): string | null {
    const normalizedPhone = phone.trim();

    if (!LIBYA_PHONE.test(normalizedPhone)) {
      return null;
    }

    return normalizedPhone;
  }

  async function requestFirstSetupOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const normalizedPhone = validatePhone();

    if (!normalizedPhone) {
      setError("أدخل رقم هاتف ليبي بصيغة +2189XXXXXXXX");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/admin/otp/request", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ phone: normalizedPhone }),
        credentials: "same-origin",
        cache: "no-store",
      });

      const data = await response.json().catch(() => null) as
        | { message?: string }
        | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "تعذر إرسال رمز التحقق");
      }

      setPhone(normalizedPhone);
      setCode("");
      setPassword("");
      setChallengeToken("");
      setOtpPurpose("first-setup");
      setStep("otp");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء إرسال الرمز",
      );
    } finally {
      setLoading(false);
    }
  }

  async function loginWithPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    const normalizedPhone = validatePhone();

    if (!normalizedPhone) {
      setError("أدخل رقم هاتف ليبي بصيغة +2189XXXXXXXX");
      setStep("phone");
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError("كلمة المرور يجب أن تكون بين 12 و128 حرفاً");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/admin/password/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          phone: normalizedPhone,
          password,
        }),
        credentials: "same-origin",
        cache: "no-store",
      });

      const data = await response.json().catch(() => null) as
        | {
            success?: boolean;
            requiresOtp?: boolean;
            challengeToken?: string;
            expiresInSeconds?: number;
            user?: AdminUser;
            message?: string;
          }
        | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "تعذر تسجيل الدخول");
      }

      if (data?.requiresOtp === true) {
        if (
          typeof data.challengeToken !== "string" ||
          !data.challengeToken
        ) {
          throw new Error("تعذر بدء التحقق الإضافي");
        }

        setChallengeToken(data.challengeToken);
        setOtpPurpose("new-device");
        setCode("");
        setPassword("");
        setStep("otp");
        return;
      }

      if (
        !data?.success ||
        data.user?.role !== "ADMIN"
      ) {
        throw new Error("بيانات جلسة الإدارة غير صالحة");
      }

      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء تسجيل الدخول",
      );
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!OTP_CODE.test(code)) {
      setError("رمز التحقق يجب أن يتكون من 6 أرقام");
      return;
    }

    if (
      otpPurpose === "new-device" &&
      !challengeToken
    ) {
      setError("انتهت صلاحية خطوة التحقق. ابدأ تسجيل الدخول من جديد.");
      return;
    }

    setLoading(true);

    try {
      const body: {
        phone: string;
        code: string;
        challengeToken?: string;
      } = {
        phone: phone.trim(),
        code,
      };

      if (otpPurpose === "new-device") {
        body.challengeToken = challengeToken;
      }

      const response = await fetch("/api/auth/admin/otp/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        credentials: "same-origin",
        cache: "no-store",
      });

      const data = await response.json().catch(() => null) as
        | {
            success?: boolean;
            setupRequired?: boolean;
            challengeToken?: string;
            user?: AdminUser;
            message?: string;
          }
        | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "رمز التحقق غير صحيح");
      }

      if (data?.setupRequired === true) {
        if (
          typeof data.challengeToken !== "string" ||
          !data.challengeToken
        ) {
          throw new Error("تعذر بدء إعداد كلمة المرور");
        }

        setChallengeToken(data.challengeToken);
        setCode("");
        setStep("setup");
        return;
      }

      if (
        !data?.success ||
        data.user?.role !== "ADMIN"
      ) {
        throw new Error("تعذر تأكيد صلاحيات حساب الإدارة");
      }

      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء التحقق",
      );
    } finally {
      setLoading(false);
    }
  }

  async function setupPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!challengeToken) {
      setError("انتهت صلاحية خطوة الإعداد. ابدأ من جديد.");
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError("كلمة المرور يجب أن تكون بين 12 و128 حرفاً");
      return;
    }

    if (password !== confirmPassword) {
      setError("كلمتا المرور غير متطابقتين");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/admin/password/setup", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          challengeToken,
          password,
        }),
        credentials: "same-origin",
        cache: "no-store",
      });

      const data = await response.json().catch(() => null) as
        | {
            success?: boolean;
            user?: AdminUser;
            message?: string;
          }
        | null;

      if (!response.ok) {
        throw new Error(data?.message ?? "تعذر إعداد كلمة المرور");
      }

      if (
        !data?.success ||
        data.user?.role !== "ADMIN"
      ) {
        throw new Error("تعذر إنشاء جلسة الإدارة");
      }

      setPassword("");
      setConfirmPassword("");
      setChallengeToken("");

      router.replace("/dashboard");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء إعداد كلمة المرور",
      );
    } finally {
      setLoading(false);
    }
  }

  function returnToPhone() {
    setStep("phone");
    setPassword("");
    setConfirmPassword("");
    setCode("");
    setChallengeToken("");
    setError("");
  }

  function returnToPassword() {
    setStep("password");
    setPassword("");
    setCode("");
    setChallengeToken("");
    setError("");
  }

  const heading = checkingSession
    ? "جارٍ التحقق من الجلسة"
    : step === "phone"
      ? "مرحباً بك"
      : step === "password"
        ? "تسجيل دخول المدير"
        : step === "otp"
          ? "التحقق من الهوية"
          : "إنشاء كلمة المرور";

  const description = checkingSession
    ? "يرجى الانتظار، نتحقق من صلاحية حساب الإدارة."
    : step === "phone"
      ? "أدخل رقم هاتف حساب الإدارة للمتابعة."
      : step === "password"
        ? "أدخل كلمة المرور للمتابعة إلى لوحة الإدارة."
        : step === "otp"
          ? otpPurpose === "new-device"
            ? `أدخل رمز التحقق المرسل إلى ${phone} لتأكيد الجهاز الجديد.`
            : `أدخل رمز التحقق المرسل إلى ${phone} لإعداد حساب الإدارة لأول مرة.`
          : "أنشئ كلمة مرور قوية لحماية حساب الإدارة.";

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
          <h2>{heading}</h2>
          <p>{description}</p>
        </div>

        {!checkingSession && step === "phone" && (
          <form
            className="login-form"
            onSubmit={(event) => {
              event.preventDefault();
              const normalizedPhone = validatePhone();

              if (!normalizedPhone) {
                setError("أدخل رقم هاتف ليبي بصيغة +2189XXXXXXXX");
                return;
              }

              setPhone(normalizedPhone);
              setError("");
              setStep("password");
            }}
          >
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
              متابعة
            </button>

            <button
              className="login-button"
              type="button"
              disabled={loading}
              onClick={(event) => {
                const form = event.currentTarget.form;

                if (form) {
                  void requestFirstSetupOtp(
                    {
                      preventDefault: () => undefined,
                    } as FormEvent<HTMLFormElement>,
                  );
                }
              }}
            >
              إعداد كلمة المرور لأول مرة
            </button>
          </form>
        )}

        {!checkingSession && step === "password" && (
          <form className="login-form" onSubmit={loginWithPassword}>
            <div className="form-group">
              <label htmlFor="login-phone">رقم الهاتف</label>
              <input
                id="login-phone"
                type="tel"
                dir="ltr"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">كلمة المرور</label>
              <input
                id="password"
                type="password"
                dir="ltr"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={loading}
              />
            </div>

            <button
              className="login-button"
              type="submit"
              disabled={loading}
            >
              {loading ? "جارٍ تسجيل الدخول..." : "تسجيل الدخول"}
            </button>

            <button
              className="login-button"
              type="button"
              disabled={loading}
              onClick={returnToPhone}
            >
              تغيير رقم الهاتف
            </button>
          </form>
        )}

        {!checkingSession && step === "otp" && (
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
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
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
              {loading ? "جارٍ التحقق..." : "تأكيد الرمز"}
            </button>

            <button
              className="login-button"
              type="button"
              disabled={loading}
              onClick={
                otpPurpose === "new-device"
                  ? returnToPassword
                  : returnToPhone
              }
            >
              رجوع
            </button>
          </form>
        )}

        {!checkingSession && step === "setup" && (
          <form className="login-form" onSubmit={setupPassword}>
            <div className="form-group">
              <label htmlFor="new-password">كلمة المرور الجديدة</label>
              <input
                id="new-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={loading}
              />
            </div>

            <div className="form-group">
              <label htmlFor="confirm-password">تأكيد كلمة المرور</label>
              <input
                id="confirm-password"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={12}
                maxLength={128}
                required
                disabled={loading}
              />
            </div>

            <p style={{ color: "#718096", fontSize: 12, lineHeight: 1.8 }}>
              يجب أن تتكون كلمة المرور من 12 حرفاً على الأقل.
            </p>

            <button
              className="login-button"
              type="submit"
              disabled={loading}
            >
              {loading ? "جارٍ حفظ كلمة المرور..." : "حفظ كلمة المرور"}
            </button>
          </form>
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
