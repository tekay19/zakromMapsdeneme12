param(
    [ValidateSet("start", "stop", "status", "restart")]
    [string]$Action = "start"
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version 3.0

$RepoRoot = Split-Path -Parent $PSScriptRoot
$PythonServiceDir = Join-Path $RepoRoot "python-service"
$LogsDir = Join-Path $RepoRoot ".logs"
$RuntimeDir = Join-Path $RepoRoot ".runtime"
$PidFile = Join-Path $RuntimeDir "dev-stack.json"
$RequirementsStampFile = Join-Path $RuntimeDir "python-requirements.sha256"
$EnvFile = Join-Path $RepoRoot ".env"
$DockerComposeFile = Join-Path $RepoRoot "docker-compose.yml"
$ThreeProxyTemplateFile = Join-Path $RepoRoot "deploy\proxy\3proxy-local.cfg.tpl"

function Write-Step([string]$Message) {
    Write-Host "==> $Message" -ForegroundColor Cyan
}

function Write-Ok([string]$Message) {
    Write-Host "  OK  $Message" -ForegroundColor Green
}

function Write-Warn([string]$Message) {
    Write-Host "  WARN $Message" -ForegroundColor Yellow
}

function Write-Info([string]$Message) {
    Write-Host "  INFO $Message" -ForegroundColor Gray
}

function Require-Command([string]$CommandName) {
    $command = Get-Command $CommandName -ErrorAction SilentlyContinue
    if (-not $command) {
        throw "$CommandName komutu bulunamadi. PATH icine ekleyin."
    }
    return $command.Source
}

function Ensure-Directory([string]$Path) {
    if (-not (Test-Path $Path)) {
        New-Item -ItemType Directory -Path $Path | Out-Null
    }
}

function Read-DotEnv([string]$Path) {
    $values = @{}
    if (-not (Test-Path $Path)) {
        return $values
    }

    foreach ($line in Get-Content -Path $Path) {
        if ($line -cmatch '^\s*#' -or [string]::IsNullOrWhiteSpace($line)) {
            continue
        }
        if ($line -cnotmatch '^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$') {
            continue
        }

        $key = $Matches[1]
        $value = $Matches[2].Trim()
        if (
            (($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))) -and
            $value.Length -ge 2
        ) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        $values[$key] = $value
    }

    return $values
}

function Test-EnvFlag([string]$Value, [bool]$Default = $false) {
    if ([string]::IsNullOrWhiteSpace($Value)) {
        return $Default
    }

    switch ($Value.Trim().ToLowerInvariant()) {
        "1" { return $true }
        "true" { return $true }
        "yes" { return $true }
        "on" { return $true }
        default { return $false }
    }
}

function Apply-DotEnvToProcess([hashtable]$Values) {
    foreach ($entry in $Values.GetEnumerator()) {
        Set-Item -Path "Env:$($entry.Key)" -Value $entry.Value
    }
}

function Get-StateValue($State, [string]$Name) {
    if (-not $State) {
        return $null
    }

    $property = $State.PSObject.Properties[$Name]
    if (-not $property) {
        return $null
    }

    return $property.Value
}

function Convert-ToForwardSlashPath([string]$Path) {
    return ($Path -replace "\\", "/")
}

function Resolve-ThreeProxyBinary([hashtable]$EnvValues) {
    $explicitPath = $null
    if ($EnvValues.ContainsKey("THREEPROXY_BIN")) {
        $explicitPath = $EnvValues["THREEPROXY_BIN"]
    } elseif (-not [string]::IsNullOrWhiteSpace($env:THREEPROXY_BIN)) {
        $explicitPath = $env:THREEPROXY_BIN
    }

    if (-not [string]::IsNullOrWhiteSpace($explicitPath)) {
        if (Test-Path $explicitPath) {
            return (Resolve-Path $explicitPath).Path
        }
        throw "THREEPROXY_BIN bulundu ama dosya mevcut degil: $explicitPath"
    }

    foreach ($commandName in @("3proxy.exe", "3proxy")) {
        $command = Get-Command $commandName -ErrorAction SilentlyContinue
        if ($command) {
            return $command.Source
        }
    }

    throw "3proxy binary bulunamadi. THREEPROXY_BIN ayarlayin veya PATH icine 3proxy ekleyin."
}

