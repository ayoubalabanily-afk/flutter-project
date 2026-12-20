import 'package:flutter/material.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../core/language/language_controller.dart';
import '../core/theme/app_theme.dart';
import '../features/auth/presentation/screens/create_account_screen.dart';
import '../features/auth/presentation/screens/login_screen.dart';
import '../features/auth/presentation/screens/otp_verification_screen.dart';
import '../features/home/presentation/screens/home_map_screen.dart';

class MishwarApp extends StatefulWidget {
  const MishwarApp({super.key});

  @override
  State<MishwarApp> createState() => _MishwarAppState();
}

class _MishwarAppState extends State<MishwarApp> {
  final LanguageController _languageController =
      LanguageController.instance;

  final GlobalKey<NavigatorState> _navigatorKey =
      GlobalKey<NavigatorState>();

  static const String _demoOtpCode = '123456';

  bool _showSplash = true;

  @override
  void initState() {
    super.initState();
    _loadLanguage();
    _finishSplash();
  }

  Future<void> _loadLanguage() async {
    await _languageController.loadSavedLanguage();
  }

  Future<void> _finishSplash() async {
    await Future<void>.delayed(const Duration(seconds: 2));

    if (!mounted) {
      return;
    }

    setState(() {
      _showSplash = false;
    });
  }

  void _openOtpScreen(String phoneNumber) {
    _navigatorKey.currentState?.push(
      MaterialPageRoute<void>(
        builder: (context) {
          return OtpVerificationScreen(
            phoneNumber: phoneNumber,
            onVerify: _verifyDemoCode,
            onEditPhone: () {
              Navigator.of(context).pop();
            },
          );
        },
      ),
    );
  }

  void _verifyDemoCode(String code) {
    final BuildContext? navigatorContext =
        _navigatorKey.currentContext;

    if (navigatorContext == null) {
      return;
    }

    if (code != _demoOtpCode) {
      final AppLocalizations l10n =
          AppLocalizations.of(navigatorContext);

      ScaffoldMessenger.of(navigatorContext).showSnackBar(
        SnackBar(
          content: Text(l10n.authOtpInvalid),
          behavior: SnackBarBehavior.floating,
        ),
      );

      return;
    }

    _navigatorKey.currentState?.push(
      MaterialPageRoute<void>(
        builder: (context) {
          return CreateAccountScreen(
            onCreateAccount: _completeDemoRegistration,
          );
        },
      ),
    );
  }

  void _completeDemoRegistration(String fullName) {
    _navigatorKey.currentState?.pushAndRemoveUntil(
      MaterialPageRoute<void>(
        builder: (context) => HomeMapScreen(
          onLogout: _logoutToLogin,
        ),
      ),
      (route) => false,
    );
  }

  void _logoutToLogin() {
    _navigatorKey.currentState?.pushAndRemoveUntil(
      MaterialPageRoute<void>(
        builder: (context) => LoginScreen(
          onContinue: _openOtpScreen,
        ),
      ),
      (route) => false,
    );
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _languageController,
      builder: (context, child) {
        return MaterialApp(
          navigatorKey: _navigatorKey,
          title: 'MISHWAR',
          debugShowCheckedModeBanner: false,
          theme: AppTheme.light,
          locale: _languageController.locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates:
              AppLocalizations.localizationsDelegates,
          home: _showSplash
              ? const _MishwarSplashScreen()
              : LoginScreen(
                  onContinue: _openOtpScreen,
                ),
        );
      },
    );
  }
}

class _MishwarSplashScreen extends StatelessWidget {
  const _MishwarSplashScreen();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      backgroundColor: Colors.white,
      body: Center(
        child: Image(
          image: AssetImage('assets/images/mishwar_logo.png'),
          width: 240,
          height: 240,
          fit: BoxFit.contain,
          semanticLabel: 'شعار مشوار',
        ),
      ),
    );
  }
}
