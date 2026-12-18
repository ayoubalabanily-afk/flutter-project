import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../core/theme/app_theme.dart';
import '../features/home/presentation/screens/home_map_screen.dart';

const String _languagePreferenceKey = 'mishwar_app_language';

final ValueNotifier<Locale> mishwarLocaleNotifier =
    ValueNotifier<Locale>(const Locale('ar'));

Future<void> changeMishwarLanguage(Locale locale) async {
  final bool isSupported = AppLocalizations.supportedLocales.any(
    (supportedLocale) => supportedLocale.languageCode == locale.languageCode,
  );

  if (!isSupported) {
    return;
  }

  mishwarLocaleNotifier.value = locale;

  final SharedPreferences preferences =
      await SharedPreferences.getInstance();

  await preferences.setString(
    _languagePreferenceKey,
    locale.languageCode,
  );
}

class MishwarApp extends StatefulWidget {
  const MishwarApp({super.key});

  @override
  State<MishwarApp> createState() => _MishwarAppState();
}

class _MishwarAppState extends State<MishwarApp> {
  @override
  void initState() {
    super.initState();
    _loadSavedLanguage();
  }

  Future<void> _loadSavedLanguage() async {
    final SharedPreferences preferences =
        await SharedPreferences.getInstance();

    final String? savedLanguage =
        preferences.getString(_languagePreferenceKey);

    if (!mounted || savedLanguage == null) {
      return;
    }

    final Locale savedLocale = Locale(savedLanguage);

    final bool isSupported = AppLocalizations.supportedLocales.any(
      (supportedLocale) =>
          supportedLocale.languageCode == savedLocale.languageCode,
    );

    if (isSupported) {
      mishwarLocaleNotifier.value = savedLocale;
    }
  }

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<Locale>(
      valueListenable: mishwarLocaleNotifier,
      builder: (context, locale, child) {
        return MaterialApp(
          title: 'MISHWAR',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light,
          locale: locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates:
              AppLocalizations.localizationsDelegates,
          home: const HomeMapScreen(),
        );
      },
    );
  }
}
