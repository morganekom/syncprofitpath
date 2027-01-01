// ================================================================
// WITHDRAW.JS — All states and interactions for the withdrawal page
// ================================================================


// ── AVAILABLE BALANCE ──
// Reads from localStorage (set by login.js from Supabase)
const AVAILABLE_BALANCE = parseFloat(localStorage.getItem('userBalance')) || 0;

// ── WITHDRAWAL LIMITS ──
// Loaded from Supabase site_settings on page load
let WITHDRAW_MIN = 10;
let WITHDRAW_MAX = 50000;

async function loadWithdrawalLimits() {
    try {
        const { data, error } = await db
            .from('site_settings')
            .select('withdrawal_min, withdrawal_max')
            .eq('id', 1)
            .single();

        if (error) throw error;

        WITHDRAW_MIN = parseFloat(data.withdrawal_min) || 10;
        WITHDRAW_MAX = parseFloat(data.withdrawal_max) || 50000;

        // Update min hint on page if it exists
        const minHintEl = document.getElementById('amountMin');
        if (minHintEl) minHintEl.textContent = 'Min: $' + formatNum(WITHDRAW_MIN);

    } catch (err) {
        console.error('Failed to load withdrawal limits:', err.message);
    }
}

// ── TRACK FORM STATE ──
let selectedMethod    = null;   // 'bank' or 'crypto'
let withdrawalDetails = {};     // holds saved details from settings

const COIN_NAMES_WD = {
    btc: 'Bitcoin', eth: 'Ethereum', usdt: 'Tether',
    bnb: 'BNB', sol: 'Solana', ltc: 'Litecoin', xrp: 'XRP'
};


const submitBtn   = document.getElementById('submitBtn');
const amountInput = document.getElementById('withdrawAmount');


// ================================================================
// ON PAGE LOAD
// ================================================================

document.addEventListener('DOMContentLoaded', async () => {
    await loadWithdrawalLimits();

    // KYC check — always fetch live status from Supabase so admin approvals
    // take effect immediately without requiring the user to log out and back in
    try {
        const { data: settings } = await db.from('site_settings').select('kyc_required').eq('id', 1).single();
        if (settings && settings.kyc_required) {
            const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
            let kycStatus = 'pending';

            // Always check live DB value — localStorage can be stale after admin approves
            if (currentUser.id) {
                const { data: freshUser } = await db
                    .from('users')
                    .select('kyc_status')
                    .eq('id', currentUser.id)
                    .single();
                if (freshUser) {
                    kycStatus = freshUser.kyc_status || 'pending';
                    // Update localStorage so other pages also see the fresh status
                    localStorage.setItem('kycStatus', kycStatus);
                }
            }

            if (kycStatus !== 'verified') {
                document.getElementById('withdrawEmpty').style.display  = 'flex';
                document.getElementById('withdrawForm').style.display   = 'none';
                const emptyEl = document.getElementById('withdrawEmpty');
                if (emptyEl) emptyEl.innerHTML = `
                    <i class="uil uil-shield-exclamation" style="font-size:3rem;color:var(--color-warning);margin-bottom:1rem;"></i>
                    <h4>Identity Verification Required</h4>
                    <p>You need to complete KYC verification before you can withdraw funds.</p>
                    <a href="../settings/" class="btn btn-primary" style="margin-top:1rem;">Verify Identity →</a>
                `;
                return;
            }
        }
    } catch (e) {}

    // Update balance display
    document.getElementById('availableBalance').textContent = '$' + formatNum(AVAILABLE_BALANCE);
    document.getElementById('amountMax').textContent        = 'Max: $' + formatNum(AVAILABLE_BALANCE);

    // Read saved withdrawal details from the database
    // (localStorage is only ever a stale local cache now — DB is source of truth)
    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    let savedBank = null, savedCrypto = null;

    if (currentUser.id) {
        try {
            const { data, error } = await db
                .from('users')
                .select('withdrawal_bank_account_name, withdrawal_bank_name, withdrawal_bank_account_number, withdrawal_bank_routing_code, withdrawal_crypto_coin, withdrawal_crypto_wallet_address')
                .eq('id', currentUser.id)
                .maybeSingle();

            if (error) throw error;

            if (data?.withdrawal_bank_name || data?.withdrawal_bank_account_number) {
                savedBank = {
                    accountName:   data.withdrawal_bank_account_name  || '',
                    bankName:      data.withdrawal_bank_name           || '',
                    accountNumber: data.withdrawal_bank_account_number || '',
                    routingCode:   data.withdrawal_bank_routing_code   || '',
                };
            }
            if (data?.withdrawal_crypto_coin || data?.withdrawal_crypto_wallet_address) {
                savedCrypto = {
                    coinValue:     data.withdrawal_crypto_coin || '',
                    coinName:      COIN_NAMES_WD[data.withdrawal_crypto_coin] || (data.withdrawal_crypto_coin || '').toUpperCase(),
                    walletAddress: data.withdrawal_crypto_wallet_address || '',
                };
            }
        } catch (err) {
            console.error('Failed to load withdrawal details:', err.message);
        }
    }

    withdrawalDetails.bank   = savedBank;
    withdrawalDetails.crypto = savedCrypto;

    const hasAnyDetails = savedBank || savedCrypto;

    if (!hasAnyDetails) {
        document.getElementById('withdrawEmpty').style.display = 'flex';
        document.getElementById('withdrawForm').style.display  = 'none';
        return;
    }

    document.getElementById('withdrawEmpty').style.display = 'none';
    document.getElementById('withdrawForm').style.display  = 'block';

    // Populate method cards with saved details
    if (savedBank) {
        document.getElementById('bankDetail').textContent =
            `${savedBank.bankName} • ****${savedBank.accountNumber.slice(-4)}`;
    } else {
        document.getElementById('methodBank').classList.add('disabled');
        document.getElementById('bankDetail').textContent = 'Not set up — go to Settings';
    }

    if (savedCrypto) {
        document.getElementById('cryptoDetail').textContent =
            `${savedCrypto.coinName} • ${savedCrypto.walletAddress.slice(0, 8)}...${savedCrypto.walletAddress.slice(-6)}`;
    } else {
        document.getElementById('methodCrypto').classList.add('disabled');
        document.getElementById('cryptoDetail').textContent = 'Not set up — go to Settings';
    }

    amountInput.addEventListener('input', validateAmount);
});