function New-ThreeProxyRuntime([hashtable]$EnvValues) {
    if (-not (Test-Path $ThreeProxyTemplateFile)) {
        throw "3proxy config template bulunamadi: $ThreeProxyTemplateFile"
    }

    $listenHost = if ($EnvValues.ContainsKey("THREEPROXY_LISTEN_HOST")) { $EnvValues["THREEPROXY_LISTEN_HOST"] } else { "127.0.0.1" }
    $port = if ($EnvValues.ContainsKey("THREEPROXY_PORT")) { [int]$EnvValues["THREEPROXY_PORT"] } else { 3128 }
    $configPath = Join-Path $RuntimeDir "3proxy-local.cfg"
    $pidPath = Join-Path $RuntimeDir "3proxy.pid"
    $logPath = Join-Path $LogsDir "3proxy.log"
    $template = Get-Content -Path $ThreeProxyTemplateFile -Raw
    $rendered = $template.Replace("{{LISTEN_HOST}}", $listenHost)
    $rendered = $rendered.Replace("{{PORT}}", [string]$port)
    $rendered = $rendered.Replace("{{PID_FILE}}", (Convert-ToForwardSlashPath $pidPath))
    $rendered = $rendered.Replace("{{LOG_FILE}}", (Convert-ToForwardSlashPath $logPath))

    Set-Content -Path $configPath -Value $rendered -Encoding ascii

    return @{
        ListenHost = $listenHost
        Port = $port
        ConfigPath = $configPath
        PidPath = $pidPath
        LogPath = $logPath
    }
}

function Get-PortFromUrl([string]$Url, [int]$DefaultPort) {
    if ([string]::IsNullOrWhiteSpace($Url)) {
        return $DefaultPort
    }
    try {
        $uri = [System.Uri]$Url
        if ($uri.Port -gt 0) {
            return $uri.Port
        }
    } catch {
        return $DefaultPort
    }
    return $DefaultPort
}

function Get-PortFromConnectionString([string]$ConnectionString, [int]$DefaultPort) {
    if ([string]::IsNullOrWhiteSpace($ConnectionString)) {
        return $DefaultPort
    }
    try {
        $uri = [System.Uri]$ConnectionString
        if ($uri.Port -gt 0) {
            return $uri.Port
        }
    } catch {
        return $DefaultPort
    }
    return $DefaultPort
}

function Test-TcpPort([string]$Hostname, [int]$Port, [int]$TimeoutMs = 1000) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $asyncResult = $client.BeginConnect($Hostname, $Port, $null, $null)
        if (-not $asyncResult.AsyncWaitHandle.WaitOne($TimeoutMs, $false)) {
            return $false
        }
        $client.EndConnect($asyncResult)
        return $true
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Wait-ForTcpPort([string]$Name, [string]$Hostname, [int]$Port, [int]$TimeoutSeconds = 45) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-TcpPort -Hostname $Hostname -Port $Port) {
            Write-Ok "$Name portu acildi ($Hostname`:$Port)"
            return
        }
        Start-Sleep -Milliseconds 500
    }
    throw "$Name portu acilmadi ($Hostname`:$Port)."
}

function Wait-ForHttpOk([string]$Name, [string]$Url, [int]$TimeoutSeconds = 60) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 5
            if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 400) {
                Write-Ok "$Name cevap veriyor ($Url)"
                return
            }
        } catch {
            Start-Sleep -Milliseconds 700
            continue
        }
        Start-Sleep -Milliseconds 700
    }
    throw "$Name HTTP kontrolunu gecemedi ($Url)."
}

