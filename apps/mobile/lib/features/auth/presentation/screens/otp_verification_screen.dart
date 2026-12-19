import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'package:mishwar/l10n/app_localizations.dart';

import '../../../../core/theme/app_theme.dart';

class OtpVerificationScreen extends StatefulWidget {
  const OtpVerificationScreen({
    super.key,
    required this.phoneNumber,
    this.onVerify,
    this.onEditPhone,
    this.onResendCode,
  });

  final String phoneNumber;
  final ValueChanged<String>? onVerify;
  final VoidCallback? onEditPhone;
  final VoidCallback? onResendCode;

  @override
  State<OtpVerificationScreen> createState() =>
      _OtpVerificationScreenState();
}

class _OtpVerificationScreenState
    extends State<OtpVerificationScreen> {
  final GlobalKey<FormState> _formKey = GlobalKey<FormState>();

  final TextEditingController _codeController =
      TextEditingController();

  bool _isVerifying = false;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  String? _validateCode(String? value) {
    final AppLocalizations l10n = AppLocalizations.of(context)!;
    final String code = value?.trim() ?? '';

    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      return l10n.authOtpInvalid;
    }

    return null;
  }

  void _verifyCode() {
    final AppLocalizations l10n = AppLocalizations.of(context)!;

    if (!_formKey.currentState!.validate()) {
      return;
    }

    if (widget.onVerify == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(l10n.authDemoNotice),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    setState(() {
      _isVerifying = true;
    });

    widget.onVerify!(_codeController.text.trim());

    if (mounted) {
      setState(() {
        _isVerifying = false;
      });
    }
  }

  void _resendCode() {
    final AppLocalizations l10n = AppLocalizations.of(context)!;

    if (widget.onResendCode == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(l10n.authDemoNotice),
          behavior: SnackBarBehavior.floating,
        ),
      );
      return;
    }

    widget.onResendCode!();
  }

  void _editPhone() {
    if (widget.onEditPhone != null) {
      widget.onEditPhone!();
      return;
    }

    Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    final AppLocalizations l10n = AppLocalizations.of(context)!;

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        backgroundColor: AppColors.background,
        leading: IconButton(
          onPressed: _editPhone,
          tooltip: l10n.backTooltip,
          icon: const Icon(Icons.arrow_back_rounded),
        ),
      ),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) {
            return SingleChildScrollView(
              padding: const EdgeInsets.symmetric(
                horizontal: 24,
                vertical: 18,
              ),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  minHeight: constraints.maxHeight - 36,
                ),
                child: IntrinsicHeight(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      _buildVerificationIcon(),

                      const SizedBox(height: 30),

                      Text(
                        l10n.authOtpTitle,
                        style: const TextStyle(
                          color: AppColors.textPrimary,
                          fontSize: 27,
                          height: 1.4,
                          fontWeight: FontWeight.w800,
                        ),
                      ),

                      const SizedBox(height: 10),

                      Text(
                        l10n.authOtpSubtitle,
                        style: const TextStyle(
                          color: AppColors.textSecondary,
                          fontSize: 15,
                          height: 1.7,
                        ),
                      ),

                      const SizedBox(height: 25),

                      _buildPhoneInformation(l10n),

                      const SizedBox(height: 30),

                      Form(
                        key: _formKey,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l10n.authOtpHint,
                              style: const TextStyle(
                                color: AppColors.textPrimary,
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                              ),
                            ),

                            const SizedBox(height: 12),

                            _buildCodeField(),

                            const SizedBox(height: 24),

                            _buildVerifyButton(l10n),
                          ],
                        ),
                      ),

                      const SizedBox(height: 22),

                      Center(
                        child: TextButton(
                          onPressed: _resendCode,
                          child: Text(
                            l10n.authOtpResend,
                            style: const TextStyle(
                              color: AppColors.primary,
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),

                      const Spacer(),

                      const SizedBox(height: 28),

                      _buildDemoNotice(l10n),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }

  Widget _buildVerificationIcon() {
    return Container(
      width: 76,
      height: 76,
      decoration: BoxDecoration(
        color: AppColors.primary.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(24),
      ),
      child: const Icon(
        Icons.mark_email_read_outlined,
        color: AppColors.primary,
        size: 38,
      ),
    );
  }

  Widget _buildPhoneInformation(AppLocalizations l10n) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(
          color: AppColors.border,
        ),
      ),
      child: Row(
        children: [
          const Icon(
            Icons.phone_android_rounded,
            color: AppColors.primary,
            size: 22,
          ),

          const SizedBox(width: 12),

          Expanded(
            child: Directionality(
              textDirection: TextDirection.ltr,
              child: Text(
                '${l10n.authCountryCode} ${widget.phoneNumber}',
                textAlign: TextAlign.start,
                style: const TextStyle(
                  color: AppColors.textPrimary,
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ),

          TextButton(
            onPressed: _editPhone,
            child: Text(
              l10n.authOtpEditPhone,
              style: const TextStyle(
                color: AppColors.primary,
                fontSize: 12,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildCodeField() {
    return Directionality(
      textDirection: TextDirection.ltr,
      child: TextFormField(
        controller: _codeController,
        keyboardType: TextInputType.number,
        textAlign: TextAlign.center,
        maxLength: 6,
        autofocus: true,
        inputFormatters: [
          FilteringTextInputFormatter.digitsOnly,
          LengthLimitingTextInputFormatter(6),
        ],
        validator: _validateCode,
        style: const TextStyle(
          color: AppColors.textPrimary,
          fontSize: 25,
          fontWeight: FontWeight.w800,
          letterSpacing: 12,
        ),
        decoration: InputDecoration(
          hintText: '------',
          hintStyle: const TextStyle(
            color: Color(0xFFADB2BB),
            fontSize: 23,
            letterSpacing: 8,
          ),
          counterText: '',
          filled: true,
          fillColor: AppColors.surface,
          contentPadding: const EdgeInsets.symmetric(
            horizontal: 18,
            vertical: 18,
          ),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(15),
            borderSide: const BorderSide(
              color: AppColors.border,
            ),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(15),
            borderSide: const BorderSide(
              color: AppColors.primary,
              width: 1.6,
            ),
          ),
          errorBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(15),
            borderSide: const BorderSide(
              color: AppColors.coral,
            ),
          ),
          focusedErrorBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(15),
            borderSide: const BorderSide(
              color: AppColors.coral,
              width: 1.5,
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildVerifyButton(AppLocalizations l10n) {
    return SizedBox(
      width: double.infinity,
      height: 56,
      child: FilledButton(
        onPressed: _isVerifying ? null : _verifyCode,
        style: FilledButton.styleFrom(
          backgroundColor: AppColors.primary,
          foregroundColor: Colors.white,
          disabledBackgroundColor: AppColors.primary.withValues(
            alpha: 0.5,
          ),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
          elevation: 0,
        ),
        child: _isVerifying
            ? const SizedBox(
                width: 21,
                height: 21,
                child: CircularProgressIndicator(
                  strokeWidth: 2,
                  color: Colors.white,
                ),
              )
            : Text(
                l10n.authOtpVerify,
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                ),
              ),
      ),
    );
  }

  Widget _buildDemoNotice(AppLocalizations l10n) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: const Color(0xFFFFF5E8),
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: const Color(0xFFF0DFC6),
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(
            Icons.info_outline_rounded,
            color: Color(0xFFAA7636),
            size: 20,
          ),

          const SizedBox(width: 10),

          Expanded(
            child: Text(
              l10n.authDemoNotice,
              style: const TextStyle(
                color: Color(0xFF805D31),
                fontSize: 12,
                height: 1.6,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
