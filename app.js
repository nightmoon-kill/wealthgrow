// ===== State =====
let accounts = [];
let accountIdCounter = 0;
const COLORS = ['#6EE7B7','#FBBF24','#A78BFA','#F472B6','#34D399','#3B82F6'];
const DEFAULT_EXCHANGE_RATES = {
    THB: 1,
    USD: 35.0,
    SGD: 26.0,
    JPY: 0.24,
    CNY: 5.0
};
const EXCHANGE_CURRENCIES = ['USD', 'SGD', 'JPY', 'CNY'];
const EXCHANGE_RATE_SOURCES = [
    {
        url: 'https://api.frankfurter.app/latest?from=THB&to=USD,SGD,JPY,CNY',
        parse(data) {
            if (!data?.rates) return null;
            return { date: data.date, rates: data.rates };
        }
    },
    {
        url: 'https://api.exchangerate-api.com/v4/latest/THB',
        parse(data) {
            if (!data?.rates) return null;
            const rates = {};
            EXCHANGE_CURRENCIES.forEach(code => {
                if (data.rates[code]) rates[code] = data.rates[code];
            });
            return { date: data.date, rates };
        }
    }
];
const exchangeRates = { ...DEFAULT_EXCHANGE_RATES };
let exchangeRateDate = null;
let exchangeRatesLoading = false;
const currencyNames = {
    THB: 'บาท',
    USD: 'ดอลลาร์สหรัฐ',
    SGD: 'ดอลลาร์สิงคโปร์',
    JPY: 'เยน',
    CNY: 'หยวน'
};

function getCurrencySymbol(cur) {
    const symbols = { 'THB': '฿', 'USD': '$', 'SGD': 'S$', 'JPY': '¥', 'CNY': 'CN¥' };
    return symbols[cur] || '฿';
}

function getExchangeRate(currency) {
    return exchangeRates[currency || 'THB'] || 1;
}

function formatThb(thbAmount) {
    return '฿' + formatNumber(thbAmount);
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function truncateName(name, max = 14) {
    const s = String(name || '').trim();
    return s.length > max ? s.slice(0, max) + '…' : s;
}

function toThb(amount, currency) {
    return (amount || 0) * getExchangeRate(currency);
}

function updateTargetCurrencyUI() {
    document.querySelectorAll('.currency-symbol').forEach(el => {
        el.textContent = '฿';
    });
    const label = document.getElementById('targetAmountLabel');
    if (label) label.textContent = 'ยอดเงินเป้าหมาย (บาท)';
}

function formatExchangeRatesSummaryHtml() {
    return EXCHANGE_CURRENCIES.map(code =>
        `<span class="rate-chip rate-chip-${code.toLowerCase()}">1 <strong>${code}</strong> ≈ ${formatNumber(exchangeRates[code])} บาท</span>`
    ).join('<span class="rate-sep" aria-hidden="true">·</span>');
}

function updateExchangeRateStatus(isLive) {
    const ratesHtml = formatExchangeRatesSummaryHtml();
    const prefix = isLive
        ? `อัตราแลกเปลี่ยน ณ ${exchangeRateDate ? formatRateDate(exchangeRateDate) : 'ล่าสุด'}`
        : 'อัตราแลกเปลี่ยนโดยประมาณ';
    setRateStatus(`${prefix} · ${ratesHtml}`, isLive ? 'live' : 'fallback', true);
}

function refreshResultsIfVisible() {
    const section = document.getElementById('resultsSection');
    if (section && section.style.display !== 'none') {
        calculate();
    }
}

function formatRateDate(isoDate) {
    if (!isoDate) return '';
    const d = new Date(isoDate + 'T00:00:00');
    return d.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
}

function setRateStatus(message, state, asHtml = false) {
    const el = document.getElementById('rateStatus');
    if (!el) return;
    if (asHtml) el.innerHTML = message;
    else el.textContent = message;
    el.className = 'rate-status' + (state ? ` ${state}` : '');
}

function setRefreshRatesEnabled(enabled) {
    const btn = document.getElementById('btnRefreshRates');
    if (btn) btn.disabled = !enabled;
}

function applyRatesFromApi(rates, date) {
    exchangeRates.THB = 1;
    EXCHANGE_CURRENCIES.forEach(code => {
        const thbPerUnit = rates[code];
        if (thbPerUnit > 0) exchangeRates[code] = 1 / thbPerUnit;
    });
    exchangeRateDate = date || null;
}

async function fetchJsonWithTimeout(url, timeoutMs = 12000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            signal: controller.signal,
            cache: 'no-store',
            headers: { Accept: 'application/json' }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

async function fetchExchangeRates() {
    if (exchangeRatesLoading) return;
    exchangeRatesLoading = true;
    setRefreshRatesEnabled(false);
    setRateStatus('กำลังโหลดอัตราแลกเปลี่ยน...', 'loading');

    for (const source of EXCHANGE_RATE_SOURCES) {
        try {
            const data = await fetchJsonWithTimeout(source.url);
            const parsed = source.parse(data);
            if (!parsed?.rates) throw new Error('Invalid response');

            applyRatesFromApi(parsed.rates, parsed.date);
            updateExchangeRateStatus(true);
            refreshResultsIfVisible();
            exchangeRatesLoading = false;
            setRefreshRatesEnabled(true);
            return;
        } catch {
            // ลองแหล่งถัดไป
        }
    }

    Object.assign(exchangeRates, DEFAULT_EXCHANGE_RATES);
    exchangeRateDate = null;
    updateExchangeRateStatus(false);
    showToast('โหลดอัตราแลกเปลี่ยนไม่สำเร็จ ใช้ค่าประมาณแทน', 'error');
    exchangeRatesLoading = false;
    setRefreshRatesEnabled(true);
}

// ===== Theme =====
const THEME_STORAGE_KEY = 'wealthgrow-theme';

function applyTheme(theme) {
    const next = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(THEME_STORAGE_KEY, next);
    if (document.getElementById('resultsSection')?.style.display !== 'none') {
        const canvas = document.getElementById('growthChart');
        if (canvas?._lastData) {
            drawChart(canvas._lastData.data, canvas._lastData.target, canvas._lastData.reached);
        }
    }
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'light' ? 'dark' : 'light');
}

function initTheme() {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
        applyTheme(saved);
        return;
    }
    if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
        applyTheme('light');
    }
}