function Get-TrackedState() {
    if (-not (Test-Path $PidFile)) {
        return $null
    }
    try {
        return Get-Content -Path $PidFile -Raw | ConvertFrom-Json
    } catch {
        Write-Warn "PID dosyasi okunamadi, yeniden olusturulacak."
        return $null
    }
}

function Save-TrackedState([hashtable]$State) {
    Ensure-Directory -Path $RuntimeDir
    ($State | ConvertTo-Json) | Set-Content -Path $PidFile -Encoding utf8
}

function Remove-TrackedState() {
    if (Test-Path $PidFile) {
        Remove-Item -Path $PidFile -Force
    }
}

function Invoke-CheckedCommand([string]$FilePath, [string[]]$Arguments, [string]$WorkingDirectory) {
    Push-Location $WorkingDirectory
    try {
        & $FilePath @Arguments
        if ($LASTEXITCODE -ne 0) {
            throw "'$FilePath $($Arguments -join ' ')' komutu basarisiz oldu."
        }
    } finally {
        Pop-Location
    }
}

function Get-ProjectProcesses() {
    $repoRegex = [Regex]::Escape($RepoRoot)
    $pythonRegex = [Regex]::Escape((Join-Path $PythonServiceDir "main.py"))

    return Get-CimInstance Win32_Process | Where-Object {
        ($_.Name -in @("node.exe", "cmd.exe", "python.exe", "3proxy.exe", "3proxy")) -and (
            ($_.CommandLine -match $repoRegex) -or
            ($_.CommandLine -match $pythonRegex)
        )
    }
}

function Stop-ProcessTree([int]$ProcessId) {
    $process = Get-Process -Id $ProcessId -ErrorAction SilentlyContinue
    if (-not $process) {
        return
    }
    & cmd.exe /c "taskkill /PID $ProcessId /T /F" | Out-Null
}

function Stop-StackProcesses() {
    $state = Get-TrackedState
    $candidateIds = @()

    if ($state) {
        foreach ($name in @("proxyPid", "pythonPid", "webPid", "workerPid")) {
            $stateValue = Get-StateValue -State $state -Name $name
            if ($stateValue) {
                $candidateIds += [int]$stateValue
            }
        }
    }

    foreach ($process in Get-ProjectProcesses) {
        $candidateIds += [int]$process.ProcessId
    }

    foreach ($processId in ($candidateIds | Sort-Object -Unique)) {
        if ($processId -le 0) {
            continue
        }
        Stop-ProcessTree -ProcessId $processId
    }

    Remove-TrackedState
}

function Ensure-PortFree([string]$Name, [int]$Port) {
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $listener) {
        return
    }

    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)" -ErrorAction SilentlyContinue
    $owner = if ($process) { "$($process.Name) (PID $($process.ProcessId))" } else { "PID $($listener.OwningProcess)" }
    throw "$Name icin gereken $Port portu baska bir surec tarafindan kullaniliyor: $owner"
}

function Ensure-NodeDependencies([string]$NpmCmd) {
    if (Test-Path (Join-Path $RepoRoot "node_modules")) {
        Write-Info "node_modules mevcut, npm install atlandi."
        return
    }

    Write-Step "Node paketleri kuruluyor"
    Invoke-CheckedCommand -FilePath $NpmCmd -Arguments @("install") -WorkingDirectory $RepoRoot
}

