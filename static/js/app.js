// ==========================================
//  全局状态
// ==========================================
const state = {
    token: localStorage.getItem('token') || '',
    user: JSON.parse(localStorage.getItem('user') || 'null'),
    cart: JSON.parse(localStorage.getItem('cart') || '[]'),
    page: '',
    data: {},
};

function saveState() {
    localStorage.setItem('token', state.token);
    localStorage.setItem('user', JSON.stringify(state.user));
    localStorage.setItem('cart', JSON.stringify(state.cart));
}

// ==========================================
//  工具函数
// ==========================================
function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    setTimeout(() => t.classList.remove('show'), 2000);
}

async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
    try {
        const res = await fetch('/api' + path, { ...opts, headers });
        const data = await res.json();
        if (!res.ok) { showToast(data.error || '请求失败'); return null; }
        return data;
    } catch (e) { showToast('网络错误'); return null; }
}

function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ==========================================
//  聊天轮询
// ==========================================
let chatPollTimer = null;
let chatLastId = 0;

function startChatPolling(otherType, otherId) {
    stopChatPolling();
    chatPollTimer = setInterval(async () => {
        const msgs = await api(`/chat/poll?other_type=${otherType}&other_id=${otherId}&last_id=${chatLastId}`);
        if (msgs && msgs.length > 0) {
            msgs.forEach(m => {
                appendChatMessage(m);
                if (m.id > chatLastId) chatLastId = m.id;
            });
        }
    }, 2000);
}

function stopChatPolling() {
    if (chatPollTimer) { clearInterval(chatPollTimer); chatPollTimer = null; }
}

async function sendHttpMessage(toType, toId, content) {
    await api('/chat/send', { method: 'POST', body: JSON.stringify({ to_type: toType, to_id: toId, content }) });
}

// ==========================================
//  路由
// ==========================================
function navigate(page, data = {}) {
    stopChatPolling();
    state.page = page;
    state.data = data;
    window.location.hash = page + (data.id ? '/' + data.id : '');
    render();
}

window.addEventListener('hashchange', () => {
    const hash = window.location.hash.slice(1) || 'home';
    const parts = hash.split('/');
    state.page = parts[0];
    state.data = parts[1] ? { id: parts[1] } : {};
    render();
});

// ==========================================
//  渲染
// ==========================================
function render() {
    const app = document.getElementById('app');
    const p = state.page;

    if (!state.token) {
        renderAuth(app);
        return;
    }

    // 管理员页面
    if (state.user && state.user.type === 'admin') {
        switch (p) {
            case 'admin-home': renderAdminHome(app); break;
            case 'admin-merchants': renderAdminMerchants(app); break;
            default: renderAdminHome(app); navigate('admin-home'); break;
        }
        return;
    }

    // 商家页面
    if (state.user && state.user.type === 'merchant') {
        switch (p) {
            case 'merchant-home': renderMerchantHome(app); break;
            case 'merchant-products': renderMerchantProducts(app); break;
            case 'merchant-orders': renderMerchantOrders(app); break;
            case 'merchant-qr': renderMerchantQR(app); break;
            case 'merchant-chat-list': renderMerchantChatList(app); break;
            case 'chat': renderChat(app); break;
            default: renderMerchantHome(app); navigate('merchant-home'); break;
        }
        return;
    }

    // 用户页面
    switch (p) {
        case 'home': renderHome(app); break;
        case 'shop': renderShop(app); break;
        case 'cart': renderCart(app); break;
        case 'orders': renderOrders(app); break;
        case 'confirm': renderConfirm(app); break;
        case 'addresses': renderAddresses(app); break;
        case 'address-add': renderAddressAdd(app); break;
        case 'profile': renderProfile(app); break;
        case 'chat': renderChat(app); break;
        default: renderHome(app); navigate('home'); break;
    }
}

// ==========================================
//  认证页面
// ==========================================
function renderAuth(app) {
    app.innerHTML = `
    <div class="auth-page">
        <div class="auth-card">
            <h1>灵城外卖</h1>
            <p class="subtitle">美食送到家</p>
            <div class="auth-type-tabs">
                <button class="active" onclick="switchAuthType('user')">我是用户</button>
                <button onclick="switchAuthType('merchant')">我是商家</button>
                <button onclick="switchAuthType('admin')" style="color:#888;font-size:12px">管理员</button>
            </div>
            <div class="auth-tabs" id="auth-tab-bar">
                <button class="active" onclick="switchAuthTab('login')">登录</button>
                <button onclick="switchAuthTab('register')">注册</button>
            </div>
            <div id="auth-form"></div>
        </div>
    </div>`;
    renderAuthForm('login', 'user');
}

let currentAuthType = 'user';
let currentAuthTab = 'login';

function switchAuthType(type) {
    currentAuthType = type;
    $$('.auth-type-tabs button').forEach((b) => {
        b.classList.remove('active');
    });
    event.target.classList.add('active');
    // 管理员只能登录不能注册
    const tabBar = document.getElementById('auth-tab-bar');
    if (type === 'admin') {
        tabBar.style.display = 'none';
        renderAuthForm('login', 'admin');
    } else {
        tabBar.style.display = 'flex';
        renderAuthForm(currentAuthTab, type);
    }
}

function switchAuthTab(tab) {
    currentAuthTab = tab;
    $$('#auth-tab-bar button').forEach((b, i) => {
        b.classList.toggle('active', (tab === 'login' ? i === 0 : i === 1));
    });
    renderAuthForm(tab, currentAuthType);
}

