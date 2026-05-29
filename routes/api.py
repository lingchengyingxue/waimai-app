from flask import Blueprint, request, jsonify
from .db import get_db, row_to_dict, rows_to_list, ADMIN_USERNAME, ADMIN_PASSWORD
from .auth import login_required, hash_password, generate_token, get_current_user

api = Blueprint('api', __name__)


# ==================== 用户注册/登录 ====================

@api.route('/user/register', methods=['POST'])
def user_register():
    data = request.json
    db = get_db()
    if db.execute('SELECT id FROM users WHERE username=?', (data['username'],)).fetchone():
        return jsonify({'error': '用户名已存在'}), 400
    db.execute('INSERT INTO users (username, password, nickname) VALUES (?,?,?)',
               (data['username'], hash_password(data['password']), data['nickname']))
    db.commit()
    user = db.execute('SELECT * FROM users WHERE username=?', (data['username'],)).fetchone()
    db.close()
    token = generate_token('user', user['id'])
    return jsonify({'token': token, 'user': {'id': user['id'], 'nickname': user['nickname'], 'type': 'user'}})


@api.route('/user/login', methods=['POST'])
def user_login():
    data = request.json
    db = get_db()
    user = db.execute('SELECT * FROM users WHERE username=? AND password=?',
                      (data['username'], hash_password(data['password']))).fetchone()
    db.close()
    if not user:
        return jsonify({'error': '用户名或密码错误'}), 401
    token = generate_token('user', user['id'])
    return jsonify({'token': token, 'user': {'id': user['id'], 'nickname': user['nickname'], 'type': 'user'}})


# ==================== 商家注册/登录 ====================

@api.route('/merchant/register', methods=['POST'])
def merchant_register():
    data = request.json
    db = get_db()
    if db.execute('SELECT id FROM merchants WHERE username=?', (data['username'],)).fetchone():
        db.close()
        return jsonify({'error': '用户名已存在'}), 400
    db.execute('INSERT INTO merchants (username, password, shop_name, shop_desc, is_approved) VALUES (?,?,?,?,0)',
               (data['username'], hash_password(data['password']),
                data['shop_name'], data.get('shop_desc', '')))
    db.commit()
    db.close()
    return jsonify({'message': '注册成功，请等待管理员审批'})


@api.route('/merchant/login', methods=['POST'])
def merchant_login():
    data = request.json
    db = get_db()
    m = db.execute('SELECT * FROM merchants WHERE username=? AND password=?',
                   (data['username'], hash_password(data['password']))).fetchone()
    db.close()
    if not m:
        return jsonify({'error': '用户名或密码错误'}), 401
    if not m['is_approved']:
        return jsonify({'error': '您的账号尚未通过管理员审批，请等待'}), 403
    token = generate_token('merchant', m['id'])
    return jsonify({'token': token, 'user': {'id': m['id'], 'shop_name': m['shop_name'], 'type': 'merchant'}})


# ==================== 获取当前用户信息 ====================

@api.route('/me')
@login_required
def get_me():
    user = request.current_user
    db = get_db()
    if user['type'] == 'user':
        row = db.execute('SELECT id, username, nickname, phone FROM users WHERE id=?', (user['id'],)).fetchone()
    else:
        row = db.execute('SELECT id, username, shop_name, shop_desc FROM merchants WHERE id=?', (user['id'],)).fetchone()
    db.close()
    result = dict(row)
    result['type'] = user['type']
    return jsonify(result)


# ==================== 店铺列表 & 详情 ====================

@api.route('/shops')
def get_shops():
    db = get_db()
    shops = db.execute('SELECT id, shop_name, shop_desc FROM merchants WHERE is_approved=1').fetchall()
    result = []
    for s in shops:
        shop = dict(s)
        count = db.execute('SELECT COUNT(*) as c FROM products WHERE merchant_id=? AND is_active=1',
                           (s['id'],)).fetchone()['c']
        shop['product_count'] = count
        result.append(shop)
    db.close()
    return jsonify(result)


