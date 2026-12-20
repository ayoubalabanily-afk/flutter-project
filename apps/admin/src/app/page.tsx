export default function LoginPage() {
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
          <h2>مرحباً بعودتك</h2>
          <p>سجّل الدخول للوصول إلى لوحة إدارة مشوار.</p>
        </div>

        <form className="login-form">
          <div className="form-group">
            <label htmlFor="email">البريد الإلكتروني</label>
            <input
              id="email"
              name="email"
              type="email"
              placeholder="admin@example.com"
              autoComplete="username"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">كلمة المرور</label>
            <input
              id="password"
              name="password"
              type="password"
              placeholder="أدخل كلمة المرور"
              autoComplete="current-password"
              required
            />
          </div>

          <button className="login-button" type="button" disabled>
            سيتم تفعيل تسجيل الدخول بعد ربط الخادم
          </button>
        </form>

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
