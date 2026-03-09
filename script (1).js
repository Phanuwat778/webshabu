// ==========================================
// Shabu POS - Frontend State Management
// ==========================================

const tables = [];
const TOTAL_TABLES = 12;
const STANDARD_TIME_MINS = 120;
let activeTableId = null;
let globalTimerInterval = null;

// SPA Navigation State
let currentPage = 'homePage';

// Sales & Cost State
let totalRevenue = 0;
let totalCost = 0;
let salesHistory = [];

// Stock State
const initialStock = [
    { id: 'meat', name: 'หมูสไลด์ (kg)', amount: 50, default: 50, deductPerAdult: 0.5, deductPerChild: 0.25 },
    { id: 'beef', name: 'เนื้อสไลด์ (kg)', amount: 30, default: 30, deductPerAdult: 0.5, deductPerChild: 0.25 },
    { id: 'veg', name: 'ชุดผักรวม (ชุด)', amount: 100, default: 100, deductPerAdult: 1, deductPerChild: 0.5 },
    { id: 'soup', name: 'น้ำซุป (หม้อ)', amount: 150, default: 150, deductPerAdult: 0.5, deductPerChild: 0.5 } // Approx 1 pot per 2 people
];
let stockItems = JSON.parse(JSON.stringify(initialStock)); // Deep copy using JSON

// Initialize Tables
function initTables() {
    for (let i = 1; i <= TOTAL_TABLES; i++) {
        tables.push({
            id: i,
            status: 'empty', // 'empty', 'active', 'waiting'
            buffetPrice: 199,
            adultCount: 0,
            childCount: 0,
            waterCount: 0,
            timeRemaining: STANDARD_TIME_MINS * 60, // in seconds
            isPaused: false,
            totalPrice: 0
        });
    }
    renderTableGrid();
    startGlobalTimer();
    renderStock(); // Initial stock render
}

// ------------------------------------------
// Rendering Area
// ------------------------------------------

function renderTableGrid() {
    const grid = document.getElementById('tableGrid');
    grid.innerHTML = '';

    tables.forEach(table => {
        const card = document.createElement('div');
        card.className = `table-card status-${table.status} ${activeTableId === table.id ? 'active-selection' : ''}`;
        card.onclick = () => selectTablet(table.id);

        // Time format if active
        let timeLabel = '--:--';
        if (table.status === 'active' || (table.status === 'waiting' && table.timeRemaining > 0)) {
            const m = Math.floor(table.timeRemaining / 60).toString().padStart(2, '0');
            const s = (table.timeRemaining % 60).toString().padStart(2, '0');
            timeLabel = `${m}:${s}`;
        }

        // Price formatting if waiting
        let badgeHTML = '';
        if (table.status === 'active') {
            badgeHTML = `<div class="time-badge">${timeLabel}</div>`;
        } else if (table.status === 'waiting') {
            badgeHTML = `<div class="time-badge" style="background: rgba(255, 193, 7, 0.7); color: #000;">💸 ${table.totalPrice} ฿</div>`;
        }

        card.innerHTML = `
            <h2>โต๊ะ ${table.id}</h2>
            ${badgeHTML}
        `;
        grid.appendChild(card);
    });
}

function selectTablet(id) {
    activeTableId = id;
    renderTableGrid(); // update border
    renderOrderPanel();
}

function renderOrderPanel() {
    if (!activeTableId) return;

    const table = tables.find(t => t.id === activeTableId);

    // Toggle displays
    document.getElementById('emptyState').classList.add('hidden');
    document.getElementById('panelContent').classList.remove('hidden');

    // Header info
    document.getElementById('selectedTableLabel').innerText = `โต๊ะ ${table.id}`;

    const statusBadge = document.getElementById('tableStatusBadge');
    statusBadge.classList.remove('hidden', 'green', 'red', 'yellow');
    if (table.status === 'empty') {
        statusBadge.classList.add('green');
        statusBadge.innerText = 'ว่าง';
    } else if (table.status === 'active') {
        statusBadge.classList.add('red');
        statusBadge.innerText = 'กำลังทาน';
    } else {
        statusBadge.classList.add('yellow');
        statusBadge.innerText = 'รอเช็คบิล';
    }

    // Buffet Prices
    document.querySelectorAll('.price-select .btn').forEach(btn => {
        btn.classList.remove('selected');
        if (parseInt(btn.dataset.price) === table.buffetPrice) {
            btn.classList.add('selected');
        }
        btn.onclick = () => updateBuffetPrice(parseInt(btn.dataset.price));
    });

    // Counts
    document.getElementById('adultCountDisplay').innerText = table.adultCount;
    document.getElementById('childCountDisplay').innerText = table.childCount;
    document.getElementById('waterCountDisplay').innerText = table.waterCount;

    // Timer display
    const m = Math.floor(table.timeRemaining / 60).toString().padStart(2, '0');
    const s = (table.timeRemaining % 60).toString().padStart(2, '0');
    const timeDisplay = document.getElementById('timeRemainingDisplay');
    timeDisplay.innerText = `${m}:${s}`;

    // Add visual warning if time is low (e.g., < 10 mins)
    if (table.timeRemaining <= 600 && table.status === 'active') {
        timeDisplay.style.color = 'var(--primary)';
    } else {
        timeDisplay.style.color = 'inherit';
    }

    // Buttons State
    document.getElementById('btnStartTimer').disabled = (table.status !== 'empty');
    if (table.status !== 'empty') document.getElementById('btnStartTimer').style.opacity = '0.5';
    else document.getElementById('btnStartTimer').style.opacity = '1';

    // Show/hide Checkout and QR Payment buttons
    const btnCheckout = document.getElementById('btnCheckout');
    const btnPayQR = document.getElementById('btnPayQR');

    if (table.status === 'waiting') {
        btnCheckout.classList.add('hidden');
        btnPayQR.classList.remove('hidden');
    } else {
        btnCheckout.classList.remove('hidden');
        btnPayQR.classList.add('hidden');
    }

    const btnPause = document.getElementById('btnPauseTimer');
    btnPause.innerText = table.isPaused ? "เล่นต่อ" : "พัก";
    btnPause.className = table.isPaused ? "btn primary" : "btn warning";

    calculatePrice();
}

