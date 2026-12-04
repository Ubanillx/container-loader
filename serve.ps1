param(
  [int]$Port = 8788,
  [string]$Root = $PSScriptRoot,
  [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.mjs'  = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
  '.woff' = 'font/woff'
  '.woff2'= 'font/woff2'
  '.map'  = 'application/json'
}

$rootFull = [System.IO.Path]::GetFullPath($Root)
$url = "http://127.0.0.1:$Port/container-loader.html"

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()

Write-Host ""
Write-Host "  Local server started: $url"
Write-Host "  Keep this window OPEN. Close it to stop the server."
Write-Host ""

if (-not $NoOpen) {
  try { Start-Process $url | Out-Null } catch { }
}

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII)

    $requestLine = $reader.ReadLine()
    if ([string]::IsNullOrEmpty($requestLine)) { continue }

    # consume headers
    while ($true) {
      $line = $reader.ReadLine()
      if ($line -eq $null -or $line -eq '') { break }
    }

    $parts = $requestLine.Split(' ')
    $method = $parts[0]
    $rawUrl = $parts[1]
    if ([string]::IsNullOrEmpty($rawUrl)) { $rawUrl = '/' }

    $urlPath = $rawUrl
    $qi = $urlPath.IndexOf('?')
    if ($qi -ge 0) { $urlPath = $urlPath.Substring(0, $qi) }
    $urlPath = [System.Uri]::UnescapeDataString($urlPath)
    if ($urlPath -eq '/' -or $urlPath -eq '') { $urlPath = '/container-loader.html' }

    if ($urlPath -eq '/favicon.ico') {
      $hdr = "HTTP/1.1 204 No Content`r`nContent-Length: 0`r`nConnection: close`r`n`r`n"
      $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
      $stream.Write($hb, 0, $hb.Length); $stream.Flush()
      continue
    }

    $rel = $urlPath.TrimStart('/').Replace('/', '\')
    $filePath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($rootFull, $rel))

    if (-not $filePath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
      $body = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
      $hdr = "HTTP/1.1 403 Forbidden`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
      $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
      $stream.Write($hb, 0, $hb.Length); $stream.Write($body, 0, $body.Length); $stream.Flush()
      continue
    }

    if (Test-Path -LiteralPath $filePath -PathType Leaf) {
      $bytes = [System.IO.File]::ReadAllBytes($filePath)
      $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
      $ct = $mime[$ext]
      if (-not $ct) { $ct = 'application/octet-stream' }
      $hdr = "HTTP/1.1 200 OK`r`nContent-Type: $ct`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
      $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
      $stream.Write($hb, 0, $hb.Length)
      $stream.Write($bytes, 0, $bytes.Length)
      $stream.Flush()
    } else {
      $body = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $urlPath")
      $hdr = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n"
      $hb = [System.Text.Encoding]::ASCII.GetBytes($hdr)
      $stream.Write($hb, 0, $hb.Length); $stream.Write($body, 0, $body.Length); $stream.Flush()
    }
  } catch {
    # ignore per-connection errors
  } finally {
    try { $client.Close() } catch { }
  }
}
