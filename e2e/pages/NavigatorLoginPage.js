// e2e/pages/NavigatorLoginPage.js
// Route: /nav-login — src/pages/LoginPage.js
//
// Locates fields by the id/htmlFor pairs added specifically to support this
// (see PR associating login labels with their inputs) rather than by
// placeholder or CSS class, which are copy/style details unrelated to what
// the field IS.

class NavigatorLoginPage {
  constructor(page) {
    this.page = page;
    this.emailTab = page.getByRole('button', { name: 'Email & Password' });
    this.whatsappTab = page.getByRole('button', { name: 'WhatsApp' });

    this.emailInput = page.locator('#nav-email');
    this.passwordInput = page.locator('#nav-password');
    this.whatsappInput = page.locator('#nav-whatsapp');
    this.otpCodeInput = page.locator('#nav-otp-code');

    // Not getByRole('button', { name: /sign in/i }) — Google's own "Sign in
    // with Google" widget (rendered unconditionally below the divider, on
    // both tabs) is reachable by role locators even though it lives in an
    // iframe, because Chromium's accessibility tree spans frames and
    // Playwright's role queries walk it. Confirmed in real CI (this page's
    // Google script never loaded in the sandbox this was first tested in,
    // masking the ambiguity there). type="submit" is unique to the real
    // button regardless of which tab is active.
    this.submitButton = page.locator('button[type="submit"]');
    this.errorAlert = page.locator('.alert-error');
  }

  async goto() {
    await this.page.goto('/nav-login');
  }

  async loginWithEmail(email, password) {
    await this.emailTab.click();
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }
}

module.exports = { NavigatorLoginPage };
