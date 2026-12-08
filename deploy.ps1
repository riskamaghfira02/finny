# Unggah aplikasi Catat Uang Yuk ke Netlify.
# Pemakaian (dari folder ini):  powershell -ExecutionPolicy Bypass -File .\deploy.ps1
# Syarat: sudah login sekali dengan  npx netlify-cli login
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$out = Join-Path $root '.deploy'

# 1. Kumpulkan hanya file aplikasi ke folder .deploy
if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory $out | Out-Null
foreach ($f in 'index.html', 'styles.css', 'app.js', 'manifest.webmanifest', 'sw.js') {
  Copy-Item (Join-Path $root $f) $out
}
Copy-Item (Join-Path $root 'icons') $out -Recurse
# Agar pembaruan aplikasi cepat sampai ke HP
@"
/sw.js
  Cache-Control: no-cache
/*.webmanifest
  Content-Type: application/manifest+json
"@ | Set-Content -Encoding ascii (Join-Path $out '_headers')

# 2. Deploy (pertama kali membuat situs baru, berikutnya memperbarui situs yang sama)
Set-Location $root
if (Test-Path (Join-Path $root '.netlify\state.json')) {
  npx -y netlify-cli deploy --prod --no-build --dir $out
} else {
  $chars = (97..122) + (48..57)
  $suffix = -join ($chars | Get-Random -Count 5 | ForEach-Object { [char]$_ })
  npx -y netlify-cli deploy --prod --no-build --dir $out --site-name "catat-uang-yuk-$suffix"
}
