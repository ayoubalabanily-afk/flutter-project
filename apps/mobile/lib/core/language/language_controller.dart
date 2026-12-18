import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

class LanguageController extends ChangeNotifier {
  LanguageController._();

  static final LanguageController instance = LanguageController._();

  static const String _preferenceKey = 'mishwar_app_language';

  static const Locale defaultLocale = Locale('ar');

  static const List<Locale> supportedLocales = [
    Locale('ar'),
    Locale('en'),
    Locale('fr'),
  ];

  Locale _locale = defaultLocale;

  Locale get locale => _locale;

  bool _isSupported(Locale locale) {
    return supportedLocales.any(
      (supportedLocale) =>
          supportedLocale.languageCode == locale.languageCode,
    );
  }

  Future<void> loadSavedLanguage() async {
    final SharedPreferences preferences =
        await SharedPreferences.getInstance();

    final String? savedLanguage =
        preferences.getString(_preferenceKey);

    if (savedLanguage == null) {
      return;
    }

    final Locale savedLocale = Locale(savedLanguage);

    if (!_isSupported(savedLocale)) {
      return;
    }

    if (_locale == savedLocale) {
      return;
    }

    _locale = savedLocale;
    notifyListeners();
  }

  Future<void> changeLanguage(Locale locale) async {
    if (!_isSupported(locale)) {
      throw ArgumentError.value(
        locale.languageCode,
        'locale',
        'Unsupported application language',
      );
    }

    final SharedPreferences preferences =
        await SharedPreferences.getInstance();

    final bool saved = await preferences.setString(
      _preferenceKey,
      locale.languageCode,
    );

    if (!saved) {
      throw StateError('Could not save the selected language');
    }

    if (_locale == locale) {
      return;
    }

    _locale = locale;
    notifyListeners();
  }
}
