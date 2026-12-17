import 'package:flutter/widgets.dart';

import 'app/app.dart';
import 'core/errors/app_error_handler.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();

  AppErrorHandler.initialize();

  runApp(const MishwarApp());
}
