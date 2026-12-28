# Starts the app server for the load test, SAFELY:
#  - MONGO_URL empty  -> it does NOT use the real online database from restaurant-studio\.env
#  - DATA_DIR         -> it uses loadtest\data\state.json (test restaurants), not the real data folder
#  - TRUST_PROXY=1    -> each test user counts as its own phone (X-Forwarded-For)
# Run:  powershell -ExecutionPolicy Bypass -File run_server_for_test.ps1
# Stop: Ctrl+C

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$python = "C:\Users\vises\AppData\Local\Programs\Python\Python314\python.exe"
if (-not (Test-Path $python)) { $python = "python" }

& $python (Join-Path $here "make_test_data.py")

$env:MONGO_URL = ""
$env:DATA_DIR = Join-Path $here "data"
$env:TRUST_PROXY = "1"
$env:PYTHONUNBUFFERED = "1"

Write-Host ""
Write-Host "CHECK: the line 'Storage:' below must say 'local file storage ...loadtest\data\state.json'."
Write-Host "       If it says MongoDB, press Ctrl+C at once."
Write-Host ""

Set-Location (Join-Path $here "..\restaurant-studio")
& $python server.py