function renderAuthForm(tab, type) {
    const form = document.getElementById('auth-form');
    if (tab === 'login') {
        const extraInfo = type === 'admin'
            ? '<p style="text-align:center;font-size:12px;color:#999;margin-bottom:12px">管理员后台入口</p>'
            : '';
        form.innerHTML = `
            ${extraInfo}
            <div class="form-group"><label>用户名</label><input id="a-username" placeholder="${type === 'admin' ? '管理员账号' : '请输入用户名'}"></div>
            <div class="form-group"><label>密码</label><input id="a-password" type="password" placeholder="请输入密码"></div>
            <button class="btn btn-primary" onclick="doLogin()">登录</button>`;
    } else {
        let extra = '';
        if (type === 'user') {
            extra = '<div class="form-group"><label>昵称</label><input id="a-nickname" placeholder="请输入昵称"></div>';
        } else {
            extra = '<div class="form-group"><label>店铺名称</label><input id="a-shopname" placeholder="请输入店铺名称"></div>'
                   + '<div class="form-group"><label>店铺简介</label><input id="a-shopdesc" placeholder="可选"></div>'
                   + '<p style="font-size:12px;color:#ff6b35;margin-bottom:12px">* 商家注册后需管理员审批才能使用</p>';
        }
        form.innerHTML = `
            <div class="form-group"><label>用户名</label><input id="a-username" placeholder="请输入用户名"></div>
            <div class="form-group"><label>密码</label><input id="a-password" type="password" placeholder="请输入密码"></div>
            ${extra}
            <button class="btn btn-primary" onclick="doRegister()">注册</button>`;
    }
}

async function doLogin() {
    const username = $('#a-username').value.trim();
    const password = $('#a-password').value.trim();
    if (!username || !password) return showToast('请填写完整信息');
    let endpoint;
    if (currentAuthType === 'user') endpoint = '/user/login';
    else if (currentAuthType === 'merchant') endpoint = '/merchant/login';
    else endpoint = '/admin/login';
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify({ username, password }) });
    if (data) {
        state.token = data.token;
        state.user = data.user;
        saveState();
        // 聊天改为轮询，不需要 WebSocket
        showToast('登录成功');
        const homeMap = { merchant: 'merchant-home', admin: 'admin-home', user: 'home' };
        navigate(homeMap[data.user.type] || 'home');
    }
}

async function doRegister() {
    const username = $('#a-username').value.trim();
    const password = $('#a-password').value.trim();
    if (!username || !password) return showToast('请填写完整信息');

    let body = { username, password };
    let endpoint;
    if (currentAuthType === 'user') {
        const nickname = $('#a-nickname').value.trim();
        if (!nickname) return showToast('请填写昵称');
        body.nickname = nickname;
        endpoint = '/user/register';
    } else {
        const shop_name = $('#a-shopname').value.trim();
        if (!shop_name) return showToast('请填写店铺名称');
        body.shop_name = shop_name;
        body.shop_desc = $('#a-shopdesc').value.trim();
        endpoint = '/merchant/register';
    }
    const data = await api(endpoint, { method: 'POST', body: JSON.stringify(body) });
    if (data) {
        if (currentAuthType === 'merchant') {
            // 商家注册后需等待审批，回到登录页
            showToast(data.message || '注册成功，请等待管理员审批');
            switchAuthTab('login');
        } else {
            state.token = data.token;
            state.user = data.user;
            saveState();
            showToast('注册成功');
            navigate('home');
        }
    }
}

// ==========================================
//  底部导航栏
// ==========================================
function userNav(active) {
    const items = [
        { id: 'home', icon: ' ', label: '首页' },
        { id: 'cart', icon: ' ', label: '购物车' },
        { id: 'orders', icon: ' ', label: '订单' },
        { id: 'profile', icon: ' ', label: '我的' },
    ];
    return `<div class="bottom-nav">${items.map(i =>
        `<button class="nav-item ${i.id === active ? 'active' : ''}" onclick="navigate('${i.id}')">
            <span class="nav-icon">${i.icon}</span>${i.label}
        </button>`
    ).join('')}</div>`;
}

function merchantNav(active) {
    const items = [
        { id: 'merchant-home', icon: ' ', label: '首页' },
        { id: 'merchant-products', icon: ' ', label: '商品' },
        { id: 'merchant-orders', icon: ' ', label: '订单' },
        { id: 'merchant-chat-list', icon: ' ', label: '消息' },
    ];
    return `<div class="bottom-nav">${items.map(i =>
        `<button class="nav-item ${i.id === active ? 'active' : ''}" onclick="navigate('${i.id}')">
            <span class="nav-icon">${i.icon}</span>${i.label}
        </button>`
    ).join('')}</div>`;
}