@api.route('/shops/<int:shop_id>')
def get_shop(shop_id):
    db = get_db()
    shop = db.execute('SELECT id, shop_name, shop_desc FROM merchants WHERE id=? AND is_approved=1', (shop_id,)).fetchone()
    if not shop:
        db.close()
        return jsonify({'error': '店铺不存在'}), 404
    shop = dict(shop)
    products = db.execute(
        'SELECT * FROM products WHERE merchant_id=? AND is_active=1 ORDER BY category, id',
        (shop_id,)).fetchall()
    shop['products'] = rows_to_list(products)

    codes = db.execute('SELECT id, type FROM payment_codes WHERE merchant_id=?', (shop_id,)).fetchall()
    shop['payment_codes'] = rows_to_list(codes)

    db.close()
    return jsonify(shop)


# ==================== 商家商品管理 ====================

@api.route('/merchant/products')
@login_required
def merchant_products():
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    products = db.execute('SELECT * FROM products WHERE merchant_id=? ORDER BY category, id',
                          (request.current_user['id'],)).fetchall()
    db.close()
    return jsonify(rows_to_list(products))


@api.route('/merchant/products', methods=['POST'])
@login_required
def create_product():
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    data = request.json
    db = get_db()
    db.execute('INSERT INTO products (merchant_id, name, description, price, image, category) VALUES (?,?,?,?,?,?)',
               (request.current_user['id'], data['name'], data.get('description', ''),
                float(data['price']), data.get('image', ''), data.get('category', '其他')))
    db.commit()
    db.close()
    return jsonify({'message': '商品添加成功'})


@api.route('/merchant/products/<int:pid>', methods=['PUT'])
@login_required
def update_product(pid):
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    data = request.json
    db = get_db()
    product = db.execute('SELECT * FROM products WHERE id=? AND merchant_id=?',
                         (pid, request.current_user['id'])).fetchone()
    if not product:
        db.close()
        return jsonify({'error': '商品不存在'}), 404
    db.execute('''UPDATE products SET name=?, description=?, price=?, image=?, category=?, is_active=?
                  WHERE id=?''',
               (data.get('name', product['name']),
                data.get('description', product['description']),
                float(data.get('price', product['price'])),
                data.get('image', product['image']),
                data.get('category', product['category']),
                data.get('is_active', product['is_active']),
                pid))
    db.commit()
    db.close()
    return jsonify({'message': '更新成功'})


@api.route('/merchant/products/<int:pid>', methods=['DELETE'])
@login_required
def delete_product(pid):
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    db.execute('DELETE FROM products WHERE id=? AND merchant_id=?', (pid, request.current_user['id']))
    db.commit()
    db.close()
    return jsonify({'message': '删除成功'})


# ==================== 收款码管理 ====================

@api.route('/merchant/payment-codes')
@login_required
def get_payment_codes():
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    codes = db.execute('SELECT * FROM payment_codes WHERE merchant_id=?',
                       (request.current_user['id'],)).fetchall()
    db.close()
    return jsonify(rows_to_list(codes))


@api.route('/merchant/payment-codes', methods=['POST'])
@login_required
def add_payment_code():
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    data = request.json
    db = get_db()
    db.execute('INSERT INTO payment_codes (merchant_id, type, qr_image) VALUES (?,?,?)',
               (request.current_user['id'], data.get('type', 'wechat'), data['qr_image']))
    db.commit()
    db.close()
    return jsonify({'message': '收款码添加成功'})


@api.route('/merchant/payment-codes/<int:cid>', methods=['DELETE'])
@login_required
def delete_payment_code(cid):
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    db.execute('DELETE FROM payment_codes WHERE id=? AND merchant_id=?',
               (cid, request.current_user['id']))
    db.commit()
    db.close()
    return jsonify({'message': '删除成功'})


