@echo off
setlocal enabledelayedexpansion
title GeoHub Cloud API + Ngrok Tunnel Server

echo ============================================================
echo   Green Eco Organization - GeoHub Cloud API + Ngrok Server
echo ============================================================
echo.

where python >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Python is not installed or not in PATH.
    pause
    exit /b 1
)

where ngrok >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo [ERROR] ngrok.exe is not installed or not in PATH.
    pause
    exit /b 1
)

echo [1/2] Starting FastAPI Backend on http://0.0.0.0:8000 ...
start "GeoHub FastAPI Backend" cmd /k "cd /d ""%~dp0backend"" && python -m uvicorn main:app --host 0.0.0.0 --port 8000"

timeout /t 3 /nobreak >nul

echo [2/2] Starting Ngrok Cloud Tunnel on https://roping-udder-unsaid.ngrok-free.dev ...
start "GeoHub Ngrok Tunnel" cmd /k "ngrok http --url=roping-udder-unsaid.ngrok-free.dev 8000"

echo.
echo [READY] Mobile devices will now sync live with TiDB Cloud via:
echo         https://roping-udder-unsaid.ngrok-free.dev/api
echo Keep the Backend and Ngrok terminal windows open while testing mobile phones.
echo.
