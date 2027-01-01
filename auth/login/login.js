// ================================================================
// LOGIN.JS — Connected to Supabase
// ================================================================


// ================================================================
// THEME — follows OS setting on auth pages, no manual toggle
// ================================================================

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
systemDark.addEventListener('change', e => {
    document.documentElement.classList.toggle('dark-theme', e.matches);
    document.body.classList.toggle('dark-theme', e.matches);
});


// ================================================================
// ON LOAD
// ================================================================

document.addEventListener('DOMContentLoaded', () => {

    const remembered = JSON.parse(localStorage.getItem('rememberedAccounts') || '[]');
    if (remembered.length > 0) {
        renderSavedAccounts(remembered);
        document.getElementById('savedAccounts').style.display = 'block';
        document.getElementById('manualForm').style.display    = 'none';
    }

    const rememberedEmail = localStorage.getItem('rememberedEmail');
    if (rememberedEmail) {
        document.getElementById('loginEmail').value   = rememberedEmail;
        document.getElementById('rememberMe').checked = true;
    }

    document.addEventListener('keydown', e => {
        const onCodeStep = document.getElementById('twoFAStep').style.display === 'block';
        if (e.key === 'Enter' && !onCodeStep) submitLogin();
    });

    // Sent here by Google sign-in when the account has 2FA
    if (new URLSearchParams(location.search).get('mfa') === '1') {
        db.auth.getSession().then(({ data: { session } }) => {
            if (!session) return;
            document.getElementById('savedAccounts').style.display = 'none';
            pendingLogin = { email: session.user.email, remember: false };
            show2FAStep(session.user.email);
        });
    }
});


// ================================================================
// SAVED ACCOUNTS
// ================================================================

function renderSavedAccounts(accounts) {
    const list = document.getElementById('savedList');
    list.innerHTML = '';
    accounts.forEach(account => {
        const card      = document.createElement('div');
        card.className  = 'saved-account-card';
        const nameParts = (account.name || 'U U').split(' ');
        const initials  = ((nameParts[0]?.[0] || '') + (nameParts[1]?.[0] || '')).toUpperCase();
        card.innerHTML  = `
            <div class="saved-account-left">
                <div class="saved-avatar">${initials}</div>
                <div>
                    <div class="saved-account-name">${account.name}</div>
                    <div class="saved-account-email">${account.email}</div>
                </div>
            </div>
            <i class="uil uil-angle-right"></i>
        `;
        card.addEventListener('click', () => {
            document.getElementById('savedAccounts').style.display = 'none';
            document.getElementById('manualForm').style.display    = 'block';
            document.getElementById('loginEmail').value            = account.email;
            document.getElementById('loginPassword').focus();
        });
        list.appendChild(card);
    });
}

function showManualForm() {
    document.getElementById('savedAccounts').style.display = 'none';
    document.getElementById('manualForm').style.display    = 'block';
    document.getElementById('loginEmail').value            = '';
    document.getElementById('loginPassword').value         = '';
}

function togglePw(inputId, btn) {
    const input    = document.getElementById(inputId);
    const isHidden = input.type === 'password';
    input.type     = isHidden ? 'text' : 'password';
    btn.querySelector('i').className = isHidden ? 'uil uil-eye-slash' : 'uil uil-eye';
}

function clearErrors() {
    document.getElementById('emailErr').textContent    = '';
    document.getElementById('passwordErr').textContent = '';
    document.getElementById('loginError').textContent  = '';
    document.querySelectorAll('.input-wrap').forEach(el => el.classList.remove('input-error'));
}


// ================================================================
// SUBMIT LOGIN
// ================================================================

