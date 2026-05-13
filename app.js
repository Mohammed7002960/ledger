// IndexedDB Initialization
let db;
const request = indexedDB.open('WosoolLedgerDB', 1);

request.onupgradeneeded = (e) => {
    db = e.target.result;
    if (!db.objectStoreNames.contains('clients')) {
        db.createObjectStore('clients', { keyPath: 'id', autoIncrement: true });
    }
    if (!db.objectStoreNames.contains('transactions')) {
        db.createObjectStore('transactions', { keyPath: 'id', autoIncrement: true });
    }
};

request.onsuccess = (e) => {
    db = e.target.result;
    initApp();
};

// UI Elements
const dashboardScreen = document.getElementById('dashboard-screen');
const ledgerScreen = document.getElementById('ledger-screen');
const modalOverlay = document.getElementById('modal-overlay');
const addClientBtn = document.getElementById('add-client-btn');
const clientList = document.getElementById('client-list');

let currentClientId = null;
let currentTransType = 'Debit';

function initApp() {
    renderClients();
    updateStats();
}

// Navigation & Modals
addClientBtn.onclick = () => {
    modalOverlay.style.display = 'flex';
    document.getElementById('add-client-modal').style.display = 'block';
    document.getElementById('transaction-modal').style.display = 'none';
    document.getElementById('image-preview-modal').style.display = 'none';
};

function closeModals() {
    modalOverlay.style.display = 'none';
    document.getElementById('new-client-name').value = '';
    document.getElementById('new-client-phone').value = '';
    document.getElementById('trans-amount').value = '';
    document.getElementById('trans-op-type').value = '';
    document.getElementById('trans-desc').value = '';
    document.getElementById('add-client-modal').style.display = 'none';
    document.getElementById('transaction-modal').style.display = 'none';
    document.getElementById('image-preview-modal').style.display = 'none';
}

function openImagePreviewModal(imageSrc, fileName, blob) {
    document.getElementById('preview-image').src = imageSrc;
    
    // 1. Save as PDF (The ONLY reliable way in file:/// mode)
    const shareBtn = document.getElementById('share-image-btn');
    shareBtn.innerText = 'حفظ كـ PDF ومشاركة 📄';
    shareBtn.style.background = '#3880ff';
    shareBtn.onclick = () => {
        const printWindow = window.open('', '_blank');
        if (printWindow) {
            printWindow.document.write(`<img src="${imageSrc}" style="width:100%;" onload="window.print();window.close();">`);
            printWindow.document.close();
        } else {
            alert('يرجى السماح بالنوافذ المنبثقة من إعدادات المتصفح.');
        }
    };

    // 2. Direct View for Long Press (Fallback for saving as image)
    const copyBtn = document.getElementById('copy-image-btn');
    copyBtn.innerText = 'فتح الصورة للحفظ اليدوي 🖼️';
    copyBtn.onclick = () => {
        const newWindow = window.open();
        if (newWindow) {
            newWindow.document.write(`<body style="margin:0;"><img src="${imageSrc}" style="width:100%;"></body>`);
        } else {
            alert('اضغط مطولاً على الصورة الظاهرة أمامك الآن في التطبيق واختر "حفظ".');
        }
    };

    // 3. Try Direct Save (Might work on some devices)
    const downloadBtn = document.getElementById('download-image-btn');
    downloadBtn.innerText = 'محاولة حفظ مباشر 📥';
    downloadBtn.onclick = () => {
        const a = document.createElement('a');
        a.href = imageSrc;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    };

    modalOverlay.style.display = 'flex';
    document.getElementById('add-client-modal').style.display = 'none';
    document.getElementById('transaction-modal').style.display = 'none';
    document.getElementById('image-preview-modal').style.display = 'block';
}

function openTransactionModal(type) {
    currentTransType = type;
    document.getElementById('transaction-modal-title').innerText = type === 'Debit' ? 'إضافة مبلغ مَدين (+)' : 'إضافة مبلغ دائن (-)';
    document.getElementById('trans-date').valueAsDate = new Date();
    modalOverlay.style.display = 'flex';
    document.getElementById('transaction-modal').style.display = 'block';
    document.getElementById('add-client-modal').style.display = 'none';
    document.getElementById('image-preview-modal').style.display = 'none';
}

