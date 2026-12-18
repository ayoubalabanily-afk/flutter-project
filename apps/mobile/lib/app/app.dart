import 'package:flutter/material.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../core/language/language_controller.dart';
import '../core/theme/app_theme.dart';
import '../features/home/presentation/screens/home_map_screen.dart';

class MishwarApp extends StatefulWidget {
  const MishwarApp({super.key});

  @override
  State<MishwarApp> createState() => _MishwarAppState();
}

class _MishwarAppState extends State<MishwarApp> {
  final LanguageController _languageController =
      LanguageController.instance;

  @override
  void initState() {
    super.initState();
    _loadLanguage();
  }

  Future<void> _loadLanguage() async {
    await _languageController.loadSavedLanguage();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _languageController,
      builder: (context, child) {
        return MaterialApp(
          title: 'MISHWAR',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light,
          locale: _languageController.locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates:
              AppLocalizations.localizationsDelegates,
          home: const HomeMapScreen(),
        );
      },
    );
  }
}
