// e2e/pages/SubscriberLoginPage.js
// Route: /subscriber-login — src/pages/SubscriberLoginPage.jsx
// This page already had correct htmlFor/id pairs — reference pattern for the fixes
// made to the navigator/patient/register forms.

class SubscriberLoginPage {
  constructor(page) {
    this.page = page;
    this.emailInput = page.locator('#sub-email');
    this.passwordInput = page.locator('#sub-password');
    this.submitButton = page.getByRole('button', { name: /sign in|please wait/i });
    this.errorAlert = page.locator('.alert-error');
    this.createAccountLink = page.getByRole('button', { name: 'Create an account' });
  }

  async goto() {
    await this.page.goto('/subscriber-login');
  }

  async login(email, password) {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }
}

module.exports = { SubscriberLoginPage };