// ==========================================
//  用户 - 首页 (店铺列表)
// ==========================================
async function renderHome(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">灵城外卖</span></div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${userNav('home')}`;

    const shops = await api('/shops');
    if (!shops) return;
    const content = $('.page-content');
    if (shops.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无商家，快去注册吧</p></div>`;
        return;
    }
    content.innerHTML = `<div class="shop-list">${shops.map(s => `
        <div class="shop-card" onclick="navigate('shop', {id:${s.id}})">
            <div class="shop-name">${esc(s.shop_name)}</div>
            <div class="shop-desc">${esc(s.shop_desc || '欢迎光临')}</div>
            <div class="shop-meta">
                <span class="product-count">${s.product_count} 件商品</span>
                <span>点击进入</span>
            </div>
        </div>`).join('')}</div>`;
}

// ==========================================
//  用户 - 店铺详情
// ==========================================
async function renderShop(app) {
    const shopId = state.data.id;
    app.innerHTML = `
    <div class="navbar">
        <button class="back-btn" onclick="navigate('home')">←</button>
        <span class="title">店铺详情</span>
        <button class="right-btn" onclick="openUserChat(${shopId})">联系商家</button>
    </div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${userNav('home')}`;

    const shop = await api('/shops/' + shopId);
    if (!shop) return;

    const content = $('.page-content');
    // Group products by category
    const categories = {};
    (shop.products || []).forEach(p => {
        if (!categories[p.category]) categories[p.category] = [];
        categories[p.category].push(p);
    });

    let productsHtml = '';
    for (const [cat, prods] of Object.entries(categories)) {
        productsHtml += `<div class="product-section"><h3>${esc(cat)}</h3>`;
        prods.forEach(p => {
            const imgHtml = p.image
                ? `<img class="product-img" src="${p.image}" alt="${esc(p.name)}">`
                : `<div class="product-img-placeholder"> </div>`;
            productsHtml += `
            <div class="product-card">
                ${imgHtml}
                <div class="product-info">
                    <div>
                        <div class="name">${esc(p.name)}</div>
                        <div class="desc">${esc(p.description || '')}</div>
                    </div>
                    <div class="price-row">
                        <span class="price">${p.price.toFixed(2)}</span>
                        <button class="add-btn" onclick='addToCart(${JSON.stringify(p).replace(/'/g, "&#39;")})'>+</button>
                    </div>
                </div>
            </div>`;
        });
        productsHtml += '</div>';
    }

    content.innerHTML = `
    <div class="shop-header">
        <h2>${esc(shop.shop_name)}</h2>
        <p>${esc(shop.shop_desc || '')}</p>
    </div>
    ${productsHtml || '<div class="empty-state"><div class="icon"> </div><p>暂无商品</p></div>'}
    ${state.cart.length > 0 ? `<button class="cart-float" onclick="navigate('cart')"> <span class="badge">${state.cart.reduce((s,i)=>s+i.quantity,0)}</span></button>` : ''}`;
}

function addToCart(product) {
    const existing = state.cart.find(i => i.id === product.id);
    if (existing) {
        existing.quantity++;
    } else {
        state.cart.push({ ...product, quantity: 1, merchant_id: product.merchant_id });
    }
    saveState();
    showToast('已加入购物车');
    // Update cart badge
    const badge = $('.cart-float .badge');
    if (badge) badge.textContent = state.cart.reduce((s, i) => s + i.quantity, 0);
    // Show float button if hidden
    const float = $('.cart-float');
    if (!float) {
        const content = $('.page-content');
        content.insertAdjacentHTML('beforeend',
            `<button class="cart-float" onclick="navigate('cart')"> <span class="badge">${state.cart.reduce((s,i)=>s+i.quantity,0)}</span></button>`);
    }
}

// ==========================================
//  用户 - 购物车
// ==========================================
function renderCart(app) {
    const cart = state.cart;
    if (cart.length === 0) {
        app.innerHTML = `
        <div class="navbar"><span class="title">购物车</span></div>
        <div class="page-content">
            <div class="cart-empty"><div class="icon"> </div><p>购物车是空的</p>
                <br><button class="btn btn-primary" style="width:auto;padding:10px 30px" onclick="navigate('home')">去逛逛</button>
            </div>
        </div>${userNav('cart')}`;
        return;
    }

    const total = cart.reduce((s, i) => s + i.price * i.quantity, 0);
    app.innerHTML = `
    <div class="navbar"><span class="title">购物车 (${cart.reduce((s,i)=>s+i.quantity,0)})</span></div>
    <div class="page-content cart-page">
        ${cart.map((item, idx) => `
        <div class="cart-item">
            <div class="product-img-placeholder" style="width:56px;height:56px;border-radius:8px;font-size:20px"> </div>
            <div class="item-info">
                <div class="item-name">${esc(item.name)}</div>
                <div class="item-price">¥${item.price.toFixed(2)}</div>
            </div>
            <div class="quantity-ctrl">
                <button onclick="changeQty(${idx}, -1)">−</button>
                <span>${item.quantity}</span>
                <button onclick="changeQty(${idx}, 1)">+</button>
            </div>
        </div>`).join('')}
        <div class="cart-summary">
            <div class="total">
                <span>合计</span>
                <span class="amount">¥${total.toFixed(2)}</span>
            </div>
            <button class="btn btn-primary" onclick="navigate('confirm')">去结算</button>
        </div>
    </div>${userNav('cart')}`;
}

function changeQty(idx, delta) {
    state.cart[idx].quantity += delta;
    if (state.cart[idx].quantity <= 0) state.cart.splice(idx, 1);
    saveState();
    renderCart(document.getElementById('app'));
}

// ==========================================
//  用户 - 确认订单
// ==========================================
async function renderConfirm(app) {
    const cart = state.cart;
    if (cart.length === 0) { navigate('cart'); return; }

    app.innerHTML = `
    <div class="navbar">
        <button class="back-btn" onclick="navigate('cart')">←</button>
        <span class="title">确认订单</span>
    </div>
    <div class="page-content"><div class="loading">加载中</div></div>`;

    const addresses = await api('/addresses');
    const content = $('.page-content');
    const total = cart.reduce((s, i) => s + i.price * i.quantity, 0);
    const defaultAddr = addresses && addresses.length > 0 ? addresses[0] : null;

    content.innerHTML = `
    <div class="confirm-page">
        <div class="confirm-section" id="addr-section">
            <h3>收货地址</h3>
            ${defaultAddr ? `
                <div class="address-card selected" id="selected-addr"
                     data-name="${esc(defaultAddr.name)}" data-phone="${esc(defaultAddr.phone)}" data-addr="${esc(defaultAddr.address)}">
                    <div class="addr-name">${esc(defaultAddr.name)} ${esc(defaultAddr.phone)}</div>
                    <div class="addr-text">${esc(defaultAddr.address)}</div>
                </div>` : `
                <div class="empty-state" style="padding:20px"><p>请先添加收货地址</p>
                    <br><button class="btn btn-outline btn-sm" onclick="navigate('address-add')">添加地址</button>
                </div>`}
            <div style="margin-top:8px"><button class="link-btn" onclick="navigate('addresses')">选择其他地址 ></button></div>
        </div>
        <div class="confirm-section">
            <h3>商品清单</h3>
            ${cart.map(item => `
                <div class="confirm-item">
                    <span>${esc(item.name)} x${item.quantity}</span>
                    <span>¥${(item.price * item.quantity).toFixed(2)}</span>
                </div>`).join('')}
            <div class="confirm-total">合计：¥${total.toFixed(2)}</div>
        </div>
        <div class="confirm-section">
            <h3>备注</h3>
            <textarea id="order-note" placeholder="如：少放辣、多加醋等" style="width:100%;padding:10px;border:1px solid #eee;border-radius:8px;min-height:60px;font-size:14px;resize:vertical"></textarea>
        </div>
        <button class="btn btn-primary" onclick="placeOrder()" style="margin-top:12px">提交订单</button>
    </div>`;
}

async function placeOrder() {
    const addrEl = document.getElementById('selected-addr');
    if (!addrEl) return showToast('请选择收货地址');

    const data = {
        items: state.cart.map(i => ({
            id: i.id, name: i.name, price: i.price,
            quantity: i.quantity, merchant_id: i.merchant_id
        })),
        address: addrEl.dataset.addr,
        contact_name: addrEl.dataset.name,
        contact_phone: addrEl.dataset.phone,
        note: document.getElementById('order-note').value.trim(),
        merchant_id: state.cart[0].merchant_id
    };

    const result = await api('/orders', { method: 'POST', body: JSON.stringify(data) });
    if (result) {
        state.cart = [];
        saveState();
        showToast('下单成功！');
        navigate('orders');
    }
}

// ==========================================
//  用户 - 地址管理
// ==========================================
async function renderAddresses(app) {
    app.innerHTML = `
    <div class="navbar">
        <button class="back-btn" onclick="history.back()">←</button>
        <span class="title">收货地址</span>
        <button class="right-btn" onclick="navigate('address-add')">新增</button>
    </div>
    <div class="page-content"><div class="loading">加载中</div></div>`;

    const addresses = await api('/addresses');
    const content = $('.page-content');
    if (!addresses || addresses.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无地址</p>
            <br><button class="btn btn-primary" style="width:auto;padding:10px 30px" onclick="navigate('address-add')">添加地址</button></div>`;
        return;
    }
    content.innerHTML = `<div class="address-list">${addresses.map(a => `
        <div class="address-card" onclick="selectAddress(this)"
             data-id="${a.id}" data-name="${esc(a.name)}" data-phone="${esc(a.phone)}" data-addr="${esc(a.address)}">
            <div class="addr-name">${esc(a.name)} ${esc(a.phone)} ${a.is_default ? '<span style="color:var(--primary);font-size:12px">[默认]</span>' : ''}</div>
            <div class="addr-text">${esc(a.address)}</div>
            <div class="addr-actions">
                <button class="btn btn-danger btn-sm" onclick="event.stopPropagation();deleteAddr(${a.id})">删除</button>
            </div>
        </div>`).join('')}</div>`;
}