function Ensure-PythonEnvironment([string]$PythonCmd) {
    $venvPython = Join-Path $PythonServiceDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $venvPython)) {
        Write-Step "Python virtual environment olusturuluyor"
        Invoke-CheckedCommand -FilePath $PythonCmd -Arguments @("-m", "venv", ".venv") -WorkingDirectory $PythonServiceDir
    } else {
        Write-Info "Python virtual environment mevcut."
    }

    $requirementsHash = (Get-FileHash -Path (Join-Path $PythonServiceDir "requirements.txt") -Algorithm SHA256).Hash
    $needsInstall = $true
    if (Test-Path $RequirementsStampFile) {
        $installedHash = (Get-Content -Path $RequirementsStampFile -Raw).Trim()
        $needsInstall = $installedHash -ne $requirementsHash
    }

    if ($needsInstall) {
        Write-Step "Python bagimliliklari kuruluyor"
        Invoke-CheckedCommand -FilePath $venvPython -Arguments @("-m", "pip", "install", "-r", "requirements.txt") -WorkingDirectory $PythonServiceDir
        Set-Content -Path $RequirementsStampFile -Value $requirementsHash -Encoding ascii
    } else {
        Write-Info "Python bagimliliklari guncel."
    }
}

function Ensure-PrismaReady([string]$NpxCmd) {
    Write-Step "Prisma client uretiliyor"
    Invoke-CheckedCommand -FilePath $NpxCmd -Arguments @("prisma", "generate") -WorkingDirectory $RepoRoot

    Write-Step "Prisma schema veritabanina senkronlaniyor"
    Invoke-CheckedCommand -FilePath $NpxCmd -Arguments @("prisma", "db", "push") -WorkingDirectory $RepoRoot
}