async function submitLogin() {
    clearErrors();

    const email    = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const remember = document.getElementById('rememberMe').checked;
    let valid      = true;

    if (!email || !email.includes('@')) {
        document.getElementById('emailErr').textContent = 'Please enter a valid email address.';
        document.getElementById('loginEmail').closest('.input-wrap').classList.add('input-error');
        valid = false;
    }
    if (!password) {
        document.getElementById('passwordErr').textContent = 'Please enter your password.';
        document.getElementById('loginPassword').closest('.input-wrap').classList.add('input-error');
        valid = false;
    }
    if (!valid) return;

    const btn     = document.getElementById('loginBtn');
    btn.innerHTML = 'Signing in... <i class="uil uil-spinner"></i>';
    btn.disabled  = true;

    // ── Step 1: Try Supabase Auth first (migrated + all new users) ──
    const { data: authData, error: authError } = await db.auth.signInWithPassword({
        email:    email.toLowerCase(),
        password: password,
    });

    if (authError || !authData.user) {
        // Supabase Auth rejected the credentials. No fallback: passwords live only in Supabase Auth.
        document.getElementById('loginError').textContent = 'Incorrect email or password. Please try again.';
        document.getElementById('loginEmail').closest('.input-wrap').classList.add('input-error');
        document.getElementById('loginPassword').closest('.input-wrap').classList.add('input-error');
        btn.innerHTML = 'Sign In <i class="uil uil-arrow-right"></i>';
        btn.disabled  = false;
        return;
    }

    pendingLogin = { email, remember };

    // ── 2FA CHECK ──
    // Must happen BEFORE reading the profile: the database hides it until the code is verified.
    const { data: aal, error: aalError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aalError) {
        document.getElementById('loginError').textContent = 'Could not check 2FA. Please try again.';
        btn.innerHTML = 'Sign In <i class="uil uil-arrow-right"></i>';
        btn.disabled  = false;
        return;
    }
    if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        btn.innerHTML = 'Sign In <i class="uil uil-arrow-right"></i>';
        btn.disabled  = false;
        show2FAStep(email);
        return;
    }

    await finishLogin(authData.user.id);
}


// ================================================================
// FINISH LOGIN (after password, and after 2FA if enabled)
// ================================================================

let pendingLogin = { email: '', remember: false };

async function finishLogin(userId) {
    const btn = document.getElementById('loginBtn');

    const { data: user, error: profileError } = await db
        .from('users')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

    if (profileError || !user) {
        backToLogin(false);
        document.getElementById('loginError').textContent = 'Account not found. Please contact support.';
        btn.innerHTML = 'Sign In <i class="uil uil-arrow-right"></i>';
        btn.disabled  = false;
        return;
    }

    // Update last login timestamp
    await db
        .from('users')
        .update({ last_login: new Date().toISOString() })
        .eq('id', user.id);

    const { email, remember } = pendingLogin;
    if (remember) {
        localStorage.setItem('rememberedEmail', email);
        const remembered = JSON.parse(localStorage.getItem('rememberedAccounts') || '[]');
        const exists = remembered.find(a => a.email === email);
        if (!exists) {
            remembered.push({ email: user.email, name: user.full_name });
            localStorage.setItem('rememberedAccounts', JSON.stringify(remembered));
        }
    } else {
        localStorage.removeItem('rememberedEmail');
    }

    btn.innerHTML = 'Welcome back! Redirecting...';
    saveSession(user);

    // ── ROLE-BASED REDIRECT ──
    setTimeout(() => {
        if (user.role === 'admin') {
            window.location.href = '../../admin/';
        } else {
            window.location.href = '../../dashboard/';
        }
    }, 700);
}




// ================================================================
// GOOGLE SIGN IN
// ================================================================

async function signInWithGoogle() {
    const btn = document.getElementById('googleBtn');
    if (btn) {
        btn.innerHTML = '<i class="uil uil-spinner spin"></i> Redirecting to Google…';
        btn.disabled  = true;
    }

    const { error } = await db.auth.signInWithOAuth({
        provider: 'google',
        options: {
            redirectTo: 'https://syncprofitpath.com/auth/callback/',
        }
    });

    if (error) {
        if (btn) {
            btn.innerHTML = '<img src="https://www.google.com/favicon.ico" width="16"> Continue with Google';
            btn.disabled  = false;
        }
        document.getElementById('loginError').textContent = 'Google sign-in failed. Please try again.';
    }
}

