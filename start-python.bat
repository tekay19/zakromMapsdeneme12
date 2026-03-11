@echo off
cd python-service

where python >nul 2>nul
if %ERRORLEVEL% == 0 (
    python main.py
    exit /b
)

where python3 >nul 2>nul
if %ERRORLEVEL% == 0 (
    python3 main.py
    exit /b
)

echo Python interpreter not found. Please install Python 3. >&2
exit /b 1
