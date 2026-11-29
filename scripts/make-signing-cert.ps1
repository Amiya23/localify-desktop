# Membuat sertifikat code-signing self-signed untuk Localify (pemakaian pribadi).
#
# Sertifikat ini TIDAK dipercaya publik; Windows tetap menampilkan
# "Unknown publisher" sampai sertifikatnya dimasukkan ke Trusted Root.
# Fungsinya: integritas berkas + penerbit yang konsisten di setiap build.
#
# Pakai:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts/make-signing-cert.ps1
# lalu (dengan password yang dicetak):
#   $env:CSC_LINK = "signing\localify.pfx"
#   $env:CSC_KEY_PASSWORD = "<password>"
#   npm run dist

param(
  [string]$Subject = 'CN=Dhiandra Pradika, O=Localify',
  [string]$OutFile = (Join-Path $PSScriptRoot '..\signing\localify.pfx'),
  [int]$Years = 5,
  [string]$Password
)

$ErrorActionPreference = 'Stop'

if (-not $Password) {
  $bytes = New-Object byte[] 24
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $Password = [Convert]::ToBase64String($bytes)
}

$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject $Subject `
  -KeyUsage DigitalSignature `
  -FriendlyName 'Localify Self-Signed' `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -NotAfter (Get-Date).AddYears($Years) `
  -TextExtension @('2.5.29.37={text}1.3.6.1.5.5.7.3.3')

$folder = Split-Path -Parent $OutFile
if (-not (Test-Path $folder)) { New-Item -ItemType Directory -Path $folder | Out-Null }

$secure = ConvertTo-SecureString -String $Password -Force -AsPlainText
Export-PfxCertificate -Cert $cert -FilePath $OutFile -Password $secure | Out-Null

Write-Output "PFX        : $OutFile"
Write-Output "Subject    : $($cert.Subject)"
Write-Output "Thumbprint : $($cert.Thumbprint)"
Write-Output "Berlaku    : $($cert.NotBefore.ToString('yyyy-MM-dd')) s/d $($cert.NotAfter.ToString('yyyy-MM-dd'))"
Write-Output "Password   : $Password"
Write-Output ''
Write-Output 'Langkah berikutnya:'
Write-Output "  `$env:CSC_LINK = '$OutFile'"
Write-Output "  `$env:CSC_KEY_PASSWORD = '<password di atas>'"
Write-Output '  npm run dist'