// ------------------------------------------
// Actions
// ------------------------------------------

function updateBuffetPrice(price) {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);
    // if(table.status === 'waiting') return; // Optionally lock when waiting to pay
    table.buffetPrice = price;
    renderOrderPanel();
}

function updateCount(type, delta) {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    if (type === 'adult') {
        table.adultCount = Math.max(0, table.adultCount + delta);
    } else if (type === 'child') {
        table.childCount = Math.max(0, table.childCount + delta);
    } else if (type === 'water') {
        table.waterCount = Math.max(0, table.waterCount + delta);
    }

    renderOrderPanel();
}

function calculatePrice() {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    const adultTotal = table.adultCount * table.buffetPrice;
    const childPrice = Math.floor(table.buffetPrice / 2); // Half price
    const childTotal = table.childCount * childPrice;
    const waterTotal = table.waterCount * 39; // Refill price

    table.totalPrice = adultTotal + childTotal + waterTotal;
    document.getElementById('totalPriceDisplay').innerText = `${table.totalPrice.toLocaleString()} ฿`;
}

// ------------------------------------------
// Time Management
// ------------------------------------------

function startTimer() {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    if (table.adultCount === 0 && table.childCount === 0) {
        alert("กรุณาระบุจำนวนลูกค้าก่อนเริ่มเวลา");
        return;
    }

    table.status = 'active';
    table.isPaused = false;
    renderOrderPanel();
    renderTableGrid();
}

function pauseTimer() {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);
    if (table.status !== 'active') return;

    table.isPaused = !table.isPaused;
    renderOrderPanel();
}

function addTime(mins) {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);
    table.timeRemaining += (mins * 60);
    renderOrderPanel();
}

function resetTimer() {
    if (!activeTableId) return;
    if (confirm("คุณต้องการเริ่มเวลาใหม่ 120 นาทีใช่หรือไม่?")) {
        const table = tables.find(t => t.id === activeTableId);
        table.timeRemaining = STANDARD_TIME_MINS * 60;
        table.isPaused = false;
        renderOrderPanel();
        renderTableGrid();
    }
}

// Global Timer Loop
function startGlobalTimer() {
    if (globalTimerInterval) clearInterval(globalTimerInterval);

    globalTimerInterval = setInterval(() => {
        let needsUpdate = false;

        tables.forEach(table => {
            if (table.status === 'active' && !table.isPaused && table.timeRemaining > 0) {
                table.timeRemaining -= 1;

                if (table.timeRemaining === 0) {
                    alert(`หมดเวลา! โต๊ะ ${table.id} กรุณาตรวจสอบ`);
                }
                needsUpdate = true;
            }
        });

        // Small optimization to avoid aggressive re-rendering
        if (needsUpdate) {
            renderTableGrid();
            if (activeTableId) renderOrderPanel();
        }

    }, 1000);
}

// ------------------------------------------
// Checkout / Clear
// ------------------------------------------

function checkout() {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    if (table.status === 'empty') {
        alert("โต๊ะยังว่างอยู่");
        return;
    }

    table.status = 'waiting';
    table.isPaused = true;
    renderTableGrid();
    renderOrderPanel();
}

function openPaymentModal() {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    document.getElementById('paymentTableId').innerText = table.id;
    document.getElementById('paymentTotalAmount').innerText = `${table.totalPrice.toLocaleString()} ฿`;
    navigateTo('paymentPage');
}

