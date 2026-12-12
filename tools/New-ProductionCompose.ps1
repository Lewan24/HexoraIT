param(
    [Parameter(Mandatory)]
    [ValidatePattern('^(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$')]
    [string]$Domain,

    [Parameter(Mandatory)]
    [ValidatePattern('^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z0-9-]+$')]
    [string]$AdminEmail,

    [Parameter(Mandatory)]
    [System.Net.IPAddress]$FrontendBindIp,

    [Parameter(Mandatory)]
    [System.Net.IPAddress]$ProxyIp,

    [ValidateRange(1, 65535)]
    [int]$FrontendPort = 8080,

    [ValidatePattern('^[A-Za-z0-9._:/@-]+$')]
    [string]$ApiImage = 'lewan24/hexorait-api:latest',

    [ValidatePattern('^[A-Za-z0-9._:/@-]+$')]
    [string]$WebImage = 'lewan24/hexorait-web:latest',

    [ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._-]*\.ya?ml$')]
    [string]$OutputName = 'compose-production.ready.yml'
)

$ErrorActionPreference = 'Stop'
foreach ($ip in @($FrontendBindIp, $ProxyIp)) {
    if ($ip.Equals([System.Net.IPAddress]::Any) -or $ip.Equals([System.Net.IPAddress]::IPv6Any)) {
        throw 'Use an exact address for the frontend bind and the trusted reverse proxy.'
    }
}
$bind = $FrontendBindIp.ToString()
if ($FrontendBindIp.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetworkV6) {
    $bind = "[$bind]"
}

$repository = Split-Path -Parent $PSScriptRoot
$directory = Join-Path $repository '.artifacts'
$destination = Join-Path $directory $OutputName
if (Test-Path -LiteralPath $destination) {
    throw "Output already exists at $destination. Reuse it or choose a different -OutputName to keep its secrets."
}

function New-HexSecret {
    [Convert]::ToHexString([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
}

$replacements = [ordered]@{
    'CHANGE_ME_PUBLIC_HOST'       = $Domain.ToLowerInvariant()
    'CHANGE_ME_ADMIN_EMAIL'       = $AdminEmail
    'CHANGE_ME_FRONTEND_BIND_IP'  = $bind
    'CHANGE_ME_FRONTEND_PORT'     = $FrontendPort.ToString()
    'CHANGE_ME_PROXY_IP'          = $ProxyIp.ToString()
    'CHANGE_ME_DB_PASSWORD'       = New-HexSecret
    'CHANGE_ME_REDIS_PASSWORD'    = New-HexSecret
    'CHANGE_ME_JWT_KEY'           = New-HexSecret
    'CHANGE_ME_ADMIN_PASSWORD'    = New-HexSecret
    'CHANGE_ME_AUDIT_SESSION_KEY' = [Convert]::ToBase64String([System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
}

$content = Get-Content -LiteralPath (Join-Path $repository 'compose-production.yml') -Raw
$content = $content.Replace("image: 'lewan24/hexorait-api:latest'", "image: '$ApiImage'").
    Replace("image: 'lewan24/hexorait-web:latest'", "image: '$WebImage'")
foreach ($key in $replacements.Keys) {
    $content = $content.Replace($key, $replacements[$key])
}

New-Item -ItemType Directory -Force -Path $directory | Out-Null
$bytes = [System.Text.Encoding]::UTF8.GetBytes($content)
$file = [System.IO.File]::Open($destination, [System.IO.FileMode]::CreateNew)
try { $file.Write($bytes, 0, $bytes.Length) }
finally { $file.Dispose() }
Write-Output "Portainer YAML: $destination"