# ==================== 收货地址管理 ====================

@api.route('/addresses')
@login_required
def get_addresses():
    if request.current_user['type'] != 'user':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    addrs = db.execute('SELECT * FROM addresses WHERE user_id=? ORDER BY is_default DESC',
                       (request.current_user['id'],)).fetchall()
    db.close()
    return jsonify(rows_to_list(addrs))


@api.route('/addresses', methods=['POST'])
@login_required
def create_address():
    if request.current_user['type'] != 'user':
        return jsonify({'error': '无权限'}), 403
    data = request.json
    db = get_db()
    if data.get('is_default'):
        db.execute('UPDATE addresses SET is_default=0 WHERE user_id=?', (request.current_user['id'],))
    db.execute('INSERT INTO addresses (user_id, name, phone, address, is_default) VALUES (?,?,?,?,?)',
               (request.current_user['id'], data['name'], data['phone'],
                data['address'], 1 if data.get('is_default') else 0))
    db.commit()
    db.close()
    return jsonify({'message': '地址添加成功'})


@api.route('/addresses/<int:aid>', methods=['DELETE'])
@login_required
def delete_address(aid):
    if request.current_user['type'] != 'user':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    db.execute('DELETE FROM addresses WHERE id=? AND user_id=?', (aid, request.current_user['id']))
    db.commit()
    db.close()
    return jsonify({'message': '删除成功'})


# ==================== 订单管理 ====================

@api.route('/orders', methods=['POST'])
@login_required
def create_order():
    if request.current_user['type'] != 'user':
        return jsonify({'error': '无权限'}), 403
    data = request.json
    items = data['items']
    if not items:
        return jsonify({'error': '购物车为空'}), 400

    total_price = sum(item['price'] * item['quantity'] for item in items)
    merchant_id = items[0].get('merchant_id', data.get('merchant_id'))

    db = get_db()
    cursor = db.execute(
        'INSERT INTO orders (user_id, merchant_id, total_price, address, contact_name, contact_phone, note) VALUES (?,?,?,?,?,?,?)',
        (request.current_user['id'], merchant_id, total_price,
         data['address'], data['contact_name'], data['contact_phone'], data.get('note', '')))
    order_id = cursor.lastrowid

    for item in items:
        db.execute(
            'INSERT INTO order_items (order_id, product_id, product_name, price, quantity) VALUES (?,?,?,?,?)',
            (order_id, item['id'], item['name'], item['price'], item['quantity']))

    db.commit()
    db.close()
    return jsonify({'message': '下单成功', 'order_id': order_id})


@api.route('/user/orders')
@login_required
def user_orders():
    if request.current_user['type'] != 'user':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    orders = db.execute('''
        SELECT o.*, m.shop_name FROM orders o
        JOIN merchants m ON o.merchant_id = m.id
        WHERE o.user_id=? ORDER BY o.created_at DESC
    ''', (request.current_user['id'],)).fetchall()
    result = []
    for order in orders:
        od = dict(order)
        items = db.execute('SELECT * FROM order_items WHERE order_id=?', (order['id'],)).fetchall()
        od['items'] = rows_to_list(items)
        result.append(od)
    db.close()
    return jsonify(result)


@api.route('/merchant/orders')
@login_required
def merchant_orders():
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    orders = db.execute('''
        SELECT o.*, u.nickname as user_nickname FROM orders o
        JOIN users u ON o.user_id = u.id
        WHERE o.merchant_id=? ORDER BY o.created_at DESC
    ''', (request.current_user['id'],)).fetchall()
    result = []
    for order in orders:
        od = dict(order)
        items = db.execute('SELECT * FROM order_items WHERE order_id=?', (order['id'],)).fetchall()
        od['items'] = rows_to_list(items)
        result.append(od)
    db.close()
    return jsonify(result)


