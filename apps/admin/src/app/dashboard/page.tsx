
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface AdminUser {
  id: string;
  phone: string;
  fullName: string | null;
  role: string;
}

export default function AdminDashboardPage() {
  const router = useRouter();

  const [user, setUser] = useState<AdminUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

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

  async function logout() {
    setLoggingOut(true);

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

  if (checking) {
    return (
      <main style={styles.center}>
        جارٍ التحقق من صلاحيات المدير...
      </main>
    );
  }

  if (!user) {
    return (
      <main style={styles.center}>
        {error || "جارٍ تحويلك إلى صفحة الدخول..."}
      </main>
    );
  }

  return (
    <main dir="rtl" style={styles.page}>
      <div style={styles.container}>
        <header style={styles.header}>
          <div>
            <div style={styles.brand}>MISHWAR</div>
            <h1 style={styles.title}>لوحة الإدارة</h1>
            <p style={styles.subtitle}>
              إدارة ومتابعة عمليات منصة مشوار.
            </p>
          </div>

          <button
            type="button"
            onClick={logout}
            disabled={loggingOut}
            style={styles.logout}
          >
            {loggingOut ? "جارٍ الخروج..." : "تسجيل الخروج"}
          </button>
        </header>

        <section style={styles.welcome}>
          <div>
            <div style={styles.welcomeLabel}>مرحباً بك</div>
            <h2 style={styles.welcomeTitle}>
              {user.fullName || user.phone}
            </h2>
            <p style={styles.welcomeText}>
              أنت مسجل الدخول بصلاحية مدير النظام.
            </p>
          </div>

          <div style={styles.adminMark}>م</div>
        </section>

        <h2 style={styles.sectionTitle}>أقسام الإدارة</h2>

        <section style={styles.grid}>
          <button
            type="button"
            onClick={() => router.push("/drivers/applications")}
            style={styles.module}
          >
            <span style={styles.moduleIcon}>🚘</span>
            <strong style={styles.moduleTitle}>
              طلبات السائقين
            </strong>
            <span style={styles.moduleText}>
              مراجعة طلبات الانضمام وبيانات السائقين والمستندات.
            </span>
            <span style={styles.moduleLink}>
              فتح القسم ←
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push("/users")}
            style={styles.module}
          >
            <span style={styles.moduleIcon}>👥</span>
            <strong style={styles.moduleTitle}>
              إدارة المستخدمين
            </strong>
            <span style={styles.moduleText}>
              إدارة حسابات الركاب والسائقين ومراجعة حالتها.
            </span>
            <span style={styles.moduleLink}>
              فتح القسم ←
            </span>
          </button>

          <button
            type="button"
            onClick={() => router.push("/rides")}
            style={styles.module}
          >
            <span style={styles.moduleIcon}>🚕</span>
            <strong style={styles.moduleTitle}>
              إدارة الرحلات
            </strong>
            <span style={styles.moduleText}>
              متابعة الرحلات والبحث والفلترة وعرض تفاصيل الرحلات
              والمدفوعات والتسعير المسجل.
            </span>
            <span style={styles.moduleLink}>
              فتح القسم ←
            </span>
          </button>

          <div style={styles.disabledModule}>
            <span style={styles.moduleIcon}>💳</span>
            <strong style={styles.moduleTitle}>
              المالية والمحفظة
            </strong>
            <span style={styles.moduleText}>
              متابعة المدفوعات والأرصدة والعمليات المالية.
            </span>
            <span style={styles.comingSoon}>
              لم يُربط بعد
            </span>
          </div>
        </section>

        {error && (
          <p role="alert" style={styles.error}>
            {error}
          </p>
        )}

        <footer style={styles.footer}>
          MISHWAR ADMINISTRATION PLATFORM
        </footer>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#f4f7f9",
    color: "#173448",
    padding: "32px 20px",
    fontFamily: "Arial, sans-serif",
  },
  container: {
    maxWidth: 1180,
    margin: "0 auto",
  },
  center: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#f4f7f9",
    color: "#173448",
    fontFamily: "Arial, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 16,
    marginBottom: 30,
  },
  brand: {
    color: "#55b9ad",
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: 2,
    marginBottom: 8,
  },
  title: {
    fontSize: 28,
    margin: 0,
  },
  subtitle: {
    color: "#71808b",
    fontSize: 14,
    marginTop: 9,
  },
  logout: {
    background: "#fff",
    color: "#173448",
    border: "1px solid #dce4e9",
    borderRadius: 9,
    padding: "11px 17px",
    fontWeight: 700,
    cursor: "pointer",
  },
  welcome: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 20,
    background: "#173448",
    color: "#fff",
    borderRadius: 17,
    padding: "27px 25px",
    marginBottom: 32,
  },
  welcomeLabel: {
    color: "#8ed8ce",
    fontSize: 13,
    fontWeight: 700,
  },
  welcomeTitle: {
    fontSize: 22,
    margin: "10px 0",
  },
  welcomeText: {
    color: "#d2e0e7",
    fontSize: 13,
    margin: 0,
  },
  adminMark: {
    width: 58,
    height: 58,
    borderRadius: 16,
    background: "#55b9ad",
    color: "#173448",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 28,
    fontWeight: 800,
    flexShrink: 0,
  },
  sectionTitle: {
    fontSize: 19,
    marginBottom: 17,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 15,
  },
  module: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    textAlign: "right",
    gap: 12,
    minHeight: 205,
    padding: 20,
    border: "1px solid #dce8e7",
    borderRadius: 14,
    background: "#fff",
    color: "#173448",
    cursor: "pointer",
    fontFamily: "inherit",
    width: "100%",
  },
  disabledModule: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    textAlign: "right",
    gap: 12,
    minHeight: 205,
    padding: 20,
    border: "1px solid #e8edf1",
    borderRadius: 14,
    background: "#fff",
    color: "#71808b",
    opacity: 0.8,
  },
  moduleIcon: {
    fontSize: 27,
  },
  moduleTitle: {
    fontSize: 16,
    color: "#173448",
  },
  moduleText: {
    fontSize: 13,
    lineHeight: 1.8,
    color: "#71808b",
  },
  moduleLink: {
    color: "#087f75",
    fontSize: 13,
    fontWeight: 800,
    marginTop: "auto",
  },
  comingSoon: {
    color: "#8a969e",
    fontSize: 12,
    fontWeight: 700,
    marginTop: "auto",
  },
  error: {
    color: "#b42318",
    marginTop: 20,
  },
  footer: {
    textAlign: "center",
    color: "#9aa6ad",
    fontSize: 11,
    letterSpacing: 1,
    marginTop: 45,
  },
};
