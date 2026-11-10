$projectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location -LiteralPath $projectDir

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw 'ไม่พบ Node.js กรุณาติดตั้งจาก https://nodejs.org แล้วเปิดไฟล์นี้อีกครั้ง' }

if (-not (Test-Path -LiteralPath (Join-Path $projectDir 'node_modules\tesseract.js'))) {
    Write-Host 'กำลังติดตั้ง dependencies ครั้งแรก...' -ForegroundColor Yellow
    npm install
    if ($LASTEXITCODE -ne 0) { throw 'ติดตั้ง dependencies ไม่สำเร็จ' }
}

Start-Process 'http://127.0.0.1:8765'
Write-Host 'เปิดแอปที่ http://127.0.0.1:8765 — กด Ctrl+C เพื่อปิด' -ForegroundColor Green
& $node.Source (Join-Path $projectDir 'server.js')