// ================================================================
// SAVE SESSION
// ================================================================

function saveSession(user) {
    localStorage.setItem('currentUser',    JSON.stringify(user));
    localStorage.setItem('userFirstName',  user.first_name);
    localStorage.setItem('userFullName',   user.full_name);
    localStorage.setItem('userBalance',    String(user.balance  || 0));
    localStorage.setItem('userProfit',     String(user.profit   || 0));
    localStorage.setItem('userPending',    String(user.pending  || 0));
    localStorage.setItem('kycStatus',      user.kyc_status      || 'unsubmitted');
    localStorage.setItem('myReferralCode', user.my_referral_code || '');
    localStorage.setItem('userProfile', JSON.stringify({
        firstName:  user.first_name,
        lastName:   user.last_name,
        email:      user.email,
        phone:      user.phone,
        country:    user.country,
        state:      user.state,
        city:       user.city,
        postalCode: user.postal_code,
        dob:        user.dob,
    }));
}
// ── Spin style ──
const spinStyle = document.createElement('style');
spinStyle.textContent = '.spin{animation:spin 0.9s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}';
document.head.appendChild(spinStyle);


// ================================================================
// 2FA LOGIN STEP
// ================================================================

function show2FAStep(email) {
    document.getElementById('manualForm').style.display  = 'none';
    document.getElementById('twoFAStep').style.display   = 'block';
    document.getElementById('totpCode').value            = '';
    document.getElementById('totpError').textContent     = '';
    document.getElementById('totpCode').focus();

    // Pre-fill support email with context
    const subject = encodeURIComponent('2FA Access Issue — SyncProfitPath');
    const body    = encodeURIComponent(
        `Hi Support,\n\nI\'m unable to access my authenticator app and need help signing in.\n\nAccount email: ${email}\n\nPlease help me regain access.\n\nThank you.`
    );
    const link = document.getElementById('twoFASupportLink');
    if (link) link.href = `mailto:support@syncprofitpath.com?subject=${subject}&body=${body}`;

    // Allow Enter key on code input
    document.getElementById('totpCode').addEventListener('keydown', e => {
        if (e.key === 'Enter') submitTOTP();
    });
}

async function submitTOTP() {
    const code    = document.getElementById('totpCode').value.trim().replace(/\s/g, '');
    const errorEl = document.getElementById('totpError');
    const btn     = document.getElementById('totpBtn');
    errorEl.textContent = '';

    if (!/^\d{6}$/.test(code)) {
        errorEl.textContent = 'Please enter the 6-digit code from your authenticator app.';
        return;
    }

    btn.innerHTML = 'Verifying... <i class="uil uil-spinner spin"></i>';
    btn.disabled  = true;

    const { data: factors, error: listError } = await db.auth.mfa.listFactors();
    const factor = factors?.totp?.find(f => f.status === 'verified');

    const { error } = (listError || !factor)
        ? { error: listError || new Error('No 2FA factor') }
        : await db.auth.mfa.challengeAndVerify({ factorId: factor.id, code });

    if (error) {
        errorEl.textContent = 'Could not verify that code. Try the newest code, or sign in again.';
        btn.innerHTML = 'Verify <i class="uil uil-arrow-right"></i>';
        btn.disabled  = false;
        return;
    }

    const { data: { user } } = await db.auth.getUser();
    btn.innerHTML = 'Verified! Redirecting...';
    await finishLogin(user.id);
}

function backToLogin(signOut = true) {
    if (signOut) db.auth.signOut({ scope: 'local' });
    document.getElementById('twoFAStep').style.display  = 'none';
    document.getElementById('manualForm').style.display = 'block';
    document.getElementById('totpCode').value           = '';
    document.getElementById('totpError').textContent    = '';
}
