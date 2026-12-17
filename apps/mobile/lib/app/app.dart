import 'package:material_ui/material_ui.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../core/theme/app_theme.dart';
import '../features/home/presentation/screens/home_map_screen.dart';

class MishwarApp extends StatelessWidget {
  const MishwarApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'MISHWAR',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light,
      locale: const Locale('ar'),
      supportedLocales: AppLocalizations.supportedLocales,
      localizationsDelegates:
          AppLocalizations.localizationsDelegates,
      home: const HomeMapScreen(),
    );
  }
}
