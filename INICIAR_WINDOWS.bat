@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 22 LTS ou superior e tente novamente.
  pause
  exit /b 1
)
if not exist "node_modules\.bin\next.cmd" (
  echo Instalando dependencias...
  call npm ci
  if errorlevel 1 (
    echo Falha ao instalar dependencias. Confira os erros acima.
    pause
    exit /b 1
  )
)
echo Acesse http://localhost:3000
call npm run dev
if errorlevel 1 pause