function Start-BackgroundProcess(
    [string]$Name,
    [string]$FilePath,
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [string]$StdOutPath,
    [string]$StdErrPath
) {
    if (Test-Path $StdOutPath) { Remove-Item $StdOutPath -Force }
    if (Test-Path $StdErrPath) { Remove-Item $StdErrPath -Force }

    $process = Start-Process `
        -FilePath $FilePath `
        -ArgumentList $Arguments `
        -WorkingDirectory $WorkingDirectory `
        -RedirectStandardOutput $StdOutPath `
        -RedirectStandardError $StdErrPath `
        -WindowStyle Hidden `
        -PassThru

    Write-Ok "$Name baslatildi (PID $($process.Id))"
    return $process
}

function Wait-ForWorkerReady([string]$LogPath, [int]$TimeoutSeconds = 30) {
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        if (Test-Path $LogPath) {
            $content = Get-Content -Path $LogPath -Raw
            if (
                $content -match "Listening to queue: search-queue" -and
                $content -match "Listening to queue: export-jobs" -and
                $content -match "Listening to queue: enrichment-jobs" -and
                $content -match "Listening to queue: visual-export-jobs"
            ) {
                Write-Ok "Worker kuyruklari dinlemeye basladi"
                return
            }
        }
        Start-Sleep -Milliseconds 600
    }
    throw "Worker beklenen surede hazir olmadi."
}

function Start-Stack() {
    $envValues = Read-DotEnv -Path $EnvFile
    $webUrl = if ($envValues.ContainsKey("NEXTAUTH_URL")) { $envValues["NEXTAUTH_URL"] } else { "http://localhost:3000" }
    $pythonUrl = if ($envValues.ContainsKey("PYTHON_SERVICE_URL")) { $envValues["PYTHON_SERVICE_URL"] } else { "http://127.0.0.1:8000" }
    $redisUrl = if ($envValues.ContainsKey("REDIS_URL")) { $envValues["REDIS_URL"] } else { "redis://localhost:6379" }
    $databaseUrl = if ($envValues.ContainsKey("DATABASE_URL")) { $envValues["DATABASE_URL"] } else { "postgresql://postgres:postgres@127.0.0.1:5432/postgres" }
    $localProxyEnabled = Test-EnvFlag -Value $(if ($envValues.ContainsKey("LOCAL_PROXY_ENABLED")) { $envValues["LOCAL_PROXY_ENABLED"] } else { $null }) -Default $false

    $webPort = Get-PortFromUrl -Url $webUrl -DefaultPort 3000
    $pythonPort = Get-PortFromUrl -Url $pythonUrl -DefaultPort 8000
    $redisPort = Get-PortFromUrl -Url $redisUrl -DefaultPort 6379
    $dbPort = Get-PortFromConnectionString -ConnectionString $databaseUrl -DefaultPort 5432
    $proxyListenHost = if ($envValues.ContainsKey("THREEPROXY_LISTEN_HOST")) { $envValues["THREEPROXY_LISTEN_HOST"] } else { "127.0.0.1" }
    $proxyPort = if ($envValues.ContainsKey("THREEPROXY_PORT")) { [int]$envValues["THREEPROXY_PORT"] } else { 3128 }

    $nodeCmd = Require-Command -CommandName "node"
    $npmCmd = Require-Command -CommandName "npm.cmd"
    $npxCmd = Require-Command -CommandName "npx.cmd"
    $dockerCmd = Require-Command -CommandName "docker"
    $pythonCmd = Require-Command -CommandName "python"
    $threeProxyBinary = $null

    Ensure-Directory -Path $LogsDir
    Ensure-Directory -Path $RuntimeDir

    Write-Step "Eski proje surecleri temizleniyor"
    Stop-StackProcesses
    Ensure-PortFree -Name "Web" -Port $webPort
    Ensure-PortFree -Name "Python scraper" -Port $pythonPort
    if ($localProxyEnabled) {
        Ensure-PortFree -Name "3proxy" -Port $proxyPort
        $threeProxyBinary = Resolve-ThreeProxyBinary -EnvValues $envValues
        if (-not $envValues.ContainsKey("OUTBOUND_PROXY_URL")) {
            $envValues["OUTBOUND_PROXY_URL"] = "http://$($proxyListenHost):$proxyPort"
        }
    }
    if (-not $envValues.ContainsKey("PLAYWRIGHT_PROXY_BYPASS")) {
        $envValues["PLAYWRIGHT_PROXY_BYPASS"] = "127.0.0.1,localhost"
    }
    Apply-DotEnvToProcess -Values $envValues

    Write-Step "Node ve Python bagimliliklari kontrol ediliyor"
    Ensure-NodeDependencies -NpmCmd $npmCmd
    Ensure-PythonEnvironment -PythonCmd $pythonCmd

    Write-Step "Docker altyapisi baslatiliyor"
    Invoke-CheckedCommand -FilePath $dockerCmd -Arguments @("compose", "up", "-d") -WorkingDirectory $RepoRoot
    Wait-ForTcpPort -Name "PostgreSQL" -Hostname "127.0.0.1" -Port $dbPort
    Wait-ForTcpPort -Name "Redis" -Hostname "127.0.0.1" -Port $redisPort

    Ensure-PrismaReady -NpxCmd $npxCmd

    $pythonStdOut = Join-Path $LogsDir "python.log"
    $pythonStdErr = Join-Path $LogsDir "python.err.log"
    $webStdOut = Join-Path $LogsDir "web.log"
    $webStdErr = Join-Path $LogsDir "web.err.log"
    $workerStdOut = Join-Path $LogsDir "worker.log"
    $workerStdErr = Join-Path $LogsDir "worker.err.log"
    $proxyProcess = $null

    if ($localProxyEnabled) {
        $threeProxyRuntime = New-ThreeProxyRuntime -EnvValues $envValues
        Write-Step "3proxy baslatiliyor"
        $proxyProcess = Start-BackgroundProcess `
            -Name "3proxy" `
            -FilePath $threeProxyBinary `
            -Arguments @($threeProxyRuntime.ConfigPath) `
            -WorkingDirectory $RepoRoot `
            -StdOutPath (Join-Path $LogsDir "3proxy.stdout.log") `
            -StdErrPath (Join-Path $LogsDir "3proxy.err.log")
        Wait-ForTcpPort -Name "3proxy" -Hostname $threeProxyRuntime.ListenHost -Port $threeProxyRuntime.Port
    }

    Write-Step "Python scraper baslatiliyor"
    $pythonProcess = Start-BackgroundProcess `
        -Name "Python scraper" `
        -FilePath (Join-Path $PythonServiceDir ".venv\Scripts\python.exe") `
        -Arguments @("main.py") `
        -WorkingDirectory $PythonServiceDir `
        -StdOutPath $pythonStdOut `
        -StdErrPath $pythonStdErr
    Wait-ForHttpOk -Name "Python scraper" -Url "$pythonUrl/"

    Write-Step "Next.js web uygulamasi baslatiliyor"
    $webProcess = Start-BackgroundProcess `
        -Name "Web" `
        -FilePath "cmd.exe" `
        -Arguments @("/c", "npm run dev") `
        -WorkingDirectory $RepoRoot `
        -StdOutPath $webStdOut `
        -StdErrPath $webStdErr
    Wait-ForHttpOk -Name "Web" -Url $webUrl

    Write-Step "BullMQ worker baslatiliyor"
    $workerProcess = Start-BackgroundProcess `
        -Name "Worker" `
        -FilePath "cmd.exe" `
        -Arguments @("/c", "npm run dev:worker") `
        -WorkingDirectory $RepoRoot `
        -StdOutPath $workerStdOut `
        -StdErrPath $workerStdErr
    Wait-ForWorkerReady -LogPath $workerStdOut

    Save-TrackedState @{
        startedAt = (Get-Date).ToString("s")
        proxyPid = if ($proxyProcess) { $proxyProcess.Id } else { $null }
        proxyHost = if ($localProxyEnabled) { $proxyListenHost } else { $null }
        proxyPort = if ($localProxyEnabled) { $proxyPort } else { $null }
        webPid = $webProcess.Id
        workerPid = $workerProcess.Id
        pythonPid = $pythonProcess.Id
        webUrl = $webUrl
        pythonUrl = $pythonUrl
        dbPort = $dbPort
        redisPort = $redisPort
    }

    Write-Host ""
    Write-Host "Yerel stack hazir." -ForegroundColor Green
    Write-Host "Web      : $webUrl"
    Write-Host "Scraper  : $pythonUrl/"
    if ($localProxyEnabled) {
        Write-Host "Proxy    : http://$($proxyListenHost):$proxyPort"
    }
    Write-Host "Logs     : $LogsDir"
    Write-Host "Status   : npm run dev:stack:status"
    Write-Host "Stop     : npm run dev:stack:stop"
}

function Stop-Stack() {
    $dockerCmd = Require-Command -CommandName "docker"

    Write-Step "Uygulama surecleri durduruluyor"
    Stop-StackProcesses
    Write-Ok "Web, worker, python ve varsa 3proxy surecleri durduruldu"

    if (Test-Path $DockerComposeFile) {
        Write-Step "Docker servisleri durduruluyor"
        Invoke-CheckedCommand -FilePath $dockerCmd -Arguments @("compose", "stop") -WorkingDirectory $RepoRoot
    }

    Write-Ok "Yerel stack kapatildi"
}

function Show-Status() {
    $state = Get-TrackedState
    $envValues = Read-DotEnv -Path $EnvFile
    $webUrl = if (Get-StateValue -State $state -Name "webUrl") { [string](Get-StateValue -State $state -Name "webUrl") } elseif ($envValues.ContainsKey("NEXTAUTH_URL")) { $envValues["NEXTAUTH_URL"] } else { "http://localhost:3000" }
    $pythonUrl = if (Get-StateValue -State $state -Name "pythonUrl") { [string](Get-StateValue -State $state -Name "pythonUrl") } elseif ($envValues.ContainsKey("PYTHON_SERVICE_URL")) { $envValues["PYTHON_SERVICE_URL"] } else { "http://127.0.0.1:8000" }
    $dbPort = if (Get-StateValue -State $state -Name "dbPort") { [int](Get-StateValue -State $state -Name "dbPort") } else { 5432 }
    $redisPort = if (Get-StateValue -State $state -Name "redisPort") { [int](Get-StateValue -State $state -Name "redisPort") } else { 6379 }
    $proxyEnabled = Test-EnvFlag -Value $(if ($envValues.ContainsKey("LOCAL_PROXY_ENABLED")) { $envValues["LOCAL_PROXY_ENABLED"] } else { $null }) -Default $false
    $proxyHost = if (Get-StateValue -State $state -Name "proxyHost") { [string](Get-StateValue -State $state -Name "proxyHost") } elseif ($envValues.ContainsKey("THREEPROXY_LISTEN_HOST")) { $envValues["THREEPROXY_LISTEN_HOST"] } else { "127.0.0.1" }
    $proxyPort = if (Get-StateValue -State $state -Name "proxyPort") { [int](Get-StateValue -State $state -Name "proxyPort") } elseif ($envValues.ContainsKey("THREEPROXY_PORT")) { [int]$envValues["THREEPROXY_PORT"] } else { 3128 }

    Write-Step "Yerel stack durumu"

    $portChecks = @(
        @{ Name = "PostgreSQL"; Host = "127.0.0.1"; Port = $dbPort },
        @{ Name = "Redis"; Host = "127.0.0.1"; Port = $redisPort },
        @{ Name = "Web"; Host = "127.0.0.1"; Port = (Get-PortFromUrl -Url $webUrl -DefaultPort 3000) },
        @{ Name = "Python scraper"; Host = "127.0.0.1"; Port = (Get-PortFromUrl -Url $pythonUrl -DefaultPort 8000) }
    )
    if ($proxyEnabled -or (Get-StateValue -State $state -Name "proxyPid")) {
        $portChecks += @{ Name = "3proxy"; Host = $proxyHost; Port = $proxyPort }
    }

    foreach ($entry in $portChecks) {
        $isOpen = Test-TcpPort -Hostname $entry.Host -Port $entry.Port -TimeoutMs 800
        if ($isOpen) {
            Write-Ok "$($entry.Name) acik ($($entry.Host):$($entry.Port))"
        } else {
            Write-Warn "$($entry.Name) kapali ($($entry.Host):$($entry.Port))"
        }
    }

    foreach ($httpEntry in @(
        @{ Name = "Web"; Url = $webUrl },
        @{ Name = "Python scraper"; Url = "$pythonUrl/" }
    )) {
        try {
            $response = Invoke-WebRequest -Uri $httpEntry.Url -UseBasicParsing -TimeoutSec 5
            Write-Ok "$($httpEntry.Name) HTTP $($response.StatusCode)"
        } catch {
            Write-Warn "$($httpEntry.Name) HTTP cevap vermiyor"
        }
    }

    if ($state) {
        $startedAt = Get-StateValue -State $state -Name "startedAt"
        if ($startedAt) {
            Write-Info "Son baslatma: $startedAt"
        }
        foreach ($item in @(
            @{ Name = "3proxy"; Pid = (Get-StateValue -State $state -Name "proxyPid") },
            @{ Name = "Web"; Pid = (Get-StateValue -State $state -Name "webPid") },
            @{ Name = "Worker"; Pid = (Get-StateValue -State $state -Name "workerPid") },
            @{ Name = "Python"; Pid = (Get-StateValue -State $state -Name "pythonPid") }
        )) {
            if (-not $item.Pid) {
                continue
            }
            $process = if ($item.Pid) { Get-Process -Id ([int]$item.Pid) -ErrorAction SilentlyContinue } else { $null }
            if ($process) {
                Write-Ok "$($item.Name) sureci calisiyor (PID $($item.Pid))"
            } else {
                Write-Warn "$($item.Name) sureci kayitli ama aktif degil"
            }
        }
    } else {
        Write-Warn "Calisan stack icin kayitli PID dosyasi yok."
    }
}

switch ($Action) {
    "start" {
        Start-Stack
        break
    }
    "stop" {
        Stop-Stack
        break
    }
    "restart" {
        Stop-Stack
        Start-Stack
        break
    }
    "status" {
        Show-Status
        break
    }
    default {
        throw "Desteklenmeyen aksiyon: $Action"
    }
}
