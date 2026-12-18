import 'package:mishwar/l10n/app_localizations.dart';

abstract final class AppStrings {
  static String appName(AppLocalizations l10n) => l10n.appName;

  static String welcome(AppLocalizations l10n) => l10n.welcome;

  static String continueText(AppLocalizations l10n) =>
      l10n.continueText;

  static String cancel(AppLocalizations l10n) => l10n.cancel;

  static String confirm(AppLocalizations l10n) => l10n.confirm;

  static String retry(AppLocalizations l10n) => l10n.retry;

  static String loading(AppLocalizations l10n) => l10n.loading;

  static String error(AppLocalizations l10n) => l10n.error;

  static String networkError(AppLocalizations l10n) =>
      l10n.networkError;

  static String passenger(AppLocalizations l10n) => l10n.passenger;

  static String driver(AppLocalizations l10n) => l10n.driver;

  static String trip(AppLocalizations l10n) => l10n.trip;

  static String tripHistory(AppLocalizations l10n) =>
      l10n.tripHistory;

  static String profile(AppLocalizations l10n) => l10n.profile;

  static String settings(AppLocalizations l10n) => l10n.settings;
}