@api.route('/orders/<int:oid>/status', methods=['PUT'])
@login_required
def update_order_status(oid):
    data = request.json
    new_status = data['status']
    user = request.current_user
    db = get_db()

    if user['type'] == 'merchant':
        order = db.execute('SELECT * FROM orders WHERE id=? AND merchant_id=?', (oid, user['id'])).fetchone()
    else:
        order = db.execute('SELECT * FROM orders WHERE id=? AND user_id=?', (oid, user['id'])).fetchone()

    if not order:
        db.close()
        return jsonify({'error': '订单不存在'}), 404

    db.execute('UPDATE orders SET status=? WHERE id=?', (new_status, oid))
    db.commit()
    db.close()
    return jsonify({'message': '状态更新成功'})


# ==================== 聊天 ====================

@api.route('/chat/history')
@login_required
def chat_history():
    user = request.current_user
    other_type = request.args.get('other_type')
    other_id = int(request.args.get('other_id', 0))

    if user['type'] == 'user':
        msgs = get_db().execute('''
            SELECT * FROM chat_messages
            WHERE (from_type='user' AND from_id=? AND to_type=? AND to_id=?)
               OR (from_type=? AND from_id=? AND to_type='user' AND to_id=?)
            ORDER BY created_at ASC LIMIT 200
        ''', (user['id'], other_type, other_id, other_type, other_id, user['id'])).fetchall()
    else:
        msgs = get_db().execute('''
            SELECT * FROM chat_messages
            WHERE (from_type='merchant' AND from_id=? AND to_type=? AND to_id=?)
               OR (from_type=? AND from_id=? AND to_type='merchant' AND to_id=?)
            ORDER BY created_at ASC LIMIT 200
        ''', (user['id'], other_type, other_id, other_type, other_id, user['id'])).fetchall()

    return jsonify(rows_to_list(msgs))


@api.route('/chat/send', methods=['POST'])
@login_required
def chat_send():
    user = request.current_user
    data = request.json
    to_type = data['to_type']
    to_id = int(data['to_id'])
    content = data['content'].strip()
    if not content:
        return jsonify({'error': '消息不能为空'}), 400

    db = get_db()
    db.execute(
        'INSERT INTO chat_messages (from_type, from_id, to_type, to_id, content) VALUES (?,?,?,?,?)',
        (user['type'], user['id'], to_type, to_id, content))
    db.commit()
    db.close()
    return jsonify({'message': '发送成功'})


@api.route('/chat/poll')
@login_required
def chat_poll():
    user = request.current_user
    other_type = request.args.get('other_type')
    other_id = int(request.args.get('other_id', 0))
    last_id = int(request.args.get('last_id', 0))

    if user['type'] == 'user':
        msgs = get_db().execute('''
            SELECT * FROM chat_messages
            WHERE id > ? AND (
                (from_type='user' AND from_id=? AND to_type=? AND to_id=?)
                OR (from_type=? AND from_id=? AND to_type='user' AND to_id=?))
            ORDER BY created_at ASC
        ''', (last_id, user['id'], other_type, other_id, other_type, other_id, user['id'])).fetchall()
    else:
        msgs = get_db().execute('''
            SELECT * FROM chat_messages
            WHERE id > ? AND (
                (from_type='merchant' AND from_id=? AND to_type=? AND to_id=?)
                OR (from_type=? AND from_id=? AND to_type='merchant' AND to_id=?))
            ORDER BY created_at ASC
        ''', (last_id, user['id'], other_type, other_id, other_type, other_id, user['id'])).fetchall()

    return jsonify(rows_to_list(msgs))


