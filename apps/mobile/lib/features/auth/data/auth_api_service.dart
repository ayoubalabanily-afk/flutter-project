import 'dart:convert';

import 'package:http/http.dart' as http;

import '../../../../core/config/app_config.dart';

class AuthApiService {
  AuthApiService({http.Client? client})
      : _client = client ?? http.Client();

  final http.Client _client;

  static const Duration _timeout = Duration(seconds: 25);

  String get _baseUrl {
    final String value = AppConfig.apiBaseUrl.trim();

    if (value.isEmpty) {
      throw const AuthApiException(
        'عنوان الباك إند غير مضبوط في إعدادات التطبيق.',
      );
    }

    return value.replaceFirst(RegExp(r'/+$'), '');
  }

  String _normalizePhone(String phone) {
    final String value = phone.trim().replaceAll(
      RegExp(r'[\s()-]'),
      '',
    );

    final String normalized = value.startsWith('+218')
        ? value
        : '+218$value';

    if (!RegExp(r'^\+2189\d{8}$').hasMatch(normalized)) {
      throw const AuthApiException(
        'رقم الهاتف الليبي غير صحيح.',
      );
    }

    return normalized;
  }

  Future<int> requestOtp(String phone) async {
    final response = await _post(
      '/auth/otp/request',
      {
        'phone': _normalizePhone(phone),
      },
    );

    final expiresInSeconds = response['expiresInSeconds'];

    if (expiresInSeconds is! num || expiresInSeconds <= 0) {
      throw const AuthApiException(
        'استجابة طلب رمز التحقق غير صالحة.',
      );
    }

    return expiresInSeconds.toInt();
  }

  Future<Map<String, dynamic>> verifyOtp({
    required String phone,
    required String code,
  }) async {
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      throw const AuthApiException(
        'رمز التحقق يجب أن يتكون من 6 أرقام.',
      );
    }

    final response = await _post(
      '/auth/otp/verify',
      {
        'phone': _normalizePhone(phone),
        'code': code,
        'deviceInfo': 'MISHWAR Android',
      },
    );

    final accessToken = response['accessToken'];
    final refreshToken = response['refreshToken'];
    final user = response['user'];

    if (accessToken is! String ||
        accessToken.isEmpty ||
        refreshToken is! String ||
        refreshToken.isEmpty ||
        user is! Map<String, dynamic>) {
      throw const AuthApiException(
        'استجابة تسجيل الدخول من الخادم غير مكتملة.',
      );
    }

    return response;
  }

  Future<Map<String, dynamic>> _post(
    String path,
    Map<String, dynamic> body,
  ) async {
    try {
      final response = await _client
          .post(
            Uri.parse('$_baseUrl$path'),
            headers: const {
              'Content-Type': 'application/json',
              'Accept': 'application/json',
            },
            body: jsonEncode(body),
          )
          .timeout(_timeout);

      final dynamic decoded = response.body.isEmpty
          ? <String, dynamic>{}
          : jsonDecode(response.body);

      if (decoded is! Map<String, dynamic>) {
        throw const AuthApiException(
          'استجابة غير مفهومة من الخادم.',
        );
      }

      if (response.statusCode < 200 ||
          response.statusCode >= 300) {
        throw AuthApiException(
          _extractError(decoded, response.statusCode),
          statusCode: response.statusCode,
        );
      }

      return decoded;
    } on AuthApiException {
      rethrow;
    } on http.ClientException {
      throw const AuthApiException(
        'تعذر الاتصال بالخادم. تحقق من الإنترنت.',
      );
    } on FormatException {
      throw const AuthApiException(
        'الخادم أرسل استجابة غير صالحة.',
      );
    } on Exception {
      throw const AuthApiException(
        'انتهت مهلة الاتصال أو تعذر الوصول إلى الخادم.',
      );
    }
  }

  String _extractError(
    Map<String, dynamic> response,
    int statusCode,
  ) {
    final dynamic message = response['message'];

    if (message is String && message.trim().isNotEmpty) {
      return message;
    }

    if (message is List && message.isNotEmpty) {
      return message.join('\n');
    }

    if (statusCode == 429) {
      return 'طلبات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.';
    }

    if (statusCode >= 500) {
      return 'حدث خطأ في الخادم. حاول مرة أخرى لاحقاً.';
    }

    return 'تعذر تنفيذ الطلب. رمز الخطأ: $statusCode';
  }

  void dispose() {
    _client.close();
  }
}

class AuthApiException implements Exception {
  const AuthApiException(
    this.message, {
    this.statusCode,
  });

  final String message;
  final int? statusCode;

  @override
  String toString() => message;
}
