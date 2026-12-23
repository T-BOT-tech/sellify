import { startAuthentication, startRegistration } from '@simplewebauthn/browser';

const status = document.querySelector('#status');
const registerButton = document.querySelector('#register');
const authenticateButton = document.querySelector('#authenticate');

async function postJSON(path, body = {}) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    cache: 'no-store',
    credentials: 'same-origin',
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
}

function busy(value) {
  registerButton.disabled = value;
  authenticateButton.disabled = value;
}

registerButton.addEventListener('click', async () => {
  busy(true);
  try {
    status.textContent = 'Requesting a registration challenge…';
    const options = await postJSON('/api/register/options');
    const response = await startRegistration({ optionsJSON: options });
    window.__lastRegistrationResponse = response;
    status.textContent = 'Verifying registration…';
    await postJSON('/api/register/verify', response);
    status.textContent = 'Passkey registered successfully for the synthetic lab user.';
  } catch (error) {
    status.textContent = `Registration failed: ${error.message}`;
  } finally {
    busy(false);
  }
});

authenticateButton.addEventListener('click', async () => {
  busy(true);
  try {
    status.textContent = 'Requesting an authentication challenge…';
    const options = await postJSON('/api/auth/options');
    const response = await startAuthentication({ optionsJSON: options });
    status.textContent = 'Verifying authentication…';
    const result = await postJSON('/api/auth/verify', response);
    window.__lastAuthenticationResult = result;
    status.textContent = result.verified && result.sessionCreated === false
      ? 'Passkey proof verified. No Sellify session or access was created.'
      : 'Authentication proof was not verified.';
  } catch (error) {
    status.textContent = `Authentication failed: ${error.message}`;
  } finally {
    busy(false);
  }
});