// Database Operations
function addClient() {
    const name = document.getElementById('new-client-name').value;
    const phone = document.getElementById('new-client-phone').value;
    const currency = document.getElementById('new-client-currency').value || 'ريال يمني';
    if (!name) return alert('يرجى إدخال الاسم');

    const tx = db.transaction('clients', 'readwrite');
    const store = tx.objectStore('clients');
    store.add({ name, phone, currency, createdAt: new Date() });
    
    tx.oncomplete = () => {
        closeModals();
        renderClients();
    };
}

document.getElementById('save-client-confirm').onclick = addClient;

function addTransaction() {
    const amount = parseFloat(document.getElementById('trans-amount').value);
    const currency = document.getElementById('trans-currency').value;
    const opType = document.getElementById('trans-op-type').value;
    const desc = document.getElementById('trans-desc').value;
    const date = document.getElementById('trans-date').value;

    if (isNaN(amount)) return alert('يرجى إدخال مبلغ صحيح');

    const tx = db.transaction('transactions', 'readwrite');
    const store = tx.objectStore('transactions');
    store.add({
        clientId: parseInt(currentClientId),
        amount: amount,
        currency: currency,
        type: currentTransType,
        opType: opType,
        desc: desc,
        date: date
    });
    
    tx.oncomplete = () => {
        closeModals();
        renderLedger(currentClientId);
        updateStats();
    };
}

document.getElementById('save-trans-confirm').onclick = addTransaction;

// Rendering
async function renderClients() {
    clientList.innerHTML = '';
    const txClients = db.transaction('clients', 'readonly');
    const clients = await getAll(txClients.objectStore('clients'));
    
    const txTrans = db.transaction('transactions', 'readonly');
    const transactions = await getAll(txTrans.objectStore('transactions'));

    if (clients.length === 0) {
        clientList.innerHTML = '<p style="text-align:center; color:var(--text-dim); margin-top:20px;">لا يوجد عملاء حالياً</p>';
        return;
    }

    clients.forEach(client => {
        const balances = calculateBalances(client.id, transactions);
        const div = document.createElement('div');
        div.className = 'client-item';
        div.style.flexDirection = 'column';
        div.style.alignItems = 'flex-start';
        div.onclick = () => openLedger(client);
        
        let balanceHtml = '';
        Object.keys(balances).forEach(curr => {
            const bal = balances[curr];
            if (bal === 0) return;
            const color = bal > 0 ? 'var(--success)' : 'var(--danger)';
            const sign = bal > 0 ? '+' : '-';
            balanceHtml += `<span style="color: ${color}; font-size: 0.8rem; margin-left: 10px;">${Math.abs(bal).toFixed(2)} ${sign} <small>${curr}</small></span>`;
        });

        div.innerHTML = `
            <div style="width: 100%; display: flex; justify-content: space-between; align-items: center;">
                <span class="client-name">${client.name}</span>
                <div class="client-balances-summary">${balanceHtml || '<span style="color:var(--text-dim)">0.00</span>'}</div>
            </div>
        `;
        clientList.appendChild(div);
    });
}

async function openLedger(client) {
    currentClientId = client.id;
    document.getElementById('current-client-name').innerText = client.name;
    document.getElementById('current-client-phone').innerText = client.phone || 'لا يوجد رقم';
    document.getElementById('current-client-name').dataset.currency = client.currency || '';
    
    dashboardScreen.classList.remove('active');
    ledgerScreen.classList.add('active');
    document.getElementById('screen-title').innerText = 'كشف الحساب';
    
    renderLedger(client.id);
}

document.getElementById('back-to-dashboard').onclick = () => {
    ledgerScreen.classList.remove('active');
    dashboardScreen.classList.add('active');
    document.getElementById('screen-title').innerText = 'حساباتي اليومية';
    renderClients();
    updateStats();
};

