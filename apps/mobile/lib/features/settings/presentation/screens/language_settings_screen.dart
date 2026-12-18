import 'package:flutter/material.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/language/language_controller.dart';
import '../../../../core/theme/app_theme.dart';

class LanguageSettingsScreen extends StatelessWidget {
  const LanguageSettingsScreen({super.key});

  static const List<Locale> _languages = [
    Locale('ar'),
    Locale('en'),
    Locale('fr'),
  ];

  String _languageName(
    AppLocalizations l10n,
    String languageCode,
  ) {
    switch (languageCode) {
      case 'ar':
        return l10n.arabic;
      case 'en':
        return l10n.english;
      case 'fr':
        return l10n.french;
      default:
        return l10n.arabic;
    }
  }

  Future<void> _selectLanguage(
    BuildContext context,
    Locale locale,
  ) async {
    try {
      await LanguageController.instance.changeLanguage(locale);

      if (!context.mounted) {
        return;
      }

      final l10n = AppLocalizations.of(context);

      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(l10n.languageChanged),
            behavior: SnackBarBehavior.floating,
          ),
        );
    } catch (error) {
      if (!context.mounted) {
        return;
      }

      final l10n = AppLocalizations.of(context);

      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            content: Text(l10n.error),
            behavior: SnackBarBehavior.floating,
          ),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final controller = LanguageController.instance;

    return Scaffold(
      backgroundColor: AppTheme.light.scaffoldBackgroundColor,
      appBar: AppBar(
        title: Text(l10n.languageSettings),
        centerTitle: true,
      ),
      body: AnimatedBuilder(
        animation: controller,
        builder: (context, child) {
          final selectedLanguage =
              controller.locale.languageCode;

          return RadioGroup<String>(
            groupValue: selectedLanguage,
            onChanged: (value) {
              if (value == null || value == selectedLanguage) {
                return;
              }

              final locale = _languages.firstWhere(
                (language) => language.languageCode == value,
              );

              _selectLanguage(context, locale);
            },
            child: ListView(
              padding: const EdgeInsets.all(20),
              children: [
                Text(
                  l10n.selectLanguage,
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                const SizedBox(height: 16),
                ..._languages.map((locale) {
                  final isSelected =
                      selectedLanguage == locale.languageCode;

                  return Card(
                    margin: const EdgeInsets.only(bottom: 12),
                    elevation: 0,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(16),
                      side: BorderSide(
                        color: isSelected
                            ? Theme.of(context).colorScheme.primary
                            : Theme.of(context).dividerColor,
                        width: isSelected ? 1.5 : 1,
                      ),
                    ),
                    child: RadioListTile<String>(
                      value: locale.languageCode,
                      selected: isSelected,
                      title: Text(
                        _languageName(
                          l10n,
                          locale.languageCode,
                        ),
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                      secondary: isSelected
                          ? Icon(
                              Icons.check_circle,
                              color: Theme.of(context)
                                  .colorScheme
                                  .primary,
                            )
                          : const Icon(Icons.language),
                      activeColor:
                          Theme.of(context).colorScheme.primary,
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 16,
                        vertical: 4,
                      ),
                    ),
                  );
                }),
              ],
            ),
          );
        },
      ),
    );
  }
}
