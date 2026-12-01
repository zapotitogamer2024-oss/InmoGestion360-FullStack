$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$processFile = Join-Path $projectRoot '.local/processes.json'
if (-not (Test-Path -LiteralPath $processFile)) { Write-Output 'No hay procesos registrados por start.ps1.'; exit 0 }
$savedProcesses = Get-Content -LiteralPath $processFile -Raw | ConvertFrom-Json
foreach ($processId in @($savedProcesses.backend, $savedProcesses.frontend)) {
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
  if ($process -and $process.Name -eq 'node.exe' -and $process.CommandLine -and $process.CommandLine.Contains($projectRoot) -and ($process.CommandLine.Contains('main.js') -or $process.CommandLine.Contains('ng.js'))) {
    Stop-Process -Id $processId -ErrorAction SilentlyContinue
  }
}
Remove-Item -LiteralPath $processFile
Write-Output 'Se detuvieron los procesos registrados de la aplicación.'
