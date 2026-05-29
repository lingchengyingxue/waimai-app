import os
from flask import Flask, send_from_directory
from flask_cors import CORS
from flask_socketio import SocketIO

from routes.db import init_db
from routes.api import api
from routes.socket_events import register_socket_events

app = Flask(__name__, static_folder='static', static_url_path='')
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'waimai-secret-key-2024')

CORS(app)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode='threading')

app.register_blueprint(api, url_prefix='/api')
register_socket_events(socketio)

# 确保数据库初始化（gunicorn 启动时也会执行）
init_db()


@app.route('/')
def index():
    return send_from_directory('static', 'index.html')


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    debug = os.environ.get('FLASK_ENV') != 'production'
    if debug:
        print("=" * 50)
        print("  灵城外卖点餐系统已启动！")
        print(f"  本机访问: http://localhost:{port}")
        print("  手机访问: http://你的电脑IP:5000")
        print("  （确保手机和电脑在同一 WiFi 下）")
        print("=" * 50)
    socketio.run(app, host='0.0.0.0', port=port, debug=debug, allow_unsafe_werkzeug=True)
