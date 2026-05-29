import hashlib
import secrets
from functools import wraps
from flask import request, jsonify
from .db import get_db, row_to_dict

# In-memory token store: token -> {type, id}
tokens = {}


def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()


def generate_token(user_type, user_id):
    token = secrets.token_hex(32)
    tokens[token] = {'type': user_type, 'id': user_id}
    return token


def get_current_user(token):
    return tokens.get(token)


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        user = get_current_user(token)
        if not user:
            return jsonify({'error': '请先登录'}), 401
        request.current_user = user
        return f(*args, **kwargs)
    return decorated