function selectAddress(el) {
    // If coming from confirm page, update the address there
    const confirmAddr = document.getElementById('selected-addr');
    if (confirmAddr) {
        confirmAddr.dataset.name = el.dataset.name;
        confirmAddr.dataset.phone = el.dataset.phone;
        confirmAddr.dataset.addr = el.dataset.addr;
        confirmAddr.querySelector('.addr-name').textContent = el.dataset.name + ' ' + el.dataset.phone;
        confirmAddr.querySelector('.addr-text').textContent = el.dataset.addr;
        history.back();
        return;
    }
    // Otherwise just highlight
    $$('.address-card').forEach(c => c.classList.remove('selected'));
    el.classList.add('selected');
}

function renderAddressAdd(app) {
    app.innerHTML = `
    <div class="navbar">
        <button class="back-btn" onclick="history.back()">←</button>
        <span class="title">新增地址</span>
    </div>
    <div class="page-content">
        <div class="address-form">
            <div class="form-group"><label>姓名</label><input id="addr-name" placeholder="收货人姓名"></div>
            <div class="form-group"><label>电话</label><input id="addr-phone" type="tel" placeholder="手机号码"></div>
            <div class="form-group"><label>地址</label><textarea id="addr-address" placeholder="详细地址：省市区街道门牌号"></textarea></div>
            <button class="btn btn-primary" onclick="saveAddress()">保存地址</button>
        </div>
    </div>`;
}

async function saveAddress() {
    const name = $('#addr-name').value.trim();
    const phone = $('#addr-phone').value.trim();
    const address = $('#addr-address').value.trim();
    if (!name || !phone || !address) return showToast('请填写完整信息');
    const result = await api('/addresses', {
        method: 'POST', body: JSON.stringify({ name, phone, address, is_default: true })
    });
    if (result) {
        showToast('地址添加成功');
        history.back();
    }
}

async function deleteAddr(id) {
    if (!confirm('确定删除此地址？')) return;
    const result = await api('/addresses/' + id, { method: 'DELETE' });
    if (result) {
        showToast('已删除');
        navigate('addresses');
    }
}

