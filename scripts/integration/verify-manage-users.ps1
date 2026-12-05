<#
.SYNOPSIS
  Safe live integration test for the deployed ZieMarket `manage-users` Edge Function.

.DESCRIPTION
  Executes 8 live cloud integration tests against:
    https://pjqqnjducyfqftimlxxd.supabase.co/functions/v1/manage-users

  Security guarantees:
  - Reads VITE_SUPABASE_URL and publishable/anon key from .env.local (never printed).
  - Prompts interactively for admin email and hidden admin password.
  - Keeps JWTs and generated temporary credentials strictly in memory.
  - Uses try/finally cleanup to remove any temporary test account without ever touching
    the original administrator or unrelated users.

.EXAMPLE
  From D:\POS:
  powershell -ExecutionPolicy Bypass -File .\scripts\integration\verify-manage-users.ps1
#>

[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

# Ensure TLS 1.2 on Windows PowerShell 5.1.
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ExpectedProjectRef = 'pjqqnjducyfqftimlxxd'
$ExpectedFunctionUrl = "https://$ExpectedProjectRef.supabase.co/functions/v1/manage-users"
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$EnvLocalPath = Join-Path $ProjectRoot '.env.local'

function Read-DotEnvFile {
  param([Parameter(Mandatory)][string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) {
    throw "File .env.local tidak ditemukan di $Path."
  }

  $map = @{}
  foreach ($rawLine in (Get-Content -LiteralPath $Path)) {
    $line = $rawLine.Trim()
    if ($line -eq '' -or $line.StartsWith('#')) { continue }
    $idx = $line.IndexOf('=')
    if ($idx -lt 1) { continue }
    $key = $line.Substring(0, $idx).Trim()
    $val = $line.Substring($idx + 1).Trim()
    if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    $map[$key] = $val
  }
  return $map
}

function Convert-SecureStringToPlainText {
  param([Parameter(Mandatory)][System.Security.SecureString]$SecureValue)
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
  try {
    return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  } finally {
    if ($bstr -ne [IntPtr]::Zero) {
      [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
  }
}

function New-RandomStrongPassword {
  param([int]$Length = 24)
  $upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  $lower = 'abcdefghijkmnopqrstuvwxyz'
  $digits = '23456789'
  $symbols = '!@#$%^&*()-_=+'
  $all = $upper + $lower + $digits + $symbols

  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $chars = New-Object System.Collections.Generic.List[char]

    foreach ($pool in @($upper, $lower, $digits, $symbols)) {
      $byte = New-Object byte[] 1
      $rng.GetBytes($byte)
      $chars.Add($pool[$byte[0] % $pool.Length])
    }

    while ($chars.Count -lt $Length) {
      $byte = New-Object byte[] 1
      $rng.GetBytes($byte)
      $chars.Add($all[$byte[0] % $all.Length])
    }

    # Fisher-Yates shuffle using cryptographic randomness.
    for ($i = $chars.Count - 1; $i -gt 0; $i--) {
      $byte = New-Object byte[] 1
      $rng.GetBytes($byte)
      $j = $byte[0] % ($i + 1)
      $tmp = $chars[$i]
      $chars[$i] = $chars[$j]
      $chars[$j] = $tmp
    }

    return (-join $chars)
  } finally {
    $rng.Dispose()
  }
}

function Invoke-HttpJson {
  param(
    [Parameter(Mandatory)][string]$Method,
    [Parameter(Mandatory)][string]$Uri,
    [Parameter(Mandatory)][hashtable]$Headers,
    [object]$Body = $null
  )

  $params = @{
    Method          = $Method
    Uri             = $Uri
    Headers         = $Headers
    UseBasicParsing = $true
  }

  if ($null -ne $Body) {
    $params['ContentType'] = 'application/json; charset=utf-8'
    $params['Body'] = ($Body | ConvertTo-Json -Depth 6 -Compress)
  }

  try {
    $response = Invoke-WebRequest @params
    $raw = [string]$response.Content
    $parsed = $null
    if ($raw.Trim().Length -gt 0) {
      try { $parsed = $raw | ConvertFrom-Json } catch { $parsed = $null }
    }
    return [pscustomobject]@{
      StatusCode = [int]$response.StatusCode
      Body       = $parsed
      RawBody    = $raw
    }
  } catch {
    $webResponse = $_.Exception.Response
    if ($null -eq $webResponse) {
      throw
    }

    $statusCode = [int]$webResponse.StatusCode
    $raw = ''
    try {
      $stream = $webResponse.GetResponseStream()
      if ($null -ne $stream) {
        $reader = New-Object System.IO.StreamReader($stream)
        $raw = $reader.ReadToEnd()
        $reader.Dispose()
      }
    } catch {
      $raw = ''
    }

    $parsed = $null
    if ($raw.Trim().Length -gt 0) {
      try { $parsed = $raw | ConvertFrom-Json } catch { $parsed = $null }
    }

    return [pscustomobject]@{
      StatusCode = $statusCode
      Body       = $parsed
      RawBody    = $raw
    }
  }
}

function Invoke-PasswordSignIn {
  param(
    [Parameter(Mandatory)][string]$SupabaseUrl,
    [Parameter(Mandatory)][string]$ApiKey,
    [Parameter(Mandatory)][string]$Email,
    [Parameter(Mandatory)][string]$Password
  )

  return Invoke-HttpJson `
    -Method 'POST' `
    -Uri "$SupabaseUrl/auth/v1/token?grant_type=password" `
    -Headers @{ apikey = $ApiKey } `
    -Body @{ email = $Email; password = $Password }
}

function Add-TestResult {
  param(
    [System.Collections.Generic.List[object]]$Results,
    [string]$Name,
    [bool]$Passed,
    [int]$ExpectedStatus,
    [int]$ActualStatus,
    [string]$Detail
  )

  $Results.Add([pscustomobject]@{
    Test     = $Name
    Status   = if ($Passed) { 'PASS' } else { 'FAIL' }
    Expected = "HTTP $ExpectedStatus"
    Actual   = "HTTP $ActualStatus"
    Detail   = $Detail
  })

  $tag = if ($Passed) { '[PASS]' } else { '[FAIL]' }
  $color = if ($Passed) { 'Green' } else { 'Red' }
  Write-Host "$tag $Name (Expected HTTP $ExpectedStatus, Got HTTP $ActualStatus) - $Detail" -ForegroundColor $color
}

$results = New-Object System.Collections.Generic.List[object]
$supabaseUrl = $null
$apiKey = $null
$adminEmail = $null
$adminPassword = $null
$adminJwt = $null
$adminUserId = $null
$adminName = $null
$tempEmail = $null
$tempPassword = $null
$tempUserId = $null
$tempRole = $null
$tempDeleted = $false
$kasirJwt = $null

try {
  Write-Host '=== ZieMarket Live Edge Function Integration Test (manage-users) ===' -ForegroundColor Cyan

  # 1. Load .env.local without printing values.
  $envMap = Read-DotEnvFile -Path $EnvLocalPath
  $supabaseUrl = ($envMap['VITE_SUPABASE_URL'] -as [string]).TrimEnd('/')
  $apiKey = if ($envMap.ContainsKey('VITE_SUPABASE_PUBLISHABLE_KEY') -and $envMap['VITE_SUPABASE_PUBLISHABLE_KEY']) {
    $envMap['VITE_SUPABASE_PUBLISHABLE_KEY']
  } else {
    $envMap['VITE_SUPABASE_ANON_KEY']
  }

  if ([string]::IsNullOrWhiteSpace($supabaseUrl) -or [string]::IsNullOrWhiteSpace($apiKey)) {
    throw 'VITE_SUPABASE_URL atau VITE_SUPABASE_ANON_KEY / VITE_SUPABASE_PUBLISHABLE_KEY kosong di .env.local.'
  }

  if ($supabaseUrl -ne "https://$ExpectedProjectRef.supabase.co") {
    throw "URL di .env.local tidak cocok dengan proyek target ziemarket-dev ($ExpectedProjectRef). Eksekusi dibatalkan."
  }

  Write-Host "Target endpoint : $ExpectedFunctionUrl"
  Write-Host 'Konfigurasi .env.local berhasil dimuat (nilai kunci disembunyikan).'

  # 2. Prompt interactively for administrator credentials (password hidden).
  $adminEmail = (Read-Host 'Masukkan email Administrator ziemarket-dev').Trim()
  if ([string]::IsNullOrWhiteSpace($adminEmail)) {
    throw 'Email administrator wajib diisi.'
  }

  $secureAdminPw = Read-Host 'Masukkan password Administrator (input disembunyikan)' -AsSecureString
  $adminPassword = Convert-SecureStringToPlainText -SecureValue $secureAdminPw
  if ([string]::IsNullOrWhiteSpace($adminPassword)) {
    throw 'Password administrator wajib diisi.'
  }

  # 3. Authenticate original administrator (JWT kept strictly in memory).
  $adminLogin = Invoke-PasswordSignIn -SupabaseUrl $supabaseUrl -ApiKey $apiKey -Email $adminEmail -Password $adminPassword
  $adminPassword = $null # Clear admin password from memory immediately.

  if ($adminLogin.StatusCode -ne 200 -or $null -eq $adminLogin.Body -or -not $adminLogin.Body.access_token) {
    throw "Login administrator gagal (HTTP $($adminLogin.StatusCode)). Periksa email/password dan pastikan akun sudah dikonfirmasi."
  }

  $adminJwt = [string]$adminLogin.Body.access_token
  $adminUserId = [string]$adminLogin.Body.user.id

  # Verify caller's profile is actually admin and read current display name for Test 6.
  $adminProfileRes = Invoke-HttpJson `
    -Method 'GET' `
    -Uri "$supabaseUrl/rest/v1/profiles?id=eq.$adminUserId&select=id,name,email,role" `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    }

  if ($adminProfileRes.StatusCode -ne 200 -or @($adminProfileRes.Body).Count -ne 1) {
    throw "Gagal membaca profil administrator yang login (HTTP $($adminProfileRes.StatusCode))."
  }

  $adminProfile = @($adminProfileRes.Body)[0]
  if ($adminProfile.role -ne 'admin') {
    throw "Akun yang login memiliki role '$($adminProfile.role)', bukan 'admin'. Eksekusi dibatalkan."
  }
  $adminName = [string]$adminProfile.name
  Write-Host "Autentikasi administrator terverifikasi (role=admin). Memulai 8 skenario pengujian..." -ForegroundColor Cyan

  # Generate unique RFC 2606 temporary test email and CSPRNG password (never printed).
  $stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')
  $randBytes = New-Object byte[] 3
  $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $rng.GetBytes($randBytes) } finally { $rng.Dispose() }
  $randHex = ($randBytes | ForEach-Object { $_.ToString('x2') }) -join ''
  $tempEmail = "ziemarket-test-$stamp-$randHex@example.com"
  $tempPassword = New-RandomStrongPassword -Length 24

  # ======================== TEST 1: Missing Authentication ========================
  $t1 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{ apikey = $apiKey } `
    -Body @{ action = 'delete'; userId = '11111111-1111-4111-8111-111111111111' }

  $t1Pass = ($t1.StatusCode -eq 401)
  Add-TestResult -Results $results -Name 'Test 1: Missing Authentication' -Passed $t1Pass -ExpectedStatus 401 -ActualStatus $t1.StatusCode -Detail 'Request tanpa header Authorization ditolak.'
  if (-not $t1Pass) { throw 'Test 1 gagal. Pengujian dihentikan.' }

  # ======================== TEST 2: Admin Creates Cashier ========================
  $t2 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    } `
    -Body @{
      action   = 'create'
      name     = 'Kasir Uji Integrasi'
      email    = $tempEmail
      password = $tempPassword
      role     = 'kasir'
    }

  $t2Created = ($t2.StatusCode -eq 201 -and $null -ne $t2.Body -and $t2.Body.success -eq $true -and $t2.Body.user.role -eq 'kasir')
  if ($t2Created) {
    $tempUserId = [string]$t2.Body.user.id
    $tempRole = 'kasir'
  } else {
    $errMsg = if ($t2.Body -and $t2.Body.error) { [string]$t2.Body.error } else { $t2.RawBody }
    Add-TestResult -Results $results -Name 'Test 2: Admin Creates Cashier' -Passed $false -ExpectedStatus 201 -ActualStatus $t2.StatusCode -Detail "Gagal membuat akun uji: $errMsg"
    throw 'Test 2 gagal. Pengujian bergantung dihentikan.'
  }

  # Confirm profile exists in public.profiles with role = 'kasir'.
  $tempProfileCheck = Invoke-HttpJson `
    -Method 'GET' `
    -Uri "$supabaseUrl/rest/v1/profiles?id=eq.$tempUserId&select=id,email,role" `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    }

  $profileOk = ($tempProfileCheck.StatusCode -eq 200 -and @($tempProfileCheck.Body).Count -eq 1 -and (@($tempProfileCheck.Body)[0].role -eq 'kasir'))

  # Confirm temporary user exists in Supabase Auth and can sign in (manage-users sets email_confirm: true).
  $kasirLogin = Invoke-PasswordSignIn -SupabaseUrl $supabaseUrl -ApiKey $apiKey -Email $tempEmail -Password $tempPassword
  $authOk = ($kasirLogin.StatusCode -eq 200 -and $null -ne $kasirLogin.Body -and [bool]$kasirLogin.Body.access_token)
  if ($authOk) {
    $kasirJwt = [string]$kasirLogin.Body.access_token
  }

  $t2Pass = ($t2Created -and $profileOk -and $authOk)
  Add-TestResult -Results $results -Name 'Test 2: Admin Creates Cashier' -Passed $t2Pass -ExpectedStatus 201 -ActualStatus $t2.StatusCode -Detail "Auth login=$authOk, Profile role=kasir=$profileOk (email=$tempEmail)."
  if (-not $t2Pass) { throw 'Test 2 gagal pada verifikasi Auth/Profil. Pengujian bergantung dihentikan.' }

  # ======================== TEST 3: Cashier Is Rejected (Strict 403) ========================
  $t3 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $kasirJwt"
    } `
    -Body @{
      action   = 'create'
      name     = 'Tidak Boleh Dibuat'
      email    = "illegal-$stamp@example.com"
      password = (New-RandomStrongPassword -Length 20)
      role     = 'kasir'
    }

  $kasirJwt = $null
  $t3Pass = ($t3.StatusCode -eq 403)
  $t3Detail = if ($t3.StatusCode -eq 401) {
    'GAGAL: Diterima HTTP 401 padahal wajib HTTP 403 (kasir terautentikasi harus ditolak di otorisasi).'
  } elseif ($t3.Body -and $t3.Body.error) {
    [string]$t3.Body.error
  } else {
    'Kasir ditolak melakukan operasi manajemen pengguna.'
  }
  Add-TestResult -Results $results -Name 'Test 3: Cashier Is Rejected' -Passed $t3Pass -ExpectedStatus 403 -ActualStatus $t3.StatusCode -Detail $t3Detail
  if (-not $t3Pass) { throw 'Test 3 gagal. Pengujian bergantung dihentikan.' }

  # ======================== TEST 4: Admin Promotes Cashier (kasir -> admin) ========================
  $t4 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    } `
    -Body @{
      action = 'update'
      userId = $tempUserId
      name   = 'Admin Uji Integrasi'
      email  = $tempEmail
      role   = 'admin'
    }

  $t4Pass = ($t4.StatusCode -eq 200 -and $null -ne $t4.Body -and $t4.Body.success -eq $true -and $t4.Body.user.role -eq 'admin')
  if ($t4Pass) {
    $tempRole = 'admin'
    Add-TestResult -Results $results -Name 'Test 4: Admin Promotes Cashier' -Passed $true -ExpectedStatus 200 -ActualStatus $t4.StatusCode -Detail 'Promosi kasir -> admin via SUPABASE_SECRET_KEYS.default berhasil melewati guard_profile_mutations().'
  } else {
    $diagErr = if ($t4.Body -and $t4.Body.error) { [string]$t4.Body.error } else { $t4.RawBody }
    Add-TestResult -Results $results -Name 'Test 4: Admin Promotes Cashier' -Passed $false -ExpectedStatus 200 -ActualStatus $t4.StatusCode -Detail "Diagnostik aman: $diagErr"
    Write-Host ''
    Write-Host 'DIAGNOSTIK TEST 4 (sb_secret_ vs guard_profile_mutations):' -ForegroundColor Yellow
    Write-Host "  HTTP Status : $($t4.StatusCode)" -ForegroundColor Yellow
    Write-Host "  Error Aman  : $diagErr" -ForegroundColor Yellow
    Write-Host '  Catatan     : Jika status 400 / SQLSTATE 42501, periksa apakah guard_profile_mutations() perlu mencantumkan current_user = ''service_role''.' -ForegroundColor Yellow
    throw 'Test 4 gagal. Pengujian bergantung dihentikan untuk pembersihan aman.'
  }

  # ======================== TEST 5: Admin Demotes Test Administrator ========================
  $t5 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    } `
    -Body @{
      action = 'update'
      userId = $tempUserId
      name   = 'Kasir Uji Integrasi'
      email  = $tempEmail
      role   = 'kasir'
    }

  $t5Pass = ($t5.StatusCode -eq 200 -and $null -ne $t5.Body -and $t5.Body.success -eq $true -and $t5.Body.user.role -eq 'kasir')
  if ($t5Pass) { $tempRole = 'kasir' }
  $t5Detail = if ($t5Pass) { 'Penurunan admin uji -> kasir berhasil.' } elseif ($t5.Body -and $t5.Body.error) { [string]$t5.Body.error } else { $t5.RawBody }
  Add-TestResult -Results $results -Name 'Test 5: Admin Demotes Test Admin' -Passed $t5Pass -ExpectedStatus 200 -ActualStatus $t5.StatusCode -Detail $t5Detail
  if (-not $t5Pass) { throw 'Test 5 gagal. Pengujian bergantung dihentikan.' }

  # ======================== TEST 6: Self-Demotion Protection ========================
  $t6 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    } `
    -Body @{
      action = 'update'
      userId = $adminUserId
      name   = $adminName
      email  = $adminEmail
      role   = 'kasir'
    }

  $t6Pass = ($t6.StatusCode -eq 409)
  $t6Detail = if ($t6.Body -and $t6.Body.error) { [string]$t6.Body.error } else { $t6.RawBody }
  Add-TestResult -Results $results -Name 'Test 6: Self-Demotion Protection' -Passed $t6Pass -ExpectedStatus 409 -ActualStatus $t6.StatusCode -Detail $t6Detail
  if (-not $t6Pass) { throw 'Test 6 gagal. Pengujian bergantung dihentikan.' }

  # ======================== TEST 7: Self-Deletion Protection ========================
  $t7 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    } `
    -Body @{
      action = 'delete'
      userId = $adminUserId
    }

  $t7Pass = ($t7.StatusCode -eq 409)
  $t7Detail = if ($t7.Body -and $t7.Body.error) { [string]$t7.Body.error } else { $t7.RawBody }
  Add-TestResult -Results $results -Name 'Test 7: Self-Deletion Protection' -Passed $t7Pass -ExpectedStatus 409 -ActualStatus $t7.StatusCode -Detail $t7Detail
  if (-not $t7Pass) { throw 'Test 7 gagal. Pengujian bergantung dihentikan.' }

  # ======================== TEST 8: Test Account Cleanup & Removal Verification ========================
  $t8 = Invoke-HttpJson `
    -Method 'POST' `
    -Uri $ExpectedFunctionUrl `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    } `
    -Body @{
      action = 'delete'
      userId = $tempUserId
    }

  $t8DeletedOk = ($t8.StatusCode -eq 200 -and $null -ne $t8.Body -and $t8.Body.success -eq $true -and $t8.Body.deletedUserId -eq $tempUserId)
  if ($t8DeletedOk) { $tempDeleted = $true }

  $profileAfterDelete = Invoke-HttpJson `
    -Method 'GET' `
    -Uri "$supabaseUrl/rest/v1/profiles?id=eq.$tempUserId&select=id" `
    -Headers @{
      apikey        = $apiKey
      Authorization = "Bearer $adminJwt"
    }
  $profileGone = ($profileAfterDelete.StatusCode -eq 200 -and @($profileAfterDelete.Body).Count -eq 0)

  $authAfterDelete = Invoke-PasswordSignIn -SupabaseUrl $supabaseUrl -ApiKey $apiKey -Email $tempEmail -Password $tempPassword
  $authGone = ($authAfterDelete.StatusCode -eq 400)

  $t8Pass = ($t8DeletedOk -and $profileGone -and $authGone)
  Add-TestResult -Results $results -Name 'Test 8: Test Account Cleanup' -Passed $t8Pass -ExpectedStatus 200 -ActualStatus $t8.StatusCode -Detail "Profile terhapus=$profileGone, Auth login ditolak=$authGone."
  if (-not $t8Pass) { throw 'Test 8 gagal memverifikasi penghapusan akun sementara.' }
} catch {
  Write-Host ''
  Write-Host "Pengujian terhenti: $($_.Exception.Message)" -ForegroundColor Red
} finally {
  # Safe cleanup: never leave temporary account or temporary admin behind; never touch original admin.
  if ($null -ne $tempUserId -and -not $tempDeleted -and $tempUserId -ne $adminUserId -and $null -ne $adminJwt) {
    Write-Host ''
    Write-Host "Menjalankan pembersihan otomatis akun sementara ($tempUserId)..." -ForegroundColor Yellow

    if ($tempRole -eq 'admin') {
      try {
        $demoteCleanup = Invoke-HttpJson `
          -Method 'POST' `
          -Uri $ExpectedFunctionUrl `
          -Headers @{
            apikey        = $apiKey
            Authorization = "Bearer $adminJwt"
          } `
          -Body @{
            action = 'update'
            userId = $tempUserId
            name   = 'Kasir Uji Cleanup'
            email  = $tempEmail
            role   = 'kasir'
          }
        if ($demoteCleanup.StatusCode -eq 200) {
          $tempRole = 'kasir'
        }
      } catch {
        # Proceed to delete attempt below.
      }
    }

    try {
      $cleanupRes = Invoke-HttpJson `
        -Method 'POST' `
        -Uri $ExpectedFunctionUrl `
        -Headers @{
          apikey        = $apiKey
          Authorization = "Bearer $adminJwt"
        } `
        -Body @{
          action = 'delete'
          userId = $tempUserId
        }

      if ($cleanupRes.StatusCode -eq 200) {
        $tempDeleted = $true
        Write-Host "Pembersihan berhasil: akun sementara $tempUserId telah dihapus." -ForegroundColor Green
      } else {
        throw "HTTP $($cleanupRes.StatusCode)"
      }
    } catch {
      Write-Host ''
      Write-Host 'PERINGATAN: Pembersihan otomatis akun sementara GAGAL.' -ForegroundColor Red
      Write-Host "  Temporary User ID : $tempUserId" -ForegroundColor Yellow
      Write-Host "  Temporary Email   : $tempEmail" -ForegroundColor Yellow
      Write-Host "  Last Known Role   : $tempRole" -ForegroundColor Yellow
      Write-Host '  Langkah manual    : Buka Supabase Dashboard -> Authentication -> Users, cari email/UID di atas, lalu hapus user tersebut.' -ForegroundColor Yellow
    }
  }

  # Clear sensitive in-memory variables.
  $adminPassword = $null
  $adminJwt = $null
  $kasirJwt = $null
  $tempPassword = $null
  $apiKey = $null
}

Write-Host ''
Write-Host '=== Ringkasan Hasil Uji Integrasi ===' -ForegroundColor Cyan
$results | Format-Table -AutoSize

$failedCount = @($results | Where-Object { $_.Status -eq 'FAIL' }).Count
if ($failedCount -gt 0 -or $results.Count -lt 8) {
  Write-Host "Status akhir: GAGAL ($($results.Count)/8 dijalankan, $failedCount gagal)." -ForegroundColor Red
  exit 1
}

Write-Host 'Status akhir: SELURUH 8 SKENARIO LULUS.' -ForegroundColor Green
exit 0
