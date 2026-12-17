import 'package:flutter/foundation.dart';

abstract final class AppErrorHandler {
  static void initialize() {
    FlutterError.onError = (FlutterErrorDetails details) {
      FlutterError.presentError(details);
    };

    PlatformDispatcher.instance.onError = (
      Object error,
      StackTrace stack,
    ) {
      FlutterError.reportError(
        FlutterErrorDetails(
          exception: error,
          stack: stack,
          library: 'MISHWAR',
          context: ErrorDescription(
            'Unhandled asynchronous application error',
          ),
        ),
      );

      return true;
    };
  }
}