// ==========================================
//  用户 - 订单列表
// ==========================================
async function renderOrders(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">我的订单</span></div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${userNav('orders')}`;

    const orders = await api('/user/orders');
    const content = $('.page-content');
    if (!orders || orders.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无订单</p></div>`;
        return;
    }

    const statusMap = {
        pending: '待确认', confirmed: '已确认', delivering: '配送中',
        completed: '已完成', cancelled: '已取消'
    };
    content.innerHTML = `<div class="order-list">${orders.map(o => `
        <div class="order-card">
            <div class="order-header">
                <span class="shop-name">${esc(o.shop_name)}</span>
                <span class="status status-${o.status}">${statusMap[o.status] || o.status}</span>
            </div>
            <div class="order-items">
                ${o.items.map(i => `
                    <div class="order-item-row">
                        <span>${esc(i.product_name)} x${i.quantity}</span>
                        <span>¥${(i.price * i.quantity).toFixed(2)}</span>
                    </div>`).join('')}
            </div>
            <div class="order-total">合计 ¥${o.total_price.toFixed(2)}</div>
            <div class="order-footer">
                <span class="order-time">${o.created_at}</span>
                <div class="order-actions">
                    <button class="btn btn-outline btn-sm" onclick="navigate('chat', {id:'user_${o.user_id}_merchant_${o.merchant_id}', otherType:'merchant', otherId:${o.merchant_id}})">联系商家</button>
                    ${o.status === 'pending' ? `<button class="btn btn-danger btn-sm" onclick="cancelOrder(${o.id})">取消</button>` : ''}
                </div>
            </div>
        </div>`).join('')}</div>`;
}

async function cancelOrder(oid) {
    if (!confirm('确定取消此订单？')) return;
    const result = await api('/orders/' + oid + '/status', {
        method: 'PUT', body: JSON.stringify({ status: 'cancelled' })
    });
    if (result) { showToast('已取消'); navigate('orders'); }
}

// ==========================================
//  用户 - 个人中心
// ==========================================
function renderProfile(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">我的</span></div>
    <div class="page-content profile-page">
        <div class="profile-header">
            <div class="avatar">${(state.user.nickname || '?')[0]}</div>
            <div class="name">${esc(state.user.nickname || '用户')}</div>
        </div>
        <div class="profile-menu">
            <button class="menu-item" onclick="navigate('addresses')">
                <span class="icon"> </span>收货地址管理<span class="arrow">›</span>
            </button>
            <button class="menu-item" onclick="navigate('orders')">
                <span class="icon"> </span>我的订单<span class="arrow">›</span>
            </button>
            <button class="menu-item" onclick="logout()">
                <span class="icon"> </span>退出登录<span class="arrow">›</span>
            </button>
        </div>
    </div>${userNav('profile')}`;
}

function logout() {
    if (!confirm('确定退出登录？')) return;
    state.token = '';
    state.user = null;
    state.cart = [];
    saveState();
    if (socket) { socket.disconnect(); socket = null; }
    navigate('home');
    render();
}

// ==========================================
//  聊天 (用户 + 商家共用)
// ==========================================
async function renderChat(app) {
    const d = state.data;
    const otherType = d.otherType || (state.user.type === 'user' ? 'merchant' : 'user');
    const otherId = d.otherId;
    const title = d.title || '聊天';

    app.innerHTML = `
    <div class="navbar">
        <button class="back-btn" onclick="history.back()">←</button>
        <span class="title">${esc(title)}</span>
    </div>
    <div class="chat-page">
        <div class="chat-messages" id="chat-messages">
            <div class="loading">加载中</div>
        </div>
        <div class="chat-input-bar">
            <input id="chat-input" placeholder="输入消息..." onkeydown="if(event.key==='Enter')sendChat()">
            <button onclick="sendChat()">发送</button>
        </div>
    </div>`;

    // Load history
    const msgs = await api(`/chat/history?other_type=${otherType}&other_id=${otherId}`);
    const msgBox = document.getElementById('chat-messages');
    if (msgs && msgs.length > 0) {
        msgBox.innerHTML = msgs.map(m => chatMsgHtml(m, otherType, otherId)).join('');
    } else {
        msgBox.innerHTML = '<div class="empty-state" style="padding:40px"><p>开始聊天吧</p></div>';
    }
    msgBox.scrollTop = msgBox.scrollHeight;

    // Store context for sending
    app.dataset.otherType = otherType;
    app.dataset.otherId = otherId;

    // 记录最新消息 ID 并开始轮询
    if (msgs && msgs.length > 0) {
        chatLastId = Math.max(...msgs.map(m => m.id || 0));
    } else {
        chatLastId = 0;
    }
    startChatPolling(otherType, otherId);
}

function chatMsgHtml(msg, otherType, otherId) {
    const isMine = (msg.from_type === state.user.type && msg.from_id === state.user.id);
    return `<div class="chat-msg ${isMine ? 'sent' : 'received'}">
        <div class="msg-content">${esc(msg.content)}</div>
        <div class="msg-time">${msg.created_at || ''}</div>
    </div>`;
}

function appendChatMessage(msg) {
    const msgBox = document.getElementById('chat-messages');
    if (!msgBox) return;
    // Remove empty state if present
    const empty = msgBox.querySelector('.empty-state');
    if (empty) empty.remove();
    const isMine = (msg.from_type === state.user.type && msg.from_id === state.user.id);
    msgBox.insertAdjacentHTML('beforeend',
        `<div class="chat-msg ${isMine ? 'sent' : 'received'}">
            <div class="msg-content">${esc(msg.content)}</div>
            <div class="msg-time">${msg.created_at || ''}</div>
        </div>`);
    msgBox.scrollTop = msgBox.scrollHeight;
}

function sendChat() {
    const input = document.getElementById('chat-input');
    const content = input.value.trim();
    if (!content) return;
    const app = document.getElementById('app');
    const otherType = app.dataset.otherType;
    const otherId = parseInt(app.dataset.otherId);
    // 立即显示自己发的消息
    appendChatMessage({ from_type: state.user.type, from_id: state.user.id, content, created_at: '' });
    input.value = '';
    // 发送到服务器
    sendHttpMessage(otherType, otherId, content);
}

function openUserChat(merchantId) {
    navigate('chat', { otherType: 'merchant', otherId: merchantId, title: '联系商家' });
}

// ==========================================
//  商家 - 首页 (仪表盘)
// ==========================================
async function renderMerchantHome(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">${esc(state.user.shop_name || '商家中心')}</span></div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${merchantNav('merchant-home')}`;

    const [products, orders] = await Promise.all([
        api('/merchant/products'),
        api('/merchant/orders')
    ]);
    const content = $('.page-content');

    const pendingCount = orders ? orders.filter(o => o.status === 'pending').length : 0;
    const todayOrders = orders ? orders.length : 0;

    content.innerHTML = `
    <div class="merchant-stats">
        <div class="stat-card" onclick="navigate('merchant-products')">
            <div class="stat-num">${products ? products.length : 0}</div>
            <div class="stat-label">在售商品</div>
        </div>
        <div class="stat-card" onclick="navigate('merchant-orders')">
            <div class="stat-num" style="color:var(--danger)">${pendingCount}</div>
            <div class="stat-label">待处理订单</div>
        </div>
        <div class="stat-card" onclick="navigate('merchant-orders')">
            <div class="stat-num">${todayOrders}</div>
            <div class="stat-label">全部订单</div>
        </div>
        <div class="stat-card" onclick="navigate('merchant-qr')">
            <div class="stat-num" style="color:var(--success)"> </div>
            <div class="stat-label">收款码</div>
        </div>
    </div>
    <div style="padding:0 12px">
        <div class="profile-menu">
            <button class="menu-item" onclick="navigate('merchant-products')">
                <span class="icon"> </span>管理商品<span class="arrow">›</span>
            </button>
            <button class="menu-item" onclick="navigate('merchant-orders')">
                <span class="icon"> </span>查看订单<span class="arrow">›</span>
            </button>
            <button class="menu-item" onclick="navigate('merchant-qr')">
                <span class="icon"> </span>收款码管理<span class="arrow">›</span>
            </button>
            <button class="menu-item" onclick="navigate('merchant-chat-list')">
                <span class="icon"> </span>客户消息<span class="arrow">›</span>
            </button>
            <button class="menu-item" onclick="logout()">
                <span class="icon"> </span>退出登录<span class="arrow">›</span>
            </button>
        </div>
    </div>`;
}

// ==========================================
//  商家 - 商品管理
// ==========================================
async function renderMerchantProducts(app) {
    app.innerHTML = `
    <div class="navbar">
        <span class="title">商品管理</span>
        <button class="right-btn" onclick="showAddProduct()">+ 添加</button>
    </div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${merchantNav('merchant-products')}`;

    const products = await api('/merchant/products');
    const content = $('.page-content');
    if (!products || products.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无商品，点击右上角添加</p></div>`;
        return;
    }
    content.innerHTML = `<div class="merchant-product-list">${products.map(p => `
        <div class="merchant-product-card">
            ${p.image ? `<img class="product-img" src="${p.image}">` : `<div class="product-img-placeholder" style="width:56px;height:56px;font-size:20px"> </div>`}
            <div class="info">
                <div class="name">${esc(p.name)} ${p.is_active ? '' : '<span style="color:var(--text-light);font-size:12px">[已下架]</span>'}</div>
                <div class="price">¥${p.price.toFixed(2)} · ${esc(p.category)}</div>
            </div>
            <div class="actions">
                <button onclick="editProduct(${p.id})">编辑</button>
                <button onclick="toggleProduct(${p.id}, ${p.is_active ? 0 : 1})">${p.is_active ? '下架' : '上架'}</button>
                <button onclick="deleteProduct(${p.id})" style="color:var(--danger)">删</button>
            </div>
        </div>`).join('')}</div>`;
}

function showAddProduct() {
    const content = $('.page-content');
    content.innerHTML = `
    <div style="padding:12px">
        <h3 style="margin-bottom:16px">添加商品</h3>
        <div class="form-group"><label>商品名称</label><input id="p-name" placeholder="如：红烧肉"></div>
        <div class="form-group"><label>分类</label>
            <select id="p-category">
                <option>主食</option><option>小吃</option><option>饮品</option>
                <option>甜点</option><option>套餐</option><option>其他</option>
            </select>
        </div>
        <div class="form-group"><label>价格 (元)</label><input id="p-price" type="number" step="0.01" placeholder="0.00"></div>
        <div class="form-group"><label>描述</label><textarea id="p-desc" placeholder="商品描述"></textarea></div>
        <div class="form-group">
            <label>商品图片</label>
            <div class="img-upload">
                <img class="preview" id="p-img-preview" src="" style="display:none">
                <input type="file" id="p-img" accept="image/*" onchange="previewProductImg(this)">
            </div>
        </div>
        <div class="btn-group">
            <button class="btn btn-outline" onclick="navigate('merchant-products')">取消</button>
            <button class="btn btn-primary" onclick="saveNewProduct()">保存</button>
        </div>
    </div>`;
}

function previewProductImg(input) {
    if (input.files && input.files[0]) {
        fileToBase64(input.files[0]).then(b64 => {
            const preview = document.getElementById('p-img-preview');
            preview.src = b64;
            preview.style.display = 'block';
        });
    }
}

async function saveNewProduct() {
    const name = $('#p-name').value.trim();
    const price = parseFloat($('#p-price').value);
    if (!name || isNaN(price)) return showToast('请填写商品名称和价格');

    let image = '';
    const preview = document.getElementById('p-img-preview');
    if (preview.src && preview.style.display !== 'none') {
        image = preview.src;
    }

    const result = await api('/merchant/products', {
        method: 'POST',
        body: JSON.stringify({
            name,
            price,
            category: $('#p-category').value,
            description: $('#p-desc').value.trim(),
            image
        })
    });
    if (result) { showToast('商品添加成功'); navigate('merchant-products'); }
}

async function editProduct(id) {
    const products = await api('/merchant/products');
    if (!products) return;
    const p = products.find(x => x.id === id);
    if (!p) return;

    const content = $('.page-content');
    content.innerHTML = `
    <div style="padding:12px">
        <h3 style="margin-bottom:16px">编辑商品</h3>
        <div class="form-group"><label>商品名称</label><input id="p-name" value="${esc(p.name)}"></div>
        <div class="form-group"><label>分类</label>
            <select id="p-category">
                ${['主食','小吃','饮品','甜点','套餐','其他'].map(c =>
                    `<option ${c===p.category?'selected':''}>${c}</option>`).join('')}
            </select>
        </div>
        <div class="form-group"><label>价格 (元)</label><input id="p-price" type="number" step="0.01" value="${p.price}"></div>
        <div class="form-group"><label>描述</label><textarea id="p-desc">${esc(p.description)}</textarea></div>
        <div class="form-group">
            <label>商品图片</label>
            <div class="img-upload">
                <img class="preview" id="p-img-preview" src="${p.image || ''}" style="${p.image ? '' : 'display:none'}">
                <input type="file" id="p-img" accept="image/*" onchange="previewProductImg(this)">
            </div>
        </div>
        <div class="btn-group">
            <button class="btn btn-outline" onclick="navigate('merchant-products')">取消</button>
            <button class="btn btn-primary" onclick="saveEditProduct(${id})">保存</button>
        </div>
    </div>`;
}

async function saveEditProduct(id) {
    const name = $('#p-name').value.trim();
    const price = parseFloat($('#p-price').value);
    if (!name || isNaN(price)) return showToast('请填写商品名称和价格');

    const preview = document.getElementById('p-img-preview');
    const image = (preview.src && preview.style.display !== 'none') ? preview.src : '';

    const result = await api('/merchant/products/' + id, {
        method: 'PUT',
        body: JSON.stringify({
            name, price,
            category: $('#p-category').value,
            description: $('#p-desc').value.trim(),
            image
        })
    });
    if (result) { showToast('更新成功'); navigate('merchant-products'); }
}

async function toggleProduct(id, active) {
    const result = await api('/merchant/products/' + id, {
        method: 'PUT', body: JSON.stringify({ is_active: active })
    });
    if (result) { showToast(active ? '已上架' : '已下架'); navigate('merchant-products'); }
}

async function deleteProduct(id) {
    if (!confirm('确定删除此商品？')) return;
    const result = await api('/merchant/products/' + id, { method: 'DELETE' });
    if (result) { showToast('已删除'); navigate('merchant-products'); }
}

// ==========================================
//  商家 - 订单管理
// ==========================================
async function renderMerchantOrders(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">订单管理</span></div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${merchantNav('merchant-orders')}`;

    const orders = await api('/merchant/orders');
    const content = $('.page-content');
    if (!orders || orders.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无订单</p></div>`;
        return;
    }

    const statusMap = {
        pending: '待确认', confirmed: '已确认', delivering: '配送中',
        completed: '已完成', cancelled: '已取消'
    };
    const nextStatus = {
        pending: 'confirmed', confirmed: 'delivering', delivering: 'completed'
    };
    const nextLabel = {
        pending: '确认接单', confirmed: '开始配送', delivering: '完成订单'
    };

    content.innerHTML = `<div class="order-list">${orders.map(o => `
        <div class="order-card">
            <div class="order-header">
                <span class="shop-name">${esc(o.user_nickname || '用户')} 的订单</span>
                <span class="status status-${o.status}">${statusMap[o.status] || o.status}</span>
            </div>
            <div class="order-items">
                ${o.items.map(i => `
                    <div class="order-item-row">
                        <span>${esc(i.product_name)} x${i.quantity}</span>
                        <span>¥${(i.price * i.quantity).toFixed(2)}</span>
                    </div>`).join('')}
            </div>
            <div style="font-size:13px;color:var(--text-light);margin:8px 0">
                <div>收货人：${esc(o.contact_name)} ${esc(o.contact_phone)}</div>
                <div>地址：${esc(o.address)}</div>
                ${o.note ? `<div>备注：${esc(o.note)}</div>` : ''}
            </div>
            <div class="order-total">合计 ¥${o.total_price.toFixed(2)}</div>
            <div class="order-footer">
                <span class="order-time">${o.created_at}</span>
                <div class="order-actions">
                    <button class="btn btn-outline btn-sm" onclick="navigate('chat', {id:'merchant_${o.merchant_id}_user_${o.user_id}', otherType:'user', otherId:${o.user_id}, title:'${esc(o.user_nickname || '客户')}'})">联系客户</button>
                    ${nextStatus[o.status] ? `<button class="btn btn-primary btn-sm" onclick="updateOrderStatus(${o.id}, '${nextStatus[o.status]}')">${nextLabel[o.status]}</button>` : ''}
                    ${o.status === 'pending' ? `<button class="btn btn-danger btn-sm" onclick="updateOrderStatus(${o.id}, 'cancelled')">拒绝</button>` : ''}
                </div>
            </div>
        </div>`).join('')}</div>`;
}

async function updateOrderStatus(oid, status) {
    const labels = { confirmed: '确认接单', delivering: '开始配送', completed: '完成订单', cancelled: '拒绝订单' };
    if (!confirm(`确定${labels[status] || '更新状态'}？`)) return;
    const result = await api('/orders/' + oid + '/status', {
        method: 'PUT', body: JSON.stringify({ status })
    });
    if (result) { showToast('操作成功'); navigate('merchant-orders'); }
}

// ==========================================
//  商家 - 收款码管理
// ==========================================
async function renderMerchantQR(app) {
    app.innerHTML = `
    <div class="navbar">
        <span class="title">收款码</span>
        <button class="right-btn" onclick="showAddQR()">+ 添加</button>
    </div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${merchantNav('merchant-qr')}`;

    const codes = await api('/merchant/payment-codes');
    const content = $('.page-content');
    if (!codes || codes.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无收款码，点击右上角添加</p></div>`;
        return;
    }

    const typeNames = { wechat: '微信', alipay: '支付宝' };
    content.innerHTML = `<div class="qr-list">${codes.map(c => `
        <div class="qr-card">
            <div class="qr-type">${typeNames[c.type] || c.type} 收款码</div>
            <img src="${c.qr_image}" alt="收款码">
            <button class="btn btn-danger btn-sm" onclick="deleteQR(${c.id})">删除</button>
        </div>`).join('')}</div>`;
}

function showAddQR() {
    const content = $('.page-content');
    content.innerHTML = `
    <div style="padding:12px">
        <h3 style="margin-bottom:16px">添加收款码</h3>
        <div class="form-group"><label>类型</label>
            <select id="qr-type">
                <option value="wechat">微信</option>
                <option value="alipay">支付宝</option>
            </select>
        </div>
        <div class="form-group">
            <label>收款码图片</label>
            <div class="img-upload">
                <img class="preview" id="qr-img-preview" src="" style="display:none">
                <input type="file" id="qr-img" accept="image/*" onchange="previewQRImg(this)">
            </div>
        </div>
        <div class="btn-group">
            <button class="btn btn-outline" onclick="navigate('merchant-qr')">取消</button>
            <button class="btn btn-primary" onclick="saveQR()">保存</button>
        </div>
    </div>`;
}

function previewQRImg(input) {
    if (input.files && input.files[0]) {
        fileToBase64(input.files[0]).then(b64 => {
            const preview = document.getElementById('qr-img-preview');
            preview.src = b64;
            preview.style.display = 'block';
        });
    }
}

async function saveQR() {
    const preview = document.getElementById('qr-img-preview');
    if (!preview.src || preview.style.display === 'none') return showToast('请上传收款码图片');
    const result = await api('/merchant/payment-codes', {
        method: 'POST',
        body: JSON.stringify({ type: $('#qr-type').value, qr_image: preview.src })
    });
    if (result) { showToast('收款码添加成功'); navigate('merchant-qr'); }
}

async function deleteQR(id) {
    if (!confirm('确定删除？')) return;
    const result = await api('/merchant/payment-codes/' + id, { method: 'DELETE' });
    if (result) { showToast('已删除'); navigate('merchant-qr'); }
}

// ==========================================
//  商家 - 聊天列表
// ==========================================
async function renderMerchantChatList(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">客户消息</span></div>
    <div class="page-content"><div class="loading">加载中</div></div>
    ${merchantNav('merchant-chat-list')}`;

    const list = await api('/merchant/chat-list');
    const content = $('.page-content');
    if (!list || list.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无消息</p></div>`;
        return;
    }
    content.innerHTML = `<div class="chat-list">${list.map(c => `
        <div class="chat-list-item" onclick="navigate('chat', {id:'merchant_${state.user.id}_user_${c.user_id}', otherType:'user', otherId:${c.user_id}, title:'${esc(c.nickname)}'})">
            <div class="avatar">${(c.nickname || '?')[0]}</div>
            <div class="info">
                <div class="name">${esc(c.nickname)}</div>
                <div class="last-msg">${esc(c.last_message || '暂无消息')}</div>
            </div>
        </div>`).join('')}</div>`;
}

// ==========================================
//  管理员 - 仪表盘
// ==========================================
async function renderAdminHome(app) {
    app.innerHTML = `
    <div class="navbar"><span class="title">管理员后台</span></div>
    <div class="page-content"><div class="loading">加载中</div></div>
    <div class="bottom-nav">
        <button class="nav-item active" onclick="navigate('admin-home')">
            <span class="nav-icon"> </span>首页
        </button>
        <button class="nav-item" onclick="navigate('admin-merchants')">
            <span class="nav-icon"> </span>商家管理
        </button>
        <button class="nav-item" onclick="logout()">
            <span class="nav-icon"> </span>退出
        </button>
    </div>`;

    const stats = await api('/admin/stats');
    const content = $('.page-content');
    if (!stats) return;

    content.innerHTML = `
    <div class="merchant-stats">
        <div class="stat-card" onclick="navigate('admin-merchants')">
            <div class="stat-num">${stats.merchants}</div>
            <div class="stat-label">总商家数</div>
        </div>
        <div class="stat-card" onclick="navigate('admin-merchants')">
            <div class="stat-num" style="color:var(--success)">${stats.approved}</div>
            <div class="stat-label">已通过</div>
        </div>
        <div class="stat-card" onclick="navigate('admin-merchants')">
            <div class="stat-num" style="color:var(--danger)">${stats.pending}</div>
            <div class="stat-label">待审批</div>
        </div>
        <div class="stat-card">
            <div class="stat-num">${stats.users}</div>
            <div class="stat-label">用户数</div>
        </div>
        <div class="stat-card">
            <div class="stat-num">${stats.orders}</div>
            <div class="stat-label">总订单</div>
        </div>
    </div>
    <div style="padding:0 12px">
        <div class="profile-menu">
            <button class="menu-item" onclick="navigate('admin-merchants')">
                <span class="icon"> </span>商家审批管理<span class="arrow">›</span>
            </button>
            ${stats.pending > 0 ? `<div style="padding:12px;background:#fff3cd;border-radius:8px;margin:12px 0;text-align:center;color:#856404;font-size:14px">
                 有 ${stats.pending} 个商家待审批！
            </div>` : ''}
        </div>
    </div>`;
}

// ==========================================
//  管理员 - 商家管理
// ==========================================
async function renderAdminMerchants(app) {
    app.innerHTML = `
    <div class="navbar">
        <button class="back-btn" onclick="navigate('admin-home')">←</button>
        <span class="title">商家管理</span>
    </div>
    <div class="page-content"><div class="loading">加载中</div></div>
    <div class="bottom-nav">
        <button class="nav-item" onclick="navigate('admin-home')">
            <span class="nav-icon"> </span>首页
        </button>
        <button class="nav-item active" onclick="navigate('admin-merchants')">
            <span class="nav-icon"> </span>商家管理
        </button>
        <button class="nav-item" onclick="logout()">
            <span class="nav-icon"> </span>退出
        </button>
    </div>`;

    const merchants = await api('/admin/merchants');
    const content = $('.page-content');
    if (!merchants || merchants.length === 0) {
        content.innerHTML = `<div class="empty-state"><div class="icon"> </div><p>暂无商家注册</p></div>`;
        return;
    }

    content.innerHTML = `<div class="order-list">${merchants.map(m => `
        <div class="order-card" style="${m.is_approved ? '' : 'border-left:4px solid var(--danger)'}">
            <div class="order-header">
                <span class="shop-name">${esc(m.shop_name)}</span>
                <span class="status ${m.is_approved ? 'status-completed' : 'status-pending'}">
                    ${m.is_approved ? '已通过' : '待审批'}
                </span>
            </div>
            <div style="font-size:13px;color:var(--text-light);margin:8px 0">
                <div>账号：${esc(m.username)}</div>
                <div>简介：${esc(m.shop_desc || '无')}</div>
                <div>注册时间：${m.created_at}</div>
            </div>
            <div class="order-actions" style="margin-top:10px">
                ${m.is_approved
                    ? `<button class="btn btn-outline btn-sm" onclick="adminReject(${m.id})">取消资格</button>`
                    : `<button class="btn btn-success btn-sm" onclick="adminApprove(${m.id})">通过审批</button>`}
                <button class="btn btn-danger btn-sm" onclick="adminDeleteMerchant(${m.id}, '${esc(m.shop_name)}')">删除商家</button>
            </div>
        </div>`).join('')}</div>`;
}

async function adminApprove(id) {
    if (!confirm('确定通过该商家的审批？')) return;
    const result = await api('/admin/merchants/' + id + '/approve', { method: 'PUT' });
    if (result) { showToast('已通过审批'); navigate('admin-merchants'); }
}

async function adminReject(id) {
    if (!confirm('确定取消该商家的资格？取消后将无法登录商家端')) return;
    const result = await api('/admin/merchants/' + id + '/reject', { method: 'PUT' });
    if (result) { showToast('已取消资格'); navigate('admin-merchants'); }
}

async function adminDeleteMerchant(id, name) {
    if (!confirm(`确定永久删除商家「${name}」？此操作不可恢复！`)) return;
    const result = await api('/admin/merchants/' + id, { method: 'DELETE' });
    if (result) { showToast('已删除'); navigate('admin-merchants'); }
}

// ==========================================
//  HTML 转义
// ==========================================
function esc(str) {
    if (!str) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ==========================================
//  初始化
// ==========================================
(function init() {
    // 聊天改为轮询，不需要 WebSocket
    const hash = window.location.hash.slice(1);
    if (hash) {
        const parts = hash.split('/');
        state.page = parts[0];
        state.data = parts[1] ? { id: parts[1] } : {};
    } else {
        state.page = state.token ? (state.user?.type === 'merchant' ? 'merchant-home' : 'home') : 'auth';
    }
    render();
})();
