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

    this.signInButton = page.getByRole('button', { name: /sign in/i });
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
