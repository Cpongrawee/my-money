# สร้าง shortcut "กระเป๋าของฉัน" ใน Start menu และบน Desktop
# รัน: คลิกขวาไฟล์นี้ > Run with PowerShell
# จากนั้นคลิกขวา shortcut ใน Start menu > Pin to taskbar
$projectDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
# Windows Script Host บันทึกชื่อไฟล์และ path ภาษาไทยไม่ได้ จึงชี้ไปที่ launcher ชื่อภาษาอังกฤษ
# และบันทึก shortcut ด้วยชื่อชั่วคราวก่อนเปลี่ยนเป็นชื่อไทย
$launcher = Join-Path $projectDir 'scripts\launch.ps1'
$icon = Join-Path $projectDir 'assets\app.ico'
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'

$targets = @(
    (Join-Path ([Environment]::GetFolderPath('Programs')) 'กระเป๋าของฉัน.lnk'),
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'กระเป๋าของฉัน.lnk')
)

$shell = New-Object -ComObject WScript.Shell
foreach ($path in $targets) {
    $temporary = Join-Path (Split-Path -Parent $path) 'my-money-shortcut.lnk'
    $link = $shell.CreateShortcut($temporary)
    $link.TargetPath = $powershell
    $link.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$launcher`""
    $link.WorkingDirectory = $projectDir
    $link.IconLocation = "$icon,0"
    $link.WindowStyle = 7  # เปิดหน้าต่าง server แบบย่อไว้
    $link.Description = 'เปิดแอปบันทึกรายรับรายจ่ายจากสลิป'
    $link.Save()
    Move-Item -LiteralPath $temporary -Destination $path -Force
    Write-Host "สร้าง $path"
}
Write-Host 'เสร็จแล้ว — คลิกขวา กระเป๋าของฉัน ใน Start menu แล้วเลือก Pin to taskbar' -ForegroundColor Green