async function renderLedger(clientId) {
    const list = document.getElementById('transaction-list');
    list.innerHTML = '';
    
    const txClients = db.transaction('clients', 'readonly');
    const client = await getById(txClients.objectStore('clients'), clientId);
    const currency = client.currency || '';

    const tx = db.transaction('transactions', 'readonly');
    const transactions = await getAll(tx.objectStore('transactions'));
    const clientTrans = transactions.filter(t => parseInt(t.clientId) === parseInt(clientId)).reverse();

    if (clientTrans.length === 0) {
        list.innerHTML = '<p style="text-align:center; color:var(--text-dim); padding:20px;">لا يوجد عمليات مسجلة</p>';
    }

    clientTrans.forEach(t => {
        const item = document.createElement('div');
        item.className = 'trans-item';
        const color = t.type === 'Debit' ? 'var(--success)' : 'var(--danger)';
        const sign = t.type === 'Debit' ? '+' : '-';
        const transCurrency = t.currency || currency;
        const fullDesc = (t.opType ? `<strong>[${t.opType}]</strong> ` : '') + (t.desc || (t.type === 'Debit' ? 'مبلغ مدين' : 'مبلغ دائن'));

        item.innerHTML = `
            <div class="trans-info">
                <span class="trans-date">${t.date}</span>
                <span class="trans-desc">${fullDesc}</span>
            </div>
            <div class="trans-amount-group">
                <span style="color: ${color}; font-weight: 800;">${t.amount.toFixed(2)} <small>${transCurrency}</small> ${sign}</span>
                <button class="trans-share-btn" style="background: rgba(37, 211, 102, 0.2); color: #25d366; margin-right: 5px;" onclick="sendTransactionWhatsApp(${t.id})">واتس 💬</button>
                <button class="trans-share-btn" style="background: rgba(56, 128, 255, 0.2); color: var(--primary);" onclick="shareTransaction(${t.id})">سند 📝</button>
            </div>
        `;
        list.appendChild(item);
    });

    const balances = calculateBalances(clientId, transactions);
    const container = document.getElementById('multi-balance-container');
    container.innerHTML = '';
    
    Object.keys(balances).forEach(curr => {
        const bal = balances[curr];
        const color = bal > 0 ? 'var(--success)' : (bal < 0 ? 'var(--danger)' : 'white');
        const statBox = document.createElement('div');
        statBox.style.textAlign = 'center';
        statBox.innerHTML = `
            <span style="font-size: 0.7rem; color: var(--text-dim); display: block;">${curr}</span>
            <strong style="color: ${color}; font-size: 1rem;">${bal.toFixed(2)}</strong>
        `;
        container.appendChild(statBox);
    });
}

async function updateStats() {
    const tx = db.transaction('transactions', 'readonly');
    const transactions = await getAll(tx.objectStore('transactions'));
    
    // For the dashboard top stats, we can show a summary or YER as primary.
    // Let's change the dashboard stats to show a simple count or something else, 
    // but the user wants multi-currency. 
    // I'll make the dashboard stats show YER for now or just the count of clients.
    // Actually, I'll hide the top stats or make them show YER specifically.
    
    let totalDebitYER = 0;
    let totalCreditYER = 0;
    
    transactions.forEach(t => {
        if ((t.currency || 'ريال يمني') === 'ريال يمني') {
            if (t.type === 'Debit') totalDebitYER += t.amount;
            else totalCreditYER += t.amount;
        }
    });

    document.getElementById('total-debit').innerText = totalDebitYER.toFixed(0) + ' YER';
    document.getElementById('total-credit').innerText = totalCreditYER.toFixed(0) + ' YER';
}