@api.route('/merchant/chat-list')
@login_required
def merchant_chat_list():
    if request.current_user['type'] != 'merchant':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    rows = db.execute('''
        SELECT DISTINCT from_id as user_id FROM chat_messages
        WHERE to_type='merchant' AND to_id=?
        UNION
        SELECT DISTINCT to_id as user_id FROM chat_messages
        WHERE from_type='merchant' AND from_id=? AND to_type='user'
    ''', (request.current_user['id'], request.current_user['id'])).fetchall()

    result = []
    for r in rows:
        uid = r['user_id']
        user_info = db.execute('SELECT id, nickname FROM users WHERE id=?', (uid,)).fetchone()
        if user_info:
            last_msg = db.execute('''
                SELECT content, created_at FROM chat_messages
                WHERE (from_type='user' AND from_id=? AND to_type='merchant' AND to_id=?)
                   OR (from_type='merchant' AND from_id=? AND to_type='user' AND to_id=?)
                ORDER BY created_at DESC LIMIT 1
            ''', (uid, request.current_user['id'], request.current_user['id'], uid)).fetchone()
            entry = dict(user_info)
            entry['last_message'] = last_msg['content'] if last_msg else ''
            entry['last_time'] = last_msg['created_at'] if last_msg else ''
            result.append(entry)

    db.close()
    return jsonify(result)


# ==================== 管理员 ====================

@api.route('/admin/login', methods=['POST'])
def admin_login():
    data = request.json
    if data['username'] == ADMIN_USERNAME and data['password'] == ADMIN_PASSWORD:
        token = generate_token('admin', 0)
        return jsonify({'token': token, 'user': {'id': 0, 'nickname': '管理员', 'type': 'admin'}})
    return jsonify({'error': '管理员账号或密码错误'}), 401


@api.route('/admin/merchants')
@login_required
def admin_merchants():
    if request.current_user['type'] != 'admin':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    merchants = db.execute(
        'SELECT id, username, shop_name, shop_desc, is_approved, created_at FROM merchants ORDER BY is_approved ASC, created_at DESC'
    ).fetchall()
    db.close()
    return jsonify(rows_to_list(merchants))


@api.route('/admin/merchants/<int:mid>/approve', methods=['PUT'])
@login_required
def admin_approve_merchant(mid):
    if request.current_user['type'] != 'admin':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    db.execute('UPDATE merchants SET is_approved=1 WHERE id=?', (mid,))
    db.commit()
    db.close()
    return jsonify({'message': '已通过审批'})


@api.route('/admin/merchants/<int:mid>/reject', methods=['PUT'])
@login_required
def admin_reject_merchant(mid):
    if request.current_user['type'] != 'admin':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    db.execute('UPDATE merchants SET is_approved=0 WHERE id=?', (mid,))
    db.commit()
    db.close()
    return jsonify({'message': '已取消审批'})


@api.route('/admin/merchants/<int:mid>', methods=['DELETE'])
@login_required
def admin_delete_merchant(mid):
    if request.current_user['type'] != 'admin':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    db.execute('DELETE FROM products WHERE merchant_id=?', (mid,))
    db.execute('DELETE FROM payment_codes WHERE merchant_id=?', (mid,))
    db.execute('DELETE FROM merchants WHERE id=?', (mid,))
    db.commit()
    db.close()
    return jsonify({'message': '商家已删除'})


@api.route('/admin/stats')
@login_required
def admin_stats():
    if request.current_user['type'] != 'admin':
        return jsonify({'error': '无权限'}), 403
    db = get_db()
    users = db.execute('SELECT COUNT(*) as c FROM users').fetchone()['c']
    merchants = db.execute('SELECT COUNT(*) as c FROM merchants').fetchone()['c']
    approved = db.execute('SELECT COUNT(*) as c FROM merchants WHERE is_approved=1').fetchone()['c']
    pending = db.execute('SELECT COUNT(*) as c FROM merchants WHERE is_approved=0').fetchone()['c']
    orders = db.execute('SELECT COUNT(*) as c FROM orders').fetchone()['c']
    db.close()
    return jsonify({
        'users': users, 'merchants': merchants,
        'approved': approved, 'pending': pending, 'orders': orders
    })
