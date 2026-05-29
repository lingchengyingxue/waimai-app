from flask_socketio import emit, join_room
from flask import request
from .db import get_db
from .auth import get_current_user


def register_socket_events(socketio):
    # Map socket sid -> user info
    sid_map = {}

    @socketio.on('connect')
    def handle_connect():
        print(f'Socket connected: {request.sid}')

    @socketio.on('disconnect')
    def handle_disconnect():
        sid_map.pop(request.sid, None)
        print(f'Socket disconnected: {request.sid}')

    @socketio.on('login')
    def handle_login(data):
        token = data.get('token', '')
        user = get_current_user(token)
        if user:
            sid_map[request.sid] = user
            room = f"{user['type']}_{user['id']}"
            join_room(room)
            emit('login_success', {'room': room})
        else:
            emit('login_failed', {'error': '登录验证失败'})

    @socketio.on('send_message')
    def handle_message(data):
        sender = sid_map.get(request.sid)
        if not sender:
            emit('error', {'message': '未登录'})
            return

        to_type = data['to_type']
        to_id = int(data['to_id'])
        content = data['content'].strip()
        if not content:
            return

        db = get_db()
        db.execute(
            'INSERT INTO chat_messages (from_type, from_id, to_type, to_id, content) VALUES (?,?,?,?,?)',
            (sender['type'], sender['id'], to_type, to_id, content))
        db.commit()

        msg_row = db.execute(
            'SELECT * FROM chat_messages WHERE rowid = last_insert_rowid()').fetchone()
        db.close()

        msg = dict(msg_row)
        # Send to recipient's room
        emit('new_message', msg, room=f"{to_type}_{to_id}")
        # Also send back to sender for confirmation
        emit('new_message', msg, room=f"{sender['type']}_{sender['id']}")

    @socketio.on('typing')
    def handle_typing(data):
        sender = sid_map.get(request.sid)
        if not sender:
            return
        to_type = data['to_type']
        to_id = int(data['to_id'])
        emit('typing', {'from_type': sender['type'], 'from_id': sender['id']},
             room=f"{to_type}_{to_id}")
