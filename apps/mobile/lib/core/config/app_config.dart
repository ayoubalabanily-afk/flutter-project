enum AppEnvironment {
  development,
  staging,
  production,
}

abstract final class AppConfig {
  static const String _environment = String.fromEnvironment(
    'APP_ENV',
    defaultValue: 'development',
  );

  static const String apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static const String mapboxAccessToken = String.fromEnvironment(
    'MAPBOX_ACCESS_TOKEN',
    defaultValue: '',
  );

  static AppEnvironment get environment {
    switch (_environment) {
      case 'development':
        return AppEnvironment.development;
      case 'staging':
        return AppEnvironment.staging;
      case 'production':
        return AppEnvironment.production;
      default:
        return AppEnvironment.development;
    }
  }

  static bool get isDevelopment =>
      environment == AppEnvironment.development;

  static bool get isProduction =>
      environment == AppEnvironment.production;

  static bool get isMapboxConfigured =>
      mapboxAccessToken.trim().isNotEmpty;

  static bool get isApiConfigured =>
      apiBaseUrl.trim().isNotEmpty;
}