async function shareTransaction(transId) {
    const tx = db.transaction(['clients', 'transactions'], 'readonly');
    const trans = await getById(tx.objectStore('transactions'), transId);
    const client = await getById(tx.objectStore('clients'), trans.clientId);

    if (!client.phone) return alert('يرجى إضافة رقم الهاتف للعميل أولاً');

    try {
        // Populate Single Receipt Area
        document.getElementById('receipt-date').innerText = trans.date;
        document.getElementById('receipt-client').innerText = client.name;
        
        const typeStr = trans.type === 'Debit' ? 'مدين (عليه)' : 'دائن (له)';
        const amountColor = trans.type === 'Debit' ? '#10b981' : '#ef4444';
        const amountEl = document.getElementById('receipt-amount');
        amountEl.innerText = `${trans.amount.toFixed(2)} ${client.currency || ''} - ${typeStr}`;
        amountEl.style.color = amountColor;
        
        document.getElementById('receipt-type').innerText = trans.opType || 'غير محدد';
        document.getElementById('receipt-desc').innerText = trans.desc || 'بدون بيان إضافي';

        const titleEl = document.getElementById('receipt-title');
        titleEl.innerText = trans.type === 'Debit' ? 'إشعار قيد مَدين' : 'إشعار قيد دَائِن';
        titleEl.style.background = trans.type === 'Debit' ? '#10b981' : '#ef4444';

        // Capture Area
        const receiptArea = document.getElementById('single-receipt-area');
        
        const canvas = await html2canvas(receiptArea, {
            backgroundColor: '#ffffff',
            scale: 2, // High resolution
            useCORS: true
        });

        const image = canvas.toDataURL('image/png');
        const blob = await (await fetch(image)).blob();
        const fileName = `سند_${trans.type}_${client.name}.png`;

        openImagePreviewModal(image, fileName, blob);
    } catch (err) {
        alert('خطأ في إنشاء السند الصوري: ' + err.message);
        console.error(err);
    }
}

