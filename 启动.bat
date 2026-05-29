@echo off
echo ============================================
echo     灵城外卖点餐系统
echo ============================================
echo.
echo 正在检查依赖...
pip install -r requirements.txt
echo.
echo 启动服务中...
python app.py
pause
