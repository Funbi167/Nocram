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

// Form submit handlers
// TODO: wire these to your real endpoints (see SYSTEM ARCHITECTURE: /api/auth/*)
document.getElementById('form-login').addEventListener('submit', function (e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  console.log('Login submit:', { email });
  // TODO: POST /api/auth/login
});

document.getElementById('form-signup').addEventListener('submit', function (e) {
  e.preventDefault();
  const name = document.getElementById('signup-name').value;
  const email = document.getElementById('signup-email').value;
  console.log('Signup submit:', { name, email });
  // TODO: POST /api/auth/signup → then redirect to onboarding (school/department/level/courses)
});