function getChartPalette() {
    const light = document.documentElement.getAttribute('data-theme') === 'light';
    return {
        grid: light ? 'rgba(15, 23, 42, 0.1)' : 'rgba(255, 255, 255, 0.06)',
        text: light ? '#64748b' : '#94a3b8',
        pointStroke: light ? '#ffffff' : '#0a0e1a',
        reachedLine: light ? 'rgba(16, 185, 129, 0.35)' : 'rgba(110, 231, 183, 0.4)'
    };
}

// ===== Init =====
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    createParticles();
    addAccount();
    updateTargetCurrencyUI();
    bindEvents();
    fetchExchangeRates();
});

function bindEvents() {
    document.getElementById('btnAddAccount').addEventListener('click', addAccount);
    document.getElementById('btnCalculate').addEventListener('click', calculate);
    document.getElementById('btnResetAll').addEventListener('click', resetAll);
    document.getElementById('btnCollapseTable').addEventListener('click', toggleTable);
    document.getElementById('targetAmount').addEventListener('input', handleMoneyInput);

    document.getElementById('btnRefreshRates').addEventListener('click', fetchExchangeRates);
    document.getElementById('btnThemeToggle').addEventListener('click', toggleTheme);

    document.querySelectorAll('.btn-preset').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const val = e.currentTarget.dataset.value;
            const input = document.getElementById('targetAmount');
            input.value = formatInt(val);
        });
    });
}

// ===== Particles =====
function createParticles() {
    const container = document.getElementById('bgParticles');
    for (let i = 0; i < 30; i++) {
        const p = document.createElement('div');
        p.className = 'particle';
        const size = Math.random() * 4 + 2;
        p.style.cssText = `
            width:${size}px;height:${size}px;
            left:${Math.random()*100}%;
            background:${COLORS[Math.floor(Math.random()*COLORS.length)]};
            animation-duration:${Math.random()*15+10}s;
            animation-delay:${Math.random()*10}s;
        `;
        container.appendChild(p);
    }
}

