param(
    [ValidateRange(1024, 65535)]
    [int]$Port = 8080
)

$ErrorActionPreference = 'Stop'
$repository = Split-Path -Parent $PSScriptRoot
$localDirectory = Join-Path $repository '.artifacts'
$credentials = Join-Path $localDirectory 'hexorait-audit-local.env'
New-Item -ItemType Directory -Force -Path $localDirectory | Out-Null

function New-HexSecret {
    [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
}

if (!(Test-Path -LiteralPath $credentials)) {
    @(
        "HEXORAIT_LOCAL_DB_PASSWORD=$(New-HexSecret)"
        "HEXORAIT_LOCAL_REDIS_PASSWORD=$(New-HexSecret)"
        "HEXORAIT_LOCAL_JWT_KEY=$(New-HexSecret)"
        "HEXORAIT_LOCAL_SESSION_KEY=$([Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)))"
        'HEXORAIT_LOCAL_ADMIN_EMAIL=audit-local@example.test'
        "HEXORAIT_LOCAL_ADMIN_PASSWORD=$(New-HexSecret)"
    ) | Set-Content -LiteralPath $credentials -Encoding utf8
}

$previousPort = $env:HEXORAIT_LOCAL_PORT
$env:HEXORAIT_LOCAL_PORT = $Port.ToString()
$compose = @('compose', '--project-name', 'hexorait-audit-local', '--env-file', $credentials,
    '-f', (Join-Path $repository 'docker-compose-audit-local.yml'))
try {
    & docker @compose up -d --build
    if ($LASTEXITCODE -ne 0) { throw 'Docker Compose could not start the local audit stack.' }
    $health = "http://127.0.0.1:$Port/api/version"
    for ($attempt = 0; $attempt -lt 60; $attempt++) {
        try {
            $response = Invoke-WebRequest -Uri $health -TimeoutSec 2
            if ($response.StatusCode -eq 200) {
                Write-Output "HexoraIT: http://127.0.0.1:$Port"
                Write-Output "Local credentials file: $credentials"
                return
            }
        }
        catch { Start-Sleep -Seconds 2 }
    }
    throw 'The local HexoraIT API did not become ready. See the audit-local Compose logs.'
}
finally {
    $env:HEXORAIT_LOCAL_PORT = $previousPort
}