// WhatsApp Integration
document.getElementById('whatsapp-btn').onclick = async () => {
    const txC = db.transaction('clients', 'readonly');
    const client = await getById(txC.objectStore('clients'), currentClientId);
    
    const txT = db.transaction('transactions', 'readonly');
    const transactions = await getAll(txT.objectStore('transactions'));
    const balance = calculateBalance(currentClientId, transactions);

    if (!client.phone) return alert('يرجى إضافة رقم الهاتف للعميل أولاً');

    const status = balance > 0 ? 'مدين لك (عليه)' : (balance < 0 ? 'دائن لك (له)' : 'خالص');
    const message = `عزيزي ${client.name}، نود إحاطتكم بأن رصيدكم الحالي لدينا هو ${Math.abs(balance).toFixed(2)}، وحالتكم الحالية هي: ${status}.`;
    const url = `https://wa.me/${client.phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
};

// Helpers
function calculateBalances(clientId, transactions) {
    const balances = {
        'ريال يمني': 0,
        'ريال سعودي': 0,
        'دولار أمريكي': 0
    };

    transactions
        .filter(t => parseInt(t.clientId) === parseInt(clientId))
        .forEach(t => {
            const curr = t.currency || 'ريال يمني'; // Fallback for old transactions
            if (balances[curr] !== undefined) {
                balances[curr] += (t.type === 'Debit' ? parseFloat(t.amount) : -parseFloat(t.amount));
            }
        });
    
    return balances;
}

function getAll(store) {
    return new Promise(resolve => {
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result);
    });
}

function getById(store, id) {
    return new Promise(resolve => {
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result);
    });
}

async function generateImageReport() {
    const reportBtn = document.getElementById('save-report-img');
    const originalText = reportBtn.innerText;
    reportBtn.innerText = 'جاري...';

    try {
        // Fetch Data
        const txClients = db.transaction('clients', 'readonly');
        const client = await getById(txClients.objectStore('clients'), currentClientId);
        const currency = client.currency || '';

        const txTrans = db.transaction('transactions', 'readonly');
        const transactions = await getAll(txTrans.objectStore('transactions'));
        const clientTrans = transactions.filter(t => parseInt(t.clientId) === parseInt(currentClientId)).reverse();
        const balances = calculateBalances(currentClientId, transactions);

        // Populate Print Area
        document.getElementById('print-client-name').innerText = client.name;
        document.getElementById('print-currency').innerText = 'متعدد العملات';
        
        const today = new Date();
        document.getElementById('print-date').innerText = today.toLocaleDateString('ar-EG');

        const printList = document.getElementById('print-transaction-list');
        printList.innerHTML = '';
        
        if (clientTrans.length === 0) {
            printList.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center;">لا يوجد عمليات مسجلة</td></tr>';
        } else {
            clientTrans.forEach(t => {
                const debit = t.type === 'Debit' ? t.amount.toFixed(2) : '-';
                const credit = t.type === 'Credit' ? t.amount.toFixed(2) : '-';
                const transCurrency = t.currency || 'ريال يمني';
                const fullDesc = `(${transCurrency}) ` + (t.opType ? `[${t.opType}] ` : '') + (t.desc || (t.type === 'Debit' ? 'مبلغ مدين' : 'مبلغ دائن'));
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td style="padding: 12px; border: 1px solid #ddd;">${t.date}</td>
                    <td style="padding: 12px; border: 1px solid #ddd;">${fullDesc}</td>
                    <td style="padding: 12px; border: 1px solid #ddd; color: #10b981; font-weight: bold;">${debit}</td>
                    <td style="padding: 12px; border: 1px solid #ddd; color: #ef4444; font-weight: bold;">${credit}</td>
                `;
                printList.appendChild(tr);
            });
        }

        const balEl = document.getElementById('print-final-balance');
        balEl.style.fontSize = '14px';
        balEl.innerHTML = '';
        Object.keys(balances).forEach(curr => {
            const bal = balances[curr];
            const color = bal > 0 ? '#10b981' : (bal < 0 ? '#ef4444' : '#1e3a8a');
            const statusStr = bal > 0 ? 'عليك' : (bal < 0 ? 'لك' : 'خالص');
            balEl.innerHTML += `<div style="color: ${color}">${curr}: ${bal.toFixed(2)} (${statusStr})</div>`;
        });

        // Capture Print Area
        const printArea = document.getElementById('print-area');
        
        const canvas = await html2canvas(printArea, {
            backgroundColor: '#ffffff',
            scale: 2, // High resolution for printing
            useCORS: true
        });

        const image = canvas.toDataURL('image/png');
        const blob = await (await fetch(image)).blob();
        const fileName = `كشف_حساب_${client.name}.png`;

        openImagePreviewModal(image, fileName, blob);
    } catch (err) {
        alert('خطأ في إنشاء التقرير: ' + err.message);
        console.error(err);
    } finally {
        reportBtn.innerText = originalText;
    }
}

document.getElementById('save-report-img').onclick = generateImageReport;

// Search Functionality
document.getElementById('client-search').oninput = (e) => {
    const term = e.target.value.toLowerCase();
    const items = document.querySelectorAll('.client-item');
    items.forEach(item => {
        const name = item.querySelector('.client-name').innerText.toLowerCase();
        item.style.display = name.includes(term) ? 'flex' : 'none';
    });
};

async function sendTransactionWhatsApp(transId) {
    const tx = db.transaction(['clients', 'transactions'], 'readonly');
    const trans = await getById(tx.objectStore('transactions'), transId);
    const client = await getById(tx.objectStore('clients'), trans.clientId);

    if (!client.phone) return alert('يرجى إضافة رقم الهاتف للعميل أولاً');

    const typeStr = trans.type === 'Debit' ? 'مدين (عليك)' : 'دائن (لك)';
    const message = `مرحباً ${client.name}،\n\nتم تقييد عملية مالية في حسابك:\nالتاريخ: ${trans.date}\nالمبلغ: ${trans.amount.toFixed(2)} ${client.currency || ''}\nنوع العملية: ${trans.opType || 'غير محدد'}\nالبيان: ${trans.desc || 'بدون بيان إضافي'}\nالحالة: ${typeStr}\n\nتحياتي.`;
    const url = `https://wa.me/${client.phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
}