function confirmPayment() {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    // Record Sales
    const revenue = table.totalPrice;
    const cost = Math.floor(revenue * 0.5); // Estimate 50% cost

    totalRevenue += revenue;
    totalCost += cost;

    const now = new Date();
    const timeString = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

    salesHistory.push({
        time: timeString,
        tableId: table.id,
        total: revenue
    });

    updateDashboardStats();
    renderSalesHistory();

    // Deduct Stock based on customer count
    const adultCount = table.adultCount;
    const childCount = table.childCount;

    stockItems.forEach(item => {
        const deducted = (item.deductPerAdult * adultCount) + (item.deductPerChild * childCount);
        item.amount = Math.max(0, item.amount - deducted);
    });
    renderStock();

    navigateTo('homePage');
    alert(`ชำระเงินสำเร็จ! ยอดชำระ ${table.totalPrice.toLocaleString()} ฿`);

    clearTable(true); // pass true to skip confirmation prompt
}

// ------------------------------------------
// SPA Routing Logic
// ------------------------------------------

function navigateTo(pageId) {
    // Hide all pages
    document.querySelectorAll('.page').forEach(page => {
        page.classList.remove('active');
        page.style.setProperty('display', 'none', 'important');
        page.style.setProperty('pointer-events', 'none', 'important');
    });

    // Show target page
    const target = document.getElementById(pageId);
    if (target) {
        target.style.setProperty('display', 'block', 'important');
        // Small timeout to allow display:block to apply before opacity transition
        setTimeout(() => {
            target.classList.add('active');
            target.style.setProperty('pointer-events', 'auto', 'important');
        }, 10);
    }
    currentPage = pageId;
}

// ------------------------------------------
// Dashboard & Analytics
// ------------------------------------------

function updateDashboardStats() {
    const netProfit = totalRevenue - totalCost;
    document.getElementById('dashTotalRevenue').innerText = `${totalRevenue.toLocaleString()} ฿`;
    document.getElementById('dashTotalCost').innerText = `${totalCost.toLocaleString()} ฿`;
    document.getElementById('dashNetProfit').innerText = `${netProfit.toLocaleString()} ฿`;
}

function renderSalesHistory() {
    const tbody = document.getElementById('salesHistoryBody');
    tbody.innerHTML = '';

    // Reverse to show newest first
    [...salesHistory].reverse().forEach(sale => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${sale.time}</td>
            <td>โต๊ะ ${sale.tableId}</td>
            <td>${sale.total.toLocaleString()} ฿</td>
        `;
        tbody.appendChild(tr);
    });
}

function clearSalesHistory() {
    if (confirm("คุณต้องการลบประวัติการขายและสรุปยอดทั้งหมดใช่หรือไม่?")) {
        totalRevenue = 0;
        totalCost = 0;
        salesHistory = [];
        updateDashboardStats();
        renderSalesHistory();
    }
}

// ------------------------------------------
// Stock Management Dashboard
// ------------------------------------------

function renderStock() {
    const container = document.getElementById('stockListContainer');
    if (!container) return;
    container.innerHTML = '';

    stockItems.forEach((item, index) => {
        const div = document.createElement('div');
        div.className = 'stock-item-row';
        div.innerHTML = `
            <div class="stock-info" style="display: flex; justify-content: space-between; width: 60%">
                <span class="stock-name">${item.name}</span>
                <strong class="stock-amount ${item.amount <= item.default * 0.2 ? 'text-danger' : 'text-primary'}">${item.amount}</strong>
            </div>
            <div class="stock-controls counter-controls" style="display: flex; gap: 5px;">
                <button class="btn icon-btn" onclick="updateStock('${item.id}', -1)">-</button>
                <button class="btn icon-btn" onclick="updateStock('${item.id}', 1)">+</button>
            </div>
        `;
        div.style.display = 'flex';
        div.style.justifyContent = 'space-between';
        div.style.padding = '10px 0';
        div.style.borderBottom = '1px solid #eee';
        container.appendChild(div);
    });
}

function updateStock(id, delta) {
    const item = stockItems.find(i => i.id === id);
    if (item) {
        item.amount = Math.max(0, item.amount + delta);
        renderStock();
    }
}

function resetStock() {
    if (confirm("ต้องการรีเซ็ตปริมาณสต็อกเป็นค่าเริ่มต้นหรือไม่?")) {
        stockItems = JSON.parse(JSON.stringify(initialStock));
        renderStock();
    }
}

function clearTable(skipConfirm = false) {
    if (!activeTableId) return;
    const table = tables.find(t => t.id === activeTableId);

    if (skipConfirm || confirm(`คุณต้องการเคลียร์ยอดโต๊ะ ${table.id} ใช่หรือไม่? ยอดรวม: ${table.totalPrice} ฿`)) {
        // Reset properties
        table.status = 'empty';
        table.buffetPrice = 199;
        table.adultCount = 0;
        table.childCount = 0;
        table.waterCount = 0;
        table.totalPrice = 0;
        table.timeRemaining = STANDARD_TIME_MINS * 60;
        table.isPaused = false;

        activeTableId = null; // deselect
        document.getElementById('emptyState').classList.remove('hidden');
        document.getElementById('panelContent').classList.add('hidden');
        document.getElementById('selectedTableLabel').innerText = "กรุณาเลือกโต๊ะ";
        document.getElementById('tableStatusBadge').classList.add('hidden');

        renderTableGrid();
    }
}

// Initial Boot
window.onload = () => {
    initTables();
};
