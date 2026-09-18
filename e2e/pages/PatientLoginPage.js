// e2e/pages/PatientLoginPage.js
// Route: /login — src/pages/PatientLoginPage.jsx

class PatientLoginPage {
  constructor(page) {
    this.page = page;
    this.otpTab = page.getByRole('button', { name: 'WhatsApp OTP' });
    this.passwordTab = page.getByRole('button', { name: 'Password', exact: true });

    this.passwordPhoneInput = page.locator('#patient-password-phone');
    this.passwordInput = page.locator('#patient-password');
    this.otpPhoneInput = page.locator('#patient-otp-phone');
    this.otpCodeInput = page.locator('#patient-otp-code');

    // Not getByRole('button', { name: /sign in/i }) — the password tab also
    // has a "Sign in with WhatsApp OTP" link-button, and that regex matches
    // both, so Playwright refuses to click ambiguously (strict mode
    // violation). Only one tab renders at a time and its real submit is the
    // only type="submit" button on the page, so this is unambiguous.
    this.signInButton = page.locator('button[type="submit"]');
    this.errorText = page.locator('text=Incorrect phone or password');
  }

  async goto() {
    await this.page.goto('/login');
  }

  async loginWithPassword(phone, password) {
    await this.passwordTab.click();
    await this.passwordPhoneInput.fill(phone);
    await this.passwordInput.fill(password);
    await this.signInButton.click();
  }
}

module.exports = { PatientLoginPage };