// ================================================================
// METHOD SELECTION
// ================================================================

function selectMethod(type) {
    document.getElementById('methodBank').classList.remove('selected');
    document.getElementById('methodCrypto').classList.remove('selected');
    document.getElementById('methodWarning').textContent = '';

    selectedMethod = type;

    document.getElementById(type === 'bank' ? 'methodBank' : 'methodCrypto')
        .classList.add('selected');

    if (type === 'bank' && !withdrawalDetails.bank) {
        document.getElementById('methodWarning').innerHTML =
            '<i class="uil uil-exclamation-triangle"></i> No bank details found. <a href="../settings/settings.html#withdrawal" style="color:var(--color-primary);font-weight:600;">Add in Settings →</a>';
        selectedMethod = null;
    }

    if (type === 'crypto' && !withdrawalDetails.crypto) {
        document.getElementById('methodWarning').innerHTML =
            '<i class="uil uil-exclamation-triangle"></i> No crypto details found. <a href="../settings/settings.html#withdrawal" style="color:var(--color-primary);font-weight:600;">Add in Settings →</a>';
        selectedMethod = null;
    }

    checkFormReady();
}


// ================================================================
// AMOUNT VALIDATION
// ================================================================

function validateAmount() {
    const val   = parseFloat(amountInput.value);
    const error = document.getElementById('amountError');

    amountInput.classList.remove('input-error');
    error.textContent = '';

    if (!amountInput.value) { checkFormReady(); return; }

    if (isNaN(val) || val <= 0) {
        amountInput.classList.add('input-error');
        error.textContent = 'Please enter a valid amount.';
        checkFormReady();
        return;
    }

    if (val < WITHDRAW_MIN) {
        amountInput.classList.add('input-error');
        error.textContent = 'Minimum withdrawal amount is $' + formatNum(WITHDRAW_MIN) + '.';
        checkFormReady();
        return;
    }

    if (val > AVAILABLE_BALANCE) {
        amountInput.classList.add('input-error');
        error.textContent = `Amount exceeds your available balance of $${formatNum(AVAILABLE_BALANCE)}.`;
        checkFormReady();
        return;
    }

    checkFormReady();
}


// ================================================================
// CHECK FORM READY
// ================================================================

function checkFormReady() {
    const val       = parseFloat(amountInput.value);
    const hasMethod = selectedMethod !== null;
    const hasAmount = !isNaN(val) && val >= WITHDRAW_MIN && val <= Math.min(AVAILABLE_BALANCE, WITHDRAW_MAX);
    const noError   = !document.getElementById('amountError').textContent;

    submitBtn.disabled = !(hasMethod && hasAmount && noError);
}


