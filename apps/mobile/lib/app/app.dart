import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../core/language/language_controller.dart';
import '../core/theme/app_theme.dart';
import '../features/auth/data/auth_api_service.dart';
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

  final AuthApiService _authApi = AuthApiService();

  bool _showSplash = true;
  bool _isRequestingOtp = false;
  bool _isVerifyingOtp = false;

  String _currentPhone = '';

  @override
  void initState() {
    super.initState();
    _loadLanguage();
    _finishSplash();
  }

  @override
  void dispose() {
    _authApi.dispose();
    super.dispose();
  }

  Future<void> _loadLanguage() async {
    await _languageController.loadSavedLanguage();
  }

  Future<void> _finishSplash() async {
    await Future<void>.delayed(const Duration(seconds: 2));

    if (!mounted) return;

    setState(() {
      _showSplash = false;
    });
  }

  BuildContext? get _context => _navigatorKey.currentContext;

  void _showMessage(String message) {
    final context = _context;
    if (context == null) return;

    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          content: Text(message),
          behavior: SnackBarBehavior.floating,
        ),
      );
  }

  Future<void> _openOtpScreen(String phoneNumber) async {
    if (_isRequestingOtp) return;

    _currentPhone = phoneNumber;

    setState(() {
      _isRequestingOtp = true;
    });

    try {
      await _authApi.requestOtp(phoneNumber);

      if (!mounted) return;

      _navigatorKey.currentState?.push(
        MaterialPageRoute<void>(
          builder: (context) {
            return OtpVerificationScreen(
              phoneNumber: phoneNumber,
              onVerify: _verifyOtp,
              onEditPhone: () {
                Navigator.of(context).pop();
              },
              onResendCode: _resendOtp,
            );
          },
        ),
      );
    } on AuthApiException catch (error) {
      _showMessage(error.message);
    } catch (_) {
      _showMessage('تعذر إرسال رمز التحقق. حاول مرة أخرى.');
    } finally {
      if (mounted) {
        setState(() {
          _isRequestingOtp = false;
        });
      }
    }
  }

  Future<void> _resendOtp() async {
    if (_currentPhone.isEmpty) return;

    try {
      await _authApi.requestOtp(_currentPhone);
      _showMessage('تم إرسال رمز تحقق جديد.');
    } on AuthApiException catch (error) {
      _showMessage(error.message);
    } catch (_) {
      _showMessage('تعذر إعادة إرسال الرمز.');
    }
  }

  Future<void> _verifyOtp(String code) async {
    if (_isVerifyingOtp) return;

    setState(() {
      _isVerifyingOtp = true;
    });

    try {
      final result = await _authApi.verifyOtp(
        phone: _currentPhone,
        code: code,
      );

      final accessToken = result['accessToken'] as String;
      final refreshToken = result['refreshToken'] as String;

      final preferences = await SharedPreferences.getInstance();

      await preferences.setString(
        'mishwar_access_token',
        accessToken,
      );

      await preferences.setString(
        'mishwar_refresh_token',
        refreshToken,
      );

      if (!mounted) return;

      _navigatorKey.currentState?.pushAndRemoveUntil(
        MaterialPageRoute<void>(
          builder: (context) => HomeMapScreen(
            onLogout: _logoutToLogin,
          ),
        ),
        (route) => false,
      );
    } on AuthApiException catch (error) {
      _showMessage(error.message);
    } catch (_) {
      _showMessage('رمز التحقق غير صحيح أو تعذر الاتصال بالخادم.');
    } finally {
      if (mounted) {
        setState(() {
          _isVerifyingOtp = false;
        });
      }
    }
  }

  Future<void> _logoutToLogin() async {
    final preferences = await SharedPreferences.getInstance();

    await preferences.remove('mishwar_access_token');
    await preferences.remove('mishwar_refresh_token');

    if (!mounted) return;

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