// ===== Format Helpers =====
function formatNumber(n) {
    if (n === undefined || n === null || isNaN(n)) return '0';
    return Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatInt(n) {
    if (n === undefined || n === null || isNaN(n)) return '0';
    return Number(Math.floor(n)).toLocaleString('th-TH');
}
function parseFormattedNumber(str) {
    if (!str) return 0;
    return parseFloat(str.replace(/,/g, '')) || 0;
}
function handleMoneyInput(e) {
    let raw = e.target.value.replace(/[^0-9.]/g, '');
    const parts = raw.split('.');
    if (parts.length > 2) raw = parts[0] + '.' + parts.slice(1).join('');
    const numPart = parts[0];
    const formatted = numPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    e.target.value = parts.length > 1 ? formatted + '.' + parts[1] : formatted;
}

// ===== Account Management =====
function addAccount() {
    accountIdCounter++;
    const id = accountIdCounter;
    accounts.push({
        id,
        name: `บัญชี ${id}`,
        monthly: 0,
        initial: 0,
        rate: 0,
        rateType: 'yearly',
        currency: 'THB'
    });
    renderAccounts();
}

function removeAccount(id) {
    if (accounts.length <= 1) {
        showToast('ต้องมีอย่างน้อย 1 บัญชี', 'error');
        return;
    }
    accounts = accounts.filter(a => a.id !== id);
    renderAccounts();
}

function renderAccounts() {
    const grid = document.getElementById('accountsGrid');
    grid.innerHTML = '';
    accounts.forEach((acc, idx) => {
        const card = document.createElement('div');
        card.className = 'account-card';
        card.id = `account-${acc.id}`;
        card.innerHTML = `
            <div class="account-card-header">
                <div class="account-name-group">
                    <div class="account-badge">${idx + 1}</div>
                    <input type="text" class="account-name-input" value="${acc.name}"
                           data-id="${acc.id}" data-field="name" placeholder="ชื่อบัญชี">
                </div>
                <div style="display: flex; gap: 8px; align-items: center;">
                    <select class="currency-select-account" data-id="${acc.id}">
                        <option value="THB" ${acc.currency === 'THB' ? 'selected' : ''}>THB</option>
                        <option value="USD" ${acc.currency === 'USD' ? 'selected' : ''}>USD</option>
                        <option value="SGD" ${acc.currency === 'SGD' ? 'selected' : ''}>SGD</option>
                        <option value="JPY" ${acc.currency === 'JPY' ? 'selected' : ''}>JPY</option>
                        <option value="CNY" ${acc.currency === 'CNY' ? 'selected' : ''}>CNY</option>
                    </select>
                    <button class="btn-remove" data-id="${acc.id}" title="ลบบัญชี">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                    </button>
                </div>
            </div>
            <div class="form-group initial-deposit-group">
                <label>เงินต้นเริ่มต้น <span class="currency-label-${acc.id}">(${acc.currency})</span></label>
                <div class="input-with-icon">
                    <span class="input-icon currency-icon-${acc.id}">${getCurrencySymbol(acc.currency)}</span>
                    <input type="text" class="money-input" data-id="${acc.id}" data-field="initial"
                           placeholder="0" value="${acc.initial ? formatInt(acc.initial).replace(/\.00$/,'') : ''}" inputmode="decimal">
                </div>
            </div>
            <div class="form-group">
                <label>จำนวนเงินฝากต่อเดือน <span class="currency-label-${acc.id}">(${acc.currency})</span></label>
                <div class="input-with-icon">
                    <span class="input-icon currency-icon-${acc.id}">${getCurrencySymbol(acc.currency)}</span>
                    <input type="text" class="money-input" data-id="${acc.id}" data-field="monthly"
                           placeholder="5,000" value="${acc.monthly ? formatInt(acc.monthly).replace(/\.00$/,'') : ''}" inputmode="decimal">
                </div>
            </div>
            <div class="form-group">
                <label>อัตราดอกเบี้ย (%)</label>
                <div class="rate-row">
                    <div class="rate-input-wrap">
                        <div class="input-with-icon">
                            <input type="text" class="rate-input" data-id="${acc.id}" data-field="rate"
                                   placeholder="2.5" value="${acc.rate || ''}" inputmode="decimal">
                            <span class="input-suffix">%</span>
                        </div>
                    </div>
                    <div class="rate-toggle" data-id="${acc.id}">
                        <button data-type="monthly" class="${acc.rateType === 'monthly' ? 'active' : ''}">ต่อเดือน</button>
                        <button data-type="yearly" class="${acc.rateType === 'yearly' ? 'active' : ''}">ต่อปี</button>
                    </div>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });

    // Bind events
    grid.querySelectorAll('.account-name-input').forEach(el => {
        el.addEventListener('change', e => {
            const acc = accounts.find(a => a.id === +e.target.dataset.id);
            if (acc) acc.name = e.target.value;
        });
    });
    grid.querySelectorAll('.money-input').forEach(el => {
        el.addEventListener('input', handleMoneyInput);
        el.addEventListener('change', e => {
            const acc = accounts.find(a => a.id === +e.target.dataset.id);
            if (acc) acc[e.target.dataset.field] = parseFormattedNumber(e.target.value);
        });
    });
    grid.querySelectorAll('.rate-input').forEach(el => {
        el.addEventListener('change', e => {
            const acc = accounts.find(a => a.id === +e.target.dataset.id);
            if (acc) acc.rate = parseFloat(e.target.value) || 0;
        });
    });
    grid.querySelectorAll('.rate-toggle').forEach(toggle => {
        toggle.querySelectorAll('button').forEach(btn => {
            btn.addEventListener('click', () => {
                const acc = accounts.find(a => a.id === +toggle.dataset.id);
                if (acc) {
                    acc.rateType = btn.dataset.type;
                    toggle.querySelectorAll('button').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                }
            });
        });
    });
    grid.querySelectorAll('.currency-select-account').forEach(el => {
        el.addEventListener('change', e => {
            const id = +e.target.dataset.id;
            const cur = e.target.value;
            const acc = accounts.find(a => a.id === id);
            if (acc) {
                acc.currency = cur;
                const card = document.getElementById(`account-${id}`);
                if (card) {
                    card.querySelectorAll(`.currency-label-${id}`).forEach(sp => sp.textContent = `(${cur})`);
                    card.querySelectorAll(`.currency-icon-${id}`).forEach(sp => sp.textContent = getCurrencySymbol(cur));
                }
            }
        });
    });
    grid.querySelectorAll('.btn-remove').forEach(btn => {
        btn.addEventListener('click', () => removeAccount(+btn.dataset.id));
    });
}

// ===== Sync account data from inputs =====
function syncAccountsFromInputs() {
    accounts.forEach(acc => {
        const card = document.getElementById(`account-${acc.id}`);
        if (!card) return;
        const nameInput = card.querySelector('[data-field="name"]');
        const initialInput = card.querySelector('[data-field="initial"]');
        const monthlyInput = card.querySelector('[data-field="monthly"]');
        const rateInput = card.querySelector('[data-field="rate"]');
        const activeToggle = card.querySelector('.rate-toggle button.active');
        const currencySelect = card.querySelector('.currency-select-account');
        if (nameInput) acc.name = nameInput.value;
        if (initialInput) acc.initial = parseFormattedNumber(initialInput.value);
        if (monthlyInput) acc.monthly = parseFormattedNumber(monthlyInput.value);
        if (rateInput) acc.rate = parseFloat(rateInput.value) || 0;
        if (activeToggle) acc.rateType = activeToggle.dataset.type;
        if (currencySelect) acc.currency = currencySelect.value;
    });
}

// ===== Calculation =====
function calculate() {
    syncAccountsFromInputs();
    const targetStr = document.getElementById('targetAmount').value;
    const target = parseFormattedNumber(targetStr);

    // Validate (compare in THB after currency conversion)
    const totalMonthly = accounts.reduce((s, a) => s + toThb(a.monthly, a.currency), 0);
    const totalInitial = accounts.reduce((s, a) => s + toThb(a.initial, a.currency), 0);
    if (totalMonthly <= 0 && totalInitial <= 0) {
        showToast('กรุณาระบุจำนวนเงินฝากหรือเงินต้นอย่างน้อย 1 บัญชี', 'error');
        return;
    }
    if (target <= 0) {
        showToast('กรุณาระบุยอดเงินเป้าหมาย', 'error');
        return;
    }

    // Calculate month-by-month
    const maxMonths = 1200; // 100 years max
    let monthlyData = [];
    let accountBalances = accounts.map(a => {
        const initialTHB = toThb(a.initial, a.currency);
        const monthlyTHB = toThb(a.monthly, a.currency);
        return {
            ...a,
            initialTHB,
            monthlyTHB,
            balance: initialTHB,
            totalDeposit: initialTHB,
            totalInterest: 0
        };
    });
    let reached = -1;
    let reachedAccountSnapshot = null; // snapshot at the month target is reached

    for (let m = 1; m <= maxMonths; m++) {
        let totalBalance = 0;
        let totalDeposit = 0;
        let totalInterest = 0;
        let monthInterest = 0;

        const accountSnapshots = accountBalances.map(ab => {
            const monthlyRate = ab.rateType === 'yearly' ? (ab.rate / 100 / 12) : (ab.rate / 100);
            ab.balance += ab.monthlyTHB;
            ab.totalDeposit += ab.monthlyTHB;
            const interest = ab.balance * monthlyRate;
            ab.balance += interest;
            ab.totalInterest += interest;
            monthInterest += interest;
            totalBalance += ab.balance;
            totalDeposit += ab.totalDeposit;
            totalInterest += ab.totalInterest;
            return {
                id: ab.id,
                name: ab.name,
                balance: ab.balance,
                monthInterest: interest
            };
        });

        monthlyData.push({
            month: m,
            accounts: accountSnapshots,
            totalDeposit,
            monthInterest,
            totalInterest,
            totalBalance
        });

        if (reached === -1 && totalBalance >= target) {
            reached = m;
            // Snapshot account balances at the month the target is reached
            reachedAccountSnapshot = accountBalances.map(ab => ({
                ...ab,
                balance: ab.balance,
                totalDeposit: ab.totalDeposit,
                totalInterest: ab.totalInterest
            }));
        }

        // Stop early once we have enough data for display (reached + buffer)
        if (reached !== -1) {
            const buffer = Math.max(12, Math.floor(reached * 0.2));
            if (m >= reached + buffer) break;
        }
    }

    // If target not reached within maxMonths
    if (reached === -1) {
        showToast(`ไม่สามารถถึงเป้าหมายภายใน ${maxMonths / 12} ปี กรุณาเพิ่มเงินฝากหรือลดเป้าหมาย`, 'error');
        reached = maxMonths;
        reachedAccountSnapshot = accountBalances.map(ab => ({ ...ab }));
    }

    renderResults(monthlyData, target, reached, reachedAccountSnapshot);
}

// ===== Render Results =====
function renderResults(data, target, reachedMonth, accountBalances) {
    const section = document.getElementById('resultsSection');
    section.style.display = 'block';
    setTimeout(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);

    const final = data[reachedMonth - 1];
    const years = Math.floor(reachedMonth / 12);
    const months = reachedMonth % 12;
    const timeStr = years > 0 ? `${years} ปี ${months > 0 ? months + ' เดือน' : ''}` : `${months} เดือน`;

    document.getElementById('resultsSummaryText').textContent =
        `ใช้เวลา ${timeStr} (${reachedMonth} เดือน) ถึงเป้าหมาย ${formatThb(target)}`;

    // Summary cards
    document.getElementById('summaryCards').innerHTML = `
        <div class="summary-card">
            <div class="summary-card-label">ระยะเวลาถึงเป้าหมาย</div>
            <div class="summary-card-value">${timeStr}</div>
            <div class="summary-card-sub">${reachedMonth} เดือน</div>
        </div>
        <div class="summary-card">
            <div class="summary-card-label">เงินฝากสะสมรวม</div>
            <div class="summary-card-value">${formatThb(final.totalDeposit)}</div>
            <div class="summary-card-sub">จากทุกบัญชี</div>
        </div>
        <div class="summary-card">
            <div class="summary-card-label">ดอกเบี้ยสะสมรวม</div>
            <div class="summary-card-value">${formatThb(final.totalInterest)}</div>
            <div class="summary-card-sub">ดอกเบี้ยทบต้น</div>
        </div>
        <div class="summary-card">
            <div class="summary-card-label">ยอดเงินรวมทั้งหมด</div>
            <div class="summary-card-value">${formatThb(final.totalBalance)}</div>
            <div class="summary-card-sub">ณ เดือนที่ ${reachedMonth}</div>
        </div>
    `;

    // Chart
    drawChart(data, target, reachedMonth);

    // Breakdown table
    const accountMeta = accountBalances.map(ab => ({ id: ab.id, name: ab.name }));
    renderTable(data, reachedMonth, accountMeta);

    // Account details
    renderAccountDetails(accountBalances, reachedMonth);
}

// ===== Chart Drawing (Canvas) =====
function drawChart(data, target, reachedMonth) {
    const canvas = document.getElementById('growthChart');
    const ctx = canvas.getContext('2d');
    const container = canvas.parentElement;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = container.clientWidth * dpr;
    canvas.height = container.clientHeight * dpr;
    ctx.scale(dpr, dpr);
    const W = container.clientWidth;
    const H = container.clientHeight;

    ctx.clearRect(0, 0, W, H);
    canvas._lastData = { data, target, reachedMonth };

    const padL = 80, padR = 30, padT = 20, padB = 50;
    const chartW = W - padL - padR;
    const chartH = H - padT - padB;

    const maxVal = Math.max(target, data[data.length - 1].totalBalance) * 1.1;
    const maxMonth = data.length;

    function xPos(m) { return padL + (m / maxMonth) * chartW; }
    function yPos(v) { return padT + chartH - (v / maxVal) * chartH; }

    const palette = getChartPalette();

    // Grid lines
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    const gridLines = 5;
    for (let i = 0; i <= gridLines; i++) {
        const y = padT + (chartH / gridLines) * i;
        ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke();
        const val = maxVal - (maxVal / gridLines) * i;
        ctx.fillStyle = palette.text;
        ctx.font = '11px Inter, Noto Sans Thai, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(val >= 1000000 ? (val / 1000000).toFixed(1) + 'M' : val >= 1000 ? (val / 1000).toFixed(0) + 'K' : val.toFixed(0), padL - 8, y + 4);
    }

    // X axis labels
    ctx.fillStyle = palette.text;
    ctx.textAlign = 'center';
    const step = Math.max(1, Math.ceil(maxMonth / 10));
    for (let m = 0; m <= maxMonth; m += step) {
        if (m === 0) continue;
        const x = xPos(m);
        ctx.fillText(m >= 12 ? (m / 12).toFixed(0) + 'ปี' : m + 'ด.', x, H - padB + 25);
    }

    // Deposit area fill
    ctx.beginPath();
    ctx.moveTo(xPos(0), yPos(0));
    data.forEach((d, i) => ctx.lineTo(xPos(i + 1), yPos((d.totalDeposit))));
    ctx.lineTo(xPos(data.length), yPos(0));
    ctx.closePath();
    const depGrad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
    depGrad.addColorStop(0, 'rgba(59,130,246,0.25)');
    depGrad.addColorStop(1, 'rgba(59,130,246,0.02)');
    ctx.fillStyle = depGrad;
    ctx.fill();

    // Total area fill
    ctx.beginPath();
    ctx.moveTo(xPos(0), yPos(0));
    data.forEach((d, i) => ctx.lineTo(xPos(i + 1), yPos((d.totalBalance))));
    ctx.lineTo(xPos(data.length), yPos(0));
    ctx.closePath();
    const totGrad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
    totGrad.addColorStop(0, 'rgba(110,231,183,0.25)');
    totGrad.addColorStop(1, 'rgba(110,231,183,0.02)');
    ctx.fillStyle = totGrad;
    ctx.fill();

    // Deposit line
    ctx.beginPath();
    ctx.strokeStyle = '#3B82F6';
    ctx.lineWidth = 2.5;
    data.forEach((d, i) => {
        if (i === 0) ctx.moveTo(xPos(1), yPos((d.totalDeposit)));
        else ctx.lineTo(xPos(i + 1), yPos((d.totalDeposit)));
    });
    ctx.stroke();

    // Total line
    ctx.beginPath();
    ctx.strokeStyle = '#6EE7B7';
    ctx.lineWidth = 2.5;
    data.forEach((d, i) => {
        if (i === 0) ctx.moveTo(xPos(1), yPos((d.totalBalance)));
        else ctx.lineTo(xPos(i + 1), yPos((d.totalBalance)));
    });
    ctx.stroke();

    // Target line
    const targetDisplay = (target);
    if (targetDisplay > 0 && targetDisplay <= maxVal) {
        const ty = yPos(targetDisplay);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#F472B6';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(padL, ty); ctx.lineTo(W - padR, ty); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#F472B6';
        ctx.font = 'bold 12px Inter, Noto Sans Thai, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('เป้าหมาย ' + formatThb(target), padL + 5, ty - 8);
    }

    // Reached point
    if (reachedMonth <= data.length) {
        const rx = xPos(reachedMonth);
        const ry = yPos((data[reachedMonth - 1].totalBalance));
        ctx.beginPath();
        ctx.arc(rx, ry, 6, 0, Math.PI * 2);
        ctx.fillStyle = '#6EE7B7';
        ctx.fill();
        ctx.strokeStyle = palette.pointStroke;
        ctx.lineWidth = 2;
        ctx.stroke();
        // Vertical dashed line
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = palette.reachedLine;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx, padT + chartH); ctx.stroke();
        ctx.setLineDash([]);
    }
}

// ===== Render Table =====
function renderTable(data, reachedMonth, accountMeta) {
    const thead = document.getElementById('breakdownHead');
    const tbody = document.getElementById('breakdownBody');
    if (!thead || !tbody || !accountMeta?.length) return;

    const accountCount = accountMeta.length;
    const balanceHeaders = accountMeta.map((acc, idx) => {
        const color = COLORS[idx % COLORS.length];
        return `<th class="col-account" style="--acc-color:${color}" title="${escapeHtml(acc.name)}">
            ${escapeHtml(truncateName(acc.name))}
            <span class="th-sub">ยอด (฿)</span>
        </th>`;
    }).join('');
    const interestHeaders = accountMeta.map((acc, idx) => {
        const color = COLORS[idx % COLORS.length];
        const startClass = idx === 0 ? ' col-interest-start' : '';
        return `<th class="col-account col-interest${startClass}" style="--acc-color:${color}" title="${escapeHtml(acc.name)}">
            ${escapeHtml(truncateName(acc.name))}
            <span class="th-sub">ดบ.เดือน (฿)</span>
        </th>`;
    }).join('');

    thead.innerHTML = `
        <tr class="th-group-row">
            <th rowspan="2" class="col-month">เดือน</th>
            <th colspan="${accountCount}" class="th-group">ยอดแต่ละบัญชี</th>
            <th colspan="${accountCount}" class="th-group th-group-interest">ดอกเบี้ยรายเดือนแต่ละบัญชี</th>
            <th colspan="4" class="th-group th-group-totals">สรุปรวม</th>
        </tr>
        <tr class="th-detail-row">
            ${balanceHeaders}
            ${interestHeaders}
            <th class="col-total col-total-start">ยอดรวม</th>
            <th class="col-total">ดอกเบี้ยเดือน</th>
            <th class="col-total">ดอกเบี้ยสะสม</th>
            <th class="col-total">เงินฝากสะสม</th>
        </tr>
    `;

    tbody.innerHTML = '';

    const limit = Math.min(data.length, reachedMonth);
    const showMonths = [];
    for (let i = 0; i < limit; i++) {
        const m = i + 1;
        if (m <= 60 || m === reachedMonth) {
            showMonths.push(i);
        } else if (m <= 120 && m % 3 === 0) {
            showMonths.push(i);
        } else if (m <= 360 && m % 6 === 0) {
            showMonths.push(i);
        } else if (m % 12 === 0) {
            showMonths.push(i);
        }
    }
    if (!showMonths.includes(reachedMonth - 1)) {
        showMonths.push(reachedMonth - 1);
        showMonths.sort((a, b) => a - b);
    }

    showMonths.forEach(i => {
        const d = data[i];
        const tr = document.createElement('tr');
        if (d.month === reachedMonth) tr.className = 'highlight-row';

        const balanceCells = accountMeta.map(meta => {
            const snap = d.accounts?.find(a => a.id === meta.id);
            const balance = snap ? snap.balance : 0;
            return `<td class="col-account">${formatThb(balance)}</td>`;
        }).join('');
        const interestCells = accountMeta.map((meta, idx) => {
            const snap = d.accounts?.find(a => a.id === meta.id);
            const interest = snap ? snap.monthInterest : 0;
            const startClass = idx === 0 ? ' col-interest-start' : '';
            return `<td class="col-account col-interest${startClass}">${formatThb(interest)}</td>`;
        }).join('');

        tr.innerHTML = `
            <td class="col-month">${d.month}</td>
            ${balanceCells}
            ${interestCells}
            <td class="col-total col-total-start">${formatThb(d.totalBalance)}</td>
            <td class="col-total">${formatThb(d.monthInterest)}</td>
            <td class="col-total">${formatThb(d.totalInterest)}</td>
            <td class="col-total">${formatThb(d.totalDeposit)}</td>
        `;
        tbody.appendChild(tr);
    });
}

// ===== Account Details =====
function renderAccountDetails(accountBalances, reachedMonth) {
    const grid = document.getElementById('accountDetailsGrid');
    grid.innerHTML = '';
    accountBalances.forEach((ab, idx) => {
        const bgColor = COLORS[idx % COLORS.length];
        const div = document.createElement('div');
        div.className = 'account-detail-item';
        div.innerHTML = `
            <h4><span class="detail-badge" style="background:${bgColor}">${idx + 1}</span>${ab.name}</h4>
            <div class="account-detail-row"><span>สกุลเงิน</span><span>${ab.currency}</span></div>
            <div class="account-detail-row"><span>เงินต้นเริ่มต้น</span><span>${ab.currency !== 'THB' ? getCurrencySymbol(ab.currency) + formatNumber(ab.initial || 0) + ' (฿' + formatNumber(ab.initialTHB) + ')' : '฿' + formatNumber(ab.initial || 0)}</span></div>
            <div class="account-detail-row"><span>ฝากต่อเดือน</span><span>${ab.currency !== 'THB' ? getCurrencySymbol(ab.currency) + formatNumber(ab.monthly) + ' (฿' + formatNumber(ab.monthlyTHB) + ')' : '฿' + formatNumber(ab.monthly)}</span></div>
            <div class="account-detail-row"><span>อัตราดอกเบี้ย</span><span>${ab.rate}% ${ab.rateType === 'yearly' ? 'ต่อปี' : 'ต่อเดือน'}</span></div>
            <div class="account-detail-row"><span>เงินฝากสะสม (THB)</span><span>฿${formatNumber(ab.totalDeposit)}</span></div>
            <div class="account-detail-row"><span>ดอกเบี้ยสะสม (THB)</span><span style="color:${bgColor}">฿${formatNumber(ab.totalInterest)}</span></div>
            <div class="account-detail-row"><span>ยอดรวม (THB)</span><span style="color:${bgColor};font-size:1.05rem">฿${formatNumber(ab.balance)}</span></div>
        `;
        grid.appendChild(div);
    });
}

// ===== Toggle Table =====
function toggleTable() {
    document.getElementById('tableWrapper').classList.toggle('collapsed');
}

// ===== Reset =====
function resetAll() {
    accounts = [];
    accountIdCounter = 0;
    addAccount();
    document.getElementById('targetAmount').value = '';
    document.getElementById('resultsSection').style.display = 'none';
    showToast('รีเซ็ตเรียบร้อยแล้ว', 'success');
}

// ===== Toast =====
function showToast(msg, type = 'info') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="toast-icon">${type === 'error' ? '⚠️' : '✅'}</span><span>${msg}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.animation = 'toastOut 0.3s ease-in forwards';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

// ===== Resize handler for chart =====
window.addEventListener('resize', () => {
    if (document.getElementById('resultsSection').style.display !== 'none') {
        // Re-trigger chart render if visible
        const canvas = document.getElementById('growthChart');
        if (canvas && canvas._lastData) {
            drawChart(canvas._lastData.data, canvas._lastData.target, canvas._lastData.reached);
        }
    }
});
