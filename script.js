// Toggle between Login and Sign up forms
function setMode(mode) {
  const isLogin = mode === 'login';

  const tabLogin = document.getElementById('tab-login');
  const tabSignup = document.getElementById('tab-signup');
  const formLogin = document.getElementById('form-login');
  const formSignup = document.getElementById('form-signup');

  tabLogin.dataset.active = isLogin;
  tabSignup.dataset.active = !isLogin;

  tabLogin.classList.toggle('text-ink', isLogin);
  tabLogin.classList.toggle('text-slate', !isLogin);
  tabSignup.classList.toggle('text-ink', !isLogin);
  tabSignup.classList.toggle('text-slate', isLogin);

  formLogin.classList.toggle('hidden', !isLogin);
  formLogin.classList.toggle('flex', isLogin);
  formSignup.classList.toggle('hidden', isLogin);
  formSignup.classList.toggle('flex', !isLogin);
}

// Auth modal handlers
document.getElementById('tab-login').addEventListener('click', () => setMode('login'));
document.getElementById('tab-signup').addEventListener('click', () => setMode('signup'));

// Form submit handlers
document.getElementById('form-login').addEventListener('submit', function (e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  console.log('Login submit:', { email, password });
});

document.getElementById('form-signup').addEventListener('submit', function (e) {
  e.preventDefault();
  const name = document.getElementById('signup-name').value;
  const email = document.getElementById('signup-email').value;
  const password = document.getElementById('signup-password').value;
  console.log('Signup submit:', { name, email, password });
});

// Open auth modal from nav/CTA buttons
document.querySelectorAll('[data-auth-trigger]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    setMode(btn.dataset.authTrigger);
    document.getElementById('auth-modal').classList.remove('hidden');
  });
});

// Close modal on escape
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.getElementById('auth-modal').classList.add('hidden');
  }
});

// Close modal when clicking the X button
document.getElementById('auth-close').addEventListener('click', () => {
  document.getElementById('auth-modal').classList.add('hidden');
});

// Close modal when clicking outside the modal content
document.getElementById('auth-modal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) {
    document.getElementById('auth-modal').classList.add('hidden');
  }
});