// ================================================================
// SUBMIT — open confirmation modal
// ================================================================

submitBtn.addEventListener('click', () => {
    const val    = parseFloat(amountInput.value);
    const method = selectedMethod;

    let destination = '';
    if (method === 'bank' && withdrawalDetails.bank) {
        const b     = withdrawalDetails.bank;
        destination = `${b.bankName} • ****${b.accountNumber.slice(-4)}`;
    } else if (method === 'crypto' && withdrawalDetails.crypto) {
        const c     = withdrawalDetails.crypto;
        destination = `${c.coinName} • ${c.walletAddress.slice(0, 8)}...${c.walletAddress.slice(-6)}`;
    }

    document.getElementById('confirmMethod').textContent      = method === 'bank' ? 'Bank Account' : 'Crypto Wallet';
    document.getElementById('confirmDestination').textContent = destination;
    document.getElementById('confirmAmount').textContent      = '$' + formatNum(val);

    document.getElementById('modalOverlay').classList.add('open');
    document.body.style.overflow = 'hidden';
});


// ================================================================
// CONFIRMATION MODAL
// ================================================================

function closeModal(event) {
    if (event.target === document.getElementById('modalOverlay')) {
        closeWithdrawModal();
    }
}

function closeWithdrawModal() {
    document.getElementById('modalOverlay').classList.remove('open');
    document.body.style.overflow = '';
}

async function confirmWithdrawal() {
    const confirmBtn = document.getElementById('modalConfirmBtn');
    confirmBtn.textContent = 'Submitting...';
    confirmBtn.disabled    = true;

    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    const amount      = parseFloat(amountInput.value);

    // Build method label + full destination for the record
    let methodLabel = selectedMethod;
    let coinLabel   = null;
    let destination = null;

    if (selectedMethod === 'bank' && withdrawalDetails.bank) {
        const b = withdrawalDetails.bank;
        methodLabel = b.bankName;
        destination = `${b.bankName} • ${b.accountName} • Acct: ${b.accountNumber}` +
                      (b.routingCode ? ` • Routing: ${b.routingCode}` : '');
    } else if (selectedMethod === 'crypto' && withdrawalDetails.crypto) {
        const c = withdrawalDetails.crypto;
        methodLabel = c.coinName;
        coinLabel   = c.coinValue;
        destination = `${c.coinName} • ${c.walletAddress}`;
    }

    const reference = 'WDR-' + Date.now().toString(36).toUpperCase();

    const { error } = await db
        .from('transactions')
        .insert([{
            user_id:     currentUser.id,
            type:        'withdrawal',
            amount:      amount,
            coin:        coinLabel,
            status:      'pending',
            note:        'Withdrawal request submitted',
            method:      methodLabel,
            reference:   reference,
            destination: destination,
        }]);

    if (error) {
        console.error('Withdrawal insert error:', error.message);
        confirmBtn.textContent = 'Confirm';
        confirmBtn.disabled    = false;
        document.getElementById('amountError').textContent = 'Something went wrong. Please try again.';
        closeWithdrawModal();
        return;
    }

    closeWithdrawModal();
    // Send pending notification
    const wUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    sendNotification({
        type:   'withdrawal_pending',
        email:  currentUser.email || '',
        name:   currentUser.full_name || currentUser.first_name || 'there',
        amount: amount,
        method: methodLabel,
        ref:    reference,
    });

    showSuccessState();
}


// ================================================================
// SUCCESS STATE
// ================================================================

function showSuccessState() {
    document.getElementById('withdrawForm').style.display = 'none';
    document.getElementById('withdrawSuccess').classList.add('show');
}

function resetWithdraw() {
    selectedMethod = null;

    document.getElementById('methodBank').classList.remove('selected');
    document.getElementById('methodCrypto').classList.remove('selected');
    document.getElementById('methodWarning').textContent = '';

    amountInput.value = '';
    amountInput.classList.remove('input-error');
    document.getElementById('amountError').textContent = '';

    document.getElementById('modalConfirmBtn').textContent = 'Confirm';
    document.getElementById('modalConfirmBtn').disabled    = false;

    submitBtn.disabled = true;

    document.getElementById('withdrawSuccess').classList.remove('show');
    document.getElementById('withdrawForm').style.display = 'block';
}


// ================================================================
// UTILITY
// ================================================================

function formatNum(num) {
    return Number(num).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}