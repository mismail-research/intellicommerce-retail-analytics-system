@echo off
echo ============================================
echo  IntelliCommerce ML - Auto Retry Installer
echo ============================================
echo.

set PIP=venv\Scripts\pip
set TIMEOUT=600

call :install numpy
call :install pandas
call :install scikit-learn
call :install mlxtend
call :install scipy
call :install xgboost
call :install lightgbm

echo.
echo ============================================
echo  ALL ML PACKAGES INSTALLED SUCCESSFULLY!
echo ============================================
pause
exit /b

:install
echo.
echo [Installing] %1 ...
echo ----------------------------------------
:retry
%PIP% install %1 --timeout %TIMEOUT% --retries 20 --no-cache-dir
if %errorlevel% neq 0 (
    echo [RETRY] %1 failed - retrying in 5 seconds...
    timeout /t 5 /nobreak >nul
    goto retry
)
echo [OK] %1 installed!
exit /b
